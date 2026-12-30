// The daily update: one list of the accounts that want a file or a balance today. It opens by itself until it is done.
import { btn, dialog, h, linkBtn, pickFile, toast } from './parts.js';
import { daily as files } from './import.js';
import { home } from './home.js';
import { moved as change } from './accounts.js';
import { touring } from './tour.js';
import { db, bal, isSample, today, view } from '../state.js';
import { add } from '../data/db.js';
import { dailyDue, dailyList } from '../core/daily.js';
import { toCents, usd } from '../core/money.js';
import { shortDate } from '../core/dates.js';

// What was dropped and typed waits here until Done, so closing the list, or looking closer at a file, loses nothing.
let st = null, open = null;
const state = () => (st && st.day === today() ? st : (st = { day: today(), parts: [], missed: [], typed: {}, many: true, home: '#/home', away: false }));
const list = () => dailyList(db.h, bal(), today()), due = () => dailyDue(db.h, bal(), today());
const count = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

export function offer() { if (db.mode === 'own' && !open && !touring() && !document.querySelector('dialog[open]') && due()) show(); }
// Leaving for the import page keeps the list waiting, and it comes back afterward.
export function moved(name) { if (st && st.away && name !== 'import') { st.away = false; if (db.mode !== 'none') show(); } }
export function takes(dropped) { if (open) take(dropped); return !!open; }
export function dailyPage() { setTimeout(show); return home(); }
export function dailyCard() {
  if (isSample() || !due()) return null;
  const left = list().filter(x => !x.done).length;
  return h('section', { class: 'panel' }, h('p', null, h('b', null, 'Today\'s update is not finished. '), `${count(left, 'account')} ${left === 1 ? 'has' : 'have'} nothing new today.`), h('div', { class: 'btns' }, btn('Open the daily update', show, 'main')));
}

async function take(dropped, acct) {
  const s = state(), was = s.parts.length; s.missed = []; s.reading = true; draw();
  try { const got = await files.read(dropped, acct); s.parts = s.parts.concat(got.parts); s.missed = got.missed; } finally { s.reading = false; }
  draw(); const el = open && (s.parts.length > was || s.missed.length) && open.body.querySelector('.dropped'); if (el) el.scrollIntoView({ block: 'nearest' });
}
// The import page does what a small window cannot: columns, passwords, pictures and pasted rows.
function away(imp, acct, then) {
  const s = state(), at = location.hash.split('?')[0]; s.home = at === '#/daily' || at === '#/import' || !at ? '#/home' : location.hash; s.away = true;
  view.imp = imp; const to = '#/import' + (acct ? '?acct=' + encodeURIComponent(acct) : '');
  if (location.hash === to) { shut(); view.redraw(); } else location.hash = to;
  if (then) setTimeout(then, 60);
}
// Closed at once here, because the browser says so only a moment later.
function shut() { const box = open; open = null; if (box) box.close(); if (location.hash.startsWith('#/daily')) { history.replaceState(null, '', '#/home'); view.redraw(); } }

