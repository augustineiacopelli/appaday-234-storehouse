// The daily update: one list of the accounts that want a file or a balance today. It opens by itself until it is done.
import { btn, dialog, field, h, linkBtn, optionList, pickFile, toast } from './parts.js';
import { daily as files } from './import.js';
import { home } from './home.js';
import { moved as change } from './accounts.js';
import { touring } from './tour.js';
import { db, bal, isSample, today, view } from '../state.js';
import { add } from '../data/db.js';
import { EVERY, comesUp, dailyDue, dailyList, rhythm } from '../core/daily.js';
import { picRequest, picTry, sortPictures } from '../core/pics.js';
import { askKey, hasKey, readPictures } from '../ai.js';
import { toCents, usd } from '../core/money.js';
import { shortDate } from '../core/dates.js';

// What was dropped and typed waits here until Done, so closing the list, or looking closer at a file, loses nothing.
let st = null, open = null;
const state = () => (st && st.day === today() ? st : (st = { day: today(), parts: [], missed: [], notes: [], pics: [], figs: [], typed: {}, from: {}, skip: {}, arrange: null, reading: '', many: true, home: '#/home', away: false }));
const list = () => dailyList(db.h, bal(), today()), due = () => dailyDue(db.h, bal(), today());
const count = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

export function offer() { if (db.mode === 'own' && !open && !touring() && !document.querySelector('dialog[open]') && due()) show(); }
// Leaving for the import page keeps the list waiting, and it comes back afterward.
export function moved(name) { if (st && st.away && name !== 'import') { st.away = false; if (db.mode !== 'none') show(); } }
export function takes(dropped) { if (open) take(dropped); return !!open; }
export function dailyPage() { setTimeout(show); return home(); }
export function dailyCard() {
  if (isSample() || !due()) return null;
  const left = list().filter(x => x.due && !x.done).length;
  return h('section', { class: 'panel' }, h('p', null, h('b', null, 'Today\'s update is not finished. '), `${count(left, 'account')} ${left === 1 ? 'has' : 'have'} nothing new today.`), h('div', { class: 'btns' }, btn('Open the daily update', show, 'main')));
}

