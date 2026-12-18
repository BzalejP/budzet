import assert from 'node:assert/strict';
import * as W from '../src/widget.js';

// Encode plain values the way the Firestore REST API returns them.
const enc = (v) => v === null ? { nullValue: null }
  : typeof v === 'string' ? { stringValue: v }
  : typeof v === 'boolean' ? { booleanValue: v }
  : Number.isInteger(v) ? { integerValue: String(v) }
  : typeof v === 'number' ? { doubleValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
const docRow = (path, o) => ({ document: { name: `projects/p/databases/(default)/documents/${path}`, fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)])) } });

assert.deepEqual(W.decode(enc({ a: [1, 2.5, 'x', null, true] })), { a: [1, 2.5, 'x', null, true] });

const data = {
  households: [docRow('households/h1', { name: 'Nasz dom', members: ['ty@x.pl'], limits: {} })],
  entries: [docRow('households/h1/entries/e1', { kind: 'income', pln: 14000, month: '2026-12', currency: 'DKK', amount: 25000 }),
            docRow('households/h1/entries/e2', { kind: 'expense', pln: 500, month: '2026-12', category: 'Jedzenie', currency: 'PLN', amount: 500 })],
  payments: [docRow('households/h1/payments/2026-12_f2', { month: '2026-12', fixedId: 'f2', amount: 50, paidAt: '2026-12-02' })],
  fixed: [docRow('households/h1/fixed/f1', { name: 'Czynsz', category: 'Mieszkanie', expected: 2400, dueDay: 6, active: true }),
          docRow('households/h1/fixed/f2', { name: 'Spotify', category: 'Subskrypcje', expected: 50, dueDay: 2, active: true }),
          docRow('households/h1/fixed/f3', { name: 'Przedszkole', category: 'Dziecko', expected: 650, dueDay: 1, active: true })],
  yearly: [docRow('households/h1/yearly/y1', { name: 'Ubezpieczenie auta', annual: 2400, dueMonth: 3, startMonth: '2026-12' })],
  yearlyPays: [],
  sources: [docRow('households/h1/sources/s2', { name: 'Premia', amount: 1000, currency: 'EUR', payDay: 20, weekend: 'earlier' })]
};
const calls = [];
const store = {};
W._setEnv({
  keychain: { get: (k) => store[k] ?? null, set: (k, v) => { store[k] = v; }, remove: (k) => { delete store[k]; } },
  async http(url, opts) {
    calls.push(url);
    if (url.includes('api.nbp.pl')) { assert.ok(url.includes('/eur/')); return { status: 200, json: { rates: [{ mid: 4.25 }] } }; }
    assert.equal(opts.headers.Authorization, 'Bearer TOKEN');
    const q = JSON.parse(opts.body).structuredQuery;
    const col = q.from[0].collectionId;
    if (col === 'households') assert.equal(q.where.fieldFilter.op, 'ARRAY_CONTAINS');
    if (col === 'entries' || col === 'payments') assert.equal(q.where.fieldFilter.value.stringValue, '2026-12');
    return { status: 200, json: [...data[col], { readTime: 'x' }] };
  }
});

const b = await W.loadBudget({ token: 'TOKEN', email: 'ty@x.pl' }, '2026-12-04');
assert.equal(b.income, 14000 + 4250); // received + expected EUR bonus on the 18th (20th is a Sunday)
assert.equal(b.incoming[0].date, '2026-12-18');
assert.equal(b.spent, 500 + 2400 + 50 + 650 + 200);
assert.ok(calls.some((u) => u.includes('/households/h1:runQuery')));
const vm = W.viewModel(b, '2026-12-04');
assert.equal(vm.label, 'Zostało w grudniu');
assert.equal(vm.open, 3);
assert.deepEqual(vm.items.map((i) => [i.name, i.status, i.tone]), [
  ['Premia', 'za 14 dni', 'green'], ['Przedszkole', 'po terminie', 'red'], ['Czynsz', 'za 2 dni', 'amber'], ['Odłóż Ubezpieczenie auta', '31 gru', 'muted']
]);
assert.equal(vm.items[2].amount, '2 400 zł');
console.log('widget tests passed');
