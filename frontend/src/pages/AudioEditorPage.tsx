import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  AudioWaveform,
  Check,
  Download,
  FileAudio,
  Film,
  Image as ImageIcon,
  Layers,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { WaveformCanvas } from '../components/WaveformCanvas';
import { convertAudioToMp3, convertAudioToVideo } from '../services/api';
import { formatBytes } from '../utils';
import { formatClockMs } from '../utils/lrc';
import {
  audioBufferToWavBlob,
  computeWaveformPeaks,
  cutAudioBuffer,
  decodeAudioFile,
  getAudioContext,
  joinAudioBuffers,
  mixStems,
  renderEditedAudio,
  separateVocalAndMusic,
  splitFourStems,
  triggerBlobDownload,
} from '../utils/audioDsp';

interface AudioEditorPageProps {
  onBackHome: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type AudioToolTab = 'remover' | 'splitter' | 'editor';
type EditorSubTool = 'cut' | 'join' | 'video';

interface RemoverTrack {
  id: string;
  name: string;
  size: number;
  status: 'queued' | 'processing' | 'done' | 'error';
  progress: number;
  duration: number;
  musicBuf?: AudioBuffer;
  vocalBuf?: AudioBuffer;
  musicPeaks?: number[];
  vocalPeaks?: number[];
  error?: string;
}

interface SplitterData {
  name: string;
  size: number;
  duration: number;
  vocal: AudioBuffer;
  bass: AudioBuffer;
  drums: AudioBuffer;
  music: AudioBuffer;
  peaks: {
    vocal: number[];
    bass: number[];
    drums: number[];
    music: number[];
  };
}

interface JoinTrackItem {
  id: string;
  name: string;
  size: number;
  buffer: AudioBuffer;
}

const STEM_META = [
  { key: 'vocal', label: 'Vocals', color: '#c084fc', icon: Mic },
  { key: 'music', label: 'Music', color: '#22d3ee', icon: Music },
  { key: 'bass', label: 'Bass', color: '#38bdf8', icon: AudioWaveform },
  { key: 'drums', label: 'Drums', color: '#f59e0b', icon: Sparkles },
] as const;

const GRADIENTS = [
  { id: 'purple-dark', label: 'Royal Violet', css: 'linear-gradient(135deg, #230f3c, #0a0514)' },
  { id: 'midnight', label: 'Midnight Blue', css: 'linear-gradient(135deg, #0a1432, #02050f)' },
  { id: 'sunset', label: 'Crimson Dusk', css: 'linear-gradient(135deg, #3c1419, #14080f)' },
  { id: 'gold-dark', label: 'Sacred Gold', css: 'linear-gradient(135deg, #2d230a, #0c0a05)' },
];

export function AudioEditorPage({ onBackHome, showToast }: AudioEditorPageProps) {
  const [activeTab, setActiveTab] = useState<AudioToolTab>('remover');

  // ── Shared Multi-Track Web Audio Playback Engine ────────────────────────
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const gainsRef = useRef<Record<string, GainNode>>({});
  const playStartCtxTimeRef = useRef(0);
  const playOffsetRef = useRef(0);
  const playRateRef = useRef(1);
  const activeDurationRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playTime, setPlayTime] = useState(0);

  const stopPlayback = useCallback((resetOffset = false) => {
    sourcesRef.current.forEach((src) => {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    });
    sourcesRef.current = [];
    gainsRef.current = {};
    setIsPlaying(false);
    if (resetOffset) {
      playOffsetRef.current = 0;
      setPlayTime(0);
    }
  }, []);

  useEffect(() => {
    return () => stopPlayback(true);
  }, [stopPlayback]);

  // Animate playhead smoothly while playing
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    const tick = () => {
      const ctx = getAudioContext();
      const elapsed = (ctx.currentTime - playStartCtxTimeRef.current) * playRateRef.current;
      const nextPos = playOffsetRef.current + elapsed;
      if (activeDurationRef.current > 0 && nextPos >= activeDurationRef.current) {
        stopPlayback(true);
        return;
      }
      setPlayTime(nextPos);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [isPlaying, stopPlayback]);

  const startMultiTrackPlayback = useCallback(
    (
      tracks: { key: string; buffer: AudioBuffer; gain: number }[],
      offsetSec: number,
      durationSec: number,
      playbackRate = 1,
    ) => {
      stopPlayback(false);
      if (tracks.length === 0 || durationSec <= 0) return;

      const ctx = getAudioContext();
      const safeOffset = Math.max(0, Math.min(durationSec - 0.02, offsetSec));
      playOffsetRef.current = safeOffset;
      playStartCtxTimeRef.current = ctx.currentTime;
      playRateRef.current = playbackRate;
      activeDurationRef.current = durationSec;

      const newSources: AudioBufferSourceNode[] = [];
      const newGains: Record<string, GainNode> = {};

      tracks.forEach((tr) => {
        const src = ctx.createBufferSource();
        src.buffer = tr.buffer;
        src.playbackRate.value = playbackRate;
        const gainNode = ctx.createGain();
        gainNode.gain.value = tr.gain;
        src.connect(gainNode);
        gainNode.connect(ctx.destination);
        src.start(0, safeOffset);
        newSources.push(src);
        newGains[tr.key] = gainNode;
      });

      sourcesRef.current = newSources;
      gainsRef.current = newGains;
      setPlayTime(safeOffset);
      setIsPlaying(true);
    },
    [stopPlayback],
  );

  // Switch top-level tool tab safely
  const handleSwitchTab = (tab: AudioToolTab) => {
    stopPlayback(true);
    setActiveTab(tab);
  };

  // ════════════════════════════════════════════════════════════════════════
  // TAB 1: REMOVER (Multi-file Vocal + Music separation + Preview + ZIP)
  // ════════════════════════════════════════════════════════════════════════
  const [removerTracks, setRemoverTracks] = useState<RemoverTrack[]>([]);
  const [selectedRemoverId, setSelectedRemoverId] = useState<string | null>(null);
  const [removerDrag, setRemoverDrag] = useState(false);
  const [remMusicGain, setRemMusicGain] = useState(100);
  const [remVocalGain, setRemVocalGain] = useState(100);
  const [zipBusy, setZipBusy] = useState(false);
  const removerInputRef = useRef<HTMLInputElement | null>(null);

  const selectedRemoverTrack = useMemo(
    () => removerTracks.find((t) => t.id === selectedRemoverId) ?? null,
    [removerTracks, selectedRemoverId],
  );

  // Live gain updates for Remover preview
  useEffect(() => {
    if (activeTab !== 'remover' || !isPlaying) return;
    if (gainsRef.current.music) gainsRef.current.music.gain.value = remMusicGain / 100;
    if (gainsRef.current.vocal) gainsRef.current.vocal.gain.value = remVocalGain / 100;
  }, [remMusicGain, remVocalGain, activeTab, isPlaying]);

