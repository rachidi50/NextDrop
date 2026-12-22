import { inTransaction } from '../config/db.js';
import { DJ, getSettings, Payout, User, type DJDoc } from '../models/index.js';
import { badRequest, conflict } from '../utils/errors.js';
import { notify } from './audit.js';
import { post } from './ledger.js';
import { sendMail } from './mailer.js';
import { getProvider } from './payments/index.js';
import { newPublicId } from './transactions.js';

const BANKS: Record<string, string> = { '007': 'Attijariwafa bank', '011': 'Bank of Africa', '013': 'BMCI', '021': 'Crédit du Maroc', '022': 'Société Générale Maroc', '101': 'Banque Populaire', '190': 'Banque Populaire', '225': 'Crédit Agricole du Maroc', '230': 'CIH Bank', '350': 'Al Barid Bank' };
export const bankName = (code?: string | null) => (code ? BANKS[code] ?? `Banque ${code}` : '');

/** Moroccan RIB: 24 digits, the last two being a modulo-97 key over the whole number. */
export function isValidRib(rib: string) {
  return /^\d{24}$/.test(rib) && BigInt(rib.slice(0, 22)) * 100n % 97n === 97n - BigInt(rib.slice(22));
}
/** A well-formed number that belongs to nobody, for demo mode. */
export function sampleRib() {
  const base = '230780' + Array.from({ length: 16 }, () => Math.floor(Math.random() * 10)).join('');
  return base + String(97n - (BigInt(base) * 100n) % 97n).padStart(2, '0');
}

export async function requestPayout(dj: DJDoc, amount: number, idempotencyKey: string) {
  const prior = await Payout.findOne({ djId: dj._id, idempotencyKey });
  if (prior) return prior;
  const { minWithdrawal } = await getSettings();
  if (amount < minWithdrawal) throw badRequest('WITHDRAW_MIN', `The minimum withdrawal is ${minWithdrawal / 100} DH`);
  if (dj.payoutAccount?.status !== 'verified') throw badRequest('NO_PAYOUT_ACCOUNT', 'Add your bank details first');
  const simulated = getProvider().simulated;
  const payout = await inTransaction(async (s) => {
    // The balance check and the debit are one atomic write: two requests cannot spend the same money.
    const ok = await DJ.findOneAndUpdate({ _id: dj._id, 'balance.available': { $gte: amount } }, { $currentDate: { updatedAt: true } }, { session: s });
    if (!ok) throw badRequest('INSUFFICIENT', 'Your available balance is too low');
    const [p] = await Payout.create([{ publicId: newPublicId('WD'), djId: dj._id, amount, idempotencyKey, accountLast4: dj.payoutAccount!.last4, accountHolder: dj.payoutAccount!.holder, simulated, history: [{ status: 'pending', at: new Date(), by: 'dj' }] }], { session: s });
    await post(s, `payout:${p._id}`, { type: 'payout', id: p._id, simulated }, [{ account: 'dj_available', amount: -amount, djId: dj._id }, { account: 'dj_reserved', amount, djId: dj._id }]);
    return p;
  }).catch(async (e) => {
    const same = e.code === 11000 && (await Payout.findOne({ djId: dj._id, idempotencyKey })); // the same request sent twice at once
    if (same) return same;
    throw e;
  });
  return payout;
}

const NEXT: Record<string, string[]> = { processing: ['pending'], rejected: ['pending'], completed: ['processing'], failed: ['processing'] };

export async function movePayout(id: string, status: 'processing' | 'completed' | 'failed' | 'rejected', by: string, note?: string) {
  const payout = await inTransaction(async (s) => {
    const p = await Payout.findOneAndUpdate({ _id: id, status: { $in: NEXT[status] } } as any, { $set: { status, ...(note ? { note } : {}) }, $push: { history: { status, at: new Date(), by } } }, { session: s, returnDocument: 'after' });
    if (!p) throw conflict('BAD_TRANSITION', `This withdrawal cannot become ${status}`);
    const ref = { type: 'payout' as const, id: p._id, simulated: !!p.simulated };
    if (status === 'completed') await post(s, `payout-done:${p._id}`, ref, [{ account: 'dj_reserved', amount: -p.amount, djId: p.djId }, { account: 'provider_clearing', amount: p.amount }]);
    if (status === 'failed' || status === 'rejected') await post(s, `payout-back:${p._id}`, ref, [{ account: 'dj_reserved', amount: -p.amount, djId: p.djId }, { account: 'dj_available', amount: p.amount, djId: p.djId }]);
    return p;
  });
  await notify(payout.djId, 'payout', { status, amount: payout.amount, id: payout.publicId });
  const owner = await User.findOne({ djId: payout.djId, role: 'dj' });
  if (owner) await sendMail(owner.email, 'payout', owner.locale ?? 'fr', '/app/withdrawals', { id: payout.publicId, status, amount: payout.amount / 100 });
  return payout;
}
