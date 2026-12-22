/** The complete journey over real HTTP, WebSocket and a real MongoDB replica set. */
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import path from 'node:path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { io as connect } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { AuditLog, DJ, EmailOutbox, Event, FinancialLedger, PlatformSettings, SongRequest, Subscription, Transaction, User } from '../src/models/index.js';
import { startSocket } from '../src/realtime/socket.js';
import { resetDemo } from '../src/scripts/demo-data.js';
import { UPLOAD_DIR } from '../src/services/storage.js';
import { getProvider } from '../src/services/payments/index.js';
import { expireCheckouts, runSubscriptionJobs } from '../src/services/jobs.js';
import { reconcile } from '../src/services/ledger.js';
import { releaseDue } from '../src/services/transactions.js';
import { hmacHex } from '../src/utils/crypto.js';
import { days } from '../src/utils/time.js';

let rs: MongoMemoryReplSet, http: Server, base: string, key = 0;
const H = { 'x-nextdrop': '1' };
type Agent = ReturnType<typeof request.agent>;
const agent = () => request.agent(base);
const post = (a: Agent, url: string, body: object = {}) => a.post(`/api${url}`).set(H).send(body);
const patch = (a: Agent, url: string, body: object) => a.patch(`/api${url}`).set(H).send(body);
const idem = () => `test-key-${++key}`;

