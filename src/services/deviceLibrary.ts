import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { Platform } from 'react-native';

import { DEVICE_COLOR_PALETTES } from '@/data/catalog';
import { hasNativeMetadata, hasNativeMediaScan, isAudioAvailable, listDeviceMediaPage, readAudioMetadata } from '@/services/audioMetadata';
import type { AudioSourceKind, ScanProgress, Track } from '@/types/music';

export interface DeviceScanResult {
  tracks: Track[];
  permissionStatus: 'granted' | 'denied' | 'unsupported';
  message: string;
  completed: boolean;
}

interface ScanOptions {
  signal: AbortSignal;
  previous: Track[];
  requestPermission: boolean;
  onProgress: (progress: ScanProgress) => void;
}

export async function hasDeviceMediaPermissionAsync(): Promise<boolean> {
  const audio = await MediaLibrary.getPermissionsAsync(false, ['audio']);
  if (audio.granted) return true;
  return Platform.OS === 'android' && hasNativeMediaScan
    ? (await MediaLibrary.getPermissionsAsync(false, ['video'])).granted : false;
}

async function scanAndroidMedia(options: ScanOptions): Promise<DeviceScanResult> {
  if (options.requestPermission) await MediaLibrary.requestPermissionsAsync(false, ['audio', 'video']);
  const [audio, video] = await Promise.all([
    MediaLibrary.getPermissionsAsync(false, ['audio']), MediaLibrary.getPermissionsAsync(false, ['video']),
  ]);
  if (!audio.granted && !video.granted) return {
    tracks: [], completed: false, permissionStatus: 'denied',
    message: 'Allow music/audio and video access to scan all tracks, including WebM. You can also use Import Files.',
  };
  const previous = new Map(options.previous.map((track) => [track.id, track]));
  const previousUris = new Map(options.previous.flatMap((track) => typeof track.audioSource === 'object' ? [[track.audioSource.uri, track] as const] : []));
  const seen = new Set<string>();
  const tracks: Track[] = [];
  let cursor = '0';
  let processed = 0;
  let found = 0;
  let unreadable = 0;
  while (true) {
    if (options.signal.aborted) throw new Error('Cancelled');
    const candidates = await listDeviceMediaPage(cursor, 100);
    if (!candidates.length) break;
    const nextCursor = candidates[candidates.length - 1].cursor;
    if (!/^\d+$/.test(nextCursor) || BigInt(nextCursor) <= BigInt(cursor)) throw new Error('Android returned an invalid scan cursor. Your saved library is unchanged.');
    cursor = nextCursor;
    for (let offset = 0; offset < candidates.length; offset += 4) {
      if (options.signal.aborted) throw new Error('Cancelled');
      const batch = candidates.slice(offset, offset + 4);
      const results = await Promise.all(batch.map(async (candidate): Promise<Track | null> => {
        if (seen.has(candidate.uri)) return null;
        seen.add(candidate.uri);
        // Preserve existing IDs so playlists/likes survive the scanner upgrade.
        const old = previousUris.get(candidate.uri) ?? previous.get(`device-${candidate.uri}`);
        const id = old?.id ?? `device-${candidate.uri}`;
        const fingerprint = `${candidate.modificationTime}:${candidate.size}:${candidate.mediaKind}`;
        try {
          if (old?.available !== false && old?.filename === candidate.filename && old.metadataVersion === 2 &&
              old.mediaFingerprint === fingerprint && (!old.artwork || typeof old.artwork !== 'string' || new File(old.artwork).exists)) {
            const available = await isAudioAvailable(candidate.uri);
            if (available !== false) return old;
            unreadable++;
            return { ...old, available: false };
          }
          const metadata = await readAudioMetadata(candidate.uri);
          if (metadata.available === false) { unreadable++; return old ? { ...old, available: false } : null; }
          // Retain known audio when only the platform's tag/extractor support is missing.
          // Other containers must actually report audio; silent videos/documents are excluded.
          if (metadata.hasAudio === false) return null;
          if (metadata.hasAudio !== true && candidate.mediaKind !== 'audio' && !candidate.mimeType?.startsWith('audio/')) {
            unreadable++;
            return old ? { ...old, available: false } : null;
          }
          return { ...buildLocalTrack({ id, filename: candidate.filename || 'Audio Track', uri: candidate.uri,
            duration: metadata.duration ?? 0, sourceKind: 'device', addedAt: candidate.modificationTime * 1000 }),
            ...metadata, metadataVersion: 2, mediaFingerprint: fingerprint };
        } catch {
          unreadable++;
          return old ? { ...old, available: false } : null;
        }
      }));
      if (options.signal.aborted) throw new Error('Cancelled');
      const resolved = results.filter((track): track is Track => track !== null);
      tracks.push(...resolved);
      found += resolved.filter((track) => track.available !== false).length;
      processed += batch.length;
      options.onProgress({ phase: 'reading', processed, found,
        filename: batch[batch.length - 1]?.filename ?? '' });
    }
    // Do not assume providers honor the requested page size. The cursor always advances.
  }
  const limited = !audio.granted || !video.granted || video.accessPrivileges === 'limited';
  return { tracks, completed: true, permissionStatus: 'granted',
    message: `Scan complete: ${tracks.filter((track) => track.available !== false).length} audio tracks found.` +
      (unreadable ? ` ${unreadable} files could not be read or verified as audio.` : '') +
      (limited ? ' Access is limited. Allow music/audio and all videos in Android Settings to include every indexed track.' : '') +
      ' Missing an unindexed file? Use Import Files.' };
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
    filename: params.filename,
    available: true,
  };
}

