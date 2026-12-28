// Category rules and spending flags.
import { HELP } from './help.js';
import { ask, btn, crumbs, dialog, editor, h, head, money, openRow, panel, row, rows, toast } from './parts.js';
import { catOptions } from './txn.js';
import { db, today } from '../state.js';
import { add } from '../data/db.js';
import { usd } from '../core/money.js';
import { fullDate, shortDate } from '../core/dates.js';
import { orderRules, replay, ruleReport } from '../core/rules.js';
import { flagged } from '../core/review.js';
import { catName } from '../core/household.js';

export const MATCH = { contains: 'Contains these words', starts: 'Starts with', exact: 'Is exactly', regex: 'Matches a pattern (regex)' };
const badPattern = v => { if (v.match === 'regex') try { new RegExp(v.pattern); } catch (e) { return 'That pattern is not valid.'; } return ''; };

function editRule(r) {
  const last = db.h.rules.reduce((n, x) => Math.max(n, x.priority || 0), 0);
  editor(r ? 'Edit rule' : 'Add a rule', [{ k: 'pattern', label: 'When the description', required: true, help: HELP.rule.pattern }, { k: 'match', label: 'How it should match', type: 'select', help: HELP.rule.match, options: MATCH }, { k: 'cat', label: 'Use this category', type: 'select', options: catOptions(r && r.cat, 'Choose one'), required: true }, { k: 'priority', label: 'Order', type: 'number', help: HELP.rule.order, min: -99999, hint: 'Lower numbers are tried first. The first rule that matches decides.' }, { k: 'on', label: 'Use this rule', type: 'check', help: HELP.rule.on }, { k: 'note', label: 'Note' }],
    r || { match: 'contains', priority: last + 10, on: true }, async v => { const bad = badPattern(v); if (bad) return bad; await db.save([r ? { id: r.id, set: v } : add('rule', v)], 'Rule saved'); },
    { remove: r && (() => { db.save([{ id: r.id, set: { del: true } }], 'Rule deleted'); toast('Rule deleted', 'Undo', () => db.undo()); }) });
}
function runReplay(onlyEmpty) {
  const H = db.h, from = today().slice(0, 4) + '-01-01', list = replay(H.rules, H.txns.filter(t => t.date >= from), onlyEmpty);
  if (!list.length) { toast('The rules agree with everything already here.'); return; }
  dialog(`${list.length} would change`, close => h('div', { class: 'stack' }, h('p', { class: 'soft' }, 'This year so far. Splits are left alone.'), rows(list.slice(0, 60).map(x => row(x.txn.desc, money(x.txn.amt), `${shortDate(x.txn.date)}: ${catName(H, x.txn.cat)} becomes ${catName(H, x.cat)}`))), list.length > 60 && h('p', { class: 'soft' }, `And ${list.length - 60} more.`),
    h('div', { class: 'btns' }, btn(`Change ${list.length}`, async () => { await db.save(list.map(x => ({ id: x.txn.id, set: { cat: x.cat } })), 'Rules applied'); close(); toast(`${list.length} changed`, 'Undo', () => db.undo()); }, 'main'), btn('Cancel', close))));
}
export function rules() {
  const H = db.h, stat = ruleReport(H.rules, H.txns), name = id => (H.rules.find(r => r.id === id) || {}).pattern, list = orderRules(H.rules).concat(H.rules.filter(r => r.on === false));
  return h('div', null, crumbs('More', '#/more'), head('Category rules', btn('Add a rule', () => editRule(null), 'main small')),
    panel(['Run them over this year', HELP.rule.run], 'Rules sort new imports by themselves. You can also run them over what is already here, and look before anything changes.', h('div', { class: 'btns' }, btn('Fill empty categories', () => runReplay(true)), btn('Check every category', () => runReplay(false)))),
    panel(`${list.length} rules`, 'In the order they are tried.', list.length ? rows(list.map(r => { const s = stat[r.id], top = Object.entries(s.by).sort((a, b) => b[1] - a[1])[0];
      return openRow([h('b', null, r.pattern), r.match !== 'contains' && ` (${MATCH[r.match].toLowerCase()})`, ` \u2192 ${catName(H, r.cat)}`], r.on === false ? h('span', { class: 'soft' }, 'Off') : `${s.hits} used`, [s.hits > 0 && `Last ${fullDate(s.last)}, you kept its choice ${Math.round(100 * s.agree / s.hits)}% of the time.`, s.shadowed > 0 && ` "${name(top[0])}" got there first ${s.shadowed} times${s.hits ? '' : ', so this one never decides'}.`, !s.hits && !s.shadowed && r.on !== false && 'Nothing has matched it yet.', r.note && ` ${r.note}`].filter(Boolean).join(''), () => editRule(r)); })) : h('p', { class: 'soft' }, 'No rules yet. Give a transaction a category, then choose Always do this.')));
}

function editFlag(f) {
  const H = db.h;
  editor(f ? 'Edit flag' : 'Watch some spending', [{ k: 'name', label: 'Name', required: true, props: { placeholder: 'Coffee shops' } }, { k: 'list', label: 'Descriptions to add up, one on each line', type: 'area', help: HELP.flag.list, required: true }, { k: 'match', label: 'How they should match', type: 'select', help: HELP.rule.match, options: MATCH }, { k: 'yellow', label: 'Say it is getting close at', type: 'money', help: HELP.flag.yellow }, { k: 'red', label: 'Say it is past the limit at', type: 'money', help: HELP.flag.red, required: true }, { k: 'person', label: 'Who it is for', type: 'select', options: [['', 'The household'], ...H.people.map(p => [p.id, p.name])] }, { k: 'on', label: 'Watch this', type: 'check' }],
    f ? { ...f, list: (f.patterns || []).join('\n') } : { match: 'contains', on: true }, async v => { const { list, ...set } = v; set.patterns = list.split('\n').map(s => s.trim()).filter(Boolean); if (v.yellow && v.yellow >= v.red) return 'The first limit should be lower than the second.'; await db.save([f ? { id: f.id, set } : add('flag', set)], 'Flag saved'); },
    { intro: 'Counts money out over the last 28 days.', remove: f && (() => ask(`Delete ${f.name}?`, 'No transactions are affected.', 'Delete', () => db.save([{ id: f.id, set: { del: true } }], 'Flag deleted'), true)) });
}
export function flags() {
  const H = db.h, now = flagged(H, today()), off = H.flags.filter(f => f.on === false);
  return h('div', null, crumbs('More', '#/more'), head('Spending to watch', btn('Add', () => editFlag(null), 'main small')),
    now.length || off.length ? h('section', { class: 'panel' }, rows(now.map(f => openRow(f.flag.name, h('b', { class: f.red ? 'bad' : f.on ? 'warn' : null }, usd(f.total, true)), `${f.red ? 'Past the limit' : f.on ? 'Getting close' : 'Fine'}: ${f.hits.length} in 28 days, limit ${usd(f.flag.red || f.flag.yellow || 0, true)}`, () => editFlag(f.flag))), off.map(f => openRow(f.name, h('span', { class: 'soft' }, 'Off'), null, () => editFlag(f)))))
      : panel('Nothing is being watched', 'Pick a kind of spending, like coffee or online shopping, and a limit for four weeks. Home and the email say so when it gets close.'));
}
