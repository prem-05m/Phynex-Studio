import { useState, useEffect } from 'react';
import { Edit3, Download, AlertCircle, Trash2, Plus, Save, Play, Check, X } from 'lucide-react';
import type { LrcLine, LyricsData } from '../types';
import { updateLyrics, lrcDownloadUrl } from '../services/api';

interface LyricsEditorProps {
  projectId: string;
  lyrics: LyricsData;
  onLyricsChange: (data: LyricsData) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onSeekTo?: (timeSeconds: number) => void;
}

const TS_REGEX = /^\d{1,2}:\d{2}(?:\.\d{1,3})?$/;

function timestampToSeconds(ts: string): number | null {
  const clean = ts.replace(/[\[\]]/g, '').trim();
  if (!TS_REGEX.test(clean)) return null;
  const parts = clean.split(':');
  const mm = parseInt(parts[0], 10);
  const rest = parts[1].split('.');
  const ss = parseInt(rest[0], 10);
  const cs = rest[1] ? parseFloat('0.' + rest[1]) : 0;
  return mm * 60 + ss + cs;
}

function secondsToTimestamp(t: number): string {
  const mm = Math.floor(t / 60);
  const ss = Math.floor(t % 60);
  const centiseconds = Math.round((t - Math.floor(t)) * 100);
  return `[${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(centiseconds).padStart(2, '0')}]`;
}

