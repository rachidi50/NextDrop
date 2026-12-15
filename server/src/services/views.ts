import type { EventDoc, RequestDoc } from '../models/index.js';
import { rankQueue } from './queue.js';

const plain = (v: any) => (v?.toObject ? v.toObject() : v);
const split = (rs: RequestDoc[]) => ({ playing: rs.find((r) => r.status === 'playing'), queue: rankQueue(rs.filter((r) => ['pending', 'accepted', 'up_next'].includes(r.status))) });

/** What every guest may see. Dedications, guest references and hidden tip totals never leave the server. */
export function liveState(e: EventDoc, rs: RequestDoc[]) {
  const s = e.settings!, { queue } = split(rs);
  const np = plain(e.nowPlaying);
  return {
    status: e.status,
    settings: { requestsPaused: s.requestsPaused, freeRequests: s.freeRequests, minTip: s.minTip, showTipTotals: s.showTipTotals, allowDedications: s.allowDedications, tipPresets: s.tipPresets, refundPolicy: s.refundPolicy, blockExplicit: s.blockExplicit },
    nowPlaying: np?.title ? { title: np.title, artist: np.artist, artwork: np.artwork, requestId: np.requestId, since: np.since } : null,
    queue: queue.slice(0, 60).map((r, i) => ({ id: String(r._id), track: plain(r.track), status: r.status, votes: r.votes, nickname: r.nickname, boosted: r.tipTotal > 0, tipTotal: s.showTipTotals ? r.tipTotal : null, position: i + 1 })),
  };
}

/** Teammates run the night but never see earnings. */
export function withoutMoney(stats: any) { const { net: _n, gross: _g, ...rest } = stats ?? {}; return rest; }
export function djState(e: EventDoc, rs: RequestDoc[], guests: number) {
  const { playing, queue } = split(rs);
  const map = (r: RequestDoc, i: number) => ({
    id: String(r._id), track: plain(r.track), status: r.status, votes: r.votes, nickname: r.nickname, tipTotal: r.tipTotal, tipCount: r.tipCount,
    notes: r.notes.map(plain), guests: r.guestIds.length, pinned: r.pinnedIndex != null, createdAt: (r as any).createdAt, position: i + 1,
  });
  return { eventId: String(e._id), status: e.status, settings: plain(e.settings), nowPlaying: plain(e.nowPlaying) ?? null, stats: plain(e.stats), guests, playing: playing ? map(playing, -1) : null, queue: queue.map(map) };
}
