// Custom reports: choose rows, columns and a period. The result is a plain table the screen, printer and CSV all use.
import { addMonths, monthEnd, longMonth } from './dates.js';
import { partsOf } from './ledger.js';
import { acctName } from './household.js';

export const ROWS = { cat: 'Category', group: 'Group', acct: 'Account', person: 'Person', payee: 'Payee' };
export const COLS = { month: 'Each month', year: 'Each year', total: 'Total only' };

// opts: { rows, cols, from, to, show: 'spent' | 'income' | 'net', accts?: [], cats?: [] }
export function runReport(h, o) {
  const by = new Map(), cols = [];
  const label = {
    cat: (t, p) => (h.cat[p.cat] ? h.cat[p.cat].name : 'Needs a category'),
    group: (t, p) => { const c = h.cat[p.cat], g = c && h.groups.find(x => x.id === c.group); return g ? g.name : c ? c.kind === 'income' ? 'Income' : 'Other' : 'Needs a category'; },
    acct: t => acctName(h, t.acct),
    person: t => { const a = h.acct[t.acct], p = a && h.people.find(x => x.id === a.person); return p ? p.name : 'Shared'; },
    payee: t => t.desc
  }[o.rows];
  if (o.cols === 'month') for (let m = o.from.slice(0, 7); m <= o.to.slice(0, 7); m = addMonths(m, 1)) cols.push(m);
  else if (o.cols === 'year') for (let y = +o.from.slice(0, 4); y <= +o.to.slice(0, 4); y++) cols.push(String(y));
  else cols.push('');
  const cut = o.cols === 'month' ? 7 : o.cols === 'year' ? 4 : 0, sign = o.show === 'spent' ? -1 : 1;
  for (const t of h.txns) {
    if (t.date < o.from || t.date > o.to || o.accts && o.accts.length && !o.accts.includes(t.acct)) continue;
    for (const p of partsOf(t)) {
      const c = h.cat[p.cat], kind = c ? c.kind : p.amt > 0 ? 'income' : 'expense';
      if (kind === 'transfer' || o.show === 'spent' && kind !== 'expense' || o.show === 'income' && kind !== 'income') continue;
      if (o.cats && o.cats.length && !o.cats.includes(p.cat)) continue;
      const k = label(t, p), col = t.date.slice(0, cut);
      if (!by.has(k)) by.set(k, {});
      by.get(k)[col] = (by.get(k)[col] || 0) + sign * p.amt;
    }
  }
  const rows = [...by].map(([name, v]) => { const cells = cols.map(c => v[c] || 0); return { name, cells, total: cells.reduce((a, b) => a + b, 0) }; }).sort((a, b) => b.total - a.total);
  return { cols: cols.map(c => (cut === 7 ? longMonth(c) : c || 'Total')), rows, totals: cols.map((_, i) => rows.reduce((s, r) => s + r.cells[i], 0)), total: rows.reduce((s, r) => s + r.total, 0) };
}

// A cell that starts like a formula is quoted, so opening the file in a spreadsheet cannot run it.
export const csv = rows => rows.map(r => r.map(v => {
  let s = String(v == null ? '' : v);
  if (typeof v !== 'number' && /^[=+\-@\t]/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(',')).join('\r\n');

// Money in, money out and spending by group for each of the last few months, in one pass.
export function trend(h, months, today) {
  const at = {}, out = Array.from({ length: months }, (_, i) => { const m = addMonths(today.slice(0, 7), i - months + 1); return (at[m] = { month: m, got: 0, spent: 0, groups: {} }); });
  for (const t of h.txns) {
    const m = at[t.date.slice(0, 7)]; if (!m || t.date > today) continue;
    for (const p of partsOf(t)) {
      const c = h.cat[p.cat]; if (c && c.kind === 'transfer') continue;
      if (c && c.kind === 'income') { m.got += p.amt; continue; }
      const g = c ? c.group || '' : 'none'; m.spent -= p.amt; m.groups[g] = (m.groups[g] || 0) - p.amt;
    }
  }
  return out;
}
// What had been spent by each day of a month, from the 1st on.
export function pace(h, month, through) {
  const end = monthEnd(month + '-01'), days = Array(+(through < end ? through : end).slice(8)).fill(0);
  for (const t of h.txns) if (t.date.slice(0, 7) === month && t.date <= through) for (const p of partsOf(t)) { const c = h.cat[p.cat]; if (!c || c.kind === 'expense') days[+t.date.slice(8) - 1] -= p.amt; }
  let sum = 0; return days.map(v => (sum += v));
}
