import type { Types } from 'mongoose';
import type { Session } from '../config/db.js';
import { inTransaction } from '../config/db.js';
import { Event, GuestSession, SongRequest, Vote, type DJDoc, type EventDoc, type GuestDoc, type RequestDoc } from '../models/index.js';
import { OPEN_STATUSES } from '../utils/constants.js';
import { AppError, badRequest, conflict, forbidden } from '../utils/errors.js';
import { normalizeText, rankQueue, songKey } from './queue.js';
import { isInappropriate } from './moderation.js';
import { resolveTrack } from './music/index.js';
import type { Track } from './music/types.js';
import { emitToGuests, publishQueue } from '../realtime/socket.js';

const MAX_OPEN_FREE = 5;

export function checkText(nickname?: string, message?: string) {
  if (isInappropriate(nickname) || isInappropriate(message)) throw badRequest('INAPPROPRIATE', 'Please keep your name and message friendly, without links or phone numbers');
}

/** Rules shared by free requests and tips attached to a song. */
export async function vetTrack(dj: DJDoc, event: EventDoc, provider: string, id: string): Promise<Track> {
  const t = await resolveTrack(provider, id);
  if (!t) throw badRequest('TRACK_NOT_FOUND', 'This song is no longer available. Search for it again.');
  if (event.settings!.blockExplicit && t.explicit) throw forbidden('EXPLICIT_BLOCKED', 'The DJ is not taking explicit songs tonight');
  const key = songKey(t.title, t.artist);
  const artists = t.artist.split(/,|&/).map(normalizeText);
  if (dj.blacklist!.songs.some((s) => s.key === key) || dj.blacklist!.artists.some((a) => artists.includes(normalizeText(a))))
    throw forbidden('BLACKLISTED', 'The DJ does not play this song or artist');
  return t;
}

export function assertOpen(event: EventDoc, guest: GuestDoc) {
  if (event.status !== 'live') throw conflict('EVENT_NOT_LIVE', 'This event is not live');
  if (guest.blocked) throw forbidden('GUEST_BLOCKED', 'You cannot send requests at this event');
}

/** Adds a song to the queue, or merges into the open request for the same song. */
export async function upsertRequest(s: Session, p: { event: EventDoc; guestId: Types.ObjectId; track: Track; nickname?: string | null; message?: string | null; tip?: number }) {
  const key = songKey(p.track.title, p.track.artist);
  const note = p.message ? { nickname: p.nickname, message: p.message, amount: p.tip ?? 0, at: new Date() } : null;
  const existing = await SongRequest.findOne({ eventId: p.event._id, songKey: key, open: true }).session(s);
  const merged = !!existing;
  let r: RequestDoc;
  if (existing) {
    r = existing as RequestDoc;
    if (!r.guestIds.some((g) => g.equals(p.guestId))) r.guestIds.push(p.guestId);
  } else {
    r = new SongRequest({ eventId: p.event._id, djId: p.event.djId, track: p.track, songKey: key, nickname: p.nickname, guestIds: [p.guestId] }) as RequestDoc;
    await Event.updateOne({ _id: p.event._id }, { $inc: { 'stats.requests': 1 } }, { session: s });
  }
  if (note) r.notes.push(note as any);
  if (p.tip) { r.tipTotal += p.tip; r.tipCount += 1; }
  const voted = await Vote.findOne({ requestId: r._id, guestId: p.guestId }).session(s);
  if (!voted) {
    await Vote.create([{ eventId: p.event._id, requestId: r._id, guestId: p.guestId }], { session: s });
    r.votes += 1;
  }
  await r.save({ session: s });
  return { request: r, merged };
}

export async function submitFree(dj: DJDoc, event: EventDoc, guest: GuestDoc, input: { provider: string; trackId: string; nickname?: string; message?: string }) {
  assertOpen(event, guest);
  if (event.settings!.requestsPaused) throw conflict('REQUESTS_PAUSED', 'The DJ has paused requests');
  if (!event.settings!.freeRequests) throw conflict('FREE_DISABLED', 'The DJ is only taking boosted requests right now');
  checkText(input.nickname, input.message);
  const track = await vetTrack(dj, event, input.provider, input.trackId);
  if ((await SongRequest.countDocuments({ eventId: event._id, guestIds: guest._id, tipTotal: 0, status: { $in: OPEN_STATUSES } })) >= MAX_OPEN_FREE)
    throw new AppError(429, 'TOO_MANY_OPEN', `You already have ${MAX_OPEN_FREE} songs waiting`);
  // Claim the cooldown atomically, so parallel taps cannot slip through.
  const cooldown = event.settings!.cooldownSec * 1000, now = new Date();
  const claimed = await GuestSession.findOneAndUpdate(
    { _id: guest._id, $or: [{ lastFreeRequestAt: null }, { lastFreeRequestAt: { $lte: new Date(+now - cooldown) } }] },
    { $set: { lastFreeRequestAt: now, ...(input.nickname ? { nickname: input.nickname } : {}) } },
  );
  if (!claimed) {
    const g = await GuestSession.findById(guest._id).orFail();
    const wait = Math.max(1, Math.ceil((+g.lastFreeRequestAt! + cooldown - +now) / 1000));
    throw new AppError(429, 'COOLDOWN', `Wait ${wait}s before your next free request`, { wait });
  }
  const out = await inTransaction((s) => upsertRequest(s, { event, guestId: guest._id, track, nickname: input.nickname, message: event.settings!.allowDedications ? input.message : undefined }));
  publishQueue(String(event._id));
  return { ...out, position: await positionOf(event._id, out.request._id) };
}

