import { env } from '../../config/env.js';
import { normalizeText } from '../queue.js';
import { deezerMusic } from './deezer.js';
import { demoMusic } from './demo.js';
import type { Track } from './types.js';

const TTL = 10 * 60_000, MAX = 2000;
const searches = new Map<string, { at: number; tracks: Track[] }>();
const tracks = new Map<string, Track>();
const remember = (t: Track) => {
  if (tracks.size > MAX * 5) tracks.delete(tracks.keys().next().value!);
  tracks.set(`${t.provider}:${t.trackId}`, t);
};

export async function searchMusic(q: string, limit = 20): Promise<{ tracks: Track[]; offline: boolean }> {
  const key = normalizeText(q);
  if (key.length < 2) return { tracks: [], offline: false };
  const hit = searches.get(key);
  if (hit && Date.now() - hit.at < TTL) return { tracks: hit.tracks, offline: false };
  if (env.MUSIC_PROVIDER === 'deezer' && !env.isTest) {
    try {
      const found = await deezerMusic.search(q, limit);
      found.forEach(remember);
      if (searches.size > MAX) searches.delete(searches.keys().next().value!);
      searches.set(key, { at: Date.now(), tracks: found });
      return { tracks: found, offline: false };
    } catch (e) {
      console.warn('Music search fell back to the offline catalogue:', (e as Error).message);
    }
  }
  return { tracks: await demoMusic.search(q, limit), offline: true };
}

/** The server resolves the track itself, so a guest cannot submit an invented title. */
export async function resolveTrack(provider: string, id: string): Promise<Track | null> {
  const hit = tracks.get(`${provider}:${id}`);
  if (hit) return hit;
  if (provider === 'demo') return demoMusic.get(id);
  if (provider === 'deezer') {
    const t = await deezerMusic.get(id).catch(() => null);
    if (t) remember(t);
    return t;
  }
  return null;
}
