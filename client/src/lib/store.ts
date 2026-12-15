import { create } from 'zustand';
import { get, post } from './api';
import { setLang, type Lang } from '@/i18n';

export interface Me {
  user: { id: string; email: string; role: 'dj' | 'team' | 'admin'; name?: string; locale: Lang; emailVerified: boolean };
  dj?: { id: string; stageName: string; city: string; bio: string; genres: string[]; avatarUrl?: string; logoUrl?: string; socials: Record<string, string>; accent: string; status: string; isDemo: boolean; defaults: any; blacklist: { songs: { key: string; label: string }[]; artists: string[] } };
  plan?: { code: string; name: string; trial: boolean; active: boolean; daysLeft: number; endsAt?: string; commissionBps: number; features: Record<string, boolean>; limits: { eventsPerMonth: number | null; teamMembers: number; historyDays: number | null }; cancelAtPeriodEnd: boolean; nextPlanCode?: string; status: string };
}
export interface Config { demo: boolean; simulatedPayments: boolean; appUrl: string; demoEvent: string | null; demoQr: string | null }
interface Toast { id: number; text: string; tone: 'ok' | 'bad' | 'tip'; }

interface State {
  me: Me | null | undefined; // undefined = not checked yet
  config: Config | null;
  toasts: Toast[];
  loadMe(): Promise<Me | null>;
  setMe(me: Me | null): void;
  loadConfig(): Promise<void>;
  logout(): Promise<void>;
  toast(text: string, tone?: Toast['tone']): void;
}
let n = 0;
export const useApp = create<State>((set, getState) => ({
  me: undefined, config: null, toasts: [],
  async loadMe() {
    try { const me = await get<Me | null>('/auth/session'); set({ me }); return me; } catch (e: any) {
      if (e.status === 401 || e.status === 403 || getState().me === undefined) set({ me: null });
      return null;
    }
  },
  setMe: (me) => set({ me }),
  async loadConfig() { if (!getState().config) try { set({ config: await get<Config>('/config') }); } catch { /* optional */ } },
  async logout() { await post('/auth/logout').catch(() => {}); set({ me: null }); },
  toast(text, tone = 'ok') {
    const id = ++n;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'bad' ? 6000 : 4000);
  },
}));
export async function chooseLang(l: Lang) {
  await setLang(l);
  if (useApp.getState().me) void post('/auth/locale', { locale: l }).catch(() => {});
}
