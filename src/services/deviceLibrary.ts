import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { Platform } from 'react-native';

import { DEVICE_COLOR_PALETTES } from '@/data/catalog';
import {
  hasNativeMetadata,
  hasNativeMediaScan,
  isAudioAvailable,
  listDeviceMediaPage,
  readAudioMetadata,
  readAudioMetadataBatch,
  type AudioMetadata,
  type DeviceMediaCandidate,
} from '@/services/audioMetadata';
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

export function isVideoMediaUri(uri?: string): boolean {
  if (!uri) return false;
  return /\/video\/media\//i.test(uri) || /^content:\/\/video\//i.test(uri);
}

export async function hasDeviceMediaPermissionAsync(): Promise<boolean> {
  const audio = await MediaLibrary.getPermissionsAsync(false, ['audio']);
  return audio.granted;
}

function candidateMetadata(candidate: DeviceMediaCandidate): Partial<Track> {
  const meta: Partial<Track> = {};
  if (candidate.title) meta.title = candidate.title;
  if (candidate.artist) meta.artist = candidate.artist;
  if (candidate.album) meta.album = candidate.album;
  if (candidate.genre) meta.genre = candidate.genre;
  if (typeof candidate.duration === 'number' && candidate.duration > 0) {
    meta.duration = candidate.duration;
  }
  if (candidate.folder) meta.folder = candidate.folder;
  if (typeof candidate.isRecording === 'boolean') meta.isRecording = candidate.isRecording;
  if (typeof candidate.isRingtone === 'boolean') meta.isRingtone = candidate.isRingtone;
  return meta;
}

function isAudioCandidate(candidate: DeviceMediaCandidate): boolean {
  if (candidate.mediaKind === 'video') return false;
  if (candidate.mimeType?.startsWith('video/')) return false;
  if (isVideoMediaUri(candidate.uri)) return false;
  return true;
}

async function scanAndroidMedia(options: ScanOptions): Promise<DeviceScanResult> {
  const audio = await (options.requestPermission
    ? MediaLibrary.requestPermissionsAsync(false, ['audio'])
    : MediaLibrary.getPermissionsAsync(false, ['audio']));
  if (!audio.granted) {
    return {
      tracks: [],
      completed: false,
      permissionStatus: 'denied',
      message: 'Allow music and audio access to scan songs on your phone. You can also use Import Files.',
    };
  }

  const previous = new Map(options.previous.map((track) => [track.id, track]));
  const previousUris = new Map(
    options.previous.flatMap((track) =>
      typeof track.audioSource === 'object' ? [[track.audioSource.uri, track] as const] : [],
    ),
  );
  const seen = new Set<string>();
  const tracks: Track[] = [];
  let cursor = '0';
  let processed = 0;
  let found = 0;
  let skipped = 0;

  while (true) {
    if (options.signal.aborted) throw new Error('Cancelled');
    const candidates = await listDeviceMediaPage(cursor, 500);
    if (!candidates.length) break;
    const nextCursor = candidates[candidates.length - 1].cursor;
    if (!/^\d+$/.test(nextCursor) || BigInt(nextCursor) <= BigInt(cursor)) {
      throw new Error('Android returned an invalid scan cursor. Your saved library is unchanged.');
    }
    cursor = nextCursor;

    const unclassified: { candidate: DeviceMediaCandidate; old?: Track; id: string; fingerprint: string }[] = [];

    for (const candidate of candidates) {
      if (options.signal.aborted) throw new Error('Cancelled');
      if (seen.has(candidate.uri)) continue;
      seen.add(candidate.uri);
      if (!isAudioCandidate(candidate)) {
        processed++;
        continue;
      }

      // Preserve existing IDs so playlists/likes survive across scans.
      const old = previousUris.get(candidate.uri) ?? previous.get(`device-${candidate.uri}`);
      const id = old?.id ?? `device-${candidate.uri}`;
      const fingerprint = `${candidate.modificationTime}:${candidate.size}:${candidate.mediaKind}`;

      const hasCachedEnrichment =
        old?.available !== false &&
        old?.filename === candidate.filename &&
        old.metadataVersion === 3 &&
        old.mediaFingerprint === fingerprint &&
        (!old.artwork || typeof old.artwork !== 'string' || new File(old.artwork).exists);

      if (candidate.mediaKind === 'audio') {
        processed++;
        if (hasCachedEnrichment && old) {
          tracks.push(old);
        } else {
          const base = buildLocalTrack({
            id,
            filename: candidate.filename || 'Audio Track',
            uri: candidate.uri,
            duration: candidate.duration ?? 0,
            sourceKind: 'device',
            addedAt: candidate.modificationTime * 1000,
          });
          tracks.push({
            ...base,
            ...candidateMetadata(candidate),
            artwork: old?.artwork && (typeof old.artwork !== 'string' || new File(old.artwork).exists)
              ? old.artwork
              : base.artwork,
            metadataVersion: 2,
            mediaFingerprint: fingerprint,
          });
        }
        found++;
      } else {
        if (hasCachedEnrichment && old) {
          processed++;
          tracks.push(old);
          found++;
        } else {
          unclassified.push({ candidate, old, id, fingerprint });
        }
      }
    }

    for (let offset = 0; offset < unclassified.length; offset += 8) {
      if (options.signal.aborted) throw new Error('Cancelled');
      const batch = unclassified.slice(offset, offset + 8);
      const results = await Promise.all(
        batch.map(async ({ candidate, old, id, fingerprint }): Promise<Track | null> => {
          try {
            const metadata = await readAudioMetadata(candidate.uri);
            if (metadata.available === false) {
              skipped++;
              return old ? { ...old, available: false } : null;
            }
            if (metadata.hasVideo === true || metadata.hasAudio !== true) {
              return null;
            }
            const base = buildLocalTrack({
              id,
              filename: candidate.filename || 'Audio Track',
              uri: candidate.uri,
              duration: metadata.duration ?? candidate.duration ?? 0,
              sourceKind: 'device',
              addedAt: candidate.modificationTime * 1000,
            });
            return {
              ...base,
              ...candidateMetadata(candidate),
              ...metadata,
              metadataVersion: 3,
              mediaFingerprint: fingerprint,
            };
          } catch {
            skipped++;
            return old ? { ...old, available: false } : null;
          }
        }),
      );
      if (options.signal.aborted) throw new Error('Cancelled');
      const resolved = results.filter((track): track is Track => track !== null);
      tracks.push(...resolved);
      found += resolved.filter((track) => track.available !== false).length;
      processed += batch.length;
    }

    options.onProgress({
      phase: 'reading',
      processed,
      found,
      filename: candidates[candidates.length - 1]?.filename ?? '',
    });
  }

  return {
    tracks,
    completed: true,
    permissionStatus: 'granted',
    message:
      `Scan complete: ${tracks.filter((track) => track.available !== false).length} audio tracks found.` +
      (skipped ? ` ${skipped} files could not be read.` : ''),
  };
}

