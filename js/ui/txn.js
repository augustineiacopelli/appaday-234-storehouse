// A transaction as a row, and everything that can be done to one: categorize, edit, split, make a rule, remove.
import { HELP } from './help.js';
import { btn, dialog, editor, field, h, linkBtn, money, optionList, toast, ask } from './parts.js';
import { db, today } from '../state.js';
import { add } from '../data/db.js';
import { usd, toCents, plain } from '../core/money.js';
import { fullDate, shortDate } from '../core/dates.js';
import { isSplit, splitOk } from '../core/ledger.js';
import { matches, matchRule } from '../core/rules.js';
import { acctName, catName } from '../core/household.js';
import { MATCH } from './rules.js';

// Categories by group. Closed ones show only when they are already in use on this item.
export function catOptions(cur, blank = 'Needs a category') {
  const H = db.h, item = c => [c.id, c.name], open = c => !c.closed || c.id === cur, out = blank === null ? [] : [['', blank]];
  H.groups.forEach(g => { const items = H.cats.filter(c => c.kind === 'expense' && c.group === g.id && open(c)).map(item); if (items.length) out.push({ group: g.name, items }); });
  const loose = H.cats.filter(c => c.kind === 'expense' && !H.groups.some(g => g.id === c.group) && open(c)).map(item); if (loose.length) out.push({ group: 'Other spending', items: loose });
  for (const [kind, name] of [['income', 'Income'], ['transfer', 'Not spending']]) { const items = H.cats.filter(c => c.kind === kind && open(c)).map(item); if (items.length) out.push({ group: name, items }); }
  if (cur && !H.cat[cur]) out.push([cur, 'A deleted category']);
  return out;
}
export const acctOptions = (cur, blank) => (blank ? [['', blank]] : []).concat(db.h.accts.filter(a => !a.closed || a.id === cur).map(a => [a.id, a.name]));

