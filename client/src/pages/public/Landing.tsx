import { Party } from '@/components/Party';
import { motion, useScroll, useTransform } from 'framer-motion';
import { Check, Menu, Pause, Play, Plus, Volume2 } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { addStrings, PUBLIC_PREFIX, type Lang } from '@/i18n';
import { FAQ_COUNT, landing } from '@/i18n/landing';
import { Calculator } from '@/components/Calculator';
import { Simulator } from '@/components/Simulator';
import { btn, Button, Cover, cx, LangSwitch, Live, Logo, Mark, Modal } from '@/components/ui';
import { Wave } from '@/components/Wave';
import { stopBeat } from '@/lib/beat';
import { useDeck } from '@/lib/deck';
import { dh, heat, pct } from '@/lib/format';
import { useReducedMotion, useTitle } from '@/lib/hooks';
import { PERKS, usePlans, type Plan } from '@/lib/plans';
import { useApp } from '@/lib/store';

addStrings(landing);
const Hero3D = lazy(() => import('@/three/Hero3D'));

const Section = ({ id, title, sub, children, className }: { id?: string; title: string; sub?: string; children: ReactNode; className?: string }) => (
  <section id={id} className={cx('wrap-page py-20 sm:py-28', className)}><div className="mb-12 max-w-3xl sm:mb-16"><h2 className="text-4xl leading-[1.04] sm:text-6xl">{title}</h2>{sub && <p className="mt-5 max-w-xl text-lg text-mute">{sub}</p>}</div>{children}</section>
);

