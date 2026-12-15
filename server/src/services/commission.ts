/** Pure money maths. Integer centimes in, integer centimes out. */
export interface Split { amount: number; commission: number; processingFee: number; net: number }

export function splitTip(amount: number, commissionBps: number, fee: { bps: number; fixed: number } = { bps: 0, fixed: 0 }): Split {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new RangeError('amount must be a positive integer of centimes');
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 10_000) throw new RangeError('invalid commission');
  const commission = Math.round((amount * commissionBps) / 10_000);
  const rawFee = fee.bps || fee.fixed ? Math.round((amount * fee.bps) / 10_000) + fee.fixed : 0;
  const processingFee = Math.min(rawFee, amount - commission);
  return { amount, commission, processingFee, net: amount - commission - processingFee };
}

/** Credit for the unused part of a paid period when upgrading. */
export function unusedCredit(pricePaid: number, start: Date, end: Date, now: Date) {
  const total = end.getTime() - start.getTime();
  const left = Math.max(0, end.getTime() - now.getTime());
  return total <= 0 ? 0 : Math.floor((pricePaid * Math.min(left, total)) / total);
}
