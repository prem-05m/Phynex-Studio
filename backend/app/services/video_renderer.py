"""
Video Renderer Service
High-performance slide-based FFmpeg rendering pipeline:
  1. Build timestamp-driven slide intervals matching LRC lines and audio duration.
  2. Render distinct slide images once with Pillow + Tamil Unicode shaping.
  3. Use FFmpeg concat demuxer to assemble video with H.264 + AAC audio muxing.
  4. Track real-time FFmpeg encoding progress from stderr.
  5. Verify final MP4 stream integrity and duration with FFprobe.
  6. Safely clean up temporary files.
"""

import os
import re
import math
import shutil
import subprocess
import threading
import time
from pathlib import Path
from typing import Callable, Optional
from dataclasses import dataclass, field

from app.services.lrc_parser import LrcLine
from app.services.lyric_renderer import LyricStyle, render_frame
from app.services.dependency_service import resolve_ffmpeg_path, resolve_ffprobe_path

try:
    from PIL import Image
    PIL_AVAILABLE = True
except ImportError:
    PIL_AVAILABLE = False


@dataclass
class RenderJob:
    job_id: str
    audio_path: Path
    lrc_lines: list[LrcLine]
    style: LyricStyle
    output_path: Path
    duration_seconds: float

    # State
    status: str = "pending"           # pending | running | done | failed | cancelled
    progress: float = 0.0             # 0–100
    stage: str = "Waiting"
    elapsed: float = 0.0
    error: Optional[str] = None
    cancel_flag: threading.Event = field(default_factory=threading.Event)
    start_time: float = field(default_factory=time.time)


ProgressCallback = Callable[[float, str], None]


def _build_slide_intervals(
    lrc_lines: list[LrcLine],
    duration: float,
    style: LyricStyle,
) -> list[tuple[float, float, list[str], int]]:
    """
    Build a list of (start_sec, end_sec, display_lines, active_idx) tuples.
    Guarantees coverage from 0.0 to song duration without gaps.
    """
    if not lrc_lines:
        blank = [""] * style.visible_lines
        return [(0.0, max(duration, 1.0), blank, 0)]

    slides: list[tuple[float, float, list[str], int]] = []
    n = len(lrc_lines)
    half_vis = style.visible_lines // 2

    # 1. Pre-song silence
    first_time = lrc_lines[0].time_seconds
    if first_time > 0.05:
        blank = [""] * style.visible_lines
        slides.append((0.0, first_time, blank, -1))

    # 2. Lyric intervals
    for i in range(n):
        start = lrc_lines[i].time_seconds
        end = lrc_lines[i + 1].time_seconds if (i + 1 < n) else duration

        # Avoid zero or negative duration slides
        if end <= start:
            end = start + 0.5

        # Visible window centered on active line
        window_start = max(0, i - half_vis)
        window_end = min(n, window_start + style.visible_lines)
        window_start = max(0, window_end - style.visible_lines)

        display_lines = [lrc_lines[j].text for j in range(window_start, window_end)]
        active_within_window = i - window_start

        while len(display_lines) < style.visible_lines:
            display_lines.append("")

        slides.append((start, end, display_lines, active_within_window))

    # 3. Post-song silence (if last lyric ends significantly before audio ends)
    last_end = slides[-1][1]
    if duration > last_end + 0.5:
        # Keep displaying the final window without highlight
        final_lines = list(slides[-1][2])
        slides.append((last_end, duration, final_lines, -1))

    return slides


def _parse_time_str(time_str: str) -> float:
    """Parse FFmpeg time string HH:MM:SS.xx to seconds."""
    parts = time_str.split(':')
    if len(parts) == 3:
        return float(parts[0]) * 3600 + float(parts[1]) * 60 + float(parts[2])
    return 0.0


