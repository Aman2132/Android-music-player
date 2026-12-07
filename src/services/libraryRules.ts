import type { FolderGroup, LibrarySettings, Track } from '../types/music';

export const DEFAULT_LIBRARY_SETTINGS: LibrarySettings = {
  autoRefresh: true,
  includedFolders: [],
  excludedFolders: [],
  hideRecordings: false,
  hideRingtones: false,
  hideWhatsAppAudio: false,
};

const normalize = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const inside = (folder: string, parent: string) => folder === normalize(parent) || folder.startsWith(`${normalize(parent)}/`);

export function normalizeFolderPath(raw?: string): string {
  if (!raw) return 'Device Audio';
  const cleaned = raw
    .replace(/\\/g, '/')
    .replace(/^\/?storage\/emulated\/\d+\//i, '')
    .replace(/^\/+|\/+$/g, '');
  return cleaned || 'Device Audio';
}

export function getFolderDisplayName(normalizedPath: string): string {
  const segments = normalizedPath.split('/').filter(Boolean);
  return segments[segments.length - 1] ?? normalizedPath;
}

export function groupTracksByFolder(tracks: Track[]): FolderGroup[] {
  const groups = new Map<string, Track[]>();
  for (const track of tracks) {
    const path = normalizeFolderPath(track.folder);
    const list = groups.get(path);
    if (list) {
      list.push(track);
    } else {
      groups.set(path, [track]);
    }
  }

  return Array.from(groups.entries())
    .map(([path, folderTracks]) => {
      const first = folderTracks[0];
      const artworkTrack = folderTracks.find((t) => Boolean(t.artwork)) ?? first;
      const totalDuration = folderTracks.reduce((sum, t) => sum + (t.duration || 0), 0);
      return {
        path,
        name: getFolderDisplayName(path),
        tracks: folderTracks,
        count: folderTracks.length,
        totalDuration,
        coverArtwork: artworkTrack?.artwork ?? null,
        primaryColor: artworkTrack?.primaryColor ?? '#0096C7',
        secondaryColor: artworkTrack?.secondaryColor ?? '#1ED760',
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}

export function isTrackVisible(track: Track, settings: LibrarySettings): boolean {
  if (track.sourceKind === 'demo') return false;
  if (track.sourceKind === 'imported') return true;
  const folder = normalize(normalizeFolderPath(track.folder));
  if (settings.includedFolders.length && !settings.includedFolders.some((path) => inside(folder, path))) return false;
  if (settings.excludedFolders.some((path) => inside(folder, path))) return false;
  if (settings.hideRecordings && (track.isRecording || /(^|\/)(recordings?|voice recorder|sounds)(\/|$)/.test(folder))) return false;
  if (settings.hideRingtones && (track.isRingtone || /(^|\/)(ringtones?|notifications?|alarms?)(\/|$)/.test(folder))) return false;
  return !(settings.hideWhatsAppAudio && folder.includes('whatsapp'));
}

// Only a completed scan may mark absent items unavailable. Never discard playlist IDs.
export function reconcileDeviceTracks(previous: Track[], scanned: Track[]): Track[] {
  const ids = new Set(scanned.map((track) => track.id));
  return [...scanned, ...previous.filter((track) => !ids.has(track.id)).map((track) => ({ ...track, available: false }))];
}
