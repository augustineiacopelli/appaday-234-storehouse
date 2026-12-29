// The menu, and the smaller screens behind it: review, reports, payroll, notes and the financial statement.
import { HELP } from './help.js';
import { ask, btn, crumbs, download, editor, field, go, h, head, linkBtn, money, openRow, panel, row, rows, toast } from './parts.js';
import { barList } from './charts.js';
import { txnRow } from './txn.js';
import { db, bal, today, view } from '../state.js';
import { askLate } from './accounts.js';
import { add } from '../data/db.js';
import { KINDS } from '../data/starter.js';
import { toCents, usd } from '../core/money.js';
import { addDays, addMonths, fullDate, monthEnd, shortDate, yearStart } from '../core/dates.js';
import { review as reviewList } from '../core/review.js';
import { holes } from '../core/holes.js';
import { copies, dropCopy } from '../core/copies.js';
import { isSplit } from '../core/ledger.js';
import { acctName, catName } from '../core/household.js';
import { COLS, ROWS, csv, runReport } from '../core/reports.js';
import { quarterKey } from '../core/recap.js';
import { versionOn } from '../core/budget.js';

const MENU = [['Sort and check', [['#/review', 'Review', 'Things without a category, and things worth a second look'], ['#/rules', 'Category rules', 'How new transactions are sorted'], ['#/flags', 'Spending to watch', 'Limits on things like coffee or online shopping'], ['#/history', 'Recent changes', 'See what was changed, and take it back']]],
  ['Look ahead', [['#/bills', 'Bills and forecast', 'What is coming and how low checking may go'], ['#/subs', 'Subscriptions', 'What renews, what went up, and what charges twice'], ['#/goals', 'Savings goals', ''], ['#/debt', 'Debt payoff', 'When each debt ends, and what extra money does'], ['#/rates', 'Interest rates', 'What each account earns or costs, side by side']]],
  ['Look back', [['#/charts', 'Charts', 'The month, the year and where the money goes, in pictures'], ['#/recap', 'Quarter and year reports', 'How each quarter and year went'], ['#/reports', 'Reports', 'Any categories, accounts or people over any period'], ['#/payroll', 'Payroll', 'Pay, taxes and deductions'], ['#/statement', 'Financial statement', 'What you own and owe, ready to print']]],
  ['Your household', [['#/notes', 'Household notes', 'Background for the AI summary'], ['#/tour', 'Take the tour', ''], ['#/movein', 'Move in from a spreadsheet', 'Bring years of history from Excel or Google Sheets'], ['#/compare', 'Compare with a spreadsheet', 'Check the two agree while you run both'], ['#/settings', 'Settings', 'People, categories, sharing, email, backup']]]];
export const more = () => h('div', null, head('More'), h('div', { class: 'cols' }, MENU.map(([t, list]) => panel(t, '', rows(list.map(([href, name, sub]) => h('li', null, h('a', { class: 'row', href }, h('span', { class: 'l' }, name, sub && h('span', { class: 'soft' }, sub))))))))));

export function review() {
  const list = reviewList(db.h, today()), twice = list.filter(x => x.copyOf), wrong = list.filter(x => x.problem && !x.copyOf), look = list.filter(x => !x.problem);
  const block = (items, reviewed) => { const seen = new Set(); return h('ul', { class: 'rows' }, items.filter(x => !seen.has(x.txn.id + x.why) && seen.add(x.txn.id + x.why)).slice(0, 100).map(x => { const li = txnRow(x.txn); li.append(h('div', { style: 'grid-column:1/-1;display:flex;gap:12px;align-items:center' }, h('span', { class: x.problem ? 'soft bad' : 'soft', style: 'flex:1' }, x.why), reviewed && btn('Looks right', async () => { await db.save([{ id: x.txn.id, set: { ok: true } }], 'Reviewed'); toast('Marked as reviewed', 'Undo', () => db.undo()); }, 'small'))); return li; }), items.length > 100 && h('li', { class: 'row soft' }, `And ${items.length - 100} more after these.`)); };
  const gaps = db.h.accts.filter(a => !a.owed && !a.closed).map(a => ({ a, n: holes(db.h.txns.filter(t => t.acct === a.id)).filter(g => g.to >= yearStart(today())).length })).filter(x => x.n);
  const asks = db.h.accts.filter(a => a.live && !a.closed && (bal().unsure(a.id, today()) || {}).later);
  return h('div', null, crumbs('More', '#/more'), head('Review'), asks.map(a => askLate(a, true)), !list.length && !gaps.length && !asks.length && panel('All clear', 'Every transaction this year has a category, and nothing recent looks odd.', h('div', { class: 'btns' }, go('Import a file', '#/import', 'main'))),
    gaps.length > 0 && panel('Transactions missing', 'The bank\'s running balance shows days this year with something missing, or here twice.', rows(gaps.map(x => h('li', null, h('a', { class: 'row', href: '#/account?id=' + encodeURIComponent(x.a.id) }, h('span', { class: 'l' }, x.a.name), h('span', { class: 'r' }, `${x.n} ${x.n === 1 ? 'gap' : 'gaps'}`)))))),
    twice.length > 0 && panel(`${twice.length} here twice`, 'The bank changed how it words these, so they came in again and are counted twice. Look them over before anything is removed.', h('div', { class: 'btns' }, go('Look at the copies', '#/copies', 'main'))),
    wrong.length > 0 && panel(`${wrong.length} to fix`, 'This year. Until these are sorted, the totals are not quite right.', block(wrong)), look.length > 0 && panel(`${look.length} worth a look`, 'From the last 28 days. They may be fine.', block(look, true)));
}

