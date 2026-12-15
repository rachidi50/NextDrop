import { env } from '../../config/env.js';
import { demoProvider } from './demo.js';
import type { PaymentProvider } from './types.js';

const providers: Record<string, PaymentProvider> = { demo: demoProvider };

export function getProvider(name = env.PAYMENT_PROVIDER): PaymentProvider {
  const p = providers[name];
  if (!p) throw new Error(`Unknown payment provider "${name}". Available: ${Object.keys(providers).join(', ')}. See docs/PAYMENTS.md.`);
  return p;
}
