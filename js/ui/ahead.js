// Looking ahead: bills and the cash forecast, savings goals, debt payoff.
import { HELP } from './help.js';
import { ask, asked, askedTitle, btn, crumbs, editor, field, go, h, head, meter, money, openRow, panel, row, rows, seg, toast, linkBtn } from './parts.js';
import { lineChart } from './charts.js';
import { acctOptions, catOptions } from './txn.js';
import { db, bal, today, view } from '../state.js';
import { add } from '../data/db.js';
import { plain, toCents, usd } from '../core/money.js';
import { addDays, addMonths, fullDate, longMonth, shortDate, weekday } from '../core/dates.js';
import { EVERY, everyday, occurrences, suggestBills } from '../core/forecast.js';
import { cashAhead } from '../core/report.js';
import { mainAcct } from '../core/balances.js';
import { goalStatus } from '../core/review.js';
import { rates } from '../core/rates.js';
import { editAcct } from './accounts.js';
import { debtsOf, payoff } from '../core/debt.js';

const del = (r, name) => () => ask(`Delete ${name}?`, 'No transactions are affected.', 'Delete', () => db.save([{ id: r.id, set: { del: true } }], 'Deleted'), true);

// ---------- bills ----------
function editBill(b) {
  const start = b ? { ...b, dir: b.amt > 0 ? 'in' : 'out', amt: Math.abs(b.amt) } : { dir: 'out', every: 'month', next: today(), acct: (mainAcct(db.h) || {}).id };
  editor(b && b.id ? 'Edit' : 'Add a bill or paycheck', [{ k: 'name', label: 'Name', required: true }, { k: 'dir', label: 'Money', type: 'select', options: { out: 'Goes out', in: 'Comes in' } }, { k: 'amt', label: 'Amount', type: 'money', required: true }, { k: 'every', label: 'How often', type: 'select', options: EVERY }, { k: 'next', label: 'Any date it falls on', type: 'date', help: HELP.bill.next, required: true, hint: 'Later dates are counted from this one.' }, { k: 'until', label: 'Last date, if it ends', type: 'date', help: HELP.bill.until }, { k: 'acct', label: 'Paid from or into', type: 'select', help: HELP.bill.acct, options: acctOptions(start.acct, 'Not set') }, { k: 'cat', label: 'Category', type: 'select', help: HELP.bill.cat, options: catOptions(start.cat, 'Not set') }], start,
    async v => { const { dir, ...set } = v; set.amt = dir === 'in' ? set.amt : -set.amt; if (v.until && v.until < v.next) return 'The last date is before the first.'; await db.save([b && b.id ? { id: b.id, set } : add('bill', set)], 'Saved'); }, { remove: b && b.id && del(b, b.name) });
}
export function bills() {
  const H = db.h, d = today(), main = mainAcct(H), days = view.days || 45, f = cashAhead(H, bal(), d, days), found = suggestBills(H, d).filter(s => !(view.notBills || []).includes(s.name));
  const next = H.bills.flatMap(b => occurrences(b, d, addDays(d, days)).map(x => ({ d: x, b }))).sort((x, y) => (x.d < y.d ? -1 : 1));
  const auto = everyday(H, d), own = H.set.everyday != null;
  return h('div', null, crumbs('More', '#/more'), head('Bills and forecast', btn('Add', () => editBill(null), 'main small')),
    f ? h('section', { class: 'panel' }, askedTitle(f.low.bal < 0 ? `${main.name} may run short on ${shortDate(f.low.date)}` : `${main.name} should stay above ${usd(f.low.bal, true)}`, HELP.bill.forecast), h('p', { class: 'soft' }, `Lowest on ${fullDate(f.low.date)}. Today it is ${usd(f.start, true)}.`), h('div', { class: 'gap' }, seg('How far ahead', { 14: '2 weeks', 45: '6 weeks', 90: '3 months' }, String(days), k => { view.days = +k; view.redraw(); })),
      h('div', { class: 'gap' }, lineChart([{ date: d, v: f.start }, ...f.rows.map(r => ({ date: r.date, v: r.bal }))], { label: 'Expected checking balance', zero: true, mark: 1 + f.rows.indexOf(f.low) })),
      h('div', { class: 'gap title' }, h('span', { class: 'soft', style: 'flex:1;min-width:200px' }, `Everyday spending counts as ${usd(f.daily)} a day${own ? '' : ', the last 90 days\' average for things no bill covers'}.`), linkBtn('Change', () => editor('Everyday spending', [{ k: 'everyday', label: 'Amount a day', type: 'money', help: HELP.bill.everyday, hint: `Leave empty to use the 90-day average, ${usd(auto)} now.` }], { everyday: H.set.everyday }, v => { db.save([{ id: 'set', set: v }], 'Saved'); }))))
      : panel('Add a checking balance to see ahead', 'The forecast starts from today\'s checking balance.', h('div', { class: 'btns' }, go('Accounts', '#/accounts', 'main'))),
    found.length > 0 && panel('These look regular', 'Found in your own history. Nothing is added until you say so.', rows(found.slice(0, 8).map(s => h('li', { class: 'row' }, h('span', { class: 'l' }, s.name, h('span', { class: 'soft' }, `${usd(Math.abs(s.amt))} ${s.amt > 0 ? 'in' : 'out'}, ${EVERY[s.every].toLowerCase()}, next ${shortDate(s.next)}`)), h('span', { class: 'r' }, btn('Add', async () => { const { seen, ...b } = s; await db.save([add('bill', b)], 'Added'); toast(`${s.name} added`, 'Undo', () => db.undo()); }, 'small'), ' ', btn('No', () => { view.notBills = [...(view.notBills || []), s.name]; view.redraw(); }, 'small', { 'aria-label': `${s.name} is not a bill` })))))),
    panel(`Next ${days} days`, '', next.length ? rows(next.map(x => openRow(x.b.name, money(x.b.amt), `${weekday(x.d).slice(0, 3)}, ${shortDate(x.d)}`, () => editBill(x.b)))) : h('p', { class: 'soft' }, 'No bills or paychecks yet.')),
    H.bills.length > 0 && h('section', { class: 'panel' }, h('details', null, h('summary', null, `All bills and paychecks (${H.bills.length})`), rows(H.bills.slice().sort((a, b) => a.amt - b.amt).map(b => openRow(b.name, money(b.amt), EVERY[b.every] + (b.until ? `, until ${fullDate(b.until)}` : ''), () => editBill(b)))))));
}

