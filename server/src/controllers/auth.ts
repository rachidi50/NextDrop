import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import { inTransaction } from '../config/db.js';
import { isClosedDemoAccount, parse, SESSION_COOKIE, signIn, signOut, userFromToken } from '../middleware/index.js';
import { AuditLog, DJ, Event, EmailOutbox, getSettings, Notification, PromoRedemption, Payout, Refund, SongRequest, Subscription, Transaction, TrialClaim, User, type UserDoc } from '../models/index.js';
import { dropConnections } from '../realtime/socket.js';
import { audit } from '../services/audit.js';
import { sendMail } from '../services/mailer.js';
import { dropImages } from '../services/storage.js';
import { getEntitlement } from '../services/subscriptions.js';
import { CITIES, LOCALES } from '../utils/constants.js';
import { pepperHash, randomToken, safeEqual, sha256 } from '../utils/crypto.js';
import { AppError, badRequest, conflict, forbidden } from '../utils/errors.js';
import { days } from '../utils/time.js';

const password = z.string().min(8, 'Use at least 8 characters').max(72);
const email = z.email().max(120).transform((e) => e.toLowerCase().trim());
const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', 'yopmail.com', 'yopmail.fr', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com']);

/** you+trial2@gmail.com and y.o.u@gmail.com are the same inbox. */
export function canonicalEmail(e: string) {
  let [local, domain] = e.split('@');
  local = local.split('+')[0];
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}
/** 06…, +2126…, 002126… -> +2126… */
export function normalizePhone(p: string): string | null {
  const d = p.replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (/^0[5-7]\d{8}$/.test(d)) return `+212${d.slice(1)}`;
  if (/^\+212[5-7]\d{8}$/.test(d)) return d;
  if (/^\+(?!212)\d{8,14}$/.test(d)) return d;
  return null;
}

async function sendVerification(user: UserDoc) {
  const token = randomToken();
  await User.updateOne({ _id: user._id }, { verifyTokenHash: sha256(token), verifyExpires: new Date(Date.now() + days(1)) });
  await sendMail(user.email, 'verify', user.locale!, `/verify?token=${token}`);
}

export async function register(req: Request, res: Response) {
  const b = parse(z.object({ stageName: z.string().trim().min(2).max(60), email, password, phone: z.string().max(25), city: z.enum(CITIES), locale: z.enum(LOCALES).default('fr'), acceptTerms: z.literal(true) }), req.body);
  const settings = await getSettings();
  if (!settings.signupsOpen) throw forbidden('SIGNUPS_CLOSED', 'New registrations are closed for now');
  const phone = normalizePhone(b.phone);
  if (!phone) throw badRequest('BAD_PHONE', 'Enter a valid phone number');
  if (DISPOSABLE.has(b.email.split('@')[1])) throw badRequest('DISPOSABLE_EMAIL', 'Use a permanent email address');
  if (await User.exists({ email: b.email })) throw conflict('EMAIL_TAKEN', 'An account already uses this email');

  const emailHash = pepperHash(canonicalEmail(b.email)), phoneHash = pepperHash(phone), ipHash = pepperHash(req.ip ?? '');
  const [claimed, fromIp] = await Promise.all([
    TrialClaim.exists({ $or: [{ emailHash }, { phoneHash }] }),
    TrialClaim.countDocuments({ ipHash, createdAt: { $gte: new Date(Date.now() - days(30)) } }),
  ]);
  // A repeat visitor can still open an account, only without a second free trial.
  const trial = settings.trialDays > 0 && !claimed && (fromIp < settings.trialsPerIp || env.DEMO_MODE);
  const passwordHash = await bcrypt.hash(b.password, 12);
  const user = await inTransaction(async (s) => {
    const userId = new mongoose.Types.ObjectId(), djId = new mongoose.Types.ObjectId();
    const [u] = await User.create([{ _id: userId, djId, email: b.email, passwordHash, role: 'dj', name: b.stageName, locale: b.locale, termsAcceptedAt: new Date(), lastLoginAt: new Date() }], { session: s });
    await DJ.create([{ _id: djId, userId, stageName: b.stageName, city: b.city, phone }], { session: s });
    const now = new Date();
    await Subscription.create([{ djId, planCode: trial ? settings.trialPlanCode : 'starter', status: trial ? 'trialing' : 'expired', trialEndsAt: trial ? new Date(+now + days(settings.trialDays)) : undefined, simulated: false }] as any, { session: s });
    if (trial) await TrialClaim.create([{ emailHash, phoneHash, ipHash }], { session: s });
    return u as UserDoc;
  });
  await sendVerification(user);
  signIn(res, user as any);
  req.user = user;
  await audit(req, 'auth.register', { type: 'dj', id: user.djId }, { trial });
  res.status(201).json({ ...(await me(user)), trialGranted: trial });
}

