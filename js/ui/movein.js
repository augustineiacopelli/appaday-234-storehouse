// Move in from a spreadsheet, and compare with it while both are in use. The files are read on this device only.
import { HELP } from './help.js';
import { ask, btn, crumbs, download, field, go, h, head, linkBtn, optionList, panel, pickFile, row, rows, toast } from './parts.js';
import { bal, db, isSample, today, view } from '../state.js';
import { newId } from '../data/db.js';
import { KINDS, kindDefaults } from '../data/starter.js';
import { openWorkbook } from '../core/xlsx.js';
import { JOBS, buildMove, cleanName, compareSheet, findAcct, guessFor, guessTab, headerRow, jobReady, likeAcct, nameKey, readTab } from '../core/movein.js';
import { usd } from '../core/money.js';
import { fullDate, shortDate } from '../core/dates.js';
import { catName } from '../core/household.js';

const stored = () => db.all.filter(r => r.t === 'txn');
const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const COMPARE_ONLY = ['month', 'year'];
const savedMap = () => db.h.set.sheetMap || null;

// ---------- reading files ----------
async function openFile(file) {
  let book;
  try { book = await openWorkbook(await file.arrayBuffer()); }
  catch (e) { toast(/\.(csv|tsv|txt)$/i.test(file.name) ? 'That is a plain table. Use Import for it, or save the whole spreadsheet as Excel.' : 'That file could not be read. In Google Sheets, use File, Download, Microsoft Excel.'); return null; }
  return { name: file.name, book, tabs: {} };
}
const tabRows = async (f, name) => f.tabs[name] || (f.tabs[name] = await f.book.sheet(name));
// The map's entries for tabs this file has. asOf keeps an older file from overwriting newer balances and plans.
async function readFile(f, specs) {
  const out = [];
  for (const s of specs) if (f.book.names.includes(s.tab)) out.push({ ...readTab(await tabRows(f, s.tab), s), as: s.as });
  return out;
}
function loadMap(text) {
  try { const m = JSON.parse(text); if (m && m.storehouseMap === 1 && Array.isArray(m.tabs) && Array.isArray(m.accounts) && m.tabs.every(t => t.tab && JOBS[t.job]) && m.accounts.every(a => a.name && Array.isArray(a.from))) return m; } catch (e) { /* said below */ }
  toast('That is not a Storehouse map file.'); return null;
}

// ---------- move in ----------
const fresh = () => ({ step: 'files', files: [], map: savedMap() ? JSON.parse(JSON.stringify(savedMap())) : { storehouseMap: 1, tabs: [], accounts: [], people: [], transfers: [], paidTo: {}, net: {} }, given: !!savedMap() });
export function movein() {
  const s = view.move || (view.move = fresh());
  return { files, tabs, accounts: names, look }[s.step](s);
}
const step = to => { view.move.step = to; view.redraw(); window.scrollTo(0, 0); };
const crumb = () => crumbs('More', '#/more');

