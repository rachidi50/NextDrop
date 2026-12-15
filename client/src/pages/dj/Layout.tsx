import { BarChart3, Bell, CalendarDays, CreditCard, LayoutDashboard, ListMusic, QrCode, Radio, Settings, User, Wallet, Banknote } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { addStrings } from '@/i18n';
import { dash } from '@/i18n/dash';
import { DashShell, RequireRole } from '@/components/Shell';
import { cx, Empty, Modal } from '@/components/ui';
import { post } from '@/lib/api';
import { ago, dh, pct } from '@/lib/format';
import { useAction, useLoad } from '@/lib/hooks';
import { getSocket } from '@/lib/socket';
import { useApp } from '@/lib/store';

addStrings(dash);
function Bellbox() {
  const { t, i18n } = useTranslation(), { data, reload } = useLoad('/dj/notifications'), [open, setOpen] = useState(false);
  useEffect(() => { const s = getSocket(), f = () => void reload(); s.on('notification', f); return () => { s.off('notification', f); }; }, [reload]);
  const text = (n: any) => i18n.exists(`i.${n.type}`) ? t(`i.${n.type}`, { ...n.data, amount: n.data.amount ? dh(n.data.amount) : '', status: n.data.status ? t(`st.${n.data.status}`) : '', from: n.type === 'commission_changed' ? pct(n.data.from) : '', to: n.type === 'commission_changed' ? pct(n.data.to) : '' }) : n.type;
  return <><button type="button" aria-label={`${t('i.title')} (${data?.unread ?? 0})`} onClick={() => { setOpen(true); if (data?.unread) void post('/dj/notifications/read').then(reload); }} className="relative grid size-11 place-items-center rounded-full text-mute hover:bg-white/5 hover:text-white"><Bell className="size-5" />{!!data?.unread && <span className="num absolute end-1 top-1 grid min-w-5 place-items-center rounded-full bg-pink px-1 text-xs font-bold text-ink">{data.unread}</span>}</button><Modal open={open} onClose={() => setOpen(false)} title={t('i.title')}>{data?.items.length ? <ul className="divide-y divide-white/8">{data.items.map((n: any) => <li key={n.id} className={cx('flex justify-between gap-4 py-3.5', n.read && 'text-mute')}><span>{text(n)}</span><time className="shrink-0 text-sm text-dim">{ago(n.createdAt)}</time></li>)}</ul> : <Empty title={t('i.none')} />}</Modal></>;
}
function Banners() {
  const { t } = useTranslation(), { me, config } = useApp(), { busy, run } = useAction();
  if (!me?.plan || !me.dj) return null;
  const line = 'flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 text-sm font-medium sm:px-8';
  return <>{me.dj.status === 'suspended' && <div role="alert" className={cx(line, 'bg-bad text-ink')}>{t('b.suspended')}</div>}
    {!me.user.emailVerified && <div className={cx(line, 'bg-warn text-ink')}>{t('b.verify')}{config?.demo && <Link to="/demo/outbox" className="underline">{t('b.inbox')}</Link>}<button type="button" disabled={!!busy} className="underline" onClick={() => run(() => post('/auth/resend'), { ok: t('b.resent') })}>{t('b.resend')}</button></div>}
    {!me.plan.active ? <div className={cx(line, 'bg-violet')}>{t('b.expired')}<Link to="/app/subscription" className="underline">{t('b.choose')}</Link></div> : me.plan.trial && <div className={cx(line, 'bg-violet/20 text-lilac')}>{t('b.trial', { days: me.plan.daysLeft })}<Link to="/app/subscription" className="text-white underline">{t('b.choose')}</Link></div>}</>;
}
function Inner() {
  const me = useApp((s) => s.me)!, { data, reload } = useLoad('/dj/live'), owner = me.user.role === 'dj';
  useEffect(() => { const s = getSocket(), f = (x: any) => { if (x.status !== 'live' || !data?.live) void reload(); }; s.on('dj:state', f); return () => { s.off('dj:state', f); }; }, [reload, data]);
  const all = [
    { to: '/app', key: 'n.overview', icon: LayoutDashboard, owner: true }, { to: '/app/live', key: 'n.live', icon: Radio, live: !!data?.live }, { to: '/app/events', key: 'n.events', icon: CalendarDays }, { to: '/app/requests', key: 'n.requests', icon: ListMusic }, { to: '/app/qr', key: 'n.qr', icon: QrCode },
    { to: '/app/earnings', key: 'n.earnings', icon: Banknote, owner: true }, { to: '/app/withdrawals', key: 'n.withdrawals', icon: Wallet, owner: true }, { to: '/app/analytics', key: 'n.analytics', icon: BarChart3, owner: true }, { to: '/app/subscription', key: 'n.subscription', icon: CreditCard, owner: true }, { to: '/app/profile', key: 'n.profile', icon: User, owner: true }, { to: '/app/settings', key: 'n.settings', icon: Settings, owner: true },
  ];
  return <DashShell items={all.filter((i) => owner || !i.owner)} home="/app" name={me.dj!.stageName} banner={<Banners />} top={owner && <Bellbox />} />;
}
export default function DjLayout() { return <RequireRole roles={['dj', 'team']}><Inner /></RequireRole>; }