// ---------- copies ----------
export function copiesPage() {
  const H = db.h, swap = view.swap || (view.swap = new Set()), list = copies(H.txns).map(x => (swap.has(x.drop.id) || swap.has(x.keep.id) ? { keep: x.drop, drop: x.keep } : x)), clear = async some => { await db.save(some.flatMap(x => dropCopy(x.keep, x.drop)), 'Copies removed'); toast(`${some.length} removed`, 'Undo', () => db.undo()); };
  const about = t => [isSplit(t) ? `split in ${t.parts.length}` : t.cat ? catName(H, t.cat) : 'no category', t.note].filter(Boolean).join(', '), flip = x => { if (!swap.delete(x.keep.id) && !swap.delete(x.drop.id)) swap.add(x.drop.id); view.redraw(); };
  return h('div', null, crumbs('Review', '#/review'), head('Here twice'), !list.length ? panel('No copies', 'Nothing here looks like the same transaction twice.')
    : [panel(`${list.length} ${list.length === 1 ? 'copy' : 'copies'} to remove`, 'Each pair has the same day, amount and account, and either one name is the other cut short or the bank\'s running balance after both is the same. They came in at different times. The one with more filled in stays, and takes over a category or note that only the other one has. A removed copy does not come back with the next import.', h('div', { class: 'btns' }, btn(list.length === 1 ? 'Remove the copy' : `Remove ${list.length} copies`, () => clear(list), 'main'))),
      h('section', { class: 'panel' }, rows(list.slice(0, 100).map(x => h('li', { class: 'row' }, h('span', { class: 'l' }, h('b', null, 'Keep: '), x.keep.desc, h('span', { class: 'soft' }, about(x.keep)), h('b', null, 'Remove: '), x.drop.desc, h('span', { class: 'soft' }, about(x.drop)), h('span', { class: 'soft' }, `${fullDate(x.keep.date)}, ${acctName(H, x.keep.acct)}`),
        h('span', { class: 'acts' }, linkBtn('Keep the other one', () => flip(x), { 'aria-label': `Keep ${x.drop.desc} instead` }), linkBtn('These are two', async () => { await db.save([{ id: x.drop.id, set: { apart: true } }], 'Kept both'); toast('Both stay', 'Undo', () => db.undo()); }, { 'aria-label': `${x.keep.desc} and ${x.drop.desc} are two transactions` }))), h('span', { class: 'r' }, money(x.keep.amt))))), list.length > 100 && h('p', { class: 'soft' }, `And ${list.length - 100} more after these.`))]);
}

