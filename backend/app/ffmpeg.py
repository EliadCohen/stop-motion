import asyncio
import json
import os
import re
import tempfile
import uuid
from pathlib import Path
from typing import AsyncIterator, Optional

from .models import ExportJob, ExportRequest, Frame
from .sessions import exports_path, frames_path

_jobs: dict[str, ExportJob] = {}


def get_job(job_id: str) -> Optional[ExportJob]:
    return _jobs.get(job_id)


def create_job(session_id: str, request: ExportRequest, frames: list[Frame]) -> ExportJob:
    active = [f for f in frames if not f.excluded]
    job = ExportJob(
        id=str(uuid.uuid4()),
        session_id=session_id,
        status="pending",
        format=request.format,
        total_frames=len(active),
    )
    _jobs[job.id] = job
    return job


def _quality_to_crf(quality: int) -> int:
    # quality 100 → CRF 18 (best), quality 1 → CRF 35 (worst)
    return round(35 - (quality - 1) * 17 / 99)


def _quality_to_gif_colors(quality: int) -> int:
    # quality 100 → 256 colors, quality 1 → 64 colors
    return round(64 + (quality - 1) * 192 / 99)


async def run_export(job: ExportJob, request: ExportRequest, frames: list[Frame]) -> None:
    active = [f for f in frames if not f.excluded]
    if not active:
        job.status = "error"
        job.error = "No frames to export"
        return

    src_dir = frames_path(job.session_id)
    out_dir = exports_path(job.session_id)
    ext = {"mp4": "mp4", "gif": "gif", "webm": "webm", "mov": "mov"}.get(request.format, request.format)
    out_path = out_dir / f"{job.id}.{ext}"
    job.output_path = str(out_path)
    job.status = "running"

    # Build concat list
    with tempfile.NamedTemporaryFile(mode="w", suffix=".txt", delete=False) as tf:
        concat_file = tf.name
        duration = 1.0 / max(request.fps, 1)
        for frame in active:
            fpath = src_dir / f"{frame.id}{Path(frame.filename).suffix}"
            tf.write(f"file '{fpath}'\n")
            tf.write(f"duration {duration:.6f}\n")
        # Repeat last entry (required by concat demuxer)
        last = active[-1]
        tf.write(f"file '{src_dir / (last.id + Path(last.filename).suffix)}'\n")

    try:
        if request.format == "gif":
            await _export_gif(job, request, concat_file, str(out_path))
        else:
            await _export_video(job, request, concat_file, str(out_path))
        job.status = "done"
    except Exception as e:
        job.status = "error"
        job.error = str(e)
    finally:
        try:
            os.unlink(concat_file)
        except FileNotFoundError:
            pass


async def _export_video(job: ExportJob, req: ExportRequest, concat: str, out: str) -> None:
    crf = _quality_to_crf(req.quality)
    codec_args: list[str]
    if req.codec:
        codec_args = ["-c:v", req.codec]
    elif req.format == "webm":
        codec_args = ["-c:v", "libvpx-vp9", "-crf", str(crf), "-b:v", "0"]
    elif req.format == "mov":
        codec_args = ["-c:v", "prores_ks", "-profile:v", "3"]
    else:  # mp4 default
        codec_args = ["-c:v", "libx264", "-crf", str(crf), "-pix_fmt", "yuv420p"]

    cmd = [
        "ffmpeg", "-y",
        "-f", "concat", "-safe", "0", "-i", concat,
        "-r", str(req.fps),
        *codec_args,
        out,
    ]
    await _run_ffmpeg(job, cmd)


async def _export_gif(job: ExportJob, req: ExportRequest, concat: str, out: str) -> None:
    colors = _quality_to_gif_colors(req.quality)
    palette = out + ".palette.png"

    palette_cmd = [
        "ffmpeg", "-y",
        "-f", "concat", "-safe", "0", "-i", concat,
        "-r", str(req.fps),
        "-vf", f"palettegen=max_colors={colors}",
        palette,
    ]
    proc = await asyncio.create_subprocess_exec(*palette_cmd, stderr=asyncio.subprocess.PIPE)
    await proc.wait()
    if proc.returncode != 0:
        raise RuntimeError("ffmpeg palette generation failed")

    render_cmd = [
        "ffmpeg", "-y",
        "-f", "concat", "-safe", "0", "-i", concat,
        "-i", palette,
        "-r", str(req.fps),
        "-lavfi", "paletteuse",
        out,
    ]
    await _run_ffmpeg(job, render_cmd)

    try:
        os.unlink(palette)
    except FileNotFoundError:
        pass


async def _run_ffmpeg(job: ExportJob, cmd: list[str]) -> None:
    proc = await asyncio.create_subprocess_exec(*cmd, stderr=asyncio.subprocess.PIPE)
    assert proc.stderr
    async for line in proc.stderr:
        m = re.search(r"frame=\s*(\d+)", line.decode(errors="replace"))
        if m:
            job.current_frame = int(m.group(1))
    await proc.wait()
    if proc.returncode != 0:
        raise RuntimeError(f"ffmpeg exited {proc.returncode}")


async def progress_stream(job: ExportJob) -> AsyncIterator[str]:
    while job.status in ("pending", "running"):
        pct = int(job.current_frame / job.total_frames * 100) if job.total_frames else 0
        payload = json.dumps({
            "status": job.status,
            "frame": job.current_frame,
            "total": job.total_frames,
            "pct": pct,
        })
        yield f"data: {payload}\n\n"
        await asyncio.sleep(0.4)
    pct = 100 if job.status == "done" else 0
    yield f"data: {json.dumps({'status': job.status, 'frame': job.current_frame, 'total': job.total_frames, 'pct': pct, 'error': job.error})}\n\n"