export function PublicNav() {
  const { t, i18n } = useTranslation(), nav = useNavigate(), me = useApp((s) => s.me), [open, setOpen] = useState(false), home = PUBLIC_PREFIX[i18n.language as Lang];
  const links = [['features', 'l.nav.features'], ['how', 'l.nav.how'], ['pricing', 'l.nav.pricing'], ['faq', 'l.nav.faq']];
  const items = links.map(([id, k]) => <a key={id} href={`${home === '/' ? '' : home}/#${id}`.replace(/^\/#/, '/#')} onClick={(e) => { const el = document.getElementById(id); setOpen(false); if (el) { e.preventDefault(); history.replaceState(null, '', `#${id}`); el.scrollIntoView(); } }} className="text-mute transition hover:text-white">{t(k)}</a>);
  const account = me ? <Link to={me.user.role === 'admin' ? '/admin' : '/app'} className={btn('primary', 'sm')}>{me.dj?.stageName ?? 'Admin'}</Link> : <><Link to="/login" className={btn('quiet', 'sm')}>{t('a.signin')}</Link><Link to="/register" className={btn('primary', 'sm')}>{t('a.trial')}</Link></>;
  const onLang = (l: Lang) => { if (document.getElementById('hero')) nav(PUBLIC_PREFIX[l], { replace: true, preventScrollReset: true }); };
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/5 bg-ink/75 backdrop-blur-xl">
      <div className="wrap-page flex h-16 items-center justify-between gap-6"><Link to={home} aria-label="NextDrop"><Logo animate /></Link><nav className="hidden items-center gap-7 text-[.95rem] lg:flex">{items}</nav><div className="hidden items-center gap-2 lg:flex"><LangSwitch onPick={onLang} />{account}</div><button type="button" className="-me-2 grid size-11 place-items-center lg:hidden" aria-label={t('a.openMenu')} onClick={() => setOpen(true)}><Menu /></button></div>
      <Modal open={open} onClose={() => setOpen(false)} title="NextDrop"><nav className="flex flex-col gap-5 font-display text-2xl font-medium">{items}</nav><div className="mt-8 flex flex-wrap items-center gap-2 border-t border-line pt-5">{account}<LangSwitch onPick={onLang} /></div></Modal>
    </header>
  );
}

function Hero() {
  const { t } = useTranslation(), { playing, sound, toggle } = useDeck(), ref = useRef<HTMLElement>(null), reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [0, reduced ? 0 : 140]), fade = useTransform(scrollYProgress, [0, 0.8], [1, 0.15]);
  const [client, setClient] = useState(false);
  useEffect(() => { setClient(true); return () => { stopBeat(); useDeck.setState({ sound: false, playing: true }); }; }, []);
  const on = playing && sound;
  return (
    <section ref={ref} id="hero" className="relative isolate flex min-h-[100svh] flex-col overflow-clip pt-16">
      <Party bars={false} />
      <div aria-hidden className="absolute -top-1/4 end-[-10%] -z-10 h-[90%] w-[70%] rounded-full bg-violet/20 blur-[140px]" />
      <div className="wrap-page grid grid-cols-1 flex-1 items-center gap-x-4 py-8 min-[900px]:grid-cols-[1.05fr_1fr]">
        <motion.div style={{ opacity: fade }} className="relative z-10 min-[900px]:py-12">
          <h1 className="text-[clamp(3rem,min(6.1vw,11.5vh),6.6rem)] leading-[.96] min-[900px]:whitespace-nowrap"><span className="block">{t('l.h1a')}</span><span className="block">{t('l.h1b')}</span><span className="block text-lilac">{t('l.h1c')}</span></h1>
          <p className="mt-7 max-w-lg text-lg text-mute sm:text-xl">{t('l.sub')}</p>
          <div className="mt-9 flex flex-wrap items-center gap-3"><Link to="/register" className={btn('primary', 'lg')}>{t('l.cta')}</Link><Link to="/demo" className={btn('ghost', 'lg')}>{t('l.demo')}</Link></div>
          <p className="mt-4 text-sm text-dim">{t('l.nocard')}</p>
        </motion.div>
        <motion.div style={{ y }} className="relative min-[900px]:absolute min-[900px]:inset-y-0 min-[900px]:end-[-5%] min-[900px]:w-[60%]">
          <div className="h-[22rem] min-[900px]:h-full min-[900px]:[mask-image:linear-gradient(to_right,transparent,#000_22%)] rtl:min-[900px]:[mask-image:linear-gradient(to_left,transparent,#000_22%)]">{client && <Suspense fallback={null}><Hero3D /></Suspense>}</div>
        </motion.div>
      </div>
      <div className="relative z-10 flex items-center gap-5 pb-6 wrap-page">
        <Button variant="ghost" size="sm" onClick={toggle} aria-pressed={on} className="bg-ink/60">{on ? <Pause className="size-4 fill-current" /> : sound ? <Play className="size-4 fill-current" /> : <Volume2 className="size-4" />}{t(on ? 'l.deck.stop' : 'l.deck.play')}</Button>
        <span className="hidden text-sm text-dim min-[900px]:inline">{t('l.deck.hint')}</span><Wave className="h-12 flex-1" color="#b9a1ff" />
      </div>
    </section>
  );
}

function Ladder() {
  const { t } = useTranslation();
  return <div className="flex h-[26rem] items-end gap-2 sm:gap-3" role="img" aria-label="10, 20, 50, 100, 200 DH">{[1000, 2000, 5000, 10000, 20000].map((a, i) => <div key={a} className="flex h-full flex-1 flex-col justify-end"><p className="num mb-2 text-lg font-bold sm:text-2xl">{a / 100}<span className="ms-1 text-xs text-dim max-sm:hidden">DH</span></p><motion.div className="origin-bottom rounded-t-xl" style={{ background: heat(a), height: `${[14, 26, 45, 66, 88][i]}%` }} initial={{ scaleY: 0.12 }} whileInView={{ scaleY: 1 }} viewport={{ once: true, amount: 0.4 }} transition={{ delay: i * 0.08, type: 'spring', stiffness: 160, damping: 20 }} /><p className="mt-3 min-h-10 text-xs text-mute sm:text-sm">{t(`tip.${i + 1}`)}</p></div>)}</div>;
}

function BoothPreview() {
  const { t } = useTranslation();
  const rows: [string, string, number, string][] = [['Blinding Lights', 'The Weeknd', 12000, 'Imane'], ['Darba', 'Dystinct', 5000, 'Youssef'], ['Water', 'Tyla', 2000, 'Ghita'], ['Didi', 'Khaled', 0, 'Reda']];
  return (
    <div aria-hidden className="select-none overflow-hidden rounded-3xl border border-line bg-black"><div className="flex items-center justify-between border-b border-line px-5 py-4 sm:px-8"><div className="flex items-center gap-4"><Live /><span className="font-display font-bold max-sm:hidden">Nuit Corniche</span></div><span className="num text-3xl font-bold text-ok">{dh(174800)}</span></div>
      <div className="divide-y divide-white/8">{rows.map(([a, b, tip, who], i) => <div key={a} className={cx('flex items-center gap-4 px-5 py-4 sm:px-8', i === 0 && 'bg-violet/15')}><span className="h-12 w-1.5 rounded-full" style={{ background: heat(tip) }} /><Cover title={a} className="size-12 max-sm:hidden" /><div className="min-w-0 flex-1"><p className="truncate font-display text-xl font-bold sm:text-2xl">{a}</p><p className="truncate text-mute">{b}, {who}</p></div><span className="num text-xl font-bold" style={{ color: tip ? heat(tip) : '#8686a0' }}>{tip ? dh(tip) : t('l.sim.free')}</span></div>)}</div>
      <div className="flex flex-wrap gap-x-7 gap-y-3 border-t border-line px-5 py-5 sm:px-8">{[['A', 'l.dash.k1'], ['N', 'l.dash.k2'], ['P', 'l.dash.k3'], ['X', 'l.dash.k4'], ['Space', 'l.dash.k5']].map(([k, l]) => <span key={k} className="flex items-center gap-2 text-mute"><kbd className="grid h-8 min-w-8 place-items-center rounded-lg border border-white/25 px-2 font-display text-sm font-bold text-white">{k}</kbd>{t(l)}</span>)}</div></div>
  );
}

export function PricingCards({ plans }: { plans: Plan[] }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.18fr_1fr] lg:gap-0 lg:py-8">{plans.map((p) => (
      <motion.article key={p.code} whileHover={{ y: -6 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }} className={cx('relative rounded-3xl p-7 sm:p-8', p.recommended ? 'z-10 bg-violet py-12 text-white lg:-my-8 shadow-[0_40px_120px_-20px_rgb(139_92_246/.55)] sm:p-11 max-lg:order-first' : 'border border-line bg-coal')}>
        <div className="flex items-center justify-between gap-3"><h3 className="text-2xl">{p.name}</h3>{p.recommended && <span className="rounded-full bg-ink px-3 py-1 text-sm font-semibold">{t('l.price.rec')}</span>}</div>
        <p className="mt-5 flex items-baseline gap-2"><span className={cx('num font-bold tracking-tight', p.recommended ? 'text-7xl' : 'text-5xl')}>{dh(p.price)}</span><span className={p.recommended ? 'text-white/90' : 'text-dim'}>{t('l.price.month')}</span></p>
        <p className="mt-4 text-lg"><strong className="num">{pct(p.commissionBps)}</strong> {t('l.price.com')}</p><p className={cx('mt-1 text-sm', p.recommended ? 'text-white/90' : 'text-dim')}>{t('l.price.ex', { net: dh(10000 - p.commissionBps) })}</p>
        <Link to={`/register?plan=${p.code}`} className={cx(btn(p.recommended ? 'primary' : 'ghost'), 'mt-7 w-full', p.recommended && 'hover:!bg-ink hover:!text-white')}>{t('l.price.start')}</Link>
        <ul className="mt-7 space-y-3">{Array.from({ length: PERKS[p.code] ?? 0 }, (_, i) => <li key={i} className="flex gap-3"><Check className={cx('mt-1 size-4 shrink-0', p.recommended ? 'text-white' : 'text-lilac')} />{t(`p.${p.code}.${i + 1}`)}</li>)}</ul>
      </motion.article>))}</div>
  );
}

