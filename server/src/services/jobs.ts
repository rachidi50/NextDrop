import { Subscription, Tip, Transaction, User } from '../models/index.js';
import { notify } from './audit.js';
import { sendMail } from './mailer.js';
import { getProvider } from './payments/index.js';
import { handlePaymentEvent, releaseDue } from './transactions.js';

const REMIND = [7, 3, 1];

export async function runSubscriptionJobs(now = new Date()) {
  const subs = await Subscription.find({ status: { $in: ['trialing', 'active'] } }).cursor();
  for await (const sub of subs) {
    const trial = sub.status === 'trialing';
    const end = trial ? sub.trialEndsAt : sub.currentPeriodEnd;
    if (!end) continue;
    const owner = await User.findOne({ djId: sub.djId, role: 'dj', status: 'active' });
    if (end <= now) {
      const r = await Subscription.updateOne({ _id: sub._id, status: sub.status }, { status: 'expired' });
      if (!r.modifiedCount) continue;
      await notify(sub.djId, trial ? 'trial_ended' : 'sub_ended');
      if (owner) await sendMail(owner.email, trial ? 'trial_ended' : 'sub_ended', owner.locale ?? 'fr', '/app/subscription');
      continue;
    }
    const left = Math.ceil((+end - +now) / 86_400_000);
    const step = [...REMIND].reverse().find((d) => left <= d);
    if (step === undefined || sub.cancelAtPeriodEnd) continue;
    const tag = `${trial ? 't' : 's'}${step}`;
    const claimed = await Subscription.updateOne({ _id: sub._id, remindersSent: { $ne: tag } }, { $addToSet: { remindersSent: tag } });
    if (!claimed.modifiedCount) continue;
    await notify(sub.djId, trial ? 'trial_ending' : 'sub_ending', { days: left });
    if (owner) await sendMail(owner.email, trial ? 'trial_ending' : 'sub_ending', owner.locale ?? 'fr', '/app/subscription', { days: left });
  }
}

export async function expireCheckouts(now = new Date()) {
  const old = await Transaction.find({ status: 'pending', createdAt: { $lt: new Date(+now - 30 * 60_000) } }, { tipId: 1, provider: 1, providerRef: 1, publicId: 1, createdAt: 1 }).limit(500);
  for (const t of old) {
    // A notification can get lost: ask before giving up on money that may have been paid.
    const provider = getProvider(t.provider);
    if (provider.lookup && t.providerRef) {
      try {
        const paid = await provider.lookup({ providerRef: t.providerRef, reference: t.publicId });
        if (paid) { await handlePaymentEvent(t.provider, paid); continue; }
      } catch (e) { console.error(`Could not check payment ${t.publicId}`, (e as Error).message);
        if (+now - +t.createdAt! < 86_400_000) continue; // asked again next minute, for a day
      }
    }
    const r = await Transaction.updateOne({ _id: t._id, status: 'pending' }, { status: 'expired' });
    if (r.modifiedCount && t.tipId) await Tip.updateOne({ _id: t.tipId }, { status: 'failed' });
  }
}

export function startJobs() {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await releaseDue(); await expireCheckouts(); await runSubscriptionJobs(); } catch (e) { console.error('Background job failed', e); } finally { busy = false; }
  };
  setTimeout(tick, 5000);
  return setInterval(tick, 60_000);
}