const DUMMY = bcrypt.hashSync('timing-equaliser', 12);
export async function login(req: Request, res: Response) {
  const b = parse(z.object({ email, password: z.string().max(72) }), req.body);
  const user = (await User.findOne({ email: b.email }).select('+passwordHash')) as (UserDoc & { passwordHash?: string }) | null;
  const bad = new AppError(401, 'BAD_CREDENTIALS', 'Email or password is incorrect');
  if (user?.lockUntil && user.lockUntil > new Date()) throw new AppError(429, 'LOCKED', 'Too many attempts. Try again in 15 minutes.');
  const ok = await bcrypt.compare(b.password, user?.passwordHash ?? DUMMY);
  if (user && isClosedDemoAccount(user.email!)) throw bad;
  if (!user || !ok || !user.passwordHash) {
    if (user) {
      const n = (user.failedLogins ?? 0) + 1;
      await User.updateOne({ _id: user._id }, n >= 8 ? { failedLogins: 0, lockUntil: new Date(Date.now() + 15 * 60_000) } : { failedLogins: n });
    }
    throw bad;
  }
  if (user.status !== 'active') throw forbidden('ACCOUNT_SUSPENDED', 'This account is suspended');
  // An administrator needs a second proof. Wrong codes count like wrong passwords, so only a right code clears the count.
  if (user.role === 'admin') return void res.json(await sendLoginCode(user));
  await finishLogin(req, res, user);
}
const LOGIN_CODE_TRIES = 5;
async function sendLoginCode(user: UserDoc) {
  const code = String(crypto.randomInt(1_000_000)).padStart(6, '0'), challenge = randomToken();
  await User.updateOne({ _id: user._id }, { loginChallengeHash: sha256(challenge), loginCodeHash: pepperHash(code), loginCodeExpires: new Date(Date.now() + 10 * 60_000), loginCodeTries: 0 });
  await sendMail(user.email!, 'code', user.locale!, '/login', { code });
  return { codeRequired: true, challenge };
}
export async function loginCode(req: Request, res: Response) {
  const b = parse(z.object({ challenge: z.string().min(10).max(200), code: z.string().trim().regex(/^\d{6}$/) }), req.body);
  // The try is counted before the code is compared: guesses sent all at once cannot get past the limit.
  const user = (await User.findOneAndUpdate(
    { loginChallengeHash: sha256(b.challenge), loginCodeExpires: { $gt: new Date() }, loginCodeTries: { $lt: LOGIN_CODE_TRIES }, status: 'active' },
    { $inc: { loginCodeTries: 1 } }, { returnDocument: 'after' }).select('+loginCodeHash')) as (UserDoc & { loginCodeHash?: string }) | null;
  if (!user || isClosedDemoAccount(user.email!)) throw badRequest('CODE_EXPIRED', 'This code has expired. Sign in again.');
  if (user.lockUntil && user.lockUntil > new Date()) throw new AppError(429, 'LOCKED', 'Too many attempts. Try again in 15 minutes.');
  if (!safeEqual(pepperHash(b.code), user.loginCodeHash ?? '')) {
    const n = (user.failedLogins ?? 0) + 1;
    await User.updateOne({ _id: user._id }, n >= 8 ? { failedLogins: 0, lockUntil: new Date(Date.now() + 15 * 60_000) } : { $inc: { failedLogins: 1 } });
    throw badRequest('BAD_CODE', 'This code is not correct');
  }
  // Used once: of two identical requests only one signs in.
  const used = await User.updateOne({ _id: user._id, loginChallengeHash: sha256(b.challenge) }, { $unset: { loginChallengeHash: 1, loginCodeHash: 1, loginCodeExpires: 1, loginCodeTries: 1 } });
  if (!used.modifiedCount) throw badRequest('CODE_EXPIRED', 'This code has expired. Sign in again.');
  await finishLogin(req, res, user);
}
async function finishLogin(req: Request, res: Response, user: UserDoc) {
  await User.updateOne({ _id: user._id }, { failedLogins: 0, lastLoginAt: new Date(), $unset: { lockUntil: 1 } });
  signIn(res, user as any);
  req.user = user;
  if (user.role === 'admin') await audit(req, 'auth.admin_login');
  res.json(await me(user));
}
export const logout = (_req: Request, res: Response) => { signOut(res); res.json({ ok: true }); };

