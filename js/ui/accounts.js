import { HELP } from './help.js';
import { ask, asked, btn, crumbs, dialog, editor, field, go, h, head, linkBtn, money, panel, row, rows, openRow, seg, toast } from './parts.js';
import { lineChart } from './charts.js';
import { db, bal, today, view } from '../state.js';
import { add } from '../data/db.js';
import { KINDS, kindDefaults } from '../data/starter.js';
import { change, toCents, usd } from '../core/money.js';
import { addDays, fullDate, shortDate } from '../core/dates.js';
import { canRate, rateText } from '../core/rates.js';
import { milestoneDate, netSeries } from '../core/balances.js';
import { holes } from '../core/holes.js';
import { EVERY, rhythm } from '../core/daily.js';

const pct = x => (x === null ? '' : `${Math.abs(x * 100).toFixed(1)}%`);
// "Up $120 (1.4%)". For something owed, going up is said the same way; the word owed is beside it.
export const moved = (now, was) => (was === null || now === was ? 'No change' : `${now > was ? 'Up' : 'Down'} ${usd(Math.abs(now - was), true)}${change(now, was) === null ? '' : ` (${pct(change(now, was))})`}`);
const PLURAL = { checking: 'Checking', savings: 'Savings', cash: 'Cash', card: 'Credit cards', loan: 'Loans and mortgages', investment: 'Investments', retirement: 'Retirement', health: 'Health accounts', property: 'Property', vehicle: 'Vehicles', other: 'Other' };

