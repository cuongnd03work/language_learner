from __future__ import annotations

import threading

from config import get_settings
from .base import BaseTTSProvider
from .supertonic import SupertonicTTSProvider
from .qwen3_mlx import Qwen3MLXTTSProvider
from .melotts import MeloTTSProvider
from .http_tts import HttpTTSProvider
from .macos_say import MacOSSayTTSProvider

_cache: dict[str, BaseTTSProvider] = {}
_lock = threading.Lock()


def _create_provider(provider_name: str) -> BaseTTSProvider:
    settings = get_settings()
    key = provider_name.strip().lower()
    if key == "supertonic":
        return SupertonicTTSProvider(settings)
    if key == "qwen3_mlx":
        return Qwen3MLXTTSProvider(settings)
    if key == "melotts":
        return MeloTTSProvider(settings)
    if key == "http_tts":
        return HttpTTSProvider(settings)
    if key == "macos_say":
        return MacOSSayTTSProvider()
    raise ValueError(
        f"Unsupported TTS_PROVIDER '{provider_name}'. "
        "Valid options: supertonic, qwen3_mlx, melotts, http_tts, macos_say"
    )


def get_tts_provider_by_name(name: str) -> BaseTTSProvider:
    key = name.strip().lower()
    if key not in _cache:
        with _lock:
            if key not in _cache:
                _cache[key] = _create_provider(key)
    return _cache[key]


def get_word_tts_provider() -> BaseTTSProvider:
    return get_tts_provider_by_name(get_settings().resolved_tts_provider)


def get_podcast_tts_provider() -> BaseTTSProvider:
    return get_tts_provider_by_name(get_settings().resolved_podcast_tts_provider)
