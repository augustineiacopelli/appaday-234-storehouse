// Bring in a bank file or a pasted table: read it, show what would happen, then save.
import { ask, btn, crumbs, field, h, head, linkBtn, panel, pickFile, row, rows, toast, go, optionList, money } from './parts.js';
import { acctOptions } from './txn.js';
import { db, view, today } from '../state.js';
import { add } from '../data/db.js';
import { columnsReady, guessDateStyle, guessSign, planImport, readBankText, tableRows } from '../core/import.js';
import { usd } from '../core/money.js';
import { fullDate, shortDate } from '../core/dates.js';
import { catName } from '../core/household.js';

const COLUMNS = { date: 'Date', desc: 'Description', amount: 'Amount', debit: 'Money out', credit: 'Money in', bal: 'Running balance', check: 'Check number', cat: 'Category', note: 'Note', status: 'Posted or pending', made: 'Date made (when it differs)' };

export function open(src, name, acct) {
  const read = readBankText(src), H = db.h;
  if (read.kind === 'empty' || read.statements && !read.statements.length) { toast('Nothing in there looked like transactions.'); return; }
  const parts = read.kind === 'table' ? [{ signature: read.table.signature, table: read.table }] : read.statements;
  view.imp = { name, parts: parts.map(p => {
    const fmt = H.fmts.find(f => f.signature === p.signature), to = acct || (fmt && H.acct[fmt.acct] && !H.acct[fmt.acct].closed ? fmt.acct : '');
    const owed = !!(H.acct[to] && H.acct[to].owed);
    return { ...p, fmt, acct: to, owed, map: p.table && { columns: { ...(fmt ? fmt.columns : p.table.columns) }, dateStyle: fmt ? fmt.dateStyle : guessDateStyle(p.table.rows, p.table.columns.date), sign: fmt ? fmt.sign : guessSign(p.table.rows, p.table.columns, owed) }, known: !!fmt };
  }), at: 0 };
  view.redraw();
}

// A file dropped anywhere on the page, which is how a laptop's Downloads folder is quickest.
export async function dropped(files) {
  if (files.length > 1) { toast('One file at a time, please.'); return; }
  const f = files[0];
  if (/\.(xlsx?|numbers|ods|pdf|json)$/i.test(f.name)) { toast(/\.xls/i.test(f.name) ? 'That is a spreadsheet. Use Move in or Compare, under More.' : 'Drop a CSV, OFX, QFX or QIF file from your bank.'); return; }
  if (!db.h.accts.length) { toast('Add an account first.'); return; }
  const src = await f.text(); if (location.hash.split('?')[0] !== '#/import') location.hash = '#/import'; open(src, f.name);
}
export function importer(args) {
  const H = db.h, s = view.imp;
  if (!H.accts.length) return h('div', null, crumbs('Activity', '#/activity'), head('Import'), panel('Add an account first', 'Storehouse needs to know which account a file belongs to.', h('div', { class: 'btns' }, go('Add an account', '#/accounts', 'main'))));
  if (s) return review(s);
  const text = h('textarea', { 'aria-label': 'Pasted transactions', placeholder: 'Paste rows copied from your bank\'s website', rows: 6 }), last = H.txns.filter(t => t.batch).sort((a, b) => (a.batch < b.batch ? 1 : -1))[0], batch = last && H.txns.filter(t => t.batch === last.batch);
  return h('div', null, crumbs('Activity', '#/activity'), head('Import'),
    panel('Choose a file from your bank', 'CSV, OFX, QFX or QIF. Look for "download transactions" or "export" on your bank\'s website. The file is read on this device.', h('p', { class: 'wide-only soft' }, 'You can also drop the file anywhere on this page.'), h('div', { class: 'btns' }, btn('Choose a file', () => pickFile('.csv,.tsv,.txt,.ofx,.qfx,.qif,text/csv,text/plain', async f => open(await f.text(), f.name, args.acct)), 'main'))),
    panel('Or paste', 'A copied table works, and so does a list with a description, a date and an amount on separate lines.', text, h('div', { class: 'btns' }, btn('Read it', () => { if (text.value.trim()) open(text.value, 'pasted rows', args.acct); else toast('Paste something first.'); }))),
    batch && panel('Last import', `${batch.length} transactions into ${H.acct[last.acct] ? H.acct[last.acct].name : 'an account'} on ${fullDate(last.batch.slice(0, 10))}.`, h('div', { class: 'btns' }, btn('Undo this import', () => ask('Undo the whole import?', `${batch.length} transactions leave the ledger, and so does any change made to them since. You can import the file again.`, 'Undo import', async () => { await db.save([...batch.map(t => ({ id: t.id, set: { del: true, k: 'undone|' + t.id } })), ...H.bals.filter(b => b.batch === last.batch).map(b => ({ id: b.id, set: { del: true } }))], 'Import undone'); toast('Import undone'); }, true)))),
    H.fmts.length > 0 && panel('Remembered layouts', 'Storehouse knows these files on sight.', rows(H.fmts.map(f => h('li', { class: 'row' }, h('span', { class: 'l' }, f.name, h('span', { class: 'soft' }, H.acct[f.acct] ? H.acct[f.acct].name : '')), linkBtn('Forget', () => db.save([{ id: f.id, set: { del: true } }], 'Layout forgotten')))))));
}