export async function scanDeviceAudioAsync(options: ScanOptions): Promise<DeviceScanResult> {
  if (Platform.OS === 'web') {
    return {
      tracks: [],
      completed: false,
      permissionStatus: 'unsupported',
      message:
        'Device media library scanning runs on Android/iOS. Use "Import Files" on web or open on Android.',
    };
  }

  try {
    options.onProgress({ phase: 'permission', processed: 0, found: 0, filename: '' });
    if (Platform.OS === 'android' && hasNativeMediaScan) return await scanAndroidMedia(options);
    const permission = await (options.requestPermission
      ? MediaLibrary.requestPermissionsAsync(false, ['audio'])
      : MediaLibrary.getPermissionsAsync(false, ['audio']));
    if (!permission.granted) {
      return {
        tracks: [],
        completed: false,
        permissionStatus: 'denied',
        message: 'Audio library permission denied. You can still import files manually.',
      };
    }

    const tracks: Track[] = [];
    const previous = new Map(options.previous.map((track) => [track.id, track]));
    const seen = new Set<string>();
    const pageSize = 100;
    let processed = 0;
    let failed = 0;
    for (let offset = 0; ; offset += pageSize) {
      if (options.signal.aborted) throw new Error('Cancelled');
      const assets = await new MediaLibrary.Query()
        .eq(MediaLibrary.AssetField.MEDIA_TYPE, MediaLibrary.MediaType.AUDIO)
        .orderBy({ key: MediaLibrary.AssetField.CREATION_TIME, ascending: true })
        .offset(offset).limit(pageSize).exe();
      if (assets.length === 0) break;
      for (let i = 0; i < assets.length; i += 4) {
        if (options.signal.aborted) throw new Error('Cancelled');
        const batch = await Promise.all(assets.slice(i, i + 4).map(async (asset): Promise<Track | null> => {
          const id = `device-${asset.id}`;
          if (seen.has(id)) return null;
          seen.add(id);
          try {
            const info = await asset.getInfo();
            const uri = Platform.OS === 'android'
              ? (info.id.startsWith('content://') ? info.id : /^\d+$/.test(info.id)
                ? `content://media/external/audio/media/${info.id}` : info.uri)
              : info.uri;
            const addedAt = (info.modificationTime ?? 0) * 1000;
            const old = previous.get(id);
            if (old?.available !== false && old?.filename && old.addedAt === addedAt &&
              typeof old.audioSource === 'object' && old.audioSource.uri === uri && old.metadataVersion === 1 &&
              (!old.artwork || typeof old.artwork !== 'string' || new File(old.artwork).exists)) {
              return { ...old, available: await isAudioAvailable(uri) ?? true };
            }
            const metadata = await readAudioMetadata(uri);
            const base = buildLocalTrack({ id, filename: info.filename || 'Audio Track',
              uri, duration: info.duration ?? 0, sourceKind: 'device', addedAt });
            return { ...base, ...metadata, folder: metadata.folder ?? folderFromUri(info.uri), metadataVersion: hasNativeMetadata ? 1 : 0 };
          } catch {
            failed++;
            const old = previous.get(id);
            return old ? { ...old, available: false } : null;
          }
        }));
        if (options.signal.aborted) throw new Error('Cancelled');
        tracks.push(...batch.filter((track): track is Track => track !== null));
        processed += Math.min(4, assets.length - i);
        options.onProgress({ phase: 'reading', processed, found: tracks.length,
          filename: [...batch].reverse().find((track) => track !== null)?.filename ?? '' });
      }
      if (assets.length < pageSize) break;
    }

    return {
      tracks,
      completed: true,
      permissionStatus: 'granted',
      message: `Scan complete: ${tracks.filter((track) => track.available !== false).length} audio files found.` +
        (failed ? ` ${failed} files could not be read.` : '') +
        (!hasNativeMetadata ? ' Rebuild the app to enable embedded tags and artwork.' : '') +
        (Platform.OS === 'android' ? ' Rebuild the Android app to include video-labelled and unclassified audio containers.' : ''),
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Unable to scan device library.';
    return {
      tracks: [],
      completed: false,
      permissionStatus: 'denied',
      message: options.signal.aborted ? 'Scan cancelled. Your saved library is unchanged.' : errMsg,
    };
  }
}

export async function pickAudioFilesAsync(): Promise<{ tracks: Track[]; skippedCount: number; canceled: boolean }> {
  const result = await DocumentPicker.getDocumentAsync({
    // A valid WebM can be labelled video/webm or even application/octet-stream.
    type: Platform.OS === 'android' ? '*/*' : ['audio/*', 'application/ogg'],
    multiple: true,
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets) {
    return { tracks: [], skippedCount: 0, canceled: true };
  }

  const tracks: Track[] = [];
  const seen = new Set<string>();
  let skippedCount = 0;
  for (const asset of result.assets) {
    try {
      let uri = asset.uri;
      let identity = String(hashString(uri));
      const metadata = await readAudioMetadata(uri);
      if (metadata.available === false || metadata.hasAudio === false ||
          (Platform.OS === 'android' && metadata.hasAudio !== true && !asset.mimeType?.startsWith('audio/'))) {
        skippedCount++;
        continue;
      }
      if (Platform.OS !== 'web') {
        const persisted = await persistImportedAudio(uri, asset.name);
        identity = persisted.identity;
        uri = persisted.uri;
      }
      if (seen.has(identity)) continue;
      seen.add(identity);
      tracks.push({ ...buildLocalTrack({ id: `imported-${identity}`, filename: asset.name,
        uri, duration: 0, sourceKind: 'imported', addedAt: asset.lastModified || Date.now() }),
        ...metadata, metadataVersion: hasNativeMetadata ? 1 : 0, folder: 'Imported Audio' });
    } catch { skippedCount++; }
  }
  return { tracks, skippedCount, canceled: false };
}

function folderFromUri(uri: string): string {
  try { return decodeURIComponent(uri).replace(/^file:\/\//, '').split('/').slice(0, -1).join('/') || 'Device Audio'; }
  catch { return 'Device Audio'; }
}

export async function checkImportedTracks(tracks: Track[]): Promise<Track[]> {
  if (Platform.OS === 'web') return tracks;
  const checked: Track[] = [];
  for (let i = 0; i < tracks.length; i += 4) checked.push(...await Promise.all(tracks.slice(i, i + 4).map(async (track) => {
    if (typeof track.audioSource !== 'object') return track;
    let uri = track.audioSource.uri;
    if (uri.startsWith(Paths.cache.uri) && new File(uri).exists) {
      uri = (await persistImportedAudio(uri, track.filename ?? track.title)).uri;
    }
    const artworkExists = typeof track.artwork !== 'string' || new File(track.artwork).exists;
    const metadata = track.metadataVersion === 1 && artworkExists ? {} : await readAudioMetadata(uri);
    return { ...track, ...metadata, audioSource: { uri }, folder: 'Imported Audio',
      metadataVersion: hasNativeMetadata ? 1 : 0,
      available: await isAudioAvailable(uri) ?? new File(uri).exists };
  })));
  return checked;
}

async function persistImportedAudio(uri: string, filename: string): Promise<{ uri: string; identity: string }> {
  const directory = new Directory(Paths.document, 'imported-audio');
  directory.create({ intermediates: true, idempotent: true });
  const identity = await new File(uri).digest('SHA-256');
  const extension = filename.match(/\.[a-zA-Z0-9]{1,8}$/)?.[0] ?? '.audio';
  const destination = new File(directory, `${identity}${extension}`);
  if (!destination.exists) await new File(uri).copy(destination);
  return { uri: destination.uri, identity };
}
