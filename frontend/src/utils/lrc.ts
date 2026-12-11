export interface SyncLine {
  id: string;
  text: string;
  timeSeconds: number | null;
}

export interface LrcGenMetadata {
  title: string;
  artist: string;
  album: string;
  by: string;
}

const TS_INPUT_REGEX = /^\d{1,3}:\d{2}(?:\.\d{1,3})?$/;

/**
 * Format seconds as standard LRC timestamp `[MM:SS.xx]`.
 * Supports songs longer than 99 minutes cleanly as well.
 */
export function secondsToLrcTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalWhole = Math.floor(safe);
  const mm = Math.floor(totalWhole / 60);
  const ss = totalWhole % 60;
  let cs = Math.round((safe - totalWhole) * 100);
  if (cs >= 100) {
    cs = 99;
  }
  return `[${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
}

/**
 * Format seconds as `MM:SS.xx` without brackets (for inline editing and display).
 */
export function formatClockMs(seconds: number): string {
  return secondsToLrcTimestamp(seconds).slice(1, -1);
}

/**
 * Parse a `MM:SS`, `MM:SS.xx`, or `[MM:SS.xx]` string into seconds.
 * Returns null if invalid.
 */
export function parseLrcTimestamp(raw: string): number | null {
  const clean = raw.replace(/[[\]]/g, '').trim();
  if (!TS_INPUT_REGEX.test(clean)) return null;
  const [minPart, secPart] = clean.split(':');
  const [ssPart, fracPart] = secPart.split('.');
  const mm = parseInt(minPart, 10);
  const ss = parseInt(ssPart, 10);
  if (ss >= 60) return null;
  let frac = 0;
  if (fracPart) {
    frac = parseFloat(`0.${fracPart}`);
  }
  return mm * 60 + ss + frac;
}

/**
 * Parse raw pasted lyrics text into SyncLine items.
 * Strips any leading `[MM:SS.xx]` timestamps if user pasted an existing LRC,
 * and skips metadata tags like `[ti:...]`.
 */
export function parseLyricsInput(
  rawText: string,
  keepBlankLines: boolean,
): SyncLine[] {
  const rawLines = rawText.replace(/\r\n/g, '\n').split('\n');
  const result: SyncLine[] = [];
  const metaRegex = /^\[[a-zA-Z]{2,10}:.*\]$/;
  const tsRegex = /\[\d{1,3}:\d{2}(?:\.\d{1,3})?\]/g;

  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed) {
      if (keepBlankLines) {
        result.push({
          id: `line-${i}-${Math.random().toString(36).slice(2, 8)}`,
          text: '',
          timeSeconds: null,
        });
      }
      continue;
    }
    if (metaRegex.test(trimmed) && !tsRegex.test(trimmed)) {
      continue;
    }
    const cleanText = trimmed.replace(tsRegex, '').trim();
    if (!cleanText && !keepBlankLines) {
      continue;
    }
    result.push({
      id: `line-${i}-${Math.random().toString(36).slice(2, 8)}`,
      text: cleanText,
      timeSeconds: null,
    });
  }
  return result;
}

/**
 * Compile metadata and synced lines into standard UTF-8 `.lrc` file content.
 */
export function buildLrcContent(
  lines: SyncLine[],
  metadata: LrcGenMetadata,
  sortByTime = true,
): string {
  const out: string[] = [];

  if (metadata.title.trim()) out.push(`[ti:${metadata.title.trim()}]`);
  if (metadata.artist.trim()) out.push(`[ar:${metadata.artist.trim()}]`);
  if (metadata.album.trim()) out.push(`[al:${metadata.album.trim()}]`);
  if (metadata.by.trim()) out.push(`[by:${metadata.by.trim()}]`);

  if (out.length > 0) {
    out.push('');
  }

  const stamped = lines.map((line, idx) => ({
    ...line,
    resolvedTime: line.timeSeconds ?? 0,
    originalIdx: idx,
  }));

  if (sortByTime) {
    stamped.sort((a, b) => a.resolvedTime - b.resolvedTime || a.originalIdx - b.originalIdx);
  }

  for (const line of stamped) {
    out.push(`${secondsToLrcTimestamp(line.resolvedTime)}${line.text}`);
  }

  return out.join('\n');
}

/**
 * Trigger browser file download for generated `.lrc` text.
 */
export function downloadLrcFile(content: string, filenameBase: string): void {
  const safeBase = (filenameBase || 'lyrics')
    .replace(/\.[^/.]+$/, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim() || 'lyrics';
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeBase}.lrc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
