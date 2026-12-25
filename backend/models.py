from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


class StudySetCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""


class StudySetUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None


class FolderCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    pinned: bool = False


class FolderUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    pinned: Optional[bool] = None


class FolderSetsUpdate(BaseModel):
    set_ids: list[int]


class CardCreate(BaseModel):
    korean: str = Field(..., min_length=1)
    english: str = Field(..., min_length=1)
    romanization: str = ""
    example: str = ""
    note: str = ""


class BulkCardsRequest(BaseModel):
    cards: list[CardCreate] = Field(..., min_length=1)
    replace: bool = False


class CardUpdate(BaseModel):
    korean: Optional[str] = Field(None, min_length=1)
    english: Optional[str] = Field(None, min_length=1)
    romanization: Optional[str] = None
    example: Optional[str] = None
    note: Optional[str] = None
    mastery_status: Optional[Literal["new", "learning", "mastered"]] = None
    familiarity: Optional[int] = Field(None, ge=0, le=2)
    starred: Optional[bool] = None


class ProgressUpdate(BaseModel):
    mode: Literal["flashcard", "learn", "listening"] = "flashcard"
    correct: Optional[bool] = None
    mastery_status: Optional[Literal["new", "learning", "mastered"]] = None
    familiarity: Optional[int] = Field(None, ge=0, le=2)
    starred: Optional[bool] = None


class TextImportRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    raw_text: str = Field(..., min_length=1)
    term_delimiter: str = "auto"  # auto | tab | comma | dash | colon | custom
    custom_delimiter: str = ""
    card_delimiter: str = "newline"  # newline | semicolon | blankline | custom
    custom_card_delimiter: str = ""
    swap_columns: bool = False
    strip_numbering: bool = True


class ApkgCommitRequest(BaseModel):
    token: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    korean_field_idx: int = Field(..., ge=0)
    english_field_idx: int = Field(..., ge=0)
    romanization_field_idx: Optional[int] = None
    example_field_idx: Optional[int] = None
    note_field_idx: Optional[int] = None
    import_audio: bool = True
    deck_id: Optional[str] = None
    chunk_size: Optional[int] = Field(None, ge=1)
    max_cards: Optional[int] = Field(None, ge=1)
    folder_id: Optional[int] = None
    create_folder_name: Optional[str] = None


class PregenerateAudioRequest(BaseModel):
    voice: Optional[str] = None
    speed: float = 1.0


class PodcastGenerateRequest(BaseModel):
    podcast_type: str = "Conversational"
    speaker1_voice: str = "F1"
    speaker2_voice: str = "M1"
    speaker1_name: str = ""
    speaker2_name: str = ""
    duration: str = "Auto"
    level: str = "TOPIK 2"
    language: str = "Korean"
    check_in_questions: bool = False
    card_ids: Optional[list[int]] = None
    topic_hint: str = ""


class GrammarLessonCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    chapter: str = ""
    level: str = "TOPIK 1"
    summary: str = ""
    guide: dict = Field(default_factory=dict)
    exercises: dict = Field(default_factory=dict)
    linked_set_id: Optional[int] = None


class GrammarLessonUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    chapter: Optional[str] = None
    level: Optional[str] = None
    summary: Optional[str] = None
    guide: Optional[dict] = None
    exercises: Optional[dict] = None
    linked_set_id: Optional[int] = None
    completed_steps: Optional[list[str]] = None
    mastered: Optional[bool] = None


class GrammarGenerateExercisesRequest(BaseModel):
    linked_set_id: Optional[int] = None
    mode: Literal["replace", "append"] = "replace"


class DictionaryRecordRequest(BaseModel):
    word: str = Field(..., min_length=1, max_length=100)
    query: str = ""
    pos: str = ""
    definitions: list[str] = Field(default_factory=list)
    romanization: str = ""
    hanja: str = ""
    level: str = ""
    example_ko: str = ""
    example_en: str = ""
    source: str = ""


class DictionaryLookupUpdate(BaseModel):
    status: Optional[Literal["inbox", "saved", "ignored"]] = None
    definition_en: Optional[str] = None


class DictionaryExportSetRequest(BaseModel):
    lookup_ids: list[int] = Field(..., min_length=1)
    mode: Literal["new_set", "existing_set"] = "new_set"
    set_title: Optional[str] = None
    set_description: str = ""
    target_set_id: Optional[int] = None
    folder_id: Optional[int] = None
