import { Party } from '@/components/Party';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronUp, Search, WifiOff, X, Zap } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import i18n, { addStrings } from '@/i18n';
import { guest } from '@/i18n/guest';
import { Avatar, Bars, btn, Button, Cover, cx, Empty, Field, LangSwitch, Live, Loading, Logo, Mark, Modal, Problem, Simulated, Status, TextArea } from '@/components/ui';
import { Socials } from '@/components/Socials';
import { InstallButton } from '@/components/Install';
import { remember } from '@/lib/app';
import { ApiError, errText, get, newKey, post } from '@/lib/api';
import { dateTime, dh, duration, heat } from '@/lib/format';
import { useTitle } from '@/lib/hooks';
import { getSocket, resetSocket } from '@/lib/socket';
import { useApp } from '@/lib/store';
import type { EventData, LiveState, QueueItem, Track } from './types';

addStrings(guest);
type Pick = { kind: 'track'; track: Track } | { kind: 'boost'; item: QueueItem } | { kind: 'direct' };
type Done = { position: number | null; title?: string; merged?: boolean; tip?: number };

const cacheKey = (slug: string) => `nd-ev-${slug}`;
const readCache = (slug: string): EventData | null => { try { return JSON.parse(sessionStorage.getItem(cacheKey(slug)) ?? 'null'); } catch { return null; } };

