from __future__ import annotations

import logging
import time
import httpx

from config import Settings
from .base import BaseLLMProvider, extract_json_object

logger = logging.getLogger("koriflow.llm")


class OpenAICompatibleLLMProvider(BaseLLMProvider):
    """Works with vLLM (Qwen4), Ollama, LM Studio, OpenRouter, OpenAI, and any /v1/chat/completions endpoint."""

    name = "openai_compatible"

    def __init__(self, settings: Settings) -> None:
        self._base_url = settings.llm_base_url.rstrip("/")
        self._api_key = settings.llm_api_key.strip()
        self.model = settings.llm_model.strip() or "qwen4"
        self._timeout = float(settings.llm_timeout_seconds or 120.0)
        self._enable_thinking = bool(settings.llm_enable_thinking)
        self._default_temperature = float(settings.llm_temperature)
        self._top_p = float(settings.llm_top_p)
        self._use_json_mode = bool(settings.llm_use_json_mode)

    def _endpoint(self) -> str:
        if self._base_url.endswith("/chat/completions"):
            return self._base_url
        return f"{self._base_url}/chat/completions"

    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float | None = None,
    ) -> dict:
        headers = {"Content-Type": "application/json"}
        if self._api_key:
            headers["Authorization"] = f"Bearer {self._api_key}"

        temp = self._default_temperature if temperature is None else float(temperature)
        payload: dict = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temp,
            "top_p": self._top_p,
        }
        if not self._enable_thinking:
            payload["chat_template_kwargs"] = {"enable_thinking": False}
        if self._use_json_mode:
            payload["response_format"] = {"type": "json_object"}

        t0 = time.monotonic()
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            resp = await client.post(self._endpoint(), json=payload, headers=headers)
            # Some OpenAI-compatible servers reject chat_template_kwargs or response_format
            if resp.status_code in (400, 422):
                payload_fallback = {
                    k: v
                    for k, v in payload.items()
                    if k not in ("response_format", "chat_template_kwargs")
                }
                logger.warning(
                    "LLM returned %s with optional kwargs; retrying without them.",
                    resp.status_code,
                )
                resp = await client.post(self._endpoint(), json=payload_fallback, headers=headers)
            if resp.status_code >= 400:
                detail = resp.text[:500]
                raise RuntimeError(
                    f"LLM API error ({resp.status_code}) from {self._endpoint()}: {detail}"
                )
            data = resp.json()

        elapsed = time.monotonic() - t0
        usage = data.get("usage") or {}
        logger.info(
            "LLM call complete model=%s thinking=%s elapsed=%.2fs prompt_tokens=%s completion_tokens=%s",
            self.model,
            self._enable_thinking,
            elapsed,
            usage.get("prompt_tokens"),
            usage.get("completion_tokens"),
        )

        choices = data.get("choices") or []
        if not choices:
            raise RuntimeError(f"LLM returned no choices: {str(data)[:400]}")
        message = choices[0].get("message") or {}
        content = message.get("content") or ""
        if isinstance(content, list):
            content = "".join(
                part.get("text", "") for part in content if isinstance(part, dict)
            )
        return extract_json_object(str(content))
