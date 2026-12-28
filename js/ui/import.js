// Bring in a bank file or a pasted table: read it, show what would happen, then save.
import { HELP } from './help.js';
import { ask, askedTitle, btn, crumbs, editor, field, h, head, linkBtn, openRow, panel, pickFile, row, rows, toast, go, optionList, money } from './parts.js';
import { acctOptions } from './txn.js';
import { BY_COPYING, beforeSending } from './notice.js';
import { db, view, today } from '../state.js';
import { add } from '../data/db.js';
import { accountFit, byAccount, columnsReady, gapBefore, guessDateStyle, guessFormat, guessSign, importFrom, planImport, readBankText, readTable, tableRows, txnKey } from '../core/import.js';
import { readPages } from '../core/listing.js';
import { scanRows } from '../core/scan.js';
import { openWorkbook } from '../core/xlsx.js';
import { readPictures } from '../ai.js';
import { usd } from '../core/money.js';
import { balances } from '../core/balances.js';
import { fills, holes } from '../core/holes.js';
import { addDays, fullDate, shortDate } from '../core/dates.js';
import { catName } from '../core/household.js';

const COLUMNS = { date: 'Date', desc: 'Description', amount: 'Amount', debit: 'Money out', credit: 'Money in', bal: 'Running balance', check: 'Check number', cat: 'Category', note: 'Note', status: 'Posted or pending', made: 'Date made (when it differs)', way: 'The word debit or credit', alt: 'Description, if the first is blank', acct: 'Account' };

const PICTURE = /\.(png|jpe?g|webp|heic|heif|gif|bmp)$/i, ACCEPT = '.csv,.tsv,.txt,.ofx,.qfx,.qif,.xlsx,.pdf,text/csv,text/plain,application/pdf,image/*';
export const REACH = [[0, 'Everything in the file'], [30, 'Last 30 days'], [45, 'Last 45 days'], [60, 'Last 60 days'], [90, 'Last 90 days'], [180, 'Last 6 months'], [365, 'Last 12 months']];
const has = r => r.date && r.amt != null;

export function open(src, name, acct) {
  const read = readBankText(src, today());
  if (read.kind === 'empty' || read.statements && !read.statements.length) { toast('Nothing in there looked like transactions.'); return; }
  if (read.kind === 'table') openTable(read.table, name, acct); else start(name, read.statements.map(p => (p.signature === 'list' ? { ...p, loose: true } : p)), acct);
}
const openTable = (table, name, acct) => start(name, byAccount(table).map(x => ({ signature: x.table.signature, table: x.table, label: x.name })), acct);
// A layout is remembered for each account that uses it. One the bank uses for another account too still says what the
// columns hold, but not which account a file belongs to.
const formats = p => (p.loose ? [] : db.h.fmts.filter(f => f.signature === p.signature));
function layoutFor(p, id) {
  const H = db.h, owes = x => !!(H.acct[x] && H.acct[x].owed), list = formats(p), own = list.find(f => f.acct === id), f = own || list.find(x => owes(x.acct) === owes(id)) || list[0];
  if (!p.table) return { fmt: own, map: null, known: !!f };
  const map = { ...guessFormat(p.table, owes(id), today()), ...(f ? { columns: { ...f.columns }, dateStyle: f.dateStyle } : {}) };
  if (f) map.sign = own || owes(f.acct) === owes(id) ? f.sign : guessSign(p.table.rows, map.columns, owes(id));
  return { fmt: own, map, known: !!f };
}
const rowsOf = (p, map) => { if (!p.table) return p.got ? p.got.rows : p.rows; const k = JSON.stringify(map), c = p.read || (p.read = {}); return c[k] || (c[k] = columnsReady(map.columns) ? tableRows(p.table.rows, map).rows : []); };
// How well a file fits each open account. Rows are read the way that account's own layout says.
function fitsOf(p) {
  const k = p.acct + JSON.stringify(p.map || ''), H = db.h; if (p.fitKey === k) return p.fits;
  p.fitKey = k; p.fits = {};
  const txns = {}, bals = {}; H.txns.forEach(t => (txns[t.acct] = txns[t.acct] || []).push(t)); H.bals.forEach(b => (bals[b.acct] = bals[b.acct] || []).push(b));
  H.accts.filter(a => !a.closed).forEach(a => { p.fits[a.id] = accountFit(rowsOf(p, a.id === p.acct ? p.map : layoutFor(p, a.id).map), txns[a.id] || [], a.owed ? [] : bals[a.id]); });
  return p.fits;
}
// The account to start on: the only one the file agrees with, or the only one that has used this layout if nothing speaks
// against it. Otherwise nobody guesses. A list, a PDF or a picture never picks one, because two cards can look the same.
function likely(p) {
  if (p.loose) return '';
  const fits = fitsOf(p), yes = Object.keys(fits).filter(id => fits[id].fit === 'yes'), used = [...new Set(formats(p).map(f => f.acct))].filter(id => fits[id]);
  if (yes.length === 1) return yes[0];
  return used.length === 1 && fits[used[0]].fit !== 'no' && (!yes.length || yes.includes(used[0])) ? used[0] : '';
}
function choose(p, id) { p.acct = id; p.says = null; const x = layoutFor(p, id); p.fmt = x.fmt; if (p.edit || p.table && !p.known) { if (!p.edit) p.map.sign = guessSign(p.table.rows, p.map.columns, !!(db.h.acct[id] && db.h.acct[id].owed)); } else if (p.table) p.map = x.map; }
function start(name, parts, acct) {
  view.pics = null;
  view.imp = { name, parts: parts.map(raw => {
    const p = { bad: [], ...raw, acct: '' }; Object.assign(p, layoutFor(p, ''));
    const to = acct || likely(p); p.asked = !to && formats(p).length > 0; p.acct = to; Object.assign(p, layoutFor(p, to));
    return p;
  }), at: 0 };
  view.redraw();
}