export function accounts() {
  const H = db.h, B = bal(), d = today(), since = view.since || addDays(d, -30), open = H.accts.filter(a => !a.closed || a.closed > d), closed = H.accts.filter(a => !open.includes(a)), range = view.range || 'year';
  if (!H.accts.length) return h('div', null, head('Accounts'), panel('Add your first account', 'Start with checking. Add savings, cards, loans and the house when you are ready; net worth counts everything you add.', h('div', { class: 'btns' }, btn('Add an account', () => editAcct(null), 'main'), go('Add several from a picture', '#/shots'))));
  const now = B.net(d), past = netSeries(H, B, since, d)[0], was = past && past.date < d ? past : null, groups = {};
  open.forEach(a => { const g = a.group || PLURAL[a.kind] || 'Other'; (groups[g] = groups[g] || []).push(a); });
  const series = netSeries(H, B, range === 'all' ? '1990-01-01' : addDays(d, range === 'year' ? -365 : -90), d).map(p => ({ date: p.date, v: p.net })), year = range === 'all' ? series : null;
  const goals = (H.set.milestones || []).filter(m => now && m > now.net), trend = goals.length ? netSeries(H, B, addDays(d, -365), d) : [];
  return h('div', null, head('Accounts', go('Balances', '#/balances', 'main small'), btn('Add', () => editAcct(null), 'small', { 'aria-label': 'Add an account' }), go('From a picture', '#/shots', 'small')),
    h('div', { class: 'two' }, h('section', { class: 'panel' }, asked(h('p', { class: 'soft' }, 'Net worth'), 'Net worth', HELP.acct.worth), h('h2', { style: 'font-size:30px;margin:0' }, now ? usd(now.net, true) : 'No balances yet'), now && h('p', { class: 'soft' }, `${usd(now.assets, true)} owned, ${usd(now.debts, true)} owed. ${was ? `${moved(now.net, was.net)} since ${shortDate(was.date)}.` : ''}`),
      h('div', { class: 'gap' }, seg('Chart range', { quarter: '90 days', year: '12 months', all: 'All' }, range, k => { view.range = k; view.redraw(); }), h('div', { class: 'gap' }, lineChart(year || series, { label: 'Net worth', half: true })))),
    h('section', { class: 'panel side' }, h('div', { class: 'title' }, h('h2', null, 'Balances'), h('label', { class: 'soft' }, 'Compare with ', h('input', { type: 'date', value: since, max: d, style: 'width:auto;min-height:44px', onchange: e => { view.since = e.target.value || null; view.redraw(); } }))),
      Object.entries(groups).map(([name, list]) => h('div', { class: 'gap' }, h('h3', null, name), rows(list.map(a => { const v = B.on(a.id, d), e = B.basis(a.id, d); return h('li', null, h('a', { class: 'row', href: '#/account?id=' + encodeURIComponent(a.id) }, h('span', { class: 'l' }, a.name + (a.owed ? ' (owed)' : ''), h('span', { class: 'soft' }, [v !== null && B.on(a.id, since) !== null && moved(v, B.on(a.id, since)), rateText(a), a.live ? 'moves with imports' : e && `as of ${shortDate(e.date)}`, a.skip && 'not in net worth'].filter(Boolean).join(', '))), h('span', { class: 'r' }, v === null ? h('span', { class: 'soft' }, 'No balance') : usd(v)))); }), list.length > 1 && h('li', { class: 'row total' }, h('span', { class: 'l' }, 'Total'), h('span', { class: 'r' }, usd(list.reduce((s, a) => s + (B.on(a.id, d) || 0) * (a.owed && !list.every(x => x.owed) ? -1 : 1), 0)))))))),
    h('section', { class: 'panel' }, asked(h('p', { class: 'strong' }, `Quick cash: ${usd(B.quick(d))}`), 'Quick cash', HELP.acct.cash), h('p', { class: 'soft' }, 'Accounts marked as easy to reach')),
    panel('Interest rates', 'What each account earns or costs you in a year, side by side.', h('div', { class: 'btns' }, go('Compare rates', '#/rates'))),
    panel(['Milestones', HELP.acct.milestones], 'The day each one arrives if the last 12 months\' trend holds.', rows(goals.map(m => { const at = milestoneDate(trend, m, d); return row(usd(m, true), at ? fullDate(at) : h('span', { class: 'soft' }, 'No clear trend yet')); })), h('div', { class: 'btns' }, btn('Change milestones', milestones, 'small'))),
    closed.length > 0 && h('section', { class: 'panel' }, h('details', null, h('summary', null, `Closed accounts (${closed.length})`), rows(closed.map(a => h('li', null, h('a', { class: 'row', href: '#/account?id=' + encodeURIComponent(a.id) }, h('span', { class: 'l' }, a.name), h('span', { class: 'r soft' }, `Closed ${fullDate(a.closed)}`)))))))));
}
function milestones() {
  editor('Net worth milestones', [{ k: 'list', label: 'Amounts, one on each line', type: 'area' }], { list: (db.h.set.milestones || []).map(m => usd(m, true)).join('\n') }, async v => {
    const list = v.list.split('\n').filter(s => s.trim()).map(toCents);
    if (list.some(x => x === null || x <= 0)) return 'Each line should be one amount, like 250,000.';
    await db.save([{ id: 'set', set: { milestones: list.sort((a, b) => a - b) } }], 'Milestones changed');
  });
}

// Which of the bank's balances to type, and for which day. Pending charges are the trap: Available already has them taken
// out, so they would count twice once they post. The day has to be the last one the balance covers for the same reason.
const whichBalance = a => (!a.live ? a.owed ? 'What you still owe, as a plain number. For a loan, use the principal balance.' : 'What it holds or is worth. If the bank shows two, use Current, not Available.'
  : a.owed ? 'What you owe, as a plain number. Use Current balance, not Statement balance or Available credit.' : 'If the bank shows two, use Current (or Posted), not Available. Available already has pending charges taken out.');
export const whichDay = a => (a.live ? 'The date of the newest posted transaction on the bank\'s list. Skip the pending ones. It is often a few days ago, not today.' : 'The day this balance was true. Today is fine if you are looking at it now.');
export const NO_DAY = 'Choose the day for this balance: the date of the newest posted transaction on the bank\'s list.';

