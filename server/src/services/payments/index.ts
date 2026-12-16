import { env } from '../../config/env.js';
import { demoProvider } from './demo.js';
import type { PaymentProvider } from './types.js';
import { youcanPayProvider } from './youcanpay.js';

const providers: Record<string, PaymentProvider> = { demo: demoProvider, youcanpay: youcanPayProvider };

/** Tips. They belong to the DJ, so they need a contract that covers collecting for others. */
export function getProvider(name: string = env.PAYMENT_PROVIDER): PaymentProvider {
  const p = providers[name];
  if (!p) throw new Error(`Unknown payment provider "${name}". Available: ${Object.keys(providers).join(', ')}. See docs/PAYMENTS.md.`);
  return p;
}
/** Subscriptions are NextDrop's own sales, so they can use a plain merchant account. */
export const getSubscriptionProvider = () => getProvider(env.SUBSCRIPTION_PROVIDER);
/** Only the providers in use may send notifications. */
export const acceptsWebhooks = (name: string) => name === env.PAYMENT_PROVIDER || name === env.SUBSCRIPTION_PROVIDER;
