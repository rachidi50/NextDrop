import type { Request, Response } from 'express';
import { z } from 'zod';
import { parse, zId, zPage } from '../middleware/index.js';
import { DJ, Event, getSettings, GuestSession, Notification, Payout, SongRequest, Subscription, SubscriptionPlan, Transaction, User, type EventDoc, type RequestDoc } from '../models/index.js';
import { activeGuests, dropConnections, publishQueue } from '../realtime/socket.js';
import { dailySeries, djAnalytics, djOverview, totals, type Range } from '../services/analytics.js';
import { audit } from '../services/audit.js';
import { sendMail } from '../services/mailer.js';
import { bankName, isValidRib, requestPayout, sampleRib } from '../services/payouts.js';
import { getProvider, getSubscriptionProvider } from '../services/payments/index.js';
import { assertScannable, eventUrl, qrPng, qrSvg, STANDARD, type QrStyle } from '../services/qr.js';
import { songKey } from '../services/queue.js';
import { toCsv, toPdf, type Report } from '../services/reports.js';
import { pin, setStatus } from '../services/requests.js';
import { dropImages, saveImage, type ImageKind } from '../services/storage.js';
import { assertEventQuota, assertFeature, eventsThisMonth, getEntitlement, quote, requireActive, type Entitlement } from '../services/subscriptions.js';
import { endEvent, refundRequestTips, startSubscription } from '../services/transactions.js';
import { djState, withoutMoney } from '../services/views.js';
import { CITIES, LOCALES, PLAN_CODES, REFUND_POLICIES, REQUEST_STATUSES } from '../utils/constants.js';
import { encrypt, randomToken, sha256, shortId } from '../utils/crypto.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { days, startOfDay, startOfMonth, TZ, zonedToUtc } from '../utils/time.js';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function readRange(q: unknown): Range {
  const b = parse(z.object({ range: z.enum(['today', '7d', '30d', '90d', 'month', 'year', 'custom']).default('30d'), from: dateOnly.optional(), to: dateOnly.optional() }), q);
  const now = new Date();
  if (b.range === 'custom' && b.from && b.to) {
    const from = zonedToUtc(`${b.from}T00:00`), to = new Date(+zonedToUtc(`${b.to}T00:00`) + days(1) - 1);
    if (to < from || +to - +from > days(400)) throw badRequest('VALIDATION', 'Choose a range of up to 400 days');
    return { from, to };
  }
  const n = { today: 0, '7d': 6, '30d': 29, '90d': 89, year: 364 }[b.range as string];
  return { from: b.range === 'month' ? startOfMonth() : startOfDay(new Date(+now - days(n ?? 29))), to: now };
}
/** Starter shows recent history only; balances are never hidden. */
function clampHistory(e: Entitlement, r: Range): Range {
  const max = e.plan.limits?.historyDays;
  return max ? { from: new Date(Math.max(+r.from, +startOfDay(new Date(Date.now() - days(max - 1))))), to: r.to } : r;
}
export async function ownEvent(req: Request): Promise<EventDoc> {
  const e = await Event.findOne({ _id: parse(zId, req.params.id), djId: req.dj!._id, deletedAt: null });
  if (!e) throw notFound('Event');
  return e as EventDoc;
}

/* ---------- overview & analytics ---------- */
export async function overview(req: Request, res: Response) {
  const e = await getEntitlement(req.dj!._id);
  const d = await djOverview(req.dj!._id, clampHistory(e, readRange(req.query)));
  const live = await Event.findOne({ djId: req.dj!._id, status: 'live' }, { _id: 1 });
  res.json({ ...d, activeGuests: live ? activeGuests(String(live._id)) : 0 });
}
export async function analytics(req: Request, res: Response) {
  const e = await getEntitlement(req.dj!._id);
  assertFeature(e, 'advancedAnalytics');
  res.json(await djAnalytics(req.dj!._id, readRange(req.query), !!e.plan.features!.insights));
}
export async function notifications(req: Request, res: Response) {
  const items = await Notification.find({ djId: req.dj!._id }).sort({ createdAt: -1 }).limit(30).lean();
  res.json({ items: items.map((n: any) => ({ id: n._id, type: n.type, data: n.data, createdAt: n.createdAt, read: !!n.readAt })), unread: items.filter((n) => !n.readAt).length });
}
export async function readNotifications(req: Request, res: Response) {
  await Notification.updateMany({ djId: req.dj!._id, readAt: null }, { readAt: new Date() });
  res.json({ ok: true });
}

