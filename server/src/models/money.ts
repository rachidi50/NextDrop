import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { PLAN_CODES } from '../utils/constants.js';

const centimes = { type: Number, required: true, validate: { validator: Number.isInteger, message: 'Amounts are integer centimes' } };
const oid = Schema.Types.ObjectId;

const planSchema = new Schema({
  code: { type: String, enum: PLAN_CODES, required: true, unique: true },
  name: { type: String, required: true },
  price: { ...centimes, min: 0 },
  commissionBps: { type: Number, required: true, min: 0, max: 5000, validate: Number.isInteger },
  recommended: { type: Boolean, default: false },
  sort: { type: Number, default: 0 },
  limits: { eventsPerMonth: { type: Number, default: null }, teamMembers: { type: Number, default: 0 }, historyDays: { type: Number, default: null } },
  features: {
    customQr: Boolean, premiumQr: Boolean, advancedAnalytics: Boolean, branding: Boolean, socials: Boolean, customTips: Boolean,
    covers: Boolean, filtering: Boolean, guestTheme: Boolean, removeBranding: Boolean, exports: Boolean, insights: Boolean,
  },
}, { timestamps: true });

const subscriptionSchema = new Schema({
  djId: { type: oid, ref: 'DJ', required: true, unique: true },
  planCode: { type: String, enum: PLAN_CODES, required: true },
  nextPlanCode: { type: String, enum: PLAN_CODES },
  status: { type: String, enum: ['trialing', 'active', 'expired'], required: true, index: true },
  trialEndsAt: Date,
  currentPeriodStart: Date,
  currentPeriodEnd: { type: Date, index: true },
  pricePaid: { type: Number, default: 0 },
  cancelAtPeriodEnd: { type: Boolean, default: false },
  canceledAt: Date,
  remindersSent: { type: [String], default: [] },
  simulated: Boolean,
}, { timestamps: true });

const transactionSchema = new Schema({
  publicId: { type: String, required: true, unique: true },
  kind: { type: String, enum: ['tip', 'subscription'], required: true },
  djId: { type: oid, ref: 'DJ', required: true },
  eventId: { type: oid, ref: 'Event', index: true },
  guestId: { type: oid, ref: 'GuestSession' },
  guestRef: String,
  requestId: { type: oid, ref: 'SongRequest' },
  tipId: { type: oid, ref: 'Tip' },
  amount: { ...centimes, min: 1 },
  currency: { type: String, default: 'MAD' },
  // Snapshot taken when the payment is confirmed; never recomputed afterwards.
  planCode: String,
  commissionBps: Number,
  commission: { type: Number, default: 0 },
  processingFee: { type: Number, default: 0 },
  net: { type: Number, default: 0 },
  status: { type: String, enum: ['pending', 'paid', 'failed', 'expired', 'refunded'], default: 'pending' },
  method: String,
  provider: { type: String, required: true },
  providerRef: String,
  idempotencyKey: { type: String, required: true, unique: true },
  simulated: { type: Boolean, required: true },
  city: String,
  paidAt: Date,
  availableAt: Date,
  releasedAt: Date,
  refundedAt: Date,
  failureReason: String,
  meta: { planCode: String, promoCode: String, listPrice: Number, discount: Number, credit: Number, returnPath: String, checkoutUrl: String },
}, { timestamps: true });
transactionSchema.index({ djId: 1, kind: 1, status: 1, paidAt: -1 });
transactionSchema.index({ status: 1, createdAt: -1 });
transactionSchema.index({ provider: 1, providerRef: 1 }, { unique: true, partialFilterExpression: { providerRef: { $type: 'string' } } });
transactionSchema.index({ status: 1, availableAt: 1, releasedAt: 1 });

const webhookSchema = new Schema({
  provider: { type: String, required: true }, providerEventId: { type: String, required: true }, type: String, processedAt: Date,
}, { timestamps: true });
webhookSchema.index({ provider: 1, providerEventId: 1 }, { unique: true });

