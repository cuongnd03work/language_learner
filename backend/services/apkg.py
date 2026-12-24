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


def _maybe_decompress_zstd(data: bytes) -> bytes:
    if data[:4] == _ZSTD_MAGIC:
        dctx = zstd.ZstdDecompressor()
        with dctx.stream_reader(io.BytesIO(data)) as reader:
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
    """
    Minimal pure-Python decoder for Anki's MediaEntries protobuf:
      message MediaEntries { repeated MediaEntry entries = 1; }
      message MediaEntry { string name = 1; uint32 size = 2; bytes sha1 = 3; }
    Maps zip archive entry name ("0", "1", ...) -> original filename.
    """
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
                # Decode MediaEntry.name (field 1, wire_type 2)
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
    """Returns (clean_text, sound_filenames)."""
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
    names = zf.namelist()
    db_path = tmp_dir / "collection.sqlite"
    if "collection.anki21b" in names:
        raw = _maybe_decompress_zstd(zf.read("collection.anki21b"))
        db_path.write_bytes(raw)
        return db_path
    if "collection.anki21" in names:
        db_path.write_bytes(zf.read("collection.anki21"))
        return db_path
    if "collection.anki2" in names:
        db_path.write_bytes(zf.read("collection.anki2"))
        return db_path
    raise ValueError("Invalid .apkg archive: no collection.anki2/anki21/anki21b database found.")


def _read_anki_data(apkg_path: Path) -> tuple[str, list[str], list[dict], dict[str, str]]:
    """
    Returns (deck_name, field_names, notes_list, media_map).
    Each note dict: {"raw_fields": [...], "fields": [...], "sounds": [...]}
    """
    with zipfile.ZipFile(apkg_path, "r") as zf:
        media_map = _parse_media_map(zf)
        with tempfile.TemporaryDirectory() as tmp:
            db_path = _extract_collection_sqlite(zf, Path(tmp))
            conn = sqlite3.connect(str(db_path))
            conn.row_factory = sqlite3.Row
            try:
                tables = {
                    r[0]
                    for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
                }

                # Determine deck name
                deck_name = apkg_path.stem
                if "decks" in tables:
                    rows = conn.execute("SELECT name FROM decks").fetchall()
                    names = [
                        (r[0] or "").replace("\x1f", " / ").strip()
                        for r in rows
                        if r[0] and r[0].strip().lower() != "default"
                    ]
                    if names:
                        deck_name = names[0]
                elif "col" in tables:
                    col_row = conn.execute("SELECT decks, models FROM col LIMIT 1").fetchone()
                    if col_row and col_row["decks"]:
                        try:
                            decks_obj = json.loads(col_row["decks"])
                            deck_names = [
                                d.get("name", "").strip()
                                for d in decks_obj.values()
                                if isinstance(d, dict) and d.get("name", "").strip().lower() != "default"
                            ]
                            if deck_names:
                                deck_name = deck_names[0]
                        except json.JSONDecodeError:
                            pass

                # Determine model field names
                model_fields: dict[int, list[str]] = {}
                if "fields" in tables:
                    f_rows = conn.execute(
                        "SELECT ntid, ord, name FROM fields ORDER BY ntid, ord"
                    ).fetchall()
                    for r in f_rows:
                        model_fields.setdefault(int(r["ntid"]), []).append(str(r["name"]))
                if not model_fields and "col" in tables:
                    col_row = conn.execute("SELECT models FROM col LIMIT 1").fetchone()
                    if col_row and col_row["models"]:
                        try:
                            models_obj = json.loads(col_row["models"])
                            for mid_str, m in models_obj.items():
                                if isinstance(m, dict) and isinstance(m.get("flds"), list):
                                    flds = sorted(m["flds"], key=lambda x: x.get("ord", 0))
                                    model_fields[int(mid_str)] = [str(f.get("name", "")) for f in flds]
                        except (json.JSONDecodeError, ValueError):
                            pass

                # Query notes
                notes_raw = conn.execute("SELECT mid, flds FROM notes ORDER BY id").fetchall()
                notes: list[dict] = []
                max_cols = 0
                dominant_mid: Optional[int] = None
                mid_counts: dict[int, int] = {}

                for r in notes_raw:
                    mid = int(r["mid"])
                    mid_counts[mid] = mid_counts.get(mid, 0) + 1
                    raw_fields = (r["flds"] or "").split("\x1f")
                    max_cols = max(max_cols, len(raw_fields))
                    cleaned_fields: list[str] = []
                    sounds: list[str] = []
                    for rf in raw_fields:
                        txt, snd = clean_anki_field(rf)
                        cleaned_fields.append(txt)
                        sounds.extend(snd)
                    notes.append({"fields": cleaned_fields, "sounds": sounds})

                if mid_counts:
                    dominant_mid = max(mid_counts, key=mid_counts.get)

                field_names = list(model_fields.get(dominant_mid, [])) if dominant_mid is not None else []
                while len(field_names) < max_cols:
                    field_names.append(f"Field {len(field_names) + 1}")
                # Pad each note to len(field_names)
                for n in notes:
                    while len(n["fields"]) < len(field_names):
                        n["fields"].append("")

                return deck_name, field_names, notes, media_map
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

    sample = notes[:30]
    hangul_scores = [0] * num_fields
    latin_scores = [0] * num_fields
    for n in sample:
        for i in range(num_fields):
            val = n["fields"][i]
            if _HANGUL_RE.search(val):
                hangul_scores[i] += 1
            elif _LATIN_RE.search(val):
                latin_scores[i] += 1

    korean_idx = 0
    for i, name in enumerate(field_names):
        low = name.lower()
        if any(k in low for k in ("korean", "hangul", "kr", "word", "front", "term")):
            if hangul_scores[i] > 0 or max(hangul_scores) == 0:
                korean_idx = i
                break
    else:
        if max(hangul_scores) > 0:
            korean_idx = hangul_scores.index(max(hangul_scores))

    if hangul_scores[korean_idx] == 0 and max(hangul_scores) > 0:
        korean_idx = hangul_scores.index(max(hangul_scores))

    english_idx = 1 if num_fields > 1 and korean_idx != 1 else 0
    for i, name in enumerate(field_names):
        if i == korean_idx:
            continue
        low = name.lower()
        if any(k in low for k in ("english", "meaning", "definition", "translation", "back", "en")):
            english_idx = i
            break
    else:
        best_en = None
        best_score = -1
        for i in range(num_fields):
            if i == korean_idx:
                continue
            if latin_scores[i] > best_score:
                best_score = latin_scores[i]
                best_en = i
        if best_en is not None:
            english_idx = best_en

    roman_idx = None
    example_idx = None
    note_idx = None
    for i, name in enumerate(field_names):
        if i in (korean_idx, english_idx):
            continue
        low = name.lower()
        if roman_idx is None and any(k in low for k in ("roman", "pronun", "hanja", "reading")):
            roman_idx = i
        elif example_idx is None and any(k in low for k in ("example", "sentence", "usage")):
            example_idx = i
        elif note_idx is None and any(k in low for k in ("note", "hint", "extra")):
            note_idx = i

    return {
        "korean_field_idx": korean_idx,
        "english_field_idx": english_idx,
        "romanization_field_idx": roman_idx,
        "example_field_idx": example_idx,
        "note_field_idx": note_idx,
    }


