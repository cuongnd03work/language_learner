from __future__ import annotations

import json
import sqlite3
from fastapi import APIRouter, HTTPException, Query

from config import get_settings
from db import db_session, utc_now_iso
from models import (
    DictionaryExportSetRequest,
    DictionaryLookupUpdate,
    DictionaryRecordRequest,
)
from providers.dictionary.base import DictionaryEntry
from providers.dictionary.factory import get_dictionary_provider, get_dictionary_status
from providers.dictionary.kaikki import has_hangul
from providers.dictionary.llm_fallback import lookup_with_llm_fallback

router = APIRouter(prefix="/api/dictionary", tags=["dictionary"])


def _find_existing_sets(conn: sqlite3.Connection, words: list[str]) -> dict[str, list[dict]]:
    cleaned = sorted({w.strip() for w in words if w and w.strip()})
    if not cleaned:
        return {}
    placeholders = ",".join("?" for _ in cleaned)
    rows = conn.execute(
        f"""
        SELECT c.id AS card_id, TRIM(c.korean) AS korean, s.id AS set_id, s.title AS set_title
        FROM cards c
        JOIN study_sets s ON s.id = c.set_id
        WHERE TRIM(c.korean) IN ({placeholders})
        ORDER BY s.id ASC, c.id ASC
        """,
        cleaned,
    ).fetchall()
    mapping: dict[str, list[dict]] = {}
    seen_pairs: set[tuple[str, int]] = set()
    for r in rows:
        k = str(r["korean"])
        sid = int(r["set_id"])
        if (k, sid) in seen_pairs:
            continue
        seen_pairs.add((k, sid))
        mapping.setdefault(k, []).append(
            {
                "set_id": sid,
                "set_title": str(r["set_title"]),
                "card_id": int(r["card_id"]),
            }
        )
    return mapping


def _parse_lookup_row(row: sqlite3.Row, existing_map: dict[str, list[dict]] | None = None) -> dict:
    word = str(row["word"])
    try:
        defs = json.loads(row["definitions_json"] or "[]")
    except Exception:
        defs = []
    return {
        "id": int(row["id"]),
        "word": word,
        "query_last": str(row["query_last"] or ""),
        "pos": str(row["pos"] or ""),
        "definition_en": str(row["definition_en"] or ""),
        "definitions": [str(d) for d in defs if d],
        "romanization": str(row["romanization"] or ""),
        "hanja": str(row["hanja"] or ""),
        "level": str(row["level"] or ""),
        "example_ko": str(row["example_ko"] or ""),
        "example_en": str(row["example_en"] or ""),
        "source": str(row["source"] or ""),
        "lookup_count": int(row["lookup_count"] or 1),
        "status": str(row["status"] or "inbox"),
        "saved_set_id": row["saved_set_id"],
        "first_looked_up_at": str(row["first_looked_up_at"] or ""),
        "last_looked_up_at": str(row["last_looked_up_at"] or ""),
        "existing_sets": (existing_map or {}).get(word, []),
    }


