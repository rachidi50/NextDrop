import { Download } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MoneyTrend } from '@/components/charts';
import { Count, Figure } from '@/components/Count';
import { useRange } from '@/components/Range';
import { Button, Field, Loading, Locked, Modal, PageHead, Pager, Panel, Problem, Simulated, Status, Table } from '@/components/ui';
import { download, errText, get, newKey, post, send } from '@/lib/api';
import { date, dateTime, dh, monthLabel, num, pct } from '@/lib/format';
import { useAction, useLoad, useTitle } from '@/lib/hooks';
import { useApp } from '@/lib/store';

export function Earnings() {
  const { t } = useTranslation(), me = useApp((s) => s.me)!, { query, control } = useRange(), { data: d, error, reload } = useLoad(`/dj/earnings?${query}`), [page, setPage] = useState(1), tx = useLoad(`/dj/transactions?${query}&page=${page}`), { busy, run } = useAction();
  useTitle(t('n.earnings'));
  const money = [{ head: t('m.gross'), cell: (r: any) => dh(r.gross), end: true, hide: true }, { head: t('m.commission'), cell: (r: any) => dh(r.commission), end: true, hide: true }, { head: t('m.net'), cell: (r: any) => <b>{dh(r.net)}</b>, end: true }];
  return (
    <><PageHead title={t('n.earnings')}>{control}</PageHead>
      {!d ? error ? <Problem text={error} retry={reload} /> : <Loading /> : <div className="space-y-5">
        <section className="rounded-2xl bg-coal p-6 sm:p-8"><p className="text-mute">{t('m.netEarn')}</p><Count value={d.period.net} format={dh} className="block text-[2.6rem] font-bold leading-tight tracking-tight sm:text-6xl sm:leading-none" />
          <p className="num mt-3 text-mute">{dh(d.period.gross)} {t('m.gross').toLowerCase()} − {dh(d.period.commission)} {t('m.com')} − {dh(d.period.fees)} {t('m.fees').toLowerCase()}</p>
          <div className="mt-7 grid grid-cols-2 gap-6 border-t border-line pt-6 sm:grid-cols-4"><Figure label={t('m.available')} value={d.balance.available} format={dh} /><Figure label={t('m.pending')} value={d.balance.pending} format={dh} /><Figure label={t('m.reserved')} value={d.balance.reserved} format={dh} /><Figure label={t('m.withdrawn')} value={d.withdrawn} format={dh} /></div></section>
        {d.historyDays && <Locked text={t('w.history', { n: d.historyDays })} cta={t('q.upgrade')} />}
        <MoneyTrend title={t('o.chart')} data={d.series} series={[{ key: 'net', label: t('m.net'), color: '#8B5CF6' }]} />
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2"><Panel title={t('w.byEvent')}><Table rows={d.byEvent as any[]} id={(r) => r._id} empty={t('o.none')} cols={[{ head: t('q.event'), cell: (r) => <><p>{r.name}</p><p className="text-sm text-dim">{r.city}, {date(r.startsAt)}</p></> }, ...money]} /></Panel><Panel title={t('w.byMonth')}><Table rows={d.byMonth as any[]} id={(r) => r._id} empty={t('o.none')} cols={[{ head: t('o.date'), cell: (r) => <span className="capitalize">{monthLabel(r._id)}</span> }, ...money]} /></Panel></div>
        <Panel title={t('w.tx')} action={me.plan!.features.exports && <div className="flex gap-2">{['csv', 'pdf'].map((x) => <Button key={x} size="sm" variant="ghost" busy={busy === x} onClick={() => run(() => download(`/dj/reports.${x}?${query}`), { key: x })}><Download className="size-4" />{x.toUpperCase()}</Button>)}</div>}>
          {tx.data ? <><Table rows={tx.data.items as any[]} id={(r) => r._id} empty={t('o.none')} cols={[{ head: t('o.date'), cell: (r) => <><p>{dateTime(r.paidAt)}</p><p className="text-sm text-dim" dir="ltr">{r.publicId}</p></> }, { head: t('q.event'), cell: (r) => r.eventId?.name, hide: true }, { head: t('m.gross'), cell: (r) => dh(r.amount), end: true, hide: true }, { head: t('m.commission'), cell: (r) => `${dh(r.commission)} (${pct(r.commissionBps)})`, end: true, hide: true }, { head: t('m.net'), cell: (r) => <b>{dh(r.net)}</b>, end: true }, { head: t('w.status'), cell: (r) => <Status s={r.status} /> }]} /><Pager page={tx.data.page} pages={tx.data.pages} onPage={setPage} /></> : <Loading />}
          {!me.plan!.features.exports && <p className="mt-5 text-sm text-dim">{t('w.exportLocked')} <Link to="/app/subscription" className="text-white underline">{t('q.upgrade')}</Link></p>}</Panel></div>}</>
  );
}

