import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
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
import { StorageService, type PlaybackSession } from '@/services/storage';
import { resolvePlaybackSession } from '@/services/playbackSession';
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
  playPrevious: () => void;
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

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const { recordPlay, updateTrackDuration, isHydrated, allTracks } = useLibrary();

  const player = useAudioPlayer(null, {
    updateInterval: 250,
    keepAudioSessionActive: true,
  });
  const status = useAudioPlayerStatus(player);

  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [hasActivatedTrack, setHasActivatedTrack] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('Resonance Featured');
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [playbackRate, setPlaybackRateState] = useState(1.0);
  const [volume, setVolumeState] = useState(1.0);
  const [eqPreset, setEqPresetState] = useState<EqPresetId>('flat');
  const [sleepTimer, setSleepTimerState] = useState<SleepTimerOption>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  const unshuffledQueueRef = useRef<Track[]>([]);
  const finishHandledRef = useRef(false);
  const prefsLoadedRef = useRef(false);
  const interactedRef = useRef(false);
  const restoreStartedRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const restoreSeekBusyRef = useRef(false);
  const [sessionReady, setSessionReady] = useState(false);
  const sessionRef = useRef<PlaybackSession | null>(null);
  const libraryRef = useRef(allTracks);
  const queueStateRef = useRef({ queue, currentIndex });
  useEffect(() => { libraryRef.current = allTracks; }, [allTracks]);
  useEffect(() => { queueStateRef.current = { queue, currentIndex }; }, [queue, currentIndex]);

  const currentTrack = useMemo(
    () => (hasActivatedTrack ? queue[currentIndex] ?? null : queue[0] ?? null),
    [hasActivatedTrack, queue, currentIndex],
  );

  // Restore a paused session after the library is hydrated; never autoplay on launch.
  useEffect(() => {
    if (!isHydrated || restoreStartedRef.current) return;
    restoreStartedRef.current = true;
    let active = true;
    void StorageService.getPlaybackSession().then((saved) => {
      if (!active || interactedRef.current) { if (active) setSessionReady(true); return; }
      const { queue: restored, index, position, unshuffled } = resolvePlaybackSession(saved, libraryRef.current);
      setQueue(restored);
      setCurrentIndex(index);
      unshuffledQueueRef.current = unshuffled;
      if (saved && restored.length) {
        const track = restored[index];
        setSourceLabel(saved.sourceLabel);
        pendingSeekRef.current = position;
        try {
          player.replace(track.audioSource);
          player.pause();
          player.setActiveForLockScreen(
            true,
            {
              title: track.title,
              artist: track.artist,
              albumTitle: track.album,
              artworkUrl: typeof track.artwork === 'string' ? track.artwork : undefined,
            },
            {
              showNextTrack: true,
              showPreviousTrack: true,
            },
          );
          setHasActivatedTrack(true);
        } catch { pendingSeekRef.current = null; }
      }
      setSessionReady(true);
    });
    return () => { active = false; };
  }, [isHydrated, player]);

  useEffect(() => {
    if (!status.isLoaded || pendingSeekRef.current === null || restoreSeekBusyRef.current) return;
    const position = pendingSeekRef.current;
    restoreSeekBusyRef.current = true;
    Reflect.set(player, 'volume', volume);
    player.setPlaybackRate(playbackRate);
    void player.seekTo(status.duration > 0 ? Math.min(position, status.duration) : position).catch(() => {}).finally(() => {
      if (pendingSeekRef.current === position) pendingSeekRef.current = null;
      restoreSeekBusyRef.current = false;
    });
  }, [status.isLoaded, status.duration, player, volume, playbackRate]);

  useEffect(() => {
    // Reconcile settings changes, refreshed metadata, and files removed from storage.
    if (!sessionReady) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      const visible = new Map(allTracks.filter((track) => track.available !== false).map((track) => [track.id, track]));
      const { queue: previous, currentIndex: previousIndex } = queueStateRef.current;
      const next = previous.map((track) => visible.get(track.id)).filter((track): track is Track => Boolean(track));
      const activeId = previous[previousIndex]?.id;
      const before = previous.slice(0, previousIndex).filter((track) => visible.has(track.id)).length;
      const index = next[before]?.id === activeId ? before : next.findIndex((track) => track.id === activeId);
      if (index < 0 && activeId) {
        player.pause();
        setHasActivatedTrack(false);
        setCurrentIndex(0);
      } else if (index >= 0) setCurrentIndex(index);
      setQueue(next);
      unshuffledQueueRef.current = unshuffledQueueRef.current.map((track) => visible.get(track.id)).filter((track): track is Track => Boolean(track));
    });
    return () => { active = false; };
  }, [allTracks, sessionReady, player]);

  const queueIds = useMemo(() => queue.map((track) => track.id), [queue]);
  useEffect(() => {
    sessionRef.current = sessionReady && hasActivatedTrack && currentTrack ? {
      queueIds,
      unshuffledIds: unshuffledQueueRef.current.map((track) => track.id),
      currentTrackId: currentTrack.id, currentIndex,
      position: pendingSeekRef.current ?? status.currentTime, sourceLabel,
    } : null;
  }, [sessionReady, hasActivatedTrack, currentTrack, queueIds, currentIndex, status.currentTime, sourceLabel]);

  useEffect(() => {
    if (!sessionReady) return;
    const save = () => { void StorageService.setPlaybackSession(sessionRef.current).catch(() => {}); };
    save();
    const interval = setInterval(save, 5000);
    const subscription = AppState.addEventListener('change', (state) => { if (state !== 'active') save(); });
    return () => { clearInterval(interval); subscription.remove(); save(); };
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
      try {
        Reflect.set(player, 'volume', prefs.volume);
        player.setPlaybackRate(prefs.playbackRate);
      } catch {
        // Player may not have a loaded source yet
      }
      prefsLoadedRef.current = true;
    });
    return () => {
      mounted = false;
    };
  }, [player]);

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

  const loadAndPlay = useCallback(
    (track: Track) => {
      if (track.available === false) return;
      interactedRef.current = true;
      pendingSeekRef.current = null;
      finishHandledRef.current = false;
      try {
        player.replace(track.audioSource);
        Reflect.set(player, 'volume', volume);
        if (playbackRate !== 1.0) {
          player.setPlaybackRate(playbackRate);
        }
        player.setActiveForLockScreen(
          true,
          {
            title: track.title,
            artist: track.artist,
            albumTitle: track.album,
            artworkUrl: typeof track.artwork === 'string' ? track.artwork : undefined,
          },
          {
            showNextTrack: true,
            showPreviousTrack: true,
          },
        );
        player.play();
      } catch {
        try {
          player.play();
        } catch {
          // Handled via status.error
        }
      }
      setHasActivatedTrack(true);
      recordPlay(track.id);
    },
    [player, volume, playbackRate, recordPlay],
  );

  const playTrack = useCallback(
    (track: Track, list?: Track[], label?: string) => {
      triggerHaptic();
      if (track.available === false) return;
      const baseList = (list && list.length > 0 ? list : [track]).filter((item) => item.available !== false);
      unshuffledQueueRef.current = baseList;

      if (shuffle && baseList.length > 1) {
        const rest = shuffleArray(baseList.filter((t) => t.id !== track.id));
        setQueue([track, ...rest]);
        setCurrentIndex(0);
      } else {
        const idx = baseList.findIndex((t) => t.id === track.id);
        setQueue(baseList);
        setCurrentIndex(idx >= 0 ? idx : 0);
      }

      if (label) setSourceLabel(label);
      loadAndPlay(track);
    },
    [shuffle, loadAndPlay],
  );

  const playList = useCallback(
    (tracks: Track[], startIndex = 0, label?: string, forceShuffle?: boolean) => {
      const selectedId = tracks[startIndex]?.id;
      tracks = tracks.filter((track) => track.available !== false);
      startIndex = Math.max(0, tracks.findIndex((track) => track.id === selectedId));
      if (tracks.length === 0) return;
      triggerHaptic();
      unshuffledQueueRef.current = tracks;
      const useShuffle = forceShuffle !== undefined ? forceShuffle : shuffle;
      if (forceShuffle !== undefined) {
        setShuffle(forceShuffle);
        persistPrefs({ shuffle: forceShuffle });
      }

      let nextQueue = tracks;
      let targetIdx = Math.max(0, Math.min(startIndex, tracks.length - 1));
      if (useShuffle && tracks.length > 1) {
        if (forceShuffle) {
          nextQueue = shuffleArray(tracks);
          targetIdx = 0;
        } else {
          const picked = tracks[targetIdx];
          nextQueue = [picked, ...shuffleArray(tracks.filter((t) => t.id !== picked.id))];
          targetIdx = 0;
        }
      }

      setQueue(nextQueue);
      setCurrentIndex(targetIdx);
      if (label) setSourceLabel(label);
      loadAndPlay(nextQueue[targetIdx]);
    },
    [shuffle, persistPrefs, loadAndPlay],
  );

  const togglePlayPause = useCallback(() => {
    triggerHaptic();
    if (!hasActivatedTrack && currentTrack) {
      loadAndPlay(currentTrack);
      return;
    }
    if (status.playing) {
      player.pause();
    } else {
      if (status.duration > 0 && status.currentTime >= status.duration - 0.3) {
        player.seekTo(0).catch(() => {});
      }
      player.play();
    }
  }, [
    hasActivatedTrack,
    currentTrack,
    loadAndPlay,
    status.playing,
    status.duration,
    status.currentTime,
    player,
  ]);

  const playNext = useCallback(
    (autoAdvance = false) => {
      if (queue.length === 0) return;
      if (!autoAdvance) triggerHaptic();

      if (currentIndex + 1 < queue.length) {
        const nextIdx = currentIndex + 1;
        setCurrentIndex(nextIdx);
        loadAndPlay(queue[nextIdx]);
      } else if (repeatMode === 'all' || !autoAdvance) {
        setCurrentIndex(0);
        loadAndPlay(queue[0]);
      } else {
        player.pause();
      }
    },
    [queue, currentIndex, repeatMode, loadAndPlay, player],
  );

  const playPrevious = useCallback(() => {
    if (queue.length === 0) return;
    triggerHaptic();
    if (status.currentTime > 3) {
      player.seekTo(0).catch(() => {});
      return;
    }
    const prevIdx = currentIndex > 0 ? currentIndex - 1 : queue.length - 1;
    setCurrentIndex(prevIdx);
    loadAndPlay(queue[prevIdx]);
  }, [queue, status.currentTime, currentIndex, player, loadAndPlay]);

  const seekTo = useCallback(
    (seconds: number) => {
      const finite = Number.isFinite(seconds) ? seconds : 0;
      const clamped = finite < 0.05 ? 0 : Math.max(0, finite);
      player.seekTo(clamped).catch(() => {});
    },
    [player],
  );

  const toggleShuffle = useCallback(() => {
    triggerHaptic();
    setShuffle((prev) => {
      const next = !prev;
      const active = queue[currentIndex];
      if (next && queue.length > 1 && active) {
        const rest = shuffleArray(queue.filter((t) => t.id !== active.id));
        setQueue([active, ...rest]);
        setCurrentIndex(0);
      } else if (!next && unshuffledQueueRef.current.length > 0 && active) {
        const restored = unshuffledQueueRef.current;
        const foundIdx = restored.findIndex((t) => t.id === active.id);
        if (foundIdx >= 0) {
          setQueue(restored);
          setCurrentIndex(foundIdx);
        }
      }
      persistPrefs({ shuffle: next });
      return next;
    });
  }, [queue, currentIndex, persistPrefs]);

  const cycleRepeatMode = useCallback(() => {
    triggerHaptic();
    setRepeatMode((prev) => {
      const next: RepeatMode = prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off';
      persistPrefs({ repeatMode: next });
      return next;
    });
  }, [persistPrefs]);

  const addToQueue = useCallback((track: Track) => {
    if (track.available === false) return;
    triggerHaptic();
    unshuffledQueueRef.current = [...unshuffledQueueRef.current, track];
    setQueue((prev) => {
      if (prev.length === 0) return [track];
      return [...prev, track];
    });
  }, []);

  const playNextInQueue = useCallback(
    (track: Track) => {
      if (track.available === false) return;
      triggerHaptic();
      const original = [...unshuffledQueueRef.current];
      const activeIndex = original.findIndex((item) => item.id === queue[currentIndex]?.id);
      original.splice(activeIndex + 1, 0, track);
      unshuffledQueueRef.current = original;
      setQueue((prev) => {
        if (prev.length === 0) return [track];
        const copy = [...prev];
        copy.splice(currentIndex + 1, 0, track);
        return copy;
      });
    },
    [currentIndex, queue],
  );

  const removeFromQueue = useCallback(
    (index: number) => {
      if (index === currentIndex || index < 0 || index >= queue.length) return;
      setQueue((prev) => prev.filter((_, i) => i !== index));
      if (index < currentIndex) {
        setCurrentIndex((c) => Math.max(0, c - 1));
      }
    },
    [currentIndex, queue.length],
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
    [queue.length, currentIndex, shuffle],
  );

  const replaceUpcomingQueue = useCallback(
    (upcomingTracks: Track[]) => {
      const availableUpcoming = upcomingTracks.filter((track) => track.available !== false);
      setQueue((prev) => {
        if (!hasActivatedTrack || prev.length === 0) {
          unshuffledQueueRef.current = availableUpcoming;
          setCurrentIndex(0);
          return availableUpcoming;
        }
        const head = prev.slice(0, currentIndex + 1);
        const nextQueue = [...head, ...availableUpcoming];
        if (!shuffle) {
          unshuffledQueueRef.current = nextQueue;
        }
        return nextQueue;
      });
    },
    [hasActivatedTrack, currentIndex, shuffle],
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
        loadAndPlay(available[0]);
      } else {
        replaceUpcomingQueue(available);
      }
    },
    [shuffle, persistPrefs, hasActivatedTrack, queue.length, loadAndPlay, replaceUpcomingQueue],
  );

  const clearUpcomingQueue = useCallback(() => {
    setQueue((prev) => prev.slice(0, currentIndex + 1));
  }, [currentIndex]);

  const setPlaybackRate = useCallback(
    (rate: number) => {
      const clamped = Math.max(0.5, Math.min(2.0, rate));
      setPlaybackRateState(clamped);
      try {
        player.setPlaybackRate(clamped);
      } catch {
        // Ignore if source not yet loaded
      }
      persistPrefs({ playbackRate: clamped });
    },
    [player, persistPrefs],
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      setVolumeState(clamped);
      try {
        Reflect.set(player, 'volume', clamped);
      } catch {
        // Ignore if source not yet loaded
      }
      persistPrefs({ volume: clamped });
    },
    [player, persistPrefs],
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

  // Subscribe to native playbackStatusUpdate events for auto-advance & end-of-track sleep timer
  const finishCtxRef = useRef({
    hasActivatedTrack,
    sleepTimer,
    repeatMode,
    playNext,
  });
  useEffect(() => {
    finishCtxRef.current = {
      hasActivatedTrack,
      sleepTimer,
      repeatMode,
      playNext,
    };
  }, [hasActivatedTrack, sleepTimer, repeatMode, playNext]);

  useEffect(() => {
    const subscription = player.addListener('playbackStatusUpdate', (nextStatus) => {
      if (!nextStatus.didJustFinish) {
        finishHandledRef.current = false;
        return;
      }
      const {
        hasActivatedTrack: active,
        sleepTimer: timer,
        repeatMode: repeat,
        playNext: advance,
      } = finishCtxRef.current;

      if (finishHandledRef.current || !active) return;
      finishHandledRef.current = true;

      if (timer === 'track_end') {
        player.pause();
        setSleepTimerState(null);
        setSleepRemainingSec(null);
        return;
      }

      if (repeat === 'one') {
        player
          .seekTo(0)
          .then(() => player.play())
          .catch(() => player.play());
        return;
      }

      advance(true);
    });

    return () => {
      subscription.remove();
    };
  }, [player]);

  // Sleep timer countdown
  useEffect(() => {
    if (typeof sleepTimer !== 'number') return;
    const interval = setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          player.pause();
          setSleepTimerState(null);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [sleepTimer, player]);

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
      error: status.error,
      playTrack,
      playList,
      togglePlayPause,
      playNext,
      playPrevious,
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
      status.error,
      shuffle,
      repeatMode,
      playbackRate,
      volume,
      eqPreset,
      sleepTimer,
      sleepRemainingSec,
      playTrack,
      playList,
      togglePlayPause,
      playNext,
      playPrevious,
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
