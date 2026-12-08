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

function nativeScanner(candidates, config = {}) {
  const calls = { cursors: [], pageLimits: [], reads: [], batchReads: [], requested: [], checked: [], picker: null, concurrency: 0, maxConcurrency: 0 };
  class Directory {
    uri = 'file:///documents/imported-audio';
    create() {}
  }
  class File {
    exists = true;
    constructor(parent, name) { this.uri = name ? `${parent.uri}/${name}` : parent; }
    async digest() { if (config.copyFails?.includes(this.uri)) throw Error('File inaccessible'); return config.hashes?.[this.uri] ?? this.uri.split('/').at(-1); }
    async copy() {}
  }
  const modules = {
    'expo-document-picker': { async getDocumentAsync(options) { calls.picker = options; return config.picked ?? { canceled: true }; } },
    'expo-file-system': { File, Directory, Paths: { document: { uri: 'file:///documents' } } },
    'expo-media-library': {
      async requestPermissionsAsync(_, types) { calls.requested.push(types); return { granted: config[types[0]] !== false }; },
      async getPermissionsAsync(_, types) {
        calls.checked.push(types);
        const type = types[0];
        return { granted: config[type] !== false, accessPrivileges: 'all' };
      },
    },
    'react-native': { Platform: { OS: 'android' } },
    '@/data/catalog': { DEVICE_COLOR_PALETTES: [['#000', '#111']] },
    '@/services/audioMetadata': {
      hasNativeMetadata: true, hasNativeMediaScan: true,
      async listDeviceMediaPage(cursor, limit) {
        calls.cursors.push(cursor);
        calls.pageLimits.push(limit);
        if (config.pageFailsAt === cursor) throw Error('Storage disconnected');
        if (config.badCursor) return [candidates[0]];
        return candidates.filter((item) => BigInt(item.cursor) > BigInt(cursor)).slice(0, config.pageSize ?? limit);
      },
      async readAudioMetadata(uri) {
        calls.reads.push(uri);
        calls.concurrency++;
        calls.maxConcurrency = Math.max(calls.maxConcurrency, calls.concurrency);
        await Promise.resolve();
        calls.concurrency--;
        if (config.readFails?.includes(uri)) throw Error('Cannot open file');
        return config.metadata?.[uri] ?? { hasAudio: true, hasVideo: false, title: 'Embedded title', duration: 5, available: true };
      },
      async readAudioMetadataBatch(uris) {
        calls.batchReads.push(uris);
        const out = {};
        for (const uri of uris) {
          out[uri] = config.metadata?.[uri] ?? { hasAudio: true, hasVideo: false, title: 'Enriched title', artwork: 'file:///art.jpg', duration: 5, available: true };
        }
        return out;
      },
      async isAudioAvailable(uri) { return !config.inaccessible?.includes(uri); },
    },
  };
  const exports = {};
  new Function('require', 'exports', compiled)((id) => modules[id], exports);
  return { ...exports, calls };
}

const candidate = (id, extra = {}) => ({ cursor: String(id), uri: `content://media/external/audio/media/${id}`,
  filename: `Song ${id}.mp3`, modificationTime: 100, size: 1234, mediaKind: 'audio', mimeType: 'audio/mpeg',
  title: `Song ${id}`, artist: 'Artist', duration: 5, folder: 'Music', ...extra });
const scanOptions = (extra = {}) => ({ signal: new AbortController().signal, previous: [], requestPermission: true, onProgress() {}, ...extra });

test('native scan skips all videos and uses fast SQL metadata for audio without per-file reads', async () => {
  const files = [
    candidate(1),
    candidate(2, { uri: 'content://media/external/video/media/2', filename: 'clip.mp4', mediaKind: 'video', mimeType: 'video/mp4' }),
    candidate(3, { uri: 'content://files/3', filename: 'song.opus', mediaKind: 'file', mimeType: 'application/octet-stream' }),
    candidate(4, { uri: 'content://files/4', filename: 'movie.mkv', mediaKind: 'file', mimeType: 'video/x-matroska' }),
    candidate(5, { uri: 'content://files/5', filename: 'music-video.webm', mediaKind: 'file', mimeType: 'application/octet-stream' }),
  ];
  const api = nativeScanner(files, {
    metadata: {
      [files[2].uri]: { hasAudio: true, hasVideo: false, title: 'Opus Track' },
      [files[4].uri]: { hasAudio: true, hasVideo: true },
    },
  });
  const result = await api.scanDeviceAudioAsync(scanOptions());
  assert.equal(result.completed, true);
  assert.deepEqual(result.tracks.map((track) => track.filename), ['Song 1.mp3', 'song.opus']);
  assert.deepEqual(api.calls.requested, [['audio']]);
  assert.equal(api.calls.pageLimits[0], 500);
  // Only the unclassified audio candidate (files[2]) and unclassified non-video-mime (files[4]) required per-file read
  assert.deepEqual(api.calls.reads, [files[2].uri, files[4].uri]);
  assert.equal(result.tracks[0].title, 'Song 1');
  assert.equal(result.tracks[0].metadataVersion, 2);
});

