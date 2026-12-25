from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field


@dataclass
class DictionaryEntry:
    word: str
    pos: str = ""
    definitions: list[str] = field(default_factory=list)
    romanization: str = ""
    hanja: str = ""
    level: str = ""
    examples: list[dict[str, str]] = field(default_factory=list)
    source: str = ""
    matched_form: str = ""

    def to_dict(self) -> dict:
        return {
            "word": self.word,
            "pos": self.pos,
            "definitions": self.definitions,
            "romanization": self.romanization,
            "hanja": self.hanja,
            "level": self.level,
            "examples": self.examples,
            "source": self.source,
            "matched_form": self.matched_form,
        }


class DictionaryProvider(ABC):
    name: str = "base"

    @abstractmethod
    def is_ready(self) -> bool:
        """Return True if the backing dictionary database/service is available."""

    @abstractmethod
    def entry_count(self) -> int:
        """Return total indexed headwords."""

    @abstractmethod
    def lookup(self, query: str, limit: int = 8) -> list[DictionaryEntry]:
        """Search Korean or English query and return normalized entries."""
