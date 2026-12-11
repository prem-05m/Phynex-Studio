import { useRef, useState, type ReactNode, type ChangeEvent } from 'react';
import { X, Image as ImageIcon } from 'lucide-react';
import type { LyricStyle } from '../types';
import { uploadBackground } from '../services/api';

interface StylePanelProps {
  projectId: string;
  style: LyricStyle;
  onChange: (style: LyricStyle) => void;
  onSavePreset: () => void;
  onReset: () => void;
}

const BG_PRESETS = [
  { label: 'Pitch Black', color: '#000000' },
  { label: 'Dark Gray',   color: '#18181c' },
  { label: 'Navy Blue',   color: '#0a0d24' },
  { label: 'Deep Purple', color: '#160a29' },
  { label: 'Maroon',      color: '#260a12' },
  { label: 'White',       color: '#ffffff' },
];

const GRADIENT_PRESETS = [
  { label: 'Deep Purple', id: 'purple-dark', bg: 'linear-gradient(180deg, #230f3c, #0a0514)' },
  { label: 'Midnight',    id: 'midnight',    bg: 'linear-gradient(180deg, #0a1432, #02050f)' },
  { label: 'Sunset',      id: 'sunset',      bg: 'linear-gradient(180deg, #3c1419, #14080f)' },
  { label: 'Gold Dark',   id: 'gold-dark',   bg: 'linear-gradient(180deg, #2d230a, #0c0a05)' },
];

const HIGHLIGHT_PRESETS = [
  '#FFD700', '#FF6B6B', '#4ECDC4', '#45B7D1',
  '#FFA500', '#E040FB', '#69F0AE', '#ffffff',
];

const FONT_OPTIONS = [
  { label: 'தமிழ் — Noto Sans Tamil', value: 'Noto Sans Tamil' },
  { label: 'English — Noto Sans',      value: 'Noto Sans' },
  { label: 'Modern — Roboto',          value: 'Roboto' },
  { label: 'Classic — Georgia',        value: 'Georgia' },
];

const ALIGN_OPTIONS: Array<{ label: string; value: LyricStyle['text_align'] }> = [
  { label: '⬅ Left', value: 'left' },
  { label: '⬛ Center', value: 'center' },
  { label: '➡ Right', value: 'right' },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: 16, marginBottom: 16 }}>
      <button
        onClick={() => setOpen(!open)}
        style={{
          background: 'none', border: 'none', cursor: 'pointer',
          color: 'var(--text-primary)', fontSize: 13, fontWeight: 600,
          display: 'flex', justifyContent: 'space-between', width: '100%',
          padding: '0 0 10px',
        }}
      >
        {title} <span style={{ color: 'var(--text-muted)' }}>{open ? '▲' : '▼'}</span>
      </button>
      {open && <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{children}</div>}
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <label style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 500, display: 'block', marginBottom: 4 }}>{children}</label>;
}