async function take(dropped, acct) {
  const s = state(), was = s.parts.length, pics = dropped.filter(files.isPicture), rest = dropped.filter(f => !pics.includes(f));
  s.missed = []; s.notes = []; s.reading = 'Reading the file...'; draw();
  try {
    if (rest.length) { const got = await files.read(rest, acct); s.parts = s.parts.concat(got.parts); s.missed = got.missed; }
    if (pics.length) { const { prepare } = await import('./pictures.js'); for (const f of pics) { try { s.pics.push({ ...await prepare(f), acct: acct || '' }); } catch (e) { s.missed.push({ name: f.name, why: e.message }); } } }
  } finally { s.reading = ''; }
  if (pics.length && s.pics.length && db.secret('sendPics') && hasKey()) { await send(); return; }
  draw(); if (s.parts.length > was || s.missed.length || pics.length) toNew();
}
const toNew = () => { const el = open && open.body.querySelector('.dropped'); if (el) el.scrollIntoView({ block: 'nearest' }); };
// Reads the waiting pictures, one request for each, then puts what they hold where it belongs. One that fails stays.
async function send() {
  const s = state(); if (s.reading) return;
  if (!hasKey()) { shut(); const got = await askKey(); if (st !== s) return; show(); if (!got) return; }
  const list = s.pics.slice(), reads = []; s.notes = [];
  try {
    for (const p of list) { s.reading = list.length > 1 ? `Reading picture ${reads.length + 1} of ${list.length}...` : 'Reading the picture...'; draw(); reads.push({ name: p.name, answers: await readPictures(p.parts, null, picRequest, picTry), p }); s.pics = s.pics.filter(x => x !== p); }
  } catch (e) { s.notes.push(e.message); }
  s.reading = '';
  // Those chosen from one account's row belong to it. The rest find their own.
  [...new Set(reads.map(r => r.p.acct))].forEach(acct => {
    const some = reads.filter(r => r.p.acct === acct), got = sortPictures(some, db.h.accts, today(), acct);
    got.lists.forEach(l => { if (l.read.rows.length) { const p = files.place(l.name, { signature: 'pic', loose: true, bad: [], ...l.read, seen: l.at.map(i => some[i].p.thumb) }, acct, l.acct); p.aka = l.aka; if (!p.maybe) p.maybe = l.maybe; s.parts.push(p); } else s.notes.push(`Nothing could be read from ${l.name}.`); });
    got.empty.forEach(n => s.notes.push(`No transactions or balances were found in ${n}.`));
    got.figures.forEach(f => {
      if (f.live) s.notes.push(`${db.h.acct[f.id].name} follows its transactions, so the balance in ${f.from} was not used. A picture or file of its transactions updates it.`);
      else if (f.cents === null) s.notes.push(`${f.name}: no balance could be read from ${f.from}.`);
      else if (f.id) fill(s, f.id, f); else s.figs.push(f);
    });
  });
  draw(); toNew();
}
// A balance read from a picture goes in the account's own box, where it can be corrected.
function fill(s, id, f) { s.typed[id] = (f.cents / 100).toFixed(2); s.from[id] = { date: f.asof || today(), aka: f.aka, look: f.look, says: `Read from ${f.from}${f.label ? `, "${f.label}"` : ''}` }; }
// The import page does what a small window cannot: columns, passwords, scans and pasted rows.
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
  box.box.classList.add('daily'); open = { ...box, body, err, last: form.querySelector('.last') }; draw();
  // A screenshot copied to the clipboard can be pasted straight in.
  box.box.addEventListener('paste', e => { const got = [...(e.clipboardData ? e.clipboardData.files : [])]; if (got.length) { e.preventDefault(); take(got); } });
}
function draw() {
  if (!open) return;
  const s = state(), got = files.sorted(s), H = db.h, at = document.activeElement && document.activeElement.getAttribute('aria-label'), inputs = [];
  open.last.hidden = !!s.arrange; if (s.arrange) { arranger(s); return; }
  // What is not up today still shows once something came for it.
  const every = list(), all = every.filter(x => x.due || s.from[x.acct.id] || s.typed[x.acct.id] || s.parts.some(p => p.acct === x.acct.id)), later = every.filter(x => !all.includes(x)), resting = later.filter(x => x.closed).length;
  // A file with nothing to ask sits in its account's own row. The rest wait at the top.
  const quiet = p => all.some(x => x.file && x.acct.id === p.acct) && files.calm(got.all.get(p), p), loud = s.parts.filter(p => !quiet(p));
  const look = p => { s.at = s.parts.indexOf(p); away(s); }, drop = p => { s.parts = s.parts.filter(x => x !== p); draw(); };
  open.err.hidden = true;
  const type = x => {
    const a = x.acct, sub = h('span', { class: 'soft' }), says = () => { const c = toCents(s.typed[a.id] || ''); const f = s.from[a.id]; sub.textContent = (f ? `${f.says}, for ${shortDate(f.date)}. ${f.look ? f.look + ' ' : ''}` : '') + (c !== null && x.cents !== null ? change(c, x.cents) : x.last ? `${usd(x.cents)} on ${x.done ? 'today, already typed' : shortDate(x.last)}`  : 'No balance yet'); };
    const el = h('input', { type: 'text', inputmode: 'decimal', enterkeyhint: 'next', class: 'money', autocomplete: 'off', value: s.typed[a.id] || '', placeholder: 'Balance now', 'aria-label': `${a.name}${a.owed ? ', amount owed' : ', balance'}`, oninput: () => { s.typed[a.id] = el.value; says(); }, onkeydown: e => { if (e.key !== 'Enter') return; e.preventDefault(); const n = inputs[inputs.indexOf(el) + 1]; if (n) { n.focus(); n.select(); } } });
    inputs.push(el); says(); return h('li', { class: 'row' }, h('div', { class: 'l' }, h('label', { htmlFor: el.id = 'daily-' + a.id }, a.name + (a.owed ? ' (owed)' : ''), sub), skipper(x)), el);
  };
  const skipper = x => (x.every === 'day' ? null : s.skip[x.acct.id] ? h('span', { class: 'soft' }, `Skipped until ${shortDate(comesUp(x.every, today()))}. `, linkBtn('Bring it back', () => { delete s.skip[x.acct.id]; draw(); }, { 'aria-label': `Bring back ${x.acct.name}` })) : h('span', { class: 'acts' }, h('span', { class: 'soft', style: 'align-self:center' }, EVERY[x.every]), linkBtn('Skip this time', () => { s.skip[x.acct.id] = true; draw(); }, { 'aria-label': `Skip ${x.acct.name} this time` })));
  const file = x => {
    const a = x.acct, mine = got.ready.filter(p => p.acct === a.id), same = s.parts.some(p => p.acct === a.id && !mine.includes(p) && !got.held.includes(p)), n = mine.reduce((k, p) => k + got.all.get(p).plan.fresh.length + got.all.get(p).backs.length, 0);
    return h('li', { class: 'row' }, h('span', { class: 'l' }, a.name, h('span', { class: 'soft' }, x.through ? `Transactions through ${shortDate(x.through)}` : 'No transactions yet'), s.parts.filter(p => p.acct === a.id && quiet(p)).map(p => h('span', { class: 'soft' }, `${files.nameOf(p)}: ${files.tally(got.all.get(p))}`, h('span', { class: 'acts' }, linkBtn('Look closer', () => look(p), { 'aria-label': `Look closer at ${files.nameOf(p)}` }), linkBtn('Leave this file out', () => drop(p), { 'aria-label': `Leave out ${files.nameOf(p)}` })))), h('span', { class: 'acts' }, linkBtn('Choose a file', () => pickFile(files.ACCEPT, f => take(f, a.id), true), { 'aria-label': `Choose a file for ${a.name}` }), linkBtn('Paste rows', () => away(null, a.id), { 'aria-label': `Paste rows for ${a.name}` })), skipper(x)),
      h('span', { class: 'r' }, mine.length ? h('b', null, `${n.toLocaleString('en-US')} new`) : same ? 'Nothing new' : x.done ? 'Done today' : h('span', { class: 'soft' }, 'Needs a file')));
  };
  const hand = every.filter(x => !x.file).map(x => [x.acct.id, x.acct.name]), noFig = f => { s.figs = s.figs.filter(x => x !== f); draw(); }, setFig = (f, id) => { s.figs = s.figs.filter(x => x !== f); fill(s, id, f); draw(); };
  open.body.replaceChildren(...[h('p', { class: 'soft' }, 'Add what you have. Anything left empty is skipped until tomorrow, and nothing is saved until you choose Done.'),
    h('div', { class: 'dropbox' }, h('p', { role: 'status' }, h('b', null, s.reading || 'Drop a bank file or a screenshot')), h('p', { class: 'soft' }, 'Storehouse works out which account it belongs to. You can paste a screenshot too.'), btn('Choose files', () => pickFile(files.ACCEPT, f => take(f), true), '', { disabled: !!s.reading })),
    s.notes.length > 0 && h('div', { class: 'dropped stack', role: 'status' }, s.notes.map(n => h('p', { class: 'warn' }, n))),
    s.pics.length > 0 && !s.reading && sending(s),
    s.missed.length > 0 && h('ul', { class: 'rows dropped' }, s.missed.map(m => h('li', { class: 'filed stack', role: 'alert' }, h('h3', null, m.name), h('p', { class: 'bad' }, m.alone ? 'This one needs the import page. Your list waits here until you are back.' : m.why), m.alone && btn('Open it there', () => away(null, '', () => files.openFiles([m.file])))))),
    s.figs.length > 0 && h('ul', { class: 'rows dropped' }, s.figs.map(f => h('li', { class: 'filed stack' }, h('h3', null, `${f.bank && !f.name.toLowerCase().includes(f.bank.toLowerCase()) ? f.bank + ', ' : ''}${f.name}: ${usd(f.cents)}`), h('p', { class: 'soft' }, `A balance read from ${f.from}.${f.look ? ' ' + f.look : ''}`), f.maybe && hand.some(o => o[0] === f.maybe) && h('p', null, `This may be ${H.acct[f.maybe].name}. `, linkBtn('Yes, it is', () => setFig(f, f.maybe), { 'aria-label': `Yes, ${f.name} is ${H.acct[f.maybe].name}` })),
      field({ k: 'fig', label: 'Which account is this?', type: 'select', options: [['', 'Choose an account'], ...hand], props: { 'aria-label': `Account for ${f.name}` } }, '', el => { if (el.value) setFig(f, el.value); }).wrap, h('div', { class: 'acts' }, linkBtn('Leave it out', () => noFig(f), { 'aria-label': `Leave out ${f.name}` }))))),
    loud.length > 0 && h('ul', { class: 'rows dropped' }, loud.map(p => files.fileLine(got.all, p, { redraw: draw, look: () => look(p), drop: () => drop(p) }))),
    h('section', null, h('div', { class: 'title' }, h('h3', { style: 'flex:1' }, 'Accounts'), linkBtn('Arrange or hide', () => { s.arrange = { ids: every.map(x => x.acct.id), every: Object.fromEntries(every.map(x => [x.acct.id, x.every])) }; draw(); open.box.scrollTop = 0; })),
      all.length ? h('ul', { class: 'rows' }, all.map(x => (x.file ? file(x) : type(x)))) : h('p', { class: 'soft' }, 'Nothing is up today.'), resting > 0 && h('p', { class: 'soft gap' }, `${count(resting, 'account')} up to date. Banks or markets have been closed since the last update. You can still drop a file.`), later.length > resting && h('p', { class: 'soft gap' }, `${count(later.length - resting, 'account')} not up today.`))].filter(Boolean));
  const back = at && [...open.body.querySelectorAll('[aria-label]')].find(x => x.getAttribute('aria-label') === at); if (back && document.activeElement !== back) back.focus({ preventScroll: true });
}
// Said before anything leaves the device, unless the person has said to stop asking on this one.
function sending(s) {
  const n = s.pics.length, what = n === 1 ? 'this picture' : `these ${n} pictures`, always = h('input', { type: 'checkbox' });
  return h('div', { class: 'filed stack dropped' }, h('p', null, h('b', null, `Reading sends ${what} to Anthropic`), ', the company that makes Claude, using your own key. Everything that shows goes along, so crop out account numbers first. Storehouse does not keep a copy. It usually costs a few cents.'),
    h('ul', { class: 'thumbs small' }, s.pics.map(p => h('li', null, h('img', { src: p.thumb, alt: p.name }), linkBtn('Leave out', () => { s.pics = s.pics.filter(x => x !== p); draw(); }, { 'aria-label': `Leave out ${p.name}` })))),
    h('label', { class: 'tick' }, always, h('span', null, 'Read pictures I drop here without asking, on this device')),
    h('div', { class: 'btns' }, btn('Send and read', () => { if (always.checked) db.setSecret('sendPics', true); send(); }, 'main')));
}
// Order and how often, changed together and saved once.
function arranger(s) {
  const v = s.arrange, H = db.h, move = (id, to) => { const l = v.ids.filter(x => x !== id); l.splice(to, 0, id); v.ids = l; draw(); };
  let held = '';
  const step = (id, i, by, name, mark) => btn(mark, () => { move(id, i + by); const el = open.body.querySelector(`[data-id="${CSS.escape(id)}"] [data-do=${name}]`); if (el && !el.disabled) el.focus(); }, 'small', { 'data-do': name, 'aria-label': `Move ${H.acct[id].name} ${name}`, disabled: i + by < 0 || i + by >= v.ids.length });
  const save = async () => {
    const changed = v.ids.filter(id => H.acct[id] && v.every[id] !== rhythm(H.acct[id])).map(id => ({ id, set: { every: v.every[id], quiet: false } }));
    s.arrange = null; await db.save([...changed, { id: 'set', set: { dailyOrder: v.ids } }], 'Daily update arranged'); draw();
  };
  open.body.replaceChildren(h('p', { class: 'soft' }, h('span', { class: 'wide-only' }, 'Drag an account, or use its arrows. '), 'How often counts from the account\'s last update. This list is the same for everyone who shares the household, and the Accounts page keeps its own order.'),
    h('ul', { class: 'rows' }, v.ids.filter(id => H.acct[id]).map((id, i) => h('li', { class: 'tile' + (v.every[id] === 'never' ? ' off' : ''), 'data-id': id, draggable: 'true', ondragstart: e => { held = id; e.dataTransfer.setData('text/plain', H.acct[id].name); e.dataTransfer.effectAllowed = 'move'; }, ondragend: () => { held = ''; }, ondragover: e => { if (held) e.preventDefault(); }, ondrop: e => { if (held && held !== id) { e.preventDefault(); e.stopPropagation(); move(held, i); } } },
      h('span', { class: 'l' }, h('span', { class: 'grip wide-only', 'aria-hidden': 'true' }, '\u22ee\u22ee'), H.acct[id].name), h('select', { 'aria-label': `How often to ask for ${H.acct[id].name}`, onchange: e => { v.every[id] = e.target.value; draw(); } }, optionList(EVERY, v.every[id])), step(id, i, -1, 'up', '\u2191'), step(id, i, 1, 'down', '\u2193')))),
    h('div', { class: 'btns last' }, btn('Save the list', save, 'main'), btn('Cancel', () => { s.arrange = null; draw(); })));
}
async function finish(err) {
  const s = state(), H = db.h, d = today(), fail = m => { err.textContent = m; err.hidden = false; };
  if (s.reading) { fail('A file is still being read.'); return; }
  const typed = Object.keys(s.typed).filter(id => H.acct[id] && s.typed[id].trim()), odd = typed.find(id => toCents(s.typed[id]) === null);
  if (odd) { fail(`${H.acct[odd].name} should be an amount, like 1,234.50.`); return; }
  const got = files.sorted(s);
  // A file is never dropped quietly.
  if (got.held.length) { fail(`${got.held[0].name} still needs an answer. Say which account it is for, or leave it out.`); return; }
  if (s.pics.length) { fail(`${s.pics[0].name} has not been read yet. Read it, or leave it out.`); return; }
  if (s.figs.length) { fail(`${s.figs[0].name} still needs an answer. Say which account it is for, or leave it out.`); return; }
  const had = (id, day) => H.bals.find(b => b.acct === id && b.date === day);
  const saves = typed.map(id => { const cents = toCents(s.typed[id]), date = s.from[id] ? s.from[id].date : d, b = had(id, date); return b ? { id: b.id, set: { cents, seen: null, asked: null } } : add('bal', { acct: id, date, cents }); });
  // Each one dealt with counts from today, even when its file held nothing new, and a picture's account is found by itself next time.
  const about = {}, note = (id, set) => { about[id] = { ...about[id], ...set }; };
  list().forEach(x => { const id = x.acct.id; if (s.skip[id] || typed.includes(id) || s.parts.some(p => p.acct === id)) note(id, { asked: d }); });
  [...typed.filter(id => s.from[id]).map(id => [id, s.from[id].aka]), ...s.parts.map(p => [p.acct, p.aka])].forEach(([id, aka]) => { const own = (about[id] || {}).aka || H.acct[id].aka || []; if (aka && !own.includes(aka)) note(id, { aka: [...own, aka] }); });
  const changes = [...got.changes(), ...saves, ...Object.keys(about).map(id => ({ id, set: about[id] })), { id: 'set', set: { dailyDone: d } }], left = got.left;
  st = null; shut();
  await db.save(changes, 'Daily update');
  const what = [got.count && `${count(got.count, 'transaction')} added`, saves.length && `${count(saves.length, 'balance')} saved`].filter(Boolean).join(', ') || 'Done for today';
  toast(what, [...(left ? [[`Sort ${left.toLocaleString('en-US')}`, () => { location.hash = '#/review'; }]] : []), ...(got.count || saves.length ? [['Undo', () => db.undo()]] : [])]);
}
// Someone else in the household finished it first.
db.on(why => { if (why === 'sync' && open && !due() && !state().parts.length && !state().pics.length && !Object.values(state().typed).some(v => v.trim())) { shut(); toast('Today\'s update is already done.'); } });
