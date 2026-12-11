import { useEffect, useRef, useState } from 'react';
import {
  Download, CheckCircle, XCircle, RotateCcw, X,
  Film, ArrowLeft, FileText
} from 'lucide-react';
import { startRender, getRenderStatus, cancelRender, downloadUrl, videoStreamUrl, lrcDownloadUrl } from '../services/api';
import type { LyricStyle, RenderStatusData } from '../types';
import { formatElapsed } from '../utils';

interface RenderPageProps {
  projectId: string;
  style: LyricStyle;
  onBack: () => void;
  onNewProject: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const STAGE_STEPS = [
  'Initializing', 'Generating lyric slides', 'Encoding video', 'Verifying output', 'Complete',
];

export function RenderPage({ projectId, style, onBack, onNewProject, showToast }: RenderPageProps) {
  const [status, setStatus] = useState<RenderStatusData | null>(null);
  const [started, setStarted] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!startedRef.current) {
      startedRef.current = true;
      kickoffRender();
    }
    return () => stopPolling();
  }, []);

  function stopPolling() {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }

  async function kickoffRender() {
    try {
      await startRender(projectId, style);
      setStarted(true);
      await pollStatus();
      pollRef.current = setInterval(pollStatus, 1500);
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Failed to start rendering.';
      if (typeof msg === 'string' && msg.includes('already in progress')) {
        showToast('Rendering already in progress.', 'info');
        setStarted(true);
        pollRef.current = setInterval(pollStatus, 1500);
      } else {
        showToast(typeof msg === 'string' ? msg : 'Render start failed.', 'error');
      }
    }
  }

  async function pollStatus() {
    try {
      const s = await getRenderStatus(projectId);
      setStatus(s);
      if (s.status === 'done' || s.status === 'failed' || s.status === 'cancelled') {
        stopPolling();
      }
    } catch { }
  }

  async function handleCancel() {
    setCancelling(true);
    try {
      await cancelRender(projectId);
      showToast('Render cancelled.', 'info');
    } catch (err: any) {
      showToast(err?.response?.data?.detail ?? 'Could not cancel.', 'error');
    }
    setCancelling(false);
    stopPolling();
    pollStatus();
  }

  const isDone = status?.status === 'done';
  const isFailed = status?.status === 'failed';
  const isCancelled = status?.status === 'cancelled';
  const isRunning = status?.status === 'running';
  const pct = Math.min(100, Math.max(0, status?.progress ?? 0));

  // Determine stage step index
  const stageIdx = STAGE_STEPS.indexOf(status?.stage ?? 'Initializing');

  return (
    <div style={{ maxWidth: 840, margin: '0 auto', padding: '36px 24px' }}>
      <button className="btn-secondary" onClick={onBack} style={{ marginBottom: 24, padding: '7px 16px', fontSize: 13 }}>
        <ArrowLeft size={14} /> Back to Editor
      </button>

      <div className="glass-card" style={{ padding: '32px' }}>
        {/* Status Header */}
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div style={{
            width: 64, height: 64, borderRadius: '50%', margin: '0 auto 16px',
            background: isDone ? 'rgba(16,185,129,0.15)' : isFailed ? 'rgba(239,68,68,0.15)' : 'rgba(139,92,246,0.15)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            ...(isRunning ? { animation: 'glowPulse 2.5s ease-in-out infinite' } : {}),
          }}>
            {isDone ? <CheckCircle size={32} color="var(--success)" />
              : isFailed ? <XCircle size={32} color="var(--error)" />
              : isCancelled ? <X size={32} color="var(--text-secondary)" />
              : <Film size={32} color="var(--accent-purple)" />
            }
          </div>
          <h1 style={{ fontSize: 24, marginBottom: 6 }}>
            {isDone ? 'MP4 Video Ready!' : isFailed ? 'Render Failed' : isCancelled ? 'Cancelled' : 'Rendering Lyric Video…'}
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, margin: 0 }}>
            {isDone ? 'Your video has been exported with synchronized lyrics and complete audio.'
              : isFailed ? 'An error occurred during video rendering.'
              : isCancelled ? 'The rendering job was cancelled.'
              : 'Encoding video frames and syncing audio with FFmpeg.'}
          </p>
        </div>

        {/* Video Preview Player when done */}
        {isDone && (
          <div style={{ marginBottom: 28, borderRadius: 12, overflow: 'hidden', border: '1px solid var(--border)' }}>
            <video
              controls
              style={{ width: '100%', maxHeight: 420, display: 'block', background: '#000' }}
              src={videoStreamUrl(projectId)}
            >
              Your browser does not support the video tag.
            </video>
          </div>
        )}

        {/* Progress bar */}
        {!isDone && !isFailed && !isCancelled && (
          <div style={{ marginBottom: 28 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{status?.stage ?? 'Processing…'}</span>
              <span style={{ fontSize: 14, color: 'var(--accent-purple-light)', fontWeight: 700 }}>
                {Math.round(pct)}%
              </span>
            </div>
            <div className="progress-bar-track" style={{ height: 8 }}>
              <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {/* Stage Steps indicator */}
        {!isFailed && !isCancelled && !isDone && (
          <div style={{ display: 'flex', gap: 6, marginBottom: 24, overflowX: 'auto' }}>
            {STAGE_STEPS.map((step, i) => (
              <div key={step} style={{
                flex: 1, textAlign: 'center', padding: '6px 4px',
                borderRadius: 6, fontSize: 11, fontWeight: 500,
                background: i < stageIdx
                  ? 'rgba(16,185,129,0.15)'
                  : i === stageIdx
                  ? 'rgba(139,92,246,0.15)'
                  : 'rgba(255,255,255,0.04)',
                color: i < stageIdx
                  ? 'var(--success)'
                  : i === stageIdx
                  ? 'var(--accent-purple-light)'
                  : 'var(--text-muted)',
                border: `1px solid ${i === stageIdx ? 'var(--border-accent)' : 'transparent'}`,
                whiteSpace: 'nowrap',
              }}>
                {i < stageIdx ? '✓ ' : ''}{step}
              </div>
            ))}
          </div>
        )}

        {/* Stats */}
        {status && (
          <div style={{ display: 'flex', gap: 14, marginBottom: 28, flexWrap: 'wrap' }}>
            <div className="glass-card" style={{ flex: 1, minWidth: 120, padding: '12px 16px', textAlign: 'center' }}>
              <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Elapsed Time</p>
              <p style={{ margin: '4px 0 0', fontWeight: 700, fontSize: 18 }}>{formatElapsed(status.elapsed)}</p>
            </div>
            <div className="glass-card" style={{ flex: 1, minWidth: 120, padding: '12px 16px', textAlign: 'center' }}>
              <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Progress</p>
              <p style={{ margin: '4px 0 0', fontWeight: 700, fontSize: 18 }}>{Math.round(pct)}%</p>
            </div>
            <div className="glass-card" style={{ flex: 1, minWidth: 120, padding: '12px 16px', textAlign: 'center' }}>
              <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</p>
              <p style={{ margin: '4px 0 0', fontWeight: 700, fontSize: 14,
                color: isDone ? 'var(--success)' : isFailed ? 'var(--error)' : isCancelled ? 'var(--text-secondary)' : 'var(--accent-purple-light)',
              }}>
                {status.status}
              </p>
            </div>
          </div>
        )}

        {/* Error box */}
        {isFailed && status?.error && (
          <div style={{
            background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
            borderRadius: 10, padding: '14px 16px', marginBottom: 24,
          }}>
            <p style={{ margin: 0, fontSize: 13, color: '#fca5a5', whiteSpace: 'pre-wrap', fontFamily: 'monospace', wordBreak: 'break-all' }}>
              {status.error}
            </p>
          </div>
        )}

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {isDone && (
            <>
              <a
                href={downloadUrl(projectId)}
                className="btn-primary"
                style={{ flex: 2, minWidth: 180, justifyContent: 'center', textDecoration: 'none', padding: '12px 20px' }}
                download
              >
                <Download size={16} /> Download MP4 Video
              </a>
              <a
                href={lrcDownloadUrl(projectId)}
                className="btn-secondary"
                style={{ flex: 1, minWidth: 140, justifyContent: 'center', textDecoration: 'none', padding: '12px 16px' }}
                download
              >
                <FileText size={16} /> Download LRC
              </a>
              <button
                className="btn-secondary"
                style={{ flex: 1, minWidth: 140, padding: '12px 16px', justifyContent: 'center' }}
                onClick={onBack}
              >
                <RotateCcw size={16} /> Edit & Re-render
              </button>
              <button
                className="btn-secondary"
                style={{ flex: 1, minWidth: 140, padding: '12px 16px', justifyContent: 'center' }}
                onClick={onNewProject}
              >
                <Film size={16} /> New Project
              </button>
            </>
          )}

          {isRunning && (
            <button
              className="btn-danger"
              style={{ flex: 1, justifyContent: 'center', padding: '12px 20px' }}
              onClick={handleCancel}
              disabled={cancelling}
            >
              {cancelling ? <><div className="spinner" style={{ width: 14, height: 14 }} /> Cancelling…</> : <><X size={16} /> Cancel Render</>}
            </button>
          )}

          {(isFailed || isCancelled) && (
            <>
              <button
                className="btn-primary"
                style={{ flex: 1, padding: '12px 20px', justifyContent: 'center' }}
                onClick={kickoffRender}
              >
                <RotateCcw size={16} /> Retry Render
              </button>
              <button
                className="btn-secondary"
                style={{ flex: 1, padding: '12px 20px', justifyContent: 'center' }}
                onClick={onBack}
              >
                <ArrowLeft size={16} /> Back to Editor
              </button>
            </>
          )}

          {!started && !isDone && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: 14 }}>
              <div className="spinner" /> Initializing render…
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