function files(s) {
  return h('div', null, crumb(), head('Move in from a spreadsheet'),
    panel('1. Choose your spreadsheet', 'In Google Sheets, open File, Download, Microsoft Excel. In Excel, save as .xlsx. Storehouse reads the copy on this device and never changes the original.',
      rows(s.files.map(f => h('li', { class: 'row' }, h('span', { class: 'l' }, f.name, h('span', { class: 'soft' }, plural(f.book.names.length, 'tab'))), linkBtn('Remove', () => { s.files = s.files.filter(x => x !== f); view.redraw(); }, { 'aria-label': 'Remove ' + f.name })))),
      h('div', { class: 'btns' }, btn(s.files.length ? 'Add another year' : 'Choose a file', () => pickFile('.xlsx', async file => { const f = await openFile(file); if (f) { s.files.push(f); view.redraw(); } }), s.files.length ? '' : 'main'), s.files.length > 0 && btn('Next', () => prepare(s), 'main'))),
    panel('If you have a map', 'A map remembers what each tab and column holds, so the next file needs no matching. Storehouse makes one as you go.', h('p', { class: 'gap' }, s.given ? `A map is loaded, with ${plural(s.map.tabs.length, 'tab')} and ${plural(s.map.accounts.length, 'account')}.` : 'None loaded.'),
      h('div', { class: 'btns' }, btn('Load a map file', () => pickFile('.json,application/json', async f => { const m = loadMap(await f.text()); if (m) { s.map = m; s.given = true; toast('Map loaded'); view.redraw(); } })), s.given && btn('Start without it', () => { s.map = { ...fresh().map, tabs: [], accounts: [] }; s.given = false; view.redraw(); }))),
    db.h.txns.length > 0 && !isSample() && panel('Already using Storehouse?', 'Only what is missing gets added. Nothing you have entered is changed or doubled.'));
}
async function prepare(s) {
  if (!s.given) {
    for (const f of s.files) for (const tab of f.book.names) {
      if (s.map.tabs.some(t => t.tab === tab)) continue;
      const g = guessTab(await tabRows(f, tab)); if (g) s.map.tabs.push({ tab, ...g });
    }
    // A second list of rules or transactions is usually a report about the first, so only the fullest one starts ticked.
    s.off = {}; const best = {};
    for (const t of s.map.tabs) { const n = (await firstRows(s, t.tab)).length, multi = ['txn', 'hist', 'pay'].includes(t.job); if (multi) { if (n < 40 && s.map.tabs.some(o => o !== t && o.job === t.job)) s.off[t.tab] = true; } else if (!best[t.job] || n > best[t.job].n) { if (best[t.job]) s.off[best[t.job].tab] = true; best[t.job] = { n, tab: t.tab }; } else s.off[t.tab] = true; }
    s.map.tabs = s.map.tabs.filter(t => !s.off[t.tab]);
  }
  step('tabs');
}
const firstRows = async (s, tab) => { const f = s.files.find(x => x.book.names.includes(tab)); return f ? tabRows(f, tab) : []; };

