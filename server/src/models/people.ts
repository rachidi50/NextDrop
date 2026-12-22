import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { CITIES, LOCALES } from '../utils/constants.js';

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, select: false },
  role: { type: String, enum: ['dj', 'team', 'admin'], required: true, index: true },
  djId: { type: Schema.Types.ObjectId, ref: 'DJ', index: true },
  name: { type: String, trim: true, maxlength: 80 },
  locale: { type: String, enum: LOCALES, default: 'fr' },
  status: { type: String, enum: ['active', 'invited', 'suspended', 'deleted'], default: 'active' },
  emailVerifiedAt: Date,
  verifyTokenHash: { type: String, select: false, index: true, sparse: true },
  verifyExpires: { type: Date, select: false },
  resetTokenHash: { type: String, select: false, index: true, sparse: true },
  resetExpires: { type: Date, select: false },
  tokenVersion: { type: Number, default: 0 },
  failedLogins: { type: Number, default: 0 },
  lockUntil: Date,
  lastLoginAt: Date,
  // Second sign-in step for administrators: a code sent by email.
  loginChallengeHash: { type: String, select: false, index: true, sparse: true },
  loginCodeHash: { type: String, select: false },
  loginCodeExpires: { type: Date, select: false },
  loginCodeTries: { type: Number, select: false },
  termsAcceptedAt: Date,
}, { timestamps: true });

export const liveSettingsFields = {
  requestsPaused: { type: Boolean, default: false },
  freeRequests: { type: Boolean, default: true },
  minTip: { type: Number, default: 1000, min: 500, max: 1_000_000 },
  blockExplicit: { type: Boolean, default: false },
  showTipTotals: { type: Boolean, default: true },
  allowDedications: { type: Boolean, default: true },
  cooldownSec: { type: Number, default: 60, min: 0, max: 3600 },
  tipPresets: { type: [Number], default: () => [1000, 2000, 5000, 10000, 20000] },
  refundPolicy: { type: String, enum: ['none', 'declined', 'not_played'], default: 'declined' },
};

const djSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  stageName: { type: String, required: true, trim: true, maxlength: 60 },
  city: { type: String, enum: CITIES, default: 'Casablanca' },
  bio: { type: String, maxlength: 400, default: '' },
  genres: { type: [String], default: [] },
  avatarUrl: String,
  logoUrl: String,
  phone: String,
  socials: { instagram: String, tiktok: String, soundcloud: String, youtube: String, website: String },
  accent: { type: String, default: '#8B5CF6' },
  // Cached balances in centimes. Always written in the same transaction as FinancialLedger entries.
  balance: {
    pending: { type: Number, default: 0 },
    available: { type: Number, default: 0 },
    reserved: { type: Number, default: 0 },
  },
  payoutAccount: {
    holder: String, bankCode: String, ribEnc: { type: String, select: false }, last4: String,
    status: { type: String, enum: ['none', 'pending', 'verified'], default: 'none' },
    simulated: Boolean,
  },
  blacklist: { songs: { type: [{ key: String, label: String }], default: [] }, artists: { type: [String], default: [] } },
  blockedGuests: { type: [String], default: [] },
  defaults: liveSettingsFields,
  status: { type: String, enum: ['active', 'suspended', 'deleted'], default: 'active', index: true },
  suspendedReason: String,
  isDemo: { type: Boolean, default: false },
}, { timestamps: true });

/** Survives account deletion (hashes only) so a trial cannot be claimed twice. */
const trialClaimSchema = new Schema({
  emailHash: { type: String, required: true, unique: true },
  phoneHash: { type: String, required: true, unique: true },
  ipHash: { type: String, index: true },
}, { timestamps: true });

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>>;
export type DJDoc = HydratedDocument<InferSchemaType<typeof djSchema>>;
export const User = mongoose.model('User', userSchema);
export const DJ = mongoose.model('DJ', djSchema);
export const TrialClaim = mongoose.model('TrialClaim', trialClaimSchema);
