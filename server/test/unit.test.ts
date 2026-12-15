import { describe, expect, it } from 'vitest';
import { canonicalEmail, normalizePhone } from '../src/controllers/auth.js';
import { splitTip, unusedCredit } from '../src/services/commission.js';
import { isInappropriate } from '../src/services/moderation.js';
import { isValidRib, sampleRib } from '../src/services/payouts.js';
import { assertScannable, qrSvg } from '../src/services/qr.js';
import { rankQueue, songKey } from '../src/services/queue.js';
import { toCsv } from '../src/services/reports.js';
import { addMonth, dayKey, zonedToUtc } from '../src/utils/time.js';

describe('commission', () => {
  it.each([[1500, 1500, 8500], [800, 800, 9200], [300, 300, 9700]])('splits 100 DH at %i bps', (bps, commission, net) => {
    expect(splitTip(10000, bps)).toEqual({ amount: 10000, commission, processingFee: 0, net });
  });
  it('never loses or invents a centime', () => {
    for (let a = 1; a < 3000; a += 7) for (const bps of [1500, 800, 300, 333]) {
      const s = splitTip(a, bps, { bps: 250, fixed: 100 });
      expect(s.commission + s.processingFee + s.net).toBe(a);
      expect(s.net).toBeGreaterThanOrEqual(0);
    }
  });
  it('rejects floats and negatives', () => {
    expect(() => splitTip(10.5, 800)).toThrow();
    expect(() => splitTip(-1, 800)).toThrow();
  });
  it('credits the unused part of a period', () => {
    const d = (n: number) => new Date(2026, 0, n);
    expect(unusedCredit(9900, d(1), d(31), d(16))).toBe(4950);
    expect(unusedCredit(9900, d(1), d(31), new Date(2026, 3, 1))).toBe(0);
  });
});

describe('queue', () => {
  const r = (id: string, tipTotal: number, votes = 0, min = 0, extra = {}) => ({ id, tipTotal, votes, status: 'pending', createdAt: new Date(2026, 0, 1, 22, min), ...extra });
  const ids = (x: { id: string }[]) => x.map((i) => i.id).join('');
  it('ranks songs by tips, votes and time', () => {
    const q = [r('D', 0), r('C', 2000), r('A', 10000), r('B', 5000)];
    expect(ids(rankQueue(q))).toBe('ABCD');
    q[1].tipTotal += 10000;
    expect(ids(rankQueue(q))).toBe('CABD');
  });
  it('breaks ties by time, and ranks free songs by votes then time', () => {
    expect(ids(rankQueue([r('b', 5000, 0, 2), r('a', 5000, 0, 1), r('d', 0, 1, 1), r('c', 0, 9, 5), r('e', 0, 1, 3)]))).toBe('abcde');
  });
  it('keeps hand-placed songs where the DJ put them', () => {
    expect(ids(rankQueue([r('A', 10000), r('B', 5000), r('P', 0, 0, 0, { pinnedIndex: 0 })]))).toBe('PAB');
    expect(ids(rankQueue([r('A', 10000), r('B', 5000), r('P', 0, 0, 0, { pinnedIndex: 1 })]))).toBe('APB');
    expect(ids(rankQueue([r('A', 10000), r('P', 0, 0, 0, { pinnedIndex: 9 })]))).toBe('AP');
  });
  it('puts "up next" first', () => expect(ids(rankQueue([r('A', 10000), r('U', 0, 0, 0, { status: 'up_next' })]))).toBe('UA'));
  it('recognises the same song with different spelling', () => {
    expect(songKey('Aïcha (Radio Edit)', 'Khaled')).toBe(songKey('AICHA', 'khaled'));
    expect(songKey('La Vie', 'Dystinct')).not.toBe(songKey('Darba', 'Dystinct'));
    expect(songKey('الأغنية', 'فنان')).toContain('|');
  });
});

describe('guards', () => {
  it('filters insults, links and phone numbers without false positives', () => {
    for (const t of ['espèce de connard', 'zamel', 'call 06 12 34 56 78', 'www.spam.com', 'قحبة']) expect(isInappropriate(t), t).toBe(true);
    for (const t of ['Pour Salma, 30 ans !', 'Computer love', 'تحية لكاع الصحاب', 'Scunthorpe']) expect(isInappropriate(t), t).toBe(false);
  });
  it('checks Moroccan RIB keys', () => {
    for (let i = 0; i < 50; i++) expect(isValidRib(sampleRib())).toBe(true);
    const rib = sampleRib();
    expect(isValidRib(rib.slice(0, 23) + ((Number(rib[23]) + 1) % 10))).toBe(false);
    expect(isValidRib('123')).toBe(false);
  });
  it('treats email and phone aliases as one person', () => {
    expect(canonicalEmail('d.j.atlas+trial2@gmail.com')).toBe('djatlas@gmail.com');
    expect(normalizePhone('06 12 34 56 78')).toBe('+212612345678');
    expect(normalizePhone('00212612345678')).toBe('+212612345678');
    expect(normalizePhone('12')).toBeNull();
  });
  it('refuses QR colors phones cannot read', () => {
    expect(() => assertScannable({ fg: '#FFFF00', bg: '#FFFFFF' })).toThrow();
    expect(() => assertScannable({ fg: '#FFFFFF', bg: '#000000' })).toThrow();
    expect(() => assertScannable({ fg: '#3B0A63', bg: '#FFFFFF' })).not.toThrow();
    expect(qrSvg('https://x.y', { fg: '#000000', bg: '#FFFFFF', shape: 'dots', logo: true })).toContain('<svg');
  });
  it('neutralises spreadsheet formulas', () => expect(toCsv({ title: '', subtitle: '', simulated: false, columns: [{ label: 'a', width: 1 }], rows: [['=HYPERLINK("x")']] })).toContain("'=HYPERLINK"));
});

describe('time', () => {
  it('reads Casablanca wall time and round-trips', () => {
    const d = zonedToUtc('2026-07-10T22:00');
    expect(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit' }).format(d)).toBe('22:00');
    expect(dayKey(d)).toBe('2026-07-10');
  });
  it('clamps month ends', () => expect(addMonth(new Date('2026-01-31T12:00:00Z')).toISOString().slice(0, 10)).toBe('2026-02-28'));
});
