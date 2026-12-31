// Bring in a bank file or a pasted table: read it, show what would happen, then save.
import { HELP } from './help.js';
import { ask, askedTitle, btn, crumbs, editor, field, h, head, linkBtn, openRow, panel, pickFile, row, rows, toast, go, optionList, money } from './parts.js';
import { acctOptions } from './txn.js';
import { BY_COPYING, beforeSending } from './notice.js';
import { db, bal, view, today } from '../state.js';
import { add } from '../data/db.js';
import { accountFit, byAccount, columnsReady, endsEarly, gapBefore, guessDateStyle, guessFormat, guessSign, importFrom, pairAcct, planImport, readBankText, readTable, tableRows, txnKey } from '../core/import.js';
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

// What a file, or pasted text, holds: one part for each account in it.
function partsIn(src) {
  const read = readBankText(src, today());
  if (read.kind === 'table') return tableParts(read.table);
  if (read.kind === 'empty' || !read.statements.length) throw new Error('Nothing in there looked like transactions.');
  return read.statements.map(p => (p.signature === 'list' ? { ...p, loose: true } : p));
}
const tableParts = table => { if (!table.rows.length) throw new Error('Nothing in there looked like transactions.'); return byAccount(table).map(x => ({ signature: x.table.signature, table: x.table, label: x.name })); };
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
// against it. Otherwise nobody guesses. For a list, a PDF or a picture only the transactions count, because two cards can look the same.
function likely(p) {
  if (p.loose) return (p.pair && p.pair.id) || '';
  const fits = fitsOf(p), yes = Object.keys(fits).filter(id => fits[id].fit === 'yes'), used = [...new Set(formats(p).map(f => f.acct))].filter(id => fits[id]);
  if (yes.length === 1) return yes[0];
  return used.length === 1 && fits[used[0]].fit !== 'no' && (!yes.length || yes.includes(used[0])) ? used[0] : '';
}
function choose(p, id) { p.acct = id; p.says = null; const x = layoutFor(p, id); p.fmt = x.fmt; if (p.edit || p.table && !p.known) { if (!p.edit) p.map.sign = guessSign(p.table.rows, p.map.columns, !!(db.h.acct[id] && db.h.acct[id].owed)); } else if (p.table) p.map = x.map; }
// acct: chosen by the person. guess: the account a picture names, used when its transactions do not say.
const settleIn = (name, raw, acct, guess) => {
  const p = { bad: [], ...raw, name, acct: '' }; Object.assign(p, layoutFor(p, ''));
  if (p.loose) p.pair = pairAcct(p.rows || [], db.h.txns, db.h.accts.filter(a => !a.closed).map(a => a.id));
  const to = acct || likely(p) || guess || ''; if (p.pair) p.maybe = p.pair.id || p.pair.maybe; p.asked = !to && formats(p).length > 0; p.acct = to; Object.assign(p, layoutFor(p, to));
  return p;
};
// files: [{ name, parts }]. One account's worth is reviewed right away. More become a list, each with its own account.
// Files opened while others wait join them. missed: files that could not be read, and why.
function start(files, acct, missed = []) {
  const old = view.imp, made = files.flatMap(f => f.parts.map(x => settleIn(f.name, x, acct))), parts = (old ? old.parts : []).concat(made);
  view.pics = null; if (!parts.length && !missed.length) return;
  view.imp = { parts, missed: (old ? old.missed : []).concat(missed), many: !!(old && old.many) || parts.length > 1 || missed.length > 0, at: null };
  view.redraw();
}

