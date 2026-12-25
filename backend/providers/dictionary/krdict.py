from __future__ import annotations

from pathlib import Path

from providers.dictionary.kaikki import SQLiteDictionaryBase


class KRDictProvider(SQLiteDictionaryBase):
    """Drop-in offline KRDict (한국어기초사전) provider.

    To enable later:
      1. Build `data/dictionaries/krdict_ko.db` using the same normalized schema:
         - `entries(id, word, pos, definitions_json, romanization, hanja, level, examples_json, rank_score)`
         - `forms(form, entry_id)`
         - `entries_fts(word, definitions_text)`
      2. Set `DICTIONARY_PROVIDER=krdict` (or `auto`) in `.env`.
    """

    def __init__(self, db_path: Path):
        super().__init__(db_path=db_path, source_name="krdict")
