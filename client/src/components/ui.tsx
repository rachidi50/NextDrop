import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Globe, Lock, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { LANGS, LANG_NAMES, type Lang } from '@/i18n';
import { chooseLang, useApp } from '@/lib/store';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/* Brand: five bars read as a waveform; their silhouette is a drop, their lower ends an arrow pointing down. */
export function Mark({ className, animate, accent = '#8B5CF6' }: { className?: string; animate?: boolean; accent?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cx(className, animate && 'logo-drop')} fill="none" strokeWidth="3.6" strokeLinecap="round" aria-hidden>
      <path d="M4.5 13v4M10.25 9.5v13M21.75 9.5v13M27.5 13v4" stroke="currentColor" />
      <path d="M16 3.5v25" stroke={accent} />
    </svg>
  );
}
export function Logo({ className, animate }: { className?: string; animate?: boolean }) {
  return <span className={cx('inline-flex items-center gap-2 font-display text-xl font-bold tracking-tight', className)} dir="ltr"><Mark className="size-[1.4em]" animate={animate} />NextDrop</span>;
}

type Variant = 'primary' | 'ghost' | 'tip' | 'quiet' | 'danger';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-white text-ink hover:bg-lilac hover:shadow-[0_6px_28px_-6px_#b9a1ff]',
  ghost: 'border border-white/20 text-white hover:border-white/60 hover:bg-white/5',
  tip: 'bg-linear-to-r from-pink to-lilac text-ink neon-glow hover:brightness-110',
  quiet: 'text-mute hover:text-white hover:bg-white/5',
  danger: 'border border-bad/40 text-bad hover:bg-bad/10',
};
export const btn = (v: Variant = 'primary', size: 'sm' | 'md' | 'lg' = 'md') =>
  cx('inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition duration-200 active:scale-[.97] disabled:opacity-45 disabled:active:scale-100', size === 'sm' ? 'min-h-9 px-4 text-sm' : size === 'lg' ? 'min-h-14 px-8 text-lg' : 'min-h-11 px-6 text-[.95rem]', VARIANT[v]);
export function Button({ variant, size, busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; busy?: boolean; ref?: React.Ref<HTMLButtonElement> }) {
  return <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy} className={cx(btn(variant, size), className)}>{busy && <Bars className="h-3.5" />}{children}</button>;
}
export const Bars = ({ className, still }: { className?: string; still?: boolean }) => <span className={cx('eq', still && '[&_i]:![animation-play-state:paused]', className)} aria-hidden><i /><i /><i /><i /><i /></span>;
export function Loading({ className }: { className?: string }) {
  const { t } = useTranslation();
  return <div role="status" aria-label={t('app.loading')} className={cx('loader flex min-h-40 items-center justify-center gap-1.5', className)}>{[14, 26, 40, 26, 14].map((h, i) => <i key={i} style={{ height: h, animationDelay: `${i * 0.1}s`, background: i === 2 ? 'var(--color-violet)' : undefined }} />)}</div>;
}
export function Problem({ text, retry }: { text: string; retry?: () => void }) {
  const { t } = useTranslation();
  return <div role="alert" className="flex flex-col items-center gap-4 py-16 text-center text-mute"><p>{text}</p>{retry && <Button variant="ghost" size="sm" onClick={retry}>{t('a.retry')}</Button>}</div>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="flex flex-col items-center gap-3 px-4 py-14 text-center"><Mark className="size-8 text-coal-3" accent="#3a3a4d" /><p className="font-display text-lg font-medium">{title}</p>{children && <div className="max-w-sm text-sm text-mute">{children}</div>}</div>;
}