function tabs(s) {
  const all = [...new Set(s.files.flatMap(f => f.book.names))], box = h('div', null);
  const card = tab => {
    const specs = s.map.tabs.filter(t => t.tab === tab), spec = specs[0], rowsNow = (s.files.find(f => f.tabs[tab]) || { tabs: {} }).tabs[tab];
    const pick = h('select', { 'aria-label': `What ${tab} holds`, onchange: async e => {
      const job = e.target.value, data = await firstRows(s, tab); s.map.tabs = s.map.tabs.filter(t => t.tab !== tab);
      if (job) { const g = guessTab(data), header = g && g.job === job ? g.header : headerRow(data); s.map.tabs.push(g && g.job === job ? { tab, ...g } : { tab, job, header, columns: guessFor(job, (data[header] || []).map(String)) }); }
      view.redraw();
    } }, optionList([['', 'Leave it out'], ...Object.entries(JOBS).map(([k, j]) => [k, j.name])], spec ? spec.job : ''));
    const ready = specs.every(jobReady);
    return h('li', null, h('div', { class: 'row' }, h('span', { class: 'l' }, tab, h('span', { class: 'soft' }, !spec ? '' : specs.length > 1 ? `Used ${specs.length} ways by your map` : ready ? 'Columns matched' : 'Needs its columns matched')), pick),
      spec && specs.length === 1 && h('details', { open: !ready || s.open === tab, ontoggle: async e => { if (e.target.open && !rowsNow) { s.open = tab; await firstRows(s, tab); view.redraw(); } } }, h('summary', null, 'Columns'), rowsNow ? matcher(s, spec, rowsNow) : h('p', { class: 'soft' }, 'Reading the tab.')));
  };
  box.append(crumb(), head('Which tabs to bring', btn('Back', () => step('files'), 'small')), panel(['2. What each tab holds', HELP.move.tabs], 'Only the tabs you choose are read. Leave out reports and anything private, such as a statement with Social Security numbers.', rows(all.map(card))),
    h('div', { class: 'btns', style: 'padding:0 16px 24px' }, btn('Next', async () => {
      const bad = s.map.tabs.filter(t => all.includes(t.tab)).find(t => !jobReady(t));
      if (bad) { s.open = bad.tab; toast(`${bad.tab} still needs its columns matched.`); view.redraw(); return; }
      if (!s.map.tabs.some(t => all.includes(t.tab))) { toast('Choose at least one tab.'); return; }
      await gather(s); step('accounts');
    }, 'main')));
  return box;
}
function matcher(s, spec, data) {
  const c = spec.columns, header = data[spec.header] || [], sample = data.slice(spec.header + 1).filter(r => r.some(x => x !== '')).slice(0, 3), date = i => /date|_date/i.test(String(header[i]));
  const show = (v, i) => (typeof v === 'number' && date(i) && v > 20000 && v < 80000 ? new Date((v - 25569) * 864e5).toISOString().slice(0, 10) : String(v == null ? '' : v).slice(0, 40)), wide = Math.min(26, Math.max(header.length, ...sample.map(r => r.length)));
  return h('div', { class: 'stack' }, field({ k: 'hdr', label: 'The headings are on row', type: 'number', help: HELP.move.header, min: 1, max: 60 }, spec.header + 1, el => { const n = Math.round(Number(el.value)); if (n >= 1 && n <= data.length) { spec.header = n - 1; spec.columns = guessFor(spec.job, (data[n - 1] || []).map(String)); clearTimeout(matcher.t); matcher.t = setTimeout(view.redraw, 700); } }).wrap,
    spec.job === 'cats' && field({ k: 'as', label: 'These are', type: 'select', options: { expense: 'Spending', income: 'Income' } }, spec.as || 'expense', el => { spec.as = el.value; }).wrap,
    spec.job === 'txn' && c.acct == null && field({ k: 'one', label: 'Which account are these from?', hint: 'This tab has no account column. Type the account\'s name.' }, spec.account || '', el => { spec.account = el.value.trim(); }).wrap,
    spec.job === 'plan' && spec.startRow == null && h('p', { class: 'error' }, 'Storehouse looks for a row of start dates and a row of incomes above these headings, and did not find them. Leave this tab out and type the plan under Budget instead.'),
    h('div', { class: 'scroll' }, h('table', null, h('thead', null, h('tr', null, Array.from({ length: wide }, (_, i) => h('th', null, String(header[i] == null ? '' : header[i]).slice(0, 30) || `Column ${i + 1}`, h('select', { 'aria-label': `What column ${i + 1} holds`, style: 'min-width:130px;margin-top:4px', onchange: e => { for (const k in c) if (c[k] === i) delete c[k]; if (e.target.value) c[e.target.value] = i; s.open = spec.tab; view.redraw(); } }, optionList([['', 'Skip'], ...Object.entries(JOBS[spec.job].columns).map(([k, n]) => [k, n.replace('*', ' (needed)')])], Object.keys(c).find(k => c[k] === i) || '')))))),
      h('tbody', null, sample.map(r => h('tr', null, Array.from({ length: wide }, (_, i) => h('td', null, show(r[i], i)))))))));
}

