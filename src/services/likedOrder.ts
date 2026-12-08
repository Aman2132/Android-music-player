// Only reorder the supplied, still-liked IDs. Hidden songs keep their slots,
// and likes added or removed during a drag are preserved.
export function reorderLikedIds(current: string[], ordered: string[]): string[] {
  const currentSet = new Set(current);
  const requested = [...new Set(ordered)].filter((id) => currentSet.has(id));
  const requestedSet = new Set(requested);
  let index = 0;
  return current.map((id) => requestedSet.has(id) ? requested[index++] : id);
}
