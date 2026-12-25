from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path

from providers.dictionary.base import DictionaryEntry, DictionaryProvider

HANGUL_RE = re.compile(r"[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]")
FTS_CLEAN_RE = re.compile(r"[^a-zA-Z0-9\s\-']")


def has_hangul(text: str) -> bool:
    return bool(HANGUL_RE.search(text))


class SQLiteDictionaryBase(DictionaryProvider):
    """Shared read-only SQLite lookup engine for Kaikki and KRDict offline DBs.

    Expected normalized schema:
      entries(id, word, pos, definitions_json, romanization, hanja, level, examples_json, rank_score)
      forms(form, entry_id)
      entries_fts(word, definitions_text)
    """

    def __init__(self, db_path: Path, source_name: str):
        self.db_path = Path(db_path)
        self.name = source_name
        self._cached_count: int | None = None
        self._cached_mtime: float | None = None

    def _connect(self) -> sqlite3.Connection:
        uri = f"file:{self.db_path.resolve()}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=5.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def is_ready(self) -> bool:
        return self.db_path.is_file() and self.db_path.stat().st_size > 0

    def entry_count(self) -> int:
        if not self.is_ready():
            return 0
        mtime = self.db_path.stat().st_mtime
        if self._cached_count is not None and self._cached_mtime == mtime:
            return self._cached_count
        try:
            with self._connect() as conn:
                n = int(conn.execute("SELECT COUNT(*) FROM entries").fetchone()[0])
            self._cached_count = n
            self._cached_mtime = mtime
            return n
        except Exception:
            return 0

    def _row_to_entry(self, row: sqlite3.Row, matched_form: str = "") -> DictionaryEntry:
        try:
            defs = json.loads(row["definitions_json"] or "[]")
        except Exception:
            defs = []
        try:
            exs = json.loads(row["examples_json"] or "[]")
        except Exception:
            exs = []
        keys = set(row.keys())
        return DictionaryEntry(
            word=str(row["word"] or ""),
            pos=str(row["pos"] or ""),
            definitions=[str(d) for d in defs if d],
            romanization=str(row["romanization"] or ""),
            hanja=str(row["hanja"] or ""),
            level=str(row["level"] or "") if "level" in keys else "",
            examples=[e for e in exs if isinstance(e, dict) and e.get("ko")],
            source=self.name,
            matched_form=matched_form,
        )

    def _fts_query(self, raw: str) -> str:
        tokens = [t.strip() for t in FTS_CLEAN_RE.sub(" ", raw).split() if len(t.strip()) >= 2]
        if not tokens:
            return ""
        return " AND ".join(f'"{t}"*' for t in tokens[:5])

    def lookup(self, query: str, limit: int = 8) -> list[DictionaryEntry]:
        q = (query or "").strip()
        if not q or not self.is_ready():
            return []

        results: list[DictionaryEntry] = []
        seen_ids: set[int] = set()
        q_has_hangul = has_hangul(q)

        with self._connect() as conn:
            # 1. Exact headword match
            exact_rows = conn.execute(
                """
                SELECT * FROM entries
                WHERE word = ?
                ORDER BY rank_score DESC, id ASC
                LIMIT ?
                """,
                (q, limit),
            ).fetchall()
            for r in exact_rows:
                eid = int(r["id"])
                if eid not in seen_ids:
                    seen_ids.add(eid)
                    results.append(self._row_to_entry(r))

            # 2. Inflected form -> lemma lookup
            if len(results) < limit:
                need = limit - len(results)
                form_rows = conn.execute(
                    """
                    SELECT DISTINCT e.* FROM forms f
                    JOIN entries e ON e.id = f.entry_id
                    WHERE f.form = ?
                    ORDER BY e.rank_score DESC, e.id ASC
                    LIMIT ?
                    """,
                    (q, need * 2),
                ).fetchall()
                for r in form_rows:
                    eid = int(r["id"])
                    if eid not in seen_ids and len(results) < limit:
                        seen_ids.add(eid)
                        mf = "" if str(r["word"]) == q else q
                        results.append(self._row_to_entry(r, matched_form=mf))

            # 3. Prefix match for Hangul queries
            if q_has_hangul and len(results) < limit:
                need = limit - len(results)
                prefix_rows = conn.execute(
                    """
                    SELECT * FROM entries
                    WHERE word LIKE ?
                    ORDER BY LENGTH(word) ASC, rank_score DESC, id ASC
                    LIMIT ?
                    """,
                    (f"{q}%", need * 2),
                ).fetchall()
                for r in prefix_rows:
                    eid = int(r["id"])
                    if eid not in seen_ids and len(results) < limit:
                        seen_ids.add(eid)
                        results.append(self._row_to_entry(r))

            # 4. English / reverse lookup via FTS5
            if not q_has_hangul and len(results) < limit:
                fts_q = self._fts_query(q)
                if fts_q:
                    need = limit - len(results)
                    try:
                        fts_rows = conn.execute(
                            """
                            SELECT e.* FROM entries_fts
                            JOIN entries e ON e.id = entries_fts.rowid
                            WHERE entries_fts MATCH ?
                            ORDER BY e.rank_score DESC, bm25(entries_fts) ASC
                            LIMIT ?
                            """,
                            (fts_q, need * 2),
                        ).fetchall()
                        for r in fts_rows:
                            eid = int(r["id"])
                            if eid not in seen_ids and len(results) < limit:
                                seen_ids.add(eid)
                                results.append(self._row_to_entry(r))
                    except sqlite3.OperationalError:
                        pass

        return results


class KaikkiProvider(SQLiteDictionaryBase):
    """Offline Korean-English dictionary built from Kaikki.org / Wiktionary JSONL."""

    def __init__(self, db_path: Path):
        super().__init__(db_path=db_path, source_name="kaikki")