// ---------- reports ----------
const PERIODS = { month: 'This month', last: 'Last month', year: 'This year', twelve: 'Last 12 months', prior: 'Last year', all: 'Everything', own: 'Choose dates' };
export function reports() {
  const H = db.h, d = today(), o = view.rep || (view.rep = { rows: 'cat', cols: 'total', show: 'spent', period: 'year' }), m = d.slice(0, 7), y = +d.slice(0, 4), lm = addMonths(m, -1), first = H.txns.length ? H.txns[0].date : d;
  const span = { month: [m + '-01', d], last: [lm + '-01', monthEnd(lm + '-01')], year: [yearStart(d), d], twelve: [addMonths(m, -11) + '-01', d], prior: [`${y - 1}-01-01`, `${y - 1}-12-31`], all: [first, d], own: [o.from || yearStart(d), o.to || d] }[o.period];
  const r = runReport(H, { rows: o.rows, cols: o.cols, show: o.show, from: span[0], to: span[1], accts: o.acct ? [o.acct] : [], cats: o.cat ? [o.cat] : [] }), set = k => el => { o[k] = el.value; view.redraw(); };
  const title = `${{ spent: 'Spending', income: 'Income', net: 'Income less spending' }[o.show]} by ${ROWS[o.rows].toLowerCase()}`, when = `${fullDate(span[0])} to ${fullDate(span[1])}`, wide = r.cols.length > 1;
  const picks = [{ k: 'show', label: 'Show', type: 'select', help: HELP.report.show, options: { spent: 'Spending', income: 'Income', net: 'Income less spending' } }, { k: 'rows', label: 'A row for each', type: 'select', help: HELP.report.rows, options: ROWS }, { k: 'cols', label: 'Columns', type: 'select', help: HELP.report.cols, options: COLS }, { k: 'period', label: 'Period', type: 'select', options: PERIODS }, { k: 'acct', label: 'Account', type: 'select', options: [['', 'All accounts'], ...H.accts.map(a => [a.id, a.name])] }, { k: 'cat', label: 'Category', type: 'select', options: [['', 'All categories'], ...H.cats.filter(c => c.kind !== 'transfer').map(c => [c.id, c.name])] }, ...(o.period === 'own' ? [{ k: 'from', label: 'From', type: 'date' }, { k: 'to', label: 'To', type: 'date' }] : [])];
  const keep = () => editor('Save this report', [{ k: 'name', label: 'Name', required: true }], { name: title }, async v => { await db.save([{ id: 'set', set: { reports: [...(H.set.reports || []).filter(x => x.name !== v.name), { name: v.name, ...o }] } }], 'Report saved'); });
  return h('div', null, crumbs('More', '#/more'), head('Reports', btn('Print', () => print(), 'small no-print'), btn('CSV', () => download('storehouse-report.csv', csv([[ROWS[o.rows], ...r.cols, ...(wide ? ['Total'] : [])], ...r.rows.map(x => [x.name, ...x.cells.map(c => c / 100), ...(wide ? [x.total / 100] : [])])]), 'text/csv'), 'small no-print')),
    h('section', { class: 'panel no-print' }, h('h2', null, 'How a quarter or a year went'), h('p', { class: 'soft' }, 'Money in and out, spending against the plan, what changed and net worth, on one page.'), h('div', { class: 'btns' }, go('Quarter report', '#/recap?p=' + quarterKey(d), 'main'), go('Year report', '#/recap?p=' + y))),
    h('section', { class: 'panel no-print' }, h('h2', null, 'Build your own'), (H.set.reports || []).length > 0 && h('div', { class: 'btns', style: 'margin:0 0 12px' }, H.set.reports.map(s => btn(s.name, () => { const { name, ...rest } = s; view.rep = { ...rest }; view.redraw(); }, 'small'))), h('div', { class: 'filters', style: 'margin:0' }, picks.map(p => field(p, p.k === 'from' ? span[0] : p.k === 'to' ? span[1] : o[p.k], set(p.k)).wrap)), h('div', { class: 'btns' }, btn('Save this report', keep, 'small'), (H.set.reports || []).length > 0 && btn('Clear saved', () => ask('Clear saved reports?', 'Only the saved choices go. No data does.', 'Clear', () => db.save([{ id: 'set', set: { reports: [] } }], 'Cleared')), 'small'))),
    h('section', { class: 'panel' }, h('h2', null, title), h('p', { class: 'soft' }, `${when}. Transfers and card payments are left out.`), !r.rows.length ? h('p', { class: 'gap' }, 'Nothing in this period.') : wide
      ? h('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': title }, h('table', null, h('thead', null, h('tr', null, h('th', null, ROWS[o.rows]), r.cols.map(c => h('th', { class: 'n' }, c.replace(/^(\w{3})\w* /, '$1 '))), h('th', { class: 'n' }, 'Total'))), h('tbody', null, r.rows.slice(0, 200).map(x => h('tr', null, h('td', null, x.name), x.cells.map(c => h('td', { class: 'n' }, c ? usd(c, true) : '')), h('td', { class: 'n strong' }, usd(x.total, true)))), h('tr', { class: 'sum' }, h('td', null, 'Total'), r.totals.map(c => h('td', { class: 'n' }, usd(c, true))), h('td', { class: 'n' }, usd(r.total, true))))))
      : [o.show === 'net' ? rows(r.rows.slice(0, 200).map(x => row(x.name, money(x.total)))) : barList(r.rows.slice(0, 60).map(x => ({ name: x.name, v: x.total }))), h('p', { class: 'row total' }, h('span', { class: 'l' }, 'Total'), h('span', { class: 'r' }, usd(r.total)))]));
}

