// Every transaction in every year. Filters live in view.act so they survive moving between screens.
import { ask, btn, go, h, head, linkBtn, optionList, toast, field } from './parts.js';
import { catOptions, catSelect, editTxn, removeTxns, txnRow } from './txn.js';
import { db, view } from '../state.js';
import { usd } from '../core/money.js';
import { fullDate, weekday } from '../core/dates.js';
import { isSplit, partsOf } from '../core/ledger.js';
import { catName } from '../core/household.js';

const PAGE = 80, MANY = 20;
let hay = { h: null, text: new Map() };
// One lowercase line per transaction, built once for each version of the household.
function lines(H) {
  if (hay.h === H) return hay.text;
  const old = hay.text, text = new Map(), sameNames = hay.h && hay.h.cats.length === H.cats.length && H.cats.every(c => hay.h.cat[c.id] === c) && H.accts.every(a => hay.h.acct[a.id] === a);
  for (const t of H.txns) {
    text.set(t, sameNames && old.get(t) || [t.desc, t.raw !== t.desc ? t.raw : '', t.note, t.check, t.date, (Math.abs(t.amt) / 100).toFixed(2), H.acct[t.acct] ? H.acct[t.acct].name : '', ...partsOf(t).map(p => (H.cat[p.cat] ? H.cat[p.cat].name : 'needs a category'))].join('\n').toLowerCase());
  }
  hay = { h: H, text };
  return text;
}
export function search(H, f) {
  const text = lines(H), words = (f.q || '').toLowerCase().replace(/[$,]/g, '').split(/\s+/).filter(Boolean), out = [];
  for (let i = H.txns.length - 1; i >= 0; i--) {
    const t = H.txns[i];
    if (f.from && t.date < f.from || f.to && t.date > f.to || f.acct && t.acct !== f.acct) continue;
    if (f.person && (H.acct[t.acct] ? H.acct[t.acct].person || '' : '') !== f.person) continue;
    if (f.cat && !partsOf(t).some(p => (f.cat === 'none' ? !H.cat[p.cat] : p.cat === f.cat))) continue;
    if (words.length) { const s = text.get(t); if (!words.every(w => s.includes(w))) continue; }
    out.push(t);
  }
  return out;
}

