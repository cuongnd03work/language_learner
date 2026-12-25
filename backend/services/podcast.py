from __future__ import annotations

import json
import logging
import re
from typing import Optional

from config import get_settings
from db import db_session, parse_podcast_row, utc_now_iso
from providers.llm.factory import get_llm_provider
from providers.tts.factory import get_podcast_tts_provider
from services.audio import concat_segments_with_pauses

logger = logging.getLogger("koriflow.podcast")

_HANGUL_RE = re.compile(r"[\uac00-\ud7af]")
_JAPANESE_KANA_RE = re.compile(r"[\u3040-\u30ff\u31f0-\u31ff]")
_CJK_RE = re.compile(r"[\u4e00-\u9fff\u3400-\u4dbf]")
_LATIN_WORD_RE = re.compile(r"[A-Za-z]+")
_KNOWN_TYPOS = ("좋해요", "괜찬아", "맜있", "갔애요", "먹애요")

DURATION_TURN_TARGETS = {
    "Auto": "8~10턴 (자연스러운 길이)",
    "Short (~1 min)": "6~8턴 (약 1분)",
    "Medium (~2 min)": "10~12턴 (약 2분)",
    "Long (~4 min)": "14~18턴 (약 4분)",
}


def _default_speaker_name(voice_id: str, fallback: str) -> str:
    label_map = {
        "F1": "Jisoo",
        "F2": "Minji",
        "F3": "Seoyeon",
        "F4": "Haeun",
        "F5": "Yuna",
        "M1": "Minjun",
        "M2": "Seojun",
        "M3": "Dohyun",
        "M4": "Jihoon",
        "M5": "Hyunwoo",
        "Sohee": "Sohee",
        "Vivian": "Vivian",
        "Ryan": "Ryan",
        "Aiden": "Aiden",
    }
    return label_map.get(voice_id, fallback)


def _match_vocab_in_line(
    korean_text: str, vocab_cards: list[dict], claimed: list[str] | None = None
) -> list[dict]:
    """Guarantees every vocabulary word appearing in a line is highlighted with its meaning."""
    found: list[dict] = []
    seen: set[str] = set()
    claimed_set = {w.strip() for w in (claimed or []) if isinstance(w, str) and w.strip()}

    for card in vocab_cards:
        word = card["korean"].strip()
        if not word or word in seen:
            continue
        stem = word[:-1] if len(word) >= 2 and word.endswith("다") else word
        first_token = word.split()[0] if " " in word else word
        if (
            word in korean_text
            or (len(stem) >= 2 and stem in korean_text)
            or (len(first_token) >= 2 and first_token in korean_text)
            or word in claimed_set
        ):
            found.append(
                {
                    "card_id": card["id"],
                    "korean": word,
                    "english": card["english"],
                    "romanization": card.get("romanization", ""),
                }
            )
            seen.add(word)
    return found


def find_foreign_script_issues(dialogue: list[dict], language: str) -> list[str]:
    """Zero-cost Python validator catching Japanese/Chinese/Latin leaks & obvious typos."""
    issues: list[str] = []
    korean_only = language.strip().lower() == "korean"
    for idx, turn in enumerate(dialogue):
        if not isinstance(turn, dict):
            continue
        txt = str(turn.get("korean") or turn.get("text") or "")
        if not txt:
            continue
        if _JAPANESE_KANA_RE.search(txt):
            issues.append(f"Line {idx}: contains Japanese characters -> {txt[:80]}")
        if _CJK_RE.search(txt):
            issues.append(f"Line {idx}: contains Chinese/Kanji/Hanja characters -> {txt[:80]}")
        if korean_only:
            latin = _LATIN_WORD_RE.findall(txt)
            if latin:
                issues.append(f"Line {idx}: contains non-Korean Latin words {latin} -> {txt[:80]}")
        for bad in _KNOWN_TYPOS:
            if bad in txt:
                issues.append(f"Line {idx}: typo '{bad}' -> {txt[:80]}")
    return issues


