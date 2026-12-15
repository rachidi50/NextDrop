import type { Request, Response } from 'express';
import { z } from 'zod';
import { parse, zId, zPage } from '../middleware/index.js';
import { AuditLog, DJ, Event, getSettings, Payout, PlatformSettings, PromoCode, Refund, Subscription, SubscriptionPlan, Transaction, type TransactionDoc } from '../models/index.js';
import { adminOverview } from '../services/analytics.js';
import { audit, notify } from '../services/audit.js';
import { reconcile } from '../services/ledger.js';
import { movePayout } from '../services/payouts.js';
import { toCsv, toPdf, type Report } from '../services/reports.js';
import { refundTransaction, retryRefund } from '../services/transactions.js';
import { PLAN_CODES } from '../utils/constants.js';
import { conflict, notFound } from '../utils/errors.js';
import { days, TZ } from '../utils/time.js';
import { readRange } from './dj.js';

const rx = (q: string) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
const paged = (items: unknown[], total: number, p: { page: number; limit: number }) => ({ items, total, page: p.page, pages: Math.ceil(total / p.limit) });

export const overview = async (req: Request, res: Response) => res.json(await adminOverview(readRange(req.query)));
export const ledgerCheck = async (_req: Request, res: Response) => res.json(await reconcile());

export async function listDjs(req: Request, res: Response) {
  const p = parse(zPage.extend({ q: z.string().max(60).optional(), status: z.enum(['active', 'suspended']).optional(), sub: z.enum(['trialing', 'active', 'expired']).optional() }), req.query);
  const match: any = { status: p.status ?? { $ne: 'deleted' } };
  const [r] = await DJ.aggregate([
    { $match: match },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'u', pipeline: [{ $project: { email: 1, lastLoginAt: 1, emailVerifiedAt: 1 } }] } },
    { $lookup: { from: 'subscriptions', localField: '_id', foreignField: 'djId', as: 's' } },
    { $set: { user: { $first: '$u' }, sub: { $first: '$s' } } },
    { $match: { ...(p.q ? { $or: [{ stageName: rx(p.q) }, { 'user.email': rx(p.q) }, { city: rx(p.q) }] } : {}), ...(p.sub ? { 'sub.status': p.sub } : {}) } },
    { $sort: { createdAt: -1 } },
    { $facet: { items: [{ $skip: (p.page - 1) * p.limit }, { $limit: p.limit }, { $project: { stageName: 1, city: 1, status: 1, balance: 1, createdAt: 1, isDemo: 1, avatarUrl: 1, email: '$user.email', lastLoginAt: '$user.lastLoginAt', sub: { planCode: 1, status: 1, trialEndsAt: 1, currentPeriodEnd: 1 } } }], total: [{ $count: 'n' }] } },
  ]);
  res.json(paged(r.items, r.total[0]?.n ?? 0, p));
}
export async function setDjStatus(req: Request, res: Response) {
  const b = parse(z.object({ status: z.enum(['active', 'suspended']), reason: z.string().trim().max(200).optional() }), req.body);
  const dj = await DJ.findOneAndUpdate({ _id: parse(zId, req.params.id), status: { $ne: 'deleted' } }, { status: b.status, suspendedReason: b.status === 'suspended' ? b.reason : undefined });
  if (!dj) throw notFound('DJ');
  await audit(req, b.status === 'suspended' ? 'dj.suspended' : 'dj.reactivated', { type: 'dj', id: dj._id }, { stageName: dj.stageName, reason: b.reason });
  res.json({ ok: true });
}
export async function extendTrial(req: Request, res: Response) {
  const b = parse(z.object({ days: z.number().int().min(1).max(180) }), req.body);
  const sub = await Subscription.findOne({ djId: parse(zId, req.params.id) });
  if (!sub) throw notFound('DJ');
  if (sub.status === 'active') throw conflict('BAD_TRANSITION', 'This DJ has a paid subscription');
  const base = Math.max(Date.now(), +(sub.trialEndsAt ?? 0));
  sub.set({ status: 'trialing', trialEndsAt: new Date(base + days(b.days)), remindersSent: [] });
  await sub.save();
  await notify(sub.djId, 'trial_extended', { days: b.days });
  await audit(req, 'trial.extended', { type: 'dj', id: sub.djId }, b);
  res.json({ ok: true });
}