export default function EventPage() {
  const { slug = '' } = useParams(), { t } = useTranslation(), [params, setParams] = useSearchParams(), toast = useApp((s) => s.toast);
  const [data, setData] = useState<EventData | null>(() => readCache(slug)), [error, setError] = useState<string | null>(null), [online, setOnline] = useState(true);
  const [pick, setPick] = useState<Pick | null>(null), [done, setDone] = useState<Done | null>(null), [paying, setPaying] = useState(false), [showMine, setShowMine] = useState(false);
  useTitle(data ? `${data.event.name}, ${data.dj.stageName}` : '');

  const load = useCallback(async () => {
    try {
      const d = await get<EventData>(`/public/events/${slug}?lang=${i18n.language}`, 4);
      setData(d); setError(null);
      remember({ slug: d.event.slug, name: d.event.name, dj: d.dj.stageName });
      try { sessionStorage.setItem(cacheKey(slug), JSON.stringify(d)); } catch { /* private mode */ }
      return d;
    } catch (e) { setError(errText(e)); return null; }
  }, [slug]);

  useEffect(() => {
    let stop = false, off = () => {};
    void load().then(() => {
      if (stop) return;
      resetSocket(); // the first response sets the guest cookie
      const s = getSocket();
      let first = true;
      const join = () => { setOnline(true); s.emit('event:join', slug); if (!first) void load(); first = false; };
      const state = (live: LiveState) => setData((d) => d && { ...d, live });
      const status = (m: { id: string; status: string; title: string }) => {
        setData((d) => d && { ...d, me: { ...d.me, requests: d.me.requests.map((r) => (r.id === m.id ? { ...r, status: m.status } : r)) } });
        if (i18n.exists(`g.n.${m.status}`)) { toast(i18n.t(`g.n.${m.status}`, { title: m.title }), m.status === 'declined' ? 'bad' : m.status === 'playing' ? 'tip' : 'ok'); navigator.vibrate?.(m.status === 'playing' ? [80, 60, 160] : 60); }
      };
      const refunded = (m: { amount: number }) => toast(i18n.t('g.n.refunded', { amount: dh(m.amount) }));
      const lost = () => setOnline(false);
      s.on('connect', join).on('disconnect', lost).on('connect_error', lost).on('state', state).on('request:status', status).on('tip:refunded', refunded);
      if (s.connected) join();
      off = () => { resetSocket(); };
    });
    return () => { stop = true; off(); };
  }, [slug, load, toast]);

  // Back from the payment page
  const tx = params.get('tx');
  useEffect(() => {
    if (!tx) return;
    let stop = false;
    setPaying(true);
    void (async () => {
      for (let i = 0; i < 12 && !stop; i++) {
        const p = await get(`/public/payments/${tx}`).catch(() => null);
        if (p && p.status !== 'pending') {
          if (stop) return;
          if (p.status === 'paid') { const d = await load(); const q = d?.live.queue.find((r) => r.id === p.requestId); setDone({ position: q?.position ?? null, title: q?.track.title, tip: p.amount }); } else toast(i18n.t('g.payFailed'), 'bad');
          break;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      if (!stop) { setPaying(false); setParams({}, { replace: true }); }
    })();
    return () => { stop = true; };
  }, [tx, load, setParams, toast]);

  if (!data) return error ? <Problem text={error} retry={load} /> : <Loading className="min-h-dvh" />;
  const { event, dj, live, me } = data, accent = event.theme?.accent || dj.accent || '#8B5CF6', open = live.status === 'live' && !me.blocked;
  const vote = async (r: QueueItem) => {
    const on = !me.voted.includes(r.id);
    const apply = (v: boolean) => setData((d) => d && { ...d, me: { ...d.me, voted: v ? [...d.me.voted, r.id] : d.me.voted.filter((x) => x !== r.id) } });
    apply(on);
    try { await post(`/public/events/${slug}/requests/${r.id}/vote`, { on }); } catch (e) { apply(!on); toast(errText(e), 'bad'); }
  };
  const active = me.requests.filter((r) => !['played', 'declined'].includes(r.status));

  return (
    <div className="relative isolate mx-auto min-h-dvh max-w-xl pb-32" style={{ '--accent': accent } as React.CSSProperties}>
      <Party fixed bars={false} />
      {!online && <div role="status" className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-warn py-1.5 text-sm font-medium text-ink"><WifiOff className="size-4" />{t('g.reconnecting')}</div>}
      <header className="relative isolate overflow-clip px-5 pb-6 pt-4">
        {event.coverUrl ? <><img src={event.coverUrl} alt="" className="absolute inset-0 -z-20 size-full object-cover" /><div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-ink/75 to-ink/40" /></> : <div className={cx('absolute inset-0 -z-10 [mask-image:linear-gradient(black_40%,transparent)]', `bg-${event.theme?.background ?? 'beam'}`)} />}
        <div className="flex items-center justify-between">{event.hideBranding ? <span /> : <Logo className="text-base" />}<div className="flex items-center gap-1">{live.status === 'live' ? <Live /> : <Status s={live.status} />}<LangSwitch /></div></div>
        <div className="mt-7 flex items-center gap-4">
          <Avatar src={dj.logoUrl || dj.avatarUrl} name={dj.stageName} className="size-20 text-3xl ring-2 ring-[var(--accent)] ring-offset-4 ring-offset-ink" />
          <div className="min-w-0"><h1 className="neon-text pb-0.5 text-4xl leading-tight">{dj.stageName}</h1><p className="text-mute">{event.name}</p><p className="text-sm text-dim">{event.venue}, {event.city}</p></div>
        </div>
        {event.theme?.welcome && <p className="mt-5 text-lg" dir="auto">{event.theme.welcome}</p>}
        <div className="-ms-3 mt-2"><Socials links={dj.socials} /></div>
      </header>

      <main className="space-y-9 px-5">
        {live.status !== 'live' ? <Empty title={t(live.status === 'ended' ? 'g.ended' : 'g.scheduled')}>{live.status === 'scheduled' && dateTime(event.startsAt)}</Empty> : (
          <>
            <section aria-label={t('g.now')} className="neon-edge flex items-center gap-4 rounded-2xl p-4">
              {live.nowPlaying ? <><Cover src={live.nowPlaying.artwork} title={live.nowPlaying.title} className="size-16" /><div className="min-w-0 flex-1"><p className="text-sm text-dim">{t('g.now')}</p><p className="truncate font-display text-xl font-bold" dir="auto">{live.nowPlaying.title}</p><p className="truncate text-mute">{live.nowPlaying.artist}</p></div><Bars className="h-8 text-[var(--accent)]" /></> : <p className="text-mute">{t('g.nowNone')}</p>}
            </section>
            {me.blocked ? <p role="alert" className="rounded-2xl border border-bad/40 p-4 text-bad">{t('err.GUEST_BLOCKED')}</p> : live.settings.requestsPaused ? <p role="status" className="rounded-2xl border border-warn/40 p-4 text-warn">{t('g.paused')}</p> : <SearchBox slug={slug} blockExplicit={live.settings.blockExplicit} onPick={(track) => setPick({ kind: 'track', track })} />}
          </>
        )}
        {live.status === 'live' && <section>
          <h2 className="mb-3 text-2xl">{t('g.queue')}</h2>
          {live.queue.length ? <ol><AnimatePresence initial={false}>{live.queue.map((r) => <QueueRow key={r.id} r={r} voted={me.voted.includes(r.id)} mine={me.requests.some((m) => m.id === r.id)} disabled={!open} onVote={() => vote(r)} onBoost={() => setPick({ kind: 'boost', item: r })} />)}</AnimatePresence></ol> : <Empty title={t('g.queueEmpty')} />}
        </section>}
        <footer className="flex flex-col items-center gap-2 pt-4 text-sm text-dim"><InstallButton variant="quiet" />{data.simulatedPayments && <Simulated />}{!event.hideBranding && <a href="/">{t('g.powered')}</a>}</footer>
      </main>

      {open && <div className="fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-ink via-ink/95 to-transparent px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8"><div className="mx-auto flex max-w-xl gap-3">{active.length > 0 && <Button variant="ghost" className="!min-h-14 bg-ink" onClick={() => setShowMine(true)}>{t('g.mine')}<span className="num">{active.length}</span></Button>}<Button variant="tip" className="!min-h-14 flex-1" onClick={() => setPick({ kind: 'direct' })}><Zap className="size-5 fill-current" />{t('g.tipDj')}</Button></div></div>}

      {pick && <Sheet pick={pick} data={data} slug={slug} onClose={() => setPick(null)} onDone={(d) => { setPick(null); setDone(d); void load(); }} />}
      <Modal sheet open={showMine} onClose={() => setShowMine(false)} title={t('g.mine')}><ul className="divide-y divide-white/8">{me.requests.map((r) => <li key={r.id} className="flex items-center gap-3 py-3"><Cover src={r.artwork} title={r.title} className="size-12" /><div className="min-w-0 flex-1"><p className="truncate font-medium" dir="auto">{r.title}</p><p className="truncate text-sm text-dim">{r.artist}</p></div><Status s={r.status} /></li>)}</ul></Modal>
      <Confirmation done={done} paying={paying} onClose={() => setDone(null)} />
    </div>
  );
}

function QueueRow({ r, voted, mine, disabled, onVote, onBoost }: { r: QueueItem; voted: boolean; mine: boolean; disabled: boolean; onVote(): void; onBoost(): void }) {
  const { t } = useTranslation(), color = r.boosted ? heat(r.tipTotal ?? 5000) : undefined;
  return (
    <motion.li layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 350, damping: 34 }} className="flex items-center gap-3 border-b border-white/6 py-3">
      <span className="num w-6 shrink-0 text-center text-lg font-bold" style={{ color: color ?? '#8686a0' }}>{r.position}</span><Cover src={r.track.artwork} title={r.track.title} className="size-12" />
      <div className="min-w-0 flex-1"><p className="truncate font-medium" dir="auto">{r.track.title}</p><p className="truncate text-sm text-dim">{r.status === 'up_next' ? <Status s="up_next" /> : <>{r.track.artist}{mine ? `, ${t('g.mine').toLowerCase()}` : ''}</>}</p></div>
      <button type="button" disabled={disabled} onClick={onBoost} aria-label={`${t('g.boostThis')}: ${r.track.title}`} className="flex min-h-11 items-center gap-1 rounded-full px-2.5 text-sm font-bold transition hover:bg-white/8" style={{ color: color ?? '#a9a9bb' }}><Zap className="size-4 fill-current" />{r.tipTotal ? <span className="num">{dh(r.tipTotal)}</span> : null}</button>
      <button type="button" disabled={disabled} aria-pressed={voted} aria-label={t('g.vote', { title: r.track.title })} onClick={onVote} className={cx('flex min-h-12 w-11 flex-col items-center justify-center rounded-xl border transition active:scale-95', voted ? 'border-transparent bg-white text-ink' : 'border-white/15')}><ChevronUp className="size-4" strokeWidth={3} /><span className="num text-sm font-bold leading-none">{r.votes}</span></button>
    </motion.li>
  );
}

function SearchBox({ slug, onPick, blockExplicit }: { slug: string; onPick(t: Track): void; blockExplicit: boolean }) {
  const { t } = useTranslation(), [q, setQ] = useState(''), [res, setRes] = useState<{ q: string; tracks: Track[]; offline: boolean } | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [hot, setHot] = useState<Track[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { get(`/public/events/${slug}/trending`).then((r) => setHot(r.tracks)).catch(() => {}); }, [slug]);
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) { setRes(null); setErr(null); setBusy(false); return; }
    let stop = false;
    setBusy(true);
    const id = setTimeout(() => { get(`/public/search?q=${encodeURIComponent(s)}`).then((r) => { if (!stop) { setRes({ q: s, ...r }); setErr(null); } }).catch((e) => !stop && setErr(errText(e))).finally(() => !stop && setBusy(false)); }, 320);
    return () => { stop = true; clearTimeout(id); };
  }, [q]);
  const list = (res ? res.tracks : hot).filter((x) => !blockExplicit || !x.explicit);
  return (
    <section>
      <h2 className="mb-3 text-2xl">{t('g.request')}</h2>
      <div className="relative"><Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-dim" /><input ref={input} type="search" enterKeyHint="search" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('g.search')} aria-label={t('g.search')} className="h-14 w-full rounded-2xl bg-white ps-12 pe-12 text-lg text-ink placeholder:text-[#5f5f72] focus:outline-none focus:ring-4 focus:ring-violet/50 [&::-webkit-search-cancel-button]:hidden" />{busy ? <Bars className="absolute end-5 top-1/2 h-4 -translate-y-1/2 text-violet" /> : q && <button type="button" aria-label={t('a.close')} onClick={() => { setQ(''); input.current?.focus(); }} className="absolute end-1.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center text-[#5f5f72]"><X className="size-5" /></button>}</div>
      {err && <p role="alert" className="mt-3 text-bad">{err}</p>}
      {res?.offline && res.tracks.length > 0 && <p className="mt-3 text-sm text-warn">{t('g.offline')}</p>}
      {!res && hot.length > 0 && <p className="mb-1 mt-5 text-sm text-dim">{t('g.trending')}</p>}
      {res && !list.length && !busy ? <p className="py-8 text-center text-mute">{t('g.noResults', { q: res.q })}</p> : <ul className={cx(res && 'mt-3')}>{list.slice(0, res ? 20 : 5).map((x) => <li key={x.provider + x.trackId}><button type="button" onClick={() => onPick(x)} className="flex w-full items-center gap-3 rounded-xl py-2 text-start transition hover:bg-white/5"><Cover src={x.artwork} title={x.title} className="size-12" /><span className="min-w-0 flex-1"><span className="line-clamp-2 font-medium leading-snug" dir="auto">{x.title}</span><span className="block truncate text-sm text-dim">{x.artist}{x.explicit && <span className="ms-2 rounded bg-white/15 px-1 text-[.65rem] font-bold text-mute">E</span>}</span></span>{x.duration && <span className="num text-sm text-dim">{duration(x.duration)}</span>}<span className={btn('ghost', 'sm')}>{t('g.ask')}</span></button></li>)}</ul>}
    </section>
  );
}

