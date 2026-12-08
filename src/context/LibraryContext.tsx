import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as MediaLibrary from 'expo-media-library';

import { DEVICE_COLOR_PALETTES } from '@/data/catalog';
import {
  checkImportedTracks,
  enrichTracksMetadataAsync,
  hasDeviceMediaPermissionAsync,
  isVideoMediaUri,
  pickAudioFilesAsync,
  scanDeviceAudioAsync,
} from '@/services/deviceLibrary';
import {
  DEFAULT_LIBRARY_SETTINGS,
  getFolderDisplayName,
  groupTracksByFolder,
  isTrackVisible,
  normalizeFolderPath,
  reconcileDeviceTracks,
} from '@/services/libraryRules';
import { StorageService } from '@/services/storage';
import type { FolderGroup, LibrarySettings, Playlist, ScanProgress, Track } from '@/types/music';

interface LibraryContextValue {
  isHydrated: boolean;
  allTracks: Track[];
  deviceTracks: Track[];
  importedTracks: Track[];
  localTracks: Track[];
  likedIds: string[];
  likedTracks: Track[];
  recentlyPlayedIds: string[];
  recentTracks: Track[];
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
  visibleFolders: FolderGroup[];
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
  toggleTrackInPlaylist: (playlistId: string, trackId: string) => void;
  addTracksToPlaylist: (playlistId: string, trackIds: string[]) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  addRecentSearch: (term: string) => void;
  clearRecentSearches: () => void;
  scanDeviceMusic: () => Promise<void>;
  importAudioFiles: () => Promise<Track[]>;
  updateTrackDuration: (trackId: string, duration: number) => void;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

const isDemoId = (id: string) => id.startsWith('demo-');

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const [isHydrated, setIsHydrated] = useState(false);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [customPlaylists, setCustomPlaylists] = useState<Playlist[]>([]);
  const [recentlyPlayedIds, setRecentlyPlayedIds] = useState<string[]>([]);
  const [deviceTracks, setDeviceTracks] = useState<Track[]>([]);
  const [importedTracks, setImportedTracks] = useState<Track[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [durationOverrides, setDurationOverrides] = useState<Record<string, number>>({});
  const [isScanning, setIsScanning] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);
  const [settings, setSettings] = useState<LibrarySettings>(DEFAULT_LIBRARY_SETTINGS);
  const scanController = useRef<AbortController | null>(null);
  const enrichController = useRef<AbortController | null>(null);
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

      const cleanLiked = liked.filter((id) => !isDemoId(id));
      const cleanRecent = recent.filter((id) => !isDemoId(id));
      let playlistsModified = false;
      const cleanPlaylists = playlists.map((pl) => {
        const filteredIds = pl.trackIds.filter((id) => !isDemoId(id));
        if (filteredIds.length !== pl.trackIds.length) {
          playlistsModified = true;
          return { ...pl, trackIds: filteredIds };
        }
        return pl;
      });

      if (cleanLiked.length !== liked.length) {
        void StorageService.setLikedIds(cleanLiked);
      }
      if (cleanRecent.length !== recent.length) {
        void StorageService.setRecentlyPlayed(cleanRecent);
      }
      if (playlistsModified) {
        void StorageService.setCustomPlaylists(cleanPlaylists);
      }

      const cleanDevice = device.filter(
        (t) => !(typeof t.audioSource === 'object' && isVideoMediaUri(t.audioSource?.uri)),
      );
      if (cleanDevice.length !== device.length) {
        void StorageService.setDeviceTracks(cleanDevice);
      }

