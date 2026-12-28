// Category rules and spending flags.
import { HELP } from './help.js';
import { ask, btn, crumbs, dialog, editor, h, head, money, openRow, panel, row, rows, toast } from './parts.js';
import { acctOptions, catOptions } from './txn.js';
import { db, today } from '../state.js';
import { add } from '../data/db.js';
import { usd } from '../core/money.js';
import { fullDate, shortDate } from '../core/dates.js';
import { fits, orderRules, placeFor, replay, ruleReady, ruleReport, sameRule } from '../core/rules.js';
import { isSplit } from '../core/ledger.js';
import { flagged } from '../core/review.js';
import { acctName, catName } from '../core/household.js';

export const MATCH = { contains: 'Contains these words', starts: 'Starts with', exact: 'Is exactly', regex: 'Matches a pattern (regex)' };
const badPattern = v => { if (v.match === 'regex') try { new RegExp(v.pattern); } catch (e) { return 'That pattern is not valid.'; } return ''; };

const SIZE = { '': 'Any amount', is: 'Exactly', range: 'In a range' }, WAY = { '': 'Either way', out: 'Money out', in: 'Money in' };
const sizeOf = r => (r.lo == null && r.hi == null ? '' : r.lo === r.hi ? 'is' : 'range');
// What a rule looks for, in words.
export function ruleWords(H, r) {
  const size = { '': '', is: `exactly ${usd(r.lo)}`, range: r.hi == null ? `${usd(r.lo)} or more` : r.lo == null ? `${usd(r.hi)} or less` : `${usd(r.lo)} to ${usd(r.hi)}` }[sizeOf(r)];
  return [(r.pattern || 'Any description') + (r.pattern && r.match !== 'contains' ? ` (${MATCH[r.match].toLowerCase()})` : ''), r.not && `not "${r.not}"`, size, r.way && WAY[r.way].toLowerCase(), r.acct && `in ${acctName(H, r.acct)}`].filter(Boolean).join(', ');
}
// Some banks write only one of these, for very different things. The words alone would then catch too much.
const BARE = /^(online |mobile |ach |internal |external |bank |account |funds? |web |electronic |wire )*(transfer|withdrawal|deposit|payment|debit|credit|check|draft|purchase)( (to|from|in|out|debit|credit|memo|transfer|withdrawal|deposit|payment))*$/;

