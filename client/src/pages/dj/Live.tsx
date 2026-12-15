import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, GripVertical, Keyboard, Maximize, MoreHorizontal, Pause, Pin, Play, Search, SkipForward, SlidersHorizontal, Square, Users, X } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Count } from '@/components/Count';
import { EventSettings } from '@/components/EventSettings';
import { Bars, btn, Button, Confirm, Cover, cx, Empty, Live as LiveTag, Loading, Modal, Problem } from '@/components/ui';
import { post, send } from '@/lib/api';
import { ago, dh, heat, num } from '@/lib/format';
import { useAction, useLoad, useTitle } from '@/lib/hooks';
import { getSocket } from '@/lib/socket';
import { useApp } from '@/lib/store';

interface Req { id: string; track: { title: string; artist: string; artwork?: string; explicit?: boolean }; status: string; votes: number; nickname?: string; tipTotal: number; tipCount: number; notes: { nickname?: string; message: string; amount: number }[]; guests: number; pinned: boolean; createdAt: string; position: number }
interface DjState { eventId: string; status: string; settings: any; stats: { net?: number; gross?: number; tips: number; requests: number }; guests: number; playing: Req | null; queue: Req[] }
type Act = 'accepted' | 'up_next' | 'playing' | 'played' | 'declined';

export default function Live() {
  const { t } = useTranslation(), { data, error, reload, loading } = useLoad<{ live: { event: any; state: DjState } | null }>('/dj/live');
  useTitle(t('n.live'));
  if (!data) return error ? <Problem text={error} retry={reload} /> : <Loading />;
  if (!data.live) return loading ? <Loading /> : <Empty title={t('v.none')}><p className="mb-5">{t('v.noneD')}</p><Link to="/app/events" className={btn()}>{t('n.events')}</Link></Empty>;
  return <Console key={data.live.event.id} event={data.live.event} initial={data.live.state} onEnd={reload} refresh={reload} />;
}

