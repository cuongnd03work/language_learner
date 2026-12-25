#!/usr/bin/env python3
"""Build offline Korean-English SQLite dictionary from Kaikki.org / Wiktionary JSONL.

Usage:
  backend/.venv/bin/python backend/scripts/build_kaikki_db.py
  backend/.venv/bin/python backend/scripts/build_kaikki_db.py --input /path/to/kaikki.jsonl
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import re
import sqlite3
import sys
import time
import urllib.request
from pathlib import Path

DEFAULT_URL = "https://kaikki.org/dictionary/Korean/kaikki.org-dictionary-Korean.jsonl"
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DEFAULT_OUT = PROJECT_ROOT / "data" / "dictionaries" / "kaikki_ko.db"

HANGUL_RE = re.compile(r"[\uAC00-\uD7AF]")
HANJA_ONLY_RE = re.compile(r"^[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\s]+$")
NON_FORM_TAGS = {"romanization", "revised-romanization", "mc", "yale", "ipa", "table-tags", "inflection-template", "class", "hanja", "alt-of"}


def _clean_text(val: str) -> str:
    return re.sub(r"\s+", " ", (val or "")).strip()


def _extract_romanization(obj: dict) -> str:
    for s in obj.get("sounds") or []:
        if isinstance(s, dict) and s.get("roman"):
            return _clean_text(str(s["roman"]))
    for f in obj.get("forms") or []:
        if isinstance(f, dict) and "romanization" in (f.get("tags") or []) and f.get("form"):
            return _clean_text(str(f["form"]))
    return ""


def _extract_hanja(obj: dict) -> str:
    for f in obj.get("forms") or []:
        if isinstance(f, dict):
            tags = set(f.get("tags") or [])
            form = _clean_text(str(f.get("form") or ""))
            if form and ("hanja" in tags or HANJA_ONLY_RE.match(form)) and len(form) <= 12:
                return form
    for e in obj.get("etymology_templates") or []:
        if isinstance(e, dict) and e.get("name") in {"ko-etym-sino", "hanja"}:
            args = e.get("args") or {}
            if isinstance(args, dict):
                parts = [str(v).strip() for k, v in sorted(args.items()) if k.isdigit() and str(v).strip() and HANJA_ONLY_RE.match(str(v).strip())]
                if parts:
                    return "".join(parts)
    return ""


def _extract_definitions_and_examples(obj: dict) -> tuple[list[str], list[dict[str, str]], list[str]]:
    defs: list[str] = []
    seen_defs: set[str] = set()
    examples: list[dict[str, str]] = []
    form_of_targets: list[str] = []

    for sense in obj.get("senses") or []:
        if not isinstance(sense, dict):
            continue
        for fo in sense.get("form_of") or []:
            if isinstance(fo, dict) and fo.get("word"):
                t = _clean_text(str(fo["word"]))
                if t and HANGUL_RE.search(t):
                    form_of_targets.append(t)
        for ao in sense.get("alt_of") or []:
            if isinstance(ao, dict) and ao.get("word"):
                t = _clean_text(str(ao["word"]))
                if t and HANGUL_RE.search(t):
                    form_of_targets.append(t)

        glosses = sense.get("glosses") or sense.get("raw_glosses") or []
        for g in glosses:
            gt = _clean_text(str(g))
            if gt and gt.lower() not in seen_defs and len(defs) < 5:
                seen_defs.add(gt.lower())
                defs.append(gt)

        if len(examples) < 2:
            for ex in sense.get("examples") or []:
                if isinstance(ex, dict) and ex.get("text"):
                    ko = _clean_text(str(ex["text"]))
                    en = _clean_text(str(ex.get("english") or ex.get("translation") or ""))
                    if ko and len(ko) <= 180 and len(examples) < 2:
                        examples.append({"ko": ko, "en": en})

    return defs, examples, form_of_targets


def _extract_forms(obj: dict, word: str) -> set[str]:
    forms: set[str] = set()
    for f in obj.get("forms") or []:
        if not isinstance(f, dict):
            continue
        tags = set(f.get("tags") or [])
        if tags & NON_FORM_TAGS:
            continue
        form = _clean_text(str(f.get("form") or ""))
        if not form or form == word or len(form) > 40:
            continue
        if not HANGUL_RE.search(form):
            continue
        if any(ch in form for ch in ("(", ")", "[", "]", "-", "~")):
            continue
        forms.add(form)
    return forms


def _compute_rank(word: str, pos: str, defs: list[str], examples: list[dict], hanja: str) -> int:
    score = 0
    if len(word) <= 4:
        score += 20
    elif len(word) <= 7:
        score += 10
    if pos in {"noun", "verb", "adj", "adjective", "adv", "adverb"}:
        score += 15
    if examples:
        score += min(len(examples) * 15, 30)
    score += min(len(defs) * 5, 25)
    if hanja:
        score += 5
    # Slightly demote pure inflection-of stub definitions
    if defs and any(defs[0].lower().startswith(p) for p in ("inflection of", "alternative form of", "past tense of", "present tense of", "hanja form of")):
        score -= 40
    return score


def _open_stream(input_path: str | None, url: str):
    if input_path:
        p = Path(input_path)
        if p.suffix == ".gz":
            return gzip.open(p, "rt", encoding="utf-8", errors="replace")
        return open(p, "r", encoding="utf-8", errors="replace")

    print(f"Downloading from {url} ...", flush=True)
    req = urllib.request.Request(url, headers={"User-Agent": "KoriFlow-Local-Dict/1.0"})
    resp = urllib.request.urlopen(req, timeout=180)
    return resp


def build_db(input_path: str | None, url: str, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = out_path.with_suffix(".db.tmp")
    if tmp_path.exists():
        tmp_path.unlink()

    t0 = time.time()
    conn = sqlite3.connect(str(tmp_path))
    conn.execute("PRAGMA journal_mode = OFF;")
    conn.execute("PRAGMA synchronous = OFF;")
    conn.execute("PRAGMA temp_store = MEMORY;")
    conn.executescript(
        """
        CREATE TABLE entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            word TEXT NOT NULL,
            pos TEXT NOT NULL DEFAULT '',
            definitions_json TEXT NOT NULL,
            romanization TEXT NOT NULL DEFAULT '',
            hanja TEXT NOT NULL DEFAULT '',
            level TEXT NOT NULL DEFAULT '',
            examples_json TEXT NOT NULL DEFAULT '[]',
            rank_score INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE forms (
            form TEXT NOT NULL,
            entry_id INTEGER NOT NULL
        );
        CREATE VIRTUAL TABLE entries_fts USING fts5(
            word,
            definitions_text,
            content='',
            tokenize='unicode61'
        );
        """
    )

    entries_batch = []
    fts_batch = []
    forms_batch = []
    word_to_entry_ids: dict[str, list[int]] = {}
    pending_form_of: list[tuple[str, str]] = []  # (inflected_word, lemma_word)

    next_id = 1
    line_count = 0
    kept_count = 0

    stream = _open_stream(input_path, url)
    try:
        for raw_line in stream:
            line_count += 1
            if line_count % 20000 == 0:
                print(f"  processed {line_count:,} lines, indexed {kept_count:,} entries ({time.time() - t0:.1f}s)...", flush=True)
            line = raw_line.decode("utf-8", errors="replace") if isinstance(raw_line, (bytes, bytearray)) else raw_line
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except Exception:
                continue

            if obj.get("lang_code") != "ko" and obj.get("lang") != "Korean":
                continue

            word = _clean_text(str(obj.get("word") or ""))
            if not word or not HANGUL_RE.search(word):
                continue

            pos = _clean_text(str(obj.get("pos") or ""))
            defs, examples, form_of_targets = _extract_definitions_and_examples(obj)
            if not defs:
                continue

            romanization = _extract_romanization(obj)
            hanja = _extract_hanja(obj)
            rank_score = _compute_rank(word, pos, defs, examples, hanja)
            is_stub_form_of = bool(form_of_targets) and any(
                defs[0].lower().startswith(p)
                for p in ("inflection of", "past ", "present ", "future ", "alternative form of", "contraction of")
            )
            for tgt in form_of_targets:
                if tgt != word:
                    pending_form_of.append((word, tgt))
            if is_stub_form_of:
                # We still link this word -> lemma via `pending_form_of`, skip bloating entries with pure stubs
                continue

            eid = next_id
            next_id += 1
            kept_count += 1
            entries_batch.append(
                (
                    eid,
                    word,
                    pos,
                    json.dumps(defs, ensure_ascii=False),
                    romanization,
                    hanja,
                    "",
                    json.dumps(examples, ensure_ascii=False),
                    rank_score,
                )
            )
            fts_batch.append((eid, word, " ; ".join(defs)))
            word_to_entry_ids.setdefault(word, []).append(eid)

            for fm in _extract_forms(obj, word):
                forms_batch.append((fm, eid))

            if len(entries_batch) >= 5000:
                conn.executemany(
                    "INSERT INTO entries (id, word, pos, definitions_json, romanization, hanja, level, examples_json, rank_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    entries_batch,
                )
                conn.executemany(
                    "INSERT INTO entries_fts (rowid, word, definitions_text) VALUES (?, ?, ?)",
                    fts_batch,
                )
                entries_batch.clear()
                fts_batch.clear()
            if len(forms_batch) >= 20000:
                conn.executemany("INSERT INTO forms (form, entry_id) VALUES (?, ?)", forms_batch)
                forms_batch.clear()
    finally:
        if hasattr(stream, "close"):
            stream.close()

    if entries_batch:
        conn.executemany(
            "INSERT INTO entries (id, word, pos, definitions_json, romanization, hanja, level, examples_json, rank_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            entries_batch,
        )
        conn.executemany(
            "INSERT INTO entries_fts (rowid, word, definitions_text) VALUES (?, ?, ?)",
            fts_batch,
        )
    if forms_batch:
        conn.executemany("INSERT INTO forms (form, entry_id) VALUES (?, ?)", forms_batch)
        forms_batch.clear()

    # Resolve reverse form_of links (inflected entry word -> lemma entry_ids)
    for inflected, lemma in pending_form_of:
        for eid in word_to_entry_ids.get(lemma) or []:
            forms_batch.append((inflected, eid))
        if len(forms_batch) >= 20000:
            conn.executemany("INSERT INTO forms (form, entry_id) VALUES (?, ?)", forms_batch)
            forms_batch.clear()
    if forms_batch:
        conn.executemany("INSERT INTO forms (form, entry_id) VALUES (?, ?)", forms_batch)

    print("Creating indexes & analyzing...", flush=True)
    conn.execute("CREATE INDEX idx_entries_word ON entries(word);")
    conn.execute("CREATE INDEX idx_entries_rank ON entries(rank_score DESC);")
    conn.execute("CREATE INDEX idx_forms_form ON forms(form);")
    conn.execute("ANALYZE;")
    conn.commit()

    form_count = conn.execute("SELECT COUNT(*) FROM forms").fetchone()[0]
    conn.close()

    os.replace(tmp_path, out_path)
    size_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"DONE in {time.time() - t0:.1f}s: {kept_count:,} entries, {form_count:,} forms -> {out_path} ({size_mb:.1f} MB)", flush=True)


def main():
    ap = argparse.ArgumentParser(description="Build offline Kaikki Korean-English SQLite dictionary")
    ap.add_argument("--input", help="Local JSONL or JSONL.GZ file (optional; defaults to downloading from kaikki.org)")
    ap.add_argument("--url", default=DEFAULT_URL, help="Kaikki JSONL download URL")
    ap.add_argument("--out", default=str(DEFAULT_OUT), help="Output SQLite DB path")
    args = ap.parse_args()
    build_db(args.input, args.url, Path(args.out))


if __name__ == "__main__":
    main()
