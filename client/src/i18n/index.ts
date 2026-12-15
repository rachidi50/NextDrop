import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { common } from './common';

export const LANGS = ['fr', 'en', 'ar', 'ary'] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_NAMES: Record<Lang, string> = { fr: 'Français', en: 'English', ar: 'العربية', ary: 'الدارجة' };
/** BCP 47 tag for <html lang> and Intl. */
export const LANG_TAG: Record<Lang, string> = { fr: 'fr', en: 'en', ar: 'ar', ary: 'ar-MA' };
export const isRtl = (l: string) => l === 'ar' || l === 'ary';
/** Each entry: [French, English, Arabic, Moroccan Darija] */
export type Strings = Record<string, readonly [string, string, string, string]>;

export function addStrings(s: Strings, to = i18n) {
  LANGS.forEach((l, i) => to.addResourceBundle(l, 'translation', Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v[i]])), true, true));
}

const KEY = 'nd-lang';
export const PUBLIC_PREFIX: Record<Lang, string> = { fr: '/', en: '/en', ar: '/ar', ary: '/darija' };
export function langFromPath(path: string): Lang | null {
  const p = path.split('/')[1];
  return p === 'en' ? 'en' : p === 'ar' ? 'ar' : p === 'darija' ? 'ary' : null;
}
function initial(): Lang {
  if (typeof window === 'undefined') return 'fr';
  const fromPath = langFromPath(location.pathname);
  if (fromPath) return fromPath;
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* private mode */ }
  // The root page is the French page: keep it French unless the visitor chose otherwise.
  return LANGS.includes(saved as Lang) ? (saved as Lang) : 'fr';
}
export function applyLang(l: Lang) {
  document.documentElement.lang = LANG_TAG[l];
  document.documentElement.dir = isRtl(l) ? 'rtl' : 'ltr';
  try { localStorage.setItem(KEY, l); } catch { /* private mode */ }
}
export async function setLang(l: Lang) { await i18n.changeLanguage(l); applyLang(l); }

void i18n.use(initReactI18next).init({
  lng: initial(), fallbackLng: { ary: ['ar', 'fr'], default: ['fr'] }, supportedLngs: [...LANGS], keySeparator: false, nsSeparator: false, initAsync: false,
  resources: {}, interpolation: { escapeValue: false }, react: { useSuspense: false },
});
addStrings(common);
if (typeof window !== 'undefined') applyLang(i18n.language as Lang);
export default i18n;
