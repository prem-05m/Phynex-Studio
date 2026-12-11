"""
Lyric Renderer Service
Renders individual video frames as PIL Images with proper Unicode/Tamil shaping.
Uses Pillow with bundled Noto Sans / Noto Sans Tamil fonts or Windows Nirmala UI fallback.
"""

import os
import sys
import math
import textwrap
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

try:
    from PIL import Image, ImageDraw, ImageFont
    PIL_AVAILABLE = True
except ImportError:
    PIL_AVAILABLE = False

FONT_DIR = Path(__file__).parent.parent.parent / "fonts"

BUNDLED_FONTS: dict[str, str] = {
    "Noto Sans": "NotoSans-Regular.ttf",
    "Noto Sans Tamil": "NotoSansTamil-Regular.ttf",
    "Noto Sans Bold": "NotoSans-Bold.ttf",
    "Noto Sans Tamil Bold": "NotoSansTamil-Bold.ttf",
    "Roboto": "Roboto-Regular.ttf",
    "Roboto Bold": "Roboto-Bold.ttf",
}


def _is_tamil_text(text: str) -> bool:
    """Check if string contains any Tamil Unicode characters."""
    return any(0x0B80 <= ord(c) <= 0x0BFF for c in text)


def _resolve_font(name: str, size: int, sample_text: str = "") -> "ImageFont.FreeTypeFont | ImageFont.ImageFont":
    """Resolve the best font file for rendering text."""
    if not PIL_AVAILABLE:
        raise RuntimeError("Pillow not installed: pip install Pillow")

    # If the text is Tamil, prioritize Tamil fonts
    if _is_tamil_text(sample_text) or "Tamil" in name:
        tamil_file = "NotoSansTamil-Bold.ttf" if "Bold" in name else "NotoSansTamil-Regular.ttf"
        tamil_path = FONT_DIR / tamil_file
        if tamil_path.exists():
            try:
                return ImageFont.truetype(str(tamil_path), size)
            except Exception:
                pass

        # Windows system Nirmala UI fallback
        for sys_cand in [
            "C:/Windows/Fonts/Nirmala.ttc",
            "C:/Windows/Fonts/NirmalaB.ttc",
            "C:/Windows/Fonts/Latha.ttf",
            "C:/Windows/Fonts/Vijaya.ttf",
        ]:
            if os.path.exists(sys_cand):
                try:
                    return ImageFont.truetype(sys_cand, size)
                except Exception:
                    pass

    # Standard bundled font
    filename = BUNDLED_FONTS.get(name)
    if filename:
        path = FONT_DIR / filename
        if path.exists():
            try:
                return ImageFont.truetype(str(path), size)
            except Exception:
                pass

    # Windows system fallback
    for candidate in [
        "C:/Windows/Fonts/Nirmala.ttc",
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
    ]:
        if os.path.exists(candidate):
            try:
                return ImageFont.truetype(candidate, size)
            except Exception:
                pass

    return ImageFont.load_default()


@dataclass
class LyricStyle:
    # Background
    bg_color: str = "#000000"
    bg_gradient: Optional[str] = None   # e.g. "purple-dark", "sunset", "midnight"
    bg_image_path: Optional[str] = None
    bg_image_darkness: float = 0.6     # 0=transparent, 1=fully darkened

    # Font
    font_family: str = "Noto Sans Tamil"
    font_size: int = 64
    bold: bool = False
    text_color: str = "#FFFFFF"
    highlight_color: str = "#FFD700"    # Active line color
    highlight_bg: Optional[str] = None  # e.g. "#3A1A7A" behind active line
    shadow: bool = True
    shadow_color: str = "#000000"
    shadow_offset: tuple[int, int] = (2, 2)

    # Layout
    text_align: str = "center"         # "left", "center", "right"
    vertical_position: float = 0.5     # 0=top, 1=bottom, 0.5=center
    line_spacing: float = 1.4          # multiplier of font_size
    visible_lines: int = 3             # 1, 2, 3, or 5
    max_chars_per_line: int = 60

    # Video
    width: int = 1920
    height: int = 1080
    fps: int = 30


def _hex_to_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))  # type: ignore


