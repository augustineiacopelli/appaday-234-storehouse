import { HELP } from './help.js';
import { h, panel, row, rows, go, btn, linkBtn, meter, money } from './parts.js';
import { arrange, arrangeButton, arranging, deck } from './cards.js';
import { chartCards } from './trends.js';
import { db, bal, report, isSample, sync, today } from '../state.js';
import { usd } from '../core/money.js';
import { fullDate } from '../core/dates.js';
import { catLabel } from '../core/report.js';
import { findSubs } from '../core/subs.js';
import { due, span } from '../core/recap.js';
import { goalStatus } from '../core/review.js';
import { setupCard } from './welcome.js';
import { dailyCard } from './daily.js';
import { aiReady, summarize, whatIsSent } from './summary.js';

const fig = (label, big, small, href) => h('div', { class: 'fig' }, h('a', { href }, h('span', { class: 'soft' }, label), h('b', null, big), h('span', { class: 'soft' }, small)));
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;

const FIRST = { top: ['figures'], left: ['review', 'over', 'subs', 'flags'], right: ['ai', 'bills', 'goals'], bottom: ['net'] };

// Every card this page brings. Each is drawn only where it is shown.
export function homeCards() {
  const H = db.h, r = report(), d = today(), up = r.net.now - r.net.was, ai = db.get('ai');
  return {
    figures: { name: 'Key figures', zone: 'top', draw: () => h('section', { class: 'panel', 'aria-label': 'Key figures' }, h('div', { class: 'figs' },
      fig(r.checking.name || 'Checking', usd(r.checking.now, true), `28-day average ${usd(r.checking.avg, true)}`, '#/accounts'),
      fig('Net worth', usd(r.net.now, true), r.net.since ? `${up >= 0 ? 'Up' : 'Down'} ${usd(Math.abs(up), true)} since ${r.net.since}` : 'All accounts together', '#/accounts'),
      fig('Quick cash', usd(r.quick, true), 'Accounts marked as easy to reach', '#/accounts')),
      h('details', { class: 'gap' }, h('summary', null, 'What do these mean?'), h('p', { class: 'soft prose' }, 'The 28-day average is about what checking has held at its lowest each day over the last four weeks, so one payday does not make it look better than it is.'), h('p', { class: 'soft prose gap' }, h('b', null, 'Net worth. '), HELP.acct.worth), h('p', { class: 'soft prose gap' }, h('b', null, 'Quick cash. '), HELP.acct.cash))) },
    review: { name: 'Transactions to sort', draw: () => panel(r.review.length ? `${n(r.review.length, 'transaction needs', 'transactions need')} a look` : 'Everything is sorted', r.review.length ? '' : `Transactions run through ${r.asOf.txns}.`, r.review.length > 0 && [rows(r.review.slice(0, 4).map(x => row(x.desc, money(x.amt), `${x.date}, ${x.why}`))), h('div', { class: 'btns' }, go('Sort these', '#/review', 'main'), go('Import a file', '#/import'))] || h('div', { class: 'btns' }, go('Import a file', '#/import'))) },
    over: { name: 'Groups over plan', draw: () => r.month.budget > 0 && panel(r.over.length ? `${n(r.over.length, 'group is', 'groups are')} over plan` : 'Every group is within plan', `Month to date. ${n(r.withinCount, 'other group is', 'other groups are')} within plan.`, r.over.slice(0, 5).map(g => h('div', { class: 'gap' }, h('div', { class: 'title' }, h('h3', { style: 'flex:1' }, g.name), h('b', { class: 'bad' }, `${usd(g.spent - g.budget, true)} over`)), meter(g.spent, g.budget), h('span', { class: 'soft' }, `${usd(g.spent, true)} of ${usd(g.budget, true)}. Year: ${usd(g.ySpent, true)} of ${usd(g.yBudget, true)}.`))), h('div', { class: 'btns' }, go('See the budget', '#/budget'))) },
    subs: { name: 'Subscriptions to check', draw: () => { const f = findSubs(H, d); return f.alerts.length > 0 && panel(`${n(f.alerts.length, 'subscription', 'subscriptions')} worth checking`, `${f.count} active, ${usd(Math.round(f.yearly / 12))} a month.`, rows(f.alerts.slice(0, 3).map(a => row(a.name, null, a.text))), h('div', { class: 'btns' }, go('See subscriptions', '#/subs'))); } },
    flags: { name: 'Spending to watch', draw: () => r.flags.length > 0 && panel('Spending to watch', '', rows(r.flags.map(f => row(f.name, h('b', { class: f.red ? 'bad' : 'warn' }, usd(f.total, true)), `${f.red ? 'Past the limit' : 'Getting close'}: limit ${usd(f.limit, true)}, ${n(f.count, 'purchase', 'purchases')} in 28 days. For ${f.who}.`)))) },
    ai: { name: 'What stands out, by Claude', zone: 'right', draw: () => (ai || aiReady() || isSample()) && panel(isSample() ? 'What stands out (sample)' : 'What stands out', ai ? `Written by Claude for ${fullDate(ai.date)}.` : 'Claude can read the month and say what matters in a few sentences.', ai && h('p', { class: 'prose' }, ai.summary), ai && ai.actions.length > 0 && h('div', { class: 'gap' }, h('h3', null, 'Worth doing'), rows(ai.actions.map(a => row(a)))), h('div', { class: 'btns' }, isSample() ? h('span', { class: 'soft' }, 'This one was written for the sample. With your own data, Claude writes it from your figures.') : [btn(ai ? 'Write a new one' : 'Write a summary', e => summarize(e.target)), linkBtn('What is sent?', whatIsSent)])) },
    bills: { name: 'Coming up', zone: 'right', draw: () => r.bills.length > 0 && panel('Coming up', r.low ? `Checking should stay above ${usd(r.low.bal, true)} through ${r.low.through}, with the low on ${r.low.date}.` : '', rows(r.bills.slice(0, 6).map(b => row(b.name, money(b.amt), b.date))), h('div', { class: 'btns' }, go('Bills and forecast', '#/bills'))) },
    goals: { name: 'Savings goals', zone: 'right', draw: () => H.goals.length > 0 && panel('Savings goals', '', H.goals.map(g => { const s = goalStatus(g, bal(), d); return h('div', { class: 'gap' }, h('div', { class: 'title' }, h('h3', { style: 'flex:1' }, g.name), h('span', null, s.done ? 'Reached' : `${Math.round(s.share * 100)}%`)), meter(s.have, g.target), h('span', { class: 'soft' }, `${usd(s.have, true)} of ${usd(g.target, true)}`)); }), h('div', { class: 'btns' }, go('Goals', '#/goals'))) },
    recent: { name: 'Latest transactions', draw: () => H.txns.length > 0 && panel('Latest transactions', '', rows(H.txns.slice(-6).reverse().map(t => row(t.desc, money(t.amt), `${fullDate(t.date)}, ${catLabel(H, t)}`))), h('div', { class: 'btns' }, go('See them all', '#/activity'))) },
    balances: { name: 'Balances', zone: 'right', draw: () => r.where.length > 0 && panel('Balances', '', r.where.map(g => h('div', { class: 'gap' }, h('div', { class: 'title' }, h('h3', { style: 'flex:1' }, g.name), g.rows.length > 1 && h('b', null, usd(g.total))), rows(g.rows.map(b => row(b.name, usd(b.cents), b.note))))), h('div', { class: 'btns' }, go('Accounts', '#/accounts'))) }
  };
}
export function home() {
  const H = db.h, r = report(), gap = r.month.spent - r.month.budget;
  if (!H.txns.length && !H.bals.length) return h('div', null, setupCard(), panel('Nothing to show yet', 'Add an account and import a file from your bank. This page then shows how the month stands, your checking balance and your net worth.', h('div', { class: 'btns' }, go('Add an account', '#/accounts', 'main'), go('Import a bank file', '#/import'))));
  const cards = { ...homeCards(), ...chartCards() };
  if (arranging('home')) return arrange('home', 'Home', cards, FIRST);
  const ready = due(H, today()), lead = !r.month.budget ? `${usd(r.month.spent, true)} spent so far this month` : gap > 0 ? `${usd(gap, true)} over the plan so far this month` : `${usd(-gap, true)} under the plan so far this month`;
  return h('div', null,
    h('div', { class: 'lead' }, h('div', { class: 'title' }, h('p', { class: 'soft', style: 'flex:1' }, r.date), arrangeButton('home', 'small onlead')), h('h1', { tabindex: '-1' }, lead), r.month.budget > 0 && h('p', { class: 'soft gap' }, `${usd(r.month.spent, true)} spent of ${usd(r.month.budget, true)} planned to today`)),
    dailyCard(),
    r.asOf.behind > 0 && h('section', { class: 'panel' }, h('p', null, h('b', null, `The newest transaction is from ${r.asOf.txns}. `), 'Anything spent since then is not counted yet, so the month may look better than it is.'), h('div', { class: 'btns' }, go('Import a file', '#/import', 'main'))),
    ready.length > 0 && h('section', { class: 'panel' }, h('p', null, h('b', null, `Your ${ready.map(k => span(k).name).join(' and ')} ${ready.length > 1 ? 'reports are' : 'report is'} ready.`)), h('div', { class: 'btns' }, ready.map(k => go(`See ${span(k).name}`, '#/recap?p=' + k)))),
    setupCard(), deck('home', cards, FIRST), h('p', { class: 'soft', style: 'padding:0 16px 12px' }, `Transactions through ${r.asOf.txns}. Balances last entered ${r.asOf.balances}. ${sync.text}.`));
}