// Reads the chosen tabs. Balances, plans, rules and notes come from the newest file; older years add history.
async function gather(s) {
  const each = [];
  for (const f of s.files) each.push(await readFile(f, s.map.tabs.filter(t => !COMPARE_ONLY.includes(t.job))));
  const last = d => d.filter(x => x.job === 'txn').reduce((m, x) => (x.asOf > m ? x.asOf : m), '');
  const newest = each.reduce((a, b) => (last(b) > last(a) ? b : a), each[0]);
  s.data = each.flatMap(d => (d === newest ? d : d.filter(x => ['txn', 'hist', 'pay', 'dated'].includes(x.job)))).sort((a, b) => Number(newest.includes(b)) - Number(newest.includes(a)));
  // Every account name the files use, told apart without their digits and dates.
  const seen = new Map(), put = (name, kind, n = 0) => { const k = nameKey(name); const x = seen.get(k) || { name: cleanName(name) || 'No account name', raw: name, kind, n: 0 }; x.n += n; if (kind === 'txn') x.kind = 'txn'; seen.set(k, x); };
  s.data.forEach(d => { if (d.job === 'txn') { const by = {}; d.rows.forEach(r => { by[r.acct] = (by[r.acct] || 0) + 1; }); for (const n in by) put(n, 'txn', by[n]); } if (d.job === 'list' || d.job === 'dated') [...new Set(d.rows.map(r => r.name))].forEach(n => put(n, 'bal')); });
  s.names = [...seen.values()]; s.employers = [...new Set(s.data.filter(d => d.job === 'pay' && !d.rows.some(r => r.person)).flatMap(d => d.rows.map(r => r.employer)))].filter(Boolean);
  if (!s.given) s.names.forEach(x => { if (findAcct(s.map, x.raw)) return; const same = db.h.accts.find(a => nameKey(a.name) === nameKey(x.raw)), kind = guessKind(x.name, x.kind); s.map.accounts.push({ from: [x.name === 'No account name' ? '' : x.name], name: same ? same.name : x.name, kind: same ? same.kind : kind || 'other', ...kindDefaults(kind || 'other'), ...(kind ? {} : { drop: true }) }); });
}
const GUESS = [[/total|net worth|assets?$|liabilit|quick cash|^date$/i, null], [/no account name/i, null], [/\b(cc|credit card|card|visa|mastercard|amex|discover)\b/i, 'card'], [/mortgage|loan|heloc/i, 'loan'], [/401|403|ira\b|retire|pension|tsp/i, 'retirement'], [/\bhsa\b|health/i, 'health'], [/check/i, 'checking'], [/home|house|zillow|property/i, 'property'], [/\bkbb\b|car value|vehicle|truck|van\b/i, 'vehicle'], [/529|college|broker|securit|invest|crypto|stock/i, 'investment'], [/saving|fund|cash|account|acct|bank/i, 'savings']];
const guessKind = (name, from) => { const g = GUESS.find(([re]) => re.test(name)); return !g ? (from === 'txn' ? 'checking' : 'other') : from === 'txn' && ['savings', 'investment'].includes(g[1]) ? 'checking' : g[1]; };

