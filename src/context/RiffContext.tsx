import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { usePlayer } from '@/context/PlayerContext';
import { riffNative, startRiff, type RiffStatus } from '@/services/riffVoice';
import { StorageService } from '@/services/storage';

interface RiffContextValue {
  status: RiffStatus;
  available: boolean;
  busy: boolean;
  headset: boolean;
  setHeadset: (value: boolean) => void;
  prepare: () => Promise<void>;
  cancelDownload: () => void;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}
const RiffContext = createContext<RiffContextValue | null>(null);

export function RiffProvider({ children }: { children: React.ReactNode }) {
  const { currentTrack, playNext, playPrevious, setVoiceDucked } = usePlayer();
  const [status, setStatus] = useState<RiffStatus>({ phase: 'off', message: 'Riff is off', modelReady: false });
  const [busy, setBusy] = useState(false);
  const [headset, setHeadsetState] = useState(true);
  const headsetEditedRef = useRef(false);
  const actions = useRef({ currentTrack, playNext, playPrevious });
  actions.current = { currentTrack, playNext, playPrevious };
  const busyRef = useRef(false);

  useEffect(() => {
    let active = true;
    void StorageService.getRiffPrefs().then((prefs) => {
      if (active && !headsetEditedRef.current) setHeadsetState(prefs.headset);
    });
    return () => { active = false; };
  }, []);

  const setHeadset = useCallback((value: boolean) => {
    headsetEditedRef.current = true;
    setHeadsetState(value);
    void StorageService.setRiffPrefs({ headset: value });
  }, []);

  useEffect(() => {
    if (!riffNative) return;
    const native = riffNative;
    let mounted = true;
    let revision = 0;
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
      if (event.command && actions.current.currentTrack) {
        // Voice "previous" must switch tracks, even after three seconds of playback.
        if (event.command === 'next') actions.current.playNext();
        else actions.current.playPrevious(true);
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
    if (!actions.current.currentTrack) throw new Error('Choose a song before enabling Riff.');
    setStatus((previous) => ({ ...previous, phase: 'starting', message: 'Starting Riff…' }));
    await startRiff(headset);
  });
  const disable = () => run(async () => {
    await riffNative?.stop();
    setVoiceDucked(false);
  });

  return <RiffContext.Provider value={{ status, available: Boolean(riffNative), busy, headset, setHeadset, prepare,
    cancelDownload: () => riffNative?.cancelDownload(), enable, disable }}>{children}</RiffContext.Provider>;
}

export function useRiff() {
  const context = useContext(RiffContext);
  if (!context) throw new Error('useRiff must be used within RiffProvider');
  return context;
}
