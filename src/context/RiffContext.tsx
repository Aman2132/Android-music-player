import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, PermissionsAndroid } from 'react-native';

import { useLibrary } from '@/context/LibraryContext';
import { usePlayer } from '@/context/PlayerContext';
import { buildRiffVocabulary, findBestTrackMatch } from '@/services/riffSearch';
import { riffNative, startRiff, type RiffStatus } from '@/services/riffVoice';
import { StorageService } from '@/services/storage';

interface RiffContextValue {
  status: RiffStatus;
  available: boolean;
  busy: boolean;
  headset: boolean;
  setHeadset: (value: boolean) => void;
  voiceFeedback: boolean;
  setVoiceFeedback: (value: boolean) => void;
  wakeWord: string;
  setWakeWord: (word: string) => void;
  isCapturingWakeWord: boolean;
  captureWakeWord: () => Promise<string | null>;
  prepare: () => Promise<void>;
  cancelDownload: () => void;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

const RiffContext = createContext<RiffContextValue | null>(null);

function normalizeWakeWord(raw: string): string {
  const first = raw
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .find((w) => w.length >= 2);
  return first ?? 'riff';
}

export function RiffProvider({ children }: { children: React.ReactNode }) {
  const { allTracks } = useLibrary();
  const {
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    shuffle,
    playNext,
    playPrevious,
    togglePlayPause,
    seekTo,
    toggleShuffle,
    playTrack,
    setVoiceDucked,
  } = usePlayer();
  const [status, setStatus] = useState<RiffStatus>({
    phase: 'off',
    message: 'Riff is off',
    modelReady: false,
  });
  const [busy, setBusy] = useState(false);
  const [headset, setHeadsetState] = useState(true);
  const [voiceFeedback, setVoiceFeedbackState] = useState(true);
  const [wakeWord, setWakeWordState] = useState('riff');
  const [enabledPref, setEnabledPref] = useState(false);
  const [isCapturingWakeWord, setIsCapturingWakeWord] = useState(false);

  const headsetEditedRef = useRef(false);
  const voiceEditedRef = useRef(false);
  const wakeWordEditedRef = useRef(false);
  const autoStartedRef = useRef(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyRef = useRef(false);

  const actions = useRef({
    allTracks,
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    shuffle,
    headset,
    voiceFeedback,
    wakeWord,
    enabledPref,
    playNext,
    playPrevious,
    togglePlayPause,
    seekTo,
    toggleShuffle,
    playTrack,
  });

  useEffect(() => {
    actions.current = {
      allTracks,
      currentTrack,
      queue,
      currentIndex,
      isPlaying,
      shuffle,
      headset,
      voiceFeedback,
      wakeWord,
      enabledPref,
      playNext,
      playPrevious,
      togglePlayPause,
      seekTo,
      toggleShuffle,
      playTrack,
    };
  }, [
    allTracks,
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    shuffle,
    headset,
    voiceFeedback,
    wakeWord,
    enabledPref,
    playNext,
    playPrevious,
    togglePlayPause,
    seekTo,
    toggleShuffle,
    playTrack,
  ]);

  const persistPrefs = useCallback(
    (patch: Partial<{ headset: boolean; voiceFeedback: boolean; wakeWord: string; enabled: boolean }>) => {
      const cur = actions.current;
      void StorageService.setRiffPrefs({
        headset: patch.headset ?? cur.headset,
        voiceFeedback: patch.voiceFeedback ?? cur.voiceFeedback,
        wakeWord: patch.wakeWord ?? cur.wakeWord,
        enabled: patch.enabled ?? cur.enabledPref,
      });
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void StorageService.getRiffPrefs().then(async (prefs) => {
      if (!active) return;
      if (!headsetEditedRef.current) setHeadsetState(prefs.headset);
      if (!voiceEditedRef.current) setVoiceFeedbackState(prefs.voiceFeedback);
      if (!wakeWordEditedRef.current) {
        const clean = normalizeWakeWord(prefs.wakeWord);
        setWakeWordState(clean);
        try {
          riffNative?.setWakeWord(clean);
        } catch {
          // Ignore
        }
      }
      setEnabledPref(prefs.enabled);

      if (prefs.enabled && riffNative && !autoStartedRef.current) {
        autoStartedRef.current = true;
        try {
          const current = await riffNative.getStatus();
          const hasMic = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
          if (
            active &&
            AppState.currentState === 'active' &&
            current.modelReady &&
            hasMic &&
            !['armed', 'listening', 'starting'].includes(current.phase)
          ) {
            await startRiff(prefs.headset, normalizeWakeWord(prefs.wakeWord), prefs.voiceFeedback);
          }
        } catch {
          // Silently ignore auto-start errors on launch
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!riffNative) return;
    try {
      riffNative.setVocabulary(buildRiffVocabulary(allTracks));
    } catch {
      // Ignore if native module is unloading
    }
  }, [allTracks]);

  const setHeadset = useCallback(
    (value: boolean) => {
      headsetEditedRef.current = true;
      setHeadsetState(value);
      persistPrefs({ headset: value });
    },
    [persistPrefs],
  );

  const setVoiceFeedback = useCallback(
    (value: boolean) => {
      voiceEditedRef.current = true;
      setVoiceFeedbackState(value);
      try {
        riffNative?.setVoiceFeedback(value);
      } catch {
        // Ignore
      }
      persistPrefs({ voiceFeedback: value });
    },
    [persistPrefs],
  );

  const setWakeWord = useCallback(
    (raw: string) => {
      wakeWordEditedRef.current = true;
      const clean = normalizeWakeWord(raw);
      setWakeWordState(clean);
      try {
        riffNative?.setWakeWord(clean);
      } catch {
        // Ignore
      }
      persistPrefs({ wakeWord: clean });
    },
    [persistPrefs],
  );

  const captureWakeWord = useCallback(async (): Promise<string | null> => {
    if (!riffNative || isCapturingWakeWord) return null;
    setIsCapturingWakeWord(true);
    try {
      const heard = await riffNative.captureWakeWord();
      const clean = normalizeWakeWord(heard);
      wakeWordEditedRef.current = true;
      setWakeWordState(clean);
      riffNative.setWakeWord(clean);
      persistPrefs({ wakeWord: clean });
      return clean;
    } finally {
      setIsCapturingWakeWord(false);
    }
  }, [isCapturingWakeWord, persistPrefs]);

  useEffect(() => {
    if (!riffNative) return;
    if (isPlaying) {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      try {
        riffNative.setStandbyMode(false);
      } catch {
        // Ignore
      }
    }
  }, [isPlaying]);

  useEffect(() => {
    if (!riffNative) return;
    const native = riffNative;
    let mounted = true;
    let revision = 0;
    const speakIfEnabled = (text: string) => {
      if (!actions.current.voiceFeedback) return;
      try {
        native.speak(text);
      } catch {
        // Ignore TTS failures
      }
    };
    const refresh = () => {
      const requestRevision = revision;
      void native
        .getStatus()
        .then((next) => {
          if (!mounted || revision !== requestRevision) return;
          setStatus(next);
          setVoiceDucked(next.phase === 'listening');
        })
        .catch(() => {});
    };
    const events = native.addListener('onRiffEvent', (event) => {
      revision++;
      const ctx = actions.current;
      if (event.command) {
        switch (event.command) {
          case 'next': {
            if (ctx.currentTrack) {
              const nextTrack =
                ctx.queue.length > 0
                  ? ctx.queue[(ctx.currentIndex + 1) % ctx.queue.length]
                  : undefined;
              ctx.playNext();
              speakIfEnabled(nextTrack ? `Next, ${nextTrack.title}` : 'Next track');
            }
            break;
          }
          case 'previous': {
            if (ctx.currentTrack) {
              ctx.playPrevious(true);
              speakIfEnabled('Previous track');
            }
            break;
          }
          case 'repeat': {
            if (ctx.currentTrack) {
              ctx.seekTo(0);
              if (!ctx.isPlaying) ctx.togglePlayPause();
              speakIfEnabled(`Repeating ${ctx.currentTrack.title}`);
            }
            break;
          }
          case 'pause': {
            if (ctx.currentTrack && ctx.isPlaying) {
              ctx.togglePlayPause();
              speakIfEnabled('Paused');
            }
            break;
          }
          case 'resume': {
            if (ctx.currentTrack && !ctx.isPlaying) {
              ctx.togglePlayPause();
              speakIfEnabled('Resuming');
            } else if (!ctx.currentTrack) {
              const firstAvailable = ctx.allTracks.find((t) => t.available !== false);
              if (firstAvailable) {
                ctx.playTrack(firstAvailable, ctx.allTracks, 'All Songs');
                speakIfEnabled(`Playing ${firstAvailable.title}`);
              } else {
                speakIfEnabled('No songs in library');
              }
            }
            break;
          }
          case 'shuffle': {
            const nextShuffle = !ctx.shuffle;
            ctx.toggleShuffle();
            speakIfEnabled(nextShuffle ? 'Shuffle on' : 'Shuffle off');
            break;
          }
          case 'play_query': {
            const query = (event.query ?? '').trim();
            if (/^(the\s+)?next(\s+(song|track))?$/i.test(query)) {
              if (ctx.currentTrack) {
                ctx.playNext();
                speakIfEnabled('Next track');
              }
              break;
            }
            if (/^(the\s+)?previous(\s+(song|track))?$/i.test(query)) {
              if (ctx.currentTrack) {
                ctx.playPrevious(true);
                speakIfEnabled('Previous track');
              }
              break;
            }
            const match = findBestTrackMatch(ctx.allTracks, query);
            if (match) {
              ctx.playTrack(match.track, match.list, match.label);
              speakIfEnabled(
                match.matchType === 'artist'
                  ? `Playing ${match.label}`
                  : `Playing ${match.track.title}`,
              );
            } else {
              speakIfEnabled(query ? `Couldn't find ${query}` : "Couldn't find that song");
            }
            break;
          }
        }
      }
      if (event.phase) {
        setVoiceDucked(event.phase === 'listening');
        setStatus((previous) => ({ ...previous, ...event }));
      }
    });
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (idleTimerRef.current) {
          clearTimeout(idleTimerRef.current);
          idleTimerRef.current = null;
        }
        try {
          native.setStandbyMode(false);
        } catch {
          // Ignore
        }
        refresh();
      } else if (!actions.current.isPlaying) {
        if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
        idleTimerRef.current = setTimeout(() => {
          if (!actions.current.isPlaying) {
            try {
              native.setStandbyMode(true);
            } catch {
              // Ignore
            }
          }
        }, 15 * 60 * 1000);
      }
    });
    refresh();
    return () => {
      mounted = false;
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      events.remove();
      app.remove();
      // Do NOT stop RiffVoiceService on unmount so swiping UI away keeps background voice control alive.
    };
  }, [setVoiceDucked]);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        await action();
      } catch (error) {
        setVoiceDucked(false);
        setStatus((previous) => ({
          ...previous,
          phase: 'error',
          message: error instanceof Error ? error.message : 'Could not start Riff.',
        }));
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [setVoiceDucked],
  );

  const prepare = () =>
    run(async () => {
      if (!riffNative) return;
      await riffNative.prepareModel();
      setStatus(await riffNative.getStatus());
    });

  const enable = () =>
    run(async () => {
      setEnabledPref(true);
      persistPrefs({ enabled: true });
      setStatus((previous) => ({ ...previous, phase: 'starting', message: 'Starting Riff…' }));
      await startRiff(headset, wakeWord, voiceFeedback);
    });

  const disable = () =>
    run(async () => {
      setEnabledPref(false);
      persistPrefs({ enabled: false });
      await riffNative?.stop();
      setVoiceDucked(false);
    });

  return (
    <RiffContext.Provider
      value={{
        status,
        available: Boolean(riffNative),
        busy,
        headset,
        setHeadset,
        voiceFeedback,
        setVoiceFeedback,
        wakeWord,
        setWakeWord,
        isCapturingWakeWord,
        captureWakeWord,
        prepare,
        cancelDownload: () => riffNative?.cancelDownload(),
        enable,
        disable,
      }}
    >
      {children}
    </RiffContext.Provider>
  );
}

export function useRiff() {
  const context = useContext(RiffContext);
  if (!context) throw new Error('useRiff must be used within RiffProvider');
  return context;
}
