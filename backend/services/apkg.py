from __future__ import annotations

import html
import io
import json
import re
import sqlite3
import tempfile
import uuid
import zipfile
from pathlib import Path
from typing import Optional
import zstandard as zstd

from config import get_settings
from db import db_session, utc_now_iso

_SOUND_RE = re.compile(r"\[sound:([^\]]+)\]", re.IGNORECASE)
_CLOZE_RE = re.compile(r"\{\{c\d+::(.*?)(?:::(.*?))?\}\}", re.DOTALL)
_TAG_RE = re.compile(r"<[^>]+>")
_HANGUL_RE = re.compile(r"[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]")
_LATIN_RE = re.compile(r"[A-Za-z]")
_AUDIO_EXTS = {".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac", ".webm"}
_ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"


def _unicase_collation(a: str, b: str) -> int:
    sa = str(a).casefold()
    sb = str(b).casefold()
    if sa == sb:
        return 0
    return -1 if sa < sb else 1


def _maybe_decompress_zstd(data: bytes) -> bytes:
    if data[:4] == _ZSTD_MAGIC:
        dctx = zstd.ZstdDecompressor()
        with dctx.stream_reader(io.BytesIO(data), read_across_frames=True) as reader:
            return reader.read()
    return data


def _read_varint(buf: bytes, pos: int) -> tuple[int, int]:
    result = 0
    shift = 0
    while pos < len(buf):
        b = buf[pos]
        pos += 1
        result |= (b & 0x7F) << shift
        if not (b & 0x80):
            return result, pos
        shift += 7
    raise ValueError("Truncated protobuf varint")


def _parse_protobuf_media_entries(data: bytes) -> dict[str, str]:
    mapping: dict[str, str] = {}
    pos = 0
    idx = 0
    n = len(data)
    while pos < n:
        tag, pos = _read_varint(data, pos)
        field_num = tag >> 3
        wire_type = tag & 0x07
        if wire_type == 2:
            length, pos = _read_varint(data, pos)
            sub = data[pos : pos + length]
            pos += length
            if field_num == 1:
                s_pos = 0
                name = None
                while s_pos < len(sub):
                    s_tag, s_pos = _read_varint(sub, s_pos)
                    s_field = s_tag >> 3
                    s_wire = s_tag & 0x07
                    if s_wire == 2:
                        s_len, s_pos = _read_varint(sub, s_pos)
                        val = sub[s_pos : s_pos + s_len]
                        s_pos += s_len
                        if s_field == 1:
                            name = val.decode("utf-8", errors="replace")
                    elif s_wire == 0:
                        _, s_pos = _read_varint(sub, s_pos)
                    elif s_wire == 1:
                        s_pos += 8
                    elif s_wire == 5:
                        s_pos += 4
                    else:
                        break
                if name:
                    mapping[str(idx)] = name
                idx += 1
        elif wire_type == 0:
            _, pos = _read_varint(data, pos)
        elif wire_type == 1:
            pos += 8
        elif wire_type == 5:
            pos += 4
        else:
            break
    return mapping


def _parse_media_map(zf: zipfile.ZipFile) -> dict[str, str]:
    if "media" not in zf.namelist():
        return {}
    raw = _maybe_decompress_zstd(zf.read("media"))
    stripped = raw.lstrip()
    if stripped.startswith(b"{"):
        try:
            obj = json.loads(stripped.decode("utf-8", errors="replace"))
            if isinstance(obj, dict):
                return {str(k): str(v) for k, v in obj.items()}
        except json.JSONDecodeError:
            pass
    try:
        return _parse_protobuf_media_entries(raw)
    except Exception:
        return {}


