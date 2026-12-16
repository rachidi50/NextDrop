import type { Request } from 'express';

export interface CheckoutInput {
  reference: string; // our public transaction id
  amount: number; // centimes
  currency: 'MAD';
  description: string;
  locale: string;
  returnUrl: string;
}
export interface PaymentEvent {
  id: string; // provider's unique event id, used to ignore repeats
  type: 'payment.succeeded' | 'payment.failed';
  reference: string;
  providerRef: string;
  amount: number;
  currency: string;
  method?: string;
  failureReason?: string;
}
export interface Capabilities { applePay: boolean; googlePay: boolean; recurring: boolean; refunds: boolean; splitPayments: boolean; payouts: boolean }

/**
 * Everything the app needs from a payment company. Business code only imports this interface:
 * adding CMI, NAPS, Payzone or another provider means one new file plus one line in ./index.ts.
 * Card data must stay on the provider's hosted page.
 */
export interface PaymentProvider {
  readonly name: string;
  readonly simulated: boolean;
  readonly capabilities: Capabilities;
  createCheckout(input: CheckoutInput): Promise<{ providerRef: string; redirectUrl: string }>;
  /** Must verify the signature over the raw body and throw if it does not match. Returns null for events the app does not use. */
  parseWebhook(req: Request): Promise<PaymentEvent | null>;
  /** Asks the provider about a payment whose notification never came. Returns null unless it is paid. */
  lookup?(input: { providerRef: string; reference: string }): Promise<PaymentEvent | null>;
  refund(input: { providerRef: string; amount: number; idempotencyKey: string }): Promise<{ providerRef: string }>;
}
