import { Party } from '@/components/Party';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import i18n, { addStrings } from '@/i18n';
import { account } from '@/i18n/account';
import { landing } from '@/i18n/landing';
import { btn, Button, Empty, Field, LangSwitch, Loading, Logo, Problem, Select, Simulated } from '@/components/ui';
import { errText, post } from '@/lib/api';
import { CITIES } from '@/lib/cities';
import { dateTime } from '@/lib/format';
import { useAction, useLoad, useTitle } from '@/lib/hooks';
import { resetSocket } from '@/lib/socket';
import { useApp, type Me } from '@/lib/store';
import { Wave } from '@/components/Wave';

addStrings(account);
addStrings(landing);
const home = (me: Me) => (me.user.role === 'admin' ? '/admin' : me.user.role === 'team' ? '/app/live' : '/app');

function Shell({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  useTitle(title);
  return <div className="grid grid-cols-1 min-h-dvh lg:grid-cols-2"><div className="relative isolate flex flex-col overflow-clip p-6 sm:p-10"><Party bars={false} className="opacity-60" /><div className="flex items-center justify-between"><Link to="/" aria-label="NextDrop"><Logo /></Link><LangSwitch /></div><main className="m-auto w-full max-w-md py-10"><h1 className="neon-text pb-1 text-4xl sm:text-5xl">{title}</h1>{sub && <p className="mt-3 text-mute">{sub}</p>}<div className="mt-8">{children}</div></main></div><aside aria-hidden className="party-card relative isolate hidden items-center overflow-clip lg:flex"><Party className="!z-0" /><Wave className="h-[60vh]" color="#08080C" /></aside></div>;
}
function useForm(fn: (f: Record<string, string>) => Promise<unknown>) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; setBusy(true); setError(null); try { await fn(f); } catch (x) { setError(errText(x)); } finally { setBusy(false); } };
  return { busy, onSubmit, alert: error && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-bad">{error}</p> };
}

