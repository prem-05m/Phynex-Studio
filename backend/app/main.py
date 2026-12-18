"""
Phynex Lyric Studio — FastAPI Backend
Main application entry point.
"""

import os
import uuid
import time
import shutil
import subprocess
import tempfile
import threading
import datetime
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, UploadFile, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.models.store import create_project, get_project, list_projects, delete_project
from app.models.job_store import register_job, get_job, get_job_for_project
from app.schemas.schemas import (
    ProjectCreateResponse, ProjectDetail, AudioInfoSchema,
    LyricsResponse, LyricsUpdateRequest, LrcLineSchema, LrcMetadataSchema,
    RenderRequest, StyleSchema, RenderStatusResponse,
)
from app.services.lrc_parser import parse_lrc, serialize_lrc, LrcLine
from app.services.audio_service import get_audio_info
from app.services.lyric_renderer import (
    LyricStyle,
    _create_gradient_background,
    _darken_overlay,
    _hex_to_rgb,
    _resolve_font,
)
from app.services.video_renderer import RenderJob, render_video
from app.services.dependency_service import get_system_health, resolve_ffmpeg_path, resolve_ffprobe_path

# ── Config ────────────────────────────────────────────────────────────────────

UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR", "./uploads"))
OUTPUT_DIR = Path(os.environ.get("OUTPUT_DIR", "./outputs"))
MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "500"))
MAX_CONCURRENT_RENDERS = int(os.environ.get("MAX_CONCURRENT_RENDERS", "2"))

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# Track active renders
_active_renders = 0
_render_lock = threading.Lock()

# In-memory parsed lyrics cache  {project_id: ParsedLrc}
_lyrics_cache: dict = {}

# ── App ───────────────────────────────────────────────────────────────────────

