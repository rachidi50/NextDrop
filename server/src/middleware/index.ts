import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { z, ZodError } from 'zod';
import { env } from '../config/env.js';
import { DJ, User, type DJDoc, type UserDoc } from '../models/index.js';
import { getEntitlement } from '../services/subscriptions.js';
import { AppError, forbidden } from '../utils/errors.js';

declare global {
  namespace Express {
    interface Request { user?: UserDoc; dj?: DJDoc; rawBody?: Buffer }
  }
}

export const SESSION_COOKIE = 'nd_session';
export const GUEST_COOKIE = 'nd_guest';
const WEEK = 7 * 86400_000;
const cookieOpts = { httpOnly: true, sameSite: 'lax' as const, secure: env.isProd, path: '/' };

export function signIn(res: Response, user: { _id: unknown; tokenVersion: number }) {
  const token = jwt.sign({ sub: String(user._id), v: user.tokenVersion }, env.JWT_SECRET, { expiresIn: '7d', algorithm: 'HS256' });
  res.cookie(SESSION_COOKIE, token, { ...cookieOpts, maxAge: WEEK });
}
export const signOut = (res: Response) => res.clearCookie(SESSION_COOKIE, cookieOpts);
export const setGuestCookie = (res: Response, token: string) => res.cookie(GUEST_COOKIE, token, { ...cookieOpts, maxAge: 30 * 86400_000 });

/** The demo accounts' password is public. Outside demo mode they cannot be used, even if they are still in the database. */
export const isClosedDemoAccount = (email: string) => !env.DEMO_MODE && email.toLowerCase().endsWith('@demo.nextdrop.dj');

/** Shared by HTTP and Socket.io. tokenVersion lets password changes and suspensions revoke sessions at once. */
export async function userFromToken(token?: string): Promise<UserDoc | null> {
  if (!token) return null;
  try {
    const p = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as { sub: string; v: number };
    const user = await User.findById(p.sub);
    return user && user.tokenVersion === p.v && user.status === 'active' && !isClosedDemoAccount(user.email!) ? (user as UserDoc) : null;
  } catch {
    return null;
  }
}

export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  const user = await userFromToken(req.cookies?.[SESSION_COOKIE]);
  if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in');
  req.user = user;
  next();
}
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin') throw forbidden();
  next();
}
/** DJ owners and their team. Use requireOwner for money, subscription and account routes. */
export async function requireDj(req: Request, _res: Response, next: NextFunction) {
  if (!req.user || !['dj', 'team'].includes(req.user.role!) || !req.user.djId) throw forbidden();
  const dj = await DJ.findById(req.user.djId);
  if (!dj || dj.status === 'deleted') throw forbidden();
  if (dj.status === 'suspended' && req.method !== 'GET') throw forbidden('ACCOUNT_SUSPENDED', 'This account is suspended');
  // Teammates come with the plan: after a downgrade only the owner keeps access.
  if (req.user.role === 'team' && !(await getEntitlement(dj._id)).plan.limits?.teamMembers) throw new AppError(403, 'PLAN_UPGRADE', 'Your plan does not include this feature', { feature: 'team' });
  req.dj = dj as DJDoc;
  next();
}
export function requireOwner(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role !== 'dj') throw forbidden('OWNER_ONLY', 'Only the account owner can do this');
  next();
}

/** A custom header cannot be sent cross-site without a CORS preflight, which only our origins pass. */
export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-nextdrop') !== '1') throw forbidden('CSRF', 'Missing request header');
  next();
}

const tooMany = (_req: Request, res: Response) => void res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts. Wait a moment and try again.' } });
const limiter = (windowMs: number, limit: number, key?: (r: Request) => string) =>
  rateLimit({ windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, handler: tooMany, skip: () => env.isTest, ...(key ? { keyGenerator: key } : {}) });
export const authLimiter = limiter(15 * 60_000, 30);
export const emailLimiter = limiter(60 * 60_000, 10);
// Everyone in a venue shares one public IP, so guest limits are per guest first with a generous IP ceiling.
export const venueLimiter = limiter(60_000, 3000);
export const guestLimiter = limiter(60_000, 60, (r) => r.cookies?.[GUEST_COOKIE] ?? ipKeyGenerator(r.ip ?? ''));
export const newGuestLimiter = limiter(10 * 60_000, 400);

export const parse = <T extends z.ZodType>(schema: T, data: unknown): z.infer<T> => schema.parse(data);
export const zId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');
export const zPage = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) });

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (res.headersSent) return;
  if (err instanceof AppError) return void res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  if (err instanceof ZodError)
    return void res.status(400).json({ error: { code: 'VALIDATION', message: err.issues[0]?.message ?? 'Invalid data', details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } });
  if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError)
    return void res.status(400).json({ error: { code: 'VALIDATION', message: 'Invalid data' } });
  if (err?.code === 'LIMIT_FILE_SIZE') return void res.status(413).json({ error: { code: 'FILE_TOO_LARGE', message: 'The image must be under 5 MB' } });
  if (err?.name === 'MulterError') return void res.status(400).json({ error: { code: 'BAD_IMAGE', message: 'Choose an image' } });
  if (err?.type === 'entity.too.large' || err?.type === 'entity.parse.failed') return void res.status(400).json({ error: { code: 'VALIDATION', message: 'Invalid data' } });
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong on our side' } });
}
