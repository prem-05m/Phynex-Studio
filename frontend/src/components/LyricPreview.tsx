import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX,
} from 'lucide-react';
import type { LrcLine, LyricStyle } from '../types';
import { getActiveLineIndex, getVisibleLines, formatTimeLong, hexToRgba, clamp } from '../utils';

interface LyricPreviewProps {
  audioUrl: string | null;
  lines: LrcLine[];
  style: LyricStyle;
  totalDuration: number;
  bgImageUrl?: string | null;
}

const GRADIENT_CSS: Record<string, string> = {
  'purple-dark': 'linear-gradient(180deg, #230f3c, #0a0514)',
  'midnight':    'linear-gradient(180deg, #0a1432, #02050f)',
  'sunset':      'linear-gradient(180deg, #3c1419, #14080f)',
  'gold-dark':   'linear-gradient(180deg, #2d230a, #0c0a05)',
};

export function LyricPreview({ audioUrl, lines, style, totalDuration, bgImageUrl }: LyricPreviewProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(totalDuration || 0);
  const [muted, setMuted] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const rafRef = useRef<number>(0);

  // Sync time using RAF for smooth updates
  const syncTime = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const t = audio.currentTime;
    setCurrentTime(t);
    setActiveIdx(getActiveLineIndex(lines, t));
    rafRef.current = requestAnimationFrame(syncTime);
  }, [lines]);

  useEffect(() => {
    if (playing) {
      rafRef.current = requestAnimationFrame(syncTime);
    } else {
      cancelAnimationFrame(rafRef.current);
    }
    return () => cancelAnimationFrame(rafRef.current);
  }, [playing, syncTime]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onLoad = () => setDuration(audio.duration || totalDuration);
    const onEnd = () => setPlaying(false);
    audio.addEventListener('loadedmetadata', onLoad);
    audio.addEventListener('ended', onEnd);
    return () => {
      audio.removeEventListener('loadedmetadata', onLoad);
      audio.removeEventListener('ended', onEnd);
    };
  }, [audioUrl, totalDuration]);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) { audio.pause(); setPlaying(false); }
    else { audio.play(); setPlaying(true); }
  }

  function seek(e: React.ChangeEvent<HTMLInputElement>) {
    const t = parseFloat(e.target.value);
    if (audioRef.current) audioRef.current.currentTime = t;
    setCurrentTime(t);
    setActiveIdx(getActiveLineIndex(lines, t));
  }

  function skipLine(dir: -1 | 1) {
    const newIdx = clamp(activeIdx + dir, 0, lines.length - 1);
    if (newIdx >= 0 && lines[newIdx]) {
      const t = lines[newIdx].time_seconds;
      if (audioRef.current) audioRef.current.currentTime = t;
      setCurrentTime(t);
      setActiveIdx(newIdx);
    }
  }

  // Build visible lines
  const visibleLines = getVisibleLines(lines, activeIdx, style.visible_lines);

  // Compute preview font sizes proportional to the preview container
  const previewFontSize = Math.round(style.font_size * 0.45);
  const lineHeightPx = Math.round(previewFontSize * style.line_spacing);

  // Background styling
  let bgStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: style.text_align === 'center' ? 'center' : style.text_align === 'right' ? 'flex-end' : 'flex-start',
    justifyContent: 'center',
    padding: '0 32px',
    gap: `${Math.round(lineHeightPx * 0.2)}px`,
    position: 'relative',
    overflow: 'hidden',
  };

  if (bgImageUrl || style.bg_image_path) {
    bgStyle = {
      ...bgStyle,
      backgroundImage: `url(${bgImageUrl || style.bg_image_path})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  } else if (style.bg_gradient && GRADIENT_CSS[style.bg_gradient]) {
    bgStyle = {
      ...bgStyle,
      background: GRADIENT_CSS[style.bg_gradient],
    };
  } else {
    bgStyle = {
      ...bgStyle,
      backgroundColor: style.bg_color,
    };
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Preview screen */}
      <div className="lyric-preview-screen" style={bgStyle}>
        {/* Dimmer overlay if image background */}
        {(bgImageUrl || style.bg_image_path) && (
          <div style={{
            position: 'absolute', inset: 0,
            backgroundColor: `rgba(0,0,0,${style.bg_image_darkness})`,
            pointerEvents: 'none',
          }} />
        )}

        <div style={{
          position: 'relative', zIndex: 2, width: '100%',
          display: 'flex', flexDirection: 'column',
          alignItems: style.text_align === 'center' ? 'center' : style.text_align === 'right' ? 'flex-end' : 'flex-start',
          gap: `${Math.round(lineHeightPx * 0.2)}px`,
        }}>
          {visibleLines.map(({ line, isActive }, i) => {
            if (!line && !isActive) return <div key={i} style={{ height: lineHeightPx }} />;
            const text = line?.text ?? '';
            return (
              <div
                key={i}
                className={`lyric-line ${isActive ? 'active' : 'inactive'}`}
                style={{
                  fontSize: isActive ? previewFontSize * 1.05 : previewFontSize,
                  color: isActive ? style.highlight_color : style.text_color,
                  fontFamily: style.font_family.includes('Tamil')
                    ? `"Noto Sans Tamil", "Nirmala UI", sans-serif`
                    : `"${style.font_family}", sans-serif`,
                  fontWeight: isActive || style.bold ? 700 : 400,
                  textAlign: style.text_align as any,
                  width: '100%',
                  lineHeight: style.line_spacing,
                  textShadow: style.shadow
                    ? `${style.shadow_offset[0]}px ${style.shadow_offset[1]}px 4px ${style.shadow_color}cc`
                    : undefined,
                  background: isActive && style.highlight_bg ? hexToRgba(style.highlight_bg, 0.85) : undefined,
                  borderRadius: isActive && style.highlight_bg ? 8 : undefined,
                  padding: isActive && style.highlight_bg ? '4px 16px' : undefined,
                  transition: 'all 0.15s ease',
                }}
              >
                {text || ' '}
              </div>
            );
          })}
        </div>

        {!lines.length && (
          <div style={{ position: 'relative', zIndex: 2, color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>
            No lyrics loaded
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="glass-card" style={{ padding: '12px 16px' }}>
        {/* Timeline */}
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={currentTime}
          onChange={seek}
          style={{ width: '100%', marginBottom: 8 }}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{formatTimeLong(currentTime)}</span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', padding: 4 }}
              onClick={() => skipLine(-1)}
              title="Previous lyric"
            >
              <SkipBack size={16} />
            </button>
            <button
              className="btn-primary"
              onClick={togglePlay}
              style={{ padding: '7px 18px', borderRadius: 8 }}
              disabled={!audioUrl}
            >
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', padding: 4 }}
              onClick={() => skipLine(1)}
              title="Next lyric"
            >
              <SkipForward size={16} />
            </button>
            <button
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', padding: 4 }}
              onClick={() => { setMuted(!muted); if (audioRef.current) audioRef.current.muted = !muted; }}
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{formatTimeLong(duration)}</span>
        </div>
      </div>

      {/* Active lyric info */}
      {activeIdx >= 0 && lines[activeIdx] && (
        <div style={{
          textAlign: 'center', fontSize: 13,
          color: 'var(--text-secondary)',
          padding: '4px 0',
        }}>
          Line {activeIdx + 1} of {lines.length}: <strong style={{ color: 'var(--text-primary)' }}>{lines[activeIdx].text}</strong>
        </div>
      )}

      {audioUrl && (
        <audio ref={audioRef} src={audioUrl} preload="auto" style={{ display: 'none' }} />
      )}
    </div>
  );
}
