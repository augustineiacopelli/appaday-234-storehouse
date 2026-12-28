// Quarter and year reports: how a period went, once it is over. The page and the email both read this one object.
// A period is named by its key: '2026-Q4' or '2026'.
import { addDays, addMonths, dayNum, fullDate, longMonth, monthEnd, shortDate } from './dates.js';
import { usd } from './money.js';
import { partsOf } from './ledger.js';
import { catName } from './household.js';
import { budgetTable } from './budget.js';
import { payee } from './subs.js';
import { balances, netSeries } from './balances.js';

const NTH = ['1st', '2nd', '3rd', '4th'];
export const quarterKey = d => `${d.slice(0, 4)}-Q${Math.ceil(+d.slice(5, 7) / 3)}`;
export const isKey = k => /^\d{4}(-Q[1-4])?$/.test(String(k));
export function span(key) {
  const y = key.slice(0, 4), q = +key.slice(6);
  if (!q) return { key, year: true, from: y + '-01-01', to: y + '-12-31', name: y };
  const from = `${y}-${String(q * 3 - 2).padStart(2, '0')}-01`;
  return { key, year: false, from, to: monthEnd(addMonths(from, 2) + '-01'), name: `${NTH[q - 1]} quarter ${y}` };
}
// The same quarter or year, this many years earlier, and the quarter just before.
const yearsBack = (key, n) => `${+key.slice(0, 4) - n}${key.slice(4)}`;
const before = key => (key.length === 4 ? yearsBack(key, 1) : quarterKey(addDays(span(key).from, -1)));

// Every period with something in it, newest first, years ahead of their quarters.
export function periods(h, today) {
  const first = h.txns.length ? h.txns[0].date : today, out = [];
  for (let y = +today.slice(0, 4); y >= +first.slice(0, 4); y--) {
    out.push(span(String(y)));
    for (let q = 4; q; q--) { const s = span(`${y}-Q${q}`); if (s.from <= today && s.to >= first) out.push(s); }
  }
  return out;
}

// Reports that are ready to read on this day. A period's last purchases arrive with the next imports, so its report waits
// until transactions from after it are in, or ten days at most. After fifteen it is old news.
export function due(h, today) {
  const first = h.txns.length ? h.txns[0].date : '', ended = span(quarterKey(addDays(span(quarterKey(today)).from, -1))), age = dayNum(today) - dayNum(ended.to);
  if (!first || first > ended.to || age > 15 || age < 10 && !h.txns.some(t => t.date > ended.to && t.date <= today)) return [];
  return ended.key.endsWith('Q4') ? [ended.key.slice(0, 4), ended.key] : [ended.key];
}

function totals(h, from, to) {
  const months = [], at = {}, cats = {}; let got = 0, spent = 0;
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addMonths(m, 1)) months.push(at[m] = { month: m, name: longMonth(m), got: 0, spent: 0 });
  for (const t of h.txns) {
    if (t.date < from || t.date > to) continue;
    for (const p of partsOf(t)) {
      const c = h.cat[p.cat], kind = c ? c.kind : p.amt > 0 ? 'income' : 'expense', m = at[t.date.slice(0, 7)];
      if (kind === 'transfer') continue;
      if (kind === 'income') { got += p.amt; m.got += p.amt; } else { spent -= p.amt; m.spent -= p.amt; const k = c ? c.id : ''; cats[k] = (cats[k] || 0) - p.amt; }
    }
  }
  return { got, spent, kept: got - spent, months, cats };
}

