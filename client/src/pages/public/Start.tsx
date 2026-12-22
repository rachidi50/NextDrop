import { Party } from '@/components/Party';
import { ChevronRight, ScanLine } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { addStrings } from '@/i18n';
import { start } from '@/i18n/start';
import { InstallButton } from '@/components/Install';
import { btn, Button, Field, LangSwitch, Logo } from '@/components/ui';
import { eventCode, forgetVisits, visits } from '@/lib/app';
import { useTitle } from '@/lib/hooks';
import { useApp } from '@/lib/store';

addStrings(start);
const Scanner = lazy(() => import('@/components/Scanner'));

/** First screen of the installed app: one app, two doors. */
export default function Start() {
  const { t } = useTranslation(), nav = useNavigate(), [q, setQ] = useSearchParams(), me = useApp((s) => s.me), [code, setCode] = useState(''), [bad, setBad] = useState(false), [past, setPast] = useState(visits);
  useTitle(t('z.title'));
  const scan = q.get('scan') === '1', join = (slug: string) => nav(`/event/${slug}`);
  const home = me?.user.role === 'admin' ? '/admin' : me?.user.role === 'team' ? '/app/live' : '/app';
  return (
    <div className="relative isolate mx-auto flex min-h-dvh max-w-xl flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
      <Party fixed />
      <header className="flex items-center justify-between"><Logo animate /><LangSwitch /></header>
      <main className="my-auto space-y-4 py-8"><h1 className="neon-text mb-6 pb-1 text-5xl">{t('z.title')}</h1>
        <section className="party-card rounded-3xl p-6"><h2 className="text-2xl">{t('z.guest')}</h2><p className="mt-1.5 text-white/90">{t('z.guestD')}</p>
          <Button size="lg" className="mt-5 w-full" onClick={() => setQ({ scan: '1' }, { replace: true })}><ScanLine className="size-5" />{t('z.scan')}</Button>
          <form className="mt-5 grid grid-cols-[1fr_auto] items-end gap-2" onSubmit={(e) => { e.preventDefault(); const s = eventCode(code); if (s) join(s); else setBad(true); }}><Field label={t('z.code')} value={code} onChange={(e) => { setCode(e.target.value); setBad(false); }} className="col-span-2 [&_label]:!text-white" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={300} dir="ltr" required /><Button type="submit" variant="ghost" className="col-span-2 !min-h-12 !border-white/60">{t('z.go')}</Button></form>
          {bad && <p role="alert" className="mt-3 font-medium">{t('z.wrong')}</p>}</section>
        {past.length > 0 && <section className="rounded-3xl bg-coal/85 p-6 backdrop-blur"><div className="flex items-center justify-between"><h2 className="text-lg">{t('z.recent')}</h2><Button variant="quiet" size="sm" onClick={() => { forgetVisits(); setPast([]); }}>{t('z.clear')}</Button></div><ul className="mt-2 divide-y divide-white/8">{past.map((v) => <li key={v.slug}><Link to={`/event/${v.slug}`} className="flex min-h-14 items-center gap-3 py-2"><span className="min-w-0 flex-1"><b className="block truncate">{v.name}</b><span className="block truncate text-sm text-mute">{v.dj}</span></span><ChevronRight className="size-5 shrink-0 text-dim rtl:rotate-180" /></Link></li>)}</ul></section>}
        <section className="neon-edge rounded-3xl p-6"><h2 className="text-2xl">{t('z.dj')}</h2><p className="mt-1.5 text-mute">{t('z.djD')}</p>
          <div className="mt-5 flex flex-wrap gap-2">{me ? <Link to={home} className={btn()}>{t('z.open')}</Link> : <><Link to="/login?next=/app" className={btn()}>{t('a.signin')}</Link><Link to="/register" className={btn('ghost')}>{t('a.trial')}</Link></>}</div></section></main>
      <InstallButton className="w-full" />
      {scan && <Suspense fallback={null}><Scanner onClose={() => setQ({}, { replace: true })} onCode={join} /></Suspense>}
    </div>
  );
}
