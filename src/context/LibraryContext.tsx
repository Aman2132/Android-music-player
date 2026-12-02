import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { BROWSE_GENRES, CURATED_PLAYLISTS, DEMO_TRACKS, DEVICE_COLOR_PALETTES } from '@/data/catalog';
import { pickAudioFilesAsync, scanDeviceAudioAsync } from '@/services/deviceLibrary';
import { StorageService } from '@/services/storage';
import type { Playlist, Track } from '@/types/music';

interface LibraryContextValue {
  isHydrated: boolean;
  allTracks: Track[];
  demoTracks: Track[];
  deviceTracks: Track[];
  importedTracks: Track[];
  localTracks: Track[];
  likedIds: string[];
  likedTracks: Track[];
  recentlyPlayedIds: string[];
  recentTracks: Track[];
  curatedPlaylists: Playlist[];
  customPlaylists: Playlist[];
  allPlaylists: Playlist[];
  recentSearches: string[];
  isScanning: boolean;
  permissionState: 'idle' | 'granted' | 'denied' | 'unsupported';
  scanMessage: string | null;
  isLiked: (trackId: string) => boolean;
  toggleLike: (trackId: string) => void;
  recordPlay: (trackId: string) => void;
  getTrackById: (trackId: string) => Track | undefined;
  getPlaylistById: (id: string) => Playlist | undefined;
  getPlaylistTracks: (playlist: Playlist) => Track[];
  createPlaylist: (title: string, initialTrackId?: string) => Playlist;
  renamePlaylist: (playlistId: string, title: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (playlistId: string, trackId: string) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  addRecentSearch: (term: string) => void;
  clearRecentSearches: () => void;
  scanDeviceMusic: () => Promise<void>;
  importAudioFiles: () => Promise<Track[]>;
  updateTrackDuration: (trackId: string, duration: number) => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const [isHydrated, setIsHydrated] = useState(false);
  const [likedIds, setLikedIds] = useState<string[]>(['demo-1', 'demo-4', 'demo-8']);
  const [customPlaylists, setCustomPlaylists] = useState<Playlist[]>([]);
  const [recentlyPlayedIds, setRecentlyPlayedIds] = useState<string[]>([
    'demo-1',
    'demo-2',
    'demo-4',
    'demo-8',
  ]);
  const [deviceTracks, setDeviceTracks] = useState<Track[]>([]);
  const [importedTracks, setImportedTracks] = useState<Track[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [durationOverrides, setDurationOverrides] = useState<Record<string, number>>({});
  const [isScanning, setIsScanning] = useState(false);
  const [permissionState, setPermissionState] = useState<
    'idle' | 'granted' | 'denied' | 'unsupported'
  >('idle');
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const [liked, playlists, recent, imported, searches] = await Promise.all([
        StorageService.getLikedIds(),
        StorageService.getCustomPlaylists(),
        StorageService.getRecentlyPlayed(),
        StorageService.getImportedTracks(),
        StorageService.getRecentSearches(),
      ]);
      if (!active) return;
      setLikedIds(liked);
      setCustomPlaylists(playlists);
      setRecentlyPlayedIds(recent);
      setImportedTracks(imported);
      setRecentSearches(searches);
      setIsHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const allTracks = useMemo(() => {
    const seenIds = new Set<string>();
    const seenUris = new Set<string>();
    const combined: Track[] = [];

    for (const raw of [...importedTracks, ...deviceTracks, ...DEMO_TRACKS]) {
      if (seenIds.has(raw.id)) continue;
      if (typeof raw.audioSource === 'object' && raw.audioSource?.uri) {
        if (seenUris.has(raw.audioSource.uri)) continue;
        seenUris.add(raw.audioSource.uri);
      }
      seenIds.add(raw.id);
      const overrideDuration = durationOverrides[raw.id];
      combined.push(
        overrideDuration && (!raw.duration || raw.duration <= 0)
          ? { ...raw, duration: overrideDuration }
          : raw,
      );
    }
    return combined;
  }, [importedTracks, deviceTracks, durationOverrides]);

  const trackMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of allTracks) {
      map.set(t.id, t);
    }
    return map;
  }, [allTracks]);

  const localTracks = useMemo(
    () => allTracks.filter((t) => t.sourceKind !== 'demo'),
    [allTracks],
  );

  const likedSet = useMemo(() => new Set(likedIds), [likedIds]);

  const likedTracks = useMemo(
    () => likedIds.map((id) => trackMap.get(id)).filter((t): t is Track => Boolean(t)),
    [likedIds, trackMap],
  );

  const recentTracks = useMemo(
    () =>
      recentlyPlayedIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t)),
    [recentlyPlayedIds, trackMap],
  );

  const systemPlaylists = useMemo<Playlist[]>(() => {
    const likedPlaylist: Playlist = {
      id: 'liked',
      title: 'Liked Songs',
      subtitle: 'Favorites • Always Ready',
      description: 'All the tracks you hearted across your library and local device.',
      trackIds: likedIds,
      isSystem: true,
      accentColor: '#4F359B',
      secondaryColor: '#1ED760',
      createdAt: 0,
    };
    const devicePlaylist: Playlist = {
      id: 'device',
      title: 'On-Device Audio',
      subtitle: 'Local Storage & Imported',
      description: 'MP3, M4A, FLAC, and WAV songs scanned from your Android phone or imported.',
      trackIds: localTracks.map((t) => t.id),
      isSystem: true,
      accentColor: '#0096C7',
      secondaryColor: '#1ED760',
      createdAt: 0,
    };
    return [likedPlaylist, devicePlaylist];
  }, [likedIds, localTracks]);

  const allPlaylists = useMemo(
    () => [...systemPlaylists, ...customPlaylists, ...CURATED_PLAYLISTS],
    [systemPlaylists, customPlaylists],
  );

  const isLiked = useCallback((trackId: string) => likedSet.has(trackId), [likedSet]);

  const toggleLike = useCallback((trackId: string) => {
    setLikedIds((prev) => {
      const exists = prev.includes(trackId);
      const next = exists ? prev.filter((id) => id !== trackId) : [trackId, ...prev];
      StorageService.setLikedIds(next);
      return next;
    });
  }, []);

  const recordPlay = useCallback((trackId: string) => {
    setRecentlyPlayedIds((prev) => {
      const next = [trackId, ...prev.filter((id) => id !== trackId)].slice(0, 20);
      StorageService.setRecentlyPlayed(next);
      return next;
    });
  }, []);

  const getTrackById = useCallback((trackId: string) => trackMap.get(trackId), [trackMap]);

  const getPlaylistById = useCallback(
    (id: string): Playlist | undefined => {
      if (id === 'recent') {
        return {
          id: 'recent',
          title: 'Recently Played',
          subtitle: 'Listening History',
          description: 'Pick up right where you left off.',
          trackIds: recentlyPlayedIds,
          isSystem: true,
          accentColor: '#7B2CBF',
          secondaryColor: '#00F5D4',
          createdAt: 0,
        };
      }
      if (id === 'all') {
        return {
          id: 'all',
          title: 'All Music',
          subtitle: 'Complete Catalog',
          description: 'Every bundled track and local file in your library.',
          trackIds: allTracks.map((t) => t.id),
          isSystem: true,
          accentColor: '#1ED760',
          secondaryColor: '#0096C7',
          createdAt: 0,
        };
      }
      if (id.startsWith('genre:')) {
        const genreName = decodeURIComponent(id.slice(6));
        const genreMeta = BROWSE_GENRES.find(
          (g) => g.id.toLowerCase() === genreName.toLowerCase(),
        );
        const matching = allTracks.filter(
          (t) => t.genre.toLowerCase() === genreName.toLowerCase(),
        );
        return {
          id,
          title: genreMeta?.title ?? genreName,
          subtitle: genreMeta?.subtitle ?? 'Genre Mix',
          description: `Curated ${genreMeta?.title ?? genreName} tracks ready for offline playback.`,
          trackIds: matching.map((t) => t.id),
          isSystem: true,
          accentColor: genreMeta?.color ?? '#1ED760',
          secondaryColor: genreMeta?.secondaryColor ?? '#0A0A0D',
          coverArtwork: matching[0]?.artwork ?? null,
          createdAt: 0,
        };
      }
      return allPlaylists.find((p) => p.id === id);
    },
    [allPlaylists, allTracks, recentlyPlayedIds],
  );

  const getPlaylistTracks = useCallback(
    (playlist: Playlist) =>
      playlist.trackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t)),
    [trackMap],
  );

  const createPlaylist = useCallback((title: string, initialTrackId?: string): Playlist => {
    const clean = title.trim() || 'New Mix';
    const palette =
      DEVICE_COLOR_PALETTES[Math.floor(Math.random() * DEVICE_COLOR_PALETTES.length)];
    const created: Playlist = {
      id: `pl-${Date.now()}`,
      title: clean,
      subtitle: 'Custom Playlist',
      description: 'Your personal mix inside Resonance.',
      trackIds: initialTrackId ? [initialTrackId] : [],
      isSystem: false,
      accentColor: palette[0],
      secondaryColor: palette[1],
      createdAt: Date.now(),
    };
    setCustomPlaylists((prev) => {
      const next = [created, ...prev];
      StorageService.setCustomPlaylists(next);
      return next;
    });
    return created;
  }, []);

  const renamePlaylist = useCallback((playlistId: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setCustomPlaylists((prev) => {
      const next = prev.map((p) => (p.id === playlistId ? { ...p, title: clean } : p));
      StorageService.setCustomPlaylists(next);
      return next;
    });
  }, []);

  const deletePlaylist = useCallback((playlistId: string) => {
    setCustomPlaylists((prev) => {
      const next = prev.filter((p) => p.id !== playlistId);
      StorageService.setCustomPlaylists(next);
      return next;
    });
  }, []);

  const addTrackToPlaylist = useCallback((playlistId: string, trackId: string) => {
    setCustomPlaylists((prev) => {
      const next = prev.map((p) => {
        if (p.id !== playlistId) return p;
        if (p.trackIds.includes(trackId)) return p;
        return { ...p, trackIds: [...p.trackIds, trackId] };
      });
      StorageService.setCustomPlaylists(next);
      return next;
    });
  }, []);

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setCustomPlaylists((prev) => {
      const next = prev.map((p) =>
        p.id === playlistId
          ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) }
          : p,
      );
      StorageService.setCustomPlaylists(next);
      return next;
    });
  }, []);

  const addRecentSearch = useCallback((term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        8,
      );
      StorageService.setRecentSearches(next);
      return next;
    });
  }, []);

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    StorageService.setRecentSearches([]);
  }, []);

  const scanDeviceMusic = useCallback(async () => {
    setIsScanning(true);
    try {
      const res = await scanDeviceAudioAsync();
      setDeviceTracks(res.tracks);
      setPermissionState(res.permissionStatus);
      setScanMessage(res.message);
    } finally {
      setIsScanning(false);
    }
  }, []);

  const importAudioFiles = useCallback(async () => {
    const picked = await pickAudioFilesAsync();
    if (picked.length > 0) {
      setImportedTracks((prev) => {
        const existingUris = new Set(
          prev
            .map((t) => (typeof t.audioSource === 'object' ? t.audioSource.uri : ''))
            .filter(Boolean),
        );
        const fresh = picked.filter(
          (p) => typeof p.audioSource === 'object' && !existingUris.has(p.audioSource.uri ?? ''),
        );
        const next = [...fresh, ...prev];
        StorageService.setImportedTracks(next);
        return next;
      });
      setScanMessage(
        `Imported ${picked.length} audio ${picked.length === 1 ? 'file' : 'files'} into library.`,
      );
    }
    return picked;
  }, []);

  const updateTrackDuration = useCallback((trackId: string, duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    setDurationOverrides((prev) => {
      if (prev[trackId] && Math.abs(prev[trackId] - duration) < 1) return prev;
      return { ...prev, [trackId]: duration };
    });
  }, []);

  const value = useMemo<LibraryContextValue>(
    () => ({
      isHydrated,
      allTracks,
      demoTracks: DEMO_TRACKS,
      deviceTracks,
      importedTracks,
      localTracks,
      likedIds,
      likedTracks,
      recentlyPlayedIds,
      recentTracks,
      curatedPlaylists: CURATED_PLAYLISTS,
      customPlaylists,
      allPlaylists,
      recentSearches,
      isScanning,
      permissionState,
      scanMessage,
      isLiked,
      toggleLike,
      recordPlay,
      getTrackById,
      getPlaylistById,
      getPlaylistTracks,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      addRecentSearch,
      clearRecentSearches,
      scanDeviceMusic,
      importAudioFiles,
      updateTrackDuration,
    }),
    [
      isHydrated,
      allTracks,
      deviceTracks,
      importedTracks,
      localTracks,
      likedIds,
      likedTracks,
      recentlyPlayedIds,
      recentTracks,
      customPlaylists,
      allPlaylists,
      recentSearches,
      isScanning,
      permissionState,
      scanMessage,
      isLiked,
      toggleLike,
      recordPlay,
      getTrackById,
      getPlaylistById,
      getPlaylistTracks,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      addRecentSearch,
      clearRecentSearches,
      scanDeviceMusic,
      importAudioFiles,
      updateTrackDuration,
    ],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) {
    throw new Error('useLibrary must be used within LibraryProvider');
  }
  return ctx;
}