// ---------- files of every kind ----------
export async function openFiles(files, acct) {
  const pics = files.filter(f => PICTURE.test(f.name) || /^image\//.test(f.type));
  if (pics.length && pics.length < files.length || !pics.length && files.length > 1) { toast('Choose one file, or several pictures together.'); return; }
  try {
    if (pics.length) { await addPictures(pics, acct); return; }
    const f = files[0];
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') await openPdf(f, acct);
    else if (/\.xlsx$/i.test(f.name)) await openBook(f, acct);
    else if (/\.(xls|numbers|ods|docx?|zip|json)$/i.test(f.name)) toast('Storehouse cannot read that kind of file. Save it as CSV or .xlsx and try again.');
    else open(await f.text(), f.name, acct);
  } catch (e) { toast(e.message || 'That file could not be read.'); }
}
async function openBook(f, acct) {
  const book = await openWorkbook(await f.arrayBuffer());
  for (const name of book.names) {
    const cells = (await book.sheet(name)).map(r => Array.from(r, c => (c == null ? '' : c))).filter(r => r.some(c => c !== ''));
    if (cells.length < 2) continue;
    const table = readTable(cells);
    if (columnsReady(table.columns)) { openTable(table, f.name, acct); return; }
  }
  toast('No tab in there has a date, a description and an amount. A whole budget workbook goes through Move in, under More.');
}
async function openPdf(f, acct, password) {
  toast('Opening the PDF...');
  const data = await f.arrayBuffer(); let got;
  try { got = await (await import('../data/pdf.js')).readPdf(data.slice(0), password); }
  catch (e) {
    if (!e.locked) throw e;
    editor('This PDF is locked', [{ k: 'pass', label: 'Password for this PDF', type: 'password', required: true, hint: 'Banks often use part of an account number or a ZIP code. It is used once and not kept.' }], {}, async v => { setTimeout(() => openPdf(f, acct, v.pass).catch(x => toast(x.message)), 0); }, { save: 'Open it', intro: password ? e.message : '' });
    return;
  }
  const read = got.words > 40 ? readPages(got.lines, today()) : { rows: [] };
  document.querySelectorAll('.toast').forEach(t => t.parentNode.removeChild(t));
  if (read.rows.length) { start(f.name, [{ signature: 'pdf', loose: true, bad: [], ...read, file: password ? null : f }], acct); return; }
  if (password) { toast('It opened, but no transactions could be read from it. Copy the rows out of it and paste them here.'); return; }
  view.pics = { acct, pdf: true, why: got.words > 40 ? 'The words in this PDF were read here, but its rows could not be told apart.' : 'This PDF is a scan, so there are no words in it to read.', files: await pdfParts(f, got.pages) }; view.redraw();
}
const base64 = blob => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result.split(',')[1]); r.onerror = () => no(new Error('That file could not be read.')); r.readAsDataURL(blob); });
async function pdfParts(f, pages) {
  if (f.size > 20e6 || pages > 40) throw new Error('That PDF is too long to read at once. Split it, or choose one month.');
  return [{ name: f.name, parts: [{ type: 'application/pdf', data: await base64(f) }] }];
}
async function addPictures(files, acct) {
  const { prepare } = await import('./pictures.js'), old = view.pics && !view.pics.pdf ? view.pics.files : [];
  if (old.length + files.length > 24) throw new Error('Up to 24 pictures at a time, please.');
  const made = []; for (const f of files) made.push(await prepare(f));
  view.imp = null; view.pics = { acct: acct || (view.pics || {}).acct, files: old.concat(made) }; view.redraw();
}

