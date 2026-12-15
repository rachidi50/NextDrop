import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '@/lib/store';
import { Button, Field, Select, Switch } from './ui';

/** Shared by the live panel and the account defaults. Switches save at once, numbers on submit. */
export function EventSettings({ value, onSave, policyLocked }: { value: any; onSave(patch: Record<string, unknown>): Promise<unknown>; policyLocked?: boolean }) {
  const { t } = useTranslation(), f = useApp((s) => s.me!.plan!.features);
  const [min, setMin] = useState(String(value.minTip / 100)), [cool, setCool] = useState(String(value.cooldownSec)), [presets, setPresets] = useState(value.tipPresets.map((p: number) => p / 100).join(' ')), [busy, setBusy] = useState(false);
  const list = presets.split(/[\s,]+/).map(Number).filter((n: number) => n > 0).map((n: number) => Math.round(n * 100));
  const tog = (k: string) => (v: boolean) => void onSave({ [k]: v });
  return (
    <div className="divide-y divide-white/8">
      <div className="pb-2"><Switch label={t('x.free')} checked={value.freeRequests} onChange={tog('freeRequests')} /><Switch label={t('x.explicit')} hint={f.filtering ? undefined : t('h.blackLocked')} disabled={!f.filtering} checked={value.blockExplicit} onChange={tog('blockExplicit')} /><Switch label={t('x.totals')} checked={value.showTipTotals} onChange={tog('showTipTotals')} /><Switch label={t('x.notes')} checked={value.allowDedications} onChange={tog('allowDedications')} /></div>
      <form className="space-y-4 pt-5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSave({ minTip: Math.round(+min * 100), cooldownSec: Math.round(+cool), ...(f.customTips && list.length >= 2 ? { tipPresets: list } : {}) }); setBusy(false); }}>
        <Field label={t('x.min')} type="number" inputMode="decimal" min={1} step="any" required value={min} onChange={(e) => setMin(e.target.value)} /><Field label={t('x.cool')} type="number" min={0} max={3600} required value={cool} onChange={(e) => setCool(e.target.value)} />{f.customTips && <Field label={t('x.presets')} inputMode="numeric" value={presets} onChange={(e) => setPresets(e.target.value)} dir="ltr" />}
        <Select label={t('x.refund')} value={value.refundPolicy} disabled={policyLocked} onChange={(e) => void onSave({ refundPolicy: e.target.value })}>{['declined', 'not_played', 'none'].map((p) => <option key={p} value={p}>{t(`x.refund.${p}`)}</option>)}</Select>{policyLocked && <p className="text-sm text-dim">{t('err.POLICY_LOCKED')}</p>}
        <Button type="submit" variant="ghost" busy={busy}>{t('a.save')}</Button>
      </form>
    </div>
  );
}
