import assert from 'node:assert/strict';
import test from 'node:test';
import { reorderLikedIds } from '../src/services/likedOrder.ts';

test('liked order can be changed repeatedly without changing membership', () => {
  const original = ['a', 'b', 'c', 'd'];
  const first = reorderLikedIds(original, ['d', 'a', 'b', 'c']);
  assert.deepEqual(first, ['d', 'a', 'b', 'c']);
  assert.deepEqual(reorderLikedIds(first, ['d', 'c', 'a', 'b']), ['d', 'c', 'a', 'b']);
  assert.deepEqual(original, ['a', 'b', 'c', 'd']);
});

test('sorting visible likes preserves hidden songs and their positions', () => {
  assert.deepEqual(reorderLikedIds(['hidden', 'a', 'hidden2', 'b'], ['b', 'a']),
    ['hidden', 'b', 'hidden2', 'a']);
});

test('stale drag results cannot re-like removed songs or remove new likes', () => {
  assert.deepEqual(reorderLikedIds(['new', 'a', 'c'], ['c', 'b', 'a', 'c', 'unknown']),
    ['new', 'c', 'a']);
  assert.deepEqual(reorderLikedIds(['a'], []), ['a']);
  assert.deepEqual(reorderLikedIds([], ['a']), []);
});