export const plans = async (_req: Request, res: Response) => res.json({ plans: await SubscriptionPlan.find().sort({ sort: 1 }).lean() });
export async function updatePlan(req: Request, res: Response) {
  const b = parse(z.object({ name: z.string().trim().min(2).max(40), price: z.number().int().min(0).max(10_000_00), commissionBps: z.number().int().min(0).max(5000), eventsPerMonth: z.number().int().min(1).max(1000).nullable(), teamMembers: z.number().int().min(0).max(50), features: z.record(z.string(), z.boolean()) }).partial(), req.body);
  const code = parse(z.enum(PLAN_CODES), req.params.code);
  const plan = await SubscriptionPlan.findOne({ code }).orFail();
  const before = { price: plan.price, commissionBps: plan.commissionBps };
  if (b.name) plan.name = b.name;
  if (b.price !== undefined) plan.price = b.price;
  if (b.commissionBps !== undefined) plan.commissionBps = b.commissionBps;
  if (b.eventsPerMonth !== undefined) plan.limits!.eventsPerMonth = b.eventsPerMonth as any;
  if (b.teamMembers !== undefined) plan.limits!.teamMembers = b.teamMembers;
  if (b.features) for (const k of Object.keys((plan.features as any).toObject())) if (k in b.features) plan.set(`features.${k}`, b.features[k]);
  await plan.save();
  await audit(req, 'plan.updated', { type: 'plan', id: code }, { before, after: b });
  if (before.commissionBps !== plan.commissionBps)
    for (const s of await Subscription.find({ planCode: code, status: 'active' }, { djId: 1 })) await notify(s.djId, 'commission_changed', { from: before.commissionBps, to: plan.commissionBps });
  res.json(plan);
}
export const settings = async (_req: Request, res: Response) => res.json(await getSettings());
export async function updateSettings(req: Request, res: Response) {
  const int = (min: number, max: number) => z.number().int().min(min).max(max);
  const b = parse(z.object({ trialDays: int(0, 365), trialCommissionBps: int(0, 5000), trialsPerIp: int(1, 1000), minWithdrawal: int(100, 10_000_000), payoutHoldHours: int(0, 720), minTip: int(100, 100_000), maxTip: int(1000, 10_000_000), processingFeeBps: int(0, 1000), processingFeeFixed: int(0, 5000), signupsOpen: z.boolean() }).partial(), req.body);
  await getSettings();
  const s = await PlatformSettings.findByIdAndUpdate('platform', b, { returnDocument: 'after', runValidators: true });
  await audit(req, 'settings.updated', { type: 'settings', id: 'platform' }, b);
  res.json(s);
}

const txFilter = zPage.extend({ status: z.enum(['pending', 'paid', 'failed', 'expired', 'refunded']).optional(), kind: z.enum(['tip', 'subscription']).optional(), q: z.string().max(60).optional() });
export async function transactions(req: Request, res: Response) {
  const p = parse(txFilter, req.query), f: any = {};
  if (p.status) f.status = p.status;
  if (p.kind) f.kind = p.kind;
  if (p.q) f.$or = [{ publicId: rx(p.q) }, { djId: { $in: await DJ.distinct('_id', { stageName: rx(p.q) }) } }];
  const [items, total] = await Promise.all([Transaction.find(f).sort({ createdAt: -1 }).skip((p.page - 1) * p.limit).limit(p.limit).populate('djId', 'stageName').populate('eventId', 'name').select('-idempotencyKey').lean(), Transaction.countDocuments(f)]);
  res.json(paged(items, total, p));
}
export async function refund(req: Request, res: Response) {
  const b = parse(z.object({ reason: z.string().trim().min(3).max(200) }), req.body);
  const t = (await Transaction.findById(parse(zId, req.params.id))) as TransactionDoc | null;
  if (!t) throw notFound('Transaction');
  const r = await refundTransaction(t, b.reason, req.user!.email);
  if (!r) throw conflict('BAD_TRANSITION', 'Only paid transactions can be refunded');
  await audit(req, 'transaction.refunded', { type: 'transaction', id: t.publicId }, { amount: t.amount, reason: b.reason });
  res.json(r);
}
export async function refunds(req: Request, res: Response) {
  const p = parse(zPage, req.query);
  const [items, total] = await Promise.all([Refund.find().sort({ createdAt: -1 }).skip((p.page - 1) * p.limit).limit(p.limit).populate('transactionId', 'publicId').lean(), Refund.countDocuments()]);
  res.json(paged(items, total, p));
}
export const refundRetry = async (req: Request, res: Response) => res.json(await retryRefund(parse(zId, req.params.id)));

export async function payouts(req: Request, res: Response) {
  const p = parse(zPage.extend({ status: z.enum(['pending', 'processing', 'completed', 'failed', 'rejected']).optional() }), req.query), f = p.status ? { status: p.status } : {};
  const [items, total] = await Promise.all([Payout.find(f).sort({ createdAt: -1 }).skip((p.page - 1) * p.limit).limit(p.limit).populate('djId', 'stageName').lean(), Payout.countDocuments(f)]);
  res.json(paged(items, total, p));
}
export async function payoutStatus(req: Request, res: Response) {
  const b = parse(z.object({ status: z.enum(['processing', 'completed', 'failed', 'rejected']), note: z.string().trim().max(200).optional() }), req.body);
  const p = await movePayout(parse(zId, req.params.id), b.status, req.user!.email, b.note);
  await audit(req, `withdrawal.${b.status}`, { type: 'payout', id: p.publicId }, { amount: p.amount, note: b.note });
  res.json(p);
}

