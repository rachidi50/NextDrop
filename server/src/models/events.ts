import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { CITIES, REQUEST_STATUSES } from '../utils/constants.js';
import { liveSettingsFields } from './people.js';

const trackFields = {
  provider: String, trackId: String,
  title: { type: String, maxlength: 200 }, artist: { type: String, maxlength: 200 }, album: String,
  artwork: String, duration: Number, explicit: Boolean,
};

const eventSchema = new Schema({
  djId: { type: Schema.Types.ObjectId, ref: 'DJ', required: true },
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true, trim: true, maxlength: 80 },
  venue: { type: String, required: true, trim: true, maxlength: 80 },
  city: { type: String, enum: CITIES, required: true },
  startsAt: { type: Date, required: true },
  endsAt: Date,
  coverUrl: String,
  status: { type: String, enum: ['scheduled', 'live', 'ended'], default: 'scheduled' },
  startedAt: Date,
  endedAt: Date,
  deletedAt: Date,
  settings: liveSettingsFields,
  qrStyle: {
    fg: { type: String, default: '#08080C' }, bg: { type: String, default: '#FFFFFF' },
    shape: { type: String, enum: ['square', 'rounded', 'dots'], default: 'square' },
    logo: { type: Boolean, default: false },
    eye: String,
  },
  theme: { accent: String, background: { type: String, enum: ['beam', 'pulse', 'horizon'], default: 'beam' }, hideBranding: { type: Boolean, default: false }, welcome: { type: String, maxlength: 140 } },
  nowPlaying: { type: { ...trackFields, requestId: Schema.Types.ObjectId, since: Date }, default: undefined, _id: false },
  stats: {
    requests: { type: Number, default: 0 }, tips: { type: Number, default: 0 },
    gross: { type: Number, default: 0 }, net: { type: Number, default: 0 }, peakGuests: { type: Number, default: 0 },
  },
}, { timestamps: true });
eventSchema.index({ djId: 1, startsAt: -1 });
eventSchema.index({ status: 1, startsAt: 1 });
// One live event per DJ, enforced by the database.
eventSchema.index({ djId: 1 }, { unique: true, partialFilterExpression: { status: 'live' }, name: 'one_live_event_per_dj' });

const guestSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
  tokenHash: { type: String, required: true },
  ref: { type: String, required: true }, // human-readable reference, e.g. G-7K2M9X
  nickname: { type: String, maxlength: 30 },
  locale: String,
  blocked: { type: Boolean, default: false },
  lastFreeRequestAt: Date,
  lastSeenAt: { type: Date, default: Date.now },
  simulated: Boolean,
}, { timestamps: true });
guestSchema.index({ eventId: 1, tokenHash: 1 }, { unique: true });

const requestSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
  djId: { type: Schema.Types.ObjectId, ref: 'DJ', required: true },
  track: trackFields,
  songKey: { type: String, required: true },
  status: { type: String, enum: REQUEST_STATUSES, default: 'pending' },
  open: { type: Boolean, default: true },
  tipTotal: { type: Number, default: 0, min: 0 },
  tipCount: { type: Number, default: 0 },
  votes: { type: Number, default: 0 },
  nickname: String,
  guestIds: { type: [Schema.Types.ObjectId], default: [] },
  notes: { type: [{ _id: false, nickname: String, message: String, amount: Number, at: Date }], default: [] },
  pinnedIndex: { type: Number, default: null },
  pinnedAt: Date,
  playedAt: Date,
}, { timestamps: true });
// A song can be open only once per event: concurrent duplicates merge instead of multiplying.
requestSchema.index({ eventId: 1, songKey: 1 }, { unique: true, partialFilterExpression: { open: true } });
requestSchema.index({ eventId: 1, open: 1, status: 1 });
requestSchema.index({ djId: 1, createdAt: -1 });

const voteSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, required: true, index: true },
  requestId: { type: Schema.Types.ObjectId, ref: 'SongRequest', required: true },
  guestId: { type: Schema.Types.ObjectId, ref: 'GuestSession', required: true },
}, { timestamps: true });
voteSchema.index({ requestId: 1, guestId: 1 }, { unique: true });

const tipSchema = new Schema({
  eventId: { type: Schema.Types.ObjectId, required: true, index: true },
  djId: { type: Schema.Types.ObjectId, required: true, index: true },
  guestId: { type: Schema.Types.ObjectId, required: true },
  requestId: { type: Schema.Types.ObjectId, index: true },
  transactionId: { type: Schema.Types.ObjectId, index: true },
  amount: { type: Number, required: true, min: 1, validate: Number.isInteger },
  nickname: String,
  message: String,
  track: { type: trackFields, default: undefined, _id: false },
  status: { type: String, enum: ['pending', 'confirmed', 'failed', 'refunded'], default: 'pending' },
}, { timestamps: true });

export type EventDoc = HydratedDocument<InferSchemaType<typeof eventSchema>>;
export type RequestDoc = HydratedDocument<InferSchemaType<typeof requestSchema>>;
export type GuestDoc = HydratedDocument<InferSchemaType<typeof guestSchema>>;
export const Event = mongoose.model('Event', eventSchema);
export const GuestSession = mongoose.model('GuestSession', guestSchema);
export const SongRequest = mongoose.model('SongRequest', requestSchema);
export const Vote = mongoose.model('Vote', voteSchema);
export const Tip = mongoose.model('Tip', tipSchema);
