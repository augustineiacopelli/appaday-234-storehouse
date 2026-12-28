// The quarter and year reports: one page that reads well on a screen, on paper and as an email.
import { HELP } from './help.js';
import { btn, crumbs, download, field, go, h, head, panel, row, rows, toast } from './parts.js';
import { columns } from './charts.js';
import { send, show } from './morning.js';
import { db, isSample, today, view } from '../state.js';
import { csv } from '../core/reports.js';
import { planWords, renderRecap } from '../core/email.js';
import { buildRecap, due, isKey, periods, quarterKey, versus } from '../core/recap.js';
import { usd } from '../core/money.js';

let busy = false;
async function mail(key) {
  busy = true; view.redraw();
  try { const r = await send('recap', { key }); toast(`Sent to ${r.to}`); } catch (e) { toast(e.message); }
  busy = false; view.redraw();
}
const kept = (got, spent) => `${usd(Math.abs(got - spent), true)} ${got >= spent ? 'kept' : 'overspent'}`;
const sheet = r => csv([['Group', 'Category', 'Spent', 'Planned'], ...r.groups.flatMap(g => [[g.name, '', g.spent / 100, g.budget / 100], ...g.cats.map(c => [g.name, c.name, c.spent / 100, c.budget / 100])])]);

export function recap({ p } = {}) {
  const H = db.h, d = today(), list = periods(H, d), key = isKey(p) && list.some(x => x.key === p) ? p : due(H, d)[0] || quarterKey(d), r = buildRecap(H, key, d, { url: location.origin + location.pathname });
  const pick = field({ k: 'period', label: 'Quarter or year', type: 'select', help: HELP.recap.period, options: list.map(x => [x.key, x.name + (x.to > d ? ' so far' : '')]) }, key, el => { location.hash = '#/recap?p=' + el.value; }).wrap;
  const top = [crumbs('Reports', '#/reports'), head(r.title, btn('Print', () => print(), 'small no-print'), btn('CSV', () => download(`storehouse-${key}.csv`, sheet(r), 'text/csv'), 'small no-print')), h('section', { class: 'panel no-print' }, pick)];
  if (r.empty) return h('div', null, top, panel('Nothing in this period yet', 'Import a file that covers it and this page fills in.', h('div', { class: 'btns' }, go('Import a file', '#/import', 'main'))));
  return h('div', null, top,
    h('section', { class: 'panel' }, h('h2', { style: 'font-size:28px;margin:0' }, r.lead), h('p', { class: 'soft' }, r.when + '.'), r.notes.map(n => h('p', { class: 'warn' }, n)),
      rows(row('Came in', usd(r.got)), row('Spent', usd(r.spent), r.plan ? `${usd(Math.abs(r.plan.gap), true)} ${r.plan.gap > 0 ? 'over' : 'under'} the ${usd(r.plan.budget, true)} planned` : ''), row(r.kept >= 0 ? 'Kept' : 'Overspent', usd(Math.abs(r.kept)), r.rate === null ? '' : `${r.rate}% of what came in`, 'total'),
        r.net && row('Net worth', usd(r.net.to), `${versus(r.net.to, r.net.from).replace(/^./, c => c.toUpperCase())} since ${r.net.since}`))),
    h('div', { class: 'cols' }, panel('Month by month', '', columns(r.months.map(m => ({ month: m.month, a: m.got, b: m.spent })), { label: 'Money in and out by month', names: ['In', 'Out'], half: true }), rows(r.months.map(m => row(m.name, usd(m.spent, true), `${usd(m.got, true)} in, ${kept(m.got, m.spent)}`)))),
      h('div', null, r.past.length > 0 && panel('Compared with before', '', rows(r.past.map(x => row(x.name, usd(x.spent, true), `${usd(x.got, true)} in, ${kept(x.got, x.spent)}. Spending is ${versus(r.spent, x.spent)}.`)))),
        r.moved.length > 0 && panel('What changed most', `Against ${r.base}.`, rows(r.moved.map(c => row(c.name, usd(c.now, true), `${usd(c.was, true)} before, so ${versus(c.now, c.was)}`)))))),
    panel(r.plan ? 'Spending against the plan' : 'Where it went', r.base ? `"Before" is ${r.base}. Open a group to see its categories.` : 'Open a group to see its categories.', r.groups.map(g => h('details', null, h('summary', null, h('span', { style: 'flex:1' }, g.name, h('span', { class: 'soft', style: 'display:block;font-weight:400' }, planWords(g))), h('span', null, usd(g.spent, true))), g.cats.length ? rows(g.cats.map(c => row(c.name, usd(c.spent), c.budget > 0 ? `${usd(c.budget, true)} planned` : ''))) : h('p', { class: 'soft' }, 'Sort these under Review.')))),
    r.big.length > 0 && panel('Largest one-time purchases', 'Leaves out anyone you paid three times or more.', rows(r.big.map(x => row(x.desc, usd(x.amt), `${x.date}, ${x.cat}`)))),
    h('section', { class: 'panel no-print' }, h('h2', null, 'By email'), h('p', { class: 'soft' }, 'With the morning email on, this report also goes out when the quarter or year is over.'), h('div', { class: 'btns' }, btn('See it as an email', () => show(renderRecap(r).html, 'The report as an email')), H.set.worker && !isSample() ? btn(busy ? 'Sending...' : 'Email it to me', () => mail(key), '', { disabled: busy }) : go('Set up the email', '#/email'))));
}