function Console({ event, initial, onEnd, refresh }: { event: any; initial: DjState; onEnd(): void; refresh(): void }) {
  const { t } = useTranslation(), [s, setS] = useState(initial), [sel, setSel] = useState<string | null>(null), [q, setQ] = useState(''), [panel, setPanel] = useState<null | 'controls' | 'keys' | 'end'>(null), [online, setOnline] = useState(true), [full, setFull] = useState(false);
  const { run } = useAction(), toast = useApp((x) => x.toast), root = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null);
  useEffect(() => setS(initial), [initial]);
  useEffect(() => {
    const k = getSocket();
    const state = (x: DjState) => { if (x.eventId === event.id) setS(x); };
    const presence = (x: { eventId: string; guests: number }) => { if (x.eventId === event.id) setS((p) => ({ ...p, guests: x.guests })); };
    const tip = (x: { amount: number; nickname?: string }) => toast(t('v.newTip', { amount: dh(x.amount), name: x.nickname || t('v.anon') }), 'tip');
    const up = () => { setOnline(true); refresh(); }, down = () => setOnline(false);
    k.on('dj:state', state).on('presence', presence).on('tip', tip).on('connect', up).on('disconnect', down);
    return () => { k.off('dj:state', state).off('presence', presence).off('tip', tip).off('connect', up).off('disconnect', down); };
  }, [event.id, t, toast, refresh]);
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);

  const url = `/dj/events/${event.id}`;
  const act = useCallback((id: string, action: Act) => run(async () => {
    // Show the result at once; the server's state follows within a moment.
    setS((p) => ['accepted', 'up_next'].includes(action) ? { ...p, queue: p.queue.map((r) => (r.id === id ? { ...r, status: action } : r)) } : { ...p, playing: action === 'playing' ? p.queue.find((r) => r.id === id) ?? p.playing : p.playing?.id === id ? null : p.playing, queue: p.queue.filter((r) => r.id !== id) });
    try { const r = await post(`${url}/requests/${id}/action`, { action }); if (r.refunds) toast(t('v.refunded', { n: r.refunds })); } catch (e) { refresh(); throw e; }
  }), [run, url, toast, t, refresh]);
  const setting = useCallback((patch: Record<string, unknown>) => run(async () => { await send('PATCH', `${url}/settings`, patch); setS((p) => ({ ...p, settings: { ...p.settings, ...patch } })); }), [run, url]);
  const pin = useCallback((id: string, index: number | null) => run(() => post(`${url}/requests/${id}/pin`, { index })), [run, url]);
  const fullscreen = () => void (document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen());

  const list = useMemo(() => { const x = q.trim().toLowerCase(); return x ? s.queue.filter((r) => `${r.track.title} ${r.track.artist} ${r.nickname ?? ''}`.toLowerCase().includes(x)) : s.queue; }, [s.queue, q]);
  const current = list.find((r) => r.id === sel) ?? list[0];
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const el = e.target as HTMLElement;
    if (e.ctrlKey || e.metaKey || e.altKey || panel || document.querySelector('dialog[open]')) return;
    if (el.matches('input, textarea, select')) { if (e.key === 'Escape') el.blur(); return; }
    const i = current ? list.indexOf(current) : -1, go = (n: number) => { const r = list[Math.max(0, Math.min(list.length - 1, n))]; if (r) { setSel(r.id); document.getElementById(`r-${r.id}`)?.scrollIntoView({ block: 'nearest' }); } };
    const on = (a: Act) => { if (!current) return; const after = list[i + 1] ?? list[i - 1]; if (!['accepted', 'up_next'].includes(a)) setSel(after?.id ?? null); else setSel(current.id); void act(current.id, a); };
    const map: Record<string, () => void> = {
      arrowdown: () => go(i + 1), arrowup: () => go(i - 1), a: () => on('accepted'), n: () => on('up_next'), p: () => on('playing'), x: () => on('declined'), d: () => { if (s.playing) void act(s.playing.id, 'played'); },
      ' ': () => void setting({ requestsPaused: !s.settings.requestsPaused }), f: fullscreen, '/': () => search.current?.focus(), '?': () => setPanel('keys'),
    };
    const fn = map[e.key.toLowerCase()];
    if (!fn || (e.key === ' ' && el.closest('button, a, [role=button]')) || (e.key.startsWith('Arrow') && el.closest('[data-grip]'))) return;
    e.preventDefault(); fn();
  };
  useEffect(() => { const f = (e: KeyboardEvent) => keys.current(e); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDrag = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = s.queue.findIndex((r) => r.id === active.id), to = s.queue.findIndex((r) => r.id === over.id);
    setS((p) => ({ ...p, queue: arrayMove(p.queue, from, to).map((r, i) => ({ ...r, position: i + 1, pinned: r.id === active.id || r.pinned })) }));
    void pin(String(active.id), to);
  };
  const paused = s.settings.requestsPaused;
  return (
    <div ref={root} className={cx('-mx-4 -my-8 bg-black px-4 pb-10 sm:-mx-8 sm:px-8', full ? '!m-0 h-dvh overflow-y-auto' : 'min-h-[calc(100dvh-4rem)]')}>
      {!online && <div role="alert" className="-mx-4 bg-warn px-4 py-2 text-center font-semibold text-ink sm:-mx-8">{t('v.offline')}</div>}
      <header className="flex flex-wrap items-center gap-x-8 gap-y-4 py-5">
        <div className="min-w-0"><div className="flex items-center gap-3"><LiveTag /><h1 className="truncate text-2xl">{event.name}</h1></div><p className="mt-1 text-mute">{event.venue}, {event.city}</p></div>
        <div className="ms-auto flex items-center gap-8"><p className="flex items-center gap-2 text-2xl font-bold" aria-label={t('m.guests')} title={t('m.guests')}><Users className="size-6 text-dim" /><span className="num">{num(s.guests)}</span></p>{s.stats.net != null && <div className="text-end"><p className="text-sm text-dim">{t('v.earned')}</p><Count value={s.stats.net} format={dh} className="text-4xl font-bold text-ok" /></div>}</div>
      </header>

      <section aria-label={t('st.playing')} className="flex flex-wrap items-center gap-4 border-y border-white/15 py-4">
        {s.playing ? <><Cover src={s.playing.track.artwork} title={s.playing.track.title} className="size-20" /><div className="min-w-0 flex-1"><p className="flex items-center gap-2 text-sm font-medium text-pink"><Bars className="h-4" />{t('st.playing')}</p><p className="truncate font-display text-3xl font-bold" dir="auto">{s.playing.track.title}</p><p className="truncate text-lg text-mute">{s.playing.track.artist}</p></div><Button size="lg" variant="ghost" className="max-sm:w-full" onClick={() => act(s.playing!.id, 'played')}><Check className="size-5" />{t('v.played')}</Button></> : <p className="py-5 text-lg text-dim">{t('v.nothing')}</p>}
      </section>

      <div className="sticky top-16 z-20 -mx-4 flex flex-wrap items-center gap-2 bg-black px-4 py-3 sm:-mx-8 sm:px-8" style={full ? { top: 0 } : undefined}>
        <Button variant={paused ? 'primary' : 'ghost'} onClick={() => setting({ requestsPaused: !paused })}>{paused ? <Play className="size-5 fill-current" /> : <Pause className="size-5 fill-current" />}{t(paused ? 'v.resume' : 'v.pause')}</Button>
        <div className="relative min-w-40 flex-1 sm:max-w-xs"><Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-dim" /><input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('v.k.search')} placeholder={t('a.search')} className="min-h-11 w-full rounded-full border border-white/20 bg-transparent ps-10 pe-4 focus:border-violet focus:outline-none" /></div>
        <div className="ms-auto flex gap-1"><Icon label={t('v.controls')} onClick={() => setPanel('controls')}><SlidersHorizontal /></Icon><Icon label={t('v.keys')} onClick={() => setPanel('keys')} className="max-md:hidden"><Keyboard /></Icon><Icon label={t('v.k.full')} onClick={fullscreen}><Maximize /></Icon><Button variant="danger" onClick={() => setPanel('end')}><Square className="size-4 fill-current" /><span className="max-sm:sr-only">{t('v.end')}</span></Button></div>
      </div>
      {paused && <p role="status" className="mb-3 rounded-xl bg-warn px-4 py-2.5 font-semibold text-ink">{t('v.paused')}</p>}

      {!list.length ? <Empty title={q ? t('err.NOT_FOUND') : t('v.waiting')} /> : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDrag}><SortableContext items={list.map((r) => r.id)} strategy={verticalListSortingStrategy} disabled={!!q}>
          <ol className="space-y-2"><AnimatePresence initial={false}>{list.map((r) => <Row key={r.id} r={r} active={current?.id === r.id} canDrag={!q} onSelect={setSel} act={act} pin={pin} url={url} />)}</AnimatePresence></ol>
        </SortableContext></DndContext>)}

      <Modal open={panel === 'controls'} onClose={() => setPanel(null)} title={t('v.controls')}><EventSettings value={s.settings} policyLocked={s.stats.tips > 0} onSave={setting} /></Modal>
      <Modal open={panel === 'keys'} onClose={() => setPanel(null)} title={t('v.keys')}><dl className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-3">{[['↑ ↓', 'v.k.move'], ['A', 'v.accept'], ['N', 'v.next'], ['P', 'v.play'], ['D', 'v.played'], ['X', 'v.decline'], ['Space', 'v.k.pause'], ['/', 'v.k.search'], ['F', 'v.k.full']].map(([k, l]) => <div key={k} className="contents"><dt><kbd className="num inline-grid h-9 min-w-9 place-items-center rounded-lg border border-white/25 px-2.5 font-bold">{k}</kbd></dt><dd>{t(l)}</dd></div>)}</dl></Modal>
      <Confirm open={panel === 'end'} onClose={() => setPanel(null)} danger title={t('v.endT')} yes={t('v.end')} body={<><p>{t('v.endD')}</p>{s.settings.refundPolicy === 'not_played' && <p className="mt-2">{t('v.endRefund')}</p>}</>} onYes={() => run(async () => { const r = await post(`${url}/end`); if (document.fullscreenElement) await document.exitFullscreen(); toast(r.stats.net != null ? t('v.ended', { net: dh(r.stats.net) }) : t('v.endedTeam')); onEnd(); })} />
    </div>
  );
}
const Icon = ({ label, onClick, children, className }: { label: string; onClick(): void; children: React.ReactNode; className?: string }) => <button type="button" aria-label={label} title={label} onClick={onClick} className={cx('grid size-11 place-items-center rounded-full text-mute transition hover:bg-white/10 hover:text-white [&_svg]:size-5', className)}>{children}</button>;

