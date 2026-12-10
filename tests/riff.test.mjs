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

const searchSource = readFileSync(new URL('../src/services/riffSearch.ts', import.meta.url), 'utf8');
const compiledSearch = ts.transpileModule(searchSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;

function loadRiffSearch() {
  const exports = {};
  new Function('exports', compiledSearch)(exports);
  return exports;
}

const sampleTracks = [
  { id: '1', title: 'Blinding Lights', artist: 'The Weeknd', album: 'After Hours', available: true },
  { id: '2', title: 'Starboy', artist: 'The Weeknd', album: 'Starboy', available: true },
  { id: '3', title: 'Levitating', artist: 'Dua Lipa', album: 'Future Nostalgia', available: true },
  { id: '4', title: 'Hidden Song', artist: 'Ghost', album: 'None', available: false },
];

test('buildRiffVocabulary extracts available title and artist words', () => {
  const { buildRiffVocabulary } = loadRiffSearch();
  const vocab = buildRiffVocabulary(sampleTracks);
  assert.ok(vocab.includes('blinding'));
  assert.ok(vocab.includes('weeknd'));
  assert.ok(vocab.includes('levitating'));
  assert.ok(!vocab.includes('hidden'));
});

test('findBestTrackMatch matches title, artist, and fuzzy typos', () => {
  const { findBestTrackMatch } = loadRiffSearch();

  const titleMatch = findBestTrackMatch(sampleTracks, 'blinding lights');
  assert.equal(titleMatch?.track.id, '1');
  assert.equal(titleMatch?.matchType, 'title');

  const artistMatch = findBestTrackMatch(sampleTracks, 'the weeknd');
  assert.equal(artistMatch?.matchType, 'artist');
  assert.equal(artistMatch?.list.length, 2);

  const fuzzyMatch = findBestTrackMatch(sampleTracks, 'levitatng');
  assert.equal(fuzzyMatch?.track.id, '3');

  assert.equal(findBestTrackMatch(sampleTracks, 'completely unknown track'), null);
});
