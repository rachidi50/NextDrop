import { Types } from 'mongoose';
import type { Session } from '../config/db.js';
import { DJ, FinancialLedger, type LedgerAccount } from '../models/index.js';

interface Line { account: LedgerAccount; amount: number; djId?: Types.ObjectId }
const BALANCE: Partial<Record<LedgerAccount, string>> = { dj_pending: 'balance.pending', dj_available: 'balance.available', dj_reserved: 'balance.reserved' };

/**
 * Posts a balanced journal and updates the DJ's cached balance in the same transaction.
 * The journal name is unique per account, so replaying the same movement fails instead of paying twice.
 */
export async function post(s: Session, journal: string, ref: { type: 'transaction' | 'payout' | 'refund'; id: Types.ObjectId; simulated?: boolean }, lines: Line[]) {
  const used = lines.filter((l) => l.amount !== 0);
  if (used.reduce((n, l) => n + l.amount, 0) !== 0) throw new Error(`Unbalanced journal ${journal}`);
  await FinancialLedger.create(used.map((l) => ({ journal, ...l, refType: ref.type, refId: ref.id, simulated: ref.simulated })), { session: s, ordered: true });
  for (const l of used) {
    const field = BALANCE[l.account];
    if (field) await DJ.updateOne({ _id: l.djId }, { $inc: { [field]: l.amount } }, { session: s });
  }
}

/** Compares cached balances with the ledger. Any row returned is a bug to investigate. */
export async function reconcile() {
  const [sums, djs, total] = await Promise.all([
    FinancialLedger.aggregate([{ $match: { djId: { $ne: null } } }, { $group: { _id: { dj: '$djId', account: '$account' }, sum: { $sum: '$amount' } } }]),
    DJ.find({}, { balance: 1, stageName: 1 }).lean(),
    FinancialLedger.aggregate([{ $group: { _id: null, sum: { $sum: '$amount' }, entries: { $sum: 1 } } }]),
  ]);
  const map = new Map(sums.map((x) => [`${x._id.dj}:${x._id.account}`, x.sum as number]));
  const mismatches = djs.flatMap((d) =>
    (['pending', 'available', 'reserved'] as const)
      .map((k) => ({ djId: String(d._id), stageName: d.stageName, account: k, cached: d.balance?.[k] ?? 0, ledger: map.get(`${d._id}:dj_${k}`) ?? 0 }))
      .filter((r) => r.cached !== r.ledger));
  const net = total[0]?.sum ?? 0;
  return { balanced: net === 0 && mismatches.length === 0, net, entries: total[0]?.entries ?? 0, mismatches };
}
