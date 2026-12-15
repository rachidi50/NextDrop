import { Types, type PipelineStage } from 'mongoose';
import { Event, GuestSession, Payout, SongRequest, Subscription, SubscriptionPlan, Tip, Transaction, DJ } from '../models/index.js';
import { dayKey, days, startOfDay, startOfMonth, TZ } from '../utils/time.js';

const sumFields = { gross: { $sum: '$amount' }, commission: { $sum: '$commission' }, fees: { $sum: '$processingFee' }, net: { $sum: '$net' }, count: { $sum: 1 } };
const ZERO = { gross: 0, commission: 0, fees: 0, net: 0, count: 0 };
export type Range = { from: Date; to: Date };
const byDay = (f = '$paidAt') => ({ $dateToString: { date: f, format: '%Y-%m-%d', timezone: TZ } });

export async function totals(match: Record<string, unknown>) {
  const [r] = await Transaction.aggregate([{ $match: { status: 'paid', ...match } as any }, { $group: { _id: null, ...sumFields } }, { $project: { _id: 0 } }]);
  return (r ?? ZERO) as typeof ZERO;
}

/** One point per day, including days without sales. */
export async function dailySeries(match: Record<string, unknown>, range: Range) {
  const rows = await Transaction.aggregate([{ $match: { status: 'paid', paidAt: { $gte: range.from, $lte: range.to }, ...match } as any }, { $group: { _id: byDay(), ...sumFields } }]);
  const map = new Map(rows.map((r) => [r._id, r]));
  const out = [];
  for (let t = startOfDay(range.from).getTime() + days(0.5); t <= range.to.getTime() + days(0.5); t += days(1)) {
    const d = dayKey(new Date(t));
    if (d > dayKey(range.to)) break;
    const r = map.get(d) ?? ZERO;
    out.push({ date: d, gross: r.gross, commission: r.commission, fees: r.fees, net: r.net, count: r.count });
  }
  return out;
}

const top = (field: PipelineStage.Group['$group']['_id'], match: Record<string, unknown>, limit: number): PipelineStage[] => [
  { $match: match }, { $group: { _id: field, requests: { $sum: { $max: [{ $size: '$guestIds' }, 1] } }, tips: { $sum: '$tipTotal' }, title: { $first: '$track.title' }, artist: { $first: '$track.artist' }, artwork: { $max: '$track.artwork' } } },
  { $sort: { requests: -1, tips: -1 } }, { $limit: limit },
];
export const topSongs = (m: Record<string, unknown>, n = 5) => SongRequest.aggregate(top('$songKey', m, n));
export const topArtists = (m: Record<string, unknown>, n = 5) => SongRequest.aggregate(top('$track.artist', m, n));

export async function djOverview(djId: Types.ObjectId, range: Range) {
  const dj = await DJ.findById(djId).orFail();
  const tip = { djId, kind: 'tip' };
  const inRange = { djId, createdAt: { $gte: range.from, $lte: range.to } };
  const [all, today, month, period, series, songs, artists, recent, upcoming, requests, paidOut] = await Promise.all([
    totals(tip), totals({ ...tip, paidAt: { $gte: startOfDay() } }), totals({ ...tip, paidAt: { $gte: startOfMonth() } }),
    totals({ ...tip, paidAt: { $gte: range.from, $lte: range.to } }), dailySeries(tip, range), topSongs(inRange), topArtists(inRange),
    Transaction.find({ ...tip, status: { $in: ['paid', 'refunded'] } } as any).sort({ paidAt: -1 }).limit(6).populate('eventId', 'name').lean(),
    Event.find({ djId, deletedAt: null, status: { $in: ['scheduled', 'live'] } }).sort({ startsAt: 1 }).limit(4).lean(),
    SongRequest.countDocuments(inRange),
    Payout.aggregate([{ $match: { djId, status: 'completed' } }, { $group: { _id: null, sum: { $sum: '$amount' } } }]),
  ]);
  return { balance: dj.balance, all, today, month, period, series, songs, artists, recent, upcoming, requests, withdrawn: paidOut[0]?.sum ?? 0 };
}

