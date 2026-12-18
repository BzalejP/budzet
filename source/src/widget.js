// Budżet widget for Scriptable (iOS). Loaded by a small loader script, which downloads
// this file from GitHub Pages and calls run(). Reads the budget through Firebase's REST API
// and reuses the app's own budget logic, so the numbers match the app exactly.
import { monthSummary, ymOf, isoOf } from './budget.js';
import { num, monthLoc, shortDate } from './format.js';

const API_KEY = 'AIzaSyC0i0r4PKiJJSTQsQAhZsDP3QcxZOFxEII';
const PROJECT = 'budzetownik-6f9d2';
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const APP_URL = 'https://bzalejp.github.io/budzet/';
const KC_REFRESH = 'budzet_refresh_token', KC_EMAIL = 'budzet_email';

// ---------------------------------------------------------------- http
// `env.http(url, {method, headers, body})` returns {status, json}; injected so it can be tested.
let env;

async function call(url, opts = {}) {
  const res = await env.http(url, opts);
  if (res.status >= 400) {
    const msg = res.json?.error?.message || `HTTP ${res.status}`;
    const err = new Error(msg); err.status = res.status; throw err;
  }
  return res.json;
}

// ---------------------------------------------------------------- auth
async function signIn(email, password) {
  const j = await call(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true })
  });
  env.keychain.set(KC_REFRESH, j.refreshToken);
  env.keychain.set(KC_EMAIL, (j.email || email).toLowerCase());
  return { token: j.idToken, email: (j.email || email).toLowerCase() };
}

async function refresh() {
  const rt = env.keychain.get(KC_REFRESH);
  if (!rt) return null;
  const j = await call(`https://securetoken.googleapis.com/v1/token?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(rt)}`
  });
  if (j.refresh_token) env.keychain.set(KC_REFRESH, j.refresh_token);
  return { token: j.id_token, email: env.keychain.get(KC_EMAIL) };
}

export function logout() { env.keychain.remove(KC_REFRESH); env.keychain.remove(KC_EMAIL); }

// ---------------------------------------------------------------- firestore
export function decode(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('mapValue' in v) return fields(v.mapValue.fields || {});
  return null;
}
const fields = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, decode(v)]));
const docOf = (d) => ({ ...fields(d.fields || {}), id: d.name.split('/').pop() });

