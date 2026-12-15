import { animate } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { cx } from './ui';
import { useReducedMotion } from '@/lib/hooks';
/** Counts from the previous value to the new one. */
export function Count({ value, format, className }: { value: number; format(n: number): string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null), last = useRef(0), still = useReducedMotion();
  useEffect(() => {
    if (still) { ref.current!.textContent = format(value); last.current = value; return; }
    const c = animate(last.current, value, { duration: 0.9, ease: [0.2, 0.8, 0.2, 1], onUpdate: (v) => { last.current = v; if (ref.current) ref.current.textContent = format(v === value ? value : Math.round(v / 100) * 100 || Math.round(v)); }, onComplete: () => { if (ref.current) ref.current.textContent = format(value); } });
    // A throttled background tab must never leave a partial amount on screen.
    const end = setTimeout(() => c.complete(), 1100);
    return () => { clearTimeout(end); c.stop(); };
  }, [value, format, still]);
  return <span ref={ref} className={cx('num', className)}>{format(value)}</span>;
}
export function Figure({ label, value, format, sub }: { label: string; value: number; format(n: number): string; sub?: string }) {
  return <div className="min-w-0"><p className="text-sm text-dim">{label}</p><Count value={value} format={format} className="mt-1 block text-2xl font-bold" />{sub && <p className="text-sm text-dim">{sub}</p>}</div>;
}