function Row({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>{children}</div>;
}

export function StylePanel({ projectId, style, onChange, onSavePreset, onReset }: StylePanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingBg, setUploadingBg] = useState(false);

  function set<K extends keyof LyricStyle>(key: K, value: LyricStyle[K]) {
    onChange({ ...style, [key]: value });
  }

  async function handleBgImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBg(true);
    try {
      const res = await uploadBackground(projectId, file);
      onChange({
        ...style,
        bg_image_path: res.bg_image_path,
        bg_gradient: null,
      });
    } catch (err) {
      console.error('Failed to upload background:', err);
    }
    setUploadingBg(false);
  }

  function handleRemoveBgImage() {
    onChange({ ...style, bg_image_path: null });
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  return (
    <div style={{ overflowY: 'auto', maxHeight: 'calc(100vh - 280px)', paddingRight: 4 }}>
      {/* Background Section */}
      <Section title="🎨 Background">
        <div>
          <Label>Background Type</Label>
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            <button
              className={!style.bg_gradient && !style.bg_image_path ? 'btn-primary' : 'btn-secondary'}
              style={{ flex: 1, padding: '6px 8px', fontSize: 12 }}
              onClick={() => onChange({ ...style, bg_gradient: null, bg_image_path: null })}
            >
              Solid
            </button>
            <button
              className={style.bg_gradient ? 'btn-primary' : 'btn-secondary'}
              style={{ flex: 1, padding: '6px 8px', fontSize: 12 }}
              onClick={() => onChange({ ...style, bg_gradient: 'purple-dark', bg_image_path: null })}
            >
              Gradient
            </button>
            <button
              className={style.bg_image_path ? 'btn-primary' : 'btn-secondary'}
              style={{ flex: 1, padding: '6px 8px', fontSize: 12 }}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadingBg ? 'Uploading…' : 'Image'}
            </button>
          </div>

          {/* Solid color selection */}
          {!style.bg_gradient && !style.bg_image_path && (
            <div>
              <Label>Color Presets</Label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                {BG_PRESETS.map((p) => (
                  <button
                    key={p.color}
                    title={p.label}
                    onClick={() => set('bg_color', p.color)}
                    style={{
                      width: 28, height: 28, borderRadius: 6, cursor: 'pointer',
                      background: p.color,
                      border: style.bg_color === p.color ? '2px solid var(--accent-purple)' : '2px solid var(--border)',
                    }}
                  />
                ))}
              </div>
              <input
                type="color"
                value={style.bg_color}
                onChange={(e) => set('bg_color', e.target.value)}
                style={{ width: '100%', height: 32, borderRadius: 6, border: '1px solid var(--border)', cursor: 'pointer', background: 'none' }}
              />
            </div>
          )}

          {/* Gradient selection */}
          {style.bg_gradient && (
            <div>
              <Label>Gradient Presets</Label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {GRADIENT_PRESETS.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => set('bg_gradient', g.id)}
                    style={{
                      padding: '10px 8px', borderRadius: 8, cursor: 'pointer',
                      background: g.bg,
                      border: style.bg_gradient === g.id ? '2px solid var(--accent-purple)' : '1px solid var(--border)',
                      color: 'white', fontSize: 12, fontWeight: 500, textAlign: 'center',
                    }}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Image upload selection */}
          {style.bg_image_path && (
            <div>
              <div style={{
                background: 'rgba(255,255,255,0.05)', borderRadius: 8, padding: 12,
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <ImageIcon size={16} color="var(--accent-purple)" />
                  <span>Custom Image Selected</span>
                </div>
                <button
                  onClick={handleRemoveBgImage}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
                  title="Remove image"
                >
                  <X size={15} />
                </button>
              </div>
              <div>
                <Label>Image Darkening (Dimmer): {Math.round(style.bg_image_darkness * 100)}%</Label>
                <input
                  type="range" min={0} max={1} step={0.05}
                  value={style.bg_image_darkness}
                  onChange={(e) => set('bg_image_darkness', parseFloat(e.target.value))}
                />
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={handleBgImageUpload}
          />
        </div>
      </Section>

      {/* Font Section */}
      <Section title="🖋 Font & Typography">
        <div>
          <Label>Font Family</Label>
          <select className="input" value={style.font_family} onChange={(e) => set('font_family', e.target.value as any)}>
            {FONT_OPTIONS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </div>
        <Row>
          <div style={{ flex: 1 }}>
            <Label>Size (px)</Label>
            <input type="number" className="input" min={24} max={160} value={style.font_size}
              onChange={(e) => set('font_size', parseInt(e.target.value) || 64)} />
          </div>
          <div style={{ flex: 1 }}>
            <Label>Line Spacing</Label>
            <input type="number" className="input" min={1} max={3} step={0.1} value={style.line_spacing}
              onChange={(e) => set('line_spacing', parseFloat(e.target.value) || 1.4)} />
          </div>
        </Row>
        <Row>
          <div>
            <Label>Weight</Label>
            <button
              className={style.bold ? 'btn-primary' : 'btn-secondary'}
              style={{ padding: '6px 16px', fontSize: 12 }}
              onClick={() => set('bold', !style.bold)}
            >
              <strong>Bold</strong>
            </button>
          </div>
          <div>
            <Label>Shadow</Label>
            <button
              className={style.shadow ? 'btn-primary' : 'btn-secondary'}
              style={{ padding: '6px 16px', fontSize: 12 }}
              onClick={() => set('shadow', !style.shadow)}
            >
              Text Shadow
            </button>
          </div>
        </Row>
      </Section>

      {/* Colors Section */}
      <Section title="🌈 Colors & Highlighting">
        <div>
          <Label>Inactive Lyric Text Color</Label>
          <input type="color" value={style.text_color}
            onChange={(e) => set('text_color', e.target.value)}
            style={{ width: '100%', height: 32, borderRadius: 6, border: '1px solid var(--border)', cursor: 'pointer', background: 'none' }} />
        </div>
        <div>
          <Label>Active Lyric Highlight Color</Label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {HIGHLIGHT_PRESETS.map((c) => (
              <button
                key={c}
                onClick={() => set('highlight_color', c)}
                style={{
                  width: 26, height: 26, borderRadius: 5, background: c, border: 'none', cursor: 'pointer',
                  outline: style.highlight_color === c ? '2px solid var(--accent-purple)' : '2px solid transparent',
                  outlineOffset: 1,
                }}
              />
            ))}
          </div>
          <input type="color" value={style.highlight_color}
            onChange={(e) => set('highlight_color', e.target.value)}
            style={{ width: '100%', height: 32, borderRadius: 6, border: '1px solid var(--border)', cursor: 'pointer', background: 'none' }} />
        </div>
        <div>
          <Label>Active Line Glow / Background Pill (optional)</Label>
          <Row>
            <input type="color" value={style.highlight_bg ?? '#3A1A7A'}
              onChange={(e) => set('highlight_bg', e.target.value)}
              style={{ width: 48, height: 32, borderRadius: 6, border: '1px solid var(--border)', cursor: 'pointer', background: 'none', flexShrink: 0 }} />
            <button
              className={style.highlight_bg ? 'btn-primary' : 'btn-secondary'}
              style={{ padding: '6px 14px', fontSize: 12 }}
              onClick={() => set('highlight_bg', style.highlight_bg ? null : '#3A1A7A')}
            >
              {style.highlight_bg ? 'Enabled' : 'Disabled'}
            </button>
          </Row>
        </div>
      </Section>

      {/* Layout Section */}
      <Section title="📐 Layout & Visible Lines">
        <div>
          <Label>Alignment</Label>
          <div style={{ display: 'flex', gap: 6 }}>
            {ALIGN_OPTIONS.map((a) => (
              <button
                key={a.value}
                className={style.text_align === a.value ? 'btn-primary' : 'btn-secondary'}
                style={{ flex: 1, padding: '6px 8px', fontSize: 12 }}
                onClick={() => set('text_align', a.value)}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label>Visible Lines at a Time: {style.visible_lines}</Label>
          <div style={{ display: 'flex', gap: 6 }}>
            {([1, 2, 3, 5] as const).map((n) => (
              <button
                key={n}
                className={style.visible_lines === n ? 'btn-primary' : 'btn-secondary'}
                style={{ flex: 1, padding: '6px 8px', fontSize: 13 }}
                onClick={() => set('visible_lines', n)}
              >
                {n} {n === 1 ? 'Line' : 'Lines'}
              </button>
            ))}
          </div>
        </div>
        <div>
          <Label>Vertical Position: {Math.round(style.vertical_position * 100)}%</Label>
          <input type="range" min={0.1} max={0.9} step={0.05} value={style.vertical_position}
            onChange={(e) => set('vertical_position', parseFloat(e.target.value))} />
        </div>
      </Section>

      {/* Video Output Section */}
      <Section title="📹 Output Video Specs">
        <div>
          <Label>Resolution</Label>
          <select className="input" value={`${style.width}x${style.height}`}
            onChange={(e) => {
              const [w, h] = e.target.value.split('x').map(Number);
              onChange({ ...style, width: w, height: h });
            }}>
            <option value="1920x1080">1920 × 1080 Full HD (16:9)</option>
            <option value="1280x720">1280 × 720 HD (16:9)</option>
          </select>
        </div>
        <div>
          <Label>Frame Rate</Label>
          <div style={{ display: 'flex', gap: 6 }}>
            {([30, 60] as const).map((fps) => (
              <button
                key={fps}
                className={style.fps === fps ? 'btn-primary' : 'btn-secondary'}
                style={{ flex: 1, padding: '6px 8px', fontSize: 13 }}
                onClick={() => set('fps', fps)}
              >
                {fps} FPS
              </button>
            ))}
          </div>
        </div>
      </Section>

      {/* Actions */}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn-secondary" style={{ flex: 1, padding: '8px', fontSize: 12 }} onClick={onReset}>
          ↩ Reset
        </button>
        <button className="btn-secondary" style={{ flex: 1, padding: '8px', fontSize: 12 }} onClick={onSavePreset}>
          💾 Save Preset
        </button>
      </div>
    </div>
  );
}
