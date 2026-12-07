/**
 * Pure helpers for manual queue ordering (tap-to-order + drag-and-drop)
 * and timeline scrub ratio calculation.
 */

export function reorderArray<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    items.length <= 1 ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    fromIndex >= items.length
  ) {
    return items;
  }
  const clampedTo = Math.max(0, Math.min(items.length - 1, toIndex));
  if (fromIndex === clampedTo) return items;
  const copy = [...items];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(clampedTo, 0, moved);
  return copy;
}

export function applyTapQueueOrder<T>(
  items: T[],
  tappedIndex: number,
  pickedCount: number,
): { items: T[]; pickedCount: number } {
  if (tappedIndex < 0 || tappedIndex >= items.length) {
    return { items, pickedCount };
  }
  const safePicked = Math.max(0, Math.min(items.length, pickedCount));
  if (tappedIndex >= safePicked) {
    return {
      items: reorderArray(items, tappedIndex, safePicked),
      pickedCount: safePicked + 1,
    };
  }
  return {
    items: reorderArray(items, tappedIndex, safePicked - 1),
    pickedCount: Math.max(0, safePicked - 1),
  };
}

export function applyDragQueueOrder<T>(
  items: T[],
  fromIndex: number,
  toIndex: number,
  pickedCount: number,
): { items: T[]; pickedCount: number } {
  if (fromIndex < 0 || fromIndex >= items.length) {
    return { items, pickedCount };
  }
  const clampedTo = Math.max(0, Math.min(items.length - 1, toIndex));
  const safePicked = Math.max(0, Math.min(items.length, pickedCount));
  if (fromIndex === clampedTo) {
    return { items, pickedCount: safePicked };
  }

  const nextItems = reorderArray(items, fromIndex, clampedTo);
  let nextPicked = safePicked;
  if (fromIndex >= safePicked && clampedTo < safePicked) {
    nextPicked = Math.min(nextItems.length, safePicked + 1);
  } else if (fromIndex < safePicked && clampedTo >= safePicked) {
    nextPicked = Math.max(0, safePicked - 1);
  }
  return { items: nextItems, pickedCount: nextPicked };
}

export function computeScrubRatio(x: number, containerWidth: number, inset: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(containerWidth) || containerWidth <= 0) {
    return 0;
  }
  const trackWidth = Math.max(1, containerWidth - inset * 2);
  if (x <= inset + 6) return 0;
  const raw = (x - inset) / trackWidth;
  if (raw <= 0.025) return 0;
  if (raw >= 0.99) return 1;
  return Math.max(0, Math.min(1, raw));
}