def preview_apkg(file_bytes: bytes, original_filename: str = "deck.apkg") -> dict:
    settings = get_settings()
    settings.ensure_dirs()
    token = uuid.uuid4().hex
    tmp_path = settings.tmp_imports_dir / f"{token}.apkg"
    tmp_path.write_bytes(file_bytes)
    try:
        deck_name, field_names, notes, media_map = _read_anki_data(tmp_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise

    if not notes:
        tmp_path.unlink(missing_ok=True)
        raise ValueError("No notes found inside this .apkg deck.")

    title = deck_name if deck_name and deck_name != token else Path(original_filename).stem
    audio_files_in_zip = {
        v for v in media_map.values() if Path(v).suffix.lower() in _AUDIO_EXTS
    }
    notes_with_audio = sum(
        1 for n in notes if any(s in audio_files_in_zip or Path(s).suffix.lower() in _AUDIO_EXTS for s in n["sounds"])
    )

    return {
        "token": token,
        "deck_name": title,
        "note_count": len(notes),
        "fields": field_names,
        "suggested_mapping": _detect_field_mapping(field_names, notes),
        "sample_rows": [n["fields"] for n in notes[:5]],
        "has_audio_media": notes_with_audio > 0,
        "notes_with_audio": notes_with_audio,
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
) -> dict:
    settings = get_settings()
    safe_token = re.sub(r"[^a-fA-F0-9]", "", token)
    tmp_path = settings.tmp_imports_dir / f"{safe_token}.apkg"
    if not tmp_path.is_file():
        raise FileNotFoundError("Import preview expired or not found. Please upload the .apkg file again.")

    try:
        _deck_name, _field_names, notes, media_map = _read_anki_data(tmp_path)
        rev_media = {v: k for k, v in media_map.items()}

        now = utc_now_iso()
        with db_session() as conn:
            cur = conn.execute(
                """
                INSERT INTO study_sets (title, description, source_type, created_at, updated_at)
                VALUES (?, ?, 'apkg', ?, ?)
                """,
                (title.strip(), description.strip(), now, now),
            )
            set_id = cur.lastrowid

            extracted_audio_dir = settings.imported_audio_dir / str(set_id)
            imported_count = 0
            audio_count = 0

            with zipfile.ZipFile(tmp_path, "r") as zf:
                zip_names = set(zf.namelist())
                for note in notes:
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

                    imported_audio_rel: Optional[str] = None
                    if import_audio and note["sounds"]:
                        for snd_name in note["sounds"]:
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

                    conn.execute(
                        """
                        INSERT INTO cards
                            (set_id, korean, english, romanization, example, note, imported_audio_path, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (set_id, korean, english, roman, example, extra_note, imported_audio_rel, now),
                    )
                    imported_count += 1

            if imported_count == 0:
                conn.rollback()
                raise ValueError("No valid Korean/English rows found with the selected column mapping.")

        return {
            "set_id": set_id,
            "title": title.strip(),
            "imported_cards": imported_count,
            "imported_audio_files": audio_count,
        }
    finally:
        tmp_path.unlink(missing_ok=True)