const Inbox = () => { const { t } = useTranslation(), config = useApp((s) => s.config); return config?.demo ? <p className="mt-6 text-sm text-warn">{t('u.demoInbox')} <Link to="/demo/outbox" className="underline">{t('u.openInbox')}</Link></p> : null; };
export function Login() {
  const { t } = useTranslation(), nav = useNavigate(), [q] = useSearchParams(), setMe = useApp((s) => s.setMe), config = useApp((s) => s.config), [challenge, setChallenge] = useState<string | null>(null);
  const enter = (me: Me) => { resetSocket(); setMe(me); const next = q.get('next'); nav(next && /^\/(app|admin)(\/|$)/.test(next) ? next : home(me)); };
  const f = useForm(async (v) => { const r = await post<Me & { challenge?: string }>('/auth/login', v); if (r.challenge) setChallenge(r.challenge); else enter(r); });
  const c = useForm(async (v) => enter(await post<Me>('/auth/login/code', { challenge, code: v.code })));
  if (challenge) return <Shell title={t('u.login')} sub={t('u.codeSent')}><form key="code" onSubmit={c.onSubmit} className="space-y-5"><Field label={t('u.code')} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus dir="ltr" />{c.alert}<Button type="submit" className="w-full" busy={c.busy}>{t('u.codeGo')}</Button></form><Button variant="quiet" className="mt-4" onClick={() => setChallenge(null)}>{t('u.codeBack')}</Button><Inbox /></Shell>;
  return <Shell title={t('u.login')}><form key="password" onSubmit={f.onSubmit} className="space-y-5"><Field label={t('u.email')} name="email" type="email" autoComplete="email" required dir="ltr" /><Field label={t('u.password')} name="password" type="password" autoComplete="current-password" required dir="ltr" />{f.alert}<Button type="submit" className="w-full" busy={f.busy}>{t('a.signin')}</Button></form><div className="mt-6 flex flex-wrap justify-between gap-3 text-sm text-mute"><Link to="/forgot" className="underline underline-offset-4">{t('u.forgot')}</Link><span>{t('u.new')} <Link to="/register" className="text-white underline underline-offset-4">{t('a.trial')}</Link></span></div>{config?.demo && <Link to="/demo" className={`${btn('ghost')} mt-8 w-full`}>{t('d.t')}</Link>}</Shell>;
}
export function Register() {
  const { t } = useTranslation(), nav = useNavigate(), { setMe, toast, config } = useApp();
  const f = useForm(async (v) => {
    const me = await post<Me & { trialGranted: boolean }>('/auth/register', { ...v, locale: i18n.language, acceptTerms: v.acceptTerms === 'on' });
    resetSocket(); setMe(me); toast(t(me.trialGranted ? 'u.trialYes' : 'u.trialNo'), me.trialGranted ? 'ok' : 'bad');
    nav(me.trialGranted ? '/app/events' : '/app/subscription');
  });
  return <Shell title={t('u.register')} sub={t('u.registerSub')}>{config?.demo && <p className="mb-6 rounded-xl bg-warn/15 p-3 text-warn">{t('u.demoWarn')}</p>}<form onSubmit={f.onSubmit} className="space-y-5"><Field label={t('u.stage')} name="stageName" autoComplete="nickname" required minLength={2} maxLength={60} /><Field label={t('u.email')} name="email" type="email" autoComplete="email" required dir="ltr" /><Field label={t('u.password')} name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} hint={t('u.passHint')} dir="ltr" /><div className="grid grid-cols-1 gap-5 sm:grid-cols-2"><Field label={t('u.phone')} name="phone" type="tel" autoComplete="tel" required placeholder="06 12 34 56 78" hint={t('u.phoneHint')} dir="ltr" /><Select label={t('u.city')} name="city" defaultValue="Casablanca">{CITIES.map((c) => <option key={c}>{c}</option>)}</Select></div><label className="flex items-start gap-3 text-sm text-mute"><input type="checkbox" name="acceptTerms" required className="mt-0.5 size-5 accent-violet" /><span>{t('u.terms1')} <Link to="/legal/terms" target="_blank" className="text-white underline">{t('u.terms2')}</Link> {t('u.terms3')} <Link to="/legal/privacy" target="_blank" className="text-white underline">{t('u.terms4')}</Link></span></label>{f.alert}<Button type="submit" className="w-full" busy={f.busy}>{t('u.create')}</Button></form><p className="mt-6 text-sm text-mute">{t('u.have')} <Link to="/login" className="text-white underline underline-offset-4">{t('a.signin')}</Link></p></Shell>;
}
export function Forgot() {
  const { t } = useTranslation(), [sent, setSent] = useState(false), f = useForm(async (v) => { await post('/auth/forgot', v); setSent(true); });
  return <Shell title={t('u.forgotT')}>{sent ? <p role="status" className="text-lg">{t('u.forgotSent')}</p> : <form onSubmit={f.onSubmit} className="space-y-5"><Field label={t('u.email')} name="email" type="email" autoComplete="email" required dir="ltr" />{f.alert}<Button type="submit" className="w-full" busy={f.busy}>{t('u.sendLink')}</Button></form>}{sent && <Inbox />}</Shell>;
}
export function Reset() {
  const { t } = useTranslation(), nav = useNavigate(), [q] = useSearchParams(), setMe = useApp((s) => s.setMe), f = useForm(async (v) => { const me = await post<Me>('/auth/reset', { ...v, token: q.get('token') ?? '' }); resetSocket(); setMe(me); nav(home(me)); });
  return <Shell title={t(q.get('invite') ? 'u.inviteT' : 'u.resetT')}><form onSubmit={f.onSubmit} className="space-y-5"><Field label={t('u.password')} name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} hint={t('u.passHint')} dir="ltr" />{f.alert}<Button type="submit" className="w-full" busy={f.busy}>{t('a.save')}</Button></form></Shell>;
}
export function Verify() {
  const { t } = useTranslation(), [q] = useSearchParams(), [s, set] = useState<string | null>(null), loadMe = useApp((x) => x.loadMe), once = useRef(false);
  useEffect(() => { if (once.current) return; once.current = true; post('/auth/verify', { token: q.get('token') ?? '' }).then(() => { set('ok'); void loadMe(); }).catch((e) => set(errText(e))); }, [q, loadMe]);
  return <Shell title="NextDrop">{!s ? <Loading /> : <><p role="status" className="text-lg">{s === 'ok' ? t('u.verifyOk') : s}</p><Link to="/app" className={`${btn()} mt-6`}>{t('u.toApp')}</Link></>}</Shell>;
}

