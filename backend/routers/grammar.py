from __future__ import annotations

import json
import logging
import re
from fastapi import APIRouter, HTTPException

from db import db_session, parse_grammar_row, utc_now_iso
from models import (
    GrammarGenerateExercisesRequest,
    GrammarLessonCreate,
    GrammarLessonUpdate,
)
from services.grammar import generate_grammar_exercises

router = APIRouter(prefix="/api/grammar", tags=["grammar"])
logger = logging.getLogger("koriflow.grammar")


def _attach_linked_set_title(conn, d: dict) -> dict:
    sid = d.get("linked_set_id")
    if sid:
        row = conn.execute("SELECT title FROM study_sets WHERE id = ?", (sid,)).fetchone()
        d["linked_set_title"] = str(row["title"]) if row else None
    else:
        d["linked_set_title"] = None
    return d


def _chapter_sort_key(item: dict) -> tuple[int, int, int]:
    m = re.search(r"(\d+)-(\d+)", str(item.get("chapter") or ""))
    if m:
        return (int(m.group(1)), int(m.group(2)), int(item.get("id") or 0))
    return (999, 999, int(item.get("id") or 0))


@router.get("")
def list_grammar_lessons() -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM grammar_lessons ORDER BY id ASC"
        ).fetchall()
        lessons = [_attach_linked_set_title(conn, parse_grammar_row(r)) for r in rows]
        lessons.sort(key=_chapter_sort_key)
        return lessons


@router.get("/{lesson_id}")
def get_grammar_lesson(lesson_id: int) -> dict:
    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM grammar_lessons WHERE id = ?", (lesson_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Grammar lesson not found.")
        return _attach_linked_set_title(conn, parse_grammar_row(row))


@router.post("")
def create_grammar_lesson(payload: GrammarLessonCreate) -> dict:
    now = utc_now_iso()
    guide = payload.guide or {}
    exercises = payload.exercises or {
        "conjugation_tables": [],
        "dialogue_word_bank": [],
        "dialogue_completions": [],
        "contrastive_choices": [],
    }
    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO grammar_lessons (
                title, chapter, level, summary,
                guide_json, exercises_json, linked_set_id,
                mastered, completed_steps_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, '[]', ?, ?)
            """,
            (
                payload.title.strip(),
                payload.chapter.strip(),
                payload.level.strip() or "TOPIK 1",
                payload.summary.strip(),
                json.dumps(guide, ensure_ascii=False),
                json.dumps(exercises, ensure_ascii=False),
                payload.linked_set_id,
                now,
                now,
            ),
        )
        row = conn.execute(
            "SELECT * FROM grammar_lessons WHERE id = ?", (cur.lastrowid,)
        ).fetchone()
        return _attach_linked_set_title(conn, parse_grammar_row(row))


@router.patch("/{lesson_id}")
def update_grammar_lesson(lesson_id: int, payload: GrammarLessonUpdate) -> dict:
    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM grammar_lessons WHERE id = ?", (lesson_id,)
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Grammar lesson not found.")

        parsed = parse_grammar_row(existing)
        title = payload.title.strip() if payload.title is not None else parsed["title"]
        chapter = payload.chapter.strip() if payload.chapter is not None else parsed["chapter"]
        level = payload.level.strip() if payload.level is not None else parsed["level"]
        summary = payload.summary.strip() if payload.summary is not None else parsed["summary"]
        guide = payload.guide if payload.guide is not None else parsed["guide"]
        exercises = payload.exercises if payload.exercises is not None else parsed["exercises"]
        linked_set_id = (
            payload.linked_set_id
            if "linked_set_id" in payload.model_fields_set
            else parsed["linked_set_id"]
        )
        completed_steps = (
            payload.completed_steps
            if payload.completed_steps is not None
            else parsed["completed_steps"]
        )
        mastered = (
            int(payload.mastered)
            if payload.mastered is not None
            else int(len(set(completed_steps) & {"step1", "step2", "step3"}) >= 3)
        )

        conn.execute(
            """
            UPDATE grammar_lessons
            SET title = ?, chapter = ?, level = ?, summary = ?,
                guide_json = ?, exercises_json = ?, linked_set_id = ?,
                completed_steps_json = ?, mastered = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                title,
                chapter,
                level,
                summary,
                json.dumps(guide, ensure_ascii=False),
                json.dumps(exercises, ensure_ascii=False),
                linked_set_id,
                json.dumps(sorted(set(completed_steps)), ensure_ascii=False),
                mastered,
                utc_now_iso(),
                lesson_id,
            ),
        )
        row = conn.execute(
            "SELECT * FROM grammar_lessons WHERE id = ?", (lesson_id,)
        ).fetchone()
        return _attach_linked_set_title(conn, parse_grammar_row(row))


