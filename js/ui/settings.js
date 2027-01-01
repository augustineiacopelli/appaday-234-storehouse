import { HELP } from './help.js';
import { REACH } from './import.js';
import { ask, btn, crumbs, dialog, download, editor, field, h, head, linkBtn, openRow, panel, pickFile, row, rows, seg, toast, go } from './parts.js';
import { db, sync, today, isSample, view } from '../state.js';
import { add, newId } from '../data/db.js';
import { copyOf, readCopy } from '../data/worker.js';
import { writeWorkbook } from '../core/xlsx.js';
import { csv } from '../core/reports.js';
import { isPlaceholder, isSplit, partsOf } from '../core/ledger.js';
import { acctName, catName } from '../core/household.js';
import { goodEmail } from '../data/sync.js';
import { THEMES, look, setLook } from './theme.js';
import { firestorePage } from './sharing.js';

// Every change shows at once, so there is nothing to save.
function lookPanel() {
  const v = look(), own = v.accent && !THEMES.some(t => t[1] === v.accent), set = more => { setLook(more); view.redraw(); };
  const dot = c => h('i', { class: 'dot', style: `background:${c}`, 'aria-hidden': 'true' });
  const pick = h('input', { type: 'color', 'aria-label': 'Your own color', value: v.accent || '#289664', oninput: () => setLook({ accent: pick.value }), onchange: () => set({ accent: pick.value }) });
  return h('section', { class: 'panel stack', id: 'look' }, h('h2', null, 'Colors'), h('p', { class: 'soft prose' }, 'For this device only. Words stay readable in any color, and red always means over plan or a problem.'),
    seg('Light or dark', { auto: 'Match device', light: 'Light', dark: 'Dark' }, v.mode, mode => set({ mode })),
    h('div', { class: 'swatches', role: 'group', 'aria-label': 'Theme' }, THEMES.map(([name, accent]) => h('button', { type: 'button', class: 'swatch', 'aria-pressed': String(v.accent === accent), onclick: () => set({ accent }) }, dot(accent || '#17593b'), name)), h('label', { class: 'swatch own' + (own ? ' on' : '') }, pick, 'Your own')),
    v.accent || v.mode !== 'auto' ? h('div', null, linkBtn('Back to the first look', () => set({ accent: '', mode: 'auto' }))) : null);
}
const zones = () => { const cur = db.h.set.timezone, all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [cur]; return (all.includes(cur) ? all : [cur, ...all]).map(z => [z, z.replace(/_/g, ' ')]); };
const save = (k, v) => db.save([{ id: 'set', set: { [k]: v } }], 'Setting changed');

