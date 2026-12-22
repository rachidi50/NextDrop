import { InstallButton } from '@/components/Install';
import { useInstall } from '@/lib/app';
import { Menu, type LucideIcon } from 'lucide-react';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { resetSocket } from '@/lib/socket';
import { useApp } from '@/lib/store';
import { Button, cx, LangSwitch, Loading, Logo, Modal, Simulated } from './ui';

export interface NavItem { to: string; key: string; icon: LucideIcon; live?: boolean }
export function RequireRole({ roles, children }: { roles: string[]; children: ReactNode }) {
  const { me, loadMe } = useApp(), loc = useLocation();
  useEffect(() => { if (me === undefined) void loadMe(); }, [me, loadMe]);
  if (me === undefined) return <Loading className="min-h-dvh" />;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (!roles.includes(me.user.role)) return <Navigate to={me.user.role === 'admin' ? '/admin' : '/app'} replace />;
  return children;
}
export function DashShell({ items, home, top, banner, name }: { items: NavItem[]; home: string; top?: ReactNode; banner?: ReactNode; name: string }) {
  const { t } = useTranslation(), [open, setOpen] = useState(false), loc = useLocation(), nav = useNavigate(), { logout, config } = useApp();
  useEffect(() => { setOpen(false); scrollTo(0, 0); }, [loc.pathname]);
  const links = <nav className="flex flex-col gap-0.5">{items.map((i) => <NavLink key={i.to} to={i.to} end={i.to === home} className={({ isActive }) => cx('flex min-h-11 items-center gap-3 rounded-xl px-3 text-[.95rem] font-medium transition', isActive ? 'bg-white/10 text-white' : 'text-mute hover:bg-white/5 hover:text-white')}><i.icon className={cx('size-5', i.live && 'text-pink')} />{t(i.key)}{i.live && <span className="live-dot ms-auto" />}</NavLink>)}</nav>;
  const foot = <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3"><LangSwitch /><InstallButton variant="quiet" className="!min-h-10 !justify-start !px-3 !text-sm" /><Button variant="quiet" size="sm" className="!justify-start !px-3" onClick={async () => { await logout(); resetSocket(); nav(useInstall.getState().installed ? '/start' : '/'); }}>{t('a.logout')}</Button></div>;
  return (
    <div className="lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-7 overflow-y-auto border-e border-line p-4 lg:flex"><Link to={home} className="px-3 pt-2"><Logo /></Link>{links}{foot}</aside>
      <div className="min-w-0"><header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-ink/85 px-4 backdrop-blur-xl sm:px-8"><button type="button" className="-ms-2 grid size-11 place-items-center lg:hidden" aria-label={t('a.openMenu')} onClick={() => setOpen(true)}><Menu /></button><span className="truncate font-display font-bold">{name}</span>{config?.simulatedPayments && <Simulated className="max-sm:hidden" />}<div className="ms-auto flex items-center gap-2">{top}</div></header>{banner}<main className="mx-auto max-w-[86rem] px-4 py-8 sm:px-8"><Suspense fallback={<Loading />}><Outlet /></Suspense></main></div>
      <Modal open={open} onClose={() => setOpen(false)} title="NextDrop">{links}<div className="mt-4">{foot}</div></Modal>
    </div>
  );
}