@router.delete("/{lesson_id}")
def delete_grammar_lesson(lesson_id: int) -> dict:
    with db_session() as conn:
        existing = conn.execute(
            "SELECT id FROM grammar_lessons WHERE id = ?", (lesson_id,)
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Grammar lesson not found.")
        conn.execute("DELETE FROM grammar_lessons WHERE id = ?", (lesson_id,))
    return {"deleted": True, "lesson_id": lesson_id}


_EXERCISE_LIST_KEYS = (
    "conjugation_tables",
    "fill_blanks",
    "sentence_builders",
    "dialogue_completions",
    "contrastive_choices",
)


def _is_generated(item: dict) -> bool:
    return isinstance(item, dict) and str(item.get("source") or "").strip().lower() == "generated"


def _merge_generated_exercises(existing: dict, generated: dict, mode: str) -> dict:
    """Always preserve non-generated (workbook/user/textbook) drills on top.

    mode == "replace" replaces ONLY previously generated drills.
    mode == "append" keeps previously generated drills and appends new ones.
    """
    cur_ex = existing if isinstance(existing, dict) else {}
    gen_ex = generated if isinstance(generated, dict) else {}

    merged: dict = {
        "fill_word_bank": list(cur_ex.get("fill_word_bank") or [])
        or list(gen_ex.get("fill_word_bank") or []),
        "dialogue_word_bank": list(cur_ex.get("dialogue_word_bank") or [])
        or list(gen_ex.get("dialogue_word_bank") or []),
    }
    if cur_ex.get("dialogue_example"):
        merged["dialogue_example"] = cur_ex["dialogue_example"]

    for key in _EXERCISE_LIST_KEYS:
        cur_list = list(cur_ex.get(key) or [])
        base_items = [x for x in cur_list if not _is_generated(x)]
        prev_gen = [x for x in cur_list if _is_generated(x)]
        new_gen = [
            {**x, "source": "generated"} if isinstance(x, dict) and not x.get("source") else x
            for x in (gen_ex.get(key) or [])
        ]
        if mode == "append":
            merged[key] = base_items + prev_gen + new_gen
        else:
            merged[key] = base_items + new_gen

    cur_mc = cur_ex.get("match_and_combine")
    gen_mc = gen_ex.get("match_and_combine")
    if isinstance(cur_mc, dict) and cur_mc.get("pairs"):
        cur_pairs = list(cur_mc.get("pairs") or [])
        base_pairs = [p for p in cur_pairs if not _is_generated(p)]
        prev_gen_pairs = [p for p in cur_pairs if _is_generated(p)]
        new_gen_pairs = (
            [
                {**p, "source": "generated"} if isinstance(p, dict) and not p.get("source") else p
                for p in (gen_mc.get("pairs") or [])
            ]
            if isinstance(gen_mc, dict)
            else []
        )
        next_pairs = base_pairs + (prev_gen_pairs + new_gen_pairs if mode == "append" else new_gen_pairs)
        merged["match_and_combine"] = (
            {
                "title": cur_mc.get("title") or (gen_mc.get("title") if isinstance(gen_mc, dict) else "Match and combine into one sentence"),
                "example_pair": cur_mc.get("example_pair") or (gen_mc.get("example_pair") if isinstance(gen_mc, dict) else None),
                "pairs": next_pairs,
            }
            if next_pairs
            else None
        )
    elif isinstance(gen_mc, dict) and gen_mc.get("pairs"):
        merged["match_and_combine"] = {
            **gen_mc,
            "pairs": [
                {**p, "source": "generated"} if isinstance(p, dict) and not p.get("source") else p
                for p in (gen_mc.get("pairs") or [])
            ],
        }
    else:
        merged["match_and_combine"] = None

    return merged


def _strip_generated_exercises(existing: dict) -> dict:
    cur_ex = existing if isinstance(existing, dict) else {}
    cleaned: dict = {
        "fill_word_bank": list(cur_ex.get("fill_word_bank") or []),
        "dialogue_word_bank": list(cur_ex.get("dialogue_word_bank") or []),
    }
    if cur_ex.get("dialogue_example"):
        cleaned["dialogue_example"] = cur_ex["dialogue_example"]

    for key in _EXERCISE_LIST_KEYS:
        cleaned[key] = [x for x in (cur_ex.get(key) or []) if not _is_generated(x)]

    cur_mc = cur_ex.get("match_and_combine")
    if isinstance(cur_mc, dict) and cur_mc.get("pairs"):
        kept_pairs = [p for p in cur_mc["pairs"] if not _is_generated(p)]
        cleaned["match_and_combine"] = (
            {
                "title": cur_mc.get("title") or "Match and combine into one sentence",
                "example_pair": cur_mc.get("example_pair"),
                "pairs": kept_pairs,
            }
            if kept_pairs
            else None
        )
    else:
        cleaned["match_and_combine"] = None

    return cleaned


@router.post("/{lesson_id}/generate-exercises")
async def generate_exercises_endpoint(
    lesson_id: int, payload: GrammarGenerateExercisesRequest
) -> dict:
    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM grammar_lessons WHERE id = ?", (lesson_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Grammar lesson not found.")
        lesson = parse_grammar_row(row)
        set_id = payload.linked_set_id if payload.linked_set_id is not None else lesson.get("linked_set_id")
        vocab_cards: list[dict] = []
        if set_id:
            card_rows = conn.execute(
                "SELECT korean, english FROM cards WHERE set_id = ? ORDER BY RANDOM() LIMIT 15",
                (set_id,),
            ).fetchall()
            vocab_cards = [dict(c) for c in card_rows]

    try:
        generated = await generate_grammar_exercises(lesson, vocab_cards)
    except Exception as exc:
        logger.exception("Failed to generate grammar exercises for lesson %s", lesson_id)
        raise HTTPException(status_code=500, detail=f"Exercise generation failed: {exc}") from exc

    merged = _merge_generated_exercises(lesson.get("exercises") or {}, generated, payload.mode)

    with db_session() as conn:
        conn.execute(
            """
            UPDATE grammar_lessons
            SET exercises_json = ?, linked_set_id = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                json.dumps(merged, ensure_ascii=False),
                set_id,
                utc_now_iso(),
                lesson_id,
            ),
        )
        updated = conn.execute(
            "SELECT * FROM grammar_lessons WHERE id = ?", (lesson_id,)
        ).fetchone()
        return _attach_linked_set_title(conn, parse_grammar_row(updated))


@router.delete("/{lesson_id}/generated-exercises")
def clear_generated_exercises_endpoint(lesson_id: int) -> dict:
    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM grammar_lessons WHERE id = ?", (lesson_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Grammar lesson not found.")
        lesson = parse_grammar_row(row)
        cleaned = _strip_generated_exercises(lesson.get("exercises") or {})
        conn.execute(
            """
            UPDATE grammar_lessons
            SET exercises_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                json.dumps(cleaned, ensure_ascii=False),
                utc_now_iso(),
                lesson_id,
            ),
        )
        updated = conn.execute(
            "SELECT * FROM grammar_lessons WHERE id = ?", (lesson_id,)
        ).fetchone()
        return _attach_linked_set_title(conn, parse_grammar_row(updated))
