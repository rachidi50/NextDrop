import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { btn } from '@/components/ui';
import { useTitle } from '@/lib/hooks';
import { DOCS, type DocKey } from './content';
import { Footer, PublicNav } from './Landing';

export default function DocPage({ doc }: { doc: DocKey }) {
  const { t, i18n } = useTranslation(), path = useLocation().pathname, en = path.startsWith('/en/') || (doc !== 'guide' && i18n.language === 'en'), d = DOCS[doc][en ? 'en' : 'fr'];
  useTitle(d.title, true);
  return <><PublicNav /><main id="main" lang={en ? 'en' : 'fr'} dir="ltr" className="mx-auto max-w-3xl px-5 pb-28 pt-32 text-left sm:pt-40"><h1 className="text-4xl leading-[1.06] sm:text-5xl">{d.title}</h1><p className="mt-6 text-xl text-mute">{d.intro}</p>{d.sections.map(([h, ps]) => <section key={h} className="mt-12"><h2 className="text-2xl">{h}</h2>{ps.map((p) => <p key={p} className="mt-4 leading-relaxed text-white/85">{p}</p>)}</section>)}{doc === 'guide' && <p className="mt-14 flex flex-wrap items-center gap-4"><Link to="/register" className={btn()}>{t('l.cta')}</Link><Link to={en ? '/guide' : '/en/guide'} className={btn('ghost')}>{en ? 'Français' : 'English'}</Link></p>}</main><Footer /></>;
}
