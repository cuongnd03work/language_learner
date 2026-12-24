from __future__ import annotations

import json
import re
from abc import ABC, abstractmethod


_THINK_RE = re.compile(r"<think>[\s\S]*?</think>", re.IGNORECASE)
_FENCE_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)


def extract_json_object(raw_text: str) -> dict:
    """Extract a JSON object from LLM output, stripping <think> blocks and markdown fences."""
    cleaned = _THINK_RE.sub("", raw_text or "").strip()
    # Handle unclosed <think> tag if model truncated before closing
    if "<think>" in cleaned.lower():
        idx = cleaned.lower().rfind("</think>")
        if idx != -1:
            cleaned = cleaned[idx + len("</think>") :].strip()

    # Try direct JSON parse
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except json.JSONDecodeError:
        pass

    # Try fenced code blocks
    for match in _FENCE_RE.finditer(cleaned):
        candidate = match.group(1).strip()
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            continue

    # Fallback: slice from first '{' to last '}'
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        candidate = cleaned[start : end + 1]
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError as exc:
            raise ValueError(f"LLM returned invalid JSON: {exc}. Raw snippet: {cleaned[:400]}") from exc

    raise ValueError(f"Could not locate JSON object in LLM response. Raw snippet: {cleaned[:400]}")


class BaseLLMProvider(ABC):
    name: str
    model: str

    @abstractmethod
    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.7,
    ) -> dict:
        raise NotImplementedError
