import { AnimatePresence, motion } from 'framer-motion';
import { Check, Play, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dh, heat, pct } from '@/lib/format';
import type { Plan } from '@/lib/plans';
import { Button, Cover, cx, Live } from './ui';

const SONGS = [['La Vie', 'Dystinct'], ['Ya Rayah', 'Rachid Taha'], ['Calm Down', 'Rema'], ['Enty', 'Saad Lamjarred'], ['One More Time', 'Daft Punk'], ['Jerusalema', 'Master KG']];
interface Row { id: number; title: string; artist: string; who: string; tip: number; at: number }
const START: Row[] = [{ id: 1, title: 'Move', artist: 'Adam Port', who: 'Salma', tip: 5000, at: 1 }, { id: 2, title: 'Danza Kuduro', artist: 'Don Omar', who: 'Mehdi', tip: 2000, at: 2 }, { id: 3, title: 'Levels', artist: 'Avicii', who: 'Kenza', tip: 0, at: 3 }];
const sort = (r: Row[]) => [...r].sort((a, b) => b.tip - a.tip || a.at - b.at);

/** Guest phone and DJ screen side by side. Runs entirely in the browser. */
export function Simulator({ plans }: { plans: Plan[] }) {
  const { t } = useTranslation(), bps = plans.find((p) => p.code === 'pro')?.commissionBps ?? 800;
  const [song, setSong] = useState(0), [tip, setTip] = useState(10000), [rows, setRows] = useState(START), [sent, setSent] = useState<number | null>(null), [earned, setEarned] = useState(0), [now, setNow] = useState(['Innerbloom', 'RÜFÜS DU SOL']);
  const n = useRef(10), board = useRef<HTMLDivElement>(null);
  const submit = () => {
    const [title, artist] = SONGS[song], found = rows.find((r) => r.title === title);
    const next = sort(found ? rows.map((r) => (r === found ? { ...r, tip: r.tip + tip } : r)) : [...rows.slice(0, 5), { id: ++n.current, title, artist, who: t('l.sim.you'), tip, at: n.current }]);
    setRows(next);
    setEarned((e) => e + tip - Math.round((tip * bps) / 10_000));
    setSent(next.findIndex((r) => r.title === title) + 1);
    if (innerWidth < 900) setTimeout(() => board.current?.scrollIntoView({ block: 'center' }), 450);
  };
  return (
    <div className="grid grid-cols-1 items-center gap-10 min-[900px]:grid-cols-[20rem_1fr] lg:gap-16">
      <div className="mx-auto w-full max-w-[20rem]">
        <p className="mb-3 text-center text-sm text-dim">{t('l.sim.phone')}</p>
        <div className="rounded-[2.6rem] border border-white/15 bg-coal p-5 pt-7">
          <div className="mb-5 flex items-center justify-between"><span className="font-display font-bold">DJ Atlas</span><Live /></div>
          <div className="mb-4 flex min-h-11 items-center gap-2 rounded-xl bg-coal-2 px-3 text-sm text-dim" aria-hidden><Search className="size-4" />{SONGS[song][0]}</div>
          <p className="mb-2 text-sm font-medium" id="sim-pick">{t('l.sim.pick')}</p>
          <div role="radiogroup" aria-labelledby="sim-pick" className="-mx-2 mb-5 max-h-44 overflow-y-auto">
            {SONGS.map(([title, artist], i) => <button key={title} type="button" role="radio" aria-checked={i === song} onClick={() => { setSong(i); setSent(null); }} className={cx('flex w-full items-center gap-3 rounded-xl p-2 text-start transition', i === song ? 'bg-white/10' : 'hover:bg-white/5')}><Cover title={title} className="size-10" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium" dir="auto">{title}</span><span className="block truncate text-xs text-dim">{artist}</span></span>{i === song && <Check className="size-4 text-lilac" />}</button>)}
          </div>
          <p className="mb-2 text-sm font-medium" id="sim-tip">{t('l.sim.tip')}</p>
          <div role="radiogroup" aria-labelledby="sim-tip" className="mb-5 grid grid-cols-3 gap-2">{[0, 1000, 2000, 5000, 10000, 20000].map((a) => <button key={a} type="button" role="radio" aria-checked={a === tip} onClick={() => { setTip(a); setSent(null); }} className={cx('num min-h-11 rounded-xl border text-sm font-bold transition', a === tip ? 'text-ink' : 'border-white/15 text-white hover:border-white/40')} style={a === tip ? { background: a ? heat(a) : '#fff', borderColor: 'transparent' } : undefined}>{a ? dh(a) : t('l.sim.free')}</button>)}</div>
          <Button className="w-full" variant={tip ? 'tip' : 'primary'} onClick={submit}>{t('l.sim.send')}</Button>
          <p role="status" className="mt-3 min-h-5 text-center text-sm text-ok">{sent && t('l.sim.done', { n: sent })}</p>
        </div>
      </div>
      <div ref={board}>
        <p className="mb-3 text-sm text-dim">{t('l.sim.board')}</p>
        <div className="rounded-3xl bg-coal p-4 sm:p-7">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5"><div className="flex items-center gap-3"><Cover title={now[0]} className="size-14" /><div><p className="text-sm text-dim">{t('st.playing')}</p><p className="font-display text-xl font-bold" dir="auto">{now[0]}</p></div></div><div className="text-end"><p className="text-sm text-dim">{t('l.sim.earned')}</p><motion.p key={earned} initial={{ scale: earned ? 1.25 : 1, color: '#FF2D95' }} animate={{ scale: 1, color: '#ffffff' }} className="num text-3xl font-bold">{dh(earned)}</motion.p></div></div>
          <ol className="min-h-72 space-y-2"><AnimatePresence initial={false} mode="popLayout">{rows.map((r, i) => (
            <motion.li key={r.id} layout initial={{ opacity: 0, y: -50 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60 }} transition={{ type: 'spring', stiffness: 320, damping: 30 }} className="relative flex items-center gap-3 overflow-hidden rounded-2xl bg-coal-2 p-3 ps-5 sm:gap-4">
              <span className="absolute inset-y-0 start-0 w-1.5" style={{ background: heat(r.tip) }} /><span className="num w-5 text-lg font-bold text-dim">{i + 1}</span><Cover title={r.title} className="size-11 max-sm:hidden" />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium" dir="auto">{r.title}</span><span className="block truncate text-sm text-dim">{r.artist}, {r.who}</span></span>
              <span className="num font-bold" style={{ color: r.tip ? heat(r.tip) : undefined }}>{r.tip ? dh(r.tip) : t('l.sim.free')}</span>
              <button type="button" aria-label={`${t('l.sim.play')} ${r.title}`} onClick={() => { setNow([r.title, r.artist]); setRows(rows.filter((x) => x !== r)); }} className="grid size-11 place-items-center rounded-full bg-white/8 transition hover:bg-white hover:text-ink"><Play className="size-4 fill-current" /></button>
            </motion.li>))}</AnimatePresence></ol>
        </div>
        <p className="mt-4 text-sm text-dim">{t('l.sim.note', { pct: pct(bps) })}</p>
      </div>
    </div>
  );
}