def clean_anki_field(raw: str) -> tuple[str, list[str]]:
    sounds = [m.group(1).strip() for m in _SOUND_RE.finditer(raw or "")]
    text = _SOUND_RE.sub("", raw or "")
    text = _CLOZE_RE.sub(r"\1", text)
    text = re.sub(r"(?i)<br\s*/?>", " ", text)
    text = re.sub(r"(?i)</(div|p|li|tr)>", " ", text)
    text = _TAG_RE.sub("", text)
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    return text, sounds


def _extract_collection_sqlite(zf: zipfile.ZipFile, tmp_dir: Path) -> Path:
    by_basename = {Path(name).name.lower(): name for name in zf.namelist()}
    db_path = tmp_dir / "collection.sqlite"
    for candidate in ("collection.anki21b", "collection.anki21", "collection.anki2"):
        member = by_basename.get(candidate)
        if member is not None:
            raw = _maybe_decompress_zstd(zf.read(member))
            db_path.write_bytes(raw)
            return db_path
    raise ValueError("Invalid .apkg archive: no collection.anki2/anki21/anki21b database found.")


def _read_anki_decks(apkg_path: Path) -> tuple[list[dict], dict[str, str]]:
    """
    Returns (decks_data, media_map).
    Each entry in decks_data:
      {
        "deck_id": str,
        "deck_name": str,
        "fields": list[str],
        "notes": list[{"id": int, "mid": int, "fields": list[str], "sounds": list[str]}]
      }
    """
    with zipfile.ZipFile(apkg_path, "r") as zf:
        media_map = _parse_media_map(zf)
        with tempfile.TemporaryDirectory() as tmp:
            db_path = _extract_collection_sqlite(zf, Path(tmp))
            conn = sqlite3.connect(str(db_path))
            conn.create_collation("unicase", _unicase_collation)
            conn.row_factory = sqlite3.Row
            try:
                tables = {
                    r[0]
                    for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                }

                # 1. Read deck ID -> name map
                deck_names_by_id: dict[str, str] = {}
                if "decks" in tables:
                    try:
                        for r in conn.execute("SELECT id, name FROM decks").fetchall():
                            name = (r["name"] or "").replace("\x1f", " / ").strip()
                            if name:
                                deck_names_by_id[str(r["id"])] = name
                    except sqlite3.Error:
                        pass
                if not deck_names_by_id and "col" in tables:
                    try:
                        col_row = conn.execute("SELECT decks FROM col LIMIT 1").fetchone()
                        if col_row and col_row["decks"]:
                            decks_obj = json.loads(col_row["decks"])
                            for did_str, d in decks_obj.items():
                                if isinstance(d, dict) and d.get("name"):
                                    deck_names_by_id[str(did_str)] = str(d["name"]).replace("\x1f", " / ").strip()
                    except (sqlite3.Error, json.JSONDecodeError):
                        pass

                # 2. Read notetype (model) ID -> field names map
                model_fields: dict[int, list[str]] = {}
                if "fields" in tables:
                    try:
                        f_rows = conn.execute(
                            "SELECT ntid, ord, name FROM fields ORDER BY ntid, ord"
                        ).fetchall()
                        for r in f_rows:
                            model_fields.setdefault(int(r["ntid"]), []).append(str(r["name"]))
                    except sqlite3.Error:
                        pass
                if not model_fields and "col" in tables:
                    try:
                        col_row = conn.execute("SELECT models FROM col LIMIT 1").fetchone()
                        if col_row and col_row["models"]:
                            models_obj = json.loads(col_row["models"])
                            for mid_str, m in models_obj.items():
                                if isinstance(m, dict) and isinstance(m.get("flds"), list):
                                    flds = sorted(m["flds"], key=lambda x: x.get("ord", 0))
                                    model_fields[int(mid_str)] = [str(f.get("name", "")) for f in flds]
                    except (sqlite3.Error, json.JSONDecodeError, ValueError):
                        pass

                # 3. Read all notes
                notes_cols = {r[1] for r in conn.execute("PRAGMA table_info(notes)").fetchall()}
                if "id" in notes_cols:
                    notes_raw = conn.execute("SELECT id, mid, flds FROM notes ORDER BY id").fetchall()
                else:
                    notes_raw = conn.execute("SELECT rowid AS id, mid, flds FROM notes ORDER BY rowid").fetchall()

                notes_by_id: dict[int, dict] = {}
                for r in notes_raw:
                    nid = int(r["id"])
                    mid = int(r["mid"])
                    raw_fields = (r["flds"] or "").split("\x1f")
                    cleaned_fields: list[str] = []
                    sounds: list[str] = []
                    for rf in raw_fields:
                        txt, snd = clean_anki_field(rf)
                        cleaned_fields.append(txt)
                        sounds.extend(snd)
                    notes_by_id[nid] = {
                        "id": nid,
                        "mid": mid,
                        "fields": cleaned_fields,
                        "sounds": sounds,
                    }

                # 4. Group notes by deck using `cards` table when available
                deck_note_ids: dict[str, list[int]] = {}
                if "cards" in tables:
                    try:
                        card_rows = conn.execute("SELECT did, nid FROM cards ORDER BY id").fetchall()
                        seen_pairs: set[tuple[str, int]] = set()
                        for r in card_rows:
                            did = str(r["did"])
                            nid = int(r["nid"])
                            if nid not in notes_by_id or (did, nid) in seen_pairs:
                                continue
                            seen_pairs.add((did, nid))
                            deck_note_ids.setdefault(did, []).append(nid)
                    except sqlite3.Error:
                        deck_note_ids = {}

                if not deck_note_ids:
                    # Fallback when synthetic/minimal .apkg has no `cards` rows
                    non_default = [
                        (did, name)
                        for did, name in deck_names_by_id.items()
                        if name.strip().lower() != "default"
                    ]
                    fallback_did, fallback_name = (
                        non_default[0] if non_default else ("default", apkg_path.stem)
                    )
                    deck_names_by_id[fallback_did] = fallback_name
                    deck_note_ids[fallback_did] = list(notes_by_id.keys())

                # 5. Build per-deck objects with THAT deck's own dominant notetype schema
                decks_data: list[dict] = []
                for did, nids in deck_note_ids.items():
                    if not nids:
                        continue
                    d_notes = [notes_by_id[nid] for nid in nids]
                    mid_counts: dict[int, int] = {}
                    max_cols = 0
                    for n in d_notes:
                        mid_counts[n["mid"]] = mid_counts.get(n["mid"], 0) + 1
                        max_cols = max(max_cols, len(n["fields"]))
                    dominant_mid = max(mid_counts, key=mid_counts.get)
                    field_names = list(model_fields.get(dominant_mid, []))
                    while len(field_names) < max_cols:
                        field_names.append(f"Field {len(field_names) + 1}")
                    for n in d_notes:
                        if len(n["fields"]) < len(field_names):
                            n["fields"] = n["fields"] + [""] * (len(field_names) - len(n["fields"]))

                    d_name = deck_names_by_id.get(did) or f"Deck {did}"
                    decks_data.append(
                        {
                            "deck_id": did,
                            "deck_name": d_name,
                            "fields": field_names,
                            "notes": d_notes,
                        }
                    )

                decks_data.sort(key=lambda d: d["deck_name"].lower())
                return decks_data, media_map
            finally:
                conn.close()