function show() {
  if (open || !db.h.accts.some(a => !a.closed)) { if (!open) toast('Add an account first.'); return; }
  const body = h('div', { class: 'stack' }), err = h('p', { class: 'error', role: 'alert', hidden: true });
  const form = h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); finish(err); } }, body, h('div', { class: 'last' }, err, h('div', { class: 'btns' }, h('button', { class: 'btn main' }, 'Done for today'), btn('Not now', shut))));
  const box = dialog('Today\'s update', form, { onclose: () => { if (open && open.body === body) shut(); } });
  box.box.classList.add('daily'); open = { ...box, body, err }; draw();
}
function draw() {
  if (!open) return;
  const s = state(), got = files.sorted(s), H = db.h, at = document.activeElement && document.activeElement.getAttribute('aria-label'), inputs = [];
  const all = list(), byFile = all.filter(x => x.file), byHand = all.filter(x => !x.file);
  // A file with nothing to ask sits in its account's own row. The rest wait at the top.
  const quiet = p => byFile.some(x => x.acct.id === p.acct) && files.calm(got.all.get(p), p), loud = s.parts.filter(p => !quiet(p));
  const look = p => { s.at = s.parts.indexOf(p); away(s); }, drop = p => { s.parts = s.parts.filter(x => x !== p); draw(); };
  open.err.hidden = true;
  const type = x => {
    const a = x.acct, sub = h('span', { class: 'soft' }), says = () => { const c = toCents(s.typed[a.id] || ''); sub.textContent = c !== null && x.cents !== null ? change(c, x.cents) : x.last ? `${usd(x.cents)} on ${x.done ? 'today, already typed' : shortDate(x.last)}` : 'No balance yet'; };
    const el = h('input', { type: 'text', inputmode: 'decimal', enterkeyhint: 'next', class: 'money', autocomplete: 'off', value: s.typed[a.id] || '', placeholder: 'Balance now', 'aria-label': `${a.name}${a.owed ? ', amount owed' : ', balance'}`, oninput: () => { s.typed[a.id] = el.value; says(); }, onkeydown: e => { if (e.key !== 'Enter') return; e.preventDefault(); const n = inputs[inputs.indexOf(el) + 1]; if (n) { n.focus(); n.select(); } } });
    inputs.push(el); says(); return h('li', { class: 'row' }, h('label', { class: 'l' }, a.name + (a.owed ? ' (owed)' : ''), sub), el);
  };
  const file = x => {
    const a = x.acct, mine = got.ready.filter(p => p.acct === a.id), same = s.parts.some(p => p.acct === a.id && !mine.includes(p) && !got.held.includes(p)), n = mine.reduce((k, p) => k + got.all.get(p).plan.fresh.length + got.all.get(p).backs.length, 0);
    return h('li', { class: 'row' }, h('span', { class: 'l' }, a.name, h('span', { class: 'soft' }, x.through ? `Transactions through ${shortDate(x.through)}` : 'No transactions yet'), s.parts.filter(p => p.acct === a.id && quiet(p)).map(p => h('span', { class: 'soft' }, `${files.nameOf(p)}: ${files.tally(got.all.get(p))}`, h('span', { class: 'acts' }, linkBtn('Look closer', () => look(p), { 'aria-label': `Look closer at ${files.nameOf(p)}` }), linkBtn('Leave this file out', () => drop(p), { 'aria-label': `Leave out ${files.nameOf(p)}` })))), h('span', { class: 'acts' }, linkBtn('Choose a file', () => pickFile(files.ACCEPT, f => take(f, a.id), true), { 'aria-label': `Choose a file for ${a.name}` }), linkBtn('Paste rows', () => away(null, a.id), { 'aria-label': `Paste rows for ${a.name}` }))),
      h('span', { class: 'r' }, mine.length ? h('b', null, `${n.toLocaleString('en-US')} new`) : same ? 'Nothing new' : x.done ? 'Done today' : h('span', { class: 'soft' }, 'Needs a file')));
  };
  open.body.replaceChildren(...[h('p', { class: 'soft' }, 'Add what you have. Anything left empty is skipped until tomorrow, and nothing is saved until you choose Done.'),
    h('div', { class: 'dropbox' }, h('p', null, h('b', null, s.reading ? 'Reading the file...' : 'Drop or choose a bank file')), h('p', { class: 'soft' }, 'Storehouse works out which account it belongs to.'), btn('Choose files', () => pickFile(files.ACCEPT, f => take(f), true))),
    s.missed.length > 0 && h('ul', { class: 'rows dropped' }, s.missed.map(m => h('li', { class: 'filed stack', role: 'alert' }, h('h3', null, m.name), h('p', { class: 'bad' }, m.alone ? 'This one needs the import page. Your list waits here until you are back.' : m.why), m.alone && btn('Open it there', () => away(null, '', () => files.openFiles([m.file])))))),
    loud.length > 0 && h('ul', { class: 'rows dropped' }, loud.map(p => files.fileLine(got.all, p, { redraw: draw, look: () => look(p), drop: () => drop(p) }))),
    byFile.length > 0 && h('section', null, h('h3', null, 'Files to import'), h('ul', { class: 'rows' }, byFile.map(file))),
    byHand.length > 0 && h('section', null, h('h3', null, 'Balances to type'), h('ul', { class: 'rows' }, byHand.map(type)))].filter(Boolean));
  const back = at && [...open.body.querySelectorAll('[aria-label]')].find(x => x.getAttribute('aria-label') === at); if (back && document.activeElement !== back) back.focus({ preventScroll: true });
}
async function finish(err) {
  const s = state(), H = db.h, d = today(), fail = m => { err.textContent = m; err.hidden = false; };
  if (s.reading) { fail('A file is still being read.'); return; }
  const typed = Object.keys(s.typed).filter(id => H.acct[id] && s.typed[id].trim()), odd = typed.find(id => toCents(s.typed[id]) === null);
  if (odd) { fail(`${H.acct[odd].name} should be an amount, like 1,234.50.`); return; }
  const got = files.sorted(s);
  // A file is never dropped quietly.
  if (got.held.length) { fail(`${got.held[0].name} still needs an answer. Say which account it is for, or leave it out.`); return; }
  const had = id => H.bals.find(b => b.acct === id && b.date === d);
  const saves = typed.map(id => { const cents = toCents(s.typed[id]), b = had(id); return b ? { id: b.id, set: { cents, seen: null, asked: null } } : add('bal', { acct: id, date: d, cents }); });
  const changes = [...got.changes(), ...saves, { id: 'set', set: { dailyDone: d } }], left = got.left;
  st = null; shut();
  await db.save(changes, 'Daily update');
  const what = [got.count && `${count(got.count, 'transaction')} added`, saves.length && `${count(saves.length, 'balance')} saved`].filter(Boolean).join(', ') || 'Done for today';
  toast(what, [...(left ? [[`Sort ${left.toLocaleString('en-US')}`, () => { location.hash = '#/review'; }]] : []), ...(got.count || saves.length ? [['Undo', () => db.undo()]] : [])]);
}
// Someone else in the household finished it first.
db.on(why => { if (why === 'sync' && open && !due() && !state().parts.length && !Object.values(state().typed).some(v => v.trim())) { shut(); toast('Today\'s update is already done.'); } });
