import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import * as admin from '../controllers/admin.js';
import * as auth from '../controllers/auth.js';
import * as dj from '../controllers/dj.js';
import * as guest from '../controllers/guest.js';
import { authLimiter, csrfGuard, emailLimiter, guestLimiter, newGuestLimiter, GUEST_COOKIE, requireAdmin, requireDj, requireOwner, requireUser, venueLimiter } from '../middleware/index.js';
import { acceptsWebhooks, getProvider } from '../services/payments/index.js';
import { notFound } from '../utils/errors.js';
import { handlePaymentEvent } from '../services/transactions.js';
import { resetDemo } from '../scripts/demo-data.js';

const api = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

// Payment notifications are authenticated by their signature, not by a cookie.
api.post('/webhooks/:provider', async (req, res) => {
  const name = String(req.params.provider);
  if (!acceptsWebhooks(name)) throw notFound('Provider');
  const event = await getProvider(name).parseWebhook(req);
  if (event) await handlePaymentEvent(name, event);
  res.json({ received: true });
});
api.use(csrfGuard);

/* Public */
// `ip` is the caller's own address: if it is not yours after deploying, TRUST_PROXY is wrong and rate limits would hit everyone at once.
api.get('/health', (req, res) => void res.json({ ok: true, ip: req.ip }));
api.get('/config', guest.publicConfig);
api.get('/plans', guest.publicPlans);

/* Accounts */
api.post('/auth/register', authLimiter, auth.register);
api.post('/auth/login', authLimiter, auth.login);
api.post('/auth/login/code', authLimiter, auth.loginCode);
api.post('/auth/logout', auth.logout);
api.post('/auth/verify', authLimiter, auth.verifyEmail);
api.post('/auth/forgot', emailLimiter, auth.forgot);
api.post('/auth/reset', authLimiter, auth.reset);
api.get('/auth/me', requireUser, auth.getMe);
api.get('/auth/session', auth.session); // same answer, or null for visitors
api.post('/auth/resend', requireUser, emailLimiter, auth.resendVerification);
api.post('/auth/password', requireUser, authLimiter, auth.changePassword);
api.post('/auth/locale', requireUser, auth.setLocale);

/* Guests */
const g = Router();
const firstVisit: RequestHandler = (req, res, next) => (req.cookies?.[GUEST_COOKIE] ? next() : newGuestLimiter(req, res, next));
g.use(venueLimiter);
g.get('/search', guestLimiter, guest.search);
g.get('/events/:slug', firstVisit, guest.getEvent);
g.get('/events/:slug/trending', guest.trending);
g.get('/events/:slug/screen', guest.screen);
g.post('/events/:slug/requests', guestLimiter, guest.createRequest);
g.post('/events/:slug/requests/:id/vote', guestLimiter, guest.voteRequest);
g.post('/events/:slug/tips', guestLimiter, guest.createTip);
g.get('/payments/:id', guest.paymentStatus);
api.use('/public', g);

/* Demo mode */
if (env.DEMO_MODE) {
  api.post('/demo/login', auth.demoLogin);
  api.get('/demo/outbox', auth.demoOutbox);
  api.post('/demo/reset', emailLimiter, async (_req, res) => { await resetDemo(); res.json({ ok: true }); });
}
if (getProvider().name === 'demo') api.post('/demo/payments/:id', guest.demoComplete);

/* DJ */
const d = Router();
d.use(requireUser, requireDj);
d.get('/overview', requireOwner, dj.overview);
d.get('/analytics', requireOwner, dj.analytics);
d.get('/notifications', requireOwner, dj.notifications);
d.post('/notifications/read', requireOwner, dj.readNotifications);
d.get('/events', dj.listEvents);
d.post('/events', dj.createEvent);
d.get('/events/:id', dj.getEvent);
d.patch('/events/:id', dj.updateEvent);
d.delete('/events/:id', dj.removeEvent);
d.post('/events/:id/duplicate', dj.duplicateEvent);
d.post('/events/:id/start', dj.startEvent);
d.post('/events/:id/end', dj.finishEvent);
d.get('/events/:id/qr/preview', dj.previewQr);
d.put('/events/:id/qr', dj.saveQr);
d.get('/events/:id/qr.:format', dj.downloadQr);
d.put('/events/:id/theme', dj.saveTheme);
d.patch('/events/:id/settings', dj.liveSettings);
d.post('/events/:id/requests/:rid/action', dj.requestAction);
d.post('/events/:id/requests/:rid/pin', dj.pinRequest);
d.post('/events/:id/requests/:rid/block', dj.blockGuest);
d.post('/events/:id/requests/:rid/blacklist', dj.blacklistRequest);
d.get('/live', dj.liveSession);
d.get('/requests', dj.listRequests);
d.post('/images/:kind', upload.single('file'), dj.uploadImage);
d.get('/earnings', requireOwner, dj.earnings);
d.get('/transactions', requireOwner, dj.listTransactions);
d.get('/reports.:format', requireOwner, dj.exportReport);
d.get('/withdrawals', requireOwner, dj.withdrawals);
d.post('/withdrawals', requireOwner, dj.createWithdrawal);
d.put('/payout-account', requireOwner, dj.savePayoutAccount);
d.get('/payout-account/sample', requireOwner, dj.demoRib);
d.get('/subscription', requireOwner, dj.subscription);
d.post('/subscription/quote', requireOwner, dj.subscriptionQuote);
d.post('/subscription', requireOwner, dj.subscribe);
d.post('/subscription/cancel', requireOwner, dj.cancelSubscription);
d.patch('/profile', requireOwner, dj.updateProfile);
d.patch('/defaults', requireOwner, dj.updateDefaults);
d.post('/blacklist', dj.updateBlacklist);
d.post('/unblock-all', dj.unblockAll);
d.get('/team', requireOwner, dj.team);
d.post('/team', requireOwner, dj.invite);
d.delete('/team/:uid', requireOwner, dj.removeMember);
d.get('/export', requireOwner, auth.exportData);
d.delete('/account', requireOwner, authLimiter, auth.deleteAccount);
api.use('/dj', d);

/* Administrator */
const a = Router();
a.use(requireUser, requireAdmin);
a.get('/overview', admin.overview);
a.get('/ledger', admin.ledgerCheck);
a.get('/events', admin.events);
a.get('/djs', admin.listDjs);
a.post('/djs/:id/status', admin.setDjStatus);
a.post('/djs/:id/trial', admin.extendTrial);
a.get('/plans', admin.plans);
a.patch('/plans/:code', admin.updatePlan);
a.get('/settings', admin.settings);
a.patch('/settings', admin.updateSettings);
a.get('/transactions', admin.transactions);
a.post('/transactions/:id/refund', admin.refund);
a.get('/refunds', admin.refunds);
a.post('/refunds/:id/retry', admin.refundRetry);
a.get('/withdrawals', admin.payouts);
a.post('/withdrawals/:id/status', admin.payoutStatus);
a.get('/promos', admin.promos);
a.post('/promos', admin.createPromo);
a.patch('/promos/:id', admin.togglePromo);
a.get('/logs', admin.logs);
a.get('/reports.:format', admin.exportReport);
api.use('/admin', a);

api.use((_req, res) => void res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } }));
export default api;
