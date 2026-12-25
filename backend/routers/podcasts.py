from __future__ import annotations

from fastapi import APIRouter, HTTPException

from config import get_settings
from db import db_session, parse_podcast_row
from models import PodcastGenerateRequest
from services.podcast import generate_podcast_episode

router = APIRouter(prefix="/api", tags=["podcasts"])


@router.get("/podcasts")
def list_all_podcasts() -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT p.*, s.title AS set_title
            FROM podcasts p
            LEFT JOIN study_sets s ON s.id = p.set_id
            ORDER BY p.created_at DESC, p.id DESC
            """
        ).fetchall()
        return [parse_podcast_row(r) for r in rows]


@router.get("/sets/{set_id}/podcasts")
def list_set_podcasts(set_id: int) -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM podcasts WHERE set_id = ? ORDER BY created_at DESC, id DESC",
            (set_id,),
        ).fetchall()
        return [parse_podcast_row(r) for r in rows]


@router.post("/sets/{set_id}/podcasts/generate")
async def generate_podcast(set_id: int, payload: PodcastGenerateRequest) -> dict:
    try:
        return await generate_podcast_episode(
            set_id=set_id,
            podcast_type=payload.podcast_type,
            speaker1_voice=payload.speaker1_voice,
            speaker2_voice=payload.speaker2_voice,
            speaker1_name=payload.speaker1_name,
            speaker2_name=payload.speaker2_name,
            duration=payload.duration,
            level=payload.level,
            language=payload.language,
            check_in_questions=payload.check_in_questions,
            card_ids=payload.card_ids,
            topic_hint=payload.topic_hint,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Podcast generation failed: {exc}") from exc


@router.get("/podcasts/{podcast_id}")
def get_podcast(podcast_id: int) -> dict:
    with db_session() as conn:
        row = conn.execute("SELECT * FROM podcasts WHERE id = ?", (podcast_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Podcast not found.")
        return parse_podcast_row(row)


@router.delete("/podcasts/{podcast_id}")
def delete_podcast(podcast_id: int) -> dict:
    settings = get_settings()
    with db_session() as conn:
        row = conn.execute("SELECT audio_path FROM podcasts WHERE id = ?", (podcast_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Podcast not found.")
        audio_path = row["audio_path"]
        conn.execute("DELETE FROM podcasts WHERE id = ?", (podcast_id,))

    if audio_path:
        target = settings.data_path / audio_path
        target.unlink(missing_ok=True)
    return {"deleted": True, "podcast_id": podcast_id}
