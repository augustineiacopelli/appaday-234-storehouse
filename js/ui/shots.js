// Account balances from pictures: choose them, say what leaves the device, check every figure, then save.
import { btn, crumbs, field, h, head, panel, pickFile, toast } from './parts.js';
import { HELP } from './help.js';
import { beforeSending } from './notice.js';
import { NO_DAY, whichDay } from './accounts.js';
import { bal, db, today, view } from '../state.js';
import { add } from '../data/db.js';
import { KINDS, kindDefaults } from '../data/starter.js';
import { readPictures } from '../ai.js';
import { akaKey, balanceRequest, balanceRows, balanceTry, matchAcct } from '../core/balshot.js';
import { toCents, usd } from '../core/money.js';
import { shortDate } from '../core/dates.js';

const BACK = ['Accounts', '#/accounts'], NEW = 'new', OUT = 'out';
const choose = () => pickFile('image/*', files => take(files).catch(e => toast(e.message)), true);
async function take(files) {
  const { prepare } = await import('./pictures.js'), s = view.shots && view.shots.files ? view.shots : { files: [] };
  if (s.files.length + files.length > 12) throw new Error('Up to 12 pictures at a time, please.');
  const made = []; for (const f of files) made.push(await prepare(f));
  view.shots = { files: s.files.concat(made) }; view.redraw();
}
const accountOf = r => (r.to === NEW ? { ...kindDefaults(r.kind), kind: r.kind } : db.h.acct[r.to]);
// Today suits a balance read just now. An account that follows imports needs the day of its newest posted transaction.
const firstDay = r => { const a = accountOf(r); return !a ? '' : a.live ? r.newest : r.asof || today(); };
function begin(rows, seen) {
  view.shots = { seen, rows: rows.map(x => {
    const m = matchAcct(x, db.h.accts), r = { ...x, to: m.id || (m.maybe ? '' : NEW), maybe: m.maybe, amount: x.cents === null ? '' : (x.cents / 100).toFixed(2) };
    return { ...r, date: firstDay(r) };
  }) };
}
// Why a row cannot be saved yet, or nothing when it can.
function missing(r, rows) {
  if (r.to === OUT) return 'Left out.';
  if (!r.to) return 'Choose which account this is.';
  const a = accountOf(r), c = toCents(r.amount);
  if (r.to === NEW && !r.name.trim()) return 'Give it a name.';
  if (r.to === NEW && (db.h.accts.some(x => !x.closed && x.name.toLowerCase() === r.name.trim().toLowerCase()) || rows.some(x => x !== r && x.to === NEW && x.name.trim().toLowerCase() === r.name.trim().toLowerCase()))) return 'Another account has that name. Change it, or choose that account.';
  if (r.to !== NEW && rows.some(x => x !== r && x.to === r.to)) return 'Two of these go to the same account. Leave one out.';
  if (c === null) return 'Type the balance.';
  if (!r.date) return a.live ? NO_DAY : 'Choose the day for this balance.';
  return r.date > today() ? 'That day has not come yet.' : '';
}
async function save(rows) {
  const H = db.h, changes = [];
  let made = H.accts.length;
  rows.forEach(r => {
    const cents = toCents(r.amount), key = akaKey(r); let id = r.to;
    if (id === NEW) { const rec = add('acct', { name: r.name.trim(), kind: r.kind, person: '', group: '', skip: false, ...kindDefaults(r.kind), aka: [key], order: made++ }); id = rec.id; changes.push(rec); }
    else {
      // The next picture then finds its account by itself. A name belongs to one account at a time.
      H.accts.forEach(a => { const has = (a.aka || []).includes(key); if (a.id === id && !has) changes.push({ id, set: { aka: [...(a.aka || []), key] } }); });
    }
    const old = H.bals.find(b => b.acct === id && b.date === r.date);
    changes.push(old ? { id: old.id, set: { cents, seen: null, asked: null } } : add('bal', { acct: id, date: r.date, cents }));
  });
  await db.save(changes, 'Balances from pictures'); view.shots = null;
  toast(`${rows.length} saved`, 'Undo', () => db.undo()); location.hash = '#/accounts';
}

