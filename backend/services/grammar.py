from __future__ import annotations

import json
import uuid
from typing import Any

from providers.llm.factory import get_llm_provider


def _ensure_list(val: Any) -> list:
    return val if isinstance(val, list) else []


def _normalize_source(val: Any, default_source: str | None = None) -> str | None:
    s = str(val or "").strip().lower()
    if s in {"workbook", "user", "textbook", "generated"}:
        return s
    return default_source


def _normalize_exercises(raw: dict, default_source: str | None = None) -> dict:
    tables = []
    for t in _ensure_list(raw.get("conjugation_tables")):
        if not isinstance(t, dict) or not t.get("columns") or not t.get("rows"):
            continue
        rows = []
        for r in _ensure_list(t.get("rows")):
            if not isinstance(r, dict) or not r.get("base") or not r.get("answers"):
                continue
            rows.append(
                {
                    "base": str(r["base"]).strip(),
                    "answers": [str(a).strip() for a in _ensure_list(r["answers"])],
                    "hint": str(r.get("hint") or "").strip(),
                }
            )
        if rows:
            ex = t.get("example_row") if isinstance(t.get("example_row"), dict) else None
            entry: dict[str, Any] = {
                "id": str(t.get("id") or f"t_{uuid.uuid4().hex[:6]}"),
                "title": str(t.get("title") or "Conjugation Practice").strip(),
                "columns": [str(c).strip() for c in _ensure_list(t["columns"])],
                "example_row": (
                    {
                        "base": str(ex.get("base") or "").strip(),
                        "answers": [str(a).strip() for a in _ensure_list(ex.get("answers"))],
                    }
                    if ex and ex.get("base")
                    else None
                ),
                "rows": rows,
            }
            src = _normalize_source(t.get("source"), default_source)
            if src:
                entry["source"] = src
            tables.append(entry)

    dialogues = []
    for d in _ensure_list(raw.get("dialogue_completions")):
        if not isinstance(d, dict) or not d.get("prompt") or not d.get("answers"):
            continue
        entry = {
            "id": str(d.get("id") or f"d_{uuid.uuid4().hex[:6]}"),
            "prompt_speaker": str(d.get("prompt_speaker") or "가"),
            "prompt": str(d["prompt"]).strip(),
            "prompt_en": str(d.get("prompt_en") or "").strip(),
            "response_speaker": str(d.get("response_speaker") or "나"),
            "prefix": str(d.get("prefix") or "").strip(),
            "suffix": str(d.get("suffix") if d.get("suffix") is not None else "."),
            "cue": str(d.get("cue") or "").strip(),
            "scene_hint": str(d.get("scene_hint") or "").strip(),
            "image_url": str(d.get("image_url") or "").strip(),
            "answers": [str(a).strip() for a in _ensure_list(d["answers"])],
            "accepted": [str(a).strip() for a in _ensure_list(d.get("accepted"))],
        }
        between = [str(b) for b in _ensure_list(d.get("between"))]
        if between:
            entry["between"] = between
        accepted_per_blank = [
            [str(a).strip() for a in _ensure_list(group)]
            for group in _ensure_list(d.get("accepted_per_blank"))
        ]
        if accepted_per_blank:
            entry["accepted_per_blank"] = accepted_per_blank
        src = _normalize_source(d.get("source"), default_source)
        if src:
            entry["source"] = src
        dialogues.append(entry)

    choices = []
    for c in _ensure_list(raw.get("contrastive_choices")):
        if not isinstance(c, dict) or not c.get("options") or len(_ensure_list(c["options"])) < 2:
            continue
        opts = [str(o).strip() for o in _ensure_list(c["options"])]
        ci = int(c.get("correct_index") or 0)
        if ci < 0 or ci >= len(opts):
            ci = 0
        entry = {
            "id": str(c.get("id") or f"c_{uuid.uuid4().hex[:6]}"),
            "sentence_before": str(c.get("sentence_before") or "").strip(),
            "sentence_after": str(c.get("sentence_after") or "").strip(),
            "scene_hint": str(c.get("scene_hint") or "").strip(),
            "image_url": str(c.get("image_url") or "").strip(),
            "translation": str(c.get("translation") or "").strip(),
            "options": opts,
            "correct_index": ci,
            "explanation": str(c.get("explanation") or "").strip(),
        }
        src = _normalize_source(c.get("source"), default_source)
        if src:
            entry["source"] = src
        choices.append(entry)

    word_bank = [str(w).strip() for w in _ensure_list(raw.get("dialogue_word_bank")) if str(w).strip()]
    fill_word_bank = [str(w).strip() for w in _ensure_list(raw.get("fill_word_bank")) if str(w).strip()]

    fill_blanks = []
    for f in _ensure_list(raw.get("fill_blanks")):
        if not isinstance(f, dict) or not f.get("answers"):
            continue
        entry = {
            "id": str(f.get("id") or f"fb_{uuid.uuid4().hex[:6]}"),
            "before": str(f.get("before") or "").strip(),
            "after": str(f.get("after") or "").strip(),
            "cue": str(f.get("cue") or "").strip(),
            "scene_hint": str(f.get("scene_hint") or "").strip(),
            "image_url": str(f.get("image_url") or "").strip(),
            "answers": [str(a).strip() for a in _ensure_list(f["answers"])],
            "accepted": [str(a).strip() for a in _ensure_list(f.get("accepted"))],
            "translation": str(f.get("translation") or "").strip(),
        }
        src = _normalize_source(f.get("source"), default_source)
        if src:
            entry["source"] = src
        fill_blanks.append(entry)

    sentence_builders = []
    for sb in _ensure_list(raw.get("sentence_builders")):
        if not isinstance(sb, dict) or not sb.get("answer") or not sb.get("cues"):
            continue
        entry = {
            "id": str(sb.get("id") or f"sb_{uuid.uuid4().hex[:6]}"),
            "cues": [str(c).strip() for c in _ensure_list(sb["cues"]) if str(c).strip()],
            "scene_hint": str(sb.get("scene_hint") or "").strip(),
            "image_url": str(sb.get("image_url") or "").strip(),
            "answer": str(sb["answer"]).strip(),
            "accepted": [str(a).strip() for a in _ensure_list(sb.get("accepted"))],
            "translation": str(sb.get("translation") or "").strip(),
        }
        src = _normalize_source(sb.get("source"), default_source)
        if src:
            entry["source"] = src
        sentence_builders.append(entry)

    match_and_combine = None
    mc = raw.get("match_and_combine")
    if isinstance(mc, dict) and _ensure_list(mc.get("pairs")):
        pairs = []
        for p in _ensure_list(mc.get("pairs")):
            if not isinstance(p, dict) or not p.get("left") or not p.get("right") or not p.get("combined"):
                continue
            p_entry: dict[str, Any] = {
                "id": str(p.get("id") or f"p_{uuid.uuid4().hex[:6]}"),
                "left": str(p["left"]).strip(),
                "right": str(p["right"]).strip(),
                "combined": str(p["combined"]).strip(),
                "accepted": [str(a).strip() for a in _ensure_list(p.get("accepted"))],
            }
            for opt_k in ("prompt_speaker", "prompt", "prompt_en", "response_speaker"):
                if p.get(opt_k):
                    p_entry[opt_k] = str(p[opt_k]).strip()
            src = _normalize_source(p.get("source"), default_source)
            if src:
                p_entry["source"] = src
            pairs.append(p_entry)
        if pairs:
            ex_p = mc.get("example_pair") if isinstance(mc.get("example_pair"), dict) else None
            ex_entry: dict[str, Any] | None = None
            if ex_p and ex_p.get("left") and ex_p.get("combined"):
                ex_entry = {
                    "left": str(ex_p.get("left") or "").strip(),
                    "right": str(ex_p.get("right") or "").strip(),
                    "combined": str(ex_p.get("combined") or "").strip(),
                }
                for opt_k in ("prompt_speaker", "prompt", "response_speaker"):
                    if ex_p.get(opt_k):
                        ex_entry[opt_k] = str(ex_p[opt_k]).strip()
            match_and_combine = {
                "title": str(mc.get("title") or "Match and combine into one sentence").strip(),
                "example_pair": ex_entry,
                "pairs": pairs,
            }

    dialogue_example = None
    dex = raw.get("dialogue_example")
    if isinstance(dex, dict) and dex.get("prompt") and dex.get("response"):
        dialogue_example = {
            "prompt_speaker": str(dex.get("prompt_speaker") or "가").strip(),
            "prompt": str(dex["prompt"]).strip(),
            "response_speaker": str(dex.get("response_speaker") or "나").strip(),
            "response": str(dex["response"]).strip(),
        }

    result: dict[str, Any] = {
        "conjugation_tables": tables,
        "match_and_combine": match_and_combine,
        "fill_word_bank": fill_word_bank,
        "fill_blanks": fill_blanks,
        "sentence_builders": sentence_builders,
        "dialogue_word_bank": word_bank,
        "dialogue_completions": dialogues,
        "contrastive_choices": choices,
    }
    if dialogue_example:
        result["dialogue_example"] = dialogue_example
    return result