export function settings() {
  const S = db.h.set, keys = h('div'), live = (k, spec) => field({ k, ...spec }, S[k], el => { const r = f(k).read(); if (!r.error) save(k, r.value); }), made = {}, f = k => made[k];
  const fields = [['household', { label: 'Household name', required: true }], ['timezone', { label: 'Time zone', type: 'select', options: zones(), hint: 'Decides when a new day, month and year begin.' }], ['tolerance', { label: 'A plan balances within', type: 'money', help: HELP.set.tolerance }], ['bigCredit', { label: 'Ask about credits and transfers of at least', type: 'money', help: HELP.set.big }], ['importDays', { label: 'How far back imports go', type: 'select', options: REACH, help: HELP.imp.days }], ['daily', { label: 'Open the daily update once a day', type: 'check', hint: 'It lists the accounts to update until you finish it for the day.' }], ['closures', { label: 'Rest accounts while banks and markets are closed', type: 'check', hint: 'After weekends and US holidays, the daily update asks only for accounts that could have changed.' }], ['lockMinutes', { label: 'Lock after this many minutes out of sight', type: 'number', help: HELP.set.lock, min: 1, max: 240, required: true }]].map(([k, spec]) => { made[k] = field({ k, ...spec }, S[k]); made[k].el.addEventListener('change', () => { const r = made[k].read(); if (r.error) toast(r.error); else { save(k, k === 'importDays' ? Number(r.value) : r.value); toast('Saved'); } }); return made[k].wrap; });
  if (window.AppKeys) window.AppKeys.mountSettings(keys); else keys.append(h('p', { class: 'soft' }, 'The key manager could not load. Check your connection.'));
  const link = (href, name, sub) => h('li', null, h('a', { class: 'row', href }, h('span', { class: 'l' }, name, h('span', { class: 'soft' }, sub))));
  return h('div', null, head('Settings'),
    panel('Set up', '', rows(link('#/people', 'People', db.h.people.map(p => p.name).join(', ') || 'Nobody added yet'), link('#/categories', 'Categories', `${db.h.cats.length} in ${db.h.groups.length} groups`), link('#/sharing', 'Sharing', sync.text), link('#/email', 'Morning email', S.worker && S.worker.url ? 'Connected' : 'Not set up'), link('#/backup', 'Backup and export', 'Save everything to a file, or bring it back'), link('#/setup', 'Setup steps', 'See what is done and what is left'))),
    lookPanel(),
    h('section', { class: 'panel stack' }, h('h2', null, 'Your household'), fields),
    h('section', { class: 'panel' }, h('h2', null, 'Claude key'), h('p', { class: 'soft prose' }, 'Only the AI summary uses it. The key stays in this browser\'s key ring, shared by AppADay apps, and is not part of your household\'s data.'), keys, db.secret('sendPics') && h('p', null, 'Pictures dropped on the daily update are sent to Claude without asking. ', linkBtn('Ask me each time', () => { db.setSecret('sendPics', null); toast('It will ask first'); view.redraw(); }))),
    !isSample() && panel('This device', 'Locking closes the household until the passphrase is typed again.', h('div', { class: 'btns' }, btn('Lock now', () => location.reload()), btn('Delete everything here', wipe, 'danger'))));
}
function wipe() {
  const shared = db.secret('share') && db.secret('share').ready;
  editor('Delete everything on this device?', [{ k: 'word', label: 'Type DELETE to go ahead', required: true, props: { autocapitalize: 'characters' } }], {}, async v => {
    if (v.word.trim().toUpperCase() !== 'DELETE') return 'Type the word DELETE.';
    const project = shared && db.secret('share').config.projectId;
    sync.stop(); await db.erase(); location.hash = '';
    dialog('Gone from this device', h('div', { class: 'stack' }, h('p', null, 'Storehouse has nothing left here.'), project && h('p', null, 'The shared copy is still in your Firebase project. Its owner can delete it there: open Firestore, find households, and delete the collection.'), project && h('a', { class: 'btn', href: firestorePage(project), target: '_blank', rel: 'noopener' }, 'Open Firebase'), h('p', null, 'If you set up the morning email, its copies are in the Storehouse backups folder of your Google Drive.')), { onclose: () => location.reload() });
  }, { save: 'Delete', intro: shared ? 'This removes the household from this device only. Other people keep theirs, and so does the shared copy.' : 'There is no other copy unless you saved a backup file.' });
}

// ---------- people ----------
export function people() {
  const H = db.h, edit = p => editor(p ? 'Edit person' : 'Add a person', [{ k: 'name', label: 'Name', required: true }, { k: 'email', label: 'Google account address', type: 'email', help: HELP.set.email, hint: 'Needed only for sharing or the morning email.' }], p || {}, async v => { v.email = v.email.toLowerCase(); if (v.email && !goodEmail(v.email)) return 'That address does not look right.'; await db.save([p ? { id: p.id, set: v } : add('person', v)], 'Person saved'); }, { remove: p && (() => ask(`Remove ${p.name}?`, 'Their accounts and flags become shared. If sharing is on, update the approved list too.', 'Remove', () => db.save([{ id: p.id, set: { del: true } }], 'Person removed'), true)) });
  return h('div', null, crumbs('Settings', '#/settings'), head('People', btn('Add a person', () => edit(null), 'main small')), panel('Who is in the household', 'Accounts, paychecks and spending limits can belong to a person.', rows(H.people.map(p => openRow(p.name, null, p.email || 'No address', () => edit(p))))));
}

