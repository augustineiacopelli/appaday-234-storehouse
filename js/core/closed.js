// Days when US banks or stock markets are closed, worked out by rule so no list of dates runs out.
// Banks follow the Federal Reserve and markets follow the New York Stock Exchange, and they differ: a holiday on a Saturday
// closes markets the Friday before (never for New Year's Day) but not banks, and each has holidays the other does not.
import { addDays, dayNum } from './dates.js';

const wday = d => ((dayNum(d) + 4) % 7 + 7) % 7;
const FIXED = ['01-01', '06-19', '07-04', '12-25'];
// Month, day of the week, and which one in the month. 9 is the last.
const MOVING = [['01', 1, 3], ['02', 1, 3], ['05', 1, 9], ['09', 1, 1], ['11', 4, 4]];
const isNth = (d, [m, w, n]) => d.slice(5, 7) === m && wday(d) === w && (n === 9 ? addDays(d, 7).slice(5, 7) !== m : Math.ceil(+d.slice(8) / 7) === n);
// Easter Sunday in the Gregorian calendar.
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), k = h + l - 7 * m + 114;
  return `${y}-0${Math.floor(k / 31)}-${String(k % 31 + 1).padStart(2, '0')}`;
}
function closed(d, fixed, moving, early) {
  const w = wday(d), is = x => fixed.includes(x.slice(5)), next = addDays(d, 1);
  return w === 0 || w === 6 || is(d) || w === 1 && is(addDays(d, -1)) || early && w === 5 && is(next) && next.slice(5) !== '01-01' || moving.some(x => isNth(d, x));
}
export const bankClosed = d => closed(d, [...FIXED, '11-11'], [...MOVING, ['10', 1, 2]], false);
export const marketClosed = d => closed(d, FIXED, MOVING, true) || addDays(d, 2) === easter(+d.slice(0, 4));

// Which calendar an account follows. A health account can hold cash and investments, so it waits only when both are closed.
// Cards, loans, cash and everything else are never held back.
const WAITS = { checking: bankClosed, savings: bankClosed, investment: marketClosed, retirement: marketClosed, health: d => bankClosed(d) && marketClosed(d) };
// True when nothing could have moved from the day of the last update through yesterday. That day itself counts, because an
// update in the morning misses the rest of it: Friday's activity is asked for on Saturday, and then not again until Tuesday.
export function still(kind, last, today) {
  const shut = WAITS[kind]; if (!shut || !last || last >= today) return false;
  for (let d = last; d < today; d = addDays(d, 1)) if (!shut(d)) return false;
  return true;
}
