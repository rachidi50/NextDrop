import { motion } from 'framer-motion';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dh, num } from '@/lib/format';
import { compare, type Plan } from '@/lib/plans';
import { cx } from './ui';

export function Calculator({ plans, initial = 4000 }: { plans: Plan[]; initial?: number }) {
  const { t } = useTranslation(), [tips, setTips] = useState(initial), [events, setEvents] = useState(8);
  const { rows, best } = compare(plans, tips * 100, events), max = Math.max(tips * 100, 1);
  const range = 'range h-11 w-full cursor-pointer', fill = (v: number, min: number, max: number) => ({ '--p': `${((Math.min(v, max) - min) / (max - min)) * 100}%` }) as React.CSSProperties;
  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
      <div className="space-y-8">
        <div>
          <label htmlFor="calc-tips" className="text-mute">{t('l.calc.tips')}</label>
          <div className="mt-1 flex items-baseline gap-3" dir="ltr"><input id="calc-tips" type="number" inputMode="numeric" min={0} max={100000} value={tips || ''} placeholder="0" onChange={(e) => setTips(Math.min(100000, Math.max(0, Math.floor(+e.target.value || 0))))} className="num w-[5.5ch] border-b-2 border-white/20 bg-transparent text-6xl font-bold tracking-tight focus:border-violet focus:outline-none sm:text-7xl" /><span className="font-display text-2xl text-mute">DH</span></div>
          <input type="range" aria-label={t('l.calc.tips')} min={0} max={20000} step={100} value={Math.min(tips, 20000)} onChange={(e) => setTips(+e.target.value)} className={cx(range, 'mt-4')} style={fill(tips, 0, 20000)} />
        </div>
        <div><label htmlFor="calc-ev" className="flex items-baseline justify-between text-mute">{t('l.calc.events')}<output className="num text-2xl font-bold text-white">{num(events)}</output></label><input id="calc-ev" type="range" min={1} max={30} value={events} onChange={(e) => setEvents(+e.target.value)} className={range} style={fill(events, 1, 30)} /></div>
      </div>
      <div className="space-y-7" aria-live="polite">
        {rows.map((r) => (
          <div key={r.plan.code} className={cx('transition-opacity', !r.eligible && 'opacity-45')}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4"><span className="font-display text-xl font-bold">{r.plan.name}{r.plan.code === best && <span className="ms-3 text-sm font-medium text-lilac">{t('l.calc.best')}</span>}</span><span className="num text-2xl font-bold">{t('l.calc.net', { net: dh(r.net) })}</span></div>
            <div className="h-3 rounded-full bg-coal-2"><motion.div className={cx('h-full rounded-full', r.plan.code === best ? 'bg-violet' : 'bg-white/30')} animate={{ width: `${Math.max(0, (r.net / max) * 100)}%` }} transition={{ type: 'spring', stiffness: 220, damping: 30 }} /></div>
            <p className="mt-1.5 text-sm text-dim">{r.eligible ? `${dh(tips * 100)} − ${dh(r.commission)} − ${dh(r.plan.price)}` : t('l.calc.over', { n: r.plan.limits.eventsPerMonth })}</p>
          </div>
        ))}
        <p className="text-sm text-dim">{t('l.calc.note')}</p>
      </div>
    </div>
  );
}
