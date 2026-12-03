import { requireOptionalNativeModule } from 'expo';

export interface AudioMetadata {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  duration?: number;
  artwork?: string;
  folder?: string;
  available?: boolean;
  isRecording?: boolean;
  isRingtone?: boolean;
  hasAudio?: boolean;
}

export interface DeviceMediaCandidate {
  cursor: string;
  uri: string;
  filename: string;
  mimeType?: string;
  mediaKind: 'audio' | 'video' | 'file';
  modificationTime: number;
  size: number;
}

const native = requireOptionalNativeModule<{
  read: (uri: string) => Promise<AudioMetadata>;
  isAvailable: (uri: string) => Promise<boolean>;
  listMediaPage?: (afterId: string, limit: number) => Promise<DeviceMediaCandidate[]>;
}>('AudioMetadata');
export const hasNativeMetadata = Boolean(native);
export const hasNativeMediaScan = typeof native?.listMediaPage === 'function';

export async function listDeviceMediaPage(afterId: string, limit: number): Promise<DeviceMediaCandidate[]> {
  if (!native?.listMediaPage) throw new Error('Rebuild the Android app to scan all media containers.');
  return native.listMediaPage(afterId, limit);
}

export async function isAudioAvailable(uri: string): Promise<boolean | undefined> {
  if (!native) return undefined;
  try { return await native.isAvailable(uri); } catch { return undefined; }
}

export async function readAudioMetadata(uri: string): Promise<AudioMetadata> {
  if (!native) return {};
  try {
    const metadata = await native.read(uri);
    return Object.fromEntries(Object.entries(metadata).filter(([, value]) => value !== null && value !== undefined && value !== ''));
  } catch {
    return {};
  }
}
