import React, { useEffect, useRef } from 'react';

interface WaveformCanvasProps {
  peaks: number[];
  duration: number;
  currentTime: number;
  color?: string;
  height?: number;
  trimStart?: number;
  trimEnd?: number;
  onSeek?: (timeSec: number) => void;
}

export function WaveformCanvas({
  peaks,
  duration,
  currentTime,
  color = '#22d3ee',
  height = 68,
  trimStart,
  trimEnd,
  onSeek,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 600;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const safeDur = duration > 0 ? duration : 1;
    const playRatio = Math.max(0, Math.min(1, currentTime / safeDur));

    // Trim region highlight if active
    if (trimStart !== undefined && trimEnd !== undefined) {
      const x1 = (trimStart / safeDur) * width;
      const x2 = (trimEnd / safeDur) * width;
      ctx.fillStyle = 'rgba(139, 92, 246, 0.16)';
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), height);
      ctx.fillStyle = 'rgba(196, 181, 253, 0.85)';
      ctx.fillRect(x1, 0, 2, height);
      ctx.fillRect(Math.max(0, x2 - 2), 0, 2, height);
    }

    const count = peaks.length || 1;
    const step = width / count;
    const barW = Math.max(1.5, step * 0.68);
    const midY = height / 2;

    for (let i = 0; i < count; i++) {
      const p = Math.max(0.04, Math.min(1, peaks[i] ?? 0));
      const barH = p * (height - 10);
      const x = i * step;
      const played = i / count <= playRatio;
      ctx.fillStyle = played ? color : 'rgba(148, 163, 184, 0.32)';
      ctx.beginPath();
      ctx.roundRect(x, midY - barH / 2, barW, barH, 2);
      ctx.fill();
    }

    // Playhead cursor
    const playX = playRatio * width;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.max(0, playX - 1), 0, 2, height);
  }, [peaks, duration, currentTime, color, height, trimStart, trimEnd]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSeek || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      style={{
        width: '100%',
        height,
        display: 'block',
        cursor: onSeek ? 'pointer' : 'default',
        borderRadius: 10,
      }}
    />
  );
}