export function Withdrawals() {
  const { t } = useTranslation(), { data: d, error, reload } = useLoad('/dj/withdrawals'), [open, setOpen] = useState<null | 'ask' | 'bank'>(null), toast = useApp((s) => s.toast);
  useTitle(t('n.withdrawals'));
  if (!d) return error ? <Problem text={error} retry={reload} /> : <Loading />;
  const done = (m: string) => { setOpen(null); void reload(); toast(m); };
  return (
    <><PageHead title={t('n.withdrawals')}><Simulated /></PageHead>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.6fr_1fr]">
        <section className="rounded-2xl bg-coal p-6 sm:p-8"><p className="text-mute">{t('m.available')}</p><Count value={d.balance.available} format={dh} className="block text-[2.6rem] font-bold leading-tight tracking-tight sm:text-6xl sm:leading-none" /><p className="mt-3 text-sm text-dim">{t('w.hold', { h: num(d.holdHours) })}</p><Button className="mt-6" disabled={d.balance.available < d.minWithdrawal} onClick={() => setOpen(d.account ? 'ask' : 'bank')}>{t('w.request')}</Button><div className="mt-7 grid grid-cols-2 gap-6 sm:grid-cols-3 border-t border-line pt-6"><Figure label={t('m.pending')} value={d.balance.pending} format={dh} /><Figure label={t('m.reserved')} value={d.balance.reserved} format={dh} /><Figure label={t('m.withdrawn')} value={d.items.filter((p: any) => p.status === 'completed').reduce((n: number, p: any) => n + p.amount, 0)} format={dh} /></div></section>
        <Panel title={t('w.account')} action={<Button variant="quiet" size="sm" onClick={() => setOpen('bank')}>{t(d.account ? 'a.edit' : 'a.add')}</Button>}>{d.account ? <div><p className="font-display text-xl font-bold">{d.account.bank}</p><p className="num mt-1 text-lg text-mute" dir="ltr">•••• {d.account.last4}</p><p className="mt-3 text-mute">{d.account.holder}</p></div> : <p className="text-mute">{t('err.NO_PAYOUT_ACCOUNT')}</p>}</Panel></div>
      <Panel className="mt-5"><Table rows={d.items as any[]} id={(r) => r._id} empty={t('w.none')} cols={[{ head: t('w.ref'), cell: (r) => <><p dir="ltr" className="text-start">{r.publicId}</p><p className="text-sm text-dim">{dateTime(r.createdAt)}</p></> }, { head: t('w.account'), cell: (r) => <span dir="ltr">•••• {r.accountLast4}</span>, hide: true }, { head: t('w.status'), cell: (r) => <><Status s={r.status} />{r.note && <p className="text-sm text-dim">{r.note}</p>}</> }, { head: t('w.amount'), cell: (r) => <b>{dh(r.amount)}</b>, end: true }]} /></Panel>
      {open === 'ask' && <Ask d={d} onClose={() => setOpen(null)} onDone={() => done(t('w.done'))} />}{open === 'bank' && <Bank onClose={() => setOpen(null)} onDone={() => done(t('a.saved'))} />}</>
  );
}
function Ask({ d, onClose, onDone }: { d: any; onClose(): void; onDone(): void }) {
  const { t } = useTranslation(), [v, setV] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState<string>(), key = useRef(newKey()), c = Math.round(+v * 100);
  const go = async (e: FormEvent) => { e.preventDefault(); setBusy(true); try { await post('/dj/withdrawals', { amount: c, idempotencyKey: key.current }); onDone(); } catch (x) { setErr(errText(x)); setBusy(false); key.current = newKey(); } };
  return <Modal open onClose={onClose} title={t('w.request')}><form onSubmit={go} className="space-y-5"><Field label={t('w.amount')} type="number" inputMode="decimal" step="0.01" min={d.minWithdrawal / 100} max={d.balance.available / 100} required value={v} onChange={(e) => setV(e.target.value)} hint={t('w.min', { min: dh(d.minWithdrawal), max: dh(d.balance.available) })} error={err} /><div className="flex justify-between gap-3"><Button variant="ghost" onClick={() => setV(String(d.balance.available / 100))}>{t('w.all')}</Button><Button type="submit" busy={busy}>{t('w.request')}</Button></div></form></Modal>;
}
function Bank({ onClose, onDone }: { onClose(): void; onDone(): void }) {
  const { t } = useTranslation(), [holder, setHolder] = useState(''), [rib, setRib] = useState(''), [err, setErr] = useState<string>(), [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => { e.preventDefault(); setBusy(true); try { await send('PUT', '/dj/payout-account', { holder, rib }); onDone(); } catch (x) { setErr(errText(x)); setBusy(false); } };
  return <Modal open onClose={onClose} title={t('w.account')}><form onSubmit={go} className="space-y-5"><p className="rounded-xl bg-warn p-3 font-medium text-ink">{t('w.ribDemo')}</p><Field label={t('w.holder')} required minLength={3} maxLength={80} value={holder} onChange={(e) => setHolder(e.target.value)} /><Field label={t('w.rib')} inputMode="numeric" autoComplete="off" required value={rib} onChange={(e) => setRib(e.target.value)} error={err} dir="ltr" className="num" /><div className="flex justify-between gap-3"><Button variant="ghost" onClick={async () => setRib((await get('/dj/payout-account/sample')).rib)}>{t('w.sample')}</Button><Button type="submit" busy={busy}>{t('a.save')}</Button></div></form></Modal>;
}
