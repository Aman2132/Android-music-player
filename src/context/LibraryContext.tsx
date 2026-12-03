import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as MediaLibrary from 'expo-media-library';

import { BROWSE_GENRES, CURATED_PLAYLISTS, DEMO_TRACKS, DEVICE_COLOR_PALETTES } from '@/data/catalog';
import { checkImportedTracks, hasDeviceMediaPermissionAsync, pickAudioFilesAsync, scanDeviceAudioAsync } from '@/services/deviceLibrary';
import { DEFAULT_LIBRARY_SETTINGS, isTrackVisible, reconcileDeviceTracks } from '@/services/libraryRules';
import { StorageService } from '@/services/storage';
import type { LibrarySettings, Playlist, ScanProgress, Track } from '@/types/music';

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
  isImporting: boolean;
  scanProgress: ScanProgress | null;
  cancelScan: () => void;
  settings: LibrarySettings;
  updateSettings: (patch: Partial<LibrarySettings>) => void;
  folders: { path: string; count: number }[];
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
  const [isImporting, setIsImporting] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [settings, setSettings] = useState<LibrarySettings>(DEFAULT_LIBRARY_SETTINGS);
  const scanController = useRef<AbortController | null>(null);
  const scanCancelEpoch = useRef(0);
  const importBusy = useRef(false);
  const deviceTracksRef = useRef(deviceTracks);
  const importedTracksRef = useRef(importedTracks);
  useEffect(() => { deviceTracksRef.current = deviceTracks; }, [deviceTracks]);
  useEffect(() => { importedTracksRef.current = importedTracks; }, [importedTracks]);
  const [permissionState, setPermissionState] = useState<
    'idle' | 'granted' | 'denied' | 'unsupported'
  >('idle');
  const [scanMessage, setScanMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const [liked, playlists, recent, imported, searches, device, preferences] = await Promise.all([
        StorageService.getLikedIds(),
        StorageService.getCustomPlaylists(),
        StorageService.getRecentlyPlayed(),
        StorageService.getImportedTracks(),
        StorageService.getRecentSearches(),
        StorageService.getDeviceTracks(),
        StorageService.getLibrarySettings(),
      ]);
      if (!active) return;
      setLikedIds(liked);
      setCustomPlaylists(playlists);
      setRecentlyPlayedIds(recent);
      setImportedTracks(imported);
      setDeviceTracks(device);
      setSettings(preferences);
      setRecentSearches(searches);
      setIsHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<LibrarySettings>) => {
    setSettings((previous) => ({ ...previous, ...patch }));
  }, []);

  useEffect(() => {
    if (isHydrated) void StorageService.setLibrarySettings(settings);
  }, [isHydrated, settings]);

  const folders = useMemo(() => {
    const counts = new Map<string, number>();
    for (const track of deviceTracks) {
      const folder = track.folder ?? 'Device Audio';
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
    return [...counts].map(([path, count]) => ({ path, count })).sort((a, b) => a.path.localeCompare(b.path));
  }, [deviceTracks]);

  const demoTracks = useMemo(() => settings.showDemoMusic ? DEMO_TRACKS : [], [settings.showDemoMusic]);
  const curatedPlaylists = useMemo(() => settings.showDemoMusic ? CURATED_PLAYLISTS : [], [settings.showDemoMusic]);

  const allTracks = useMemo(() => {
    const seenIds = new Set<string>();
    const seenUris = new Set<string>();
    const combined: Track[] = [];

    for (const raw of [...importedTracks, ...deviceTracks, ...demoTracks]) {
      if (!isTrackVisible(raw, settings)) continue;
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
  }, [importedTracks, deviceTracks, durationOverrides, demoTracks, settings]);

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
      description: 'Audio tracks scanned from your phone or imported, including WebM and other video-labelled containers.',
      trackIds: localTracks.map((t) => t.id),
      isSystem: true,
      accentColor: '#0096C7',
      secondaryColor: '#1ED760',
      createdAt: 0,
    };
    return [likedPlaylist, devicePlaylist];
  }, [likedIds, localTracks]);

  const allPlaylists = useMemo(
    () => [...systemPlaylists, ...customPlaylists, ...curatedPlaylists],
    [systemPlaylists, customPlaylists, curatedPlaylists],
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
      if (id.startsWith('folder:')) {
        const path = decodeURIComponent(id.slice(7));
        const matching = deviceTracks.filter((track) => (track.folder ?? 'Device Audio') === path);
        return { id, title: path.split('/').filter(Boolean).pop() ?? path, subtitle: 'Device Folder',
          description: path, trackIds: matching.map((track) => track.id), isSystem: true,
          accentColor: '#0096C7', secondaryColor: '#1ED760', createdAt: 0 };
      }
      return allPlaylists.find((p) => p.id === id);
    },
    [allPlaylists, allTracks, recentlyPlayedIds, deviceTracks],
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

  const runScan = useCallback(async (requestPermission: boolean) => {
    if (!isHydrated || scanController.current) return;
    const controller = new AbortController();
    scanController.current = controller;
    setIsScanning(true);
    setScanMessage(null);
    try {
      const res = await scanDeviceAudioAsync({ signal: controller.signal,
        previous: deviceTracksRef.current, requestPermission, onProgress: setScanProgress });
      if (res.completed && !controller.signal.aborted) {
        const next = reconcileDeviceTracks(deviceTracksRef.current, res.tracks);
        deviceTracksRef.current = next;
        setDeviceTracks(next);
        await StorageService.setDeviceTracks(next);
        const before = importedTracksRef.current;
        const imports = await checkImportedTracks(before);
        if (!importBusy.current && importedTracksRef.current === before) {
          importedTracksRef.current = imports;
          setImportedTracks(imports);
          await StorageService.setImportedTracks(imports);
        }
      }
      if (!controller.signal.aborted) setPermissionState(res.permissionStatus);
      setScanMessage(res.message);
    } catch (error) {
      setScanMessage(error instanceof Error ? error.message : 'Unable to refresh audio library.');
    } finally {
      scanController.current = null;
      setIsScanning(false);
      setScanProgress(null);
    }
  }, [isHydrated]);

  const scanDeviceMusic = useCallback(() => runScan(true), [runScan]);
  const cancelScan = useCallback(() => {
    scanCancelEpoch.current++;
    scanController.current?.abort();
    setScanMessage('Cancelling scan…');
  }, []);

  // Refresh saved libraries without showing permission dialogs. Debounce MediaStore changes.
  useEffect(() => {
    if (!isHydrated || !settings.autoRefresh || Platform.OS === 'web') return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const epoch = scanCancelEpoch.current;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!active || epoch !== scanCancelEpoch.current) return;
        if (scanController.current) { refresh(); return; }
        void hasDeviceMediaPermissionAsync().then((granted) => {
          if (!active) return;
          if (granted) { void runScan(false); return; }
          setPermissionState('denied');
          setDeviceTracks((tracks) => tracks.map((track) => ({ ...track, available: false })));
          const before = importedTracksRef.current;
          void checkImportedTracks(before).then((imports) => {
            if (active && !importBusy.current && importedTracksRef.current === before) {
              importedTracksRef.current = imports;
              setImportedTracks(imports);
              void StorageService.setImportedTracks(imports).catch(() => {});
            }
          }).catch(() => {});
        }).catch(() => {});
      }, 1500);
    };
    refresh();
    const media = MediaLibrary.addListener(refresh);
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => { active = false; clearTimeout(timer); media.remove(); app.remove(); };
  }, [isHydrated, settings.autoRefresh, runScan]);

  useEffect(() => () => scanController.current?.abort(), []);

  const importAudioFiles = useCallback(async () => {
    if (importBusy.current || !isHydrated) return [];
    importBusy.current = true;
    setIsImporting(true);
    try {
      const result = await pickAudioFilesAsync();
      const picked = result.tracks;
      const skippedMessage = result.skippedCount ? ` ${result.skippedCount} files were unreadable or had no identifiable audio stream.` : '';
      if (picked.length > 0) {
        const prev = importedTracksRef.current;
        const existingIds = new Set(prev.map((track) => track.id));
        const existingUris = new Set(
          prev
            .map((t) => (typeof t.audioSource === 'object' ? t.audioSource.uri : ''))
            .filter(Boolean),
        );
        const fresh = picked.filter(
          (p) => typeof p.audioSource === 'object' && !existingIds.has(p.id) && !existingUris.has(p.audioSource.uri ?? ''),
        );
        const next = [...fresh, ...prev];
        importedTracksRef.current = next;
        setImportedTracks(next);
        await StorageService.setImportedTracks(next);
        setScanMessage(
          `Imported ${fresh.length} new audio ${fresh.length === 1 ? 'file' : 'files'} into library.${skippedMessage}`,
        );
      }
      else if (!result.canceled) setScanMessage(`No audio files imported.${skippedMessage}`);
      return picked;
    } catch (error) {
      setScanMessage(error instanceof Error ? error.message : 'Unable to import audio files.');
      return [];
    } finally {
      importBusy.current = false;
      setIsImporting(false);
    }
  }, [isHydrated]);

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
      demoTracks,
      deviceTracks,
      importedTracks,
      localTracks,
      likedIds,
      likedTracks,
      recentlyPlayedIds,
      recentTracks,
      curatedPlaylists,
      customPlaylists,
      allPlaylists,
      recentSearches,
      isScanning,
      isImporting,
      scanProgress,
      cancelScan,
      settings,
      updateSettings,
      folders,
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
      isImporting,
      scanProgress,
      cancelScan,
      settings,
      updateSettings,
      folders,
      demoTracks,
      curatedPlaylists,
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
