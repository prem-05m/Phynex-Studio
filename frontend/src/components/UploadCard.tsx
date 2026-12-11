import { useCallback, useState } from 'react';
import { Music, FileText, CheckCircle, XCircle, X, RefreshCw } from 'lucide-react';
import { formatBytes } from '../utils';

interface UploadCardProps {
  label: string;
  accept: string;
  icon: 'audio' | 'lrc';
  file: File | null;
  uploading: boolean;
  error?: string | null;
  onFile: (file: File) => void;
  onRemove: () => void;
}

export function UploadCard({
  label, accept, icon, file, uploading, error, onFile, onRemove,
}: UploadCardProps) {
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  }, [onFile]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) onFile(f);
  }, [onFile]);

  const zoneClass = [
    'upload-zone',
    dragOver ? 'drag-over' : '',
    file && !error ? 'has-file' : '',
    error ? 'has-error' : '',
  ].filter(Boolean).join(' ');

  const IconComp = icon === 'audio' ? Music : FileText;

  return (
    <div
      className={zoneClass}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onClick={() => !file && (document.getElementById(`file-input-${label}`) as HTMLInputElement)?.click()}
      style={{ cursor: file ? 'default' : 'pointer' }}
    >
      <input
        id={`file-input-${label}`}
        type="file"
        accept={accept}
        style={{ display: 'none' }}
        onChange={handleChange}
      />

      {uploading ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <div className="spinner" style={{ width: 32, height: 32 }} />
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14 }}>Uploading…</p>
        </div>
      ) : file && !error ? (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <CheckCircle size={40} color="var(--success)" />
          <div>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 15, color: 'var(--text-primary)' }}>{file.name}</p>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>{formatBytes(file.size)}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <button
              className="btn-secondary"
              style={{ padding: '6px 14px', fontSize: 12 }}
              onClick={(e) => { e.stopPropagation(); (document.getElementById(`file-input-${label}`) as HTMLInputElement)?.click(); }}
            >
              <RefreshCw size={12} /> Replace
            </button>
            <button
              className="btn-danger"
              style={{ padding: '6px 14px', fontSize: 12 }}
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
            >
              <X size={12} /> Remove
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 56, height: 56, borderRadius: '50%',
            background: 'rgba(139, 92, 246, 0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <IconComp size={24} color="var(--accent-purple)" />
          </div>
          <div>
            <p style={{ margin: 0, fontWeight: 600, fontSize: 15, color: 'var(--text-primary)' }}>{label}</p>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              Drag & drop or{' '}
              <span style={{ color: 'var(--accent-purple)', cursor: 'pointer' }}>browse</span>
            </p>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
              {accept.toUpperCase().replace(/\./g, '').toUpperCase()}
            </p>
          </div>
          {error && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 6,
              color: 'var(--error)', fontSize: 13, background: 'rgba(239,68,68,0.1)',
              padding: '6px 12px', borderRadius: 8,
            }}>
              <XCircle size={14} /> {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