// ---------- add, change, close, delete ----------
// Headings the household made, then the usual ones, then a new one.
const NEW_HEADING = '+new', sameWords = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const ownHeadings = H => [...new Set(H.accts.map(a => a.group).filter(g => g && !Object.values(PLURAL).includes(g)))].sort((a, b) => a.localeCompare(b));
function headings(H) {
  const own = ownHeadings(H), item = g => [g, g];
  return [['', 'Same as the account type'], ...(own.length ? [{ group: 'Your headings', items: own.map(item) }] : []), { group: 'Usual headings', items: Object.values(PLURAL).map(item) }, [NEW_HEADING, 'Make a new heading']];
}
const whichRate = v => (v.owed ? 'The APR on the statement. For a card, the one for purchases.' : ['investment', 'retirement', 'health', 'other'].includes(v.kind) ? 'Only if it pays a set rate. Leave it empty if it moves with the market.' : 'The APY your bank shows. Type 0 if it pays nothing.');
export function editAcct(a) {
  const H = db.h, d = today(), base = a ? { ...a, counts: !a.skip, every: rhythm(a) } : { kind: 'checking', ...kindDefaults('checking'), counts: true, every: 'day', date: '' };
  const fields = [{ k: 'name', label: 'Name', required: true, help: HELP.acct.name, props: { placeholder: 'Family checking' }, hint: 'Leave out account numbers.' }, { k: 'kind', label: 'Type', type: 'select', options: KINDS, help: HELP.acct.kind },
    H.people.length > 0 && { k: 'person', label: 'Whose is it?', type: 'select', options: [['', 'Shared'], ...H.people.map(p => [p.id, p.name])], help: HELP.acct.person },
    !a && { k: 'open', label: 'Balance now', type: 'money', help: HELP.acct.open, negative: true, hint: whichBalance }, !a && { k: 'date', label: 'As of', type: 'date', help: HELP.acct.date, props: { max: d }, hint: whichDay },
    { k: 'owed', label: 'This is money we owe', type: 'check', help: HELP.acct.owed }, { k: 'live', label: 'Update it from imported transactions', type: 'check', help: HELP.acct.live, hint: 'For accounts whose bank files you import. Others are typed on one quick screen.' }, { k: 'quick', label: 'Count it as quick cash', type: 'check', help: HELP.acct.quick }, { k: 'counts', label: 'Count it toward net worth', type: 'check', help: HELP.acct.counts }, { k: 'every', label: 'In the daily update', type: 'select', options: EVERY, help: HELP.acct.daily },
    { k: 'rate', label: 'Interest rate or APY (% a year)', type: 'percent', max: 400, help: HELP.acct.rate, hint: whichRate, show: canRate }, { k: 'full', label: 'We pay this card off every month', type: 'check', help: HELP.acct.full, show: v => v.owed && v.kind === 'card' }, { k: 'payment', label: 'Monthly payment', type: 'money', help: HELP.acct.payment, show: v => v.owed }, { k: 'limit', label: 'Credit limit', type: 'money', help: HELP.acct.limit, show: v => v.owed && v.kind === 'card' },
    { k: 'group', label: 'Heading to list it under', type: 'select', options: headings(H), help: HELP.acct.group }, { k: 'heading', label: 'New heading', help: HELP.acct.heading, props: { placeholder: 'Kids' }, show: v => v.group === NEW_HEADING }].filter(Boolean);
  const box = editor(a ? 'Edit account' : 'Add an account', fields, base, async v => {
    const { open, date, counts, heading, ...set } = v; set.skip = !counts; set.quiet = false;
    if (set.group === NEW_HEADING) {
      if (!heading) return 'Type the new heading, or pick one from the list.';
      // The same words in other capitals are the same heading.
      set.group = [...ownHeadings(H), ...Object.values(PLURAL)].find(g => sameWords(g, heading)) || heading;
    }
    if (!a && open !== null && !date) return NO_DAY;
    if (H.accts.some(x => x !== a && !x.closed && x.name.toLowerCase() === v.name.toLowerCase())) return 'Another account already has that name.';
    if (a) { await db.save([{ id: a.id, set }], 'Account changed'); toast('Saved', 'Undo', () => db.undo()); return; }
    const rec = add('acct', { ...set, order: H.accts.length });
    await db.save([rec, ...(open !== null && open !== undefined ? [add('bal', { acct: rec.id, date, cents: open })] : [])], 'Account added'); toast(`${v.name} added`);
  }, { save: a ? 'Save' : 'Add account', extra: a ? null : close => btn('Use a picture instead', () => { close(); location.hash = '#/shots'; }) });
  // Picking a type sets the usual switches for it, which can still be changed.
  const f = box.box.querySelector('form').elements;
  f.kind.addEventListener('change', () => { const k = kindDefaults(f.kind.value); for (const n in k) if (f[n].checked !== k[n]) f[n].click(); });
  if (a) return;
  // Today is right for a house or savings read just now. For an account that follows imports it usually is not, so the
  // day starts empty there and has to be chosen.
  let chosen = false; f.date.addEventListener('input', () => { chosen = true; });
  f.live.addEventListener('change', () => { if (!chosen) f.date.value = f.live.checked ? '' : d; });
}
function closeAcct(a) {
  editor('Close this account?', [{ k: 'closed', label: 'Closed on', type: 'date', help: HELP.acct.closed, required: true }], { closed: today() }, async v => { await db.save([{ id: a.id, set: v }], 'Account closed'); toast(`${a.name} closed`, 'Undo', () => db.undo()); location.hash = '#/accounts'; },
    { save: 'Close account', intro: 'It leaves the entry screens and stops counting from that day. Its transactions and past net worth stay.' });
}
function deleteAcct(a) {
  const used = db.h.txns.filter(t => t.acct === a.id).length;
  if (used) { ask('This account has transactions', `${a.name} has ${used.toLocaleString('en-US')} transactions, so deleting it would break past months. Closing it hides it and keeps the history.`, 'Close it instead', () => closeAcct(a)); return; }
  ask(`Delete ${a.name}?`, 'It has no transactions. Its typed balances go with it, and past net worth changes to match.', 'Delete', async () => { await db.save([{ id: a.id, set: { del: true } }, ...db.h.bals.filter(b => b.acct === a.id).map(b => ({ id: b.id, set: { del: true } }))], 'Account deleted'); location.hash = '#/accounts'; toast('Account deleted', 'Undo', () => db.undo()); }, true);
}
const editBal = (a, b) => editor(b ? 'Change this balance' : 'Add a balance', [{ k: 'date', label: 'At the end of', type: 'date', required: true, help: HELP.acct.date, hint: () => whichDay(a), props: { max: today() } }, { k: 'cents', label: a.owed ? 'Amount owed' : 'Balance', type: 'money', negative: true, required: true, help: HELP.acct.open, hint: () => whichBalance(a) }], b || { date: a.live ? '' : today() }, async v => {
  const same = db.h.bals.find(x => x.acct === a.id && x.date === v.date && x !== b); v = { ...v, seen: null, asked: null };
  await db.save(same && !b ? [{ id: same.id, set: v }] : [b ? { id: b.id, set: v } : add('bal', { acct: a.id, ...v }), ...(same ? [{ id: same.id, set: { del: true } }] : [])], 'Balance saved');
}, { remove: b && (() => db.save([{ id: b.id, set: { del: true } }], 'Balance deleted')) });

