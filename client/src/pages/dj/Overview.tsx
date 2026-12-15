import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { MoneyTrend, Ranked } from '@/components/charts';
import { Count, Figure } from '@/components/Count';
import { useRange } from '@/components/Range';
import { btn, Loading, PageHead, Panel, Problem, Status } from '@/components/ui';
import { ago, dateTime, dh, num, pct } from '@/lib/format';
import { useLoad, useTitle } from '@/lib/hooks';
import { useApp } from '@/lib/store';

export default function Overview() {
  const { t } = useTranslation(), me = useApp((s) => s.me)!, { query, control } = useRange(), { data: d, error, reload } = useLoad(me.user.role === 'dj' ? `/dj/overview?${query}` : null);
  useTitle(t('n.overview'));
  if (me.user.role === 'team') return <Navigate to="/app/live" replace />;
  return (
    <><PageHead title={t('o.hello', { name: me.dj!.stageName })} sub={<>{t('o.plan')} {me.plan!.name}, {t('m.rate').toLowerCase()} {pct(me.plan!.commissionBps)}</>}>{control}</PageHead>
      {!d ? error ? <Problem text={error} retry={reload} /> : <Loading /> : <div className="space-y-5">
        <section className="grid grid-cols-1 gap-8 rounded-2xl bg-coal p-6 sm:p-8 lg:grid-cols-[1.2fr_2fr]">
          <div><p className="text-mute">{t('m.available')}</p><Count value={d.balance.available} format={dh} className="block text-[2.6rem] font-bold leading-tight tracking-tight sm:text-6xl sm:leading-none" /><p className="mt-2 text-mute">{t('m.pending')} {dh(d.balance.pending)}</p><Link to="/app/withdrawals" className={`${btn('primary', 'sm')} mt-5`}>{t('w.request')}</Link></div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-4"><Figure label={t('m.today')} value={d.today.net} format={dh} /><Figure label={t('m.month')} value={d.month.net} format={dh} /><Figure label={t('m.all')} value={d.all.net} format={dh} /><Figure label={t('m.withdrawn')} value={d.withdrawn} format={dh} /><Figure label={t('m.tips')} value={d.period.count} format={num} sub={t('o.period')} /><Figure label={t('m.requests')} value={d.requests} format={num} sub={t('o.period')} /><Figure label={t('m.guests')} value={d.activeGuests} format={num} /><Figure label={t('m.commission')} value={d.all.commission} format={dh} sub={t('m.all')} /></div>
        </section>
        <MoneyTrend title={t('o.chart')} data={d.series} series={[{ key: 'net', label: t('m.net'), color: '#8B5CF6' }]} />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2"><Panel title={t('o.songs')}><Ranked empty={t('o.none')} rows={d.songs.map((s: any) => ({ label: s.title, sub: s.artist, value: s.requests, text: num(s.requests) }))} /></Panel><Panel title={t('o.artists')}><Ranked empty={t('o.none')} rows={d.artists.map((s: any) => ({ label: s.artist, value: s.requests, text: num(s.requests) }))} /></Panel></div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel title={t('o.recent')}>{d.recent.length ? <ul className="divide-y divide-white/6">{d.recent.map((x: any) => <li key={x._id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate">{x.eventId?.name}</p><p className="text-sm text-dim">{ago(x.paidAt)}</p></div><div className="text-end"><p className="num font-bold">{dh(x.net)}</p>{x.status === 'refunded' ? <Status s="refunded" /> : <p className="text-sm text-dim">{t('m.gross')} {dh(x.amount)}</p>}</div></li>)}</ul> : <p className="py-8 text-center text-dim">{t('o.none')}</p>}</Panel>
          <Panel title={t('o.upcoming')}>{d.upcoming.length ? <ul className="divide-y divide-white/6">{d.upcoming.map((x: any) => <li key={x._id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate">{x.name}</p><p className="text-sm text-dim">{x.venue}, {x.city}</p></div>{x.status === 'live' ? <Link to="/app/live"><Status s="live" /></Link> : <span className="shrink-0 text-sm text-mute">{dateTime(x.startsAt)}</span>}</li>)}</ul> : <div className="py-6 text-center"><Link to="/app/events" className={btn('ghost', 'sm')}>{t('e.new')}</Link></div>}</Panel>
        </div></div>}</>
  );
}
