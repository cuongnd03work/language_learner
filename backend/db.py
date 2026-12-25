from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator

from config import get_settings


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_connection() -> sqlite3.Connection:
    settings = get_settings()
    settings.ensure_dirs()
    conn = sqlite3.connect(str(settings.db_path), timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS study_sets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    source_type TEXT NOT NULL DEFAULT 'manual',
    last_viewed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS folders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS folder_sets (
    folder_id INTEGER NOT NULL,
    set_id INTEGER NOT NULL,
    added_at TEXT NOT NULL,
    PRIMARY KEY (folder_id, set_id),
    FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE CASCADE,
    FOREIGN KEY (set_id) REFERENCES study_sets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    set_id INTEGER NOT NULL,
    korean TEXT NOT NULL,
    english TEXT NOT NULL,
    romanization TEXT NOT NULL DEFAULT '',
    example TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    imported_audio_path TEXT,
    mastery_status TEXT NOT NULL DEFAULT 'new' CHECK(mastery_status IN ('new', 'learning', 'mastered')),
    starred INTEGER NOT NULL DEFAULT 0,
    familiarity INTEGER NOT NULL DEFAULT 0,
    correct_count INTEGER NOT NULL DEFAULT 0,
    wrong_count INTEGER NOT NULL DEFAULT 0,
    listening_correct INTEGER NOT NULL DEFAULT 0,
    listening_wrong INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (set_id) REFERENCES study_sets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS podcasts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    set_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    podcast_type TEXT NOT NULL DEFAULT 'Conversational',
    speaker1_voice TEXT NOT NULL,
    speaker2_voice TEXT NOT NULL,
    speaker1_name TEXT NOT NULL DEFAULT 'Minji',
    speaker2_name TEXT NOT NULL DEFAULT 'Minjun',
    duration_setting TEXT NOT NULL DEFAULT 'Auto',
    level TEXT NOT NULL DEFAULT 'TOPIK 2',
    language_mode TEXT NOT NULL DEFAULT 'Korean',
    check_in_enabled INTEGER NOT NULL DEFAULT 0,
    audio_path TEXT NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    dialogue_json TEXT NOT NULL,
    check_in_json TEXT NOT NULL DEFAULT '[]',
    tts_provider TEXT NOT NULL DEFAULT '',
    llm_model TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (set_id) REFERENCES study_sets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS grammar_lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    chapter TEXT NOT NULL DEFAULT '',
    level TEXT NOT NULL DEFAULT 'TOPIK 1',
    summary TEXT NOT NULL DEFAULT '',
    guide_json TEXT NOT NULL DEFAULT '{}',
    exercises_json TEXT NOT NULL DEFAULT '{}',
    linked_set_id INTEGER,
    mastered INTEGER NOT NULL DEFAULT 0,
    completed_steps_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (linked_set_id) REFERENCES study_sets(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS dictionary_lookups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    word TEXT NOT NULL UNIQUE,
    query_last TEXT NOT NULL DEFAULT '',
    pos TEXT NOT NULL DEFAULT '',
    definition_en TEXT NOT NULL DEFAULT '',
    definitions_json TEXT NOT NULL DEFAULT '[]',
    romanization TEXT NOT NULL DEFAULT '',
    hanja TEXT NOT NULL DEFAULT '',
    level TEXT NOT NULL DEFAULT '',
    example_ko TEXT NOT NULL DEFAULT '',
    example_en TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT '',
    lookup_count INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'inbox',
    saved_set_id INTEGER,
    first_looked_up_at TEXT NOT NULL,
    last_looked_up_at TEXT NOT NULL,
    FOREIGN KEY (saved_set_id) REFERENCES study_sets(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_cards_set_id ON cards(set_id);
CREATE INDEX IF NOT EXISTS idx_podcasts_set_id ON podcasts(set_id);
CREATE INDEX IF NOT EXISTS idx_grammar_chapter ON grammar_lessons(chapter);
CREATE INDEX IF NOT EXISTS idx_dict_lookups_status ON dictionary_lookups(status);
CREATE INDEX IF NOT EXISTS idx_dict_lookups_count ON dictionary_lookups(lookup_count DESC);
"""

STARTER_DECK_CARDS = [
    ("안녕하세요", "Hello (polite)", "annyeonghaseyo", "안녕하세요, 만나서 반갑습니다."),
    ("감사합니다", "Thank you (formal)", "gamsahamnida", "도와주셔서 정말 감사합니다."),
    ("죄송합니다", "I am sorry (formal)", "joesonghamnida", "늦어서 죄송합니다."),
    ("물", "Water", "mul", "시원한 물 한 잔 주세요."),
    ("커피", "Coffee", "keopi", "아침마다 따뜻한 커피를 마셔요."),
    ("친구", "Friend", "chingu", "주말에 친구와 영화를 봤어요."),
    ("학교", "School", "hakgyo", "저는 매일 버스로 학교에 가요."),
    ("음식", "Food", "eumsik", "한국 음식은 정말 맛있어요."),
    ("시간", "Time", "sigan", "오늘 오후에 시간 있어요?"),
    ("공부하다", "To study", "gongbuhada", "도서관에서 한국어를 공부해요."),
    ("만나다", "To meet", "mannada", "카페에서 친구를 만나요."),
    ("좋아하다", "To like", "joahada", "저는 매운 음식을 좋아해요."),
]


def _migrate_cards_table(conn: sqlite3.Connection) -> None:
    cols = {r[1] for r in conn.execute("PRAGMA table_info(cards)").fetchall()}
    if "starred" not in cols:
        conn.execute("ALTER TABLE cards ADD COLUMN starred INTEGER NOT NULL DEFAULT 0;")
    if "familiarity" not in cols:
        conn.execute("ALTER TABLE cards ADD COLUMN familiarity INTEGER NOT NULL DEFAULT 0;")
        conn.execute(
            """
            UPDATE cards
            SET familiarity = CASE mastery_status
                WHEN 'mastered' THEN 2
                WHEN 'learning' THEN 1
                ELSE 0
            END
            """
        )


def _migrate_study_sets_table(conn: sqlite3.Connection) -> None:
    cols = {r[1] for r in conn.execute("PRAGMA table_info(study_sets)").fetchall()}
    if "last_viewed_at" not in cols:
        conn.execute("ALTER TABLE study_sets ADD COLUMN last_viewed_at TEXT;")


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(SCHEMA_SQL)
        _migrate_study_sets_table(conn)
        _migrate_cards_table(conn)
        count = conn.execute("SELECT COUNT(*) FROM study_sets").fetchone()[0]
        if count == 0:
            now = utc_now_iso()
            cur = conn.execute(
                """
                INSERT INTO study_sets (title, description, source_type, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    "Everyday Korean Essentials (TOPIK 1)",
                    "Starter deck with 12 high-frequency Korean words and expressions for flashcards, Learn mode, listening drills, and podcasts.",
                    "starter",
                    now,
                    now,
                ),
            )
            set_id = cur.lastrowid
            conn.executemany(
                """
                INSERT INTO cards (set_id, korean, english, romanization, example, note, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (set_id, ko, en, rom, ex, "", now)
                    for ko, en, rom, ex in STARTER_DECK_CARDS
                ],
            )

        from services.grammar_seed import STARTER_GRAMMAR_LESSONS

        existing_keys = {
            (str(r[0]), str(r[1]))
            for r in conn.execute("SELECT chapter, title FROM grammar_lessons").fetchall()
        }
        now = utc_now_iso()
        for lesson in STARTER_GRAMMAR_LESSONS:
            if (lesson["chapter"], lesson["title"]) in existing_keys:
                continue
            conn.execute(
                """
                INSERT INTO grammar_lessons (
                    title, chapter, level, summary,
                    guide_json, exercises_json, linked_set_id,
                    mastered, completed_steps_json, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, '[]', ?, ?)
                """,
                (
                    lesson["title"],
                    lesson["chapter"],
                    lesson["level"],
                    lesson["summary"],
                    json.dumps(lesson["guide"], ensure_ascii=False),
                    json.dumps(lesson["exercises"], ensure_ascii=False),
                    now,
                    now,
                ),
            )


def row_to_dict(row: sqlite3.Row) -> dict:
    d = dict(row)
    if "starred" in d:
        d["starred"] = bool(d["starred"])
    if "pinned" in d:
        d["pinned"] = bool(d["pinned"])
    if "familiarity" in d:
        d["familiarity"] = int(d["familiarity"] or 0)
    return d


def parse_podcast_row(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["check_in_enabled"] = bool(d.get("check_in_enabled"))
    try:
        d["dialogue"] = json.loads(d.pop("dialogue_json", "[]"))
    except json.JSONDecodeError:
        d["dialogue"] = []
    try:
        d["check_in_questions"] = json.loads(d.pop("check_in_json", "[]"))
    except json.JSONDecodeError:
        d["check_in_questions"] = []
    return d


def parse_grammar_row(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["mastered"] = bool(d.get("mastered"))
    try:
        d["guide"] = json.loads(d.pop("guide_json", "{}"))
    except json.JSONDecodeError:
        d["guide"] = {}
    try:
        d["exercises"] = json.loads(d.pop("exercises_json", "{}"))
    except json.JSONDecodeError:
        d["exercises"] = {}
    try:
        d["completed_steps"] = json.loads(d.pop("completed_steps_json", "[]"))
    except json.JSONDecodeError:
        d["completed_steps"] = []
    return d
