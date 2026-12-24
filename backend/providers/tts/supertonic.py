from __future__ import annotations

import threading
from typing import Optional

from config import Settings
from .base import AudioResult, BaseTTSProvider, VoiceInfo, float_to_pcm16


VOICE_LABELS: dict[str, tuple[str, str]] = {
    "F1": ("F1 — Jisoo", "female"),
    "F2": ("F2 — Minji", "female"),
    "F3": ("F3 — Seo-yeon", "female"),
    "F4": ("F4 — Ha-eun", "female"),
    "F5": ("F5 — Yuna", "female"),
    "M1": ("M1 — Minjun", "male"),
    "M2": ("M2 — Seojun", "male"),
    "M3": ("M3 — Do-hyun", "male"),
    "M4": ("M4 — Ji-hoon", "male"),
    "M5": ("M5 — Hyun-woo", "male"),
}


class SupertonicTTSProvider(BaseTTSProvider):
    name = "supertonic"

    def __init__(self, settings: Settings) -> None:
        self._model_name = settings.supertonic_model or "supertonic-3"
        self._steps = max(2, min(20, int(settings.supertonic_steps or 8)))
        self._default_voice = settings.supertonic_default_voice or "F1"
        self._tts = None
        self._styles: dict[str, object] = {}
        self._lock = threading.Lock()

    def _ensure_loaded(self):
        if self._tts is None:
            with self._lock:
                if self._tts is None:
                    from supertonic import TTS

                    self._tts = TTS(model=self._model_name, auto_download=True)
        return self._tts

    def _get_style(self, voice_id: str):
        tts = self._ensure_loaded()
        available = list(getattr(tts, "voice_style_names", VOICE_LABELS.keys()))
        chosen = voice_id if voice_id in available else (
            self._default_voice if self._default_voice in available else available[0]
        )
        if chosen not in self._styles:
            with self._lock:
                if chosen not in self._styles:
                    self._styles[chosen] = tts.get_voice_style(chosen)
        return self._styles[chosen]

    def list_voices(self) -> list[VoiceInfo]:
        voices: list[VoiceInfo] = []
        for vid, (label, gender) in VOICE_LABELS.items():
            voices.append(VoiceInfo(id=vid, name=label, gender=gender, lang_hint="ko,en"))
        return voices

    def default_voice(self) -> str:
        return self._default_voice if self._default_voice in VOICE_LABELS else "F1"

    def synthesize(
        self,
        text: str,
        voice: Optional[str] = None,
        lang: str = "ko",
        speed: float = 1.0,
    ) -> AudioResult:
        clean = text.strip()
        if not clean:
            raise ValueError("Cannot synthesize empty text.")
        tts = self._ensure_loaded()
        style = self._get_style(voice or self.default_voice())
        clamped_speed = max(0.7, min(2.0, float(speed or 1.0)))
        lang_code = "ko" if lang.lower().startswith("ko") else ("en" if lang.lower().startswith("en") else "na")
        with self._lock:
            wav, _dur = tts.synthesize(
                text=clean,
                voice_style=style,
                total_steps=self._steps,
                speed=clamped_speed,
                lang=lang_code,
            )
        pcm16 = float_to_pcm16(wav)
        sr = int(getattr(tts, "sample_rate", 44100))
        return AudioResult(pcm16=pcm16, sample_rate=sr)