export function shots() {
  const s = view.shots;
  if (s && s.rows) return check(s);
  if (s) return beforeSending(s, { back: BACK, redraw: () => view.redraw(), cancel: () => { view.shots = null; view.redraw(); }, add: choose, instead: 'Type the balances instead. For one or two accounts that is quicker anyway.',
    read: async (parts, step) => {
      const got = await readPictures(parts, step, balanceRequest, balanceTry);
      if (view.shots !== s) return true;
      if (!got) return false;
      const rows = balanceRows(got, today());
      if (!rows.length) { toast('No balances were found in there.'); return false; }
      begin(rows, s.files.map(f => f.thumb)); view.redraw(); return true;
    } });
  return h('div', null, crumbs(...BACK), head('Balances from pictures'),
    panel('Choose a picture of your balances', 'Best for a page that lists several accounts at once, like the first screen of a bank or investment site. For one or two accounts, typing is quicker. Claude reads the picture with your own key, and you check every figure before anything is saved.',
      h('div', { class: 'btns' }, btn('Choose pictures', choose, 'main'), h('a', { class: 'btn', href: '#/balances' }, 'Type them instead')),
      h('label', { class: 'field' }, h('span', null, 'Or click here and paste a picture you copied'), h('input', { type: 'text', autocomplete: 'off', 'aria-label': 'Paste a picture', onpaste: e => { const files = [...e.clipboardData.files]; e.preventDefault(); if (files.length) take(files).catch(x => toast(x.message)); else toast('There is no picture on the clipboard.'); } }))),
    panel('For a good reading', '', h('ul', { class: 'prose' }, h('li', null, 'Show each account\'s name and its balance.'), h('li', null, 'If the bank shows a Current balance and an Available one, include both. Storehouse uses Current.'), h('li', null, 'For checking and cards, a picture that also shows the newest transactions lets Storehouse fill in the right day.'), h('li', null, 'Crop out account numbers.'))));
}
function check(s) {
  const H = db.h, B = bal(), d = today(), redraw = () => view.redraw(), ready = () => s.rows.filter(r => !missing(r, s.rows)), go = btn('', () => { const list = ready(); if (list.length) save(list); }, 'main'), later = h('p', { class: 'soft', role: 'status' }), tells = [];
  const tell = () => { tells.forEach(f => f()); const n = ready().length, wait = s.rows.filter(r => r.to !== OUT && missing(r, s.rows)).length; go.textContent = n ? `Save ${n} ${n === 1 ? 'balance' : 'balances'}` : 'Nothing ready to save'; go.disabled = !n; later.textContent = wait ? `${wait} still ${wait === 1 ? 'needs' : 'need'} something, and ${wait === 1 ? 'is' : 'are'} not saved until then.` : ''; };
  const card = (r, i) => {
    const say = h('p', { class: 'soft' }), a = accountOf(r), hint = !a ? '' : whichDay(a), where = r.to && ![NEW, OUT].includes(r.to) ? H.acct[r.to] : null, field_ = (spec, v, on) => field({ ...spec, k: spec.k + i }, v, on).wrap;
    tells.push(() => {
      const no = missing(r, s.rows), c = toCents(r.amount), was = where && r.date ? B.on(where.id, r.date) : null;
      say.className = no && r.to !== OUT ? 'bad' : 'soft';
      say.textContent = no || (was === null ? 'Ready.' : was === c ? 'Ready. Storehouse already had this figure.' : `Ready. Storehouse had ${usd(was)} for ${shortDate(r.date)}, so this changes it by ${usd(Math.abs(c - was))}.`);
    });
    const options = [['', 'Choose an account'], [NEW, 'Add it as a new account'], [OUT, 'Leave it out'], { group: 'Already in Storehouse', items: H.accts.filter(x => !x.closed).map(x => [x.id, x.name]) }].filter(o => !o.items || o.items.length);
    return h('section', { class: 'panel stack' }, h('h2', null, [r.bank && !r.name.toLowerCase().includes(r.bank.toLowerCase()) && r.bank, r.read || (r.read = r.name)].filter(Boolean).join(', '), r.ending && h('span', { class: 'soft' }, ` ending in ${r.ending}`)),
      h('p', { class: 'soft' }, [r.cents === null ? 'No figure was read' : `The picture says ${r.label ? `"${r.label}" ` : ''}${usd(r.cents)}`, ...r.others.map(o => `"${o.label}" ${usd(o.cents)}`)].join('. ') + '.'),
      r.look && h('p', { class: 'warn' }, r.look), r.maybe && !r.to && H.acct[r.maybe] && h('p', null, `This may be ${H.acct[r.maybe].name}. `, h('button', { type: 'button', class: 'link', onclick: () => { r.to = r.maybe; r.date = firstDay(r); redraw(); } }, 'Yes, it is')),
      h('div', { class: 'filters' }, field_({ k: 'to', label: 'Goes to', type: 'select', options, help: HELP.shot.to }, r.to, el => { r.to = el.value; r.date = firstDay(r); redraw(); }),
        r.to === NEW && field_({ k: 'name', label: 'Name', help: HELP.acct.name }, r.name, el => { r.name = el.value; tell(); }), r.to === NEW && field_({ k: 'kind', label: 'Type', type: 'select', options: KINDS, help: HELP.acct.kind }, r.kind, el => { r.kind = el.value; r.date = firstDay(r); redraw(); }),
        a && field_({ k: 'amount', label: a.owed ? 'Amount owed' : 'Balance', type: 'money', help: HELP.acct.open }, toCents(r.amount), el => { r.amount = el.value; tell(); }), a && field_({ k: 'date', label: 'As of', type: 'date', help: HELP.acct.date, props: { max: d } }, r.date, el => { r.date = el.value; tell(); })),
      a && a.live && !r.newest && h('p', { class: 'soft' }, hint), say);
  };
  const cards = s.rows.map(card); tell();
  return h('div', null, crumbs(...BACK), head('Check the balances', btn('Cancel', () => { view.shots = null; redraw(); }, 'small')),
    h('section', { class: 'panel' }, h('p', null, 'Claude read these. Compare each one with the picture before you save.'), h('details', { open: s.look !== false, ontoggle: e => { s.look = e.target.open; } }, h('summary', null, s.seen.length > 1 ? 'The pictures' : 'The picture'), h('ul', { class: 'thumbs big' }, s.seen.map((src, i) => h('li', null, h('img', { src, alt: `Picture ${i + 1}` })))))),
    cards, h('section', { class: 'panel' }, later, h('div', { class: 'btns' }, go)));
}
