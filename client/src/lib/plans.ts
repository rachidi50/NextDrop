import { useEffect, useState } from 'react';
import { get } from './api';
export interface Plan { code: string; name: string; price: number; commissionBps: number; recommended?: boolean; sort: number; limits: { eventsPerMonth: number | null } }
/** Used for the first paint and prerendering; live values replace it right after load. */
export const DEFAULT_PLANS: Plan[] = [
  { code: 'starter', name: 'Starter', price: 4900, commissionBps: 1500, sort: 1, limits: { eventsPerMonth: 5 } },
  { code: 'pro', name: 'Pro', price: 9900, commissionBps: 800, recommended: true, sort: 2, limits: { eventsPerMonth: null } },
  { code: 'elite', name: 'Elite', price: 19900, commissionBps: 300, sort: 3, limits: { eventsPerMonth: null } },
];
export const PERKS: Record<string, number> = { starter: 6, pro: 8, elite: 8 };
export function usePlans() {
  const [plans, set] = useState(DEFAULT_PLANS);
  useEffect(() => { get('/plans').then((r) => r.plans?.length && set(r.plans)).catch(() => {}); }, []);
  return plans;
}
/** Net after commission and subscription, in centimes. Plans that cannot host the events are not eligible. */
export function compare(plans: Plan[], tips: number, events: number) {
  const rows = plans.map((p) => { const commission = Math.round((tips * p.commissionBps) / 10_000); return { plan: p, commission, net: tips - commission - p.price, eligible: p.limits.eventsPerMonth == null || events <= p.limits.eventsPerMonth }; });
  const best = rows.filter((r) => r.eligible).sort((a, b) => b.net - a.net || a.plan.price - b.plan.price)[0];
  return { rows, best: best?.plan.code };
}