export async function me(user: UserDoc) {
  const base = { user: { id: String(user._id), email: user.email, role: user.role, name: user.name, locale: user.locale, emailVerified: !!user.emailVerifiedAt } };
  if (user.role === 'admin' || !user.djId) return base;
  const dj = await DJ.findById(user.djId).orFail();
  const e = await getEntitlement(dj._id);
  return {
    ...base,
    dj: { id: String(dj._id), stageName: dj.stageName, city: dj.city, bio: dj.bio, genres: dj.genres, avatarUrl: dj.avatarUrl, logoUrl: dj.logoUrl, socials: dj.socials, accent: dj.accent, phone: user.role === 'dj' ? dj.phone : undefined, status: dj.status, isDemo: dj.isDemo, defaults: dj.defaults, blacklist: dj.blacklist },
    plan: { code: e.plan.code, name: e.plan.name, trial: e.trial, active: e.active, daysLeft: e.daysLeft, endsAt: e.endsAt, commissionBps: e.commissionBps, features: e.plan.features, limits: e.plan.limits, cancelAtPeriodEnd: e.sub.cancelAtPeriodEnd, nextPlanCode: e.sub.nextPlanCode, status: e.active ? e.sub.status : 'expired' },
  };
}
export const getMe = async (req: Request, res: Response) => res.json(await me(req.user!));

export async function verifyEmail(req: Request, res: Response) {
  const { token } = parse(z.object({ token: z.string().min(10).max(200) }), req.body);
  const u = await User.findOneAndUpdate({ verifyTokenHash: sha256(token), verifyExpires: { $gt: new Date() } }, { emailVerifiedAt: new Date(), $unset: { verifyTokenHash: 1, verifyExpires: 1 } });
  if (!u) throw badRequest('LINK_EXPIRED', 'This link has expired or was already used');
  res.json({ ok: true });
}
export async function resendVerification(req: Request, res: Response) {
  if (!req.user!.emailVerifiedAt) await sendVerification(req.user!);
  res.json({ ok: true });
}
export async function forgot(req: Request, res: Response) {
  const b = parse(z.object({ email }), req.body);
  const u = await User.findOne({ email: b.email, status: 'active' });
  if (u && !isClosedDemoAccount(u.email!)) {
    const token = randomToken();
    await User.updateOne({ _id: u._id }, { resetTokenHash: sha256(token), resetExpires: new Date(Date.now() + 3600_000) });
    await sendMail(u.email, 'reset', u.locale!, `/reset?token=${token}`);
  }
  res.json({ ok: true }); // same answer either way: do not reveal who has an account
}
export async function reset(req: Request, res: Response) {
  const b = parse(z.object({ token: z.string().min(10).max(200), password }), req.body);
  const passwordHash = await bcrypt.hash(b.password, 12);
  const u = await User.findOneAndUpdate(
    { resetTokenHash: sha256(b.token), resetExpires: { $gt: new Date() }, status: { $in: ['active', 'invited'] } },
    { passwordHash, status: 'active', emailVerifiedAt: new Date(), failedLogins: 0, $inc: { tokenVersion: 1 }, $unset: { resetTokenHash: 1, resetExpires: 1, lockUntil: 1 } }, { returnDocument: 'after' });
  if (!u) throw badRequest('LINK_EXPIRED', 'This link has expired or was already used');
  signIn(res, u as any);
  res.json(await me(u as UserDoc));
  dropConnections([u._id]);
}
export async function changePassword(req: Request, res: Response) {
  const b = parse(z.object({ current: z.string(), password }), req.body);
  const u = await User.findById(req.user!._id).select('+passwordHash').orFail();
  if (!(await bcrypt.compare(b.current, u.passwordHash ?? DUMMY))) throw badRequest('BAD_PASSWORD', 'Current password is incorrect');
  u.set({ passwordHash: await bcrypt.hash(b.password, 12), tokenVersion: u.tokenVersion! + 1 });
  await u.save();
  signIn(res, u as any);
  await audit(req, 'auth.password_changed');
  res.json({ ok: true });
  dropConnections([u._id]); // other devices; this browser reconnects with its new cookie
}
export async function setLocale(req: Request, res: Response) {
  const { locale } = parse(z.object({ locale: z.enum(LOCALES) }), req.body);
  await User.updateOne({ _id: req.user!._id }, { locale });
  res.json({ ok: true });
}

