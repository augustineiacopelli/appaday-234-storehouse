// Upcoming bills and paychecks, and what they do to checking.
import { addDays, dayNum, dayStr } from './dates.js';
import { median } from './money.js';
import { partsOf } from './ledger.js';

const DAY = 86400000;
export const EVERY = { once: 'Once', week: 'Every week', '2week': 'Every two weeks', halfmonth: 'Twice a month', month: 'Every month', quarter: 'Every three months', year: 'Every year' };

// The dates an item falls on from a through b. Months count from the original day, so Jan 31 -> Feb 28 -> Mar 31.
export function occurrences(it, a, b) {
  const out = [], n0 = dayNum(it.next), dom = +it.next.slice(8, 10);
  const inMonth = (y, m, d) => {
    const t = new Date(Date.UTC(y, m, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
    return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d, last)) / DAY;
  };
  const y = +it.next.slice(0, 4), m = +it.next.slice(5, 7) - 1;
  const step = { month: 1, quarter: 3, year: 12 }[it.every];
  for (let k = 0; k < 5000; k++) {
    let n;
    if (it.every === 'once') { if (k) break; n = n0; }
    else if (it.every === 'week') n = n0 + 7 * k;
    else if (it.every === '2week') n = n0 + 14 * k;
    else if (it.every === 'halfmonth') {
      const half = dom > 15 ? k + 1 : k;                      // 1st half: day d, 2nd half: day d + 15
      n = inMonth(y, m + (half >> 1), (dom > 15 ? dom - 15 : dom) + (half % 2 ? 15 : 0));
    } else if (step) n = inMonth(y, m + step * k, dom);
    else break;
    const d = dayStr(n);
    if (d > b || it.until && d > it.until) break;
    if (d >= a) out.push(d);
  }
  return out;
}
export function forecast(startCents, items, today, days, everydayPerDay = 0) {
  const end = addDays(today, days), by = {};
  for (const it of items) for (const d of occurrences(it, addDays(today, 1), end)) (by[d] = by[d] || []).push(it);
  const rows = []; let bal = startCents;
  for (let i = 1; i <= days; i++) {
    const d = addDays(today, i);
    bal += (by[d] || []).reduce((s, x) => s + x.amt, 0) - everydayPerDay;
    rows.push({ date: d, bal, items: by[d] || [] });
  }
  return { rows, low: rows.reduce((l, r) => (r.bal < l.bal ? r : l), rows[0]) };
}

// A bill that names a card is paid later by the card payment, so it does not move checking.
export const cashBills = (h, acctId) => h.bills.filter(b => !b.acct || b.acct === acctId || !(h.acct[b.acct] && h.acct[b.acct].owed));

// Average daily discretionary spending over 90 days that no bill already covers.
export function everyday(h, today) {
  const from = addDays(today, -89), covered = {};
  h.bills.forEach(b => { if (b.cat) covered[b.cat] = true; });
  let sum = 0;
  const first = h.txns.length && h.txns[0].date > from ? h.txns[0].date : from;
  for (const t of h.txns) {
    if (t.date < from || t.date > today) continue;
    for (const p of partsOf(t)) { const c = h.cat[p.cat]; if (c && c.kind === 'expense' && c.type !== 'committed' && !covered[p.cat]) sum -= p.amt; }
  }
  return Math.max(0, Math.round(sum / Math.max(1, dayNum(today) - dayNum(first) + 1)));
}

// Regular charges and deposits that are not on the bill list yet. The person confirms each one.
export function suggestBills(h, today) {
  const by = {}, from = addDays(today, -400);
  const clean = s => s.toLowerCase().replace(/[#*]?\d[\d-]*/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  h.txns.forEach(t => {
    if (t.date < from || h.cat[t.cat] && h.cat[t.cat].kind === 'transfer') return;
    const k = clean(t.desc);
    if (k) (by[k + (t.amt > 0 ? '+' : '-') + t.acct] = by[k + (t.amt > 0 ? '+' : '-') + t.acct] || []).push(t);
  });
  const have = h.bills.map(b => clean(b.name) + (b.amt > 0 ? '+' : '-')), out = [];
  const near = (x, lo, hi) => x >= lo && x <= hi;
  for (const k in by) {
    const list = by[k], last = list[list.length - 1];
    if (list.length < 3 || have.some(n => k.startsWith(n))) continue;
    const gaps = list.slice(1).map((t, i) => dayNum(t.date) - dayNum(list[i].date)), g = median(gaps);
    const every = near(g, 6, 8) ? 'week' : near(g, 13, 14.9) ? '2week' : near(g, 15, 16.5) ? 'halfmonth' : near(g, 28, 32) ? 'month' : near(g, 88, 95) ? 'quarter' : null;
    if (!every || gaps.filter(x => Math.abs(x - g) <= 4).length < 0.75 * gaps.length) continue;
    const amt = Math.round(median(list.slice(-3).map(t => t.amt)));
    // Groceries on a weekly habit are not a bill: amounts have to be steady.
    if (list.slice(-4).some(t => Math.abs(t.amt - amt) > Math.max(300, 0.25 * Math.abs(amt)))) continue;
    if (dayNum(today) - dayNum(last.date) > g * 1.6) continue;
    const next = occurrences({ next: last.date, every }, addDays(today, 1), addDays(today, 400))[0];
    if (next) out.push({ name: last.desc, amt, acct: last.acct, cat: last.cat || '', every, next, seen: list.length });
  }
  return out.sort((a, b) => Math.abs(b.amt) - Math.abs(a.amt));
}