function Sheet({ pick, data, slug, onClose, onDone }: { pick: Pick; data: EventData; slug: string; onClose(): void; onDone(d: Done): void }) {
  const { t } = useTranslation(), s = data.live.settings, song = pick.kind === 'track' ? pick.track : pick.kind === 'boost' ? pick.item.track : null;
  const min = song ? Math.max(s.minTip, data.limits.minTip) : data.limits.minTip, presets = s.tipPresets.filter((p) => p >= min);
  const [mode, setMode] = useState<'free' | 'boost'>(pick.kind === 'track' && s.freeRequests ? 'free' : 'boost');
  const [amount, setAmount] = useState(presets[Math.min(1, presets.length - 1)] ?? min), [custom, setCustom] = useState(''), [nick, setNick] = useState(data.me.nickname ?? ''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const key = useRef(newKey()), value = custom ? Math.round(+custom * 100) : amount, bad = mode === 'boost' && (!Number.isFinite(value) || value < min || value > data.limits.maxTip);
  useEffect(() => { key.current = newKey(); }, [value, nick, msg]); // a changed form is a new payment, a repeated tap is not
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      if (mode === 'free' && pick.kind === 'track') {
        const r = await post(`/public/events/${slug}/requests`, { provider: pick.track.provider, trackId: pick.track.trackId, nickname: nick, message: msg });
        return onDone({ position: r.position, title: pick.track.title, merged: r.merged });
      }
      const r = await post(`/public/events/${slug}/tips`, { amount: value, nickname: nick, message: msg, idempotencyKey: key.current, locale: i18n.language, ...(pick.kind === 'track' ? { track: { provider: pick.track.provider, trackId: pick.track.trackId } } : pick.kind === 'boost' ? { requestId: pick.item.id } : {}) });
      location.assign(r.redirectUrl);
    } catch (e) { setErr(errText(e)); if (e instanceof ApiError && e.code === 'ALREADY_PROCESSED') key.current = newKey(); setBusy(false); }
  };
  const choice = (m: 'free' | 'boost', title: string, hint: string, off = false) => <button type="button" role="radio" aria-checked={mode === m} disabled={off} onClick={() => setMode(m)} className={cx('flex-1 rounded-2xl border p-4 text-start transition disabled:opacity-40', mode === m ? (m === 'boost' ? 'border-pink bg-pink/12' : 'border-white bg-white/8') : 'border-white/15 hover:border-white/40')}><span className="flex items-center gap-2 font-display text-lg font-bold leading-tight">{m === 'boost' && <Zap className="size-5 shrink-0 fill-pink text-pink" />}{title}</span><span className="mt-1 block text-sm text-mute">{hint}</span></button>;
  return (
    <Modal sheet open onClose={onClose} title={song ? t('g.request') : t('g.tipDj')}>
      {song && <div className="mb-5 flex items-center gap-4"><Cover src={song.artwork} title={song.title} className="size-16" /><div className="min-w-0"><p className="truncate font-display text-xl font-bold" dir="auto">{song.title}</p><p className="truncate text-mute">{song.artist}</p></div></div>}
      {pick.kind === 'track' && <div role="radiogroup" aria-label={t('g.request')} className="mb-5 flex gap-3">{choice('free', t('g.free'), t(s.freeRequests ? 'g.freeHint' : 'g.freeOff'), !s.freeRequests)}{choice('boost', t('g.boost'), t('g.boostHint'))}</div>}
      <AnimatePresence initial={false}>{mode === 'boost' && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
        <div role="radiogroup" aria-label={t('g.tipDj')} className="grid grid-cols-3 gap-2 pb-4">
          {presets.map((p) => { const on = !custom && amount === p, label = { 1000: 1, 2000: 2, 5000: 3, 10000: 4, 20000: 5 }[p]; return <button key={p} type="button" role="radio" aria-checked={on} onClick={() => { setAmount(p); setCustom(''); }} className={cx('relative min-h-18 overflow-hidden rounded-2xl border-2 px-2 py-3 transition active:scale-95', on ? 'text-ink' : 'bg-coal-2')} style={{ borderColor: heat(p), background: on ? heat(p) : undefined }}><span className="num block text-xl font-bold">{dh(p)}</span>{label && <span className={cx('block text-xs', on ? 'text-ink' : 'text-mute')}>{t(`tip.${label}`)}</span>}</button>; })}
          <label className={cx('flex min-h-18 flex-col justify-center rounded-2xl border-2 px-3 text-center', custom ? 'border-white bg-white/10' : 'border-white/15')}><span className="text-xs text-mute">{t('g.custom')}</span><input type="number" inputMode="decimal" min={min / 100} max={data.limits.maxTip / 100} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="DH" className="num w-full bg-transparent text-center text-xl font-bold focus:outline-none" /></label>
        </div>
        {bad && <p className="pb-3 text-sm text-bad">{value > data.limits.maxTip ? t('err.TIP_TOO_HIGH') : t('g.min', { min: dh(min) })}</p>}
      </motion.div>}</AnimatePresence>
      {mode === 'boost' && <div className="mb-5 space-y-1 border-s-2 border-white/20 ps-4 text-sm text-mute">{song && <p>{t('g.rule')}</p>}<p>{t(song ? `g.refund.${s.refundPolicy}` : 'g.refund.direct')}</p></div>}
      <div className="space-y-4"><Field label={t('g.nick')} value={nick} maxLength={30} autoComplete="nickname" onChange={(e) => setNick(e.target.value)} />{s.allowDedications && <TextArea label={t('g.msg')} value={msg} onChange={setMsg} max={140} rows={2} />}</div>
      {err && <p role="alert" className="mt-4 rounded-xl bg-bad/15 p-3 text-bad">{err}</p>}
      <div className="sticky -bottom-6 -mx-6 -mb-6 mt-2 bg-coal/95 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur"><Button className="w-full !min-h-14 text-lg" variant={mode === 'boost' ? 'tip' : 'primary'} busy={busy} disabled={bad} onClick={submit}>{mode === 'boost' ? t('g.pay', { amount: bad ? '' : dh(value) }) : t('g.free')}</Button>
      {mode === 'boost' && data.simulatedPayments && <p className="mt-2 text-center"><Simulated /></p>}</div>
    </Modal>
  );
}

