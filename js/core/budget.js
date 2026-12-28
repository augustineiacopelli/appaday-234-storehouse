// The budget plan. A plan version is { start, income, surplus, lines: { categoryId: number } }.
// Committed lines are monthly cents. Discretionary lines are a fraction of the version's annual income.
// Each version runs to the day before the next one starts, and the last one runs on until replaced,
// across New Year. There is no rollover step and no limit on versions.
import { addDays, addMonths, dayNum, daysInYear, monthEnd, monthStart, yearStart } from './dates.js';
import { median } from './money.js';
import { netByCat } from './ledger.js';
import { planOf } from './household.js';

export function versionDays(versions, a, b) {
  const v = versions.slice().sort((x, y) => (x.start < y.start ? -1 : 1));
  return v.map((x, i) => {
    const end = v[i + 1] ? addDays(v[i + 1].start, -1) : '9999-12-31';
    const lo = x.start > a ? x.start : a, hi = end < b ? end : b;
    return { v: x, days: hi < lo ? 0 : dayNum(hi) - dayNum(lo) + 1 };
  });
}
export const versionOn = (versions, date) => { const s = versionDays(versions, date, date).find(x => x.days); return s ? s.v : null; };
export const annualLine = (cat, v) => {
  const n = v.lines && v.lines[cat.id] || 0;
  return cat.type === 'committed' ? n * 12 : n * v.income;
};
function prorated(plan, a, b, yearly) {
  const spans = versionDays(plan.versions, a, b);
  return Math.round(spans.reduce((s, x) => s + yearly(x.v) * x.days, 0) / daysInYear(+b.slice(0, 4)));
}
export function monthBudget(cat, plan, today) {
  if (cat.type === 'committed' && plan.fullMonth) {
    const v = versionOn(plan.versions, today);
    return v ? Math.round(annualLine(cat, v) / 12) : 0;
  }
  return prorated(plan, monthStart(today), today, v => annualLine(cat, v));
}
export const quarterStart = d => `${d.slice(0, 5)}${String(Math.floor((+d.slice(5, 7) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
const quarterBudget = (cat, plan, date) => prorated(plan, quarterStart(date), date, v => annualLine(cat, v));
export const yearBudget = (cat, plan, today) => prorated(plan, yearStart(today), today, v => annualLine(cat, v));

// Unspent (or overspent) money a rollover category brings into this month, from earlier months of the same year.
export function carried(h, cat, today) {
  if (!cat.roll || !h.plans.length) return 0;
  const plan = planOf(h), first = h.plans[0].start;
  let sum = 0;
  for (let m = yearStart(today).slice(0, 7); m < today.slice(0, 7); m = addMonths(m, 1)) {
    const end = monthEnd(m + '-01');
    if (end < first) continue;
    sum += monthBudget(cat, plan, end) + (netByCat(h.txns, m + '-01', end)[cat.id] || 0);
  }
  return sum;
}

// Actual against budget. view is 'month', 'quarter' or 'year'; date is today, or the last day of an earlier one.
export function budgetTable(h, view, date) {
  const plan = planOf(h), [begin, budgetOf] = { month: [monthStart, monthBudget], quarter: [quarterStart, quarterBudget], year: [yearStart, yearBudget] }[view], from = begin(date);
  const net = netByCat(h.txns, from, date), groups = [], known = {};
  for (const g of h.groups.concat({ id: '', name: 'Other' })) {
    const cats = h.cats.filter(c => c.kind === 'expense' && (h.groups.some(x => x.id === c.group) ? c.group : '') === g.id).map(c => {
      known[c.id] = true;
      const carry = view === 'month' ? carried(h, c, date) : 0;
      return { cat: c, spent: -(net[c.id] || 0), carry, budget: budgetOf(c, plan, date) + carry };
    }).filter(r => r.spent || r.budget || !r.cat.closed);
    if (cats.length) groups.push({ id: g.id, name: g.name, cats, spent: cats.reduce((s, r) => s + r.spent, 0), budget: cats.reduce((s, r) => s + r.budget, 0) });
  }
  const income = h.cats.filter(c => c.kind === 'income').map(c => ({ cat: c, got: net[c.id] || 0 })).filter(r => r.got || !r.cat.closed);
  h.cats.forEach(c => { known[c.id] = true; });
  // No category yet, or one that no longer exists. Shown on its own line and counted as spending when money went out.
  let loose = 0;
  for (const id in net) if (!known[id]) loose -= net[id];
  return { from, to: date, groups, income, loose,
    spent: groups.reduce((s, g) => s + g.spent, 0) + Math.max(0, loose), budget: groups.reduce((s, g) => s + g.budget, 0),
    got: income.reduce((s, r) => s + r.got, 0), planned: prorated(plan, from, date, v => v.income) };
}

// Does a plan version add up? left is what remains after spending and planned surplus.
export function planCheck(v, cats, tolerance) {
  let committed = 0, discretionary = 0;
  cats.filter(c => c.kind === 'expense').forEach(c => { if (c.type === 'committed') committed += annualLine(c, v); else discretionary += annualLine(c, v); });
  const left = Math.round(v.income - committed - discretionary - (v.surplus || 0));
  return { committed, discretionary: Math.round(discretionary), left, ok: Math.abs(left) <= tolerance };
}

// A suggested monthly amount for a committed category, from up to 12 complete months.
export function suggestCommitted(h, catId, today) {
  const first = h.txns.length ? h.txns[0].date.slice(0, 7) : null, months = [];
  for (let k = 12; k >= 1; k--) { const m = addMonths(today.slice(0, 7), -k); if (first && m >= first) months.push(m); }
  const n = months.length;
  const spent = months.map(m => Math.max(0, -(netByCat(h.txns, m + '-01', monthEnd(m + '-01'))[catId] || 0)));
  const hits = spent.filter(x => x >= 50), round = c => Math.round(c / 100) * 100;
  if (!hits.length) return { amount: 0, basis: n ? `No spending in the last ${n} complete months` : 'No complete month of history yet' };
  if (hits.length >= Math.ceil(0.75 * n)) return { amount: round(median(hits.slice(-3))), basis: `Regular: charged in ${hits.length} of ${n} months, middle of the last three` };
  return { amount: round(spent.reduce((a, b) => a + b, 0) / n), basis: `Now and then: charged in ${hits.length} of ${n} months, total spread evenly` };
}
