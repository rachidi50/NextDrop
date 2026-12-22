import { Types } from 'mongoose';
import { inTransaction } from '../config/db.js';
import { DJ, Event, GuestSession, getSettings, Refund, SongRequest, Subscription, Tip, Transaction, WebhookEvent, type DJDoc, type EventDoc, type GuestDoc, type RequestDoc, type TransactionDoc } from '../models/index.js';
import { emitToDj, emitToGuests, publishQueue } from '../realtime/socket.js';
import { env } from '../config/env.js';
import { shortId } from '../utils/crypto.js';
import { AppError, badRequest, conflict, notFound } from '../utils/errors.js';
import { audit, notify } from './audit.js';
import { splitTip } from './commission.js';
import { post } from './ledger.js';
import { getProvider, getSubscriptionProvider } from './payments/index.js';
import type { PaymentEvent } from './payments/types.js';
import { assertOpen, checkText, positionOf, upsertRequest, vetTrack } from './requests.js';
import { activatePlan, applySubscriptionPayment, getEntitlement, quote } from './subscriptions.js';

export const newPublicId = (prefix: string) => `${prefix}-${shortId(10).toUpperCase()}`;

async function openCheckout(tx: TransactionDoc, description: string, locale: string, returnPath: string) {
  const provider = getProvider(tx.provider);
  try {
    const c = await provider.createCheckout({ reference: tx.publicId, amount: tx.amount, currency: 'MAD', description, locale, returnUrl: env.PUBLIC_APP_URL + returnPath });
    tx.providerRef = c.providerRef;
    tx.set('meta.checkoutUrl', c.redirectUrl);
    await tx.save();
    return { transactionId: tx.publicId, redirectUrl: c.redirectUrl };
  } catch (e) {
    console.error('Checkout failed', e);
    await Transaction.updateOne({ _id: tx._id }, { status: 'failed', failureReason: 'checkout_unavailable' });
    throw new AppError(502, 'PAYMENT_UNAVAILABLE', 'Payment is unavailable right now. You have not been charged.');
  }
}

export interface TipInput { amount: number; nickname?: string; message?: string; requestId?: string; track?: { provider: string; trackId: string }; idempotencyKey: string; locale: string }

/** Creates a pending tip. Nothing is added to the queue or to any balance until the provider confirms. */
export async function startTip(dj: DJDoc, event: EventDoc, guest: GuestDoc, input: TipInput) {
  assertOpen(event, guest);
  checkText(input.nickname, input.message);
  const settings = await getSettings();
  const forSong = !!(input.track || input.requestId);
  const min = forSong ? Math.max(settings.minTip, event.settings!.minTip) : settings.minTip;
  if (input.amount < min) throw badRequest('TIP_TOO_LOW', `The minimum is ${min / 100} DH`);
  if (input.amount > settings.maxTip) throw badRequest('TIP_TOO_HIGH', `The maximum is ${settings.maxTip / 100} DH`);

  const idempotencyKey = `tip:${guest._id}:${input.idempotencyKey}`;
  const again = (await Transaction.findOne({ idempotencyKey })) as TransactionDoc | null;
  if (again) {
    if (again.status !== 'pending') throw conflict('ALREADY_PROCESSED', 'This payment was already processed');
    return { transactionId: again.publicId, redirectUrl: `/pay/${again.publicId}` };
  }

  let track, requestId: Types.ObjectId | undefined;
  if (input.requestId) {
    const r = await SongRequest.findOne({ _id: input.requestId, eventId: event._id, open: true, status: { $ne: 'playing' } });
    if (!r) throw conflict('REQUEST_CLOSED', 'This song is no longer waiting');
    requestId = r._id;
    track = { ...(r.track as any).toObject() };
  } else if (input.track) {
    if (event.settings!.requestsPaused) throw conflict('REQUESTS_PAUSED', 'The DJ has paused requests');
    track = await vetTrack(dj, event, input.track.provider, input.track.trackId);
  }
  const provider = getProvider();
  const tip = await Tip.create({ eventId: event._id, djId: dj._id, guestId: guest._id, requestId, amount: input.amount, nickname: input.nickname, message: event.settings!.allowDedications ? input.message : undefined, track });
  // The same tap sent twice at once: the second insert loses on the unique key and answers like the first.
  const tx = (await Transaction.create({
    publicId: newPublicId('TX'), kind: 'tip', djId: dj._id, eventId: event._id, guestId: guest._id, guestRef: guest.ref, requestId, tipId: tip._id,
    amount: input.amount, provider: provider.name, idempotencyKey, simulated: provider.simulated, city: event.city, meta: { returnPath: `/event/${event.slug}` },
  }).catch(async (e) => {
    if (e.code !== 11000) throw e;
    await Tip.deleteOne({ _id: tip._id });
    const first = await Transaction.findOne({ idempotencyKey });
    if (!first || first.status !== 'pending') throw conflict('ALREADY_PROCESSED', 'This payment was already processed');
    return null;
  })) as TransactionDoc | null;
  if (!tx) { const first = (await Transaction.findOne({ idempotencyKey }))!; return { transactionId: first.publicId, redirectUrl: `/pay/${first.publicId}` }; }
  await Tip.updateOne({ _id: tip._id }, { transactionId: tx._id });
  if (input.nickname) await GuestSession.updateOne({ _id: guest._id }, { nickname: input.nickname });
  return openCheckout(tx, `NextDrop – ${dj.stageName}`, input.locale, `/event/${event.slug}`);
}

