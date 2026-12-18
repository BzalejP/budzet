import assert from 'node:assert/strict';
import * as B from '../src/budget.js';
const round = (n) => Math.round(n * 100) / 100;

// dates
assert.equal(B.dueDate('2027-02', 31), '2027-02-28');
assert.equal(B.addMonths('2026-12', 1), '2027-01');
assert.equal(B.addMonths('2026-01', -1), '2025-12');

// fixed lines
const today = '2026-12-04';
const f = (id, dueDay, expected, category = 'Rachunki') => ({ id, name: id, dueDay, expected, category, active: true });
assert.equal(B.fixedLine(f('a', 1, 100), null, '2026-12', today).tone, 'over');
assert.equal(B.fixedLine(f('a', 6, 100), null, '2026-12', today).tone, 'soon');
assert.equal(B.fixedLine(f('a', 4, 100), null, '2026-12', today).tone, 'soon');
assert.equal(B.fixedLine(f('a', 15, 100), null, '2026-12', today).tone, 'later');
assert.equal(B.fixedLine(f('a', 15, 100), null, '2026-11', today).tone, 'over');
assert.equal(B.fixedLine(f('a', 1, 100), null, '2027-01', today).tone, 'later');
const paid = B.fixedLine(f('a', 1, 100), { amount: 92.5 }, '2026-12', today);
assert.equal(paid.amount, 92.5); assert.equal(paid.tone, 'done');

// month summary
const s = B.monthSummary({
  ym: '2026-12', today,
  entries: [
    { kind: 'income', pln: 14300 },
    { kind: 'expense', pln: 86.4, category: 'Jedzenie' },
    { kind: 'expense', pln: 13.6, category: 'Jedzenie' },
    { kind: 'exchange', pln: 1708.2, amount: 3000, currency: 'DKK' }
  ],
  fixed: [f('czynsz', 6, 2400, 'Mieszkanie'), f('prad', 15, 210), { ...f('old', 1, 50), active: false }],
  payments: [{ fixedId: 'prad', amount: 199.99 }],
  yearly: [{ id: 'y1', annual: 2400, dueMonth: 3, name: 'Auto', startMonth: '2026-11' }],
  yearlyPays: [],
  limits: { Jedzenie: 100, Zdrowie: 200 }
});
assert.equal(s.income, 14300);
assert.equal(s.spent, 100 + 2400 + 199.99 + 400); // Nov set-aside not ticked -> rolls into Dec
assert.equal(s.left, round(14300 - 3099.99));
assert.equal(s.lines.length, 3);
assert.equal(s.lines[0].id, 'czynsz'); // open before paid
assert.equal(s.open, 2);
const food = s.cats.find((c) => c.key === 'Jedzenie');
assert.equal(food.limitTone, 'soon'); // 100 of 100 -> at the limit, not over
assert.ok(s.cats.find((c) => c.key === 'Zdrowie' && c.value === 0));
assert.ok(s.cats.find((c) => c.key === 'Koszty roczne' && c.value === 400));
assert.ok(Math.abs(s.cats.reduce((a, c) => a + c.pct, 0) - 1) < 1e-9);

// pots
assert.deepEqual(B.pots([
  { kind: 'income', currency: 'DKK', amount: 25000 },
  { kind: 'exchange', currency: 'DKK', amount: 3000 },
  { kind: 'expense', currency: 'DKK', amount: 120.5 },
  { kind: 'income', currency: 'PLN', amount: 5 }
]), { DKK: 21879.5 });