const box = 'w-full rounded-xl border border-white/12 bg-coal px-4 min-h-12 text-base text-white placeholder:text-dim transition focus:border-violet focus:outline-none focus:ring-2 focus:ring-violet/40 disabled:opacity-50';
export function Field({ label, hint, error, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string }) {
  const id = useId();
  return <div className={className}><label htmlFor={id} className="mb-1.5 block text-sm font-medium text-mute">{label}</label><input id={id} aria-invalid={!!error} aria-describedby={hint || error ? `${id}-h` : undefined} {...p} className={cx(box, error && 'border-bad')} />{(hint || error) && <p id={`${id}-h`} className={cx('mt-1.5 text-sm', error ? 'text-bad' : 'text-dim')}>{error ?? hint}</p>}</div>;
}
export function TextArea({ label, value, onChange, max, rows = 3 }: { label: string; value: string; onChange(v: string): void; max: number; rows?: number }) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1.5 flex justify-between text-sm font-medium text-mute"><span>{label}</span><span className="num text-dim">{value.length}/{max}</span></label><textarea id={id} rows={rows} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} className={cx(box, 'py-3')} /></div>;
}
export function Select({ label, children, className, hideLabel, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hideLabel?: boolean }) {
  const id = useId();
  return <div className={className}><label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1.5 block text-sm font-medium text-mute'}>{label}</label><select id={id} {...p} className={cx(box, hideLabel && '!min-h-10 !text-sm')}>{children}</select></div>;
}
export function Switch({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange(v: boolean): void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 py-3 text-start disabled:opacity-50">
      <span><span className="block font-medium">{label}</span>{hint && <span className="mt-0.5 block text-sm text-dim">{hint}</span>}</span>
      <span className={cx('flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition', checked ? 'justify-end bg-violet' : 'bg-coal-3')}><motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 35 }} className="size-5 rounded-full bg-white" /></span>
    </button>
  );
}
export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange(v: T): void; items: { value: T; label: string }[]; label: string }) {
  const id = useId();
  return <div role="group" aria-label={label} className="no-bar inline-flex max-w-full overflow-x-auto rounded-full border border-line bg-coal p-1">{items.map((i) => <button key={i.value} type="button" aria-pressed={i.value === value} onClick={() => onChange(i.value)} className={cx('relative min-h-9 whitespace-nowrap rounded-full px-4 text-sm font-medium transition', i.value === value ? 'text-ink' : 'text-mute hover:text-white')}>{i.value === value && <motion.span layoutId={id} className="absolute inset-0 rounded-full bg-white" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}<span className="relative">{i.label}</span></button>)}</div>;
}

/** Native dialog: focus trap, Escape and inert background come from the browser. */
export function Modal({ open, onClose, title, children, sheet, wide }: { open: boolean; onClose(): void; title: string; children: ReactNode; sheet?: boolean; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), { t } = useTranslation();
  useEffect(() => { const d = ref.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => e.target === ref.current && onClose()}
      className={cx('m-auto w-[calc(100%-2rem)] overflow-visible bg-transparent p-0 backdrop:bg-ink/75 backdrop:backdrop-blur-sm', wide ? 'max-w-3xl' : 'max-w-lg', sheet && 'max-sm:mb-0 max-sm:w-full max-sm:max-w-full')}>
      {open && <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }} className={cx('max-h-[90dvh] overflow-y-auto rounded-3xl border border-line bg-coal p-6 shadow-2xl', sheet && 'max-sm:rounded-b-none')}>
        <div className="mb-5 flex items-start justify-between gap-4"><h2 className="text-2xl">{title}</h2><button type="button" onClick={onClose} aria-label={t('a.close')} className="-m-2 grid size-11 shrink-0 place-items-center rounded-full text-mute hover:bg-white/5 hover:text-white"><X className="size-5" /></button></div>
        {children}
      </motion.div>}
    </dialog>
  );
}
export function Confirm({ open, onClose, onYes, title, body, yes, danger }: { open: boolean; onClose(): void; onYes(): Promise<unknown> | void; title: string; body: ReactNode; yes: string; danger?: boolean }) {
  const { t } = useTranslation(), [busy, setBusy] = useState(false);
  return <Modal open={open} onClose={onClose} title={title}><div className="text-mute">{body}</div><div className="mt-7 flex justify-end gap-3"><Button variant="quiet" onClick={onClose}>{t('a.cancel')}</Button><Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={async () => { setBusy(true); await onYes(); setBusy(false); }}>{yes}</Button></div></Modal>;
}
export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-[100] flex flex-col items-center gap-2"><AnimatePresence>{toasts.map((x) => <motion.div key={x.id} layout initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className={cx('max-w-md rounded-2xl px-5 py-3 text-[.95rem] font-medium shadow-xl', x.tone === 'bad' ? 'bg-bad text-ink' : x.tone === 'tip' ? 'bg-pink text-ink' : 'bg-white text-ink')}>{x.text}</motion.div>)}</AnimatePresence></div>;
}

