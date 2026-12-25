from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, Query

from config import get_settings
from providers.tts.factory import get_word_tts_provider, get_podcast_tts_provider
from services.audio import get_cache_stats, clear_word_cache

router = APIRouter(prefix="/api", tags=["system"])


@router.get("/status")
def get_status() -> dict:
    settings = get_settings()
    word_tts = settings.resolved_tts_provider
    podcast_tts = settings.resolved_podcast_tts_provider
    return {
        "tts_provider": word_tts,
        "podcast_tts_provider": podcast_tts,
        "supertonic_model": settings.supertonic_model,
        "supertonic_default_voice": settings.supertonic_default_voice,
        "llm_provider": settings.resolved_llm_provider,
        "llm_model": settings.llm_model,
        "llm_base_url": settings.llm_base_url,
        "llm_enable_thinking": settings.llm_enable_thinking,
        "podcast_proofread_pass": settings.podcast_proofread_pass,
        "llm_has_api_key": bool(settings.llm_api_key.strip() and settings.llm_api_key.strip() != "your-vllm-api-key"),
        "available_tts_providers": ["supertonic", "qwen3_mlx", "melotts", "http_tts", "macos_say"],
        "available_llm_providers": ["openai_compatible", "gemini", "anthropic"],
        "cache": get_cache_stats(),
    }


@router.get("/voices")
def list_voices(scope: str = Query("word", pattern="^(word|podcast)$")) -> dict:
    provider = get_podcast_tts_provider() if scope == "podcast" else get_word_tts_provider()
    return {
        "provider": provider.name,
        "default_voice": provider.default_voice(),
        "voices": [v.to_dict() for v in provider.list_voices()],
    }


@router.delete("/audio/cache")
def purge_audio_cache(provider: Optional[str] = Query(None)) -> dict:
    removed = clear_word_cache(provider_name=provider)
    return {"removed_files": removed, "cache": get_cache_stats()}
