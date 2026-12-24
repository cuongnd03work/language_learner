from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Optional
import soundfile as sf

from .base import AudioResult, BaseTTSProvider, VoiceInfo, float_to_pcm16


class MacOSSayTTSProvider(BaseTTSProvider):
    """Zero-dependency macOS built-in `say` fallback (uses Yuna for Korean)."""

    name = "macos_say"

    def list_voices(self) -> list[VoiceInfo]:
        return [
            VoiceInfo(id="Yuna", name="Yuna (macOS Korean)", gender="female", lang_hint="ko"),
            VoiceInfo(id="Samantha", name="Samantha (macOS English)", gender="female", lang_hint="en"),
            VoiceInfo(id="Daniel", name="Daniel (macOS English)", gender="male", lang_hint="en"),
        ]

    def synthesize(
        self,
        text: str,
        voice: Optional[str] = None,
        lang: str = "ko",
        speed: float = 1.0,
    ) -> AudioResult:
        if not shutil.which("say") or not shutil.which("afconvert"):
            raise RuntimeError("macOS `say` / `afconvert` commands are not available.")
        chosen = voice or ("Yuna" if lang.lower().startswith("ko") else "Samantha")
        rate_wpm = int(max(90, min(320, round(175 * float(speed or 1.0)))))
        with tempfile.TemporaryDirectory() as tmp:
            aiff_path = Path(tmp) / "out.aiff"
            wav_path = Path(tmp) / "out.wav"
            subprocess.run(
                ["say", "-v", chosen, "-r", str(rate_wpm), "-o", str(aiff_path), text.strip()],
                check=True,
                capture_output=True,
            )
            subprocess.run(
                ["afconvert", "-f", "WAVE", "-d", "LEI16@22050", str(aiff_path), str(wav_path)],
                check=True,
                capture_output=True,
            )
            data, sr = sf.read(str(wav_path), dtype="float32")
        return AudioResult(pcm16=float_to_pcm16(data), sample_rate=int(sr))