/* ---------- events ---------- */
const local = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
const eventBody = z.object({ name: z.string().trim().min(2).max(80), venue: z.string().trim().min(2).max(80), city: z.enum(CITIES), startsAt: local, endsAt: local.optional().or(z.literal('')) });
const dates = (b: { startsAt?: string; endsAt?: string }) => {
  const startsAt = b.startsAt ? zonedToUtc(b.startsAt) : undefined, endsAt = b.endsAt ? zonedToUtc(b.endsAt) : undefined;
  if (startsAt && endsAt && endsAt <= startsAt) throw badRequest('BAD_DATES', 'The end must be after the start');
  return { startsAt, endsAt };
};
const withUrl = (req: Request, e: any) => {
  const o = e.toObject?.() ?? e;
  return { ...o, stats: req.user!.role === 'team' ? withoutMoney(o.stats) : o.stats, id: String(e._id), url: eventUrl(e.slug) };
};

export async function listEvents(req: Request, res: Response) {
  const [items, ent, used] = await Promise.all([Event.find({ djId: req.dj!._id, deletedAt: null }).sort({ startsAt: -1 }).limit(200), getEntitlement(req.dj!._id), eventsThisMonth(req.dj!._id)]);
  res.json({ items: items.map((e) => withUrl(req, e)), quota: { used, max: ent.plan.limits?.eventsPerMonth ?? null } });
}
export const getEvent = async (req: Request, res: Response) => res.json(withUrl(req, await ownEvent(req)));

async function insertEvent(req: Request, data: Record<string, unknown>) {
  const ent = await requireActive(req.dj!._id);
  await assertEventQuota(ent, req.dj!._id);
  const e = await Event.create({ settings: (req.dj!.defaults as any)?.toObject?.(), ...data, djId: req.dj!._id, slug: shortId(10) });
  await audit(req, 'event.created', { type: 'event', id: e._id });
  return e;
}
export async function createEvent(req: Request, res: Response) {
  const b = parse(eventBody, req.body);
  res.status(201).json(withUrl(req, await insertEvent(req, { ...b, ...dates(b) })));
}
export async function duplicateEvent(req: Request, res: Response) {
  const e = await ownEvent(req);
  const b = parse(z.object({ startsAt: local.optional() }), req.body ?? {});
  const o = e.toObject() as any;
  res.status(201).json(withUrl(req, await insertEvent(req, { name: e.name, venue: e.venue, city: e.city, coverUrl: e.coverUrl, settings: { ...o.settings, requestsPaused: false }, qrStyle: o.qrStyle, theme: o.theme, startsAt: b.startsAt ? zonedToUtc(b.startsAt) : new Date(Math.max(+e.startsAt + days(7), Date.now() + days(1))) })));
}
export async function updateEvent(req: Request, res: Response) {
  const e = await ownEvent(req);
  if (e.status === 'ended') throw conflict('EVENT_ENDED', 'This event has ended');
  const b = parse(eventBody.partial(), req.body);
  const d = dates(b);
  e.set({ ...b, startsAt: d.startsAt ?? e.startsAt, endsAt: b.endsAt === '' ? undefined : d.endsAt ?? e.endsAt });
  await e.save();
  res.json(withUrl(req, e));
}
export async function removeEvent(req: Request, res: Response) {
  const e = await ownEvent(req);
  if (e.status === 'live') throw conflict('EVENT_LIVE', 'End your live event first');
  if (e.stats!.tips > 0) throw conflict('EVENT_HAS_TIPS', 'Events with tips are kept for your records');
  e.deletedAt = new Date();
  await e.save();
  await audit(req, 'event.deleted', { type: 'event', id: e._id });
  res.json({ ok: true });
}
export async function startEvent(req: Request, res: Response) {
  const e = await ownEvent(req);
  if (!req.user!.emailVerifiedAt) throw forbidden('EMAIL_UNVERIFIED', 'Confirm your email before starting an event');
  await requireActive(req.dj!._id);
  if (e.status !== 'scheduled') throw conflict('BAD_TRANSITION', 'This event cannot be started');
  try {
    e.set({ status: 'live', startedAt: new Date() });
    await e.save();
  } catch (err: any) {
    if (err.code === 11000) throw conflict('ALREADY_LIVE', 'End your current live event first');
    throw err;
  }
  await audit(req, 'event.started', { type: 'event', id: e._id });
  publishQueue(String(e._id));
  res.json(withUrl(req, e));
}
export async function finishEvent(req: Request, res: Response) {
  const e = await ownEvent(req);
  const out = await endEvent(e, req.user!.email);
  await audit(req, 'event.ended', { type: 'event', id: e._id }, out);
  res.json({ ...withUrl(req, await ownEvent(req)), ...out });
}
export async function uploadImage(req: Request, res: Response) {
  const kind = parse(z.enum(['avatar', 'logo', 'cover']), req.params.kind) as ImageKind;
  if (!req.file) throw badRequest('BAD_IMAGE', 'Choose an image');
  if (kind !== 'cover' && req.user!.role !== 'dj') throw forbidden('OWNER_ONLY', 'Only the account owner can do this');
  const ent = await getEntitlement(req.dj!._id);
  if (kind === 'logo') assertFeature(ent, 'branding');
  if (kind === 'cover') {
    assertFeature(ent, 'covers');
    const id = parse(zId, req.query.eventId);
    const mine = { _id: id, djId: req.dj!._id, deletedAt: null };
    if (!(await Event.exists(mine))) throw notFound('Event');
    const url = await saveImage(req.file.buffer, kind);
    const before = await Event.findOneAndUpdate(mine, { coverUrl: url });
    await dropImages(before?.coverUrl);
    return void res.json({ url });
  }
  const url = await saveImage(req.file.buffer, kind);
  const field = kind === 'avatar' ? 'avatarUrl' : 'logoUrl';
  const before = await DJ.findOneAndUpdate({ _id: req.dj!._id }, { [field]: url });
  await dropImages(before?.[field]);
  res.json({ url });
}

