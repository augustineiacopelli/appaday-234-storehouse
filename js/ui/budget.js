import { HELP } from './help.js';
import { ask, askedTitle, btn, crumbs, editor, field, go, h, head, linkBtn, meter, panel, row, rows, seg, toast } from './parts.js';
import { db, today, view } from '../state.js';
import { add } from '../data/db.js';
import { toCents, usd, plain } from '../core/money.js';
import { addDays, addMonths, fullDate, longMonth } from '../core/dates.js';
import { budgetTable, planCheck, suggestCommitted, versionOn } from '../core/budget.js';
import { asOfMonth, asOfYear } from '../core/report.js';

// Less than fifty cents either way is on plan, since these figures are shown in whole dollars.
const left = r => (r.spent - r.budget >= 50 ? h('b', { class: 'bad' }, `${usd(r.spent - r.budget, true)} over`) : h('span', null, `${usd(Math.max(0, r.budget - r.spent), true)} left`));
const activityFor = (cat, t) => `#/activity?cat=${encodeURIComponent(cat)}&from=${t.from}&to=${t.to}`;

export function budget() {
  const H = db.h, d = today(), v = view.budget || (view.budget = { by: 'month', m: d.slice(0, 7), y: d.slice(0, 4) }), year = v.by === 'year';
  const t = budgetTable(H, v.by, year ? asOfYear(v.y, d) : asOfMonth(v.m, d)), name = year ? v.y : longMonth(v.m), now = year ? v.y === d.slice(0, 4) : v.m === d.slice(0, 7), first = H.txns.length ? H.txns[0].date : d;
  const move = n => { if (year) v.y = String(+v.y + n); else v.m = addMonths(v.m, n); view.redraw(); };
  const noBack = year ? v.y <= first.slice(0, 4) : v.m <= first.slice(0, 7);
  return h('div', null, head('Budget', go('Edit the plan', '#/plan', 'small')),
    h('section', { class: 'panel' }, h('div', { class: 'title' }, seg('Show by', { month: 'Month', year: 'Year' }, v.by, k => { v.by = k; view.redraw(); }), h('h2', { style: 'text-align:right' }, name), h('span', null, btn('\u2190', () => move(-1), 'small', { 'aria-label': 'Earlier', disabled: noBack }), ' ', btn('\u2192', () => move(1), 'small', { 'aria-label': 'Later', disabled: now }))),
      H.plans.length ? [h('div', { class: 'gap title' }, h('span', { style: 'flex:1' }, `${usd(t.spent, true)} spent of ${usd(t.budget, true)} planned${now ? ' to today' : ''}`), left(t)), meter(t.spent, t.budget)] : h('div', { class: 'gap' }, h('p', null, `${usd(t.spent, true)} spent. There is no plan yet, so there is nothing to compare it with.`), h('div', { class: 'btns' }, go('Make a plan', '#/plan', 'main'))),
      t.loose !== 0 && h('p', { class: 'gap' }, h('a', { class: 'tall', href: `#/activity?cat=none&from=${t.from}&to=${t.to}` }, `${usd(Math.abs(t.loose))} has no category yet`))),
    h('div', { class: 'cols lead-left' }, h('section', { class: 'panel' }, askedTitle('Spending', HELP.plan.table), t.groups.map(g => h('details', { open: (v.open || {})[g.id], ontoggle: e => { v.open = { ...v.open, [g.id]: e.target.open }; } },
      h('summary', null, h('span', { style: 'flex:1;min-width:0;padding:6px 0' }, h('span', { class: 'title' }, h('span', { style: 'flex:1' }, g.name), left(g)), meter(g.spent, g.budget), h('span', { class: 'soft', style: 'font-weight:400' }, `${usd(g.spent, true)} of ${usd(g.budget, true)}`))),
      h('ul', { class: 'rows', style: 'padding-left:24px' }, g.cats.map(r => h('li', null, h('a', { class: 'row', href: activityFor(r.cat.id, t) }, h('span', { class: 'l' }, r.cat.name, h('span', { class: 'soft' }, `${usd(r.spent)} of ${usd(r.budget)}${r.carry ? `, with ${usd(Math.abs(r.carry))} ${r.carry > 0 ? 'carried in' : 'overspent earlier'}` : ''}`)), h('span', { class: 'r' }, left(r))))))))),
    panel('Income', H.plans.length ? `${usd(t.got, true)} received. The plan expects ${usd(t.planned, true)} for this stretch.` : '', rows(t.income.map(r => h('li', null, h('a', { class: 'row', href: activityFor(r.cat.id, t) }, h('span', { class: 'l' }, r.cat.name), h('span', { class: 'r' }, usd(r.got)))))))));
}

