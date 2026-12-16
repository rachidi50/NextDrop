import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { addStrings } from '@/i18n';
import { landing } from '@/i18n/landing';
import { Calculator } from '@/components/Calculator';
import { Button, Confirm, cx, Field, Loading, Modal, PageHead, Panel, Problem, Simulated, Status, Table } from '@/components/ui';
import { errText, get, newKey, post } from '@/lib/api';
import { date, dh, pct } from '@/lib/format';
import { useAction, useLoad, useTitle } from '@/lib/hooks';
import { PERKS } from '@/lib/plans';
import { useApp } from '@/lib/store';

addStrings(landing);
export default function Subscription() {
  const { t } = useTranslation(), { me, loadMe, toast } = useApp(), plan = me!.plan!, { data: d, error, reload } = useLoad('/dj/subscription'), [pick, setPick] = useState<any>(null), [stop, setStop] = useState(false), { run } = useAction(), [q, setQ] = useSearchParams(), tx = q.get('tx');
  useTitle(t('n.subscription'));
  useEffect(() => {
    if (!tx) return;
    let off = false;
    void (async () => { let known = false; for (let i = 0; i < 20 && !off; i++) { const p = await get(`/public/payments/${tx}`).catch(() => null); if (p && p.status !== 'pending') { known = true; toast(p.status === 'paid' ? t('k.ok') : t('err.PAYMENT_UNAVAILABLE'), p.status === 'paid' ? 'ok' : 'bad'); break; } await new Promise((r) => setTimeout(r, 1000)); } if (!off) { if (!known) toast(t('k.wait')); await Promise.all([loadMe(), reload()]); setQ({}, { replace: true }); } })();
    return () => { off = true; };
  }, [tx, loadMe, reload, setQ, t, toast]);
  if (!d) return error ? <Problem text={error} retry={reload} /> : <Loading />;
  const paid = plan.active && !plan.trial, cur = d.plans.find((p: any) => p.code === plan.code), end = plan.endsAt ? date(plan.endsAt) : '';
  const refresh = () => Promise.all([loadMe(), reload()]);
  return (
    <div className="space-y-12"><div><PageHead title={t('n.subscription')} sub={plan.active ? <>{plan.name}{plan.trial && <> ({t('st.trialing')})</>}. {t('k.renews', { date: end })}</> : t('b.expired')}>{d.simulatedPayments && <Simulated />}</PageHead>
      {plan.cancelAtPeriodEnd && paid && <p className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border border-warn/40 p-4 text-warn">{t('k.canceled', { date: end })}<Button size="sm" variant="ghost" onClick={() => run(async () => { await post('/dj/subscription/cancel', { cancel: false }); await refresh(); })}>{t('k.resume')}</Button></p>}
      {plan.nextPlanCode && paid && <p className="mb-5 rounded-2xl border border-line p-4">{t('k.scheduled', { name: d.plans.find((p: any) => p.code === plan.nextPlanCode)?.name })}</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">{d.plans.map((p: any) => { const mine = paid && p.code === plan.code, up = p.sort > (cur?.sort ?? 0); return (
        <article key={p.code} className={cx('flex flex-col rounded-3xl p-7', p.recommended ? 'bg-violet' : 'border border-line bg-coal')}><div className="flex items-center justify-between gap-2"><h2 className="text-2xl">{p.name}</h2>{mine ? <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-ink">{t('k.current')}</span> : p.recommended && <span className="rounded-full bg-ink px-3 py-1 text-sm font-semibold">{t('l.price.rec')}</span>}</div><p className="mt-4"><span className="num text-5xl font-bold">{dh(p.price)}</span> <span className={p.recommended ? 'text-white/90' : 'text-dim'}>{t('l.price.month')}</span></p><p className="mt-3"><b className="num">{pct(p.commissionBps)}</b> {t('l.price.com')}</p><ul className="mb-7 mt-5 space-y-2 text-[.95rem]">{Array.from({ length: PERKS[p.code] }, (_, i) => <li key={i} className="flex gap-2.5"><Check className="mt-1 size-4 shrink-0" />{t(`p.${p.code}.${i + 1}`)}</li>)}</ul><Button className="mt-auto w-full" variant={p.recommended || mine ? 'primary' : 'ghost'} onClick={() => setPick(p)}>{mine ? t('k.renew') : t(paid ? (up ? 'k.upgrade' : 'k.downgrade') : 'k.choose', { name: p.name })}</Button></article>); })}</div>
      <p className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-dim">{t('k.manual')}{paid && !plan.cancelAtPeriodEnd && <Button variant="quiet" size="sm" onClick={() => setStop(true)}>{t('k.cancel')}</Button>}</p></div>
      <section><h2 className="mb-8 text-3xl">{t('k.calc')}</h2><Calculator plans={d.plans} initial={Math.max(1000, Math.round(d.tipsLast30 / 10000) * 100)} /></section>
      <Panel title={t('k.history')}><Table rows={d.payments as any[]} id={(r) => r._id} empty={t('o.none')} cols={[{ head: t('o.date'), cell: (r) => date(r.paidAt) }, { head: t('o.plan'), cell: (r) => <span className="capitalize">{r.meta?.planCode}</span> }, { head: t('w.status'), cell: (r) => <Status s={r.status} /> }, { head: t('k.total'), cell: (r) => <b>{dh(r.amount)}</b>, end: true }]} /></Panel>
      {pick && <Checkout plan={pick} simulated={d.simulatedPayments} onClose={() => setPick(null)} onDone={() => { setPick(null); void refresh(); toast(t('k.ok')); }} />}
      <Confirm open={stop} onClose={() => setStop(false)} title={t('k.cancel')} body={t('k.cancelD')} yes={t('k.cancel')} danger onYes={() => run(async () => { await post('/dj/subscription/cancel', { cancel: true }); setStop(false); await refresh(); })} /></div>
  );
}
function Checkout({ plan, simulated, onClose, onDone }: { plan: any; simulated: boolean; onClose(): void; onDone(): void }) {
  const { t } = useTranslation(), [promo, setPromo] = useState(''), [q, setQ] = useState<any>(null), [err, setErr] = useState<string>(), [busy, setBusy] = useState(false), key = useRef(newKey());
  const load = (code?: string) => post('/dj/subscription/quote', { planCode: plan.code, promo: code }).then((r) => { setQ(r); setErr(undefined); key.current = newKey(); }).catch((e) => setErr(errText(e)));
  useEffect(() => { void load(); }, []);
  const go = async () => { setBusy(true); try { const r = await post('/dj/subscription', { planCode: plan.code, promo: q.promoCode, idempotencyKey: key.current }); if (r.redirectUrl) location.assign(r.redirectUrl); else onDone(); } catch (e) { key.current = newKey(); setErr(errText(e)); setBusy(false); } };
  const line = (l: string, v: string, strong?: boolean) => <div className={cx('flex justify-between py-2', strong && 'mt-2 border-t border-line pt-4 text-xl font-bold')}><span className={strong ? '' : 'text-mute'}>{l}</span><span className="num">{v}</span></div>;
  return <Modal open onClose={onClose} title={plan.name}>{!q ? err ? <Problem text={err} /> : <Loading /> : q.action === 'downgrade' ? <><p className="text-mute">{t('k.scheduled', { name: plan.name })}</p><Button className="mt-6 w-full" busy={busy} onClick={go}>{t('k.downgrade', { name: plan.name })}</Button></> : <>{line(t('k.price'), dh(q.listPrice))}{q.discount > 0 && line(t('k.discount'), `−${dh(q.discount)}`)}{q.credit > 0 && line(t('k.credit'), `−${dh(q.credit)}`)}{line(t('k.total'), dh(q.total), true)}<form className="mt-5 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void load(promo); }}><Field label={t('k.promo')} value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} className="flex-1" maxLength={24} dir="ltr" /><Button type="submit" variant="ghost" className="!min-h-12">{t('k.apply')}</Button></form>{err && <p role="alert" className="mt-2 text-bad">{err}</p>}<Button className="mt-6 w-full" busy={busy} onClick={go}>{t('k.pay')}</Button>{simulated && <p className="mt-3 text-center"><Simulated /></p>}</>}</Modal>;
}
