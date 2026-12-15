import crypto from 'node:crypto';
import { env } from '../config/env.js';

const key = crypto.createHash('sha256').update(env.ENCRYPTION_KEY).digest();

export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
/** Keyed hash for identifiers kept only for abuse checks (IP, phone, email). */
export const pepperHash = (s: string) => crypto.createHmac('sha256', key).update(s).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
export const shortId = (len = 10) => Array.from(crypto.randomBytes(len), (b) => ALPHABET[b % ALPHABET.length]).join('');

export function encrypt(plain: string) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
}
export function decrypt(payload: string) {
  const b = Buffer.from(payload, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
export function hmacHex(secret: string, body: string | Buffer) {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
