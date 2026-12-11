import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import type { EqPresetId, LibrarySettings, Playlist, RepeatMode, Track } from '@/types/music';
import { DEFAULT_LIBRARY_SETTINGS } from '@/services/libraryRules';

const KEYS = {
  LIKED_IDS: '@resonance/liked_ids_v1',
  CUSTOM_PLAYLISTS: '@resonance/custom_playlists_v1',
  RECENTLY_PLAYED: '@resonance/recently_played_v1',
  IMPORTED_TRACKS: '@resonance/imported_tracks_v1',
  RECENT_SEARCHES: '@resonance/recent_searches_v1',
  PLAYER_PREFS: '@resonance/player_prefs_v1',
  DEVICE_TRACKS: '@resonance/device_tracks_v1',
  LIBRARY_SETTINGS: '@resonance/library_settings_v1',
  PLAYER_SESSION: '@resonance/player_session_v1',
  RIFF_PREFS: '@resonance/riff_prefs_v1',
} as const;

export interface RiffPrefs {
  headset: boolean;
  voiceFeedback: boolean;
  wakeWord: string;
  enabled: boolean;
}

const DEFAULT_RIFF_PREFS: RiffPrefs = {
  headset: true,
  voiceFeedback: true,
  wakeWord: 'riff',
  enabled: false,
};

export interface PlayerPrefs {
  shuffle: boolean;
  repeatMode: RepeatMode;
  eqPreset: EqPresetId;
  playbackRate: number;
  volume: number;
}

export interface PlaybackSession {
  queueIds: string[];
  unshuffledIds: string[];
  currentTrackId: string;
  currentIndex: number;
  position: number;
  sourceLabel: string;
}

const DEFAULT_PREFS: PlayerPrefs = {
  shuffle: false,
  repeatMode: 'all',
  eqPreset: 'flat',
  playbackRate: 1.0,
  volume: 1.0,
};

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or serialization edge failures gracefully
  }
}

// Large libraries and queues live in app files; small preferences stay in AsyncStorage.
async function readLibraryFile<T>(name: string, legacyKey: string, fallback: T): Promise<T> {
  if (Platform.OS !== 'web') {
    try {
      const file = new File(Paths.document, name);
      if (file.exists) return JSON.parse(await file.text()) as T;
    } catch { /* Recover from an interrupted or invalid legacy cache. */ }
  }
  return readJson(legacyKey, fallback);
}

const fileWrites = new Map<string, Promise<void>>();
function writeLibraryFile<T>(name: string, legacyKey: string, value: T): Promise<void> {
  if (Platform.OS === 'web') return writeJson(legacyKey, value);
  const next = (fileWrites.get(name) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const temporary = new File(Paths.document, `${name}.tmp`);
    temporary.create({ overwrite: true });
    await temporary.write(JSON.stringify(value));
    await temporary.move(new File(Paths.document, name), { overwrite: true });
  });
  fileWrites.set(name, next);
  return next;
}

export const StorageService = {
  getDeviceTracks: () => readLibraryFile<Track[]>('device-tracks.json', KEYS.DEVICE_TRACKS, []),
  setDeviceTracks: (tracks: Track[]) => writeLibraryFile('device-tracks.json', KEYS.DEVICE_TRACKS, tracks),
  getLibrarySettings: async () => ({ ...DEFAULT_LIBRARY_SETTINGS,
    ...await readJson<Partial<LibrarySettings>>(KEYS.LIBRARY_SETTINGS, {}) }),
  setLibrarySettings: (settings: LibrarySettings) => writeJson(KEYS.LIBRARY_SETTINGS, settings),
  getPlaybackSession: () => readLibraryFile<PlaybackSession | null>('playback-session.json', KEYS.PLAYER_SESSION, null),
  setPlaybackSession: (session: PlaybackSession | null) => writeLibraryFile('playback-session.json', KEYS.PLAYER_SESSION, session),
  getLikedIds: () => readJson<string[]>(KEYS.LIKED_IDS, []),
  setLikedIds: (ids: string[]) => writeJson(KEYS.LIKED_IDS, ids),

  getCustomPlaylists: () => readJson<Playlist[]>(KEYS.CUSTOM_PLAYLISTS, []),
  setCustomPlaylists: (playlists: Playlist[]) => writeJson(KEYS.CUSTOM_PLAYLISTS, playlists),

  getRecentlyPlayed: () => readJson<string[]>(KEYS.RECENTLY_PLAYED, []),
  setRecentlyPlayed: (ids: string[]) => writeJson(KEYS.RECENTLY_PLAYED, ids),

  getImportedTracks: () => readLibraryFile<Track[]>('imported-tracks.json', KEYS.IMPORTED_TRACKS, []),
  setImportedTracks: (tracks: Track[]) => writeLibraryFile('imported-tracks.json', KEYS.IMPORTED_TRACKS, tracks),

  getRecentSearches: () => readJson<string[]>(KEYS.RECENT_SEARCHES, []),
  setRecentSearches: (terms: string[]) => writeJson(KEYS.RECENT_SEARCHES, terms),

  getPlayerPrefs: () => readJson<PlayerPrefs>(KEYS.PLAYER_PREFS, DEFAULT_PREFS),
  setPlayerPrefs: (prefs: PlayerPrefs) => writeJson(KEYS.PLAYER_PREFS, prefs),

  getRiffPrefs: async (): Promise<RiffPrefs> => ({
    ...DEFAULT_RIFF_PREFS,
    ...await readJson<Partial<RiffPrefs>>(KEYS.RIFF_PREFS, {}),
  }),
  setRiffPrefs: (prefs: RiffPrefs) => writeJson(KEYS.RIFF_PREFS, prefs),
};