export async function startSubscription(dj: DJDoc, planCode: string, promo: string | undefined, idempotencyKey: string, locale: string) {
  const key = `sub:${dj._id}:${idempotencyKey}`;
  const again = await Transaction.findOne({ idempotencyKey: key });
  if (again) {
    if (again.status !== 'pending' || !again.meta?.checkoutUrl) throw conflict('ALREADY_PROCESSED', 'This payment was already processed');
    return { transactionId: again.publicId, redirectUrl: again.meta.checkoutUrl };
  }
  const q = await quote(dj._id, planCode, promo);
  if (q.action === 'downgrade') {
    await Subscription.updateOne({ djId: dj._id }, { nextPlanCode: planCode });
    return { scheduled: true as const };
  }
  const provider = getSubscriptionProvider();
  if (q.total === 0) {
    await inTransaction((s) => activatePlan(dj._id, planCode, q.credit, provider.simulated, s, q.promoCode));
    return { activated: true as const };
  }
  const tx = (await Transaction.create({
    publicId: newPublicId('TX'), kind: 'subscription', djId: dj._id, amount: q.total, provider: provider.name, simulated: provider.simulated,
    idempotencyKey: key, city: dj.city, meta: { planCode, promoCode: q.promoCode, listPrice: q.listPrice, discount: q.discount, credit: q.credit, returnPath: '/app/subscription' },
  }).catch((e) => { if (e.code === 11000) throw conflict('ALREADY_PROCESSED', 'This payment is already being processed'); throw e; })) as TransactionDoc;
  return openCheckout(tx, `NextDrop ${q.plan.name}`, locale, '/app/subscription');
}

/** Entry point for every provider notification. Safe to call any number of times with the same event. */
export async function handlePaymentEvent(providerName: string, ev: PaymentEvent) {
  const tx = (await Transaction.findOne({ publicId: ev.reference, provider: providerName })) as TransactionDoc | null;
  if (!tx) throw notFound('Transaction');
  if (tx.providerRef !== ev.providerRef || tx.amount !== ev.amount || ev.currency !== tx.currency) {
    await audit(null, 'payment.mismatch', { type: 'transaction', id: tx.publicId }, { expected: tx.amount, received: ev.amount, currency: ev.currency });
    throw badRequest('PAYMENT_MISMATCH', 'Payment details do not match');
  }
  if (await WebhookEvent.exists({ provider: providerName, providerEventId: ev.id })) return;
  if (ev.type === 'payment.succeeded') await confirm(tx, ev);
  else {
    const done = await Transaction.updateOne({ _id: tx._id, status: 'pending' }, { status: 'failed', failureReason: ev.failureReason ?? 'declined', method: ev.method });
    if (done.modifiedCount && tx.tipId) await Tip.updateOne({ _id: tx.tipId }, { status: 'failed' });
  }
  await WebhookEvent.create({ provider: providerName, providerEventId: ev.id, type: ev.type, processedAt: new Date() }).catch((e) => { if (e.code !== 11000) throw e; });
}