function names(s) {
  const target = new Map(); s.map.accounts.forEach(a => { if (!a.drop) target.set(a.name, a); });
  const H = db.h, open = H.accts.filter(o => !o.closed), same = (p, q) => p.trim().toLowerCase() === q.trim().toLowerCase(), free = open.filter(o => !target.has(o.name));
  // Rows go into an account that is already here. Its own type and settings stay as they are.
  const join = (a, to) => {
    const twin = s.map.accounts.find(o => o !== a && !o.drop && same(o.name, to.name));
    if (twin) { twin.from.push(...a.from); s.map.accounts = s.map.accounts.filter(o => o !== a); }
    else { delete a.drop; a.name = to.name; a.kind = to.kind; }
  };
  const line = x => {
    const a = findAcct(s.map, x.raw) || (() => { const n = { from: [x.name === 'No account name' ? '' : x.name], name: x.name, kind: 'other', ...kindDefaults('other'), drop: true }; s.map.accounts.push(n); return n; })();
    const others = [...target.values()].filter(o => o !== a);
    const here = H.accts.find(o => same(o.name, a.name)), like = !a.drop && !here && likeAcct(a, free), value = a.drop ? '' : here ? 'here|' + here.id : 'kind|' + a.kind;
    const pick = h('select', { 'aria-label': `What ${x.name} is`, onchange: e => {
      const [how, v] = e.target.value.split('|');
      if (!how) a.drop = true;
      else if (how === 'here') join(a, H.acct[v]);
      else if (how === 'kind') {
        delete a.drop; if (here) a.name = x.name; Object.assign(a, { kind: v }, kindDefaults(v));
        if (H.accts.some(o => same(o.name, a.name))) toast('An account here already has that name. Rename it under Accounts to keep the two apart.');
      }
      else { const to = s.map.accounts.find(o => o.name === v && o !== a); to.from.push(...a.from); s.map.accounts = s.map.accounts.filter(o => o !== a); }
      view.redraw();
    } }, optionList([['', 'Leave it out'], ...(open.length ? [{ group: 'Already in Storehouse', items: open.map(o => ['here|' + o.id, o.name]) }] : []), { group: open.length ? 'Add it as a new account' : 'A separate account', items: Object.entries(KINDS).map(([k, n]) => ['kind|' + k, n]) }, ...(others.length && a.from.length === 1 ? [{ group: 'The same account as', items: others.filter(o => !H.accts.some(y => same(y.name, o.name))).map(o => ['same|' + o.name, o.name]) }] : [])], value));
    return h('li', { class: 'row' }, h('span', { class: 'l' }, x.name, h('span', { class: 'soft' }, [x.n ? plural(x.n, 'transaction') : 'balance only', here ? `goes into ${here.name}, already here` : !a.drop && a.name !== x.name && `becomes ${a.name}`].filter(Boolean).join(', ')), like && h('span', { class: 'warn' }, `Looks like ${like.name}, already here. `, linkBtn('It is the same one', () => { join(a, like); view.redraw(); }, { 'aria-label': `${x.name} is the same account as ${like.name}` }))), pick);
  };
  const used = s.names.filter(x => x.n), typed = s.names.filter(x => !x.n);
  return h('div', null, crumb(), head('Match the accounts', btn('Back', () => step('tabs'), 'small')),
    panel(['3. What each account is', HELP.move.accounts], 'A spreadsheet often calls one account two names, one on the balance list and one on transactions. Pick "the same account as" to join them. Account numbers, vehicle numbers, rates and dates are already trimmed from the names.', used.length > 0 && h('h3', { class: 'gap' }, 'On transactions'), rows(used.map(line)), typed.length > 0 && h('h3', { class: 'gap' }, 'On the balance list'), rows(typed.map(line))),
    s.employers.length > 0 && panel('Who gets each paycheck?', 'Type a first name, or leave it empty.', s.employers.map((e, i) => field({ k: 'emp' + i, label: e }, (s.map.paidTo || {})[e] || '', el => { s.map.paidTo = { ...s.map.paidTo, [e]: el.value.trim() }; }).wrap)),
    h('div', { class: 'btns', style: 'padding:0 16px 24px' }, btn('Next', () => { s.plan = buildMove(db.h, s.data, s.map, { newId, today: today(), stored: stored() }); step('look'); }, 'main')));
}