// Asked once, with both answers as figures to compare with the bank's own page.
export function askLate(a, named) {
  const B = bal(), x = B.unsure(a.id, today()); if (!x) return null;
  const now = B.on(a.id, today()), day = fullDate(x.date), pick = (seen, cents) => async () => { await db.save([{ id: x.id, set: { asked: x.from } }]); await db.save([{ id: x.id, set: { seen } }], 'Balance checked'); toast(`${a.name} shows ${usd(cents)}`, 'Undo', () => db.undo()); };
  return panel([`What does the bank say${named ? ` for ${a.name}` : ''}?`, HELP.acct.late], `The balance you typed is for ${day}. The last import then brought ${usd(Math.abs(x.off))} ${x.off > 0 === !!a.owed ? 'in charges' : a.owed ? 'in payments' : x.off > 0 ? 'in' : 'out'} dated that same day. Pick the figure the bank shows as Current or Posted, not Available.`,
    h('div', { class: 'btns' }, btn(usd(now + x.off), pick(x.from, now + x.off), 'main', { 'aria-label': `${usd(now + x.off)}, they came after the balance` }), btn(usd(now), pick(x.batch, now), '', { 'aria-label': `${usd(now)}, they were already in the balance` }), btn('Neither', () => editBal(a, null))));
}
export function account(args) {
  const H = db.h, a = H.acct[args.id], B = bal(), d = today();
  if (!a) return h('div', null, crumbs('Accounts', '#/accounts'), head('That account is gone'));
  const v = B.on(a.id, d), pts = []; for (let i = 364; i >= 0; i--) { const x = addDays(d, -i), y = a.closed && x >= a.closed ? null : B.past(a.id, x); if (y !== null) pts.push({ date: x, v: y }); }
  const mine = H.bals.filter(b => b.acct === a.id).sort((x, y) => (x.date < y.date ? 1 : -1)), basis = B.basis(a.id, d), own = H.txns.filter(t => t.acct === a.id), used = own.length, gaps = a.owed ? [] : holes(own).reverse(), start = B.start(a.id), all = view.allGaps === a.id;
  return h('div', null, crumbs('Accounts', '#/accounts'), head(a.name, btn('Edit', () => editAcct(a), 'small')),
    h('section', { class: 'panel' }, h('p', { class: 'soft' }, [KINDS[a.kind], a.owed && 'owed', rateText(a), a.full && a.kind === 'card' && 'paid off every month', a.limit && `limit ${usd(a.limit, true)}`].filter(Boolean).join(', ')), h('h2', { style: 'font-size:30px;margin:0' }, v === null ? 'No balance yet' : usd(v)), basis && h('p', { class: 'soft' }, a.live ? `Worked out from ${basis.bank ? 'the bank\'s own running balance' : 'the balance typed'} on ${fullDate(basis.date)} and the transactions since.` : `Typed for ${fullDate(basis.date)}.`), h('div', { class: 'gap' }, lineChart(pts, { label: a.name + ' over 12 months', zero: a.live && !a.owed }), pts.length > 0 && start && pts[0].date < start && h('p', { class: 'soft' }, `Days before ${fullDate(start)}, its first balance, are worked back from the transactions.`)),
      h('div', { class: 'btns' }, used > 0 && go(`See ${used.toLocaleString('en-US')} transactions`, '#/activity?acct=' + encodeURIComponent(a.id)), a.live && go('Import a file', '#/import?acct=' + encodeURIComponent(a.id)))),
    a.live && !a.closed && askLate(a),
    gaps.length > 0 && panel([`${gaps.length} ${gaps.length === 1 ? 'gap' : 'gaps'} in the transactions`, HELP.acct.gaps], 'The bank\'s own running balance does not carry on across these days, so something is missing or here twice. The chart cannot show what happened in between, and totals for those months may be off. Import a file from the bank that covers them, and Storehouse picks out the rows that fit.',
      h('div', { class: 'btns' }, go('Import a file', '#/import?acct=' + encodeURIComponent(a.id))), rows(gaps.slice(0, all ? 1e6 : 6).map(g => h('li', null, h('a', { class: 'row', href: `#/activity?acct=${encodeURIComponent(a.id)}&from=${g.from}&to=${g.to}` }, h('span', { class: 'l' }, `${fullDate(g.from)} to ${fullDate(g.to)}`), h('span', { class: 'r' }, money(g.off)))))), gaps.length > 6 && !all && linkBtn(`Show all ${gaps.length}`, () => { view.allGaps = a.id; view.redraw(); })),
    h('section', { class: 'panel' }, h('div', { class: 'title' }, h('h2', null, 'Typed balances'), linkBtn('Add one', () => editBal(a, null))), mine.length ? rows(mine.slice(0, view.allBal ? 1e6 : 12).map(b => openRow(fullDate(b.date), usd(b.cents), null, () => editBal(a, b)))) : h('p', { class: 'soft' }, 'None yet.'), mine.length > 12 && !view.allBal && linkBtn(`Show all ${mine.length}`, () => { view.allBal = true; view.redraw(); })),
    panel('Close or delete', 'Close an account you no longer have: its history stays. Delete is for one added by mistake.', h('div', { class: 'btns' }, a.closed ? btn('Open it again', () => db.save([{ id: a.id, set: { closed: null } }], 'Account reopened')) : btn('Close account', () => closeAcct(a)), btn('Delete', () => deleteAcct(a), 'danger'))));
}

