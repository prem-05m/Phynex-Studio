import axios from 'axios';
import type {
  Project,
  LyricsData,
  LyricStyle,
  RenderStatusData,
  HealthData,
} from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

// ── Projects ──────────────────────────────────────────────────────────────

export async function createProject(): Promise<{ project_id: string }> {
  const res = await api.post('/projects');
  return res.data;
}

export async function listProjects(): Promise<Project[]> {
  const res = await api.get('/projects');
  return res.data;
}

export async function getProject(projectId: string): Promise<Project> {
  const res = await api.get(`/projects/${projectId}`);
  return res.data;
}

export async function deleteProject(projectId: string): Promise<void> {
  await api.delete(`/projects/${projectId}`);
}

export async function updateProjectStyle(
  projectId: string,
  style: LyricStyle,
): Promise<{ saved: boolean }> {
  const res = await api.put(`/projects/${projectId}/style`, style);
  return res.data;
}

// ── Upload ────────────────────────────────────────────────────────────────

export async function uploadFiles(
  projectId: string,
  audio?: File,
  lrc?: File,
  onProgress?: (pct: number) => void,
): Promise<Project> {
  const form = new FormData();
  if (audio) form.append('audio', audio);
  if (lrc) form.append('lrc', lrc);

  const res = await api.post(`/projects/${projectId}/upload`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (evt) => {
      if (evt.total && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    },
  });
  return res.data;
}

export async function uploadBackground(
  projectId: string,
  file: File,
): Promise<{ bg_image_path: string; url: string }> {
  const form = new FormData();
  form.append('file', file);
  const res = await api.post(`/projects/${projectId}/background`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

// ── Lyrics ────────────────────────────────────────────────────────────────

export async function getLyrics(projectId: string): Promise<LyricsData> {
  const res = await api.get(`/projects/${projectId}/lyrics`);
  return res.data;
}

export async function updateLyrics(
  projectId: string,
  data: LyricsData,
): Promise<void> {
  await api.put(`/projects/${projectId}/lyrics`, data);
}

export function lrcDownloadUrl(projectId: string): string {
  return `/api/projects/${projectId}/lyrics/download`;
}

// ── Render ────────────────────────────────────────────────────────────────

export async function startRender(
  projectId: string,
  style: LyricStyle,
): Promise<{ job_id: string; status: string }> {
  const res = await api.post(`/projects/${projectId}/render`, { style });
  return res.data;
}

export async function getRenderStatus(projectId: string): Promise<RenderStatusData> {
  const res = await api.get(`/projects/${projectId}/render/status`);
  return res.data;
}

export async function cancelRender(projectId: string): Promise<void> {
  await api.post(`/projects/${projectId}/render/cancel`);
}

export function downloadUrl(projectId: string): string {
  return `/api/projects/${projectId}/download`;
}

export function videoStreamUrl(projectId: string): string {
  return `/api/projects/${projectId}/video`;
}

// ── Audio Editor Conversions ───────────────────────────────────────────────

export async function convertAudioToMp3(
  audioBlob: Blob,
  filename: string,
  bitrate = '192k',
): Promise<Blob> {
  const form = new FormData();
  form.append('audio', audioBlob, filename);
  form.append('bitrate', bitrate);
  const res = await api.post('/audio/to-mp3', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    responseType: 'blob',
    timeout: 180000,
  });
  return res.data;
}

export async function convertAudioToVideo(params: {
  audioBlob: Blob;
  audioFilename: string;
  coverFile?: File | null;
  title?: string;
  subtitle?: string;
  bgColor?: string;
  bgGradient?: string;
  textColor?: string;
  width?: number;
  height?: number;
}): Promise<Blob> {
  const form = new FormData();
  form.append('audio', params.audioBlob, params.audioFilename);
  if (params.coverFile) form.append('cover', params.coverFile);
  form.append('title', params.title ?? '');
  form.append('subtitle', params.subtitle ?? '');
  form.append('bg_color', params.bgColor ?? '#0b1022');
  form.append('bg_gradient', params.bgGradient ?? 'purple-dark');
  form.append('text_color', params.textColor ?? '#ffffff');
  form.append('width', String(params.width ?? 1920));
  form.append('height', String(params.height ?? 1080));
  const res = await api.post('/audio/to-video', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    responseType: 'blob',
    timeout: 300000,
  });
  return res.data;
}

// ── Health ────────────────────────────────────────────────────────────────

export async function checkHealth(): Promise<HealthData> {
  const res = await api.get('/health', { timeout: 6000 });
  return res.data;
}

export default api;