export function Footer() {
  const { t, i18n } = useTranslation(), home = PUBLIC_PREFIX[i18n.language as Lang], config = useApp((s) => s.config), en = i18n.language === 'en';
  return (
    <footer className="border-t border-line"><div className="wrap-page grid grid-cols-1 gap-10 py-14 sm:grid-cols-[2fr_1fr_1fr]"><div><Logo className="text-2xl" /><p className="mt-3 text-mute">{t('app.slogan')}</p><p className="mt-6 text-sm text-dim">{t('l.foot.made')}</p>{config?.demo && <p className="mt-2 max-w-xs text-sm text-warn">{t('app.simulatedLong')}</p>}</div>
      <nav aria-label={t('l.foot.product')} className="flex flex-col gap-3 text-mute [&_a:hover]:text-white"><h2 className="font-sans text-sm font-medium !tracking-normal text-dim">{t('l.foot.product')}</h2><a href={`${home}#pricing`}>{t('l.nav.pricing')}</a><Link to="/start">{t('l.foot.app')}</Link><Link to="/demo">{t('l.demo')}</Link><Link to={en ? '/en/guide' : '/guide'}>{t('l.foot.guide')}</Link></nav>
      <nav aria-label={t('l.foot.legal')} className="flex flex-col gap-3 text-mute [&_a:hover]:text-white"><h2 className="font-sans text-sm font-medium !tracking-normal text-dim">{t('l.foot.legal')}</h2><Link to="/legal/terms">{t('l.foot.terms')}</Link><Link to="/legal/privacy">{t('l.foot.privacy')}</Link><Link to="/legal/refunds">{t('l.foot.refunds')}</Link></nav></div></footer>
  );
}

