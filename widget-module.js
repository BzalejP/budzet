var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/widget.js
var widget_exports = {};
__export(widget_exports, {
  _setEnv: () => _setEnv,
  decode: () => decode,
  loadBudget: () => loadBudget,
  logout: () => logout,
  run: () => run,
  viewModel: () => viewModel
});
module.exports = __toCommonJS(widget_exports);

// src/budget.js
var YEARLY_CAT = { key: "Koszty roczne", css: "roczne" };
var round2 = (n) => Math.round(n * 100) / 100;
var pad = (n) => String(n).padStart(2, "0");
var isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
var daysInMonth = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m, 0).getDate();
};
var dueDate = (ym, day) => `${ym}-${pad(Math.min(Math.max(1, day), daysInMonth(ym)))}`;
var dayDiff = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
function fixedLine(fixed, payment, ym, today) {
  const due = dueDate(ym, fixed.dueDay);
  if (payment) {
    return { ...base(fixed, due), paid: true, amount: payment.amount, tone: "done", due, paidAt: payment.paidAt };
  }
  const days = dayDiff(today, due);
  let tone;
  if (ym < today.slice(0, 7) || days < 0) tone = "over";
  else if (ym > today.slice(0, 7)) tone = "later";
  else if (days <= 3) tone = "soon";
  else tone = "later";
  return { ...base(fixed, due), paid: false, amount: fixed.expected, tone, due, days };
}
var base = (f) => ({ id: f.id, name: f.name, category: f.category, expected: f.expected, goalId: f.goalId || null, dueDay: f.dueDay, kind: f.kind || "fixed", endMonth: f.endMonth || null });
var fixedActiveIn = (f, ym) => f.active !== false && (!f.startMonth || ym >= f.startMonth) && (!f.endMonth || ym <= f.endMonth) && (!(f.intervalMonths > 1) || !f.startMonth || monthsBetween(f.startMonth, ym) % f.intervalMonths === 0);
function yearlyLine(y, pays, ym, today) {
  const nowYm = today.slice(0, 7);
  const start = y.startMonth || nowYm;
  if (ym < start) return null;
  const monthly = y.annual / 12;
  const months = monthsBetween(start, ym) + 1;
  const paidBefore = pays.filter((p) => p.month < ym).reduce((s, p) => s + p.amount, 0);
  const owed = round2(monthly * months - paidBefore);
  const due = `${ym}-${pad(daysInMonth(ym))}`;
  const common = { id: "yr_" + y.id, yearlyId: y.id, kind: "yearly", name: "Od\u0142\xF3\u017C: " + y.name, category: YEARLY_CAT.key, due, dueDay: daysInMonth(ym), goalId: null };
  const own = pays.find((p) => p.month === ym);
  if (own) return { ...common, expected: owed, paid: true, amount: own.amount, tone: "done", paidAt: own.paidAt };
  if (owed <= 4e-3) return null;
  const rolled = round2(owed - monthly);
  if (ym < nowYm) return { ...common, expected: owed, rolledIn: rolled > 0 ? rolled : 0, paid: false, amount: 0, shown: owed, tone: "rolled" };
  const days = dayDiff(today, due);
  const tone = ym > nowYm ? "later" : days <= 3 ? "soon" : "later";
  return { ...common, expected: owed, rolledIn: rolled > 0 ? rolled : 0, paid: false, amount: owed, tone, days };
}
var monthsBetween = (a, b) => {
  const [y1, m1] = a.split("-").map(Number);
  const [y2, m2] = b.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
};
function sortChecklist(lines) {
  const rank = { over: 0, soon: 1, later: 2, done: 3, rolled: 4 };
  return [...lines].sort((a, b) => rank[a.tone] - rank[b.tone] || a.due.localeCompare(b.due) || a.name.localeCompare(b.name, "pl"));
}
function payDate(src, ym) {
  const iso = dueDate(ym, src.payDay);
  const d = /* @__PURE__ */ new Date(iso + "T00:00:00Z");
  const wd = d.getUTCDay();
  const rule = src.weekend || "earlier";
  if (rule === "none" || wd !== 0 && wd !== 6) return iso;
  const shift = rule === "later" ? wd === 6 ? 2 : 1 : wd === 6 ? -1 : -2;
  d.setUTCDate(d.getUTCDate() + shift);
  return d.toISOString().slice(0, 10);
}
function expectedIncome(sources, entries, ym, today, rates = {}) {
  if (ym < today.slice(0, 7)) return [];
  const got = new Set(entries.filter((e) => e.kind === "income" && e.sourceId).map((e) => e.sourceId));
  const out = [];
  for (const src of sources) {
    if (got.has(src.id)) continue;
    const rate = src.currency === "PLN" ? 1 : rates[src.currency];
    if (!rate) continue;
    const date = payDate(src, ym);
    out.push({ id: "inc_" + src.id, sourceId: src.id, name: src.name, date, currency: src.currency, amount: src.amount, pln: round2(src.amount * rate), days: dayDiff(today, date) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
function monthSummary({ ym, today, entries = [], fixed = [], payments = [], yearly = [], yearlyPays = [], limits = {}, sources = [], rates = {} }) {
  const payBy = Object.fromEntries(payments.map((p) => [p.fixedId, p]));
  const lines = sortChecklist([
    ...fixed.filter((f) => fixedActiveIn(f, ym)).map((f) => fixedLine(f, payBy[f.id], ym, today)),
    ...yearly.map((y) => yearlyLine(y, yearlyPays.filter((p) => p.yearlyId === y.id), ym, today)).filter(Boolean)
  ]);
  const byCat = {};
  const add = (cat, v) => {
    byCat[cat] = round2((byCat[cat] || 0) + v);
  };
  let income = 0;
  for (const e of entries) {
    if (e.kind === "income") income += e.pln;
    else if (e.kind === "expense") add(e.category || "Inne", e.pln);
  }
  for (const l of lines) if (l.amount > 0) add(l.category || "Inne", l.amount);
  const yearlyMonthly = round2(yearly.reduce((s, y) => s + y.annual / 12, 0));
  const spent = round2(Object.values(byCat).reduce((s, v) => s + v, 0));
  const incoming = expectedIncome(sources, entries, ym, today, rates);
  const incomeExpected = round2(incoming.reduce((a, x) => a + x.pln, 0));
  const incomeReceived = round2(income);
  income = round2(income + incomeExpected);
  const cats = Object.entries(byCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([key, value]) => ({
    key,
    value,
    pct: spent > 0 ? value / spent : 0,
    limit: limits[key] > 0 ? limits[key] : null,
    limitTone: limits[key] > 0 ? value > limits[key] ? "over" : value >= limits[key] * 0.85 ? "soon" : "ok" : null
  }));
  for (const [key, lim] of Object.entries(limits)) {
    if (lim > 0 && !byCat[key]) cats.push({ key, value: 0, pct: 0, limit: lim, limitTone: "ok" });
  }
  return {
    income,
    incomeReceived,
    incomeExpected,
    incoming,
    spent,
    left: round2(income - spent),
    usedPct: income > 0 ? Math.min(spent / income, 1) : spent > 0 ? 1 : 0,
    cats,
    lines,
    open: lines.filter((l) => !l.paid && l.tone !== "rolled").length,
    yearlyMonthly
  };
}

// src/format.js
var MONTHS_LOC = ["styczniu", "lutym", "marcu", "kwietniu", "maju", "czerwcu", "lipcu", "sierpniu", "wrze\u015Bniu", "pa\u017Adzierniku", "listopadzie", "grudniu"];
var MONTHS_SHORT = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "pa\u017A", "lis", "gru"];
function num(n, digits = 2) {
  const neg = n < 0;
  const [i, d] = Math.abs(n).toFixed(digits).split(".");
  const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, "\xA0");
  return (neg ? "\u2212" : "") + g + (d ? "," + d : "");
}
var parts = (iso) => iso.split("-").map(Number);
var monthLoc = (ym) => MONTHS_LOC[parts(ym)[1] - 1];
var shortDate = (iso) => {
  const [, m, d] = parts(iso);
  return `${d} ${MONTHS_SHORT[m - 1]}`;
};

// src/widget.js
var API_KEY = "AIzaSyC0i0r4PKiJJSTQsQAhZsDP3QcxZOFxEII";
var PROJECT = "budzetownik-6f9d2";
var BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
var APP_URL = "https://bzalejp.github.io/budzet/";
var KC_REFRESH = "budzet_refresh_token";
var KC_EMAIL = "budzet_email";
var env;
async function call(url, opts = {}) {
  var _a, _b;
  const res = await env.http(url, opts);
  if (res.status >= 400) {
    const msg = ((_b = (_a = res.json) == null ? void 0 : _a.error) == null ? void 0 : _b.message) || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return res.json;
}
async function signIn(email, password) {
  const j = await call(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(rt)}`
  });
  if (j.refresh_token) env.keychain.set(KC_REFRESH, j.refresh_token);
  return { token: j.id_token, email: env.keychain.get(KC_EMAIL) };
}
function logout() {
  env.keychain.remove(KC_REFRESH);
  env.keychain.remove(KC_EMAIL);
}
function decode(v) {
  if (v == null) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decode);
  if ("mapValue" in v) return fields(v.mapValue.fields || {});
  return null;
}
var fields = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, decode(v)]));
var docOf = (d) => ({ ...fields(d.fields || {}), id: d.name.split("/").pop() });
async function query(auth, parent, collectionId, where) {
  const body = { structuredQuery: { from: [{ collectionId }], ...where ? { where } : {} } };
  const rows = await call(`${parent}:runQuery`, { method: "POST", headers: { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return rows.filter((r) => r.document).map((r) => docOf(r.document));
}
var eq = (field, value) => ({ fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } } });
async function loadBudget(auth, today) {
  const ym = today.slice(0, 7);
  const houses = await query(auth, BASE, "households", { fieldFilter: { field: { fieldPath: "members" }, op: "ARRAY_CONTAINS", value: { stringValue: auth.email } } });
  if (!houses.length) return { noHouse: true };
  const h = houses.find((x) => x.id === env.keychain.get("budzet_hid")) || houses[0];
  const parent = `${BASE}/households/${h.id}`;
  const [entries, payments, fixed, yearly, yearlyPays, sources] = await Promise.all([
    query(auth, parent, "entries", eq("month", ym)),
    query(auth, parent, "payments", eq("month", ym)),
    query(auth, parent, "fixed"),
    query(auth, parent, "yearly"),
    query(auth, parent, "yearlyPays"),
    query(auth, parent, "sources")
  ]);
  const rates = {};
  for (const c of [...new Set(sources.map((x) => x.currency).filter((c2) => c2 !== "PLN"))]) {
    try {
      rates[c] = (await call(`https://api.nbp.pl/api/exchangerates/rates/a/${c.toLowerCase()}/?format=json`)).rates[0].mid;
    } catch (e) {
    }
  }
  const s = monthSummary({ ym, today, entries, fixed, payments, yearly, yearlyPays, limits: h.limits || {}, sources, rates });
  return { house: h.name, ym, ...s };
}
function viewModel(b, today) {
  const due = b.lines.filter((l) => !l.paid && l.tone !== "rolled");
  return {
    label: `Zosta\u0142o w ${monthLoc(b.ym)}`,
    left: num(b.left),
    negative: b.left < 0,
    usedPct: b.usedPct,
    sub: `Wydano ${num(b.spent, 0)} z ${num(b.income, 0)} z\u0142`,
    open: due.length,
    items: [...b.incoming.map((x) => ({
      name: x.name,
      amount: `+${num(x.pln, 0)} z\u0142`,
      tone: "green",
      status: x.days === 0 ? "dzi\u015B" : x.days === 1 ? "jutro" : x.days > 1 ? `za ${x.days} dni` : "oczekiwana"
    })), ...due.map((l) => {
      let status, tone;
      if (l.tone === "over") {
        status = "po terminie";
        tone = "red";
      } else if (l.tone === "soon") {
        status = l.days === 0 ? "dzi\u015B" : l.days === 1 ? "jutro" : `za ${l.days} dni`;
        tone = "amber";
      } else {
        status = shortDate(l.due);
        tone = "muted";
      }
      return { name: l.name.replace(/^Odłóż: /, "Od\u0142\xF3\u017C ").replace(/^Cel: /, "Cel "), amount: `${num(l.amount, l.amount % 1 ? 2 : 0)} z\u0142`, status, tone };
    })],
    updated: today
  };
}
function palette() {
  const C = (l, d) => Color.dynamic(new Color(l), new Color(d));
  return {
    bg: C("#F5F4F1", "#0D0E10"),
    ink: C("#16171B", "#F2F1EE"),
    muted: C("#62656D", "#A2A5AC"),
    track: C("#E6E4DF", "#2A2C31"),
    red: C("#BF3328", "#F27A69"),
    amber: C("#A35F00", "#E9AE52"),
    green: C("#1E7A55", "#5CC796")
  };
}
function drawMessage(title, text) {
  const P = palette();
  const w = new ListWidget();
  w.backgroundColor = P.bg;
  w.url = APP_URL;
  const t = w.addText(title);
  t.font = Font.boldSystemFont(15);
  t.textColor = P.ink;
  w.addSpacer(6);
  const m = w.addText(text);
  m.font = Font.systemFont(12);
  m.textColor = P.muted;
  return w;
}
function draw(vm, family) {
  const P = palette();
  const w = new ListWidget();
  w.backgroundColor = P.bg;
  w.url = APP_URL;
  w.setPadding(14, 16, 14, 16);
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1e3);
  const label = w.addText(vm.label);
  label.font = Font.mediumSystemFont(12);
  label.textColor = P.muted;
  w.addSpacer(2);
  const amt = w.addText(`${vm.left} z\u0142`);
  amt.font = Font.boldRoundedSystemFont(family === "small" ? 24 : 30);
  amt.textColor = vm.negative ? P.red : P.ink;
  amt.minimumScaleFactor = 0.6;
  amt.lineLimit = 1;
  w.addSpacer(6);
  const barW = family === "small" ? 120 : 290;
  const ctx = new DrawContext();
  ctx.size = new Size(barW, 6);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  const track = new Path();
  track.addRoundedRect(new Rect(0, 0, barW, 6), 3, 3);
  ctx.addPath(track);
  ctx.setFillColor(P.track);
  ctx.fillPath();
  const fillW = Math.max(6, Math.min(vm.usedPct, 1) * barW);
  const bar = new Path();
  bar.addRoundedRect(new Rect(0, 0, fillW, 6), 3, 3);
  ctx.addPath(bar);
  ctx.setFillColor(vm.negative ? P.red : P.ink);
  ctx.fillPath();
  const img = w.addImage(ctx.getImage());
  img.imageSize = new Size(barW, 6);
  w.addSpacer(6);
  const sub = w.addText(vm.sub);
  sub.font = Font.systemFont(11);
  sub.textColor = P.muted;
  sub.lineLimit = 1;
  sub.minimumScaleFactor = 0.7;
  if (family === "small") {
    w.addSpacer();
    const first = vm.items.find((i) => i.tone !== "green");
    const t = w.addText(vm.open ? `${vm.open} do zap\u0142aty` : "Wszystko zap\u0142acone");
    t.font = Font.semiboldSystemFont(12);
    t.textColor = vm.open ? P.ink : P.green;
    if (first) {
      const n = w.addText(`${first.name} \xB7 ${first.status}`);
      n.font = Font.systemFont(11);
      n.textColor = P[first.tone] || P.muted;
      n.lineLimit = 1;
      n.minimumScaleFactor = 0.8;
    }
    return w;
  }
  w.addSpacer(10);
  const head = w.addText(vm.open ? `Do zap\u0142aty \xB7 ${vm.open}` : "Do zap\u0142aty");
  head.font = Font.semiboldSystemFont(12);
  head.textColor = P.ink;
  w.addSpacer(4);
  const max = family === "large" ? 8 : 2;
  if (!vm.items.length) {
    const ok = w.addText("Wszystko zap\u0142acone w tym miesi\u0105cu");
    ok.font = Font.systemFont(12);
    ok.textColor = P.green;
  }
  for (const it of vm.items.slice(0, max)) {
    const row = w.addStack();
    row.layoutHorizontally();
    row.centerAlignContent();
    const name = row.addText(it.name);
    name.font = Font.systemFont(12);
    name.textColor = P.ink;
    name.lineLimit = 1;
    row.addSpacer(6);
    const st = row.addText(it.status);
    st.font = Font.mediumSystemFont(11);
    st.textColor = P[it.tone] || P.muted;
    st.lineLimit = 1;
    row.addSpacer();
    const a = row.addText(it.amount);
    a.font = Font.semiboldSystemFont(12);
    a.textColor = P.ink;
    w.addSpacer(3);
  }
  if (vm.items.length > max) {
    const more = w.addText(`+ ${vm.items.length - max} wi\u0119cej`);
    more.font = Font.systemFont(11);
    more.textColor = P.muted;
  }
  w.addSpacer();
  return w;
}
function scriptableEnv() {
  return {
    keychain: {
      get: (k) => Keychain.contains(k) ? Keychain.get(k) : null,
      set: (k, v) => Keychain.set(k, v),
      remove: (k) => {
        if (Keychain.contains(k)) Keychain.remove(k);
      }
    },
    async http(url, opts) {
      var _a;
      const r = new Request(url);
      r.method = opts.method || "GET";
      if (opts.headers) r.headers = opts.headers;
      if (opts.body) r.body = opts.body;
      let json = null;
      try {
        json = await r.loadJSON();
      } catch (e) {
        json = null;
      }
      return { status: ((_a = r.response) == null ? void 0 : _a.statusCode) || 0, json };
    }
  };
}
async function askLogin() {
  const a = new Alert();
  a.title = "Bud\u017Cet: logowanie";
  a.message = "Ten sam email i has\u0142o co w aplikacji. Has\u0142o nie jest zapisywane, tylko bezpieczny token w p\u0119ku kluczy iPhone\u2019a.";
  a.addTextField("email", env.keychain.get(KC_EMAIL) || "");
  a.addSecureTextField("has\u0142o", "");
  a.addAction("Zaloguj");
  a.addCancelAction("Anuluj");
  if (await a.presentAlert() === -1) return null;
  return signIn(a.textFieldValue(0).trim(), a.textFieldValue(1));
}
async function menu() {
  const a = new Alert();
  a.title = "Bud\u017Cet \u2013 wid\u017Cet";
  a.addAction("Podgl\u0105d: \u015Bredni");
  a.addAction("Podgl\u0105d: du\u017Cy");
  a.addAction("Podgl\u0105d: ma\u0142y");
  a.addDestructiveAction("Wyloguj");
  a.addCancelAction("Zamknij");
  return a.presentSheet();
}
async function run() {
  env = scriptableEnv();
  const today = isoOf(/* @__PURE__ */ new Date());
  let auth = null, widget;
  try {
    auth = await refresh();
  } catch (e) {
    if (e.status === 400) logout();
  }
  if (!auth && !config.runsInWidget) {
    try {
      auth = await askLogin();
    } catch (e) {
      const a = new Alert();
      a.title = "Nie uda\u0142o si\u0119 zalogowa\u0107";
      a.message = e.message;
      a.addAction("OK");
      await a.present();
    }
  }
  const family = config.widgetFamily || "medium";
  if (!auth) {
    widget = drawMessage("Bud\u017Cet", "Otw\xF3rz Scriptable i uruchom skrypt \u201EBud\u017Cet\u201D, aby si\u0119 zalogowa\u0107.");
  } else {
    try {
      const b = await loadBudget(auth, today);
      widget = b.noHouse ? drawMessage("Bud\u017Cet", "Nie masz jeszcze bud\u017Cetu. Utw\xF3rz go w aplikacji.") : draw(viewModel(b, today), family);
    } catch (e) {
      widget = drawMessage("Bud\u017Cet", `Nie uda\u0142o si\u0119 pobra\u0107 danych (${e.message}). Spr\xF3buj\u0119 ponownie za chwil\u0119.`);
      widget.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1e3);
    }
  }
  if (config.runsInWidget) {
    Script.setWidget(widget);
    Script.complete();
    return;
  }
  if (!auth) {
    Script.complete();
    return;
  }
  const choice = await menu();
  if (choice === 0) await widget.presentMedium();
  else if (choice === 1) {
    const b = await loadBudget(auth, today);
    await draw(viewModel(b, today), "large").presentLarge();
  } else if (choice === 2) {
    const b = await loadBudget(auth, today);
    await draw(viewModel(b, today), "small").presentSmall();
  } else if (choice === 3) {
    logout();
    const a = new Alert();
    a.title = "Wylogowano";
    a.addAction("OK");
    await a.present();
  }
  Script.complete();
}
function _setEnv(e) {
  env = e;
}