export function LyricsEditor({ projectId, lyrics, onLyricsChange, showToast, onSeekTo }: LyricsEditorProps) {
  const [lines, setLines] = useState<LrcLine[]>(lyrics.lines);
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [editTs, setEditTs] = useState('');
  const [tsError, setTsError] = useState(false);

  useEffect(() => {
    setLines(lyrics.lines);
    setHasUnsaved(false);
  }, [lyrics.lines]);

  function updateLine(idx: number, updates: Partial<LrcLine>) {
    const next = lines.map((l, i) => i === idx ? { ...l, ...updates } : l);
    setLines(next);
    setHasUnsaved(true);
  }

  function deleteLine(idx: number) {
    setLines(lines.filter((_, i) => i !== idx));
    setHasUnsaved(true);
  }

  function addLine() {
    const lastTime = lines.length > 0 ? lines[lines.length - 1].time_seconds + 5 : 0;
    const newLine: LrcLine = {
      time_seconds: lastTime,
      text: 'New lyric line',
      original_timestamp: secondsToTimestamp(lastTime),
      line_index: lines.length,
      is_valid: true,
      warnings: [],
    };
    setLines([...lines, newLine]);
    setHasUnsaved(true);
    startEdit(lines.length);
  }

  function startEdit(idx: number) {
    setEditingIdx(idx);
    setEditText(lines[idx]?.text || '');
    setEditTs(secondsToTimestamp(lines[idx]?.time_seconds || 0).replace(/[\[\]]/g, ''));
    setTsError(false);
  }

  function commitEdit(idx: number) {
    const t = timestampToSeconds(editTs);
    if (t === null) {
      setTsError(true);
      showToast('Invalid timestamp format. Use MM:SS.xx (e.g. 01:25.50)', 'error');
      return;
    }
    updateLine(idx, {
      text: editText,
      time_seconds: t,
      original_timestamp: `[${editTs}]`,
    });
    setEditingIdx(null);
  }

  function sortLines() {
    const sorted = [...lines].sort((a, b) => a.time_seconds - b.time_seconds);
    setLines(sorted);
    setHasUnsaved(true);
  }

  async function save() {
    setSaving(true);
    const sorted = [...lines].sort((a, b) => a.time_seconds - b.time_seconds);
    try {
      await updateLyrics(projectId, { ...lyrics, lines: sorted });
      setLines(sorted);
      setHasUnsaved(false);
      onLyricsChange({ ...lyrics, lines: sorted });
      showToast('Lyrics saved successfully!', 'success');
    } catch {
      showToast('Failed to save lyrics.', 'error');
    }
    setSaving(false);
  }

  const hasDuplicates = lines.some((l, i) =>
    lines.findIndex((ll) => Math.abs(ll.time_seconds - l.time_seconds) < 0.05) !== i
  );

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Lyrics & Timestamp Editor</h3>
            {hasUnsaved && (
              <span style={{
                fontSize: 11, padding: '2px 8px', borderRadius: 4,
                background: 'rgba(245,158,11,0.15)', color: 'var(--accent-gold)',
                fontWeight: 600, border: '1px solid rgba(245,158,11,0.3)',
              }}>
                Unsaved changes
              </span>
            )}
          </div>
          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
            {lines.length} lines total · Click any line to edit text or timing
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={sortLines} title="Sort chronologically">
            Sort
          </button>
          <a
            href={lrcDownloadUrl(projectId)}
            className="btn-secondary"
            style={{ padding: '6px 12px', fontSize: 12, textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 4 }}
            download
            title="Download LRC file"
          >
            <Download size={13} /> Download LRC
          </a>
          <button
            className="btn-primary"
            style={{ padding: '6px 14px', fontSize: 12 }}
            onClick={save}
            disabled={saving}
          >
            {saving ? <><div className="spinner" style={{ width: 12, height: 12 }} /> Saving…</> : <><Save size={13} /> Save Changes</>}
          </button>
        </div>
      </div>

      {/* Warnings & Duplicates */}
      {hasDuplicates && (
        <div style={{
          background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
          borderRadius: 8, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: '#fca5a5',
          display: 'flex', gap: 6, alignItems: 'center',
        }}>
          <AlertCircle size={14} /> Duplicate timestamps found. Click "Sort" to view and adjust them.
        </div>
      )}

      {/* Line list */}
      <div style={{ maxHeight: 440, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, paddingRight: 4 }}>
        {lines.map((line, idx) => (
          <div
            key={idx}
            style={{
              display: 'flex', gap: 8, alignItems: 'center', padding: '7px 12px',
              borderRadius: 8, background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border)',
            }}
          >
            {editingIdx === idx ? (
              <>
                <input
                  className="input"
                  style={{
                    width: 95, fontSize: 12, padding: '4px 8px',
                    borderColor: tsError ? 'var(--error)' : undefined,
                  }}
                  value={editTs}
                  onChange={(e) => { setEditTs(e.target.value); setTsError(false); }}
                  placeholder="00:00.00"
                />
                <input
                  className="input"
                  style={{ flex: 1, fontSize: 13, padding: '4px 8px' }}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitEdit(idx);
                    if (e.key === 'Escape') setEditingIdx(null);
                  }}
                  autoFocus
                />
                <button
                  className="btn-primary"
                  style={{ padding: '5px 10px', fontSize: 12 }}
                  onClick={() => commitEdit(idx)}
                  title="Confirm change"
                >
                  <Check size={13} />
                </button>
                <button
                  className="btn-secondary"
                  style={{ padding: '5px 10px', fontSize: 12 }}
                  onClick={() => setEditingIdx(null)}
                  title="Cancel"
                >
                  <X size={13} />
                </button>
              </>
            ) : (
              <>
                <span style={{
                  fontFamily: 'monospace', fontSize: 11, color: 'var(--accent-purple-light)',
                  minWidth: 80, flexShrink: 0, fontWeight: 600,
                }}>
                  {secondsToTimestamp(line.time_seconds)}
                </span>
                <span
                  style={{
                    flex: 1, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    color: line.text ? 'var(--text-primary)' : 'var(--text-muted)',
                    cursor: 'pointer',
                  }}
                  onClick={() => startEdit(idx)}
                >
                  {line.text || '(instrumental gap)'}
                </span>
                {onSeekTo && (
                  <button
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}
                    onClick={() => onSeekTo(line.time_seconds)}
                    title="Jump preview to this lyric"
                  >
                    <Play size={12} />
                  </button>
                )}
                <button
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}
                  onClick={() => startEdit(idx)}
                  title="Edit line"
                >
                  <Edit3 size={13} />
                </button>
                <button
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}
                  onClick={() => deleteLine(idx)}
                  title="Delete line"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      {/* Add line */}
      <button
        className="btn-secondary"
        onClick={addLine}
        style={{ width: '100%', marginTop: 12, padding: '8px', fontSize: 13, justifyContent: 'center' }}
      >
        <Plus size={15} /> Add New Lyric Line
      </button>
    </div>
  );
}
