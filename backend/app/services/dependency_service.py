"""
Dependency Service
Detects FFmpeg, FFprobe, Pillow, and Fonts on Windows/Linux/macOS.
Executes binaries to verify functionality and extracts version numbers.
"""

import os
import shutil
import subprocess
from pathlib import Path
from typing import Optional, TypedDict

class DependencyInfo(TypedDict):
    available: bool
    version: Optional[str]
    path: Optional[str]
    error: Optional[str]

class SystemHealth(TypedDict):
    status: str
    ffmpeg: DependencyInfo
    ffprobe: DependencyInfo
    pillow: DependencyInfo
    can_render_video: bool
    fonts: list[str]

# Common Windows install locations for FFmpeg/FFprobe
KNOWN_FFMPEG_PATHS = [
    Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links" / "ffmpeg.exe",
    Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages" / "Gyan.FFmpeg.Essentials_Microsoft.Winget.Source_8wekyb3d8bbwe" / "ffmpeg-9.0.1-essentials_build" / "bin" / "ffmpeg.exe",
    Path("C:/ffmpeg/bin/ffmpeg.exe"),
    Path("C:/Program Files/ffmpeg/bin/ffmpeg.exe"),
    Path("C:/ProgramData/chocolatey/bin/ffmpeg.exe"),
]

KNOWN_FFPROBE_PATHS = [
    Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links" / "ffprobe.exe",
    Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages" / "Gyan.FFmpeg.Essentials_Microsoft.Winget.Source_8wekyb3d8bbwe" / "ffmpeg-9.0.1-essentials_build" / "bin" / "ffprobe.exe",
    Path("C:/ffmpeg/bin/ffprobe.exe"),
    Path("C:/Program Files/ffmpeg/bin/ffprobe.exe"),
    Path("C:/ProgramData/chocolatey/bin/ffprobe.exe"),
]


def resolve_ffmpeg_path() -> Optional[str]:
    """Find a working ffmpeg executable path."""
    env_p = os.environ.get("FFMPEG_PATH")
    if env_p and os.path.exists(env_p):
        return env_p

    # Standard PATH check
    which_p = shutil.which("ffmpeg")
    if which_p:
        return which_p

    # Windows fallback locations
    for candidate in KNOWN_FFMPEG_PATHS:
        if candidate.exists():
            return str(candidate)

    return None


def resolve_ffprobe_path() -> Optional[str]:
    """Find a working ffprobe executable path."""
    env_p = os.environ.get("FFPROBE_PATH")
    if env_p and os.path.exists(env_p):
        return env_p

    which_p = shutil.which("ffprobe")
    if which_p:
        return which_p

    for candidate in KNOWN_FFPROBE_PATHS:
        if candidate.exists():
            return str(candidate)

    return None


def check_ffmpeg() -> DependencyInfo:
    """Verify FFmpeg by executing it."""
    path = resolve_ffmpeg_path()
    if not path:
        return {
            "available": False,
            "version": None,
            "path": None,
            "error": "FFmpeg executable not found in PATH or standard installation locations.",
        }

    try:
        proc = subprocess.run(
            [path, "-version"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if proc.returncode == 0:
            first_line = proc.stdout.splitlines()[0] if proc.stdout else "ffmpeg version unknown"
            # Extract version (e.g. "ffmpeg version 9.0.1-essentials_build-...")
            parts = first_line.split()
            version = parts[2] if len(parts) >= 3 else first_line
            return {
                "available": True,
                "version": version,
                "path": path,
                "error": None,
            }
        else:
            return {
                "available": False,
                "version": None,
                "path": path,
                "error": f"FFmpeg exited with error code {proc.returncode}: {proc.stderr[:200]}",
            }
    except Exception as e:
        return {
            "available": False,
            "version": None,
            "path": path,
            "error": str(e),
        }


def check_ffprobe() -> DependencyInfo:
    """Verify FFprobe by executing it."""
    path = resolve_ffprobe_path()
    if not path:
        return {
            "available": False,
            "version": None,
            "path": None,
            "error": "FFprobe executable not found in PATH or standard installation locations.",
        }

    try:
        proc = subprocess.run(
            [path, "-version"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if proc.returncode == 0:
            first_line = proc.stdout.splitlines()[0] if proc.stdout else "ffprobe version unknown"
            parts = first_line.split()
            version = parts[2] if len(parts) >= 3 else first_line
            return {
                "available": True,
                "version": version,
                "path": path,
                "error": None,
            }
        else:
            return {
                "available": False,
                "version": None,
                "path": path,
                "error": f"FFprobe exited with error code {proc.returncode}: {proc.stderr[:200]}",
            }
    except Exception as e:
        return {
            "available": False,
            "version": None,
            "path": path,
            "error": str(e),
        }


def check_pillow() -> DependencyInfo:
    """Check Pillow availability and version."""
    try:
        import PIL
        from PIL import Image
        return {
            "available": True,
            "version": getattr(PIL, "__version__", "unknown"),
            "path": str(Path(PIL.__file__).parent),
            "error": None,
        }
    except ImportError as e:
        return {
            "available": False,
            "version": None,
            "path": None,
            "error": "Pillow not installed. Run: pip install Pillow",
        }


def list_available_fonts() -> list[str]:
    """List fonts found in the local fonts directory and system."""
    font_dir = Path(__file__).parent.parent.parent / "fonts"
    fonts = []
    if font_dir.exists():
        for f in font_dir.glob("*.ttf"):
            fonts.append(f.name)
    return sorted(fonts)


def get_system_health() -> SystemHealth:
    """Complete health and dependency status."""
    ffmpeg_info = check_ffmpeg()
    ffprobe_info = check_ffprobe()
    pillow_info = check_pillow()
    can_render = ffmpeg_info["available"] and pillow_info["available"]

    return {
        "status": "ok" if can_render else "degraded",
        "ffmpeg": ffmpeg_info,
        "ffprobe": ffprobe_info,
        "pillow": pillow_info,
        "can_render_video": can_render,
        "fonts": list_available_fonts(),
    }
