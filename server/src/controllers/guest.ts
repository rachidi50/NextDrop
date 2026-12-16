import type { Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { GUEST_COOKIE, parse, setGuestCookie, zId } from '../middleware/index.js';
import { DJ, Event, getSettings, GuestSession, SongRequest, SubscriptionPlan, Transaction, Vote, type DJDoc, type EventDoc, type GuestDoc } from '../models/index.js';
import { searchMusic } from '../services/music/index.js';
import { demoMusic } from '../services/music/demo.js';
import { getProvider } from '../services/payments/index.js';
import { sendDemoWebhook } from '../services/payments/demo.js';
import { eventUrl, qrSvg, STANDARD, type QrStyle } from '../services/qr.js';
import { submitFree, vote } from '../services/requests.js';
import { getEntitlement } from '../services/subscriptions.js';
import { startTip } from '../services/transactions.js';
import { liveState } from '../services/views.js';
import { LOCALES } from '../utils/constants.js';
import { randomToken, sha256, shortId } from '../utils/crypto.js';
import { notFound } from '../utils/errors.js';

async function load(slug: string) {
  const event = (await Event.findOne({ slug, deletedAt: null })) as EventDoc | null;
  if (!event) throw notFound('Event');
  const dj = (await DJ.findOne({ _id: event.djId, status: 'active' })) as DJDoc | null;
  if (!dj) throw notFound('Event');
  return { event, dj };
}
async function guestFor(req: Request, res: Response, event: EventDoc, dj: DJDoc, create = true) {
  let token = req.cookies?.[GUEST_COOKIE] as string | undefined;
  if (!token || token.length < 20 || token.length > 100) {
    if (!create) throw notFound('Guest session');
    token = randomToken(24);
    setGuestCookie(res, token);
  }
  const tokenHash = sha256(token);
  const locale = LOCALES.find((l) => l === req.query.lang) ?? undefined;
  const g = (await GuestSession.findOneAndUpdate(
    { eventId: event._id, tokenHash },
    { $set: { lastSeenAt: new Date(), ...(locale ? { locale } : {}) }, $setOnInsert: { ref: `G-${shortId(6).toUpperCase()}`, simulated: getProvider().simulated } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  )) as GuestDoc;
  if (dj.blockedGuests.includes(tokenHash)) g.blocked = true;
  return g;
}

export async function getEvent(req: Request, res: Response) {
  const { event, dj } = await load(String(req.params.slug));
  const guest = await guestFor(req, res, event, dj);
  const [open, mine, votes, ent, settings] = await Promise.all([
    SongRequest.find({ eventId: event._id, open: true }),
    SongRequest.find({ eventId: event._id, guestIds: guest._id }).sort({ createdAt: -1 }).limit(20).lean(),
    Vote.find({ eventId: event._id, guestId: guest._id }, { requestId: 1 }).lean(),
    getEntitlement(dj._id), getSettings(),
  ]);
  const f = ent.plan.features!;
  res.json({
    event: { slug: event.slug, name: event.name, venue: event.venue, city: event.city, startsAt: event.startsAt, coverUrl: event.coverUrl, theme: f.guestTheme ? event.theme : null, hideBranding: !!(f.removeBranding && event.theme?.hideBranding) },
    dj: { stageName: dj.stageName, avatarUrl: dj.avatarUrl, logoUrl: f.branding ? dj.logoUrl : null, socials: f.socials ? dj.socials : null, accent: f.branding ? dj.accent : null, city: dj.city },
    live: liveState(event, open as any),
    me: { ref: guest.ref, nickname: guest.nickname, blocked: guest.blocked, voted: votes.map((v) => String(v.requestId)), requests: mine.map((r) => ({ id: String(r._id), title: r.track?.title, artist: r.track?.artist, artwork: r.track?.artwork, status: r.status })) },
    limits: { minTip: settings.minTip, maxTip: settings.maxTip }, simulatedPayments: getProvider().simulated,
  });
}
export async function search(req: Request, res: Response) {
  const { q } = parse(z.object({ q: z.string().trim().min(1).max(80) }), req.query);
  res.json(await searchMusic(q));
}
/** Trending at this event, completed with well-known songs when the night is young. */
export async function trending(req: Request, res: Response) {
  const { event } = await load(String(req.params.slug));
  const rows = await SongRequest.aggregate([{ $match: { djId: event.djId } }, { $group: { _id: '$songKey', n: { $sum: { $size: '$guestIds' } }, track: { $first: '$track' } } }, { $sort: { n: -1 } }, { $limit: 8 }]);
  const tracks = rows.map((r) => r.track);
  if (tracks.length < 6) tracks.push(...(await Promise.all(['nd-2', 'nd-31', 'nd-36', 'nd-45', 'nd-50', 'nd-16'].map((id) => demoMusic.get(id)))).filter((t) => t && !tracks.some((x) => x.title === t.title)));
  res.json({ tracks: tracks.slice(0, 8) });
}

const text = { nickname: z.string().trim().max(30).optional().transform((v) => v || undefined), message: z.string().trim().max(140).optional().transform((v) => v || undefined) };
const trackRef = z.object({ provider: z.string().max(20), trackId: z.string().max(40) });

export async function createRequest(req: Request, res: Response) {
  const { event, dj } = await load(String(req.params.slug));
  const b = parse(trackRef.extend(text), req.body);
  const guest = await guestFor(req, res, event, dj);
  const r = await submitFree(dj, event, guest, b);
  res.status(201).json({ id: String(r.request._id), position: r.position, merged: r.merged, status: r.request.status });
}
export async function voteRequest(req: Request, res: Response) {
  const { event, dj } = await load(String(req.params.slug));
  const { on } = parse(z.object({ on: z.boolean() }), req.body);
  await vote(event, await guestFor(req, res, event, dj), parse(zId, req.params.id), on);
  res.json({ ok: true });
}
export async function createTip(req: Request, res: Response) {
  const { event, dj } = await load(String(req.params.slug));
  const b = parse(z.object({ amount: z.number().int().positive(), requestId: zId.optional(), track: trackRef.optional(), idempotencyKey: z.string().min(8).max(64), locale: z.enum(LOCALES).default('fr'), ...text }), req.body);
  res.status(201).json(await startTip(dj, event, await guestFor(req, res, event, dj), b));
}
export async function screen(req: Request, res: Response) {
  const { event, dj } = await load(String(req.params.slug));
  const ent = await getEntitlement(dj._id), f = ent.plan.features!;
  const open = await SongRequest.find({ eventId: event._id, open: true });
  const style = (f.customQr ? event.qrStyle : STANDARD) as QrStyle;
  res.json({
    event: { slug: event.slug, name: event.name, venue: event.venue, city: event.city, theme: f.guestTheme ? event.theme : null, hideBranding: !!(f.removeBranding && event.theme?.hideBranding) },
    dj: { stageName: dj.stageName, avatarUrl: dj.avatarUrl, logoUrl: f.branding ? dj.logoUrl : null, accent: f.branding ? dj.accent : null },
    live: liveState(event, open as any), url: eventUrl(event.slug), qr: qrSvg(eventUrl(event.slug), style),
  });
}

/** Payment status, for the return page and the simulated checkout. The id is an unguessable reference. */
export async function paymentStatus(req: Request, res: Response) {
  const t = await Transaction.findOne({ publicId: String(req.params.id) });
  if (!t) throw notFound('Payment');
  const [dj, event] = await Promise.all([DJ.findById(t.djId, { stageName: 1 }), t.eventId ? Event.findById(t.eventId, { name: 1 }) : null]);
  res.json({ id: t.publicId, kind: t.kind, amount: t.amount, status: t.status, simulated: t.simulated, demo: t.provider === 'demo', dj: dj?.stageName, event: event?.name, plan: t.meta?.planCode, returnPath: t.meta?.returnPath ?? '/', requestId: t.requestId });
}
export async function demoComplete(req: Request, res: Response) {
  const b = parse(z.object({ outcome: z.enum(['success', 'decline']), method: z.enum(['visa', 'mastercard', 'cmi', 'wallet']).default('visa') }), req.body);
  const t = await Transaction.findOne({ publicId: String(req.params.id), provider: 'demo' });
  if (!t) throw notFound('Payment');
  const ok = b.outcome === 'success';
  await sendDemoWebhook({ id: `evt_${t.publicId}_${b.outcome}`, type: ok ? 'payment.succeeded' : 'payment.failed', reference: t.publicId, providerRef: t.providerRef!, amount: t.amount, currency: t.currency!, method: b.method, failureReason: ok ? undefined : 'card_declined' }, (req.socket.localPort ?? env.PORT));
  res.json({ status: (await Transaction.findById(t._id).orFail()).status });
}

export async function publicPlans(_req: Request, res: Response) {
  const [plans, s] = await Promise.all([SubscriptionPlan.find().sort({ sort: 1 }).lean(), getSettings()]);
  res.set('cache-control', 'public, max-age=60').json({ plans: plans.map(({ _id, __v, ...p }: any) => p), trial: { days: s.trialDays, commissionBps: s.trialCommissionBps } });
}
export async function publicConfig(_req: Request, res: Response) {
  const live = env.DEMO_MODE ? await Event.findOne({ slug: 'demo-live', status: 'live' }, { slug: 1 }) : null;
  res.json({ demo: env.DEMO_MODE, simulatedPayments: getProvider().simulated, appUrl: env.PUBLIC_APP_URL, demoEvent: live?.slug ?? null, demoQr: live ? qrSvg(eventUrl(live.slug), STANDARD) : null });
}