  const handleRemoverFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac|opus|webm|wma)$/i.test(f.name),
    );
    if (files.length === 0) {
      showToast('Please select valid audio files.', 'error');
      return;
    }

    const newItems: RemoverTrack[] = files.map((f) => ({
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: f.name,
      size: f.size,
      status: 'queued',
      progress: 0,
      duration: 0,
    }));

    setRemoverTracks((prev) => [...prev, ...newItems]);

    // Process each file sequentially so CPU stays responsive
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const item = newItems[i];
      setRemoverTracks((prev) =>
        prev.map((t) => (t.id === item.id ? { ...t, status: 'processing', progress: 5 } : t)),
      );
      try {
        const decoded = await decodeAudioFile(file);
        const { vocal, music } = await separateVocalAndMusic(decoded, (pct) => {
          setRemoverTracks((prev) =>
            prev.map((t) => (t.id === item.id ? { ...t, progress: pct } : t)),
          );
        });
        const musicPeaks = computeWaveformPeaks(music, 140);
        const vocalPeaks = computeWaveformPeaks(vocal, 140);

        setRemoverTracks((prev) =>
          prev.map((t) =>
            t.id === item.id
              ? {
                  ...t,
                  status: 'done',
                  progress: 100,
                  duration: decoded.duration,
                  musicBuf: music,
                  vocalBuf: vocal,
                  musicPeaks,
                  vocalPeaks,
                }
              : t,
          ),
        );
        setSelectedRemoverId((curr) => curr ?? item.id);
      } catch {
        setRemoverTracks((prev) =>
          prev.map((t) =>
            t.id === item.id
              ? { ...t, status: 'error', error: 'Failed to decode or separate this file.' }
              : t,
          ),
        );
      }
    }
  };

  const toggleRemoverPlay = (seekSec?: number) => {
    if (!selectedRemoverTrack?.musicBuf || !selectedRemoverTrack?.vocalBuf) return;
    if (isPlaying && seekSec === undefined) {
      stopPlayback(false);
      return;
    }
    const target = seekSec !== undefined ? seekSec : playTime;
    startMultiTrackPlayback(
      [
        { key: 'music', buffer: selectedRemoverTrack.musicBuf, gain: remMusicGain / 100 },
        { key: 'vocal', buffer: selectedRemoverTrack.vocalBuf, gain: remVocalGain / 100 },
      ],
      target,
      selectedRemoverTrack.duration,
    );
  };

  const handleDownloadRemoverStem = (track: RemoverTrack, kind: 'music' | 'vocal') => {
    const buf = kind === 'music' ? track.musicBuf : track.vocalBuf;
    if (!buf) return;
    const base = track.name.replace(/\.[^/.]+$/, '');
    const blob = audioBufferToWavBlob(buf);
    triggerBlobDownload(blob, `${base}_${kind}.wav`);
    showToast(`Downloaded ${base}_${kind}.wav`, 'success');
  };

  const handleDownloadAllRemoverZip = async () => {
    const doneTracks = removerTracks.filter((t) => t.status === 'done' && t.musicBuf && t.vocalBuf);
    if (doneTracks.length === 0) return;
    setZipBusy(true);
    try {
      const zip = new JSZip();
      for (const tr of doneTracks) {
        const base = tr.name.replace(/\.[^/.]+$/, '');
        if (tr.musicBuf) zip.file(`${base}_music.wav`, audioBufferToWavBlob(tr.musicBuf));
        if (tr.vocalBuf) zip.file(`${base}_vocals.wav`, audioBufferToWavBlob(tr.vocalBuf));
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      triggerBlobDownload(zipBlob, 'phynex_vocal_remover_stems.zip');
      showToast(`Saved ${doneTracks.length} separated songs into ZIP!`, 'success');
    } catch {
      showToast('Failed to generate ZIP file.', 'error');
    }
    setZipBusy(false);
  };

  // ════════════════════════════════════════════════════════════════════════
  // TAB 2: SPLITTER (Single file -> Vocal, Bass, Drums, Music + Custom Mix)
  // ════════════════════════════════════════════════════════════════════════
  const [splitterData, setSplitterData] = useState<SplitterData | null>(null);
  const [splitterLoading, setSplitterLoading] = useState(false);
  const [splitterProgress, setSplitterProgress] = useState(0);
  const [splitterDrag, setSplitterDrag] = useState(false);
  const [stemGains, setStemGains] = useState<Record<string, number>>({
    vocal: 100,
    music: 100,
    bass: 100,
    drums: 100,
  });
  const [stemMuted, setStemMuted] = useState<Record<string, boolean>>({
    vocal: false,
    music: false,
    bass: false,
    drums: false,
  });
  const splitterInputRef = useRef<HTMLInputElement | null>(null);

  // Live gain updates for Splitter mixer
  useEffect(() => {
    if (activeTab !== 'splitter' || !isPlaying) return;
    STEM_META.forEach(({ key }) => {
      const node = gainsRef.current[key];
      if (node) {
        node.gain.value = stemMuted[key] ? 0 : (stemGains[key] ?? 100) / 100;
      }
    });
  }, [stemGains, stemMuted, activeTab, isPlaying]);

  const handleSplitterFile = async (file: File) => {
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|aac|ogg|flac|opus|webm|wma)$/i.test(file.name)) {
      showToast('Please upload a valid audio file.', 'error');
      return;
    }
    stopPlayback(true);
    setSplitterLoading(true);
    setSplitterProgress(5);
    try {
      const decoded = await decodeAudioFile(file);
      const stems = await splitFourStems(decoded, setSplitterProgress);
      setSplitterData({
        name: file.name,
        size: file.size,
        duration: decoded.duration,
        ...stems,
        peaks: {
          vocal: computeWaveformPeaks(stems.vocal, 140),
          music: computeWaveformPeaks(stems.music, 140),
          bass: computeWaveformPeaks(stems.bass, 140),
          drums: computeWaveformPeaks(stems.drums, 140),
        },
      });
      setStemGains({ vocal: 100, music: 100, bass: 100, drums: 100 });
      setStemMuted({ vocal: false, music: false, bass: false, drums: false });
      showToast('Audio split into Vocals, Music, Bass & Drums!', 'success');
    } catch {
      showToast('Failed to split audio file.', 'error');
    }
    setSplitterLoading(false);
  };

  const toggleSplitterPlay = (seekSec?: number) => {
    if (!splitterData) return;
    if (isPlaying && seekSec === undefined) {
      stopPlayback(false);
      return;
    }
    const target = seekSec !== undefined ? seekSec : playTime;
    startMultiTrackPlayback(
      STEM_META.map(({ key }) => ({
        key,
        buffer: splitterData[key],
        gain: stemMuted[key] ? 0 : (stemGains[key] ?? 100) / 100,
      })),
      target,
      splitterData.duration,
    );
  };

  const handleSoloStem = (targetKey: string) => {
    const othersMuted = STEM_META.every(({ key }) => key === targetKey || stemMuted[key]);
    if (othersMuted && !stemMuted[targetKey]) {
      setStemMuted({ vocal: false, music: false, bass: false, drums: false });
    } else {
      setStemMuted({
        vocal: targetKey !== 'vocal',
        music: targetKey !== 'music',
        bass: targetKey !== 'bass',
        drums: targetKey !== 'drums',
      });
    }
  };

  const handleDownloadCustomMix = () => {
    if (!splitterData) return;
    const mixed = mixStems(
      STEM_META.map(({ key }) => ({
        buffer: splitterData[key],
        gain: stemMuted[key] ? 0 : (stemGains[key] ?? 100) / 100,
      })),
    );
    const base = splitterData.name.replace(/\.[^/.]+$/, '');
    triggerBlobDownload(audioBufferToWavBlob(mixed), `${base}_custom_mix.wav`);
    showToast('Downloaded custom mixed audio!', 'success');
  };

  // ════════════════════════════════════════════════════════════════════════
  // TAB 3: EDITOR (Cut · Join · 200% Volume · Fades · Audio → Video)
  // ════════════════════════════════════════════════════════════════════════
  const [editorSub, setEditorSub] = useState<EditorSubTool>('cut');

  // Cut & Enhance state
  const [editOriginalBuf, setEditOriginalBuf] = useState<AudioBuffer | null>(null);
  const [editBuf, setEditBuf] = useState<AudioBuffer | null>(null);
  const [editFileName, setEditFileName] = useState('');
  const [editFileSize, setEditFileSize] = useState(0);
  const [editPeaks, setEditPeaks] = useState<number[]>([]);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [gainPct, setGainPct] = useState(100);
  const [fadeInSec, setFadeInSec] = useState(0);
  const [fadeOutSec, setFadeOutSec] = useState(0);
  const [editSpeed, setEditSpeed] = useState(1);
  const [bassBoostDb, setBassBoostDb] = useState(0);
  const [softLimiter, setSoftLimiter] = useState(true);
  const [exportBusy, setExportBusy] = useState(false);
  const editInputRef = useRef<HTMLInputElement | null>(null);

  // Joiner state
  const [joinTracks, setJoinTracks] = useState<JoinTrackItem[]>([]);
  const [crossfadeSec, setCrossfadeSec] = useState(0);
  const [joinedBuf, setJoinedBuf] = useState<AudioBuffer | null>(null);
  const [joinedPeaks, setJoinedPeaks] = useState<number[]>([]);
  const [joinBusy, setJoinBusy] = useState(false);
  const joinInputRef = useRef<HTMLInputElement | null>(null);

  // Audio -> Video state
  const [videoAudioFile, setVideoAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [videoTitle, setVideoTitle] = useState('');
  const [videoSubtitle, setVideoSubtitle] = useState('');
  const [videoBgGradient, setVideoBgGradient] = useState('purple-dark');
  const [videoBgColor, setVideoBgColor] = useState('#0b1022');
  const [videoTextColor, setVideoTextColor] = useState('#ffffff');
  const [videoRes, setVideoRes] = useState<'1080p' | '720p'>('1080p');
  const [videoConverting, setVideoConverting] = useState(false);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState<string | null>(null);
  const videoAudioInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  useEffect(() => {
    return () => {
      if (renderedVideoUrl) URL.revokeObjectURL(renderedVideoUrl);
    };
  }, [renderedVideoUrl]);

  // Live volume gain update in Cut & Enhance preview
  useEffect(() => {
    if (activeTab !== 'editor' || editorSub !== 'cut' || !isPlaying) return;
    if (gainsRef.current.editor) {
      gainsRef.current.editor.gain.value = gainPct / 100;
    }
  }, [gainPct, activeTab, editorSub, isPlaying]);

  const handleLoadEditorAudio = async (file: File) => {
    stopPlayback(true);
    try {
      const buf = await decodeAudioFile(file);
      setEditOriginalBuf(buf);
      setEditBuf(buf);
      setEditFileName(file.name);
      setEditFileSize(file.size);
      setEditPeaks(computeWaveformPeaks(buf, 180));
      setTrimStart(0);
      setTrimEnd(Number(buf.duration.toFixed(2)));
      setGainPct(100);
      setFadeInSec(0);
      setFadeOutSec(0);
      setEditSpeed(1);
      setBassBoostDb(0);
      showToast(`Loaded "${file.name}"`, 'success');
    } catch {
      showToast('Could not decode audio file.', 'error');
    }
  };

  const toggleEditorPreview = (seekSec?: number) => {
    if (!editBuf) return;
    if (isPlaying && seekSec === undefined) {
      stopPlayback(false);
      return;
    }
    const target = seekSec !== undefined ? seekSec : playTime;
    startMultiTrackPlayback(
      [{ key: 'editor', buffer: editBuf, gain: gainPct / 100 }],
      target,
      editBuf.duration,
      editSpeed,
    );
  };

  const handleApplyCut = (removeMiddle: boolean) => {
    if (!editBuf) return;
    if (trimEnd - trimStart < 0.1) {
      showToast('Selection must be at least 0.1s.', 'error');
      return;
    }
    stopPlayback(true);
    const next = cutAudioBuffer(editBuf, trimStart, trimEnd, removeMiddle);
    setEditBuf(next);
    setEditPeaks(computeWaveformPeaks(next, 180));
    setTrimStart(0);
    setTrimEnd(Number(next.duration.toFixed(2)));
    showToast(removeMiddle ? 'Removed selected segment!' : 'Trimmed to selected region!', 'success');
  };

  const handleResetEditorBuffer = () => {
    if (!editOriginalBuf) return;
    stopPlayback(true);
    setEditBuf(editOriginalBuf);
    setEditPeaks(computeWaveformPeaks(editOriginalBuf, 180));
    setTrimStart(0);
    setTrimEnd(Number(editOriginalBuf.duration.toFixed(2)));
    setGainPct(100);
    setFadeInSec(0);
    setFadeOutSec(0);
    setEditSpeed(1);
    setBassBoostDb(0);
    showToast('Reset audio back to original.', 'info');
  };

  const handleExportEditedAudio = async (format: 'wav' | 'mp3') => {
    if (!editBuf) return;
    setExportBusy(true);
    try {
      const rendered = await renderEditedAudio(editBuf, {
        gainPct,
        fadeInSec,
        fadeOutSec,
        playbackRate: editSpeed,
        bassBoostDb,
        softLimiter,
      });
      const wavBlob = audioBufferToWavBlob(rendered);
      const base = (editFileName || 'edited_audio').replace(/\.[^/.]+$/, '');
      if (format === 'wav') {
        triggerBlobDownload(wavBlob, `${base}_edited.wav`);
        showToast(`Downloaded ${base}_edited.wav`, 'success');
      } else {
        const mp3Blob = await convertAudioToMp3(wavBlob, `${base}.wav`, '192k');
        triggerBlobDownload(mp3Blob, `${base}_edited.mp3`);
        showToast(`Downloaded ${base}_edited.mp3`, 'success');
      }
    } catch {
      showToast('Export failed. Try WAV format if server is offline.', 'error');
    }
    setExportBusy(false);
  };

  // Joiner handlers
  const handleAddJoinFiles = async (filesList: FileList | File[]) => {
    const files = Array.from(filesList).filter(
      (f) => f.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac|opus|webm|wma)$/i.test(f.name),
    );
    if (!files.length) return;
    const loaded: JoinTrackItem[] = [];
    for (const f of files) {
      try {
        const buf = await decodeAudioFile(f);
        loaded.push({
          id: `join-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: f.name,
          size: f.size,
          buffer: buf,
        });
      } catch {
        showToast(`Failed to decode "${f.name}"`, 'error');
      }
    }
    setJoinTracks((prev) => [...prev, ...loaded]);
    setJoinedBuf(null);
  };

  const moveJoinTrack = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= joinTracks.length) return;
    setJoinTracks((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setJoinedBuf(null);
  };

  const handleJoinNow = async () => {
    if (joinTracks.length < 2) {
      showToast('Add at least 2 audio tracks to join.', 'error');
      return;
    }
    stopPlayback(true);
    setJoinBusy(true);
    try {
      const merged = await joinAudioBuffers(
        joinTracks.map((t) => t.buffer),
        crossfadeSec,
      );
      setJoinedBuf(merged);
      setJoinedPeaks(computeWaveformPeaks(merged, 180));
      showToast('Tracks joined! Ready to preview or download.', 'success');
    } catch {
      showToast('Failed to join tracks.', 'error');
    }
    setJoinBusy(false);
  };

  const toggleJoinPreview = (seekSec?: number) => {
    if (!joinedBuf) return;
    if (isPlaying && seekSec === undefined) {
      stopPlayback(false);
      return;
    }
    const target = seekSec !== undefined ? seekSec : playTime;
    startMultiTrackPlayback([{ key: 'joined', buffer: joinedBuf, gain: 1 }], target, joinedBuf.duration);
  };

  // Audio -> Video handler
  const handleUseEditedForVideo = async () => {
    if (!editBuf) return;
    setExportBusy(true);
    try {
      const rendered = await renderEditedAudio(editBuf, {
        gainPct,
        fadeInSec,
        fadeOutSec,
        playbackRate: editSpeed,
        bassBoostDb,
        softLimiter,
      });
      const wavBlob = audioBufferToWavBlob(rendered);
      const base = (editFileName || 'edited_audio').replace(/\.[^/.]+$/, '');
      const f = new File([wavBlob], `${base}_edited.wav`, { type: 'audio/wav' });
      setVideoAudioFile(f);
      if (!videoTitle) setVideoTitle(base);
      setEditorSub('video');
      showToast('Loaded edited audio into Video Converter!', 'success');
    } catch {
      showToast('Failed to prepare edited audio.', 'error');
    }
    setExportBusy(false);
  };

  const handleConvertAudioToVideo = async () => {
    if (!videoAudioFile) {
      showToast('Please select an audio file first.', 'error');
      return;
    }
    setVideoConverting(true);
    try {
      const mp4Blob = await convertAudioToVideo({
        audioBlob: videoAudioFile,
        audioFilename: videoAudioFile.name,
        coverFile,
        title: videoTitle,
        subtitle: videoSubtitle,
        bgColor: videoBgColor,
        bgGradient: videoBgGradient,
        textColor: videoTextColor,
        width: videoRes === '1080p' ? 1920 : 1280,
        height: videoRes === '1080p' ? 1080 : 720,
      });
      const url = URL.createObjectURL(mp4Blob);
      setRenderedVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      showToast('MP4 video created successfully!', 'success');
    } catch {
      showToast('Audio to Video failed. Check backend FFmpeg availability.', 'error');
    }
    setVideoConverting(false);
  };

  const activeGradientCss =
    GRADIENTS.find((g) => g.id === videoBgGradient)?.css || videoBgColor;

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '22px 24px 64px' }} className="fade-in">
      {/* Header + Tool Tabs */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 16, flexWrap: 'wrap', marginBottom: 22,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '7px 14px', fontSize: 13 }}
            onClick={() => {
              stopPlayback(true);
              onBackHome();
            }}
          >
            <ArrowLeft size={14} /> Home
          </button>
          <div>
            <h1 style={{ fontSize: 24, margin: 0 }}>
              <span className="gradient-text">Audio</span> Editor
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              Real-time Vocal Remover · 4-Stem Splitter · Cut, Join, 200% Boost &amp; Video Converter
            </p>
          </div>
        </div>

        {/* VocalRemover-style 3-mode selector */}
        <div className="tab-bar" style={{ minWidth: 360 }}>
          <button
            type="button"
            className={`tab-item ${activeTab === 'remover' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('remover')}
          >
            <Mic size={13} style={{ display: 'inline', marginRight: 6 }} />
            Remover
          </button>
          <button
            type="button"
            className={`tab-item ${activeTab === 'splitter' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('splitter')}
          >
            <Layers size={13} style={{ display: 'inline', marginRight: 6 }} />
            Splitter
          </button>
          <button
            type="button"
            className={`tab-item ${activeTab === 'editor' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('editor')}
          >
            <Sliders size={13} style={{ display: 'inline', marginRight: 6 }} />
            Editor
          </button>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: REMOVER (Multi-File + Dual Preview + ZIP)                 */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'remover' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <input
            ref={removerInputRef}
            type="file"
            multiple
            accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,audio/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files?.length) handleRemoverFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {/* Multi-file Upload Zone */}
          <div
            className={`upload-zone ${removerDrag ? 'drag-over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setRemoverDrag(true); }}
            onDragLeave={() => setRemoverDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setRemoverDrag(false);
              if (e.dataTransfer.files?.length) handleRemoverFiles(e.dataTransfer.files);
            }}
            onClick={() => removerInputRef.current?.click()}
            style={{ padding: removerTracks.length ? '22px 20px' : '44px 24px' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 52, height: 52, borderRadius: '50%',
                background: 'rgba(6, 182, 212, 0.14)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Upload size={24} color="#67e8f9" />
              </div>
              <div style={{ textAlign: 'center' }}>
                <p style={{ margin: 0, fontWeight: 700, fontSize: 16 }}>
                  Vocal &amp; Music Remover (Multiple Audios Supported)
                </p>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  Drop 1 or multiple audio files here, or <span style={{ color: '#67e8f9' }}>browse</span> to separate Music &amp; Vocals in real time
                </p>
              </div>
            </div>
          </div>

          {/* Dual Preview Player for Selected Track */}
          {selectedRemoverTrack?.status === 'done' && selectedRemoverTrack.musicPeaks && selectedRemoverTrack.vocalPeaks && (
            <div className="glass-card-accent" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <span className="badge badge-blue">Real-Time Dual Preview</span>
                  <h2 style={{ fontSize: 18, marginTop: 6 }}>{selectedRemoverTrack.name}</h2>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => toggleRemoverPlay()}
                  >
                    {isPlaying ? <><Pause size={16} /> Pause</> : <><Play size={16} /> Play Both</>}
                  </button>
                  <span style={{ fontFamily: 'monospace', fontSize: 13, color: '#67e8f9' }}>
                    {formatClockMs(playTime)} / {formatClockMs(selectedRemoverTrack.duration)}
                  </span>
                </div>
              </div>

              {/* Music Track Row */}
              <div style={{
                padding: 14, borderRadius: 16,
                background: 'rgba(6, 182, 212, 0.08)',
                border: '1px solid rgba(34, 211, 238, 0.25)',
                display: 'flex', flexDirection: 'column', gap: 10,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Music size={16} color="#22d3ee" />
                    <span style={{ fontWeight: 600, fontSize: 14 }}>Music (Instrumental)</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '4px 10px', fontSize: 11 }}
                      onClick={() => { setRemMusicGain(100); setRemVocalGain(0); }}
                    >
                      Solo Music
                    </button>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: 150 }}>
                      <Volume2 size={14} color="#22d3ee" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={remMusicGain}
                        onChange={(e) => setRemMusicGain(Number(e.target.value))}
                      />
                      <span style={{ fontSize: 11, fontFamily: 'monospace', minWidth: 34 }}>{remMusicGain}%</span>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '5px 12px', fontSize: 12 }}
                      onClick={() => handleDownloadRemoverStem(selectedRemoverTrack, 'music')}
                    >
                      <Download size={13} /> Download Music
                    </button>
                  </div>
                </div>
                <WaveformCanvas
                  peaks={selectedRemoverTrack.musicPeaks}
                  duration={selectedRemoverTrack.duration}
                  currentTime={playTime}
                  color="#22d3ee"
                  height={64}
                  onSeek={(t) => toggleRemoverPlay(t)}
                />
              </div>

              {/* Vocal Track Row */}
              <div style={{
                padding: 14, borderRadius: 16,
                background: 'rgba(139, 92, 246, 0.08)',
                border: '1px solid rgba(192, 132, 252, 0.25)',
                display: 'flex', flexDirection: 'column', gap: 10,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Mic size={16} color="#c084fc" />
                    <span style={{ fontWeight: 600, fontSize: 14 }}>Vocals</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '4px 10px', fontSize: 11 }}
                      onClick={() => { setRemVocalGain(100); setRemMusicGain(0); }}
                    >
                      Solo Vocals
                    </button>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: 150 }}>
                      <Volume2 size={14} color="#c084fc" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={remVocalGain}
                        onChange={(e) => setRemVocalGain(Number(e.target.value))}
                      />
                      <span style={{ fontSize: 11, fontFamily: 'monospace', minWidth: 34 }}>{remVocalGain}%</span>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '5px 12px', fontSize: 12 }}
                      onClick={() => handleDownloadRemoverStem(selectedRemoverTrack, 'vocal')}
                    >
                      <Download size={13} /> Download Vocals
                    </button>
                  </div>
                </div>
                <WaveformCanvas
                  peaks={selectedRemoverTrack.vocalPeaks}
                  duration={selectedRemoverTrack.duration}
                  currentTime={playTime}
                  color="#c084fc"
                  height={64}
                  onSeek={(t) => toggleRemoverPlay(t)}
                />
              </div>
            </div>
          )}

          {/* Uploaded Tracks List + Download All ZIP */}
          {removerTracks.length > 0 && (
            <div className="glass-card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
                <div>
                  <h2 style={{ fontSize: 16, margin: 0 }}>Separated Tracks ({removerTracks.length})</h2>
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
                    Click any completed track to preview Music &amp; Vocals side-by-side
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '8px 14px', fontSize: 12 }}
                    onClick={() => removerInputRef.current?.click()}
                  >
                    <Plus size={14} /> Add More Audios
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={zipBusy || !removerTracks.some((t) => t.status === 'done')}
                    onClick={handleDownloadAllRemoverZip}
                    style={{
                      padding: '8px 18px',
                      fontSize: 13,
                      background: 'linear-gradient(135deg, #10b981, #059669)',
                    }}
                  >
                    {zipBusy ? (
                      <><div className="spinner" style={{ width: 14, height: 14 }} /> Zipping…</>
                    ) : (
                      <><Archive size={15} /> Download All (ZIP)</>
                    )}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {removerTracks.map((tr) => {
                  const isSel = tr.id === selectedRemoverId;
                  return (
                    <div
                      key={tr.id}
                      onClick={() => {
                        if (tr.status === 'done') {
                          stopPlayback(true);
                          setSelectedRemoverId(tr.id);
                        }
                      }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
                        padding: '12px 14px', borderRadius: 14,
                        cursor: tr.status === 'done' ? 'pointer' : 'default',
                        background: isSel ? 'rgba(6, 182, 212, 0.12)' : 'rgba(255,255,255,0.03)',
                        border: `1px solid ${isSel ? 'rgba(34, 211, 238, 0.45)' : 'var(--border)'}`,
                      }}
                    >
                      <FileAudio size={18} color="#67e8f9" />
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{tr.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {formatBytes(tr.size)}
                          {tr.duration > 0 ? ` · ${formatClockMs(tr.duration)}` : ''}
                        </div>
                      </div>

                      {tr.status === 'processing' && (
                        <div style={{ width: 160 }}>
                          <div style={{ fontSize: 11, color: '#67e8f9', marginBottom: 4 }}>
                            Separating… {tr.progress}%
                          </div>
                          <div className="progress-bar-track">
                            <div className="progress-bar-fill" style={{ width: `${tr.progress}%` }} />
                          </div>
                        </div>
                      )}
                      {tr.status === 'queued' && <span className="badge badge-gray">Queued</span>}
                      {tr.status === 'error' && <span className="badge badge-red">Error</span>}

                      {tr.status === 'done' && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '6px 12px', fontSize: 12 }}
                            onClick={() => {
                              stopPlayback(true);
                              setSelectedRemoverId(tr.id);
                            }}
                          >
                            <Play size={12} /> Preview
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '6px 12px', fontSize: 12 }}
                            onClick={() => handleDownloadRemoverStem(tr, 'music')}
                          >
                            <Download size={12} /> Music
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '6px 12px', fontSize: 12 }}
                            onClick={() => handleDownloadRemoverStem(tr, 'vocal')}
                          >
                            <Download size={12} /> Vocals
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (tr.id === selectedRemoverId) stopPlayback(true);
                          setRemoverTracks((prev) => prev.filter((item) => item.id !== tr.id));
                        }}
                        title="Remove"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: SPLITTER (Single File -> Vocal, Bass, Drums, Music)       */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'splitter' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <input
            ref={splitterInputRef}
            type="file"
            accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,audio/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleSplitterFile(f);
              e.target.value = '';
            }}
          />

          {!splitterData && !splitterLoading && (
            <div
              className={`upload-zone ${splitterDrag ? 'drag-over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setSplitterDrag(true); }}
              onDragLeave={() => setSplitterDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setSplitterDrag(false);
                const f = e.dataTransfer.files[0];
                if (f) handleSplitterFile(f);
              }}
              onClick={() => splitterInputRef.current?.click()}
              style={{ padding: '52px 24px' }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <div style={{
                  width: 58, height: 58, borderRadius: '50%',
                  background: 'rgba(139, 92, 246, 0.16)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Layers size={28} color="#c4b5fd" />
                </div>
                <div>
                  <p style={{ margin: 0, fontWeight: 700, fontSize: 17 }}>
                    4-Stem Splitter (Vocals · Music · Bass · Drums)
                  </p>
                  <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                    Upload one audio file to split into 4 controllable tracks &amp; export a custom mix
                  </p>
                </div>
              </div>
            </div>
          )}

          {splitterLoading && (
            <div className="glass-card" style={{ padding: 40, textAlign: 'center' }}>
              <div className="spinner" style={{ width: 34, height: 34, margin: '0 auto 14px' }} />
              <p style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 600 }}>
                Splitting into Vocals, Music, Bass &amp; Drums… {splitterProgress}%
              </p>
              <div className="progress-bar-track" style={{ maxWidth: 420, margin: '0 auto' }}>
                <div className="progress-bar-fill" style={{ width: `${splitterProgress}%` }} />
              </div>
            </div>
          )}

          {splitterData && !splitterLoading && (
            <div className="glass-card-accent" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Mixer Top Bar */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <span className="badge badge-purple">Single File · 4-Stem Mixer</span>
                  <h2 style={{ fontSize: 18, marginTop: 6 }}>
                    {splitterData.name}{' '}
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 400 }}>
                      ({formatBytes(splitterData.size)})
                    </span>
                  </h2>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" className="btn-primary" onClick={() => toggleSplitterPlay()}>
                    {isPlaying ? <><Pause size={16} /> Pause</> : <><Play size={16} /> Play Mix</>}
                  </button>
                  <span style={{ fontFamily: 'monospace', fontSize: 13, color: '#67e8f9' }}>
                    {formatClockMs(playTime)} / {formatClockMs(splitterData.duration)}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ padding: '8px 14px', fontSize: 12 }}
                    onClick={() => splitterInputRef.current?.click()}
                  >
                    Replace File
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{
                      padding: '9px 18px',
                      fontSize: 13,
                      background: 'linear-gradient(135deg, #10b981, #059669)',
                    }}
                    onClick={handleDownloadCustomMix}
                  >
                    <Download size={15} /> Download Custom Mix
                  </button>
                </div>
              </div>

              {/* 4 Stem Rows */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {STEM_META.map(({ key, label, color, icon: Icon }) => {
                  const muted = stemMuted[key];
                  const gainVal = stemGains[key] ?? 100;
                  return (
                    <div
                      key={key}
                      style={{
                        padding: 14,
                        borderRadius: 16,
                        background: 'rgba(255, 255, 255, 0.035)',
                        border: `1px solid ${muted ? 'var(--border)' : `${color}44`}`,
                        opacity: muted ? 0.55 : 1,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Icon size={16} color={color} />
                          <span style={{ fontWeight: 700, fontSize: 14 }}>{label}</span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{
                              padding: '4px 10px', fontSize: 11,
                              borderColor: muted ? 'rgba(239,68,68,0.45)' : undefined,
                              color: muted ? '#fca5a5' : undefined,
                            }}
                            onClick={() => setStemMuted((m) => ({ ...m, [key]: !m[key] }))}
                          >
                            {muted ? <VolumeX size={12} /> : <Volume2 size={12} />} Mute
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 10px', fontSize: 11 }}
                            onClick={() => handleSoloStem(key)}
                          >
                            Solo
                          </button>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: 160 }}>
                            <input
                              type="range"
                              min={0}
                              max={150}
                              value={gainVal}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                setStemGains((g) => ({ ...g, [key]: v }));
                                if (muted && v > 0) setStemMuted((m) => ({ ...m, [key]: false }));
                              }}
                            />
                            <span style={{ fontFamily: 'monospace', fontSize: 11, minWidth: 38 }}>
                              {muted ? '0%' : `${gainVal}%`}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '5px 12px', fontSize: 12 }}
                            onClick={() => {
                              const base = splitterData.name.replace(/\.[^/.]+$/, '');
                              triggerBlobDownload(audioBufferToWavBlob(splitterData[key]), `${base}_${key}.wav`);
                              showToast(`Downloaded ${label} stem!`, 'success');
                            }}
                          >
                            <Download size={13} /> {label}
                          </button>
                        </div>
                      </div>

                      <WaveformCanvas
                        peaks={splitterData.peaks[key]}
                        duration={splitterData.duration}
                        currentTime={playTime}
                        color={color}
                        height={54}
                        onSeek={(t) => toggleSplitterPlay(t)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: EDITOR (Cut · Join · 200% Volume · Audio → Video)         */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 'editor' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Sub-tool Pills */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              { id: 'cut' as EditorSubTool, label: 'Cut · 200% Volume · Effects', icon: Scissors },
              { id: 'join' as EditorSubTool, label: 'Join / Merge Audios', icon: Plus },
              { id: 'video' as EditorSubTool, label: 'Audio → Video (MP4)', icon: Film },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={editorSub === id ? 'btn-primary' : 'btn-secondary'}
                style={{ borderRadius: 9999, padding: '8px 18px', fontSize: 13 }}
                onClick={() => {
                  stopPlayback(true);
                  setEditorSub(id);
                }}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </div>

          {/* ── Sub-tool A: Cut, 200% Volume Booster, Fades, Speed, Bass ── */}
          {editorSub === 'cut' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <input
                ref={editInputRef}
                type="file"
                accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,audio/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLoadEditorAudio(f);
                  e.target.value = '';
                }}
              />

              {!editBuf ? (
                <div
                  className="upload-zone"
                  onClick={() => editInputRef.current?.click()}
                  style={{ padding: '48px 24px' }}
                >
                  <Scissors size={34} color="#67e8f9" style={{ marginBottom: 10 }} />
                  <p style={{ margin: 0, fontWeight: 700, fontSize: 16 }}>
                    Upload Audio to Cut, Boost Volume (up to 200%), Fade &amp; Convert
                  </p>
                  <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                    Supports MP3, WAV, M4A, OGG, FLAC
                  </p>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1fr', gap: 20, alignItems: 'start' }}>
                  {/* Left: Waveform Cutter & Transport */}
                  <div className="glass-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <span className="badge badge-blue">Waveform Cutter</span>
                        <h2 style={{ fontSize: 16, marginTop: 6 }}>
                          {editFileName} · {formatBytes(editFileSize)}
                        </h2>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button type="button" className="btn-secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => editInputRef.current?.click()}>
                          Change Audio
                        </button>
                        <button type="button" className="btn-secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={handleResetEditorBuffer}>
                          <RotateCcw size={12} /> Reset
                        </button>
                      </div>
                    </div>

                    <WaveformCanvas
                      peaks={editPeaks}
                      duration={editBuf.duration}
                      currentTime={playTime}
                      color="#22d3ee"
                      height={110}
                      trimStart={trimStart}
                      trimEnd={trimEnd}
                      onSeek={(t) => toggleEditorPreview(t)}
                    />

                    {/* Transport & Play Selection */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <button type="button" className="btn-primary" onClick={() => toggleEditorPreview()}>
                        {isPlaying ? <><Pause size={15} /> Pause</> : <><Play size={15} /> Preview</>}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '8px 14px', fontSize: 12 }}
                        onClick={() => toggleEditorPreview(trimStart)}
                      >
                        Play From Start Marker
                      </button>
                      <span style={{ fontFamily: 'monospace', fontSize: 13, color: '#67e8f9', marginLeft: 'auto' }}>
                        {formatClockMs(playTime)} / {formatClockMs(editBuf.duration)}
                      </span>
                    </div>

                    {/* Trim Sliders */}
                    <div style={{
                      display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14,
                      padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.03)',
                      border: '1px solid var(--border)',
                    }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                          <span>Start Time</span>
                          <span style={{ fontFamily: 'monospace', color: '#c4b5fd' }}>{formatClockMs(trimStart)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, trimEnd - 0.1)}
                          step={0.05}
                          value={trimStart}
                          onChange={(e) => setTrimStart(Number(e.target.value))}
                        />
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                          <span>End Time</span>
                          <span style={{ fontFamily: 'monospace', color: '#c4b5fd' }}>{formatClockMs(trimEnd)}</span>
                        </div>
                        <input
                          type="range"
                          min={Math.min(editBuf.duration, trimStart + 0.1)}
                          max={editBuf.duration}
                          step={0.05}
                          value={trimEnd}
                          onChange={(e) => setTrimEnd(Number(e.target.value))}
                        />
                      </div>
                    </div>

                    {/* Cut Buttons */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ justifyContent: 'center' }}
                        onClick={() => handleApplyCut(false)}
                      >
                        <Scissors size={14} /> Trim (Keep Selected)
                      </button>
                      <button
                        type="button"
                        className="btn-danger"
                        style={{ justifyContent: 'center' }}
                        onClick={() => handleApplyCut(true)}
                      >
                        <Scissors size={14} /> Cut Out Selected Middle
                      </button>
                    </div>
                  </div>

                  {/* Right: 200% Volume, Fade, Speed, Bass, Export */}
                  <div className="glass-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <h2 style={{ fontSize: 16, margin: 0 }}>Volume Boost &amp; Mastering</h2>

                    {/* 200% Volume Booster */}
                    <div style={{
                      padding: 14, borderRadius: 14,
                      background: gainPct > 100 ? 'rgba(6, 182, 212, 0.1)' : 'rgba(255,255,255,0.03)',
                      border: `1px solid ${gainPct > 100 ? 'rgba(34, 211, 238, 0.35)' : 'var(--border)'}`,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>Volume Booster (0% – 200%)</span>
                        <span className="badge badge-blue" style={{ fontFamily: 'monospace' }}>{gainPct}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={5}
                        value={gainPct}
                        onChange={(e) => setGainPct(Number(e.target.value))}
                      />
                      <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                        {[50, 100, 150, 200].map((v) => (
                          <button
                            key={v}
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '4px 10px', fontSize: 11 }}
                            onClick={() => setGainPct(v)}
                          >
                            {v}%
                          </button>
                        ))}
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-secondary)', marginTop: 10, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={softLimiter}
                          onChange={(e) => setSoftLimiter(e.target.checked)}
                        />
                        Anti-clipping limiter (clean 200% boost)
                      </label>
                    </div>

                    {/* Fade In / Out */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                          <span>Fade In</span>
                          <span>{fadeInSec}s</span>
                        </div>
                        <input type="range" min={0} max={10} step={0.5} value={fadeInSec} onChange={(e) => setFadeInSec(Number(e.target.value))} />
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                          <span>Fade Out</span>
                          <span>{fadeOutSec}s</span>
                        </div>
                        <input type="range" min={0} max={10} step={0.5} value={fadeOutSec} onChange={(e) => setFadeOutSec(Number(e.target.value))} />
                      </div>
                    </div>

                    {/* Speed & Bass */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                          <span>Speed</span>
                          <span>{editSpeed}x</span>
                        </div>
                        <input type="range" min={0.5} max={2} step={0.05} value={editSpeed} onChange={(e) => setEditSpeed(Number(e.target.value))} />
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                          <span>Bass Boost</span>
                          <span>{bassBoostDb > 0 ? `+${bassBoostDb}` : bassBoostDb} dB</span>
                        </div>
                        <input type="range" min={-6} max={12} step={1} value={bassBoostDb} onChange={(e) => setBassBoostDb(Number(e.target.value))} />
                      </div>
                    </div>

                    {/* Export Buttons */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, paddingTop: 6 }}>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={exportBusy}
                        style={{ justifyContent: 'center', background: 'linear-gradient(135deg, #10b981, #059669)' }}
                        onClick={() => handleExportEditedAudio('wav')}
                      >
                        <Download size={15} /> Export WAV
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={exportBusy}
                        style={{ justifyContent: 'center' }}
                        onClick={() => handleExportEditedAudio('mp3')}
                      >
                        <Download size={15} /> Export MP3
                      </button>
                    </div>

                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={exportBusy}
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={handleUseEditedForVideo}
                    >
                      <Film size={15} /> Convert This Audio to MP4 Video →
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Sub-tool B: Join / Merge Multiple Audios ────────────────── */}
          {editorSub === 'join' && (
            <div className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <input
                ref={joinInputRef}
                type="file"
                multiple
                accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,audio/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files?.length) handleAddJoinFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h2 style={{ fontSize: 17, margin: 0 }}>Join / Merge Audio Tracks</h2>
                  <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                    Upload multiple tracks, arrange order, add optional crossfade, and download as one file
                  </p>
                </div>
                <button type="button" className="btn-primary" onClick={() => joinInputRef.current?.click()}>
                  <Plus size={15} /> Add Audio Tracks
                </button>
              </div>

              {joinTracks.length === 0 ? (
                <div className="upload-zone" onClick={() => joinInputRef.current?.click()} style={{ padding: '40px 20px' }}>
                  <Upload size={28} color="#67e8f9" style={{ marginBottom: 8 }} />
                  <p style={{ margin: 0, fontWeight: 600 }}>Click to upload 2 or more audio files to join</p>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {joinTracks.map((tr, idx) => (
                      <div
                        key={tr.id}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 12,
                          padding: '10px 14px', borderRadius: 12,
                          background: 'rgba(255,255,255,0.035)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <span className="badge badge-purple">#{idx + 1}</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: 14 }}>{tr.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                            {formatBytes(tr.size)} · {formatClockMs(tr.buffer.duration)}
                          </div>
                        </div>
                        <button type="button" className="btn-secondary" style={{ padding: '5px 8px' }} disabled={idx === 0} onClick={() => moveJoinTrack(idx, -1)}>
                          <ArrowUp size={13} />
                        </button>
                        <button type="button" className="btn-secondary" style={{ padding: '5px 8px' }} disabled={idx === joinTracks.length - 1} onClick={() => moveJoinTrack(idx, 1)}>
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}
                          onClick={() => {
                            setJoinTracks((p) => p.filter((x) => x.id !== tr.id));
                            setJoinedBuf(null);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 240 }}>
                      <span style={{ fontSize: 13 }}>Crossfade:</span>
                      <input type="range" min={0} max={5} step={0.5} value={crossfadeSec} onChange={(e) => setCrossfadeSec(Number(e.target.value))} style={{ width: 140 }} />
                      <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{crossfadeSec}s</span>
                    </div>

                    <button
                      type="button"
                      className="btn-primary"
                      disabled={joinBusy || joinTracks.length < 2}
                      onClick={handleJoinNow}
                    >
                      {joinBusy ? <><div className="spinner" style={{ width: 14, height: 14 }} /> Joining…</> : <><Check size={15} /> Join Tracks Now</>}
                    </button>
                  </div>
                </>
              )}

              {joinedBuf && (
                <div style={{
                  padding: 16, borderRadius: 16,
                  background: 'rgba(16, 185, 129, 0.08)',
                  border: '1px solid rgba(16, 185, 129, 0.28)',
                  display: 'flex', flexDirection: 'column', gap: 12,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <button type="button" className="btn-primary" onClick={() => toggleJoinPreview()}>
                        {isPlaying ? <><Pause size={15} /> Pause</> : <><Play size={15} /> Preview Joined</>}
                      </button>
                      <span style={{ fontFamily: 'monospace', fontSize: 13 }}>
                        {formatClockMs(playTime)} / {formatClockMs(joinedBuf.duration)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}
                      onClick={() => triggerBlobDownload(audioBufferToWavBlob(joinedBuf), 'joined_audio.wav')}
                    >
                      <Download size={15} /> Download Joined WAV
                    </button>
                  </div>
                  <WaveformCanvas
                    peaks={joinedPeaks}
                    duration={joinedBuf.duration}
                    currentTime={playTime}
                    color="#10b981"
                    height={68}
                    onSeek={(t) => toggleJoinPreview(t)}
                  />
                </div>
              )}
            </div>
          )}

          {/* ── Sub-tool C: Audio to Video (MP4) Converter ──────────────── */}
          {editorSub === 'video' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, alignItems: 'start' }}>
              <input
                ref={videoAudioInputRef}
                type="file"
                accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,.opus,.webm,audio/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setVideoAudioFile(f);
                    if (!videoTitle) setVideoTitle(f.name.replace(/\.[^/.]+$/, ''));
                  }
                  e.target.value = '';
                }}
              />
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setCoverFile(f);
                    setCoverPreviewUrl((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return URL.createObjectURL(f);
                    });
                  }
                  e.target.value = '';
                }}
              />

              {/* Settings */}
              <div className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <h2 style={{ fontSize: 17, margin: 0 }}>Audio → Video (MP4) Converter</h2>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border)' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Audio File</div>
                    <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }}>
                      {videoAudioFile ? `${videoAudioFile.name} (${formatBytes(videoAudioFile.size)})` : 'No audio selected'}
                    </div>
                  </div>
                  <button type="button" className="btn-secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => videoAudioInputRef.current?.click()}>
                    {videoAudioFile ? 'Change' : 'Select Audio'}
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}>Title Overlay</label>
                    <input className="input" value={videoTitle} onChange={(e) => setVideoTitle(e.target.value)} placeholder="Song / Track Title" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 4 }}>Subtitle</label>
                    <input className="input" value={videoSubtitle} onChange={(e) => setVideoSubtitle(e.target.value)} placeholder="Artist / Album" />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 6 }}>Background Theme</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                    {GRADIENTS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => { setVideoBgGradient(g.id); setCoverFile(null); }}
                        style={{
                          height: 40, borderRadius: 10, cursor: 'pointer',
                          background: g.css,
                          border: videoBgGradient === g.id && !coverFile ? '2px solid #67e8f9' : '1px solid var(--border)',
                        }}
                        title={g.label}
                      />
                    ))}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" className="btn-secondary" style={{ padding: '7px 14px', fontSize: 12 }} onClick={() => coverInputRef.current?.click()}>
                    <ImageIcon size={14} /> {coverFile ? 'Change Cover Image' : 'Upload Cover Image'}
                  </button>
                  {coverFile && (
                    <button type="button" className="btn-danger" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => { setCoverFile(null); setCoverPreviewUrl(null); }}>
                      Remove Cover
                    </button>
                  )}
                  <select className="input" value={videoRes} onChange={(e) => setVideoRes(e.target.value as '1080p' | '720p')} style={{ width: 130, marginLeft: 'auto', padding: '7px 10px', fontSize: 12 }}>
                    <option value="1080p">1080p Full HD</option>
                    <option value="720p">720p HD</option>
                  </select>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    Solid BG:
                    <input type="color" value={videoBgColor} onChange={(e) => { setVideoBgColor(e.target.value); setVideoBgGradient('solid'); setCoverFile(null); }} />
                  </label>
                  <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    Text Color:
                    <input type="color" value={videoTextColor} onChange={(e) => setVideoTextColor(e.target.value)} />
                  </label>
                </div>

                <button
                  type="button"
                  className="btn-primary"
                  disabled={!videoAudioFile || videoConverting}
                  onClick={handleConvertAudioToVideo}
                  style={{ width: '100%', justifyContent: 'center', padding: '13px 20px', fontSize: 15 }}
                >
                  {videoConverting ? <><div className="spinner" style={{ width: 16, height: 16 }} /> Rendering MP4 Video…</> : <><Film size={16} /> Convert Audio to MP4</>}
                </button>
              </div>

              {/* Video Preview & Download */}
              <div className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <h2 style={{ fontSize: 17, margin: 0 }}>{renderedVideoUrl ? 'Rendered MP4 Video' : 'Video Cover Preview'}</h2>

                {renderedVideoUrl ? (
                  <>
                    <video
                      src={renderedVideoUrl}
                      controls
                      style={{ width: '100%', aspectRatio: '16/9', borderRadius: 14, background: '#000' }}
                    />
                    <a
                      href={renderedVideoUrl}
                      download={`${(videoAudioFile?.name || 'audio').replace(/\.[^/.]+$/, '')}.mp4`}
                      className="btn-primary"
                      style={{
                        width: '100%', justifyContent: 'center', padding: '13px 20px',
                        background: 'linear-gradient(135deg, #10b981, #059669)',
                      }}
                    >
                      <Download size={16} /> Download MP4 Video
                    </a>
                  </>
                ) : (
                  <div style={{
                    width: '100%',
                    aspectRatio: '16/9',
                    borderRadius: 16,
                    border: '1px solid var(--border)',
                    overflow: 'hidden',
                    position: 'relative',
                    background: coverPreviewUrl ? '#000' : activeGradientCss,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 24,
                    textAlign: 'center',
                  }}>
                    {coverPreviewUrl && (
                      <img
                        src={coverPreviewUrl}
                        alt="Cover preview"
                        style={{
                          position: 'absolute', inset: 0, width: '100%', height: '100%',
                          objectFit: 'cover', filter: (videoTitle || videoSubtitle) ? 'brightness(0.58)' : 'none',
                        }}
                      />
                    )}
                    <div style={{ position: 'relative', zIndex: 1 }}>
                      {videoTitle && (
                        <div style={{ fontSize: 26, fontWeight: 800, color: videoTextColor, textShadow: '0 2px 10px rgba(0,0,0,0.7)' }}>
                          {videoTitle}
                        </div>
                      )}
                      {videoSubtitle && (
                        <div style={{ fontSize: 15, marginTop: 6, color: videoTextColor, opacity: 0.85, textShadow: '0 1px 6px rgba(0,0,0,0.7)' }}>
                          {videoSubtitle}
                        </div>
                      )}
                      {!videoTitle && !videoSubtitle && !coverPreviewUrl && (
                        <div style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
                          Cover preview ({videoRes})
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
