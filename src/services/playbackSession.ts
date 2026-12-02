import type { Track } from '../types/music';
import type { PlaybackSession } from './storage';

export function resolvePlaybackSession(saved: PlaybackSession | null, tracks: Track[]) {
  const available = new Map(tracks.filter((track) => track.available !== false).map((track) => [track.id, track]));
  const resolve = (ids: string[]) => ids.map((id) => available.get(id)).filter((track): track is Track => Boolean(track));
  const queue = saved ? resolve(saved.queueIds) : [...available.values()];
  const originalIndex = saved ? Math.max(0, Math.min(saved.currentIndex, saved.queueIds.length - 1)) : 0;
  const survivingBefore = saved ? saved.queueIds.slice(0, originalIndex).filter((id) => available.has(id)).length : 0;
  const match = saved && queue[survivingBefore]?.id === saved.currentTrackId ? survivingBefore
    : queue.findIndex((track) => track.id === saved?.currentTrackId);
  const index = match >= 0 ? match : Math.max(0, Math.min(survivingBefore, queue.length - 1));
  const rawPosition = saved && queue[index]?.id === saved.currentTrackId ? saved.position : 0;
  const position = Number.isFinite(rawPosition) ? Math.max(0, rawPosition) : 0;
  return { queue, index, position, unshuffled: saved ? resolve(saved.unshuffledIds) : queue };
}
