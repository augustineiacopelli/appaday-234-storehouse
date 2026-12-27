// Money is integer cents everywhere. Only these functions turn text into cents or cents into text.

// "$1,234.50", "(12.00)", "-5", 12.5 -> cents. Anything else -> null, never a silent 0.
export function toCents(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.sign(v) * Math.round(Math.abs(v) * 100 + 1e-7) : null;
  let s = String(v == null ? '' : v).replace(/[$,\s]/g, '');
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s);
  s = s.replace(/^\((.*)\)$/, '$1').replace(/^[+-]|[+-]$/g, '');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const c = Math.round(Number(s) * 100 + 1e-7);
  return neg && c ? -c : c;
}
// $1,234.50, or $1,235 when whole is set.
export function usd(cents, whole) {
  // Written out by hand, so the app and Apps Script print the same thing.
  const v = whole ? Math.round(Math.abs(cents) / 100) : Math.round(Math.abs(cents)), n = String(whole ? v : Math.floor(v / 100)).replace(/\B(?=(\d{3})+$)/g, ','), s = whole ? n : `${n}.${String(v % 100).padStart(2, '0')}`;
  return (cents < 0 && /[1-9]/.test(s) ? '-$' : '$') + s;
}
// The plain number a person would type back in.
export const plain = cents => (cents == null ? '' : (cents / 100).toFixed(2).replace(/\.00$/, ''));
// Always divides by the earlier value. No earlier value means no percentage.
export const change = (now, was) => (was ? (now - was) / Math.abs(was) : null);
export const median = list => {
  const a = list.slice().sort((x, y) => x - y), m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