async def generate_grammar_exercises(lesson: dict, vocab_cards: list[dict]) -> dict:
    llm = get_llm_provider()
    guide = lesson.get("guide") or {}
    vocab_block = (
        "\n".join(f"- {c['korean']} ({c['english']})" for c in vocab_cards[:15])
        if vocab_cards
        else "(No linked vocabulary set — use common TOPIK 1-2 everyday verbs, adjectives, and nouns.)"
    )

    system_prompt = (
        "당신은 서울에서 한국어 교재와 워크북을 집필하는 한국어 교육 전문가입니다. "
        "학습자가 직접 제공한 문법 설명과 규칙을 기준으로, "
        "워크북 3단계 연습문제(1. 활용표 쓰기, 2. 대화 완성, 3. 알맞은 표현 고르기)를 "
        "정확한 JSON 형식으로 생성하세요. 일본어·중국어 등 제3의 외국어를 섞지 마세요."
    )

    user_prompt = f"""아래 문법 항목과 사용자 노트를 바탕으로 한국어 워크북 연습문제를 생성하세요.

[문법 항목]
- 제목: {lesson.get("title", "")}
- 수준: {lesson.get("level", "TOPIK 1")}
- 설명: {guide.get("explanation", "")}
- 규칙표: {json.dumps(guide.get("rule_groups", []), ensure_ascii=False)}
- 주의사항: {json.dumps(guide.get("warnings", []), ensure_ascii=False)}
- 예문: {json.dumps(guide.get("examples", []), ensure_ascii=False)}

[활용할 어휘 목록]
{vocab_block}

[출력 요구사항]
정확히 아래 JSON 스키마만 반환하세요:
{{
  "conjugation_tables": [
    {{
      "title": "짧은 표 제목",
      "columns": ["활용 열 이름"],
      "example_row": {{"base": "기본형", "answers": ["예시 정답"]}},
      "rows": [
        {{"base": "기본형", "answers": ["정답"], "hint": "불규칙 힌트(선택)"}}
      ]
    }}
  ],
  "dialogue_word_bank": [],
  "dialogue_completions": [
    {{
      "prompt_speaker": "가",
      "prompt": "한국어 질문",
      "prompt_en": "English translation",
      "response_speaker": "나",
      "prefix": "",
      "suffix": ".",
      "cue": "힌트 (예: 기본형 / 기본형)",
      "answers": ["정답 문장"],
      "accepted": []
    }}
  ],
  "contrastive_choices": [
    {{
      "sentence_before": "앞 부분",
      "sentence_after": "뒤 부분.",
      "translation": "English translation",
      "options": ["보기1", "보기2"],
      "correct_index": 0,
      "explanation": "1-sentence English explanation of why the correct option fits."
    }}
  ]
}}

- `conjugation_tables`: 1~2개 표, 총 5~6개 문제 행 (불규칙 활용이 있으면 꼭 포함)
- `dialogue_completions`: 4개 대화 완성 문제 (자연스러운 해요체)
- `contrastive_choices`: 4개 헷갈리는 문법/형태 구별 문제 (정확히 2개 보기)"""

    raw = await llm.generate_json(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        temperature=0.4,
    )
    if not isinstance(raw, dict):
        raise RuntimeError("LLM did not return a JSON object for grammar exercises.")

    normalized = _normalize_exercises(raw, default_source="generated")
    if (
        not normalized["conjugation_tables"]
        and not normalized["dialogue_completions"]
        and not normalized["contrastive_choices"]
    ):
        raise RuntimeError("LLM returned empty or invalid grammar exercises. Please try again.")
    return normalized