// A file dropped anywhere on the page, which is how a laptop's Downloads folder is quickest.
export async function dropped(files) {
  if (!db.h.accts.length) { toast('Add an account first.'); return; }
  if (location.hash.split('?')[0] !== '#/import') { location.hash = '#/import'; await new Promise(r => setTimeout(r, 0)); }
  await openFiles(files);
}
// Takes back all of an import: what it added, removed rows it brought back, and a balance it replaced.
const dayOf = b => { const d = new Date(b), two = n => String(n).padStart(2, '0'); return isNaN(d) ? today() : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
async function undoImport(b) {
  const H = db.h;
  await db.save([...H.txns.filter(t => t.batch === b).map(t => ({ id: t.id, set: { del: true, k: 'undone|' + t.id } })), ...H.txns.filter(t => t.back === b && t.batch !== b).map(t => ({ id: t.id, set: { del: true } })),
    ...H.bals.filter(x => x.batch === b).map(x => ({ id: x.id, set: { del: true } })), ...H.bals.filter(x => x.over === b && x.batch !== b).map(x => ({ id: x.id, set: { cents: x.was, over: null } }))], 'Import undone');
  toast('Import undone', 'Undo', () => db.undo());
}
const COPY_ROWS = BY_COPYING + ' Then paste them on this page. If the bank\'s own web page shows the list, copying the rows from there is best of all.';
export function importer(args) {
  const H = db.h, s = view.imp;
  if (!H.accts.length) return h('div', null, crumbs('Activity', '#/activity'), head('Import'), panel('Add an account first', 'Storehouse needs to know which account a file belongs to.', h('div', { class: 'btns' }, go('Add an account', '#/accounts', 'main'))));
  if (s) return review(s);
  if (view.pics) return sending(view.pics);
  const text = h('textarea', { 'aria-label': 'Pasted transactions', placeholder: 'Paste rows copied from your bank\'s website, or a screenshot', rows: 6 }), batches = [...new Set(H.txns.map(t => t.batch).filter(Boolean))].sort().reverse();
  const take = files => openFiles(files, args.acct);
  text.addEventListener('paste', e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])]; if (f.length) { e.preventDefault(); take(f); } });
  return h('div', null, crumbs('Activity', '#/activity'), head('Import'),
    panel('Choose a file from your bank', 'Any CSV, Excel, OFX, QFX or QIF download works, whatever its columns, and so does a PDF statement. These are read on this device.', h('p', { class: 'wide-only soft' }, 'You can also drop files anywhere on this page.'), h('div', { class: 'btns' }, btn('Choose a file', () => pickFile(ACCEPT, take, true), 'main'))),
    panel('No download? Use screenshots', 'Choose one or more pictures of the transactions. Claude reads them with your own key, and you check the rows before anything is saved.', h('div', { class: 'btns' }, btn('Choose pictures', () => pickFile('image/*', take, true))), h('details', null, h('summary', null, 'Without a Claude key'), h('p', { class: 'soft prose' }, COPY_ROWS))),
    panel('Or paste', 'A copied table works, and so does a list with a name, a date and an amount on separate lines, in any order.', text, h('div', { class: 'btns' }, btn('Read it', () => { if (text.value.trim()) open(text.value, 'pasted rows', args.acct); else toast('Paste something first.'); }))),
    batches.length > 0 && panel(batches.length > 1 ? 'Recent imports' : 'Last import', 'Undoing one takes out everything it added, and puts back any balance it changed.', rows(batches.slice(0, 6).map(b => { const list = H.txns.filter(t => t.batch === b), to = H.acct[list[0].acct] ? H.acct[list[0].acct].name : 'an account';
      return h('li', { class: 'row' }, h('span', { class: 'l' }, to, h('span', { class: 'soft' }, `${list.length} ${list.length === 1 ? 'transaction' : 'transactions'}, added ${fullDate(dayOf(b))}`), h('span', { class: 'acts' }, linkBtn('Undo this import', () => ask('Undo the whole import?', `${list.length} ${list.length === 1 ? 'transaction leaves' : 'transactions leave'} ${to}, and so does any change made to them since. You can import the file again.`, 'Undo import', () => undoImport(b), true), { 'aria-label': `Undo this import into ${to}, ${list.length} transactions` })))); }))),
    H.fmts.length > 0 && panel('Remembered layouts', 'Storehouse knows how to read these. When two accounts at a bank share a layout, it checks the amounts and balances to tell which one a file is for.', rows(H.fmts.map(f => h('li', { class: 'row' }, h('span', { class: 'l' }, f.name, h('span', { class: 'soft' }, H.acct[f.acct] ? H.acct[f.acct].name : '')), linkBtn('Forget', () => db.save([{ id: f.id, set: { del: true } }], 'Layout forgotten')))))));
}

