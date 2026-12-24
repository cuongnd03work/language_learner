from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


class StudySetCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""


class StudySetUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None


class CardCreate(BaseModel):
    korean: str = Field(..., min_length=1)
    english: str = Field(..., min_length=1)
    romanization: str = ""
    example: str = ""
    note: str = ""


class CardUpdate(BaseModel):
    korean: Optional[str] = Field(None, min_length=1)
    english: Optional[str] = Field(None, min_length=1)
    romanization: Optional[str] = None
    example: Optional[str] = None
    note: Optional[str] = None
    mastery_status: Optional[Literal["new", "learning", "mastered"]] = None


class ProgressUpdate(BaseModel):
    mode: Literal["flashcard", "learn", "listening"] = "flashcard"
    correct: Optional[bool] = None
    mastery_status: Optional[Literal["new", "learning", "mastered"]] = None


class TextImportRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    raw_text: str = Field(..., min_length=1)
    term_delimiter: str = "tab"  # tab | comma | dash | custom
    custom_delimiter: str = ""
    swap_columns: bool = False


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
