// Pure budget logic: no Firebase, no DOM. Everything here is unit-tested.

export const CATEGORIES = [
  { key: 'Mieszkanie', css: 'mieszkanie' },
  { key: 'Rachunki', css: 'rachunki' },
  { key: 'Jedzenie', css: 'jedzenie' },
  { key: 'Transport', css: 'transport' },
  { key: 'Dziecko', css: 'dziecko' },
  { key: 'Zdrowie', css: 'zdrowie' },
  { key: 'Rozrywka', css: 'rozrywka' },
  { key: 'Ubrania', css: 'ubrania' },
  { key: 'Subskrypcje', css: 'subskrypcje' },
  { key: 'Oszczędności', css: 'oszczednosci' },
  { key: 'Inne', css: 'inne' }
];
// Yearly-cost set-asides show as their own slice in the chart.
export const YEARLY_CAT = { key: 'Koszty roczne', css: 'roczne' };
export const catCss = (key) => (CATEGORIES.find((c) => c.key === key) || (key === YEARLY_CAT.key ? YEARLY_CAT : { css: 'inne' })).css;

export const FOREIGN = ['DKK', 'EUR'];
export const CURRENCIES = ['PLN', 'DKK', 'EUR'];

const round2 = (n) => Math.round(n * 100) / 100;

// ---- dates -------------------------------------------------------------
export const pad = (n) => String(n).padStart(2, '0');
export const ymOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
export const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return ymOf(d); };
/** The due date of a monthly item in a given month; day 31 becomes the last day of short months. */
export const dueDate = (ym, day) => `${ym}-${pad(Math.min(Math.max(1, day), daysInMonth(ym)))}`;
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

// ---- fixed payments ----------------------------------------------------
/**
 * Status of one fixed cost (or savings transfer) for month `ym`, seen on `today`.
 * Unpaid items always count at their expected amount; paid ones at the confirmed amount.
 */
export function fixedLine(fixed, payment, ym, today) {
  const due = dueDate(ym, fixed.dueDay);
  if (payment) {
    return { ...base(fixed, due), paid: true, amount: payment.amount, tone: 'done', due, paidAt: payment.paidAt };
  }
  const days = dayDiff(today, due);
  let tone;
  if (ym < today.slice(0, 7) || days < 0) tone = 'over';
  else if (ym > today.slice(0, 7)) tone = 'later';
  else if (days <= 3) tone = 'soon';
  else tone = 'later';
  return { ...base(fixed, due), paid: false, amount: fixed.expected, tone, due, days };
}
const base = (f) => ({ id: f.id, name: f.name, category: f.category, expected: f.expected, goalId: f.goalId || null, dueDay: f.dueDay, kind: f.kind || 'fixed', endMonth: f.endMonth || null });

/** Whether a fixed item belongs on month ym's list (installments only between their first and last month). */
export const fixedActiveIn = (f, ym) => f.active !== false && (!f.startMonth || ym >= f.startMonth) && (!f.endMonth || ym <= f.endMonth)
  && (!(f.intervalMonths > 1) || !f.startMonth || monthsBetween(f.startMonth, ym) % f.intervalMonths === 0);

/** For an expense every N months: the next month it is due, on or after ym. */
export function nextCycleMonth(f, ym) {
  if (!f.startMonth || ym <= f.startMonth) return f.startMonth || ym;
  const n = f.intervalMonths || 1;
  return addMonths(f.startMonth, Math.ceil(monthsBetween(f.startMonth, ym) / n) * n);
}

/** Installment number and how much is still to pay, counting from month ym (inclusive). */
export function installmentInfo(f, ym) {
  const total = f.startMonth ? monthsBetween(f.startMonth, f.endMonth) + 1 : null;
  const left = ym > f.endMonth ? 0 : monthsBetween(ym < (f.startMonth || ym) ? f.startMonth : ym, f.endMonth) + 1;
  const number = total ? Math.min(Math.max(monthsBetween(f.startMonth, ym) + 1, 1), total) : null;
  return { total, left, number, leftAmount: round2(left * f.expected), done: ym > f.endMonth };
}

