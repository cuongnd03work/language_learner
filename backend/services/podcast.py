from __future__ import annotations

import json
import re
from typing import Optional

from config import get_settings
from db import db_session, parse_podcast_row, utc_now_iso
from providers.llm.factory import get_llm_provider
from providers.tts.factory import get_podcast_tts_provider
from services.audio import concat_segments_with_pauses

_HANGUL_RE = re.compile(r"[\uac00-\ud7af]")

DURATION_TURN_TARGETS = {
    "Auto": "8 to 12 dialogue turns",
    "Short (~1 min)": "6 to 8 dialogue turns",
    "Medium (~2 min)": "10 to 14 dialogue turns",
    "Long (~4 min)": "16 to 22 dialogue turns",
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


def _match_vocab_in_line(korean_text: str, vocab_cards: list[dict], claimed: list[str] | None = None) -> list[dict]:
    """Guarantees every vocabulary word appearing in a line is highlighted with its meaning."""
    found: list[dict] = []
    seen: set[str] = set()
    claimed_set = {w.strip() for w in (claimed or []) if isinstance(w, str) and w.strip()}

    for card in vocab_cards:
        word = card["korean"].strip()
        if not word or word in seen:
            continue
        # Match full word or dictionary-verb stem (drop trailing '다' for Korean verbs/adjectives)
        stem = word[:-1] if len(word) >= 2 and word.endswith("다") else word
        if word in korean_text or (len(stem) >= 2 and stem in korean_text) or word in claimed_set:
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
    vocab_lines = "\n".join(
        f"- {c['korean']} ({c['english']})" for c in vocab_cards
    )

    if language == "Korean + English":
        lang_instruction = (
            "Write a natural bilingual Korean + English podcast where the hosts converse primarily in Korean "
            "and briefly explain or weave in English meanings naturally so a learner understands the vocabulary in context. "
            "Each line's `korean` field should contain the spoken text (matching its language), and `english` should be the full English translation/summary."
        )
    else:
        lang_instruction = (
            "Write the spoken dialogue strictly in natural Korean (`korean` field) appropriate for the learner level, "
            "with no English words inside `korean`. Put the natural English translation in the `english` field."
        )

    check_in_instruction = (
        """Include 2 to 3 multiple-choice `check_in_questions` that test listening comprehension of the dialogue or vocabulary.
Each check-in question must have:
- `after_line_index`: 0-based index of the dialogue line after which the audio should pause for this question
- `question`: short question in English
- `options`: array of exactly 4 concise answer strings
- `correct_index`: integer 0..3
- `explanation`: 1 concise sentence explaining the answer"""
        if check_in_enabled
        else "Set `check_in_questions` to an empty array []."
    )

    system_prompt = (
        "You are an expert Korean language teacher and podcast scriptwriter. "
        "You ALWAYS respond with a single valid JSON object matching the exact requested schema. "
        "Do not wrap it in commentary."
    )

    user_prompt = f"""Create a Korean learning podcast script using the vocabulary list below.

Settings:
- Podcast type/style: {podcast_type}
- Speaker 1 name: {speaker1_name}
- Speaker 2 name: {speaker2_name}
- Target length: {turn_guide} ({duration})
- Learner level: {level}
- Language mode: {language}
{f'- Topic hint: {topic_hint}' if topic_hint.strip() else ''}

Vocabulary to naturally weave into the dialogue (use as many as possible, keeping them recognizable):
{vocab_lines}

Language instructions:
{lang_instruction}

Check-in questions instruction:
{check_in_instruction}

Return EXACTLY this JSON schema:
{{
  "title": "Engaging short title (English + optional Korean)",
  "summary": "1-2 sentence overview of the episode",
  "dialogue": [
    {{
      "speaker": "speaker1" | "speaker2",
      "speaker_name": "{speaker1_name}" or "{speaker2_name}",
      "korean": "The exact text to be spoken aloud by TTS",
      "english": "English translation of this turn",
      "target_words": ["exact vocabulary word(s) from the list used in this line"]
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
    raw_script = await llm.generate_json(system_prompt=system_prompt, user_prompt=user_prompt, temperature=0.7)

    raw_dialogue = raw_script.get("dialogue") or []
    if not isinstance(raw_dialogue, list) or not raw_dialogue:
        raise ValueError("LLM did not return any dialogue lines.")

    tts = get_podcast_tts_provider()
    segments = []
    normalized_dialogue: list[dict] = []

    for idx, turn in enumerate(raw_dialogue):
        if not isinstance(turn, dict):
            continue
        spoken = str(turn.get("korean") or turn.get("text") or "").strip()
        if not spoken:
            continue
        raw_spk = str(turn.get("speaker") or "").lower()
        is_s2 = raw_spk in ("speaker2", "speaker_2", "2", "b") or (
            raw_spk == "" and idx % 2 == 1
        )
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

    # Normalize check-in questions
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
