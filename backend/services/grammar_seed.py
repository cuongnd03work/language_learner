from __future__ import annotations

import json
from pathlib import Path

_CATALOG_PATH = Path(__file__).resolve().parent / "hi_korean_1b_grammar.json"


def load_starter_grammar_lessons() -> list[dict]:
    if not _CATALOG_PATH.is_file():
        return []
    return json.loads(_CATALOG_PATH.read_text(encoding="utf-8"))


STARTER_GRAMMAR_LESSONS: list[dict] = load_starter_grammar_lessons()