export async function djAnalytics(djId: Types.ObjectId, range: Range, insights: boolean) {
  const m = { djId, createdAt: { $gte: range.from, $lte: range.to } };
  const [byHour, funnel, amounts, events, songs, artists, cities] = await Promise.all([
    SongRequest.aggregate([{ $match: m }, { $group: { _id: { $hour: { date: '$createdAt', timezone: TZ } }, requests: { $sum: 1 } } }]),
    SongRequest.aggregate([{ $match: m }, { $group: { _id: null, total: { $sum: 1 }, paid: { $sum: { $cond: [{ $gt: ['$tipTotal', 0] }, 1, 0] } }, played: { $sum: { $cond: [{ $eq: ['$status', 'played'] }, 1, 0] } }, declined: { $sum: { $cond: [{ $eq: ['$status', 'declined'] }, 1, 0] } } } }]),
    Tip.aggregate([{ $match: { ...m, status: 'confirmed' } }, { $group: { _id: '$amount', count: { $sum: 1 }, sum: { $sum: '$amount' } } }, { $sort: { _id: 1 } }]),
    Event.find({ djId, status: { $in: ['live', 'ended'] }, startsAt: { $gte: range.from, $lte: range.to } }, { name: 1, city: 1, startsAt: 1, stats: 1 }).sort({ 'stats.net': -1 }).limit(8).lean(),
    topSongs(m, 10), topArtists(m, 10),
    Transaction.aggregate([{ $match: { djId, kind: 'tip', status: 'paid', paidAt: { $gte: range.from, $lte: range.to } } }, { $group: { _id: '$city', net: { $sum: '$net' }, count: { $sum: 1 } } }, { $sort: { net: -1 } }]),
  ]);
  const f = funnel[0] ?? { total: 0, paid: 0, played: 0, declined: 0 };
  const tips = amounts.reduce((a, x) => ({ n: a.n + x.count, sum: a.sum + x.sum }), { n: 0, sum: 0 });
  let audience = null;
  if (insights) {
    const ids = (await Event.find({ djId, startsAt: { $gte: range.from, $lte: range.to } }, { _id: 1 }).lean()).map((e) => e._id);
    const [locales, returning, supporters] = await Promise.all([
      GuestSession.aggregate([{ $match: { eventId: { $in: ids } } }, { $group: { _id: { $ifNull: ['$locale', 'fr'] }, count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      GuestSession.aggregate([{ $match: { eventId: { $in: ids } } }, { $group: { _id: '$tokenHash', n: { $sum: 1 } } }, { $group: { _id: null, guests: { $sum: 1 }, returning: { $sum: { $cond: [{ $gt: ['$n', 1] }, 1, 0] } } } }]),
      Tip.aggregate([{ $match: { ...m, status: 'confirmed' } }, { $group: { _id: '$guestId', sum: { $sum: '$amount' }, tips: { $sum: 1 }, nickname: { $max: '$nickname' } } }, { $sort: { sum: -1 } }, { $limit: 5 }]),
    ]);
    audience = { locales, guests: returning[0]?.guests ?? 0, returning: returning[0]?.returning ?? 0, supporters: supporters.map((s) => ({ nickname: s.nickname, sum: s.sum, tips: s.tips })) };
  }
  return { byHour: Array.from({ length: 24 }, (_, h) => ({ hour: h, requests: byHour.find((b) => b._id === h)?.requests ?? 0 })), funnel: f, amounts, averageTip: tips.n ? Math.round(tips.sum / tips.n) : 0, events, songs, artists, cities, audience };
}

export async function adminOverview(range: Range) {
  const paid = { paidAt: { $gte: range.from, $lte: range.to } };
  const month = startOfMonth();
  const [djs, suspended, subs, plans, tips, subRev, tipsAll, subAll, series, subSeries, payouts, live, requests, cities, canceled, endedRecently, activeDjs, renewed] = await Promise.all([
    DJ.countDocuments({ status: { $ne: 'deleted' } }), DJ.countDocuments({ status: 'suspended' }),
    Subscription.aggregate([{ $group: { _id: { status: '$status', plan: '$planCode' }, n: { $sum: 1 } } }]), SubscriptionPlan.find().sort({ sort: 1 }).lean(),
    totals({ kind: 'tip', ...paid }), totals({ kind: 'subscription', ...paid }), totals({ kind: 'tip' }), totals({ kind: 'subscription' }),
    dailySeries({ kind: 'tip' }, range), dailySeries({ kind: 'subscription' }, range),
    Payout.aggregate([{ $match: { status: { $in: ['pending', 'processing'] } } }, { $group: { _id: null, n: { $sum: 1 }, sum: { $sum: '$amount' } } }]),
    Event.countDocuments({ status: 'live' }), SongRequest.countDocuments(),
    Transaction.aggregate([{ $match: { status: 'paid', ...paid } }, { $group: { _id: '$city', volume: { $sum: { $cond: [{ $eq: ['$kind', 'tip'] }, '$amount', 0] } }, revenue: { $sum: { $cond: [{ $eq: ['$kind', 'tip'] }, '$commission', '$amount'] } } } }, { $sort: { revenue: -1 } }]),
    Subscription.countDocuments({ $or: [{ cancelAtPeriodEnd: true }, { canceledAt: { $gte: range.from } }] }),
    Subscription.countDocuments({ status: 'expired', pricePaid: { $gt: 0 } }),
    Event.distinct('djId', { startedAt: { $gte: new Date(Date.now() - days(30)) } }),
    Transaction.aggregate([{ $match: { kind: 'subscription', status: 'paid', paidAt: { $gte: month } } }, { $group: { _id: '$djId' } }, { $count: 'n' }]),
  ]);
  const count = (status: string, plan?: string) => subs.filter((s) => s._id.status === status && (!plan || s._id.plan === plan)).reduce((n, s) => n + s.n, 0);
  const distribution = plans.map((p) => ({ code: p.code, name: p.name, count: count('active', p.code!), mrr: count('active', p.code!) * p.price }));
  const mrr = distribution.reduce((n, d) => n + d.mrr, 0), active = count('active');
  return {
    djs, suspended, activeDjs: activeDjs.length, activeSubscriptions: active, trials: count('trialing'), expired: count('expired'), mrr, arr: mrr * 12,
    tipVolume: tips.gross, commissions: tips.commission, subscriptionRevenue: subRev.gross, platformRevenue: tips.commission + subRev.gross,
    allTime: { tipVolume: tipsAll.gross, commissions: tipsAll.commission, subscriptionRevenue: subAll.gross, platformRevenue: tipsAll.commission + subAll.gross },
    series: series.map((s, i) => ({ date: s.date, tips: s.gross, commission: s.commission, subscription: subSeries[i]?.gross ?? 0 })),
    pendingWithdrawals: { count: payouts[0]?.n ?? 0, sum: payouts[0]?.sum ?? 0 }, activeEvents: live, requests, cities, distribution, cancellations: canceled,
    retention: active + endedRecently ? Math.round((active / (active + endedRecently)) * 1000) / 10 : null, paidThisMonth: renewed[0]?.n ?? 0,
  };
}