      setLikedIds(cleanLiked);
      setCustomPlaylists(cleanPlaylists);
      setRecentlyPlayedIds(cleanRecent);
      setImportedTracks(imported);
      setDeviceTracks(cleanDevice);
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
      const folder = normalizeFolderPath(track.folder);
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
    return [...counts]
      .map(([path, count]) => ({ path, count }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [deviceTracks]);

  const allTracks = useMemo(() => {
    const seenIds = new Set<string>();
    const seenUris = new Set<string>();
    const combined: Track[] = [];

    for (const raw of [...importedTracks, ...deviceTracks]) {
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
  }, [importedTracks, deviceTracks, durationOverrides, settings]);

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

  const visibleFolders = useMemo(
    () => groupTracksByFolder(localTracks),
    [localTracks],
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

  const hydratedCustomPlaylists = useMemo(
    () =>
      customPlaylists.map((pl) => {
        if (pl.coverArtwork) return pl;
        const firstArt = pl.trackIds
          .map((id) => trackMap.get(id)?.artwork)
          .find((art) => Boolean(art));
        return firstArt ? { ...pl, coverArtwork: firstArt } : pl;
      }),
    [customPlaylists, trackMap],
  );

  const systemPlaylists = useMemo<Playlist[]>(() => {
    const likedPlaylist: Playlist = {
      id: 'liked',
      title: 'Liked Songs',
      subtitle: 'Favorites • Always Ready',
      description: 'All the tracks you hearted across your device library.',
      trackIds: likedTracks.map((t) => t.id),
      isSystem: true,
      accentColor: '#4F359B',
      secondaryColor: '#1ED760',
      coverArtwork: likedTracks[0]?.artwork ?? null,
      createdAt: 0,
    };
    const devicePlaylist: Playlist = {
      id: 'device',
      title: 'On-Device Audio',
      subtitle: 'Local Storage & Imported',
      description: 'Audio tracks scanned from your phone or imported directly.',
      trackIds: localTracks.map((t) => t.id),
      isSystem: true,
      accentColor: '#0096C7',
      secondaryColor: '#1ED760',
      coverArtwork: localTracks.find((t) => Boolean(t.artwork))?.artwork ?? null,
      createdAt: 0,
    };
    return [likedPlaylist, devicePlaylist];
  }, [likedTracks, localTracks]);

  const allPlaylists = useMemo(
    () => [...systemPlaylists, ...hydratedCustomPlaylists],
    [systemPlaylists, hydratedCustomPlaylists],
  );

  const isLiked = useCallback((trackId: string) => likedSet.has(trackId), [likedSet]);

  const toggleLike = useCallback((trackId: string) => {
    setLikedIds((prev) => {
      const exists = prev.includes(trackId);
      const next = exists ? prev.filter((id) => id !== trackId) : [trackId, ...prev];
      return next;
    });
  }, []);

  useEffect(() => {
    if (isHydrated) void StorageService.setLikedIds(likedIds);
  }, [isHydrated, likedIds]);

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
          coverArtwork: recentTracks[0]?.artwork ?? null,
          createdAt: 0,
        };
      }
      if (id === 'all') {
        return {
          id: 'all',
          title: 'All Music',
          subtitle: 'Complete Library',
          description: 'Every scanned and imported song in your library.',
          trackIds: allTracks.map((t) => t.id),
          isSystem: true,
          accentColor: '#1ED760',
          secondaryColor: '#0096C7',
          coverArtwork: allTracks.find((t) => Boolean(t.artwork))?.artwork ?? null,
          createdAt: 0,
        };
      }
      if (id.startsWith('folder:')) {
        const decoded = decodeURIComponent(id.slice(7));
        const normalized = normalizeFolderPath(decoded);
        const matching = localTracks.filter(
          (track) => normalizeFolderPath(track.folder) === normalized,
        );
        const artworkTrack = matching.find((t) => Boolean(t.artwork)) ?? matching[0];
        return {
          id,
          title: getFolderDisplayName(normalized),
          subtitle: 'Android Storage Folder',
          description: normalized,
          trackIds: matching.map((track) => track.id),
          isSystem: true,
          accentColor: artworkTrack?.primaryColor ?? '#0096C7',
          secondaryColor: artworkTrack?.secondaryColor ?? '#1ED760',
          coverArtwork: artworkTrack?.artwork ?? null,
          createdAt: 0,
        };
      }
      return allPlaylists.find((p) => p.id === id);
    },
    [allPlaylists, allTracks, localTracks, recentTracks, recentlyPlayedIds],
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

  const toggleTrackInPlaylist = useCallback((playlistId: string, trackId: string) => {
    setCustomPlaylists((prev) => {
      const next = prev.map((p) => {
        if (p.id !== playlistId) return p;
        const exists = p.trackIds.includes(trackId);
        return {
          ...p,
          trackIds: exists
            ? p.trackIds.filter((id) => id !== trackId)
            : [...p.trackIds, trackId],
        };
      });
      StorageService.setCustomPlaylists(next);
      return next;
    });
  }, []);

  const addTracksToPlaylist = useCallback((playlistId: string, trackIds: string[]) => {
    if (trackIds.length === 0) return;
    setCustomPlaylists((prev) => {
      const next = prev.map((p) => {
        if (p.id !== playlistId) return p;
        const existing = new Set(p.trackIds);
        const fresh = trackIds.filter((id) => !existing.has(id));
        if (fresh.length === 0) return p;
        return { ...p, trackIds: [...p.trackIds, ...fresh] };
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
    enrichController.current?.abort();
    enrichController.current = null;
    const controller = new AbortController();
    scanController.current = controller;
    setIsScanning(true);
    setScanMessage(null);
    try {
      const res = await scanDeviceAudioAsync({ signal: controller.signal,
        previous: deviceTracksRef.current, requestPermission, onProgress: setScanProgress });
      if (res.completed && !controller.signal.aborted) {
        const reconciled = reconcileDeviceTracks(deviceTracksRef.current, res.tracks);
        const next = reconciled.filter(
          (t) => !(typeof t.audioSource === 'object' && isVideoMediaUri(t.audioSource?.uri)),
        );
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

        const bgController = new AbortController();
        enrichController.current = bgController;
        void enrichTracksMetadataAsync(next, {
          signal: bgController.signal,
          onBatch: (updates) => {
            if (bgController.signal.aborted || scanController.current) return;
            setDeviceTracks((prev) => {
              const updated = prev.map((t) => {
                const patch = updates.get(t.id);
                return patch ? { ...t, ...patch } : t;
              });
              deviceTracksRef.current = updated;
              void StorageService.setDeviceTracks(updated).catch(() => {});
              return updated;
            });
          },
        }).finally(() => {
          if (enrichController.current === bgController) {
            enrichController.current = null;
          }
        });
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
    enrichController.current?.abort();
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

  useEffect(() => () => {
    scanController.current?.abort();
    enrichController.current?.abort();
  }, []);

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
      deviceTracks,
      importedTracks,
      localTracks,
      likedIds,
      likedTracks,
      recentlyPlayedIds,
      recentTracks,
      customPlaylists: hydratedCustomPlaylists,
      allPlaylists,
      recentSearches,
      isScanning,
      isImporting,
      scanProgress,
      cancelScan,
      settings,
      updateSettings,
      folders,
      visibleFolders,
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
      toggleTrackInPlaylist,
      addTracksToPlaylist,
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
      hydratedCustomPlaylists,
      allPlaylists,
      recentSearches,
      isScanning,
      isImporting,
      scanProgress,
      cancelScan,
      settings,
      updateSettings,
      folders,
      visibleFolders,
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
      toggleTrackInPlaylist,
      addTracksToPlaylist,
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
