# Payments

## Today: simulated

The only adapter shipped is `demo`. Its checkout page shows an amount and buttons for success or failure, asks for no card data, and is labelled as simulated. The result travels through a signed webhook, the same path a real provider would use. Records are stored with `simulated: true`.

There is deliberately no adapter for CMI, NAPS or Payzone: I found no public official API documentation for them, and guessing one would look finished without working.

## What was found (verify all of it)

| Provider | Found | Ask them |
|---|---|---|
| CMI | Online payment for Moroccan merchants; the merchant contract goes through a bank. Recurring payment by token is reported by secondary sources only | API documentation, test environment, recurring, refunds by API, marketplace use |
| NAPS | Licensed Moroccan payment institution | Same, plus payouts to third parties |
| Payzone | No public technical documentation found | Same |
| Stripe | Morocco has been listed as a Global Payouts *recipient* country since December 2025. That is not the same as opening a Moroccan merchant account, which appears unsupported | Whether a Moroccan company can accept payments at all. Do not assume Stripe Connect |

Questions for every provider:

1. May a platform collect tips for DJs and pay them out? Can the payment be split at source?
2. Fees per transaction (percentage and fixed) and on refunds. **At 3 % commission, Elite tips could cost more to process than they earn**, so the fee must be borne by the DJ, covered by the subscription, or added to a minimum tip.
3. Recurring subscriptions, or manual renewal (what the app does today).
4. Signed notifications, refunds by API, partial refunds, dispute process.
5. Apple Pay and Google Pay for Moroccan merchants.
6. Settlement delay. It should not exceed the withdrawal hold.

## Adding a provider

1. Create `server/src/services/payments/<name>.ts` implementing `PaymentProvider` from `types.ts`:
   - `createCheckout` returns the address of the provider's **hosted** page. Never build a card form.
   - `parseWebhook` verifies the signature over `req.rawBody` and throws if it is wrong. Return amounts in centimes.
   - `refund` passes `idempotencyKey` along.
   - `capabilities` lists only what the contract confirms.
2. Register it in `payments/index.ts` and set `PAYMENT_PROVIDER`.
3. Register `https://<domain>/api/webhooks/<name>` with the provider. If it calls back with form data instead of JSON, add a parser that keeps the raw body for that route.
4. Set the real processing fee in Admin > Settings.
5. Replay the cases in `server/test/journey.test.ts` (repeated, forged, wrong-amount, late and failed notifications) in the provider's test environment.

## Withdrawals

A DJ requests a withdrawal, the money is reserved, and an administrator marks it processing, then completed or failed. **NextDrop sends no bank transfer**: a person makes it outside the app. Automate it only with a provider that supports payouts.
