import * as DocumentPicker from 'expo-document-picker';
import * as MediaLibrary from 'expo-media-library';
import { Platform } from 'react-native';

import { DEVICE_COLOR_PALETTES } from '@/data/catalog';
import type { AudioSourceKind, Track } from '@/types/music';

export interface DeviceScanResult {
  tracks: Track[];
  permissionStatus: 'granted' | 'denied' | 'unsupported';
  message: string;
}

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function parseAudioFilename(rawName: string): {
  title: string;
  artist: string;
} {
  const withoutExt = rawName.replace(/\.[^/.]+$/, '').trim();
  const cleaned = withoutExt
    .replace(/^\d{1,3}[\s._-]+/, '')
    .replace(/_/g, ' ')
    .trim();

  const dashParts = cleaned.split(/\s+[-–—]\s+/);
  if (dashParts.length >= 2) {
    const artist = dashParts[0].trim();
    const title = dashParts.slice(1).join(' - ').trim();
    if (artist && title) {
      return { title, artist };
    }
  }

  return {
    title: cleaned || 'Untitled Audio',
    artist: 'Local Artist',
  };
}

function buildLocalTrack(params: {
  id: string;
  filename: string;
  uri: string;
  duration: number;
  sourceKind: AudioSourceKind;
  addedAt?: number;
}): Track {
  const { title, artist } = parseAudioFilename(params.filename);
  const palette =
    DEVICE_COLOR_PALETTES[hashString(params.filename) % DEVICE_COLOR_PALETTES.length];

  return {
    id: params.id,
    title,
    artist,
    album: params.sourceKind === 'device' ? 'On This Device' : 'Imported Audio',
    genre: 'Local Audio',
    duration: params.duration > 0 ? params.duration : 0,
    sourceKind: params.sourceKind,
    audioSource: { uri: params.uri },
    artwork: null,
    primaryColor: palette[0],
    secondaryColor: palette[1],
    addedAt: params.addedAt ?? Date.now(),
  };
}

export async function scanDeviceAudioAsync(): Promise<DeviceScanResult> {
  if (Platform.OS === 'web') {
    return {
      tracks: [],
      permissionStatus: 'unsupported',
      message:
        'Device media library scanning runs on Android/iOS. Use "Import Files" on web or open on Android.',
    };
  }

  try {
    const permission = await MediaLibrary.requestPermissionsAsync(false, ['audio']);
    if (!permission.granted) {
      return {
        tracks: [],
        permissionStatus: 'denied',
        message: 'Audio library permission denied. You can still import files manually.',
      };
    }

    const assets = await new MediaLibrary.Query()
      .eq(MediaLibrary.AssetField.MEDIA_TYPE, MediaLibrary.MediaType.AUDIO)
      .orderBy({ key: MediaLibrary.AssetField.MODIFICATION_TIME, ascending: false })
      .limit(300)
      .exe();

    if (assets.length === 0) {
      return {
        tracks: [],
        permissionStatus: 'granted',
        message: 'No audio files found in device MediaStore.',
      };
    }

    const tracks: Track[] = [];
    const batchSize = 25;
    for (let i = 0; i < assets.length; i += batchSize) {
      const slice = assets.slice(i, i + batchSize);
      const infos = await Promise.all(
        slice.map(async (asset) => {
          try {
            return await asset.getInfo();
          } catch {
            return null;
          }
        }),
      );

      for (const info of infos) {
        if (!info || !info.uri) continue;
        // Skip tiny notification blips shorter than 3s if duration is reported
        if (info.duration !== null && info.duration > 0 && info.duration < 3) {
          continue;
        }
        tracks.push(
          buildLocalTrack({
            id: `device-${info.id}`,
            filename: info.filename || 'Audio Track',
            uri: info.uri,
            duration: info.duration ?? 0,
            sourceKind: 'device',
            addedAt: (info.modificationTime ?? Date.now() / 1000) * 1000,
          }),
        );
      }
    }

    return {
      tracks,
      permissionStatus: 'granted',
      message:
        tracks.length > 0
          ? `Found ${tracks.length} audio ${tracks.length === 1 ? 'track' : 'tracks'} on device.`
          : 'No music tracks found (short notification clips filtered).',
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Unable to scan device library.';
    return {
      tracks: [],
      permissionStatus: 'denied',
      message: errMsg,
    };
  }
}

export async function pickAudioFilesAsync(): Promise<Track[]> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['audio/*', 'application/ogg'],
    multiple: true,
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets) {
    return [];
  }

  return result.assets.map((asset, index) =>
    buildLocalTrack({
      id: `imported-${hashString(asset.uri)}-${index}`,
      filename: asset.name || 'Imported Track',
      uri: asset.uri,
      duration: 0,
      sourceKind: 'imported',
      addedAt: asset.lastModified || Date.now(),
    }),
  );
}
