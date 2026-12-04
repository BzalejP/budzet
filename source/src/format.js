// Polish formatting helpers.
export const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
export const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
export const MONTHS_LOC = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
const MONTHS_SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const SIGN = { PLN: 'zł', DKK: 'kr', EUR: '€' };

/** 2400 -> "2 400,00" (always grouped, like the design). */
export function num(n, digits = 2) {
  const neg = n < 0;
  const [i, d] = Math.abs(n).toFixed(digits).split('.');
  const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (neg ? '−' : '') + g + (d ? ',' + d : '');
}
export const money = (n, cur = 'PLN', digits = 2) => `${num(n, digits)} ${SIGN[cur] || cur}`;
export const signOf = (cur) => SIGN[cur] || cur;
export const pct = (x, digits = 0) => `${(x * 100).toFixed(digits).replace('.', ',')}%`;
export const signedPct = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(1).replace('.', ',')}%`;
export const rate = (r) => r.toFixed(4).replace('.', ',');

const parts = (iso) => iso.split('-').map(Number);
export const monthTitle = (ym) => { const [y, m] = parts(ym); return `${MONTHS[m - 1]} ${y}`; };
export const monthLoc = (ym) => MONTHS_LOC[parts(ym)[1] - 1];
export const monthNameLoc = (m) => MONTHS_LOC[m - 1];
export const shortDate = (iso) => { const [, m, d] = parts(iso); return `${d} ${MONTHS_SHORT[m - 1]}`; };
export const longDate = (iso) => { const [, m, d] = parts(iso); return `${d} ${MONTHS_GEN[m - 1]}`; };

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
