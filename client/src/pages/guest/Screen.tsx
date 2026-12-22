import { Party } from '@/components/Party';
import { AnimatePresence, motion } from 'framer-motion';
import { Maximize } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { addStrings } from '@/i18n';
import { guest } from '@/i18n/guest';
import { Avatar, Bars, Cover, cx, Loading, Logo, Problem } from '@/components/ui';
import { Wave } from '@/components/Wave';
import { useLoad, useTitle } from '@/lib/hooks';
import { getSocket } from '@/lib/socket';
import type { LiveState } from './types';

addStrings(guest);
/** Fullscreen page for club screens. The code itself never moves. */
export default function Screen() {
  const { slug = '' } = useParams(), { t } = useTranslation(), { data, error, reload, setData } = useLoad(`/public/events/${slug}/screen`), [idle, setIdle] = useState(false);
  useTitle(data?.event.name ?? '');
  useEffect(() => {
    const s = getSocket(), join = () => { s.emit('event:join', slug); void reload(); };
    s.on('connect', join); if (s.connected) s.emit('event:join', slug);
    return () => { s.off('connect', join); };
  }, [slug, reload]);
  useEffect(() => { if (!data) return; const s = getSocket(), f = (live: LiveState) => setData({ ...data, live }); s.on('state', f); return () => { s.off('state', f); }; }, [data]);
  useEffect(() => {
    let id = setTimeout(() => setIdle(true), 3000), lock: WakeLockSentinel | undefined;
    const wake = () => { setIdle(false); clearTimeout(id); id = setTimeout(() => setIdle(true), 3000); };
    const keep = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {}); };
    addEventListener('pointermove', wake); document.addEventListener('visibilitychange', keep); keep();
    return () => { clearTimeout(id); removeEventListener('pointermove', wake); document.removeEventListener('visibilitychange', keep); void lock?.release(); };
  }, []);
  if (!data) return error ? <Problem text={error} retry={reload} /> : <Loading className="min-h-dvh" />;
  const { event, dj, live } = data, accent = event.theme?.accent || dj.accent || '#8B5CF6', np = live.nowPlaying;
  return (
    <main className={cx('relative isolate flex h-dvh flex-col overflow-hidden p-[4vmin]', idle && 'cursor-none')} style={{ '--accent': accent } as React.CSSProperties}>
      <div aria-hidden className={cx('sway absolute inset-[-12%] -z-10', `bg-${event.theme?.background ?? 'beam'}`)} />
      <Party bars={false} />
      <Wave className="absolute inset-x-0 bottom-0 -z-10 h-[34vh] opacity-70" color={accent} />
      <header className="flex items-center justify-between"><div className="flex items-center gap-[2vmin]"><Avatar src={dj.logoUrl || dj.avatarUrl} name={dj.stageName} className="size-[9vmin] text-[4vmin]" /><div><p className="font-display text-[4.4vmin] font-bold leading-none">{dj.stageName}</p><p className="mt-[.8vmin] text-[2vmin] text-mute">{event.name}, {event.venue}</p></div></div>{!event.hideBranding && <Logo className="text-[3vmin]" />}</header>
      <div className="flex flex-1 items-center justify-center gap-[7vmin] portrait:flex-col">
        <div className="size-[56vmin] shrink-0 overflow-hidden rounded-[2.4vmin] bg-white shadow-[0_0_9vmin_-1vmin_var(--accent)] [&_svg]:size-full" role="img" aria-label="QR code" dangerouslySetInnerHTML={{ __html: data.qr }} />
        <div className="max-w-[70vmin] portrait:text-center"><h1 className="neon-text pb-[1vmin] text-[9vmin] leading-[1.02]">{t('s.scan')}</h1><p className="mt-[3vmin] text-[3.6vmin] font-semibold text-pink">{t('s.tip')}</p><p className="mt-[2vmin] text-[1.9vmin] text-mute" dir="ltr">{data.url.replace(/^https?:\/\//, '')}</p></div>
      </div>
      <footer className="flex min-h-[11vmin] items-center justify-between"><AnimatePresence mode="wait">{np && <motion.div key={np.title} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-[2vmin]"><Cover src={np.artwork} title={np.title} className="size-[11vmin]" /><div><p className="flex items-center gap-[1vmin] text-[1.9vmin] text-mute"><Bars className="h-[2vmin]" />{t('g.now')}</p><p className="font-display text-[4vmin] font-bold leading-tight" dir="auto">{np.title}</p><p className="text-[2.2vmin] text-mute">{np.artist}</p></div></motion.div>}</AnimatePresence>
        <button type="button" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())} className={cx('flex items-center gap-2 rounded-full border border-white/30 bg-ink/60 px-5 py-3 transition', idle ? 'opacity-0' : 'opacity-100')}><Maximize className="size-5" />{t('s.full')}</button></footer>
    </main>
  );
}