const WORD = { txn: ['transaction'], acct: ['account'], cat: ['category', 'categories'], group: ['group'], plan: ['plan version'], bal: ['balance'], hist: ['month of net worth history', 'months of net worth history'], pay: ['paycheck'], rule: ['rule'], flag: ['spending limit'], note: ['note'], person: ['person', 'people'] };
function look(s) {
  const { counts, notes, changes } = s.plan, dates = changes.filter(c => c.set.t === 'txn').map(c => c.set.date).sort(), none = !changes.length;
  const save = async () => {
    const keep = { ...s.map, tabs: s.map.tabs }; await db.save([...changes, { id: 'set', set: { sheetMap: keep, setup: { ...db.h.set.setup, movein: 'done' } } }], 'Move in');
    view.move = null; toast('Moved in', 'Undo', () => db.undo()); location.hash = '#/home';
  };
  return h('div', null, crumb(), head('Look before it moves', btn('Back', () => step('accounts'), 'small')),
    panel('4. What will be added', none ? 'Everything in these files is already here.' : dates.length ? `Transactions run from ${fullDate(dates[0])} to ${fullDate(dates[dates.length - 1])}.` : '', rows(Object.keys(WORD).filter(k => counts[k]).map(k => row(plural(counts[k], ...WORD[k]), null)))),
    notes.length > 0 && panel('Worth knowing', '', rows(notes.slice(0, 40).map(n => row(n))), notes.length > 40 && h('p', { class: 'soft' }, `And ${notes.length - 40} more like these.`)),
    h('div', { class: 'btns', style: 'padding:0 16px 24px' }, btn(none ? 'Nothing to add' : 'Move it in', save, 'main', { disabled: none }), btn('Save the map file', () => download('storehouse-map.json', JSON.stringify(s.map, null, 1), 'application/json'))));
}