beforeAll(async () => {
  rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(rs.getUri('nextdrop-test'));
  await resetDemo();
  http = createServer(createApp());
  startSocket(http);
  await new Promise<void>((r) => http.listen(0, r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});
afterAll(async () => { http?.close(); await mongoose.disconnect(); await rs?.stop(); });

async function pay(a: Agent, transactionId: string, outcome: 'success' | 'decline' = 'success') {
  const r = await post(a, `/demo/payments/${transactionId}`, { outcome });
  expect(r.status).toBe(200);
  return r.body.status as string;
}
let n = 0;
async function newDj(planCode?: string) {
  const a = agent(), i = ++n;
  const r = await post(a, '/auth/register', { stageName: `Tester ${i}`, email: `tester${i}@example.com`, password: 'correct-horse', phone: `06000000${String(i).padStart(2, '0')}`, city: 'Casablanca', acceptTerms: true });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const mail = await EmailOutbox.findOne({ to: `tester${i}@example.com` }).sort({ createdAt: -1 }).orFail();
  expect((await post(a, '/auth/verify', { token: new URL(mail.link!).searchParams.get('token') })).status).toBe(200);
  if (planCode) {
    const c = await post(a, '/dj/subscription', { planCode, idempotencyKey: idem() });
    expect(await pay(a, c.body.transactionId)).toBe('paid');
  }
  return { a, djId: r.body.dj.id as string, body: r.body };
}
const mailedCode = async () => (await EmailOutbox.findOne({ to: 'admin@demo.nextdrop.dj', subject: /NextDrop/ }).sort({ createdAt: -1, _id: -1 }).orFail()).subject!.match(/\d{6}/)![0];
async function adminSignIn(a: Agent) {
  const r = await post(a, '/auth/login', { email: 'admin@demo.nextdrop.dj', password: 'demo-nextdrop' });
  expect((await post(a, '/auth/login/code', { challenge: r.body.challenge, code: await mailedCode() })).status).toBe(200);
}
async function liveEvent(a: Agent) {
  const e = await post(a, '/dj/events', { name: 'Test Night', venue: 'Club', city: 'Rabat', startsAt: '2026-12-20T22:00' });
  expect(e.status, JSON.stringify(e.body)).toBe(201);
  expect((await post(a, `/dj/events/${e.body.id}/start`)).status).toBe(200);
  return e.body as { id: string; slug: string; url: string };
}
async function guest(slug: string) { const a = agent(); await a.get(`/api/public/events/${slug}`); return a; }
const songs = (a: Agent, id: string) => a.get('/api/dj/live').then((r) => r.body.live.state.queue as any[]);

describe('full journey', () => {
  it('registration → trial → event → QR → requests → tips → earnings → admin → end', async () => {
    const { a: dj, djId, body } = await newDj();
    expect(body.trialGranted).toBe(true);
    expect(body.plan).toMatchObject({ trial: true, code: 'pro', commissionBps: 800, daysLeft: 30 });

    const ev = await liveEvent(dj);
    expect(ev.url).toBe(`${env.PUBLIC_APP_URL}/event/${ev.slug}`);
    const svg = await dj.get(`/api/dj/events/${ev.id}/qr.svg`).buffer(true).parse((r, cb) => { let s = ''; r.on('data', (c) => (s += c)); r.on('end', () => cb(null, s)); });
    expect(svg.body).toContain('<svg');
    const png = await dj.get(`/api/dj/events/${ev.id}/qr.png`).buffer(true);
    expect(png.headers['content-type']).toContain('image/png');

    const g1 = await guest(ev.slug), g2 = await guest(ev.slug), g3 = await guest(ev.slug);
    // Real-time: a venue screen hears about every change.
    const states: any[] = [];
    const socket = connect(base, { transports: ['websocket'] });
    socket.on('state', (s) => states.push(s));
    await new Promise((r) => socket.emit('event:join', ev.slug, r));

    const found = (await g1.get('/api/public/search').query({ q: 'khaled aicha' })).body.tracks;
    expect(found[0]).toMatchObject({ title: 'Aïcha', artist: 'Khaled' });
    const free = await post(g1, `/public/events/${ev.slug}/requests`, { provider: 'demo', trackId: found[0].trackId, nickname: 'Salma', message: 'Pour ma soeur' });
    expect(free.body).toMatchObject({ position: 1, merged: false });
    // Cooldown, then the same song from someone else merges as a vote.
    expect((await post(g1, `/public/events/${ev.slug}/requests`, { provider: 'demo', trackId: 'nd-2' })).body.error.code).toBe('COOLDOWN');
    expect((await post(g2, `/public/events/${ev.slug}/requests`, { provider: 'demo', trackId: found[0].trackId })).body.merged).toBe(true);

    // A paid song does nothing until the payment is confirmed.
    const tip = await post(g3, `/public/events/${ev.slug}/tips`, { amount: 10000, track: { provider: 'demo', trackId: 'nd-50' }, nickname: 'Mehdi', idempotencyKey: idem() });
    expect(tip.status, JSON.stringify(tip.body)).toBe(201);
    expect(await songs(dj, ev.id)).toHaveLength(1);
    expect(await pay(g3, tip.body.transactionId)).toBe('paid');
    let q = await songs(dj, ev.id);
    expect(q.map((s) => [s.track.title, s.tipTotal, s.position])).toEqual([['Blinding Lights', 10000, 1], ['Aïcha', 0, 2]]);

    const tx = await Transaction.findOne({ publicId: tip.body.transactionId }).orFail();
    expect(tx).toMatchObject({ planCode: 'trial', commissionBps: 800, commission: 800, net: 9200, status: 'paid', simulated: true });
    expect((await dj.get('/api/dj/overview')).body).toMatchObject({ balance: { pending: 9200, available: 0 }, all: { gross: 10000, net: 9200 } });

    await new Promise((r) => setTimeout(r, 400));
    expect(states.at(-1).queue[0]).toMatchObject({ track: { title: 'Blinding Lights' }, boosted: true });
    expect(JSON.stringify(states)).not.toContain('Pour ma soeur'); // dedications are for the DJ only
    socket.close();

    const admin = agent();
    await post(admin, '/demo/login', { as: 'admin' });
    const before = (await admin.get('/api/admin/overview')).body.allTime.platformRevenue;
    const more = await post(g2, `/public/events/${ev.slug}/tips`, { amount: 5000, idempotencyKey: idem() });
    await pay(g2, more.body.transactionId);
    expect((await admin.get('/api/admin/overview')).body.allTime.platformRevenue - before).toBe(400);

    const [first] = q;
    for (const action of ['accepted', 'playing', 'played']) expect((await post(dj, `/dj/events/${ev.id}/requests/${first.id}/action`, { action })).status).toBe(200);
    expect((await post(dj, `/dj/events/${ev.id}/end`)).status).toBe(200);
    expect((await post(g1, `/public/events/${ev.slug}/requests`, { provider: 'demo', trackId: 'nd-9' })).body.error.code).toBe('EVENT_NOT_LIVE');

    // Hold period passes, then money can be withdrawn.
    await releaseDue(new Date(Date.now() + days(2)));
    expect((await DJ.findById(djId).orFail()).balance).toMatchObject({ pending: 0, available: 13800 });
    expect(await reconcile()).toMatchObject({ balanced: true });
  });
});

describe('plans', () => {
  it.each([['starter', 1500, 8500], ['pro', 800, 9200], ['elite', 300, 9700]])('%s keeps the right commission on 100 DH', async (plan, commission, net) => {
    const { a, djId } = await newDj(plan);
    const ev = await liveEvent(a), g = await guest(ev.slug);
    const t = await post(g, `/public/events/${ev.slug}/tips`, { amount: 10000, idempotencyKey: idem() });
    await pay(g, t.body.transactionId);
    expect(await Transaction.findOne({ publicId: t.body.transactionId })).toMatchObject({ planCode: plan, commission, net });
    expect((await DJ.findById(djId).orFail()).balance!.pending).toBe(net);
  });

  it('keeps past transactions unchanged when the administrator edits a plan', async () => {
    const { a } = await newDj('pro');
    const ev = await liveEvent(a), g = await guest(ev.slug), admin = agent();
    await post(admin, '/demo/login', { as: 'admin' });
    const t1 = await post(g, `/public/events/${ev.slug}/tips`, { amount: 10000, idempotencyKey: idem() });
    await pay(g, t1.body.transactionId);
    expect((await patch(admin, '/admin/plans/pro', { price: 10900, commissionBps: 1000 })).status).toBe(200);
    const t2 = await post(g, `/public/events/${ev.slug}/tips`, { amount: 10000, idempotencyKey: idem() });
    await pay(g, t2.body.transactionId);
    expect((await Transaction.findOne({ publicId: t1.body.transactionId }))!.commission).toBe(800);
    expect((await Transaction.findOne({ publicId: t2.body.transactionId }))!.commission).toBe(1000);
    await patch(admin, '/admin/plans/pro', { price: 9900, commissionBps: 800 });
  });

  it('enforces Starter limits on the server', async () => {
    const { a } = await newDj('starter');
    let id = '';
    for (let i = 0; i < 5; i++) id = (await post(a, '/dj/events', { name: `Night ${i}`, venue: 'Club', city: 'Rabat', startsAt: '2026-12-20T22:00' })).body.id;
    await a.delete(`/api/dj/events/${id}`).set(H);
    expect((await post(a, '/dj/events', { name: 'Sixth', venue: 'Club', city: 'Rabat', startsAt: '2026-12-20T22:00' })).body.error.code).toBe('EVENT_LIMIT');
    const other = (await a.get('/api/dj/events')).body.items[0].id;
    expect((await a.put(`/api/dj/events/${other}/qr`).set(H).send({ fg: '#3B0A63', bg: '#FFFFFF', shape: 'square', logo: false })).body.error.code).toBe('PLAN_UPGRADE');
    expect((await a.get('/api/dj/analytics')).body.error.code).toBe('PLAN_UPGRADE');
    expect((await a.get('/api/dj/reports.csv')).body.error.code).toBe('PLAN_UPGRADE');
  });

  it('upgrades with credit, schedules downgrades, applies promo codes', async () => {
    const { a, djId } = await newDj('starter');
    const up = await post(a, '/dj/subscription/quote', { planCode: 'elite', promo: 'elite40' });
    expect(up.body).toMatchObject({ action: 'upgrade', listPrice: 19900, discount: 4000 });
    expect(up.body.credit).toBeGreaterThan(4800);
    const c = await post(a, '/dj/subscription', { planCode: 'elite', promo: 'elite40', idempotencyKey: idem() });
    await pay(a, c.body.transactionId);
    expect((await Subscription.findOne({ djId }))!.planCode).toBe('elite');
    expect((await post(a, '/dj/subscription', { planCode: 'pro', idempotencyKey: idem() })).body).toEqual({ scheduled: true });
    expect((await Subscription.findOne({ djId }))).toMatchObject({ planCode: 'elite', nextPlanCode: 'pro' });
  });

  it('gives each DJ one use of a promo code, even when sent many times at once', async () => {
    const { a } = await newDj(), b = await newDj(), admin = agent();
    await post(admin, '/demo/login', { as: 'admin' });
    expect((await post(admin, '/admin/promos', { code: 'ONCEFREE', type: 'percent', value: 100, plans: [] })).status).toBe(201);
    const tries = await Promise.all(Array.from({ length: 6 }, () => post(a, '/dj/subscription', { planCode: 'starter', promo: 'oncefree', idempotencyKey: idem() })));
    expect(tries.filter((r) => r.status === 201)).toHaveLength(1);
    expect(tries.filter((r) => r.body.error?.code === 'PROMO_USED')).toHaveLength(5);
    expect((await post(a, '/dj/subscription/quote', { planCode: 'pro', promo: 'ONCEFREE' })).body.error.code).toBe('PROMO_USED');
    expect((await post(b.a, '/dj/subscription', { planCode: 'starter', promo: 'ONCEFREE', idempotencyKey: idem() })).body).toEqual({ activated: true });
  });

  it('locks events after the trial but keeps earnings, and refuses a second trial', async () => {
    const { a, djId } = await newDj();
    await Subscription.updateOne({ djId }, { trialEndsAt: new Date(Date.now() + days(2.5)) });
    await runSubscriptionJobs(); await runSubscriptionJobs();
    const owner = await User.findOne({ djId }).orFail();
    expect(await EmailOutbox.countDocuments({ to: owner.email, link: /subscription/ })).toBe(1);
    await Subscription.updateOne({ djId }, { trialEndsAt: new Date(Date.now() - 1000) });
    await runSubscriptionJobs();
    expect((await post(a, '/dj/events', { name: 'Late', venue: 'Club', city: 'Rabat', startsAt: '2026-12-20T22:00' })).body.error.code).toBe('SUBSCRIPTION_REQUIRED');
    expect((await a.get('/api/dj/earnings')).status).toBe(200);
    expect((await a.get('/api/dj/withdrawals')).status).toBe(200);
    const again = await post(agent(), '/auth/register', { stageName: 'Again', email: owner.email.replace('@', '+2@'), password: 'correct-horse', phone: '0611111111', city: 'Rabat', acceptTerms: true });
    expect(again.body.trialGranted).toBe(false);
  });
});

describe('payments', () => {
  it('is idempotent, verifies signatures and amounts, and ignores failed payments', async () => {
    const { a, djId } = await newDj('pro');
    const ev = await liveEvent(a), g = await guest(ev.slug), k = idem();
    const body = { amount: 5000, track: { provider: 'demo', trackId: 'nd-2' }, idempotencyKey: k };
    const t = await post(g, `/public/events/${ev.slug}/tips`, body);
    expect((await post(g, `/public/events/${ev.slug}/tips`, body)).body.transactionId).toBe(t.body.transactionId);
    const tx = await Transaction.findOne({ publicId: t.body.transactionId }).orFail();
    const hook = (over: object, sign = true) => {
      const raw = JSON.stringify({ id: 'evt_x', type: 'payment.succeeded', reference: tx.publicId, providerRef: tx.providerRef, amount: 5000, currency: 'MAD', ...over });
      return request(base).post('/api/webhooks/demo').set('content-type', 'application/json').set('x-demo-signature', sign ? hmacHex(env.WEBHOOK_SECRET, raw) : 'nope').send(raw);
    };
    expect((await hook({}, false)).status).toBe(401);
    expect((await hook({ amount: 1 })).status).toBe(400);
    expect(await Promise.all([1, 2, 3, 4, 5].map((i) => hook({ id: `evt_${i % 2}` }).then((r) => r.status)))).toEqual([200, 200, 200, 200, 200]);
    expect((await DJ.findById(djId).orFail()).balance!.pending).toBe(4600);
    expect(await FinancialLedger.countDocuments({ refId: tx._id, account: 'dj_pending' })).toBe(1);

    const bad = await post(g, `/public/events/${ev.slug}/tips`, { amount: 20000, track: { provider: 'demo', trackId: 'nd-3' }, idempotencyKey: idem() });
    expect(await pay(g, bad.body.transactionId, 'decline')).toBe('failed');
    expect(await songs(a, ev.id)).toHaveLength(1);
    const stale = await post(g, `/public/events/${ev.slug}/tips`, { amount: 20000, idempotencyKey: idem() });
    await expireCheckouts(new Date(Date.now() + 3600_000));
    expect((await Transaction.findOne({ publicId: stale.body.transactionId }))!.status).toBe('expired');
  });

  it('adds tips from several guests and refunds them when the DJ declines', async () => {
    const { a, djId } = await newDj('pro');
    const ev = await liveEvent(a);
    for (const amount of [2000, 10000]) { const g = await guest(ev.slug); const t = await post(g, `/public/events/${ev.slug}/tips`, { amount, track: { provider: 'demo', trackId: 'nd-2' }, idempotencyKey: idem() }); await pay(g, t.body.transactionId); }
    const [s] = await songs(a, ev.id);
    expect(s).toMatchObject({ tipTotal: 12000, tipCount: 2 });
    expect((await patch(a, `/dj/events/${ev.id}/settings`, { refundPolicy: 'none' })).body.error.code).toBe('POLICY_LOCKED');
    expect((await post(a, `/dj/events/${ev.id}/requests/${s.id}/action`, { action: 'declined' })).body.refunds).toBe(2);
    expect((await DJ.findById(djId).orFail()).balance!.pending).toBe(0);
    expect((await Event.findById(ev.id))!.stats).toMatchObject({ tips: 0, gross: 0, net: 0 });
    expect(await reconcile()).toMatchObject({ balanced: true });
  });

  it('survives hostile messages on the live connection', async () => {
    const bad = connect(base, { transports: ['websocket'], extraHeaders: { cookie: 'a=%; nd_guest=%E0%A4%A' } });
    await new Promise<void>((r) => bad.on('connect', () => r()));
    bad.emit('event:join', 'demo-live', 'not-a-function');
    bad.emit('event:join', { $ne: null }, 42);
    bad.emit('event:join', 'x'.repeat(500));
    expect(await new Promise((r) => bad.emit('event:join', 'demo-live', r))).toEqual({ ok: true });
    bad.close();
  });

  it('asks an administrator for an emailed code, which works once and resists guessing', async () => {
    const a = agent(), first = await post(a, '/auth/login', { email: 'admin@demo.nextdrop.dj', password: 'demo-nextdrop' });
    expect(first.body).toMatchObject({ codeRequired: true });
    expect(first.headers['set-cookie']).toBeUndefined(); // the password alone opens nothing
    const code = await mailedCode(), wrong = code === '000000' ? '111111' : '000000';
    const guesses = await Promise.all(Array.from({ length: 12 }, () => post(a, '/auth/login/code', { challenge: first.body.challenge, code: wrong })));
    expect(guesses.filter((r) => r.body.error.code === 'BAD_CODE').length).toBeLessThanOrEqual(5);
    expect((await post(a, '/auth/login/code', { challenge: first.body.challenge, code })).status).toBe(400); // used up by the guesses
    await User.updateOne({ email: 'admin@demo.nextdrop.dj' }, { failedLogins: 0, $unset: { lockUntil: 1 } });
    const again = await post(a, '/auth/login', { email: 'admin@demo.nextdrop.dj', password: 'demo-nextdrop' }), body = { challenge: again.body.challenge, code: await mailedCode() };
    expect((await post(a, '/auth/login/code', body)).status).toBe(200);
    expect((await a.get('/api/admin/overview')).status).toBe(200);
    expect((await post(agent(), '/auth/login/code', body)).body.error.code).toBe('CODE_EXPIRED');
  });

  it('closes the demo accounts, whose password is public, once demo mode is off', async () => {
    const signedIn = agent(), login = { email: 'admin@demo.nextdrop.dj', password: 'demo-nextdrop' };
    await adminSignIn(signedIn);
    env.DEMO_MODE = false;
    try {
      expect((await post(agent(), '/auth/login', login)).status).toBe(401);
      expect((await signedIn.get('/api/admin/overview')).status).toBe(401);
    } finally { env.DEMO_MODE = true; }
  });

  it('answers a tip sent several times at once with one payment', async () => {
    const { a } = await newDj('pro'), ev = await liveEvent(a), g = await guest(ev.slug), k = idem();
    const rs = await Promise.all(Array.from({ length: 6 }, () => post(g, `/public/events/${ev.slug}/tips`, { amount: 2000, idempotencyKey: k })));
    expect(rs.map((r) => r.status)).toEqual(Array(6).fill(201));
    expect(new Set(rs.map((r) => r.body.transactionId)).size).toBe(1);
  });

  it('merges simultaneous identical requests into one', async () => {
    const { a } = await newDj('pro');
    const ev = await liveEvent(a), gs = await Promise.all(Array.from({ length: 8 }, () => guest(ev.slug)));
    const rs = await Promise.all(gs.map((g) => post(g, `/public/events/${ev.slug}/requests`, { provider: 'demo', trackId: 'nd-16' })));
    expect(rs.map((r) => r.status)).toEqual(Array(8).fill(201));
    expect(await SongRequest.find({ eventId: ev.id })).toMatchObject([{ votes: 8 }]);
  });
});

describe('withdrawals', () => {
  it('cannot spend the same balance twice and follows a strict status flow', async () => {
    const { a, djId } = await newDj('pro');
    const ev = await liveEvent(a), g = await guest(ev.slug), admin = agent();
    await post(admin, '/demo/login', { as: 'admin' });
    const t = await post(g, `/public/events/${ev.slug}/tips`, { amount: 50000, idempotencyKey: idem() });
    await pay(g, t.body.transactionId);
    await releaseDue(new Date(Date.now() + days(2)));
    const ask = (amount: number, idempotencyKey = idem()) => post(a, '/dj/withdrawals', { amount, idempotencyKey });
    expect((await ask(20000)).body.error.code).toBe('NO_PAYOUT_ACCOUNT');
    const { rib } = (await a.get('/api/dj/payout-account/sample')).body;
    await a.put('/api/dj/payout-account').set(H).send({ holder: 'Test Person', rib });
    expect(JSON.stringify(await DJ.findById(djId).select('+payoutAccount.ribEnc').lean())).not.toContain(rib);
    expect((await ask(5000)).body.error.code).toBe('WITHDRAW_MIN');
    const tries = await Promise.all([ask(40000), ask(40000), ask(40000)]);
    expect(tries.filter((r) => r.status === 201)).toHaveLength(1);
    const p = tries.find((r) => r.status === 201)!.body;
    const move = (status: string) => post(admin, `/admin/withdrawals/${p._id}/status`, { status });
    expect((await move('completed')).status).toBe(409);
    expect((await move('processing')).status).toBe(200);
    expect((await move('failed')).status).toBe(200);
    expect((await move('completed')).status).toBe(409);
    expect((await DJ.findById(djId).orFail()).balance).toMatchObject({ available: 46000, reserved: 0 });
    expect(await reconcile()).toMatchObject({ balanced: true });
  });
});

describe('access', () => {
  it('keeps roles and accounts apart', async () => {
    const { a } = await newDj('pro'), other = await newDj('pro');
    const ev = await liveEvent(other.a);
    expect((await a.get('/api/admin/overview')).status).toBe(403);
    expect((await agent().get('/api/dj/overview')).status).toBe(401);
    expect((await a.get(`/api/dj/events/${ev.id}`)).status).toBe(404);
    expect((await a.post('/api/dj/events').send({})).body.error.code).toBe('CSRF');
    expect((await a.get('/api/dj/requests').query({ q: '.*(' })).status).toBe(200);
    // Sign-up fields the form does not have are ignored, and database operators are refused.
    const sneaky = await post(agent(), '/auth/register', { stageName: 'Sneaky', email: 'sneaky@example.com', password: 'correct-horse', phone: '0600000999', city: 'Casablanca', acceptTerms: true, role: 'admin', commissionBps: 0 });
    expect(sneaky.body.user.role).toBe('dj');
    expect((await post(agent(), '/auth/login', { email: { $ne: null }, password: { $ne: null } })).status).toBe(400);
    // The demo inbox never shows another person's links.
    await post(agent(), '/auth/forgot', { email: 'sneaky@example.com' });
    await post(agent(), '/auth/forgot', { email: 'pro@demo.nextdrop.dj' });
    const box = (await agent().get('/api/demo/outbox')).body.items.map((m: { to: string }) => m.to);
    expect(box).toContain('pro@demo.nextdrop.dj');
    expect(box).not.toContain('sneaky@example.com');
  });
  it('lets a blocked guest see nothing new and ends sessions on suspension', async () => {
    const { a, djId } = await newDj('elite');
    const ev = await liveEvent(a), g = await guest(ev.slug), admin = agent();
    await post(g, `/public/events/${ev.slug}/requests`, { provider: 'demo', trackId: 'nd-4' });
    const [s] = await songs(a, ev.id);
    await post(a, `/dj/events/${ev.id}/requests/${s.id}/block`);
    expect((await post(g, `/public/events/${ev.slug}/tips`, { amount: 5000, idempotencyKey: idem() })).body.error.code).toBe('GUEST_BLOCKED');
    // Team members run the night but never see the money.
    await post(a, '/dj/team', { email: 'helper@example.com' });
    const link = new URL((await EmailOutbox.findOne({ to: 'helper@example.com' }).orFail()).link!);
    const helper = agent();
    expect((await post(helper, '/auth/reset', { token: link.searchParams.get('token'), password: 'helper-pass-1' })).status).toBe(200);
    expect((await helper.get('/api/dj/live')).status).toBe(200);
    expect((await helper.get('/api/dj/earnings')).body.error.code).toBe('OWNER_ONLY');
    await post(admin, '/demo/login', { as: 'admin' });
    await post(admin, `/admin/djs/${djId}/status`, { status: 'suspended', reason: 'test' });
    expect((await post(a, '/dj/events', {})).body.error.code).toBe('ACCOUNT_SUSPENDED');
  });
  it('respects live controls', async () => {
    const { a } = await newDj('pro');
    const ev = await liveEvent(a), g = await guest(ev.slug);
    const set = (b: object) => patch(a, `/dj/events/${ev.id}/settings`, b);
    const ask = (trackId = 'nd-11') => post(g, `/public/events/${ev.slug}/requests`, { provider: 'demo', trackId });
    await set({ blockExplicit: true }); expect((await ask()).body.error.code).toBe('EXPLICIT_BLOCKED');
    await set({ freeRequests: false }); expect((await ask('nd-2')).body.error.code).toBe('FREE_DISABLED');
    await set({ minTip: 5000 }); expect((await post(g, `/public/events/${ev.slug}/tips`, { amount: 2000, track: { provider: 'demo', trackId: 'nd-2' }, idempotencyKey: idem() })).body.error.code).toBe('TIP_TOO_LOW');
    await set({ requestsPaused: true }); expect((await ask('nd-2')).body.error.code).toBe('REQUESTS_PAUSED');
  });
  it('seeds a balanced demo ledger and deletes accounts cleanly', async () => {
    expect((await PlatformSettings.findById('platform'))!.trialDays).toBe(30);
    const { a, djId } = await newDj();
    expect((await a.delete('/api/dj/account').set(H).send({ password: 'wrong' })).status).toBe(400);
    expect((await a.delete('/api/dj/account').set(H).send({ password: 'correct-horse' })).status).toBe(200);
    expect((await DJ.findById(djId))!.stageName).toBe('Deleted DJ');
    expect((await a.get('/api/auth/me')).status).toBe(401);
    expect(await reconcile()).toMatchObject({ balanced: true, net: 0 });
  });
});

describe('account, team and images', () => {
  const cookie = (r: { headers: Record<string, any> }) => String(r.headers['set-cookie']?.find((c: string) => c.startsWith('nd_session='))).split(';')[0];
  const photo = (w = 900, h = 600) => sharp({ create: { width: w, height: h, channels: 3, background: '#8B5CF6' } }).jpeg().withExif({ IFD0: { Copyright: 'secret-place' } }).toBuffer();
  const upload = (a: Agent, url: string, buf: Buffer, name = 'a.jpg') => a.post(`/api/dj/images/${url}`).set(H).attach('file', buf, name);
  const onDisk = (url: string) => fs.existsSync(path.join(UPLOAD_DIR, path.basename(url)));
  async function helperOf(a: Agent) {
    const email = `helper${++n}@example.com`;
    expect((await post(a, '/dj/team', { email })).status).toBe(201);
    const token = new URL((await EmailOutbox.findOne({ to: email }).orFail()).link!).searchParams.get('token');
    const h = agent(), r = await post(h, '/auth/reset', { token, password: 'helper-pass-1' });
    expect(r.status).toBe(200);
    return { h, email, token, id: r.body.user.id as string, cookie: cookie(r) };
  }
  const listen = async (c: string) => {
    const s = connect(base, { transports: ['websocket'], reconnection: false, extraHeaders: { cookie: c } }), got: [string, any][] = [];
    s.onAny((e, d) => got.push([e, d]));
    await new Promise((r) => s.on('connect', () => r(0)));
    await new Promise((r) => setTimeout(r, 150));
    return { s, got };
  };

  it('changes the password, ends other sessions and keeps this one', async () => {
    const { a } = await newDj(), mail = `tester${n}@example.com`, other = agent();
    const signedIn = await post(other, '/auth/login', { email: mail, password: 'correct-horse' });
    const live = await listen(cookie(signedIn));
    expect((await post(a, '/auth/password', { current: 'nope-nope', password: 'brand-new-pass' })).body.error.code).toBe('BAD_PASSWORD');
    expect((await post(a, '/auth/password', { current: 'correct-horse', password: 'short' })).status).toBe(400);
    expect((await post(a, '/auth/password', { current: 'correct-horse', password: 'brand-new-pass' })).status).toBe(200);
    expect((await a.get('/api/auth/me')).status).toBe(200);
    expect((await other.get('/api/auth/me')).status).toBe(401);
    await expect.poll(() => live.s.connected).toBe(false);
    expect((await post(agent(), '/auth/login', { email: mail, password: 'correct-horse' })).status).toBe(401);
    expect((await post(agent(), '/auth/login', { email: mail, password: 'brand-new-pass' })).status).toBe(200);
  });

  it('lets the team run the night without seeing earnings', async () => {
    const { a } = await newDj('elite'), ev = await liveEvent(a), { h, token, id, cookie: c } = await helperOf(a), live = await listen(c);
    expect((await post(agent(), '/auth/reset', { token, password: 'again-again' })).body.error.code).toBe('LINK_EXPIRED');
    const g = await guest(ev.slug), t = await post(g, `/public/events/${ev.slug}/tips`, { amount: 5000, idempotencyKey: idem() });
    expect(await pay(g, t.body.transactionId)).toBe('paid');
    await expect.poll(() => live.got.filter(([e]) => e === 'dj:state' || e === 'tip').length).toBeGreaterThan(1);
    const answers = [await h.get('/api/dj/live'), await h.get('/api/dj/events'), await h.get(`/api/dj/events/${ev.id}`)];
    for (const r of answers) { expect(r.status).toBe(200); expect(JSON.stringify(r.body)).not.toMatch(/"(net|gross)"/); }
    expect(JSON.stringify(live.got)).not.toMatch(/"(net|gross)"/);
    expect(live.got.some(([e]) => e === 'notification')).toBe(false);
    expect((await h.get('/api/dj/notifications')).body.error.code).toBe('OWNER_ONLY');
    expect((await a.get('/api/dj/live')).body.live.state.stats.net).toBeGreaterThan(0);
    expect((await upload(h, 'avatar', await photo())).body.error.code).toBe('OWNER_ONLY');
    expect((await upload(h, `cover?eventId=${ev.id}`, await photo())).status).toBe(200);
    // Removing a teammate cuts access and live updates at once.
    expect((await a.delete(`/api/dj/team/${id}`).set(H)).status).toBe(200);
    await expect.poll(() => live.s.connected).toBe(false);
    expect((await h.get('/api/dj/live')).status).toBe(401);
  });

  it('limits the team to the plan', async () => {
    const { a, djId } = await newDj('elite'), { h } = await helperOf(a);
    expect((await post(a, '/dj/team', { email: `tester${n - 1}@example.com` })).body.error.code).toBe('EMAIL_TAKEN');
    const { max } = (await a.get('/api/dj/team')).body;
    for (let i = 1; i < max; i++) await post(a, '/dj/team', { email: `seat${i}@example.com` });
    expect((await post(a, '/dj/team', { email: 'onemore@example.com' })).body.error.code).toBe('TEAM_FULL');
    await Subscription.updateOne({ djId }, { planCode: 'starter' });
    expect((await h.get('/api/dj/live')).body.error.code).toBe('PLAN_UPGRADE');
    expect((await a.get('/api/dj/live')).status).toBe(200);
  });

  it('checks, cleans and replaces images', async () => {
    const { a } = await newDj('elite'), ev = await liveEvent(a);
    expect((await upload(a, 'avatar', Buffer.from('<svg onload="x()"/>'), 'a.png')).body.error.code).toBe('BAD_IMAGE');
    expect((await upload(a, 'avatar', Buffer.alloc(6 * 1024 * 1024))).body.error.code).toBe('FILE_TOO_LARGE');
    expect((await a.post('/api/dj/images/avatar').set(H).attach('other', await photo(), 'a.jpg')).status).toBe(400);
    const one = (await upload(a, 'avatar', await photo())).body.url as string;
    const file = await sharp(path.join(UPLOAD_DIR, path.basename(one))).metadata();
    expect(file).toMatchObject({ format: 'webp', width: 512, height: 512 }); expect(file.exif).toBeUndefined();
    const two = (await upload(a, 'avatar', await photo())).body.url as string;
    await expect.poll(() => onDisk(one)).toBe(false); expect(onDisk(two)).toBe(true);
    // A copied event shares its cover: replacing one must not break the other.
    const cover = (await upload(a, `cover?eventId=${ev.id}`, await photo(2000, 1200))).body.url as string;
    const copy = (await post(a, `/dj/events/${ev.id}/duplicate`)).body;
    expect(copy.coverUrl).toBe(cover);
    await upload(a, `cover?eventId=${ev.id}`, await photo()); await new Promise((r) => setTimeout(r, 200));
    expect(onDisk(cover)).toBe(true);
    const last = (await upload(a, `cover?eventId=${copy.id}`, await photo())).body.url as string;
    await expect.poll(() => onDisk(cover)).toBe(false); expect(onDisk(last)).toBe(true);
  });

  it('erases personal data when an account is deleted', async () => {
    const { a, djId } = await newDj('elite'), mail = `tester${n}@example.com`, { h, email } = await helperOf(a);
    const avatar = (await upload(a, 'avatar', await photo())).body.url as string;
    expect((await a.delete('/api/dj/account').set(H).send({ password: 'wrong' })).body.error.code).toBe('BAD_PASSWORD');
    expect((await a.delete('/api/dj/account').set(H).send({ password: 'correct-horse' })).status).toBe(200);
    expect((await h.get('/api/dj/live')).status).toBe(401);
    await expect.poll(() => onDisk(avatar)).toBe(false);
    const left = JSON.stringify([await AuditLog.find().lean(), await EmailOutbox.find().lean(), await User.find().lean(), await DJ.findById(djId).lean()]);
    expect(left).not.toContain(`"${mail}"`); expect(left).not.toContain(email);
    expect((await post(agent(), '/auth/login', { email: mail, password: 'correct-horse' })).status).toBe(401);
  });
});

/** YouCan Pay is replaced by a stand-in that follows its public documentation. Real calls need an account. */
describe('subscriptions through YouCan Pay', () => {
  const calls: { url: string; body: URLSearchParams; auth?: string }[] = [];
  let remote: Record<string, any> = {}, refuse = false, refunds = 0;
  const realFetch = globalThis.fetch;
  const use = (key: string) => Object.assign(env, { SUBSCRIPTION_PROVIDER: 'youcanpay', YOUCANPAY_PRIVATE_KEY: key });
  const SANDBOX = 'pri_sandbox_test-key-123', LIVE = 'pri_live-test-key-123';
  beforeAll(() => {
    vi.stubGlobal('fetch', async (input: any, init: any = {}) => {
      const url = String(input);
      if (!url.startsWith('https://youcanpay.com/')) return realFetch(input, init);
      const body = new URLSearchParams(init.body), json = (b: object, status = 200) => new Response(JSON.stringify(b), { status });
      calls.push({ url, body, auth: init.headers?.authorization });
      if (refuse) return json({ success: false, message: 'account not found' }, 404);
      if (url.endsWith('/api/tokenize')) { const id = `yc_${calls.length}`; remote[id] = { id, status: 'pending', order_id: body.get('order_id'), amount: { amount: (Number(body.get('amount')) / 100).toFixed(2), currency: 'MAD' }, amount_refunded: { amount: '0.00' } }; return json({ transaction_id: id, token: { id: `token_${id}` } }); }
      if (url.endsWith('/refunds')) { refunds++; const t = remote[body.get('transaction_id')!]; t.is_fully_refunded = true; t.refunds = [{ id: 're_1' }]; return json({ id: 're_1', status: 'pending' }); }
      return json(remote[url.split('/transactions/')[1].split('?')[0]] ?? {}, 200);
    });
  });
  afterAll(() => { vi.unstubAllGlobals(); Object.assign(env, { SUBSCRIPTION_PROVIDER: 'demo', YOUCANPAY_PRIVATE_KEY: undefined }); });

  const buy = async (a: Agent, planCode = 'pro') => { const r = await post(a, '/dj/subscription', { planCode, idempotencyKey: idem() }); expect(r.status, JSON.stringify(r.body)).toBe(201); return { ...r.body, tx: await Transaction.findOne({ publicId: r.body.transactionId }).orFail() }; };
  const hook = (tx: any, over: any = {}, signWith = env.YOUCANPAY_PRIVATE_KEY!) => {
    const { event = 'transaction.paid', sandbox = true, id = `wh_${++key}`, ...t } = over;
    const raw = JSON.stringify({ id, event_name: event, sandbox, payload: { transaction: { id: tx.providerRef, amount: String(tx.amount), currency: 'MAD', order_id: tx.publicId, ...t }, payment_method: { name: 'credit_card', card: { brand: 'VISA', last_digits: '4242' } } } });
    return request(base).post('/api/webhooks/youcanpay').set('content-type', 'application/json').set('x-youcanpay-signature', hmacHex(signWith, raw)).send(raw);
  };
  const plan = async (a: Agent) => { const s = (await a.get('/api/dj/subscription')).body; return `${s.subscription.status}:${s.subscription.planCode}`; };

  it('sends the payer to the hosted page with the server price, and activates only on a genuine notification', async () => {
    use(SANDBOX);
    const { a } = await newDj(), { redirectUrl, tx } = await buy(a), sent = calls.at(-1)!;
    expect(redirectUrl).toBe(`https://youcanpay.com/sandbox/payment-form/token_${tx.providerRef}?lang=fr`);
    expect([sent.url, sent.body.get('amount'), sent.body.get('currency'), sent.body.get('order_id')]).toEqual(['https://youcanpay.com/sandbox/api/tokenize', '9900', 'MAD', tx.publicId]);
    expect(tx.simulated).toBe(true);
    const status = await a.get(`/api/public/payments/${tx.publicId}`);
    expect(JSON.stringify(status.body)).not.toContain('pri_');
    const before = await plan(a);
    expect((await post(a, `/demo/payments/${tx.publicId}`, { outcome: 'success' })).status).toBe(404);
    expect((await hook(tx, {}, 'pri_sandbox_someone-else')).status).toBe(401);
    expect((await hook(tx, { amount: '100' })).status).toBe(400);
    expect((await hook(tx, { currency: 'USD' })).status).toBe(400);
    expect((await hook(tx, { sandbox: false })).status).toBe(400);
    expect((await hook(tx, { order_id: 'TX-UNKNOWN' })).status).toBe(404);
    expect((await hook(tx, { event: 'withdrawal.created' })).status).toBe(200);
    expect(await plan(a)).toBe(before);
    expect((await hook(tx, { event: 'transaction.failed' })).status).toBe(200);
    expect((await Transaction.findById(tx._id))!.status).toBe('failed');
    // The payer tries another card on the same page; the notification arrives twice.
    for (const id of ['wh_paid', 'wh_paid', 'wh_paid_again']) expect((await hook(tx, { id })).status).toBe(200);
    expect(await plan(a)).toBe('active:pro');
    expect(await FinancialLedger.countDocuments({ refId: tx._id })).toBe(2); // one entry on each side, once
  });

  it('reports an unavailable provider without charging, and rejects notifications when it is not in use', async () => {
    use(SANDBOX);
    const { a } = await newDj();
    refuse = true;
    const r = await post(a, '/dj/subscription', { planCode: 'pro', idempotencyKey: idem() });
    refuse = false;
    expect([r.status, r.body.error?.code ?? r.body.code]).toEqual([502, 'PAYMENT_UNAVAILABLE']);
    expect(JSON.stringify(r.body)).not.toContain('pri_');
    const { tx } = await buy(a);
    env.SUBSCRIPTION_PROVIDER = 'demo';
    expect((await hook(tx)).status).toBe(404);
  });

  it('gives no credit for simulated money, finds a payment whose notification was lost, and refunds once', async () => {
    use(SANDBOX);
    const { a } = await newDj(), first = await buy(a, 'starter');
    await hook(first.tx);
    use(LIVE);
    expect((await post(a, '/dj/subscription/quote', { planCode: 'elite' })).body).toMatchObject({ credit: 0, total: 19900 });
    const { tx, redirectUrl } = await buy(a, 'elite');
    expect(redirectUrl).toMatch(/^https:\/\/youcanpay\.com\/payment-form\//);
    expect(tx.simulated).toBe(false);
    expect((await hook(tx, { sandbox: true })).status).toBe(400);
    remote[tx.providerRef!].status = 'paid';
    await expireCheckouts(new Date(Date.now() + 31 * 60_000));
    expect(await plan(a)).toBe('active:elite');
    expect(calls.at(-1)!.auth ?? calls.find((c) => c.auth)!.auth).toBe(`Basic ${Buffer.from(`${LIVE}:`).toString('base64')}`);
    const refund = () => getProvider('youcanpay').refund({ providerRef: tx.providerRef!, amount: tx.amount, idempotencyKey: 'x' });
    expect(await refund()).toEqual({ providerRef: 're_1' });
    expect(await refund()).toEqual({ providerRef: 're_1' });
    expect(refunds).toBe(1);
  });
});