async function confirm(tx: TransactionDoc, ev: PaymentEvent) {
  const settings = await getSettings();
  const now = new Date();
  const result = await inTransaction(async (s) => {
    // Only one caller can move the transaction to "paid": this is what makes repeats harmless.
    const t = (await Transaction.findOneAndUpdate({ _id: tx._id, status: { $in: ['pending', 'expired', 'failed'] } }, { status: 'paid', paidAt: now, method: ev.method }, { session: s, returnDocument: 'after' })) as TransactionDoc | null;
    if (!t) return null;
    const ref = { type: 'transaction' as const, id: t._id, simulated: t.simulated };
    if (t.kind === 'subscription') {
      t.set({ planCode: t.meta!.planCode, net: 0 });
      await t.save({ session: s });
      await post(s, `sub:${t._id}`, ref, [{ account: 'provider_clearing', amount: -t.amount }, { account: 'platform_subscription', amount: t.amount }]);
      await applySubscriptionPayment(t, s);
      return { t };
    }
    const ent = await getEntitlement(t.djId, s);
    const split = splitTip(t.amount, ent.commissionBps, { bps: settings.processingFeeBps, fixed: settings.processingFeeFixed });
    t.set({ planCode: ent.trial ? 'trial' : ent.plan.code, commissionBps: ent.commissionBps, commission: split.commission, processingFee: split.processingFee, net: split.net, availableAt: new Date(+now + settings.payoutHoldHours * 3600_000) });
    const tip = await Tip.findOneAndUpdate({ _id: t.tipId }, { status: 'confirmed' }, { session: s, returnDocument: 'after' }).orFail();
    const event = (await Event.findById(t.eventId).session(s).orFail()) as EventDoc;
    let request: RequestDoc | undefined;
    if (tip.track && event.status === 'live') {
      request = (await upsertRequest(s, { event, guestId: tip.guestId, track: tip.track as any, nickname: tip.nickname, message: tip.message, tip: tip.amount })).request;
      t.requestId = request._id;
      tip.requestId = request._id;
      await tip.save({ session: s });
    }
    await t.save({ session: s });
    await post(s, `tip:${t._id}`, ref, [
      { account: 'provider_clearing', amount: -t.amount }, { account: 'platform_commission', amount: split.commission },
      { account: 'processor_fees', amount: split.processingFee }, { account: 'dj_pending', amount: split.net, djId: t.djId },
    ]);
    await Event.updateOne({ _id: event._id }, { $inc: { 'stats.tips': 1, 'stats.gross': t.amount, 'stats.net': split.net } }, { session: s });
    return { t, tip, event, request };
  });
  if (!result) return;
  const { t, tip, event, request } = result;
  if (t.kind === 'subscription') {
    await notify(t.djId, 'subscription_active', { plan: t.planCode });
    return;
  }
  // Paid after the event closed, so the song can no longer be queued: give the money back.
  if (tip!.track && !request) return void (await refundTransaction(t, 'event_ended', 'system'));
  publishQueue(String(event!._id));
  const payload = { amount: t.amount, net: t.net, nickname: tip!.nickname, message: tip!.message, title: request?.track?.title, eventId: String(event!._id) };
  const { net: _net, ...visible } = payload;
  emitToDj(String(t.djId), 'tip', visible); // teammates receive this too
  emitToGuests([String(tip!.guestId)], 'tip:confirmed', { transactionId: t.publicId, requestId: request ? String(request._id) : null, position: request ? await positionOf(event!._id, request._id) : null });
  await notify(t.djId, 'tip', payload);
}

