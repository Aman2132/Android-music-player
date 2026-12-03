import { requireOptionalNativeModule } from 'expo';
import { AppState, PermissionsAndroid, Platform, type Permission } from 'react-native';

export type RiffPhase = 'off' | 'downloading' | 'starting' | 'armed' | 'listening' | 'error';
export interface RiffStatus {
  phase: RiffPhase;
  message: string;
  input?: string | null;
  modelReady?: boolean;
}
export type RiffEvent = Partial<RiffStatus> & { command?: 'next' | 'previous' };

export const riffNative = Platform.OS === 'android' ? requireOptionalNativeModule<{
  getStatus(): Promise<RiffStatus>;
  prepareModel(): Promise<void>;
  cancelDownload(): void;
  start(headset: boolean): Promise<void>;
  stop(): Promise<void>;
  addListener(event: 'onRiffEvent', listener: (event: RiffEvent) => void): { remove(): void };
}>('RiffVoice') : null;

export async function startRiff(headset: boolean) {
  if (!riffNative) throw new Error('Riff requires a new Android build. It is unavailable in Expo Go and on iOS/web.');
  if (AppState.currentState !== 'active') throw new Error('Open Resonance to enable Riff.');
  const permissions: Permission[] = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
  if (headset && Number(Platform.Version) >= 31) permissions.push(PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT);
  if (Number(Platform.Version) >= 33) permissions.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  const result = await PermissionsAndroid.requestMultiple(permissions);
  if (result[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Allow microphone access in Android Settings to use Riff.');
  }
  if (headset && Number(Platform.Version) >= 31 && result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Allow Nearby devices access to use the headset microphone.');
  }
  await riffNative.start(headset);
}
