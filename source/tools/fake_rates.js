// Deterministic fake NBP rates for the test build.
import { rateOn } from '../src/budget.js';
const BASE = { DKK: 0.5684, EUR: 4.2417 };
const make = (code, from, to) => {
  const out = [];
  const d = new Date(from + 'T00:00:00Z'), end = new Date(to + 'T00:00:00Z');
  for (let i = 0; d <= end; i++, d.setUTCDate(d.getUTCDate() + 1)) {
    if ([0, 6].includes(d.getUTCDay())) continue;
    const t = d.getTime() / 864e5;
    out.push({ date: d.toISOString().slice(0, 10), rate: BASE[code] * (1 + 0.01 * Math.sin(t / 40) + 0.004 * Math.sin(t / 7) + (t - 20790) * 0.00004) });
  }
  return out;
};
export async function series(code, from, to) { return make(code, from, to); }
export async function rateFor(code, iso) {
  if (code === 'PLN') return { date: iso, rate: 1 };
  const m = Object.fromEntries(make(code, '2026-11-01', '2026-12-31').map((p) => [p.date, p.rate]));
  return rateOn(m, iso);
}
export async function ensureRange() { return {}; }