// ---------- categories ----------
export function categories() {
  const H = db.h, used = {};
  H.txns.forEach(t => partsOf(t).forEach(p => { used[p.cat] = (used[p.cat] || 0) + 1; }));
  const editGroup = g => editor(g ? 'Edit group' : 'Add a group', [{ k: 'name', label: 'Name', required: true }, { k: 'order', label: 'Order', type: 'number', hint: 'Lower numbers come first.' }], g || { order: H.groups.length }, async v => { await db.save([g ? { id: g.id, set: v } : add('group', v)], 'Group saved'); }, { remove: g && !H.cats.some(c => c.group === g.id) && (() => db.save([{ id: g.id, set: { del: true } }], 'Group deleted')) });
  const edit = c => editor(c ? 'Edit category' : 'Add a category', [{ k: 'name', label: 'Name', required: true }, { k: 'kind', label: 'What it is', type: 'select', options: { expense: 'Spending', income: 'Income', transfer: 'Moving money between our own accounts' }, help: HELP.cat.kind }, { k: 'group', label: 'Group', type: 'select', options: [['', 'No group'], ...H.groups.map(g => [g.id, g.name])], help: HELP.cat.group, show: v => v.kind === 'expense' }, { k: 'type', label: 'How it is planned', type: 'select', options: { committed: 'Committed: a set amount each month', discretionary: 'Flexible: a share of income' }, help: HELP.cat.type, show: v => v.kind === 'expense' }, { k: 'roll', label: 'Carry what is left into next month', type: 'check', help: HELP.cat.roll, hint: 'Within the calendar year. Overspending carries too.', show: v => v.kind === 'expense' }, { k: 'order', label: 'Order', type: 'number', help: HELP.cat.order }], c || { kind: 'expense', type: 'discretionary', group: H.groups[0] && H.groups[0].id }, async v => {
    if (H.cats.some(x => x !== c && x.name.toLowerCase() === v.name.toLowerCase())) return 'Another category has that name.';
    const set = { ...v };
    // A plan line means dollars for one type and a share of income for the other, so changing type starts it over.
    const plans = c && v.type && v.type !== c.type ? H.plans.filter(p => p.lines[c.id]).map(p => ({ id: p.id, set: { lines: { ...p.lines, [c.id]: 0 } } })) : [];
    await db.save([c ? { id: c.id, set } : add('cat', set), ...plans], 'Category saved'); if (plans.length) toast('Saved. Give it a new amount in the plan.');
  }, { intro: c && used[c.id] ? 'Retire it to hide it from the lists and keep its history. Merge it to move everything into another category.' : '', extra: c && (close => [btn(c.closed ? 'Use it again' : 'Retire it', () => { close(); db.save([{ id: c.id, set: { closed: c.closed ? null : today() } }], c.closed ? 'In use again' : 'Retired'); }), used[c.id] > 0 && btn('Merge into another', () => { close(); merge(c); })]), remove: c && !used[c.id] && (() => { db.save([{ id: c.id, set: { del: true } }], 'Category deleted'); toast('Category deleted', 'Undo', () => db.undo()); }) });
  const merge = c => editor(`Merge ${c.name}`, [{ k: 'to', label: 'Move everything into', type: 'select', required: true, options: [['', 'Choose one'], ...H.cats.filter(x => x !== c && x.kind === c.kind).map(x => [x.id, x.name])] }], {}, async v => {
    const swap = id => (id === c.id ? v.to : id), ch = H.txns.filter(t => t.cat === c.id || isSplit(t) && t.parts.some(p => p.cat === c.id)).map(t => ({ id: t.id, set: { cat: swap(t.cat), ...(isSplit(t) ? { parts: t.parts.map(p => ({ ...p, cat: swap(p.cat) })) } : {}) } }));
    await db.save([...ch, ...[...H.rules, ...H.bills].filter(r => r.cat === c.id).map(r => ({ id: r.id, set: { cat: v.to } })), { id: c.id, set: { del: true } }], 'Merged'); toast(`${ch.length} transactions moved`, 'Undo', () => db.undo());
  }, { save: 'Merge', intro: 'Its transactions, rules and bills move, and the category goes away. Check the plan amount afterward.' });
  const list = items => rows(items.map(c => openRow(c.name, h('span', { class: 'soft' }, used[c.id] ? `${used[c.id].toLocaleString('en-US')} used` : ''), [c.kind === 'expense' && (c.type === 'committed' ? 'Committed' : 'Flexible'), c.roll && 'carries over', c.closed && 'retired', isPlaceholder(c.name) && used[c.id] && 'Review asks for a real category for these'].filter(Boolean).join(', '), () => edit(c))));
  return h('div', null, crumbs('Settings', '#/settings'), head('Categories', btn('Add a category', () => edit(null), 'main small'), btn('Add a group', () => editGroup(null), 'small')), h('div', { class: 'cols' },
    H.groups.map(g => h('section', { class: 'panel' }, h('div', { class: 'title' }, h('h2', null, g.name), linkBtn('Edit', () => editGroup(g), { 'aria-label': `Edit the group ${g.name}` })), H.cats.some(c => c.kind === 'expense' && c.group === g.id) ? list(H.cats.filter(c => c.kind === 'expense' && c.group === g.id)) : h('p', { class: 'soft' }, 'Nothing is in this group. Edit it to delete it, or move a category here.'))),
    H.cats.some(c => c.kind === 'expense' && !H.groups.some(g => g.id === c.group)) && panel('No group', '', list(H.cats.filter(c => c.kind === 'expense' && !H.groups.some(g => g.id === c.group)))), panel('Income', '', list(H.cats.filter(c => c.kind === 'income'))), panel('Not spending', 'Moves between your own accounts and card payments. Left out of spending and income.', list(H.cats.filter(c => c.kind === 'transfer')))));
}