/**
 * Monthly set-aside for a yearly cost, as a checklist line due on the last day of the month.
 * Whatever wasn't ticked off in earlier months rolls over into this month's amount.
 * In a past month an unticked set-aside counts 0 there, because it moved on to the next month.
 * `pays` are this item's set-aside payments ({month, amount, paidAt}) from all months.
 */
export function yearlyLine(y, pays, ym, today) {
  const nowYm = today.slice(0, 7);
  const start = y.startMonth || nowYm;
  if (ym < start) return null;
  const monthly = y.annual / 12;
  const months = monthsBetween(start, ym) + 1;
  const paidBefore = pays.filter((p) => p.month < ym).reduce((s, p) => s + p.amount, 0);
  const owed = round2(monthly * months - paidBefore);
  const due = `${ym}-${pad(daysInMonth(ym))}`;
  const common = { id: 'yr_' + y.id, yearlyId: y.id, kind: 'yearly', name: 'Odłóż: ' + y.name, category: YEARLY_CAT.key, due, dueDay: daysInMonth(ym), goalId: null };
  const own = pays.find((p) => p.month === ym);
  if (own) return { ...common, expected: owed, paid: true, amount: own.amount, tone: 'done', paidAt: own.paidAt };
  if (owed <= 0.004) return null; // already set aside in advance
  const rolled = round2(owed - monthly);
  if (ym < nowYm) return { ...common, expected: owed, rolledIn: rolled > 0 ? rolled : 0, paid: false, amount: 0, shown: owed, tone: 'rolled' };
  const days = dayDiff(today, due);
  const tone = ym > nowYm ? 'later' : days <= 3 ? 'soon' : 'later';
  return { ...common, expected: owed, rolledIn: rolled > 0 ? rolled : 0, paid: false, amount: owed, tone, days };
}
export const monthsBetween = (a, b) => { const [y1, m1] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };

/** Checklist order: overdue first, then by due date; paid ones at the bottom. */
export function sortChecklist(lines) {
  const rank = { over: 0, soon: 1, later: 2, done: 3, rolled: 4 };
  return [...lines].sort((a, b) => rank[a.tone] - rank[b.tone] || a.due.localeCompare(b.due) || a.name.localeCompare(b.name, 'pl'));
}

// ---- salary dates --------------------------------------------------------
/**
 * The day pay arrives in month ym. weekend: 'earlier' (Friday before, default), 'later' (Monday after)
 * or 'none'. Only weekends are moved; public holidays differ by country and are not handled.
 */
export function payDate(src, ym) {
  const iso = dueDate(ym, src.payDay);
  const d = new Date(iso + 'T00:00:00Z');
  const wd = d.getUTCDay(); // 0 = Sunday, 6 = Saturday
  const rule = src.weekend || 'earlier';
  if (rule === 'none' || (wd !== 0 && wd !== 6)) return iso;
  const shift = rule === 'later' ? (wd === 6 ? 2 : 1) : (wd === 6 ? -1 : -2);
  d.setUTCDate(d.getUTCDate() + shift);
  return d.toISOString().slice(0, 10);
}

/**
 * Pay still to come this month, counted as expected so the month doesn't look negative before payday.
 * Only for the current and future months; a past month that never got its pay simply has none.
 * rates: latest NBP rate per foreign currency; a source without a known rate is left out.
 */
