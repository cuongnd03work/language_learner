from __future__ import annotations

import httpx

from config import Settings
from .base import BaseLLMProvider, extract_json_object


class AnthropicLLMProvider(BaseLLMProvider):
    name = "anthropic"

    def __init__(self, settings: Settings) -> None:
        self._api_key = settings.llm_api_key.strip()
        self.model = settings.llm_model.strip() or "claude-sonnet-4-20250514"
        self._timeout = float(settings.llm_timeout_seconds or 120.0)

    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.7,
    ) -> dict:
        if not self._api_key:
            raise RuntimeError("LLM_API_KEY is required when LLM_PROVIDER=anthropic.")
        url = "https://api.anthropic.com/v1/messages"
        headers = {
            "x-api-key": self._api_key,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model,
            "max_tokens": 4096,
            "temperature": temperature,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt}],
        }
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            resp = await client.post(url, json=payload, headers=headers)
            if resp.status_code >= 400:
                raise RuntimeError(f"Anthropic API error ({resp.status_code}): {resp.text[:500]}")
            data = resp.json()
        text = "".join(
            block.get("text", "")
            for block in data.get("content", [])
            if block.get("type") == "text"
        )
        return extract_json_object(text)
