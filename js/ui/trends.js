// The charts page: this month, the last year, and where the money goes.
import { crumbs, field, go, h, head, panel, seg } from './parts.js';
import { bal, db, today, view } from '../state.js';
import { barList, columns, lineChart, paceChart } from './charts.js';
import { pace, trend } from '../core/reports.js';
import { budgetTable } from '../core/budget.js';
import { cashAhead } from '../core/report.js';
import { mainAcct, netSeries } from '../core/balances.js';
import { usd } from '../core/money.js';
import { addDays, addMonths, longMonth, monthEnd, shortDate } from '../core/dates.js';

export function charts() {
  const H = db.h, d = today(), m = d.slice(0, 7), lm = addMonths(m, -1), v = view.charts || (view.charts = { span: 'month', group: '' });
  if (!H.txns.length) return h('div', null, crumbs('Home', '#/home'), head('Charts'), panel('Nothing to draw yet', 'Import a file from your bank and this page fills in.', h('div', { class: 'btns' }, go('Import a file', '#/import', 'main'))));
  const all = trend(H, 12, d), begun = H.txns[0].date.slice(0, 7), months = all.filter(x => x.month >= begun), now = pace(H, m, d), was = pace(H, lm, monthEnd(lm + '-01')), then = was[Math.min(now.length, was.length) - 1] || 0, spent = now[now.length - 1];
  const gap = spent - then, full = months.slice(0, -1), kept = full.reduce((n, x) => n + x.got - x.spent, 0), net = netSeries(H, bal(), addDays(d, -365), d).map(p => ({ date: p.date, v: p.net })), ahead = cashAhead(H, bal(), d, 45), plan = H.plans.length ? budgetTable(H, 'month', d) : null;
  const pick = { month: [m], last: [lm], year: months.map(x => x.month) }[v.span], names = Object.fromEntries(H.groups.map(g => [g.id, g.name]).concat([['', 'Other'], ['none', 'No category yet']])), sums = {};
  all.filter(x => pick.includes(x.month)).forEach(x => Object.entries(x.groups).forEach(([g, c]) => { sums[g] = (sums[g] || 0) + c; }));
  const where = Object.entries(sums).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]), group = v.group && names[v.group] ? v.group : (where[0] || [''])[0], one = months.map(x => ({ month: x.month, a: x.groups[group] || 0 })), avg = full.length ? Math.round(full.reduce((n, x) => n + (x.groups[group] || 0), 0) / full.length) : 0;
  return h('div', null, crumbs('Home', '#/home'), head('Charts', go('Reports', '#/reports', 'small')), h('div', { class: 'cols' },
    h('div', null,
      panel(gap > 0 ? `${usd(gap, true)} more than this point last month` : `${usd(-gap, true)} less than this point last month`, `${usd(spent, true)} spent by ${shortDate(d)}.${plan && plan.budget ? ` The plan allows ${usd(plan.budget, true)} by now.` : ''}`, paceChart(now, was, { label: 'Spending so far this month', names: [longMonth(m), longMonth(lm)], half: true })),
      h('section', { class: 'panel' }, h('h2', null, 'Where it went'), h('div', { class: 'gap' }, seg('Period', { month: 'This month', last: 'Last month', year: '12 months' }, v.span, k => { v.span = k; view.redraw(); })), where.length ? barList(where.map(([g, c]) => ({ name: names[g] || 'Other', v: c }))) : h('p', { class: 'gap' }, 'No spending yet.')),
      ahead && panel(`${mainAcct(H).name}, next 6 weeks`, `Lowest ${usd(ahead.low.bal, true)} on ${shortDate(ahead.low.date)}, from your bills, paychecks and everyday spending.`, lineChart([{ date: d, v: ahead.start }, ...ahead.rows.map(r => ({ date: r.date, v: r.bal }))], { label: 'Expected checking balance', zero: true, mark: 1 + ahead.rows.indexOf(ahead.low), half: true }))),
    h('div', null,
      panel(full.length ? `${usd(Math.abs(kept), true)} ${kept >= 0 ? 'kept' : 'overspent'} over ${full.length} full ${full.length === 1 ? 'month' : 'months'}` : 'Money in and out', 'Income against spending. Transfers between your own accounts are left out.', columns(months.map(x => ({ month: x.month, a: x.got, b: x.spent })), { label: 'Money in and out by month', names: ['In', 'Out'], half: true })),
      h('section', { class: 'panel' }, h('h2', null, `${names[group] || 'Spending'}, month by month`), h('p', { class: 'soft' }, avg ? `${usd(avg, true)} in an average full month.` : ''), h('div', { class: 'gap' }, field({ k: 'group', label: 'Group', type: 'select', options: H.groups.map(g => [g.id, g.name]).concat([['none', 'No category yet']]) }, group, el => { v.group = el.value; view.redraw(); }).wrap), columns(one, { label: `${names[group]} by month`, names: ['Spent'], half: true })),
      net.length > 1 && panel('Net worth, last 12 months', `${usd(net[net.length - 1].v, true)} today.`, lineChart(net, { label: 'Net worth over 12 months', half: true })))));
}