const TONE: Record<string, string> = { live: 'text-pink', playing: 'text-pink', up_next: 'text-cyan', accepted: 'text-lilac', active: 'text-ok', paid: 'text-ok', completed: 'text-ok', played: 'text-ok', trialing: 'text-cyan', processing: 'text-cyan', pending: 'text-warn', scheduled: 'text-lilac', failed: 'text-bad', rejected: 'text-bad', declined: 'text-bad', suspended: 'text-bad' };
export function Status({ s }: { s: string }) {
  const { t } = useTranslation();
  return <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium', TONE[s] ?? 'text-mute')}><span className={cx('size-1.5 rounded-full bg-current', s === 'live' && 'live-dot !size-2')} />{t(`st.${s}`)}</span>;
}
export function Live({ className }: { className?: string }) {
  return <span className={cx('inline-flex items-center gap-2 rounded-full bg-pink/15 px-3 py-1 text-xs font-bold text-[#ff7fbf]', className)}><span className="live-dot" />LIVE</span>;
}
export const Simulated = ({ className }: { className?: string }) => { const { t } = useTranslation(); return <span className={cx('inline-flex items-center whitespace-nowrap rounded-full border border-warn/40 px-2.5 py-0.5 text-xs font-medium text-warn', className)}>{t('app.simulated')}</span>; };

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
/** Album art, or a generated sleeve when the catalogue has none. */
export function Cover({ src, title = '', className }: { src?: string; title?: string; className?: string }) {
  const [bad, setBad] = useState(false), h = hash(title);
  if (src && !bad) return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBad(true)} className={cx('shrink-0 rounded-lg bg-coal-2 object-cover', className)} />;
  const c = ['#8B5CF6', '#FF2D95', '#00E5FF'][h % 3];
  return <svg viewBox="0 0 40 40" aria-hidden className={cx('shrink-0 rounded-lg', className)}><rect width="40" height="40" fill="#1b1b26" />{[0, 1, 2, 3, 4].map((i) => { const l = 6 + ((h >> (i * 3)) & 7) * 2.4; return <path key={i} d={`M${8 + i * 6} ${20 - l / 2}v${l}`} stroke={i === 2 ? c : '#5b5b70'} strokeWidth="3" strokeLinecap="round" />; })}</svg>;
}
export function Avatar({ src, name, className }: { src?: string; name: string; className?: string }) {
  return src ? <img src={src} alt="" className={cx('shrink-0 rounded-full object-cover', className)} /> : <span aria-hidden className={cx('grid shrink-0 place-items-center rounded-full bg-violet font-display font-bold text-white', className)}>{name.replace(/^dj\s+/i, '').slice(0, 1).toUpperCase()}</span>;
}
export function LangSwitch({ onPick, className }: { onPick?(l: Lang): void; className?: string }) {
  const { t, i18n } = useTranslation();
  return <label className={cx('relative inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm text-mute transition hover:text-white', className)}><Globe className="size-4" aria-hidden /><span className="sr-only">{t('app.language')}</span><select value={i18n.language} onChange={(e) => { const l = e.target.value as Lang; void chooseLang(l); onPick?.(l); }} className="appearance-none bg-transparent font-medium focus:outline-none">{LANGS.map((l) => <option key={l} value={l} className="bg-coal text-white">{LANG_NAMES[l]}</option>)}</select></label>;
}
export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage(n: number): void }) {
  const { t } = useTranslation();
  if (pages <= 1) return null;
  return <div className="mt-5 flex items-center justify-center gap-4"><Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t('a.prev')}><ChevronLeft className="size-4 rtl:rotate-180" /></Button><span className="num text-sm text-mute">{page} / {pages}</span><Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t('a.next')}><ChevronRight className="size-4 rtl:rotate-180" /></Button></div>;
}
export interface Col<T> { head: string; cell(r: T): ReactNode; end?: boolean; hide?: boolean }
export function Table<T>({ cols, rows, id, empty }: { cols: Col<T>[]; rows: T[]; id(r: T): string; empty: string }) {
  if (!rows.length) return <Empty title={empty} />;
  return <div className="overflow-x-auto"><table className="w-full text-[.925rem]"><thead><tr className="border-b border-line text-sm text-dim">{cols.map((c, i) => <th key={i} scope="col" className={cx('px-3 py-2.5 font-medium first:ps-0 last:pe-0', c.end ? 'text-end' : 'text-start', c.hide && 'max-md:hidden')}>{c.head}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={id(r)} className="border-b border-white/5 transition hover:bg-white/[.025]">{cols.map((c, i) => <td key={i} className={cx('px-3 py-3.5 first:ps-0 last:pe-0', c.end && 'num text-end', c.hide && 'max-md:hidden')}>{c.cell(r)}</td>)}</tr>)}</tbody></table></div>;
}
export function PageHead({ title, children, sub }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return <header className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl sm:text-4xl">{title}</h1>{sub && <div className="mt-1.5 text-mute">{sub}</div>}</div>{children && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-3">{children}</div>}</header>;
}
export const Panel = ({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) => <section className={cx('rounded-2xl bg-coal p-5 sm:p-6', className)}>{(title || action) && <div className="mb-4 flex items-center justify-between gap-3">{title && <h2 className="text-lg !tracking-tight">{title}</h2>}{action}</div>}{children}</section>;
/** Shown in place of a feature the current plan does not include. */
export function Locked({ text, cta }: { text: string; cta: string }) {
  return <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-white/15 p-6"><p className="flex items-start gap-3 text-mute"><Lock className="mt-0.5 size-5 shrink-0 text-lilac" />{text}</p><Link to="/app/subscription" className={btn('ghost', 'sm')}>{cta}</Link></div>;
}