// ---------- compare ----------
export function compare() {
  const s = view.cmp, map = savedMap() || (view.move && view.move.map.tabs.length ? view.move.map : null);
  const top = [crumb(), head('Compare with a spreadsheet')];
  const choose = async file => {
    const f = await openFile(file); if (!f) return;
    const use = savedMap() || map, data = await readFile(f, use.tabs);
    if (!data.length) { toast('None of the tabs in your map are in that file.'); return; }
    view.cmp = { name: file.name, data, map: use }; view.redraw();
  };
  if (!map) return h('div', null, top, panel('Move in first', 'Moving in teaches Storehouse what your tabs and columns hold. After that, one tap compares a fresh copy.', h('div', { class: 'btns' }, go('Move in', '#/movein', 'main'), btn('Load a map file', () => pickFile('.json,application/json', async f => { const m = loadMap(await f.text()); if (m) { await db.save([{ id: 'set', set: { sheetMap: m } }], 'Map loaded'); toast('Map loaded'); } })))));
  if (!s) return h('div', null, top, panel('While you run both', 'Download a fresh copy of the spreadsheet as Excel and choose it here. Storehouse lines up every transaction, category, balance and net worth figure as of the spreadsheet\'s own date. Nothing changes unless you say so.', h('div', { class: 'btns' }, btn('Choose a file', () => pickFile('.xlsx', choose), 'main'))));
  const r = compareSheet(db.h, bal(), s.data.map(d => ({ ...d, rows: d.rows.map(x => ({ ...x })) })), s.map, stored()), odd = r.lines.filter(l => !l.expected), fine = r.lines.filter(l => l.expected);
  const catch_ = () => {
    const m = buildMove(db.h, s.data.filter(d => d.job === 'txn').map(d => ({ ...d, rows: d.rows.filter(x => !r.first || x.date >= r.first) })), s.map, { newId, today: today(), stored: stored() }), n = m.counts.txn || 0;
    if (!n) { toast('Nothing to catch up.'); return; }
    ask('Catch up from the spreadsheet?', `${plural(n, 'transaction')} that Storehouse lacks will be added. Nothing already here changes.`, `Add ${n}`, async () => { await db.save(m.changes, 'Catch up'); toast(`${n} added`, 'Undo', () => db.undo()); });
  };
  const adopt = () => ask('Use the spreadsheet\'s categories?', `${plural(r.moved.length, 'transaction')} will take the category or split the spreadsheet has.`, 'Change them', async () => {
    const m = buildMove({ ...db.h, txns: [] }, [{ job: 'txn', tab: '', rows: r.moved.map(x => ({ ...x.row, acct: (s.map.accounts.find(a => a.name === db.h.acct[x.txn.acct].name) || { from: [''] }).from[0] })) }], s.map, { newId, today: today(), stored: [] }), made = m.changes.filter(c => c.set.t === 'txn');
    // buildMove returns the rows oldest first, so they are paired back up in that order.
    const inOrder = r.moved.slice().sort((a, b) => (a.row.date < b.row.date ? -1 : a.row.date > b.row.date ? 1 : 0));
    await db.save([...m.changes.filter(c => c.set.t && c.set.t === 'cat'), ...inOrder.map((x, i) => ({ id: x.txn.id, set: { cat: made[i].set.cat, parts: made[i].set.parts || null } }))], 'Categories matched'); toast('Categories matched', 'Undo', () => db.undo());
  });
  const line = l => h('li', { class: 'row' }, h('span', { class: 'l' }, l.name, h('span', { class: 'soft' }, `${l.area}. Spreadsheet ${usd(l.sheet)}, Storehouse ${usd(l.ours)}.`), l.why && h('span', { class: 'soft' }, l.why)), h('span', { class: 'r' }, (l.diff > 0 ? '+' : '') + usd(l.diff)));
  const say = r.asOf ? `As of ${fullDate(r.asOf)}, reading ${r.year} from ${s.name}.` : s.name, some = (list, f) => [rows(list.slice(0, 60).map(f)), list.length > 60 && h('p', { class: 'soft' }, `And ${list.length - 60} more.`)];
  return h('div', null, top, h('section', { class: 'panel' }, h('h2', null, odd.length ? plural(odd.length, 'figure needs', 'figures need') + ' a look' : r.lines.length ? 'The two agree, apart from what is explained' : 'The two agree'), h('p', { class: 'soft' }, say), h('div', { class: 'figs' }, [[r.same, 'figures the same'], [fine.length, 'differ, with a reason'], [odd.length, 'not explained'], [r.matched, 'transactions matched']].map(([n, w]) => h('div', { class: 'fig' }, h('b', null, n.toLocaleString('en-US')), h('span', { class: 'soft' }, w)))), h('div', { class: 'btns' }, btn('Choose another file', () => pickFile('.xlsx', choose)))),
    odd.length > 0 && panel('Not explained', 'The spreadsheet and Storehouse have the same transactions here but different figures.', some(odd, line)),
    r.missing.length > 0 && panel(`Only in the spreadsheet (${r.missing.length})`, 'Storehouse does not have these yet.', h('div', { class: 'btns' }, btn('Catch up from the spreadsheet', catch_, 'main')), some(r.missing, t => row(t.desc, usd(t.amt), `${shortDate(t.date)}, ${t.cat || (t.parts ? 'split' : 'no category')}`))),
    r.moved.length > 0 && panel(`Different category (${r.moved.length})`, 'The same transaction, sorted differently.', h('div', { class: 'btns' }, btn('Use the spreadsheet\'s categories', adopt)), some(r.moved, x => row(x.txn.desc, usd(x.txn.amt), `${shortDate(x.txn.date)}. Spreadsheet: ${x.row.parts ? 'split' : x.row.cat || 'none'}. Storehouse: ${x.txn.parts && x.txn.parts.length ? 'split' : catName(db.h, x.txn.cat)}.`))),
    r.extra.length > 0 && panel(`Only in Storehouse (${r.extra.length})`, 'The spreadsheet does not have these. That is normal if you imported a bank file here first.', some(r.extra, t => row(t.desc, usd(t.amt), `${shortDate(t.date)}, ${catName(db.h, t.cat)}`))),
    r.removed.length > 0 && panel(`Removed here (${r.removed.length})`, 'You deleted these in Storehouse, and the spreadsheet still has them.', some(r.removed, t => row(t.desc, usd(t.amt), shortDate(t.date)))),
    fine.length > 0 && panel('Different, with a reason', '', some(fine, line)),
    r.unknown.length > 0 && panel('Lines Storehouse has no category for', '', h('p', null, r.unknown.join(', '))));
}
