import { Banknote, LayoutDashboard, Receipt, ScrollText, Settings, Tag, Ticket, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { addStrings } from '@/i18n';
import { admin } from '@/i18n/admin';
import { dash } from '@/i18n/dash';
import { DashShell, RequireRole } from '@/components/Shell';

addStrings(dash); addStrings(admin);
const items = [{ to: '/admin', key: 'ad.overview', icon: LayoutDashboard }, { to: '/admin/djs', key: 'ad.djs', icon: Users }, { to: '/admin/plans', key: 'ad.plans', icon: Tag }, { to: '/admin/transactions', key: 'ad.tx', icon: Receipt }, { to: '/admin/withdrawals', key: 'ad.payouts', icon: Banknote }, { to: '/admin/promos', key: 'ad.promos', icon: Ticket }, { to: '/admin/settings', key: 'ad.settings', icon: Settings }, { to: '/admin/logs', key: 'ad.logs', icon: ScrollText }];
export default function AdminLayout() { const { t } = useTranslation(); return <RequireRole roles={['admin']}><DashShell items={items} home="/admin" name={t('ad.name')} /></RequireRole>; }
