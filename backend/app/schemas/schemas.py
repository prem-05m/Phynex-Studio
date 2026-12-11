"""
Pydantic schemas for all API request/response bodies.
"""

from __future__ import annotations
from typing import Optional, Any
from pydantic import BaseModel, Field


# ── LRC ─────────────────────────────────────────────────────────────────────

class LrcLineSchema(BaseModel):
    time_seconds: float
    text: str
    original_timestamp: str
    line_index: int = 0
    is_valid: bool = True
    warnings: list[str] = []


class LrcMetadataSchema(BaseModel):
    title: Optional[str] = None
    artist: Optional[str] = None
    album: Optional[str] = None
    by: Optional[str] = None
    offset: float = 0.0
    length: Optional[str] = None
    extra: dict[str, str] = {}


class LyricsResponse(BaseModel):
    metadata: LrcMetadataSchema
    lines: list[LrcLineSchema]
    warnings: list[str] = []


class LyricsUpdateRequest(BaseModel):
    metadata: LrcMetadataSchema
    lines: list[LrcLineSchema]


# ── Style ───────────────────────────────────────────────────────────────────

class StyleSchema(BaseModel):
    bg_color: str = "#000000"
    bg_gradient: Optional[str] = None
    bg_image_path: Optional[str] = None
    bg_image_darkness: float = 0.6
    font_family: str = "Noto Sans Tamil"
    font_size: int = 64
    bold: bool = False
    text_color: str = "#FFFFFF"
    highlight_color: str = "#FFD700"
    highlight_bg: Optional[str] = None
    shadow: bool = True
    shadow_color: str = "#000000"
    shadow_offset: list[int] = [2, 2]
    text_align: str = "center"
    vertical_position: float = 0.5
    line_spacing: float = 1.4
    visible_lines: int = 3
    max_chars_per_line: int = 60
    width: int = 1920
    height: int = 1080
    fps: int = 30


# ── Project ──────────────────────────────────────────────────────────────────

class ProjectCreateResponse(BaseModel):
    project_id: str


class AudioInfoSchema(BaseModel):
    duration_seconds: float
    sample_rate: int
    channels: int
    bit_rate: int
    codec: str
    title: Optional[str] = None
    artist: Optional[str] = None
    album: Optional[str] = None


class ProjectDetail(BaseModel):
    project_id: str
    status: str                    # created | files_uploaded | ready | rendering | done | failed
    audio_filename: Optional[str] = None
    lrc_filename: Optional[str] = None
    audio_info: Optional[AudioInfoSchema] = None
    style: Optional[dict] = None
    created_at: str
    updated_at: str


# ── Render ───────────────────────────────────────────────────────────────────

class RenderRequest(BaseModel):
    style: StyleSchema = Field(default_factory=StyleSchema)
    title_card: Optional[str] = None
    end_card: Optional[str] = None


class RenderStatusResponse(BaseModel):
    job_id: str
    status: str
    progress: float
    stage: str
    elapsed: float
    error: Optional[str] = None
    download_url: Optional[str] = None
