import { Globe } from 'lucide-react';
const D: Record<string, { url: (h: string) => string; label: string; d: string }> = {
  instagram: { label: 'Instagram', url: (h) => `https://instagram.com/${h}`, d: 'M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM17.5 6.5v.01' },
  tiktok: { label: 'TikTok', url: (h) => `https://www.tiktok.com/@${h}`, d: 'M14 3v11.5a4 4 0 1 1-4-4M14 3c.4 2.8 2.2 4.6 5 5' },
  soundcloud: { label: 'SoundCloud', url: (h) => `https://soundcloud.com/${h}`, d: 'M3 13v4M6 11v6M9 9v8M12 7v10h7a3 3 0 0 0 .6-5.9A6 6 0 0 0 12 7' },
  youtube: { label: 'YouTube', url: (h) => `https://www.youtube.com/@${h}`, d: 'M5 5h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM10 9l5 3-5 3z' },
};
export function Socials({ links }: { links: Record<string, string> | null }) {
  const has = Object.entries(links ?? {}).filter(([k, v]) => v && (D[k] || (k === 'website' && /^https?:\/\//.test(v))));
  if (!has.length) return null;
  return <div className="flex gap-1">{has.map(([k, v]) => <a key={k} href={D[k] ? D[k].url(encodeURIComponent(v)) : v} target="_blank" rel="noopener noreferrer nofollow" aria-label={D[k]?.label ?? 'Web'} className="grid size-11 place-items-center rounded-full text-mute transition hover:bg-white/10 hover:text-white">{D[k] ? <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={D[k].d} /></svg> : <Globe className="size-5" />}</a>)}</div>;
}
