import {
  setAudioModeAsync,
  useAudioPlaylist,
  useAudioPlaylistStatus,
  type AudioPlaylistLoopMode,
} from 'expo-audio';
import * as Haptics from 'expo-haptics';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';

import { useLibrary } from '@/context/LibraryContext';
import { resolvePlaybackSession } from '@/services/playbackSession';
import { StorageService, type PlaybackSession } from '@/services/storage';
import type { EqPresetId, RepeatMode, SleepTimerOption, Track } from '@/types/music';

interface PlayerContextValue {
  currentTrack: Track | null;
  queue: Track[];
  currentIndex: number;
  sourceLabel: string;
  isPlaying: boolean;
  isBuffering: boolean;
  isLoaded: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackRate: number;
  volume: number;
  eqPreset: EqPresetId;
  sleepTimer: SleepTimerOption;
  sleepRemainingSec: number | null;
  error: string | null;
  playTrack: (track: Track, list?: Track[], sourceLabel?: string) => void;
  playList: (tracks: Track[], startIndex?: number, sourceLabel?: string, shuffled?: boolean) => void;
  togglePlayPause: () => void;
  playNext: (autoAdvance?: boolean) => void;
  playPrevious: (skipToPreviousTrack?: boolean) => void;
  setVoiceDucked: (ducked: boolean) => void;
  seekTo: (seconds: number) => void;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  addToQueue: (track: Track) => void;
  playNextInQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  moveQueueItem: (fromIndex: number, toIndex: number) => void;
  replaceUpcomingQueue: (upcomingTracks: Track[]) => void;
  setCustomQueue: (tracks: Track[], startPlaying?: boolean, label?: string) => void;
  clearUpcomingQueue: () => void;
  setPlaybackRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  setEqPreset: (preset: EqPresetId) => void;
  setSleepTimer: (option: SleepTimerOption) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function triggerHaptic() {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

function repeatToLoopMode(mode: RepeatMode): AudioPlaylistLoopMode {
  if (mode === 'one') return 'single';
  if (mode === 'all') return 'all';
  return 'none';
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const { recordPlay, updateTrackDuration, isHydrated, allTracks } = useLibrary();

  const playlist = useAudioPlaylist({
    sources: [],
    updateInterval: 250,
    loop: 'all',
  });
  const status = useAudioPlaylistStatus(playlist);

  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [hasActivatedTrack, setHasActivatedTrack] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('Resonance Featured');
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [playbackRate, setPlaybackRateState] = useState(1.0);
  const [volume, setVolumeState] = useState(1.0);
  const voiceDuckedRef = useRef(false);
  const volumeRef = useRef(volume);
  const setVoiceDucked = useCallback((ducked: boolean) => {
    voiceDuckedRef.current = ducked;
    try { Reflect.set(playlist, 'volume', volumeRef.current * (ducked ? 0.2 : 1)); } catch { /* Playlist may be unloading. */ }
  }, [playlist]);
  const [eqPreset, setEqPresetState] = useState<EqPresetId>('flat');
  const [sleepTimer, setSleepTimerState] = useState<SleepTimerOption>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const unshuffledQueueRef = useRef<Track[]>([]);
  const finishHandledRef = useRef(false);
  const prefsLoadedRef = useRef(false);
  const interactedRef = useRef(false);
  const restoreStartedRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const restoreSeekBusyRef = useRef(false);
  const lockScreenActiveRef = useRef(false);
  const syncingNativeRef = useRef(false);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [sessionReady, setSessionReady] = useState(false);
  const sessionRef = useRef<PlaybackSession | null>(null);
  const libraryRef = useRef(allTracks);
  const queueStateRef = useRef({ queue, currentIndex });
  const audioSettingsRef = useRef({ volume, playbackRate, repeatMode });

  useEffect(() => {
    libraryRef.current = allTracks;
  }, [allTracks]);

  useEffect(() => {
    queueStateRef.current = { queue, currentIndex };
  }, [queue, currentIndex]);

  useEffect(() => {
    audioSettingsRef.current = { volume, playbackRate, repeatMode };
  }, [volume, playbackRate, repeatMode]);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, []);

  const currentTrack = useMemo(
    () => (hasActivatedTrack ? queue[currentIndex] ?? null : queue[0] ?? null),
    [hasActivatedTrack, queue, currentIndex],
  );

  const runSuppressed = useCallback((fn: () => void) => {
    syncingNativeRef.current = true;
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    try {
      fn();
    } finally {
      syncTimerRef.current = setTimeout(() => {
        syncingNativeRef.current = false;
      }, 150);
    }
  }, []);

  const syncLockScreen = useCallback(
    (track: Track) => {
      const metadata = {
        title: track.title,
        artist: track.artist,
        albumTitle: track.album,
        artworkUrl: typeof track.artwork === 'string' ? track.artwork : undefined,
      };
      try {
        if (!lockScreenActiveRef.current) {
          playlist.setActiveForLockScreen(true, metadata, {
            showNextTrack: true,
            showPreviousTrack: true,
          });
          lockScreenActiveRef.current = true;
        } else {
          playlist.updateLockScreenMetadata(metadata);
        }
      } catch {
        // Lock screen controls unavailable on web or before service binds
      }
    },
    [playlist],
  );

  const applyAudioProps = useCallback(
    (vol: number, rate: number, loop: RepeatMode) => {
      try {
        Reflect.set(playlist, 'volume', vol * (voiceDuckedRef.current ? 0.2 : 1));
        Reflect.set(playlist, 'playbackRate', rate);
        Reflect.set(playlist, 'loop', repeatToLoopMode(loop));
      } catch {
        // Playlist may not be ready yet
      }
    },
    [playlist],
  );

  const loadNativeQueue = useCallback(
    (tracks: Track[], targetIndex: number, autoPlay: boolean) => {
      if (tracks.length === 0) return;
      const safeIndex = Math.max(0, Math.min(targetIndex, tracks.length - 1));
      const targetTrack = tracks[safeIndex];
      const { volume: vol, playbackRate: rate, repeatMode: mode } = audioSettingsRef.current;

      runSuppressed(() => {
        playlist.clear();
        for (const item of tracks) {
          playlist.add(item.audioSource);
        }
        playlist.skipTo(safeIndex);
        applyAudioProps(vol, rate, mode);
        syncLockScreen(targetTrack);
        if (autoPlay) {
          playlist.play();
        } else {
          playlist.pause();
        }
      });
    },
    [playlist, runSuppressed, applyAudioProps, syncLockScreen],
  );

  // Restore a paused session after the library is hydrated; never autoplay on launch.
  useEffect(() => {
    if (!isHydrated || restoreStartedRef.current) return;
    restoreStartedRef.current = true;
    let active = true;
    void StorageService.getPlaybackSession().then((saved) => {
      if (!active || interactedRef.current) {
        if (active) setSessionReady(true);
        return;
      }
      const { queue: restored, index, position, unshuffled } = resolvePlaybackSession(
        saved,
        libraryRef.current,
      );
      setQueue(restored);
      setCurrentIndex(index);
      unshuffledQueueRef.current = unshuffled;
      if (saved && restored.length > 0) {
        setSourceLabel(saved.sourceLabel);
        pendingSeekRef.current = position;
        try {
          loadNativeQueue(restored, index, false);
          setHasActivatedTrack(true);
        } catch {
          pendingSeekRef.current = null;
        }
      }
      setSessionReady(true);
    });
    return () => {
      active = false;
    };
  }, [isHydrated, loadNativeQueue]);

  useEffect(() => {
    if (!status.isLoaded || pendingSeekRef.current === null || restoreSeekBusyRef.current) return;
    const position = pendingSeekRef.current;
    restoreSeekBusyRef.current = true;
    const { volume: vol, playbackRate: rate, repeatMode: mode } = audioSettingsRef.current;
    applyAudioProps(vol, rate, mode);
    void playlist
      .seekTo(status.duration > 0 ? Math.min(position, status.duration) : position)
      .catch(() => {})
      .finally(() => {
        if (pendingSeekRef.current === position) pendingSeekRef.current = null;
        restoreSeekBusyRef.current = false;
      });
  }, [status.isLoaded, status.duration, playlist, applyAudioProps]);

  useEffect(() => {
    // Reconcile settings changes, refreshed metadata, and files removed from storage.
    if (!sessionReady) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const visible = new Map(
        allTracks.filter((track) => track.available !== false).map((track) => [track.id, track]),
      );
      const { queue: previous, currentIndex: previousIndex } = queueStateRef.current;
      const next = previous
        .map((track) => visible.get(track.id))
        .filter((track): track is Track => Boolean(track));
      const activeId = previous[previousIndex]?.id;
      const before = previous.slice(0, previousIndex).filter((track) => visible.has(track.id)).length;
      const index =
        next[before]?.id === activeId ? before : next.findIndex((track) => track.id === activeId);

      if (index < 0 && activeId) {
        runSuppressed(() => {
          playlist.pause();
          playlist.clear();
          try {
            playlist.clearLockScreenControls();
          } catch {
            // Ignore
          }
          lockScreenActiveRef.current = false;
        });
        setHasActivatedTrack(false);
        setCurrentIndex(0);
      } else if (index >= 0) {
        const removedIndices: number[] = [];
        previous.forEach((track, idx) => {
          if (!visible.has(track.id)) removedIndices.push(idx);
        });
        if (removedIndices.length > 0) {
          runSuppressed(() => {
            for (let i = removedIndices.length - 1; i >= 0; i--) {
              playlist.remove(removedIndices[i]);
            }
          });
        }
        setCurrentIndex(index);
        if (next[index]) {
          syncLockScreen(next[index]);
        }
      }
      setQueue(next);
      unshuffledQueueRef.current = unshuffledQueueRef.current
        .map((track) => visible.get(track.id))
        .filter((track): track is Track => Boolean(track));
    });
    return () => {
      active = false;
    };
  }, [allTracks, sessionReady, playlist, runSuppressed, syncLockScreen]);

  const queueIds = useMemo(() => queue.map((track) => track.id), [queue]);
  useEffect(() => {
    sessionRef.current =
      sessionReady && hasActivatedTrack && currentTrack
        ? {
            queueIds,
            unshuffledIds: unshuffledQueueRef.current.map((track) => track.id),
            currentTrackId: currentTrack.id,
            currentIndex,
            position: pendingSeekRef.current ?? status.currentTime,
            sourceLabel,
          }
        : null;
  }, [sessionReady, hasActivatedTrack, currentTrack, queueIds, currentIndex, status.currentTime, sourceLabel]);

  useEffect(() => {
    if (!sessionReady) return;
    const save = () => {
      void StorageService.setPlaybackSession(sessionRef.current).catch(() => {});
    };
    save();
    const interval = setInterval(save, 5000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') save();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
      save();
    };
  }, [sessionReady, queue, currentIndex, sourceLabel, hasActivatedTrack]);

  // Configure background audio mode for Android & iOS
  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch(() => {});
  }, []);

  // Load persisted player prefs
  useEffect(() => {
    let mounted = true;
    StorageService.getPlayerPrefs().then((prefs) => {
      if (!mounted) return;
      setShuffle(prefs.shuffle);
      setRepeatMode(prefs.repeatMode);
      setEqPresetState(prefs.eqPreset);
      setPlaybackRateState(prefs.playbackRate);
      setVolumeState(prefs.volume);
      volumeRef.current = prefs.volume;
      applyAudioProps(prefs.volume, prefs.playbackRate, prefs.repeatMode);
      prefsLoadedRef.current = true;
    });
    return () => {
      mounted = false;
    };
  }, [applyAudioProps]);

  const persistPrefs = useCallback(
    (
      patch: Partial<{
        shuffle: boolean;
        repeatMode: RepeatMode;
        eqPreset: EqPresetId;
        playbackRate: number;
        volume: number;
      }>,
    ) => {
      if (!prefsLoadedRef.current) return;
      StorageService.setPlayerPrefs({
        shuffle: patch.shuffle ?? shuffle,
        repeatMode: patch.repeatMode ?? repeatMode,
        eqPreset: patch.eqPreset ?? eqPreset,
        playbackRate: patch.playbackRate ?? playbackRate,
        volume: patch.volume ?? volume,
      });
    },
    [shuffle, repeatMode, eqPreset, playbackRate, volume],
  );

  // Sync discovered duration back into library for local tracks
  useEffect(() => {
    if (
      currentTrack &&
      status.duration > 0 &&
      (!currentTrack.duration || currentTrack.duration <= 0)
    ) {
      updateTrackDuration(currentTrack.id, status.duration);
    }
  }, [currentTrack, status.duration, updateTrackDuration]);

  const startQueueAt = useCallback(
    (tracks: Track[], targetIdx: number) => {
      const track = tracks[targetIdx];
      if (!track || track.available === false) return;
      interactedRef.current = true;
      pendingSeekRef.current = null;
      finishHandledRef.current = false;
      setPlaybackError(null);
      try {
        loadNativeQueue(tracks, targetIdx, true);
      } catch {
        try {
          playlist.play();
        } catch {
          // Handled via status/error listener
        }
      }
      setHasActivatedTrack(true);
      recordPlay(track.id);
    },
    [loadNativeQueue, playlist, recordPlay],
  );

  const playTrack = useCallback(
    (track: Track, list?: Track[], label?: string) => {
      triggerHaptic();
      if (track.available === false) return;
      const baseList = (list && list.length > 0 ? list : [track]).filter(
        (item) => item.available !== false,
      );
      unshuffledQueueRef.current = baseList;

      let nextQueue = baseList;
      let targetIdx = 0;
      if (shuffle && baseList.length > 1) {
        const rest = shuffleArray(baseList.filter((t) => t.id !== track.id));
        nextQueue = [track, ...rest];
        targetIdx = 0;
      } else {
        const idx = baseList.findIndex((t) => t.id === track.id);
        targetIdx = idx >= 0 ? idx : 0;
      }

      setQueue(nextQueue);
      setCurrentIndex(targetIdx);
      if (label) setSourceLabel(label);
      startQueueAt(nextQueue, targetIdx);
    },
    [shuffle, startQueueAt],
  );

  const playList = useCallback(
    (tracks: Track[], startIndex = 0, label?: string, forceShuffle?: boolean) => {
      const selectedId = tracks[startIndex]?.id;
      const availableTracks = tracks.filter((track) => track.available !== false);
      const resolvedStart = Math.max(
        0,
        availableTracks.findIndex((track) => track.id === selectedId),
      );
      if (availableTracks.length === 0) return;
      triggerHaptic();
      unshuffledQueueRef.current = availableTracks;
      const useShuffle = forceShuffle !== undefined ? forceShuffle : shuffle;
      if (forceShuffle !== undefined) {
        setShuffle(forceShuffle);
        persistPrefs({ shuffle: forceShuffle });
      }

      let nextQueue = availableTracks;
      let targetIdx = Math.max(0, Math.min(resolvedStart, availableTracks.length - 1));
      if (useShuffle && availableTracks.length > 1) {
        if (forceShuffle) {
          nextQueue = shuffleArray(availableTracks);
          targetIdx = 0;
        } else {
          const picked = availableTracks[targetIdx];
          nextQueue = [
            picked,
            ...shuffleArray(availableTracks.filter((t) => t.id !== picked.id)),
          ];
          targetIdx = 0;
        }
      }

      setQueue(nextQueue);
      setCurrentIndex(targetIdx);
      if (label) setSourceLabel(label);
      startQueueAt(nextQueue, targetIdx);
    },
    [shuffle, persistPrefs, startQueueAt],
  );

  const togglePlayPause = useCallback(() => {
    triggerHaptic();
    if (!hasActivatedTrack && currentTrack) {
      startQueueAt(queue, currentIndex);
      return;
    }
    if (status.playing) {
      playlist.pause();
    } else {
      if (status.duration > 0 && status.currentTime >= status.duration - 0.3) {
        playlist.seekTo(0).catch(() => {});
      }
      if (currentTrack) syncLockScreen(currentTrack);
      playlist.play();
    }
  }, [
    hasActivatedTrack,
    currentTrack,
    startQueueAt,
    queue,
    currentIndex,
    status.playing,
    status.duration,
    status.currentTime,
    playlist,
    syncLockScreen,
  ]);

  const playNext = useCallback(
    (autoAdvance = false) => {
      if (queue.length === 0) return;
      if (!autoAdvance) triggerHaptic();

      let nextIdx = -1;
      if (currentIndex + 1 < queue.length) {
        nextIdx = currentIndex + 1;
      } else if (repeatMode === 'all' || !autoAdvance) {
        nextIdx = 0;
      }

      if (nextIdx < 0) {
        playlist.pause();
        return;
      }

      const nextTrack = queue[nextIdx];
      if (!nextTrack) return;
      interactedRef.current = true;
      pendingSeekRef.current = null;
      finishHandledRef.current = false;
      setPlaybackError(null);
      setCurrentIndex(nextIdx);
      setHasActivatedTrack(true);
      runSuppressed(() => {
        playlist.skipTo(nextIdx);
        syncLockScreen(nextTrack);
        playlist.play();
      });
      recordPlay(nextTrack.id);
    },
    [queue, currentIndex, repeatMode, playlist, runSuppressed, syncLockScreen, recordPlay],
  );

  const playPrevious = useCallback((skipToPreviousTrack = false) => {
    if (queue.length === 0) return;
    triggerHaptic();
    if (!skipToPreviousTrack && status.currentTime > 3) {
      playlist.seekTo(0).catch(() => {});
      return;
    }
    const prevIdx = currentIndex > 0 ? currentIndex - 1 : queue.length - 1;
    const prevTrack = queue[prevIdx];
    if (!prevTrack) return;
    interactedRef.current = true;
    pendingSeekRef.current = null;
    finishHandledRef.current = false;
    setPlaybackError(null);
    setCurrentIndex(prevIdx);
    setHasActivatedTrack(true);
    runSuppressed(() => {
      playlist.skipTo(prevIdx);
      syncLockScreen(prevTrack);
      playlist.play();
    });
    recordPlay(prevTrack.id);
  }, [queue, status.currentTime, currentIndex, playlist, runSuppressed, syncLockScreen, recordPlay]);

  const seekTo = useCallback(
    (seconds: number) => {
      const finite = Number.isFinite(seconds) ? seconds : 0;
      const clamped = finite < 0.05 ? 0 : Math.max(0, finite);
      playlist.seekTo(clamped).catch(() => {});
    },
    [playlist],
  );

  const toggleShuffle = useCallback(() => {
    triggerHaptic();
    const { queue: activeQueue, currentIndex: activeIdx } = queueStateRef.current;
    const active = activeQueue[activeIdx];

    setShuffle((prev) => {
      const next = !prev;
      if (next && activeQueue.length > 1 && active) {
        const rest = shuffleArray(activeQueue.filter((_, idx) => idx !== activeIdx));
        const nextQueue = [active, ...rest];
        runSuppressed(() => {
          for (let i = activeQueue.length - 1; i > activeIdx; i--) playlist.remove(i);
          for (let i = activeIdx - 1; i >= 0; i--) playlist.remove(i);
          for (const item of rest) playlist.add(item.audioSource);
        });
        setQueue(nextQueue);
        setCurrentIndex(0);
      } else if (!next && unshuffledQueueRef.current.length > 0 && active) {
        const restored = unshuffledQueueRef.current;
        const foundIdx = restored.findIndex((t) => t.id === active.id);
        if (foundIdx >= 0) {
          runSuppressed(() => {
            for (let i = activeQueue.length - 1; i > activeIdx; i--) playlist.remove(i);
            for (let i = activeIdx - 1; i >= 0; i--) playlist.remove(i);
            for (let i = 0; i < foundIdx; i++) playlist.insert(restored[i].audioSource, i);
            for (let i = foundIdx + 1; i < restored.length; i++) {
              playlist.add(restored[i].audioSource);
            }
          });
          setQueue(restored);
          setCurrentIndex(foundIdx);
        }
      }
      persistPrefs({ shuffle: next });
      return next;
    });
  }, [playlist, runSuppressed, persistPrefs]);

  const cycleRepeatMode = useCallback(() => {
    triggerHaptic();
    setRepeatMode((prev) => {
      const next: RepeatMode = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
      try {
        Reflect.set(playlist, 'loop', repeatToLoopMode(next));
      } catch {
        // Ignore
      }
      persistPrefs({ repeatMode: next });
      return next;
    });
  }, [playlist, persistPrefs]);

  const addToQueue = useCallback(
    (track: Track) => {
      if (track.available === false) return;
      triggerHaptic();
      unshuffledQueueRef.current = [...unshuffledQueueRef.current, track];
      runSuppressed(() => {
        playlist.add(track.audioSource);
      });
      setQueue((prev) => [...prev, track]);
    },
    [playlist, runSuppressed],
  );

  const playNextInQueue = useCallback(
    (track: Track) => {
      if (track.available === false) return;
      triggerHaptic();
      const { queue: activeQueue, currentIndex: activeIdx } = queueStateRef.current;
      const original = [...unshuffledQueueRef.current];
      const activeOriginalIdx = original.findIndex(
        (item) => item.id === activeQueue[activeIdx]?.id,
      );
      original.splice(activeOriginalIdx + 1, 0, track);
      unshuffledQueueRef.current = original;

      const insertAt = activeQueue.length === 0 ? 0 : activeIdx + 1;
      runSuppressed(() => {
        playlist.insert(track.audioSource, insertAt);
      });
      setQueue((prev) => {
        if (prev.length === 0) return [track];
        const copy = [...prev];
        copy.splice(activeIdx + 1, 0, track);
        return copy;
      });
    },
    [playlist, runSuppressed],
  );

  const removeFromQueue = useCallback(
    (index: number) => {
      if (index === currentIndex || index < 0 || index >= queue.length) return;
      runSuppressed(() => {
        playlist.remove(index);
      });
      setQueue((prev) => prev.filter((_, i) => i !== index));
      if (index < currentIndex) {
        setCurrentIndex((c) => Math.max(0, c - 1));
      }
    },
    [currentIndex, queue.length, playlist, runSuppressed],
  );

  const moveQueueItem = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= queue.length ||
        toIndex >= queue.length ||
        fromIndex === currentIndex ||
        toIndex === currentIndex
      ) {
        return;
      }
      const movedTrack = queue[fromIndex];
      if (!movedTrack) return;
      runSuppressed(() => {
        playlist.remove(fromIndex);
        playlist.insert(movedTrack.audioSource, toIndex);
      });
      setQueue((prev) => {
        const copy = [...prev];
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, moved);
        if (!shuffle) {
          unshuffledQueueRef.current = copy;
        }
        return copy;
      });
    },
    [queue, currentIndex, shuffle, playlist, runSuppressed],
  );

  const replaceUpcomingQueue = useCallback(
    (upcomingTracks: Track[]) => {
      const availableUpcoming = upcomingTracks.filter((track) => track.available !== false);
      const { queue: activeQueue, currentIndex: activeIdx } = queueStateRef.current;

      if (!hasActivatedTrack || activeQueue.length === 0) {
        unshuffledQueueRef.current = availableUpcoming;
        if (availableUpcoming.length > 0) {
          loadNativeQueue(availableUpcoming, 0, false);
        } else {
          runSuppressed(() => {
            playlist.clear();
          });
        }
        setQueue(availableUpcoming);
        setCurrentIndex(0);
        return;
      }

      runSuppressed(() => {
        for (let i = activeQueue.length - 1; i > activeIdx; i--) {
          playlist.remove(i);
        }
        for (const item of availableUpcoming) {
          playlist.add(item.audioSource);
        }
      });

      const head = activeQueue.slice(0, activeIdx + 1);
      const nextQueue = [...head, ...availableUpcoming];
      if (!shuffle) {
        unshuffledQueueRef.current = nextQueue;
      }
      setQueue(nextQueue);
    },
    [hasActivatedTrack, shuffle, loadNativeQueue, runSuppressed, playlist],
  );

  const setCustomQueue = useCallback(
    (tracks: Track[], startPlaying = true, label?: string) => {
      const available = tracks.filter((track) => track.available !== false);
      if (available.length === 0) return;
      triggerHaptic();
      if (shuffle) {
        setShuffle(false);
        persistPrefs({ shuffle: false });
      }
      if (startPlaying || !hasActivatedTrack || queue.length === 0) {
        unshuffledQueueRef.current = available;
        setQueue(available);
        setCurrentIndex(0);
        if (label) setSourceLabel(label);
        startQueueAt(available, 0);
      } else {
        replaceUpcomingQueue(available);
      }
    },
    [shuffle, persistPrefs, hasActivatedTrack, queue.length, startQueueAt, replaceUpcomingQueue],
  );

  const clearUpcomingQueue = useCallback(() => {
    const { queue: activeQueue, currentIndex: activeIdx } = queueStateRef.current;
    runSuppressed(() => {
      for (let i = activeQueue.length - 1; i > activeIdx; i--) {
        playlist.remove(i);
      }
    });
    setQueue((prev) => prev.slice(0, activeIdx + 1));
  }, [playlist, runSuppressed]);

  const setPlaybackRate = useCallback(
    (rate: number) => {
      const clamped = Math.max(0.5, Math.min(2.0, rate));
      setPlaybackRateState(clamped);
      try {
        Reflect.set(playlist, 'playbackRate', clamped);
      } catch {
        // Ignore if source not yet loaded
      }
      persistPrefs({ playbackRate: clamped });
    },
    [playlist, persistPrefs],
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      setVolumeState(clamped);
      volumeRef.current = clamped;
      try {
        Reflect.set(playlist, 'volume', clamped * (voiceDuckedRef.current ? 0.2 : 1));
      } catch {
        // Ignore if source not yet loaded
      }
      persistPrefs({ volume: clamped });
    },
    [playlist, persistPrefs],
  );

  const setEqPreset = useCallback(
    (preset: EqPresetId) => {
      triggerHaptic();
      setEqPresetState(preset);
      persistPrefs({ eqPreset: preset });
    },
    [persistPrefs],
  );

  const setSleepTimer = useCallback((option: SleepTimerOption) => {
    triggerHaptic();
    setSleepTimerState(option);
    if (typeof option === 'number') {
      setSleepRemainingSec(option * 60);
    } else {
      setSleepRemainingSec(null);
    }
  }, []);

  // Keep refs fresh for native event listeners
  const listenerCtxRef = useRef({
    hasActivatedTrack,
    sleepTimer,
  });
  useEffect(() => {
    listenerCtxRef.current = {
      hasActivatedTrack,
      sleepTimer,
    };
  }, [hasActivatedTrack, sleepTimer]);

  // Listen to native track transitions (gapless auto-advance, Lock Screen Next/Previous, Dynamic Island, Bluetooth)
  useEffect(() => {
    const trackSub = playlist.addListener('trackChanged', ({ currentIndex: nextIdx }) => {
      if (syncingNativeRef.current || !listenerCtxRef.current.hasActivatedTrack) return;

      if (listenerCtxRef.current.sleepTimer === 'track_end') {
        playlist.pause();
        setSleepTimerState(null);
        setSleepRemainingSec(null);
      }

      const activeQueue = queueStateRef.current.queue;
      if (nextIdx < 0 || nextIdx >= activeQueue.length) return;
      const nextTrack = activeQueue[nextIdx];
      if (!nextTrack) return;

      setPlaybackError(null);
      setCurrentIndex(nextIdx);
      syncLockScreen(nextTrack);
      recordPlay(nextTrack.id);
    });

    const statusSub = playlist.addListener('playlistStatusUpdate', (nextStatus) => {
      const rawError = (nextStatus as { error?: unknown }).error;
      if (rawError) {
        const message =
          typeof rawError === 'string'
            ? rawError
            : typeof (rawError as { message?: unknown }).message === 'string'
              ? String((rawError as { message?: string }).message)
              : 'Playback error';
        setPlaybackError(message);
      }

      if (!nextStatus.didJustFinish) {
        finishHandledRef.current = false;
        return;
      }

      if (finishHandledRef.current || !listenerCtxRef.current.hasActivatedTrack) return;
      finishHandledRef.current = true;

      if (listenerCtxRef.current.sleepTimer === 'track_end') {
        playlist.pause();
        setSleepTimerState(null);
        setSleepRemainingSec(null);
      }
    });

    return () => {
      trackSub.remove();
      statusSub.remove();
    };
  }, [playlist, syncLockScreen, recordPlay]);

  // Sleep timer countdown
  useEffect(() => {
    if (typeof sleepTimer !== 'number') return;
    const interval = setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          playlist.pause();
          setSleepTimerState(null);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [sleepTimer, playlist]);

  const value = useMemo<PlayerContextValue>(
    () => ({
      currentTrack,
      queue,
      currentIndex,
      sourceLabel,
      isPlaying: status.playing,
      isBuffering: status.isBuffering,
      isLoaded: status.isLoaded,
      position: status.currentTime,
      duration: status.duration > 0 ? status.duration : currentTrack?.duration ?? 0,
      shuffle,
      repeatMode,
      playbackRate,
      volume,
      eqPreset,
      sleepTimer,
      sleepRemainingSec,
      error: playbackError,
      playTrack,
      playList,
      togglePlayPause,
      playNext,
      playPrevious,
      setVoiceDucked,
      seekTo,
      toggleShuffle,
      cycleRepeatMode,
      addToQueue,
      playNextInQueue,
      removeFromQueue,
      moveQueueItem,
      replaceUpcomingQueue,
      setCustomQueue,
      clearUpcomingQueue,
      setPlaybackRate,
      setVolume,
      setEqPreset,
      setSleepTimer,
    }),
    [
      currentTrack,
      queue,
      currentIndex,
      sourceLabel,
      status.playing,
      status.isBuffering,
      status.isLoaded,
      status.currentTime,
      status.duration,
      shuffle,
      repeatMode,
      playbackRate,
      volume,
      eqPreset,
      sleepTimer,
      sleepRemainingSec,
      playbackError,
      playTrack,
      playList,
      togglePlayPause,
      playNext,
      playPrevious,
      setVoiceDucked,
      seekTo,
      toggleShuffle,
      cycleRepeatMode,
      addToQueue,
      playNextInQueue,
      removeFromQueue,
      moveQueueItem,
      replaceUpcomingQueue,
      setCustomQueue,
      clearUpcomingQueue,
      setPlaybackRate,
      setVolume,
      setEqPreset,
      setSleepTimer,
    ],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error('usePlayer must be used within PlayerProvider');
  }
  return ctx;
}
