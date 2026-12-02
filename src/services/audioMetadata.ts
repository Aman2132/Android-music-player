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
}

const native = requireOptionalNativeModule<{
  read: (uri: string) => Promise<AudioMetadata>;
  isAvailable: (uri: string) => Promise<boolean>;
}>('AudioMetadata');
export const hasNativeMetadata = Boolean(native);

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