// Typing a letter or an arrow in a closed list picks at once in some browsers, on the way to the one that is wanted.
// So a choice made with the keyboard waits for Enter, for leaving the list, or for a pause.
export function catSelect(props, options, onpick) {
  let keyed = 0, wait = 0, was;
  const el = h('select', { ...props,
    onkeydown: e => { if (e.key === 'Enter' && wait) { e.preventDefault(); done(); } else if (e.key !== 'Enter') keyed = Date.now(); }, onpointerdown: () => { keyed = 0; },
    onchange: () => { clearTimeout(wait); if (Date.now() - keyed > 1500) done(); else wait = setTimeout(done, 1500); }, onblur: () => { if (wait) done(); } }, options);
  const done = () => { clearTimeout(wait); wait = 0; if (el.value !== was) { was = el.value; onpick(el.value); } };
  was = el.value;
  return el;
}
export async function setCat(t, cat) {
  await db.save([{ id: t.id, set: { cat, parts: null } }], 'Category set');
  const rule = matchRule(t.raw || t.desc, db.h.rules);
  if (cat && (!rule || rule.cat !== cat)) toast(`${catName(db.h, cat)} for ${t.desc.slice(0, 30)}`, 'Always do this', () => ruleFrom(t, cat));
  else toast('Category set', 'Undo', () => db.undo());
}
// Starts a rule from one transaction and offers to apply it to the others that match.
export function ruleFrom(t, cat) {
  const guess = t.desc.replace(/[#*]?\d[\d-]*/g, ' ').replace(/\s+/g, ' ').trim() || t.desc;
  editor('Make a rule', [{ k: 'pattern', label: 'When the description', required: true, help: HELP.rule.pattern, hint: `This one reads: ${t.raw || t.desc}` }, { k: 'match', label: 'How it should match', type: 'select', help: HELP.rule.match, options: MATCH }, { k: 'cat', label: 'Use this category', type: 'select', options: catOptions(cat || t.cat), required: true }],
    { pattern: guess.toLowerCase(), match: 'contains', cat: cat || t.cat }, async v => {
      if (!matches(v.match, v.pattern, t.raw || t.desc)) return 'That does not match this transaction.';
      const same = db.h.rules.find(r => r.pattern.toLowerCase() === v.pattern.toLowerCase() && r.match === v.match), top = Math.min(10, ...db.h.rules.map(r => r.priority || 0));
      const others = db.h.txns.filter(x => !isSplit(x) && x.cat !== v.cat && matches(v.match, v.pattern, x.raw || x.desc)), empty = others.filter(x => !x.cat);
      await db.save([same ? { id: same.id, set: { cat: v.cat, on: true } } : add('rule', { ...v, priority: top - 1, on: true, note: '' }), ...empty.map(x => ({ id: x.id, set: { cat: v.cat } }))], 'Rule added');
      toast(empty.length ? `Rule added and ${empty.length} sorted` : 'Rule added', 'Undo', () => db.undo());
    }, { save: 'Add rule', intro: 'New imports will use it. Anything already here without a category that matches is sorted too.' });
}

export function txnRow(t, { showDate = true, showAcct = true, pick } = {}) {
  const H = db.h, bad = isSplit(t) && !splitOk(t);
  const meta = [showDate && shortDate(t.date), showAcct && acctName(H, t.acct), t.note].filter(Boolean).join(', ');
  const cat = isSplit(t) ? btn(bad ? 'Fix split' : `Split in ${t.parts.length}`, () => splitTxn(t), 'small split')
    : catSelect({ 'aria-label': `Category for ${t.desc}, ${usd(t.amt)}`, class: H.cat[t.cat] ? null : 'none' }, optionList(catOptions(t.cat), t.cat), v => setCat(t, v));
  return h('li', { class: 'txn' + (pick ? ' pick' : '') }, pick && h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: pick.has(t.id), 'aria-label': `Select ${t.desc}`, onchange: e => pick.toggle(t.id, e.target.checked) })),
    h('button', { type: 'button', class: 'open', onclick: () => editTxn(t) }, h('span', { class: 'l' }, t.desc), h('span', { class: 'r' }, money(t.amt))), h('span', { class: 'meta' }, meta), cat);
}

export function editTxn(t) {
  const fields = [{ k: 'dir', label: 'Money', type: 'select', options: { out: 'Out', in: 'In' } }, { k: 'amt', label: 'Amount', type: 'money', required: true }, { k: 'date', label: 'Date', type: 'date', required: true }, { k: 'desc', label: 'Description', required: true },
    { k: 'acct', label: 'Account', type: 'select', options: acctOptions(t && t.acct), required: true }, !(t && isSplit(t)) && { k: 'cat', label: 'Category', type: 'select', help: HELP.txn.cat, options: catOptions(t && t.cat) }, { k: 'note', label: 'Note' }, t && { k: 'ok', label: 'I have looked at this one', type: 'check', help: HELP.txn.ok, hint: 'Takes it off the review list unless something is wrong with it.' }].filter(Boolean);
  if (!db.h.accts.length) { toast('Add an account first.'); return; }
  const start = t ? { ...t, dir: t.amt < 0 ? 'out' : 'in', amt: Math.abs(t.amt) } : { dir: 'out', date: today(), acct: (db.h.accts.find(a => a.live) || db.h.accts[0]).id };
  editor(t ? 'Edit transaction' : 'Add a transaction', fields, start, async v => {
    const { dir, ...set } = v; set.amt = dir === 'out' ? -set.amt : set.amt;
    if (t) await db.save([{ id: t.id, set }], 'Transaction changed');
    else { const seq = db.h.txns.reduce((n, x) => Math.max(n, x.seq || 0), 0) + 1, rule = !set.cat && matchRule(set.desc, db.h.rules); await db.save([add('txn', { ...set, cat: set.cat || (rule ? rule.cat : ''), raw: set.desc, seq, src: 'hand' })], 'Transaction added'); }
    toast(t ? 'Saved' : 'Added', 'Undo', () => db.undo());
  }, { intro: t && t.raw && t.raw !== t.desc ? `The bank wrote: ${t.raw}` : t && t.check ? `Check ${t.check}` : '', remove: t && (() => removeTxns([t])), removeLabel: 'Remove',
    extra: t && (close => [btn(isSplit(t) ? 'Change split' : 'Split it', () => { close(); splitTxn(t); }), btn('Make a rule', () => { close(); ruleFrom(t, t.cat); })]) });
}
export function removeTxns(list) {
  ask(list.length === 1 ? 'Remove this transaction?' : `Remove ${list.length} transactions?`, 'It leaves every total. Importing the same file again will not bring it back unless you choose to restore it.', 'Remove', async () => { await db.save(list.map(t => ({ id: t.id, set: { del: true } })), 'Removed'); toast('Removed', 'Undo', () => db.undo()); }, true);
}

