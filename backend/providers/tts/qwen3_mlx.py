from __future__ import annotations

import threading
from typing import Optional
import numpy as np

from config import Settings
from .base import AudioResult, BaseTTSProvider, VoiceInfo, float_to_pcm16


class Qwen3MLXTTSProvider(BaseTTSProvider):
    """Apple Silicon MLX adapter for Qwen3-TTS (requires `pip install mlx-audio`)."""

    name = "qwen3_mlx"

    def __init__(self, settings: Settings) -> None:
        self._model_id = settings.qwen3_mlx_model
        self._model = None
        self._lock = threading.Lock()

    def _ensure_loaded(self):
        if self._model is None:
            with self._lock:
                if self._model is None:
                    try:
                        from mlx_audio.tts.utils import load_model
                    except ImportError as exc:
                        raise RuntimeError(
                            "Qwen3-TTS MLX adapter requires `mlx-audio`. "
                            "Install it with `uv pip install mlx-audio` or switch TTS_PROVIDER=supertonic in .env."
                        ) from exc
                    self._model = load_model(self._model_id)
        return self._model

    def list_voices(self) -> list[VoiceInfo]:
        return [
            VoiceInfo(id="Sohee", name="Sohee (Korean Female)", gender="female", lang_hint="ko,en"),
            VoiceInfo(id="Vivian", name="Vivian (Multilingual Female)", gender="female", lang_hint="ko,en"),
            VoiceInfo(id="Ryan", name="Ryan (Multilingual Male)", gender="male", lang_hint="ko,en"),
            VoiceInfo(id="Aiden", name="Aiden (Multilingual Male)", gender="male", lang_hint="ko,en"),
        ]

    def synthesize(
        self,
        text: str,
        voice: Optional[str] = None,
        lang: str = "ko",
        speed: float = 1.0,
    ) -> AudioResult:
        model = self._ensure_loaded()
        chosen_voice = voice or self.default_voice()
        lang_name = "Korean" if lang.lower().startswith("ko") else "English"
        chunks: list[np.ndarray] = []
        sr = 24000
        with self._lock:
            for result in model.generate_custom_voice(
                text=text.strip(),
                speaker=chosen_voice,
                language=lang_name,
            ):
                audio = np.asarray(result.audio, dtype=np.float32).squeeze()
                chunks.append(audio)
                sr = int(getattr(result, "sample_rate", sr))
        if not chunks:
            raise RuntimeError("Qwen3-TTS MLX returned no audio chunks.")
        full = np.concatenate(chunks, axis=0)
        if abs(speed - 1.0) > 0.02:
            new_len = max(1, int(len(full) / max(0.5, min(2.0, speed))))
            x_old = np.linspace(0.0, 1.0, len(full), endpoint=False)
            x_new = np.linspace(0.0, 1.0, new_len, endpoint=False)
            full = np.interp(x_new, x_old, full).astype(np.float32)
        return AudioResult(pcm16=float_to_pcm16(full), sample_rate=sr)