/** The request drops into its place in the queue. */
function Confirmation({ done, paying, onClose }: { done: Done | null; paying: boolean; onClose(): void }) {
  const { t } = useTranslation(), ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (done) { ref.current?.focus(); navigator.vibrate?.(40); } }, [done]);
  return (
    <AnimatePresence>{(done || paying) && <motion.div role="dialog" aria-modal="true" aria-live="assertive" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 grid place-items-center overflow-clip bg-ink/95 p-8 text-center backdrop-blur-md">
      {!done ? <div><Loading /><p className="text-lg text-mute">{t('g.paying')}</p></div> : (
        <div className="relative w-full max-w-sm">
          {[0, 1, 2].map((i) => <motion.span key={i} aria-hidden className="absolute start-1/2 top-28 -ms-16 -mt-16 size-32 rounded-full border-2" style={{ borderColor: done.tip ? heat(done.tip) : '#8B5CF6' }} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 4.5, opacity: [0, 0.7, 0] }} transition={{ delay: 0.5 + i * 0.22, duration: 1.4, ease: 'easeOut' }} />)}
          <motion.div initial={{ y: -420, scaleY: 1.5 }} animate={{ y: 0, scaleY: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }} className="relative mx-auto grid size-56 place-items-center">{done.position ? <div><span className="num block text-9xl font-bold leading-none" style={{ color: done.tip ? heat(done.tip) : '#fff' }}>{done.position}</span><span className="text-mute">{t('g.position')}</span></div> : <Mark className="size-32" accent={done.tip ? heat(done.tip) : undefined} />}</motion.div>
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}><h2 className="mt-4 text-4xl">{done.position ? t('g.sent') : t('g.thanks')}</h2>{done.title && <p className="mt-2 text-lg" dir="auto">{done.title}</p>}{done.merged && <p className="mt-2 text-mute">{t('g.sentMerged')}</p>}{done.position && <p className="mt-3"><Status s="pending" /></p>}<Button ref={ref as any} className="mt-8 w-full" onClick={onClose}>{t('a.close')}</Button></motion.div>
        </div>)}
    </motion.div>}</AnimatePresence>
  );
}
