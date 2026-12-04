// Official NBP mid rates (table A), cached on the device.
// The API allows at most 93 days per request, so longer ranges are fetched in chunks.
import { rateOn, isoOf } from './budget.js';

const API = 'https://api.nbp.pl/api/exchangerates/rates/a';
const CHUNK_DAYS = 90;
const mem = {};

function load(code) {
  if (mem[code]) return mem[code];
  try { mem[code] = JSON.parse(localStorage.getItem('nbp_' + code)) || null; } catch { mem[code] = null; }
  if (!mem[code]) mem[code] = { rates: {}, from: null, to: null };
  return mem[code];
}
function save(code) {
  try { localStorage.setItem('nbp_' + code, JSON.stringify(mem[code])); } catch { /* storage full or blocked: keep in memory */ }
}
const shift = (iso, days) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

async function fetchChunk(code, from, to) {
  const res = await fetch(`${API}/${code.toLowerCase()}/${from}/${to}/?format=json`);
  if (res.status === 404) return []; // no tables in that window (holidays)
  if (!res.ok) throw new Error('NBP ' + res.status);
  const j = await res.json();
  return j.rates.map((r) => ({ date: r.effectiveDate, rate: r.mid }));
}

/** Make sure the cache holds every rate between `from` and `to` (ISO dates). */
export async function ensureRange(code, from, to) {
  const c = load(code);
  const today = isoOf(new Date());
  if (to > today) to = today;
  const gaps = [];
  if (!c.from || from < c.from) gaps.push([from, c.from ? shift(c.from, -1) : to]);
  // Re-fetch the last few days: today's table may not have been published at the last visit.
  if (c.to && to >= c.to) gaps.push([shift(c.to, -3), to]);
  for (const [a, b] of gaps) {
    for (let s = a; s <= b; s = shift(s, CHUNK_DAYS + 1)) {
      const e = shift(s, CHUNK_DAYS) < b ? shift(s, CHUNK_DAYS) : b;
      for (const p of await fetchChunk(code, s, e)) c.rates[p.date] = p.rate;
    }
  }
  if (!c.from || from < c.from) c.from = from;
  if (!c.to || to > c.to) c.to = to;
  save(code);
  return c.rates;
}

/** NBP rate in force on a date (the last published table on or before it). */
export async function rateFor(code, iso) {
  if (code === 'PLN') return { date: iso, rate: 1 };
  const c = load(code);
  let hit = rateOn(c.rates, iso);
  if (hit && c.to && iso <= c.to) return hit;
  await ensureRange(code, shift(iso, -10), iso);
  hit = rateOn(load(code).rates, iso);
  if (!hit) throw new Error('Brak kursu NBP');
  return hit;
}

/** Sorted series for the chart. */
export async function series(code, from, to) {
  const rates = await ensureRange(code, from, to);
  return Object.entries(rates)
    .filter(([d]) => d >= from && d <= to)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, rate]) => ({ date, rate }));
}
