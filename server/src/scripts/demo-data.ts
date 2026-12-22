/** Plans and settings (always) plus fictional Moroccan demo data (demo mode only). */
import bcrypt from 'bcryptjs';
import mongoose, { Types } from 'mongoose';
import { env } from '../config/env.js';
import { AuditLog, DJ, EmailOutbox, Event, FinancialLedger, getSettings, GuestSession, Notification, Payout, PlatformSettings, PromoCode, PromoRedemption, Refund, SongRequest, Subscription, SubscriptionPlan, Tip, Transaction, TrialClaim, User, Vote, WebhookEvent } from '../models/index.js';
import { splitTip } from '../services/commission.js';
import { CATALOG } from '../services/music/demo.js';
import { deezerMusic } from '../services/music/deezer.js';
import type { Track } from '../services/music/types.js';
import { songKey } from '../services/queue.js';
import { shortId } from '../utils/crypto.js';
import { days } from '../utils/time.js';

const ALL = { customQr: true, premiumQr: true, advancedAnalytics: true, branding: true, socials: true, customTips: true, covers: true, filtering: true, guestTheme: true, removeBranding: true, exports: true, insights: true };
const NONE = Object.fromEntries(Object.keys(ALL).map((k) => [k, false])) as typeof ALL;
export const PLANS = [
  { code: 'starter', name: 'Starter', price: 4900, commissionBps: 1500, sort: 1, limits: { eventsPerMonth: 5, teamMembers: 0, historyDays: 30 }, features: NONE },
  { code: 'pro', name: 'Pro', price: 9900, commissionBps: 800, sort: 2, recommended: true, limits: { eventsPerMonth: null, teamMembers: 0, historyDays: null }, features: { ...ALL, premiumQr: false, guestTheme: false, removeBranding: false, exports: false, insights: false } },
  { code: 'elite', name: 'Elite', price: 19900, commissionBps: 300, sort: 3, limits: { eventsPerMonth: null, teamMembers: 5, historyDays: null }, features: ALL },
];
/** Only inserts what is missing, so administrator changes are never overwritten. */
export async function ensurePlatform() {
  for (const p of PLANS) await SubscriptionPlan.updateOne({ code: p.code as any }, { $setOnInsert: p }, { upsert: true });
  await getSettings();
}

// Deterministic, so every reset gives the same story.
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

const DJS = [
  { key: 'pro', stageName: 'DJ Atlas', city: 'Casablanca', plan: 'pro', genres: ['Afro house', 'Deep house', 'Chaabi remix'], bio: 'Afro house et remixes chaabi, du Maârif à la Corniche.', socials: { instagram: 'djatlas.demo', soundcloud: 'djatlas-demo', tiktok: 'djatlas.demo' }, venues: [['Nuit Corniche', 'Le Phare Club', 'Casablanca'], ['Rooftop Sessions', 'Terrasse 33', 'Casablanca'], ['Sunset Oasis', 'Palmier Beach Club', 'Marrakech']], nights: 14, crowd: 26 },
  { key: 'starter', stageName: 'Yasmine K', city: 'Rabat', plan: 'starter', genres: ['Pop', 'Raï', 'Mariages'], bio: 'Mariages et soirées privées à Rabat et environs.', venues: [['Mariage Salma & Omar', 'Salle Al Bahia', 'Rabat'], ['Soirée Oudaya', 'Café des Remparts', 'Rabat']], nights: 4, crowd: 14 },
  { key: 'elite', stageName: 'NOMAD SOUND', city: 'Marrakech', plan: 'elite', genres: ['Organic house', 'Melodic techno'], bio: 'Sets longs entre désert et dancefloor.', socials: { instagram: 'nomadsound.demo', youtube: 'nomadsound-demo' }, accent: '#00E5FF', venues: [['Dunes Festival', 'Camp Agafay', 'Marrakech'], ['Medina After Dark', 'Riad Nour Club', 'Marrakech'], ['Atlantic Wave', 'Plage Sud', 'Agadir']], nights: 16, crowd: 34 },
  { key: 'd4', stageName: 'DJ Rif', city: 'Tanger', plan: 'pro', genres: ['Afrobeats'], venues: [['Détroit Night', 'Le Cap Club', 'Tanger']], nights: 6, crowd: 15 },
  { key: 'd5', stageName: 'Selecta Sous', city: 'Agadir', plan: 'starter', genres: ['Reggaeton'], venues: [['Beach Vibes', 'Taghazout Bay Bar', 'Agadir']], nights: 4, crowd: 11 },
  { key: 'd6', stageName: 'Lina Waves', city: 'Casablanca', plan: 'trial', genres: ['House'], venues: [['First Drop', 'Studio Maârif', 'Casablanca']], nights: 2, crowd: 12 },
  { key: 'd7', stageName: 'MC Fassi', city: 'Fès', plan: 'expired', genres: ['Hip-hop'], venues: [['Fès Underground', 'Cave 9', 'Fès']], nights: 3, crowd: 10 },
] as const;
const NAMES = ['Salma', 'Mehdi', 'Imane', 'Youssef', 'Nadia', 'Anas', 'Kenza', 'Hamza', 'Rania', 'Zakaria', 'Ghita', 'Ilyas', 'Sara', 'Reda', 'Hajar', 'Amine', 'Lamia', 'Othmane'];
const NOTES = ['Pour l’anniversaire de Kenza !', 'La table 12 attend celle-là', 'Dédicace à toute l’équipe de Derb Sultan', 'Pour nos 5 ans de mariage', 'Happy birthday Mehdi!', 'S’il te plaît avant minuit', 'تحية لكاع صحاب الدار البيضاء'];
const AMOUNTS = [1000, 1000, 1000, 2000, 2000, 2000, 5000, 5000, 10000, 20000];