// ---------- files of every kind ----------
const isPicture = f => PICTURE.test(f.name) || /^image\//.test(f.type), isPdf = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf', clearToasts = () => document.querySelectorAll('.toast').forEach(t => t.parentNode.removeChild(t));
export async function openFiles(files, acct) {
  const pics = files.filter(isPicture), rest = files.filter(f => !pics.includes(f));
  try {
    if (!rest.length) { await addPictures(pics, acct); return; }
    if (files.length === 1 && isPdf(rest[0])) { await openPdf(rest[0], acct); return; }
    if (files.length === 1) { start([{ name: rest[0].name, parts: await partsOf(rest[0]) }], acct); return; }
    // Several at once can be for several accounts, so each file speaks for itself.
    toast('Reading the files...');
    const { read, missed } = await readSome(files);
    clearToasts(); start(read, '', missed);
  } catch (e) { toast(e.message || 'That file could not be read.'); }
}
// Reads each file by itself. missed says why one could not be, and alone when opening it by itself on the import page may do it.
async function readSome(files) {
  const read = [], missed = [];
  for (const f of files) {
    if (isPicture(f)) { missed.push({ name: f.name, file: f, alone: true, why: 'Pictures are read on their own. Add these files first, then choose the pictures.' }); continue; }
    try { read.push({ name: f.name, parts: isPdf(f) ? await pdfRows(f) : await partsOf(f) }); } catch (e) { missed.push({ name: f.name, file: f, alone: isPdf(f), why: e.locked ? 'This PDF is locked. Open it on its own to type its password.' : e.message || 'That file could not be read.' }); }
  }
  return { read, missed };
}
async function partsOf(f) {
  if (/\.xlsx$/i.test(f.name)) return bookParts(f);
  if (/\.(xls|numbers|ods|docx?|zip|json)$/i.test(f.name)) throw new Error('Storehouse cannot read that kind of file. Save it as CSV or .xlsx and try again.');
  return partsIn(await f.text());
}
async function bookParts(f) {
  const book = await openWorkbook(await f.arrayBuffer());
  for (const name of book.names) {
    const cells = (await book.sheet(name)).map(r => Array.from(r, c => (c == null ? '' : c))).filter(r => r.some(c => c !== ''));
    if (cells.length < 2) continue;
    const table = readTable(cells);
    if (columnsReady(table.columns)) return tableParts(table);
  }
  throw new Error('No tab in there has a date, a description and an amount. A whole budget workbook goes through Move in, under More.');
}
const pdfText = async (f, password) => { const got = await (await import('../data/pdf.js')).readPdf(await f.arrayBuffer(), password); return { ...got, read: got.words > 40 ? readPages(got.lines, today()) : { rows: [] } }; };
const pdfPart = (f, read, password) => [{ signature: 'pdf', loose: true, bad: [], ...read, file: password ? null : f }];
async function pdfRows(f) {
  const { read } = await pdfText(f);
  if (!read.rows.length) throw new Error('No transactions could be read from this PDF. Open it on its own for other ways to read it.');
  return pdfPart(f, read);
}
async function openPdf(f, acct, password) {
  toast('Opening the PDF...');
  let got;
  try { got = await pdfText(f, password); }
  catch (e) {
    if (!e.locked) throw e;
    editor('This PDF is locked', [{ k: 'pass', label: 'Password for this PDF', type: 'password', required: true, hint: 'Banks often use part of an account number or a ZIP code. It is used once and not kept.' }], {}, async v => { setTimeout(() => openPdf(f, acct, v.pass).catch(x => toast(x.message)), 0); }, { save: 'Open it', intro: password ? e.message : '' });
    return;
  }
  clearToasts();
  if (got.read.rows.length) { start([{ name: f.name, parts: pdfPart(f, got.read, password) }], acct); return; }
  if (password) { toast('It opened, but no transactions could be read from it. Copy the rows out of it and paste them here.'); return; }
  view.imp = null; view.pics = { acct, pdf: true, why: got.words > 40 ? 'The words in this PDF were read here, but its rows could not be told apart.' : 'This PDF is a scan, so there are no words in it to read.', files: await pdfParts(f, got.pages) }; view.redraw();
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
    ...H.bals.filter(x => x.batch === b).map(x => ({ id: x.id, set: { del: true } })), ...H.bals.filter(x => x.over === b && x.batch !== b).map(x => ({ id: x.id, set: { cents: x.was, over: null, seen: null, asked: x.wasSeen || null } }))], 'Import undone');
  toast('Import undone', 'Undo', () => db.undo());
}
const COPY_ROWS = BY_COPYING + ' Then paste them on this page. If the bank\'s own web page shows the list, copying the rows from there is best of all.';
export function importer(args) {
  const H = db.h, s = view.imp;
  if (!H.accts.length) return h('div', null, crumbs('Activity', '#/activity'), head('Import'), panel('Add an account first', 'Storehouse needs to know which account a file belongs to.', h('div', { class: 'btns' }, go('Add an account', '#/accounts', 'main'))));
  if (s) return s.many && s.at == null ? basket(s) : review(s);
  if (view.pics) return sending(view.pics);
  const text = h('textarea', { 'aria-label': 'Pasted transactions', placeholder: 'Paste rows copied from your bank\'s website, or a screenshot', rows: 6 }), batches = [...new Set(H.txns.map(t => t.batch).filter(Boolean))].sort().reverse();
  const take = files => openFiles(files, args.acct);
  text.addEventListener('paste', e => { const f = [...(e.clipboardData ? e.clipboardData.files : [])]; if (f.length) { e.preventDefault(); take(f); } });
  return h('div', null, crumbs('Activity', '#/activity'), head('Import'),
    panel('Choose files from your bank', 'Any CSV, Excel, OFX, QFX or QIF download works, whatever its columns, and so does a PDF statement. These are read on this device.', h('p', { class: 'soft' }, 'Choose several at once and you can say which account each one is for on one page.'), h('p', { class: 'wide-only soft' }, 'You can also drop files anywhere on this page.'), h('div', { class: 'btns' }, btn('Choose files', () => pickFile(ACCEPT, take, true), 'main'))),
    panel('No download? Use screenshots', 'Choose one or more pictures of the transactions. Claude reads them with your own key, and you check the rows before anything is saved.', h('div', { class: 'btns' }, btn('Choose pictures', () => pickFile('image/*', take, true))), h('details', null, h('summary', null, 'Without a Claude key'), h('p', { class: 'soft prose' }, COPY_ROWS))),
    panel('Or paste', 'A copied table works, and so does a list with a name, a date and an amount on separate lines, in any order.', text, h('div', { class: 'btns' }, btn('Read it', () => { if (!text.value.trim()) { toast('Paste something first.'); return; } try { start([{ name: 'pasted rows', parts: partsIn(text.value) }], args.acct); } catch (e) { toast(e.message); } }))),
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
    start([{ name: p.pdf ? p.files[0].name : what, parts: [{ signature: 'pic', loose: true, ...read, seen: p.files.map(f => f.thumb).filter(Boolean) }] }], p.acct); return true;
  } });

