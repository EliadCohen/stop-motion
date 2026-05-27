import asyncio
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import List

import aiofiles
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse

from .ffmpeg import create_job, get_job, progress_stream, run_export
from .models import ExportRequest, OrderUpdate, Session
from .sessions import (
    DATA_DIR,
    cleanup_loop,
    create_session,
    delete_session,
    exports_path,
    frames_path,
    load_session,
    save_session,
)

_MAX_UPLOAD_BYTES = int(os.environ.get("MAX_UPLOAD_MB", "50")) * 1024 * 1024


@asynccontextmanager
async def lifespan(app: FastAPI):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    task = asyncio.create_task(cleanup_loop())
    yield
    task.cancel()


app = FastAPI(title="stop-motion", lifespan=lifespan)

_cors_origin = os.environ.get("CORS_ORIGIN", "*")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if _cors_origin == "*" else [_cors_origin],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _session_or_404(session_id: str) -> Session:
    s = load_session(session_id)
    if s is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return s


@app.post("/api/sessions", response_model=Session, status_code=201)
async def new_session():
    return create_session()


@app.get("/api/sessions/{session_id}", response_model=Session)
async def get_session(session_id: str):
    return _session_or_404(session_id)


@app.delete("/api/sessions/{session_id}")
async def remove_session(session_id: str):
    _session_or_404(session_id)
    delete_session(session_id)
    return {"ok": True}


@app.post("/api/sessions/{session_id}/files")
async def upload_files(session_id: str, files: List[UploadFile] = File(...)):
    session = _session_or_404(session_id)
    added = []
    for upload in files:
        content = await upload.read(_MAX_UPLOAD_BYTES + 1)
        if len(content) > _MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail=f"{upload.filename} exceeds upload size limit")
        frame_id = str(uuid.uuid4())
        suffix = Path(upload.filename or "frame.jpg").suffix or ".jpg"
        dest = frames_path(session_id) / f"{frame_id}{suffix}"
        async with aiofiles.open(dest, "wb") as f:
            await f.write(content)
        from .models import Frame
        frame = Frame(id=frame_id, filename=Path(upload.filename or f"frame{suffix}").name)
        session.frames.append(frame)
        added.append(frame)
    save_session(session)
    return added


@app.delete("/api/sessions/{session_id}/files/{frame_id}")
async def delete_file(session_id: str, frame_id: str):
    session = _session_or_404(session_id)
    frame = next((f for f in session.frames if f.id == frame_id), None)
    if not frame:
        raise HTTPException(status_code=404, detail="Frame not found")
    fpath = frames_path(session_id) / f"{frame_id}{Path(frame.filename).suffix}"
    if fpath.exists():
        fpath.unlink()
    session.frames = [f for f in session.frames if f.id != frame_id]
    save_session(session)
    return {"ok": True}


@app.put("/api/sessions/{session_id}/order", response_model=Session)
async def update_order(session_id: str, body: OrderUpdate):
    session = _session_or_404(session_id)
    id_map = {f.id: f for f in session.frames}
    updated = []
    for item in body.frames:
        if item.id not in id_map:
            raise HTTPException(status_code=400, detail=f"Unknown frame id: {item.id}")
        frame = id_map[item.id]
        frame.excluded = item.excluded
        updated.append(frame)
    session.frames = updated
    save_session(session)
    return session


@app.get("/api/sessions/{session_id}/frames/{frame_id}")
async def get_frame(session_id: str, frame_id: str):
    session = _session_or_404(session_id)
    frame = next((f for f in session.frames if f.id == frame_id), None)
    if not frame:
        raise HTTPException(status_code=404, detail="Frame not found")
    fpath = frames_path(session_id) / f"{frame_id}{Path(frame.filename).suffix}"
    if not fpath.exists():
        raise HTTPException(status_code=404, detail="Frame file missing")
    return FileResponse(fpath)


@app.post("/api/sessions/{session_id}/export")
async def start_export(session_id: str, request: ExportRequest):
    session = _session_or_404(session_id)
    job = create_job(session_id, request, session.frames)
    asyncio.create_task(run_export(job, request, list(session.frames)))
    return {"job_id": job.id}


@app.get("/api/sessions/{session_id}/export/{job_id}/progress")
async def export_progress(session_id: str, job_id: str):
    job = get_job(job_id)
    if not job or job.session_id != session_id:
        raise HTTPException(status_code=404, detail="Job not found")
    return StreamingResponse(progress_stream(job), media_type="text/event-stream")


@app.get("/api/sessions/{session_id}/export/{job_id}/download")
async def download_export(session_id: str, job_id: str):
    job = get_job(job_id)
    if not job or job.session_id != session_id:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status != "done":
        raise HTTPException(status_code=400, detail=f"Export not ready: {job.status}")
    if not job.output_path:
        raise HTTPException(status_code=500, detail="No output path")
    out = Path(job.output_path)
    if not out.exists():
        raise HTTPException(status_code=404, detail="Output file not found")
    return FileResponse(out, filename=f"animation.{job.format}")
