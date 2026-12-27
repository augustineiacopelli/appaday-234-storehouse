import { h, panel, row, rows, go, btn, linkBtn, meter, money } from './parts.js';
import { lineChart } from './charts.js';
import { db, bal, report, isSample, sync, today } from '../state.js';
import { usd } from '../core/money.js';
import { addDays, fullDate } from '../core/dates.js';
import { netSeries } from '../core/balances.js';
import { goalStatus } from '../core/review.js';
import { setupCard } from './welcome.js';
import { aiReady, summarize, whatIsSent } from './summary.js';

const fig = (label, big, small, href) => h('div', { class: 'fig' }, h('a', { href }, h('span', { class: 'soft' }, label), h('b', null, big), h('span', { class: 'soft' }, small)));
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;

export function home() {
  const H = db.h, r = report(), d = today(), gap = r.month.spent - r.month.budget;
  if (!H.txns.length && !H.bals.length) return h('div', null, setupCard(), panel('Nothing to show yet', 'Add an account and import a file from your bank. This page then shows how the month stands, your checking balance and your net worth.', h('div', { class: 'btns' }, go('Add an account', '#/accounts', 'main'), go('Import a bank file', '#/import'))));
  const lead = !r.month.budget ? `${usd(r.month.spent, true)} spent so far this month` : gap > 0 ? `${usd(gap, true)} over the plan so far this month` : `${usd(-gap, true)} under the plan so far this month`;
  const up = r.net.now - r.net.was, ai = db.get('ai'), series = netSeries(H, bal(), addDays(d, -365), d).map(p => ({ date: p.date, v: p.net }));
  return h('div', null,
    h('div', { class: 'lead' }, h('p', { class: 'soft' }, r.date), h('h1', { tabindex: '-1' }, lead), r.month.budget > 0 && h('p', { class: 'soft gap' }, `${usd(r.month.spent, true)} spent of ${usd(r.month.budget, true)} planned to today`)),
    h('section', { class: 'panel', 'aria-label': 'Key figures' }, h('div', { class: 'figs' },
      fig(r.checking.name || 'Checking', usd(r.checking.now, true), `28-day average ${usd(r.checking.avg, true)}`, '#/accounts'),
      fig('Net worth', usd(r.net.now, true), r.net.since ? `${up >= 0 ? 'Up' : 'Down'} ${usd(Math.abs(up), true)} since ${r.net.since}` : 'All accounts together', '#/accounts'),
      fig('Quick cash', usd(r.quick, true), 'Checking, savings and cash', '#/accounts'))),
    setupCard(),
    h('div', { class: 'cols' },
      h('div', null,
        panel(r.review.length ? `${n(r.review.length, 'transaction needs', 'transactions need')} a look` : 'Everything is sorted', r.review.length ? '' : `Transactions run through ${r.asOf.txns}.`, r.review.length > 0 && [rows(r.review.slice(0, 4).map(x => row(x.desc, money(x.amt), `${x.date}, ${x.why}`))), h('div', { class: 'btns' }, go('Sort these', '#/review', 'main'), go('Import a file', '#/import'))] || h('div', { class: 'btns' }, go('Import a file', '#/import'))),
        r.month.budget > 0 && panel(r.over.length ? `${n(r.over.length, 'group is', 'groups are')} over plan` : 'Every group is within plan', `Month to date. ${n(r.withinCount, 'other group is', 'other groups are')} within plan.`, r.over.slice(0, 5).map(g => h('div', { class: 'gap' }, h('div', { class: 'title' }, h('h3', { style: 'flex:1' }, g.name), h('b', { class: 'bad' }, `${usd(g.spent - g.budget, true)} over`)), meter(g.spent, g.budget), h('span', { class: 'soft' }, `${usd(g.spent, true)} of ${usd(g.budget, true)}. Year: ${usd(g.ySpent, true)} of ${usd(g.yBudget, true)}.`))), h('div', { class: 'btns' }, go('See the budget', '#/budget'))),
        r.flags.length > 0 && panel('Spending to watch', '', rows(r.flags.map(f => row(f.name, h('b', { class: f.red ? 'bad' : 'warn' }, usd(f.total, true)), `${f.red ? 'Past the limit' : 'Getting close'}: limit ${usd(f.limit, true)}, ${n(f.count, 'purchase', 'purchases')} in 28 days. For ${f.who}.`))))),
      h('div', null,
        (ai || aiReady() || isSample()) && panel(isSample() ? 'What stands out (sample)' : 'What stands out', ai ? `Written by Claude for ${fullDate(ai.date)}.` : 'Claude can read the month and say what matters in a few sentences.', ai && h('p', { class: 'prose' }, ai.summary), ai && ai.actions.length > 0 && h('div', { class: 'gap' }, h('h3', null, 'Worth doing'), rows(ai.actions.map(a => row(a)))), h('div', { class: 'btns' }, isSample() ? h('span', { class: 'soft' }, 'This one was written for the sample. With your own data, Claude writes it from your figures.') : [btn(ai ? 'Write a new one' : 'Write a summary', e => summarize(e.target)), linkBtn('What is sent?', whatIsSent)])),
        r.bills.length > 0 && panel('Coming up', r.low ? `Checking should stay above ${usd(r.low.bal, true)} through ${r.low.through}, with the low on ${r.low.date}.` : '', rows(r.bills.slice(0, 6).map(b => row(b.name, money(b.amt), b.date))), h('div', { class: 'btns' }, go('Bills and forecast', '#/bills'))),
        H.goals.length > 0 && panel('Savings goals', '', H.goals.map(g => { const s = goalStatus(g, bal(), d); return h('div', { class: 'gap' }, h('div', { class: 'title' }, h('h3', { style: 'flex:1' }, g.name), h('span', null, s.done ? 'Reached' : `${Math.round(s.share * 100)}%`)), meter(s.have, g.target), h('span', { class: 'soft' }, `${usd(s.have, true)} of ${usd(g.target, true)}`)); }), h('div', { class: 'btns' }, go('Goals', '#/goals')))),
      series.length > 1 && h('section', { class: 'panel wide' }, h('h2', null, 'Net worth, last 12 months'), lineChart(series, { label: 'Net worth over 12 months' }), h('div', { class: 'btns' }, go('All charts', '#/charts')))),
    h('p', { class: 'soft', style: 'padding:0 16px 12px' }, `Transactions through ${r.asOf.txns}. Balances last entered ${r.asOf.balances}. ${sync.text}.`));
}