async function query(auth, parent, collectionId, where) {
  const body = { structuredQuery: { from: [{ collectionId }], ...(where ? { where } : {}) } };
  const rows = await call(`${parent}:runQuery`, { method: 'POST', headers: { Authorization: `Bearer ${auth.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return rows.filter((r) => r.document).map((r) => docOf(r.document));
}
const eq = (field, value) => ({ fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } });

export async function loadBudget(auth, today) {
  const ym = today.slice(0, 7);
  const houses = await query(auth, BASE, 'households', { fieldFilter: { field: { fieldPath: 'members' }, op: 'ARRAY_CONTAINS', value: { stringValue: auth.email } } });
  if (!houses.length) return { noHouse: true };
  const h = houses.find((x) => x.id === env.keychain.get('budzet_hid')) || houses[0];
  const parent = `${BASE}/households/${h.id}`;
  const [entries, payments, fixed, yearly, yearlyPays, sources] = await Promise.all([
    query(auth, parent, 'entries', eq('month', ym)),
    query(auth, parent, 'payments', eq('month', ym)),
    query(auth, parent, 'fixed'),
    query(auth, parent, 'yearly'),
    query(auth, parent, 'yearlyPays'),
    query(auth, parent, 'sources')
  ]);
  const rates = {};
  for (const c of [...new Set(sources.map((x) => x.currency).filter((c) => c !== 'PLN'))]) {
    try { rates[c] = (await call(`https://api.nbp.pl/api/exchangerates/rates/a/${c.toLowerCase()}/?format=json`)).rates[0].mid; } catch (e) { /* no rate: expected pay is left out */ }
  }
  const s = monthSummary({ ym, today, entries, fixed, payments, yearly, yearlyPays, limits: h.limits || {}, sources, rates });
  return { house: h.name, ym, ...s };
}

// ---------------------------------------------------------------- view model
/** Plain data the widget draws: no Scriptable objects, so it can be tested. */
export function viewModel(b, today) {
  const due = b.lines.filter((l) => !l.paid && l.tone !== 'rolled');
  return {
    label: `Zostało w ${monthLoc(b.ym)}`,
    left: num(b.left), negative: b.left < 0,
    usedPct: b.usedPct,
    sub: `Wydano ${num(b.spent, 0)} z ${num(b.income, 0)} zł`,
    open: due.length,
    items: [...b.incoming.map((x) => ({
      name: x.name, amount: `+${num(x.pln, 0)} zł`, tone: 'green',
      status: x.days === 0 ? 'dziś' : x.days === 1 ? 'jutro' : x.days > 1 ? `za ${x.days} dni` : 'oczekiwana'
    })), ...due.map((l) => {
      let status, tone;
      if (l.tone === 'over') { status = 'po terminie'; tone = 'red'; }
      else if (l.tone === 'soon') { status = l.days === 0 ? 'dziś' : l.days === 1 ? 'jutro' : `za ${l.days} dni`; tone = 'amber'; }
      else { status = shortDate(l.due); tone = 'muted'; }
      return { name: l.name.replace(/^Odłóż: /, 'Odłóż ').replace(/^Cel: /, 'Cel '), amount: `${num(l.amount, l.amount % 1 ? 2 : 0)} zł`, status, tone };
    })],
    updated: today
  };
}

// ---------------------------------------------------------------- drawing (Scriptable)
function palette() {
  const C = (l, d) => Color.dynamic(new Color(l), new Color(d));
  return {
    bg: C('#F5F4F1', '#0D0E10'), ink: C('#16171B', '#F2F1EE'), muted: C('#62656D', '#A2A5AC'),
    track: C('#E6E4DF', '#2A2C31'), red: C('#BF3328', '#F27A69'), amber: C('#A35F00', '#E9AE52'), green: C('#1E7A55', '#5CC796')
  };
}

function drawMessage(title, text) {
  const P = palette();
  const w = new ListWidget();
  w.backgroundColor = P.bg; w.url = APP_URL;
  const t = w.addText(title); t.font = Font.boldSystemFont(15); t.textColor = P.ink;
  w.addSpacer(6);
  const m = w.addText(text); m.font = Font.systemFont(12); m.textColor = P.muted;
  return w;
}

function draw(vm, family) {
  const P = palette();
  const w = new ListWidget();
  w.backgroundColor = P.bg;
  w.url = APP_URL;
  w.setPadding(14, 16, 14, 16);
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  const label = w.addText(vm.label);
  label.font = Font.mediumSystemFont(12); label.textColor = P.muted;
  w.addSpacer(2);
  const amt = w.addText(`${vm.left} zł`);
  amt.font = Font.boldRoundedSystemFont(family === 'small' ? 24 : 30);
  amt.textColor = vm.negative ? P.red : P.ink;
  amt.minimumScaleFactor = 0.6; amt.lineLimit = 1;
  w.addSpacer(6);

  // progress bar
  const barW = family === 'small' ? 120 : 290;
  const ctx = new DrawContext();
  ctx.size = new Size(barW, 6); ctx.opaque = false; ctx.respectScreenScale = true;
  const track = new Path(); track.addRoundedRect(new Rect(0, 0, barW, 6), 3, 3);
  ctx.addPath(track); ctx.setFillColor(P.track); ctx.fillPath();
  const fillW = Math.max(6, Math.min(vm.usedPct, 1) * barW);
  const bar = new Path(); bar.addRoundedRect(new Rect(0, 0, fillW, 6), 3, 3);
  ctx.addPath(bar); ctx.setFillColor(vm.negative ? P.red : P.ink); ctx.fillPath();
  const img = w.addImage(ctx.getImage()); img.imageSize = new Size(barW, 6);

  w.addSpacer(6);
  const sub = w.addText(vm.sub); sub.font = Font.systemFont(11); sub.textColor = P.muted; sub.lineLimit = 1; sub.minimumScaleFactor = 0.7;

  if (family === 'small') {
    w.addSpacer();
    const first = vm.items.find((i) => i.tone !== 'green');
    const t = w.addText(vm.open ? `${vm.open} do zapłaty` : 'Wszystko zapłacone');
    t.font = Font.semiboldSystemFont(12); t.textColor = vm.open ? P.ink : P.green;
    if (first) {
      const n = w.addText(`${first.name} · ${first.status}`);
      n.font = Font.systemFont(11); n.textColor = P[first.tone] || P.muted; n.lineLimit = 1; n.minimumScaleFactor = 0.8;
    }
    return w;
  }

  w.addSpacer(10);
  const head = w.addText(vm.open ? `Do zapłaty · ${vm.open}` : 'Do zapłaty');
  head.font = Font.semiboldSystemFont(12); head.textColor = P.ink;
  w.addSpacer(4);
  const max = family === 'large' ? 8 : 2;
  if (!vm.items.length) {
    const ok = w.addText('Wszystko zapłacone w tym miesiącu');
    ok.font = Font.systemFont(12); ok.textColor = P.green;
  }
  for (const it of vm.items.slice(0, max)) {
    const row = w.addStack(); row.layoutHorizontally(); row.centerAlignContent();
    const name = row.addText(it.name); name.font = Font.systemFont(12); name.textColor = P.ink; name.lineLimit = 1;
    row.addSpacer(6);
    const st = row.addText(it.status); st.font = Font.mediumSystemFont(11); st.textColor = P[it.tone] || P.muted; st.lineLimit = 1;
    row.addSpacer();
    const a = row.addText(it.amount); a.font = Font.semiboldSystemFont(12); a.textColor = P.ink;
    w.addSpacer(3);
  }
  if (vm.items.length > max) {
    const more = w.addText(`+ ${vm.items.length - max} więcej`); more.font = Font.systemFont(11); more.textColor = P.muted;
  }
  w.addSpacer();
  return w;
}

// ---------------------------------------------------------------- scriptable glue
function scriptableEnv() {
  return {
    keychain: {
      get: (k) => (Keychain.contains(k) ? Keychain.get(k) : null),
      set: (k, v) => Keychain.set(k, v),
      remove: (k) => { if (Keychain.contains(k)) Keychain.remove(k); }
    },
    async http(url, opts) {
      const r = new Request(url);
      r.method = opts.method || 'GET';
      if (opts.headers) r.headers = opts.headers;
      if (opts.body) r.body = opts.body;
      let json = null;
      try { json = await r.loadJSON(); } catch (e) { json = null; }
      return { status: r.response?.statusCode || 0, json };
    }
  };
}

async function askLogin() {
  const a = new Alert();
  a.title = 'Budżet: logowanie';
  a.message = 'Ten sam email i hasło co w aplikacji. Hasło nie jest zapisywane, tylko bezpieczny token w pęku kluczy iPhone’a.';
  a.addTextField('email', env.keychain.get(KC_EMAIL) || '');
  a.addSecureTextField('hasło', '');
  a.addAction('Zaloguj'); a.addCancelAction('Anuluj');
  if ((await a.presentAlert()) === -1) return null;
  return signIn(a.textFieldValue(0).trim(), a.textFieldValue(1));
}

async function menu() {
  const a = new Alert();
  a.title = 'Budżet – widżet';
  a.addAction('Podgląd: średni'); a.addAction('Podgląd: duży'); a.addAction('Podgląd: mały');
  a.addDestructiveAction('Wyloguj'); a.addCancelAction('Zamknij');
  return a.presentSheet();
}

export async function run() {
  env = scriptableEnv();
  const today = isoOf(new Date());
  let auth = null, widget;
  try {
    auth = await refresh();
  } catch (e) {
    if (e.status === 400) logout(); // revoked or expired login
  }
  if (!auth && !config.runsInWidget) {
    try { auth = await askLogin(); } catch (e) {
      const a = new Alert(); a.title = 'Nie udało się zalogować'; a.message = e.message; a.addAction('OK'); await a.present();
    }
  }
  const family = config.widgetFamily || 'medium';
  if (!auth) {
    widget = drawMessage('Budżet', 'Otwórz Scriptable i uruchom skrypt „Budżet”, aby się zalogować.');
  } else {
    try {
      const b = await loadBudget(auth, today);
      widget = b.noHouse ? drawMessage('Budżet', 'Nie masz jeszcze budżetu. Utwórz go w aplikacji.') : draw(viewModel(b, today), family);
    } catch (e) {
      widget = drawMessage('Budżet', `Nie udało się pobrać danych (${e.message}). Spróbuję ponownie za chwilę.`);
      widget.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
    }
  }
  if (config.runsInWidget) { Script.setWidget(widget); Script.complete(); return; }
  if (!auth) { Script.complete(); return; }
  const choice = await menu();
  if (choice === 0) await widget.presentMedium();
  else if (choice === 1) { const b = await loadBudget(auth, today); await draw(viewModel(b, today), 'large').presentLarge(); }
  else if (choice === 2) { const b = await loadBudget(auth, today); await draw(viewModel(b, today), 'small').presentSmall(); }
  else if (choice === 3) { logout(); const a = new Alert(); a.title = 'Wylogowano'; a.addAction('OK'); await a.present(); }
  Script.complete();
}

// For tests only.
export function _setEnv(e) { env = e; }
