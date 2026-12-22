import { Download } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addStrings } from '@/i18n';
import { start } from '@/i18n/start';
import { Button, Modal } from '@/components/ui';
import { isIos, useInstall } from '@/lib/app';

addStrings(start);
/** Uses the browser's install prompt where there is one (Android, desktop), and explains the steps elsewhere (iPhone). */
export function InstallButton({ className, variant = 'ghost' }: { className?: string; variant?: 'ghost' | 'quiet' }) {
  const { t } = useTranslation(), { offer, installed } = useInstall(), [help, setHelp] = useState(false);
  if (installed) return null;
  const go = async () => { if (!offer) return setHelp(true); await offer.prompt(); await offer.userChoice; useInstall.setState({ offer: null }); };
  return <><Button variant={variant} className={className} onClick={go}><Download className="size-4" />{t('z.install')}</Button>
    <Modal open={help} onClose={() => setHelp(false)} title={t('z.install')}><p className="text-mute">{t('z.installD')}</p><ol className="mt-5 space-y-4">{(isIos() ? [t('z.ios1'), t('z.ios2'), t('z.ios3')] : [t('z.and1'), t('z.and2')]).map((s, i) => <li key={s} className="flex gap-4"><span className="num grid size-8 shrink-0 place-items-center rounded-full bg-violet font-bold">{i + 1}</span><span className="pt-1">{s}</span></li>)}</ol></Modal></>;
}
