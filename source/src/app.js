// Budżet: the whole interface. Renders HTML strings into #app and handles
// clicks through data-act attributes; sheets (pop-up forms) live in #sheet-root.
import * as S from './store.js';
import * as R from './rates.js';
import {
  CATEGORIES, YEARLY_CAT, CURRENCIES, FOREIGN, catCss, monthSummary, change, pots, yearlyReserve, goalProgress,
  movingAverage, trend, parseAmount, toCsv, ymOf, isoOf, addMonths, dueDate, installmentInfo, nextCycleMonth, payDate
} from './budget.js';
import { num, money, signOf, pct, signedPct, rate as fmtRate, monthTitle, monthLoc, monthNameLoc, shortDate, longDate, esc, MONTHS, MONTHS_GEN } from './format.js';

// ---------------------------------------------------------------- state
const todayIso = () => isoOf(new Date());
const st = {
  user: null, email: '', verified: false, authReady: false,
  households: null, hid: null,
  ym: ymOf(new Date()), tab: 'start',
  d: { entries: [], payments: [], foreign: [], fixed: [], goals: [], yearly: [], sources: [], yearlyPays: [] },
  loaded: new Set(), cmp: null, potRates: {}, histFilter: 'all',
  rv: { code: 'DKK', range: '6M', series: null, loading: false, error: null },
  authMode: 'login', authError: '', busy: false
};
let unsubHouse = null, unsubHouses = null;
const autoIncomeDone = new Set();
const house = () => st.households?.find((h) => h.id === st.hid) || null;

const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet-root');