// ---------- payroll ----------
function editPay(p) {
  const H = db.h, last = H.pays.slice().sort((a, b) => (a.date < b.date ? 1 : -1))[0], from = p || last || {};
  editor(p ? 'Edit paycheck' : 'Add a paycheck', [{ k: 'date', label: 'Pay date', type: 'date', required: true }, H.people.length && { k: 'person', label: 'Who', type: 'select', options: [['', 'Not set'], ...H.people.map(x => [x.id, x.name])] }, { k: 'employer', label: 'Employer', required: true }, { k: 'gross', label: 'Gross pay', type: 'money', help: HELP.pay.gross, required: true }, { k: 'net', label: 'Take-home pay', type: 'money', help: HELP.pay.net, required: true }, { k: 'list', label: 'Taxes and deductions, one on each line', type: 'area', help: HELP.pay.list, hint: 'Like: Federal tax 241.00' }].filter(Boolean),
    { ...from, date: p ? p.date : today(), list: Object.entries(from.lines || {}).map(([k, v]) => `${k} ${(v / 100).toFixed(2)}`).join('\n') }, async v => {
      const { list, ...set } = v; set.lines = {};
      for (const l of list.split('\n').filter(x => x.trim())) { const m = /^(.*\S)\s+(\S+)$/.exec(l.trim()), c = m && toCents(m[2]); if (!m || c === null) return `This line needs a name and an amount: ${l}`; set.lines[m[1]] = c; }
      const gap = set.gross - set.net - Object.values(set.lines).reduce((a, b) => a + b, 0);
      await db.save([p ? { id: p.id, set } : add('pay', set)], 'Paycheck saved'); toast(gap ? `Saved. ${usd(Math.abs(gap))} of the difference is not explained by the lines.` : 'Saved');
    }, { remove: p && (() => db.save([{ id: p.id, set: { del: true } }], 'Paycheck deleted')) });
}
export function payroll() {
  const H = db.h, list = H.pays.slice().sort((a, b) => (a.date < b.date ? 1 : -1)), years = [...new Set(list.map(p => p.date.slice(0, 4)))], y = view.payYear && years.includes(view.payYear) ? view.payYear : years[0], who = p => (H.people.find(x => x.id === p.person) || {}).name;
  const mine = list.filter(p => p.date.startsWith(y || 'x')), by = {};
  mine.forEach(p => { const k = [who(p), p.employer].filter(Boolean).join(', '), s = by[k] || (by[k] = { gross: 0, net: 0, lines: {} }); s.gross += p.gross; s.net += p.net; for (const l in p.lines) s.lines[l] = (s.lines[l] || 0) + p.lines[l]; });
  return h('div', null, crumbs('More', '#/more'), head('Payroll', btn('Add a paycheck', () => editPay(null), 'main small')), !list.length && panel('No paychecks yet', 'Optional. Keeps gross pay, taxes and deductions, which bank files do not show. It never changes your spending or income totals.'),
    years.length > 1 && h('section', { class: 'panel' }, field({ k: 'y', label: 'Year', type: 'select', options: years.map(x => [x, x]) }, y, el => { view.payYear = el.value; view.redraw(); }).wrap),
    Object.entries(by).map(([k, s]) => panel(`${k}, ${y}`, '', rows(row('Gross', usd(s.gross)), Object.entries(s.lines).sort((a, b) => b[1] - a[1]).map(([l, c]) => row(l, usd(c), `${(100 * c / (s.gross || 1)).toFixed(1)}% of gross`)), row('Take-home', usd(s.net), `${(100 * s.net / (s.gross || 1)).toFixed(1)}% of gross`, 'total')))),
    mine.length > 0 && panel('Each paycheck', '', rows(mine.map(p => openRow(fullDate(p.date), usd(p.net), `${[who(p), p.employer].filter(Boolean).join(', ')}, gross ${usd(p.gross)}`, () => editPay(p))))));
}

