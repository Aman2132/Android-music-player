import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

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
  prepare: () => Promise<void>;
  cancelDownload: () => void;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}
const RiffContext = createContext<RiffContextValue | null>(null);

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
  const [status, setStatus] = useState<RiffStatus>({ phase: 'off', message: 'Riff is off', modelReady: false });
  const [busy, setBusy] = useState(false);
  const [headset, setHeadsetState] = useState(true);
  const [voiceFeedback, setVoiceFeedbackState] = useState(true);
  const headsetEditedRef = useRef(false);
  const voiceEditedRef = useRef(false);
  const actions = useRef({
    allTracks,
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    shuffle,
    voiceFeedback,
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
      voiceFeedback,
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
    voiceFeedback,
    playNext,
    playPrevious,
    togglePlayPause,
    seekTo,
    toggleShuffle,
    playTrack,
  ]);
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    void StorageService.getRiffPrefs().then((prefs) => {
      if (!active) return;
      if (!headsetEditedRef.current) setHeadsetState(prefs.headset);
      if (!voiceEditedRef.current) setVoiceFeedbackState(prefs.voiceFeedback);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!riffNative) return;
    try {
      riffNative.setVocabulary(buildRiffVocabulary(allTracks));
    } catch {
      // Ignore if native module is unloading
    }
  }, [allTracks]);

  const setHeadset = useCallback((value: boolean) => {
    headsetEditedRef.current = true;
    setHeadsetState(value);
    void StorageService.setRiffPrefs({ headset: value, voiceFeedback: actions.current.voiceFeedback });
  }, []);

  const setVoiceFeedback = useCallback((value: boolean) => {
    voiceEditedRef.current = true;
    setVoiceFeedbackState(value);
    void StorageService.setRiffPrefs({ headset: headset, voiceFeedback: value });
  }, [headset]);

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
      void native.getStatus().then((next) => {
        if (!mounted || revision !== requestRevision) return;
        setStatus(next);
        setVoiceDucked(next.phase === 'listening');
      }).catch(() => {});
    };
    const events = native.addListener('onRiffEvent', (event) => {
      revision++;
      const ctx = actions.current;
      if (event.command) {
        switch (event.command) {
          case 'next': {
            if (ctx.currentTrack) {
              const nextTrack = ctx.queue.length > 0
                ? ctx.queue[(ctx.currentIndex + 1) % ctx.queue.length]
                : undefined;
              ctx.playNext();
              speakIfEnabled(nextTrack ? `Next, ${nextTrack.title}` : 'Next track');
            }
            break;
          }
          case 'previous': {
            if (ctx.currentTrack) {
              // Voice "previous" must switch tracks, even after three seconds of playback.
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
                ctx.playTrack(firstAvailable, ctx.allTracks, 'All Music');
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
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    refresh();
    return () => {
      mounted = false;
      events.remove();
      app.remove();
      void native.stop().catch(() => {});
      setVoiceDucked(false);
    };
  }, [setVoiceDucked]);

  const run = useCallback(async (action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await action(); }
    catch (error) {
      setVoiceDucked(false);
      setStatus((previous) => ({ ...previous, phase: 'error', message: error instanceof Error ? error.message : 'Could not start Riff.' }));
    } finally { busyRef.current = false; setBusy(false); }
  }, [setVoiceDucked]);

  const prepare = () => run(async () => {
    if (!riffNative) return;
    await riffNative.prepareModel();
    setStatus(await riffNative.getStatus());
  });
  const enable = () => run(async () => {
    setStatus((previous) => ({ ...previous, phase: 'starting', message: 'Starting Riff…' }));
    await startRiff(headset);
  });
  const disable = () => run(async () => {
    await riffNative?.stop();
    setVoiceDucked(false);
  });

  return <RiffContext.Provider value={{
    status,
    available: Boolean(riffNative),
    busy,
    headset,
    setHeadset,
    voiceFeedback,
    setVoiceFeedback,
    prepare,
    cancelDownload: () => riffNative?.cancelDownload(),
    enable,
    disable,
  }}>{children}</RiffContext.Provider>;
}

export function useRiff() {
  const context = useContext(RiffContext);
  if (!context) throw new Error('useRiff must be used within RiffProvider');
  return context;
}
