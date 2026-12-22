/** Everything that makes the website behave like an installed app. */
import { create } from 'zustand';

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** The browser's own install offer. It can arrive before React starts, so it is kept here. */
export const useInstall = create<{ offer: InstallEvent | null; installed: boolean }>(() => ({ offer: null, installed: false }));
export function startApp() {
  useInstall.setState({ installed: isInstalled() });
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useInstall.setState({ offer: e as InstallEvent }); });
  addEventListener('appinstalled', () => useInstall.setState({ offer: null, installed: true }));
  if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

/** Accepts an event link or a bare event code. Only the code is used, so a foreign link can never lead out of the app. */
export function eventCode(text: string): string | null {
  const s = text.trim(), m = s.match(/\/event\/([\w-]{3,64})(?:[/?#]|$)/) ?? s.match(/^([\w-]{3,64})$/);
  return m ? m[1] : null;
}

export interface Visit { slug: string; name: string; dj: string; at: number }
const KEY = 'nd-visits';
/** Events this phone opened. Stored on the phone only. */
export function visits(): Visit[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => eventCode(String(x?.slug)) && x.name) : []; } catch { return []; }
}
export function remember(v: Omit<Visit, 'at'>) {
  try { localStorage.setItem(KEY, JSON.stringify([{ ...v, at: Date.now() }, ...visits().filter((x) => x.slug !== v.slug)].slice(0, 5))); } catch { /* private mode */ }
}
export function forgetVisits() { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }
