from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from config import PROJECT_ROOT, get_settings
from db import init_db
from routers import audio, dictionary, folders, grammar, podcasts, sets, study, system


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    settings.ensure_dirs()
    init_db()
    yield


app = FastAPI(title="KoriFlow — Local Korean Learning App", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(system.router)
app.include_router(folders.router)
app.include_router(sets.router)
app.include_router(study.router)
app.include_router(audio.router)
app.include_router(podcasts.router)
app.include_router(grammar.router)
app.include_router(dictionary.router)


@app.get("/media/{rel_path:path}")
def serve_media(rel_path: str):
    settings = get_settings()
    target = (settings.data_path / rel_path).resolve()
    try:
        target.relative_to(settings.data_path.resolve())
    except ValueError as exc:
        raise HTTPException(status_code=403, detail="Forbidden") from exc
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Media file not found")
    return FileResponse(path=str(target))


FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
if FRONTEND_DIST.is_dir():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith(("api/", "media/")):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        index_file = FRONTEND_DIST / "index.html"
        if index_file.is_file():
            return FileResponse(str(index_file))
        raise HTTPException(status_code=404, detail="Frontend not built")