/** Adds cover art when Deezer is reachable. The demo looks fine without it. */
async function withArtwork(list: Track[]): Promise<Track[]> {
  if (env.MUSIC_PROVIDER !== 'deezer' || env.isTest) return list;
  const out = [...list];
  for (let i = 0; i < out.length; i += 10)
    await Promise.all(out.slice(i, i + 10).map(async (t, j) => {
      try {
        const [hit] = await deezerMusic.search(`artist:"${t.artist.split(',')[0]}" track:"${t.title.replace(/\(.*\)/, '').trim()}"`, 1);
        if (hit?.artwork) out[i + j] = { ...t, artwork: hit.artwork };
      } catch { /* offline */ }
    }));
  return out;
}

export async function resetDemo() {
  if (!env.DEMO_MODE) throw new Error('Demo data can only be loaded with DEMO_MODE=true');
  seed = 7;
  const tracks = await withArtwork(CATALOG);
  for (const m of [AuditLog, DJ, EmailOutbox, Event, FinancialLedger, GuestSession, Notification, Payout, PromoCode, PromoRedemption, Refund, SongRequest, Subscription, Tip, Transaction, TrialClaim, User, Vote, WebhookEvent, SubscriptionPlan, PlatformSettings]) await (m as mongoose.Model<any>).collection.deleteMany({});
  await ensurePlatform();

  const now = Date.now();
  const docs = { users: [] as any[], djs: [] as any[], events: [] as any[], guests: [] as any[], requests: [] as any[], votes: [] as any[], tips: [] as any[], txs: [] as any[], ledger: [] as any[], payouts: [] as any[], subs: [] as any[], claims: [] as any[], notes: [] as any[] };
  // Public demo password, documented in the README. Demo sign-in does not need it.
  const passwordHash = await bcrypt.hash('demo-nextdrop', 10);
  const verified = new Date(now - days(90));
  docs.users.push({ _id: new Types.ObjectId(), email: 'admin@demo.nextdrop.dj', passwordHash, role: 'admin', name: 'NextDrop', locale: 'fr', emailVerifiedAt: verified });

  const journal = (name: string, at: Date, ref: { type: string; id: Types.ObjectId }, lines: [string, number, Types.ObjectId?][]) =>
    lines.filter((l) => l[1]).forEach(([account, amount, djId]) => docs.ledger.push({ journal: name, account, amount, djId, refType: ref.type, refId: ref.id, simulated: true, createdAt: at }));

  for (const d of DJS) {
    const djId = new Types.ObjectId(), userId = new Types.ObjectId(), joined = new Date(now - days(d.plan === 'trial' ? 18 : 88));
    const bal = { pending: 0, available: 0, reserved: 0 };
    const planCode = d.plan === 'trial' ? 'pro' : d.plan === 'expired' ? 'starter' : d.plan;
    const plan = PLANS.find((p) => p.code === planCode)!;
    docs.users.push({ _id: userId, djId, email: `${d.key}@demo.nextdrop.dj`, passwordHash, role: 'dj', name: d.stageName, locale: 'fr', emailVerifiedAt: verified, createdAt: joined, lastLoginAt: new Date(now - days(int(0, 5))) });

    // Subscription history: one payment a month.
    const paidMonths = d.plan === 'trial' ? 0 : d.plan === 'expired' ? 1 : 2;
    let periodStart = new Date(now - days(58 - int(0, 6)));
    for (let m = 0; m < paidMonths; m++) {
      const at = new Date(+periodStart + days(30 * m)), id = new Types.ObjectId();
      docs.txs.push({ _id: id, publicId: `TX-${shortId(10).toUpperCase()}`, kind: 'subscription', djId, amount: plan.price, currency: 'MAD', planCode, commission: 0, processingFee: 0, net: 0, status: 'paid', method: 'visa', provider: 'demo', providerRef: `demo_seed_${id}`, idempotencyKey: `seed:${id}`, simulated: true, city: d.city, paidAt: at, createdAt: at, meta: { planCode, listPrice: plan.price } });
      journal(`sub:${id}`, at, { type: 'transaction', id }, [['provider_clearing', -plan.price], ['platform_subscription', plan.price]]);
      if (m === paidMonths - 1) periodStart = at;
    }
    docs.subs.push(d.plan === 'trial'
      ? { djId, planCode: 'pro', status: 'trialing', trialEndsAt: new Date(now + days(12)), remindersSent: [], simulated: true, pricePaid: 0, createdAt: joined }
      : d.plan === 'expired' ? { djId, planCode, status: 'expired', currentPeriodStart: periodStart, currentPeriodEnd: new Date(+periodStart + days(30)), pricePaid: plan.price, remindersSent: [], simulated: true, createdAt: joined }
      : { djId, planCode, status: 'active', currentPeriodStart: periodStart, currentPeriodEnd: new Date(+periodStart + days(30)), pricePaid: plan.price, remindersSent: ['s7', 's3'], simulated: true, createdAt: joined });

    const isLive = ['pro', 'starter', 'elite'].includes(d.key);
    for (let n = 0; n < d.nights + (isLive ? 1 : 0); n++) {
      const live = isLive && n === d.nights;
      const [name, venue, city] = d.venues[live ? 0 : n % d.venues.length];
      const span = d.plan === 'trial' ? 16 : 80;
      const night = new Date(now - days(Math.max(1, Math.round(span - (n * span) / d.nights))));
      const startedAt = live ? new Date(now - 95 * 60_000) : new Date(Date.UTC(night.getUTCFullYear(), night.getUTCMonth(), night.getUTCDate(), 21, int(0, 45)));
      if (!live && +startedAt > now - 5 * 3600_000) startedAt.setTime(+startedAt - days(1));
      const endedAt = new Date(+startedAt + 4.5 * 3600_000), eventId = new Types.ObjectId();
      const stats = { requests: 0, tips: 0, gross: 0, net: 0, peakGuests: live ? 0 : int(d.crowd, d.crowd * 3) };
      const guests = Array.from({ length: live ? Math.min(d.crowd, 18) : d.crowd }, (_, i) => ({ _id: new Types.ObjectId(), eventId, tokenHash: i < 4 ? `seed-regular-${d.key}-${i}` : `seed-${new Types.ObjectId()}`, ref: `G-${shortId(6).toUpperCase()}`, nickname: pick(NAMES), locale: pick(['fr', 'fr', 'fr', 'ary', 'ary', 'en', 'ar']), blocked: false, simulated: true, lastSeenAt: startedAt, createdAt: startedAt }));
      docs.guests.push(...guests);
      const pool = [...tracks].sort(() => rnd() - 0.5).slice(0, live ? 9 : int(10, 18));
      let nowPlaying: any;
      pool.forEach((track, i) => {
        const id = new Types.ObjectId(), g = pick(guests), fans = guests.filter(() => rnd() < 0.18).slice(0, 7);
        const at = live ? new Date(now - (70 - i * 7) * 60_000) : new Date(+startedAt + (i + 1) * 13 * 60_000);
        const status = live ? (i === 0 ? 'playing' : i === 1 ? 'up_next' : i < 4 ? 'accepted' : 'pending') : rnd() < 0.78 ? 'played' : 'declined';
        const voters = [...new Map([g, ...fans].map((x) => [String(x._id), x])).values()];
        let tipTotal = 0, tipCount = 0;
        const notes: any[] = rnd() < 0.35 ? [{ nickname: g.nickname, message: pick(NOTES), amount: 0, at }] : [];
        if (status !== 'declined' && rnd() < (live ? 0.55 : 0.5)) for (let k = 0; k < (rnd() < 0.25 ? 2 : 1); k++) {
          const amount = pick(AMOUNTS), tipId = new Types.ObjectId(), txId = new Types.ObjectId(), paidAt = new Date(+at + k * 60_000);
          const bps = plan.commissionBps, s = splitTip(amount, bps), availableAt = new Date(+paidAt + 24 * 3600_000), released = +availableAt < now;
          docs.tips.push({ _id: tipId, eventId, djId, guestId: g._id, requestId: id, transactionId: txId, amount, nickname: g.nickname, status: 'confirmed', track, createdAt: paidAt });
          docs.txs.push({ _id: txId, publicId: `TX-${shortId(10).toUpperCase()}`, kind: 'tip', djId, eventId, guestId: g._id, guestRef: g.ref, requestId: id, tipId, amount, currency: 'MAD', planCode: d.plan === 'trial' ? 'trial' : planCode, commissionBps: bps, commission: s.commission, processingFee: 0, net: s.net, status: 'paid', method: pick(['visa', 'mastercard', 'cmi', 'wallet']), provider: 'demo', providerRef: `demo_seed_${txId}`, idempotencyKey: `seed:${txId}`, simulated: true, city, paidAt, availableAt, releasedAt: released ? availableAt : null, createdAt: paidAt });
          const ref = { type: 'transaction', id: txId };
          journal(`tip:${txId}`, paidAt, ref, [['provider_clearing', -amount], ['platform_commission', s.commission], ['dj_pending', s.net, djId]]);
          if (released) { journal(`release:${txId}`, availableAt, ref, [['dj_pending', -s.net, djId], ['dj_available', s.net, djId]]); bal.available += s.net; } else bal.pending += s.net;
          tipTotal += amount; tipCount++; stats.tips++; stats.gross += amount; stats.net += s.net;
        }
        stats.requests++;
        docs.requests.push({ _id: id, eventId, djId, track, songKey: songKey(track.title, track.artist), status, open: live, tipTotal, tipCount, votes: voters.length, nickname: g.nickname, guestIds: voters.map((v) => v._id), notes, pinnedIndex: null, createdAt: at, ...(status === 'played' ? { playedAt: new Date(+at + 600_000) } : {}) });
        voters.forEach((v) => docs.votes.push({ eventId, requestId: id, guestId: v._id, createdAt: at }));
        if (status === 'playing') nowPlaying = { ...track, requestId: id, since: new Date(now - 90_000) };
      });
      const slug = live ? (d.key === 'pro' ? 'demo-live' : `demo-${d.key}`) : shortId(10);
      docs.events.push({ _id: eventId, djId, slug, name, venue, city, startsAt: startedAt, endsAt: endedAt, startedAt, ...(live ? { status: 'live', nowPlaying } : { status: 'ended', endedAt }), stats, createdAt: new Date(+startedAt - days(int(3, 12))), theme: { background: 'beam', hideBranding: d.key === 'elite', ...(d.key === 'elite' ? { accent: '#00E5FF', welcome: 'Bienvenue sous les étoiles d’Agafay.' } : {}) }, qrStyle: { fg: '#08080C', bg: '#FFFFFF', shape: d.key === 'elite' ? 'rounded' : 'square', logo: d.key === 'elite' }, settings: { requestsPaused: false, freeRequests: true, minTip: 1000, blockExplicit: false, showTipTotals: true, allowDedications: true, cooldownSec: 60, tipPresets: [1000, 2000, 5000, 10000, 20000], refundPolicy: 'declined' } });
    }
    if (d.key === 'pro' || d.key === 'elite') for (const [k, inDays] of [[1, 4], [2 % d.venues.length, 11]]) {
      const [name, venue, city] = d.venues[k], start = new Date(now + days(inDays));
      start.setUTCHours(21, 0, 0, 0);
      docs.events.push({ _id: new Types.ObjectId(), djId, slug: shortId(10), name, venue, city, startsAt: start, endsAt: new Date(+start + 5 * 3600_000), status: 'scheduled', stats: { requests: 0, tips: 0, gross: 0, net: 0, peakGuests: 0 }, createdAt: new Date(now - days(2)), qrStyle: { fg: '#08080C', bg: '#FFFFFF', shape: 'square', logo: false }, theme: { background: 'beam', hideBranding: false }, settings: { requestsPaused: false, freeRequests: true, minTip: 1000, blockExplicit: false, showTipTotals: true, allowDedications: true, cooldownSec: 60, tipPresets: [1000, 2000, 5000, 10000, 20000], refundPolicy: 'declined' } });
    }

    // Withdrawals in different states.
    const plans: [string, number, number][] = d.key === 'pro' || d.key === 'elite' ? [['completed', 0.35, 30], ['completed', 0.2, 12], ['pending', 0.15, 1]] : d.key === 'd4' ? [['processing', 0.4, 2]] : [];
    const base = bal.available;
    for (const [status, share, ago] of plans) {
      const amount = Math.floor((base * share) / 1000) * 1000;
      if (amount < 10000) continue;
      const id = new Types.ObjectId(), at = new Date(now - days(ago)), done = status === 'completed';
      journal(`payout:${id}`, at, { type: 'payout', id }, [['dj_available', -amount, djId], ['dj_reserved', amount, djId]]);
      bal.available -= amount;
      if (done) journal(`payout-done:${id}`, at, { type: 'payout', id }, [['dj_reserved', -amount, djId], ['provider_clearing', amount]]); else bal.reserved += amount;
      docs.payouts.push({ _id: id, publicId: `WD-${shortId(10).toUpperCase()}`, djId, amount, status, accountLast4: '0042', accountHolder: d.stageName, idempotencyKey: `seed:${id}`, simulated: true, createdAt: at, history: [{ status: 'pending', at, by: 'dj' }, ...(status !== 'pending' ? [{ status, at: new Date(+at + days(1)), by: 'admin' }] : [])] });
    }
    docs.djs.push({ _id: djId, userId, stageName: d.stageName, city: d.city, bio: 'bio' in d ? d.bio : '', genres: [...d.genres], socials: 'socials' in d ? d.socials : {}, accent: 'accent' in d ? d.accent : '#8B5CF6', balance: bal, payoutAccount: plans.length ? { holder: d.stageName, bankCode: '230', last4: '0042', status: 'verified', simulated: true } : { status: 'none' }, status: 'active', isDemo: true, createdAt: joined, defaults: { requestsPaused: false, freeRequests: true, minTip: 1000, blockExplicit: false, showTipTotals: true, allowDedications: true, cooldownSec: 60, tipPresets: [1000, 2000, 5000, 10000, 20000], refundPolicy: 'declined' }, blacklist: { songs: [], artists: [] }, blockedGuests: [] });
  }

  const put = (m: mongoose.Model<any>, rows: any[]) => (rows.length ? m.insertMany(rows, { ordered: true }) : Promise.resolve([]));
  await put(User, docs.users); await put(DJ, docs.djs); await put(Subscription, docs.subs); await put(Event, docs.events); await put(GuestSession, docs.guests);
  await put(SongRequest, docs.requests); await put(Vote, docs.votes); await put(Tip, docs.tips); await put(Transaction, docs.txs); await put(FinancialLedger, docs.ledger); await put(Payout, docs.payouts);
  await PromoCode.create([{ code: 'DROP50', type: 'percent', value: 50, plans: [], maxUses: 100 }, { code: 'ELITE40', type: 'fixed', value: 4000, plans: ['elite'], maxUses: 50 }]);
  await AuditLog.create({ actorLabel: 'system', actorRole: 'system', action: 'demo.reset' });
  return { djs: docs.djs.length, events: docs.events.length, requests: docs.requests.length, transactions: docs.txs.length };
}
