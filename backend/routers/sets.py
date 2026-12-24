from __future__ import annotations

import shutil
from fastapi import APIRouter, File, HTTPException, UploadFile

from config import get_settings
from db import db_session, row_to_dict, utc_now_iso
from models import (
    ApkgCommitRequest,
    CardCreate,
    CardUpdate,
    PregenerateAudioRequest,
    StudySetCreate,
    StudySetUpdate,
    TextImportRequest,
)
from services.apkg import commit_apkg_import, preview_apkg
from services.audio import get_or_create_word_audio

router = APIRouter(prefix="/api", tags=["sets"])


def _fetch_set_with_stats(conn, set_id: int) -> dict | None:
    row = conn.execute(
        """
        SELECT
            s.*,
            COUNT(c.id) AS card_count,
            SUM(CASE WHEN c.mastery_status = 'mastered' THEN 1 ELSE 0 END) AS mastered_count,
            SUM(CASE WHEN c.mastery_status = 'learning' THEN 1 ELSE 0 END) AS learning_count,
            COALESCE(SUM(c.listening_correct), 0) AS listening_correct_total,
            COALESCE(SUM(c.listening_wrong), 0) AS listening_wrong_total,
            (SELECT COUNT(*) FROM podcasts p WHERE p.set_id = s.id) AS podcast_count
        FROM study_sets s
        LEFT JOIN cards c ON c.set_id = s.id
        WHERE s.id = ?
        GROUP BY s.id
        """,
        (set_id,),
    ).fetchone()
    if not row:
        return None
    d = row_to_dict(row)
    d["card_count"] = int(d["card_count"] or 0)
    d["mastered_count"] = int(d["mastered_count"] or 0)
    d["learning_count"] = int(d["learning_count"] or 0)
    d["podcast_count"] = int(d["podcast_count"] or 0)
    total_l = int(d["listening_correct_total"] or 0) + int(d["listening_wrong_total"] or 0)
    d["listening_accuracy"] = (
        round((int(d["listening_correct_total"]) / total_l) * 100) if total_l > 0 else None
    )
    return d


@router.get("/sets")
def list_sets() -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT
                s.*,
                COUNT(c.id) AS card_count,
                SUM(CASE WHEN c.mastery_status = 'mastered' THEN 1 ELSE 0 END) AS mastered_count,
                SUM(CASE WHEN c.mastery_status = 'learning' THEN 1 ELSE 0 END) AS learning_count,
                COALESCE(SUM(c.listening_correct), 0) AS listening_correct_total,
                COALESCE(SUM(c.listening_wrong), 0) AS listening_wrong_total,
                (SELECT COUNT(*) FROM podcasts p WHERE p.set_id = s.id) AS podcast_count
            FROM study_sets s
            LEFT JOIN cards c ON c.set_id = s.id
            GROUP BY s.id
            ORDER BY s.updated_at DESC, s.id DESC
            """
        ).fetchall()
        results = []
        for row in rows:
            d = row_to_dict(row)
            d["card_count"] = int(d["card_count"] or 0)
            d["mastered_count"] = int(d["mastered_count"] or 0)
            d["learning_count"] = int(d["learning_count"] or 0)
            d["podcast_count"] = int(d["podcast_count"] or 0)
            total_l = int(d["listening_correct_total"] or 0) + int(d["listening_wrong_total"] or 0)
            d["listening_accuracy"] = (
                round((int(d["listening_correct_total"]) / total_l) * 100) if total_l > 0 else None
            )
            results.append(d)
        return results


@router.post("/sets")
def create_set(payload: StudySetCreate) -> dict:
    now = utc_now_iso()
    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO study_sets (title, description, source_type, created_at, updated_at)
            VALUES (?, ?, 'manual', ?, ?)
            """,
            (payload.title.strip(), payload.description.strip(), now, now),
        )
        set_data = _fetch_set_with_stats(conn, cur.lastrowid)
        set_data["cards"] = []
        return set_data


