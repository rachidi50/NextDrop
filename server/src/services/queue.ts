/** Queue ordering. Pure, so the rules are easy to test. */
export interface Rankable { status: string; tipTotal: number; votes: number; createdAt: Date; pinnedIndex?: number | null; pinnedAt?: Date | null }

export function byPriority(a: Rankable, b: Rankable) {
  const paidA = a.tipTotal > 0, paidB = b.tipTotal > 0;
  if (paidA !== paidB) return paidA ? -1 : 1;
  if (paidA) return b.tipTotal - a.tipTotal || +a.createdAt - +b.createdAt;
  return b.votes - a.votes || +a.createdAt - +b.createdAt;
}

/**
 * 1. "Up next" songs come first.  2. Confirmed tips, highest total first, then oldest.
 * 3. Free requests by votes, then oldest.  4. A song the DJ placed by hand keeps its position.
 */
export function rankQueue<T extends Rankable>(items: T[]): T[] {
  const pinned = items.filter((i) => i.pinnedIndex != null).sort((a, b) => a.pinnedIndex! - b.pinnedIndex! || +(b.pinnedAt ?? 0) - +(a.pinnedAt ?? 0));
  const free = items.filter((i) => i.pinnedIndex == null);
  const out = [...free.filter((i) => i.status === 'up_next').sort(byPriority), ...free.filter((i) => i.status !== 'up_next').sort(byPriority)];
  for (const p of pinned) out.splice(Math.min(p.pinnedIndex!, out.length), 0, p);
  return out;
}

/** Same song, different spelling: strip accents, brackets, "feat." and punctuation. */
export function normalizeText(s: string) {
  return s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[([].*?[)\]]/g, ' ').replace(/\b(feat|ft|featuring)\b.*$/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
export const songKey = (title: string, artist: string) => `${normalizeText(title) || title.toLowerCase()}|${normalizeText(artist.split(/,|&/)[0]) || artist.toLowerCase()}`;
