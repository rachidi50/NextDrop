import i18n, { LANG_TAG, type Lang } from '@/i18n';

const tag = () => { const l = i18n.language as Lang; return l === 'en' ? 'en-GB' : `${LANG_TAG[l].slice(0, 2)}-MA-u-nu-latn`; };
const TZ = 'Africa/Casablanca';
/** Centimes -> "1 250 DH" */
export function dh(c: number, decimals?: boolean) {
  const v = c / 100, show = decimals ?? !Number.isInteger(v);
  const n = new Intl.NumberFormat(i18n.language === 'en' ? 'en-GB' : 'fr-FR', { minimumFractionDigits: show ? 2 : 0, maximumFractionDigits: show ? 2 : 0 }).format(v).replace(/\s/g, ' ');
  return `⁦${n} DH⁩`; // isolates keep the order right inside Arabic text
}
export const num = (n: number) => new Intl.NumberFormat(i18n.language === 'en' ? 'en-GB' : 'fr-FR').format(n).replace(/\s/g, ' ');
export const pct = (bps: number) => `⁦${num(bps / 100)}%⁩`;
const f = (d: string | number | Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag(), { timeZone: TZ, ...o }).format(new Date(d));
export const date = (d: string | Date) => f(d, { day: 'numeric', month: 'short', year: 'numeric' });
export const dateTime = (d: string | Date) => f(d, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const time = (d: string | Date) => f(d, { hour: '2-digit', minute: '2-digit' });
export const dayLabel = (d: string) => new Intl.DateTimeFormat(tag(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
export const monthLabel = (m: string) => new Intl.DateTimeFormat(tag(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-15T12:00:00Z`));
export function ago(d: string | Date) {
  const s = Math.round((Date.now() - +new Date(d)) / 1000), r = new Intl.RelativeTimeFormat(tag(), { numeric: 'auto', style: 'short' });
  return s < 60 ? r.format(0, 'second') : s < 3600 ? r.format(-Math.floor(s / 60), 'minute') : s < 86400 ? r.format(-Math.floor(s / 3600), 'hour') : r.format(-Math.floor(s / 86400), 'day');
}
export const duration = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
/** Date -> value for <input type="datetime-local"> in Casablanca time. */
export const toLocalInput = (d: string | Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(d)).replace(' ', 'T');

/** Tip size as light: cyan for a small boost, violet for a strong one, pink at the top. */
export function heat(c: number) {
  if (c <= 0) return '#6b6b80';
  if (c < 2000) return '#00e5ff';
  if (c < 5000) return '#4da6fb';
  if (c < 10000) return '#8b5cf6';
  if (c < 20000) return '#d04bc8';
  return '#ff2d95';
}
