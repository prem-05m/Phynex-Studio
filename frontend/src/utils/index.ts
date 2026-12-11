import type { LrcLine } from '../types';

/** Format seconds to MM:SS */
export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Format seconds to HH:MM:SS for long songs */
export function formatTimeLong(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return formatTime(seconds);
}

/** Format bytes to human-readable size */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Format elapsed seconds to a readable string */
export function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/**
 * Binary search: find the index of the active lyric line at a given time.
 * Returns -1 if position is before all lines.
 */
export function getActiveLineIndex(lines: LrcLine[], positionSeconds: number): number {
  if (!lines.length) return -1;
  let lo = 0, hi = lines.length - 1, result = -1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (lines[mid].time_seconds <= positionSeconds) {
      result = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return result;
}

/** Build visible window of lines around active line */
export function getVisibleLines(
  lines: LrcLine[],
  activeIdx: number,
  visibleCount: number,
): { line: LrcLine | null; isActive: boolean }[] {
  const half = Math.floor(visibleCount / 2);
  const windowStart = activeIdx - half;
  const clampedStart = Math.max(0, windowStart);
  const clampedEnd = Math.min(lines.length, clampedStart + visibleCount);
  const finalStart = Math.max(0, clampedEnd - visibleCount);

  const result: { line: LrcLine | null; isActive: boolean }[] = [];
  for (let i = finalStart; i < finalStart + visibleCount; i++) {
    if (i < lines.length) {
      result.push({ line: lines[i], isActive: i === activeIdx });
    } else {
      result.push({ line: null, isActive: false });
    }
  }
  return result;
}

/** Clamp a number between min and max */
export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

/** Generate a UUID v4 */
export function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

/** Convert hex color to CSS rgba */
export function hexToRgba(hex: string, alpha = 1): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