/* ---------- QR studio ---------- */
const qrBody = z.object({ fg: hex, bg: hex, shape: z.enum(['square', 'rounded', 'dots']), logo: z.boolean(), eye: hex.nullish() });
/** Pro: colors. Elite: shapes, marker color and center mark. */
function allowedStyle(e: Entitlement, s: QrStyle): QrStyle {
  const f = e.plan.features!;
  if (!f.customQr) return STANDARD;
  return f.premiumQr ? s : { ...s, shape: 'square', logo: false, eye: null };
}
export async function saveQr(req: Request, res: Response) {
  const e = await ownEvent(req), ent = await getEntitlement(req.dj!._id);
  assertFeature(ent, 'customQr');
  const b = parse(qrBody, req.body);
  if (b.shape !== 'square' || b.logo || b.eye) assertFeature(ent, 'premiumQr');
  assertScannable(b);
  e.set({ qrStyle: b });
  await e.save();
  res.json({ ok: true });
}
export async function previewQr(req: Request, res: Response) {
  const e = await ownEvent(req);
  const b = parse(qrBody, { fg: req.query.fg, bg: req.query.bg, shape: req.query.shape, logo: req.query.logo === 'true', eye: req.query.eye || null });
  assertScannable(b);
  res.type('image/svg+xml').send(qrSvg(eventUrl(e.slug), b));
}
export async function downloadQr(req: Request, res: Response) {
  const e = await ownEvent(req), ent = await getEntitlement(req.dj!._id);
  const svg = qrSvg(eventUrl(e.slug), allowedStyle(ent, e.qrStyle as QrStyle));
  const name = `nextdrop-${e.slug}`;
  if (req.params.format === 'png') res.attachment(`${name}.png`).type('png').send(await qrPng(svg));
  else res.attachment(`${name}.svg`).type('image/svg+xml').send(svg);
}
export async function saveTheme(req: Request, res: Response) {
  const e = await ownEvent(req), ent = await getEntitlement(req.dj!._id);
  assertFeature(ent, 'guestTheme');
  const b = parse(z.object({ accent: hex.nullish(), background: z.enum(['beam', 'pulse', 'horizon']), hideBranding: z.boolean(), welcome: z.string().trim().max(140).optional() }), req.body);
  e.set({ theme: b });
  await e.save();
  res.json({ ok: true });
}

