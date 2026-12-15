import { useEffect, useRef } from 'react';
import { spectrum } from '@/lib/beat';
import { deck } from '@/lib/deck';
import { cx } from './ui';

/** Bars that follow the hero record when it plays, and breathe quietly otherwise. */
export function Wave({ className, color = '#fff', still }: { className?: string; color?: string; still?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!, c = el.getContext('2d')!, calm = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, on = false;
    const size = () => { const d = Math.min(2, devicePixelRatio); el.width = el.clientWidth * d; el.height = el.clientHeight * d; };
    const draw = (ms: number) => {
      const w = el.width, h = el.height, gap = Math.max(8, w / 130), n = Math.floor(w / gap), f = spectrum(), t = ms / 1000;
      c.clearRect(0, 0, w, h); c.lineCap = 'round'; c.lineWidth = gap * 0.36; c.strokeStyle = color;
      for (let i = 0; i < n; i++) {
        const p = i / n, m = 1 - Math.abs(p * 2 - 1);
        const v = f ? f[2 + Math.floor((1 - m) * 70)] / 255 : (0.16 + 0.14 * Math.sin(i * 0.5 + t * 2.1) * Math.sin(i * 0.17 - t * 1.3) + 0.2 * m) * (calm ? 1 : 0.35 + 0.65 * Math.min(1, Math.abs(deck.speed)));
        const l = Math.max(1, v * h * 0.8), x = (i + 0.5) * gap;
        c.globalAlpha = 0.16 + v * 0.7; c.beginPath(); c.moveTo(x, (h - l) / 2); c.lineTo(x, (h + l) / 2); c.stroke();
      }
      if (on && !calm) raf = requestAnimationFrame(draw);
    };
    const ro = new ResizeObserver(() => { size(); if (calm) draw(0); });
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; cancelAnimationFrame(raf); if (on) raf = requestAnimationFrame(draw); });
    io.observe(el);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [color, still]);
  return <canvas ref={ref} aria-hidden className={cx('block w-full', className)} />;
}
