import mongoose, { Schema } from 'mongoose';
const oid = Schema.Types.ObjectId;

const settingsSchema = new Schema({
  _id: { type: String, default: 'platform' },
  trialDays: { type: Number, default: 30, min: 0, max: 365 },
  trialPlanCode: { type: String, default: 'pro' },
  trialCommissionBps: { type: Number, default: 800, min: 0, max: 5000 },
  trialsPerIp: { type: Number, default: 5, min: 1 },
  minWithdrawal: { type: Number, default: 10000, min: 100 },
  payoutHoldHours: { type: Number, default: 24, min: 0, max: 720 },
  minTip: { type: Number, default: 500, min: 100 },
  maxTip: { type: Number, default: 500000, min: 1000 },
  // Payment provider cost, recorded on each transaction. 0 until a provider contract sets real values.
  processingFeeBps: { type: Number, default: 0, min: 0, max: 1000 },
  processingFeeFixed: { type: Number, default: 0, min: 0, max: 5000 },
  signupsOpen: { type: Boolean, default: true },
}, { timestamps: true });

const notificationSchema = new Schema({
  djId: { type: oid, ref: 'DJ', required: true },
  type: { type: String, required: true },
  data: { type: Schema.Types.Mixed, default: {} },
  readAt: Date,
}, { timestamps: true });
notificationSchema.index({ djId: 1, createdAt: -1 });

const auditSchema = new Schema({
  actorId: oid, actorLabel: String, actorRole: String,
  action: { type: String, required: true, index: true },
  targetType: String, targetId: String,
  details: Schema.Types.Mixed,
}, { timestamps: { createdAt: true, updatedAt: false } });
auditSchema.index({ createdAt: -1 });

const outboxSchema = new Schema({ to: String, subject: String, text: String, link: String }, { timestamps: true });
outboxSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 86400 });

export const PlatformSettings = mongoose.model('PlatformSettings', settingsSchema);
export const Notification = mongoose.model('Notification', notificationSchema);
export const AuditLog = mongoose.model('AuditLog', auditSchema);
export const EmailOutbox = mongoose.model('EmailOutbox', outboxSchema);

export async function getSettings() {
  return (await PlatformSettings.findById('platform')) ?? PlatformSettings.findByIdAndUpdate('platform', {}, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }).orFail();
}
