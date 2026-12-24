from __future__ import annotations

import httpx

from config import Settings
from .base import BaseLLMProvider, extract_json_object


class GeminiLLMProvider(BaseLLMProvider):
    name = "gemini"

    def __init__(self, settings: Settings) -> None:
        self._api_key = settings.llm_api_key.strip()
        self.model = settings.llm_model.strip() or "gemini-2.5-flash"
        self._timeout = float(settings.llm_timeout_seconds or 120.0)

    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.7,
    ) -> dict:
        if not self._api_key:
            raise RuntimeError("LLM_API_KEY is required when LLM_PROVIDER=gemini.")
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.model}:generateContent?key={self._api_key}"
        )
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": temperature,
                "responseMimeType": "application/json",
            },
        }
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code >= 400:
                raise RuntimeError(f"Gemini API error ({resp.status_code}): {resp.text[:500]}")
            data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        return extract_json_object(text)