// yearly reserve counts real set-asides in the current cycle (Apr..Dec for a March bill)
const ypays = [{ yearlyId: 'y1', month: '2026-03', amount: 200 }, { yearlyId: 'y1', month: '2026-04', amount: 200 }, { yearlyId: 'y1', month: '2026-12', amount: 400 }];
const r = B.yearlyReserve({ id: 'y1', annual: 2400, dueMonth: 3 }, '2026-12', ypays);
assert.equal(r.saved, 600); assert.equal(r.monthly, 200);
assert.equal(B.yearlyReserve({ id: 'y1', annual: 2400, dueMonth: 12 }, '2026-12', ypays).dueNow, true);
assert.equal(B.yearlyReserve({ id: 'y1', annual: 2400, dueMonth: 12 }, '2026-12', ypays).saved, 800); // Jan..Dec cycle: 200+200+400

// yearly set-aside lines and rollover
const Y = { id: 'y1', name: 'Auto', annual: 1200, dueMonth: 3, startMonth: '2026-10' };
let L = B.yearlyLine(Y, [], '2026-12', today);
assert.equal(L.amount, 300); assert.equal(L.rolledIn, 200); assert.equal(L.tone, 'later');
L = B.yearlyLine(Y, [{ month: '2026-10', amount: 100 }, { month: '2026-11', amount: 100 }], '2026-12', today);
assert.equal(L.amount, 100); assert.equal(L.rolledIn, 0);
L = B.yearlyLine(Y, [], '2026-11', today); // past month, not ticked: counts 0 there, rolled on
assert.equal(L.tone, 'rolled'); assert.equal(L.amount, 0); assert.equal(L.shown, 200);
L = B.yearlyLine(Y, [{ month: '2026-12', amount: 300 }], '2026-12', today);
assert.equal(L.paid, true); assert.equal(L.amount, 300);
assert.equal(B.yearlyLine(Y, [], '2026-09', today), null); // before it was added
assert.equal(B.yearlyLine({ ...Y, startMonth: undefined }, [], '2026-12', today).amount, 100); // old items start now
assert.equal(B.yearlyLine(Y, [{ month: '2026-10', amount: 500 }], '2026-12', today), null); // paid ahead

// goals
assert.equal(B.goalProgress({ target: 8000, saved: 4500, monthly: 500, deadline: '2027-07' }, '2026-12').tone, 'ok');
assert.equal(B.goalProgress({ target: 8000, saved: 1000, monthly: 500, deadline: '2027-07' }, '2026-12').tone, 'soon');
assert.equal(B.goalProgress({ target: 100, saved: 100, monthly: 5 }, '2026-12').tone, 'done');

// rates
const map = { '2026-12-04': 0.57, '2026-12-01': 0.56 };
assert.deepEqual(B.rateOn(map, '2026-12-06'), { date: '2026-12-04', rate: 0.57 });
assert.equal(B.rateOn({}, '2026-12-06'), null);
const series = Array.from({ length: 120 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 7, 1 + i));
  return { date: d.toISOString().slice(0, 10), rate: 0.55 + i * 0.0001 };
});
assert.equal(B.trend(series, '2026-11-28').label, 'lekko rosnący');
assert.equal(B.trend(series.map((p) => ({ ...p, rate: 0.56 })), '2026-11-28').label, 'stabilny');
const ma = B.movingAverage([{ date: '2026-01-01', rate: 1 }, { date: '2026-01-10', rate: 3 }, { date: '2026-02-15', rate: 5 }]);
assert.equal(ma[1].rate, 2); assert.equal(ma[2].rate, 5);

// parsing
assert.equal(B.parseAmount('1 234,56'), 1234.56);
assert.equal(B.parseAmount('86,4'), 86.4);
assert.equal(B.parseAmount('12.5 zł'), 12.5);
assert.ok(Number.isNaN(B.parseAmount('abc')));
assert.ok(Number.isNaN(B.parseAmount('1,234')));
assert.ok(Number.isNaN(B.parseAmount('')));

