import { requireOptionalNativeModule } from 'expo';
import { AppState, PermissionsAndroid, Platform, type Permission } from 'react-native';

export type RiffPhase = 'off' | 'downloading' | 'starting' | 'armed' | 'listening' | 'error';
export interface RiffStatus {
  phase: RiffPhase;
  message: string;
  input?: string | null;
  modelReady?: boolean;
}
export type RiffCommand = 'next' | 'previous' | 'repeat' | 'pause' | 'resume' | 'shuffle' | 'play_query';
export type RiffEvent = Partial<RiffStatus> & { command?: RiffCommand; query?: string };

export const riffNative = Platform.OS === 'android' ? requireOptionalNativeModule<{
  getStatus(): Promise<RiffStatus>;
  prepareModel(): Promise<void>;
  cancelDownload(): void;
  setVocabulary(words: string[]): void;
  setWakeWord(word: string): void;
  setVoiceFeedback(enabled: boolean): void;
  setStandbyMode(standby: boolean): void;
  captureWakeWord(): Promise<string>;
  speak(text: string): void;
  start(headset: boolean, wakeWord?: string, voiceFeedback?: boolean): Promise<void>;
  stop(): Promise<void>;
  addListener(event: 'onRiffEvent', listener: (event: RiffEvent) => void): { remove(): void };
}>('RiffVoice') : null;

export async function startRiff(
  headset: boolean,
  wakeWord = 'riff',
  voiceFeedback = true,
) {
  if (!riffNative) throw new Error('Riff requires a new Android build. It is unavailable in Expo Go and on iOS/web.');
  if (AppState.currentState !== 'active') throw new Error('Open Resonance to enable Riff.');
  const permissions: Permission[] = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
  if (headset && Number(Platform.Version) >= 31) permissions.push(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
  if (Number(Platform.Version) >= 33) permissions.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  const result = await PermissionsAndroid.requestMultiple(permissions);
  if (result[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Allow microphone access in Android Settings to use Riff.');
  }
  await riffNative.start(headset, wakeWord, voiceFeedback);
}