// ---------------------------------------------------------------- theme
function applyTheme() {
  const m = localStorage.getItem('theme') || 'system';
  const dark = m === 'dark' || (m === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelectorAll('meta[name="theme-color"]').forEach((el) => el.setAttribute('content', dark ? '#0D0E10' : '#F5F4F1'));
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
applyTheme();

// ---------------------------------------------------------------- toast
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
const fail = (e) => { console.error(e); toast(S.authError(e)); };

// ---------------------------------------------------------------- icons
const I = {
  left: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>',
  right: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>',
  plus: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  tick: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>'
};
const TABS = [['start', 'Start'], ['history', 'Historia'], ['goals', 'Cele'], ['rates', 'Kursy'], ['more', 'Więcej']];
const catDot = (key) => `<span class="dot8" style="background: var(--c-${catCss(key)})"></span>`;

// ================================================================ AUTH VIEWS
function authView() {
  const reg = st.authMode === 'register';
  return `<div class="auth"><form class="auth-card" data-form="auth" novalidate>
    <img class="logo" src="icons/icon-192.png" alt="">
    <div style="display:flex;flex-direction:column;gap:8px">
      <h1 class="title">${reg ? 'Załóż konto' : 'Zaloguj się'}</h1>
      <p>${reg ? 'Po rejestracji wyślemy Ci email z linkiem potwierdzającym.' : 'Domowy budżet w złotówkach, wspólny dla całego domu.'}</p>
    </div>
    <div class="field"><label for="a-email">Email</label><input class="input" id="a-email" name="email" type="email" autocomplete="email" required value="${esc(st.authEmail || '')}"></div>
    <div class="field"><label for="a-pw">Hasło</label><input class="input" id="a-pw" name="pw" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required minlength="6" value="${esc(st.authPw || '')}"></div>
    ${st.authError ? `<div class="error">${esc(st.authError)}</div>` : ''}
    <button class="btn block" ${st.busy ? 'disabled' : ''}>${reg ? 'Załóż konto' : 'Zaloguj się'}</button>
    <div style="display:flex;justify-content:space-between;flex-wrap:wrap">
      <button type="button" class="link" data-act="auth-mode">${reg ? 'Mam już konto' : 'Załóż konto'}</button>
      ${reg ? '' : '<button type="button" class="link" data-act="reset-pw">Nie pamiętasz hasła?</button>'}
    </div>
  </form></div>`;
}

function verifyView() {
  return `<div class="auth"><div class="auth-card">
    <img class="logo" src="icons/icon-192.png" alt="">
    <h1 class="title">Potwierdź email</h1>
    <p>Wysłaliśmy link na <b>${esc(st.email)}</b>. Kliknij go, a potem wróć tutaj. Jeśli wiadomości nie ma, sprawdź folder spam.</p>
    <button class="btn block" data-act="verified">Potwierdziłem</button>
    <div style="display:flex;justify-content:space-between;flex-wrap:wrap">
      <button class="link" data-act="resend">Wyślij ponownie</button>
      <button class="link" data-act="logout">Wyloguj</button>
    </div>
  </div></div>`;
}

function noHouseView() {
  return `<div class="auth"><form class="auth-card" data-form="new-house">
    <img class="logo" src="icons/icon-192.png" alt="">
    <h1 class="title">Twój dom</h1>
    <p>Utwórz budżet dla swojego domu. Jeśli ktoś już dodał Twój email (${esc(st.email)}) do swojego budżetu, pojawi się on tutaj automatycznie.</p>
    <div class="field"><label for="h-name">Nazwa</label><input class="input" id="h-name" name="name" value="Nasz dom" required></div>
    <button class="btn block">Utwórz budżet</button>
    <button type="button" class="link" data-act="logout">Wyloguj</button>
  </form></div>`;
}

// ================================================================ SHELL
function shell(inner) {
  const nav = TABS.map(([k, l]) => `<button data-act="tab" data-tab="${k}" ${st.tab === k ? 'aria-current="page"' : ''}>${l}</button>`).join('');
  const tabs = TABS.map(([k, l]) => `<button class="tab" data-act="tab" data-tab="${k}" ${st.tab === k ? 'aria-current="page"' : ''}><span class="dot"></span>${l}</button>`).join('');
  return `<div class="shell">
    <aside class="side"><div class="brand"><img src="icons/icon-192.png" alt="">Budżet</div><nav class="side-nav" aria-label="Menu">${nav}</nav></aside>
    <main class="main">${inner}</main>
    <nav class="tabbar" aria-label="Nawigacja">${tabs}</nav>
  </div>`;
}

function monthSwitch() {
  return `<div class="month-switch">
    <button class="icon-btn plain" data-act="month" data-step="-1" aria-label="Poprzedni miesiąc">${I.left}</button>
    <h1>${monthTitle(st.ym)}</h1>
    <button class="icon-btn plain" data-act="month" data-step="1" aria-label="Następny miesiąc">${I.right}</button>
  </div>`;
}

const summary = () => monthSummary({
  ym: st.ym, today: todayIso(), entries: st.d.entries, fixed: st.d.fixed, payments: st.d.payments,
  yearly: st.d.yearly, yearlyPays: st.d.yearlyPays, limits: house()?.limits || {},
  sources: st.d.sources, rates: st.potRates
});

// ================================================================ START
function startView() {
  const s = summary();
  const h = house();
  const p = pots(st.d.foreign);
  const potRows = FOREIGN.filter((c) => p[c]).map((c) => {
    const r = st.potRates[c];
    return `<div class="divider-row"><span class="muted">Pula ${c} do wymiany</span><span style="font-weight:600">${money(p[c], c)}${r ? ` <span class="muted" style="font-weight:500">≈ ${money(p[c] * r, 'PLN', 0)}</span>` : ''}</span></div>`;
  }).join('');

  const hero = `<div class="card lift hero">
    <span class="muted" style="font-size:13px;font-weight:500">Zostało w ${monthLoc(st.ym)}</span>
    <div class="big ${s.left < 0 ? 'neg' : ''}">${num(s.left)} <small>zł</small></div>
    <div class="bar"><div style="width:${(s.usedPct * 100).toFixed(1)}%;${s.left < 0 ? 'background:var(--red)' : ''}"></div></div>
    <div class="split"><span class="muted">Przychód <b class="green">${money(s.income)}</b></span><span class="muted">Wydano <b style="color:var(--ink)">${money(s.spent)}</b></span></div>
    ${s.incomeExpected > 0 ? `<span class="muted" style="font-size:12px;margin-top:-6px">w tym oczekiwane ${money(s.incomeExpected, 'PLN', 0)} · ${s.incoming.map((x) => `${esc(x.name)} ${shortDate(x.date)}`).join(', ')}</span>` : ''}
    ${potRows}
  </div>`;

  const lines = s.incoming.map((x) => incomingRow(x)).join('') + s.lines.map((l) => checklistRow(l)).join('');
  const checklist = `<section class="section">
    <div class="section-head"><h2>Do zapłaty</h2><span>${s.lines.length ? `${s.open} z ${s.lines.length} otwarte` : ''}</span></div>
    <div class="card list">${lines || '<div class="empty">Brak kosztów stałych. Dodaj je w zakładce Więcej → Koszty stałe.</div>'}</div>
  </section>`;

  return `
    <div class="page-head">
      <div style="display:flex;flex-direction:column;gap:2px"><span class="eyebrow">${esc(h?.name || 'Budżet')}</span>${monthSwitch()}</div>
      <button class="btn desk-only" data-act="add">${I.plus}Dodaj wydatek</button>
    </div>
    ${hero}
    <div class="grid-2">
      <div style="display:flex;flex-direction:column;gap:20px">${checklist}
        <button class="btn big block mobile-only" data-act="add">${I.plus}Dodaj wydatek</button></div>
      ${donutSection(s)}
    </div>`;
}

function incomingRow(x) {
  const when = x.days === 0 ? 'dziś' : x.days === 1 ? 'jutro' : x.days > 1 ? `za ${x.days} dni` : 'oczekiwana';
  return `<button class="row button" data-act="edit-source" data-id="${esc(x.sourceId)}">
    <span class="check" style="border-color:var(--green);color:var(--green)" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg></span>
    <span class="grow"><span class="name"><span class="txt">${esc(x.name)}</span></span><span class="status green">Wpływ ${when} · ${shortDate(x.date)}</span></span>
    <span class="right"><span class="amt green">+${money(x.pln, 'PLN', 0)}</span><span class="sub">${x.currency !== 'PLN' ? money(x.amount, x.currency, 0) + ' · ' : ''}oczekiwana</span></span></button>`;
}

function checklistRow(l) {
  const ym = st.ym, cur = todayIso().slice(0, 7);
  let status, tone;
  if (l.paid) { status = `${l.kind === 'yearly' ? 'Odłożone' : 'Zapłacone'} · ${shortDate(l.paidAt || l.due)}`; tone = 'green'; }
  else if (l.tone === 'rolled') { status = 'Przeniesione na następny miesiąc'; tone = 'muted'; }
  else if (l.tone === 'over') { status = ym < cur ? 'Niepotwierdzone' : `Po terminie · ${shortDate(l.due)}`; tone = 'red'; }
  else if (l.tone === 'soon') { status = l.days === 0 ? 'Dziś' : l.days === 1 ? `Jutro · ${shortDate(l.due)}` : `Za ${l.days} dni · ${shortDate(l.due)}`; tone = 'amber'; }
  else { status = `Do ${shortDate(l.due)}`; tone = 'muted'; }
  if (!l.paid && l.tone !== 'rolled' && l.rolledIn > 0) status += ` · w tym ${money(l.rolledIn, 'PLN', 0)} z poprzednich miesięcy`;
  const label = (l.paid ? 'Cofnij zapłatę: ' : 'Oznacz jako zapłacone: ') + l.name;
  return `<div class="row ${l.paid || l.tone === 'rolled' ? 'done' : ''}">
    <button class="check ${l.paid ? 'on' : ''} ${l.tone === 'over' ? 'over' : ''}" data-act="pay" data-id="${esc(l.id)}" aria-label="${esc(label)}">${l.paid ? I.tick : ''}</button>
    <button class="grow" data-act="pay" data-id="${esc(l.id)}" style="background:none;border:0;padding:0;text-align:left">
      <span class="name">${catDot(l.category)}<span class="txt">${esc(l.name)}</span></span>
      <span class="status ${tone}">${status}</span>
    </button>
    <div class="right"><span class="amt">${l.paid || l.kind === 'yearly' ? '' : '≈ '}${money(l.tone === 'rolled' ? l.shown : l.amount)}</span><span class="sub">${l.kind === 'cyclic' ? cycLabel(l) : l.kind === 'installment' ? instLabel(l) : l.paid ? (l.kind === 'yearly' ? 'odłożono' : 'zapłacono') : l.kind === 'yearly' ? 'do odłożenia' : 'oczekiwana'}</span></div>
  </div>`;
}

function instLabel(l) {
  const f = st.d.fixed.find((x) => x.id === l.id);
  const i = f ? installmentInfo(f, st.ym) : null;
  return i && i.total ? `rata ${i.number} z ${i.total}` : 'rata';
}

const everyLabel = (n) => (n === 2 ? 'co 2 miesiące' : n === 3 ? 'co 3 miesiące' : n === 4 ? 'co 4 miesiące' : `co ${n} miesięcy`);
function cycLabel(l) {
  const f = st.d.fixed.find((x) => x.id === l.id);
  return f ? everyLabel(f.intervalMonths) : 'cykliczny';
}

function donutSection(s) {
  const spentCats = s.cats.filter((c) => c.value > 0);
  const C = 2 * Math.PI * 70;
  let cum = 0;
  const segs = spentCats.map((c) => {
    const len = Math.max(c.pct * C - (spentCats.length > 1 ? 3 : 0), 0.01);
    const out = `<circle cx="90" cy="90" r="70" fill="none" style="stroke:var(--c-${catCss(c.key)})" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-cum * C).toFixed(2)}"></circle>`;
    cum += c.pct; return out;
  }).join('');
  const legend = s.cats.map((c) => {
    let lim = '';
    if (c.limit) {
      const w = Math.min(c.value / c.limit, 1) * 100;
      const col = c.limitTone === 'over' ? 'var(--red)' : c.limitTone === 'soon' ? 'var(--amber)' : 'var(--green)';
      lim = `<div class="bar thin"><div style="width:${w.toFixed(1)}%;background:${col}"></div></div><span class="lim">${num(c.value, 0)} z ${num(c.limit, 0)} zł</span>`;
    }
    return `<div class="legend-item"><div class="top"><span class="sw" style="background:var(--c-${catCss(c.key)})"></span><span>${esc(c.key)}</span><b>${c.value > 0 ? pct(c.pct) : '0%'}</b></div>${lim}</div>`;
  }).join('');
  return `<section class="section">
    <div class="section-head"><h2>Wydatki według kategorii</h2></div>
    <div class="card pad">${spentCats.length ? `<div class="donut-wrap">
      <div class="donut"><svg role="img" aria-label="Udział kategorii w wydatkach" width="180" height="180" viewBox="0 0 180 180"><circle cx="90" cy="90" r="70" fill="none" stroke="var(--track)" stroke-width="18"></circle><g transform="rotate(-90 90 90)">${segs}</g></svg>
      <div class="center"><b>${num(s.spent)}</b><span>zł wydano</span></div></div>
      <div class="legend">${legend}</div></div>` : '<div class="empty">Brak wydatków w tym miesiącu.</div>'}</div>
  </section>`;
}

// ================================================================ HISTORY
function historyView() {
  const fixedBy = Object.fromEntries(st.d.fixed.map((f) => [f.id, f]));
  let items = [];
  for (const e of st.d.entries) items.push({ type: 'entry', date: e.date, e });
  for (const p of st.d.payments) items.push({ type: 'pay', date: p.paidAt || `${st.ym}-01`, p, f: fixedBy[p.fixedId] });
  const yearlyBy = Object.fromEntries(st.d.yearly.map((y) => [y.id, y]));
  for (const p of st.d.yearlyPays.filter((x) => x.month === st.ym)) items.push({ type: 'pay', date: p.paidAt || `${st.ym}-01`, p: { ...p, fixedId: 'yr_' + p.yearlyId }, f: { name: 'Odłożone: ' + (yearlyBy[p.yearlyId]?.name || 'koszt roczny'), category: YEARLY_CAT.key } });
  const f = st.histFilter;
  items = items.filter((it) => f === 'all'
    || (f === 'expense' && (it.type === 'pay' || it.e.kind === 'expense'))
    || (f === 'income' && it.type === 'entry' && it.e.kind === 'income')
    || (f === 'exchange' && it.type === 'entry' && it.e.kind === 'exchange'));
  items.sort((a, b) => b.date.localeCompare(a.date));
  const groups = [];
  for (const it of items) {
    if (!groups.length || groups[groups.length - 1].date !== it.date) groups.push({ date: it.date, items: [] });
    groups[groups.length - 1].items.push(it);
  }
  const t = todayIso();
  const yday = isoOf(new Date(Date.now() - 86400000));
  const label = (d) => (d === t ? `Dziś, ${longDate(d)}` : d === yday ? `Wczoraj, ${longDate(d)}` : longDate(d));
  const who = (by) => (by === 'auto' ? 'automatycznie' : by === st.email ? 'Ty' : esc((by || '').split('@')[0]));

  const row = (it) => {
    if (it.type === 'pay') {
      const name = it.f?.name || 'Koszt stały', cat = it.f?.category || 'Inne';
      return `<button class="row button" data-act="pay" data-id="${esc(it.p.fixedId)}">
        <span class="chip-ico" style="color:var(--c-${catCss(cat)})"><i></i></span>
        <span class="grow"><span class="name"><span class="txt">${esc(name)}</span></span><span class="sub">${esc(cat)}${cat === YEARLY_CAT.key ? '' : ' · stała'}</span></span>
        <span class="right"><span class="amt">−${money(it.p.amount)}</span><span class="sub">${who(it.p.by)}</span></span></button>`;
    }
    const e = it.e;
    let sub, amt, color = 'var(--ink)', icoColor;
    if (e.kind === 'income') {
      sub = 'Przychód' + (e.currency !== 'PLN' ? ` · ${money(e.amount, e.currency)}` : '');
      amt = '+' + money(e.pln); color = 'var(--green)'; icoColor = 'var(--green)';
    } else if (e.kind === 'exchange') {
      sub = `${money(e.amount, e.currency)} · kurs ${fmtRate(e.rate)}${e.nbpRate ? ` (NBP ${fmtRate(e.nbpRate)})` : ''}`;
      amt = '+' + money(e.pln); color = 'var(--ink)'; icoColor = 'var(--muted)';
    } else {
      sub = esc(e.category) + (e.currency !== 'PLN' ? ` · ${money(e.amount, e.currency)}` : '');
      amt = '−' + money(e.pln); icoColor = `var(--c-${catCss(e.category)})`;
    }
    const name = e.kind === 'exchange' ? `Wymiana ${e.currency} → PLN` : (e.note || (e.kind === 'income' ? 'Przychód' : e.category));
    return `<button class="row button" data-act="edit-entry" data-id="${esc(e.id)}">
      <span class="chip-ico" style="color:${icoColor}"><i></i></span>
      <span class="grow"><span class="name"><span class="txt">${esc(name)}</span></span><span class="sub">${sub}</span></span>
      <span class="right"><span class="amt" style="color:${color}">${amt}</span><span class="sub">${who(e.by)}</span></span></button>`;
  };

  const chips = [['all', 'Wszystko'], ['expense', 'Wydatki'], ['income', 'Przychody'], ['exchange', 'Wymiany']]
    .map(([k, l]) => `<button class="chip solid" data-act="hist-filter" data-f="${k}" aria-pressed="${f === k}">${l}</button>`).join('');

  return `
    <div class="page-head"><div style="display:flex;flex-direction:column;gap:2px"><span class="eyebrow">Historia</span>${monthSwitch()}</div>
      <button class="btn desk-only" data-act="add">${I.plus}Dodaj</button></div>
    ${compareCard()}
    <div class="chips" role="group" aria-label="Filtr">${chips}</div>
    ${groups.length ? groups.map((g) => `<div class="section"><span class="label muted" style="padding-left:8px">${label(g.date)}</span><div class="card list">${g.items.map(row).join('')}</div></div>`).join('')
      : '<div class="card"><div class="empty">Brak wpisów w tym miesiącu.</div></div>'}`;
}

function compareCard() {
  const now = summary().spent;
  const c = st.cmp;
  const stat = (label, before) => {
    if (before === undefined) return `<div class="stat"><span class="k">${label}</span><span class="v muted">…</span></div>`;
    const x = before === false ? null : change(now, before);
    if (x == null) return `<div class="stat"><span class="k">${label}</span><span class="v muted">brak danych</span></div>`;
    return `<div class="stat"><span class="k">${label}</span><span class="v ${x > 0 ? 'red' : 'green'}">${signedPct(x)}</span><span class="k">${x > 0 ? 'więcej' : 'mniej'} wydane</span></div>`;
  };
  const prev = addMonths(st.ym, -1), ly = addMonths(st.ym, -12);
  return `<div class="card pad" style="display:flex;flex-direction:column;gap:12px"><span class="label" style="padding:0">Porównanie miesięcy</span>
    <div class="stat-grid">${stat('vs ' + monthTitle(prev).toLowerCase(), c?.prev)}${stat('vs ' + monthTitle(ly).toLowerCase(), c?.ly)}</div></div>`;
}

async function loadCompare() {
  const hid = st.hid, ym = st.ym;
  st.cmp = null;
  const spentOf = async (m) => {
    const d = await S.monthData(hid, m);
    if (!d.entries.length && !d.payments.length) return false; // the app wasn't used that month
    return monthSummary({ ym: m, today: todayIso(), entries: d.entries, fixed: st.d.fixed, payments: d.payments, yearly: st.d.yearly, yearlyPays: st.d.yearlyPays }).spent;
  };
  try {
    const [prev, ly] = await Promise.all([spentOf(addMonths(ym, -1)), spentOf(addMonths(ym, -12))]);
    if (st.hid === hid && st.ym === ym) { st.cmp = { prev, ly }; render(); }
  } catch (e) { console.error(e); }
}

// ================================================================ GOALS
function goalsView() {
  const goals = [...st.d.goals].sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const g = goals.map((x) => {
    const p = goalProgress(x, st.ym);
    const tone = { ok: 'green', done: 'green', soon: 'amber', over: 'red', muted: 'muted' }[p.tone];
    return `<button class="card lift pad" data-act="edit-goal" data-id="${esc(x.id)}" style="text-align:left;display:flex;flex-direction:column;gap:14px;width:100%">
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><h2 style="font-size:18px;font-weight:600">${esc(x.name)}</h2><span class="status ${tone}">${esc(p.label)}</span></div>
      <div style="font-size:30px;font-weight:600;letter-spacing:-.02em">${num(x.saved, 0)} zł <span class="muted" style="font-size:15px;font-weight:500">/ ${num(x.target, 0)} zł</span></div>
      <div class="bar"><div style="width:${(p.pct * 100).toFixed(1)}%;background:var(--green)"></div></div>
      <div class="split muted"><span>${num(x.monthly, 0)} zł / mies. · przelew do ${x.dueDay}.</span><span>${x.deadline ? `do ${MONTHS_GEN[+x.deadline.slice(5) - 1]} ${x.deadline.slice(0, 4)}` : 'bez terminu'}</span></div>
    </button>`;
  }).join('');
  const y = [...st.d.yearly].sort((a, b) => a.dueMonth - b.dueMonth).map((x) => {
    const r = yearlyReserve(x, st.ym, st.d.yearlyPays);
    return `<button class="row button" data-act="edit-yearly" data-id="${esc(x.id)}" style="flex-direction:column;align-items:stretch;gap:10px">
      <div style="display:flex;justify-content:space-between;gap:8px"><span class="name"><span class="txt">${esc(x.name)}</span></span><span class="amt">${money(x.annual, 'PLN', 0)} / rok</span></div>
      <div class="bar thin"><div style="width:${(r.pct * 100).toFixed(0)}%;background:var(--c-roczne)"></div></div>
      <div class="split muted" style="font-size:12px"><span>${money(r.monthly, 'PLN', 0)} / mies. · odłożone ${money(r.saved, 'PLN', 0)} z ${money(x.annual, 'PLN', 0)}</span><span>${r.dueNow ? '<b class="amber">płatne w tym miesiącu</b>' : 'płatne w ' + monthNameLoc(x.dueMonth)}</span></div>
    </button>`;
  }).join('');
  return `
    <div class="page-head"><h1 class="title">Cele</h1><button class="btn ghost small" data-act="edit-goal">+ Nowy cel</button></div>
    <div class="grid-2">${g || '<div class="card"><div class="empty">Nie masz jeszcze celów oszczędnościowych.</div></div>'}</div>
    <div class="page-head" style="padding-top:12px"><div style="display:flex;flex-direction:column;gap:4px"><h2 style="font-size:20px;font-weight:600">Koszty roczne</h2><span class="muted" style="font-size:13px">Co miesiąc na liście „Do zapłaty”; nieodłożona kwota przechodzi na kolejny miesiąc</span></div>
      <button class="btn ghost small" data-act="edit-yearly">+ Dodaj</button></div>
    <div class="card list">${y || '<div class="empty">Dodaj np. ubezpieczenie auta, a aplikacja rozłoży je na 12 miesięcy.</div>'}</div>
    ${installmentsSection()}
    ${cyclicSection()}`;
}

function cyclicSection() {
  const items = st.d.fixed.filter((f) => f.kind === 'cyclic').map((f) => ({ f, next: nextCycleMonth(f, st.ym) }))
    .sort((a, b) => a.next.localeCompare(b.next) || a.f.name.localeCompare(b.f.name, 'pl'));
  const rows = items.map(({ f, next }) => `<button class="row button" data-act="edit-cyc" data-id="${esc(f.id)}">
      <span class="grow"><span class="name">${catDot(f.category)}<span class="txt">${esc(f.name)}</span></span>
      <span class="sub">${everyLabel(f.intervalMonths)} · ${next === st.ym ? '<b class="amber">w tym miesiącu</b>' : 'następny: ' + monthTitle(next).toLowerCase()}, do ${f.dueDay}.</span></span>
      <span class="amt">${money(f.expected)}</span></button>`).join('');
  return `<div class="page-head" style="padding-top:12px"><div style="display:flex;flex-direction:column;gap:4px"><h2 style="font-size:20px;font-weight:600">Wydatki cykliczne</h2><span class="muted" style="font-size:13px">Co 2, 3 lub 4 miesiące na liście „Do zapłaty”</span></div>
      <button class="btn ghost small" data-act="edit-cyc">+ Dodaj</button></div>
    <div class="card list">${rows || '<div class="empty">Dodaj np. rachunek za wodę co 3 miesiące. Pojawi się tylko w miesiącach płatności.</div>'}</div>`;
}

function installmentsSection() {
  const items = st.d.fixed.filter((f) => f.kind === 'installment').sort((a, b) => a.endMonth.localeCompare(b.endMonth));
  const rows = items.map((f) => {
    const i = installmentInfo(f, st.ym);
    const paidShare = i.total ? (i.total - i.left) / i.total : 0;
    return `<button class="row button" data-act="edit-inst" data-id="${esc(f.id)}" style="flex-direction:column;align-items:stretch;gap:10px;${i.done ? 'opacity:.55' : ''}">
      <div style="display:flex;justify-content:space-between;gap:8px"><span class="name">${catDot(f.category)}<span class="txt">${esc(f.name)}</span></span><span class="amt">${money(f.expected)} / mies.</span></div>
      <div class="bar thin"><div style="width:${(paidShare * 100).toFixed(0)}%;background:var(--c-${catCss(f.category)})"></div></div>
      <div class="split muted" style="font-size:12px"><span>${i.done ? 'Spłacone' : `Zostało ${i.left} ${i.left === 1 ? 'rata' : i.left < 5 ? 'raty' : 'rat'} · ${money(i.leftAmount, 'PLN', 0)}`}</span><span>ostatnia: ${monthTitle(f.endMonth).toLowerCase()}</span></div>
    </button>`;
  }).join('');
  return `<div class="page-head" style="padding-top:12px"><div style="display:flex;flex-direction:column;gap:4px"><h2 style="font-size:20px;font-weight:600">Zakupy na raty</h2><span class="muted" style="font-size:13px">Na liście „Do zapłaty” co miesiąc aż do ostatniej raty</span></div>
      <button class="btn ghost small" data-act="edit-inst">+ Dodaj</button></div>
    <div class="card list">${rows || '<div class="empty">Dodaj np. telefon na raty. Po ostatniej racie zniknie z budżetu.</div>'}</div>`;
}

// ================================================================ RATES
const RANGES = { '1M': 1, '6M': 6, '1R': 12, '5L': 60 };
async function loadRates() {
  const { code, range } = st.rv;
  const to = todayIso();
  const from = addMonths(to.slice(0, 7), -RANGES[range]) + to.slice(7);
  const fromFetch = addMonths(from.slice(0, 7), -4) + from.slice(7); // extra months for the average and the trend
  st.rv.loading = true; st.rv.error = null; render();
  try {
    const all = await R.series(code, fromFetch, to);
    if (st.rv.code === code && st.rv.range === range) { st.rv.series = { code, from, all }; }
  } catch (e) {
    console.error(e); st.rv.error = 'Nie udało się pobrać kursów NBP. Sprawdź internet i spróbuj ponownie.';
  }
  st.rv.loading = false; render();
}

function ratesView() {
  const { code, range, series, loading, error } = st.rv;
  const seg = ['DKK', 'EUR'].map((c) => `<button data-act="rate-code" data-code="${c}" aria-pressed="${code === c}">${c} → PLN</button>`).join('');
  const ranges = Object.keys(RANGES).map((k) => `<button class="chip solid" data-act="rate-range" data-r="${k}" aria-pressed="${range === k}" style="justify-content:center">${k}</button>`).join('');
  let body = '';
  if (error) body = `<div class="empty">${esc(error)}<br><button class="btn small ghost" data-act="rate-retry" style="margin-top:12px">Spróbuj ponownie</button></div>`;
  else if (!series || series.code !== code || loading) body = '<div class="empty">Pobieranie kursów NBP…</div>';
  else body = chartBlock(series);
  const exchanges = st.d.foreign.filter((e) => e.kind === 'exchange' && e.currency === code).sort((a, b) => b.date.localeCompare(a.date));
  const last = exchanges[0];
  const lastCard = last && last.nbpRate ? `<div class="card pad" style="display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:13px">
      <div style="display:flex;flex-direction:column;gap:4px"><b>Ostatnia wymiana · ${shortDate(last.date)}</b><span class="muted">Twój kurs ${fmtRate(last.rate)} vs NBP ${fmtRate(last.nbpRate)}</span></div>
      <b class="${last.rate >= last.nbpRate ? 'green' : 'amber'}">${signedPct(last.rate / last.nbpRate - 1)}</b></div>` : '';
  return `
    <div class="page-head"><div style="display:flex;flex-direction:column;gap:4px"><span class="eyebrow">Kursy NBP</span><h1 class="title">Kursy walut</h1></div></div>
    <div class="seg" role="group" aria-label="Waluta">${seg}</div>
    <div class="grid-2">
      <div class="card lift pad" style="display:flex;flex-direction:column;gap:16px">${body}
        <div class="chips" role="group" aria-label="Okres" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr))">${ranges}</div></div>
      <div style="display:flex;flex-direction:column;gap:20px">${trendCard()}${lastCard}</div>
    </div>`;
}

function chartBlock(sr) {
  const pts = sr.all.filter((p) => p.date >= sr.from);
  if (pts.length < 2) return '<div class="empty">Za mało danych w tym okresie.</div>';
  const ma = movingAverage(sr.all).filter((p) => p.date >= sr.from);
  const W = 600, H = 220, P = 8;
  const vals = pts.map((p) => p.rate).concat(ma.map((p) => p.rate));
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || hi * 0.01;
  const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date);
  const X = (d) => ((Date.parse(d) - t0) / (t1 - t0 || 1)) * W;
  const Y = (v) => P + (1 - (v - lo) / span) * (H - 2 * P);
  const path = (arr) => arr.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)} ${Y(p.rate).toFixed(1)}`).join(' ');
  const line = path(pts);
  // Exchange dots are HTML on top of the chart so they stay round when the chart stretches.
  const dots = st.d.foreign.filter((e) => e.kind === 'exchange' && e.currency === sr.code && e.date >= pts[0].date)
    .map((e) => `<span class="xdot" title="${shortDate(e.date)}: ${fmtRate(e.rate)}" style="left:${(X(e.date) / W * 100).toFixed(2)}%;top:${((Y(e.rate) + 4) / (H + 8) * 100).toFixed(2)}%"></span>`).join('');
  const last = pts[pts.length - 1];
  const monthAgo = pts.find((p) => p.date >= addMonths(last.date.slice(0, 7), -1) + last.date.slice(7)) || pts[0];
  const ch = last.rate / monthAgo.rate - 1;
  return `<div style="display:flex;flex-direction:column;gap:4px">
      <span class="muted" style="font-size:13px">1 ${sr.code} · ${longDate(last.date)} ${last.date.slice(0, 4)}</span>
      <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><span style="font-size:36px;font-weight:600;letter-spacing:-.02em">${fmtRate(last.rate)} zł</span>
      <span class="status ${ch >= 0 ? 'green' : 'red'}" style="font-size:13px">${signedPct(ch)} w 30 dni</span></div></div>
    <div class="chart" style="position:relative"><svg role="img" aria-label="Wykres kursu ${sr.code} z linią średniej i Twoimi wymianami" viewBox="0 -4 ${W} ${H + 8}" preserveAspectRatio="none" style="height:220px">
      <line x1="0" y1="${H - P}" x2="${W}" y2="${H - P}" stroke="var(--line)"/>
      <path d="${line} L${W} ${H - P} L0 ${H - P} Z" fill="var(--ink)" fill-opacity=".05"/>
      <path d="${line}" fill="none" stroke="var(--ink)" stroke-width="1.75" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
      <path d="${path(ma)}" fill="none" stroke="var(--c-jedzenie)" stroke-width="1.5" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/>
      </svg>${dots}</div>
    <div class="split muted" style="font-size:12px"><span>min ${fmtRate(Math.min(...pts.map((p) => p.rate)))}</span><span>max ${fmtRate(Math.max(...pts.map((p) => p.rate)))}</span></div>
    <div class="legend-line"><span><i style="width:14px;height:2px;background:var(--ink)"></i>Kurs</span><span><i style="width:14px;border-top:2px dashed var(--c-jedzenie)"></i>Średnia 30 dni</span><span><i style="width:8px;height:8px;border-radius:4px;background:var(--green)"></i>Twoje wymiany</span></div>`;
}

function trendCard() {
  const sr = st.rv.series;
  if (!sr || sr.code !== st.rv.code) return '';
  const tr = trend(sr.all, sr.all[sr.all.length - 1]?.date || todayIso());
  return `<div class="card pad" style="display:flex;flex-direction:column;gap:8px">
    <b style="font-size:14px">Trend: ${tr ? tr.label : 'za mało danych'}</b>
    <p class="note">Kierunek z ostatnich 3 miesięcy${tr ? ` (${signedPct(tr.perMonth)} miesięcznie)` : ''}. To nie jest prognoza: kursów nie da się wiarygodnie przewidzieć. Korona duńska jest powiązana z euro, więc DKK i EUR zmieniają się wobec złotego niemal tak samo.</p>
  </div>`;
}

// ================================================================ MORE
function moreView() {
  const h = house();
  const theme = localStorage.getItem('theme') || 'system';
  const members = (h?.members || []).map((m) => `<div class="row">
      <span class="chip-ico" style="color:var(--ink)"><i></i></span>
      <span class="grow"><span class="name"><span class="txt">${m === st.email ? 'Ty' : esc(m.split('@')[0])}</span></span><span class="sub">${esc(m)}</span></span>
      <button class="btn small danger" data-act="remove-member" data-email="${esc(m)}">Usuń</button></div>`).join('');
  const subs = st.d.fixed.filter((f) => f.category === 'Subskrypcje' && f.active !== false);
  const subTotal = subs.reduce((s, f) => s + f.expected, 0);
  const limitsSet = Object.values(h?.limits || {}).filter((v) => v > 0).length;
  const fixedCount = st.d.fixed.filter((f) => !f.goalId && !['installment', 'cyclic'].includes(f.kind)).length;
  const item = (act, label, value) => `<button class="row button" data-act="${act}" style="justify-content:space-between"><span class="name">${label}</span><span class="muted" style="display:flex;align-items:center;gap:6px;font-size:13px">${value}${I.right}</span></button>`;
  const modes = [['light', 'Jasny'], ['dark', 'Ciemny'], ['system', 'Systemowy']]
    .map(([k, l]) => `<button data-act="theme" data-mode="${k}" aria-pressed="${theme === k}">${l}</button>`).join('');
  const switcher = st.households.length > 1 ? `<div class="section"><span class="label muted" style="padding-left:8px">Twoje budżety</span><div class="card list">${st.households.map((x) => `<button class="row button" data-act="switch-house" data-id="${esc(x.id)}" style="justify-content:space-between"><span class="name">${esc(x.name)}</span>${x.id === st.hid ? '<span class="status green">otwarty</span>' : ''}</button>`).join('')}</div></div>` : '';
  return `
    <div class="page-head"><h1 class="title">Więcej</h1></div>
    <div class="grid-2"><div style="display:flex;flex-direction:column;gap:20px">
      <div class="section"><span class="label muted" style="padding-left:8px">Gospodarstwo · ${esc(h?.name || '')}</span>
        <div class="card list">${members}
          <form class="row" data-form="add-member" style="gap:8px"><label class="visually-hidden" for="m-email">Email nowej osoby</label><input class="input" id="m-email" name="email" type="email" placeholder="email nowej osoby" required style="height:44px"><button class="btn small">Dodaj</button></form>
        </div>
        <p class="note" style="padding:0 8px">Każda osoba ma równe prawa. Nowa osoba zakłada konto tym samym emailem i od razu widzi ten budżet.</p></div>
      ${switcher}
      <div class="section"><span class="label muted" style="padding-left:8px">Wygląd</span><div class="seg" role="group" aria-label="Tryb">${modes}</div></div>
    </div><div style="display:flex;flex-direction:column;gap:20px">
      <div class="section"><span class="label muted" style="padding-left:8px">Budżet</span><div class="card list">
        ${item('sources', 'Stałe dochody', st.d.sources.length ? `${st.d.sources.length}` : 'dodaj')}
        ${item('fixed-list', 'Koszty stałe', `${fixedCount} pozycji`)}
        ${item('subs', 'Subskrypcje', `${money(subTotal)} / mies.`)}
        ${item('limits', 'Limity kategorii', limitsSet ? `${limitsSet} ustawione` : 'brak')}
      </div></div>
      <div class="card list">
        <button class="row button" data-act="export" style="justify-content:space-between"><span class="name">Eksportuj dane</span><span class="muted" style="font-size:13px">CSV</span></button>
        <button class="row button" data-act="logout"><span class="name red">Wyloguj</span></button>
      </div>
      <p class="note" style="padding:0 8px">Zalogowano jako ${esc(st.email)}</p>
    </div></div>`;
}

// ================================================================ SHEETS
let sheetSubmit = null;
function openSheet(title, body, onSubmit) {
  sheetSubmit = onSubmit;
  $sheet.innerHTML = `<div class="sheet-backdrop" data-act="sheet-bg"><form class="sheet" data-form="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}" novalidate>
    <div class="grab"></div>
    <div class="sheet-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-act="close" aria-label="Zamknij">${I.close}</button></div>
    ${body}</form></div>`;
  const first = $sheet.querySelector('[autofocus]');
  if (first && matchMedia('(pointer:fine)').matches) first.focus();
}
const closeSheet = () => { $sheet.innerHTML = ''; sheetSubmit = null; };
const sheetForm = () => $sheet.querySelector('form.sheet');
const formVal = (name) => sheetForm()?.elements[name]?.value ?? '';
function sheetError(msg) {
  let el = $sheet.querySelector('.error');
  if (!el) { el = document.createElement('div'); el.className = 'error'; sheetForm().querySelector('.sheet-actions')?.before(el); }
  el.textContent = msg;
}

const catOptions = (sel) => CATEGORIES.map((c) => `<option ${c.key === sel ? 'selected' : ''}>${esc(c.key)}</option>`).join('');
const curSeg = (name, sel, list = CURRENCIES) => `<div class="seg" role="group" aria-label="Waluta">${list.map((c) => `<button type="button" data-act="seg-pick" data-name="${name}" data-v="${c}" aria-pressed="${c === sel}">${c}</button>`).join('')}</div><input type="hidden" name="${name}" value="${sel}">`;
const actions = (label, extra = '') => `<div class="sheet-actions" style="display:flex;flex-direction:column;gap:10px">${extra}<button class="btn block big">${label}</button></div>`;

// ---- add / edit an entry
function entrySheet(mode = 'expense', e = null) {
  const editing = !!e;
  const cur = e?.currency || (mode === 'exchange' ? 'DKK' : 'PLN');
  const modeSeg = editing ? '' : `<div class="seg" role="group" aria-label="Rodzaj">${[['expense', 'Wydatek'], ['income', 'Przychód'], ['exchange', 'Wymiana']].map(([k, l]) => `<button type="button" data-act="entry-mode" data-mode="${k}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div>`;
  const date = e?.date || (st.ym === todayIso().slice(0, 7) ? todayIso() : `${st.ym}-01`);
  let body;
  if (mode === 'exchange') {
    body = `${modeSeg}
      <div class="field"><span class="label">Wymieniam</span>${curSeg('currency', cur, FOREIGN)}</div>
      <div class="row-fields">
        <div class="field"><label for="x-amt">Kwota (${signOf(cur)})</label><input class="input" id="x-amt" name="amount" inputmode="decimal" value="${e ? num(e.amount).replace(/ /g, '') : ''}" autofocus></div>
        <div class="field"><label for="x-pln">Otrzymano (zł)</label><input class="input" id="x-pln" name="pln" inputmode="decimal" value="${e ? num(e.pln).replace(/ /g, '') : ''}"></div>
      </div>
      <div class="field"><label for="x-date">Data</label><input class="input" id="x-date" name="date" type="date" value="${date}"></div>
      <div class="hint" data-hint>Kurs zostanie porównany z kursem NBP z tego dnia.</div>
      ${actions(editing ? 'Zapisz zmiany' : 'Zapisz wymianę', editing ? '<button type="button" class="btn block danger" data-act="delete-entry">Usuń</button>' : '')}`;
  } else {
    const amount = e ? num(e.amount).replace(/ /g, '') : '';
    body = `${modeSeg}
      <div class="amount-wrap"><div class="amount-input"><label class="visually-hidden" for="e-amt">Kwota</label><input id="e-amt" name="amount" inputmode="decimal" placeholder="0,00" value="${amount}" autofocus><span data-sign>${signOf(cur)}</span></div>
        ${curSeg('currency', cur)}<div class="hint" data-hint></div></div>
      ${mode === 'expense' ? `<div class="field"><span class="label">Kategoria</span><div class="chips" role="group" aria-label="Kategoria">${CATEGORIES.map((c) => `<button type="button" class="chip" data-act="seg-pick" data-name="category" data-v="${esc(c.key)}" aria-pressed="${(e?.category || 'Jedzenie') === c.key}">${catDot(c.key)}${esc(c.key)}</button>`).join('')}</div><input type="hidden" name="category" value="${esc(e?.category || 'Jedzenie')}"></div>` : ''}
      <div class="row-fields">
        <div class="field"><label for="e-date">Data</label><input class="input" id="e-date" name="date" type="date" value="${date}"></div>
        <div class="field"><label for="e-note">Opis</label><input class="input" id="e-note" name="note" value="${esc(e?.note || '')}" placeholder="${mode === 'income' ? 'np. premia' : 'np. Biedronka'}"></div>
      </div>
      ${actions(editing ? 'Zapisz zmiany' : mode === 'income' ? 'Zapisz przychód' : 'Zapisz wydatek', editing ? '<button type="button" class="btn block danger" data-act="delete-entry">Usuń</button>' : '')}`;
  }
  const title = editing ? 'Edytuj wpis' : mode === 'income' ? 'Nowy przychód' : mode === 'exchange' ? 'Wymiana waluty' : 'Nowy wydatek';
  openSheet(title, body, async () => {
    const amount = parseAmount(formVal('amount'));
    const currency = formVal('currency');
    const d = formVal('date') || todayIso();
    if (!(amount > 0)) return sheetError('Wpisz poprawną kwotę, np. 86,40.');
    const data = { kind: mode, amount, currency, date: d, month: d.slice(0, 7), by: e?.by || st.email };
    if (mode === 'exchange') {
      const pln = parseAmount(formVal('pln'));
      if (!(pln > 0)) return sheetError('Wpisz, ile złotych otrzymano.');
      Object.assign(data, { pln, rate: Math.round((pln / amount) * 10000) / 10000 });
      try { data.nbpRate = (await R.rateFor(currency, d)).rate; } catch { data.nbpRate = null; }
    } else {
      Object.assign(data, { note: formVal('note').trim() });
      if (mode === 'expense') data.category = formVal('category') || 'Inne';
      if (currency === 'PLN') Object.assign(data, { pln: amount, rate: 1 });
      else {
        try { const r = await R.rateFor(currency, d); Object.assign(data, { rate: r.rate, pln: Math.round(amount * r.rate * 100) / 100 }); }
        catch { return sheetError('Nie udało się pobrać kursu NBP. Sprawdź internet.'); }
      }
    }
    if (editing) await S.updateEntry(st.hid, e.id, data); else await S.addEntry(st.hid, data);
    closeSheet(); toast(editing ? 'Zapisano zmiany' : 'Zapisano');
  });
  sheetForm().dataset.mode = mode;
  if (e) sheetForm().dataset.entry = e.id;
  updateEntryHint();
}

async function updateEntryHint() {
  const f = sheetForm(); if (!f) return;
  const hint = f.querySelector('[data-hint]'); if (!hint) return;
  const cur = formVal('currency'), mode = f.dataset.mode;
  const signEl = f.querySelector('[data-sign]'); if (signEl) signEl.textContent = signOf(cur);
  const amtLabel = f.querySelector('label[for="x-amt"]'); if (amtLabel) amtLabel.textContent = `Kwota (${signOf(cur)})`;
  const amount = parseAmount(formVal('amount')), d = formVal('date') || todayIso();
  if (mode === 'exchange') {
    const pln = parseAmount(formVal('pln'));
    if (!(amount > 0 && pln > 0)) { hint.textContent = 'Kurs zostanie porównany z kursem NBP z tego dnia.'; return; }
    const mine = pln / amount;
    try { const r = await R.rateFor(cur, d); hint.textContent = `Twój kurs ${fmtRate(mine)} · NBP ${fmtRate(r.rate)} (${signedPct(mine / r.rate - 1)})`; }
    catch { hint.textContent = `Twój kurs ${fmtRate(mine)}`; }
    return;
  }
  if (cur === 'PLN') { hint.textContent = ''; return; }
  try {
    const r = await R.rateFor(cur, d);
    hint.textContent = amount > 0 ? `≈ ${money(amount * r.rate)} po kursie NBP z ${shortDate(r.date)} (${fmtRate(r.rate)})` : `Kurs NBP z ${shortDate(r.date)}: ${fmtRate(r.rate)}`;
  } catch { hint.textContent = 'Brak kursu NBP (sprawdź internet).'; }
}

// ---- tick off a fixed payment
function paySheet(id) {
  const line = summary().lines.find((l) => l.id === id);
  if (!line) return;
  if (line.tone === 'rolled') { toast('Ta kwota przeszła na następny miesiąc'); return; }
  const yr = line.kind === 'yearly';
  if (line.paid) {
    openSheet(yr ? 'Cofnąć odłożenie?' : 'Cofnąć zapłatę?', `<p class="note">${esc(line.name)}: ${money(line.amount)} ${yr ? 'odłożone' : 'zapłacone'} ${shortDate(line.paidAt || line.due)}. Po cofnięciu pozycja wróci na listę „Do zapłaty”.</p>${actions(yr ? 'Cofnij odłożenie' : 'Cofnij zapłatę')}`, async () => {
      await S.unmarkPaid(st.hid, st.ym, line); closeSheet(); toast('Cofnięto');
    });
    return;
  }
  openSheet(line.name, `
    <div class="amount-wrap"><span class="label">${yr ? 'Odłożona kwota' : 'Zapłacona kwota'}</span><div class="amount-input"><label class="visually-hidden" for="p-amt">Kwota</label><input id="p-amt" name="amount" inputmode="decimal" value="${num(line.expected).replace(/ /g, '')}" autofocus><span>zł</span></div>
    <div class="hint">${yr ? `Do odłożenia ${money(line.expected)}${line.rolledIn > 0 ? `, w tym ${money(line.rolledIn)} z poprzednich miesięcy` : ''}. Jeśli odłożysz mniej, reszta przejdzie na następny miesiąc.` : `Oczekiwano ${money(line.expected)} · termin ${shortDate(line.due)}`}</div></div>
    ${actions(yr ? 'Odłożone' : 'Zapłacone')}`, async () => {
    const amount = parseAmount(formVal('amount'));
    if (!(amount >= 0) || Number.isNaN(amount)) return sheetError('Wpisz poprawną kwotę.');
    await S.markPaid(st.hid, st.ym, line, amount, st.email); closeSheet(); toast(yr ? 'Odłożone' : 'Zapłacone');
  });
}

// ---- fixed costs
function fixedListSheet() {
  const items = st.d.fixed.filter((f) => !f.goalId && !['installment', 'cyclic'].includes(f.kind)).sort((a, b) => a.dueDay - b.dueDay);
  openSheet('Koszty stałe', `<div class="card list">${items.map((f) => `<button type="button" class="row button" data-act="edit-fixed" data-id="${esc(f.id)}">
      <span class="grow"><span class="name">${catDot(f.category)}<span class="txt">${esc(f.name)}</span></span><span class="sub">${esc(f.category)} · do ${f.dueDay}. dnia miesiąca</span></span>
      <span class="amt">${money(f.expected)}</span></button>`).join('') || '<div class="empty">Brak kosztów stałych.</div>'}</div>
    <p class="note">Każdy koszt wraca co miesiąc na listę „Do zapłaty” z oczekiwaną kwotą i terminem. Prawdziwą kwotę potwierdzasz przy odhaczaniu.</p>
    <button type="button" class="btn block big" data-act="edit-fixed">+ Dodaj koszt stały</button>`, null);
}
function fixedSheet(id) {
  const f = st.d.fixed.find((x) => x.id === id) || null;
  openSheet(f ? 'Edytuj koszt stały' : 'Nowy koszt stały', `
    <div class="field"><label for="f-name">Nazwa</label><input class="input" id="f-name" name="name" value="${esc(f?.name || '')}" placeholder="np. Czynsz" autofocus></div>
    <div class="field"><label for="f-cat">Kategoria</label><select class="input" id="f-cat" name="category">${catOptions(f?.category || 'Rachunki')}</select></div>
    <div class="row-fields">
      <div class="field"><label for="f-exp">Oczekiwana kwota (zł)</label><input class="input" id="f-exp" name="expected" inputmode="decimal" value="${f ? num(f.expected).replace(/ /g, '') : ''}"></div>
      <div class="field"><label for="f-day">Termin (dzień miesiąca)</label><input class="input" id="f-day" name="dueDay" type="number" min="1" max="31" value="${f?.dueDay || 10}"></div>
    </div>
    ${actions(f ? 'Zapisz' : 'Dodaj', f ? '<button type="button" class="btn block danger" data-act="delete-fixed" data-id="' + esc(f.id) + '">Usuń</button>' : '')}`, async () => {
    const name = formVal('name').trim(), expected = parseAmount(formVal('expected')), dueDay = parseInt(formVal('dueDay'), 10);
    if (!name) return sheetError('Wpisz nazwę.');
    if (!(expected >= 0) || Number.isNaN(expected)) return sheetError('Wpisz poprawną kwotę.');
    if (!(dueDay >= 1 && dueDay <= 31)) return sheetError('Termin to dzień od 1 do 31.');
    await S.saveItem(st.hid, 'fixed', f?.id, { name, category: formVal('category'), expected, dueDay, active: true });
    toast('Zapisano'); fixedListSheet();
  });
}

// ---- income sources
function sourcesSheet() {
  openSheet('Stałe dochody', `<div class="card list">${st.d.sources.map((s) => `<button type="button" class="row button" data-act="edit-source" data-id="${esc(s.id)}">
      <span class="grow"><span class="name"><span class="txt">${esc(s.name)}</span></span><span class="sub">${s.payDay}. dnia miesiąca · ${{ earlier: 'w weekend wcześniej', later: 'w weekend później', none: 'także w weekend' }[s.weekend || 'earlier']}</span></span>
      <span class="amt green">${money(s.amount, s.currency)}</span></button>`).join('') || '<div class="empty">Brak stałych dochodów.</div>'}</div>
    <p class="note">Do dnia wypłaty dochód liczy się jako oczekiwany (po ostatnim kursie NBP). W dniu wypłaty dodaje się sam, przeliczony po kursie z tego dnia. Pieniądze w DKK lub EUR trafiają do puli do wymiany.</p>
    <button type="button" class="btn block big" data-act="edit-source">+ Dodaj dochód</button>`, null);
}
function sourceSheet(id) {
  const s = st.d.sources.find((x) => x.id === id) || null;
  openSheet(s ? 'Edytuj dochód' : 'Nowy dochód', `
    <div class="field"><label for="s-name">Nazwa</label><input class="input" id="s-name" name="name" value="${esc(s?.name || 'Wypłata')}" autofocus></div>
    <div class="field"><span class="label">Waluta</span>${curSeg('currency', s?.currency || 'DKK')}</div>
    <div class="row-fields">
      <div class="field"><label for="s-amt">Kwota</label><input class="input" id="s-amt" name="amount" inputmode="decimal" value="${s ? num(s.amount).replace(/ /g, '') : ''}"></div>
      <div class="field"><label for="s-day">Dzień wypłaty</label><input class="input" id="s-day" name="payDay" type="number" min="1" max="31" value="${s?.payDay || 1}"></div>
    </div>
    <div class="field"><span class="label">Gdy dzień wypłaty wypada w weekend</span><div class="seg" role="group" aria-label="Weekend">${[['earlier', 'Wcześniej'], ['later', 'Później'], ['none', 'Bez zmian']].map(([k, l]) => `<button type="button" data-act="seg-pick" data-name="weekend" data-v="${k}" aria-pressed="${(s?.weekend || 'earlier') === k}">${l}</button>`).join('')}</div><input type="hidden" name="weekend" value="${s?.weekend || 'earlier'}">
      <span class="note" style="padding-left:4px">Wcześniej = w piątek przed, później = w poniedziałek po. Święta nie są uwzględniane.</span></div>
    ${actions(s ? 'Zapisz' : 'Dodaj', s ? '<button type="button" class="btn block danger" data-act="delete-source" data-id="' + esc(s.id) + '">Usuń</button>' : '')}`, async () => {
    const name = formVal('name').trim(), amount = parseAmount(formVal('amount')), payDay = parseInt(formVal('payDay'), 10);
    if (!name) return sheetError('Wpisz nazwę.');
    if (!(amount > 0)) return sheetError('Wpisz poprawną kwotę.');
    if (!(payDay >= 1 && payDay <= 31)) return sheetError('Dzień wypłaty to liczba od 1 do 31.');
    await S.saveItem(st.hid, 'sources', s?.id, { name, amount, currency: formVal('currency'), payDay, weekend: formVal('weekend') || 'earlier' });
    toast('Zapisano'); sourcesSheet(); runAutoIncome();
  });
}

// ---- subscriptions (a filtered view of fixed costs)
function subsSheet() {
  const subs = st.d.fixed.filter((f) => f.category === 'Subskrypcje' && f.active !== false).sort((a, b) => b.expected - a.expected);
  const total = subs.reduce((s, f) => s + f.expected, 0);
  openSheet('Subskrypcje', `<div class="card pad" style="display:flex;justify-content:space-between;align-items:baseline"><span class="muted">Razem miesięcznie</span><b style="font-size:22px">${money(total)}</b></div>
    <div class="card list">${subs.map((f) => `<button type="button" class="row button" data-act="edit-fixed" data-id="${esc(f.id)}"><span class="grow"><span class="name"><span class="txt">${esc(f.name)}</span></span><span class="sub">do ${f.dueDay}. dnia miesiąca · ${money(f.expected * 12, 'PLN', 0)} rocznie</span></span><span class="amt">${money(f.expected)}</span></button>`).join('') || '<div class="empty">Dodaj koszt stały w kategorii Subskrypcje, a pojawi się tutaj.</div>'}</div>`, null);
}

// ---- category limits
function limitsSheet() {
  const lim = house()?.limits || {};
  openSheet('Limity kategorii', `<p class="note">Ustaw limit tylko tam, gdzie chcesz. Pozostaw puste, aby kategoria była bez limitu.</p>
    <div class="card list">${CATEGORIES.map((c) => `<div class="row"><span class="grow"><label class="name" for="l-${c.css}">${catDot(c.key)}<span class="txt">${esc(c.key)}</span></label></span>
      <input class="input" id="l-${c.css}" name="lim_${c.css}" inputmode="decimal" placeholder="brak" value="${lim[c.key] > 0 ? num(lim[c.key], 0).replace(/ /g, '') : ''}" style="width:120px;height:42px;text-align:right"></div>`).join('')}</div>
    ${actions('Zapisz limity')}`, async () => {
    const tasks = [];
    for (const c of CATEGORIES) {
      const raw = formVal('lim_' + c.css).trim();
      const v = raw ? parseAmount(raw) : 0;
      if (raw && Number.isNaN(v)) return sheetError(`Niepoprawny limit: ${c.key}`);
      if ((lim[c.key] || 0) !== v) tasks.push(S.setLimit(st.hid, c.key, v));
    }
    await Promise.all(tasks); closeSheet(); toast('Zapisano limity');
  });
}

// ---- goals
function goalSheet(id) {
  const g = st.d.goals.find((x) => x.id === id) || null;
  const months = [];
  for (let i = 1; i <= 60; i++) months.push(addMonths(st.ym, i));
  openSheet(g ? 'Edytuj cel' : 'Nowy cel', `
    <div class="field"><label for="g-name">Nazwa</label><input class="input" id="g-name" name="name" value="${esc(g?.name || '')}" placeholder="np. Wakacje" autofocus></div>
    <div class="row-fields">
      <div class="field"><label for="g-target">Cel (zł)</label><input class="input" id="g-target" name="target" inputmode="decimal" value="${g ? num(g.target, 0).replace(/ /g, '') : ''}"></div>
      <div class="field"><label for="g-saved">Już odłożone (zł)</label><input class="input" id="g-saved" name="saved" inputmode="decimal" value="${g ? num(g.saved).replace(/ /g, '') : '0'}"></div>
      <div class="field"><label for="g-monthly">Przelew miesięczny (zł)</label><input class="input" id="g-monthly" name="monthly" inputmode="decimal" value="${g ? num(g.monthly, 0).replace(/ /g, '') : ''}"></div>
      <div class="field"><label for="g-day">Termin przelewu (dzień)</label><input class="input" id="g-day" name="dueDay" type="number" min="1" max="31" value="${g?.dueDay || 10}"></div>
    </div>
    <div class="field"><label for="g-deadline">Do kiedy</label><select class="input" id="g-deadline" name="deadline"><option value="">bez terminu</option>${months.map((m) => `<option value="${m}" ${g?.deadline === m ? 'selected' : ''}>${monthTitle(m)}</option>`).join('')}</select></div>
    <p class="note">Przelew na cel pojawi się co miesiąc na liście „Do zapłaty”. Odhaczenie go dodaje kwotę do celu.</p>
    ${actions(g ? 'Zapisz' : 'Dodaj cel', g ? '<button type="button" class="btn block danger" data-act="delete-goal" data-id="' + esc(g.id) + '">Usuń cel</button>' : '')}`, async () => {
    const name = formVal('name').trim(), target = parseAmount(formVal('target')), saved = parseAmount(formVal('saved') || '0');
    const monthly = parseAmount(formVal('monthly') || '0'), dueDay = parseInt(formVal('dueDay'), 10);
    if (!name) return sheetError('Wpisz nazwę celu.');
    if (!(target > 0)) return sheetError('Wpisz kwotę celu.');
    if (Number.isNaN(saved) || Number.isNaN(monthly)) return sheetError('Sprawdź kwoty.');
    if (!(dueDay >= 1 && dueDay <= 31)) return sheetError('Termin to dzień od 1 do 31.');
    await S.saveGoal(st.hid, g?.id, { name, target, saved, monthly, dueDay, deadline: formVal('deadline') || null });
    closeSheet(); toast('Zapisano cel');
  });
}

// ---- yearly costs
function yearlySheet(id) {
  const y = st.d.yearly.find((x) => x.id === id) || null;
  openSheet(y ? 'Edytuj koszt roczny' : 'Nowy koszt roczny', `
    <div class="field"><label for="y-name">Nazwa</label><input class="input" id="y-name" name="name" value="${esc(y?.name || '')}" placeholder="np. Ubezpieczenie auta" autofocus></div>
    <div class="row-fields">
      <div class="field"><label for="y-amt">Kwota roczna (zł)</label><input class="input" id="y-amt" name="annual" inputmode="decimal" value="${y ? num(y.annual, 0).replace(/ /g, '') : ''}"></div>
      <div class="field"><label for="y-month">Płatne w</label><select class="input" id="y-month" name="dueMonth">${MONTHS.map((m, i) => `<option value="${i + 1}" ${(y?.dueMonth || 3) === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
    </div>
    <p class="note">Co miesiąc 1/12 tej kwoty pojawia się na liście „Do zapłaty” do odłożenia. Jeśli jej nie odhaczysz, przechodzi na następny miesiąc i się sumuje.</p>
    ${actions(y ? 'Zapisz' : 'Dodaj', y ? '<button type="button" class="btn block danger" data-act="delete-yearly" data-id="' + esc(y.id) + '">Usuń</button>' : '')}`, async () => {
    const name = formVal('name').trim(), annual = parseAmount(formVal('annual'));
    if (!name) return sheetError('Wpisz nazwę.');
    if (!(annual > 0)) return sheetError('Wpisz kwotę roczną.');
    const data = { name, annual, dueMonth: parseInt(formVal('dueMonth'), 10) };
    if (!y) data.startMonth = todayIso().slice(0, 7); // set-asides (and rollover) count from the month it was added
    await S.saveItem(st.hid, 'yearly', y?.id, data);
    closeSheet(); toast('Zapisano');
  });
}

// ---- installment purchases
function installmentSheet(id) {
  const f = st.d.fixed.find((x) => x.id === id) || null;
  const nowYm = todayIso().slice(0, 7);
  const startOpts = [], endOpts = [];
  for (let i = -36; i <= 12; i++) startOpts.push(addMonths(nowYm, i));
  for (let i = 0; i <= 96; i++) endOpts.push(addMonths(nowYm, i));
  const start = f?.startMonth || nowYm, end = f?.endMonth || addMonths(nowYm, 11);
  if (!endOpts.includes(end)) endOpts.unshift(end);
  const opt = (list, sel) => list.map((m) => `<option value="${m}" ${m === sel ? 'selected' : ''}>${monthTitle(m)}</option>`).join('');
  openSheet(f ? 'Edytuj zakup na raty' : 'Nowy zakup na raty', `
    <div class="field"><label for="i-name">Nazwa</label><input class="input" id="i-name" name="name" value="${esc(f?.name || '')}" placeholder="np. Telefon" autofocus></div>
    <div class="field"><label for="i-cat">Kategoria</label><select class="input" id="i-cat" name="category">${catOptions(f?.category || 'Inne')}</select></div>
    <div class="row-fields">
      <div class="field"><label for="i-amt">Rata (zł / mies.)</label><input class="input" id="i-amt" name="expected" inputmode="decimal" value="${f ? num(f.expected).replace(/\u00a0/g, '') : ''}"></div>
      <div class="field"><label for="i-day">Termin (dzień)</label><input class="input" id="i-day" name="dueDay" type="number" min="1" max="31" value="${f?.dueDay || 15}"></div>
      <div class="field"><label for="i-start">Pierwsza rata</label><select class="input" id="i-start" name="startMonth">${opt(startOpts, start)}</select></div>
      <div class="field"><label for="i-end">Ostatnia rata</label><select class="input" id="i-end" name="endMonth">${opt(endOpts, end)}</select></div>
    </div>
    <p class="note">Rata pojawia się co miesiąc na liście „Do zapłaty”. Po ostatniej racie znika z budżetu, a historia płatności zostaje.</p>
    ${actions(f ? 'Zapisz' : 'Dodaj', f ? '<button type="button" class="btn block danger" data-act="delete-inst" data-id="' + esc(f.id) + '">Usuń</button>' : '')}`, async () => {
    const name = formVal('name').trim(), expected = parseAmount(formVal('expected')), dueDay = parseInt(formVal('dueDay'), 10);
    const startMonth = formVal('startMonth'), endMonth = formVal('endMonth');
    if (!name) return sheetError('Wpisz nazwę.');
    if (!(expected > 0)) return sheetError('Wpisz kwotę raty.');
    if (!(dueDay >= 1 && dueDay <= 31)) return sheetError('Termin to dzień od 1 do 31.');
    if (endMonth < startMonth) return sheetError('Ostatnia rata nie może być przed pierwszą.');
    await S.saveItem(st.hid, 'fixed', f?.id, { name, category: formVal('category'), expected, dueDay, startMonth, endMonth, kind: 'installment', active: true });
    closeSheet(); toast('Zapisano');
  });
}

// ---- expenses every 2/3/4 months
function cyclicSheet(id) {
  const f = st.d.fixed.find((x) => x.id === id) || null;
  const nowYm = todayIso().slice(0, 7);
  const opts = [];
  for (let i = -12; i <= 12; i++) opts.push(addMonths(nowYm, i));
  const start = f?.startMonth || nowYm;
  if (!opts.includes(start)) opts.unshift(start);
  const every = f?.intervalMonths || 3;
  openSheet(f ? 'Edytuj wydatek cykliczny' : 'Nowy wydatek cykliczny', `
    <div class="field"><label for="c-name">Nazwa</label><input class="input" id="c-name" name="name" value="${esc(f?.name || '')}" placeholder="np. Woda" autofocus></div>
    <div class="field"><span class="label">Jak często</span><div class="seg" role="group" aria-label="Jak często">${[2, 3, 4].map((n) => `<button type="button" data-act="seg-pick" data-name="intervalMonths" data-v="${n}" aria-pressed="${every === n}">co ${n} mies.</button>`).join('')}</div><input type="hidden" name="intervalMonths" value="${every}"></div>
    <div class="field"><label for="c-cat">Kategoria</label><select class="input" id="c-cat" name="category">${catOptions(f?.category || 'Rachunki')}</select></div>
    <div class="row-fields">
      <div class="field"><label for="c-amt">Oczekiwana kwota (zł)</label><input class="input" id="c-amt" name="expected" inputmode="decimal" value="${f ? num(f.expected).replace(/\u00a0/g, '') : ''}"></div>
      <div class="field"><label for="c-day">Termin (dzień)</label><input class="input" id="c-day" name="dueDay" type="number" min="1" max="31" value="${f?.dueDay || 20}"></div>
    </div>
    <div class="field"><label for="c-start">Najbliższa (lub ostatnia) płatność</label><select class="input" id="c-start" name="startMonth">${opts.map((m) => `<option value="${m}" ${m === start ? 'selected' : ''}>${monthTitle(m)}</option>`).join('')}</select></div>
    <p class="note">Od tego miesiąca wydatek wraca co wybraną liczbę miesięcy. W pozostałych miesiącach nie ma go w budżecie.</p>
    ${actions(f ? 'Zapisz' : 'Dodaj', f ? '<button type="button" class="btn block danger" data-act="delete-cyc" data-id="' + esc(f.id) + '">Usuń</button>' : '')}`, async () => {
    const name = formVal('name').trim(), expected = parseAmount(formVal('expected')), dueDay = parseInt(formVal('dueDay'), 10);
    if (!name) return sheetError('Wpisz nazwę.');
    if (!(expected >= 0) || Number.isNaN(expected)) return sheetError('Wpisz poprawną kwotę.');
    if (!(dueDay >= 1 && dueDay <= 31)) return sheetError('Termin to dzień od 1 do 31.');
    await S.saveItem(st.hid, 'fixed', f?.id, { name, category: formVal('category'), expected, dueDay, startMonth: formVal('startMonth'), intervalMonths: parseInt(formVal('intervalMonths'), 10), kind: 'cyclic', active: true });
    closeSheet(); toast('Zapisano');
  });
}

function confirmSheet(title, text, label, fn) {
  openSheet(title, `<p class="note" style="font-size:15px">${text}</p>${actions(label)}`, async () => { await fn(); closeSheet(); });
  sheetForm().querySelector('.sheet-actions .btn').style.background = 'var(--red)';
}

// ---- export
async function exportCsv() {
  toast('Przygotowuję plik…');
  const { entries, payments, yearlyPays } = await S.allData(st.hid);
  const yearlyBy = Object.fromEntries(st.d.yearly.map((y) => [y.id, y]));
  const fixedBy = Object.fromEntries(st.d.fixed.map((f) => [f.id, f]));
  const kindPl = { expense: 'Wydatek', income: 'Przychód', exchange: 'Wymiana' };
  const rows = [['Data', 'Rodzaj', 'Kategoria', 'Opis', 'Kwota', 'Waluta', 'Kwota PLN', 'Kurs', 'Kurs NBP', 'Dodał(a)']];
  for (const e of entries) rows.push([e.date, kindPl[e.kind] || e.kind, e.category || '', e.note || '', e.amount, e.currency, e.pln, e.rate ?? '', e.nbpRate ?? '', e.by || '']);
  for (const p of payments) { const f = fixedBy[p.fixedId]; rows.push([p.paidAt || p.month + '-01', 'Koszt stały', f?.category || '', f?.name || '', p.amount, 'PLN', p.amount, 1, '', p.by || '']); }
  for (const p of yearlyPays) rows.push([p.paidAt || p.month + '-01', 'Koszt roczny (odłożone)', YEARLY_CAT.key, yearlyBy[p.yearlyId]?.name || '', p.amount, 'PLN', p.amount, 1, '', p.by || '']);
  rows.splice(1, rows.length - 1, ...rows.slice(1).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const name = `budzet-${todayIso()}.csv`;
  const file = new File([blob], name, { type: 'text/csv' });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ files: [file], title: name }); return; } catch { /* fall back to download */ }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ================================================================ AUTO INCOME
/** On or after payday, add this month's pay once, converted at that day's NBP rate. */
async function runAutoIncome() {
  const ym = todayIso().slice(0, 7);
  if (st.ym !== ym || !st.loaded.has('entries') || !st.loaded.has('sources')) return;
  for (const s of st.d.sources) {
    const id = `inc_${ym}_${s.id}`;
    const day = payDate(s, ym);
    if (day > todayIso() || autoIncomeDone.has(id) || st.d.entries.some((e) => e.id === id)) continue;
    autoIncomeDone.add(id);
    try {
      const r = await R.rateFor(s.currency, day);
      await S.setEntry(st.hid, id, { kind: 'income', amount: s.amount, currency: s.currency, pln: Math.round(s.amount * r.rate * 100) / 100, rate: r.rate, date: day, month: ym, note: s.name, sourceId: s.id, by: 'auto' });
    } catch (e) { console.error(e); autoIncomeDone.delete(id); }
  }
}

async function loadPotRates() {
  for (const c of FOREIGN) {
    try { st.potRates[c] = (await R.rateFor(c, todayIso())).rate; } catch { /* offline */ }
  }
  render();
}

// ================================================================ RENDER
function render() {
  if (!st.authReady) return;
  let html;
  if (!st.user) html = authView();
  else if (!st.verified) html = verifyView();
  else if (st.households === null) html = '<div class="splash"><img src="icons/icon-192.png" alt="" width="72" height="72"></div>';
  else if (!house()) html = noHouseView();
  else {
    const view = { start: startView, history: historyView, goals: goalsView, rates: ratesView, more: moreView }[st.tab] || startView;
    html = shell(view());
  }
  const y = window.scrollY;
  $app.innerHTML = html;
  window.scrollTo(0, y);
}

// ================================================================ DATA WIRING
function openHousehold(hid) {
  if (unsubHouse) unsubHouse();
  st.hid = hid; localStorage.setItem('hid', hid);
  st.d = { entries: [], payments: [], foreign: [], fixed: [], goals: [], yearly: [], sources: [], yearlyPays: [] };
  st.loaded = new Set();
  unsubHouse = S.watchHousehold(hid, st.ym, (k, v) => {
    st.d[k] = v; st.loaded.add(k);
    if (k === 'entries' || k === 'sources') runAutoIncome();
    render();
  }, fail);
  if (st.tab === 'history') loadCompare();
}

function changeMonth(step) {
  st.ym = addMonths(st.ym, step);
  st.cmp = null;
  openHousehold(st.hid);
  render();
}

S.onUser((u) => {
  st.authReady = true;
  st.user = u; st.email = S.emailOf(u); st.verified = !!u?.emailVerified;
  if (unsubHouses) { unsubHouses(); unsubHouses = null; }
  if (unsubHouse) { unsubHouse(); unsubHouse = null; }
  st.households = null; st.hid = null;
  if (u && st.verified) {
    unsubHouses = S.watchHouseholds(st.email, (hs) => {
      st.households = hs;
      const saved = localStorage.getItem('hid');
      const pick = hs.find((h) => h.id === st.hid) || hs.find((h) => h.id === saved) || hs[0];
      if (pick && pick.id !== st.hid) { openHousehold(pick.id); loadPotRates(); }
      if (!pick) st.hid = null;
      render();
    }, (e) => { fail(e); st.households = []; render(); });
  }
  render();
});

// ================================================================ EVENTS
const act = {
  'auth-mode': () => { st.authMode = st.authMode === 'login' ? 'register' : 'login'; st.authError = ''; render(); },
  'reset-pw': async () => {
    const email = document.getElementById('a-email')?.value;
    if (!email) { st.authError = 'Wpisz email, a potem kliknij „Nie pamiętasz hasła?”.'; render(); return; }
    try { await S.resetPassword(email); toast('Wysłaliśmy link do zmiany hasła'); } catch (e) { st.authError = S.authError(e); render(); }
  },
  verified: async () => {
    // Reload so every listener starts with the refreshed, verified login.
    try { if (await S.refreshVerified()) location.reload(); else toast('Email nie jest jeszcze potwierdzony'); } catch (e) { fail(e); }
  },
  resend: async () => { try { await S.resendVerification(); toast('Wysłano ponownie'); } catch (e) { fail(e); } },
  logout: async () => { await S.logout(); localStorage.removeItem('hid'); },
  tab: (el) => {
    st.tab = el.dataset.tab; render(); window.scrollTo(0, 0);
    if (st.tab === 'history' && !st.cmp) loadCompare();
    if (st.tab === 'rates' && (!st.rv.series || st.rv.series.code !== st.rv.code)) loadRates();
  },
  month: (el) => changeMonth(parseInt(el.dataset.step, 10)),
  add: () => entrySheet('expense'),
  'entry-mode': (el) => entrySheet(el.dataset.mode),
  'edit-entry': (el) => { const e = st.d.entries.find((x) => x.id === el.dataset.id); if (e) entrySheet(e.kind, e); },
  'delete-entry': () => {
    const id = sheetForm()?.dataset.entry;
    confirmSheet('Usunąć wpis?', 'Tego nie da się cofnąć.', 'Usuń', async () => { await S.deleteEntry(st.hid, id); toast('Usunięto'); });
  },
  pay: (el) => paySheet(el.dataset.id),
  'seg-pick': (el) => {
    const name = el.dataset.name, f = sheetForm(); if (!f) return;
    f.elements[name].value = el.dataset.v;
    el.parentElement.querySelectorAll('[data-act="seg-pick"]').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    if (name === 'currency') updateEntryHint();
  },
  'hist-filter': (el) => { st.histFilter = el.dataset.f; render(); },
  'edit-goal': (el) => goalSheet(el.dataset.id),
  'delete-goal': (el) => confirmSheet('Usunąć cel?', 'Cel i jego comiesięczny przelew znikną z listy.', 'Usuń cel', async () => { await S.deleteGoal(st.hid, el.dataset.id); toast('Usunięto'); }),
  'edit-yearly': (el) => yearlySheet(el.dataset.id),
  'delete-yearly': (el) => confirmSheet('Usunąć koszt roczny?', 'Przestanie być odkładany co miesiąc.', 'Usuń', async () => { await S.deleteItem(st.hid, 'yearly', el.dataset.id); toast('Usunięto'); }),
  'rate-code': (el) => { st.rv.code = el.dataset.code; loadRates(); },
  'rate-range': (el) => { st.rv.range = el.dataset.r; loadRates(); },
  'rate-retry': () => loadRates(),
  theme: (el) => { localStorage.setItem('theme', el.dataset.mode); applyTheme(); render(); },
  'remove-member': (el) => {
    const email = el.dataset.email, self = email === st.email;
    confirmSheet(self ? 'Opuścić ten budżet?' : 'Usunąć osobę?', self ? 'Stracisz dostęp do tego budżetu. Inni członkowie nadal go widzą.' : `${esc(email)} straci dostęp do tego budżetu.`, self ? 'Opuść budżet' : 'Usuń', async () => {
      if ((house()?.members || []).length <= 1) { toast('Nie można usunąć ostatniej osoby'); return; }
      await S.removeMember(st.hid, email); toast('Zapisano');
    });
  },
  'switch-house': (el) => { openHousehold(el.dataset.id); render(); },
  sources: () => sourcesSheet(),
  'edit-source': (el) => sourceSheet(el.dataset.id),
  'delete-source': (el) => confirmSheet('Usunąć dochód?', 'Przyszłe wypłaty nie będą dodawane automatycznie. Dotychczasowe wpisy zostają.', 'Usuń', async () => { await S.deleteItem(st.hid, 'sources', el.dataset.id); toast('Usunięto'); }),
  'fixed-list': () => fixedListSheet(),
  'edit-inst': (el) => installmentSheet(el.dataset.id),
  'edit-cyc': (el) => cyclicSheet(el.dataset.id),
  'delete-cyc': (el) => confirmSheet('Usunąć wydatek cykliczny?', 'Przestanie pojawiać się na liście „Do zapłaty”. Zapisane płatności zostają w historii.', 'Usuń', async () => { await S.deleteItem(st.hid, 'fixed', el.dataset.id); toast('Usunięto'); }),
  'delete-inst': (el) => confirmSheet('Usunąć zakup na raty?', 'Zniknie z listy „Do zapłaty”. Zapisane płatności zostają w historii.', 'Usuń', async () => { await S.deleteItem(st.hid, 'fixed', el.dataset.id); toast('Usunięto'); }),
  'edit-fixed': (el) => fixedSheet(el.dataset.id),
  'delete-fixed': (el) => confirmSheet('Usunąć koszt stały?', 'Zniknie z listy „Do zapłaty” od teraz. Zapisane płatności zostają w historii.', 'Usuń', async () => { await S.deleteItem(st.hid, 'fixed', el.dataset.id); toast('Usunięto'); }),
  subs: () => subsSheet(),
  limits: () => limitsSheet(),
  export: () => exportCsv().catch(fail),
  close: () => closeSheet(),
  'sheet-bg': (el, ev) => { if (ev.target === el) closeSheet(); }
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const fn = act[el.dataset.act];
  if (!fn) return;
  if (el.dataset.act !== 'sheet-bg') ev.preventDefault();
  Promise.resolve(fn(el, ev)).catch(fail);
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target;
  ev.preventDefault();
  const kind = form.dataset.form;
  try {
    if (kind === 'auth') {
      const email = form.elements.email.value, pw = form.elements.pw.value;
      st.authEmail = email; st.authPw = pw; // keep what was typed across re-renders
      if (!email || !pw) { st.authError = 'Wpisz email i hasło.'; render(); return; }
      st.busy = true; st.authError = ''; render();
      try { if (st.authMode === 'register') await S.register(email, pw); else await S.login(email, pw); st.authPw = ''; }
      catch (e) { st.authError = S.authError(e); }
      st.busy = false; render();
    } else if (kind === 'new-house') {
      await S.createHousehold(st.email, form.elements.name.value);
    } else if (kind === 'add-member') {
      const email = form.elements.email.value.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) { toast('Wpisz poprawny email'); return; }
      await S.addMember(st.hid, email); toast('Dodano ' + email);
    } else if (kind === 'sheet' && sheetSubmit) {
      const btn = form.querySelector('.sheet-actions .btn:last-child'); if (btn) btn.disabled = true;
      try { await sheetSubmit(); } finally { if (btn && document.body.contains(btn)) btn.disabled = false; }
    }
  } catch (e) { fail(e); }
});

document.addEventListener('input', (ev) => {
  const f = ev.target.form;
  if (f && f.dataset.form === 'sheet' && f.dataset.mode && ['amount', 'pln', 'date'].includes(ev.target.name)) updateEntryHint();
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && $sheet.innerHTML) closeSheet(); });

// Come back to "today" when the app is reopened on a new day or month.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && st.hid) { runAutoIncome(); render(); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