// ---------- goals ----------
function editGoal(g) {
  editor(g ? 'Edit goal' : 'Add a goal', [{ k: 'name', label: 'What it is for', required: true }, { k: 'target', label: 'Amount to reach', type: 'money', required: true }, { k: 'by', label: 'By', type: 'date', help: HELP.goal.by }, { k: 'acct', label: 'Kept in', type: 'select', help: HELP.goal.acct, options: acctOptions(g && g.acct, 'No account of its own'), hint: 'The goal follows this account\'s balance.' }, { k: 'saved', label: 'Saved so far', type: 'money', show: v => !v.acct }], g || {},
    async v => { if (!v.target) return 'The amount should be more than zero.'; await db.save([g ? { id: g.id, set: v } : add('goal', { ...v, order: db.h.goals.length })], 'Goal saved'); }, { remove: g && del(g, g.name) });
}
export function goals() {
  const H = db.h, d = today();
  return h('div', null, crumbs('More', '#/more'), head('Savings goals', btn('Add a goal', () => editGoal(null), 'main small')), H.goals.length ? H.goals.map(g => { const s = goalStatus(g, bal(), d);
    return h('section', { class: 'panel' }, h('div', { class: 'title' }, h('h2', null, g.name), linkBtn('Edit', () => editGoal(g), { 'aria-label': 'Edit ' + g.name })), meter(s.have, g.target), h('p', null, `${usd(s.have, true)} of ${usd(g.target, true)}, ${Math.round(s.share * 100)}%`), h('p', { class: 'soft' }, s.done ? 'Reached. Well done.' : s.late ? `${usd(s.left, true)} short, and the date has passed.` : s.monthly ? `${usd(s.monthly, true)} a month reaches it by ${fullDate(g.by)}.` : `${usd(s.left, true)} to go. Add a date to see what each month needs.`)); })
    : panel('No goals yet', 'Name something you are saving for. Point it at a savings account and it keeps itself up to date.'));
}