// ---------- notes ----------
const editNote = n => editor(n ? 'Edit note' : 'Add a note', [{ k: 'text', label: 'What should Claude know?', type: 'area', help: HELP.note.text, required: true }, { k: 'from', label: 'From', type: 'date' }, { k: 'to', label: 'Until', type: 'date', hint: 'After this day the note is no longer sent.' }], n || { from: today() }, async v => { await db.save([n ? { id: n.id, set: v } : add('note', v)], 'Note saved'); }, { remove: n && (() => db.save([{ id: n.id, set: { del: true } }], 'Note deleted')) });
export function notes() {
  const d = today(), H = db.h, live = H.notes.filter(n => !n.to || n.to >= d), old = H.notes.filter(n => !live.includes(n)), line = n => openRow(n.text, null, [n.from && `From ${fullDate(n.from)}`, n.to && `until ${fullDate(n.to)}`].filter(Boolean).join(', ') || 'Always', () => editNote(n));
  return h('div', null, crumbs('More', '#/more'), head('Household notes', btn('Add a note', () => editNote(null), 'main small')), panel('What is going on right now', 'A new job, a car repair you planned for, a trip. The AI summary reads these so it does not scold you for things you already know about.', live.length ? rows(live.map(line)) : h('p', null, 'No notes yet.')), old.length > 0 && h('section', { class: 'panel' }, h('details', null, h('summary', null, `Past notes (${old.length})`), rows(old.map(line)))));
}

// ---------- financial statement ----------
// Social Security numbers live only in these two boxes. They have no name, are never read by any code, and go when
// the page changes, locks or closes.
export function statement() {
  const H = db.h, B = bal(), d = today(), date = view.stDate || d, open = H.accts.filter(a => !(a.closed && a.closed <= date) && B.on(a.id, date) !== null), own = open.filter(a => !a.owed), owe = open.filter(a => a.owed), sum = l => l.reduce((s, a) => s + B.on(a.id, date), 0), v = versionOn(H.plans, date);
  const absent = H.accts.filter(a => !(a.closed && a.closed <= date) && B.start(a.id) > date);
  const people = H.people.length ? H.people : [{ name: '' }], section = (title, list, total) => h('section', { class: 'panel' }, h('h2', null, title), rows(list.map(a => row(a.name, usd(B.on(a.id, date)), [KINDS[a.kind], a.owed && a.rate > 0 && `${a.rate}% interest`, a.owed && a.payment && `${usd(a.payment)} a month`].filter(Boolean).join(', '))), row(total, usd(sum(list)), null, 'total')));
  const ssn = h('div', { class: 'pair' }, people.map(p => h('label', { class: 'lab' }, h('span', null, `Social Security number${p.name ? `, ${p.name}` : ''}`), h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'data-ssn': true, 'data-lpignore': 'true', 'data-1p-ignore': true, spellcheck: 'false' }))));
  const clear = () => ssn.querySelectorAll('input').forEach(i => { i.value = ''; });
  window.addEventListener('pagehide', clear, { once: true });
  return h('div', null, crumbs('More', '#/more'), head('Personal financial statement', btn('Print', () => { print(); clear(); }, 'main small no-print')),
    h('section', { class: 'panel stack' }, h('p', null, h('b', null, H.set.household)), h('p', null, people.map(p => p.name).filter(Boolean).join(' and '), `${people[0].name ? ', a' : 'A'}s of ${fullDate(date)}`), h('div', { class: 'no-print' }, field({ k: 'date', label: 'Date of the statement', type: 'date', props: { max: d } }, date, el => { view.stDate = el.value || null; view.redraw(); }).wrap), ssn, h('p', { class: 'soft no-print' }, 'Type these only when you are ready to print. They are never saved, synced or sent, and they clear after printing or when you leave this page.')),
    absent.length > 0 && h('section', { class: 'panel no-print' }, h('p', { class: 'warn' }, `Left out, because Storehouse has no balance for ${absent.length === 1 ? 'it' : 'them'} as early as ${fullDate(date)}: ${absent.map(a => a.name).join(', ')}. Add one on the account's page to include ${absent.length === 1 ? 'it' : 'them'}.`)),
    section('What we own', own, 'Total owned'), section('What we owe', owe, 'Total owed'), h('section', { class: 'panel' }, rows(row('Net worth', usd(sum(own) - sum(owe)), null, 'total'), v && row('Yearly take-home pay', usd(v.income), 'From the budget plan'), row('Monthly debt payments', usd(owe.reduce((s, a) => s + (a.payment || 0), 0))))),
    h('p', { style: 'padding:24px 16px' }, 'Signature ______________________________   Date ______________'));
}