// ---------- pictures: say what leaves the device, then send ----------
const sending = p => beforeSending(p, { back: ['Activity', '#/activity'], redraw: () => view.redraw(), cancel: () => { view.pics = null; view.redraw(); }, add: () => pickFile('image/*', f => openFiles(f, p.acct), true),
  instead: p.pdf ? 'Open the PDF, copy the rows, and paste them on the import page. For a scan, use your device\'s own text copying.' : COPY_ROWS,
  read: async (parts, step, what) => {
    const got = await readPictures(parts, step);
    if (view.pics !== p) return true;
    if (!got) return false;
    const read = scanRows(got, today());
    if (!read.rows.length) { toast('No transactions were found in there.'); return false; }
    start(p.pdf ? p.files[0].name : what, [{ signature: 'pic', loose: true, ...read, seen: p.files.map(f => f.thumb).filter(Boolean) }], p.acct); return true;
  } });

function review(s) {
  const H = db.h, p = s.parts[s.at], owed = !!(H.acct[p.acct] && H.acct[p.acct].owed), redraw = () => view.redraw();
  const cancel = () => { view.imp = null; redraw(); }, many = s.parts.length > 1 ? ` (${p.label ? p.label + ', ' : ''}${s.at + 1} of ${s.parts.length})` : '';
  const pickAcct = field({ k: 'acct', label: 'Which account is this?', type: 'select', help: HELP.imp.acct, options: acctOptions(p.acct, 'Choose an account') }, p.acct, el => { choose(p, el.value); redraw(); });
  const top = [crumbs('Import', '#/import'), head(`Reading ${s.name}${many}`, btn('Cancel', cancel, 'small'))];
  const ready = !p.table || columnsReady(p.map.columns);
  const matcher = p.table && (!p.known || !ready || p.edit) && h('section', { class: 'panel' }, askedTitle(ready ? 'Check the columns' : 'Match the columns', HELP.imp.columns), h('p', { class: 'soft prose' }, 'Say what each column holds. Storehouse remembers this layout for next time.'),
    h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, p.table.header.map((name, i) => h('th', null, String(name), h('select', { 'aria-label': `What ${name} holds`, style: 'min-width:130px;margin-top:4px', onchange: e => { const c = p.map.columns; for (const k in c) if (c[k] === i) delete c[k]; if (e.target.value) c[e.target.value] = i; if (e.target.value === 'date') p.map.dateStyle = guessDateStyle(p.table.rows, i); redraw(); } }, optionList([['', 'Skip'], ...Object.entries(COLUMNS)], Object.keys(p.map.columns).find(k => p.map.columns[k] === i) || '')))))), h('tbody', null, p.table.rows.slice(0, 4).map(r => h('tr', null, p.table.header.map((_, i) => h('td', null, r[i] || ''))))))),
    h('div', { class: 'filters' }, field({ k: 'ds', label: 'Dates are written', type: 'select', help: HELP.imp.dates, options: { mdy: 'Month first (3/14)', dmy: 'Day first (14/3)' } }, p.map.dateStyle, el => { p.map.dateStyle = el.value; redraw(); }).wrap, p.map.columns.amount != null && field({ k: 'sg', label: 'Purchases are', type: 'select', help: HELP.imp.sign, options: { normal: 'Negative numbers', flipped: 'Positive numbers' } }, p.map.sign, el => { p.map.sign = el.value; redraw(); }).wrap));
  if (!ready) return h('div', null, top, h('section', { class: 'panel' }, pickAcct.wrap), matcher, h('p', { class: 'soft', style: 'padding:0 16px' }, 'A date, a description and an amount are the least it needs.'));
  // Rows are read once and then belong to the person, so a correction stays until the columns are matched another way.
  const key = p.table ? JSON.stringify(p.map) : 'read'; if (p.key !== key) { p.key = key; p.got = p.table ? tableRows(p.table.rows, p.map) : { rows: p.rows, bad: p.bad }; }
  const got = p.got;
  if (!p.acct) return h('div', null, top, h('section', { class: 'panel' }, pickAcct.wrap, h('p', { class: 'gap' }, `${got.rows.length} transactions found.${p.asked ? ' More than one account could use this layout, so say which one it is.' : ''}`)), matcher);
  const name = H.acct[p.acct].name, all = db.all.filter(r => r.t === 'txn'), loose = p.loose || all.some(t => t.acct === p.acct && /^(lis|pdf|pic)/.test(t.src || ''));
  got.rows.forEach(r => { if (r.was) r.k = txnKey({ ...r.was, acct: p.acct }); });
  const seq = H.txns.reduce((n, t) => Math.max(n, t.seq || 0), 0), plan = planImport({ rows: got.rows.filter(r => !r.skip && (r.pending || has(r))), acct: p.acct, existing: all, rules: H.rules, cats: H.cats, seq, owed, loose });
  // Older rows are matched like the rest, so only ones that are truly new count as left out. A row corrected or kept by hand stays.
  const reach = importFrom(Number(H.set.importDays), today(), H.txns.filter(t => t.acct === p.acct)), usual = reach && addDays(today(), -H.set.importDays), mineNow = H.txns.filter(t => t.acct === p.acct), gapsNow = owed || p.loose ? [] : holes(mineNow), filled = fills(gapsNow, plan.from.filter(r => !r.pending)), old = r => !p.older && !!reach && !!r.date && r.date < reach && !r.was && !r.keep && !(filled.has(r) && p.fill !== false);
  const late = p.older ? 0 : plan.from.filter(old).length, newest = H.txns.reduce((d, t) => (t.acct === p.acct && t.date > d ? t.date : d), ''), missed = newest ? plan.from.filter(r => old(r) && r.date > newest).length : 0;
  const fillers = plan.from.filter(r => filled.has(r) && reach && r.date < reach), mended = new Set(fillers.map(r => filled.get(r))).size;
  const couldBe = plan.from.filter(r => reach && r.date < reach && !r.was && !r.keep).length, kept = plan.from.map(r => !old(r));
  plan.fresh = plan.fresh.filter((_, i) => kept[i]); plan.from = plan.from.filter((_, i) => kept[i]); plan.alike = plan.alike.filter(x => !old(x.row)); plan.reworded = plan.reworded.filter(x => !old(x.row)).reverse(); plan.restore = plan.restore.filter(t => p.older || !reach || t.date >= reach);
  const sorted = plan.fresh.filter(t => t.cat).length, backs = p.back ? plan.restore : [];
  const alike = new Map(plan.alike.map(x => [x.row, x.txn])), odd = got.rows.filter(r => !r.pending && !old(r) && (r.look || r.skip || !has(r) || alike.has(r)));
  const fix = r => editor('Fix this row', [{ k: 'date', label: 'Date', type: 'date', required: true }, { k: 'desc', label: 'Description', required: true }, { k: 'amt', label: 'Amount', type: 'money', required: true }, { k: 'way', label: 'Which way did it go?', type: 'select', options: { out: 'Money out', in: 'Money in' } }], { ...r, amt: r.amt == null ? null : Math.abs(r.amt), way: r.amt > 0 ? 'in' : 'out' }, async v => {
    if (!r.was && has(r)) r.was = { date: r.date, desc: r.desc, amt: r.amt };
    Object.assign(r, { date: v.date, desc: v.desc, amt: v.way === 'in' ? v.amt : -v.amt, skip: false, look: '' }); redraw();
  }, { remove: r.skip ? null : () => { r.skip = true; redraw(); }, removeLabel: 'Leave it out' });
  const fits = fitsOf(p), mine = fits[p.acct] || {}, better = mine.fit === 'yes' ? null : H.accts.find(a => a.id !== p.acct && fits[a.id] && fits[a.id].fit === 'yes'), wrong = better || !p.loose && mine.fit === 'no';
  const doubt = !wrong ? '' : [mine.fit === 'no' && `${name} has transactions on these same days, and ${mine.same ? `only ${mine.same} of ${mine.of} match` : 'none of them match'}.`, better && `The amounts and balances match ${better.name}.`].filter(Boolean).join(' ');
  const save = async () => {
    const batch = new Date().toISOString(), a = H.acct[p.acct], changes = plan.fresh.map(t => add('txn', { ...t, src: p.signature.slice(0, 3), batch }));
    backs.forEach(t => changes.push({ id: t.id, set: { del: false, back: batch } }));
    if (ledger && a.live) { const cents = owed ? -p.ledger.cents : p.ledger.cents, date = p.ledger.date > today() ? today() : p.ledger.date, same = H.bals.find(b => b.acct === p.acct && b.date === date); changes.push(same ? { id: same.id, set: { cents, was: same.cents, over: batch } } : add('bal', { acct: p.acct, date, cents, batch })); }
    if (p.says != null && a.live && !ledger) { const same = H.bals.find(b => b.acct === p.acct && b.date === today()); changes.push(same ? { id: same.id, set: { cents: p.says, was: same.cents, over: batch } } : add('bal', { acct: p.acct, date: today(), cents: p.says, batch })); }
    if (!p.loose) { const fmt = { name: s.name.replace(/[\d_-]{4,}/g, '').slice(0, 40) || 'Bank file', signature: p.signature, acct: p.acct, ...(p.table ? { columns: p.map.columns, sign: p.map.sign, dateStyle: p.map.dateStyle } : {}) }; changes.push(p.fmt ? { id: p.fmt.id, set: { ...fmt, name: p.fmt.name } } : add('fmt', fmt)); }
    await db.save(changes, 'Import');
    if (s.at + 1 < s.parts.length) { s.at++; redraw(); return; }
    view.imp = null; const left = plan.fresh.length - sorted;
    toast(`${plan.fresh.length} added${left ? `, ${left} to sort` : ''}`, 'Undo', () => db.undo()); location.hash = left ? '#/review' : '#/activity';
  };
  // A card's statement cannot set the balance of a checking account, or the other way around.
  const gap = plan.already ? null : gapBefore(got.rows, H.txns.filter(t => t.acct === p.acct));
  const ledger = p.ledger && (p.card == null || p.card === owed) ? p.ledger : null;
  const flow = way => Math.abs(plan.fresh.reduce((n, t) => n + (t.amt * way > 0 ? t.amt : 0), 0));
  const act = H.acct[p.acct], coming = plan.fresh.map(t => ({ ...t, batch: '~' })), then = !act.live || ledger || wrong ? null : p.says != null ? p.says : balances({ accts: [act], bals: H.bals.filter(b => b.acct === p.acct), txns: mineNow.concat(coming, backs).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) }).on(p.acct, today());
  const nothing = !plan.fresh.length && !backs.length && p.says == null, bad = got.bad.length, show = p.all ? 1e6 : 100, sum = got.rows.reduce((n, r) => n + (r.pending || r.skip ? 0 : r.amt || 0), 0), off = p.check && p.check.off + sum - (p.sum == null ? p.sum = sum : p.sum);
  const why = r => (!has(r) ? r.look || 'The date or amount is missing.' : r.skip ? r.look || 'Left out.' : alike.has(r) ? `Looks like "${alike.get(r).desc}" on ${shortDate(alike.get(r).date)}, already here.` : r.look), on = r => !r.skip && has(r) && !alike.has(r);
  return h('div', null, top, h('section', { class: 'panel stack' }, pickAcct.wrap, h('div', { class: 'figs' }, [[plan.fresh.length, 'new'], [plan.already, 'already here'], [odd.length, 'worth checking'], [late, 'older, left out'], [plan.pending, 'pending, skipped'], [bad + (p.missed || 0), 'not readable']].filter(([n], i) => n || !i).map(([n, w]) => h('div', { class: 'fig' }, h('b', null, n.toLocaleString('en-US')), h('span', { class: 'soft' }, w)))),
    wrong && h('p', { class: 'bad', role: 'alert' }, h('b', null, `This does not look like ${name}. `), doubt),
    better && h('div', { class: 'btns' }, btn(`Use ${better.name} instead`, () => { choose(p, better.id); redraw(); }, 'main')),
    p.signature === 'pic' && h('p', null, 'Claude read these. Compare them with the pictures before you add them.'),
    p.check && (off ? h('p', { class: 'bad' }, `These rows are ${usd(Math.abs(off))} away from the statement's own balances. One may be missing, repeated or misread.`) : h('p', null, `The rows add up to the statement's own balances, ${usd(p.check.open)} to ${usd(p.check.close)}.`)),
    gap && h('p', { class: gap.sure ? 'bad' : 'warn' }, `${gap.sure ? 'Some transactions are missing' : 'There may be days missing'} between ${fullDate(gap.from)}, the newest one already in ${name}, and ${fullDate(gap.to)}, where this begins. ${gap.sure ? 'The bank\'s running balance does not carry on from there.' : 'If the account was used in between, those are not here.'} You can add these now, then download again from ${shortDate(gap.from)}. Nothing is added twice.`),
    !p.older && fillers.length > 0 && field({ k: 'fill', label: `Fill in ${fillers.length} missing from earlier days`, type: 'check', help: HELP.imp.fill }, p.fill !== false, el => { p.fill = el.checked; redraw(); }).wrap,
    !p.older && fillers.length > 0 && h('p', { class: 'soft' }, `They fit ${mended} of the ${gapsNow.length} ${gapsNow.length === 1 ? 'gap' : 'gaps'} in ${name}, and add up to the cent to what the bank's balance says is missing.`),
    late > 0 && h('p', null, `Transactions from before ${fullDate(reach)} are left out.`, reach < usual && ' That is further back than usual, because it is the last day imported here.'),
    missed > 0 && h('p', { class: 'warn' }, `${missed.toLocaleString('en-US')} of them ${missed === 1 ? 'is' : 'are'} later than ${fullDate(newest)}, the newest one already in ${name}. To fill that in, choose to go further back.`),
    h('div', { class: 'filters' }, field({ k: 'reach', label: 'How far back to go', type: 'select', options: REACH, help: HELP.imp.days }, H.set.importDays, el => { p.older = false; db.save([{ id: 'set', set: { importDays: Number(el.value) } }], 'Import setting changed'); }).wrap),
    couldBe > 0 && field({ k: 'older', label: 'Bring in the older ones too, just this time', type: 'check' }, p.older, el => { p.older = el.checked; redraw(); }).wrap,
    plan.fresh.length > 0 && h('p', null, `Money out ${usd(flow(-1))}, money in ${usd(flow(1))}.`),
    plan.fresh.length > 0 && h('p', { class: 'soft' }, `${sorted} sorted by your rules.${plan.pending ? ' Pending rows are left for later, once the bank posts them.' : ''}`),
    ledger && H.acct[p.acct].live && h('p', { class: 'soft' }, `The file says the balance was ${usd(owed ? -ledger.cents : ledger.cents)} on ${fullDate(ledger.date)}. Storehouse will use it.`),
    plan.reworded.length > 0 && h('details', null, h('summary', null, `${plan.reworded.length} already here under another name`), h('p', { class: 'soft prose' }, 'Same day, same amount and same account, and either one name is the other cut short or the bank\'s running balance after both is the same. They are not added again.'), rows(plan.reworded.slice(0, 100).map(x => h('li', { class: 'row' }, h('span', { class: 'l' }, x.row.desc, h('span', { class: 'soft' }, `${fullDate(x.row.date)}, here as "${x.txn.desc}"`), h('span', { class: 'acts' }, linkBtn('Add it anyway', () => { x.row.keep = true; redraw(); }, { 'aria-label': `Add ${x.row.desc} anyway` }))), h('span', { class: 'r' }, money(x.row.amt)))))),
    plan.restore.length > 0 && field({ k: 'back', label: `Bring back ${plan.restore.length} you removed before`, type: 'check' }, p.back, el => { p.back = el.checked; redraw(); }).wrap,
    then !== null && h('p', null, `${name} will then show ${usd(then)}${owed ? ' owed' : ''}. `, linkBtn('The bank says something else', () => editor('What does the bank say?', [{ k: 'cents', label: owed ? 'Amount owed now' : 'Balance now', type: 'money', negative: true, required: true, help: HELP.acct.open, hint: 'Use Current or Posted, not Available.' }], { cents: then }, async v => { p.says = v.cents; redraw(); }, { save: 'Use this', intro: 'It is saved as today\'s balance when you add these.' }))),
    h('div', { class: 'btns' }, btn(nothing ? 'Nothing new to add' : `Add ${plan.fresh.length + backs.length} to ${name}`, wrong ? () => ask(`Add these to ${name} anyway?`, `${doubt} If this is the wrong account, its totals and balance will be off.`, `Yes, it is ${name}`, save, true) : save, better ? null : 'main', { disabled: nothing }), p.known && p.table && !p.edit && btn('Check the columns', () => { p.edit = true; redraw(); }), p.file && (off || p.missed > 0 || odd.length > 0) && btn('Read it with Claude instead', async () => { try { view.pics = { acct: p.acct, pdf: true, files: await pdfParts(p.file, 1) }; view.imp = null; redraw(); } catch (e) { toast(e.message); } }), s.at + 1 < s.parts.length && btn('Skip this account', () => { s.at++; redraw(); }))),
    matcher,
    p.seen && p.seen.length > 0 && h('section', { class: 'panel' }, h('details', { open: p.look !== false, ontoggle: e => { p.look = e.target.open; } }, h('summary', null, p.seen.length > 1 ? 'The pictures' : 'The picture'), h('ul', { class: 'thumbs big' }, p.seen.map((src, i) => h('li', null, h('img', { src, alt: `Picture ${i + 1}` })))))),
    odd.length > 0 && h('section', { class: 'panel' }, h('h2', null, 'Worth checking'), rows(odd.map(r => h('li', { class: 'row' }, h('span', { class: 'l' }, r.desc, h('span', { class: 'soft' }, `${r.date ? shortDate(r.date) + '. ' : ''}${why(r)}`), h('span', { class: 'acts' }, linkBtn('Fix', () => fix(r), { 'aria-label': `Fix ${r.desc}` }), has(r) && (on(r) ? linkBtn('Leave it out', () => { r.skip = true; redraw(); }, { 'aria-label': `Leave out ${r.desc}` }) : linkBtn('Add it anyway', () => { r.skip = false; r.keep = true; redraw(); }, { 'aria-label': `Add ${r.desc} anyway` })), r.look && on(r) && linkBtn('Looks right', () => { r.look = ''; redraw(); }, { 'aria-label': `${r.desc} looks right` }))), h('span', { class: 'r' }, r.amt == null ? 'No amount' : money(r.amt)))))),
    bad > 0 && h('section', { class: 'panel' }, h('details', null, h('summary', null, `${bad} rows could not be read`), rows(got.bad.slice(0, 50).map(r => row(Array.isArray(r) ? r.filter(Boolean).join(', ') : Object.values(r).join(', ')))))),
    plan.fresh.length > 0 && h('section', { class: 'panel' }, h('h2', null, 'What will be added'), h('p', { class: 'soft' }, 'Choose a row to correct it or leave it out.'), rows(plan.fresh.map((t, i) => [t, plan.from[i]]).reverse().slice(0, show).map(([t, r]) => openRow(t.desc, money(t.amt), `${fullDate(t.date)}, ${t.cat ? catName(H, t.cat) : 'needs a category'}`, () => fix(r)))), plan.fresh.length > show && h('div', { class: 'btns' }, btn(`Show ${plan.fresh.length - 100} more`, () => { p.all = true; redraw(); }))));
}
