"""
LRC Parser Service
Parses LRC lyric files with full Unicode/Tamil support.
Handles standard timestamps, multiple timestamps per line, metadata tags, and extended LRC formats.
"""

import re
from dataclasses import dataclass, field
from typing import Optional


# Flexible LRC timestamp: [MM:SS] or [MM:SS.x] or [MM:SS.xx] or [MM:SS.xxx]
TIMESTAMP_PATTERN = re.compile(r'\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]')
# Metadata tag: [ti:Title], [ar:Artist], etc.
METADATA_PATTERN = re.compile(r'^\[([a-zA-Z]{2,10}):(.*)\]$')


@dataclass
class LrcLine:
    """Represents a single lyric line with its timestamp."""
    time_seconds: float          # Absolute timestamp in seconds
    text: str                    # Lyric text (may be empty for instrumental breaks)
    original_timestamp: str      # e.g. "[00:05.20]"
    line_index: int = 0          # Order in the source file
    is_valid: bool = True
    warnings: list[str] = field(default_factory=list)


@dataclass
class LrcMetadata:
    title: Optional[str] = None
    artist: Optional[str] = None
    album: Optional[str] = None
    by: Optional[str] = None
    offset: float = 0.0          # Milliseconds offset (+/-)
    length: Optional[str] = None
    extra: dict = field(default_factory=dict)


@dataclass
class ParsedLrc:
    metadata: LrcMetadata
    lines: list[LrcLine]         # Sorted by time_seconds
    warnings: list[str]
    raw_lines: list[str]         # Original file lines


def _timestamp_to_seconds(mm: str, ss: str, cs: Optional[str]) -> float:
    """Convert parsed timestamp parts to seconds."""
    minutes = int(mm)
    seconds = int(ss)
    if not cs:
        return minutes * 60.0 + seconds
    
    # Normalize fractions to seconds
    if len(cs) == 1:
        frac = int(cs) / 10.0
    elif len(cs) == 2:
        frac = int(cs) / 100.0
    else:
        frac = int(cs) / 1000.0
    return minutes * 60.0 + seconds + frac


def _seconds_to_timestamp(t: float) -> str:
    """Convert seconds to standard [MM:SS.xx] format."""
    t = max(0.0, t)
    minutes = int(t // 60)
    seconds = int(t % 60)
    centiseconds = round((t - int(t)) * 100)
    if centiseconds >= 100:
        centiseconds = 99
    return f"[{minutes:02d}:{seconds:02d}.{centiseconds:02d}]"


def parse_lrc(content: str) -> ParsedLrc:
    """
    Parse an LRC file string into structured data.
    Handles:
      - Standard [MM:SS.xx] timestamps
      - Multiple timestamps on one line (e.g. repeated choruses)
      - Metadata tags
      - Tamil, Sanskrit, and English Unicode text
      - Blank / instrumental break lines
      - Malformed lines (collected as warnings)
    """
    metadata = LrcMetadata()
    lines_out: list[LrcLine] = []
    warnings: list[str] = []
    raw_lines = content.splitlines()

    for raw_idx, raw_line in enumerate(raw_lines):
        line = raw_line.strip()

        if not line:
            continue

        # --- Metadata detection (when line has metadata format and no timestamp) ---
        meta_match = METADATA_PATTERN.match(line)
        if meta_match and not TIMESTAMP_PATTERN.search(line):
            key = meta_match.group(1).lower()
            value = meta_match.group(2).strip()
            if key == 'ti':
                metadata.title = value
            elif key == 'ar':
                metadata.artist = value
            elif key == 'al':
                metadata.album = value
            elif key == 'by':
                metadata.by = value
            elif key == 'offset':
                try:
                    metadata.offset = float(value)
                except ValueError:
                    warnings.append(f"Line {raw_idx+1}: invalid offset '{value}'")
            elif key == 'length':
                metadata.length = value
            else:
                metadata.extra[key] = value
            continue

        # --- Timestamp extraction ---
        matches = list(TIMESTAMP_PATTERN.finditer(line))
        if not matches:
            # Non-timestamp line (e.g. section headers or comment)
            if line.startswith('['):
                warnings.append(f"Line {raw_idx+1}: unrecognized tag: '{line[:60]}'")
            continue

        # Strip all timestamps to get the lyric text
        text = TIMESTAMP_PATTERN.sub('', line).strip()

        # Handle every timestamp found on this line
        for m in matches:
            mm, ss, cs = m.group(1), m.group(2), m.group(3)
            try:
                t = _timestamp_to_seconds(mm, ss, cs)
                # Apply LRC offset (in milliseconds)
                if metadata.offset:
                    t += metadata.offset / 1000.0
                t = max(0.0, t)

                ts_str = f"[{mm}:{ss}.{cs}]" if cs else f"[{mm}:{ss}.00]"
                lrc_line = LrcLine(
                    time_seconds=t,
                    text=text,
                    original_timestamp=ts_str,
                    line_index=raw_idx,
                )
                lines_out.append(lrc_line)
            except Exception as exc:
                warnings.append(f"Line {raw_idx+1}: invalid timestamp: {exc}")

    # Sort lines chronologically
    lines_out.sort(key=lambda l: (l.time_seconds, l.line_index))

    # Detect duplicate timestamps
    seen_times: dict[float, int] = {}
    for idx, lrc_line in enumerate(lines_out):
        t = round(lrc_line.time_seconds, 2)
        if t in seen_times:
            lrc_line.warnings.append(
                f"Duplicate timestamp {lrc_line.original_timestamp}"
            )
        else:
            seen_times[t] = idx

    if not lines_out:
        warnings.append("No lyric lines with valid timestamps were found.")

    return ParsedLrc(
        metadata=metadata,
        lines=lines_out,
        warnings=warnings,
        raw_lines=raw_lines,
    )


def get_active_line_index(lines: list[LrcLine], position_seconds: float) -> int:
    """
    Binary-search for the active lyric line at a given playback position.
    Returns the index of the last line whose timestamp <= position_seconds.
    Returns -1 if position is before the first line.
    """
    if not lines:
        return -1
    lo, hi = 0, len(lines) - 1
    result = -1
    while lo <= hi:
        mid = (lo + hi) // 2
        if lines[mid].time_seconds <= position_seconds:
            result = mid
            lo = mid + 1
        else:
            hi = mid - 1
    return result


def serialize_lrc(parsed: ParsedLrc) -> str:
    """Re-serialize a ParsedLrc back to standard LRC file format."""
    out: list[str] = []

    meta = parsed.metadata
    if meta.title:
        out.append(f"[ti:{meta.title}]")
    if meta.artist:
        out.append(f"[ar:{meta.artist}]")
    if meta.album:
        out.append(f"[al:{meta.album}]")
    if meta.by:
        out.append(f"[by:{meta.by}]")
    if meta.offset:
        out.append(f"[offset:{int(meta.offset)}]")
    if meta.length:
        out.append(f"[length:{meta.length}]")
    for k, v in meta.extra.items():
        out.append(f"[{k}:{v}]")

    if out:
        out.append("")  # blank line separator

    for line in parsed.lines:
        ts = _seconds_to_timestamp(line.time_seconds)
        out.append(f"{ts}{line.text}")

    return "\n".join(out)