/** Privacy: everything we hold about the DJ, as JSON. */
export async function exportData(req: Request, res: Response) {
  const djId = req.user!.djId!;
  const [dj, events, requests, transactions, payouts, subscription] = await Promise.all([
    DJ.findById(djId).lean(), Event.find({ djId }).lean(), SongRequest.find({ djId }).select('-guestIds').lean(), Transaction.find({ djId }).select('-idempotencyKey').lean(), Payout.find({ djId }).lean(), Subscription.findOne({ djId }).lean(),
  ]);
  await audit(req, 'privacy.export');
  res.attachment('nextdrop-data.json').json({ exportedAt: new Date(), user: { email: req.user!.email, name: req.user!.name, locale: req.user!.locale }, dj, subscription, events, requests, transactions, payouts });
}
/** Removes personal data. Financial records stay, linked to an anonymous profile. */
export async function deleteAccount(req: Request, res: Response) {
  const b = parse(z.object({ password: z.string() }), req.body);
  const u = await User.findById(req.user!._id).select('+passwordHash').orFail();
  if (!(await bcrypt.compare(b.password, u.passwordHash ?? DUMMY))) throw badRequest('BAD_PASSWORD', 'Current password is incorrect');
  const dj = await DJ.findById(u.djId).orFail();
  if (dj.balance!.pending + dj.balance!.available + dj.balance!.reserved !== 0) throw conflict('BALANCE_NOT_EMPTY', 'Withdraw your balance before deleting your account');
  if (await Event.exists({ djId: dj._id, status: 'live' })) throw conflict('EVENT_LIVE', 'End your live event first');
  const team = await User.find({ djId: dj._id, role: 'team' }, { email: 1 }), people = [u, ...team], ids = people.map((x) => x._id), emails = people.map((x) => x.email);
  const images = [dj.avatarUrl, dj.logoUrl, ...(await Event.distinct('coverUrl', { djId: dj._id }))];
  await inTransaction(async (s) => {
    const gone = `deleted-${u._id}@deleted.invalid`;
    await User.updateOne({ _id: u._id }, { $set: { email: gone, name: 'Deleted', status: 'deleted' }, $inc: { tokenVersion: 1 }, $unset: { passwordHash: 1 } }, { session: s });
    await User.deleteMany({ djId: dj._id, role: 'team' }, { session: s });
    await DJ.updateOne({ _id: dj._id }, { $set: { stageName: 'Deleted DJ', bio: '', status: 'deleted', socials: {}, genres: [], blockedGuests: [] }, $unset: { phone: 1, avatarUrl: 1, logoUrl: 1, payoutAccount: 1 } }, { session: s });
    await Event.updateMany({ djId: dj._id }, { $set: { deletedAt: new Date() }, $unset: { coverUrl: 1 } }, { session: s });
    await Subscription.updateOne({ djId: dj._id }, { status: 'expired', canceledAt: new Date() }, { session: s });
    await Notification.deleteMany({ djId: dj._id }, { session: s });
    await PromoRedemption.deleteMany({ djId: dj._id }, { session: s });
    await Payout.updateMany({ djId: dj._id }, { $unset: { accountHolder: 1 } }, { session: s });
    await Refund.updateMany({ initiatedBy: { $in: emails } }, { initiatedBy: 'deleted' }, { session: s });
    // The log keeps what happened, not who it was.
    await AuditLog.updateMany({ actorId: { $in: ids } }, { $set: { actorLabel: 'deleted' }, $unset: { 'details.email': 1 } }, { session: s });
    await AuditLog.updateMany({ targetId: String(dj._id), 'details.stageName': { $exists: true } }, { $unset: { 'details.stageName': 1 } }, { session: s });
    await EmailOutbox.deleteMany({ to: { $in: emails } }, { session: s });
  });
  await audit(null, 'privacy.account_deleted', { type: 'dj', id: dj._id });
  await dropImages(...images);
  signOut(res);
  res.json({ ok: true });
  dropConnections(ids);
}

/* Demo mode only: routes are not registered otherwise. */
export async function demoLogin(req: Request, res: Response) {
  const { as } = parse(z.object({ as: z.enum(['dj', 'starter', 'elite', 'admin']) }), req.body);
  const mail = { dj: 'pro@demo.nextdrop.dj', starter: 'starter@demo.nextdrop.dj', elite: 'elite@demo.nextdrop.dj', admin: 'admin@demo.nextdrop.dj' }[as];
  const u = await User.findOne({ email: mail });
  if (!u) throw new AppError(503, 'NOT_SEEDED', 'Demo data is missing. Run: npm run seed');
  signIn(res, u as any);
  res.json(await me(u as UserDoc));
}
/** The demo's inbox shows the demo accounts' mail and the visitor's own, never someone else's sign-in or reset link. */
export async function demoOutbox(req: Request, res: Response) {
  const user = await userFromToken(req.cookies?.[SESSION_COOKIE]);
  const to = [/@demo\.nextdrop\.dj$/i, ...(user ? [new RegExp(`^${user.email!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')] : [])];
  res.json({ items: await EmailOutbox.find({ to: { $in: to } }).sort({ createdAt: -1 }).limit(50).lean() });
}

export async function session(req: Request, res: Response) {
  const user = await userFromToken(req.cookies?.[SESSION_COOKIE]);
  res.json(user ? await me(user) : null);
}