// ---------- one screen for every typed balance ----------
export function quickEntry() {
  const H = db.h, B = bal(), d = today(), date = view.entryDate || d, list = H.accts.filter(a => !a.closed && (!a.live || view.entryLive)), fresh = {};
  const typed = {}; H.bals.forEach(b => { if (b.date === date) typed[b.acct] = b; });
  const save = async () => {
    const bad = list.find(a => fresh[a.id] !== undefined && fresh[a.id].trim() && toCents(fresh[a.id]) === null);
    if (bad) { toast(`${bad.name} should be an amount, like 1,234.50.`); return; }
    const changes = list.filter(a => fresh[a.id] !== undefined && fresh[a.id].trim()).map(a => { const cents = toCents(fresh[a.id]); return typed[a.id] ? { id: typed[a.id].id, set: { cents, seen: null, asked: null } } : add('bal', { acct: a.id, date, cents }); });
    if (!changes.length) { toast('Type at least one balance first.'); return; }
    await db.save(changes, 'Balances saved'); toast(`${changes.length} saved`, 'Undo', () => db.undo()); location.hash = '#/accounts';
  };
  const inputs = [], line = a => {
    const last = B.basis(a.id, date), v = B.on(a.id, date), diff = h('span', { class: 'soft' }, last ? `Last ${usd(v)}, ${shortDate(last.date)}` : 'No balance yet');
    const el = h('input', { type: 'text', inputmode: 'decimal', enterkeyhint: 'next', class: 'money', style: 'width:140px', autocomplete: 'off', 'aria-label': `${a.name}${a.owed ? ', amount owed' : ''}`, oninput: () => { fresh[a.id] = el.value; const c = toCents(el.value); diff.textContent = c !== null && v !== null ? moved(c, v) : last ? `Last ${usd(v)}, ${shortDate(last.date)}` : 'No balance yet'; }, onkeydown: e => { if (e.key !== 'Enter') return; e.preventDefault(); const n = inputs[inputs.indexOf(el) + 1]; if (n) { n.focus(); n.select(); } else save(); } });
    inputs.push(el);
    return h('li', { class: 'row' }, h('label', { class: 'l' }, a.name + (a.owed ? ' (owed)' : ''), diff), el);
  };
  return h('div', null, crumbs('Accounts', '#/accounts'), head('Enter balances'), h('section', { class: 'panel stack narrow' }, h('p', { class: 'soft prose' }, 'If the bank shows two balances, use Current, not Available. Enter moves to the next one. Leave a line empty to keep its last value.'),
    field({ k: 'date', label: 'Balances at the end of', type: 'date', help: HELP.acct.entry, props: { max: d } }, date, el => { view.entryDate = el.value || null; view.redraw(); }).wrap, field({ k: 'live', label: 'Show accounts that update from imports too', type: 'check', help: HELP.acct.entryLive, hint: view.entryLive ? 'For checking and cards, set the date above to the newest posted transaction on the bank\'s list, not today, and leave pending ones out.' : 'Use this to set one right from a statement.' }, view.entryLive, el => { view.entryLive = el.checked; view.redraw(); }).wrap,
    list.length ? rows(list.map(line)) : h('p', null, 'Every account updates from imports, so there is nothing to type.'), h('div', { class: 'btns' }, btn('Save balances', save, 'main'), go('Read them from a picture', '#/shots'))));
}
