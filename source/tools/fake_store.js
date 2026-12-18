// In-memory stand-in for store.js, used only for screenshots and click tests.
const me = 'ty@przyklad.pl';
let listeners = {};
const db = {
  house: { id: 'h1', name: 'Nasz dom', members: [me, 'zona@przyklad.pl'], limits: { Jedzenie: 1800, Rozrywka: 300 } },
  entries: [
    { id: 'inc_2026-11_s1', kind: 'income', amount: 25000, currency: 'DKK', pln: 14210, rate: 0.5684, date: '2026-11-13', month: '2026-11', note: 'Wypłata', sourceId: 's1', by: 'auto' },
    { id: 'e1', kind: 'expense', amount: 86.4, currency: 'PLN', pln: 86.4, category: 'Jedzenie', date: '2026-12-04', month: '2026-12', note: 'Biedronka', by: me },
    { id: 'e2', kind: 'expense', amount: 245, currency: 'PLN', pln: 245, category: 'Transport', date: '2026-12-04', month: '2026-12', note: 'Orlen', by: 'zona@przyklad.pl' },
    { id: 'e3', kind: 'expense', amount: 12, currency: 'EUR', pln: 50.9, rate: 4.2417, category: 'Zdrowie', date: '2026-12-03', month: '2026-12', note: 'Apteka', by: 'zona@przyklad.pl' },
    { id: 'e4', kind: 'exchange', amount: 3000, currency: 'DKK', pln: 1700.4, rate: 0.5668, nbpRate: 0.5684, date: '2026-12-03', month: '2026-12', by: me },
    { id: 'e5', kind: 'expense', amount: 1320.75, currency: 'PLN', pln: 1320.75, category: 'Jedzenie', date: '2026-12-02', month: '2026-12', note: 'Zakupy tygodniowe', by: me },
    { id: 'e6', kind: 'expense', amount: 189, currency: 'PLN', pln: 189, category: 'Rozrywka', date: '2026-12-02', month: '2026-12', note: 'Kino', by: me },
    { id: 'p1', kind: 'expense', amount: 7000, currency: 'PLN', pln: 7000, category: 'Jedzenie', date: '2026-11-12', month: '2026-11', by: me }
  ],
  payments: [{ id: '2026-12_f5', month: '2026-12', fixedId: 'f5', amount: 23.99, paidAt: '2026-12-02', by: me }],
  fixed: [
    { id: 'f1', name: 'Czynsz', category: 'Mieszkanie', expected: 2400, dueDay: 6, active: true },
    { id: 'f2', name: 'Przedszkole', category: 'Dziecko', expected: 650, dueDay: 1, active: true },
    { id: 'f3', name: 'Prąd', category: 'Rachunki', expected: 210, dueDay: 15, active: true },
    { id: 'f4', name: 'Internet', category: 'Rachunki', expected: 79, dueDay: 20, active: true },
    { id: 'f5', name: 'Spotify', category: 'Subskrypcje', expected: 23.99, dueDay: 2, active: true },
    { id: 'f6', name: 'Netflix', category: 'Subskrypcje', expected: 49, dueDay: 12, active: true },
    { id: 'i1', name: 'Telefon', category: 'Rachunki', expected: 150, dueDay: 15, kind: 'installment', startMonth: '2026-10', endMonth: '2027-01', active: true },
    { id: 'c1', name: 'Woda', category: 'Rachunki', expected: 180, dueDay: 20, kind: 'cyclic', intervalMonths: 3, startMonth: '2026-11', active: true },
    { id: 'goal_g1', name: 'Cel: Wakacje', category: 'Oszczędności', expected: 500, dueDay: 10, goalId: 'g1', active: true }
  ],
  goals: [
    { id: 'g1', name: 'Wakacje', target: 8000, saved: 4500, monthly: 500, dueDay: 10, deadline: '2027-07' },
    { id: 'g2', name: 'Poduszka finansowa', target: 30000, saved: 12300, monthly: 1000, dueDay: 25, deadline: null }
  ],
  yearly: [
    { id: 'y1', name: 'Ubezpieczenie auta', annual: 2400, dueMonth: 3, startMonth: '2026-11' },
    { id: 'y2', name: 'Ubezpieczenie mieszkania', annual: 480, dueMonth: 1 }
  ],
  yearlyPays: [],
  sources: [{ id: 's1', name: 'Wypłata', amount: 25000, currency: 'DKK', payDay: 15, weekend: 'earlier' }]
};
window.__db = db;
let ym = '2026-12';
const emit = () => {
  const on = listeners.on; if (!on) return;
  on('entries', db.entries.filter((e) => e.month === ym));
  on('payments', db.payments.filter((p) => p.month === ym));
  on('foreign', db.entries.filter((e) => ['DKK', 'EUR'].includes(e.currency)));
  for (const k of ['fixed', 'goals', 'yearly', 'sources', 'yearlyPays']) on(k, db[k]);
};
let id = 100;
export const auth = {};
export const emailOf = (u) => u?.email || '';
export const onUser = (cb) => setTimeout(() => cb(window.__loggedOut ? null : { email: me, emailVerified: !window.__unverified }), 0);
export const login = async () => {}; export const register = async () => {};
export const resendVerification = async () => {}; export const resetPassword = async () => {};
export const logout = async () => {}; export const refreshVerified = async () => true;
export const authError = (e) => String(e?.message || e);
export const watchHouseholds = (email, cb) => { setTimeout(() => { cb(window.__noHouse ? [] : [db.house]); listeners.houses = cb; }, 0); return () => {}; };
export const createHousehold = async () => {};
export const addMember = async (h, e) => { db.house.members.push(e); listeners.houses([db.house]); };
export const removeMember = async (h, e) => { db.house.members = db.house.members.filter((m) => m !== e); listeners.houses([db.house]); };
export const setLimit = async (h, c, v) => { db.house.limits[c] = v; listeners.houses([db.house]); };
export const renameHousehold = async () => {};
export const watchHousehold = (hid, m, on) => { ym = m; listeners.on = on; setTimeout(emit, 0); return () => {}; };
export const monthData = async (hid, m) => ({ entries: db.entries.filter((e) => e.month === m), payments: db.payments.filter((p) => p.month === m) });
export const allData = async () => ({ entries: db.entries, payments: db.payments, yearlyPays: db.yearlyPays });
export const addEntry = async (h, d) => { db.entries.push({ id: 'n' + id++, ...d }); emit(); };
export const setEntry = async (h, i, d) => { if (!db.entries.find((e) => e.id === i)) db.entries.push({ id: i, ...d }); emit(); };
export const updateEntry = async (h, i, d) => { Object.assign(db.entries.find((e) => e.id === i), d); emit(); };
export const deleteEntry = async (h, i) => { db.entries = db.entries.filter((e) => e.id !== i); emit(); };
export const saveItem = async (h, k, i, d) => { if (i) Object.assign(db[k].find((x) => x.id === i), d); else db[k].push({ id: 'n' + id++, ...d }); emit(); };
export const deleteItem = async (h, k, i) => { db[k] = db[k].filter((x) => x.id !== i); emit(); };
export const markPaid = async (h, m, line, amount, by) => { if (line.kind === 'yearly') { db.yearlyPays.push({ id: m + '_' + line.yearlyId, month: m, yearlyId: line.yearlyId, amount, by, paidAt: '2026-12-04' }); emit(); return; } db.payments.push({ id: m + '_' + line.id, month: m, fixedId: line.id, amount, by, paidAt: '2026-12-04', goalId: line.goalId }); if (line.goalId) db.goals.find((g) => g.id === line.goalId).saved += amount; emit(); };
export const unmarkPaid = async (h, m, line) => { if (line.kind === 'yearly') { db.yearlyPays = db.yearlyPays.filter((p) => !(p.month === m && p.yearlyId === line.yearlyId)); emit(); return; } db.payments = db.payments.filter((p) => !(p.month === m && p.fixedId === line.id)); emit(); };
export const saveGoal = async (h, i, g) => { if (i) Object.assign(db.goals.find((x) => x.id === i), g); else db.goals.push({ id: 'n' + id++, ...g }); emit(); };
export const deleteGoal = async (h, i) => { db.goals = db.goals.filter((g) => g.id !== i); emit(); };