app = FastAPI(title="Phynex Lyric Studio API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Helpers ───────────────────────────────────────────────────────────────────

def _ts(t: float) -> str:
    return datetime.datetime.fromtimestamp(t, datetime.timezone.utc).isoformat()


def _project_to_detail(p) -> dict:
    ai = None
    if p.audio_path and p.audio_path.exists():
        try:
            info = get_audio_info(p.audio_path)
            ai = {
                "duration_seconds": info.duration_seconds,
                "sample_rate": info.sample_rate,
                "channels": info.channels,
                "bit_rate": info.bit_rate,
                "codec": info.codec,
                "title": info.title,
                "artist": info.artist,
                "album": info.album,
            }
        except Exception:
            pass

    return {
        "project_id": p.project_id,
        "status": p.status,
        "audio_filename": p.audio_filename,
        "lrc_filename": p.lrc_filename,
        "audio_info": ai,
        "style": p.style,
        "created_at": _ts(p.created_at),
        "updated_at": _ts(p.updated_at),
    }


def _schema_to_style(s: StyleSchema) -> LyricStyle:
    return LyricStyle(
        bg_color=s.bg_color,
        bg_gradient=s.bg_gradient,
        bg_image_path=s.bg_image_path,
        bg_image_darkness=s.bg_image_darkness,
        font_family=s.font_family,
        font_size=s.font_size,
        bold=s.bold,
        text_color=s.text_color,
        highlight_color=s.highlight_color,
        highlight_bg=s.highlight_bg,
        shadow=s.shadow,
        shadow_color=s.shadow_color,
        shadow_offset=tuple(s.shadow_offset),
        text_align=s.text_align,
        vertical_position=s.vertical_position,
        line_spacing=s.line_spacing,
        visible_lines=s.visible_lines,
        max_chars_per_line=s.max_chars_per_line,
        width=s.width,
        height=s.height,
        fps=s.fps,
    )


# ── Routes: Projects ─────────────────────────────────────────────────────────

@app.post("/api/projects", response_model=ProjectCreateResponse)
def api_create_project(project_id: Optional[str] = None):
    p = create_project(project_id)
    return {"project_id": p.project_id}


@app.get("/api/projects")
def api_list_projects():
    return [_project_to_detail(p) for p in list_projects()]


@app.get("/api/projects/{project_id}")
def api_get_project(project_id: str):
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    return _project_to_detail(p)


@app.delete("/api/projects/{project_id}")
def api_delete_project(project_id: str):
    if not delete_project(project_id):
        raise HTTPException(404, "Project not found")
    _lyrics_cache.pop(project_id, None)
    return {"deleted": True}


@app.put("/api/projects/{project_id}/style")
def api_update_project_style(project_id: str, body: StyleSchema):
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    p.style = body.dict()
    p.touch()
    return {"saved": True, "style": p.style}


# ── Routes: Upload ────────────────────────────────────────────────────────────

@app.post("/api/projects/{project_id}/upload")
async def api_upload_files(
    project_id: str,
    audio: Optional[UploadFile] = File(None),
    lrc: Optional[UploadFile] = File(None),
):
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")

    errors = []

    if audio:
        fname = audio.filename or ""
        if not fname.lower().endswith(".mp3"):
            errors.append("Audio file must be an MP3.")
        else:
            content = await audio.read()
            if len(content) > MAX_UPLOAD_MB * 1024 * 1024:
                errors.append(f"Audio file exceeds {MAX_UPLOAD_MB} MB limit.")
            elif len(content) < 100:
                errors.append("Audio file is too small to be valid.")
            else:
                # Basic MP3 check
                if not (content[:3] == b'ID3' or content[:2] in (b'\xff\xfb', b'\xff\xf3', b'\xff\xf2', b'\xff\xe3')):
                    errors.append("File does not appear to be a valid MP3.")
                else:
                    safe_name = f"{project_id}_audio.mp3"
                    dest = UPLOAD_DIR / safe_name
                    dest.write_bytes(content)
                    p.audio_path = dest
                    p.audio_filename = fname
                    try:
                        info = get_audio_info(dest)
                        p.audio_duration = info.duration_seconds
                    except Exception:
                        pass
                    p.touch()

    if lrc:
        fname = lrc.filename or ""
        if not fname.lower().endswith(".lrc"):
            errors.append("Lyrics file must be an LRC file.")
        else:
            content_bytes = await lrc.read()
            if len(content_bytes) > 10 * 1024 * 1024:
                errors.append("LRC file exceeds 10 MB limit.")
            else:
                try:
                    text = content_bytes.decode("utf-8-sig")
                except UnicodeDecodeError:
                    text = content_bytes.decode("latin-1", errors="replace")

                safe_name = f"{project_id}_lyrics.lrc"
                dest = UPLOAD_DIR / safe_name
                dest.write_text(text, encoding="utf-8")

                parsed = parse_lrc(text)
                _lyrics_cache[project_id] = parsed

                p.lrc_path = dest
                p.lrc_filename = fname
                p.touch()

    if errors:
        raise HTTPException(400, detail={"errors": errors})

    if p.audio_path and p.lrc_path:
        p.status = "ready"
    elif p.audio_path or p.lrc_path:
        p.status = "files_uploaded"

    p.touch()
    return _project_to_detail(p)


@app.post("/api/projects/{project_id}/background")
async def api_upload_background(project_id: str, file: UploadFile = File(...)):
    """Upload custom background image for video rendering."""
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")

    fname = file.filename or "bg.jpg"
    ext = fname.rsplit(".", 1)[-1].lower() if "." in fname else "jpg"
    if ext not in ("jpg", "jpeg", "png", "webp"):
        raise HTTPException(400, "Background must be an image (JPG, PNG, WEBP)")

    content = await file.read()
    dest = UPLOAD_DIR / f"{project_id}_bg.{ext}"
    dest.write_bytes(content)

    if not p.style:
        p.style = {}
    p.style["bg_image_path"] = str(dest)
    p.touch()

    return {"bg_image_path": str(dest), "url": f"/api/projects/{project_id}/background"}


@app.get("/api/projects/{project_id}/background")
def api_get_background(project_id: str):
    p = get_project(project_id)
    if not p or not p.style or not p.style.get("bg_image_path"):
        raise HTTPException(404, "No background image found")
    bg_path = Path(p.style["bg_image_path"])
    if not bg_path.exists():
        raise HTTPException(404, "Background file missing")
    return FileResponse(str(bg_path))


# ── Routes: Lyrics ────────────────────────────────────────────────────────────

@app.get("/api/projects/{project_id}/lyrics")
def api_get_lyrics(project_id: str):
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    if project_id not in _lyrics_cache:
        if p.lrc_path and p.lrc_path.exists():
            text = p.lrc_path.read_text(encoding="utf-8")
            _lyrics_cache[project_id] = parse_lrc(text)
        else:
            raise HTTPException(400, "No LRC file uploaded yet")

    parsed = _lyrics_cache[project_id]
    return {
        "metadata": {
            "title": parsed.metadata.title,
            "artist": parsed.metadata.artist,
            "album": parsed.metadata.album,
            "by": parsed.metadata.by,
            "offset": parsed.metadata.offset,
            "length": parsed.metadata.length,
            "extra": parsed.metadata.extra,
        },
        "lines": [
            {
                "time_seconds": l.time_seconds,
                "text": l.text,
                "original_timestamp": l.original_timestamp,
                "line_index": l.line_index,
                "is_valid": l.is_valid,
                "warnings": l.warnings,
            }
            for l in parsed.lines
        ],
        "warnings": parsed.warnings,
    }


@app.put("/api/projects/{project_id}/lyrics")
def api_update_lyrics(project_id: str, body: LyricsUpdateRequest):
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")

    from app.services.lrc_parser import ParsedLrc, LrcMetadata, LrcLine as LLrcLine
    meta = LrcMetadata(
        title=body.metadata.title,
        artist=body.metadata.artist,
        album=body.metadata.album,
        by=body.metadata.by,
        offset=body.metadata.offset,
        length=body.metadata.length,
        extra=body.metadata.extra,
    )
    lines = [
        LLrcLine(
            time_seconds=l.time_seconds,
            text=l.text,
            original_timestamp=l.original_timestamp,
            line_index=l.line_index,
        )
        for l in body.lines
    ]
    lines.sort(key=lambda l: l.time_seconds)

    parsed = ParsedLrc(metadata=meta, lines=lines, warnings=[], raw_lines=[])
    _lyrics_cache[project_id] = parsed

    if p.lrc_path:
        p.lrc_path.write_text(serialize_lrc(parsed), encoding="utf-8")
    p.touch()
    return {"saved": True}


@app.get("/api/projects/{project_id}/lyrics/download")
def api_download_lrc(project_id: str):
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    if project_id in _lyrics_cache:
        parsed = _lyrics_cache[project_id]
        content = serialize_lrc(parsed)
        if p.lrc_path:
            p.lrc_path.write_text(content, encoding="utf-8")
    if not p.lrc_path or not p.lrc_path.exists():
        raise HTTPException(404, "LRC file not found")
    return FileResponse(
        str(p.lrc_path),
        media_type="text/plain; charset=utf-8",
        filename=p.lrc_filename or "lyrics.lrc",
    )


# ── Routes: Render ────────────────────────────────────────────────────────────

@app.post("/api/projects/{project_id}/render")
def api_start_render(project_id: str, body: RenderRequest, background_tasks: BackgroundTasks):
    global _active_renders

    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    if p.status not in ("ready", "done", "failed"):
        raise HTTPException(400, f"Project not ready for rendering (status={p.status})")
    if not p.audio_path or not p.audio_path.exists():
        raise HTTPException(400, "No audio file uploaded")
    
    # Reload lyrics if not in cache
    if project_id not in _lyrics_cache:
        if p.lrc_path and p.lrc_path.exists():
            text = p.lrc_path.read_text(encoding="utf-8")
            _lyrics_cache[project_id] = parse_lrc(text)
        else:
            raise HTTPException(400, "No lyrics loaded")

    # Prevent duplicate renders
    existing = get_job_for_project(project_id)
    if existing and existing.status == "running":
        raise HTTPException(409, "Rendering already in progress")

    with _render_lock:
        if _active_renders >= MAX_CONCURRENT_RENDERS:
            raise HTTPException(429, "Server busy. Please wait for current renders to finish.")
        _active_renders += 1

    parsed = _lyrics_cache[project_id]
    style = _schema_to_style(body.style)

    # Save chosen style in project store
    p.style = body.style.dict()

    try:
        info = get_audio_info(p.audio_path)
        duration = info.duration_seconds
    except Exception as exc:
        with _render_lock:
            _active_renders -= 1
        raise HTTPException(500, f"Cannot read audio metadata: {exc}")

    output_path = OUTPUT_DIR / f"{project_id}_output.mp4"
    job = RenderJob(
        job_id=project_id,
        audio_path=p.audio_path,
        lrc_lines=parsed.lines,
        style=style,
        output_path=output_path,
        duration_seconds=duration,
    )
    register_job(job)
    p.render_job_id = project_id
    p.status = "rendering"
    p.output_path = output_path
    p.audio_duration = duration
    p.touch()

    def run():
        global _active_renders
        try:
            render_video(job)
            if job.status == "done":
                p.status = "done"
            elif job.status == "cancelled":
                p.status = "ready"
            else:
                p.status = "failed"
        finally:
            with _render_lock:
                _active_renders -= 1
            p.touch()

    background_tasks.add_task(run)
    return {"job_id": project_id, "status": "started"}


@app.get("/api/projects/{project_id}/render/status")
def api_render_status(project_id: str):
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")

    job = get_job_for_project(project_id)
    if not job:
        return {
            "job_id": project_id,
            "status": p.status,
            "progress": 100.0 if p.status == "done" else 0.0,
            "stage": "Not started",
            "elapsed": 0.0,
            "error": None,
            "download_url": f"/api/projects/{project_id}/download" if p.status == "done" else None,
        }

    return {
        "job_id": job.job_id,
        "status": job.status,
        "progress": job.progress,
        "stage": job.stage,
        "elapsed": job.elapsed,
        "error": job.error,
        "download_url": f"/api/projects/{project_id}/download" if job.status == "done" else None,
    }


@app.post("/api/projects/{project_id}/render/cancel")
def api_cancel_render(project_id: str):
    job = get_job_for_project(project_id)
    if not job:
        raise HTTPException(404, "No active render job found")
    if job.status != "running":
        raise HTTPException(400, f"Job is not running (status={job.status})")
    job.cancel_flag.set()
    return {"cancelled": True}


@app.get("/api/projects/{project_id}/download")
def api_download(project_id: str):
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    if not p.output_path or not p.output_path.exists():
        raise HTTPException(404, "Video not ready yet")
    if p.output_path.stat().st_size < 1024:
        raise HTTPException(500, "Output file appears corrupt")

    base_name = (p.audio_filename or "lyric_video").rsplit(".", 1)[0]
    return FileResponse(
        str(p.output_path),
        media_type="video/mp4",
        filename=f"{base_name}_lyric_video.mp4",
    )


@app.get("/api/projects/{project_id}/video")
def api_stream_video(project_id: str):
    """Stream exported video directly for in-browser playback."""
    p = get_project(project_id)
    if not p or not p.output_path or not p.output_path.exists():
        raise HTTPException(404, "Video not found")
    return FileResponse(str(p.output_path), media_type="video/mp4")


@app.get("/api/projects/{project_id}/audio")
def api_serve_audio(project_id: str):
    """Serve uploaded MP3 so the browser preview can play it."""
    p = get_project(project_id)
    if not p:
        raise HTTPException(404, "Project not found")
    if not p.audio_path or not p.audio_path.exists():
        raise HTTPException(404, "Audio file not found")
    return FileResponse(str(p.audio_path), media_type="audio/mpeg")


# ── Audio Editor Utilities (Audio → Video & MP3) ─────────────────────────────

def _cleanup_dir(path: str) -> None:
    shutil.rmtree(path, ignore_errors=True)


@app.post("/api/audio/to-mp3")
def api_audio_to_mp3(
    background_tasks: BackgroundTasks,
    audio: UploadFile = File(...),
    bitrate: str = Form("192k"),
):
    """Convert any uploaded audio file (e.g. WAV) into a clean MP3 using FFmpeg."""
    ffmpeg_bin = resolve_ffmpeg_path()
    if not ffmpeg_bin:
        raise HTTPException(503, "FFmpeg is not available on the server.")

    tmp_dir = tempfile.mkdtemp(prefix="phynex_mp3_")
    try:
        src_ext = Path(audio.filename or "audio.wav").suffix or ".wav"
        src_path = Path(tmp_dir) / f"input{src_ext}"
        out_path = Path(tmp_dir) / "output.mp3"

        with open(src_path, "wb") as f:
            shutil.copyfileobj(audio.file, f)

        safe_bitrate = bitrate if bitrate in {"128k", "192k", "256k", "320k"} else "192k"
        proc = subprocess.run(
            [
                ffmpeg_bin, "-y",
                "-i", str(src_path),
                "-vn",
                "-c:a", "libmp3lame",
                "-b:a", safe_bitrate,
                str(out_path),
            ],
            capture_output=True,
            text=True,
            timeout=180,
        )
        if proc.returncode != 0 or not out_path.exists():
            raise HTTPException(500, f"FFmpeg MP3 conversion failed: {proc.stderr[-300:]}")

        base_name = Path(audio.filename or "audio").stem
        background_tasks.add_task(_cleanup_dir, tmp_dir)
        return FileResponse(
            str(out_path),
            media_type="audio/mpeg",
            filename=f"{base_name}.mp3",
            background=background_tasks,
        )
    except HTTPException:
        _cleanup_dir(tmp_dir)
        raise
    except Exception as exc:
        _cleanup_dir(tmp_dir)
        raise HTTPException(500, f"Audio conversion failed: {exc}")


@app.post("/api/audio/to-video")
def api_audio_to_video(
    background_tasks: BackgroundTasks,
    audio: UploadFile = File(...),
    cover: Optional[UploadFile] = File(None),
    title: str = Form(""),
    subtitle: str = Form(""),
    bg_color: str = Form("#0b1022"),
    bg_gradient: str = Form("purple-dark"),
    text_color: str = Form("#ffffff"),
    width: int = Form(1920),
    height: int = Form(1080),
):
    """Convert any audio file + optional cover image/title into an H.264/AAC MP4 video."""
    ffmpeg_bin = resolve_ffmpeg_path()
    if not ffmpeg_bin:
        raise HTTPException(503, "FFmpeg is not available on the server.")

    from PIL import Image, ImageDraw

    w = 1920 if width >= 1920 else 1280
    h = 1080 if height >= 1080 else 720
    tmp_dir = tempfile.mkdtemp(prefix="phynex_a2v_")

    try:
        src_ext = Path(audio.filename or "audio.wav").suffix or ".wav"
        audio_path = Path(tmp_dir) / f"audio{src_ext}"
        cover_png = Path(tmp_dir) / "cover.png"
        out_mp4 = Path(tmp_dir) / "output.mp4"

        with open(audio_path, "wb") as f:
            shutil.copyfileobj(audio.file, f)

        if cover is not None and cover.filename:
            cover_raw = Path(tmp_dir) / f"raw_cover{Path(cover.filename).suffix or '.png'}"
            with open(cover_raw, "wb") as f:
                shutil.copyfileobj(cover.file, f)
            img = Image.open(cover_raw).convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
            frame = _darken_overlay(img, 0.42 if (title.strip() or subtitle.strip()) else 0.0)
        elif bg_gradient and bg_gradient != "solid":
            frame = _create_gradient_background(w, h, bg_gradient)
        else:
            frame = Image.new("RGB", (w, h), _hex_to_rgb(bg_color))

        draw = ImageDraw.Draw(frame, "RGBA")
        clean_title = title.strip()
        clean_sub = subtitle.strip()
        fg = _hex_to_rgb(text_color)

        if clean_title:
            title_font = _resolve_font("Noto Sans Tamil Bold", int(w * 0.042), clean_title)
            bbox = draw.textbbox((0, 0), clean_title, font=title_font)
            tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
            tx = max(40, (w - tw) // 2)
            ty = (h - th) // 2 - (28 if clean_sub else 0)
            draw.text((tx + 2, ty + 2), clean_title, font=title_font, fill=(0, 0, 0, 170))
            draw.text((tx, ty), clean_title, font=title_font, fill=fg)

        if clean_sub:
            sub_font = _resolve_font("Noto Sans Tamil", int(w * 0.023), clean_sub)
            bbox = draw.textbbox((0, 0), clean_sub, font=sub_font)
            sw = bbox[2] - bbox[0]
            sx = max(40, (w - sw) // 2)
            sy = (h // 2) + (38 if clean_title else -16)
            draw.text((sx + 1, sy + 1), clean_sub, font=sub_font, fill=(0, 0, 0, 160))
            draw.text((sx, sy), clean_sub, font=sub_font, fill=(*fg, 220))

        frame.save(str(cover_png), format="PNG")

        proc = subprocess.run(
            [
                ffmpeg_bin, "-y",
                "-loop", "1",
                "-framerate", "2",
                "-i", str(cover_png),
                "-i", str(audio_path),
                "-c:v", "libx264",
                "-tune", "stillimage",
                "-preset", "veryfast",
                "-pix_fmt", "yuv420p",
                "-c:a", "aac",
                "-b:a", "192k",
                "-shortest",
                "-movflags", "+faststart",
                str(out_mp4),
            ],
            capture_output=True,
            text=True,
            timeout=300,
        )
        if proc.returncode != 0 or not out_mp4.exists():
            raise HTTPException(500, f"FFmpeg video render failed: {proc.stderr[-300:]}")

        base_name = Path(audio.filename or "audio").stem
        background_tasks.add_task(_cleanup_dir, tmp_dir)
        return FileResponse(
            str(out_mp4),
            media_type="video/mp4",
            filename=f"{base_name}.mp4",
            background=background_tasks,
        )
    except HTTPException:
        _cleanup_dir(tmp_dir)
        raise
    except Exception as exc:
        _cleanup_dir(tmp_dir)
        raise HTTPException(500, f"Audio to video conversion failed: {exc}")


# ── Health check ──────────────────────────────────────────────────────────────

@app.get("/api/health")
def health():
    return get_system_health()


# ── Production Frontend SPA Serving ───────────────────────────────────────────

_default_dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
FRONTEND_DIST_DIR = Path(os.environ.get("FRONTEND_DIST_DIR", str(_default_dist)))

if FRONTEND_DIST_DIR.exists() and (FRONTEND_DIST_DIR / "index.html").exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(404, "API endpoint not found")
        candidate = (FRONTEND_DIST_DIR / full_path).resolve()
        try:
            candidate.relative_to(FRONTEND_DIST_DIR.resolve())
            if full_path and candidate.is_file():
                return FileResponse(str(candidate))
        except ValueError:
            pass
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
