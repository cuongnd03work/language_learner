from __future__ import annotations

import httpx

from config import Settings
from .base import BaseLLMProvider, extract_json_object


class OpenAICompatibleLLMProvider(BaseLLMProvider):
    """Works with vLLM (Qwen4), Ollama, LM Studio, OpenRouter, OpenAI, and any /v1/chat/completions endpoint."""

    name = "openai_compatible"

    def __init__(self, settings: Settings) -> None:
        self._base_url = settings.llm_base_url.rstrip("/")
        self._api_key = settings.llm_api_key.strip()
        self.model = settings.llm_model.strip() or "qwen4"
        self._timeout = float(settings.llm_timeout_seconds or 120.0)

    def _endpoint(self) -> str:
        if self._base_url.endswith("/chat/completions"):
            return self._base_url
        return f"{self._base_url}/chat/completions"

    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.7,
    ) -> dict:
        headers = {"Content-Type": "application/json"}
        if self._api_key:
            headers["Authorization"] = f"Bearer {self._api_key}"

        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
            "response_format": {"type": "json_object"},
        }

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            resp = await client.post(self._endpoint(), json=payload, headers=headers)
            # Some local servers reject response_format; retry once without it on 400/422
            if resp.status_code in (400, 422):
                payload_fallback = {k: v for k, v in payload.items() if k != "response_format"}
                resp = await client.post(self._endpoint(), json=payload_fallback, headers=headers)
            if resp.status_code >= 400:
                detail = resp.text[:500]
                raise RuntimeError(
                    f"LLM API error ({resp.status_code}) from {self._endpoint()}: {detail}"
                )
            data = resp.json()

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
