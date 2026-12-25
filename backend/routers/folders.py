from __future__ import annotations

import shutil
from fastapi import APIRouter, HTTPException, Query

from config import get_settings
from db import db_session, row_to_dict, utc_now_iso
from models import FolderCreate, FolderSetsUpdate, FolderUpdate
from routers.sets import _fetch_set_with_stats

router = APIRouter(prefix="/api", tags=["folders"])


def _fetch_folder_stats(conn, folder_id: int) -> dict | None:
    row = conn.execute(
        """
        SELECT
            f.*,
            COUNT(DISTINCT fs.set_id) AS set_count,
            COALESCE((
                SELECT COUNT(c.id)
                FROM folder_sets fs2
                JOIN cards c ON c.set_id = fs2.set_id
                WHERE fs2.folder_id = f.id
            ), 0) AS total_cards,
            COALESCE((
                SELECT SUM(CASE WHEN c.familiarity = 2 OR c.mastery_status = 'mastered' THEN 1 ELSE 0 END)
                FROM folder_sets fs2
                JOIN cards c ON c.set_id = fs2.set_id
                WHERE fs2.folder_id = f.id
            ), 0) AS mastered_cards
        FROM folders f
        LEFT JOIN folder_sets fs ON fs.folder_id = f.id
        WHERE f.id = ?
        GROUP BY f.id
        """,
        (folder_id,),
    ).fetchone()
    if not row:
        return None
    d = row_to_dict(row)
    d["set_count"] = int(d["set_count"] or 0)
    d["total_cards"] = int(d["total_cards"] or 0)
    d["mastered_cards"] = int(d["mastered_cards"] or 0)
    return d


