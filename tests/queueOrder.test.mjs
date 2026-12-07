import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyDragQueueOrder,
  applyTapQueueOrder,
  computeScrubRatio,
  reorderArray,
} from '../src/services/queueOrder.ts';

test('reorderArray moves elements safely and clamps out-of-range targets', () => {
  assert.deepEqual(reorderArray(['a', 'b', 'c', 'd'], 2, 0), ['c', 'a', 'b', 'd']);
  assert.deepEqual(reorderArray(['a', 'b', 'c'], 0, 99), ['b', 'c', 'a']);
  assert.deepEqual(reorderArray(['a', 'b', 'c'], -1, 1), ['a', 'b', 'c']);
});

test('applyTapQueueOrder puts 1st tap first, 2nd tap second, and toggles unpick cleanly', () => {
  let state = { items: ['a', 'b', 'c', 'd'], pickedCount: 0 };

  // Tap 'c' (index 2) -> becomes 1st
  state = applyTapQueueOrder(state.items, 2, state.pickedCount);
  assert.deepEqual(state.items, ['c', 'a', 'b', 'd']);
  assert.equal(state.pickedCount, 1);

  // Tap 'd' (index 3) -> becomes 2nd
  state = applyTapQueueOrder(state.items, 3, state.pickedCount);
  assert.deepEqual(state.items, ['c', 'd', 'a', 'b']);
  assert.equal(state.pickedCount, 2);

  // Tap 'c' (index 0, already picked) -> unpicks it, 'd' shifts to 1st
  state = applyTapQueueOrder(state.items, 0, state.pickedCount);
  assert.deepEqual(state.items, ['d', 'c', 'a', 'b']);
  assert.equal(state.pickedCount, 1);
});

test('applyDragQueueOrder preserves and updates pickedCount across zones', () => {
  // Dragging unpicked index 3 into picked zone index 0 increments pickedCount
  const intoPicked = applyDragQueueOrder(['a', 'b', 'c', 'd'], 3, 0, 1);
  assert.deepEqual(intoPicked.items, ['d', 'a', 'b', 'c']);
  assert.equal(intoPicked.pickedCount, 2);

  // Dragging picked index 0 outside picked zone index 3 decrements pickedCount
  const outOfPicked = applyDragQueueOrder(['d', 'a', 'b', 'c'], 0, 3, 2);
  assert.deepEqual(outOfPicked.items, ['a', 'b', 'c', 'd']);
  assert.equal(outOfPicked.pickedCount, 1);

  // Dragging within picked zone keeps pickedCount unchanged
  const withinPicked = applyDragQueueOrder(['a', 'b', 'c', 'd'], 0, 1, 2);
  assert.deepEqual(withinPicked.items, ['b', 'a', 'c', 'd']);
  assert.equal(withinPicked.pickedCount, 2);
});

test('computeScrubRatio snaps cleanly to exact 0 at left edge and 1 at right edge', () => {
  const width = 320;
  const inset = 10;
  // Left edge, inside inset, or slightly right of inset (within 6px / 2.5% deadzone) -> exact 0
  assert.equal(computeScrubRatio(-20, width, inset), 0);
  assert.equal(computeScrubRatio(0, width, inset), 0);
  assert.equal(computeScrubRatio(10, width, inset), 0);
  assert.equal(computeScrubRatio(15, width, inset), 0);

  // Middle -> ~0.5
  const mid = computeScrubRatio(160, width, inset);
  assert.ok(Math.abs(mid - 0.5) < 0.01);

  // Right edge -> exact 1
  assert.equal(computeScrubRatio(310, width, inset), 1);
  assert.equal(computeScrubRatio(350, width, inset), 1);
});
