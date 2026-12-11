"""
Audio Service — Extracts duration and metadata from audio files using FFprobe.
Falls back to mutagen for basic MP3 info when ffprobe is unavailable.
"""

import json
import subprocess
import shutil
from pathlib import Path
from dataclasses import dataclass
from typing import Optional

from app.services.dependency_service import resolve_ffprobe_path


@dataclass
class AudioInfo:
    duration_seconds: float
    sample_rate: int
    channels: int
    bit_rate: int
    codec: str
    title: Optional[str] = None
    artist: Optional[str] = None
    album: Optional[str] = None


def _ffprobe_available() -> bool:
    return resolve_ffprobe_path() is not None


def get_audio_info(audio_path: Path) -> AudioInfo:
    """
    Extract audio metadata using ffprobe (preferred) or mutagen fallback.
    Raises RuntimeError if neither is available or parsing fails.
    """
    if _ffprobe_available():
        return _get_info_ffprobe(audio_path)
    else:
        return _get_info_mutagen(audio_path)


def _get_info_ffprobe(audio_path: Path) -> AudioInfo:
    ffprobe_bin = resolve_ffprobe_path() or "ffprobe"
    cmd = [
        ffprobe_bin,
        "-v", "quiet",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        str(audio_path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if result.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {result.stderr}")

    data = json.loads(result.stdout)

    # Find audio stream
    audio_stream = None
    for stream in data.get("streams", []):
        if stream.get("codec_type") == "audio":
            audio_stream = stream
            break

    if audio_stream is None:
        raise RuntimeError("No audio stream found in file")

    fmt = data.get("format", {})
    tags = {k.lower(): v for k, v in fmt.get("tags", {}).items()}

    duration = float(fmt.get("duration", 0) or audio_stream.get("duration", 0) or 0)
    sample_rate = int(audio_stream.get("sample_rate", 44100) or 44100)
    channels = int(audio_stream.get("channels", 2) or 2)
    bit_rate = int(fmt.get("bit_rate", 0) or 0)
    codec = audio_stream.get("codec_name", "unknown")

    return AudioInfo(
        duration_seconds=duration,
        sample_rate=sample_rate,
        channels=channels,
        bit_rate=bit_rate,
        codec=codec,
        title=tags.get("title"),
        artist=tags.get("artist"),
        album=tags.get("album"),
    )


def _get_info_mutagen(audio_path: Path) -> AudioInfo:
    """Fallback when ffprobe is not available."""
    try:
        from mutagen.mp3 import MP3
        from mutagen.id3 import ID3NoHeaderError
        audio = MP3(str(audio_path))
        info = audio.info
        tags = audio.tags or {}

        def tag(key: str) -> Optional[str]:
            for k in tags.keys():
                if k.startswith(key):
                    return str(tags[k])
            return None

        return AudioInfo(
            duration_seconds=info.length,
            sample_rate=info.sample_rate,
            channels=info.channels,
            bit_rate=info.bitrate,
            codec="mp3",
            title=tag("TIT2"),
            artist=tag("TPE1"),
            album=tag("TALB"),
        )
    except ImportError:
        raise RuntimeError(
            "Neither ffprobe nor mutagen is available. "
            "Install ffprobe (recommended) or run: pip install mutagen"
        )
    except Exception as exc:
        raise RuntimeError(f"Could not read audio metadata: {exc}")
