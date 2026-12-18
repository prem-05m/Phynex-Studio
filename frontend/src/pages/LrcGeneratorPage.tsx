import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle,
  Clock,
  Copy,
  Download,
  Edit3,
  FileAudio,
  FileText,
  Film,
  Keyboard,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { createProject, uploadFiles } from '../services/api';
import type { LrcLine, Project } from '../types';
import { formatBytes, getActiveLineIndex, getVisibleLines } from '../utils';
import {
  buildLrcContent,
  downloadLrcFile,
  formatClockMs,
  parseLrcTimestamp,
  parseLyricsInput,
  secondsToLrcTimestamp,
  type LrcGenMetadata,
  type SyncLine,
} from '../utils/lrc';
import {
  clearLrcSyncDraft,
  loadLrcSyncDraft,
  saveLrcSyncDraft,
  type LrcSyncDraft,
} from '../utils/lrcDraftDb';

interface LrcGeneratorPageProps {
  onBackHome: () => void;
  onOpenInStudio: (project: Project) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type Stage = 'setup' | 'syncing' | 'converted';

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5];

export function LrcGeneratorPage({
  onBackHome,
  onOpenInStudio,
  showToast,
}: LrcGeneratorPageProps) {
  const [stage, setStage] = useState<Stage>('setup');

  // Setup inputs
  const [rawLyrics, setRawLyrics] = useState('');
  const [keepBlankLines, setKeepBlankLines] = useState(false);
  const [metadata, setMetadata] = useState<LrcGenMetadata>({
    title: '',
    artist: '',
    album: '',
    by: '',
  });
  const [showMetadata, setShowMetadata] = useState(true);
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);
  const [artistManuallyEdited, setArtistManuallyEdited] = useState(false);

  // Audio state
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioObjectUrl, setAudioObjectUrl] = useState<string | null>(null);
  const [audioDragOver, setAudioDragOver] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);

  // Syncing state
  const [lines, setLines] = useState<SyncLine[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [spacebarNextLine, setSpacebarNextLine] = useState(false);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [editLineText, setEditLineText] = useState('');
  const [editLineTs, setEditLineTs] = useState('');

  // Converted output state
  const [generatedLrc, setGeneratedLrc] = useState('');
  const [copied, setCopied] = useState(false);
  const [sendingToStudio, setSendingToStudio] = useState(false);
  const [hasCompleted, setHasCompleted] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const txtInputRef = useRef<HTMLInputElement | null>(null);
  const activeRowRef = useRef<HTMLDivElement | null>(null);
  const draftLoadedRef = useRef(false);
  const completedClearedRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const latestDraftRef = useRef<LrcSyncDraft | null>(null);

  // Clean up object URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (audioObjectUrl) {
        URL.revokeObjectURL(audioObjectUrl);
      }
    };
  }, [audioObjectUrl]);

  // Restore saved LRC sync session (song audio + lyrics + timestamps + position) on mount
  useEffect(() => {
    let cancelled = false;
    loadLrcSyncDraft().then((draft) => {
      if (cancelled) return;
      if (
        draft &&
        (draft.rawLyrics.trim() || draft.audioBlob || draft.lines.length > 0 || draft.stage !== 'setup')
      ) {
        setStage(draft.stage);
        setRawLyrics(draft.rawLyrics);
        setKeepBlankLines(draft.keepBlankLines);
        setMetadata(draft.metadata);
        setShowMetadata(draft.showMetadata);
        setTitleManuallyEdited(draft.titleManuallyEdited);
        setArtistManuallyEdited(draft.artistManuallyEdited);
        setLines(draft.lines);
        setActiveIdx(Math.min(draft.activeIdx, Math.max(0, draft.lines.length - 1)));
        setPlaybackRate(draft.playbackRate || 1);
        setVolume(draft.volume ?? 1);
        setSpacebarNextLine(draft.spacebarNextLine);
        setGeneratedLrc(draft.generatedLrc);

        if (draft.audioBlob) {
          const restoredFile = new File(
            [draft.audioBlob],
            draft.audioName || 'audio.mp3',
            { type: draft.audioType || draft.audioBlob.type || 'audio/mpeg' },
          );
          const url = URL.createObjectURL(restoredFile);
          pendingSeekRef.current = draft.currentTime || 0;
          setAudioFile(restoredFile);
          setAudioObjectUrl(url);
          setCurrentTime(draft.currentTime || 0);
        }

        if (draft.stage === 'syncing' || draft.stage === 'converted') {
          showToast('Resumed your saved LRC sync session.', 'info');
        }
      }
      draftLoadedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Keep latest draft snapshot up to date for auto-save & unmount save
  useEffect(() => {
    latestDraftRef.current = {
      stage,
      rawLyrics,
      keepBlankLines,
      metadata,
      showMetadata,
      titleManuallyEdited,
      artistManuallyEdited,
      lines,
      activeIdx,
      currentTime,
      playbackRate,
      volume,
      spacebarNextLine,
      generatedLrc,
      audioBlob: audioFile,
      audioName: audioFile?.name ?? null,
      audioType: audioFile?.type ?? null,
      updatedAt: Date.now(),
    };

    if (!draftLoadedRef.current || completedClearedRef.current) return;
    const hasContent = Boolean(rawLyrics.trim() || audioFile || lines.length > 0);
    if (!hasContent) return;

    const timer = window.setTimeout(() => {
      if (latestDraftRef.current && !completedClearedRef.current) {
        saveLrcSyncDraft(latestDraftRef.current);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    stage,
    rawLyrics,
    keepBlankLines,
    metadata,
    showMetadata,
    titleManuallyEdited,
    artistManuallyEdited,
    lines,
    activeIdx,
    currentTime,
    playbackRate,
    volume,
    spacebarNextLine,
    generatedLrc,
    audioFile,
  ]);

  // Save immediately when leaving the page (unmount) or closing tab
  useEffect(() => {
    const flushSave = () => {
      if (!draftLoadedRef.current || completedClearedRef.current) return;
      const snap = latestDraftRef.current;
      if (!snap) return;
      if (snap.rawLyrics.trim() || snap.audioBlob || snap.lines.length > 0) {
        const exactTime = audioRef.current ? audioRef.current.currentTime : snap.currentTime;
        saveLrcSyncDraft({ ...snap, currentTime: exactTime, updatedAt: Date.now() });
      }
    };
    window.addEventListener('beforeunload', flushSave);
    return () => {
      window.removeEventListener('beforeunload', flushSave);
      flushSave();
    };
  }, []);

  // Smooth 60fps real-time clock while audio plays
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      if (audioRef.current) {
        setCurrentTime(audioRef.current.currentTime);
      }
      if (isPlaying) {
        rafId = requestAnimationFrame(tick);
      }
    };
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying]);

  // Apply playbackRate and volume to audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, stage]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume, stage]);

  // Auto-scroll active line into view during syncing
  useEffect(() => {
    if (stage === 'syncing' && activeRowRef.current) {
      activeRowRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIdx, stage]);

  const parsedPreviewCount = useMemo(() => {
    return parseLyricsInput(rawLyrics, keepBlankLines).length;
  }, [rawLyrics, keepBlankLines]);

  const updateRawLyrics = useCallback((nextText: string) => {
    completedClearedRef.current = false;
    setHasCompleted(false);
    setRawLyrics(nextText);
    if (!titleManuallyEdited) {
      const firstLine = parseLyricsInput(nextText, false)[0]?.text ?? '';
      setMetadata((m) => (m.title === firstLine ? m : { ...m, title: firstLine }));
    }
  }, [titleManuallyEdited]);

  const handleSelectAudio = useCallback((file: File) => {
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|aac|ogg|flac|opus|webm|wma)$/i.test(file.name)) {
      showToast('Please select a valid audio file (MP3, WAV, M4A, OGG, FLAC, etc.).', 'error');
      return;
    }
    completedClearedRef.current = false;
    setHasCompleted(false);
    pendingSeekRef.current = null;
    setAudioObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setAudioFile(file);
    setDuration(0);
    setCurrentTime(0);
    setIsPlaying(false);

    // Default Artist to the uploaded audio source name unless user manually edited it
    const audioSourceName = file.name.replace(/\.[^/.]+$/, '');
    if (!artistManuallyEdited) {
      setMetadata((m) => ({ ...m, artist: audioSourceName }));
    }
  }, [showToast, artistManuallyEdited]);

  const handleRemoveAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setAudioObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setAudioFile(null);
    setDuration(0);
    setCurrentTime(0);
    setIsPlaying(false);
    if (!artistManuallyEdited) {
      setMetadata((m) => ({ ...m, artist: '' }));
    }
  }, [artistManuallyEdited]);

  const handleImportTextFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      updateRawLyrics(content);
      showToast(`Loaded "${file.name}"`, 'success');
    };
    reader.onerror = () => {
      showToast('Failed to read text file.', 'error');
    };
    reader.readAsText(file, 'UTF-8');
  }, [showToast, updateRawLyrics]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(() => {
        showToast('Unable to start playback. Click Play again.', 'error');
      });
    } else {
      audio.pause();
    }
  }, [showToast]);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = Math.max(0, Math.min(duration || audio.duration || 0, seconds));
    audio.currentTime = target;
    setCurrentTime(target);
  }, [duration]);

  const handleStartSync = useCallback(() => {
    const parsed = parseLyricsInput(rawLyrics, keepBlankLines);
    if (parsed.length === 0) {
      showToast('Please paste or load at least one lyric line first.', 'error');
      return;
    }
    if (!audioObjectUrl || !audioRef.current) {
      showToast('Please upload the song audio file first.', 'error');
      return;
    }

    const audio = audioRef.current;
    audio.currentTime = 0;
    setCurrentTime(0);

    completedClearedRef.current = false;
    setHasCompleted(false);

    // Stamp line 1 at 00:00.00 when starting song + lyrics together
    const initialLines = parsed.map((line, idx) =>
      idx === 0 ? { ...line, timeSeconds: 0 } : line,
    );
    setLines(initialLines);
    setActiveIdx(0);
    setEditingLineId(null);
    setStage('syncing');

    audio.play().catch(() => {
      showToast('Press Play to begin audio playback.', 'info');
    });
  }, [rawLyrics, keepBlankLines, audioObjectUrl, showToast]);

  const stampCurrentLine = useCallback(() => {
    const now = audioRef.current ? audioRef.current.currentTime : currentTime;
    setLines((prev) =>
      prev.map((line, idx) =>
        idx === activeIdx ? { ...line, timeSeconds: now } : line,
      ),
    );
  }, [activeIdx, currentTime]);

  const handleNextLine = useCallback(() => {
    if (lines.length === 0) return;
    if (activeIdx >= lines.length - 1) return;

    const now = audioRef.current ? audioRef.current.currentTime : currentTime;
    const nextIdx = activeIdx + 1;

    setLines((prev) =>
      prev.map((line, idx) => {
        // Ensure the current line wasn't left unstamped if user jumped around
        if (idx === activeIdx && line.timeSeconds === null) {
          return { ...line, timeSeconds: Math.max(0, now - 0.01) };
        }
        if (idx === nextIdx) {
          return { ...line, timeSeconds: now };
        }
        return line;
      }),
    );
    setActiveIdx(nextIdx);
  }, [activeIdx, lines.length, currentTime]);

  const handlePrevLine = useCallback(() => {
    if (activeIdx <= 0) return;
    setActiveIdx((prev) => Math.max(0, prev - 1));
  }, [activeIdx]);

  const handleConvertToLrc = useCallback(() => {
    if (lines.length === 0) return;
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    const content = buildLrcContent(lines, metadata, true);
    completedClearedRef.current = false;
    setHasCompleted(false);
    setGeneratedLrc(content);
    setStage('converted');
    showToast('Converted to .lrc file successfully!', 'success');
  }, [lines, metadata, showToast]);

  const handleResetSync = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setCurrentTime(0);
    setLines((prev) =>
      prev.map((line, idx) => ({
        ...line,
        timeSeconds: idx === 0 ? 0 : null,
      })),
    );
    setActiveIdx(0);
    showToast('Timestamps reset. Click Play or Start to sync again.', 'info');
  }, [showToast]);

  const handleStampSpecificLine = useCallback((idx: number) => {
    const now = audioRef.current ? audioRef.current.currentTime : currentTime;
    setLines((prev) =>
      prev.map((line, i) => (i === idx ? { ...line, timeSeconds: now } : line)),
    );
    setActiveIdx(idx);
  }, [currentTime]);

  const handleNudgeLine = useCallback((idx: number, delta: number) => {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const base = line.timeSeconds ?? 0;
        return { ...line, timeSeconds: Math.max(0, +(base + delta).toFixed(2)) };
      }),
    );
  }, []);

  const handleGlobalOffset = useCallback((delta: number) => {
    setLines((prev) =>
      prev.map((line) =>
        line.timeSeconds === null
          ? line
          : { ...line, timeSeconds: Math.max(0, +(line.timeSeconds + delta).toFixed(2)) },
      ),
    );
    showToast(`Shifted stamped lines by ${delta > 0 ? '+' : ''}${delta}s`, 'info');
  }, [showToast]);

  const handleInsertLineAfter = useCallback((idx: number) => {
    const newLine: SyncLine = {
      id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: 'New lyric line',
      timeSeconds: null,
    };
    setLines((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, newLine);
      return next;
    });
    setEditingLineId(newLine.id);
    setEditLineText(newLine.text);
    setEditLineTs('');
  }, []);

  const handleDeleteLine = useCallback((idx: number) => {
    setLines((prev) => {
      if (prev.length <= 1) {
        showToast('Cannot delete the only remaining line.', 'error');
        return prev;
      }
      const next = prev.filter((_, i) => i !== idx);
      setActiveIdx((curr) => Math.min(curr, next.length - 1));
      return next;
    });
  }, [showToast]);

  const startEditLine = (line: SyncLine) => {
    setEditingLineId(line.id);
    setEditLineText(line.text);
    setEditLineTs(line.timeSeconds !== null ? formatClockMs(line.timeSeconds) : '');
  };

  const commitEditLine = (lineId: string) => {
    let resolvedTime: number | null = null;
    if (editLineTs.trim()) {
      const parsed = parseLrcTimestamp(editLineTs);
      if (parsed === null) {
        showToast('Invalid timestamp format. Use MM:SS.xx (e.g. 01:15.40)', 'error');
        return;
      }
      resolvedTime = parsed;
    }
    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId
          ? { ...l, text: editLineText, timeSeconds: resolvedTime }
          : l,
      ),
    );
    setEditingLineId(null);
  };

  // Keyboard shortcuts during syncing
  useEffect(() => {
    if (stage !== 'syncing') return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (spacebarNextLine) {
          if (activeIdx < lines.length - 1) {
            handleNextLine();
          }
        } else {
          togglePlay();
        }
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        if (activeIdx < lines.length - 1) {
          handleNextLine();
        }
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        handlePrevLine();
        return;
      }

      if (e.key === 'r' || e.key === 'R' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        stampCurrentLine();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    stage,
    spacebarNextLine,
    activeIdx,
    lines.length,
    handleNextLine,
    handlePrevLine,
    stampCurrentLine,
    togglePlay,
  ]);

  // Karaoke preview lines parsed from generatedLrc for the converted stage
  // Preserves multi-line continuation lines belonging to a timestamped lyric block
  const convertedPreviewLines: LrcLine[] = useMemo(() => {
    if (stage !== 'converted') return [];
    const out: LrcLine[] = [];
    const raw = generatedLrc.split('\n');
    const tsRe = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;
    const metaRe = /^\[[a-zA-Z]{2,10}:.*\]$/;
    let lastGroupStartIdx = -1;

    raw.forEach((line, idx) => {
      const matches = [...line.matchAll(tsRe)];
      if (!matches.length) {
        const trimmed = line.trim();
        if (lastGroupStartIdx >= 0 && trimmed && !metaRe.test(trimmed)) {
          for (let i = lastGroupStartIdx; i < out.length; i++) {
            out[i].text = out[i].text ? `${out[i].text}\n${line}` : line;
          }
        }
        return;
      }

      lastGroupStartIdx = out.length;
      const text = line.replace(tsRe, '').trim();
      for (const m of matches) {
        const mm = parseInt(m[1], 10);
        const ss = parseInt(m[2], 10);
        const frac = m[3] ? parseFloat(`0.${m[3]}`) : 0;
        out.push({
          time_seconds: mm * 60 + ss + frac,
          text,
          original_timestamp: m[0],
          line_index: idx,
          is_valid: true,
          warnings: [],
        });
      }
    });
    return out.sort((a, b) => a.time_seconds - b.time_seconds);
  }, [generatedLrc, stage]);

  const previewActiveIdx = useMemo(
    () => getActiveLineIndex(convertedPreviewLines, currentTime),
    [convertedPreviewLines, currentTime],
  );
  const previewVisible = useMemo(
    () => getVisibleLines(convertedPreviewLines, previewActiveIdx, 3),
    [convertedPreviewLines, previewActiveIdx],
  );

  const handleClearDraftAndStartNew = useCallback(async () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    completedClearedRef.current = true;
    pendingSeekRef.current = null;
    await clearLrcSyncDraft();
    setAudioObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setAudioFile(null);
    setDuration(0);
    setCurrentTime(0);
    setIsPlaying(false);
    setRawLyrics('');
    setLines([]);
    setActiveIdx(0);
    setGeneratedLrc('');
    setMetadata({ title: '', artist: '', album: '', by: '' });
    setTitleManuallyEdited(false);
    setArtistManuallyEdited(false);
    setHasCompleted(false);
    setStage('setup');
    showToast('Cleared session. Ready for a new song!', 'info');
  }, [showToast]);

  const handleDownloadLrc = () => {
    const baseName = metadata.title.trim() || audioFile?.name || 'lyrics';
    downloadLrcFile(generatedLrc, baseName);
    completedClearedRef.current = true;
    setHasCompleted(true);
    clearLrcSyncDraft();
    showToast('Downloaded .lrc file! Saved draft cleared.', 'success');
  };

  const handleCopyLrc = async () => {
    try {
      await navigator.clipboard.writeText(generatedLrc);
      setCopied(true);
      showToast('LRC text copied to clipboard!', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Could not access clipboard.', 'error');
    }
  };

  const handleSendToVideoStudio = async () => {
    if (!audioFile) return;
    if (!audioFile.name.toLowerCase().endsWith('.mp3')) {
      showToast('LRC + Audio Video Studio requires an .mp3 file. Download your .lrc and convert audio to MP3 first.', 'info');
      return;
    }
    setSendingToStudio(true);
    try {
      const { project_id } = await createProject();
      const baseName = (metadata.title.trim() || audioFile.name.replace(/\.[^/.]+$/, '')) + '.lrc';
      const lrcBlob = new Blob([generatedLrc], { type: 'text/plain;charset=utf-8' });
      const lrcFile = new File([lrcBlob], baseName, { type: 'text/plain' });
      const project = await uploadFiles(project_id, audioFile, lrcFile);
      showToast('Project created in LRC Video Studio!', 'success');
      onOpenInStudio(project);
    } catch {
      showToast('Failed to send to Video Studio. Make sure backend server is running.', 'error');
    }
    setSendingToStudio(false);
  };

  const isLastLine = lines.length > 0 && activeIdx === lines.length - 1;
  const stampedCount = lines.filter((l) => l.timeSeconds !== null).length;
  const canStart = parsedPreviewCount > 0 && !!audioObjectUrl;

  return (
    <div
      style={{
        maxWidth: stage === 'syncing' ? 'none' : 1120,
        width: '100%',
        margin: '0 auto',
        padding: stage === 'syncing' ? '14px 20px 24px' : '28px 24px 64px',
      }}
      className="fade-in"
    >
      {/* Hidden persistent audio element for real-time playback across all stages */}
      {audioObjectUrl && (
        <audio
          ref={audioRef}
          src={audioObjectUrl}
          preload="auto"
          onLoadedMetadata={(e) => {
            const dur = e.currentTarget.duration || 0;
            setDuration(dur);
            if (pendingSeekRef.current !== null) {
              const target = Math.max(0, Math.min(dur || pendingSeekRef.current, pendingSeekRef.current));
              e.currentTarget.currentTime = target;
              setCurrentTime(target);
              pendingSeekRef.current = null;
            }
          }}
          onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
        />
      )}

      {/* Top Header */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 16, flexWrap: 'wrap', marginBottom: 24,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button
            className="btn-secondary"
            style={{ padding: '7px 14px', fontSize: 13 }}
            onClick={() => {
              if (stage === 'syncing') {
                if (audioRef.current) audioRef.current.pause();
                setStage('setup');
              } else if (stage === 'converted') {
                completedClearedRef.current = false;
                setHasCompleted(false);
                setStage('syncing');
              } else {
                onBackHome();
              }
            }}
          >
            <ArrowLeft size={14} /> {stage === 'setup' ? 'Home' : stage === 'syncing' ? 'Edit Lyrics' : 'Back to Sync'}
          </button>
          <div>
            <h1 style={{ fontSize: 22, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="gradient-text">LRC Generator</span>
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              Real-time lyric synchronization · Unlimited lines &amp; songs
            </p>
          </div>
        </div>

        {/* Stage Stepper + Clear Draft */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, flexWrap: 'wrap' }}>
          {(rawLyrics.trim() || audioFile || lines.length > 0) && (
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '5px 12px', fontSize: 12 }}
              onClick={handleClearDraftAndStartNew}
              title="Clear saved song and start fresh"
            >
              <Trash2 size={12} /> New Song
            </button>
          )}
          {[
            { id: 'setup', label: '1. Lyrics & Audio' },
            { id: 'syncing', label: '2. Real-Time Sync' },
            { id: 'converted', label: '3. Download .LRC' },
          ].map((step, i) => {
            const active = stage === step.id;
            return (
              <React.Fragment key={step.id}>
                {i > 0 && <span style={{ color: 'var(--text-muted)' }}>›</span>}
                <span style={{
                  padding: '5px 12px',
                  borderRadius: 999,
                  fontWeight: active ? 600 : 500,
                  background: active ? 'rgba(6, 182, 212, 0.16)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${active ? 'rgba(6, 182, 212, 0.45)' : 'var(--border)'}`,
                  color: active ? '#67e8f9' : 'var(--text-secondary)',
                }}>
                  {step.label}
                </span>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* STAGE 1: SETUP (Paste Lyrics + Upload Audio + Options)           */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {stage === 'setup' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 22, alignItems: 'start' }}>
          {/* Left: Lyrics Input */}
          <div className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileText size={18} color="#22d3ee" />
                <h2 style={{ fontSize: 16, margin: 0 }}>Paste Song Lyrics</h2>
                <span className="badge badge-blue">{parsedPreviewCount} lines</span>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  ref={txtInputRef}
                  type="file"
                  accept=".txt,.lrc,text/plain"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportTextFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={() => txtInputRef.current?.click()}
                >
                  <Upload size={13} /> Load .TXT
                </button>
                {rawLyrics && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    onClick={() => updateRawLyrics('')}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <textarea
              className="input"
              value={rawLyrics}
              onChange={(e) => updateRawLyrics(e.target.value)}
              placeholder={
                'Paste your full song lyrics here (one line per lyric, unlimited lines)...\n\n' +
                'Supports Tamil (தமிழ்), Sanskrit, Hindi, English & all Unicode.\n' +
                'Example:\n' +
                'Line 1 of the song...\n' +
                'Line 2 of the song...\n' +
                'Line 3 of the song...'
              }
              rows={15}
              style={{
                resize: 'vertical',
                minHeight: 310,
                lineHeight: 1.65,
                fontSize: 14,
                fontFamily: 'inherit',
              }}
            />

            {/* Options bar */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              flexWrap: 'wrap', gap: 12, paddingTop: 4,
            }}>
              <label style={{
                display: 'flex', alignItems: 'center', gap: 8,
                fontSize: 13, color: 'var(--text-secondary)', cursor: 'pointer',
              }}>
                <input
                  type="checkbox"
                  checked={!keepBlankLines}
                  onChange={(e) => setKeepBlankLines(!e.target.checked)}
                />
                Ignore empty blank lines
              </label>

              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={() => setShowMetadata((v) => !v)}
              >
                {showMetadata ? 'Hide Song Tags (ID3)' : '+ Song Tags (Title / Artist / Album)'}
              </button>
            </div>

            {/* Optional Metadata Tags */}
            {showMetadata && (
              <div style={{
                display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10,
                padding: 14, borderRadius: 14,
                background: 'rgba(255,255,255,0.035)',
                border: '1px solid var(--border)',
              }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}>
                    Title [ti:] <span style={{ color: 'var(--text-muted)' }}>(1st lyric line)</span>
                  </label>
                  <input
                    className="input"
                    value={metadata.title}
                    onChange={(e) => {
                      setTitleManuallyEdited(true);
                      setMetadata({ ...metadata, title: e.target.value });
                    }}
                    placeholder="Auto-filled from 1st lyric line"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}>
                    Artist [ar:] <span style={{ color: 'var(--text-muted)' }}>(audio source)</span>
                  </label>
                  <input
                    className="input"
                    value={metadata.artist}
                    onChange={(e) => {
                      setArtistManuallyEdited(true);
                      setMetadata({ ...metadata, artist: e.target.value });
                    }}
                    placeholder="Auto-filled from audio file"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}>
                    Album [al:]
                  </label>
                  <input
                    className="input"
                    value={metadata.album}
                    onChange={(e) => setMetadata({ ...metadata, album: e.target.value })}
                    placeholder="Album name"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}>
                    Synced By [by:]
                  </label>
                  <input
                    className="input"
                    value={metadata.by}
                    onChange={(e) => setMetadata({ ...metadata, by: e.target.value })}
                    placeholder="Your name"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Right: Audio Upload & Start */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="glass-card" style={{ padding: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <Music size={18} color="var(--accent-purple-light)" />
                <h2 style={{ fontSize: 16, margin: 0 }}>Upload Song Audio</h2>
              </div>

              <input
                ref={audioInputRef}
                type="file"
                accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,audio/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleSelectAudio(f);
                  e.target.value = '';
                }}
              />

              <div
                className={`upload-zone ${audioDragOver ? 'drag-over' : ''} ${audioFile ? 'has-file' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setAudioDragOver(true); }}
                onDragLeave={() => setAudioDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setAudioDragOver(false);
                  const f = e.dataTransfer.files[0];
                  if (f) handleSelectAudio(f);
                }}
                onClick={() => !audioFile && audioInputRef.current?.click()}
                style={{ padding: '28px 18px', cursor: audioFile ? 'default' : 'pointer' }}
              >
                {audioFile ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                    <CheckCircle size={36} color="var(--success)" />
                    <div style={{ maxWidth: '100%' }}>
                      <p style={{
                        margin: 0, fontWeight: 600, fontSize: 14, color: 'var(--text-primary)',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 320,
                      }}>
                        {audioFile.name}
                      </p>
                      <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
                        {formatBytes(audioFile.size)}
                        {duration > 0 ? ` · Duration ${formatClockMs(duration)}` : ''}
                      </p>
                    </div>

                    {/* Quick listen test */}
                    <div style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                      marginTop: 4, padding: '8px 12px', borderRadius: 10,
                      background: 'rgba(255,255,255,0.04)',
                    }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '6px 10px' }}
                        onClick={(e) => { e.stopPropagation(); togglePlay(); }}
                      >
                        {isPlaying ? <Pause size={14} /> : <Play size={14} />}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={duration || 1}
                        step={0.05}
                        value={currentTime}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => seekTo(parseFloat(e.target.value))}
                      />
                      <span style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--text-secondary)', minWidth: 52 }}>
                        {formatClockMs(currentTime)}
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={(e) => { e.stopPropagation(); audioInputRef.current?.click(); }}
                      >
                        Replace Audio
                      </button>
                      <button
                        type="button"
                        className="btn-danger"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={(e) => { e.stopPropagation(); handleRemoveAudio(); }}
                      >
                        <X size={12} /> Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                    <div style={{
                      width: 52, height: 52, borderRadius: '50%',
                      background: 'rgba(139, 92, 246, 0.12)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <FileAudio size={24} color="var(--accent-purple-light)" />
                    </div>
                    <div>
                      <p style={{ margin: 0, fontWeight: 600, fontSize: 15 }}>Drop your song audio here</p>
                      <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                        or <span style={{ color: 'var(--accent-purple-light)' }}>browse files</span>
                      </p>
                      <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--text-muted)' }}>
                        MP3, WAV, M4A, OGG, FLAC · Any size, any duration
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* How it works + Start button */}
            <div className="glass-card" style={{ padding: 20 }}>
              <h3 style={{ fontSize: 14, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={15} color="#22d3ee" /> How Real-Time Sync Works
              </h3>
              <ol style={{
                margin: '0 0 18px', paddingLeft: 18,
                fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7,
              }}>
                <li>Paste your lyrics (no line limit) &amp; upload the song audio.</li>
                <li>Click <strong style={{ color: 'var(--text-primary)' }}>Start</strong> — song &amp; lyrics begin together.</li>
                <li>Click <strong style={{ color: 'var(--text-primary)' }}>Next Line</strong> as each lyric is sung.</li>
                <li>On the last line, the button turns into <strong style={{ color: '#6ee7b7' }}>Convert as .lrc file</strong>.</li>
                <li>Download your synced <code style={{ color: '#a5f3fc' }}>.lrc</code> file immediately!</li>
              </ol>

              <button
                type="button"
                className="btn-primary"
                disabled={!canStart}
                onClick={handleStartSync}
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  padding: '14px 24px',
                  fontSize: 16,
                  background: canStart
                    ? 'linear-gradient(135deg, #06b6d4, #3b82f6)'
                    : undefined,
                }}
              >
                <Play size={18} /> Start Song &amp; Lyrics
              </button>

              {!canStart && (
                <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                  {!parsedPreviewCount && !audioFile
                    ? 'Paste lyrics and upload an audio file to start.'
                    : !parsedPreviewCount
                      ? 'Paste at least 1 lyric line to continue.'
                      : 'Upload the song audio file to continue.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* STAGE 2: REAL-TIME SYNC WORKSPACE (Full-Screen Lyrics + Right Controls) */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {stage === 'syncing' && (
        <div className="lrc-sync-layout">
          {/* LEFT: Full-Screen Lyrics Timeline (Active Line Centered) */}
          <div
            className="glass-card"
            style={{
              padding: '16px 18px',
              display: 'flex',
              flexDirection: 'column',
              height: 'calc(100vh - 154px)',
              minHeight: 480,
            }}
          >
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              flexWrap: 'wrap', gap: 10, marginBottom: 12, flexShrink: 0,
            }}>
              <div>
                <h2 style={{ fontSize: 16, margin: 0 }}>Lyrics Timeline ({lines.length} lines)</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
                  Active line stays centered · Click any line to select, edit multi-line text, or stamp timestamp
                </p>
              </div>
              <span className="badge badge-purple">
                Line {activeIdx + 1} / {lines.length}
              </span>
            </div>

            <div style={{
              flex: 1,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              paddingRight: 6,
            }}>
              {/* Top spacer so Line 1 can scroll to vertical center */}
              <div style={{ minHeight: '28vh', flexShrink: 0 }} />

              {lines.map((line, idx) => {
                const isActive = idx === activeIdx;
                const isEditing = editingLineId === line.id;
                const isStamped = line.timeSeconds !== null;

                return (
                  <div
                    key={line.id}
                    ref={isActive ? activeRowRef : null}
                    onClick={() => {
                      if (!isEditing) setActiveIdx(idx);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: isActive ? '14px 16px' : '10px 12px',
                      borderRadius: 14,
                      cursor: 'pointer',
                      background: isActive
                        ? 'linear-gradient(135deg, rgba(6, 182, 212, 0.2), rgba(139, 92, 246, 0.16))'
                        : isStamped
                          ? 'rgba(16, 185, 129, 0.05)'
                          : 'rgba(255, 255, 255, 0.025)',
                      border: `1px solid ${
                        isActive
                          ? 'rgba(34, 211, 238, 0.65)'
                          : isStamped
                            ? 'rgba(16, 185, 129, 0.2)'
                            : 'var(--border)'
                      }`,
                      boxShadow: isActive ? '0 8px 28px rgba(6, 182, 212, 0.18)' : 'none',
                      transition: 'background 0.15s, border-color 0.15s, padding 0.15s',
                    }}
                  >
                    <span style={{
                      width: 34, fontSize: 11, fontWeight: 700, paddingTop: 4,
                      color: isActive ? '#67e8f9' : 'var(--text-muted)',
                      textAlign: 'right', flexShrink: 0,
                    }}>
                      {idx + 1}
                    </span>

                    {isEditing ? (
                      <div
                        style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                          <input
                            className="input"
                            style={{ width: 108, fontFamily: 'monospace', fontSize: 12, padding: '6px 9px', flexShrink: 0 }}
                            value={editLineTs}
                            onChange={(e) => setEditLineTs(e.target.value)}
                            placeholder="00:00.00"
                          />
                          <textarea
                            className="input"
                            style={{
                              flex: 1,
                              fontSize: 14,
                              lineHeight: 1.55,
                              padding: '7px 10px',
                              resize: 'vertical',
                              minHeight: 68,
                            }}
                            rows={Math.max(2, Math.min(10, editLineText.split('\n').length + 1))}
                            value={editLineText}
                            onChange={(e) => setEditLineText(e.target.value)}
                            onKeyDown={(e) => {
                              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                e.preventDefault();
                                commitEditLine(line.id);
                              }
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingLineId(null);
                              }
                            }}
                            autoFocus
                          />
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ padding: '7px 12px', fontSize: 12 }}
                            onClick={() => commitEditLine(line.id)}
                            title="Save changes (Ctrl+Enter)"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '7px 12px', fontSize: 12 }}
                            onClick={() => setEditingLineId(null)}
                            title="Cancel (Esc)"
                          >
                            <X size={14} />
                          </button>
                        </div>
                        <span style={{ fontSize: 11, color: 'var(--text-secondary)', paddingLeft: 116 }}>
                          Press <code>Enter</code> to break into next sub-line inside this same line · <code>Ctrl+Enter</code> or <code>✓</code> to save
                        </span>
                      </div>
                    ) : (
                      <>
                        <span
                          onClick={(e) => { e.stopPropagation(); startEditLine(line); }}
                          title="Click to edit timestamp"
                          style={{
                            fontFamily: 'monospace',
                            fontSize: 12,
                            fontWeight: 600,
                            minWidth: 84,
                            padding: '3px 8px',
                            borderRadius: 6,
                            textAlign: 'center',
                            background: isStamped ? 'rgba(139, 92, 246, 0.16)' : 'rgba(255,255,255,0.04)',
                            color: isStamped ? 'var(--accent-purple-light)' : 'var(--text-muted)',
                            flexShrink: 0,
                          }}
                        >
                          {line.timeSeconds !== null ? secondsToLrcTimestamp(line.timeSeconds) : '[--:--.--]'}
                        </span>

                        <span style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: isActive ? 16 : 14,
                          lineHeight: 1.55,
                          fontWeight: isActive ? 700 : 400,
                          color: line.text ? (isActive ? '#fff' : 'var(--text-primary)') : 'var(--text-muted)',
                          whiteSpace: 'pre-wrap',
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                        }}>
                          {line.text || '(instrumental break)'}
                        </span>

                        {/* Row quick controls */}
                        <div
                          style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isStamped && (
                            <>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: '3px 6px', fontSize: 11 }}
                                onClick={() => handleNudgeLine(idx, -0.1)}
                                title="Shift -0.1s"
                              >
                                -0.1
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ padding: '3px 6px', fontSize: 11 }}
                                onClick={() => handleNudgeLine(idx, 0.1)}
                                title="Shift +0.1s"
                              >
                                +0.1
                              </button>
                              <button
                                type="button"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', padding: 4 }}
                                onClick={() => {
                                  seekTo(line.timeSeconds ?? 0);
                                  if (audioRef.current?.paused) {
                                    audioRef.current.play().catch(() => {});
                                  }
                                }}
                                title="Play from this line"
                              >
                                <Play size={13} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#22d3ee', padding: 4 }}
                            onClick={() => handleStampSpecificLine(idx)}
                            title="Stamp current audio time onto this line"
                          >
                            <Clock size={13} />
                          </button>
                          <button
                            type="button"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', padding: 4 }}
                            onClick={() => startEditLine(line)}
                            title="Edit text & timestamp"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', padding: 4 }}
                            onClick={() => handleInsertLineAfter(idx)}
                            title="Insert line below"
                          >
                            <Plus size={13} />
                          </button>
                          <button
                            type="button"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}
                            onClick={() => handleDeleteLine(idx)}
                            title="Delete line"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}

              {/* Bottom spacer so the last line can also sit at vertical center */}
              <div style={{ minHeight: '32vh', flexShrink: 0 }} />
            </div>
          </div>

          {/* RIGHT: All Sync Controllers Panel */}
          <aside
            className="glass-card-accent lrc-sync-sidebar"
            style={{
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            {/* Audio File Name + Size Pill */}
            {audioFile && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 14,
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}>
                <FileAudio size={18} color="#67e8f9" style={{ flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}>
                    {audioFile.name}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {formatBytes(audioFile.size)}
                    {duration > 0 ? ` · ${formatClockMs(duration)}` : ''}
                  </div>
                </div>
              </div>
            )}

            {/* Live Clock */}
            <div style={{
              fontFamily: 'monospace',
              fontSize: 22,
              fontWeight: 700,
              padding: '10px 14px',
              borderRadius: 14,
              background: 'rgba(6, 182, 212, 0.1)',
              border: '1px solid rgba(6, 182, 212, 0.28)',
              color: '#67e8f9',
              textAlign: 'center',
            }}>
              {formatClockMs(currentTime)} <span style={{ color: 'var(--text-muted)', fontSize: 15 }}>/ {formatClockMs(duration)}</span>
            </div>

            {/* Scrubber */}
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.02}
              value={currentTime}
              onChange={(e) => seekTo(parseFloat(e.target.value))}
            />

            {/* Transport Buttons */}
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: 8 }}>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '9px 12px' }}
                onClick={() => seekTo(currentTime - 5)}
                title="Rewind 5s"
              >
                <SkipBack size={15} />
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ justifyContent: 'center', padding: '9px 16px' }}
                onClick={togglePlay}
              >
                {isPlaying ? <><Pause size={15} /> Pause</> : <><Play size={15} /> Play</>}
              </button>
              <button
                type="button"
                className="btn-secondary"
                style={{ padding: '9px 12px' }}
                onClick={() => seekTo(currentTime + 5)}
                title="Forward 5s"
              >
                <SkipForward size={15} />
              </button>
            </div>

            {/* Speed & Volume */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <select
                className="input"
                value={playbackRate}
                onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                style={{ width: 82, padding: '6px 8px', fontSize: 12 }}
                title="Playback speed"
              >
                {PLAYBACK_RATES.map((r) => (
                  <option key={r} value={r}>{r}x</option>
                ))}
              </select>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
                <Volume2 size={15} color="var(--text-secondary)" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(parseFloat(e.target.value))}
                />
              </div>
            </div>

            {/* Sync Status + Primary Sync Buttons */}
            <div style={{
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="badge badge-purple">Line {activeIdx + 1} / {lines.length}</span>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {stampedCount} of {lines.length} timed
                </span>
              </div>

              {!isLastLine ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleNextLine}
                  style={{
                    width: '100%',
                    justifyContent: 'center',
                    padding: '14px 20px',
                    fontSize: 16,
                    background: 'linear-gradient(135deg, #06b6d4, #3b82f6)',
                    boxShadow: '0 8px 24px rgba(6, 182, 212, 0.3)',
                  }}
                >
                  Next Line <ArrowRight size={18} />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleConvertToLrc}
                  style={{
                    width: '100%',
                    justifyContent: 'center',
                    padding: '14px 20px',
                    fontSize: 16,
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    boxShadow: '0 8px 24px rgba(16, 185, 129, 0.35)',
                  }}
                >
                  <Check size={18} /> Convert as .lrc file
                </button>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={activeIdx <= 0}
                  onClick={handlePrevLine}
                  style={{ justifyContent: 'center', padding: '9px 10px', fontSize: 13 }}
                  title="Go back to previous line (Up Arrow)"
                >
                  <ArrowLeft size={14} /> Prev Line
                </button>

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={stampCurrentLine}
                  style={{ justifyContent: 'center', padding: '9px 10px', fontSize: 13 }}
                  title="Update current line timestamp (Shortcut: R)"
                >
                  <Clock size={14} color="#22d3ee" /> Re-stamp
                </button>
              </div>
            </div>

            {/* Global Offset Shift & Reset */}
            <div style={{
              paddingTop: 12,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Shift all:</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[-0.5, -0.1, 0.1, 0.5].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '4px 8px', fontSize: 11 }}
                      onClick={() => handleGlobalOffset(delta)}
                    >
                      {delta > 0 ? `+${delta}s` : `${delta}s`}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flex: 1, justifyContent: 'center', padding: '7px 10px', fontSize: 12 }}
                  onClick={handleResetSync}
                >
                  <RotateCcw size={12} /> Reset Sync
                </button>
                {!isLastLine && stampedCount > 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ flex: 1, justifyContent: 'center', padding: '7px 10px', fontSize: 12, borderColor: 'rgba(16,185,129,0.4)', color: '#6ee7b7' }}
                    onClick={handleConvertToLrc}
                  >
                    Convert Now
                  </button>
                )}
              </div>
            </div>

            {/* Keyboard Shortcuts */}
            <div style={{
              paddingTop: 10,
              borderTop: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              fontSize: 11,
              color: 'var(--text-muted)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)' }}>
                  <Keyboard size={12} /> Shortcuts:
                </span>
                <span><code>Enter</code> / <code>↓</code> Next</span>
                <span><code>↑</code> Prev</span>
                <span><code>R</code> Re-stamp</span>
                <span><code>Space</code> {spacebarNextLine ? 'Next' : 'Play/Pause'}</span>
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: 'var(--text-secondary)', fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={spacebarNextLine}
                  onChange={(e) => setSpacebarNextLine(e.target.checked)}
                />
                Use Spacebar for Next Line
              </label>
            </div>
          </aside>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* STAGE 3: CONVERTED .LRC PREVIEW & DOWNLOAD                       */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {stage === 'converted' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 22, alignItems: 'start' }}>
          {/* Left: Real-time Karaoke Playback Verification */}
          <div className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ fontSize: 16, margin: 0 }}>Real-Time Sync Preview</h2>
              <span className="badge badge-green">Ready to Download</span>
            </div>

            {/* Karaoke preview screen */}
            <div
              className="lyric-preview-screen"
              style={{
                background: 'linear-gradient(135deg, #0f0a1e 0%, #1a1033 50%, #0a1628 100%)',
                padding: '24px 16px',
              }}
            >
              {previewVisible.map((item, idx) => (
                <div
                  key={idx}
                  className={`lyric-line ${item.isActive ? 'active' : 'inactive'}`}
                  style={{
                    color: item.isActive ? '#fde047' : '#e2e8f0',
                    fontSize: item.isActive ? 22 : 16,
                    textShadow: '0 2px 10px rgba(0,0,0,0.8)',
                  }}
                >
                  {item.line ? item.line.text || '♪' : ''}
                </div>
              ))}
              {convertedPreviewLines.length === 0 && (
                <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>No timestamped lines to preview.</p>
              )}
            </div>

            {/* Audio verification controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ padding: '8px 16px' }}
                onClick={togglePlay}
              >
                {isPlaying ? <><Pause size={15} /> Pause</> : <><Play size={15} /> Test Sync</>}
              </button>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.02}
                value={currentTime}
                onChange={(e) => seekTo(parseFloat(e.target.value))}
              />
              <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text-secondary)', minWidth: 105, textAlign: 'right' }}>
                {formatClockMs(currentTime)} / {formatClockMs(duration)}
              </span>
            </div>

            {/* Download & Export Actions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={handleDownloadLrc}
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  padding: '14px 24px',
                  fontSize: 16,
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  boxShadow: '0 8px 24px rgba(16, 185, 129, 0.35)',
                }}
              >
                <Download size={18} /> Download .lrc File
              </button>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ justifyContent: 'center' }}
                  onClick={handleCopyLrc}
                >
                  {copied ? <><Check size={15} color="var(--success)" /> Copied</> : <><Copy size={15} /> Copy .lrc Text</>}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ justifyContent: 'center' }}
                  onClick={() => {
                    completedClearedRef.current = false;
                    setHasCompleted(false);
                    setStage('syncing');
                  }}
                >
                  <Edit3 size={15} /> Adjust Timings
                </button>
              </div>

              <button
                type="button"
                className="btn-secondary"
                disabled={sendingToStudio}
                onClick={handleSendToVideoStudio}
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  borderColor: 'rgba(139, 92, 246, 0.4)',
                  color: 'var(--accent-purple-light)',
                }}
              >
                {sendingToStudio ? (
                  <><div className="spinner" style={{ width: 14, height: 14 }} /> Opening Video Studio…</>
                ) : (
                  <><Film size={15} /> Open in LRC Video Studio →</>
                )}
              </button>

              <button
                type="button"
                className="btn-secondary"
                onClick={handleClearDraftAndStartNew}
                style={{
                  width: '100%',
                  justifyContent: 'center',
                  borderColor: hasCompleted ? 'rgba(16, 185, 129, 0.45)' : undefined,
                  color: hasCompleted ? '#6ee7b7' : undefined,
                }}
              >
                <RotateCcw size={14} /> {hasCompleted ? 'Completed — Start New Song' : 'Clear & Start New Song'}
              </button>
            </div>
          </div>

          {/* Right: Generated .LRC Output Editor */}
          <div className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h2 style={{ fontSize: 16, margin: 0 }}>Generated .LRC Output</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
                  UTF-8 standard format · You can also edit lines directly before downloading
                </p>
              </div>
              <span className="badge badge-purple">{convertedPreviewLines.length} synced lines</span>
            </div>

            <textarea
              className="input"
              value={generatedLrc}
              onChange={(e) => {
                completedClearedRef.current = false;
                setHasCompleted(false);
                setGeneratedLrc(e.target.value);
              }}
              rows={20}
              style={{
                fontFamily: 'monospace',
                fontSize: 13,
                lineHeight: 1.6,
                minHeight: 420,
                resize: 'vertical',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