/* ---------- live session ---------- */
export async function liveSession(req: Request, res: Response) {
  const e = (await Event.findOne({ djId: req.dj!._id, status: 'live' })) as EventDoc | null;
  if (!e) return void res.json({ live: null });
  const rs = (await SongRequest.find({ eventId: e._id, open: true })) as RequestDoc[];
  const event = withUrl(req, e);
  res.json({ live: { event, state: { ...djState(e, rs, activeGuests(String(e._id))), stats: event.stats } } });
}
const settingsBody = z.object({
  requestsPaused: z.boolean(), freeRequests: z.boolean(), minTip: z.number().int(), blockExplicit: z.boolean(), showTipTotals: z.boolean(), allowDedications: z.boolean(),
  cooldownSec: z.number().int().min(0).max(3600), tipPresets: z.array(z.number().int().positive()).min(2).max(6), refundPolicy: z.enum(REFUND_POLICIES),
}).partial();
async function checkSettings(req: Request, b: z.infer<typeof settingsBody>, current: any) {
  const [ent, s] = await Promise.all([getEntitlement(req.dj!._id), getSettings()]);
  const bad = (v: number) => v < s.minTip || v > s.maxTip;
  if (b.minTip !== undefined && bad(b.minTip)) throw badRequest('TIP_RANGE', `Amounts must be between ${s.minTip / 100} and ${s.maxTip / 100} DH`);
  if (b.tipPresets && JSON.stringify(b.tipPresets) !== JSON.stringify([...(current?.tipPresets ?? [])])) {
    assertFeature(ent, 'customTips');
    if (b.tipPresets.some(bad)) throw badRequest('TIP_RANGE', `Amounts must be between ${s.minTip / 100} and ${s.maxTip / 100} DH`);
    b.tipPresets = [...new Set(b.tipPresets)].sort((x, y) => x - y);
  }
  if (b.blockExplicit && !current?.blockExplicit) assertFeature(ent, 'filtering');
  return b;
}
export async function liveSettings(req: Request, res: Response) {
  const e = await ownEvent(req);
  if (e.status === 'ended') throw conflict('EVENT_ENDED', 'This event has ended');
  const b = await checkSettings(req, parse(settingsBody, req.body), e.settings);
  // Guests who already paid accepted the policy shown at checkout.
  if (b.refundPolicy && b.refundPolicy !== e.settings!.refundPolicy && e.stats!.tips > 0) throw conflict('POLICY_LOCKED', 'The refund policy cannot change after the first tip');
  await Event.updateOne({ _id: e._id }, { $set: Object.fromEntries(Object.entries(b).map(([k, v]) => [`settings.${k}`, v])) });
  publishQueue(String(e._id));
  res.json({ ok: true });
}
export async function requestAction(req: Request, res: Response) {
  const e = await ownEvent(req);
  if (e.status !== 'live') throw conflict('EVENT_NOT_LIVE', 'This event is not live');
  const { action } = parse(z.object({ action: z.enum(['accepted', 'up_next', 'playing', 'played', 'declined']) }), req.body);
  const r = await setStatus(e, parse(zId, req.params.rid), action);
  let refunds = 0;
  if (action === 'declined' && r.tipTotal > 0 && e.settings!.refundPolicy !== 'none') refunds = await refundRequestTips(r, 'declined', req.user!.email);
  res.json({ ok: true, refunds });
}
export async function pinRequest(req: Request, res: Response) {
  const e = await ownEvent(req);
  const { index } = parse(z.object({ index: z.number().int().min(0).max(500).nullable() }), req.body);
  await pin(e, parse(zId, req.params.rid), index);
  res.json({ ok: true });
}
export async function blockGuest(req: Request, res: Response) {
  const e = await ownEvent(req);
  const r = await SongRequest.findOne({ _id: parse(zId, req.params.rid), eventId: e._id });
  if (!r) throw notFound('Request');
  const g = await GuestSession.findByIdAndUpdate(r.guestIds[0], { blocked: true });
  if (g) await DJ.updateOne({ _id: req.dj!._id }, { $addToSet: { blockedGuests: g.tokenHash } });
  if (['pending', 'accepted', 'up_next'].includes(r.status) && r.tipTotal === 0 && r.guestIds.length === 1) await setStatus(e, String(r._id), 'declined');
  await audit(req, 'guest.blocked', { type: 'guest', id: g?.ref });
  publishQueue(String(e._id));
  res.json({ ok: true });
}
export async function unblockAll(req: Request, res: Response) {
  const hashes = req.dj!.blockedGuests;
  await GuestSession.updateMany({ tokenHash: { $in: hashes }, eventId: { $in: await Event.distinct('_id', { djId: req.dj!._id }) } } as any, { blocked: false });
  await DJ.updateOne({ _id: req.dj!._id }, { blockedGuests: [] });
  res.json({ ok: true });
}
export async function blacklistRequest(req: Request, res: Response) {
  const e = await ownEvent(req);
  const { what } = parse(z.object({ what: z.enum(['song', 'artist']) }), req.body);
  const r = await SongRequest.findOne({ _id: parse(zId, req.params.rid), eventId: e._id });
  if (!r) throw notFound('Request');
  const t = r.track!;
  await DJ.updateOne({ _id: req.dj!._id }, what === 'artist' ? { $addToSet: { 'blacklist.artists': t.artist!.split(/,|&/)[0].trim() } } : { $push: { 'blacklist.songs': { key: songKey(t.title!, t.artist!), label: `${t.title} – ${t.artist}` } } });
  res.json({ ok: true });
}