const Row = memo(function Row({ r, active, canDrag, onSelect, act, pin, url }: { r: Req; active: boolean; canDrag: boolean; onSelect(id: string): void; act(id: string, a: Act): void; pin(id: string, i: number | null): void; url: string }) {
  const { t } = useTranslation(), { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: r.id }), [menu, setMenu] = useState(false), { run } = useAction(), next = r.status === 'up_next', note = r.notes[r.notes.length - 1], canFilter = useApp((s) => s.me!.plan!.features.filtering);
  const big = 'flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl px-4 font-semibold transition active:scale-95 lg:flex-none';
  const extra = (path: string, body?: object) => { setMenu(false); void run(() => post(`${url}/requests/${r.id}/${path}`, body), { ok: t('a.saved') }); };
  return (
    <li ref={setNodeRef} id={`r-${r.id}`} style={{ transform: CSS.Transform.toString(transform), transition }} className={cx('relative', isDragging && 'z-10')} onPointerDown={() => onSelect(r.id)}>
      <motion.div initial={{ opacity: 0, backgroundColor: r.tipTotal ? heat(r.tipTotal) : '#3a3a4d' }} animate={{ opacity: 1, backgroundColor: next ? '#1d1838' : active ? '#1b1b26' : '#101016' }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} className={cx('relative flex flex-wrap items-center gap-x-4 gap-y-3 overflow-hidden rounded-2xl p-3 ps-5 outline-2 -outline-offset-2', active ? 'outline-white/70' : 'outline-transparent', isDragging && 'shadow-2xl')}>
        <span aria-hidden className="absolute inset-y-0 start-0 w-2" style={{ background: heat(r.tipTotal) }} />
        {canDrag && <button type="button" data-grip {...attributes} {...listeners} aria-label={t('v.drag', { title: r.track.title })} className="-mx-2 grid h-14 w-9 cursor-grab touch-none place-items-center text-dim hover:text-white active:cursor-grabbing"><GripVertical className="size-5" /></button>}
        <span className="num w-7 text-center text-2xl font-bold text-mute">{r.position}</span><Cover src={r.track.artwork} title={r.track.title} className="size-14 max-sm:hidden" />
        <div className="min-w-0 flex-1 basis-44"><p className="flex items-center gap-2"><span className="truncate font-display text-xl font-bold" dir="auto">{r.track.title}</span>{r.track.explicit && <span className="rounded bg-white/15 px-1 text-[.65rem] font-bold">E</span>}{r.pinned && <Pin className="size-4 shrink-0 text-lilac" aria-label={t('v.pinned')} />}</p><p className="truncate text-mute">{r.track.artist}</p><p className="truncate text-sm text-dim">{r.nickname || t('v.anon')}, {ago(r.createdAt)}, {t('v.votes', { n: r.votes })}{r.status !== 'pending' && <span className={next ? 'text-cyan' : 'text-lilac'}>, {t(`st.${r.status}`)}</span>}</p></div>
        <span className="num text-2xl font-bold" style={{ color: r.tipTotal ? heat(r.tipTotal) : '#8686a0' }}>{r.tipTotal ? dh(r.tipTotal) : <span className="text-base">{t('v.free')}</span>}</span>
        <div className="flex w-full gap-2 lg:w-auto">
          {r.status === 'pending' ? <button type="button" onClick={() => act(r.id, 'accepted')} className={cx(big, 'bg-white/10 hover:bg-white/20')}><Check className="size-5" />{t('v.accept')}</button> : !next && <button type="button" onClick={() => act(r.id, 'up_next')} className={cx(big, 'bg-white/10 hover:bg-white/20')}><SkipForward className="size-5" />{t('v.next')}</button>}
          <button type="button" onClick={() => act(r.id, 'playing')} className={cx(big, 'bg-white text-ink hover:bg-lilac')}><Play className="size-5 fill-current" />{t('v.play')}</button>
          <button type="button" onClick={() => act(r.id, 'declined')} aria-label={`${t('v.decline')}: ${r.track.title}`} title={t('v.decline')} className="grid size-14 shrink-0 place-items-center rounded-xl bg-bad/15 text-bad transition hover:bg-bad hover:text-ink active:scale-95"><X className="size-6" /></button>
          <button type="button" onClick={() => setMenu(true)} aria-label={t('v.more')} className="grid h-14 w-10 shrink-0 place-items-center rounded-xl text-mute hover:bg-white/10 hover:text-white"><MoreHorizontal className="size-5" /></button>
        </div>
        {note && <p className="w-full border-s-2 border-white/25 ps-3 text-mute" dir="auto">{note.message}{note.nickname && <span className="text-dim"> ({note.nickname})</span>}</p>}
      </motion.div>
      <Modal open={menu} onClose={() => setMenu(false)} title={r.track.title}><div className="flex flex-col gap-2 [&>button]:!justify-start">{r.status === 'pending' && <Button variant="ghost" onClick={() => { setMenu(false); act(r.id, 'up_next'); }}>{t('v.next')}</Button>}{r.pinned && <Button variant="ghost" onClick={() => { setMenu(false); pin(r.id, null); }}>{t('v.unpin')}</Button>}{canFilter && <><Button variant="ghost" onClick={() => extra('blacklist', { what: 'song' })}>{t('v.banSong')}</Button><Button variant="ghost" onClick={() => extra('blacklist', { what: 'artist' })}>{t('v.banArtist')}</Button></>}<Button variant="danger" onClick={() => extra('block')}>{t('v.block')}</Button></div></Modal>
    </li>
  );
});