export function activity(args) {
  // A link can bring its own filters. They are taken once and then belong to the person, so a redraw after a save does not put them back.
  if (args && Object.keys(args).length) { view.act = { ...args, open: true }; view.actShown = 0; history.replaceState(history.state, '', '#/activity'); }
  const f = view.act || (view.act = {}), H = db.h, picked = view.picked || (view.picked = new Set());
  const list = h('ul', { class: 'rows' }), count = h('p', { class: 'soft', role: 'status' }), more = h('div', { style: 'height:1px' }), bulk = h('div', { class: 'bulk', hidden: true });
  let found = [], shown = 0, day = '';
  const pick = view.picking ? { has: id => picked.has(id), toggle: (id, on) => { if (on) picked.add(id); else picked.delete(id); drawBulk(); } } : null;
  const grow = n => {
    const part = document.createDocumentFragment();
    for (const t of found.slice(shown, shown + n)) { if (t.date !== day) { day = t.date; part.append(h('li', { class: 'day' }, `${weekday(day).slice(0, 3)}, ${fullDate(day)}`)); } part.append(txnRow(t, { showDate: false, pick })); }
    shown = Math.min(found.length, shown + n); list.append(part);
  };
  const run = keep => {
    found = search(db.h, f); shown = 0; day = ''; list.replaceChildren();
    const sum = found.reduce((s, t) => s + t.amt, 0);
    count.textContent = found.length ? `${found.length.toLocaleString('en-US')} ${found.length === 1 ? 'transaction' : 'transactions'}, ${sum < 0 ? usd(-sum) + ' out' : usd(sum) + ' in'} overall` : 'Nothing matches. Try fewer words or clear the filters.';
    grow(keep || PAGE); drawBulk();
  };
  // A long list is easy to change by mistake, so it says what is about to happen first.
  const sure = (chosen, title, text, go) => { if (chosen.length < MANY) go(); else ask(title, h('div', { class: 'stack' }, h('p', null, text), h('p', { class: 'soft' }, 'You can take it back later under More, Recent changes.')), `Yes, all ${chosen.length}`, go); };
  const drawBulk = () => {
    bulk.hidden = !view.picking; if (!view.picking) return;
    const chosen = found.filter(t => picked.has(t.id)), none = !chosen.length, after = async (changes, say) => { await db.save(changes, say); picked.clear(); toast(say, 'Undo', () => db.undo()); };
    bulk.replaceChildren(h('b', null, `${chosen.length} selected`), chosen.length < found.length ? linkBtn(`Select all ${found.length}`, () => { found.forEach(t => picked.add(t.id)); run(shown); }) : linkBtn('Select none', () => { picked.clear(); run(shown); }), catSelect({ 'aria-label': 'Set the category of the selected transactions', disabled: none }, optionList([['x', 'Set category...'], ...catOptions('', null)], 'x'), cat => {
      if (cat === 'x') return;
      const had = chosen.filter(t => (t.cat || isSplit(t)) && t.cat !== cat).length; drawBulk();
      sure(chosen, `Change ${chosen.length} transactions?`, `All ${chosen.length} become ${catName(db.h, cat)}.${had ? ` ${had} of them already ${had === 1 ? 'has a different category' : 'have a different category'}, which this replaces.` : ''}`, () => after(chosen.map(t => ({ id: t.id, set: { cat, parts: null } })), `${chosen.length} changed`));
    }),
      btn('Reviewed', () => sure(chosen, `Mark ${chosen.length} as reviewed?`, 'Review will not bring them up again unless something is wrong with them.', () => after(chosen.map(t => ({ id: t.id, set: { ok: true } })), `${chosen.length} marked reviewed`)), 'small', { disabled: none }), btn('Remove', () => removeTxns(chosen), 'small danger', { disabled: none }), btn('Done', () => { view.picking = false; picked.clear(); view.redraw(); }, 'small'));
  };
  new IntersectionObserver(e => { if (e[0].isIntersecting && shown < found.length) { grow(PAGE); view.actShown = shown; } }, { rootMargin: '800px' }).observe(more);
  let wait = 0;
  const set = (k, v) => { f[k] = v; view.actShown = 0; run(); };
  const pickers = [{ k: 'acct', label: 'Account', type: 'select', options: [['', 'All accounts'], ...H.accts.map(a => [a.id, a.name])] }, { k: 'cat', label: 'Category', type: 'select', options: [['', 'All categories'], ['none', 'Needs a category'], ...catOptions(f.cat, null)] }, H.people.length > 1 && { k: 'person', label: 'Person', type: 'select', options: [['', 'Everyone'], ...H.people.map(p => [p.id, p.name])] }, { k: 'from', label: 'From', type: 'date' }, { k: 'to', label: 'To', type: 'date' }].filter(Boolean);
  const on = ['acct', 'cat', 'person', 'from', 'to'].some(k => f[k]);
  run(view.actShown);
  return h('div', { class: view.picking ? 'picking' : null }, head('Activity', go('Import', '#/import', 'main small'), btn('Add', () => editTxn(null), 'small'), !view.picking && btn('Select', () => { view.picking = true; view.redraw(); }, 'small')),
    h('section', { class: 'panel' }, h('input', { type: 'search', 'aria-label': 'Search transactions', placeholder: 'Search a name, amount, date or note', value: f.q || '', oninput: e => { clearTimeout(wait); wait = setTimeout(() => set('q', e.target.value), 120); } }),
      h('details', { open: f.open == null ? on : f.open, ontoggle: e => { f.open = e.target.open; } }, h('summary', null, 'Filters'), h('div', { class: 'filters' }, pickers.map(p => field(p, f[p.k], el => set(p.k, el.value)).wrap)), on && linkBtn('Clear filters', () => { view.act = { open: true }; location.hash = '#/activity'; view.redraw(); })),
      count, bulk, list, more));
}