// ---------- what adding one part would do ----------
const isOwed = p => !!(db.h.acct[p.acct] && db.h.acct[p.acct].owed), isReady = p => !p.table || columnsReady(p.map.columns);
// Rows are read once and then belong to the person, so a correction stays until the columns are matched another way.
function gotOf(p) { const key = p.table ? JSON.stringify(p.map) : 'read'; if (p.key !== key) { p.key = key; p.got = p.table ? tableRows(p.table.rows, p.map) : { rows: p.rows, bad: p.bad }; } return p.got; }
// before: what the parts going in ahead of this one will add to the same account, as given back by this same function.
function weigh(p, before = []) {
  const H = db.h, owed = isOwed(p), got = gotOf(p), ahead = before.flatMap(w => w.coming), revived = new Set(before.flatMap(w => w.backs.map(t => t.id)));
  const name = H.acct[p.acct].name, all = db.all.filter(r => r.t === 'txn').map(t => (revived.has(t.id) ? { ...t, del: false } : t)).concat(ahead), loose = p.loose || all.some(t => t.acct === p.acct && /^(lis|pdf|pic)/.test(t.src || ''));
  got.rows.forEach(r => { if (r.was) r.k = txnKey({ ...r.was, acct: p.acct }); });
  const seq = H.txns.concat(ahead).reduce((n, t) => Math.max(n, t.seq || 0), 0), plan = planImport({ rows: got.rows.filter(r => !r.skip && (r.pending || has(r))), acct: p.acct, existing: all, rules: H.rules, cats: H.cats, seq, owed, loose });
  // Older rows are matched like the rest, so only ones that are truly new count as left out. A row corrected or kept by hand stays.
  const reach = importFrom(Number(H.set.importDays), today(), H.txns.filter(t => t.acct === p.acct)), usual = reach && addDays(today(), -H.set.importDays), mineNow = H.txns.filter(t => t.acct === p.acct).concat(ahead, before.flatMap(w => w.backs)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)), gapsNow = owed || p.loose ? [] : holes(mineNow), filled = fills(gapsNow, plan.from.filter(r => !r.pending)), old = r => !p.older && !!reach && !!r.date && r.date < reach && !r.was && !r.keep && !(filled.has(r) && p.fill !== false);
  const late = p.older ? 0 : plan.from.filter(old).length, newest = H.txns.reduce((d, t) => (t.acct === p.acct && t.date > d ? t.date : d), ''), missed = newest ? plan.from.filter(r => old(r) && r.date > newest).length : 0;
  const fillers = plan.from.filter(r => filled.has(r) && reach && r.date < reach), mended = new Set(fillers.map(r => filled.get(r))).size;
  const couldBe = plan.from.filter(r => reach && r.date < reach && !r.was && !r.keep).length, kept = plan.from.map(r => !old(r));
  plan.fresh = plan.fresh.filter((_, i) => kept[i]); plan.from = plan.from.filter((_, i) => kept[i]); plan.alike = plan.alike.filter(x => !old(x.row)); plan.reworded = plan.reworded.filter(x => !old(x.row)).reverse(); plan.restore = plan.restore.filter(t => p.older || !reach || t.date >= reach);
  const sorted = plan.fresh.filter(t => t.cat).length, backs = p.back ? plan.restore : [];
  const alike = new Map(plan.alike.map(x => [x.row, x.txn])), odd = got.rows.filter(r => !r.pending && !old(r) && (r.look || r.skip || !has(r) || alike.has(r)));
  const fits = fitsOf(p), mine = fits[p.acct] || {}, better = mine.fit === 'yes' ? null : H.accts.find(a => a.id !== p.acct && fits[a.id] && fits[a.id].fit === 'yes'), clash = !p.loose && !better && mine.fit !== 'yes' && before.find(w => !w.p.loose && accountFit(got.rows, w.got.rows.filter(r => !r.pending && has(r))).fit === 'no'), wrong = better || !p.loose && mine.fit === 'no' || clash;
  const doubt = !wrong ? '' : [mine.fit === 'no' && `${name} has transactions on these same days, and ${mine.same ? `only ${mine.same} of ${mine.of} match` : 'none of them match'}.`, better && `The amounts and balances match ${better.name}.`, clash && `${nameOf(clash.p)} is going there too. They cover the same days and do not match, so one of them may belong to another account.`].filter(Boolean).join(' ');
  const gap = plan.already ? null : gapBefore(got.rows, mineNow), end = endsEarly(got.rows, today(), newest);
  // A card's statement cannot set the balance of a checking account, or the other way around.
  const ledger = p.ledger && (p.card == null || p.card === owed) ? p.ledger : null;
  const flow = way => Math.abs(plan.fresh.reduce((n, t) => n + (t.amt * way > 0 ? t.amt : 0), 0));
  return { p, H, owed, got, name, plan, reach, usual, gapsNow, late, newest, missed, fillers, mended, couldBe, sorted, backs, alike, odd, better, wrong, doubt, gap, end, ledger, flow, mineNow, coming: plan.fresh.map((t, i) => ({ ...t, id: `~${before.length}-${i}`, batch: '~' + before.length })), nothing: !plan.fresh.length && !backs.length && p.says == null };
}
// The changes that add it. held: balances and layouts already made in the same save.
function changesFor({ p, H, owed, plan, backs, ledger }, batch, held) {
  const a = H.acct[p.acct], changes = plan.fresh.map(t => add('txn', { ...t, src: p.signature.slice(0, 3), batch }));
  backs.forEach(t => changes.push({ id: t.id, set: { del: false, back: batch } }));
  const balance = (date, cents) => { const same = held.bals.find(b => b.acct === p.acct && b.date === date) || H.bals.find(b => b.acct === p.acct && b.date === date), c = same ? { id: same.id, set: { cents, was: same.cents, over: batch, seen: null, asked: null, wasSeen: same.seen || same.asked || same.at || null } } : add('bal', { acct: p.acct, date, cents, batch }); held.bals.unshift({ id: c.id, acct: p.acct, date, cents }); changes.push(c); };
  if (ledger && a.live) balance(p.ledger.date > today() ? today() : p.ledger.date, owed ? -p.ledger.cents : p.ledger.cents);
  if (p.says != null && a.live && !ledger) balance(today(), p.says);
  const same = p.acct + '|' + p.signature;
  if (!p.loose && !held.fmts.includes(same)) { held.fmts.push(same); const fmt = { name: p.name.replace(/[\d_-]{4,}/g, '').slice(0, 40) || 'Bank file', signature: p.signature, acct: p.acct, ...(p.table ? { columns: p.map.columns, sign: p.map.sign, dateStyle: p.map.dateStyle } : {}) }; changes.push(p.fmt ? { id: p.fmt.id, set: { ...fmt, name: p.fmt.name } } : add('fmt', fmt)); }
  return changes;
}
// Every part, in the order it goes in: two files for one account run oldest first, so a row in both is added once.
// One is ready when its account is chosen, its columns are matched and nothing says it belongs somewhere else.
function weighAll(s) {
  const from = p => { const r = isReady(p) && gotOf(p).rows.find(x => x.date); return r ? r.date : ''; }, going = {}, out = new Map();
  s.parts.map((p, i) => [p, i, from(p)]).sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : a[1] - b[1])).forEach(([p]) => {
    if (!p.acct || !isReady(p)) return;
    const before = going[p.acct] || (going[p.acct] = []), key = [db.h, p.acct, JSON.stringify(p.map || ''), p.older, p.fill, p.back, p.says, p.sure, ...before];
    if (!p.memo || p.memo.key.length !== key.length || key.some((x, i) => x !== p.memo.key[i])) p.memo = { key, w: weigh(p, before.slice()) };
    out.set(p, p.memo.w); if (!p.memo.w.wrong || p.sure === p.acct) before.push(p.memo.w);
  });
  return out;
}
const endsAt = w => h('p', { class: 'warn' }, h('b', null, `This stops at ${fullDate(w.end)}. `), w.newest > w.end ? `${w.name} already has transactions through ${fullDate(w.newest)}. ` : 'Nothing in it is newer than that. ', 'If you expected recent transactions, download it again and check the dates, and the year, on the bank\'s page.');
// How many rows a file has and the days they cover, so one for the wrong dates shows itself.
const covers = got => { const d = got.rows.filter(r => r.date).map(r => r.date).sort(); return d.length > 0 && h('p', { class: 'soft' }, `${plural(got.rows.length, 'transaction')}, ${fullDate(d[0])} to ${fullDate(d[d.length - 1])}`); };
const nameOf = p => p.name + (p.label ? ', ' + p.label : ''), plural = (n, one, more) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more || one + 's'}`;
const finish = (added, left, stay) => { toast(`${added} added${left ? `, ${left} to sort` : ''}`, 'Undo', () => db.undo()); if (!stay) location.hash = left || db.h.accts.some(a => { const x = a.live && !a.closed && bal().unsure(a.id, today()); return x && x.later; }) ? '#/review' : '#/activity'; };

// ---------- several files: one list, an account for each, one button ----------
// What can go in now (ready), what still needs an answer (held), and the changes that add the first.
function sorted(s) {
  const all = weighAll(s), sure = p => { const w = all.get(p); return w && (!w.wrong || p.sure === p.acct) ? w : null; }, ready = s.parts.filter(p => sure(p) && !sure(p).nothing), sum = f => ready.reduce((n, p) => n + f(all.get(p)), 0);
  return { all, ready, held: s.parts.filter(p => !sure(p)), count: sum(w => w.plan.fresh.length + w.backs.length), left: sum(w => w.plan.fresh.length - w.sorted),
    // A moment apart, so each file can be undone by itself later. One save, so Undo right now takes them all back.
    changes() { const t0 = Date.now(), keep = { bals: [], fmts: [] }; return [...all.keys()].filter(p => ready.includes(p)).flatMap((p, i) => changesFor(all.get(p), new Date(t0 + i).toISOString(), keep)); } };
}
// Why this account, or which one it may be instead.
const pairing = (p, redraw) => [
  p.pair && p.pair.id && p.pair.id === p.acct && h('p', { class: 'soft' }, `Matched to ${db.h.acct[p.acct].name} by ${plural(p.pair.n, 'transaction')} already there.`),
  p.maybe && p.maybe !== p.acct && db.h.acct[p.maybe] && h('p', { class: p.acct ? 'warn' : '' }, p.pair ? `${plural(p.pair.n, 'transaction')} in it ${p.pair.n === 1 ? 'is' : 'are'} already in ${db.h.acct[p.maybe].name}. Is it that one? ` : `This may be ${db.h.acct[p.maybe].name}. `, linkBtn('Yes, it is', () => { choose(p, p.maybe); redraw(); }, { 'aria-label': `Yes, ${nameOf(p)} is ${db.h.acct[p.maybe].name}` }))
];
const tally = w => [[w.plan.fresh.length + w.backs.length, 'new'], [w.plan.already, 'already here'], [w.late, 'older, left out'], [w.odd.length, 'worth checking'], [w.plan.pending, 'pending, skipped'], [w.got.bad.length + (w.p.missed || 0), 'not readable']].filter(([n], i) => n || !i).map(([n, t]) => `${n.toLocaleString('en-US')} ${t}`).join(', ');
// One file in the list. look opens it in full.
function fileLine(all, p, { redraw, look, drop }) {
  const w = all.get(p), ready = isReady(p), got = ready ? gotOf(p) : null, doubt = w && w.wrong && p.sure !== p.acct;
  return h('li', { class: 'filed stack' }, h('h3', null, nameOf(p)), got && covers(got),
    field({ k: 'acct', label: 'Which account is this?', type: 'select', help: HELP.imp.acct, options: acctOptions(p.acct, 'Choose an account'), props: { 'aria-label': `Account for ${nameOf(p)}` } }, p.acct, el => { choose(p, el.value); p.maybe = ''; redraw(); }).wrap,
    pairing(p, redraw),
    p.signature === 'pic' && h('p', { class: 'soft' }, 'Claude read this. Check the account, and look closer to compare the rows with the picture.'),
    !ready && h('p', { class: 'warn' }, 'Storehouse needs you to say what its columns hold.'), ready && !p.acct && p.asked && h('p', { class: 'warn' }, 'More than one account could use this layout, so say which one it is.'),
    doubt && h('p', { class: 'bad', role: 'alert' }, h('b', null, `This does not look like ${w.name}. `), w.doubt),
    doubt && h('div', { class: 'btns' }, w.better && btn(`Use ${w.better.name} instead`, () => { choose(p, w.better.id); redraw(); }, 'main'), btn(`Yes, it is ${w.name}`, () => { p.sure = p.acct; redraw(); })),
    w && !doubt && h('p', null, h('b', null, tally(w) + '.'), w.plan.fresh.length > 0 && ` Money out ${usd(w.flow(-1))}, money in ${usd(w.flow(1))}.`),
    w && w.end && endsAt(w),
    w && !doubt && w.gap && h('p', { class: w.gap.sure ? 'bad' : 'warn' }, `${w.gap.sure ? 'Some transactions are missing' : 'There may be days missing'} between ${fullDate(w.gap.from)} and ${fullDate(w.gap.to)}.`),
    ready && p.table && !p.known && h('p', { class: 'soft' }, 'This layout is new here. Check that money out and money in look right.'),
    h('div', { class: 'acts' }, linkBtn(ready ? 'Look closer' : 'Match the columns', look, { 'aria-label': `${ready ? 'Look closer at' : 'Match the columns of'} ${nameOf(p)}` }), linkBtn('Leave this file out', drop, { 'aria-label': `Leave out ${nameOf(p)}` })));
}
// The daily update reads and adds files with the same pieces.
export const daily = { read: async (files, acct) => { const { read, missed } = await readSome(files); return { missed, parts: read.flatMap(f => f.parts.map(x => settleIn(f.name, x, acct))) }; }, isPicture, place: settleIn, sorted, fileLine, tally, nameOf, calm: (w, p) => !!w && !!p.known && !w.wrong && !w.end && !w.gap, openFiles, ACCEPT };
function basket(s) {
  const H = db.h, redraw = () => view.redraw(), { all, ready, held, count, left, changes } = sorted(s), into = new Set(ready.map(p => p.acct)).size;
  const save = async () => {
    const list = changes();
    s.parts = held; s.missed = []; if (!held.length) view.imp = null;
    await db.save(list, 'Import'); finish(count, left, held.length > 0); if (held.length) redraw();
  };
  const line = p => fileLine(all, p, { redraw, look: () => { s.at = s.parts.indexOf(p); redraw(); scrollTo(0, 0); }, drop: () => { s.parts = s.parts.filter(x => x !== p); if (!s.parts.length) view.imp = null; redraw(); } });
  const need = held.length ? `${plural(held.length, 'file')} still ${held.length === 1 ? 'needs' : 'need'} you. ${held.length === 1 ? 'It stays' : 'They stay'} here until you say.` : '';
  return h('div', null, crumbs('Import', '#/import'), head(plural(s.parts.length, 'file') + ' to bring in', btn('Cancel', () => { view.imp = null; redraw(); }, 'small')),
    s.missed.length > 0 && h('section', { class: 'panel' }, h('h2', null, 'Not read'), rows(s.missed.map(x => h('li', { class: 'row' }, h('span', { class: 'l' }, x.name, h('span', { class: 'soft' }, x.why)))))),
    s.parts.length > 0 && h('section', { class: 'panel' }, h('p', { class: 'soft prose' }, 'Say which account each file is for. Nothing is added until you press the button at the end.'), h('ul', { class: 'rows' }, s.parts.map(line))),
    s.parts.length > 0 && h('section', { class: 'panel stack' }, h('div', { class: 'filters' }, field({ k: 'reach', label: 'How far back to go', type: 'select', options: REACH, help: HELP.imp.days }, H.set.importDays, el => { s.parts.forEach(p => { p.older = false; }); db.save([{ id: 'set', set: { importDays: Number(el.value) } }], 'Import setting changed'); }).wrap),
      need && h('p', { class: 'warn' }, need), h('div', { class: 'btns' }, btn(count || ready.length ? `Add ${count.toLocaleString('en-US')} to ${plural(into, 'account')}` : 'Nothing new to add', save, 'main', { disabled: !ready.length }), btn('Choose more files', () => pickFile(ACCEPT, f => openFiles(f, ''), true)))),
    !s.parts.length && h('div', { class: 'btns' }, btn('Back', () => { view.imp = null; redraw(); }, 'main')));
}

function review(s) {
  const H = db.h, p = s.parts[s.at || 0], owed = isOwed(p), redraw = () => { p.memo = null; view.redraw(); };
  const back = () => { s.at = null; p.memo = null; if (s.home) { location.hash = s.home; return; } view.redraw(); scrollTo(0, 0); }, cancel = () => { view.imp = null; view.redraw(); };
  const pickAcct = field({ k: 'acct', label: 'Which account is this?', type: 'select', help: HELP.imp.acct, options: acctOptions(p.acct, 'Choose an account') }, p.acct, el => { choose(p, el.value); p.maybe = ''; redraw(); });
  const top = [crumbs('Import', '#/import'), head(`Reading ${nameOf(p)}`, s.many ? btn(s.home ? 'Back to today\'s update' : 'Back to all files', back, 'small') : btn('Cancel', cancel, 'small'))];
  const ready = isReady(p);
  const matcher = p.table && (!p.known || !ready || p.edit) && h('section', { class: 'panel' }, askedTitle(ready ? 'Check the columns' : 'Match the columns', HELP.imp.columns), h('p', { class: 'soft prose' }, 'Say what each column holds. Storehouse remembers this layout for next time.'),
    h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, p.table.header.map((name, i) => h('th', null, String(name), h('select', { 'aria-label': `What ${name} holds`, style: 'min-width:130px;margin-top:4px', onchange: e => { const c = p.map.columns; for (const k in c) if (c[k] === i) delete c[k]; if (e.target.value) c[e.target.value] = i; if (e.target.value === 'date') p.map.dateStyle = guessDateStyle(p.table.rows, i); redraw(); } }, optionList([['', 'Skip'], ...Object.entries(COLUMNS)], Object.keys(p.map.columns).find(k => p.map.columns[k] === i) || '')))))), h('tbody', null, p.table.rows.slice(0, 4).map(r => h('tr', null, p.table.header.map((_, i) => h('td', null, r[i] || ''))))))),
    h('div', { class: 'filters' }, field({ k: 'ds', label: 'Dates are written', type: 'select', help: HELP.imp.dates, options: { mdy: 'Month first (3/14)', dmy: 'Day first (14/3)' } }, p.map.dateStyle, el => { p.map.dateStyle = el.value; redraw(); }).wrap, p.map.columns.amount != null && field({ k: 'sg', label: 'Purchases are', type: 'select', help: HELP.imp.sign, options: { normal: 'Negative numbers', flipped: 'Positive numbers' } }, p.map.sign, el => { p.map.sign = el.value; redraw(); }).wrap));
  if (!ready) return h('div', null, top, h('section', { class: 'panel' }, pickAcct.wrap), matcher, h('p', { class: 'soft', style: 'padding:0 16px' }, 'A date, a description and an amount are the least it needs.'));
  const got = gotOf(p);
  if (!p.acct) return h('div', null, top, h('section', { class: 'panel' }, pickAcct.wrap, pairing(p, redraw), h('p', { class: 'gap' }, `${got.rows.length} transactions found.${p.asked ? ' More than one account could use this layout, so say which one it is.' : ''}`)), matcher);
  const w = s.many ? weighAll(s).get(p) : weigh(p), { name, plan, reach, usual, gapsNow, late, newest, missed, fillers, mended, couldBe, sorted, backs, alike, odd, better, wrong, doubt, gap, end, ledger, flow, mineNow, nothing } = w;
  const fix = r => editor('Fix this row', [{ k: 'date', label: 'Date', type: 'date', required: true }, { k: 'desc', label: 'Description', required: true }, { k: 'amt', label: 'Amount', type: 'money', required: true }, { k: 'way', label: 'Which way did it go?', type: 'select', options: { out: 'Money out', in: 'Money in' } }], { ...r, amt: r.amt == null ? null : Math.abs(r.amt), way: r.amt > 0 ? 'in' : 'out' }, async v => {
    if (!r.was && has(r)) r.was = { date: r.date, desc: r.desc, amt: r.amt };
    Object.assign(r, { date: v.date, desc: v.desc, amt: v.way === 'in' ? v.amt : -v.amt, skip: false, look: '' }); redraw();
  }, { remove: r.skip ? null : () => { r.skip = true; redraw(); }, removeLabel: 'Leave it out' });
  const save = async () => { const left = plan.fresh.length - sorted; view.imp = null; await db.save(changesFor(w, new Date().toISOString(), { bals: [], fmts: [] }), 'Import'); finish(plan.fresh.length, left); };
  const act = H.acct[p.acct], coming = plan.fresh.map(t => ({ ...t, batch: new Date().toISOString() })), then = !act.live || ledger || wrong ? null : p.says != null ? p.says : balances({ accts: [act], bals: H.bals.filter(b => b.acct === p.acct), txns: mineNow.concat(coming, backs).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) }).on(p.acct, today());
  const bad = got.bad.length, show = p.all ? 1e6 : 100, sum = got.rows.reduce((n, r) => n + (r.pending || r.skip ? 0 : r.amt || 0), 0), off = p.check && p.check.off + sum - (p.sum == null ? p.sum = sum : p.sum);
  const why = r => (!has(r) ? r.look || 'The date or amount is missing.' : r.skip ? r.look || 'Left out.' : alike.has(r) ? `Looks like "${alike.get(r).desc}" on ${shortDate(alike.get(r).date)}, already here.` : r.look), on = r => !r.skip && has(r) && !alike.has(r);
  return h('div', null, top, h('section', { class: 'panel stack' }, pickAcct.wrap, pairing(p, redraw), covers(got), h('div', { class: 'figs' }, [[plan.fresh.length, 'new'], [plan.already, 'already here'], [odd.length, 'worth checking'], [late, 'older, left out'], [plan.pending, 'pending, skipped'], [bad + (p.missed || 0), 'not readable']].filter(([n], i) => n || !i).map(([n, w]) => h('div', { class: 'fig' }, h('b', null, n.toLocaleString('en-US')), h('span', { class: 'soft' }, w)))),
    wrong && h('p', { class: 'bad', role: 'alert' }, h('b', null, `This does not look like ${name}. `), doubt),
    better && h('div', { class: 'btns' }, btn(`Use ${better.name} instead`, () => { choose(p, better.id); redraw(); }, 'main')),
    end && endsAt(w),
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
    h('div', { class: 'btns' }, s.many ? btn(wrong && p.sure !== p.acct ? `Yes, it is ${name}` : s.home ? 'Done, back to today\'s update' : 'Done, back to all files', () => { if (wrong) p.sure = p.acct; back(); }, better ? null : 'main') : btn(nothing ? 'Nothing new to add' : `Add ${plan.fresh.length + backs.length} to ${name}`, wrong ? () => ask(`Add these to ${name} anyway?`, `${doubt} If this is the wrong account, its totals and balance will be off.`, `Yes, it is ${name}`, save, true) : save, better ? null : 'main', { disabled: nothing }), p.known && p.table && !p.edit && btn('Check the columns', () => { p.edit = true; redraw(); }), !s.many && p.file && (off || p.missed > 0 || odd.length > 0) && btn('Read it with Claude instead', async () => { try { view.pics = { acct: p.acct, pdf: true, files: await pdfParts(p.file, 1) }; view.imp = null; redraw(); } catch (e) { toast(e.message); } }))),
    matcher,
    p.seen && p.seen.length > 0 && h('section', { class: 'panel' }, h('details', { open: p.look !== false, ontoggle: e => { p.look = e.target.open; } }, h('summary', null, p.seen.length > 1 ? 'The pictures' : 'The picture'), h('ul', { class: 'thumbs big' }, p.seen.map((src, i) => h('li', null, h('img', { src, alt: `Picture ${i + 1}` })))))),
    odd.length > 0 && h('section', { class: 'panel' }, h('h2', null, 'Worth checking'), rows(odd.map(r => h('li', { class: 'row' }, h('span', { class: 'l' }, r.desc, h('span', { class: 'soft' }, `${r.date ? shortDate(r.date) + '. ' : ''}${why(r)}`), h('span', { class: 'acts' }, linkBtn('Fix', () => fix(r), { 'aria-label': `Fix ${r.desc}` }), has(r) && (on(r) ? linkBtn('Leave it out', () => { r.skip = true; redraw(); }, { 'aria-label': `Leave out ${r.desc}` }) : linkBtn('Add it anyway', () => { r.skip = false; r.keep = true; redraw(); }, { 'aria-label': `Add ${r.desc} anyway` })), r.look && on(r) && linkBtn('Looks right', () => { r.look = ''; redraw(); }, { 'aria-label': `${r.desc} looks right` }))), h('span', { class: 'r' }, r.amt == null ? 'No amount' : money(r.amt)))))),
    got.notes && got.notes.length > 0 && h('section', { class: 'panel' }, h('details', null, h('summary', null, `The bank's fine print, ${plural(got.notes.length, 'line')}`), h('p', { class: 'soft prose' }, 'These lines hold no transactions, so nothing is missing because of them.'), rows(got.notes.slice(0, 50).map(r => row(r.filter(Boolean).join(', ')))))),
    bad > 0 && h('section', { class: 'panel' }, h('details', null, h('summary', null, `${plural(bad, 'row')} could not be read`), rows(got.bad.slice(0, 50).map(r => row(Array.isArray(r) ? r.filter(Boolean).join(', ') : Object.values(r).join(', ')))))),
    plan.fresh.length > 0 && h('section', { class: 'panel' }, h('h2', null, 'What will be added'), h('p', { class: 'soft' }, 'Choose a row to correct it or leave it out.'), rows(plan.fresh.map((t, i) => [t, plan.from[i]]).reverse().slice(0, show).map(([t, r]) => openRow(t.desc, money(t.amt), `${fullDate(t.date)}, ${t.cat ? catName(H, t.cat) : 'needs a category'}`, () => fix(r)))), plan.fresh.length > show && h('div', { class: 'btns' }, btn(`Show ${plan.fresh.length - 100} more`, () => { p.all = true; redraw(); }))));
}
