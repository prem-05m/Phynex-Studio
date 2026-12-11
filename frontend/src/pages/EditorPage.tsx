import { useEffect, useState } from 'react';
import { ArrowLeft, Film, Settings2, Music2, Wand2 } from 'lucide-react';
import type { Project, LyricsData, LyricStyle } from '../types';
import { DEFAULT_STYLE } from '../types';
import { getLyrics, getProject, updateProjectStyle } from '../services/api';
import { LyricPreview } from '../components/LyricPreview';
import { StylePanel } from '../components/StylePanel';
import { LyricsEditor } from '../components/LyricsEditor';

interface EditorPageProps {
  projectId: string;
  onBack: () => void;
  onExport: (style: LyricStyle) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type Tab = 'preview' | 'lyrics';

const PRESET_KEY = 'phynex-style-preset';

function loadPreset(): LyricStyle {
  try {
    const stored = localStorage.getItem(PRESET_KEY);
    if (stored) return { ...DEFAULT_STYLE, ...JSON.parse(stored) };
  } catch { }
  return DEFAULT_STYLE;
}

export function EditorPage({ projectId, onBack, onExport, showToast }: EditorPageProps) {
  const [project, setProject] = useState<Project | null>(null);
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [style, setStyle] = useState<LyricStyle>(loadPreset());
  const [tab, setTab] = useState<Tab>('preview');
  const [loading, setLoading] = useState(true);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, [projectId]);

  async function loadData() {
    setLoading(true);
    try {
      const [p, lyricsData] = await Promise.all([
        getProject(projectId),
        getLyrics(projectId),
      ]);
      setProject(p);
      setLyrics(lyricsData);

      // Restore saved style if present
      if (p.style) {
        setStyle({ ...DEFAULT_STYLE, ...p.style });
      }

      setAudioUrl(`/api/projects/${projectId}/audio`);
    } catch (err) {
      showToast('Failed to load project data.', 'error');
    }
    setLoading(false);
  }

  function handleStyleChange(newStyle: LyricStyle) {
    setStyle(newStyle);
    // Persist to backend project store
    updateProjectStyle(projectId, newStyle).catch(() => {});
  }

  function handleSavePreset() {
    localStorage.setItem(PRESET_KEY, JSON.stringify(style));
    showToast('Preset saved to browser!', 'success');
  }

  function handleReset() {
    setStyle(DEFAULT_STYLE);
    localStorage.removeItem(PRESET_KEY);
    updateProjectStyle(projectId, DEFAULT_STYLE).catch(() => {});
    showToast('Style reset to defaults.', 'info');
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 400, flexDirection: 'column', gap: 16 }}>
        <div className="spinner" style={{ width: 32, height: 32 }} />
        <p style={{ color: 'var(--text-secondary)' }}>Loading project…</p>
      </div>
    );
  }

  const lines = lyrics?.lines ?? [];
  const duration = project?.audio_info?.duration_seconds ?? 0;
  const bgImgUrl = style.bg_image_path ? `/api/projects/${projectId}/background` : null;

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '24px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <button className="btn-secondary" onClick={onBack} style={{ padding: '7px 14px', fontSize: 13, flexShrink: 0 }}>
          <ArrowLeft size={14} /> Back
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: 20, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {project?.audio_filename?.replace('.mp3', '') ?? 'Video Editor'}
          </h1>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
            {lines.length} lyric lines · {duration ? `${Math.round(duration / 60)}m ${Math.round(duration % 60)}s` : 'Reading duration…'}
          </p>
        </div>
        <button
          className="btn-primary"
          onClick={() => onExport(style)}
          style={{ padding: '10px 22px', fontSize: 14, flexShrink: 0 }}
        >
          <Wand2 size={16} /> Export Video
        </button>
      </div>

      {/* Main layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20 }}>
        {/* Left: Preview + Lyrics */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Tab bar */}
          <div className="tab-bar" style={{ maxWidth: 280 }}>
            <button className={`tab-item ${tab === 'preview' ? 'active' : ''}`} onClick={() => setTab('preview')}>
              <Film size={13} style={{ marginRight: 5, display: 'inline' }} /> Preview
            </button>
            <button className={`tab-item ${tab === 'lyrics' ? 'active' : ''}`} onClick={() => setTab('lyrics')}>
              <Music2 size={13} style={{ marginRight: 5, display: 'inline' }} /> Lyrics ({lines.length})
            </button>
          </div>

          {tab === 'preview' ? (
            <LyricPreview
              audioUrl={audioUrl}
              lines={lines}
              style={style}
              totalDuration={duration}
              bgImageUrl={bgImgUrl}
            />
          ) : (
            <div className="glass-card" style={{ padding: '20px' }}>
              {lyrics && (
                <LyricsEditor
                  projectId={projectId}
                  lyrics={lyrics}
                  onLyricsChange={setLyrics}
                  showToast={showToast}
                />
              )}
            </div>
          )}
        </div>

        {/* Right: Style Panel */}
        <div className="glass-card" style={{ padding: '20px', alignSelf: 'start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
            <Settings2 size={16} color="var(--accent-purple)" />
            <h2 style={{ fontSize: 15, margin: 0 }}>Video Settings</h2>
          </div>
          <StylePanel
            projectId={projectId}
            style={style}
            onChange={handleStyleChange}
            onSavePreset={handleSavePreset}
            onReset={handleReset}
          />
        </div>
      </div>
    </div>
  );
}