def _strip_stray_foreign_chars(text: str, korean_only: bool) -> str:
    cleaned = _JAPANESE_KANA_RE.sub("", text)
    cleaned = _CJK_RE.sub("", cleaned)
    if korean_only:
        cleaned = _LATIN_WORD_RE.sub("", cleaned)
    cleaned = re.sub(r"좋해요", "좋아요", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned


def _build_prompts(
    vocab_cards: list[dict],
    podcast_type: str,
    speaker1_name: str,
    speaker2_name: str,
    duration: str,
    level: str,
    language: str,
    check_in_enabled: bool,
    topic_hint: str,
) -> tuple[str, str]:
    turn_guide = DURATION_TURN_TARGETS.get(duration, DURATION_TURN_TARGETS["Auto"])
    vocab_lines = "\n".join(f"- {c['korean']} : {c['english']}" for c in vocab_cards)

    if language == "Korean + English":
        lang_rule = (
            "한국어를 중심으로 자연스럽게 대화하되, 꼭 필요한 곳에서만 영어로 짧게 의미를 설명하는 이중언어 팟캐스트로 작성하세요. "
            "단, 일본어(히라가나/가타카나/한자), 중국어, 스페인어 등 제3의 외국어는 절대 섞지 마세요."
        )
    else:
        lang_rule = (
            "모든 대사(`korean` 필드)는 100% 순수한 자연스러운 한국어(한글, 숫자, 기본 문장부호만)로 작성하세요. "
            "영어 단어, 일본어(히라가나/가타카나/한자), 중국어, 스페인어(예: Bueno 등)는 단 한 글자도 포함하지 마세요."
        )

    check_in_rule = (
        """대화 내용과 핵심 어휘의 이해도를 확인하는 `check_in_questions`를 2~3개 포함하세요.
- `after_line_index`: 질문을 보여줄 대사의 0부터 시작하는 인덱스
- `question`: 짧은 영어 질문
- `options`: 정확히 4개의 간결한 영어 보기
- `correct_index`: 0~3 정수
- `explanation`: 정답 이유를 영어로 1문장"""
        if check_in_enabled
        else "`check_in_questions`는 빈 배열 `[]`로 반환하세요."
    )

    system_prompt = (
        "당신은 서울에서 태어나 자란 한국어 원어민 라디오 작가이자 한국어 교육 전문가입니다. "
        "번역투나 교과서처럼 딱딱한 문장을 피하고, 실제 한국인들이 카페나 길에서 나누는 자연스럽고 매끄러운 구어체(해요체) 대본을 작성합니다. "
        "일본어·중국어·스페인어 등 다른 언어의 글자를 절대 섞지 마세요. "
        "반드시 요청된 JSON 객체 하나만 출력하고, 설명이나 코드블록 바깥 텍스트는 쓰지 마세요."
    )

    few_shot = f"""자연스러운 한국어 대화 예시 (톤 참고용):
- {speaker1_name}: "어, {speaker2_name} 씨, 오늘 날씨 진짜 쌀쌀하네요. 따뜻한 거 마실래요?"
- {speaker2_name}: "그러게요! 아침에 나올 때 깜짝 놀랐어요. 저는 따뜻한 라떼 한 잔 할래요."
- {speaker1_name}: "아, 저도요. 근데 오늘 저녁에 비 온대요. 우산 챙겨 오셨어요?" """

    user_prompt = f"""아래 단어 목록을 자연스럽게 녹여서 한국어 학습용 팟캐스트 대본을 작성해 주세요.

[설정]
- 형식: {podcast_type}
- 화자 1: {speaker1_name} (`speaker1`)
- 화자 2: {speaker2_name} (`speaker2`)
- 길이: {turn_guide}
- 학습자 수준: {level}
- 언어 모드: {language}
{f'- 상황/주제: {topic_hint}' if topic_hint.strip() else '- 상황/주제: 단어 목록에 가장 잘 어울리는 하나의 구체적인 일상 상황'}

[핵심 어휘 — 문맥에 맞게 자연스럽게 활용형으로 변형해 사용]
{vocab_lines}

[필수 품질 규칙]
1. {lang_rule}
2. 반드시 **하나의 일관된 시간·장소·상황**을 처음부터 끝까지 유지하세요. (예: 처음에 "내일 눈 온대요"라고 했으면 뒤에 "오늘 눈 와요"처럼 모순되지 않게!)
3. 한국어 원어민이 실제로 쓰는 추임새(`진짜요?`, `그러게요`, `근데`, `아, 맞다`, `좋죠`)를 적당히 섞고, 맞춤법과 조사를 정확히 쓰세요. (`좋해요` 같은 오타 금지 → `좋아요`)
4. {few_shot}
5. 영어 번역(`english`)은 대사의 실제 뉘앙스를 살린 자연스러운 영어로 작성하세요.
6. Check-in 질문 규칙:
{check_in_rule}

정확히 아래 JSON 형식으로만 응답하세요:
{{
  "title": "짧고 흥미로운 제목 (영어 + 한국어)",
  "summary": "에피소드 한두 문장 영어 요약",
  "dialogue": [
    {{
      "speaker": "speaker1",
      "speaker_name": "{speaker1_name}",
      "korean": "자연스러운 한국어 대사",
      "english": "Natural English translation",
      "target_words": ["사용한 핵심 어휘 원형"]
    }}
  ],
  "check_in_questions": [
    {{
      "after_line_index": 2,
      "question": "...",
      "options": ["...", "...", "...", "..."],
      "correct_index": 0,
      "explanation": "..."
    }}
  ]
}}"""
    return system_prompt, user_prompt


async def _proofread_script(
    llm,
    script: dict,
    vocab_cards: list[dict],
    level: str,
    language: str,
    issues: list[str],
) -> dict:
    """Native Korean editor pass to remove foreign-token leaks, typos, and awkward phrasing."""
    vocab_summary = ", ".join(c["korean"] for c in vocab_cards)
    issues_block = (
        "\n[자동 감지된 오류 — 반드시 모두 수정]\n" + "\n".join(f"- {i}" for i in issues)
        if issues
        else ""
    )
    korean_only_note = (
        "`korean` 필드에 한글·숫자·문장부호 이외의 문자(영어, 일본어, 한자, 스페인어 등)를 단 한 글자도 남기지 마세요."
        if language == "Korean"
        else "제3의 외국어(일본어, 한자, 스페인어 등)를 단 한 글자도 남기지 마세요."
    )

    system_prompt = (
        "당신은 꼼꼼한 한국어 원어민 방송 대본 교열자입니다. "
        "주어진 JSON 대본을 읽고 어색한 번역투, 맞춤법 오류, 외국어 섞임, 앞뒤 모순을 완벽하게 고친 뒤 "
        "동일한 JSON 스키마 그대로 출력하세요."
    )
    user_prompt = f"""아래 팟캐스트 대본 JSON을 한국어 원어민 기준으로 교열해 주세요.

[교열 체크리스트]
1. {korean_only_note}
2. 맞춤법/조사/활용형 오류 수정 (예: `좋해요` → `좋아요`, `같이 쓸게요` → `같이 써요`, `먹어요?` → `먹을래요?`)
3. 처음부터 끝까지 시간대·날씨·사건이 서로 모순되지 않도록 논리를 맞추세요.
4. 핵심 어휘({vocab_summary})는 최대한 그대로 살리되, 문장이 {level} 수준에서 자연스럽게 흐르게 다듬으세요.
5. `english` 번역과 `check_in_questions`의 정답도 수정된 한국어 대본과 정확히 일치시키세요.
{issues_block}

[원본 JSON]
{json.dumps(script, ensure_ascii=False)}"""

    try:
        revised = await llm.generate_json(
            system_prompt=system_prompt, user_prompt=user_prompt, temperature=0.3
        )
        if isinstance(revised, dict) and isinstance(revised.get("dialogue"), list) and revised["dialogue"]:
            return revised
    except Exception as exc:
        logger.warning("Proofread pass failed, keeping original draft: %s", exc)
    return script


async def generate_podcast_episode(
    set_id: int,
    podcast_type: str,
    speaker1_voice: str,
    speaker2_voice: str,
    speaker1_name: str,
    speaker2_name: str,
    duration: str,
    level: str,
    language: str,
    check_in_questions: bool,
    card_ids: Optional[list[int]] = None,
    topic_hint: str = "",
) -> dict:
    settings = get_settings()
    settings.ensure_dirs()

    with db_session() as conn:
        set_row = conn.execute("SELECT * FROM study_sets WHERE id = ?", (set_id,)).fetchone()
        if not set_row:
            raise FileNotFoundError(f"Study set {set_id} not found.")
        if card_ids:
            placeholders = ",".join("?" for _ in card_ids)
            rows = conn.execute(
                f"SELECT id, korean, english, romanization FROM cards WHERE set_id = ? AND id IN ({placeholders})",
                [set_id, *card_ids],
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id, korean, english, romanization FROM cards WHERE set_id = ? ORDER BY id LIMIT 20",
                (set_id,),
            ).fetchall()
        vocab_cards = [dict(r) for r in rows]

    if not vocab_cards:
        raise ValueError("This study set has no cards. Add vocabulary words before generating a podcast.")

    s1_name = speaker1_name.strip() or _default_speaker_name(speaker1_voice, "Minji")
    s2_name = speaker2_name.strip() or _default_speaker_name(speaker2_voice, "Minjun")

    system_prompt, user_prompt = _build_prompts(
        vocab_cards=vocab_cards,
        podcast_type=podcast_type,
        speaker1_name=s1_name,
        speaker2_name=s2_name,
        duration=duration,
        level=level,
        language=language,
        check_in_enabled=check_in_questions,
        topic_hint=topic_hint,
    )

    llm = get_llm_provider()
    raw_script = await llm.generate_json(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        temperature=settings.llm_temperature,
    )

    raw_dialogue = raw_script.get("dialogue") or []
    if not isinstance(raw_dialogue, list) or not raw_dialogue:
        raise ValueError("LLM did not return any dialogue lines.")

    # Foreign-script & typo validator + optional native Korean proofread pass
    issues = find_foreign_script_issues(raw_dialogue, language)
    if settings.podcast_proofread_pass or issues:
        if issues:
            logger.warning("Foreign/typo issues detected in draft podcast: %s", issues)
        raw_script = await _proofread_script(
            llm=llm,
            script=raw_script,
            vocab_cards=vocab_cards,
            level=level,
            language=language,
            issues=issues,
        )
        raw_dialogue = raw_script.get("dialogue") or raw_dialogue

    korean_only = language.strip().lower() == "korean"
    tts = get_podcast_tts_provider()
    segments = []
    normalized_dialogue: list[dict] = []

    for idx, turn in enumerate(raw_dialogue):
        if not isinstance(turn, dict):
            continue
        spoken = str(turn.get("korean") or turn.get("text") or "").strip()
        spoken = _strip_stray_foreign_chars(spoken, korean_only=korean_only)
        if not spoken:
            continue
        raw_spk = str(turn.get("speaker") or "").lower()
        is_s2 = raw_spk in ("speaker2", "speaker_2", "2", "b") or (raw_spk == "" and idx % 2 == 1)
        speaker_key = "speaker2" if is_s2 else "speaker1"
        voice_id = speaker2_voice if is_s2 else speaker1_voice
        spk_display = str(turn.get("speaker_name") or (s2_name if is_s2 else s1_name)).strip()
        english_trans = str(turn.get("english") or "").strip()
        line_lang = "ko" if _HANGUL_RE.search(spoken) else "en"

        audio_seg = tts.synthesize(text=spoken, voice=voice_id, lang=line_lang, speed=0.98)
        segments.append(audio_seg)

        claimed = turn.get("target_words") if isinstance(turn.get("target_words"), list) else []
        matched_vocab = _match_vocab_in_line(spoken, vocab_cards, claimed=claimed)

        normalized_dialogue.append(
            {
                "index": len(normalized_dialogue),
                "speaker": speaker_key,
                "speaker_name": spk_display,
                "voice": voice_id,
                "korean": spoken,
                "english": english_trans,
                "matched_vocab": matched_vocab,
                "start_ms": 0,
                "end_ms": 0,
            }
        )

    if not normalized_dialogue:
        raise ValueError("All generated dialogue lines were empty.")

    wav_bytes, timings, total_ms = concat_segments_with_pauses(segments, pause_ms=380)
    for line, (start_ms, end_ms) in zip(normalized_dialogue, timings):
        line["start_ms"] = start_ms
        line["end_ms"] = end_ms

    normalized_check_ins: list[dict] = []
    if check_in_questions:
        raw_qs = raw_script.get("check_in_questions") or []
        if isinstance(raw_qs, list):
            max_idx = max(0, len(normalized_dialogue) - 1)
            for q_idx, q in enumerate(raw_qs):
                if not isinstance(q, dict):
                    continue
                options = [str(o).strip() for o in (q.get("options") or []) if str(o).strip()]
                question_text = str(q.get("question") or "").strip()
                if not question_text or len(options) < 2:
                    continue
                try:
                    after_idx = int(q.get("after_line_index", max_idx))
                except (TypeError, ValueError):
                    after_idx = max_idx
                after_idx = max(0, min(max_idx, after_idx))
                try:
                    correct_idx = int(q.get("correct_index", 0))
                except (TypeError, ValueError):
                    correct_idx = 0
                correct_idx = max(0, min(len(options) - 1, correct_idx))
                normalized_check_ins.append(
                    {
                        "id": f"q{q_idx + 1}",
                        "after_line_index": after_idx,
                        "question": question_text,
                        "options": options[:4],
                        "correct_index": correct_idx,
                        "explanation": str(q.get("explanation") or "").strip(),
                    }
                )

    title = str(raw_script.get("title") or f"{set_row['title']} — {podcast_type}").strip()
    summary = str(raw_script.get("summary") or "").strip()
    now = utc_now_iso()

    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO podcasts (
                set_id, title, summary, podcast_type, speaker1_voice, speaker2_voice,
                speaker1_name, speaker2_name, duration_setting, level, language_mode,
                check_in_enabled, audio_path, duration_ms, dialogue_json, check_in_json,
                tts_provider, llm_model, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?)
            """,
            (
                set_id,
                title,
                summary,
                podcast_type,
                speaker1_voice,
                speaker2_voice,
                s1_name,
                s2_name,
                duration,
                level,
                language,
                1 if check_in_questions else 0,
                total_ms,
                json.dumps(normalized_dialogue, ensure_ascii=False),
                json.dumps(normalized_check_ins, ensure_ascii=False),
                tts.name,
                llm.model,
                now,
            ),
        )
        podcast_id = cur.lastrowid
        audio_file = settings.podcasts_audio_dir / f"podcast_{podcast_id}.wav"
        audio_file.write_bytes(wav_bytes)
        rel_audio_path = f"audio/podcasts/podcast_{podcast_id}.wav"
        conn.execute(
            "UPDATE podcasts SET audio_path = ? WHERE id = ?",
            (rel_audio_path, podcast_id),
        )
        row = conn.execute("SELECT * FROM podcasts WHERE id = ?", (podcast_id,)).fetchone()
        return parse_podcast_row(row)
