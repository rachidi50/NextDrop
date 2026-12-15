import type { MusicProvider, Track } from './types.js';

const API = 'https://api.deezer.com';
async function call(path: string): Promise<any> {
  const r = await fetch(API + path, { signal: AbortSignal.timeout(3000), headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`Deezer ${r.status}`);
  const j: any = await r.json();
  if (j.error) throw new Error(`Deezer: ${j.error.message}`);
  return j;
}
const map = (t: any): Track => ({
  provider: 'deezer', trackId: String(t.id), title: t.title, artist: t.artist?.name ?? '', album: t.album?.title ?? '',
  artwork: t.album?.cover_medium || undefined, duration: t.duration || undefined, explicit: Boolean(t.explicit_lyrics),
});
/** Metadata search only: no audio is played or stored. Commercial use needs an agreement with Deezer (docs/LEGAL.md). */
export const deezerMusic: MusicProvider = {
  name: 'deezer',
  search: async (q, limit) => ((await call(`/search?q=${encodeURIComponent(q)}&limit=${limit}`)).data ?? []).map(map),
  get: async (id) => (/^\d+$/.test(id) ? map(await call(`/track/${id}`)) : null),
};
