// Phynex Lyric Studio — shared TypeScript types

export interface LrcLine {
  time_seconds: number;
  text: string;
  original_timestamp: string;
  line_index: number;
  is_valid: boolean;
  warnings: string[];
}

export interface LrcMetadata {
  title?: string | null;
  artist?: string | null;
  album?: string | null;
  by?: string | null;
  offset: number;
  length?: string | null;
  extra: Record<string, string>;
}

export interface LyricsData {
  metadata: LrcMetadata;
  lines: LrcLine[];
  warnings: string[];
}

export interface AudioInfo {
  duration_seconds: number;
  sample_rate: number;
  channels: number;
  bit_rate: number;
  codec: string;
  title?: string | null;
  artist?: string | null;
  album?: string | null;
}

export type ProjectStatus =
  | 'created'
  | 'files_uploaded'
  | 'ready'
  | 'rendering'
  | 'done'
  | 'failed';

export interface Project {
  project_id: string;
  status: ProjectStatus;
  audio_filename?: string | null;
  lrc_filename?: string | null;
  audio_info?: AudioInfo | null;
  style?: LyricStyle | null;
  created_at: string;
  updated_at: string;
}

export interface LyricStyle {
  bg_color: string;
  bg_gradient?: string | null;
  bg_image_path?: string | null;
  bg_image_darkness: number;
  font_family: string;
  font_size: number;
  bold: boolean;
  text_color: string;
  highlight_color: string;
  highlight_bg?: string | null;
  shadow: boolean;
  shadow_color: string;
  shadow_offset: [number, number];
  text_align: 'left' | 'center' | 'right';
  vertical_position: number;
  line_spacing: number;
  visible_lines: 1 | 2 | 3 | 5;
  max_chars_per_line: number;
  width: number;
  height: number;
  fps: 30 | 60;
}

export const DEFAULT_STYLE: LyricStyle = {
  bg_color: '#000000',
  bg_gradient: null,
  bg_image_darkness: 0.6,
  font_family: 'Noto Sans Tamil',
  font_size: 64,
  bold: false,
  text_color: '#FFFFFF',
  highlight_color: '#FFD700',
  highlight_bg: null,
  shadow: true,
  shadow_color: '#000000',
  shadow_offset: [2, 2],
  text_align: 'center',
  vertical_position: 0.5,
  line_spacing: 1.4,
  visible_lines: 3,
  max_chars_per_line: 60,
  width: 1920,
  height: 1080,
  fps: 30,
};

export interface RenderStatusData {
  job_id: string;
  status: 'pending' | 'running' | 'done' | 'failed' | 'cancelled';
  progress: number;
  stage: string;
  elapsed: number;
  error?: string | null;
  download_url?: string | null;
}

export interface DependencyInfo {
  available: boolean;
  version?: string | null;
  path?: string | null;
  error?: string | null;
}

export interface HealthData {
  status: string;
  ffmpeg: DependencyInfo;
  ffprobe: DependencyInfo;
  pillow: DependencyInfo;
  can_render_video: boolean;
  fonts: string[];
}
