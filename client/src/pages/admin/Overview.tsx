import { Download } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MoneyTrend, Ranked } from '@/components/charts';
import { Count, Figure } from '@/components/Count';
import { useRange } from '@/components/Range';
import { btn, Button, Loading, PageHead, Panel, Problem, Simulated } from '@/components/ui';
import { download, get } from '@/lib/api';
import { dh, num } from '@/lib/format';
import { useAction, useLoad, useTitle } from '@/lib/hooks';

export default function Overview() {
  const { t } = useTranslation(), { query, control } = useRange(), { data: d, error, reload } = useLoad(`/admin/overview?${query}`), { busy, run } = useAction(), [led, setLed] = useState<any>(null);
  useTitle(t('ad.overview'));
  return (
    <><PageHead title={t('ad.overview')} sub={<Simulated />}>{control}{['csv', 'pdf'].map((x) => <Button key={x} variant="ghost" size="sm" busy={busy === x} onClick={() => run(() => download(`/admin/reports.${x}?${query}`), { key: x })}><Download className="size-4" />{x.toUpperCase()}</Button>)}</PageHead>
      {!d ? error ? <Problem text={error} retry={reload} /> : <Loading /> : <div className="space-y-5">
        <section className="grid grid-cols-1 gap-8 rounded-2xl bg-coal p-6 sm:p-8 xl:grid-cols-[1.2fr_2fr]"><div><p className="text-mute">{t('ad.revenue')}</p><Count value={d.platformRevenue} format={dh} className="block text-[2.6rem] font-bold leading-tight tracking-tight sm:text-6xl sm:leading-none" /><p className="mt-2 text-mute">{t('ad.revD', { com: dh(d.commissions), sub: dh(d.subscriptionRevenue) })}</p></div><div className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-4"><Figure label={t('ad.mrr')} value={d.mrr} format={dh} /><Figure label={t('ad.arr')} value={d.arr} format={dh} /><Figure label={t('ad.tips')} value={d.tipVolume} format={dh} /><Figure label={t('ad.requests')} value={d.requests} format={num} /><Figure label={t('ad.totalDjs')} value={d.djs} format={num} /><Figure label={t('ad.activeDjs')} value={d.activeDjs} format={num} sub={t('ad.activeDjsD')} /><Figure label={t('ad.subs')} value={d.activeSubscriptions} format={num} /><Figure label={t('ad.trials')} value={d.trials} format={num} /></div></section>
        <section className="grid grid-cols-2 gap-6 rounded-2xl border border-line p-6 sm:grid-cols-4 sm:p-8"><div><Figure label={t('ad.pending')} value={d.pendingWithdrawals.sum} format={dh} sub={num(d.pendingWithdrawals.count)} /><Link to="/admin/withdrawals" className="text-sm text-lilac underline">{t('ad.payouts')}</Link></div><Figure label={t('ad.live')} value={d.activeEvents} format={num} /><div><p className="text-sm text-dim">{t('ad.retention')}</p><p className="num mt-1 text-2xl font-bold">{d.retention == null ? '–' : `${num(d.retention)} %`}</p></div><Figure label={t('ad.cancels')} value={d.cancellations} format={num} /></section>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2"><MoneyTrend title={t('ad.chartRev')} data={d.series} series={[{ key: 'commission', label: t('ad.com'), color: '#8B5CF6' }, { key: 'subscription', label: t('ad.subRev'), color: '#FF2D95' }]} /><MoneyTrend title={t('ad.chartTips')} data={d.series} series={[{ key: 'tips', label: t('ad.tips'), color: '#8B5CF6' }]} /></div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3"><Panel title={t('ad.cities')}><Ranked empty={t('o.none')} rows={d.cities.map((c: any) => ({ label: c._id ?? '–', sub: dh(c.volume), value: c.revenue, text: dh(c.revenue) }))} /></Panel><Panel title={t('ad.dist')}><Ranked empty={t('o.none')} rows={d.distribution.map((p: any) => ({ label: p.name, sub: dh(p.mrr), value: p.count, text: num(p.count) }))} /></Panel>
          <Panel title={t('ad.ledger')}>{led && <p role="status" className={led.balanced ? 'mb-4 text-ok' : 'mb-4 text-bad'}>{led.balanced ? t('ad.ledgerOk') : t('ad.ledgerBad', { n: led.mismatches.length || 1 })}</p>}<button type="button" className={btn('ghost', 'sm')} onClick={() => run(async () => setLed(await get('/admin/ledger')))}>{t('ad.check')}</button></Panel></div></div>}</>
  );
}
