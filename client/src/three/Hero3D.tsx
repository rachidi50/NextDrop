import { lazy, Suspense, useEffect, useState } from 'react';
import { Mark } from '@/components/ui';
import { useInView, useMedia, useReducedMotion } from '@/lib/hooks';
import { useDeck } from '@/lib/deck';

const Turntable = lazy(() => import('./Turntable'));

function canRun3D() {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  if (nav.connection?.saveData || /2g|3g/.test(nav.connection?.effectiveType ?? '') || (nav.deviceMemory ?? 8) < 4 || (navigator.hardwareConcurrency ?? 8) < 4) return false;
  try { const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; } catch { return false; }
}
/** Light version for phones, slow connections, reduced motion and browsers without WebGL. */
export function FlatDeck() {
  const playing = useDeck((s) => s.playing);
  return (
    <div aria-hidden className="relative mx-auto aspect-square w-full max-w-[34rem]">
      <div className={`absolute inset-[4%] rounded-full shadow-[0_30px_80px_rgb(139_92_246/.28)] motion-safe:animate-spin-slow ${playing ? '' : '[animation-play-state:paused]'}`} style={{ background: 'repeating-radial-gradient(circle, #0b0b0f 0 1.5px, #17171d 1.5px 3px)' }}>
        <div className="absolute inset-[33%] grid place-items-center rounded-full bg-violet"><Mark className="size-1/2" accent="#08080C" /></div>
      </div>
      <div className="absolute inset-[4%] rounded-full" style={{ background: 'conic-gradient(from 20deg, transparent 0 8%, rgb(255 255 255 / .16) 12%, transparent 17% 56%, rgb(185 161 255 / .18) 62%, transparent 68%)' }} />
      <svg viewBox="0 0 100 100" className="absolute inset-0"><path d="M92 8C92 40 90 52 74 68" fill="none" stroke="#c9c9d4" strokeWidth="1.6" strokeLinecap="round" /><circle cx="92" cy="8" r="4.4" fill="#2a2a33" stroke="#c9c9d4" /><rect x="69" y="65.5" width="8" height="4.4" rx="1" transform="rotate(-45 73 67.5)" fill="#FF2D95" /></svg>
    </div>
  );
}
export default function Hero3D() {
  const [ref, inView] = useInView<HTMLDivElement>('100px'), wide = useMedia('(min-width: 900px)'), reduced = useReducedMotion();
  const [ok, setOk] = useState(false);
  useEffect(() => { setOk(wide && !reduced && canRun3D()); }, [wide, reduced]);
  return <div ref={ref} className="size-full">{ok ? <Suspense fallback={<div className="grid size-full place-items-center p-[12%]"><FlatDeck /></div>}><Turntable active={inView} /></Suspense> : <div className="grid size-full place-items-center p-4"><FlatDeck /></div>}</div>;
}
