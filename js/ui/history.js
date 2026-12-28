// Recent changes: what was changed on this device, and a way to take any one of them back.
import { ask, crumbs, h, head, linkBtn, money, panel, row, rows, toast } from './parts.js';
import { db, isSample } from '../state.js';
import { canTakeBack, takeBack } from '../core/history.js';
import { catName } from '../core/household.js';
import { fullDate } from '../core/dates.js';

const NAMES = { txn: ['transaction', 'transactions'], acct: ['account', 'accounts'], bal: ['balance', 'balances'], cat: ['category', 'categories'], group: ['group', 'groups'], plan: ['plan', 'plans'], rule: ['rule', 'rules'], flag: ['spending limit', 'spending limits'], person: ['person', 'people'], bill: ['bill', 'bills'], goal: ['goal', 'goals'], pay: ['paycheck', 'paychecks'], hist: ['month of history', 'months of history'], note: ['note', 'notes'], fmt: ['file layout', 'file layouts'], sub: ['subscription', 'subscriptions'], set: ['setting', 'settings'] };
const pad = n => String(n).padStart(2, '0');
function when(at) { const d = new Date(at); return `${fullDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)} at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; }
const did = x => (x.added ? 'added' : x.now.del === true ? 'removed' : x.now.del === false ? 'brought back' : x.t === 'txn' && ('cat' in x.now || 'parts' in x.now) ? 'sorted' : x.t === 'txn' && x.now.ok ? 'marked reviewed' : 'changed');
// "138 transactions given the category Groceries", or a few of those joined up.
function words(H, c) {
  const count = new Map(); c.items.forEach(x => { const k = x.t + '|' + did(x); count.set(k, (count.get(k) || []).concat(x)); });
  return [...count].map(([k, list]) => { const [t, how] = k.split('|'), n = NAMES[t] || ['item', 'items'], cats = new Set(list.map(x => x.now.cat || '')), one = how === 'sorted' && cats.size === 1 ? [...cats][0] : null; return `${list.length.toLocaleString('en-US')} ${n[list.length === 1 ? 0 : 1]} ${how === 'sorted' ? (one ? `set to ${catName(H, one)}` : 'given another category') : how}`; }).join(', ');
}
export function history() {
  const box = h('div', { class: 'stack' }, h('p', { class: 'soft', style: 'padding:0 16px' }, 'Looking...')), H = db.h;
  const undo = c => {
    const { changes, later } = takeBack(c, db.get);
    if (!changes.length) { toast('Nothing is left of that change to take back.'); return; }
    ask('Take this change back?', `${words(H, c)}, ${when(c.at)}. ${changes.length.toLocaleString('en-US')} ${changes.length === 1 ? 'goes' : 'go'} back to how ${changes.length === 1 ? 'it was' : 'they were'} just before.${later ? ` ${later.toLocaleString('en-US')} ${later === 1 ? 'was' : 'were'} changed again since, and ${later === 1 ? 'keeps' : 'keep'} the newer choice.` : ''}`, 'Take it back', async () => { await db.save(changes, 'Change taken back'); toast('Taken back', 'Undo', () => db.undo()); });
  };
  const line = x => { const r = db.get(x.id) || {}, cat = v => (v ? catName(H, v) : 'no category'); return row(r.desc || r.name || r.pattern || r.text || 'Untitled', r.t === 'txn' ? money(r.amt) : null, [r.t === 'txn' && fullDate(r.date), 'cat' in x.now && !x.added && `${x.was.parts && x.was.parts.length ? 'a split' : cat(x.was.cat)} became ${cat(x.now.cat)}`].filter(Boolean).join(', ')); };
  db.history().then(list => {
    if (!list.length) { box.replaceChildren(panel('Nothing yet', isSample() ? 'The sample family keeps no history. In your own household, every change shows here.' : 'Changes you make from now on show here.')); return; }
    box.replaceChildren(h('section', { class: 'panel' }, h('ul', { class: 'rows' }, list.slice(0, 100).map(c => h('li', { class: 'row' }, h('span', { class: 'l' }, words(H, c), h('span', { class: 'soft' }, when(c.at) + (c.by && c.by !== ((db.secret('share') || {}).email || '') ? `, by ${c.by}` : '')),
      h('details', { ontoggle: e => { if (e.target.open && e.target.children.length < 2) e.target.append(rows(c.items.slice(0, 200).map(line))); } }, h('summary', null, 'What it changed')), canTakeBack(c) && h('span', { class: 'acts' }, linkBtn('Take it back', () => undo(c), { 'aria-label': `Take back: ${words(H, c)}, ${when(c.at)}` }))))))));
  }).catch(() => box.replaceChildren(panel('This could not be read', 'Close Storehouse, open it again and try once more.')));
  return h('div', null, crumbs('More', '#/more'), head('Recent changes'), h('p', { class: 'soft prose', style: 'padding:0 16px 12px' }, 'What was changed on this device, newest first. Taking one back leaves everything you did since then alone.'), box);
}