function review(s) {
  const H = db.h, p = s.parts[s.at], owed = !!(H.acct[p.acct] && H.acct[p.acct].owed), redraw = () => view.redraw();
  const cancel = () => { view.imp = null; redraw(); }, many = s.parts.length > 1 ? ` (${s.at + 1} of ${s.parts.length})` : '';
  const pickAcct = field({ k: 'acct', label: 'Which account is this?', type: 'select', options: acctOptions(p.acct, 'Choose an account') }, p.acct, el => { p.acct = el.value; const o = !!(H.acct[p.acct] && H.acct[p.acct].owed); if (p.table && !p.known) p.map.sign = guessSign(p.table.rows, p.map.columns, o); redraw(); });
  const top = [crumbs('Import', '#/import'), head(`Reading ${s.name}${many}`, btn('Cancel', cancel, 'small'))];
  const ready = !p.table || columnsReady(p.map.columns);
  const matcher = p.table && (!p.known || !ready || p.edit) && h('section', { class: 'panel' }, h('h2', null, ready ? 'Check the columns' : 'Match the columns'), h('p', { class: 'soft prose' }, 'Say what each column holds. Storehouse remembers this layout for next time.'),
    h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, p.table.header.map((name, i) => h('th', null, name, h('select', { 'aria-label': `What ${name} holds`, style: 'min-width:130px;margin-top:4px', onchange: e => { const c = p.map.columns; for (const k in c) if (c[k] === i) delete c[k]; if (e.target.value) c[e.target.value] = i; if (e.target.value === 'date') p.map.dateStyle = guessDateStyle(p.table.rows, i); redraw(); } }, optionList([['', 'Skip'], ...Object.entries(COLUMNS)], Object.keys(p.map.columns).find(k => p.map.columns[k] === i) || '')))))), h('tbody', null, p.table.rows.slice(0, 4).map(r => h('tr', null, p.table.header.map((_, i) => h('td', null, r[i] || ''))))))),
    h('div', { class: 'filters' }, field({ k: 'ds', label: 'Dates are written', type: 'select', options: { mdy: 'Month first (3/14)', dmy: 'Day first (14/3)' } }, p.map.dateStyle, el => { p.map.dateStyle = el.value; redraw(); }).wrap, p.map.columns.amount != null && field({ k: 'sg', label: 'Purchases are', type: 'select', options: { normal: 'Negative numbers', flipped: 'Positive numbers' } }, p.map.sign, el => { p.map.sign = el.value; redraw(); }).wrap));
  if (!ready) return h('div', null, top, h('section', { class: 'panel' }, pickAcct.wrap), matcher, h('p', { class: 'soft', style: 'padding:0 16px' }, 'A date, a description and an amount are the least it needs.'));
  const got = p.table ? tableRows(p.table.rows, p.map) : p;
  if (!p.acct) return h('div', null, top, h('section', { class: 'panel' }, pickAcct.wrap, h('p', { class: 'gap' }, `${got.rows.length} transactions found.`)), matcher);
  const seq = H.txns.reduce((n, t) => Math.max(n, t.seq || 0), 0), plan = planImport({ rows: got.rows, acct: p.acct, existing: db.all.filter(r => r.t === 'txn'), rules: H.rules, cats: H.cats, seq, owed }), sorted = plan.fresh.filter(t => t.cat).length, backs = p.back ? plan.restore : [];
  const save = async () => {
    const batch = new Date().toISOString(), a = H.acct[p.acct], changes = plan.fresh.map(t => add('txn', { ...t, src: p.signature.slice(0, 3), batch }));
    backs.forEach(t => changes.push({ id: t.id, set: { del: false } }));
    if (p.ledger && a.live) { const cents = owed ? -p.ledger.cents : p.ledger.cents, date = p.ledger.date > today() ? today() : p.ledger.date, same = H.bals.find(b => b.acct === p.acct && b.date === date); changes.push(same ? { id: same.id, set: { cents } } : add('bal', { acct: p.acct, date, cents, batch })); }
    const fmt = { name: s.name.replace(/[\d_-]{4,}/g, '').slice(0, 40) || 'Bank file', signature: p.signature, acct: p.acct, ...(p.table ? { columns: p.map.columns, sign: p.map.sign, dateStyle: p.map.dateStyle } : {}) };
    changes.push(p.fmt ? { id: p.fmt.id, set: { ...fmt, name: p.fmt.name } } : add('fmt', fmt));
    await db.save(changes, 'Import');
    if (s.at + 1 < s.parts.length) { s.at++; redraw(); return; }
    view.imp = null; const left = plan.fresh.length - sorted;
    toast(`${plan.fresh.length} added${left ? `, ${left} to sort` : ''}`, 'Undo', () => db.undo()); location.hash = left ? '#/review' : '#/activity';
  };
  const nothing = !plan.fresh.length && !backs.length, bad = got.bad.length;
  return h('div', null, top, h('section', { class: 'panel stack' }, pickAcct.wrap, h('div', { class: 'figs' }, [[plan.fresh.length, 'new'], [plan.already, 'already here'], [plan.pending, 'pending, skipped'], [bad, 'not readable']].filter(([n], i) => n || !i).map(([n, w]) => h('div', { class: 'fig' }, h('b', null, n.toLocaleString('en-US')), h('span', { class: 'soft' }, w)))),
    plan.fresh.length > 0 && h('p', { class: 'soft' }, `${sorted} sorted by your rules. Pending rows are left for a later file, once the bank posts them.`),
    p.ledger && H.acct[p.acct].live && h('p', { class: 'soft' }, `The file says the balance was ${usd(p.ledger.cents)} on ${fullDate(p.ledger.date)}. Storehouse will use it.`),
    plan.restore.length > 0 && field({ k: 'back', label: `Bring back ${plan.restore.length} you removed before`, type: 'check' }, p.back, el => { p.back = el.checked; redraw(); }).wrap,
    h('div', { class: 'btns' }, btn(nothing ? 'Nothing new to add' : `Add ${plan.fresh.length + backs.length}`, save, 'main', { disabled: nothing }), p.known && p.table && !p.edit && btn('Check the columns', () => { p.edit = true; redraw(); }), s.at + 1 < s.parts.length && btn('Skip this account', () => { s.at++; redraw(); }))),
    matcher,
    bad > 0 && h('section', { class: 'panel' }, h('details', null, h('summary', null, `${bad} rows could not be read`), rows(got.bad.slice(0, 50).map(r => row(Array.isArray(r) ? r.filter(Boolean).join(', ') : Object.values(r).join(', ')))))),
    plan.fresh.length > 0 && h('section', { class: 'panel' }, h('h2', null, 'What will be added'), rows(plan.fresh.slice().reverse().slice(0, 100).map(t => row(t.desc, money(t.amt), `${shortDate(t.date)}, ${t.cat ? catName(H, t.cat) : 'needs a category'}`))), plan.fresh.length > 100 && h('p', { class: 'soft' }, `And ${plan.fresh.length - 100} more.`)));
}
