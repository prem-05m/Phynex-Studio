import { FileAudio, FileText, ArrowRight, Film, Timer, Sparkles, Check } from 'lucide-react';

interface HomePageProps {
  onSelectTxtToLrc: () => void;
  onSelectLrcAudio: () => void;
}

export function HomePage({ onSelectTxtToLrc, onSelectLrcAudio }: HomePageProps) {
  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: '56px 24px 64px' }} className="fade-in">
      {/* Header */}
      <div style={{ textAlign: 'center', marginBottom: 44 }}>
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          padding: '6px 14px', borderRadius: 999,
          background: 'rgba(139, 92, 246, 0.12)',
          border: '1px solid rgba(139, 92, 246, 0.28)',
          color: 'var(--accent-purple-light)',
          fontSize: 12, fontWeight: 600, marginBottom: 18,
        }}>
          <Sparkles size={14} /> Choose Your Workspace
        </div>
        <h1 style={{ fontSize: 36, fontWeight: 800, margin: '0 0 12px', letterSpacing: '-0.02em' }}>
          Welcome to <span className="gradient-text">Phynex</span> Studio
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 16, maxWidth: 560, margin: '0 auto', lineHeight: 1.6 }}>
          Select what you want to create today. Sync plain text lyrics to an `.lrc` file in real time,
          or combine `.lrc` + audio to render a Full HD lyric video.
        </p>
      </div>

      {/* Two Mode Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
        gap: 24,
      }}>
        {/* Option 1: TXT to LRC */}
        <div
          className="glass-card"
          onClick={onSelectTxtToLrc}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectTxtToLrc(); } }}
          style={{
            padding: 32,
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
            transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'rgba(6, 182, 212, 0.55)';
            e.currentTarget.style.transform = 'translateY(-3px)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(6, 182, 212, 0.15)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--border)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'none';
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{
              width: 56, height: 56, borderRadius: 16,
              background: 'linear-gradient(135deg, #06b6d4, #3b82f6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 8px 24px rgba(6, 182, 212, 0.28)',
            }}>
              <Timer size={28} color="white" />
            </div>
            <span className="badge badge-blue">Real-Time Sync</span>
          </div>

          <div>
            <h2 style={{ fontSize: 22, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={20} color="#22d3ee" /> TXT to LRC
            </h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>
              Paste plain lyrics of any length, upload your song audio, tap along line-by-line in real time,
              and download a ready-to-use <code style={{ color: '#a5f3fc' }}>.lrc</code> file.
            </p>
          </div>

          <ul style={{
            margin: 0, padding: 0, listStyle: 'none',
            display: 'flex', flexDirection: 'column', gap: 8,
            fontSize: 13, color: 'var(--text-secondary)',
          }}>
            {[
              'Unlimited lines & any audio length',
              'Live Start → Next Line → Convert to .lrc',
              'Fine-tune timestamps, speed & metadata',
              'Tamil, Sanskrit & English Unicode ready',
            ].map((feat) => (
              <li key={feat} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Check size={14} color="var(--success)" style={{ flexShrink: 0 }} />
                <span>{feat}</span>
              </li>
            ))}
          </ul>

          <div style={{ marginTop: 'auto', paddingTop: 8 }}>
            <button
              type="button"
              className="btn-primary"
              style={{
                width: '100%', justifyContent: 'center', padding: '12px 20px', fontSize: 15,
                background: 'linear-gradient(135deg, #06b6d4, #3b82f6)',
              }}
              onClick={(e) => { e.stopPropagation(); onSelectTxtToLrc(); }}
            >
              Open TXT → LRC Generator <ArrowRight size={17} />
            </button>
          </div>
        </div>

        {/* Option 2: LRC + Audio */}
        <div
          className="glass-card"
          onClick={onSelectLrcAudio}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectLrcAudio(); } }}
          style={{
            padding: 32,
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
            transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'rgba(139, 92, 246, 0.55)';
            e.currentTarget.style.transform = 'translateY(-3px)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(139, 92, 246, 0.18)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--border)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'none';
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{
              width: 56, height: 56, borderRadius: 16,
              background: 'linear-gradient(135deg, #8b5cf6, #3b82f6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 8px 24px rgba(139, 92, 246, 0.3)',
            }}>
              <Film size={28} color="white" />
            </div>
            <span className="badge badge-purple">Video Studio</span>
          </div>

          <div>
            <h2 style={{ fontSize: 22, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileAudio size={20} color="var(--accent-purple-light)" /> LRC + Audio
            </h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>
              Already have an <code style={{ color: '#ddd6fe' }}>.lrc</code> file and MP3 audio?
              Open the Video Studio to customize typography, preview sync, and export 1080p MP4 videos.
            </p>
          </div>

          <ul style={{
            margin: 0, padding: 0, listStyle: 'none',
            display: 'flex', flexDirection: 'column', gap: 8,
            fontSize: 13, color: 'var(--text-secondary)',
          }}>
            {[
              'Manage saved projects & quick resume',
              'Real-time preview & inline LRC editor',
              'Custom fonts, gradients & background photos',
              'Export Full HD 1080p / 720p MP4 at 30/60 FPS',
            ].map((feat) => (
              <li key={feat} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Check size={14} color="var(--success)" style={{ flexShrink: 0 }} />
                <span>{feat}</span>
              </li>
            ))}
          </ul>

          <div style={{ marginTop: 'auto', paddingTop: 8 }}>
            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: '12px 20px', fontSize: 15 }}
              onClick={(e) => { e.stopPropagation(); onSelectLrcAudio(); }}
            >
              Open LRC + Audio Studio <ArrowRight size={17} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
