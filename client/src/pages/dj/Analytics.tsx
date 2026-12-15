import { useTranslation } from 'react-i18next';
import { Columns, Ranked } from '@/components/charts';
import { Figure } from '@/components/Count';
import { useRange } from '@/components/Range';
import { Loading, Locked, PageHead, Panel, Problem } from '@/components/ui';
import { LANG_NAMES, type Lang } from '@/i18n';
import { date, dh, num } from '@/lib/format';
import { useLoad, useTitle } from '@/lib/hooks';
import { useApp } from '@/lib/store';

export default function Analytics() {
  const { t } = useTranslation(), ok = useApp((s) => s.me!.plan!.features.advancedAnalytics), { query, control } = useRange('90d'), { data: d, error, reload } = useLoad(ok ? `/dj/analytics?${query}` : null);
  useTitle(t('n.analytics'));
  if (!ok) return <><PageHead title={t('n.analytics')} /><Locked text={t('z.locked')} cta={t('q.upgrade')} /></>;
  const share = (n: number) => (d.funnel.total ? `${Math.round((n / d.funnel.total) * 100)}%` : '0%');
  // Start the night axis at noon so an evening reads left to right.
  const hours = d ? [...d.byHour.slice(12), ...d.byHour.slice(0, 12)] : [];
  return (
    <><PageHead title={t('n.analytics')}>{control}</PageHead>
      {!d ? error ? <Problem text={error} retry={reload} /> : <Loading /> : <div className="space-y-5">
        <section className="grid grid-cols-2 gap-6 rounded-2xl bg-coal p-6 sm:grid-cols-4 sm:p-8"><Figure label={t('m.requests')} value={d.funnel.total} format={num} /><Figure label={t('z.boosted')} value={d.funnel.paid} format={num} sub={share(d.funnel.paid)} /><Figure label={t('z.played')} value={d.funnel.played} format={num} sub={share(d.funnel.played)} /><Figure label={t('z.avg')} value={d.averageTip} format={dh} /></section>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2"><Columns title={t('z.hours')} data={hours} x="hour" y="requests" label={t('m.requests')} xFmt={(h) => `${h}h`} /><Columns title={t('z.amounts')} data={d.amounts} x="_id" y="count" label={t('m.tips')} xFmt={(a) => `${a / 100} DH`} /></div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2"><Panel title={t('o.songs')}><Ranked empty={t('o.none')} rows={d.songs.map((s: any) => ({ label: s.title, sub: s.artist, value: s.requests, text: num(s.requests) }))} /></Panel><Panel title={t('o.artists')}><Ranked empty={t('o.none')} rows={d.artists.map((s: any) => ({ label: s.artist, value: s.requests, text: num(s.requests) }))} /></Panel><Panel title={t('z.best')}><Ranked empty={t('o.none')} rows={d.events.map((e: any) => ({ label: e.name, sub: date(e.startsAt), value: e.stats.net, text: dh(e.stats.net) }))} /></Panel><Panel title={t('z.cities')}><Ranked empty={t('o.none')} rows={d.cities.map((c: any) => ({ label: c._id, value: c.net, text: dh(c.net) }))} /></Panel></div>
        {d.audience ? <Panel title={t('z.audience')}><div className="grid grid-cols-1 gap-10 pt-2 lg:grid-cols-3"><div className="grid grid-cols-2 content-start gap-6"><Figure label={t('z.unique')} value={d.audience.guests} format={num} /><Figure label={t('z.returning')} value={d.audience.returning} format={num} /></div><div><h3 className="mb-4 font-sans text-sm font-medium !tracking-normal text-dim">{t('z.langs')}</h3><Ranked empty={t('o.none')} rows={d.audience.locales.map((l: any) => ({ label: LANG_NAMES[l._id as Lang] ?? l._id, value: l.count, text: num(l.count) }))} /></div><div><h3 className="mb-4 font-sans text-sm font-medium !tracking-normal text-dim">{t('z.fans')}</h3><Ranked empty={t('o.none')} rows={d.audience.supporters.map((s: any) => ({ label: s.nickname || t('v.anon'), value: s.sum, text: dh(s.sum) }))} /></div></div></Panel> : <Locked text={t('z.insLocked')} cta={t('q.upgrade')} />}</div>}</>
  );
}
