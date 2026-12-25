from __future__ import annotations

from functools import lru_cache

from config import get_settings
from providers.dictionary.base import DictionaryProvider
from providers.dictionary.kaikki import KaikkiProvider
from providers.dictionary.krdict import KRDictProvider


@lru_cache(maxsize=4)
def _build_provider(name: str, data_dir_str: str) -> DictionaryProvider:
    settings = get_settings()
    dicts_dir = settings.dictionaries_dir
    if name == "krdict":
        return KRDictProvider(dicts_dir / "krdict_ko.db")
    return KaikkiProvider(dicts_dir / "kaikki_ko.db")


def get_dictionary_provider() -> DictionaryProvider:
    settings = get_settings()
    mode = (settings.dictionary_provider or "kaikki").strip().lower()
    data_dir_str = str(settings.dictionaries_dir)
    if mode == "auto":
        kr = _build_provider("krdict", data_dir_str)
        if kr.is_ready():
            return kr
        return _build_provider("kaikki", data_dir_str)
    if mode == "krdict":
        return _build_provider("krdict", data_dir_str)
    return _build_provider("kaikki", data_dir_str)


def get_dictionary_status() -> dict:
    settings = get_settings()
    data_dir_str = str(settings.dictionaries_dir)
    active = get_dictionary_provider()
    kaikki = _build_provider("kaikki", data_dir_str)
    krdict = _build_provider("krdict", data_dir_str)
    return {
        "configured_provider": (settings.dictionary_provider or "kaikki").strip().lower(),
        "active_provider": active.name,
        "ready": active.is_ready(),
        "entry_count": active.entry_count(),
        "llm_fallback": bool(settings.dictionary_llm_fallback),
        "available_providers": [
            {
                "name": "kaikki",
                "label": "Kaikki / Wiktionary",
                "ready": kaikki.is_ready(),
                "entry_count": kaikki.entry_count(),
                "db_file": "data/dictionaries/kaikki_ko.db",
            },
            {
                "name": "krdict",
                "label": "KRDict Offline",
                "ready": krdict.is_ready(),
                "entry_count": krdict.entry_count(),
                "db_file": "data/dictionaries/krdict_ko.db",
            },
        ],
    }
