import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dayLabel, dh, num } from '@/lib/format';
import { Button, Panel, Table } from './ui';

const axis = { stroke: 'transparent', tick: { fill: '#8686a0', fontSize: 12 }, tickLine: false } as const;
const compact = (c: number) => num(Math.round(c / 100));
interface Series { key: string; label: string; color: string }

/* Daily totals are stacked columns: a curve would suggest earnings between nights. Two series maximum. Violet and pink were checked for color-blind separation on this surface. */
function Tip({ active, payload, label, series, fmt, head }: any) {
  if (!active || !payload?.length) return null;
  return <div className="rounded-xl border border-line bg-ink px-3.5 py-2.5 text-sm shadow-xl"><p className="mb-1 text-dim">{head(label)}</p>{series.map((s: Series) => <p key={s.key} className="flex items-center gap-2"><span className="h-0.5 w-3 rounded" style={{ background: s.color }} /><span className="text-mute">{s.label}</span><b className="num ms-auto ps-4">{fmt(payload[0].payload[s.key])}</b></p>)}</div>;
}
export function MoneyTrend({ title, data, series, height = 260 }: { title: string; data: any[]; series: Series[]; height?: number }) {
  const { t } = useTranslation(), [table, setTable] = useState(false);
  return (
    <Panel title={title} action={<Button variant="quiet" size="sm" onClick={() => setTable(!table)}>{t(table ? 'o.graph' : 'o.table')}</Button>}>
      {series.length > 1 && <div className="mb-3 flex gap-5 text-sm text-mute">{series.map((s) => <span key={s.key} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>)}</div>}
      {table ? <div className="max-h-72 overflow-y-auto"><Table rows={[...data].reverse()} id={(r) => r.date} empty={t('o.none')} cols={[{ head: t('o.date'), cell: (r) => dayLabel(r.date) }, ...series.map((s) => ({ head: s.label, end: true, cell: (r: any) => dh(r[s.key]) }))]} /></div> : (
        <div dir="ltr" style={{ height }}><ResponsiveContainer width="100%" height="100%"><BarChart data={data} barCategoryGap={2} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="rgb(255 255 255 / .06)" /><XAxis dataKey="date" {...axis} tickFormatter={dayLabel} minTickGap={44} /><YAxis {...axis} width={48} tickFormatter={compact} />
          <Tooltip cursor={{ fill: 'rgb(255 255 255 / .06)' }} content={<Tip series={series} fmt={dh} head={dayLabel} />} />
          {series.map((s, i) => <Bar key={s.key} dataKey={s.key} stackId="day" fill={s.color} stroke="#12121a" strokeWidth={series.length > 1 ? 2 : 0} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={28} animationDuration={600} />)}
        </BarChart></ResponsiveContainer></div>)}
    </Panel>
  );
}
export function Columns({ title, data, x, y, label, fmt = num, xFmt = String, height = 230 }: { title: string; data: any[]; x: string; y: string; label: string; fmt?(n: number): string; xFmt?(v: any): string; height?: number }) {
  return <Panel title={title}><div dir="ltr" style={{ height }}><ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barCategoryGap={2}><CartesianGrid vertical={false} stroke="rgb(255 255 255 / .06)" /><XAxis dataKey={x} {...axis} tickFormatter={xFmt} minTickGap={14} /><YAxis {...axis} width={40} allowDecimals={false} /><Tooltip cursor={{ fill: 'rgb(255 255 255 / .05)' }} content={<Tip series={[{ key: y, label, color: '#8B5CF6' }]} fmt={fmt} head={xFmt} />} /><Bar dataKey={y} radius={[4, 4, 0, 0]} maxBarSize={36} animationDuration={600}>{data.map((_, i) => <Cell key={i} fill="#8B5CF6" />)}</Bar></BarChart></ResponsiveContainer></div></Panel>;
}
/** Ranked list with proportional bars: readable labels, no axis needed. */
export function Ranked({ rows, empty }: { rows: { label: string; sub?: string; value: number; text: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="py-8 text-center text-dim">{empty}</p>;
  return <ul className="space-y-3.5">{rows.map((r, i) => <li key={i}><div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate" dir="auto">{r.label}{r.sub && <span className="ms-2 text-sm text-dim">{r.sub}</span>}</span><span className="num shrink-0 font-bold">{r.text}</span></div><div className="mt-1.5 h-1 rounded-full bg-white/8"><div className="h-full rounded-full bg-violet" style={{ width: `${(r.value / max) * 100}%` }} /></div></li>)}</ul>;
}