const refundSchema = new Schema({
  transactionId: { type: oid, ref: 'Transaction', required: true, unique: true },
  djId: { type: oid, required: true, index: true },
  amount: centimes,
  reason: { type: String, required: true },
  status: { type: String, enum: ['processing', 'completed', 'failed'], default: 'processing' },
  initiatedBy: { type: String, required: true },
  providerRef: String,
  error: String,
  simulated: Boolean,
}, { timestamps: true });

const payoutSchema = new Schema({
  publicId: { type: String, required: true, unique: true },
  djId: { type: oid, ref: 'DJ', required: true },
  amount: { ...centimes, min: 1 },
  status: { type: String, enum: ['pending', 'processing', 'completed', 'failed', 'rejected'], default: 'pending', index: true },
  accountLast4: String,
  accountHolder: String,
  idempotencyKey: { type: String, required: true },
  note: String,
  history: { type: [{ _id: false, status: String, at: Date, by: String }], default: [] },
  simulated: Boolean,
}, { timestamps: true });
payoutSchema.index({ djId: 1, idempotencyKey: 1 }, { unique: true });
payoutSchema.index({ djId: 1, createdAt: -1 });

const LEDGER_ACCOUNTS = ['provider_clearing', 'dj_pending', 'dj_available', 'dj_reserved', 'platform_commission', 'platform_subscription', 'processor_fees'] as const;
/** Append-only. Entries sharing a journal always sum to zero. */
const ledgerSchema = new Schema({
  journal: { type: String, required: true },
  account: { type: String, enum: LEDGER_ACCOUNTS, required: true },
  djId: { type: oid, ref: 'DJ' },
  amount: centimes,
  refType: { type: String, enum: ['transaction', 'payout', 'refund'], required: true },
  refId: { type: oid, required: true },
  simulated: Boolean,
}, { timestamps: { createdAt: true, updatedAt: false } });
ledgerSchema.index({ journal: 1, account: 1 }, { unique: true });
ledgerSchema.index({ djId: 1, account: 1 });
const immutable = () => { throw new Error('The financial ledger is append-only'); };
ledgerSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne'] as any, immutable);

const promoSchema = new Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true, match: /^[A-Z0-9_-]{3,24}$/ },
  type: { type: String, enum: ['percent', 'fixed'], required: true },
  value: { type: Number, required: true, min: 1 }, // percent 1-100, or centimes
  plans: { type: [String], default: [] }, // empty = every plan
  maxUses: { type: Number, default: null },
  uses: { type: Number, default: 0 },
  expiresAt: Date,
  active: { type: Boolean, default: true },
}, { timestamps: true });

// One row per DJ and code: a promo code gives each DJ one discount, however many times they pay.
const redemptionSchema = new Schema({
  code: { type: String, required: true },
  djId: { type: Schema.Types.ObjectId, ref: 'DJ', required: true },
}, { timestamps: true });
redemptionSchema.index({ code: 1, djId: 1 }, { unique: true });

export type LedgerAccount = (typeof LEDGER_ACCOUNTS)[number];
export type PlanDoc = HydratedDocument<InferSchemaType<typeof planSchema>>;
export type SubscriptionDoc = HydratedDocument<InferSchemaType<typeof subscriptionSchema>>;
export type TransactionDoc = HydratedDocument<InferSchemaType<typeof transactionSchema>>;
export const SubscriptionPlan = mongoose.model('SubscriptionPlan', planSchema);
export const Subscription = mongoose.model('Subscription', subscriptionSchema);
export const Transaction = mongoose.model('Transaction', transactionSchema);
export const WebhookEvent = mongoose.model('WebhookEvent', webhookSchema);
export const Refund = mongoose.model('Refund', refundSchema);
export const Payout = mongoose.model('Payout', payoutSchema);
export const FinancialLedger = mongoose.model('FinancialLedger', ledgerSchema);
export const PromoCode = mongoose.model('PromoCode', promoSchema);
export const PromoRedemption = mongoose.model('PromoRedemption', redemptionSchema);
