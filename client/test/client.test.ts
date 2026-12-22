import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { account } from '../src/i18n/account';
import { admin } from '../src/i18n/admin';
import { common } from '../src/i18n/common';
import { dash } from '../src/i18n/dash';
import { guest } from '../src/i18n/guest';
import { landing } from '../src/i18n/landing';
import { start } from '../src/i18n/start';
import { eventCode } from '../src/lib/app';
import { compare, DEFAULT_PLANS } from '../src/lib/plans';

const src = path.resolve(import.meta.dirname, '../src');
const all = { ...common, ...landing, ...guest, ...account, ...dash, ...admin, ...start };
const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(d, f.name)) : /\.tsx?$/.test(f.name) ? [path.join(d, f.name)] : []));

describe('translations', () => {
  it('has four non-empty texts for every key', () => {
    for (const [k, v] of Object.entries(all)) { expect(v, k).toHaveLength(4); for (const s of v) expect(s.trim().length, k).toBeGreaterThan(0); }
  });
  it('uses the same variables in every language', () => {
    const vars = (s: string) => [...s.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort().join();
    for (const [k, v] of Object.entries(all)) for (const s of v) expect(vars(s), k).toBe(vars(v[0]));
  });
  it('defines every key the interface uses', () => {
    const missing = new Set<string>();
    for (const f of files(src)) {
      const code = fs.readFileSync(f, 'utf8');
      for (const m of code.matchAll(/\bt\('([^']+)'/g)) if (!(m[1] in all)) missing.add(`${m[1]} (${path.basename(f)})`);
      for (const m of code.matchAll(/'((?:err|st|[a-z]{1,3})\.[A-Za-z0-9_.!]+)'/g)) if (/^(n|ad|v|x|q|k|e|w|g|l|u|z)\./.test(m[1]) && !(m[1] in all) && !/i18n\//.test(f)) missing.add(`${m[1]} (${path.basename(f)})`);
    }
    expect([...missing]).toEqual([]);
  });
  it('translates every error code the API can return', () => {
    const codes = new Set<string>(), internal = ['CSRF', 'BAD_SIGNATURE', 'PAYMENT_MISMATCH']; // webhook and browser-protection codes, never shown
    for (const f of files(path.resolve(src, '../../server/src'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:conflict|forbidden|badRequest|bad|AppError|HttpError|unauthorized)\((?:\d+, )?'([A-Z_]{4,})'/g)) codes.add(m[1]);
    expect(codes.size).toBeGreaterThan(10);
    expect([...codes].filter((c) => !internal.includes(c) && !(`err.${c}` in all))).toEqual([]);
  });
});
describe('event codes', () => {
  it('reads links and bare codes, and never leaves the app', () => {
    expect(eventCode('https://nextdrop.dj/event/aB3dE5fG7h?tx=1')).toBe('aB3dE5fG7h');
    expect(eventCode('  demo-live ')).toBe('demo-live');
    expect(eventCode('https://evil.example/event/demo-live')).toBe('demo-live'); // only the code is kept
    for (const s of ['', 'ab', 'https://example.com/', 'javascript:alert(1)', '/event/../admin', 'a b c']) expect(eventCode(s), s).toBeNull();
  });
});
describe('earnings calculator', () => {
  const net = (tips: number, events = 1) => compare(DEFAULT_PLANS, tips * 100, events);
  it('subtracts commission and subscription', () => { expect(net(1000).rows.map((r) => r.net)).toEqual([80100, 82100, 77100]); });
  it('recommends the plan with the highest net', () => { expect(net(300).best).toBe('starter'); expect(net(1500).best).toBe('pro'); expect(net(2500).best).toBe('elite'); });
  it('never recommends a plan that cannot host the events', () => { expect(net(300, 6).best).toBe('pro'); });
});
