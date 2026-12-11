import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/services/storage.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;

function storage(files = new Map(), legacy = new Map(), failWrite = false) {
  class File {
    constructor(...parts) { this.uri = parts.join('/'); }
    get exists() { return files.has(this.uri); }
    async text() { return files.get(this.uri); }
    create() { files.set(this.uri, ''); }
    async write(value) { if (failWrite) throw new Error('Disk full'); files.set(this.uri, value); }
    async move(destination) { files.set(destination.uri, files.get(this.uri)); files.delete(this.uri); }
  }
  const modules = {
    '@react-native-async-storage/async-storage': { async getItem(key) { return legacy.get(key); }, async setItem(key, value) { legacy.set(key, value); } },
    'expo-file-system': { File, Paths: { document: 'documents' } },
    'react-native': { Platform: { OS: 'android' } },
    '@/services/libraryRules': { DEFAULT_LIBRARY_SETTINGS: {} },
  };
  const exports = {};
  new Function('require', 'exports', compiled)((id) => modules[id], exports);
  return exports.StorageService;
}

test('library and playback survive creating a fresh storage instance', async () => {
  const files = new Map();
  const firstLaunch = storage(files);
  await firstLaunch.setDeviceTracks([{ id: 'device-1', artwork: 'file:///art.jpg' }]);
  await firstLaunch.setPlaybackSession({ queueIds: ['device-1'], currentIndex: 0, position: 42 });
  const restart = storage(files);
  assert.equal((await restart.getDeviceTracks())[0].artwork, 'file:///art.jpg');
  assert.equal((await restart.getPlaybackSession()).position, 42);
});

test('failed cache writes preserve the previous complete library', async () => {
  const files = new Map();
  await storage(files).setDeviceTracks([{ id: 'saved' }]);
  await assert.rejects(storage(files, new Map(), true).setDeviceTracks([{ id: 'partial' }]), /Disk full/);
  assert.equal((await storage(files).getDeviceTracks())[0].id, 'saved');
});

test('manual liked-song order survives a fresh launch including hidden song IDs', async () => {
  const legacy = new Map();
  await storage(new Map(), legacy).setLikedIds(['b', 'hidden', 'a']);
  assert.deepEqual(await storage(new Map(), legacy).getLikedIds(), ['b', 'hidden', 'a']);
});

test('legacy imported tracks remain available before the first file cache is written', async () => {
  const legacy = new Map([['@resonance/imported_tracks_v1', JSON.stringify([{ id: 'legacy-import' }])]]);
  assert.equal((await storage(new Map(), legacy).getImportedTracks())[0].id, 'legacy-import');
});

test('riff preferences default cleanly and persist across restarts', async () => {
  const legacy = new Map();
  assert.deepEqual(await storage(new Map(), legacy).getRiffPrefs(), {
    headset: true,
    voiceFeedback: true,
    wakeWord: 'riff',
    enabled: false,
  });
  await storage(new Map(), legacy).setRiffPrefs({
    headset: false,
    voiceFeedback: false,
    wakeWord: 'nova',
    enabled: true,
  });
  assert.deepEqual(await storage(new Map(), legacy).getRiffPrefs(), {
    headset: false,
    voiceFeedback: false,
    wakeWord: 'nova',
    enabled: true,
  });
});
