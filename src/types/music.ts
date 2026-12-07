export type AudioSourceKind = 'demo' | 'device' | 'imported';

export type RepeatMode = 'off' | 'all' | 'one';

export type EqPresetId =
  | 'flat'
  | 'bass'
  | 'vocal'
  | 'club'
  | 'night'
  | 'electronic';

export type SleepTimerOption = null | 5 | 15 | 30 | 45 | 'track_end';

export interface LyricLine {
  time: number;
  text: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  duration: number;
  sourceKind: AudioSourceKind;
  audioSource: number | { uri: string };
  artwork: number | string | null;
  primaryColor: string;
  secondaryColor: string;
  bpm?: number;
  lyrics?: LyricLine[];
  addedAt: number;
  folder?: string;
  filename?: string;
  available?: boolean;
  isRecording?: boolean;
  isRingtone?: boolean;
  metadataVersion?: number;
  mediaFingerprint?: string;
}

export interface LibrarySettings {
  autoRefresh: boolean;
  includedFolders: string[];
  excludedFolders: string[];
  hideRecordings: boolean;
  hideRingtones: boolean;
  hideWhatsAppAudio: boolean;
}

export interface FolderGroup {
  path: string;
  name: string;
  tracks: Track[];
  count: number;
  totalDuration: number;
  coverArtwork: number | string | null;
  primaryColor: string;
  secondaryColor: string;
}

export interface ScanProgress {
  phase: 'permission' | 'reading';
  processed: number;
  found: number;
  filename: string;
}

export interface Playlist {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  trackIds: string[];
  isSystem?: boolean;
  accentColor: string;
  secondaryColor: string;
  coverArtwork?: number | string | null;
  createdAt: number;
}

export interface EqPreset {
  id: EqPresetId;
  name: string;
  subtitle: string;
  bands: [number, number, number, number, number]; // 60Hz, 230Hz, 910Hz, 3.6kHz, 14kHz (-12..+12 dB)
}
