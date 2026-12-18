import { FileAudio, FileText, ArrowRight, Film, Timer, Sparkles, Check, Sliders } from 'lucide-react';

interface HomePageProps {
  onSelectLrcGenerator: () => void;
  onSelectLrcVideo: () => void;
  onSelectAudioEditor: () => void;
}

export function HomePage({
  onSelectLrcGenerator,
  onSelectLrcVideo,
  onSelectAudioEditor,
}: HomePageProps) {
  return (
    <div style={{ maxWidth: 1140, margin: '0 auto', padding: '52px 24px 64px' }} className="fade-in">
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
        <h1 style={{ fontSize: 38, fontWeight: 800, margin: '0 0 12px', letterSpacing: '-0.02em' }}>
          Welcome to <span className="gradient-text">Phynex</span> Studio
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 16, maxWidth: 620, margin: '0 auto', lineHeight: 1.6 }}>
          Create real-time synced <code style={{ color: '#a5f3fc' }}>.lrc</code> lyrics, render Full HD lyric videos,
          or separate vocals, split 4 stems, cut, join &amp; boost audio in real time.
        </p>
      </div>

      {/* Three Mode Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
        gap: 22,
      }}>
        {/* Option 1: LRC Generator */}
        <div
          className="glass-card"
          onClick={onSelectLrcGenerator}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectLrcGenerator(); } }}
          style={{
            padding: 28,
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'rgba(6, 182, 212, 0.55)';
            e.currentTarget.style.transform = 'translateY(-3px)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(6, 182, 212, 0.16)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--border)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'none';
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{
              width: 52, height: 52, borderRadius: 16,
              background: 'linear-gradient(135deg, #06b6d4, #3b82f6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 8px 24px rgba(6, 182, 212, 0.28)',
            }}>
              <Timer size={26} color="white" />
            </div>
            <span className="badge badge-blue">Real-Time Sync</span>
          </div>

          <div>
            <h2 style={{ fontSize: 21, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={19} color="#22d3ee" /> LRC Generator
            </h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>
              Paste plain lyrics of any length, upload your song audio, sync line-by-line in real time,
              and download your <code style={{ color: '#a5f3fc' }}>.lrc</code> file.
            </p>
          </div>

          <ul style={{
            margin: 0, padding: 0, listStyle: 'none',
            display: 'flex', flexDirection: 'column', gap: 8,
            fontSize: 13, color: 'var(--text-secondary)',
          }}>
            {[
              'Unlimited lines & any audio length',
              'Full-screen lyrics + right-side controls',
              'Multi-line edit, fine-tune & Song Tags',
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
              onClick={(e) => { e.stopPropagation(); onSelectLrcGenerator(); }}
            >
              Open LRC Generator <ArrowRight size={17} />
            </button>
          </div>
        </div>

        {/* Option 2: LRC Video */}
        <div
          className="glass-card"
          onClick={onSelectLrcVideo}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectLrcVideo(); } }}
          style={{
            padding: 28,
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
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
              width: 52, height: 52, borderRadius: 16,
              background: 'linear-gradient(135deg, #8b5cf6, #3b82f6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 8px 24px rgba(139, 92, 246, 0.3)',
            }}>
              <Film size={26} color="white" />
            </div>
            <span className="badge badge-purple">Video Studio</span>
          </div>

          <div>
            <h2 style={{ fontSize: 21, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileAudio size={19} color="var(--accent-purple-light)" /> LRC Video
            </h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>
              Combine your <code style={{ color: '#ddd6fe' }}>.lrc</code> file and MP3 audio to customize typography,
              preview sync, and export Full HD 1080p MP4 lyric videos.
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
              onClick={(e) => { e.stopPropagation(); onSelectLrcVideo(); }}
            >
              Open LRC Video <ArrowRight size={17} />
            </button>
          </div>
        </div>

        {/* Option 3: Audio Editor */}
        <div
          className="glass-card"
          onClick={onSelectAudioEditor}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectAudioEditor(); } }}
          style={{
            padding: 28,
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            transition: 'transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'rgba(16, 185, 129, 0.55)';
            e.currentTarget.style.transform = 'translateY(-3px)';
            e.currentTarget.style.boxShadow = '0 16px 40px rgba(16, 185, 129, 0.16)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--border)';
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'none';
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{
              width: 52, height: 52, borderRadius: 16,
              background: 'linear-gradient(135deg, #10b981, #06b6d4)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 8px 24px rgba(16, 185, 129, 0.28)',
            }}>
              <Sliders size={26} color="white" />
            </div>
            <span className="badge badge-green">Audio Suite</span>
          </div>

          <div>
            <h2 style={{ fontSize: 21, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sliders size={19} color="#6ee7b7" /> Audio Editor
            </h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>
              Real-time Vocal &amp; Music Remover (multi-file + ZIP), 4-Stem Splitter, Audio Cutter, Joiner,
              200% Volume Booster &amp; Audio-to-Video Converter.
            </p>
          </div>

          <ul style={{
            margin: 0, padding: 0, listStyle: 'none',
            display: 'flex', flexDirection: 'column', gap: 8,
            fontSize: 13, color: 'var(--text-secondary)',
          }}>
            {[
              'Remover: multi-audio Music/Vocal + ZIP',
              'Splitter: Music, Vocal, Bass & Drums mix',
              'Editor: Cut, Join & 200% Volume Booster',
              'Audio → MP4 Video with cover & title',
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
                background: 'linear-gradient(135deg, #10b981, #06b6d4)',
              }}
              onClick={(e) => { e.stopPropagation(); onSelectAudioEditor(); }}
            >
              Open Audio Editor <ArrowRight size={17} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
