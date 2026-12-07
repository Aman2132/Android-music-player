import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_LIBRARY_SETTINGS,
  getFolderDisplayName,
  groupTracksByFolder,
  isTrackVisible,
  normalizeFolderPath,
  reconcileDeviceTracks,
} from '../src/services/libraryRules.ts';
import { resolvePlaybackSession } from '../src/services/playbackSession.ts';

const track = (id, extras = {}) => ({ id, sourceKind: 'device', folder: 'Music', available: true, ...extras });

test('folder selection includes descendants and exclusion wins without matching siblings', () => {
  const settings = { ...DEFAULT_LIBRARY_SETTINGS, includedFolders: ['Music/Rock'], excludedFolders: ['Music/Rock/Live'] };
  assert.equal(isTrackVisible(track('a', { folder: 'Music/Rock/Albums/' }), settings), true);
  assert.equal(isTrackVisible(track('a', { folder: 'Music/Rockabilly' }), settings), false);
  assert.equal(isTrackVisible(track('a', { folder: 'Music/Rock/Live/2026' }), settings), false);
});

test('recordings, alerts, and WhatsApp switches remain independent; demo tracks always hidden and imports stay visible', () => {
  const settings = { ...DEFAULT_LIBRARY_SETTINGS, hideRecordings: true, hideRingtones: true, hideWhatsAppAudio: true };
  assert.equal(isTrackVisible(track('a', { folder: 'Recordings/Voice Recorder' }), settings), false);
  assert.equal(isTrackVisible(track('a', { folder: 'Music', isRecording: true }), settings), false);
  assert.equal(isTrackVisible(track('a', { isRingtone: true }), settings), false);
  assert.equal(isTrackVisible(track('a', { folder: 'Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Audio' }), settings), false);
  assert.equal(isTrackVisible(track('a', { sourceKind: 'demo' }), DEFAULT_LIBRARY_SETTINGS), false);
  assert.equal(isTrackVisible(track('a', { sourceKind: 'imported', folder: 'Recordings' }), settings), true);
  assert.equal(isTrackVisible(track('a'), settings), true);
});

test('folder normalization and grouping organize Android storage folders cleanly', () => {
  assert.equal(normalizeFolderPath('/storage/emulated/0/Music/Rock/'), 'Music/Rock');
  assert.equal(normalizeFolderPath('Download\\Podcasts\\'), 'Download/Podcasts');
  assert.equal(normalizeFolderPath(''), 'Device Audio');
  assert.equal(getFolderDisplayName('Music/Rock'), 'Rock');

  const groups = groupTracksByFolder([
    track('1', { folder: '/storage/emulated/0/Music/Chill/', duration: 120, artwork: 'file:///art1.jpg' }),
    track('2', { folder: 'Music/Chill', duration: 80 }),
    track('3', { folder: 'Download/', duration: 60 }),
  ]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].name, 'Chill');
  assert.equal(groups[0].path, 'Music/Chill');
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].totalDuration, 200);
  assert.equal(groups[0].coverArtwork, 'file:///art1.jpg');
  assert.equal(groups[1].name, 'Download');
  assert.equal(groups[1].count, 1);
});

test('completed scans preserve missing song IDs and restore availability when files return', () => {
  const previous = [track('missing'), track('returned', { available: false })];
  const result = reconcileDeviceTracks(previous, [track('returned'), track('new')]);
  assert.equal(result.find((item) => item.id === 'missing').available, false);
  assert.equal(result.find((item) => item.id === 'returned').available, true);
  assert.equal(result.length, 3);
  assert.equal(previous[0].available, true);
});

const session = (extras = {}) => ({ queueIds: ['a', 'b', 'a'], unshuffledIds: ['a', 'b', 'a'], currentTrackId: 'a', currentIndex: 2, position: 42, sourceLabel: 'Music', ...extras });

test('restore keeps duplicate queue entries and the selected occurrence', () => {
  const result = resolvePlaybackSession(session(), [track('a'), track('b')]);
  assert.deepEqual(result.queue.map((item) => item.id), ['a', 'b', 'a']);
  assert.equal(result.index, 2);
  assert.equal(result.position, 42);
});

test('restore skips unavailable or hidden songs and does not transfer their playback position', () => {
  const result = resolvePlaybackSession(session(), [track('a', { available: false }), track('b')]);
  assert.deepEqual(result.queue.map((item) => item.id), ['b']);
  assert.equal(result.index, 0);
  assert.equal(result.position, 0);
  assert.deepEqual(result.unshuffled.map((item) => item.id), ['b']);
});

test('restore handles empty libraries and invalid saved positions', () => {
  assert.deepEqual(resolvePlaybackSession(session(), []).queue, []);
  assert.equal(resolvePlaybackSession(session({ position: NaN }), [track('a')]).position, 0);
  assert.equal(resolvePlaybackSession(null, [track('a')]).queue.length, 1);
});