@router.get("/folders")
def list_folders() -> list[dict]:
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT
                f.*,
                COUNT(DISTINCT fs.set_id) AS set_count,
                COALESCE((
                    SELECT COUNT(c.id)
                    FROM folder_sets fs2
                    JOIN cards c ON c.set_id = fs2.set_id
                    WHERE fs2.folder_id = f.id
                ), 0) AS total_cards,
                COALESCE((
                    SELECT SUM(CASE WHEN c.familiarity = 2 OR c.mastery_status = 'mastered' THEN 1 ELSE 0 END)
                    FROM folder_sets fs2
                    JOIN cards c ON c.set_id = fs2.set_id
                    WHERE fs2.folder_id = f.id
                ), 0) AS mastered_cards
            FROM folders f
            LEFT JOIN folder_sets fs ON fs.folder_id = f.id
            GROUP BY f.id
            ORDER BY f.pinned DESC, f.updated_at DESC, f.id DESC
            """
        ).fetchall()
        out = []
        for r in rows:
            d = row_to_dict(r)
            d["set_count"] = int(d["set_count"] or 0)
            d["total_cards"] = int(d["total_cards"] or 0)
            d["mastered_cards"] = int(d["mastered_cards"] or 0)
            out.append(d)
        return out


@router.post("/folders")
def create_folder(payload: FolderCreate) -> dict:
    now = utc_now_iso()
    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO folders (name, description, pinned, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (payload.name.strip(), payload.description.strip(), int(payload.pinned), now, now),
        )
        folder = _fetch_folder_stats(conn, cur.lastrowid)
        folder["sets"] = []
        return folder


@router.get("/folders/{folder_id}")
def get_folder(folder_id: int) -> dict:
    with db_session() as conn:
        folder = _fetch_folder_stats(conn, folder_id)
        if not folder:
            raise HTTPException(status_code=404, detail="Folder not found.")
        s_rows = conn.execute(
            """
            SELECT fs.set_id
            FROM folder_sets fs
            JOIN study_sets s ON s.id = fs.set_id
            WHERE fs.folder_id = ?
            ORDER BY s.title COLLATE NOCASE ASC, fs.added_at ASC
            """,
            (folder_id,),
        ).fetchall()
        sets = []
        for sr in s_rows:
            sd = _fetch_set_with_stats(conn, int(sr["set_id"]))
            if sd:
                sets.append(sd)
        folder["sets"] = sets
        return folder


@router.patch("/folders/{folder_id}")
def update_folder(folder_id: int, payload: FolderUpdate) -> dict:
    with db_session() as conn:
        existing = conn.execute("SELECT * FROM folders WHERE id = ?", (folder_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Folder not found.")
        name = payload.name.strip() if payload.name is not None else existing["name"]
        desc = payload.description.strip() if payload.description is not None else existing["description"]
        pinned = int(payload.pinned) if payload.pinned is not None else int(existing["pinned"] or 0)
        conn.execute(
            "UPDATE folders SET name = ?, description = ?, pinned = ?, updated_at = ? WHERE id = ?",
            (name, desc, pinned, utc_now_iso(), folder_id),
        )
        return _fetch_folder_stats(conn, folder_id)


@router.delete("/folders/{folder_id}")
def delete_folder(folder_id: int, delete_sets: bool = Query(False)) -> dict:
    settings = get_settings()
    podcast_paths: list[str] = []
    deleted_set_ids: list[int] = []
    with db_session() as conn:
        existing = conn.execute("SELECT id FROM folders WHERE id = ?", (folder_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Folder not found.")
        if delete_sets:
            # Only delete sets that belong exclusively to this folder
            rows = conn.execute(
                """
                SELECT fs.set_id
                FROM folder_sets fs
                WHERE fs.folder_id = ?
                  AND NOT EXISTS (
                      SELECT 1 FROM folder_sets fs2
                      WHERE fs2.set_id = fs.set_id AND fs2.folder_id != ?
                  )
                """,
                (folder_id, folder_id),
            ).fetchall()
            deleted_set_ids = [int(r["set_id"]) for r in rows]
            if deleted_set_ids:
                ph = ",".join("?" for _ in deleted_set_ids)
                p_rows = conn.execute(
                    f"SELECT audio_path FROM podcasts WHERE set_id IN ({ph})",
                    deleted_set_ids,
                ).fetchall()
                podcast_paths = [r["audio_path"] for r in p_rows if r["audio_path"]]
                conn.execute(f"DELETE FROM study_sets WHERE id IN ({ph})", deleted_set_ids)
        conn.execute("DELETE FROM folders WHERE id = ?", (folder_id,))

    for rel in podcast_paths:
        (settings.data_path / rel).unlink(missing_ok=True)
    for sid in deleted_set_ids:
        imp_dir = settings.imported_audio_dir / str(sid)
        if imp_dir.is_dir():
            shutil.rmtree(imp_dir, ignore_errors=True)
    return {"deleted": True, "folder_id": folder_id, "deleted_sets": len(deleted_set_ids)}


@router.post("/folders/{folder_id}/sets/{set_id}")
def add_set_to_folder(folder_id: int, set_id: int) -> dict:
    now = utc_now_iso()
    with db_session() as conn:
        if not conn.execute("SELECT id FROM folders WHERE id = ?", (folder_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Folder not found.")
        if not conn.execute("SELECT id FROM study_sets WHERE id = ?", (set_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Study set not found.")
        conn.execute(
            "INSERT OR IGNORE INTO folder_sets (folder_id, set_id, added_at) VALUES (?, ?, ?)",
            (folder_id, set_id, now),
        )
        conn.execute("UPDATE folders SET updated_at = ? WHERE id = ?", (now, folder_id))
        return _fetch_folder_stats(conn, folder_id)


@router.delete("/folders/{folder_id}/sets/{set_id}")
def remove_set_from_folder(folder_id: int, set_id: int) -> dict:
    now = utc_now_iso()
    with db_session() as conn:
        conn.execute(
            "DELETE FROM folder_sets WHERE folder_id = ? AND set_id = ?",
            (folder_id, set_id),
        )
        conn.execute("UPDATE folders SET updated_at = ? WHERE id = ?", (now, folder_id))
        folder = _fetch_folder_stats(conn, folder_id)
        if not folder:
            raise HTTPException(status_code=404, detail="Folder not found.")
        return folder


@router.put("/folders/{folder_id}/sets")
def replace_folder_sets(folder_id: int, payload: FolderSetsUpdate) -> dict:
    now = utc_now_iso()
    with db_session() as conn:
        if not conn.execute("SELECT id FROM folders WHERE id = ?", (folder_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Folder not found.")
        conn.execute("DELETE FROM folder_sets WHERE folder_id = ?", (folder_id,))
        for sid in dict.fromkeys(payload.set_ids):
            if conn.execute("SELECT id FROM study_sets WHERE id = ?", (sid,)).fetchone():
                conn.execute(
                    "INSERT OR IGNORE INTO folder_sets (folder_id, set_id, added_at) VALUES (?, ?, ?)",
                    (folder_id, sid, now),
                )
        conn.execute("UPDATE folders SET updated_at = ? WHERE id = ?", (now, folder_id))
        return _fetch_folder_stats(conn, folder_id)
