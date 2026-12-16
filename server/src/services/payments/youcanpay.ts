import { env } from '../../config/env.js';
import { hmacHex, safeEqual } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import type { PaymentProvider } from './types.js';

/**
 * YouCan Pay (Morocco). The payer is sent to YouCan Pay's own page, so card numbers never reach NextDrop.
 * Docs: https://docs.youcan.shop/youcan-pay/introduction
 * A `pri_sandbox_` key selects the test mode: no card is charged, and records are stored as simulated.
 */
const BASE = 'https://youcanpay.com';
const key = () => env.YOUCANPAY_PRIVATE_KEY ?? '';
const sandbox = () => !key().startsWith('pri_') || key().startsWith('pri_sandbox_');
const site = () => BASE + (sandbox() ? '/sandbox' : '');

async function call(url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, headers: { accept: 'application/json', ...init.headers }, signal: AbortSignal.timeout(15_000) });
  const body: any = await r.json().catch(() => null);
  // The message never contains the key; the request itself is not logged.
  if (!r.ok || !body || body.success === false) throw new Error(`YouCan Pay answered ${r.status}: ${body?.message ?? 'unreadable response'}`);
  return body;
}
/** The v2 API accepts live keys only. */
const v2 = (path: string, init: RequestInit = {}) =>
  call(`${BASE}/api/v2${path}`, { ...init, headers: { ...init.headers, authorization: `Basic ${Buffer.from(`${key()}:`).toString('base64')}` } });
/** "49.00" → 4900 */
const centimes = (money: { amount?: string } | null | undefined) => Math.round(Number(String(money?.amount ?? '').replace(/,/g, '')) * 100);

export const youcanPayProvider: PaymentProvider = {
  name: 'youcanpay',
  get simulated() { return sandbox(); },
  capabilities: { applePay: false, googlePay: false, recurring: false, refunds: true, splitPayments: false, payouts: false },

  async createCheckout({ reference, amount, currency, locale, returnUrl }) {
    const back = `${returnUrl}?tx=${encodeURIComponent(reference)}`;
    const form = new URLSearchParams({ pri_key: key(), order_id: reference, amount: String(amount), currency, success_url: back, error_url: back });
    const r = await call(`${site()}/api/tokenize`, { method: 'POST', body: form });
    const token = typeof r.token === 'string' ? r.token : r.token?.id;
    if (!token || !r.transaction_id) throw new Error('YouCan Pay returned no payment token');
    const lang = locale.startsWith('ar') ? 'ar' : locale.startsWith('en') ? 'en' : 'fr';
    return { providerRef: String(r.transaction_id), redirectUrl: `${site()}/payment-form/${encodeURIComponent(token)}?lang=${lang}` };
  },

  async parseWebhook(req) {
    if (!key() || !req.rawBody || !safeEqual(req.get('x-youcanpay-signature') ?? '', hmacHex(key(), req.rawBody))) throw new AppError(401, 'BAD_SIGNATURE', 'Invalid webhook signature');
    const e = JSON.parse(req.rawBody.toString('utf8'));
    // A test payment must never activate a plan on a live site.
    if (!!e.sandbox !== sandbox()) throw new AppError(400, 'PAYMENT_MISMATCH', 'Test and live notifications do not mix');
    const type = { 'transaction.paid': 'payment.succeeded', 'transaction.failed': 'payment.failed' }[e.event_name as string] as 'payment.succeeded' | 'payment.failed' | undefined;
    if (!type) return null;
    const t = e.payload?.transaction ?? {}, brand = e.payload?.payment_method?.card?.brand;
    return {
      id: String(e.id), type, reference: String(t.order_id), providerRef: String(t.id), amount: Number(t.amount), currency: String(t.currency),
      method: String(brand ?? e.payload?.payment_method?.name ?? 'card').toLowerCase(),
    };
  },

  async lookup({ providerRef, reference }) {
    if (sandbox()) return null;
    const t = await v2(`/transactions/${encodeURIComponent(providerRef)}`);
    if (t.status !== 'paid') return null;
    return { id: `lookup:${t.id}`, type: 'payment.succeeded', reference: String(t.order_id ?? reference), providerRef: String(t.id), amount: centimes(t.amount), currency: String(t.amount?.currency), method: t.payment_method?.type };
  },

  async refund({ providerRef, amount }) {
    if (sandbox()) return { providerRef: `sandbox_re_${providerRef}` }; // test mode has no refund endpoint, and no money to return
    // Their API documents no idempotency key, so look first: a retry after a lost answer must not fail or pay twice.
    const t = await v2(`/transactions/${encodeURIComponent(providerRef)}?include=refunds`);
    if (t.is_fully_refunded || centimes(t.amount_refunded) >= amount) return { providerRef: String(t.refunds?.[0]?.id ?? `re_${providerRef}`) };
    const r = await v2('/refunds', { method: 'POST', body: new URLSearchParams({ transaction_id: providerRef, amount: String(amount), reason: 'requested-by-customer' }) });
    if (r.status === 'failed' || r.status === 'canceled') throw new Error(`YouCan Pay refund ${r.status}`);
    return { providerRef: String(r.id) };
  },
};
