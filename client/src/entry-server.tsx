import { MotionConfig } from 'framer-motion';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import i18n, { LANG_TAG, isRtl, type Lang } from './i18n';
import { FAQ_COUNT } from './i18n/landing';
import { DEFAULT_PLANS } from './lib/plans';
import { DOCS } from './pages/public/content';
import App from './App';

export const PAGES: { path: string; lang: Lang; doc?: keyof typeof DOCS; alt: Record<string, string> }[] = (() => {
  const home = { fr: '/', en: '/en', ar: '/ar', 'ar-MA': '/darija', 'x-default': '/' }, guide = { fr: '/guide', en: '/en/guide', 'x-default': '/guide' };
  return [
    { path: '/', lang: 'fr', alt: home }, { path: '/en', lang: 'en', alt: home }, { path: '/ar', lang: 'ar', alt: home }, { path: '/darija', lang: 'ary', alt: home },
    { path: '/guide', lang: 'fr', doc: 'guide', alt: guide }, { path: '/en/guide', lang: 'en', doc: 'guide', alt: guide },
    { path: '/legal/terms', lang: 'fr', doc: 'terms', alt: {} }, { path: '/legal/privacy', lang: 'fr', doc: 'privacy', alt: {} }, { path: '/legal/refunds', lang: 'fr', doc: 'refunds', alt: {} },
  ];
})();
export async function render(page: (typeof PAGES)[number], site: string) {
  await i18n.changeLanguage(page.lang);
  const t = i18n.t.bind(i18n), html = renderToString(<MotionConfig reducedMotion="user"><StaticRouter location={page.path}><App /></StaticRouter></MotionConfig>);
  const d = page.doc && DOCS[page.doc][page.lang === 'en' ? 'en' : 'fr'], title = d ? d.title : t('l.metaTitle'), desc = d ? d.desc : t('l.metaDesc');
  const org = { '@type': 'Organization', '@id': `${site}/#org`, name: 'NextDrop', url: `${site}/`, logo: `${site}/icon-512.png`, areaServed: { '@type': 'Country', name: 'Morocco' }, slogan: 'Scan it. Request it. Hear it.' };
  const graph: object[] = page.doc ? (page.doc === 'guide' ? [org, { '@type': 'Article', headline: title, description: desc, inLanguage: LANG_TAG[page.lang], author: { '@id': `${site}/#org` }, publisher: { '@id': `${site}/#org` }, mainEntityOfPage: site + page.path }] : []) : [
    org,
    { '@type': 'WebSite', '@id': `${site}/#site`, url: `${site}/`, name: 'NextDrop', publisher: { '@id': `${site}/#org` }, inLanguage: ['fr', 'en', 'ar', 'ar-MA'] },
    { '@type': 'SoftwareApplication', name: 'NextDrop', applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: site + page.path, description: desc, inLanguage: LANG_TAG[page.lang], publisher: { '@id': `${site}/#org` }, offers: DEFAULT_PLANS.map((p) => ({ '@type': 'Offer', name: p.name, price: (p.price / 100).toFixed(2), priceCurrency: 'MAD', url: `${site}${page.path === '/' ? '/' : page.path}#pricing` })) },
    { '@type': 'FAQPage', inLanguage: LANG_TAG[page.lang], mainEntity: Array.from({ length: FAQ_COUNT }, (_, i) => ({ '@type': 'Question', name: t(`l.faq.q${i + 1}`), acceptedAnswer: { '@type': 'Answer', text: t(`l.faq.a${i + 1}`) } })) },
  ];
  return { html, title: `${title} | NextDrop`, desc, lang: LANG_TAG[page.lang], dir: isRtl(page.lang) ? 'rtl' : 'ltr', ld: graph.length ? JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }) : '' };
}
