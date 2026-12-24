from __future__ import annotations

from config import get_settings
from .base import BaseLLMProvider
from .openai_compat import OpenAICompatibleLLMProvider
from .gemini import GeminiLLMProvider
from .anthropic import AnthropicLLMProvider


def get_llm_provider() -> BaseLLMProvider:
    settings = get_settings()
    key = settings.resolved_llm_provider
    if key in ("openai_compatible", "openai", "vllm", "ollama"):
        return OpenAICompatibleLLMProvider(settings)
    if key == "gemini":
        return GeminiLLMProvider(settings)
    if key == "anthropic":
        return AnthropicLLMProvider(settings)
    raise ValueError(
        f"Unsupported LLM_PROVIDER '{settings.llm_provider}'. "
        "Valid options: openai_compatible, gemini, anthropic"
    )
