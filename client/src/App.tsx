import { Component, lazy, Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Route, Routes } from 'react-router';
import { btn, Button, Loading, Mark, Toasts } from '@/components/ui';
import { useTitle } from '@/lib/hooks';
import Landing from '@/pages/public/Landing';
import DocPage from '@/pages/public/Doc';

const pick = (load: () => Promise<any>, name: string) => lazy(() => load().then((m) => ({ default: m[name] })));
const acc = () => import('@/pages/public/Account'), mon = () => import('@/pages/dj/Money'), me = () => import('@/pages/dj/Account'), man = () => import('@/pages/admin/Manage');
const Login = pick(acc, 'Login'), Register = pick(acc, 'Register'), Forgot = pick(acc, 'Forgot'), Reset = pick(acc, 'Reset'), Verify = pick(acc, 'Verify'), Demo = pick(acc, 'Demo'), Outbox = pick(acc, 'Outbox');
const Start = lazy(() => import('@/pages/public/Start')), EventPage = lazy(() => import('@/pages/guest/EventPage')), Pay = lazy(() => import('@/pages/guest/Pay')), Screen = lazy(() => import('@/pages/guest/Screen'));
const DjLayout = lazy(() => import('@/pages/dj/Layout')), DjOverview = lazy(() => import('@/pages/dj/Overview')), Live = lazy(() => import('@/pages/dj/Live')), Events = lazy(() => import('@/pages/dj/Events')), Requests = lazy(() => import('@/pages/dj/Requests')), Qr = lazy(() => import('@/pages/dj/Qr')), Analytics = lazy(() => import('@/pages/dj/Analytics')), Subscription = lazy(() => import('@/pages/dj/Subscription'));
const Earnings = pick(mon, 'Earnings'), Withdrawals = pick(mon, 'Withdrawals'), Profile = pick(me, 'Profile'), Settings = pick(me, 'Settings');
const AdminLayout = lazy(() => import('@/pages/admin/Layout')), AdminOverview = lazy(() => import('@/pages/admin/Overview'));
const Djs = pick(man, 'Djs'), Plans = pick(man, 'Plans'), Tx = pick(man, 'Transactions'), Payouts = pick(man, 'Payouts'), Promos = pick(man, 'Promos'), AdSettings = pick(man, 'Settings'), Logs = pick(man, 'Logs');

function Message({ title, children }: { title: string; children: ReactNode }) { return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><Mark className="mx-auto mb-6 size-14" /><h1 className="mb-8 text-3xl">{title}</h1>{children}</div></main>; }
function NotFound() { const { t } = useTranslation(); useTitle(t('app.notFound')); return <Message title={t('app.notFound')}><Link to="/" className={btn()}>{t('app.home')}</Link></Message>; }
function Crash() { const { t } = useTranslation(); return <Message title={t('app.crash')}><Button onClick={() => location.reload()}>{t('app.reload')}</Button></Message>; }
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { console.error(e); }
  render() { return this.state.failed ? <Crash /> : this.props.children; }
}
export default function App() {
  return (
    <Boundary><Suspense fallback={<Loading className="min-h-dvh" />}><Routes>
      {['/', '/en', '/ar', '/darija'].map((p) => <Route key={p} path={p} element={<Landing />} />)}
      <Route path="/guide" element={<DocPage doc="guide" />} /><Route path="/en/guide" element={<DocPage doc="guide" />} />
      <Route path="/legal/terms" element={<DocPage doc="terms" />} /><Route path="/legal/privacy" element={<DocPage doc="privacy" />} /><Route path="/legal/refunds" element={<DocPage doc="refunds" />} />
      <Route path="/start" element={<Start />} /><Route path="/login" element={<Login />} /><Route path="/register" element={<Register />} /><Route path="/forgot" element={<Forgot />} /><Route path="/reset" element={<Reset />} /><Route path="/verify" element={<Verify />} /><Route path="/demo" element={<Demo />} /><Route path="/demo/outbox" element={<Outbox />} />
      <Route path="/event/:slug" element={<EventPage />} /><Route path="/pay/:id" element={<Pay />} /><Route path="/screen/:slug" element={<Screen />} />
      <Route path="/app" element={<DjLayout />}><Route index element={<DjOverview />} /><Route path="live" element={<Live />} /><Route path="events" element={<Events />} /><Route path="requests" element={<Requests />} /><Route path="qr" element={<Qr />} /><Route path="earnings" element={<Earnings />} /><Route path="withdrawals" element={<Withdrawals />} /><Route path="analytics" element={<Analytics />} /><Route path="subscription" element={<Subscription />} /><Route path="profile" element={<Profile />} /><Route path="settings" element={<Settings />} /></Route>
      <Route path="/admin" element={<AdminLayout />}><Route index element={<AdminOverview />} /><Route path="djs" element={<Djs />} /><Route path="plans" element={<Plans />} /><Route path="transactions" element={<Tx />} /><Route path="withdrawals" element={<Payouts />} /><Route path="promos" element={<Promos />} /><Route path="settings" element={<AdSettings />} /><Route path="logs" element={<Logs />} /></Route>
      <Route path="*" element={<NotFound />} />
    </Routes></Suspense><Toasts /></Boundary>
  );
}