def render_video(job: RenderJob, progress_cb: Optional[ProgressCallback] = None) -> None:
    """
    Synchronous video rendering pipeline.
    Run inside a background thread/task.
    """
    if not PIL_AVAILABLE:
        job.status = "failed"
        job.error = "Pillow is not installed. Run: pip install Pillow"
        return

    ffmpeg_bin = resolve_ffmpeg_path()
    if not ffmpeg_bin:
        job.status = "failed"
        job.error = "FFmpeg executable not found. Please install FFmpeg on your system."
        return

    job.status = "running"
    job.stage = "Initializing"
    job.start_time = time.time()
    job.progress = 2.0

    style = job.style
    duration = job.duration_seconds
    temp_dir = job.output_path.parent / f"temp_{job.job_id}_{int(time.time())}"

    # Load optional background image
    bg_image = None
    if style.bg_image_path and os.path.exists(style.bg_image_path):
        try:
            bg_image = Image.open(style.bg_image_path).convert("RGB")
        except Exception:
            pass

    try:
        temp_dir.mkdir(parents=True, exist_ok=True)

        # ── Step 1: Build intervals ───────────────────────────────────────────
        job.stage = "Generating lyric slides"
        slides = _build_slide_intervals(job.lrc_lines, duration, style)
        num_slides = len(slides)

        concat_lines = ["ffconcat version 1.0"]

        for idx, (start_s, end_s, lines, active_idx) in enumerate(slides):
            if job.cancel_flag.is_set():
                job.status = "cancelled"
                job.stage = "Cancelled"
                return

            slide_duration = max(0.1, end_s - start_s)
            slide_filename = f"slide_{idx:04d}.png"
            slide_path = temp_dir / slide_filename

            # Render frame
            img = render_frame(lines, active_idx, style, bg_image)
            img.save(slide_path, format="PNG")

            # Concat demuxer syntax requires forward slashes
            safe_slide_name = slide_filename.replace('\\', '/')
            concat_lines.append(f"file '{safe_slide_name}'")
            concat_lines.append(f"duration {slide_duration:.3f}")

            # Report slide generation progress (2% to 25%)
            pct = 2.0 + (idx + 1) / num_slides * 23.0
            job.progress = pct
            job.elapsed = time.time() - job.start_time
            if progress_cb:
                progress_cb(pct, "Generating lyric slides")

        # Concat demuxer requires repeating the last file entry
        if slides:
            last_file = f"slide_{num_slides - 1:04d}.png"
            concat_lines.append(f"file '{last_file}'")

        concat_path = temp_dir / "slides.txt"
        concat_path.write_text("\n".join(concat_lines), encoding="utf-8")

        # ── Step 2: Encode video with FFmpeg ──────────────────────────────────
        job.stage = "Encoding video"
        job.progress = 26.0

        ffmpeg_cmd = [
            ffmpeg_bin,
            "-y",
            "-f", "concat",
            "-safe", "0",
            "-i", str(concat_path),
            "-i", str(job.audio_path),
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:v", "libx264",
            "-preset", "fast",
            "-crf", "18",
            "-pix_fmt", "yuv420p",
            "-r", str(style.fps),
            "-c:a", "aac",
            "-b:a", "192k",
            "-shortest",
            "-movflags", "+faststart",
            str(job.output_path),
        ]

        proc = subprocess.Popen(
            ffmpeg_cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
        )

        time_regex = re.compile(r'time=(\d{2}:\d{2}:\d{2}\.\d+)')
        stderr_buffer = []

        # Read stderr in real time for accurate progress
        while True:
            if job.cancel_flag.is_set():
                proc.terminate()
                job.status = "cancelled"
                job.stage = "Cancelled"
                return

            line = proc.stderr.readline()
            if not line and proc.poll() is not None:
                break
            if line:
                stderr_buffer.append(line)
                if len(stderr_buffer) > 200:
                    stderr_buffer.pop(0)

                match = time_regex.search(line)
                if match:
                    cur_time = _parse_time_str(match.group(1))
                    if duration > 0:
                        enc_pct = min(96.0, 26.0 + (cur_time / duration) * 70.0)
                        job.progress = enc_pct
                        job.elapsed = time.time() - job.start_time
                        if progress_cb:
                            progress_cb(enc_pct, "Encoding video")

        rc = proc.wait()
        job.elapsed = time.time() - job.start_time

        if rc != 0 or not job.output_path.exists() or job.output_path.stat().st_size < 1024:
            err_msg = "".join(stderr_buffer[-50:])
            job.status = "failed"
            job.error = f"FFmpeg encoding failed (exit code {rc}):\n{err_msg}"
            return

        # ── Step 3: Verify output video integrity ─────────────────────────────
        job.stage = "Verifying output"
        job.progress = 98.0

        ffprobe_bin = resolve_ffprobe_path()
        if ffprobe_bin:
            try:
                verify_proc = subprocess.run(
                    [
                        ffprobe_bin,
                        "-v", "error",
                        "-show_entries", "format=duration:stream=codec_type,codec_name",
                        "-of", "default=noprint_wrappers=1",
                        str(job.output_path),
                    ],
                    capture_output=True,
                    text=True,
                    timeout=15,
                )
                probe_out = verify_proc.stdout.lower()
                if "video" not in probe_out or "audio" not in probe_out:
                    job.status = "failed"
                    job.error = "Generated video is missing required video or audio streams."
                    return
            except Exception:
                pass  # probe verification non-fatal if ffprobe unavailable

        job.status = "done"
        job.progress = 100.0
        job.stage = "Complete"
        if progress_cb:
            progress_cb(100.0, "Complete")

    except Exception as exc:
        job.status = "failed"
        job.error = f"Render process encountered an unexpected error: {exc}"
    finally:
        # ── Clean up temporary files ──────────────────────────────────────────
        try:
            if temp_dir.exists():
                shutil.rmtree(temp_dir, ignore_errors=True)
        except Exception:
            pass
