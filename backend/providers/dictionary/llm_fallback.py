from __future__ import annotations

import logging

from providers.dictionary.base import DictionaryEntry
from providers.llm.factory import get_llm_provider

logger = logging.getLogger("koriflow.dictionary")


async def lookup_with_llm_fallback(query: str) -> list[DictionaryEntry]:
    """Use the configured local LLM to lemmatize & define queries missing from offline DB."""
    q = (query or "").strip()
    if not q:
        return []
    try:
        llm = get_llm_provider()
        system_prompt = (
            "You are a concise Korean-English learner's dictionary. "
            "Given a Korean word, conjugated form, or short phrase, return its dictionary lemma "
            "and clear English meanings in strict JSON."
        )
        user_prompt = f"""Define this query: "{q}"
Return strictly this JSON object (no markdown):
{{
  "found": true,
  "word": "dictionary base form (lemma, e.g. 춥다 for 추워요)",
  "pos": "noun|verb|adjective|adverb|expression|particle",
  "definitions": ["short English gloss 1", "short English gloss 2"],
  "romanization": "Revised Romanization",
  "hanja": "",
  "examples": [{{"ko": "short natural Korean sentence", "en": "English translation"}}]
}}
If it is nonsense or unrecognizable, return {{"found": false}}."""
        raw = await llm.generate_json(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.1,
        )
        if not isinstance(raw, dict) or not raw.get("found"):
            return []
        word = str(raw.get("word") or q).strip()
        defs = [str(d).strip() for d in (raw.get("definitions") or []) if str(d).strip()][:4]
        if not word or not defs:
            return []
        examples = []
        for ex in raw.get("examples") or []:
            if isinstance(ex, dict) and ex.get("ko"):
                examples.append({"ko": str(ex["ko"]).strip(), "en": str(ex.get("en") or "").strip()})
        return [
            DictionaryEntry(
                word=word,
                pos=str(raw.get("pos") or "").strip(),
                definitions=defs,
                romanization=str(raw.get("romanization") or "").strip(),
                hanja=str(raw.get("hanja") or "").strip(),
                examples=examples[:2],
                source="llm",
                matched_form="" if word == q else q,
            )
        ]
    except Exception as exc:
        logger.debug("Dictionary LLM fallback unavailable for %r: %s", q, exc)
        return []