// ---------- debt ----------
export function debt() {
  const H = db.h, all = debtsOf(H, bal(), today()), v = view.debt || (view.debt = { how: 'avalanche', extra: 0, off: Object.fromEntries(H.accts.filter(a => a.full && a.kind === 'card').map(a => [a.id, true])), order: [] }), idx = x => { const i = v.order.indexOf(x.id); return i < 0 ? 99 : i; };
  if (!all.length) return h('div', null, crumbs('More', '#/more'), head('Debt payoff'), panel('No debts to plan for', 'Accounts marked as money you owe show up here, with their rate and monthly payment.', h('div', { class: 'btns' }, go('Accounts', '#/accounts'))));
  const debts = all.filter(x => !v.off[x.id]).sort((a, b) => idx(a) - idx(b)), box = h('div'), when = m => longMonth(addMonths(today().slice(0, 7), m));
  const missing = debts.filter(x => !x.min); const unrated = debts.filter(x => H.acct[x.id].rate == null);
  const draw = () => {
    if (!debts.length) { box.replaceChildren(h('section', { class: 'panel' }, h('p', null, 'Choose at least one debt.'))); return; }
    const p = payoff(debts, v.extra, v.how), base = v.extra ? payoff(debts, 0, v.how) : null, names = p.short.map(id => H.acct[id].name);
    box.replaceChildren(h('section', { class: 'panel' }, h('h2', null, p.never ? 'These payments never finish' : `Free of these debts in ${when(p.months)}`), h('p', { class: 'soft' }, p.never ? 'Interest grows faster than the payments. Raise a payment or add some extra each month.' : `${usd(p.interest, true)} of interest from here on, paying ${usd(p.budget, true)} a month.`),
      names.length > 0 && h('p', { class: 'bad gap' }, `${names.join(' and ')}: the monthly payment does not cover the interest, so the balance grows until extra money reaches it.`), !p.never && base && !base.never && h('p', { class: 'gap strong' }, `The extra saves ${usd(base.interest - p.interest, true)} and ${base.months - p.months} months.`), !p.never && base && base.never && h('p', { class: 'gap strong' }, 'Without the extra, these would never be paid off.'),
      !p.never && h('div', { class: 'gap' }, lineChart(p.series.map((x, i) => ({ date: addMonths(today().slice(0, 7), i) + '-01', v: x })), { label: 'Total owed', zero: true })), rows(p.debts.map(x => row(x.name, x.month ? when(x.month) : 'Not reached', `${usd(x.interest, true)} of interest`)))));
  };
  draw();
  return h('div', null, crumbs('More', '#/more'), head('Debt payoff'),
    h('section', { class: 'panel stack' }, h('div', { class: 'title' }, h('div', { style: 'flex:1 1 200px' }, asked(h('span', null, 'Pay off first'), 'Pay off first', HELP.debt.how)), seg('Pay off first', { avalanche: 'Highest rate', snowball: 'Smallest', custom: 'My order' }, v.how, k => { v.how = k; view.redraw(); })), field({ k: 'extra', label: 'Extra each month', type: 'money', help: HELP.debt.extra, hint: 'On top of the regular payments. As one debt finishes, its payment moves to the next.' }, v.extra || null, el => { v.extra = Math.max(0, toCents(el.value) || 0); draw(); }).wrap,
      rows(all.sort((a, b) => idx(a) - idx(b)).map((x, i) => h('li', { class: 'row' }, h('label', { class: 'l tick' }, h('input', { type: 'checkbox', checked: !v.off[x.id], onchange: e => { v.off[x.id] = !e.target.checked; view.redraw(); } }), h('span', null, x.name, h('span', { class: 'soft' }, `${usd(x.bal, true)} at ${H.acct[x.id].rate == null ? 'an unknown rate' : x.rate + '%'}, ${H.acct[x.id].full ? 'paid off every month, ' : ''}${x.min ? usd(x.min, true) + ' a month' : 'no payment set'}`))), v.how === 'custom' && i > 0 && btn('Up', () => { const o = all.map(y => y.id); [o[i - 1], o[i]] = [o[i], o[i - 1]]; v.order = o; view.redraw(); }, 'small', { 'aria-label': `Move ${x.name} up` })))),
      missing.length > 0 && h('p', { class: 'warn' }, `Set a monthly payment for ${missing.map(x => x.name).join(', ')} under Accounts for a truer answer.`),
      unrated.length > 0 && h('p', { class: 'warn' }, `No interest rate is entered for ${unrated.map(x => x.name).join(', ')}, so no interest is counted there.`), h('div', { class: 'btns' }, go('Compare rates', '#/rates', 'small'))), box);
}

// ---------- interest rates ----------
export function ratesPage() {
  const H = db.h, r = rates(H, bal(), today()), edit = x => editAcct(H.acct[x.id]), list = (items, word) => rows(items.map(x => openRow(x.name, `${x.rate}%`, `${usd(x.bal, true)}, ${x.full ? 'paid off every month, so no interest' : `${word} about ${usd(x.year, true)} a year`}`, () => edit(x))));
  const none = !r.earn.length && !r.cost.length;
  return h('div', null, crumbs('Accounts', '#/accounts'), head('Interest rates'),
    r.notes.length > 0 && panel('How they compare', '', r.notes.map(n => h('p', { class: 'prose gap' }, n))),
    none && panel('No rates entered yet', 'Add the APY your bank pays on savings, and the APR on cards and loans. They then line up here, highest first.', !r.missing.length && h('div', { class: 'btns' }, go('Accounts', '#/accounts', 'main'))),
    h('div', { class: 'cols' }, r.cost.length > 0 && panel(`Costs about ${usd(r.paid, true)} a year`, 'What you owe, highest rate first.', list(r.cost, 'costs'), h('div', { class: 'btns' }, go('Plan the payoff', '#/debt'))),
      r.earn.length > 0 && panel(`Earns about ${usd(r.earned, true)} a year`, 'What you have, highest rate first.', list(r.earn, 'earns'))),
    r.missing.length > 0 && panel('No rate yet', 'Choose one to add it.', rows(r.missing.map(x => openRow(x.name, 'Add', '', () => edit(x))))),
    h('p', { class: 'soft', style: 'padding:0 16px 12px' }, 'Estimates, from today\'s balances and the rates you typed. Rates change, interest earned is usually taxed, and fees or penalties are not counted. This is arithmetic, not financial advice.'));
}
