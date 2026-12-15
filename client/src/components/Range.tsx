import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, Tabs } from './ui';
type R = 'today' | '7d' | '30d' | '90d' | 'year' | 'custom';
export function useRange(initial: R = '30d') {
  const { t } = useTranslation(), [range, setRange] = useState<R>(initial), [from, setFrom] = useState(''), [to, setTo] = useState('');
  const ready = range !== 'custom' || (from && to && from <= to);
  const query = ready ? `range=${range}${range === 'custom' ? `&from=${from}&to=${to}` : ''}` : 'range=30d';
  const control = <div className="flex min-w-0 max-w-full flex-wrap items-end gap-3"><Tabs<R> label={t('r.label')} value={range} onChange={setRange} items={(['today', '7d', '30d', '90d', 'year', 'custom'] as R[]).map((v) => ({ value: v, label: t(`r.${v}`) }))} />{range === 'custom' && <><Field label={t('r.from')} type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /><Field label={t('r.to')} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></>}</div>;
  return { query, control };
}