/* ---------- request history ---------- */
export async function listRequests(req: Request, res: Response) {
  const p = parse(zPage.extend({ status: z.enum(REQUEST_STATUSES).optional(), eventId: zId.optional(), q: z.string().max(60).optional(), paid: z.enum(['true', 'false']).optional() }), req.query);
  const f: any = { djId: req.dj!._id };
  if (p.status) f.status = p.status;
  if (p.eventId) f.eventId = p.eventId;
  if (p.paid) f.tipTotal = p.paid === 'true' ? { $gt: 0 } : 0;
  if (p.q) { const rx = new RegExp(p.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); f.$or = [{ 'track.title': rx }, { 'track.artist': rx }, { nickname: rx }]; }
  const [items, total] = await Promise.all([SongRequest.find(f).sort({ createdAt: -1 }).skip((p.page - 1) * p.limit).limit(p.limit).populate('eventId', 'name').lean(), SongRequest.countDocuments(f)]);
  res.json({ items: items.map((r: any) => ({ id: r._id, track: r.track, status: r.status, tipTotal: r.tipTotal, votes: r.votes, nickname: r.nickname, notes: r.notes, createdAt: r.createdAt, event: r.eventId?.name })), total, page: p.page, pages: Math.ceil(total / p.limit) });
}

/* ---------- money ---------- */
export async function earnings(req: Request, res: Response) {
  const djId = req.dj!._id, e = await getEntitlement(djId), range = clampHistory(e, readRange(req.query)), m = { djId, kind: 'tip' };
  const [all, period, series, byEvent, byMonth, withdrawn] = await Promise.all([
    totals(m), totals({ ...m, paidAt: { $gte: range.from, $lte: range.to } }), dailySeries(m, range),
    Transaction.aggregate([{ $match: { ...m, status: 'paid', paidAt: { $gte: range.from, $lte: range.to } } }, { $group: { _id: '$eventId', gross: { $sum: '$amount' }, commission: { $sum: '$commission' }, fees: { $sum: '$processingFee' }, net: { $sum: '$net' }, count: { $sum: 1 } } }, { $sort: { net: -1 } }, { $limit: 50 }, { $lookup: { from: 'events', localField: '_id', foreignField: '_id', as: 'e' } }, { $project: { gross: 1, commission: 1, fees: 1, net: 1, count: 1, name: { $first: '$e.name' }, city: { $first: '$e.city' }, startsAt: { $first: '$e.startsAt' } } }]),
    Transaction.aggregate([{ $match: { ...m, status: 'paid', paidAt: { $gte: range.from, $lte: range.to } } }, { $group: { _id: { $dateToString: { date: '$paidAt', format: '%Y-%m', timezone: TZ } }, gross: { $sum: '$amount' }, commission: { $sum: '$commission' }, fees: { $sum: '$processingFee' }, net: { $sum: '$net' }, count: { $sum: 1 } } }, { $sort: { _id: -1 } }]),
    Payout.aggregate([{ $match: { djId, status: 'completed' } }, { $group: { _id: null, sum: { $sum: '$amount' } } }]),
  ]);
  res.json({ all, period, series, byEvent, byMonth, balance: req.dj!.balance, withdrawn: withdrawn[0]?.sum ?? 0, historyDays: e.plan.limits?.historyDays ?? null });
}
export async function listTransactions(req: Request, res: Response) {
  const p = parse(zPage, req.query), e = await getEntitlement(req.dj!._id);
  const r = clampHistory(e, readRange({ range: 'year', ...req.query }));
  const f: any = { djId: req.dj!._id, kind: 'tip', status: { $in: ['paid', 'refunded'] }, paidAt: { $gte: r.from, $lte: r.to } };
  const [items, total] = await Promise.all([Transaction.find(f).sort({ paidAt: -1 }).skip((p.page - 1) * p.limit).limit(p.limit).populate('eventId', 'name').select('-idempotencyKey -providerRef').lean(), Transaction.countDocuments(f)]);
  res.json({ items, total, page: p.page, pages: Math.ceil(total / p.limit) });
}
export async function exportReport(req: Request, res: Response) {
  const ent = await getEntitlement(req.dj!._id);
  assertFeature(ent, 'exports');
  const range = readRange({ range: 'year', ...req.query });
  const rows = await Transaction.find({ djId: req.dj!._id, kind: 'tip', status: { $in: ['paid', 'refunded'] }, paidAt: { $gte: range.from, $lte: range.to } }).sort({ paidAt: -1 }).limit(5000).populate('eventId', 'name').lean();
  const dh = (c: number) => (c / 100).toFixed(2), fmt = (d: Date) => new Intl.DateTimeFormat('fr-MA', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(d);
  const paid = rows.filter((t) => t.status === 'paid'), sum = (k: 'amount' | 'commission' | 'processingFee' | 'net') => dh(paid.reduce((n, t) => n + (t[k] ?? 0), 0));
  const report: Report = {
    title: `Relevé des pourboires – ${req.dj!.stageName}`, subtitle: `${fmt(range.from)} - ${fmt(range.to)} (${TZ}). Montants en DH.`, simulated: rows.some((t) => t.simulated),
    columns: [{ label: 'Transaction', width: 92 }, { label: 'Date', width: 82 }, { label: 'Événement', width: 110 }, { label: 'Brut', width: 48, align: 'right' }, { label: 'Com. %', width: 42, align: 'right' }, { label: 'Commission', width: 54, align: 'right' }, { label: 'Net', width: 48, align: 'right' }, { label: 'Statut', width: 39 }],
    rows: rows.map((t: any) => [t.publicId, fmt(t.paidAt), t.eventId?.name ?? '', dh(t.amount), (t.commissionBps ?? 0) / 100, dh(t.commission), dh(t.net), t.status]),
    totals: [['Brut', `${sum('amount')} DH`], ['Commissions', `${sum('commission')} DH`], ['Frais', `${sum('processingFee')} DH`], ['Net', `${sum('net')} DH`]],
  };
  await audit(req, 'report.exported', undefined, { format: req.params.format });
  if (req.params.format === 'pdf') res.attachment('nextdrop-report.pdf').type('pdf').send(await toPdf(report));
  else res.attachment('nextdrop-report.csv').type('text/csv').send(toCsv(report));
}
export async function withdrawals(req: Request, res: Response) {
  const [items, s] = await Promise.all([Payout.find({ djId: req.dj!._id }).sort({ createdAt: -1 }).limit(100).lean(), getSettings()]);
  const a = req.dj!.payoutAccount;
  const next = await Transaction.findOne({ djId: req.dj!._id, kind: 'tip', status: 'paid', releasedAt: null }).sort({ availableAt: 1 });
  res.json({ items, balance: req.dj!.balance, minWithdrawal: s.minWithdrawal, holdHours: s.payoutHoldHours, nextRelease: next?.availableAt ?? null, account: a?.status === 'verified' ? { holder: a.holder, bank: bankName(a.bankCode), last4: a.last4, status: a.status, simulated: a.simulated } : null });
}
export async function savePayoutAccount(req: Request, res: Response) {
  if (!getProvider().simulated) throw new AppError(501, 'PROVIDER_REQUIRED', 'Bank details are collected by the payment provider');
  const b = parse(z.object({ holder: z.string().trim().min(3).max(80), rib: z.string().transform((v) => v.replace(/\s/g, '')) }), req.body);
  if (!isValidRib(b.rib)) throw badRequest('BAD_RIB', 'This RIB is not valid. Check its 24 digits.');
  await DJ.updateOne({ _id: req.dj!._id }, { payoutAccount: { holder: b.holder, bankCode: b.rib.slice(0, 3), ribEnc: encrypt(b.rib), last4: b.rib.slice(-4), status: 'verified', simulated: true } });
  await audit(req, 'payout_account.updated');
  res.json({ ok: true });
}
export const demoRib = (_req: Request, res: Response) => res.json({ rib: sampleRib() });
export async function createWithdrawal(req: Request, res: Response) {
  if (!req.user!.emailVerifiedAt) throw forbidden('EMAIL_UNVERIFIED', 'Confirm your email first');
  const b = parse(z.object({ amount: z.number().int().positive(), idempotencyKey: z.string().min(8).max(64) }), req.body);
  const p = await requestPayout(req.dj!, b.amount, b.idempotencyKey);
  await audit(req, 'withdrawal.requested', { type: 'payout', id: p.publicId }, { amount: p.amount });
  res.status(201).json(p);
}

/* ---------- subscription ---------- */
export async function subscription(req: Request, res: Response) {
  const [plans, payments, s, tips] = await Promise.all([
    SubscriptionPlan.find().sort({ sort: 1 }).lean(), Transaction.find({ djId: req.dj!._id, kind: 'subscription', status: { $in: ['paid', 'refunded'] } }).sort({ paidAt: -1 }).limit(24).select('publicId amount status paidAt meta simulated').lean(),
    getSettings(), totals({ djId: req.dj!._id, kind: 'tip', paidAt: { $gte: new Date(Date.now() - days(30)) } }),
  ]);
  const sub = await Subscription.findOne({ djId: req.dj!._id }).lean();
  res.json({ plans, payments, subscription: sub, trialDays: s.trialDays, tipsLast30: tips.gross, simulatedPayments: getSubscriptionProvider().simulated });
}
const subBody = z.object({ planCode: z.enum(PLAN_CODES), promo: z.string().trim().max(24).optional().transform((v) => v || undefined) });
export async function subscriptionQuote(req: Request, res: Response) {
  const b = parse(subBody, req.body), q = await quote(req.dj!._id, b.planCode, b.promo);
  res.json({ ...q, plan: { code: q.plan.code, name: q.plan.name, commissionBps: q.plan.commissionBps } });
}
export async function subscribe(req: Request, res: Response) {
  const b = parse(subBody.extend({ idempotencyKey: z.string().min(8).max(64) }), req.body);
  const out = await startSubscription(req.dj!, b.planCode, b.promo, b.idempotencyKey, req.user!.locale!);
  await audit(req, 'subscription.checkout', undefined, { plan: b.planCode });
  res.status(201).json(out);
}
export async function cancelSubscription(req: Request, res: Response) {
  const { cancel } = parse(z.object({ cancel: z.boolean() }), req.body);
  await Subscription.updateOne({ djId: req.dj!._id }, cancel ? { cancelAtPeriodEnd: true, canceledAt: new Date() } : { cancelAtPeriodEnd: false, $unset: { canceledAt: 1, nextPlanCode: 1 } });
  await audit(req, cancel ? 'subscription.canceled' : 'subscription.resumed');
  res.json({ ok: true });
}

/* ---------- profile, settings, team ---------- */
const handle = z.string().trim().max(60).optional();
export async function updateProfile(req: Request, res: Response) {
  const b = parse(z.object({
    stageName: z.string().trim().min(2).max(60), city: z.enum(CITIES), bio: z.string().trim().max(400), genres: z.array(z.string().trim().min(1).max(30)).max(8), accent: hex,
    socials: z.object({ instagram: handle, tiktok: handle, soundcloud: handle, youtube: handle, website: z.union([z.url({ protocol: /^https?$/ }), z.literal('')]).optional() }),
  }).partial(), req.body);
  const ent = await getEntitlement(req.dj!._id);
  if (b.accent && b.accent !== req.dj!.accent) assertFeature(ent, 'branding');
  if (b.socials && !ent.plan.features!.socials) delete b.socials;
  if (b.socials) for (const k of ['instagram', 'tiktok', 'soundcloud', 'youtube'] as const) if (b.socials[k]) b.socials[k] = b.socials[k]!.replace(/^.*\//, '').replace(/^@/, '').replace(/[^\w.-]/g, '');
  req.dj!.set(b);
  await req.dj!.save();
  res.json({ ok: true });
}
export async function updateDefaults(req: Request, res: Response) {
  const b = await checkSettings(req, parse(settingsBody, req.body), req.dj!.defaults);
  for (const [k, v] of Object.entries(b)) req.dj!.set(`defaults.${k}`, v);
  await req.dj!.save();
  res.json({ ok: true });
}
export async function updateBlacklist(req: Request, res: Response) {
  const ent = await getEntitlement(req.dj!._id);
  assertFeature(ent, 'filtering');
  const b = parse(z.object({ addArtist: z.string().trim().min(1).max(80).optional(), addSong: z.object({ title: z.string().trim().min(1).max(120), artist: z.string().trim().min(1).max(120) }).optional(), removeArtist: z.string().optional(), removeSong: z.string().optional() }), req.body);
  const u: any = {};
  if (b.addArtist) u.$addToSet = { 'blacklist.artists': b.addArtist };
  if (b.addSong) u.$push = { 'blacklist.songs': { key: songKey(b.addSong.title, b.addSong.artist), label: `${b.addSong.title} – ${b.addSong.artist}` } };
  if (b.removeArtist || b.removeSong) u.$pull = { ...(b.removeArtist ? { 'blacklist.artists': b.removeArtist } : {}), ...(b.removeSong ? { 'blacklist.songs': { key: b.removeSong } } : {}) };
  const dj = await DJ.findByIdAndUpdate(req.dj!._id, u, { returnDocument: 'after' }).orFail();
  res.json(dj.blacklist);
}
export async function team(req: Request, res: Response) {
  const ent = await getEntitlement(req.dj!._id);
  const items = await User.find({ djId: req.dj!._id, role: 'team', status: { $ne: 'deleted' } }, { email: 1, status: 1, lastLoginAt: 1 }).lean();
  res.json({ items, max: ent.plan.limits?.teamMembers ?? 0 });
}
export async function invite(req: Request, res: Response) {
  const b = parse(z.object({ email: z.email().transform((v) => v.toLowerCase()), locale: z.enum(LOCALES).default('fr') }), req.body);
  const ent = await requireActive(req.dj!._id), max = ent.plan.limits?.teamMembers ?? 0;
  if (!max) throw new AppError(403, 'PLAN_UPGRADE', 'Your plan does not include this feature', { feature: 'team' });
  if ((await User.countDocuments({ djId: req.dj!._id, role: 'team' })) >= max) throw forbidden('TEAM_FULL', `Your plan includes ${max} team members`);
  if (await User.exists({ email: b.email })) throw conflict('EMAIL_TAKEN', 'An account already uses this email');
  const token = randomToken();
  await User.create({ email: b.email, role: 'team', djId: req.dj!._id, status: 'invited', locale: b.locale, resetTokenHash: sha256(token), resetExpires: new Date(Date.now() + days(7)) } as any);
  await sendMail(b.email, 'invite', b.locale, `/reset?token=${token}&invite=1`, { dj: req.dj!.stageName });
  await audit(req, 'team.invited', undefined, { email: b.email });
  res.status(201).json({ ok: true });
}
export async function removeMember(req: Request, res: Response) {
  const id = parse(zId, req.params.uid);
  const { deletedCount } = await User.deleteOne({ _id: id, djId: req.dj!._id, role: 'team' });
  if (deletedCount) dropConnections([id]);
  await audit(req, 'team.removed');
  res.json({ ok: true });
}