export async function vote(event: EventDoc, guest: GuestDoc, requestId: string, on: boolean) {
  assertOpen(event, guest);
  await inTransaction(async (s) => {
    const r = await SongRequest.findOne({ _id: requestId, eventId: event._id, status: { $in: OPEN_STATUSES } }).session(s);
    if (!r) throw conflict('REQUEST_CLOSED', 'This song is no longer waiting');
    const had = await Vote.findOne({ requestId: r._id, guestId: guest._id }).session(s);
    if (on && !had) await Vote.create([{ eventId: event._id, requestId: r._id, guestId: guest._id }], { session: s });
    if (!on && had) await had.deleteOne({ session: s });
    if (on !== !!had) await SongRequest.updateOne({ _id: r._id }, { $inc: { votes: on ? 1 : -1 } }, { session: s });
  });
  publishQueue(String(event._id));
}

export async function openQueue(eventId: Types.ObjectId | string): Promise<RequestDoc[]> {
  return rankQueue((await SongRequest.find({ eventId, status: { $in: OPEN_STATUSES } })) as RequestDoc[]);
}
export async function positionOf(eventId: Types.ObjectId, requestId: Types.ObjectId) {
  return (await openQueue(eventId)).findIndex((r) => r._id.equals(requestId)) + 1;
}

/** When a song leaves the queue, hand-placed songs below it move up by one. */
async function closeGap(eventId: Types.ObjectId, requestId: Types.ObjectId) {
  const pos = (await positionOf(eventId, requestId)) - 1;
  if (pos >= 0) await SongRequest.updateMany({ eventId, status: { $in: OPEN_STATUSES }, pinnedIndex: { $gt: pos } }, { $inc: { pinnedIndex: -1 } });
}

const FLOW: Record<string, string[]> = {
  accepted: ['pending', 'up_next'], up_next: ['pending', 'accepted'], playing: ['pending', 'accepted', 'up_next'],
  played: ['playing', 'up_next', 'accepted'], declined: ['pending', 'accepted', 'up_next'],
};

export async function setStatus(event: EventDoc, requestId: string, next: keyof typeof FLOW) {
  const r = (await SongRequest.findOne({ _id: requestId, eventId: event._id })) as RequestDoc | null;
  if (!r) throw badRequest('NOT_FOUND', 'Request not found');
  if (r.status === next) return r;
  if (!FLOW[next].includes(r.status)) throw conflict('BAD_TRANSITION', `A ${r.status} song cannot become ${next}`);
  const leaves = ['playing', 'played', 'declined'].includes(next);
  if (leaves && r.status !== 'playing') await closeGap(event._id, r._id);
  if (next === 'playing') {
    for (const p of await SongRequest.find({ eventId: event._id, status: 'playing' })) {
      p.set({ status: 'played', open: false, playedAt: new Date() });
      await p.save();
      tellGuests(p as RequestDoc);
    }
    await Event.updateOne({ _id: event._id }, { $set: { nowPlaying: { ...(r.track as any).toObject?.() ?? r.track, requestId: r._id, since: new Date() } } });
  }
  if (next === 'played' && r.status === 'playing') await Event.updateOne({ _id: event._id, 'nowPlaying.requestId': r._id }, { $unset: { nowPlaying: 1 } });
  r.set({ status: next, open: !['played', 'declined'].includes(next), ...(leaves ? { pinnedIndex: null } : {}), ...(next === 'played' ? { playedAt: new Date() } : {}) });
  await r.save();
  tellGuests(r);
  publishQueue(String(event._id));
  return r;
}

export function tellGuests(r: RequestDoc, extra: Record<string, unknown> = {}) {
  emitToGuests(r.guestIds.map(String), 'request:status', { id: String(r._id), status: r.status, title: r.track?.title, ...extra });
}

export async function pin(event: EventDoc, requestId: string, index: number | null) {
  const r = await SongRequest.findOneAndUpdate({ _id: requestId, eventId: event._id, status: { $in: OPEN_STATUSES } }, { $set: { pinnedIndex: index, pinnedAt: index == null ? null : new Date() } });
  if (!r) throw conflict('REQUEST_CLOSED', 'This song is no longer waiting');
  publishQueue(String(event._id));
}
