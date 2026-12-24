from __future__ import annotations

from typing import Optional
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse

from db import db_session
from services.audio import get_or_create_word_audio

router = APIRouter(prefix="/api/audio", tags=["audio"])


@router.get("/word")
def get_word_audio(
    text: Optional[str] = Query(None),
    card_id: Optional[int] = Query(None),
    voice: Optional[str] = Query(None),
    lang: str = Query("ko"),
    speed: float = Query(1.0, ge=0.5, le=2.0),
    use_imported: bool = Query(True),
):
    resolved_text = (text or "").strip()
    imported_path: Optional[str] = None

    if card_id is not None:
        with db_session() as conn:
            card = conn.execute(
                "SELECT korean, imported_audio_path FROM cards WHERE id = ?", (card_id,)
            ).fetchone()
            if not card:
                raise HTTPException(status_code=404, detail="Card not found.")
            if not resolved_text:
                resolved_text = card["korean"]
            imported_path = card["imported_audio_path"]

    if not resolved_text:
        raise HTTPException(status_code=400, detail="Provide either `text` or `card_id`.")

    try:
        path, media_type, cache_hit = get_or_create_word_audio(
            text=resolved_text,
            voice=voice,
            lang=lang,
            speed=speed,
            imported_audio_rel_path=imported_path,
            use_imported=use_imported,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"TTS synthesis failed: {exc}") from exc

    return FileResponse(
        path=str(path),
        media_type=media_type,
        headers={
            "X-Audio-Cache": "HIT" if cache_hit else "MISS",
            "Cache-Control": "public, max-age=86400",
        },
    )
