import type { Types } from 'mongoose';
import type { Session } from '../config/db.js';
import { Event, getSettings, PromoCode, PromoRedemption, Subscription, SubscriptionPlan, type PlanDoc, type SubscriptionDoc, type TransactionDoc } from '../models/index.js';
import { AppError, badRequest, conflict } from '../utils/errors.js';
import { addMonth, startOfMonth } from '../utils/time.js';
import { unusedCredit } from './commission.js';
import { getSubscriptionProvider } from './payments/index.js';

export interface Entitlement { sub: SubscriptionDoc; plan: PlanDoc; active: boolean; trial: boolean; commissionBps: number; daysLeft: number; endsAt?: Date }

/** Single source of truth for what a DJ may do and which commission applies right now. */
export async function getEntitlement(djId: Types.ObjectId | string, session?: Session): Promise<Entitlement> {
  const sub = (await Subscription.findOne({ djId }).session(session ?? null).orFail()) as SubscriptionDoc;
  const settings = await getSettings();
  const now = Date.now();
  const trial = sub.status === 'trialing';
  const endsAt = (trial ? sub.trialEndsAt : sub.currentPeriodEnd) ?? undefined;
  const active = sub.status !== 'expired' && !!endsAt && endsAt.getTime() > now;
  const plan = (await SubscriptionPlan.findOne({ code: (trial ? settings.trialPlanCode : sub.planCode) as any }).session(session ?? null).orFail()) as PlanDoc;
  return {
    sub, plan, active, trial, endsAt,
    commissionBps: trial ? settings.trialCommissionBps : plan.commissionBps,
    daysLeft: active ? Math.ceil((endsAt!.getTime() - now) / 86_400_000) : 0,
  };
}

export async function requireActive(djId: Types.ObjectId) {
  const e = await getEntitlement(djId);
  if (!e.active) throw new AppError(402, 'SUBSCRIPTION_REQUIRED', 'Choose a plan to create or start events');
  return e;
}
export type Feature = keyof NonNullable<PlanDoc['features']>;
export function assertFeature(e: Entitlement, f: Feature) {
  if (!e.plan.features?.[f]) throw new AppError(403, 'PLAN_UPGRADE', 'Your plan does not include this feature', { feature: f });
}

export async function eventsThisMonth(djId: Types.ObjectId) {
  // Deleted events still count, otherwise the limit could be bypassed.
  return Event.countDocuments({ djId, createdAt: { $gte: startOfMonth() } });
}
export async function assertEventQuota(e: Entitlement, djId: Types.ObjectId) {
  const max = e.plan.limits?.eventsPerMonth;
  if (max != null && (await eventsThisMonth(djId)) >= max) throw new AppError(403, 'EVENT_LIMIT', `Your plan allows ${max} events per month`, { max });
}

export interface Quote { plan: PlanDoc; action: 'subscribe' | 'renew' | 'upgrade' | 'downgrade'; listPrice: number; discount: number; credit: number; total: number; promoCode?: string }

export async function quote(djId: Types.ObjectId, planCode: string, promo?: string): Promise<Quote> {
  const plan = (await SubscriptionPlan.findOne({ code: planCode as any })) as PlanDoc | null;
  if (!plan) throw badRequest('VALIDATION', 'Unknown plan');
  const e = await getEntitlement(djId);
  const paid = e.active && !e.trial;
  let action: Quote['action'] = 'subscribe', credit = 0;
  if (paid) {
    const current = e.plan;
    action = current.code === plan.code ? 'renew' : plan.sort > current.sort ? 'upgrade' : 'downgrade';
    // Money that was only simulated must not pay for part of a real plan.
    if (action === 'upgrade' && (!e.sub.simulated || getSubscriptionProvider().simulated)) credit = unusedCredit(e.sub.pricePaid, e.sub.currentPeriodStart!, e.sub.currentPeriodEnd!, new Date());
  }
  let discount = 0;
  if (promo && action !== 'downgrade') {
    const p = await PromoCode.findOne({ code: promo.toUpperCase(), active: true });
    if (!p || (p.expiresAt && p.expiresAt < new Date()) || (p.maxUses != null && p.uses >= p.maxUses) || (p.plans.length && !p.plans.includes(plan.code!)))
      throw badRequest('PROMO_INVALID', 'This promo code is not valid for this plan');
    if (await PromoRedemption.exists({ code: p.code, djId })) throw badRequest('PROMO_USED', 'You have already used this promo code');
    discount = p.type === 'percent' ? Math.round((plan.price * Math.min(p.value, 100)) / 100) : Math.min(p.value, plan.price);
  }
  return { plan, action, listPrice: plan.price, discount, credit: Math.min(credit, plan.price - discount), total: Math.max(0, plan.price - discount - credit), promoCode: discount ? promo!.toUpperCase() : undefined };
}

/** Applies a paid (or fully discounted) plan. Renewals extend the current period; upgrades start a new one. */
export async function activatePlan(djId: Types.ObjectId, planCode: string, listPaid: number, simulated: boolean, s: Session, promoCode?: string | null) {
  const sub = await Subscription.findOne({ djId }).session(s).orFail();
  const now = new Date();
  const renewing = sub.status === 'active' && sub.planCode === planCode && sub.currentPeriodEnd! > now && (simulated || !sub.simulated);
  const base = renewing ? sub.currentPeriodEnd! : now;
  sub.set({
    planCode, status: 'active', pricePaid: listPaid, simulated, currentPeriodStart: renewing ? sub.currentPeriodStart : now, currentPeriodEnd: addMonth(base),
    cancelAtPeriodEnd: false, canceledAt: undefined, nextPlanCode: undefined, remindersSent: [],
  });
  await sub.save({ session: s });
  // Read inside the transaction: two payments with the same code conflict, and the retry sees the first one.
  if (promoCode && (await PromoRedemption.exists({ code: promoCode, djId }).session(s))) {
    if (listPaid === 0) throw conflict('PROMO_USED', 'You have already used this promo code');
    return; // this payment was quoted with the discount and is already made: keep it, count the code once
  }
  if (promoCode) {
    await PromoRedemption.create([{ code: promoCode, djId }], { session: s });
    const ok = await PromoCode.updateOne({ code: promoCode, $or: [{ maxUses: null }, { $expr: { $lt: ['$uses', '$maxUses'] } }] }, { $inc: { uses: 1 } }, { session: s });
    if (!ok.modifiedCount && listPaid === 0) throw conflict('PROMO_INVALID', 'This promo code has been used up');
  }
}
export const applySubscriptionPayment = (tx: TransactionDoc, s: Session) =>
  activatePlan(tx.djId, tx.meta!.planCode!, tx.amount + (tx.meta?.credit ?? 0), tx.simulated, s, tx.meta?.promoCode);