export function buildRecap(h, key, today, opts = {}) {
  const s = span(key), soFar = s.to > today, to = soFar ? today : s.to, now = totals(h, s.from, to), first = h.txns.length ? h.txns[0].date : today, last = h.txns.length ? h.txns[h.txns.length - 1].date : '';
  // An unfinished period is compared with the same number of days of the earlier one.
  const compare = k => { const p = span(k), end = soFar ? addDays(p.from, dayNum(to) - dayNum(s.from)) : p.to, stop = end < p.to ? end : p.to; return first <= p.from ? { ...totals(h, p.from, stop), name: p.name + (soFar ? ' by this point' : '') } : null; };
  const was = compare(before(key)), ago = s.year ? null : compare(yearsBack(key, 1)), base = ago || was;
  const table = budgetTable(h, s.year ? 'year' : 'quarter', to), start = h.plans.length ? h.plans[0].start : '', planned = !!table.budget;
  const sum = (cats, ids) => ids.reduce((n, id) => n + (cats[id] || 0), 0);
  const groups = table.groups.map(g => ({ name: g.name, spent: g.spent, budget: g.budget, was: base ? sum(base.cats, h.cats.filter(c => c.kind === 'expense' && (h.groups.some(x => x.id === c.group) ? c.group : '') === g.id).map(c => c.id)) : null,
    cats: g.cats.filter(c => c.spent || c.budget).map(c => ({ name: c.cat.name, spent: c.spent, budget: c.budget })).sort((a, b) => b.spent - a.spent) })).filter(g => g.spent || g.budget).concat(now.cats[''] ? [{ name: 'No category yet', spent: now.cats[''], budget: 0, was: base ? base.cats[''] || 0 : null, cats: [] }] : []).sort((a, b) => b.spent - a.spent);
  const moved = base ? [...new Set([...Object.keys(now.cats), ...Object.keys(base.cats)])].filter(Boolean).map(id => ({ name: catName(h, id), now: now.cats[id] || 0, was: base.cats[id] || 0 })).filter(c => Math.abs(c.now - c.was) >= 2500).sort((a, b) => Math.abs(b.now - b.was) - Math.abs(a.now - a.was)).slice(0, 6) : [];
  const paid = t => partsOf(t).reduce((n, p) => { const c = h.cat[p.cat]; return (c ? c.kind === 'expense' : p.amt < 0) ? n - p.amt : n; }, 0);
  // A shop or bill paid three times or more is routine. What stands out in a quarter or a year is the rest.
  const mine = h.txns.filter(t => t.date >= s.from && t.date <= to), often = {}; mine.forEach(t => { const k = payee(t.desc); often[k] = (often[k] || 0) + 1; });
  const big = mine.filter(t => often[payee(t.desc)] < 3).map(t => ({ date: shortDate(t.date), desc: t.desc, cat: [...new Set(partsOf(t).map(p => catName(h, p.cat)))].join(', '), amt: paid(t) })).filter(t => t.amt > 0).sort((a, b) => b.amt - a.amt).slice(0, 8);
  const net = netSeries(h, balances(h), addDays(s.from, -1), to), a = net[0], z = net[net.length - 1];
  const notes = [];
  if (first > s.from) notes.push(`Storehouse has transactions from ${fullDate(first)} on, so this leaves out what came before.`);
  if (planned && start > s.from) notes.push(`Your plan begins on ${fullDate(start)}, so spending before then has nothing planned against it.`);
  if (last && last < to && dayNum(to) - dayNum(last) >= 5) notes.push(`The newest transaction is from ${fullDate(last)}. Anything after that is not counted yet.`);
  if (now.cats['']) notes.push(`${usd(Math.abs(now.cats['']), true)} has no category yet. Sort it under Review and this report updates.`);
  const title = soFar ? `${s.name} so far` : s.name;
  return { key, year: s.year, name: s.name, title, soFar, when: `${fullDate(s.from)} to ${fullDate(to)}`, household: h.set.household, url: opts.url || '', summaryOnly: !!h.set.email.summaryOnly,
    subject: `Storehouse: your ${s.name} report`, empty: !now.got && !now.spent,
    lead: now.kept >= 0 ? `${usd(now.kept, true)} kept` : `${usd(-now.kept, true)} more spent than came in`,
    got: now.got, spent: now.spent, kept: now.kept, rate: now.got > 0 && now.kept >= 0 ? Math.round(100 * now.kept / now.got) : null, months: now.months,
    past: [was, ago].filter(Boolean).map(p => ({ name: p.name, got: p.got, spent: p.spent, kept: p.kept })), base: base ? base.name : '',
    plan: planned ? { budget: table.budget, gap: table.spent - table.budget } : null, groups, moved, big, net: a && z.date > a.date ? { from: a.net, to: z.net, since: fullDate(a.date) } : null, notes };
}
// "up $40", "down $12" or "the same", for one figure beside an earlier one.
export const versus = (now, was) => (Math.abs(now - was) < 50 ? 'about the same' : `${now > was ? 'up' : 'down'} ${usd(Math.abs(now - was), true)}`);
