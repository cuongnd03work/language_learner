from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
import numpy as np


@dataclass(frozen=True)
class VoiceInfo:
    id: str
    name: str
    gender: str = "neutral"
    lang_hint: str = "ko,en"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "gender": self.gender,
            "lang_hint": self.lang_hint,
        }


@dataclass
class AudioResult:
    pcm16: np.ndarray  # 1D int16 mono PCM
    sample_rate: int


def float_to_pcm16(wav: np.ndarray) -> np.ndarray:
    arr = np.asarray(wav, dtype=np.float32).squeeze()
    if arr.ndim > 1:
        arr = arr.mean(axis=0)
    arr = np.nan_to_num(arr, nan=0.0, posinf=1.0, neginf=-1.0)
    peak = float(np.max(np.abs(arr))) if arr.size else 0.0
    if peak > 1.0:
        arr = arr / peak
    arr = np.clip(arr, -1.0, 1.0)
    return (arr * 32767.0).astype(np.int16)


class BaseTTSProvider(ABC):
    name: str

    @abstractmethod
    def list_voices(self) -> list[VoiceInfo]:
        raise NotImplementedError

    def default_voice(self) -> str:
        voices = self.list_voices()
        return voices[0].id if voices else "default"

    @abstractmethod
    def synthesize(
        self,
        text: str,
        voice: str | None = None,
        lang: str = "ko",
        speed: float = 1.0,
    ) -> AudioResult:
        raise NotImplementedError
