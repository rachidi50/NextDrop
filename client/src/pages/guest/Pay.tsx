import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { addStrings } from '@/i18n';
import { guest } from '@/i18n/guest';
import { Button, cx, Loading, Logo, Problem } from '@/components/ui';
import { errText, post } from '@/lib/api';
import { dh } from '@/lib/format';
import { useLoad, useTitle } from '@/lib/hooks';

addStrings(guest);
/** Stand-in for a provider's hosted payment page. There are deliberately no card fields. */
export default function Pay() {
  const { id = '' } = useParams(), { t } = useTranslation(), { data: p, error, reload } = useLoad(`/public/payments/${id}`), [method, setMethod] = useState('cmi'), [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);
  useTitle(t('pay.title'));
  if (!p) return error ? <Problem text={error} retry={reload} /> : <Loading className="min-h-dvh" />;
  const back = `${p.returnPath}?tx=${p.id}`;
  const go = async (outcome: 'success' | 'decline') => { setBusy(outcome); setErr(null); try { await post(`/demo/payments/${id}`, { outcome, method }); location.replace(back); } catch (e) { setErr(errText(e)); setBusy(null); } };
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-7 p-6">
      <Logo />
      {p.demo && <p role="note" className="rounded-2xl bg-warn p-4 font-medium text-ink">{t('pay.banner')}</p>}
      <div><h1 className="text-3xl">{t('pay.title')}</h1><p className="num mt-4 text-6xl font-bold">{dh(p.amount)}</p><p className="mt-2 text-mute">{p.kind === 'subscription' ? t('pay.plan', { name: p.plan?.replace(/^./, (c: string) => c.toUpperCase()) }) : t('pay.to', { name: p.dj })}</p></div>
      {p.status !== 'pending' || !p.demo ? <>{p.status !== 'pending' && <p>{t('pay.done')}</p>}<Button onClick={() => location.replace(back)}>{t('a.back')}</Button></> : <>
        <fieldset><legend className="mb-2 text-sm text-mute">{t('pay.method')}</legend><div className="grid grid-cols-2 gap-2">{[['cmi', t('pay.moroccan')], ['visa', 'Visa'], ['mastercard', 'Mastercard'], ['wallet', t('pay.wallet')]].map(([v, l]) => <button key={v} type="button" aria-pressed={method === v} onClick={() => setMethod(v)} className={cx('min-h-12 rounded-xl border px-3 text-sm font-medium', method === v ? 'border-white bg-white/10' : 'border-white/15 text-mute')}>{l}</button>)}</div></fieldset>
        {err && <p role="alert" className="text-bad">{err}</p>}
        <div className="space-y-3"><Button className="w-full" size="lg" busy={busy === 'success'} disabled={!!busy} onClick={() => go('success')}>{t('pay.ok')}</Button><Button className="w-full" variant="ghost" busy={busy === 'decline'} disabled={!!busy} onClick={() => go('decline')}>{t('pay.no')}</Button><Button className="w-full" variant="quiet" disabled={!!busy} onClick={() => location.replace(p.returnPath)}>{t('a.cancel')}</Button></div></>}
    </main>
  );
}
