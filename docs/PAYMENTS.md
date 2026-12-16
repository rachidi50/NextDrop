# Payments

## Today

| Money | Provider | State |
|---|---|---|
| Tips | `demo` | Simulated. Its page shows an amount and buttons for success or failure, and asks for no card data |
| Subscriptions | `demo` by default, or `youcanpay` | Simulated, or YouCan Pay **test mode** |

Both use the same signed-notification path, and test records are stored with `simulated: true`.

## Subscriptions with YouCan Pay

The DJ pays on YouCan Pay's own page, so card numbers never reach NextDrop. The plan starts only when a notification signed by YouCan Pay arrives with the expected reference, amount and currency. The return from the payment page proves nothing and activates nothing.

### Try the test mode

1. Create an account on [youcanpay.com](https://youcanpay.com) and find the **sandbox** private key (`pri_sandbox_…`) in its settings.
2. Run `zsh scripts/save-payment-key.sh` and paste the key. It is saved in `.env`, which Git ignores.
3. Run `npm run share`. It prints a webhook address. Add it in the YouCan Pay webhook settings for paid and failed transactions. The address changes at every start.
4. Subscribe to a plan and pay with the test card `4242 4242 4242 4242`, any future date and any 3 digits. `4000 0000 0000 0002` is declined.

Checked so far: the automated tests use a stand-in built from the public documentation, and the real test server was reached but refused a made-up key. **A full test payment with real sandbox keys is still to do.** Check in particular that sandbox notifications are sent and signed with the sandbox key, and that they carry the transaction number given at the start.

### Before real money

A live key is refused while demo mode or simulated tips are on, so nobody can be charged by accident. Still needed:

- [ ] A switch that turns tips off completely, because simulated tips on a live site would look like real earnings
- [ ] A permanent address with HTTPS, registered as the webhook in YouCan Pay
- [ ] A new, empty production database
- [ ] A verified YouCan Pay account, and their written agreement for monthly software subscriptions
- [ ] Business registration, invoices and terms reviewed by an accountant and a lawyer

### Limits (youcanpay.com, 16 December 2026)

- 3.9 % + 2 DH per payment with a Moroccan card. The ledger records the full price; the fee appears only in YouCan Pay.
- 30 % of sales are held for 30 days. Sales are capped at 5,000 DH a day at first.
- No automatic renewal found in the documentation: DJs are reminded and pay each month.
- The minimum payment is about $1, so a promo code that leaves a few dirhams to pay will be refused.
- Refund from NextDrop, not from the YouCan Pay dashboard: NextDrop does not follow refunds made there.

## Other providers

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
2. Register it in `payments/index.ts` and set `PAYMENT_PROVIDER` (tips) or `SUBSCRIPTION_PROVIDER`.
3. Register `https://<domain>/api/webhooks/<name>` with the provider. If it calls back with form data instead of JSON, add a parser that keeps the raw body for that route.
4. Set the real processing fee in Admin > Settings.
5. Replay the cases in `server/test/journey.test.ts` (repeated, forged, wrong-amount, late and failed notifications) in the provider's test environment.

## Withdrawals

A DJ requests a withdrawal, the money is reserved, and an administrator marks it processing, then completed or failed. **NextDrop sends no bank transfer**: a person makes it outside the app. Automate it only with a provider that supports payouts.