export const promos = async (_req: Request, res: Response) => res.json({ items: await PromoCode.find().sort({ createdAt: -1 }).lean() });
export async function createPromo(req: Request, res: Response) {
  const b = parse(z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/, 'Use 3 to 24 letters or digits'), type: z.enum(['percent', 'fixed']), value: z.number().int().min(1), plans: z.array(z.enum(PLAN_CODES)).default([]), maxUses: z.number().int().min(1).nullish(), expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish() }).refine((v) => v.type !== 'percent' || v.value <= 100, 'A percentage cannot exceed 100'), req.body);
  if (await PromoCode.exists({ code: b.code })) throw conflict('PROMO_EXISTS', 'This code already exists');
  const promo = await PromoCode.create({ ...b, maxUses: b.maxUses ?? null, expiresAt: b.expiresAt ? new Date(`${b.expiresAt}T23:59:59Z`) : undefined });
  await audit(req, 'promo.created', { type: 'promo', id: b.code }, b);
  res.status(201).json(promo);
}
export async function togglePromo(req: Request, res: Response) {
  const { active } = parse(z.object({ active: z.boolean() }), req.body);
  const promo = await PromoCode.findByIdAndUpdate(parse(zId, req.params.id), { active }, { returnDocument: 'after' });
  if (!promo) throw notFound('Promo code');
  await audit(req, active ? 'promo.enabled' : 'promo.disabled', { type: 'promo', id: promo.code });
  res.json(promo);
}
export async function logs(req: Request, res: Response) {
  const p = parse(zPage.extend({ q: z.string().max(60).optional() }), req.query), f = p.q ? { $or: [{ action: rx(p.q) }, { actorLabel: rx(p.q) }, { targetId: rx(p.q) }] } : {};
  const [items, total] = await Promise.all([AuditLog.find(f).sort({ createdAt: -1 }).skip((p.page - 1) * p.limit).limit(p.limit).lean(), AuditLog.countDocuments(f)]);
  res.json(paged(items, total, p));
}
export async function events(_req: Request, res: Response) {
  res.json({ items: await Event.find({ status: 'live' }).populate('djId', 'stageName').sort({ startedAt: -1 }).limit(100).lean() });
}
export async function exportReport(req: Request, res: Response) {
  const r = readRange({ range: 'year', ...req.query });
  const rows = await Transaction.find({ status: { $in: ['paid', 'refunded'] }, paidAt: { $gte: r.from, $lte: r.to } }).sort({ paidAt: -1 }).limit(20_000).populate('djId', 'stageName').lean();
  const dh = (c = 0) => (c / 100).toFixed(2), fmt = (d: Date) => new Intl.DateTimeFormat('fr-MA', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(d);
  const paid = rows.filter((t) => t.status === 'paid');
  const tips = paid.filter((t) => t.kind === 'tip'), subs = paid.filter((t) => t.kind === 'subscription');
  const sum = (a: typeof rows, k: 'amount' | 'commission') => a.reduce((n, t) => n + (t[k] ?? 0), 0);
  const report: Report = {
    title: 'Rapport de la plateforme', subtitle: `${fmt(r.from)} - ${fmt(r.to)} (${TZ}). Montants en DH.`, simulated: rows.some((t) => t.simulated),
    columns: [{ label: 'Transaction', width: 92 }, { label: 'Date', width: 82 }, { label: 'Type', width: 60 }, { label: 'DJ', width: 95 }, { label: 'Ville', width: 62 }, { label: 'Montant', width: 50, align: 'right' }, { label: 'Commission', width: 54, align: 'right' }, { label: 'Statut', width: 20 }],
    rows: rows.map((t: any) => [t.publicId, fmt(t.paidAt), t.kind, t.djId?.stageName ?? '', t.city ?? '', dh(t.amount), dh(t.commission), t.status]),
    totals: [['Volume de pourboires', `${dh(sum(tips, 'amount'))} DH`], ['Commissions', `${dh(sum(tips, 'commission'))} DH`], ['Abonnements', `${dh(sum(subs, 'amount'))} DH`], ['Revenu plateforme', `${dh(sum(tips, 'commission') + sum(subs, 'amount'))} DH`]],
  };
  await audit(req, 'report.exported', undefined, { format: req.params.format });
  if (req.params.format === 'pdf') res.attachment('nextdrop-platform.pdf').type('pdf').send(await toPdf(report));
  else res.attachment('nextdrop-platform.csv').type('text/csv').send(toCsv(report));
}
