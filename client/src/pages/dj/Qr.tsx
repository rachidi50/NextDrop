import { Download, MonitorPlay } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { btn, Button, cx, Empty, Loading, Locked, PageHead, Panel, Problem, Select, Switch, Tabs, TextArea } from '@/components/ui';
import { download, send } from '@/lib/api';
import { useAction, useLoad, useTitle } from '@/lib/hooks';
import { useApp } from '@/lib/store';

export default function Qr() {
  const { t } = useTranslation(), [q, setQ] = useSearchParams(), { data, error, reload } = useLoad('/dj/events');
  useTitle(t('n.qr'));
  if (!data) return error ? <Problem text={error} retry={reload} /> : <Loading />;
  const list = data.items.filter((e: any) => e.status !== 'ended' || e.id === q.get('event')), ev = list.find((e: any) => e.id === q.get('event')) ?? list.find((e: any) => e.status === 'live') ?? list[0];
  return <><PageHead title={t('n.qr')}>{ev && <Select label={t('q.event')} hideLabel value={ev.id} onChange={(e) => setQ({ event: e.target.value }, { replace: true })}>{list.map((e: any) => <option key={e.id} value={e.id}>{e.name}, {e.city}</option>)}</Select>}</PageHead>{ev ? <Studio key={ev.id} ev={ev} reload={reload} /> : <Empty title={t('e.empty')}>{t('e.emptyD')}</Empty>}</>;
}
const Color = ({ label, value, onChange }: { label: string; value: string; onChange(v: string): void }) => <label className="flex min-h-12 items-center justify-between gap-4">{label}<span className="flex items-center gap-3"><span className="num text-sm uppercase text-dim">{value}</span><input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border border-white/20 bg-transparent p-1" /></span></label>;

function Studio({ ev, reload }: { ev: any; reload(): void }) {
  const { t } = useTranslation(), f = useApp((s) => s.me!.plan!.features), { busy, run } = useAction();
  const standard = { fg: '#08080C', bg: '#FFFFFF', shape: 'square', logo: false, eye: null };
  const [s, setS] = useState<any>(f.customQr ? { ...standard, ...ev.qrStyle, ...(f.premiumQr ? {} : { shape: 'square', logo: false, eye: null }) } : standard), [svg, setSvg] = useState(''), [bad, setBad] = useState(false);
  const [th, setTh] = useState({ accent: ev.theme?.accent ?? '#8B5CF6', background: ev.theme?.background ?? 'beam', hideBranding: !!ev.theme?.hideBranding, welcome: ev.theme?.welcome ?? '' });
  const set = (p: object) => setS((x: any) => ({ ...x, ...p }));
  useEffect(() => {
    const id = setTimeout(async () => { const r = await fetch(`/api/dj/events/${ev.id}/qr/preview?${new URLSearchParams({ fg: s.fg, bg: s.bg, shape: s.shape, logo: String(s.logo), eye: s.eye ?? '' })}`).catch(() => null); setBad(r?.status === 400); if (r?.ok) setSvg(await r.text()); }, 150);
    return () => clearTimeout(id);
  }, [s, ev.id]);
  const dl = (x: string) => run(async () => { if (f.customQr && !bad) await send('PUT', `/dj/events/${ev.id}/qr`, s); await download(`/dj/events/${ev.id}/qr.${x}`); }, { key: x });
  return (
    <div className="grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,20rem)_1fr] lg:grid-cols-[minmax(0,26rem)_1fr]">
      <div className="lg:sticky lg:top-24 lg:self-start"><div role="img" aria-label={`QR code: ${ev.name}`} className={cx('aspect-square overflow-hidden rounded-3xl bg-white transition [&_svg]:size-full', bad && 'opacity-30')} dangerouslySetInnerHTML={{ __html: svg }} />{bad && <p role="alert" className="mt-3 text-bad">{t('err.QR_CONTRAST')}</p>}<p className="mt-3 break-all text-sm text-dim" dir="ltr">{ev.url}</p>
        <div className="mt-4 flex flex-wrap gap-2"><Button busy={busy === 'png'} disabled={bad} onClick={() => dl('png')}><Download className="size-4" />PNG</Button><Button variant="ghost" busy={busy === 'svg'} disabled={bad} onClick={() => dl('svg')}><Download className="size-4" />SVG</Button><a href={`/screen/${ev.slug}`} target="_blank" rel="noreferrer" className={btn('ghost')}><MonitorPlay className="size-4" />{t('e.screen')}</a></div><p className="mt-4 text-sm text-dim">{t('q.tip')}</p></div>
      <div className="space-y-5">
        {f.customQr ? <Panel title={t('n.qr')}><Color label={t('q.code')} value={s.fg} onChange={(fg) => set({ fg })} /><Color label={t('q.bg')} value={s.bg} onChange={(bg) => set({ bg })} />
          {f.premiumQr ? <><Color label={t('q.eye')} value={s.eye ?? s.fg} onChange={(eye) => set({ eye })} /><div className="flex flex-wrap items-center justify-between gap-3 py-3">{t('q.shape')}<Tabs label={t('q.shape')} value={s.shape} onChange={(shape) => set({ shape })} items={['square', 'rounded', 'dots'].map((v) => ({ value: v, label: t(`q.${v}`) }))} /></div><Switch label={t('q.logo')} checked={s.logo} onChange={(logo) => set({ logo })} /></> : <div className="mt-4"><Locked text={t('q.lockedElite')} cta={t('q.upgrade')} /></div>}
          <Button className="mt-4" busy={busy === 'save'} disabled={bad} onClick={() => run(async () => { await send('PUT', `/dj/events/${ev.id}/qr`, s); reload(); }, { key: 'save', ok: t('a.saved') })}>{t('a.save')}</Button></Panel> : <Locked text={t('q.locked')} cta={t('q.upgrade')} />}
        {f.guestTheme ? <Panel title={t('q.theme')}><div style={{ '--accent': th.accent } as React.CSSProperties} className={cx('mb-4 grid h-36 place-items-center rounded-xl', `bg-${th.background}`)}><span className="font-display text-xl font-bold" dir="auto">{th.welcome || ev.name}</span></div><Color label={t('q.accent')} value={th.accent} onChange={(accent) => setTh({ ...th, accent })} /><div className="py-3"><Tabs label={t('q.theme')} value={th.background} onChange={(background) => setTh({ ...th, background })} items={['beam', 'pulse', 'horizon'].map((v) => ({ value: v, label: t(`q.${v}`) }))} /></div><TextArea label={t('q.welcome')} value={th.welcome} max={140} rows={2} onChange={(welcome) => setTh({ ...th, welcome })} /><Switch label={t('q.hide')} checked={th.hideBranding} onChange={(hideBranding) => setTh({ ...th, hideBranding })} /><Button className="mt-3" busy={busy === 'theme'} onClick={() => run(async () => { await send('PUT', `/dj/events/${ev.id}/theme`, th); reload(); }, { key: 'theme', ok: t('a.saved') })}>{t('a.save')}</Button></Panel> : <Locked text={t('q.themeLocked')} cta={t('q.upgrade')} />}
      </div></div>
  );
}