// csv
assert.equal(B.toCsv([['a;b', 1.5], ['x', 'y"z']]), '﻿"a;b";1,5\r\nx;"y""z"');
// installments: only between start and end month, then gone from the budget
const inst = { id: 'i1', name: 'Telefon', category: 'Rachunki', expected: 150, dueDay: 15, kind: 'installment', startMonth: '2026-10', endMonth: '2027-01' };
const sumFor = (ym) => B.monthSummary({ ym, today, fixed: [inst] }).spent;
assert.equal(sumFor('2026-12'), 150); assert.equal(sumFor('2027-01'), 150);
assert.equal(sumFor('2027-02'), 0); assert.equal(sumFor('2026-09'), 0);
assert.deepEqual(B.installmentInfo(inst, '2026-12'), { total: 4, left: 2, number: 3, leftAmount: 300, done: false });
assert.equal(B.installmentInfo(inst, '2027-02').done, true);
// expenses every N months: only in the months they fall due
const water = { id: 'c1', name: 'Woda', category: 'Rachunki', expected: 180, dueDay: 20, kind: 'cyclic', intervalMonths: 3, startMonth: '2026-11' };
const due = (ym) => B.monthSummary({ ym, today, fixed: [water] }).spent;
assert.equal(due('2026-11'), 180); assert.equal(due('2026-12'), 0); assert.equal(due('2027-01'), 0);
assert.equal(due('2027-02'), 180); assert.equal(due('2027-05'), 180); assert.equal(due('2026-10'), 0);
assert.equal(B.nextCycleMonth(water, '2026-12'), '2027-02');
assert.equal(B.nextCycleMonth(water, '2027-02'), '2027-02');
assert.equal(B.nextCycleMonth({ ...water, intervalMonths: 2 }, '2026-12'), '2027-01');
// salary date: weekends move earlier by default, later or not at all when chosen
assert.equal(B.payDate({ payDay: 15 }, '2026-11'), '2026-11-13'); // Sun 15 Nov -> Fri 13
assert.equal(B.payDate({ payDay: 14 }, '2026-11'), '2026-11-13'); // Sat 14 Nov -> Fri 13
assert.equal(B.payDate({ payDay: 15, weekend: 'later' }, '2026-11'), '2026-11-16');
assert.equal(B.payDate({ payDay: 14, weekend: 'later' }, '2026-11'), '2026-11-16');
assert.equal(B.payDate({ payDay: 15, weekend: 'none' }, '2026-11'), '2026-11-15');
assert.equal(B.payDate({ payDay: 15 }, '2026-12'), '2026-12-15'); // Tuesday stays
assert.equal(B.payDate({ payDay: 31 }, '2027-02'), '2027-02-26'); // 28 Feb 2027 is Sunday -> Fri 26

// expected pay counts from the 1st and is replaced by the real entry on payday
const src = { id: 's1', name: 'Wypłata', amount: 25000, currency: 'DKK', payDay: 15 };
let m = B.monthSummary({ ym: '2026-12', today: '2026-12-04', sources: [src], rates: { DKK: 0.57 } });
assert.equal(m.income, 14250); assert.equal(m.incomeExpected, 14250); assert.equal(m.incomeReceived, 0);
assert.equal(m.incoming[0].days, 11);
m = B.monthSummary({ ym: '2026-12', today: '2026-12-15', sources: [src], rates: { DKK: 0.57 }, entries: [{ kind: 'income', pln: 14100, sourceId: 's1' }] });
assert.equal(m.income, 14100); assert.equal(m.incoming.length, 0);
assert.equal(B.monthSummary({ ym: '2026-11', today: '2026-12-04', sources: [src], rates: { DKK: 0.57 } }).income, 0); // past month: no expected pay
assert.equal(B.monthSummary({ ym: '2026-12', today: '2026-12-04', sources: [src], rates: {} }).income, 0); // rate not known yet
console.log('all budget tests passed');
assert.deepEqual(B.pots([{ kind: 'expense', currency: 'EUR', amount: 12 }, { kind: 'income', currency: 'DKK', amount: 10 }]), { DKK: 10 });
console.log('pot test passed');