def _upsert_lookup(
    conn: sqlite3.Connection,
    word: str,
    query_last: str,
    pos: str,
    definitions: list[str],
    romanization: str,
    hanja: str,
    level: str,
    example_ko: str,
    example_en: str,
    source: str,
) -> dict:
    w = word.strip()
    defs = [str(d).strip() for d in definitions if str(d).strip()][:5]
    def_en = "; ".join(defs[:2]) if defs else ""
    now = utc_now_iso()

    existing = conn.execute(
        "SELECT * FROM dictionary_lookups WHERE word = ?",
        (w,),
    ).fetchone()
    if existing:
        next_status = str(existing["status"])
        if next_status == "ignored":
            next_status = "inbox"
        conn.execute(
            """
            UPDATE dictionary_lookups
            SET query_last = ?,
                pos = CASE WHEN ? != '' THEN ? ELSE pos END,
                definition_en = CASE WHEN definition_en = '' AND ? != '' THEN ? ELSE definition_en END,
                definitions_json = CASE WHEN ? != '[]' THEN ? ELSE definitions_json END,
                romanization = CASE WHEN romanization = '' AND ? != '' THEN ? ELSE romanization END,
                hanja = CASE WHEN hanja = '' AND ? != '' THEN ? ELSE hanja END,
                level = CASE WHEN level = '' AND ? != '' THEN ? ELSE level END,
                example_ko = CASE WHEN example_ko = '' AND ? != '' THEN ? ELSE example_ko END,
                example_en = CASE WHEN example_en = '' AND ? != '' THEN ? ELSE example_en END,
                source = CASE WHEN ? != '' THEN ? ELSE source END,
                lookup_count = lookup_count + 1,
                status = ?,
                last_looked_up_at = ?
            WHERE id = ?
            """,
            (
                query_last,
                pos, pos,
                def_en, def_en,
                json.dumps(defs, ensure_ascii=False), json.dumps(defs, ensure_ascii=False),
                romanization, romanization,
                hanja, hanja,
                level, level,
                example_ko, example_ko,
                example_en, example_en,
                source, source,
                next_status,
                now,
                existing["id"],
            ),
        )
        row = conn.execute("SELECT * FROM dictionary_lookups WHERE id = ?", (existing["id"],)).fetchone()
    else:
        cur = conn.execute(
            """
            INSERT INTO dictionary_lookups (
                word, query_last, pos, definition_en, definitions_json,
                romanization, hanja, level, example_ko, example_en,
                source, lookup_count, status, saved_set_id,
                first_looked_up_at, last_looked_up_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'inbox', NULL, ?, ?)
            """,
            (
                w,
                query_last,
                pos,
                def_en,
                json.dumps(defs, ensure_ascii=False),
                romanization,
                hanja,
                level,
                example_ko,
                example_en,
                source,
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM dictionary_lookups WHERE id = ?", (cur.lastrowid,)).fetchone()

    existing_map = _find_existing_sets(conn, [w])
    return _parse_lookup_row(row, existing_map)


@router.get("/status")
def dictionary_status() -> dict:
    status = get_dictionary_status()
    with db_session() as conn:
        inbox_count = int(
            conn.execute("SELECT COUNT(*) FROM dictionary_lookups WHERE status = 'inbox'").fetchone()[0]
        )
        total_lookups = int(
            conn.execute("SELECT COUNT(*) FROM dictionary_lookups").fetchone()[0]
        )
    status["inbox_count"] = inbox_count
    status["total_lookups"] = total_lookups
    return status


@router.get("/lookup")
async def lookup_dictionary(
    q: str = Query(..., min_length=1, max_length=100),
    record: bool = Query(True),
    use_llm_fallback: bool = Query(True),
    limit: int = Query(8, ge=1, le=20),
) -> dict:
    query = q.strip()
    if not query:
        return {"query": "", "provider": "", "results": [], "recorded_lookup": None, "fallback_used": False}

    settings = get_settings()
    provider = get_dictionary_provider()
    entries: list[DictionaryEntry] = provider.lookup(query, limit=limit)
    fallback_used = False

    if not entries and use_llm_fallback and settings.dictionary_llm_fallback:
        entries = await lookup_with_llm_fallback(query)
        fallback_used = bool(entries)

    recorded_lookup = None
    with db_session() as conn:
        existing_map = _find_existing_sets(conn, [e.word for e in entries])
        if record and entries and has_hangul(query):
            top = entries[0]
            ex0 = top.examples[0] if top.examples else {}
            recorded_lookup = _upsert_lookup(
                conn,
                word=top.word,
                query_last=query,
                pos=top.pos,
                definitions=top.definitions,
                romanization=top.romanization,
                hanja=top.hanja,
                level=top.level,
                example_ko=str(ex0.get("ko") or ""),
                example_en=str(ex0.get("en") or ""),
                source=top.source,
            )

        results = []
        words_to_check = list({e.word for e in entries})
        tracked_counts: dict[str, tuple[int, str]] = {}
        if words_to_check:
            ph = ",".join("?" for _ in words_to_check)
            t_rows = conn.execute(
                f"SELECT word, lookup_count, status FROM dictionary_lookups WHERE word IN ({ph})",
                words_to_check,
            ).fetchall()
            for tr in t_rows:
                tracked_counts[str(tr["word"])] = (int(tr["lookup_count"]), str(tr["status"]))

        for e in entries:
            d = e.to_dict()
            d["existing_sets"] = existing_map.get(e.word, [])
            if e.word in tracked_counts:
                d["tracked_count"], d["tracked_status"] = tracked_counts[e.word]
            else:
                d["tracked_count"], d["tracked_status"] = 0, None
            results.append(d)

    return {
        "query": query,
        "provider": provider.name,
        "provider_ready": provider.is_ready(),
        "results": results,
        "recorded_lookup": recorded_lookup,
        "fallback_used": fallback_used,
    }


@router.post("/lookups/record")
def record_lookup(payload: DictionaryRecordRequest) -> dict:
    with db_session() as conn:
        return _upsert_lookup(
            conn,
            word=payload.word,
            query_last=payload.query or payload.word,
            pos=payload.pos,
            definitions=payload.definitions,
            romanization=payload.romanization,
            hanja=payload.hanja,
            level=payload.level,
            example_ko=payload.example_ko,
            example_en=payload.example_en,
            source=payload.source,
        )


@router.get("/lookups")
def list_lookups(
    status: str = Query("inbox"),
    sort: str = Query("frequent"),
    limit: int = Query(200, ge=1, le=500),
) -> list[dict]:
    order_sql = (
        "lookup_count DESC, last_looked_up_at DESC"
        if sort == "frequent"
        else "last_looked_up_at DESC, lookup_count DESC"
    )
    with db_session() as conn:
        if status in {"inbox", "saved", "ignored"}:
            rows = conn.execute(
                f"SELECT * FROM dictionary_lookups WHERE status = ? ORDER BY {order_sql} LIMIT ?",
                (status, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                f"SELECT * FROM dictionary_lookups ORDER BY {order_sql} LIMIT ?",
                (limit,),
            ).fetchall()
        existing_map = _find_existing_sets(conn, [str(r["word"]) for r in rows])
        return [_parse_lookup_row(r, existing_map) for r in rows]


@router.patch("/lookups/{lookup_id}")
def update_lookup(lookup_id: int, payload: DictionaryLookupUpdate) -> dict:
    with db_session() as conn:
        row = conn.execute("SELECT * FROM dictionary_lookups WHERE id = ?", (lookup_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lookup entry not found.")
        next_status = payload.status if payload.status is not None else str(row["status"])
        next_def = payload.definition_en.strip() if payload.definition_en is not None else str(row["definition_en"])
        conn.execute(
            "UPDATE dictionary_lookups SET status = ?, definition_en = ? WHERE id = ?",
            (next_status, next_def, lookup_id),
        )
        updated = conn.execute("SELECT * FROM dictionary_lookups WHERE id = ?", (lookup_id,)).fetchone()
        existing_map = _find_existing_sets(conn, [str(updated["word"])])
        return _parse_lookup_row(updated, existing_map)


@router.delete("/lookups/{lookup_id}")
def delete_lookup(lookup_id: int) -> dict:
    with db_session() as conn:
        cur = conn.execute("DELETE FROM dictionary_lookups WHERE id = ?", (lookup_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Lookup entry not found.")
    return {"deleted": True, "id": lookup_id}


@router.post("/export-set")
def export_lookups_to_set(payload: DictionaryExportSetRequest) -> dict:
    unique_ids = list(dict.fromkeys(payload.lookup_ids))
    ph = ",".join("?" for _ in unique_ids)
    now = utc_now_iso()

    with db_session() as conn:
        rows = conn.execute(
            f"SELECT * FROM dictionary_lookups WHERE id IN ({ph}) ORDER BY lookup_count DESC, last_looked_up_at DESC",
            unique_ids,
        ).fetchall()
        if not rows:
            raise HTTPException(status_code=400, detail="No matching lookup words found.")

        if payload.mode == "existing_set":
            if not payload.target_set_id:
                raise HTTPException(status_code=400, detail="target_set_id is required for existing_set mode.")
            s_row = conn.execute("SELECT id, title FROM study_sets WHERE id = ?", (payload.target_set_id,)).fetchone()
            if not s_row:
                raise HTTPException(status_code=404, detail="Target study set not found.")
            set_id = int(s_row["id"])
            set_title = str(s_row["title"])
        else:
            title = (payload.set_title or "").strip() or f"Dictionary Words ({now[:10]})"
            cur = conn.execute(
                """
                INSERT INTO study_sets (title, description, source_type, created_at, updated_at)
                VALUES (?, ?, 'dictionary', ?, ?)
                """,
                (title, payload.set_description.strip(), now, now),
            )
            set_id = int(cur.lastrowid)
            set_title = title
            if payload.folder_id:
                conn.execute(
                    "INSERT OR IGNORE INTO folder_sets (folder_id, set_id, added_at) VALUES (?, ?, ?)",
                    (payload.folder_id, set_id, now),
                )

        # Insert ALL selected words — duplicates are already surfaced as info badges; user decides!
        for r in rows:
            note_parts = []
            if r["pos"]:
                note_parts.append(str(r["pos"]))
            if r["hanja"]:
                note_parts.append(str(r["hanja"]))
            if r["level"]:
                note_parts.append(str(r["level"]))
            note = " · ".join(note_parts)
            conn.execute(
                """
                INSERT INTO cards (
                    set_id, korean, english, romanization, example, note, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    set_id,
                    str(r["word"]).strip(),
                    str(r["definition_en"]).strip() or "(no definition)",
                    str(r["romanization"]).strip(),
                    str(r["example_ko"]).strip(),
                    note,
                    now,
                ),
            )

        conn.execute(
            f"UPDATE dictionary_lookups SET status = 'saved', saved_set_id = ? WHERE id IN ({ph})",
            [set_id, *unique_ids],
        )

    return {
        "set_id": set_id,
        "title": set_title,
        "added_count": len(rows),
    }
