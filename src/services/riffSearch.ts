import type { Track } from '@/types/music';

export interface RiffTrackMatch {
  track: Track;
  list: Track[];
  label: string;
  matchType: 'title' | 'artist';
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(value: string): string[] {
  return normalizeText(value)
    .split(' ')
    .filter((word) => word.length >= 2);
}

function isWithinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function tokenOverlapScore(queryTokens: string[], targetTokens: string[]): number {
  if (queryTokens.length === 0 || targetTokens.length === 0) return 0;
  let matched = 0;
  for (const qt of queryTokens) {
    if (targetTokens.includes(qt)) {
      matched += 1;
    } else if (qt.length >= 4 && targetTokens.some((tt) => tt.length >= 4 && isWithinOneEdit(qt, tt))) {
      matched += 0.85;
    }
  }
  return (matched / queryTokens.length) * 70;
}

export function buildRiffVocabulary(tracks: Track[]): string[] {
  const seen = new Set<string>();
  for (const track of tracks) {
    if (track.available === false) continue;
    for (const word of [...tokenize(track.title), ...tokenize(track.artist)]) {
      seen.add(word);
      if (seen.size >= 600) return Array.from(seen);
    }
  }
  return Array.from(seen);
}

export function findBestTrackMatch(tracks: Track[], rawQuery: string): RiffTrackMatch | null {
  const query = normalizeText(rawQuery);
  if (!query) return null;
  const available = tracks.filter((track) => track.available !== false);
  if (available.length === 0) return null;

  const queryTokens = tokenize(query);
  let best: { track: Track; score: number; matchType: 'title' | 'artist' } | null = null;

  for (const track of available) {
    const title = normalizeText(track.title);
    const artist = normalizeText(track.artist);
    let score = 0;
    let matchType: 'title' | 'artist' = 'title';

    if (title === query) {
      score = 100;
    } else if (title.includes(query)) {
      score = 85;
    } else if (artist === query) {
      score = 82;
      matchType = 'artist';
    } else if (artist.includes(query)) {
      score = 72;
      matchType = 'artist';
    } else {
      const titleScore = tokenOverlapScore(queryTokens, tokenize(title));
      const artistScore = tokenOverlapScore(queryTokens, tokenize(artist));
      if (artistScore > titleScore) {
        score = artistScore;
        matchType = 'artist';
      } else {
        score = titleScore;
      }
    }

    if (score >= 50 && (!best || score > best.score)) {
      best = { track, score, matchType };
    }
  }

  if (!best) return null;

  if (best.matchType === 'artist') {
    const targetArtist = normalizeText(best.track.artist);
    const artistTracks = available.filter((t) => normalizeText(t.artist) === targetArtist);
    const list = artistTracks.length > 0 ? artistTracks : [best.track];
    return {
      track: list[0],
      list,
      label: best.track.artist,
      matchType: 'artist',
    };
  }

  return {
    track: best.track,
    list: available,
    label: best.track.title,
    matchType: 'title',
  };
}