@router.get("/sets/{set_id}")
def get_set(set_id: int) -> dict:
    with db_session() as conn:
        set_data = _fetch_set_with_stats(conn, set_id)
        if not set_data:
            raise HTTPException(status_code=404, detail="Study set not found.")
        cards = conn.execute(
            "SELECT * FROM cards WHERE set_id = ? ORDER BY id ASC", (set_id,)
        ).fetchall()
        set_data["cards"] = [row_to_dict(c) for c in cards]
        return set_data


@router.patch("/sets/{set_id}")
def update_set(set_id: int, payload: StudySetUpdate) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM study_sets WHERE id = ?", (set_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Study set not found.")
        title = payload.title.strip() if payload.title is not None else existing["title"]
        desc = payload.description.strip() if payload.description is not None else existing["description"]
        conn.execute(
            "UPDATE study_sets SET title = ?, description = ?, updated_at = ? WHERE id = ?",
            (title, desc, utc_now_iso(), set_id),
        )
        return _fetch_set_with_stats(conn, set_id)


@router.delete("/sets/{set_id}")
def delete_set(set_id: int) -> dict:
    settings = get_settings()
    with db_session() as conn:
        existing = conn.execute("SELECT id FROM study_sets WHERE id = ?", (set_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Study set not found.")
        podcast_rows = conn.execute(
            "SELECT audio_path FROM podcasts WHERE set_id = ?", (set_id,)
        ).fetchall()
        conn.execute("DELETE FROM study_sets WHERE id = ?", (set_id,))

    for row in podcast_rows:
        p_path = settings.data_path / row["audio_path"]
        if p_path.is_file():
            p_path.unlink(missing_ok=True)
    imported_dir = settings.imported_audio_dir / str(set_id)
    if imported_dir.is_dir():
        shutil.rmtree(imported_dir, ignore_errors=True)
    return {"deleted": True, "set_id": set_id}


@router.post("/sets/{set_id}/cards")
def add_card(set_id: int, payload: CardCreate) -> dict:
    now = utc_now_iso()
    with db_session() as conn:
        if not conn.execute("SELECT id FROM study_sets WHERE id = ?", (set_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Study set not found.")
        cur = conn.execute(
            """
            INSERT INTO cards (set_id, korean, english, romanization, example, note, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                set_id,
                payload.korean.strip(),
                payload.english.strip(),
                payload.romanization.strip(),
                payload.example.strip(),
                payload.note.strip(),
                now,
            ),
        )
        conn.execute("UPDATE study_sets SET updated_at = ? WHERE id = ?", (now, set_id))
        row = conn.execute("SELECT * FROM cards WHERE id = ?", (cur.lastrowid,)).fetchone()
        return row_to_dict(row)


@router.patch("/cards/{card_id}")
def update_card(card_id: int, payload: CardUpdate) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Card not found.")
        korean = payload.korean.strip() if payload.korean is not None else existing["korean"]
        english = payload.english.strip() if payload.english is not None else existing["english"]
        roman = payload.romanization.strip() if payload.romanization is not None else existing["romanization"]
        example = payload.example.strip() if payload.example is not None else existing["example"]
        note = payload.note.strip() if payload.note is not None else existing["note"]
        mastery = payload.mastery_status if payload.mastery_status is not None else existing["mastery_status"]
        conn.execute(
            """
            UPDATE cards
            SET korean = ?, english = ?, romanization = ?, example = ?, note = ?, mastery_status = ?
            WHERE id = ?
            """,
            (korean, english, roman, example, note, mastery, card_id),
        )
        conn.execute(
            "UPDATE study_sets SET updated_at = ? WHERE id = ?",
            (utc_now_iso(), existing["set_id"]),
        )
        row = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
        return row_to_dict(row)


@router.delete("/cards/{card_id}")
def delete_card(card_id: int) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT set_id FROM cards WHERE id = ?", (card_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Card not found.")
        conn.execute("DELETE FROM cards WHERE id = ?", (card_id,))
        conn.execute(
            "UPDATE study_sets SET updated_at = ? WHERE id = ?",
            (utc_now_iso(), existing["set_id"]),
        )
    return {"deleted": True, "card_id": card_id}


def _resolve_delimiter(choice: str, custom: str) -> str:
    c = choice.lower()
    if c == "tab":
        return "\t"
    if c == "comma":
        return ","
    if c == "dash":
        return " - "
    if c == "custom" and custom:
        return custom
    return "\t"


@router.post("/sets/import/text")
def import_text_set(payload: TextImportRequest) -> dict:
    delim = _resolve_delimiter(payload.term_delimiter, payload.custom_delimiter)
    parsed_cards: list[tuple[str, str, str]] = []
    for raw_line in payload.raw_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if delim in line:
            parts = [p.strip() for p in line.split(delim)]
        elif "\t" in line:
            parts = [p.strip() for p in line.split("\t")]
        elif " - " in line:
            parts = [p.strip() for p in line.split(" - ")]
        elif "," in line:
            parts = [p.strip() for p in line.split(",")]
        else:
            continue
        if len(parts) < 2:
            continue
        col_a, col_b = parts[0], parts[1]
        col_c = parts[2] if len(parts) >= 3 else ""
        if payload.swap_columns:
            ko, en = col_b, col_a
        else:
            ko, en = col_a, col_b
        if ko and en:
            parsed_cards.append((ko, en, col_c))

    if not parsed_cards:
        raise HTTPException(
            status_code=400,
            detail="Could not parse any valid term/meaning pairs. Check the delimiter and format.",
        )

    now = utc_now_iso()
    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO study_sets (title, description, source_type, created_at, updated_at)
            VALUES (?, ?, 'text', ?, ?)
            """,
            (payload.title.strip(), payload.description.strip(), now, now),
        )
        set_id = cur.lastrowid
        conn.executemany(
            """
            INSERT INTO cards (set_id, korean, english, romanization, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            [(set_id, ko, en, rom, now) for ko, en, rom in parsed_cards],
        )
    return {"set_id": set_id, "title": payload.title.strip(), "imported_cards": len(parsed_cards)}


@router.post("/sets/import/apkg/preview")
async def apkg_preview_endpoint(file: UploadFile = File(...)) -> dict:
    filename = file.filename or "deck.apkg"
    if not filename.lower().endswith(".apkg"):
        raise HTTPException(status_code=400, detail="Please upload a valid Anki .apkg file.")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    try:
        return preview_apkg(data, original_filename=filename)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to read .apkg file: {exc}") from exc


@router.post("/sets/import/apkg/commit")
def apkg_commit_endpoint(payload: ApkgCommitRequest) -> dict:
    try:
        return commit_apkg_import(
            token=payload.token,
            title=payload.title,
            description=payload.description,
            korean_field_idx=payload.korean_field_idx,
            english_field_idx=payload.english_field_idx,
            romanization_field_idx=payload.romanization_field_idx,
            example_field_idx=payload.example_field_idx,
            note_field_idx=payload.note_field_idx,
            import_audio=payload.import_audio,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/sets/{set_id}/pregenerate-audio")
def pregenerate_set_audio(set_id: int, payload: PregenerateAudioRequest = PregenerateAudioRequest()) -> dict:
    with db_session() as conn:
        if not conn.execute("SELECT id FROM study_sets WHERE id = ?", (set_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Study set not found.")
        cards = conn.execute(
            "SELECT id, korean, imported_audio_path FROM cards WHERE set_id = ? ORDER BY id ASC",
            (set_id,),
        ).fetchall()

    generated = 0
    cached = 0
    errors: list[str] = []
    for c in cards:
        try:
            _path, _mime, hit = get_or_create_word_audio(
                text=c["korean"],
                voice=payload.voice,
                lang="ko",
                speed=payload.speed,
                imported_audio_rel_path=c["imported_audio_path"],
                use_imported=True,
            )
            if hit:
                cached += 1
            else:
                generated += 1
        except Exception as exc:
            errors.append(f"{c['korean']}: {exc}")

    return {
        "total": len(cards),
        "generated": generated,
        "cached": cached,
        "errors": errors,
    }
