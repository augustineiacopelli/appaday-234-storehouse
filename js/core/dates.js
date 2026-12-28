// Dates are plain 'YYYY-MM-DD' strings. Nothing here reads the clock: callers pass "today" in.
const DAY = 86400000;
export const dayNum = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / DAY;
export const dayStr = n => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (d, n) => dayStr(dayNum(d) + n);
export const daysInYear = y => dayNum(`${y + 1}-01-01`) - dayNum(`${y}-01-01`);
export const monthStart = d => d.slice(0, 8) + '01';
export const yearStart = d => d.slice(0, 5) + '01-01';

// 'YYYY-MM' plus or minus whole months.
export function addMonths(m, n) {
  const k = +m.slice(0, 4) * 12 + (+m.slice(5, 7) - 1) + n;
  return `${Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}`;
}
export const monthEnd = d => addDays(addMonths(d, 1) + '-01', -1);

// The household's date at a moment, whatever zone the phone or server is in.
export function dateIn(zone, ms) {
  const p = {};
  new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
  return `${p.year}-${p.month}-${p.day}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const shortDate = d => `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
export const fullDate = d => `${shortDate(d)}, ${d.slice(0, 4)}`;
export const monthYear = d => `${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
export const longMonth = m => `${LONG[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
export const weekday = d => WEEK[((dayNum(d) + 4) % 7 + 7) % 7];

const real = (y, m, d) => {
  if (y < 100) y += y < 70 ? 2000 : 1900;
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return y >= 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && dayStr(dayNum(s)) === s ? s : null;
};
// Reads the date styles banks use. order says how to read 03/04/2026: 'mdy' or 'dmy'. Anything else is null.
export function parseDate(v, order = 'mdy') {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? dayStr(Math.floor(v) - 25569) : null;
  const s = String(v == null ? '' : v).trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/.exec(s) || /^(\d{4})(\d{2})(\d{2})(?:\d{6}|$|\D)/.exec(s);
  if (m) return real(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.'](\d{4}|\d{2})(?:$|\s)/.exec(s);
  if (m) return order === 'dmy' ? real(+m[3], +m[2], +m[1]) : real(+m[3], +m[1], +m[2]);
  const mon = x => MONTHS.findIndex(n => n.toLowerCase() === x.slice(0, 3).toLowerCase()) + 1;
  m = /^(?:[A-Za-z]+,\s*)?([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(s);
  if (m && mon(m[1])) return real(+m[3], mon(m[1]), +m[2]);
  m = /^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{4}|\d{2})/.exec(s);
  return m && mon(m[2]) ? real(+m[3], mon(m[2]), +m[1]) : null;
}

// A date written without its year, or as "Today", becomes the last such day that is not after latest.
export function dayWithin(v, latest, order = 'mdy') {
  const full = parseDate(v, order), s = String(v == null ? '' : v).trim().replace(/^(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s+/i, '');
  if (full || !latest) return full;
  if (/^today\b/i.test(s)) return latest;
  if (/^yesterday\b/i.test(s)) return addDays(latest, -1);
  // "Market 5" is a shop, not the 5th of March.
  const mon = x => LONG.findIndex(n => n.toLowerCase().startsWith(x.toLowerCase()) || x.toLowerCase() === 'sept' && n === 'September') + 1;
  let m = /^(\d{1,2})[/.-](\d{1,2})$/.exec(s), md = m && (order === 'dmy' ? [+m[2], +m[1]] : [+m[1], +m[2]]);
  if (!m && (m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?$/.exec(s))) md = [mon(m[1]), +m[2]];
  if (!m && (m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})\.?$/.exec(s))) md = [mon(m[2]), +m[1]];
  // Eight years back always finds a February 29.
  if (md && md[0]) for (let y = +latest.slice(0, 4); y > +latest.slice(0, 4) - 9; y--) { const d = real(y, md[0], md[1]); if (d && d <= latest) return d; }
  return null;
}
