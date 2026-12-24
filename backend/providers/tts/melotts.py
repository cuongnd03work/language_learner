from __future__ import annotations

import threading
from typing import Optional

from config import Settings
from .base import AudioResult, BaseTTSProvider, VoiceInfo, float_to_pcm16


class MeloTTSProvider(BaseTTSProvider):
    """Optional MeloTTS-Korean adapter (`myshell-ai/MeloTTS-Korean`)."""

    name = "melotts"

    def __init__(self, settings: Settings) -> None:
        self._device = settings.melotts_device or "cpu"
        self._model = None
        self._speaker_ids: dict[str, int] = {}
        self._lock = threading.Lock()

    def _ensure_loaded(self):
        if self._model is None:
            with self._lock:
                if self._model is None:
                    try:
                        from melo.api import TTS
                    except ImportError as exc:
                        raise RuntimeError(
                            "MeloTTS adapter requires `melo` (MeloTTS) installed. "
                            "Install MeloTTS or switch TTS_PROVIDER=supertonic in .env."
                        ) from exc
                    self._model = TTS(language="KR", device=self._device)
                    self._speaker_ids = dict(self._model.hps.data.spk2id)
        return self._model

    def list_voices(self) -> list[VoiceInfo]:
        return [VoiceInfo(id="KR", name="KR — Default Korean", gender="female", lang_hint="ko")]

    def synthesize(
        self,
        text: str,
        voice: Optional[str] = None,
        lang: str = "ko",
        speed: float = 1.0,
    ) -> AudioResult:
        model = self._ensure_loaded()
        spk_id = self._speaker_ids.get(voice or "KR") or next(iter(self._speaker_ids.values()))
        with self._lock:
            audio = model.tts_to_file(
                text=text.strip(),
                speaker_id=spk_id,
                output_path=None,
                speed=max(0.5, min(2.0, float(speed or 1.0))),
            )
        sr = int(model.hps.data.sampling_rate)
        return AudioResult(pcm16=float_to_pcm16(audio), sample_rate=sr)