def _create_gradient_background(W: int, H: int, gradient_name: str) -> "Image.Image":
    """Create a vertical gradient background image."""
    base = Image.new("RGB", (W, H))
    draw = ImageDraw.Draw(base)

    if gradient_name == "purple-dark":
        c1, c2 = (35, 15, 60), (10, 5, 20)
    elif gradient_name == "midnight":
        c1, c2 = (10, 20, 50), (2, 5, 15)
    elif gradient_name == "sunset":
        c1, c2 = (60, 20, 25), (20, 8, 15)
    elif gradient_name == "gold-dark":
        c1, c2 = (45, 35, 10), (12, 10, 5)
    else:
        c1, c2 = (25, 25, 30), (5, 5, 8)

    for y in range(H):
        ratio = y / H
        r = int(c1[0] * (1 - ratio) + c2[0] * ratio)
        g = int(c1[1] * (1 - ratio) + c2[1] * ratio)
        b = int(c1[2] * (1 - ratio) + c2[2] * ratio)
        draw.line([(0, y), (W, y)], fill=(r, g, b))

    return base


def _darken_overlay(img: "Image.Image", factor: float) -> "Image.Image":
    """Apply a dark overlay over an image."""
    overlay = Image.new("RGBA", img.size, (0, 0, 0, int(255 * factor)))
    base = img.convert("RGBA")
    return Image.alpha_composite(base, overlay).convert("RGB")


def render_frame(
    lines: list[str],
    active_idx: int,
    style: LyricStyle,
    bg_image: Optional["Image.Image"] = None,
) -> "Image.Image":
    """
    Render a single video frame as a PIL Image.
    `lines`      : list of lyric strings to show (length == style.visible_lines)
    `active_idx` : index within `lines` that is the current (highlighted) line
    """
    W, H = style.width, style.height

    # 1. Background
    if bg_image is not None:
        frame = bg_image.resize((W, H), Image.Resampling.LANCZOS)
        frame = _darken_overlay(frame, style.bg_image_darkness)
    elif style.bg_gradient:
        frame = _create_gradient_background(W, H, style.bg_gradient)
    else:
        frame = Image.new("RGB", (W, H), _hex_to_rgb(style.bg_color))

    draw = ImageDraw.Draw(frame, "RGBA")

    # 2. Typography
    font_name = style.font_family
    if style.bold and "Bold" not in font_name:
        font_name += " Bold"
    base_size = style.font_size
    active_size = int(base_size * 1.05)

    all_text = " ".join(lines)
    regular_font = _resolve_font(font_name, base_size, all_text)
    active_font = _resolve_font(font_name, active_size, all_text)

    line_height = int(base_size * style.line_spacing)
    total_height = line_height * len(lines)

    # 3. Vertical layout
    y_center = int(H * style.vertical_position)
    y_start = y_center - total_height // 2

    for i, text in enumerate(lines):
        is_active = (i == active_idx)
        font = active_font if is_active else regular_font
        color = style.highlight_color if is_active else style.text_color
        y = y_start + i * line_height

        if not text:
            continue

        # Measure text with bounding box
        bbox = draw.textbbox((0, 0), text, font=font)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]

        # Horizontal alignment
        if style.text_align == "center":
            x = (W - tw) // 2
        elif style.text_align == "right":
            x = W - tw - 80
        else:
            x = 80

        # Optional active line highlight pill/background
        if is_active and style.highlight_bg:
            pad_x, pad_y = 28, 10
            bg_rect = (x - pad_x, y - pad_y, x + tw + pad_x, y + th + pad_y)
            draw.rounded_rectangle(
                bg_rect,
                radius=14,
                fill=(*_hex_to_rgb(style.highlight_bg), 220),
            )

        # Shadow
        if style.shadow:
            sx, sy = style.shadow_offset
            draw.text((x + sx, y + sy), text, font=font,
                      fill=(*_hex_to_rgb(style.shadow_color), 180))

        # Main text
        draw.text((x, y), text, font=font, fill=_hex_to_rgb(color))

    return frame


def wrap_line(text: str, max_chars: int) -> list[str]:
    """Wrap a long lyric line into multiple display lines."""
    if len(text) <= max_chars:
        return [text]
    return textwrap.wrap(text, width=max_chars, break_long_words=False) or [text]
