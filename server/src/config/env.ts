import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(here, '../..');
export const REPO_ROOT = path.resolve(SERVER_ROOT, '..');

const envFile = path.join(REPO_ROOT, '.env');
if (process.env.NODE_ENV !== 'test' && fs.existsSync(envFile)) process.loadEnvFile(envFile);

const blank = (v: unknown) => (v === '' ? undefined : v);
const str = z.preprocess(blank, z.string().optional());
const flag = (d: boolean) => z.preprocess((v) => (v === undefined || v === '' ? d : v === 'true' || v === true), z.boolean());

const raw = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.preprocess(blank, z.coerce.number().default(4000)),
    API_PORT: z.preprocess(blank, z.coerce.number().default(4000)),
    MONGODB_URI: str,
    JWT_SECRET: str,
    ENCRYPTION_KEY: str,
    WEBHOOK_SECRET: str,
    PUBLIC_APP_URL: str,
    TRUST_PROXY: z.preprocess(blank, z.coerce.number().int().min(0).max(5).default(1)),
    DEMO_MODE: flag(false),
    ALLOW_DEMO_IN_PRODUCTION: flag(false),
    PAYMENT_PROVIDER: z.preprocess(blank, z.enum(['demo']).default('demo')),
    SUBSCRIPTION_PROVIDER: z.preprocess(blank, z.enum(['demo', 'youcanpay']).default('demo')),
    YOUCANPAY_PRIVATE_KEY: str,
    MUSIC_PROVIDER: z.preprocess(blank, z.enum(['deezer', 'demo']).default('deezer')),
    SMTP_URL: str,
    MAIL_FROM: z.preprocess(blank, z.string().default('NextDrop <no-reply@nextdrop.dj>')),
    CLOUDINARY_CLOUD_NAME: str,
    CLOUDINARY_API_KEY: str,
    CLOUDINARY_API_SECRET: str,
  })
  .parse({ ...process.env, PUBLIC_APP_URL: process.env.PUBLIC_APP_URL || process.env.RENDER_EXTERNAL_URL, DEMO_MODE: process.env.DEMO_MODE ?? (process.env.NODE_ENV === 'production' ? 'false' : 'true') });

const isProd = raw.NODE_ENV === 'production';

if (raw.SUBSCRIPTION_PROVIDER === 'youcanpay') {
  if (!raw.YOUCANPAY_PRIVATE_KEY?.startsWith('pri_')) throw new Error('SUBSCRIPTION_PROVIDER=youcanpay needs YOUCANPAY_PRIVATE_KEY (it starts with "pri_").');
  // Demo mode lets anyone sign in as administrator and wipe the data, and simulated tips would look like real earnings.
  if (!raw.YOUCANPAY_PRIVATE_KEY.startsWith('pri_sandbox_') && (raw.DEMO_MODE || raw.PAYMENT_PROVIDER === 'demo'))
    throw new Error('A live YouCan Pay key cannot run next to demo mode or simulated tips. Use a pri_sandbox_ key. See docs/PAYMENTS.md.');
}

if (isProd) {
  const missing = (['MONGODB_URI', 'JWT_SECRET', 'ENCRYPTION_KEY', 'WEBHOOK_SECRET', 'PUBLIC_APP_URL'] as const).filter((k) => !raw[k]);
  if (missing.length) throw new Error(`Missing required production settings: ${missing.join(', ')}`);
  for (const k of ['JWT_SECRET', 'ENCRYPTION_KEY', 'WEBHOOK_SECRET'] as const)
    if (raw[k]!.length < 32) throw new Error(`${k} must be at least 32 characters`);
  if ((raw.DEMO_MODE || raw.PAYMENT_PROVIDER === 'demo') && !raw.ALLOW_DEMO_IN_PRODUCTION)
    throw new Error('Demo mode and demo payments are disabled in production. Set ALLOW_DEMO_IN_PRODUCTION=true only for a public demo with fictional data.');
  // Without a mail server the administrator's sign-in code, and every reset link, would never arrive.
  if (!raw.DEMO_MODE && !raw.SMTP_URL) throw new Error('SMTP_URL is required in production: administrators sign in with a code sent by email.');
}

function lanAddress(): string {
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) => (list ?? []).map((i) => ({ name, ...i })));
  const v4 = all.filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'));
  const best = v4.find((i) => /^en\d|^wl|^eth/.test(i.name)) ?? v4[0];
  return best?.address ?? 'localhost';
}

export const env = {
  ...raw,
  isProd,
  PORT: isProd ? raw.PORT : raw.API_PORT,
  isTest: raw.NODE_ENV === 'test',
  // Development fallbacks only: production refuses to start without real values (checked above).
  JWT_SECRET: raw.JWT_SECRET ?? 'nextdrop-development-only-jwt-secret',
  ENCRYPTION_KEY: raw.ENCRYPTION_KEY ?? 'nextdrop-development-only-encryption',
  WEBHOOK_SECRET: raw.WEBHOOK_SECRET ?? 'nextdrop-development-only-webhook-key',
  MONGODB_URI: raw.MONGODB_URI ?? 'mongodb://127.0.0.1:27027/nextdrop?replicaSet=nd0&directConnection=true',
  usesLocalDb: !raw.MONGODB_URI,
  PUBLIC_APP_URL: (raw.PUBLIC_APP_URL ?? `http://${lanAddress()}:5173`).replace(/\/$/, ''),
};
