import { cx } from '@/components/ui';

/** Club lights behind a screen: glows, sweeping beams, confetti and a sound-bar skyline. Decoration only, styled in index.css. */
export function Party({ fixed, bars = true, className }: { fixed?: boolean; bars?: boolean; className?: string }) {
  return (
    <div aria-hidden className={cx('party', fixed ? 'fixed' : 'absolute', className)}>
      <i className="party-glow" /><i className="party-glow" /><i className="party-glow" />
      <i className="party-beam" /><i className="party-beam" />
      <b className="party-confetti">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ insetInlineStart: `${(i * 37 + 5) % 97}%`, animationDelay: `${-((i * 1.7) % 11)}s`, animationDuration: `${9 + (i % 5) * 2}s` }} />)}</b>
      {bars && <b className="party-bars">{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ height: `${30 + ((i * 53) % 70)}%`, animationDelay: `${-((i * 0.37) % 2)}s`, animationDuration: `${1.3 + (i % 4) * 0.25}s` }} />)}</b>}
    </div>
  );
}
