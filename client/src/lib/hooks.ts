import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { errText, get } from './api';
import { useApp } from './store';

/** Loads JSON and keeps the last result on screen while refreshing. */
export function useLoad<T = any>(path: string | null) {
  const [s, set] = useState<{ data: T | null; error: string | null; loading: boolean; path: string | null }>({ data: null, error: null, loading: !!path, path });
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) return;
    const id = ++seq.current;
    set((p) => ({ ...p, loading: true }));
    try { const data = await get<T>(path); if (id === seq.current) set({ data, error: null, loading: false, path }); }
    catch (e) { if (id === seq.current) set((p) => ({ ...p, error: errText(e), loading: false })); }
  }, [path]);
  useEffect(() => { void reload(); return () => { seq.current++; }; }, [reload]);
  return { ...s, reload, setData: (data: T) => set((p) => ({ ...p, data })) };
}
/** Runs an action once at a time and reports failures as a toast. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useApp((s) => s.toast);
  const run = useCallback(async (fn: () => Promise<unknown>, opts: { key?: string; ok?: string } = {}) => {
    setBusy(opts.key ?? '1');
    try { await fn(); if (opts.ok) toast(opts.ok); return true; } catch (e) { toast(errText(e), 'bad'); return false; } finally { setBusy(null); }
  }, [toast]);
  return { busy, run };
}
export function useMedia(q: string, server = false) {
  return useSyncExternalStore((cb) => { const m = matchMedia(q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); }, () => matchMedia(q).matches, () => server);
}
export const useReducedMotion = () => useMedia('(prefers-reduced-motion: reduce)');
export function useTitle(t: string, index = false) {
  useEffect(() => {
    document.title = t && t !== "NextDrop" ? `${t} | NextDrop` : 'NextDrop';
    let m = document.querySelector<HTMLMetaElement>('meta[name=robots]');
    if (!m) { m = document.createElement('meta'); m.name = 'robots'; document.head.append(m); }
    m.content = index ? 'index, follow, max-image-preview:large' : 'noindex, nofollow';
  }, [t, index]);
}
export function useInView<T extends Element>(margin = '0px', once = false) {
  const ref = useRef<T>(null), [inView, set] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const o = new IntersectionObserver(([e]) => { set(e.isIntersecting); if (once && e.isIntersecting) o.disconnect(); }, { rootMargin: margin });
    o.observe(ref.current);
    return () => o.disconnect();
  }, [margin, once]);
  return [ref, inView] as const;
}