def _detect_field_mapping(field_names: list[str], notes: list[dict]) -> dict:
    num_fields = len(field_names)
    if num_fields == 0:
        return {
            "korean_field_idx": 0,
            "english_field_idx": 0,
            "romanization_field_idx": None,
            "example_field_idx": None,
            "note_field_idx": None,
        }

    sample = notes[:50]
    hangul_scores = [0] * num_fields
    latin_scores = [0] * num_fields
    for n in sample:
        for i in range(num_fields):
            val = n["fields"][i] if i < len(n["fields"]) else ""
            if _HANGUL_RE.search(val):
                hangul_scores[i] += 1
            elif _LATIN_RE.search(val):
                latin_scores[i] += 1

    low_names = [re.sub(r"[\s_-]+", "", name.lower()) for name in field_names]

    # 1. Korean field: exact match first, then substring (excluding example/source/context)
    korean_idx = None
    exact_ko = ("korean", "hangul", "kr", "word", "term", "front", "frontword")
    for i, low in enumerate(low_names):
        if low in exact_ko and (hangul_scores[i] > 0 or max(hangul_scores) == 0):
            korean_idx = i
            break
    if korean_idx is None:
        for i, low in enumerate(low_names):
            if any(bad in low for bad in ("example", "source", "context", "sentence")):
                continue
            if any(k in low for k in ("korean", "hangul", "word", "term", "front")):
                if hangul_scores[i] > 0 or max(hangul_scores) == 0:
                    korean_idx = i
                    break
    if korean_idx is None:
        korean_idx = hangul_scores.index(max(hangul_scores)) if max(hangul_scores) > 0 else 0

    # 2. English field: exact match first, then substring (excluding example/pos/source/id)
    english_idx = None
    exact_en = ("english", "meaning", "definition", "translation", "back", "en")
    for i, low in enumerate(low_names):
        if i == korean_idx:
            continue
        if low in exact_en:
            english_idx = i
            break
    if english_idx is None:
        for i, low in enumerate(low_names):
            if i == korean_idx:
                continue
            if any(bad in low for bad in ("example", "pos", "source", "order", "id", "level", "difficulty")):
                continue
            if any(k in low for k in ("english", "meaning", "definition", "translation", "back")):
                english_idx = i
                break
    if english_idx is None:
        best_en = None
        best_score = -1
        for i in range(num_fields):
            if i == korean_idx:
                continue
            if any(bad in low_names[i] for bad in ("id", "order", "source", "pos")):
                continue
            if latin_scores[i] > best_score:
                best_score = latin_scores[i]
                best_en = i
        english_idx = best_en if best_en is not None else (1 if num_fields > 1 and korean_idx != 1 else 0)

    # 3. Optional fields: Romanization, Example (prefer ExampleKorean!), Note
    roman_idx = None
    example_idx = None
    note_idx = None

    for i, low in enumerate(low_names):
        if i in (korean_idx, english_idx):
            continue
        if roman_idx is None and any(k in low for k in ("roman", "pronun", "hanja", "reading")):
            roman_idx = i

    # Prefer ExampleKorean first
    for i, low in enumerate(low_names):
        if i in (korean_idx, english_idx, roman_idx):
            continue
        if low in ("examplekorean", "examplesentence", "example", "sentence"):
            example_idx = i
            break
    if example_idx is None:
        for i, low in enumerate(low_names):
            if i in (korean_idx, english_idx, roman_idx):
                continue
            if any(bad in low for bad in ("english", "source", "adverb")):
                continue
            if any(k in low for k in ("example", "sentence", "usage")):
                example_idx = i
                break

    for i, low in enumerate(low_names):
        if i in (korean_idx, english_idx, roman_idx, example_idx):
            continue
        if low in ("conjugations", "formnote", "note", "notes", "hint", "extra"):
            note_idx = i
            break
    if note_idx is None:
        for i, low in enumerate(low_names):
            if i in (korean_idx, english_idx, roman_idx, example_idx):
                continue
            if any(k in low for k in ("conjugation", "note", "hint", "category")):
                note_idx = i
                break

    return {
        "korean_field_idx": korean_idx,
        "english_field_idx": english_idx,
        "romanization_field_idx": roman_idx,
        "example_field_idx": example_idx,
        "note_field_idx": note_idx,
    }


def _build_deck_preview(deck: dict, media_map: dict[str, str], original_filename: str) -> dict:
    audio_files_in_zip = {
        v for v in media_map.values() if Path(v).suffix.lower() in _AUDIO_EXTS
    }
    notes = deck["notes"]
    notes_with_audio = sum(
        1
        for n in notes
        if any(s in audio_files_in_zip or Path(s).suffix.lower() in _AUDIO_EXTS for s in n["sounds"])
    )
    title = deck["deck_name"] or Path(original_filename).stem
    return {
        "deck_id": deck["deck_id"],
        "deck_name": title,
        "note_count": len(notes),
        "fields": deck["fields"],
        "suggested_mapping": _detect_field_mapping(deck["fields"], notes),
        "sample_rows": [n["fields"] for n in notes[:5]],
        "has_audio_media": notes_with_audio > 0,
        "notes_with_audio": notes_with_audio,
    }


def preview_apkg(file_bytes: bytes, original_filename: str = "deck.apkg") -> dict:
    settings = get_settings()
    settings.ensure_dirs()
    token = uuid.uuid4().hex
    tmp_path = settings.tmp_imports_dir / f"{token}.apkg"
    tmp_path.write_bytes(file_bytes)
    try:
        decks_data, media_map = _read_anki_decks(tmp_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise

    if not decks_data:
        tmp_path.unlink(missing_ok=True)
        raise ValueError("No notes found inside this .apkg deck.")

    deck_previews = [_build_deck_preview(d, media_map, original_filename) for d in decks_data]
    first = deck_previews[0]

    return {
        "token": token,
        "decks": deck_previews,
        "deck_name": first["deck_name"],
        "note_count": first["note_count"],
        "fields": first["fields"],
        "suggested_mapping": first["suggested_mapping"],
        "sample_rows": first["sample_rows"],
        "has_audio_media": first["has_audio_media"],
        "notes_with_audio": first["notes_with_audio"],
    }


def commit_apkg_import(
    token: str,
    title: str,
    description: str,
    korean_field_idx: int,
    english_field_idx: int,
    romanization_field_idx: Optional[int] = None,
    example_field_idx: Optional[int] = None,
    note_field_idx: Optional[int] = None,
    import_audio: bool = True,
    deck_id: Optional[str] = None,
    chunk_size: Optional[int] = None,
    max_cards: Optional[int] = None,
    folder_id: Optional[int] = None,
    create_folder_name: Optional[str] = None,
) -> dict:
    settings = get_settings()
    safe_token = re.sub(r"[^a-fA-F0-9]", "", token)
    tmp_path = settings.tmp_imports_dir / f"{safe_token}.apkg"
    if not tmp_path.is_file():
        raise FileNotFoundError("Import preview expired or not found. Please upload the .apkg file again.")

    try:
        decks_data, media_map = _read_anki_decks(tmp_path)
        if not decks_data:
            raise ValueError("No notes found inside this .apkg file.")

        target_deck = None
        if deck_id is not None:
            target_deck = next((d for d in decks_data if d["deck_id"] == str(deck_id)), None)
        if target_deck is None:
            target_deck = decks_data[0]

        rev_media = {v: k for k, v in media_map.items()}
        parsed_rows: list[tuple[str, str, str, str, str, list[str]]] = []

        for note in target_deck["notes"]:
            fields = note["fields"]
            if korean_field_idx >= len(fields) or english_field_idx >= len(fields):
                continue
            korean = fields[korean_field_idx].strip()
            english = fields[english_field_idx].strip()
            if not korean or not english:
                continue

            roman = (
                fields[romanization_field_idx].strip()
                if romanization_field_idx is not None and romanization_field_idx < len(fields)
                else ""
            )
            example = (
                fields[example_field_idx].strip()
                if example_field_idx is not None and example_field_idx < len(fields)
                else ""
            )
            extra_note = (
                fields[note_field_idx].strip()
                if note_field_idx is not None and note_field_idx < len(fields)
                else ""
            )
            parsed_rows.append((korean, english, roman, example, extra_note, note["sounds"]))
            if max_cards and max_cards > 0 and len(parsed_rows) >= max_cards:
                break

        if not parsed_rows:
            raise ValueError("No valid Korean/English rows found with the selected column mapping.")

        if chunk_size and chunk_size > 0 and len(parsed_rows) > chunk_size:
            batches = [parsed_rows[i : i + chunk_size] for i in range(0, len(parsed_rows), chunk_size)]
        else:
            batches = [parsed_rows]

        now = utc_now_iso()
        created_set_ids: list[int] = []
        audio_count = 0

        with zipfile.ZipFile(tmp_path, "r") as zf:
            zip_names = set(zf.namelist())
            with db_session() as conn:
                for b_idx, batch in enumerate(batches):
                    set_title = (
                        f"{title.strip()} (Part {b_idx + 1})"
                        if len(batches) > 1
                        else title.strip()
                    )
                    cur = conn.execute(
                        """
                        INSERT INTO study_sets (title, description, source_type, created_at, updated_at)
                        VALUES (?, ?, 'apkg', ?, ?)
                        """,
                        (set_title, description.strip(), now, now),
                    )
                    set_id = cur.lastrowid
                    created_set_ids.append(set_id)
                    extracted_audio_dir = settings.imported_audio_dir / str(set_id)

                    card_tuples = []
                    for korean, english, roman, example, extra_note, sounds in batch:
                        imported_audio_rel: Optional[str] = None
                        if import_audio and sounds:
                            for snd_name in sounds:
                                ext = Path(snd_name).suffix.lower()
                                if ext not in _AUDIO_EXTS:
                                    continue
                                zip_key = rev_media.get(snd_name)
                                if zip_key and zip_key in zip_names:
                                    extracted_audio_dir.mkdir(parents=True, exist_ok=True)
                                    out_name = f"{uuid.uuid4().hex[:12]}{ext}"
                                    out_path = extracted_audio_dir / out_name
                                    out_path.write_bytes(_maybe_decompress_zstd(zf.read(zip_key)))
                                    imported_audio_rel = str(out_path.relative_to(settings.data_path))
                                    audio_count += 1
                                    break
                        card_tuples.append(
                            (set_id, korean, english, roman, example, extra_note, imported_audio_rel, now)
                        )

                    conn.executemany(
                        """
                        INSERT INTO cards
                            (set_id, korean, english, romanization, example, note, imported_audio_path, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        card_tuples,
                    )

                assigned_folder_id: Optional[int] = None
                if create_folder_name and create_folder_name.strip():
                    f_cur = conn.execute(
                        """
                        INSERT INTO folders (name, description, pinned, created_at, updated_at)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (
                            create_folder_name.strip(),
                            f"Imported from Anki ({len(batches)} set{'s' if len(batches) > 1 else ''}, {len(parsed_rows)} terms)",
                            1 if len(batches) > 1 else 0,
                            now,
                            now,
                        ),
                    )
                    assigned_folder_id = f_cur.lastrowid
                elif folder_id is not None:
                    if conn.execute("SELECT id FROM folders WHERE id = ?", (folder_id,)).fetchone():
                        assigned_folder_id = folder_id
                        conn.execute("UPDATE folders SET updated_at = ? WHERE id = ?", (now, folder_id))

                if assigned_folder_id is not None:
                    conn.executemany(
                        "INSERT OR IGNORE INTO folder_sets (folder_id, set_id, added_at) VALUES (?, ?, ?)",
                        [(assigned_folder_id, sid, now) for sid in created_set_ids],
                    )

        return {
            "set_id": created_set_ids[0],
            "created_set_ids": created_set_ids,
            "folder_id": assigned_folder_id,
            "title": title.strip(),
            "imported_cards": len(parsed_rows),
            "imported_audio_files": audio_count,
        }
    finally:
        tmp_path.unlink(missing_ok=True)
