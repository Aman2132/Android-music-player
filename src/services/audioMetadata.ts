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
  hasVideo?: boolean;
}

export interface DeviceMediaCandidate {
  cursor: string;
  uri: string;
  filename: string;
  mimeType?: string;
  mediaKind: 'audio' | 'video' | 'file';
  modificationTime: number;
  size: number;
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  duration?: number;
  folder?: string;
  isRecording?: boolean;
  isRingtone?: boolean;
}

const native = requireOptionalNativeModule<{
  read: (uri: string) => Promise<AudioMetadata>;
  readBatch?: (uris: string[]) => Promise<Record<string, AudioMetadata>>;
  isAvailable: (uri: string) => Promise<boolean>;
  listMediaPage?: (afterId: string, limit: number) => Promise<DeviceMediaCandidate[]>;
}>('AudioMetadata');
export const hasNativeMetadata = Boolean(native);
export const hasNativeMediaScan = typeof native?.listMediaPage === 'function';

function sanitizeMetadata(metadata: AudioMetadata): AudioMetadata {
  return Object.fromEntries(
    Object.entries(metadata).filter(([, value]) => value !== null && value !== undefined && value !== ''),
  ) as AudioMetadata;
}

export async function listDeviceMediaPage(afterId: string, limit: number): Promise<DeviceMediaCandidate[]> {
  if (!native?.listMediaPage) throw new Error('Rebuild the Android app to scan audio.');
  return native.listMediaPage(afterId, limit);
}

export async function isAudioAvailable(uri: string): Promise<boolean | undefined> {
  if (!native) return undefined;
  try { return await native.isAvailable(uri); } catch { return undefined; }
}

export async function readAudioMetadata(uri: string): Promise<AudioMetadata> {
  if (!native) return {};
  try {
    return sanitizeMetadata(await native.read(uri));
  } catch {
    return {};
  }
}

export async function readAudioMetadataBatch(uris: string[]): Promise<Record<string, AudioMetadata>> {
  if (!native || uris.length === 0) return {};
  if (typeof native.readBatch === 'function') {
    try {
      const raw = await native.readBatch(uris);
      const cleaned: Record<string, AudioMetadata> = {};
      for (const [uri, meta] of Object.entries(raw)) {
        if (meta) cleaned[uri] = sanitizeMetadata(meta);
      }
      return cleaned;
    } catch {
      return {};
    }
  }
  const entries = await Promise.all(
    uris.map(async (uri) => [uri, await readAudioMetadata(uri)] as const),
  );
  return Object.fromEntries(entries);
}
