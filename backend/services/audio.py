from __future__ import annotations

import hashlib
import io
import mimetypes
import re
import shutil
import wave
from pathlib import Path
from typing import Optional
import numpy as np

from config import get_settings
from providers.tts.base import AudioResult
from providers.tts.factory import get_word_tts_provider


def pcm16_to_wav_bytes(pcm16: np.ndarray, sample_rate: int) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(int(sample_rate))
        wf.writeframes(np.asarray(pcm16, dtype=np.int16).tobytes())
    return buf.getvalue()


def write_wav_atomic(path: Path, pcm16: np.ndarray, sample_rate: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(".wav.tmp")
    tmp_path.write_bytes(pcm16_to_wav_bytes(pcm16, sample_rate))
    tmp_path.replace(path)


def resample_pcm16(pcm16: np.ndarray, src_sr: int, dst_sr: int) -> np.ndarray:
    if src_sr == dst_sr or pcm16.size == 0:
        return np.asarray(pcm16, dtype=np.int16)
    new_len = max(1, int(round(pcm16.size * (dst_sr / src_sr))))
    x_old = np.linspace(0.0, 1.0, pcm16.size, endpoint=False)
    x_new = np.linspace(0.0, 1.0, new_len, endpoint=False)
    interp = np.interp(x_new, x_old, pcm16.astype(np.float32))
    return np.clip(interp, -32768.0, 32767.0).astype(np.int16)


def concat_segments_with_pauses(
    segments: list[AudioResult],
    pause_ms: int = 380,
    lead_ms: int = 180,
    tail_ms: int = 260,
) -> tuple[bytes, list[tuple[int, int]], int]:
    """Concatenate dialogue audio turns with silence gaps using pure NumPy/wave (no ffmpeg)."""
    if not segments:
        empty = np.zeros(22050 // 10, dtype=np.int16)
        return pcm16_to_wav_bytes(empty, 22050), [], 100

    target_sr = segments[0].sample_rate
    lead_samples = int(target_sr * lead_ms / 1000)
    pause_samples = int(target_sr * pause_ms / 1000)
    tail_samples = int(target_sr * tail_ms / 1000)

    parts: list[np.ndarray] = [np.zeros(lead_samples, dtype=np.int16)]
    cursor = lead_samples
    timings: list[tuple[int, int]] = []

    for idx, seg in enumerate(segments):
        pcm = resample_pcm16(seg.pcm16, seg.sample_rate, target_sr)
        start_ms = int(round(cursor * 1000 / target_sr))
        parts.append(pcm)
        cursor += int(pcm.size)
        end_ms = int(round(cursor * 1000 / target_sr))
        timings.append((start_ms, end_ms))
        if idx < len(segments) - 1:
            parts.append(np.zeros(pause_samples, dtype=np.int16))
            cursor += pause_samples

    parts.append(np.zeros(tail_samples, dtype=np.int16))
    cursor += tail_samples

    full_pcm = np.concatenate(parts, axis=0)
    total_ms = int(round(cursor * 1000 / target_sr))
    return pcm16_to_wav_bytes(full_pcm, target_sr), timings, total_ms


def _sanitize_key_part(value: str) -> str:
    return re.sub(r"[^a-zA-Z0-9._-]+", "_", value.strip()) or "default"


def word_cache_path(provider_name: str, text: str, voice: str, speed: float, lang: str = "ko") -> Path:
    settings = get_settings()
    digest = hashlib.sha256(f"{lang}:{text.strip()}".encode("utf-8")).hexdigest()[:16]
    safe_voice = _sanitize_key_part(voice)
    speed_str = f"{round(float(speed), 2):.2f}"
    return settings.words_audio_dir / _sanitize_key_part(provider_name) / f"{safe_voice}_{speed_str}_{digest}.wav"


def get_or_create_word_audio(
    text: str,
    voice: Optional[str] = None,
    lang: str = "ko",
    speed: float = 1.0,
    imported_audio_rel_path: Optional[str] = None,
    use_imported: bool = True,
) -> tuple[Path, str, bool]:
    """
    Returns (file_path, media_type, cache_hit).
    Stores TTS-generated files under data/audio/words/<provider>/<voice>_<speed>_<hash>.wav.
    """
    settings = get_settings()

    if use_imported and imported_audio_rel_path:
        candidate = (settings.data_path / imported_audio_rel_path).resolve()
        try:
            candidate.relative_to(settings.data_path.resolve())
            if candidate.is_file():
                mime, _ = mimetypes.guess_type(str(candidate))
                return candidate, mime or "audio/mpeg", True
        except ValueError:
            pass

    provider = get_word_tts_provider()
    chosen_voice = (voice or provider.default_voice()).strip()
    clamped_speed = max(0.5, min(2.0, round(float(speed or 1.0), 2)))
    path = word_cache_path(provider.name, text, chosen_voice, clamped_speed, lang=lang)

    if path.is_file() and path.stat().st_size > 44:
        return path, "audio/wav", True

    result = provider.synthesize(
        text=text.strip(),
        voice=chosen_voice,
        lang=lang,
        speed=clamped_speed,
    )
    write_wav_atomic(path, result.pcm16, result.sample_rate)
    return path, "audio/wav", False


def get_cache_stats() -> dict:
    settings = get_settings()
    words_dir = settings.words_audio_dir
    total_files = 0
    total_bytes = 0
    by_provider: dict[str, dict] = {}
    if words_dir.exists():
        for p_dir in sorted(words_dir.iterdir()):
            if not p_dir.is_dir():
                continue
            files = [f for f in p_dir.rglob("*") if f.is_file()]
            size = sum(f.stat().st_size for f in files)
            by_provider[p_dir.name] = {"files": len(files), "bytes": size}
            total_files += len(files)
            total_bytes += size
    return {
        "total_files": total_files,
        "total_bytes": total_bytes,
        "by_provider": by_provider,
        "words_dir": str(words_dir),
    }


def clear_word_cache(provider_name: Optional[str] = None) -> int:
    settings = get_settings()
    words_dir = settings.words_audio_dir
    removed = 0
    if not words_dir.exists():
        return 0
    if provider_name:
        target = words_dir / _sanitize_key_part(provider_name)
        if target.is_dir():
            removed = sum(1 for f in target.rglob("*") if f.is_file())
            shutil.rmtree(target)
        return removed
    for child in list(words_dir.iterdir()):
        if child.is_dir():
            removed += sum(1 for f in child.rglob("*") if f.is_file())
            shutil.rmtree(child)
        elif child.is_file():
            removed += 1
            child.unlink()
    return removed
