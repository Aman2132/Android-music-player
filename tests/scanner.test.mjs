import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

// Exercise the real scanning loop with a fake MediaStore and native reader.
const source = readFileSync(new URL('../src/services/deviceLibrary.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function scanner(count, granted = true) {
  const calls = { offsets: [], reads: 0, checks: 0, requested: 0, checked: 0, concurrency: 0, maxConcurrency: 0 };
  class Query {
    start = 0;
    size = 100;
    eq() { return this; }
    orderBy() { return this; }
    offset(value) { this.start = value; return this; }
    limit(value) { this.size = value; return this; }
    async exe() {
      calls.offsets.push(this.start);
      return Array.from({ length: Math.max(0, Math.min(this.size, count - this.start)) }, (_, n) => {
        const id = `content://media/external/audio/media/${this.start + n}`;
        return { id, async getInfo() { return { id, filename: `${n}.mp3`, uri: `file:///Music/${n}.mp3`, duration: 5, modificationTime: 1 }; } };
      });
    }
  }
  const media = { Query, AssetField: {}, MediaType: { AUDIO: 'audio' },
    async requestPermissionsAsync() { calls.requested++; return { granted }; },
    async getPermissionsAsync() { calls.checked++; return { granted }; } };
  const modules = {
    'expo-document-picker': {},
    'expo-file-system': { File: class { exists = true; } },
    'expo-media-library': media,
    'react-native': { Platform: { OS: 'android' } },
    '@/data/catalog': { DEVICE_COLOR_PALETTES: [['#000', '#111']] },
    '@/services/audioMetadata': {
      hasNativeMetadata: true,
      async readAudioMetadata() {
        calls.reads++;
        calls.concurrency++;
        calls.maxConcurrency = Math.max(calls.maxConcurrency, calls.concurrency);
        await Promise.resolve();
        calls.concurrency--;
        return { title: 'Embedded title', folder: 'Music', artwork: 'file:///art.jpg' };
      },
      async isAudioAvailable() { calls.checks++; return true; },
    },
  };
  const exports = {};
  new Function('require', 'exports', compiled)((id) => {
    assert.ok(id in modules, `Unexpected dependency: ${id}`);
    return modules[id];
  }, exports);
  return { scan: exports.scanDeviceAudioAsync, calls };
}

test('scan passes 300 files, paginates, reads tags and limits native concurrency', async () => {
  const { scan, calls } = scanner(317);
  const progress = [];
  const result = await scan({ signal: new AbortController().signal, previous: [], requestPermission: true, onProgress: (value) => progress.push(value) });
  assert.equal(result.completed, true);
  assert.equal(result.tracks.length, 317);
  assert.deepEqual(calls.offsets, [0, 100, 200, 300]);
  assert.equal(calls.maxConcurrency, 4);
  assert.equal(result.tracks[0].title, 'Embedded title');
  assert.equal(result.tracks[0].audioSource.uri, 'content://media/external/audio/media/0');
  assert.equal(progress.at(-1).processed, 317);
});

test('cancel discards partial results and stops before the next batch', async () => {
  const { scan, calls } = scanner(500);
  const controller = new AbortController();
  const result = await scan({ signal: controller.signal, previous: [], requestPermission: true,
    onProgress: (value) => { if (value.processed >= 4) controller.abort(); } });
  assert.equal(result.completed, false);
  assert.deepEqual(result.tracks, []);
  assert.equal(calls.reads, 4);
  assert.match(result.message, /cancelled/i);
});

test('automatic refresh checks permission without requesting it or replacing a denied library', async () => {
  const { scan, calls } = scanner(10, false);
  const result = await scan({ signal: new AbortController().signal, previous: [], requestPermission: false, onProgress() {} });
  assert.equal(calls.requested, 0);
  assert.equal(calls.checked, 1);
  assert.equal(result.completed, false);
  assert.deepEqual(calls.offsets, []);
});

test('unchanged tracks reuse tags and artwork while checking file access', async () => {
  const { scan, calls } = scanner(1);
  const options = { signal: new AbortController().signal, previous: [], requestPermission: true, onProgress() {} };
  const first = await scan(options);
  const again = await scan({ ...options, previous: first.tracks });
  assert.equal(again.tracks.length, 1);
  assert.equal(calls.reads, 1);
  assert.equal(calls.checks, 1);
});
