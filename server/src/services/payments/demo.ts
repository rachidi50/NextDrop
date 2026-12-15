import { env } from '../../config/env.js';
import { hmacHex, randomToken, safeEqual } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import type { PaymentEvent, PaymentProvider } from './types.js';

const SIGNATURE = 'x-demo-signature';

/** Simulated provider. No money moves. It still uses signed webhooks so the real code path is exercised. */
export const demoProvider: PaymentProvider = {
  name: 'demo',
  simulated: true,
  capabilities: { applePay: false, googlePay: false, recurring: false, refunds: true, splitPayments: false, payouts: false },
  async createCheckout({ reference }) {
    return { providerRef: `demo_${randomToken(12)}`, redirectUrl: `/pay/${reference}` };
  },
  async parseWebhook(req) {
    const sig = req.get(SIGNATURE) ?? '';
    if (!req.rawBody || !safeEqual(sig, hmacHex(env.WEBHOOK_SECRET, req.rawBody))) throw new AppError(401, 'BAD_SIGNATURE', 'Invalid webhook signature');
    return JSON.parse(req.rawBody.toString('utf8')) as PaymentEvent;
  },
  async refund() {
    return { providerRef: `demo_re_${randomToken(12)}` };
  },
};

/** What the simulated bank would send. Delivered over HTTP to our own webhook endpoint. */
export async function sendDemoWebhook(event: PaymentEvent, port = env.PORT) {
  const body = JSON.stringify(event);
  const r = await fetch(`http://127.0.0.1:${port}/api/webhooks/demo`, {
    method: 'POST', body, headers: { 'content-type': 'application/json', [SIGNATURE]: hmacHex(env.WEBHOOK_SECRET, body) },
  });
  if (!r.ok) throw new AppError(502, 'PAYMENT_UNAVAILABLE', 'The simulated payment could not be confirmed');
}
