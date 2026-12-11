import { useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { UploadCard } from '../components/UploadCard';
import { uploadFiles } from '../services/api';
import type { Project } from '../types';

interface UploadPageProps {
  projectId: string;
  project: Project | null;
  onBack: () => void;
  onNext: (project: Project) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function UploadPage({ projectId, project: _project, onBack, onNext, showToast }: UploadPageProps) {
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [lrcFile, setLrcFile] = useState<File | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [lrcError, setLrcError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);

  function validateAudio(f: File): string | null {
    if (!f.name.toLowerCase().endsWith('.mp3')) return 'Only MP3 files are supported.';
    if (f.size > 500 * 1024 * 1024) return 'File exceeds 500 MB.';
    if (f.size < 1000) return 'File is too small to be a valid MP3.';
    return null;
  }

  function validateLrc(f: File): string | null {
    if (!f.name.toLowerCase().endsWith('.lrc')) return 'Only LRC files are supported.';
    if (f.size > 10 * 1024 * 1024) return 'LRC file exceeds 10 MB.';
    return null;
  }

  function handleAudioFile(f: File) {
    const err = validateAudio(f);
    setAudioError(err);
    setAudioFile(err ? null : f);
  }

  function handleLrcFile(f: File) {
    const err = validateLrc(f);
    setLrcError(err);
    setLrcFile(err ? null : f);
  }

  async function handleUpload() {
    if (!audioFile || !lrcFile) return;
    setUploading(true);
    setUploadPct(0);
    try {
      const result = await uploadFiles(projectId, audioFile, lrcFile, setUploadPct);
      showToast('Files uploaded successfully!', 'success');
      onNext(result);
    } catch (err: any) {
      const detail = err?.response?.data?.detail;
      if (detail?.errors) {
        showToast(detail.errors.join('; '), 'error');
      } else {
        showToast('Upload failed. Please try again.', 'error');
      }
    }
    setUploading(false);
  }

  const canUpload = !!audioFile && !!lrcFile && !audioError && !lrcError;

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '40px 24px' }}>
      <button className="btn-secondary" onClick={onBack} style={{ marginBottom: 28, padding: '7px 16px', fontSize: 13 }}>
        <ArrowLeft size={14} /> Back
      </button>

      <h1 style={{ fontSize: 26, marginBottom: 6 }}>Upload Your Files</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: 32, fontSize: 15 }}>
        Upload your MP3 audio and matching LRC lyrics file to get started.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 28 }}>
        <div>
          <h3 style={{ fontSize: 14, marginBottom: 10, color: 'var(--text-secondary)' }}>🎵 Audio File (MP3)</h3>
          <UploadCard
            label="Upload MP3 Audio"
            accept=".mp3"
            icon="audio"
            file={audioFile}
            uploading={false}
            error={audioError}
            onFile={handleAudioFile}
            onRemove={() => setAudioFile(null)}
          />
        </div>
        <div>
          <h3 style={{ fontSize: 14, marginBottom: 10, color: 'var(--text-secondary)' }}>📝 Lyrics File (LRC)</h3>
          <UploadCard
            label="Upload LRC Lyrics"
            accept=".lrc"
            icon="lrc"
            file={lrcFile}
            uploading={false}
            error={lrcError}
            onFile={handleLrcFile}
            onRemove={() => setLrcFile(null)}
          />
        </div>
      </div>

      {/* Info box */}
      <div className="glass-card" style={{ padding: '14px 18px', marginBottom: 24 }}>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
          <strong style={{ color: 'var(--text-primary)' }}>Supported LRC format:</strong>{' '}
          <code style={{ background: 'rgba(255,255,255,0.06)', padding: '1px 6px', borderRadius: 4, fontSize: 12 }}>
            [MM:SS.xx]Lyric text here
          </code>{' '}
          • Supports Tamil, Sanskrit, and English Unicode text.
        </p>
      </div>

      {/* Upload progress */}
      {uploading && (
        <div className="glass-card" style={{ padding: '16px 20px', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <div className="spinner" />
            <span style={{ fontSize: 14 }}>Uploading files… {uploadPct}%</span>
          </div>
          <div className="progress-bar-track">
            <div className="progress-bar-fill" style={{ width: `${uploadPct}%` }} />
          </div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          className="btn-primary"
          onClick={handleUpload}
          disabled={!canUpload || uploading}
          style={{ fontSize: 15, padding: '12px 28px' }}
        >
          {uploading
            ? <><div className="spinner" style={{ width: 16, height: 16 }} /> Uploading…</>
            : <><ArrowRight size={18} /> Continue to Editor</>
          }
        </button>
      </div>
    </div>
  );
}
