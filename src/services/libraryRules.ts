import type { LibrarySettings, Track } from '../types/music';

export const DEFAULT_LIBRARY_SETTINGS: LibrarySettings = {
  showDemoMusic: true,
  autoRefresh: true,
  includedFolders: [],
  excludedFolders: [],
  hideRecordings: false,
  hideRingtones: false,
  hideWhatsAppAudio: false,
};

const normalize = (path: string) => path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const inside = (folder: string, parent: string) => folder === normalize(parent) || folder.startsWith(`${normalize(parent)}/`);

export function isTrackVisible(track: Track, settings: LibrarySettings): boolean {
  if (track.sourceKind === 'demo') return settings.showDemoMusic;
  if (track.sourceKind === 'imported') return true;
  const folder = normalize(track.folder ?? 'Device Audio');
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
