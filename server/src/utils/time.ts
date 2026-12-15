export const TZ = 'Africa/Casablanca';
const DAY = 86_400_000;
export const days = (n: number) => n * DAY;

/** Offset of a zone at an instant, in ms. Morocco changes offset around Ramadan, so never hard-code it. */
function offsetAt(ts: number, tz = TZ) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
      .formatToParts(ts).map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000;
}

/** "2026-12-20T22:00" read as Casablanca wall time -> Date */
export function zonedToUtc(local: string, tz = TZ): Date {
  const naive = Date.parse(local.slice(0, 16) + ':00Z');
  if (Number.isNaN(naive)) throw new Error('Invalid date');
  const first = naive - offsetAt(naive, tz);
  return new Date(naive - offsetAt(first, tz));
}
export const dayKey = (d: Date, tz = TZ) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
export const startOfDay = (d = new Date()) => zonedToUtc(`${dayKey(d)}T00:00`);
export const startOfMonth = (d = new Date()) => zonedToUtc(`${dayKey(d).slice(0, 7)}-01T00:00`);
export function addMonth(d: Date) {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCMonth(r.getUTCMonth() + 1);
  if (r.getUTCDate() !== day) r.setUTCDate(0);
  return r;
}