export function Demo() {
  const { t } = useTranslation(), nav = useNavigate(), { config, setMe, toast } = useApp(), { busy, run } = useAction();
  useTitle(t('l.demo'));
  if (!config) return <Loading className="min-h-dvh" />;
  if (!config.demo) return <Empty title={t('d.off')}><Link to="/" className={btn('ghost')}>{t('app.home')}</Link></Empty>;
  const enter = (as: string) => run(async () => { const me = await post<Me>('/demo/login', { as }); resetSocket(); setMe(me); nav(as === 'admin' ? '/admin' : as === 'dj' ? '/app/live' : '/app'); }, { key: as });
  const Row = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line py-7"><div className="max-w-md"><h2 className="text-3xl">{title}</h2><p className="mt-1.5 text-mute">{text}</p></div><div className="flex flex-wrap gap-2">{children}</div></div>;
  return (
    <div className="wrap-page min-h-dvh py-6"><header className="flex items-center justify-between"><Link to="/" aria-label="NextDrop"><Logo /></Link><LangSwitch /></header>
      <main className="grid grid-cols-1 gap-12 py-12 lg:grid-cols-[1fr_22rem] lg:gap-20"><div><h1 className="text-5xl sm:text-7xl">{t('d.t')}</h1><p className="mt-5 max-w-xl text-lg text-mute">{t('d.sub')}</p><p className="mt-4 text-warn">{t('app.simulatedLong')}</p>
        <div className="mt-10"><Row title={t('d.guest')} text={t('d.guestD')}><a className={btn()} href={`/event/${config.demoEvent}`} target="_blank" rel="noreferrer">{t('d.open')}</a></Row><Row title={t('d.dj')} text={t('d.djD')}><Button busy={busy === 'dj'} onClick={() => enter('dj')}>{t('d.open')}</Button><Button variant="ghost" busy={busy === 'starter'} onClick={() => enter('starter')}>Starter</Button><Button variant="ghost" busy={busy === 'elite'} onClick={() => enter('elite')}>Elite</Button></Row><Row title={t('d.admin')} text={t('d.adminD')}><Button busy={busy === 'admin'} onClick={() => enter('admin')}>{t('d.open')}</Button></Row></div>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-6"><Link to="/demo/outbox" className={btn('quiet', 'sm')}>{t('d.inbox')}</Link><Button variant="quiet" size="sm" busy={busy === 'reset'} onClick={() => run(async () => { await post('/demo/reset'); setMe(null); toast(t('d.resetOk')); setTimeout(() => location.reload(), 900); }, { key: 'reset' })}>{t('d.reset')}</Button></div></div>
        {config.demoQr && <aside className="self-start lg:sticky lg:top-10"><h2 className="text-2xl">{t('d.scan')}</h2><div role="img" aria-label="QR code" className="mt-4 aspect-square overflow-hidden rounded-3xl bg-white [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: config.demoQr }} /><p className="mt-3 break-all text-sm text-mute" dir="ltr">{config.appUrl}/event/{config.demoEvent}</p><p className="mt-1 text-sm text-dim">{t('d.lan')}</p></aside>}</main></div>
  );
}
export function Outbox() {
  const { t } = useTranslation(), { data, error, reload } = useLoad('/demo/outbox');
  useTitle(t('d.inbox'));
  return <main className="wrap-page max-w-3xl py-10"><div className="mb-8 flex items-center justify-between"><h1 className="text-3xl">{t('d.inbox')}</h1><Simulated /></div>{!data ? error ? <Problem text={error} retry={reload} /> : <Loading /> : !data.items.length ? <Empty title={t('d.inboxEmpty')} /> : data.items.map((m: any) => <article key={m._id} className="border-t border-line py-6"><p className="text-sm text-dim">{m.to}, {dateTime(m.createdAt)}</p><h2 className="mt-1 text-xl" dir="auto">{m.subject}</h2><p className="mt-2 text-mute" dir="auto">{m.text}</p><a href={new URL(m.link).pathname + new URL(m.link).search} className={`${btn('ghost', 'sm')} mt-4`}>{t('d.open')}</a></article>)}</main>;
}
