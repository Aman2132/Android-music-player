import AsyncStorage from '@react-native-async-storage/async-storage';

import type { EqPresetId, Playlist, RepeatMode, Track } from '@/types/music';

const KEYS = {
  LIKED_IDS: '@resonance/liked_ids_v1',
  CUSTOM_PLAYLISTS: '@resonance/custom_playlists_v1',
  RECENTLY_PLAYED: '@resonance/recently_played_v1',
  IMPORTED_TRACKS: '@resonance/imported_tracks_v1',
  RECENT_SEARCHES: '@resonance/recent_searches_v1',
  PLAYER_PREFS: '@resonance/player_prefs_v1',
} as const;

export interface PlayerPrefs {
  shuffle: boolean;
  repeatMode: RepeatMode;
  eqPreset: EqPresetId;
  playbackRate: number;
  volume: number;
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

export const StorageService = {
  getLikedIds: () => readJson<string[]>(KEYS.LIKED_IDS, ['demo-1', 'demo-4', 'demo-8']),
  setLikedIds: (ids: string[]) => writeJson(KEYS.LIKED_IDS, ids),

  getCustomPlaylists: () => readJson<Playlist[]>(KEYS.CUSTOM_PLAYLISTS, []),
  setCustomPlaylists: (playlists: Playlist[]) => writeJson(KEYS.CUSTOM_PLAYLISTS, playlists),

  getRecentlyPlayed: () => readJson<string[]>(KEYS.RECENTLY_PLAYED, ['demo-1', 'demo-2', 'demo-4', 'demo-8']),
  setRecentlyPlayed: (ids: string[]) => writeJson(KEYS.RECENTLY_PLAYED, ids),

  getImportedTracks: () => readJson<Track[]>(KEYS.IMPORTED_TRACKS, []),
  setImportedTracks: (tracks: Track[]) => writeJson(KEYS.IMPORTED_TRACKS, tracks),

  getRecentSearches: () => readJson<string[]>(KEYS.RECENT_SEARCHES, ['Midnight Autobahn', 'Synthwave', 'Velvet Rain']),
  setRecentSearches: (terms: string[]) => writeJson(KEYS.RECENT_SEARCHES, terms),

  getPlayerPrefs: () => readJson<PlayerPrefs>(KEYS.PLAYER_PREFS, DEFAULT_PREFS),
  setPlayerPrefs: (prefs: PlayerPrefs) => writeJson(KEYS.PLAYER_PREFS, prefs),
};
