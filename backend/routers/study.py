from __future__ import annotations

from fastapi import APIRouter, HTTPException

from db import db_session, row_to_dict, utc_now_iso
from models import ProgressUpdate

router = APIRouter(prefix="/api", tags=["study"])


@router.post("/cards/{card_id}/progress")
def update_card_progress(card_id: int, payload: ProgressUpdate) -> dict:
    with db_session() as conn:
        card = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
        if not card:
            raise HTTPException(status_code=404, detail="Card not found.")

        correct_count = int(card["correct_count"])
        wrong_count = int(card["wrong_count"])
        listening_correct = int(card["listening_correct"])
        listening_wrong = int(card["listening_wrong"])
        mastery_status = card["mastery_status"]

        if payload.mode == "listening" and payload.correct is not None:
            if payload.correct:
                listening_correct += 1
                correct_count += 1
            else:
                listening_wrong += 1
                wrong_count += 1
                mastery_status = "learning"
        elif payload.mode in ("learn", "flashcard") and payload.correct is not None:
            if payload.correct:
                correct_count += 1
            else:
                wrong_count += 1
                mastery_status = "learning"

        if payload.mastery_status is not None:
            mastery_status = payload.mastery_status
        elif payload.correct is True and correct_count >= 2 and mastery_status == "new":
            mastery_status = "learning"
        elif payload.correct is True and correct_count >= 4 and mastery_status != "mastered":
            mastery_status = "mastered"

        conn.execute(
            """
            UPDATE cards
            SET mastery_status = ?, correct_count = ?, wrong_count = ?,
                listening_correct = ?, listening_wrong = ?
            WHERE id = ?
            """,
            (
                mastery_status,
                correct_count,
                wrong_count,
                listening_correct,
                listening_wrong,
                card_id,
            ),
        )
        conn.execute(
            "UPDATE study_sets SET updated_at = ? WHERE id = ?",
            (utc_now_iso(), card["set_id"]),
        )
        updated = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
        return row_to_dict(updated)