export default function Landing() {
  const { t } = useTranslation(), plans = usePlans();
  useTitle(t('l.metaTitle'), true);
  useEffect(() => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, []);
  return (
    <>
      <a href="#main" className="sr-only z-[60] rounded bg-white p-3 text-ink focus:not-sr-only focus:fixed focus:start-4 focus:top-4">{t('l.skip')}</a>
      <PublicNav />
      <main id="main">
        <Hero />
        <Section id="try" title={t('l.sim.t')} sub={t('l.sim.d')}><Simulator plans={plans} /></Section>
        <Section id="how" title={t('l.how.t')}><ol className="grid grid-cols-1 gap-12 md:grid-cols-3 md:gap-8">{[1, 2, 3].map((i) => <li key={i} className="border-t border-white/20 pt-6"><span className="num text-6xl font-bold text-violet">{i}</span><h3 className="mt-5 text-2xl">{t(`l.how.${i}t`)}</h3><p className="mt-3 text-mute">{t(`l.how.${i}d`)}</p></li>)}</ol></Section>
        <section className="wrap-page grid grid-cols-1 items-center gap-14 py-20 sm:py-28 lg:grid-cols-2 lg:gap-20"><div><h2 className="text-4xl leading-[1.04] sm:text-6xl">{t('l.guest.t')}</h2><p className="mt-5 text-lg text-mute">{t('l.guest.d')}</p><ul className="mt-8 space-y-4 text-lg">{[1, 2, 3, 4].map((i) => <li key={i} className="flex gap-3"><Check className="mt-1 size-5 shrink-0 text-cyan" />{t(`l.guest.${i}`)}</li>)}</ul><p className="mt-8 border-s-2 border-pink ps-4 text-mute">{t('l.guest.rule')}</p></div><Ladder /></section>
        <Section title={t('l.dash.t')} sub={t('l.dash.d')}><BoothPreview /></Section>
        <Section id="features" title={t('l.feat.t')}><dl className="grid grid-cols-1 gap-x-16 md:grid-cols-2">{[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="grid grid-cols-1 gap-2 border-t border-line py-7 sm:grid-cols-[12rem_1fr] sm:gap-6"><dt className="font-display text-xl font-bold">{t(`l.feat.${i}t`)}</dt><dd className="text-mute">{t(`l.feat.${i}d`)}</dd></div>)}</dl></Section>
        <Section id="calculator" title={t('l.calc.t')} sub={t('l.calc.d')}><Calculator plans={plans} /></Section>
        <Section id="pricing" title={t('l.price.t')} sub={t('l.price.d')}><PricingCards plans={plans} /></Section>
        <section id="faq" className="wrap-page grid grid-cols-1 gap-10 py-20 sm:py-28 lg:grid-cols-[1fr_2fr]"><h2 className="text-4xl sm:text-5xl">{t('l.faq.t')}</h2><div>{Array.from({ length: FAQ_COUNT }, (_, i) => <details key={i} className="group border-t border-line last:border-b"><summary className="flex list-none items-center justify-between gap-4 py-5 font-display text-lg font-medium sm:text-xl [&::-webkit-details-marker]:hidden">{t(`l.faq.q${i + 1}`)}<Plus className="size-5 shrink-0 text-dim transition group-open:rotate-45" /></summary><p className="max-w-2xl pb-6 text-mute">{t(`l.faq.a${i + 1}`)}</p></details>)}</div></section>
        <section className="relative isolate overflow-clip py-28 text-center sm:py-40"><Wave className="absolute inset-0 -z-10 h-full opacity-35" color="#8B5CF6" /><div className="wrap-page"><Mark className="mx-auto mb-8 size-14" /><h2 className="mx-auto max-w-4xl text-4xl leading-[1.02] sm:text-7xl">{t('l.end.t')}</h2><Link to="/register" className={cx(btn('primary', 'lg'), 'mt-10')}>{t('l.cta')}</Link><p className="mt-4 text-sm text-mute">{t('l.nocard')}</p></div></section>
      </main>
      <Footer />
    </>
  );
}