// ---------- backup and export ----------
const stamp = () => today();
export function saveBackup() { download(`storehouse-backup-${stamp()}.json`, JSON.stringify(copyOf(db)), 'application/json'); if (!isSample()) db.setSecret('backedUp', today()); }
export function table(H) {
  const m = c => c / 100, txns = H.txns.flatMap(t => partsOf(t).map((p, i, a) => [t.date, t.desc, m(p.amt), catName(H, p.cat), acctName(H, t.acct), [t.note, p.note].filter(Boolean).join('; '), t.check || '', a.length > 1 ? `${i + 1} of ${a.length}` : '']));
  return [{ name: 'Transactions', rows: [['Date', 'Description', 'Amount', 'Category', 'Account', 'Note', 'Check', 'Split part'], ...txns] }, { name: 'Balances', rows: [['Date', 'Account', 'Balance', 'Owed'], ...H.bals.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map(b => [b.date, acctName(H, b.acct), m(b.cents), H.acct[b.acct] && H.acct[b.acct].owed ? 'yes' : ''])] },
    { name: 'Budget plan', rows: [['Starts', 'Category', 'Type', 'Monthly amount', 'Percent of income'], ...H.plans.flatMap(v => [[v.start, 'Yearly take-home pay', '', m(v.income) / 12, ''], ...H.cats.filter(c => v.lines[c.id]).map(c => (c.type === 'committed' ? [v.start, c.name, 'Committed', m(v.lines[c.id]), ''] : [v.start, c.name, 'Flexible', m(Math.round(v.lines[c.id] * v.income / 12)), +(v.lines[c.id] * 100).toFixed(4)]))])] },
    { name: 'Rules', rows: [['Order', 'Match', 'Pattern', 'But not', 'At least', 'At most', 'Money', 'Account', 'Category', 'On'], ...H.rules.map(r => [r.priority || 0, r.match, r.pattern || '', r.not || '', r.lo == null ? '' : m(r.lo), r.hi == null ? '' : m(r.hi), r.way || '', r.acct ? acctName(H, r.acct) : '', catName(H, r.cat), r.on === false ? 'no' : 'yes'])] }, { name: 'Bills', rows: [['Name', 'Amount', 'Every', 'From', 'Until'], ...H.bills.map(b => [b.name, m(b.amt), b.every, b.next, b.until || ''])] }, { name: 'Payroll', rows: [['Date', 'Person', 'Employer', 'Gross', 'Net', 'Deductions'], ...H.pays.map(p => [p.date, (H.people.find(x => x.id === p.person) || {}).name || '', p.employer, m(p.gross), m(p.net), Object.entries(p.lines || {}).map(([k, v]) => `${k} ${m(v)}`).join('; ')])] },
    { name: 'Net worth history', rows: [['Date', 'Net worth'], ...H.hists.flatMap(r => Object.keys(r.days).sort().map(d => [`${r.month}-${d}`, m(r.days[d][0])])).sort((a, b) => (a[0] < b[0] ? -1 : 1))] }];
}
export function backup() {
  const last = db.secret('backedUp');
  return h('div', null, crumbs('Settings', '#/settings'), head('Backup and export'),
    panel('Backup file', `Everything, in one file you can restore here or on another device. It is not locked, so keep it somewhere private.${last ? ` Last saved ${last}.` : ''}`, h('div', { class: 'btns' }, btn('Save a backup', saveBackup, 'main'), !isSample() && btn('Restore a backup', () => pickFile('.json,application/json', restoreOver)))),
    panel('Use it somewhere else', 'Open formats, so you can always leave. Excel has every table; CSV has the transactions.', h('div', { class: 'btns' }, btn('Excel', () => download(`storehouse-${stamp()}.xlsx`, writeWorkbook(table(db.h)))), btn('CSV', () => download(`storehouse-transactions-${stamp()}.csv`, csv(table(db.h)[0].rows), 'text/csv')))));
}
export async function restoreOver(file) {
  let c; try { c = readCopy(await file.text()); } catch (e) { toast(e.message); return; }
  const n = c.records.filter(r => r.t === 'txn' && !r.del).length, shared = db.secret('share') && db.secret('share').ready;
  ask('Restore this backup?', `It has ${n.toLocaleString('en-US')} transactions and was last changed ${c.at ? c.at.slice(0, 10) : 'at an unknown time'}. Everything here now is replaced${shared ? ', for everyone who shares this household' : ''}. Save a backup of today first if you are not sure.`, 'Restore', () => restore(c, shared), true);
}
export async function restore(c, shared) {
  const keep = db.h.set.worker, list = c.records.map(r => (r.t === 'set' && keep ? { ...r, worker: keep } : r)), have = new Set(list.map(r => r.id));
  if (!shared) { await db.replaceAll(list); toast('Backup restored'); return; }
  // With sharing on, this has to travel as changes: records the backup never had are marked removed.
  await db.save([...list.map(({ id, at, by, ...set }) => ({ id, set })), ...db.all.filter(r => !have.has(r.id) && !r.del).map(r => ({ id: r.id, set: { del: true } }))]); toast('Backup restored, and syncing to the others');
}