test('native scan handles large libraries with 500-item pages and zero per-file reads for audio items', async () => {
  const files = Array.from({ length: 650 }, (_, index) => candidate(index * 2 + 1));
  const api = nativeScanner(files, { pageSize: 200 });
  const progress = [];
  const result = await api.scanDeviceAudioAsync(scanOptions({ onProgress: (value) => progress.push(value) }));
  assert.equal(result.tracks.length, 650);
  assert.equal(api.calls.cursors.length, 5);
  assert.equal(api.calls.reads.length, 0);
  assert.equal(progress.at(-1).processed, 650);
  assert.equal(progress.at(-1).found, 650);
});

test('native scan deduplicates URIs, preserves playlist IDs, and reuses metadataVersion 3 cache', async () => {
  const files = [candidate(1), candidate(2, { uri: candidate(1).uri })];
  const api = nativeScanner(files);
  const old = { id: 'old-playlist-id', audioSource: { uri: files[0].uri }, metadataVersion: 3, filename: files[0].filename, mediaFingerprint: '100:1234:audio', title: 'Cached Title' };
  const first = await api.scanDeviceAudioAsync(scanOptions({ previous: [old] }));
  assert.equal(first.tracks.length, 1);
  assert.equal(first.tracks[0].id, 'old-playlist-id');
  assert.equal(first.tracks[0].title, 'Cached Title');
  assert.equal(first.tracks[0].metadataVersion, 3);
  files[0].size++;
  const second = await api.scanDeviceAudioAsync(scanOptions({ previous: first.tracks }));
  assert.equal(second.tracks[0].metadataVersion, 2);
});

test('enrichTracksMetadataAsync enriches uncached tracks in batches and skips metadataVersion 3 tracks', async () => {
  const api = nativeScanner([], {
    metadata: {
      'content://media/external/audio/media/1': { title: 'Rich Title', artwork: 'file:///cover.jpg', duration: 210 },
    },
  });
  const tracks = [
    { id: 't1', sourceKind: 'device', audioSource: { uri: 'content://media/external/audio/media/1' }, metadataVersion: 2, available: true },
    { id: 't2', sourceKind: 'device', audioSource: { uri: 'content://media/external/audio/media/2' }, metadataVersion: 3, available: true },
  ];
  const merged = new Map();
  await api.enrichTracksMetadataAsync(tracks, {
    signal: new AbortController().signal,
    onBatch: (updates) => updates.forEach((v, k) => merged.set(k, v)),
  });
  assert.deepEqual(api.calls.batchReads, [['content://media/external/audio/media/1']]);
  assert.equal(merged.get('t1').title, 'Rich Title');
  assert.equal(merged.get('t1').artwork, 'file:///cover.jpg');
  assert.equal(merged.get('t1').metadataVersion, 3);
  assert.equal(merged.has('t2'), false);
});

test('cancelled, failed, and non-advancing native pages never publish partial results', async () => {
  const files = Array.from({ length: 10 }, (_, index) => candidate(index + 1, { mediaKind: 'file' }));
  const controller = new AbortController();
  const cancelled = nativeScanner(files);
  const result = await cancelled.scanDeviceAudioAsync(scanOptions({ signal: controller.signal,
    onProgress: (value) => { if (value.processed >= 4) controller.abort(); } }));
  assert.equal(result.completed, false);
  assert.deepEqual(result.tracks, []);
  const failed = nativeScanner(files, { pageSize: 4, pageFailsAt: '4' });
  const failure = await failed.scanDeviceAudioAsync(scanOptions());
  assert.equal(failure.completed, false);
  assert.deepEqual(failure.tracks, []);
  assert.match(failure.message, /Storage disconnected/);
  const invalid = await nativeScanner(files, { badCursor: true }).scanDeviceAudioAsync(scanOptions());
  assert.equal(invalid.completed, false);
  assert.match(invalid.message, /invalid scan cursor/);
});

test('automatic native scans never prompt and reject denied audio permission', async () => {
  const denied = nativeScanner([], { audio: false });
  const result = await denied.scanDeviceAudioAsync(scanOptions({ requestPermission: false }));
  assert.equal(result.completed, false);
  assert.equal(denied.calls.requested.length, 0);
  assert.equal(denied.calls.cursors.length, 0);
  assert.equal(await denied.hasDeviceMediaPermissionAsync(), false);
});

test('import rejects video tracks, validates audio streams, deduplicates content and isolates failures', async () => {
  const assets = [
    { name: 'song.ogg', mimeType: 'audio/ogg', uri: 'content://picked/1' },
    { name: 'same.bin', mimeType: 'application/octet-stream', uri: 'content://picked/2' },
    { name: 'silent.webm', mimeType: 'video/webm', uri: 'content://picked/3' },
    { name: 'broken.m4a', mimeType: 'audio/mp4', uri: 'content://picked/4' },
    { name: 'clip.mp4', mimeType: 'video/mp4', uri: 'content://picked/5' },
  ];
  const api = nativeScanner([], { picked: { assets },
    hashes: { [assets[0].uri]: 'same-hash', [assets[1].uri]: 'same-hash' },
    metadata: {
      [assets[2].uri]: { hasAudio: false, hasVideo: false },
      [assets[4].uri]: { hasAudio: true, hasVideo: true },
    },
    copyFails: [assets[3].uri] });
  const result = await api.pickAudioFilesAsync();
  assert.equal(api.calls.picker.type, '*/*');
  assert.equal(result.tracks.length, 1);
  assert.equal(result.skippedCount, 3);
  assert.equal(result.tracks[0].audioSource.uri, 'file:///documents/imported-audio/same-hash.ogg');
  assert.equal(result.canceled, false);
});