export function expectedIncome(sources, entries, ym, today, rates = {}) {
  if (ym < today.slice(0, 7)) return [];
  const got = new Set(entries.filter((e) => e.kind === 'income' && e.sourceId).map((e) => e.sourceId));
  const out = [];
  for (const src of sources) {
    if (got.has(src.id)) continue;
    const rate = src.currency === 'PLN' ? 1 : rates[src.currency];
    if (!rate) continue;
    const date = payDate(src, ym);
    out.push({ id: 'inc_' + src.id, sourceId: src.id, name: src.name, date, currency: src.currency, amount: src.amount, pln: round2(src.amount * rate), days: dayDiff(today, date) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---- month summary -----------------------------------------------------
/**
 * Everything the Start screen needs for one month.
 * entries: that month's entries; fixed: active fixed items; payments: that month's payments;
 * yearly: yearly costs; yearlyPays: their set-aside payments from all months.
 */
export function monthSummary({ ym, today, entries = [], fixed = [], payments = [], yearly = [], yearlyPays = [], limits = {}, sources = [], rates = {} }) {
  const payBy = Object.fromEntries(payments.map((p) => [p.fixedId, p]));
  const lines = sortChecklist([
    ...fixed.filter((f) => fixedActiveIn(f, ym)).map((f) => fixedLine(f, payBy[f.id], ym, today)),
    ...yearly.map((y) => yearlyLine(y, yearlyPays.filter((p) => p.yearlyId === y.id), ym, today)).filter(Boolean)
  ]);

  const byCat = {};
  const add = (cat, v) => { byCat[cat] = round2((byCat[cat] || 0) + v); };
  let income = 0;
  for (const e of entries) {
    if (e.kind === 'income') income += e.pln;
    else if (e.kind === 'expense') add(e.category || 'Inne', e.pln);
  }
  for (const l of lines) if (l.amount > 0) add(l.category || 'Inne', l.amount);
  const yearlyMonthly = round2(yearly.reduce((s, y) => s + y.annual / 12, 0));

  const spent = round2(Object.values(byCat).reduce((s, v) => s + v, 0));
  const incoming = expectedIncome(sources, entries, ym, today, rates);
  const incomeExpected = round2(incoming.reduce((a, x) => a + x.pln, 0));
  const incomeReceived = round2(income);
  income = round2(income + incomeExpected);
  const cats = Object.entries(byCat)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([key, value]) => ({
      key, value,
      pct: spent > 0 ? value / spent : 0,
      limit: limits[key] > 0 ? limits[key] : null,
      limitTone: limits[key] > 0 ? (value > limits[key] ? 'over' : value >= limits[key] * 0.85 ? 'soon' : 'ok') : null
    }));
  // Categories with a limit but no spending yet still show their bar.
  for (const [key, lim] of Object.entries(limits)) {
    if (lim > 0 && !byCat[key]) cats.push({ key, value: 0, pct: 0, limit: lim, limitTone: 'ok' });
  }
  return {
    income, incomeReceived, incomeExpected, incoming, spent, left: round2(income - spent),
    usedPct: income > 0 ? Math.min(spent / income, 1) : (spent > 0 ? 1 : 0),
    cats, lines,
    open: lines.filter((l) => !l.paid && l.tone !== 'rolled').length,
    yearlyMonthly
  };
}

/** Percentage change in spending between two months; null when there is nothing to compare. */
export const change = (now, before) => (before > 0 ? (now - before) / before : null);

// ---- foreign-currency pots --------------------------------------------
/** Money still held in DKK/EUR: pay received minus exchanges and spending paid in that currency. */
export function pots(foreignEntries) {
  // A currency only has a pot if pay ever arrived in it; holiday card spending in EUR
  // without EUR income is paid from złoty and must not create a negative pot.
  const earned = new Set(foreignEntries.filter((e) => e.kind === 'income').map((e) => e.currency));
  const out = {};
  for (const e of foreignEntries) {
    if (!FOREIGN.includes(e.currency) || !earned.has(e.currency)) continue;
    const sign = e.kind === 'income' ? 1 : -1;
    out[e.currency] = round2((out[e.currency] || 0) + sign * e.amount);
  }
  return out;
}

// ---- yearly costs ------------------------------------------------------
/** How much of a yearly cost is already set aside, counted from the month after it was last paid. */
export function yearlyReserve(y, ym, pays = []) {
  const [, m] = ym.split('-').map(Number);
  const since = ((m - y.dueMonth) % 12 + 12) % 12; // months since the last due month
  // The cycle that this year's bill is paid from: the 12 months up to and including the due month.
  const cycleStart = addMonths(ym, -(since === 0 ? 11 : since - 1));
  const saved = round2(pays.filter((p) => p.yearlyId === y.id && p.month >= cycleStart && p.month <= ym).reduce((s, p) => s + p.amount, 0));
  return { monthly: round2(y.annual / 12), saved, pct: Math.min(saved / y.annual, 1), dueNow: since === 0 };
}

// ---- savings goals ----------------------------------------------------
/** Whether a goal reaches its target by its deadline at the planned monthly amount. */
export function goalProgress(g, ym) {
  const pct = g.target > 0 ? Math.min(g.saved / g.target, 1) : 0;
  const remaining = Math.max(g.target - g.saved, 0);
  if (remaining === 0) return { pct, tone: 'done', label: 'Cel osiągnięty' };
  if (!g.deadline) return { pct, tone: 'muted', label: 'W toku' };
  const [y1, m1] = ym.split('-').map(Number);
  const [y2, m2] = g.deadline.split('-').map(Number);
  const months = (y2 - y1) * 12 + (m2 - m1) + 1; // the deadline month still counts
  if (months <= 0) return { pct, tone: 'over', label: 'Termin minął' };
  const need = remaining / months;
  return need <= g.monthly + 0.005
    ? { pct, tone: 'ok', label: 'Na dobrej drodze' }
    : { pct, tone: 'soon', label: `Potrzeba ${Math.ceil(need)} zł / mies.` };
}

// ---- exchange rates ---------------------------------------------------
/** Rate on or before a date from a {date: rate} map (NBP publishes on working days only). */
export function rateOn(map, iso, maxBack = 10) {
  const d = new Date(iso + 'T00:00:00Z');
  for (let i = 0; i <= maxBack; i++) {
    const key = d.toISOString().slice(0, 10);
    if (map[key] != null) return { date: key, rate: map[key] };
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return null;
}

/** 30-day trailing average for each point of a sorted [{date, rate}] series. */
export function movingAverage(series, days = 30) {
  const out = [];
  let start = 0, sum = 0;
  for (let i = 0; i < series.length; i++) {
    sum += series[i].rate;
    while (dayDiff(series[start].date, series[i].date) >= days) { sum -= series[start].rate; start++; }
    out.push({ date: series[i].date, rate: sum / (i - start + 1) });
  }
  return out;
}

/**
 * Direction of the last ~3 months: least-squares slope, expressed as % change per month.
 * Describes the past only; it is not a forecast.
 */
export function trend(series, endIso, months = 3) {
  const from = addMonths(endIso.slice(0, 7), -months) + endIso.slice(7);
  const pts = series.filter((p) => p.date > from && p.date <= endIso);
  if (pts.length < 10) return null;
  const xs = pts.map((p) => dayDiff(pts[0].date, p.date));
  const ys = pts.map((p) => p.rate);
  const n = pts.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const perMonth = den ? (num / den) * 30.4 / my : 0;
  const a = Math.abs(perMonth);
  let label;
  if (a < 0.002) label = 'stabilny';
  else if (a < 0.01) label = perMonth > 0 ? 'lekko rosnący' : 'lekko malejący';
  else label = perMonth > 0 ? 'rosnący' : 'malejący';
  return { perMonth, label };
}

// ---- parsing & export -------------------------------------------------
/** Parse "1 234,56", "1234.56" or "86,4" into a number; NaN when it is not a valid amount. */
export function parseAmount(s) {
  if (typeof s === 'number') return s;
  const t = String(s || '').replace(/[\s zł€kr]/g, '').replace(',', '.');
  if (!/^\d*\.?\d{0,2}$/.test(t) || t === '' || t === '.') return NaN;
  return round2(parseFloat(t));
}

/** CSV with semicolons and a BOM, so Polish Excel opens it with the right columns and letters. */
export function toCsv(rows) {
  const cell = (v) => {
    const s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
}