export async function enrichTracksMetadataAsync(
  tracks: Track[],
  options: {
    signal: AbortSignal;
    onBatch: (updates: Map<string, Partial<Track>>) => void;
  },
): Promise<void> {
  if (Platform.OS === 'web' || !hasNativeMetadata) return;

  const pending = tracks.filter(
    (track) =>
      track.sourceKind === 'device' &&
      track.available !== false &&
      track.metadataVersion !== 3 &&
      typeof track.audioSource === 'object' &&
      Boolean(track.audioSource?.uri) &&
      !isVideoMediaUri(track.audioSource.uri),
  );

  for (let i = 0; i < pending.length; i += 16) {
    if (options.signal.aborted) return;
    const batch = pending.slice(i, i + 16);
    const uris = batch
      .map((t) => (typeof t.audioSource === 'object' ? t.audioSource.uri : ''))
      .filter(Boolean);
    if (uris.length === 0) continue;

    const metaByUri = await readAudioMetadataBatch(uris);
    if (options.signal.aborted) return;

    const updates = new Map<string, Partial<Track>>();
    for (const track of batch) {
      const uri = typeof track.audioSource === 'object' ? track.audioSource.uri : '';
      const meta: AudioMetadata | undefined = metaByUri[uri];
      if (!meta || meta.available === false) {
        updates.set(track.id, { metadataVersion: 3 });
        continue;
      }
      const patch: Partial<Track> = { metadataVersion: 3 };
      if (meta.title) patch.title = meta.title;
      if (meta.artist) patch.artist = meta.artist;
      if (meta.album) patch.album = meta.album;
      if (meta.genre) patch.genre = meta.genre;
      if (typeof meta.duration === 'number' && meta.duration > 0) patch.duration = meta.duration;
      if (meta.artwork) patch.artwork = meta.artwork;
      if (meta.folder) patch.folder = meta.folder;
      if (typeof meta.isRecording === 'boolean') patch.isRecording = meta.isRecording;
      if (typeof meta.isRingtone === 'boolean') patch.isRingtone = meta.isRingtone;
      updates.set(track.id, patch);
    }

    if (updates.size > 0) {
      options.onBatch(updates);
    }
  }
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
        (failed ? ` ${failed} files could not be read.` : ''),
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
      if (
        metadata.available === false ||
        metadata.hasAudio === false ||
        metadata.hasVideo === true ||
        (Platform.OS === 'android' && metadata.hasAudio !== true && !asset.mimeType?.startsWith('audio/'))
      ) {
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
      tracks.push({
        ...buildLocalTrack({
          id: `imported-${identity}`,
          filename: asset.name,
          uri,
          duration: 0,
          sourceKind: 'imported',
          addedAt: asset.lastModified || Date.now(),
        }),
        ...metadata,
        metadataVersion: hasNativeMetadata ? 1 : 0,
        folder: 'Imported Audio',
      });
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
