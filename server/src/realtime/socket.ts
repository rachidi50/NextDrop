import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { Event, GuestSession, SongRequest } from '../models/index.js';
import { GUEST_COOKIE, SESSION_COOKIE, userFromToken } from '../middleware/index.js';
import { sha256 } from '../utils/crypto.js';
import { liveState, djState, withoutMoney } from '../services/views.js';

let io: Server | undefined;
const presence = new Map<string, Map<string, number>>(); // eventId -> guestId -> open tabs

// Everything below comes from a stranger's browser: a bad value must never throw, or the whole server stops.
const decode = (v: string) => { try { return decodeURIComponent(v); } catch { return ''; } };
const cookies = (h = '') => Object.fromEntries(h.split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), decode(c.slice(i + 1))]; }));
/** Another website must not open a live connection with a visitor's cookies. */
function ownPage(origin: string | undefined, host: string | undefined) {
  if (!env.isProd || !origin) return true;
  try { return origin === new URL(env.PUBLIC_APP_URL).origin || new URL(origin).host === host; } catch { return false; }
}
const MAX_JOINS = 30; // a phone joins one event, and again after each reconnection
export const activeGuests = (eventId: string) => presence.get(eventId)?.size ?? 0;

export function startSocket(http: HttpServer) {
  io = new Server(http, { cors: env.isProd ? undefined : { origin: true, credentials: true }, maxHttpBufferSize: 1e4, pingTimeout: 30_000, allowRequest: (req, done) => done(null, ownPage(req.headers.origin, req.headers.host)) });
  io.on('connection', (socket) => {
    const jar = cookies(socket.handshake.headers.cookie);
    let joined: { eventId: string; guestId: string } | null = null, joins = 0;

    // DJ dashboard
    void userFromToken(jar[SESSION_COOKIE]).then((u) => { 
      if (!u?.djId || !socket.connected) return;
      void socket.join([`dj:${u.djId}`, `${u.role === 'dj' ? 'owner' : 'team'}:${u.djId}`, `user:${u._id}`]);
    });

    // Guests and venue screens
    const join = async (slug: unknown, ack: (v: unknown) => void) => {
      if (typeof slug !== 'string' || slug.length > 64 || ++joins > MAX_JOINS) return ack({ ok: false });
      const event = await Event.findOne({ slug, deletedAt: null }, { _id: 1 }).catch(() => null);
      if (!event) return ack({ ok: false });
      const eventId = String(event._id);
      void socket.join(`event:${eventId}`);
      const token = jar[GUEST_COOKIE];
      const guest = token ? await GuestSession.findOne({ eventId, tokenHash: sha256(token) }, { _id: 1 }) : null;
      if (guest && !joined && socket.connected) {
        joined = { eventId, guestId: String(guest._id) };
        void socket.join(`guest:${guest._id}`);
        const room = presence.get(eventId) ?? new Map();
        room.set(joined.guestId, (room.get(joined.guestId) ?? 0) + 1);
        presence.set(eventId, room);
        sendPresence(eventId);
      }
      ack({ ok: true });
    };
    socket.on('event:join', (slug: unknown, ack: unknown) => {
      join(slug, typeof ack === 'function' ? (ack as (v: unknown) => void) : () => {}).catch((e) => console.error(e));
    });
    socket.on('disconnect', () => {
      if (!joined) return;
      const room = presence.get(joined.eventId);
      const n = (room?.get(joined.guestId) ?? 1) - 1;
      if (n <= 0) room?.delete(joined.guestId); else room?.set(joined.guestId, n);
      sendPresence(joined.eventId);
    });
  });
  return io;
}

const timers = new Map<string, NodeJS.Timeout>();
function debounce(key: string, ms: number, fn: () => Promise<void>) {
  if (timers.has(key)) return;
  timers.set(key, setTimeout(() => { timers.delete(key); fn().catch((e) => console.error(e)); }, ms));
}
function sendPresence(eventId: string) {
  debounce(`p:${eventId}`, 500, async () => {
    const n = activeGuests(eventId);
    const ev = await Event.findByIdAndUpdate(eventId, { $max: { 'stats.peakGuests': n } }, { projection: { djId: 1 } });
    if (ev) io?.to(`dj:${ev.djId}`).emit('presence', { eventId, guests: n });
  });
}

/** Sends the full queue, at most once per 120 ms per event, so a busy floor does not flood phones. */
export function publishQueue(eventId: string) {
  if (!io) return;
  debounce(`q:${eventId}`, 120, async () => {
    const event = await Event.findById(eventId);
    if (!event) return;
    const requests = await SongRequest.find({ eventId, open: true });
    io!.to(`event:${eventId}`).emit('state', liveState(event as any, requests as any));
    const state = djState(event as any, requests as any, activeGuests(eventId));
    io!.to(`owner:${event.djId}`).emit('dj:state', state);
    io!.to(`team:${event.djId}`).emit('dj:state', { ...state, stats: withoutMoney(state.stats) });
  });
}
export const emitToDj = (djId: string, name: string, data: unknown) => void io?.to(`dj:${djId}`).emit(name, data);
/** For what only the account owner may see: earnings, withdrawals, subscription. */
export const emitToOwner = (djId: string, name: string, data: unknown) => void io?.to(`owner:${djId}`).emit(name, data);
/** Closes live connections after a password change or a removal. Browsers that are still signed in reconnect by themselves. */
export const dropConnections = (userIds: unknown[]) => void (userIds.length && io?.in(userIds.map((i) => `user:${i}`)).disconnectSockets(true));
export const emitToGuests = (ids: string[], name: string, data: unknown) => void (ids.length && io?.to(ids.map((i) => `guest:${i}`)).emit(name, data));
