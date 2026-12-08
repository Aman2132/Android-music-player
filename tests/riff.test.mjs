import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/services/riffVoice.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;

function loadRiffVoice({
  os = 'android',
  version = 34,
  nativeModule = { start: async () => {} },
  appState = 'active',
  grantResults = {},
} = {}) {
  const requested = [];
  const modules = {
    expo: {
      requireOptionalNativeModule: () => nativeModule,
    },
    'react-native': {
      AppState: { currentState: appState },
      Platform: { OS: os, Version: version },
      PermissionsAndroid: {
        PERMISSIONS: {
          RECORD_AUDIO: 'android.permission.RECORD_AUDIO',
          BLUETOOTH_CONNECT: 'android.permission.BLUETOOTH_CONNECT',
          POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS',
        },
        RESULTS: { GRANTED: 'granted', DENIED: 'denied' },
        requestMultiple: async (permissions) => {
          requested.push(...permissions);
          return Object.fromEntries(
            permissions.map((permission) => [permission, grantResults[permission] ?? 'granted']),
          );
        },
      },
    },
  };
  const exports = {};
  new Function('require', 'exports', compiled)((id) => modules[id], exports);
  return { ...exports, requested };
}

test('startRiff rejects when native module is unavailable', async () => {
  const { startRiff } = loadRiffVoice({ os: 'ios', nativeModule: null });
  await assert.rejects(startRiff(true), /new Android build/);
});

test('startRiff rejects when app is not active', async () => {
  const { startRiff } = loadRiffVoice({ appState: 'background' });
  await assert.rejects(startRiff(true), /Open Resonance/);
});

test('startRiff rejects when RECORD_AUDIO permission is denied', async () => {
  const { startRiff } = loadRiffVoice({
    grantResults: { 'android.permission.RECORD_AUDIO': 'denied' },
  });
  await assert.rejects(startRiff(true), /microphone access/);
});

test('startRiff allows wired headsets when BLUETOOTH_CONNECT is denied on Android 12+', async () => {
  const started = [];
  const { startRiff, requested } = loadRiffVoice({
    version: 34,
    nativeModule: { start: async (headset) => { started.push(headset); } },
    grantResults: {
      'android.permission.RECORD_AUDIO': 'granted',
      'android.permission.BLUETOOTH_CONNECT': 'denied',
      'android.permission.POST_NOTIFICATIONS': 'granted',
    },
  });
  await startRiff(true);
  assert.deepEqual(requested, [
    'android.permission.RECORD_AUDIO',
    'android.permission.BLUETOOTH_CONNECT',
    'android.permission.POST_NOTIFICATIONS',
  ]);
  assert.deepEqual(started, [true]);
});

test('startRiff skips BLUETOOTH_CONNECT when headset mode is disabled', async () => {
  const started = [];
  const { startRiff, requested } = loadRiffVoice({
    version: 34,
    nativeModule: { start: async (headset) => { started.push(headset); } },
  });
  await startRiff(false);
  assert.deepEqual(requested, [
    'android.permission.RECORD_AUDIO',
    'android.permission.POST_NOTIFICATIONS',
  ]);
  assert.deepEqual(started, [false]);
});
