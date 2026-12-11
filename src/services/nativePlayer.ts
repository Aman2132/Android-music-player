import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { EqPresetId, RepeatMode, Track } from '@/types/music';

export interface NativeTrackPayload {
  id: string;
  title: string;
  artist: string;
  album: string;
  uri: string;
  artworkUri?: string;
  duration: number;
}

export interface NativePlaybackState {
  currentIndex: number;
  trackId?: string | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isLoaded: boolean;
  currentTime: number;
  duration: number;
  repeatMode: RepeatMode;
  shuffle: boolean;
  volume: number;
  playbackRate: number;
  eqPreset: EqPresetId;
  riffPhase: string;
}

export const nativePlayer =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<{
        getState(): Promise<NativePlaybackState>;
        syncLibrary(tracks: NativeTrackPayload[]): void;
        loadQueue(tracks: NativeTrackPayload[], targetIndex: number, autoPlay: boolean): void;
        play(): void;
        pause(): void;
        skipTo(index: number, autoPlay: boolean): void;
        next(): void;
        previous(forcePrevious: boolean): void;
        seekTo(seconds: number): void;
        setRepeatMode(mode: RepeatMode): void;
        setPlaybackRate(rate: number): void;
        setVolume(volume: number): void;
        setVoiceDucked(ducked: boolean): void;
        setEqPreset(eqPreset: EqPresetId): void;
        addListener(
          event: 'onPlaybackState',
          listener: (state: NativePlaybackState) => void,
        ): { remove(): void };
        addListener(
          event: 'onTrackChanged',
          listener: (event: { currentIndex: number; trackId?: string | null }) => void,
        ): { remove(): void };
        addListener(event: 'onTrackFinished', listener: () => void): { remove(): void };
        addListener(
          event: 'onError',
          listener: (event: { message: string }) => void,
        ): { remove(): void };
      }>('ResonancePlayer')
    : null;

export function toNativeTrackPayload(track: Track): NativeTrackPayload | null {
  const uri =
    typeof track.audioSource === 'object' && track.audioSource?.uri
      ? track.audioSource.uri
      : typeof track.audioSource === 'string'
        ? track.audioSource
        : '';
  if (!uri) return null;
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    uri,
    artworkUri: typeof track.artwork === 'string' ? track.artwork : undefined,
    duration: track.duration ?? 0,
  };
}