// One form for a new rule, a rule made from a transaction (t), and a change to one (r).
function ruleForm({ r, t, cat }) {
  const H = db.h, text = t && (t.raw || t.desc), guess = t ? (t.desc.replace(/[#*]?\d[\d-]*/g, ' ').replace(/\s+/g, ' ').trim() || t.desc).toLowerCase() : '', bare = !!t && BARE.test(guess), size = t ? Math.abs(t.amt) : null;
  const start = r ? { ...r, size: sizeOf(r), is: r.lo } : { match: 'contains', on: true, pattern: guess, cat, size: bare ? 'is' : '', is: size, lo: size, hi: size, way: bare ? (t.amt < 0 ? 'out' : 'in') : '', acct: bare ? t.acct : '' };
  const fields = [{ k: 'pattern', label: 'When the description', help: HELP.rule.pattern, hint: t ? `This one reads: ${text}` : 'Leave it empty to go by the amount alone.' }, { k: 'match', label: 'How it should match', type: 'select', help: HELP.rule.match, options: MATCH },
    { k: 'not', label: 'But not if it says', help: HELP.rule.not }, { k: 'size', label: 'And the amount is', type: 'select', help: HELP.rule.size, options: SIZE },
    { k: 'is', label: 'Amount', type: 'money', required: true, show: v => v.size === 'is' }, { k: 'lo', label: 'At least', type: 'money', show: v => v.size === 'range', hint: 'Leave one of the two empty for no limit.' }, { k: 'hi', label: 'At most', type: 'money', show: v => v.size === 'range' },
    { k: 'way', label: 'And the money goes', type: 'select', help: HELP.rule.way, options: WAY }, { k: 'acct', label: 'And the account is', type: 'select', help: HELP.rule.acct, options: acctOptions(start.acct, 'Any account') },
    { k: 'cat', label: 'Use this category', type: 'select', options: catOptions(start.cat, 'Choose one'), required: true, missing: 'Choose the category this rule should give.' }];
  if (r) fields.push({ k: 'priority', label: 'Order', type: 'number', help: HELP.rule.order, min: -99999, hint: 'Lower numbers are tried first. The first rule that matches decides.' }, { k: 'on', label: 'Use this rule', type: 'check', help: HELP.rule.on }, { k: 'note', label: 'Note' });
  const ruleOf = v => { const { size: how, is, ...set } = v; set.lo = how === 'is' ? is : how === 'range' ? v.lo : null; set.hi = how === 'is' ? is : how === 'range' ? v.hi : null; return set; };
  const wrong = set => badPattern(set) || (!ruleReady(set) ? 'Give it words to look for, or an amount.' : set.lo != null && set.hi != null && set.lo > set.hi ? 'The smaller amount goes first.' : '');
  // What this rule would decide, with every other rule still in its place.
  const decides = set => {
    const mine = { id: '~new', on: true, ...(r || { priority: placeFor(set, H.rules) }), ...set }, others = H.rules.filter(x => (r ? x.id !== r.id : !sameRule(x, set))), all = orderRules([...others, mine]);
    const hit = H.txns.filter(x => !isSplit(x) && fits(mine, x)); return { hit, won: hit.filter(x => { const w = all.find(y => fits(y, x)); return w && w.id === mine.id; }) };
  };
  const preview = v => {
    const set = ruleOf(v); if (wrong(set) || v.size === 'is' && v.is == null) return h('p', { class: 'soft' }, 'Choose what to look for, and what it matches shows here.');
    const { hit, won } = decides(set), empty = won.filter(x => !x.cat).length, other = won.filter(x => x.cat && x.cat !== set.cat).length, lost = hit.length - won.length, show = won.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
    return h('div', null, h('p', null, h('b', null, hit.length ? `Matches ${hit.length.toLocaleString('en-US')} already here. ` : 'Matches nothing already here. '), t && !fits(set, t) ? 'This transaction is not one of them. ' : '', empty > 0 && `${empty} without a category ${r ? 'can be sorted after you save. ' : 'will be sorted. '}`, other > 0 && set.cat && `${other} in another category ${other === 1 ? 'stays' : 'stay'} as ${other === 1 ? 'it is' : 'they are'}. `, lost > 0 && `${lost} ${lost === 1 ? 'goes' : 'go'} to an earlier rule.`),
      show.length > 0 && rows(show.map(x => row(x.desc, money(x.amt), `${fullDate(x.date)}, ${acctName(H, x.acct)}, ${x.cat ? catName(H, x.cat) : 'needs a category'}`))), won.length > 5 && h('p', { class: 'soft' }, `And ${(won.length - 5).toLocaleString('en-US')} more.`));
  };
  editor(r ? 'Edit rule' : t ? 'Make a rule' : 'Add a rule', fields, start, async v => {
    const set = ruleOf(v), bad = wrong(set); if (bad) return bad;
    if (t && !fits(set, t)) return 'That does not match this transaction.';
    const empty = decides(set).won.filter(x => !x.cat).map(x => ({ id: x.id, set: { cat: set.cat } })), undo = () => db.undo();
    if (r) { await db.save([{ id: r.id, set }], 'Rule saved'); if (empty.length && set.on) toast('Rule saved', `Sort ${empty.length} without a category`, async () => { await db.save(empty, 'Rule applied'); toast(`${empty.length} sorted`, 'Undo', undo); }); else toast('Rule saved', 'Undo', undo); return; }
    const same = H.rules.find(x => sameRule(x, set));
    await db.save([same ? { id: same.id, set: { cat: set.cat, on: true } } : add('rule', { ...set, priority: placeFor(set, H.rules), on: true, note: '' }), ...empty], 'Rule added');
    toast(empty.length ? `Rule added and ${empty.length} sorted` : 'Rule added', 'Undo', undo);
  }, { save: r ? 'Save' : 'Add rule', preview, intro: r ? '' : 'It has to match everything you fill in. New imports will use it, and anything already here without a category that matches is sorted too.',
    remove: r && (() => { db.save([{ id: r.id, set: { del: true } }], 'Rule deleted'); toast('Rule deleted', 'Undo', () => db.undo()); }) });
}
export const ruleFrom = (t, cat) => ruleForm({ t, cat: cat || t.cat });
const editRule = r => ruleForm({ r });
function runReplay(onlyEmpty) {
  const H = db.h, from = today().slice(0, 4) + '-01-01', list = replay(H.rules, H.txns.filter(t => t.date >= from), onlyEmpty);
  if (!list.length) { toast('The rules agree with everything already here.'); return; }
  dialog(`${list.length} would change`, close => h('div', { class: 'stack' }, h('p', { class: 'soft' }, 'This year so far. Splits are left alone.'), rows(list.slice(0, 60).map(x => row(x.txn.desc, money(x.txn.amt), `${shortDate(x.txn.date)}: ${catName(H, x.txn.cat)} becomes ${catName(H, x.cat)}`))), list.length > 60 && h('p', { class: 'soft' }, `And ${list.length - 60} more.`),
    h('div', { class: 'btns' }, btn(`Change ${list.length}`, async () => { await db.save(list.map(x => ({ id: x.txn.id, set: { cat: x.cat } })), 'Rules applied'); close(); toast(`${list.length} changed`, 'Undo', () => db.undo()); }, 'main'), btn('Cancel', close))));
}
export function rules() {
  const H = db.h, stat = ruleReport(H.rules, H.txns), name = id => ruleWords(H, H.rules.find(r => r.id === id) || {}), list = orderRules(H.rules).concat(H.rules.filter(r => r.on === false));
  return h('div', null, crumbs('More', '#/more'), head('Category rules', btn('Add a rule', () => editRule(null), 'main small')),
    panel(['Run them over this year', HELP.rule.run], 'Rules sort new imports by themselves. You can also run them over what is already here, and look before anything changes.', h('div', { class: 'btns' }, btn('Fill empty categories', () => runReplay(true)), btn('Check every category', () => runReplay(false)))),
    panel(`${list.length} rules`, 'In the order they are tried.', list.length ? rows(list.map(r => { const s = stat[r.id], top = Object.entries(s.by).sort((a, b) => b[1] - a[1])[0];
      return openRow([h('b', null, ruleWords(H, r)), ` \u2192 ${catName(H, r.cat)}`], r.on === false ? h('span', { class: 'soft' }, 'Off') : `${s.hits} used`, [s.hits > 0 && `Last ${fullDate(s.last)}, you kept its choice ${Math.round(100 * s.agree / s.hits)}% of the time.`, s.shadowed > 0 && ` "${name(top[0])}" got there first ${s.shadowed} times${s.hits ? '' : ', so this one never decides'}.`, !s.hits && !s.shadowed && r.on !== false && 'Nothing has matched it yet.', r.note && ` ${r.note}`].filter(Boolean).join(''), () => editRule(r)); })) : h('p', { class: 'soft' }, 'No rules yet. Give a transaction a category, then choose Always do this.')));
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