/** Full refund. Reverses the DJ's share and the commission, then asks the provider to return the money. */
export async function refundTransaction(target: TransactionDoc, reason: string, by: string) {
  const refund = await inTransaction(async (s) => {
    const t = (await Transaction.findOneAndUpdate({ _id: target._id, status: 'paid' }, { status: 'refunded', refundedAt: new Date() }, { session: s, returnDocument: 'after' })) as TransactionDoc | null;
    if (!t) return null;
    const [r] = await Refund.create([{ transactionId: t._id, djId: t.djId, amount: t.amount, reason, initiatedBy: by, simulated: t.simulated }], { session: s });
    const ref = { type: 'refund' as const, id: r._id, simulated: t.simulated };
    if (t.kind === 'subscription') {
      await post(s, `refund:${t._id}`, ref, [{ account: 'platform_subscription', amount: -t.amount }, { account: 'provider_clearing', amount: t.amount }]);
      await Subscription.updateOne({ djId: t.djId }, { status: 'expired', canceledAt: new Date() }, { session: s });
    } else {
      await post(s, `refund:${t._id}`, ref, [
        { account: t.releasedAt ? 'dj_available' : 'dj_pending', amount: -t.net, djId: t.djId }, { account: 'platform_commission', amount: -t.commission },
        { account: 'processor_fees', amount: -t.processingFee }, { account: 'provider_clearing', amount: t.amount },
      ]);
      await Tip.updateOne({ _id: t.tipId }, { status: 'refunded' }, { session: s });
      if (t.requestId) await SongRequest.updateOne({ _id: t.requestId }, { $inc: { tipTotal: -t.amount, tipCount: -1 } }, { session: s });
      await Event.updateOne({ _id: t.eventId }, { $inc: { 'stats.tips': -1, 'stats.gross': -t.amount, 'stats.net': -t.net } }, { session: s });
    }
    return { r, t };
  });
  if (!refund) return null;
  const { r, t } = refund;
  await sendRefund(r, t);
  if (t.eventId) publishQueue(String(t.eventId));
  if (t.guestId) emitToGuests([String(t.guestId)], 'tip:refunded', { amount: t.amount, transactionId: t.publicId });
  await notify(t.djId, 'refund', { amount: t.amount, reason });
  return r;
}
async function sendRefund(r: InstanceType<typeof Refund>, t: TransactionDoc) {
  try {
    const provider = getProvider(t.provider);
    // A payment made in test mode has nothing to return once the live key is in place.
    const out = t.simulated && !provider.simulated ? { providerRef: `simulated_${t.publicId}` } : await provider.refund({ providerRef: t.providerRef!, amount: t.amount, idempotencyKey: String(r._id) });
    r.set({ status: 'completed', providerRef: out.providerRef, error: undefined });
  } catch (e) {
    r.set({ status: 'failed', error: (e as Error).message }); // visible to the administrator, who can retry
  }
  await r.save();
}
export async function retryRefund(id: string) {
  const r = await Refund.findOneAndUpdate({ _id: id, status: 'failed' }, { status: 'processing' }, { returnDocument: 'after' });
  if (!r) throw conflict('BAD_TRANSITION', 'Only failed refunds can be retried');
  await sendRefund(r, (await Transaction.findById(r.transactionId).orFail()) as TransactionDoc);
  return r;
}

/** Applies the event's refund policy to the tips behind one request. */
export async function refundRequestTips(request: RequestDoc, reason: string, by: string) {
  const txs = (await Transaction.find({ requestId: request._id, status: 'paid' })) as TransactionDoc[];
  let n = 0;
  for (const t of txs) if (await refundTransaction(t, reason, by)) n++;
  return n;
}

export async function endEvent(event: EventDoc, by: string) {
  const done = await Event.updateOne({ _id: event._id, status: 'live' }, { $set: { status: 'ended', endedAt: new Date() }, $unset: { nowPlaying: 1 } });
  if (!done.modifiedCount) throw conflict('EVENT_NOT_LIVE', 'This event is not live');
  await SongRequest.updateMany({ eventId: event._id, status: 'playing' }, { status: 'played', open: false, playedAt: new Date() });
  const left = (await SongRequest.find({ eventId: event._id, open: true })) as RequestDoc[];
  let refunds = 0;
  for (const r of left) {
    if (event.settings!.refundPolicy === 'not_played' && r.tipTotal > 0) refunds += await refundRequestTips(r, 'not_played', by);
    await SongRequest.updateOne({ _id: r._id }, { status: 'declined', open: false, pinnedIndex: null });
  }
  publishQueue(String(event._id));
  return { refunds };
}

/** Moves earnings from pending to available once the hold period is over. */
export async function releaseDue(now = new Date()) {
  const due = (await Transaction.find({ kind: 'tip', status: 'paid', releasedAt: null, availableAt: { $lte: now } }).limit(500)) as TransactionDoc[];
  for (const t of due)
    await inTransaction(async (s) => {
      const ok = await Transaction.updateOne({ _id: t._id, status: 'paid', releasedAt: null }, { releasedAt: now }, { session: s });
      if (ok.modifiedCount) await post(s, `release:${t._id}`, { type: 'transaction', id: t._id, simulated: t.simulated }, [{ account: 'dj_pending', amount: -t.net, djId: t.djId }, { account: 'dj_available', amount: t.net, djId: t.djId }]);
    });
  return due.length;
}
export const djExists = (id: unknown) => DJ.exists({ _id: id as any });