export function splitTxn(t) {
  const sign = t.amt < 0 ? -1 : 1, total = Math.abs(t.amt);
  let parts = isSplit(t) ? t.parts.map(p => ({ ...p, amt: p.amt * sign })) : [{ cat: t.cat || '', amt: total, note: '' }, { cat: '', amt: 0, note: '' }];
  dialog('Split a transaction', close => {
    const list = h('div', { class: 'stack' }), left = h('p', { class: 'strong', role: 'status' }), save = h('button', { class: 'btn main' }, 'Save split');
    const sum = () => parts.reduce((s, p) => s + (p.amt || 0), 0);
    const tell = () => { const d = total - sum(); left.textContent = d === 0 ? 'Every cent is accounted for.' : d > 0 ? `${usd(d)} still to place.` : `${usd(-d)} too much.`; left.className = d ? 'strong bad' : 'strong'; };
    const draw = () => { list.replaceChildren(...parts.map((p, i) => {
      const c = field({ k: 'cat' + i, label: `Part ${i + 1}`, type: 'select', options: catOptions(p.cat) }, p.cat, el => { p.cat = el.value; });
      const a = field({ k: 'amt' + i, label: 'Amount', type: 'money' }, p.amt, el => { p.amt = toCents(el.value) || 0; tell(); }), n = field({ k: 'note' + i, label: 'Note' }, p.note, el => { p.note = el.value; });
      return h('fieldset', { class: 'panel', style: 'padding:0 0 8px;margin:0' }, c.wrap, h('div', { class: 'pair' }, a.wrap, n.wrap), h('div', null, linkBtn('Put the rest here', () => { p.amt = Math.max(0, p.amt + total - sum()); a.el.value = plain(p.amt); tell(); }), ' ', parts.length > 2 && linkBtn('Remove part', () => { parts.splice(i, 1); draw(); })));
    })); tell(); };
    draw();
    return h('form', { class: 'stack', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const kept = parts.filter(p => p.amt);
      await db.save([{ id: t.id, set: kept.length > 1 ? { parts: kept.map(p => ({ cat: p.cat, amt: p.amt * sign, note: p.note || '' })) } : { parts: null, cat: kept.length ? kept[0].cat : t.cat } }], 'Split saved');
      close(); toast(sum() === total ? 'Split saved' : 'Saved as unfinished. It counts as uncategorized until it adds up.', 'Undo', () => db.undo());
    } }, h('p', null, h('b', null, t.desc), `, ${fullDate(t.date)}, ${usd(total)}`), h('p', { class: 'soft' }, 'For one purchase that covers more than one category, like groceries and clothes on the same receipt. Give each part its share.'), list, btn('Add a part', () => { parts.push({ cat: '', amt: Math.max(0, total - sum()), note: '' }); draw(); }), left, h('div', { class: 'btns' }, save, isSplit(t) && btn('Undo the split', async () => { await db.save([{ id: t.id, set: { parts: null } }], 'Split removed'); close(); })));
  });
}
