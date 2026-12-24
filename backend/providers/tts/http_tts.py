from __future__ import annotations

import io
from typing import Optional
import httpx
import soundfile as sf

from config import Settings
from .base import AudioResult, BaseTTSProvider, VoiceInfo, float_to_pcm16


class HttpTTSProvider(BaseTTSProvider):
    """Generic OpenAI-compatible HTTP TTS server adapter (CosyVoice, Fish Speech, Kokoro, etc.)."""

    name = "http_tts"

    def __init__(self, settings: Settings) -> None:
        self._url = settings.http_tts_base_url.strip()
        self._api_key = settings.http_tts_api_key.strip()
        self._model = settings.http_tts_model.strip() or "tts-1"

    def list_voices(self) -> list[VoiceInfo]:
        return [
            VoiceInfo(id="alloy", name="alloy (Voice 1)", gender="neutral", lang_hint="ko,en"),
            VoiceInfo(id="nova", name="nova (Voice 2)", gender="female", lang_hint="ko,en"),
            VoiceInfo(id="onyx", name="onyx (Voice 3)", gender="male", lang_hint="ko,en"),
            VoiceInfo(id="shimmer", name="shimmer (Voice 4)", gender="female", lang_hint="ko,en"),
        ]

    def synthesize(
        self,
        text: str,
        voice: Optional[str] = None,
        lang: str = "ko",
        speed: float = 1.0,
    ) -> AudioResult:
        headers = {"Content-Type": "application/json"}
        if self._api_key:
            headers["Authorization"] = f"Bearer {self._api_key}"
        payload = {
            "model": self._model,
            "input": text.strip(),
            "voice": voice or self.default_voice(),
            "response_format": "wav",
            "speed": max(0.5, min(2.0, float(speed or 1.0))),
        }
        with httpx.Client(timeout=90.0) as client:
            resp = client.post(self._url, json=payload, headers=headers)
            resp.raise_for_status()
            raw = resp.content
        data, sr = sf.read(io.BytesIO(raw), dtype="float32")
        return AudioResult(pcm16=float_to_pcm16(data), sample_rate=int(sr))
