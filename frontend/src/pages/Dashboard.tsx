import React, { useEffect, useState } from 'react';
import { Plus, Music, Clock, CheckCircle, XCircle, Loader, Film, ChevronRight, Trash2, AlertCircle, Copy, Check } from 'lucide-react';
import { listProjects, createProject, deleteProject, checkHealth } from '../services/api';
import type { Project, HealthData } from '../types';
import { formatTimeLong } from '../utils';

interface DashboardProps {
  onOpenProject: (projectId: string) => void;
  onNewProject: (projectId: string) => void;
}

const STATUS_INFO: Record<string, { label: string; color: string; Icon: React.ComponentType<any> }> = {
  created:       { label: 'Created',    color: 'var(--text-muted)',          Icon: Clock },
  files_uploaded:{ label: 'Files Added',color: 'var(--accent-blue)',         Icon: Music },
  ready:         { label: 'Ready',      color: 'var(--accent-purple)',        Icon: Music },
  rendering:     { label: 'Rendering',  color: 'var(--accent-gold)',          Icon: Loader },
  done:          { label: 'Exported',   color: 'var(--success)',              Icon: CheckCircle },
  failed:        { label: 'Failed',     color: 'var(--error)',                Icon: XCircle },
};

export function Dashboard({ onOpenProject, onNewProject }: DashboardProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [creating, setCreating] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    loadProjects();
    checkHealth().then(setHealth).catch((err) => {
      console.warn('Health check warning:', err);
    });
  }, []);

  async function loadProjects() {
    setLoading(true);
    try {
      setProjects(await listProjects());
    } catch (e) {
      console.error('Failed to list projects:', e);
    }
    setLoading(false);
  }

  async function handleNew() {
    setCreating(true);
    try {
      const { project_id } = await createProject();
      onNewProject(project_id);
    } catch (e) {
      console.error(e);
    }
    setCreating(false);
  }

  async function handleDelete(pid: string, e: React.MouseEvent) {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this project?')) return;
    try {
      await deleteProject(pid);
      await loadProjects();
    } catch (err) {
      console.error(err);
    }
  }

  function handleCopyInstallCmd() {
    navigator.clipboard.writeText('winget install Gyan.FFmpeg.Essentials');
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2500);
  }

  const ffmpegOk = health?.ffmpeg?.available ?? false;
  const ffprobeOk = health?.ffprobe?.available ?? false;
  const pillowOk = health?.pillow?.available ?? false;

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: '40px 24px' }}>
      {/* Hero */}
      <div style={{ textAlign: 'center', marginBottom: 44 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginBottom: 16 }}>
          <div style={{
            width: 56, height: 56, borderRadius: 16,
            background: 'linear-gradient(135deg, #8b5cf6, #3b82f6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 8px 24px rgba(139,92,246,0.3)',
          }}>
            <Film size={30} color="white" />
          </div>
          <div style={{ textAlign: 'left' }}>
            <h1 style={{ fontSize: 30, fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
              <span className="gradient-text">Phynex</span> Lyric Studio
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', fontWeight: 500 }}>
              Synchronized MP4 Devotional & Song Lyric Video Creator
            </p>
          </div>
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: 16, maxWidth: 580, margin: '0 auto 28px', lineHeight: 1.5 }}>
          Transform your MP3 songs and LRC lyrics into stunning, frame-accurate synchronized MP4 videos.
          Native support for Tamil Unicode, Sanskrit, and English.
        </p>
        <button className="btn-primary" onClick={handleNew} disabled={creating} style={{ fontSize: 15, padding: '12px 32px' }}>
          {creating ? <><div className="spinner" style={{ width: 16, height: 16 }} /> Creating…</> : <><Plus size={18} /> New Project</>}
        </button>
      </div>

      {/* Health status banner */}
      {health && (
        <div className="glass-card" style={{ padding: '16px 20px', marginBottom: 28 }}>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>System Health:</span>
              <HealthDot
                label={`FFmpeg ${health.ffmpeg.version ? `v${health.ffmpeg.version.split('-')[0]}` : ''}`}
                ok={ffmpegOk}
              />
              <HealthDot
                label={`FFprobe ${health.ffprobe.version ? `v${health.ffprobe.version.split('-')[0]}` : ''}`}
                ok={ffprobeOk}
              />
              <HealthDot
                label={`Pillow ${health.pillow.version ? `v${health.pillow.version}` : ''}`}
                ok={pillowOk}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {health.can_render_video ? (
                <span style={{ fontSize: 12, color: 'var(--success)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <CheckCircle size={14} /> Video Rendering Ready
                </span>
              ) : (
                <span style={{ fontSize: 12, color: 'var(--warning)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <AlertCircle size={14} /> Rendering Disabled (FFmpeg Needed)
                </span>
              )}
            </div>
          </div>

          {/* Installation guidance if FFmpeg missing */}
          {(!ffmpegOk || !ffprobeOk) && (
            <div style={{
              marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)',
              display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13,
            }}>
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                You can still upload audio, edit lyrics, and preview synchronization. To export MP4 videos, install FFmpeg on Windows:
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <code style={{ background: 'rgba(255,255,255,0.08)', padding: '6px 12px', borderRadius: 6, fontSize: 13, color: '#a5f3fc' }}>
                  winget install Gyan.FFmpeg.Essentials
                </code>
                <button
                  className="btn-secondary"
                  onClick={handleCopyInstallCmd}
                  style={{ padding: '6px 12px', fontSize: 12 }}
                >
                  {copiedCmd ? <><Check size={13} color="var(--success)" /> Copied</> : <><Copy size={13} /> Copy</>}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Output info cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16, marginBottom: 36 }}>
        {[
          { label: 'Video Encoding', value: 'H.264 / AAC MP4' },
          { label: 'Resolutions', value: '1080p FHD · 720p HD' },
          { label: 'Framerate', value: '30 FPS · 60 FPS' },
          { label: 'Supported Scripts', value: 'தமிழ் (Tamil) · Sanskrit · English' },
        ].map((item) => (
          <div key={item.label} className="glass-card" style={{ padding: '16px 20px' }}>
            <p style={{ margin: 0, fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{item.label}</p>
            <p style={{ margin: '4px 0 0', fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{item.value}</p>
          </div>
        ))}
      </div>

      {/* Recent projects */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>Recent Projects</h2>
          <button className="btn-secondary" style={{ padding: '6px 14px', fontSize: 12 }} onClick={loadProjects}>
            Refresh
          </button>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: 48 }}>
            <div className="spinner" style={{ margin: '0 auto 12px', width: 28, height: 28 }} />
            <p style={{ color: 'var(--text-secondary)', margin: 0 }}>Loading projects…</p>
          </div>
        ) : projects.length === 0 ? (
          <div className="glass-card" style={{ padding: 48, textAlign: 'center' }}>
            <Music size={40} color="var(--text-muted)" style={{ marginBottom: 12 }} />
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontWeight: 500 }}>
              No projects saved yet. Click "New Project" above to start!
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {projects.map((p) => {
              const si = STATUS_INFO[p.status] ?? STATUS_INFO.created;
              const SI = si.Icon;
              return (
                <div
                  key={p.project_id}
                  className="glass-card"
                  style={{
                    padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 16,
                    cursor: 'pointer', transition: 'all 0.2s',
                  }}
                  onClick={() => onOpenProject(p.project_id)}
                  onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--border-accent)')}
                  onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border)')}
                >
                  <div style={{
                    width: 42, height: 42, borderRadius: 12,
                    background: 'rgba(139,92,246,0.12)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  }}>
                    <Film size={20} color="var(--accent-purple)" />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontWeight: 600, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {p.audio_filename?.replace('.mp3', '') || (p.lrc_filename ? p.lrc_filename.replace('.lrc', '') : `Project ${p.project_id.slice(0, 8)}`)}
                    </p>
                    <div style={{ display: 'flex', gap: 14, marginTop: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Created: {new Date(p.created_at).toLocaleDateString()}
                      </span>
                      {p.audio_info?.duration_seconds ? (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          Duration: {formatTimeLong(p.audio_info.duration_seconds)}
                        </span>
                      ) : null}
                      {p.lrc_filename ? (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          LRC: {p.lrc_filename}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <SI size={14} color={si.color} />
                    <span style={{ fontSize: 12, color: si.color, fontWeight: 600 }}>{si.label}</span>
                  </div>
                  <button
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 6, borderRadius: 6, flexShrink: 0 }}
                    onClick={(e) => handleDelete(p.project_id, e)}
                    title="Delete project"
                    onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--error)')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
                  >
                    <Trash2 size={16} />
                  </button>
                  <ChevronRight size={16} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function HealthDot({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
      <span style={{
        width: 8, height: 8, borderRadius: '50%',
        background: ok ? 'var(--success)' : 'var(--error)',
        boxShadow: ok ? '0 0 6px var(--success)' : '0 0 6px var(--error)',
      }} />
      <span style={{ color: ok ? 'var(--text-primary)' : 'var(--text-secondary)', fontWeight: 500 }}>
        {label}
      </span>
    </span>
  );
}