// ---------- the plan ----------
export function plan(args) {
  const H = db.h, d = today(), cur = versionOn(H.plans, d), p = H.plans.find(x => x.id === (args.v || view.planId)) || cur || H.plans[H.plans.length - 1];
  if (!p) return h('div', null, crumbs('Budget', '#/budget'), head('Your plan'), panel('Start with yearly take-home pay', 'Committed costs, like rent, get a monthly amount. Everything else gets a share of income, so the plan moves when your pay does.', h('div', { class: 'btns' }, btn('Make a plan', () => newVersion(null), 'main'))));
  view.planId = p.id;
  const lines = { ...p.lines }, state = { income: p.income, surplus: p.surplus || 0 }, cats = H.cats.filter(c => c.kind === 'expense' && (!c.closed || lines[c.id])), i = H.plans.indexOf(p), next = H.plans[i + 1];
  const verdict = h('div', { role: 'status' }), save = btn('Save the plan', async () => { await db.save([{ id: p.id, set: { income: state.income, surplus: state.surplus, lines } }], 'Plan saved'); toast('Plan saved', 'Undo', () => db.undo()); }, 'main');
  const tell = () => { const c = planCheck({ ...state, lines }, H.cats, H.set.tolerance); verdict.replaceChildren(h('b', { class: c.ok ? null : 'bad' }, c.ok ? 'The plan balances.' : c.left > 0 ? `${usd(c.left, true)} a year has no job yet.` : `The plan spends ${usd(-c.left, true)} a year more than it has.`), h('p', { class: 'soft' }, `${usd(state.income, true)} income, ${usd(c.committed, true)} committed, ${usd(c.discretionary, true)} everything else, ${usd(state.surplus, true)} set aside.`)); };
  const amounts = H.groups.concat({ id: null, name: 'Other' }).map(g => {
    const mine = cats.filter(c => (g.id === null ? !H.groups.some(x => x.id === c.group) : c.group === g.id));
    return mine.length > 0 && h('fieldset', { class: 'gap' }, h('legend', null, h('h3', null, g.name)), mine.map(c => {
      const fixed = c.type === 'committed', note = h('span', { class: 'soft' }), say = () => { note.textContent = fixed ? 'a month' : `% of income, ${usd(Math.round((lines[c.id] || 0) * state.income / 12), true)} a month`; };
      const input = h('input', { type: 'text', inputmode: 'decimal', class: 'money', style: 'width:110px', 'aria-label': fixed ? `${c.name}, dollars a month` : `${c.name}, percent of income`, value: fixed ? plain(lines[c.id]) : lines[c.id] ? String(+(lines[c.id] * 100).toFixed(3)) : '', oninput: () => { const n = fixed ? toCents(input.value) : Number(input.value.replace(/%/g, '')) / 100; lines[c.id] = Number.isFinite(n) && n > 0 ? n : 0; say(); tell(); } });
      say(); (tell.notes = tell.notes || []).push(say);
      return h('div', { class: 'row' }, h('span', { class: 'l' }, c.name, note, fixed && linkBtn('Suggest', e => { const s = suggestCommitted(H, c.id, d); input.value = plain(s.amount); lines[c.id] = s.amount; tell(); toast(`${usd(s.amount, true)}. ${s.basis}.`); }, { 'aria-label': `Suggest an amount for ${c.name}` })), input);
    }));
  });
  const inc = field({ k: 'income', label: 'Yearly take-home pay', type: 'money', help: HELP.plan.income }, p.income, el => { state.income = toCents(el.value) || 0; tell.notes.forEach(f => f()); tell(); }), sur = field({ k: 'surplus', label: 'Yearly amount to set aside', type: 'money', help: HELP.plan.surplus, hint: 'Savings the plan should leave over.' }, p.surplus, el => { state.surplus = toCents(el.value) || 0; tell(); });
  tell();
  return h('div', null, crumbs('Budget', '#/budget'), head('Your plan', btn('New version', () => newVersion(p), 'small')),
    H.plans.length > 1 && panel('Versions', 'A version counts from its start date until the next one begins, across New Year too.', rows(H.plans.map(x => h('li', null, h('a', { class: 'row', href: '#/plan?v=' + x.id, 'aria-current': x === p ? 'true' : null }, h('span', { class: 'l' + (x === p ? ' strong' : '') }, 'From ' + fullDate(x.start), x === cur && h('span', { class: 'soft' }, 'In effect now')), h('span', { class: 'r' }, usd(x.income, true))))))),
    h('section', { class: 'panel stack' }, h('div', { class: 'title' }, h('h2', null, `In effect from ${fullDate(p.start)}${next ? ` to ${fullDate(addDays(next.start, -1))}` : ''}`), linkBtn('Change date', () => editor('Change the start date', [{ k: 'start', label: 'Starts on', type: 'date', required: true, help: HELP.plan.start }], p, async v => { if (H.plans.some(x => x !== p && x.start === v.start)) return 'Another version already starts that day.'; await db.save([{ id: p.id, set: v }], 'Plan date changed'); }, { remove: H.plans.length > 1 && (() => ask('Delete this version?', 'The version before it will cover its dates.', 'Delete', () => db.save([{ id: p.id, set: { del: true } }], 'Version deleted'), true)) }))),
      h('div', { class: 'pair' }, inc.wrap, sur.wrap), verdict, save),
    h('section', { class: 'panel' }, askedTitle('Where it goes', HELP.plan.lines), h('p', { class: 'soft prose' }, 'Suggest looks at up to 12 complete months of your own history.'), amounts, h('div', { class: 'btns' }, btn('Save the plan', () => save.click(), 'main'), go('Change categories', '#/categories'))),
    panel('How the month is counted', '', h('div', { class: 'stack' }, field({ k: 'full', label: 'Count committed costs in full from the 1st', type: 'check', help: HELP.plan.full, hint: 'Off: they are spread evenly over the days of the month.' }, H.set.fullMonth, el => db.save([{ id: 'set', set: { fullMonth: el.checked } }], 'Setting changed')).wrap)));
}
function newVersion(from) {
  const d = today(), start = from ? addMonths(d.slice(0, 7), 1) + '-01' : d.slice(0, 5) + '01-01';
  editor(from ? 'New plan version' : 'Make a plan', [{ k: 'start', label: 'Starts on', type: 'date', required: true, help: HELP.plan.start }, { k: 'income', label: 'Yearly take-home pay', type: 'money', required: true, help: HELP.plan.income, hint: 'What reaches your accounts in a year, after taxes and deductions.' }], { start, income: from && from.income }, async v => {
    if (db.h.plans.some(x => x.start === v.start)) return 'A version already starts that day.';
    const rec = add('plan', { ...v, surplus: from ? from.surplus || 0 : 0, lines: from ? { ...from.lines } : {} }); view.planId = rec.id;
    await db.save([rec], 'Plan added'); location.hash = '#/plan?v=' + rec.id;
  }, { save: 'Continue', intro: from ? 'It starts as a copy. The current version keeps counting until this one begins.' : '' });
}
