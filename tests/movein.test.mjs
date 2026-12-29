// Moving in from a spreadsheet and comparing with it. Every name and figure here is invented.
import { t, done, eq, ok } from './lib.mjs';
import { openWorkbook, writeWorkbook } from '../js/core/xlsx.js';
import { buildMove, cleanName, compareSheet, findAcct, foldSplits, guessTab, headerRow, likeAcct, nameKey, pairUp, rateIn, readTab, reportDate } from '../js/core/movein.js';
import { household } from '../js/core/household.js';
import { balances } from '../js/core/balances.js';
import { starter } from '../js/data/starter.js';

const serial = d => Date.parse(d) / 864e5 + 25569;
const HEAD = ['Date', 'Check', 'Description', 'Debit', 'Credit', 'Balance', 'Category', 'Account', 'Notes'];
const TX = [['Transactions this year'], HEAD,
  [serial('2026-12-20'), '', 'GREEN VALLEY 12', 80, '', '', 'Groceries', 'Plains Bank', ''],
  [serial('2026-12-18'), '', 'BIG STORE', 100, '', '', 'SPLIT', 'Big Card', 'Split parent row'],
  [serial('2026-12-18'), '', 'BIG STORE', 60, '', '', 'Groceries', 'Big Card', 'Split allocation'],
  [serial('2026-12-18'), '', 'BIG STORE', 40, '', '', 'Clothes', 'Big Card', 'Split allocation'],
  [serial('2026-12-15'), '', 'PAYROLL', '', 2000, 3000, 'Paycheck', 'Plains Bank', ''],
  [serial('2026-12-10'), '', 'CARD PAYMENT', 50, '', '', 'CASH TRANSFER', 'Plains Bank', ''],
  [serial('2026-11-03'), '', '', 12.5, '', '', 'Clothes', 'Big Card', ''],
  [serial('2025-12-30'), '', 'GREEN VALLEY 12', 30, '', '', 'Groceries', 'Plains Bank', '']];
const BALS = [['Balances (12/21/2026)'], ['Account/Security', 'Current Balance', 'Last Balance'], ['Plains Checking (.03%) - Avg Bal: $1,234.50', 2920, 1], ['Rainy Day Bank -4821 (4.00% APY)', 500, 1], ['Kid Fund -7711', 25, 1], ['Total', 3445], ['Big Card (Joint - $5,000 limit)', 112.5, 1], ['Total Net Worth', 3307.5]];
const PLAN = [['Budget Plan'], ['Plan Version', '', '', 'V1', 'V2'], ['Effective Date', '', '', serial('2026-01-01'), serial('2026-07-01')], ['Planned Annual Net Income', '', '', 36500, 40000], ['Planned Surplus', '', '', 1000, 1200],
  ['Subcategory', 'Rollup Category', 'Type', 'Version 1', 'Version 2'], ['Rent', 'Housing', 'Committed', 900, 950], ['Groceries', 'Food', 'Discretionary', 0.1, 0.12], ['Clothes', 'Wear', 'Discretionary', 0.02, 0.02]];
const MAP = { tabs: [], transfers: ['CASH TRANSFER'], net: { row: 'Total Net Worth' }, people: ['Jo'], paidTo: { Mill: 'Jo' }, accounts: [
  { from: ['Plains Checking', 'Plains Bank'], name: 'Family Checking', kind: 'checking', owed: false, live: true, quick: true }, { from: ['Rainy Day Bank'], name: 'Rainy Day', kind: 'savings', owed: false, live: false, quick: true },
  { from: ['Kid Fund'], name: 'Kid Fund', kind: 'savings', owed: false, live: false, extra: true }, { from: ['Big Card (Joint - $5,000 limit)', 'Big Card'], name: 'Big Card', kind: 'card', owed: true, live: true }] };
const read = (rows, more) => ({ ...readTab(rows, { ...guessTab(rows), tab: 'T', ...more }), as: more && more.as });
const income = readTab([['Income', 'Actual'], ['Paycheck', 1]], { job: 'cats', header: 0, columns: { name: 0 }, tab: 'I' }); income.as = 'income';
const HIST = [['Date', 'Net Worth', 'Current Assets'], [serial('2026-11-29'), 3000, 2000], [serial('2026-11-30'), 3100, 2100]];
const apply = (recs, m) => { const a = new Map(recs.map(r => [r.id, r])); m.changes.forEach(c => a.set(c.id, { ...a.get(c.id), id: c.id, ...c.set })); return [...a.values()]; };
let n = 0; const newId = () => 'n' + n++;
const base = [...starter(), { id: 'set', t: 'set' }], today = '2026-12-27', all = [read(TX), read(BALS), read(PLAN), read(HIST), income];
const moved = apply(base, buildMove(household(base), all, MAP, { newId, today })), H = household(moved);

await t('names lose digits, rates and dates, and keep one key', () => {
  eq(cleanName('Plains Checking (.03%) - Avg Bal: $1,234.50'), 'Plains Checking'); eq(cleanName('Rainy Day Bank -4821 (4.00% APY)'), 'Rainy Day Bank');
  eq(cleanName('Van KBB Value VIN: 1ABCD23EFGH456789 Mileage: 120,111'), 'Van KBB Value'); eq(cleanName('Pension (3.85% APY) (as of 6/12/25)'), 'Pension');
  eq(nameKey('Rainy Day Bank -4821 (4.00% APY)'), nameKey('Rainy Day Bank -4821 (3.75% APY)')); ok(findAcct(MAP, 'Rainy Day Bank -9999')); eq(findAcct(MAP, 'Total'), null);
});
await t('tabs are recognised', () => {
  eq([TX, BALS, PLAN, HIST].map(r => guessTab(r).job), ['txn', 'list', 'plan', 'hist']);
  eq(guessTab([['Date', 'Employer', 'Gross Pay', 'Federal', 'Net Pay']]).job, 'pay'); eq(guessTab([['id', 'enabled', 'priority', 'matchType', 'pattern', 'category']]).job, 'rules');
  eq(guessTab([['Valid_Date', 'Expiry_Date', 'Comment']]).job, 'notes'); eq(guessTab([['hello'], ['there']]), null); eq(headerRow(TX), 1);
});
await t('report dates, and an archive that keeps writing today', () => { eq(reportDate(BALS), '2026-12-21'); eq(reportDate([['Month to date'], ['Valid 11/1 through 11/19/2026']]), '2026-11-19'); eq(reportDate([['2025 YTD Budget'], ['Valid 11/19/2026']]), '2025-12-31'); eq(reportDate([['x']]), null); });
await t('split rows become one transaction with parts', () => {
  const big = H.txns.find(x => x.desc === 'BIG STORE'); eq(H.txns.filter(x => x.desc === 'BIG STORE').length, 1); eq(big.amt, -10000); eq(big.parts.map(p => [H.cat[p.cat].name, p.amt, p.note]), [['Groceries', -6000, ''], ['Clothes', -4000, '']]);
  const c = { date: 0, desc: 2, debit: 3, credit: 4, cat: 6, acct: 7, note: 8 }, row = (d, a, cat, acct = 'A') => [1, '', d, a, '', '', cat, acct, ''];
  eq(foldSplits([row('X', 10, 'SPLIT'), row('X', 3.33, 'a'), row('X', 3.33, 'b'), row('X', 3.33, 'c'), row('Y', 5, 'd')], c).parts.values().next().value.reduce((s, p) => s + p.amt, 0), -1000);
  const open = foldSplits([row('X', 10, 'SPLIT'), row('X', 3, 'a'), row('Y', 5, 'd')], c); eq([open.open.length, open.rows.length], [1, 2]);
  const none = foldSplits([row('X', 10, 'SPLIT'), row('Y', 3, 'a')], c); eq([none.open.length, none.parts.size, none.rows.length], [1, 0, 2]);
  eq(foldSplits([row('X', 10, 'SPLIT'), row('Coat', 4, 'a', ''), row('Food', 6, 'b', '')], c).parts.size, 1);
});
await t('accounts, categories, plans, people and history arrive', () => {
  eq(H.accts.map(a => a.name), ['Family Checking', 'Rainy Day', 'Kid Fund', 'Big Card']); eq(H.txns.length, 6); ok(H.txns.some(x => x.desc === 'No description'));
  eq(H.txns.find(x => x.desc === 'CARD PAYMENT').cat, 'c-transfer'); eq(H.plans.length, 2); const g = H.cats.find(c => c.name === 'Groceries'); eq(H.plans[1].lines[g.id], 0.12); eq(H.groups.find(x => x.id === g.group).name, 'Food');
  ok(!H.cats.some(c => c.name === 'Property tax')); eq(H.cats.find(c => c.name === 'Paycheck').kind, 'income'); eq(H.people.map(p => p.name), ['Jo']); eq(H.hists[0].days['30'], [310000, 210000]);
  ok(!JSON.stringify(moved).includes('4821') && !JSON.stringify(moved).includes('"extra"') && !JSON.stringify(moved).includes('"from"'));
});
await t('a spreadsheet\'s Uncategorized is not a category, and no starter group is left empty', () => {
  ok(H.groups.length > 0 && H.groups.every(g => H.cats.some(c => c.group === g.id)), H.groups.map(g => g.name).join());
  const plan = PLAN.concat([['Uncategorized', '', 'Discretionary', 0.01, 0.01], ['Dining out', 'Meals', 'Discretionary', 0.02, 0.02]]).map(r => (r[0] === 'Groceries' ? ['Groceries', 'Meals', ...r.slice(2)] : r)), tx = TX.concat([[serial('2026-11-02'), '', 'MYSTERY', 9, '', '', 'Uncategorized', 'Big Card', '']]);
  const m = household(apply(base, buildMove(household(base), [read(tx), read(BALS), read(plan), income], MAP, { newId, today }))); eq(m.txns.find(x => x.desc === 'MYSTERY').cat, ''); ok(!m.cats.some(c => /uncat/i.test(c.name))); ok(m.groups.every(g => m.cats.some(c => c.group === g.id)), m.groups.map(g => g.name).join()); ok(!m.groups.some(g => g.name === 'Food') && m.groups.some(g => g.name === 'Meals'));
});
await t('an account that may already be here is pointed out, never joined by itself', () => {
  const at = (name, kind) => ({ id: name, t: 'acct', name, kind }), near = (name, kind, ...list) => (likeAcct({ name, kind }, list) || {}).name;
  eq(near('Family Checking', 'checking', at('Family Account (Plains Bank)', 'checking'), at('Blue Card', 'card')), 'Family Account (Plains Bank)'); eq(near('Rainy Day', 'savings', at('Kid Fund', 'savings')), undefined);
  eq(near('Big Card', 'card', at('Big Savings', 'savings')), undefined); eq(near('Checking', 'checking', at('Our checking account', 'checking')), 'Our checking account'); eq(near('Lake Card, Jo', 'card', at('Lake Card, Sam', 'card'), at('Lake Card (Jo)', 'card')), 'Lake Card (Jo)');
  const typed = base.concat(at('Family Account (Plains Bank)', 'checking')), m = buildMove(household(typed), all, MAP, { newId, today }); eq(m.counts.acct, 4); ok(m.notes.some(x => /^Family Checking is added as a new account\. It looks like Family Account/.test(x)));
  const joined = { ...MAP, accounts: MAP.accounts.map(a => (a.name === 'Family Checking' ? { ...a, name: 'Family Account (Plains Bank)' } : a)) }, j = buildMove(household(typed), all, joined, { newId, today }); eq(j.counts.acct, 3); ok(!j.notes.some(x => /looks like/.test(x))); ok(j.changes.some(c => c.set.t === 'txn' && c.set.acct === 'Family Account (Plains Bank)'));
});
await t('running it twice adds nothing, and removed rows stay removed', () => {
  eq(buildMove(H, all, MAP, { newId, today, stored: moved.filter(r => r.t === 'txn') }).counts, {});
  const cut = moved.map(r => (r.desc === 'PAYROLL' ? { ...r, del: true } : r)); eq(buildMove(household(cut), all, MAP, { newId, today, stored: cut.filter(r => r.t === 'txn') }).counts, {});
});
await t('rows pair by words first, then by day and amount, each stored row once', () => {
  const r = (desc, amt = -5) => ({ date: '2026-01-01', desc, amt, acct: 'a' }), p = pairUp([r('A'), r('B'), r('A')], [r('A'), r('BANK WORDING FOR B'), r('C', -9)]);
  eq([p.pairs.length, p.fresh.length, p.extra.length], [2, 1, 1]);
});
const month = (rows, at = '12/21/2026') => readTab([[`Valid ${at}`], ['Expenses', 'Actual', 'Budget'], ...rows], { job: 'month', header: 1, columns: { name: 0, actual: 1, budget: 2 }, tab: 'M' }), year = (rows, title) => ({ ...readTab([[title], ['Expenses', 'Actual', 'Budget'], ...rows], { job: 'year', header: 1, columns: { name: 0, actual: 1, budget: 2 }, tab: 'Y' }) });
await t('two that agree say so, and every expected difference says why', () => {
  const r = compareSheet(H, balances(H), [...all, month([['Groceries', 140, ''], ['Clothes', 40, ''], ['Food', 140, ''], ['Paycheck', 2000, '']]), year([['Groceries', 170, '']], '2026 (12/21/2026)')], MAP);
  eq([r.asOf, r.matched, r.missing.length, r.extra.length, r.moved.length], ['2026-12-21', 5, 0, 0, 0]); eq(r.lines.filter(l => !l.expected), []);
  ok(r.lines.find(l => l.area === '2026').why.includes('dated before 2026')); ok(r.lines.find(l => l.area === 'Net worth').why.includes('Kid Fund'));
});
await t('a missing row, a changed category and an unexplained figure are told apart', () => {
  const recs = moved.map(r => (r.desc === 'GREEN VALLEY 12' && r.date > '2026' ? { ...r, cat: H.cats.find(c => c.name === 'Clothes').id } : r)).filter(r => r.desc !== 'PAYROLL'), h = household(recs);
  const r = compareSheet(h, balances(h), [...all, month([['Groceries', 140, ''], ['Clothes', 41, ''], ['Paycheck', 2000, ''], ['Mystery', 3, '']])], MAP);
  eq([r.missing.map(x => x.desc), r.moved.length, r.unknown], [['PAYROLL'], 1, ['Mystery']]);
  const by = k => r.lines.find(l => l.name === k); ok(by('Groceries').expected && by('Paycheck').expected && !by('Clothes').expected);
});
await t('January 1: last year\'s file is read as last year, and a new one as this year', () => {
  const jan = household(moved.concat({ id: 'j', t: 'txn', date: '2027-01-02', desc: 'GREEN VALLEY 12', amt: -700, acct: H.accts[0].id, cat: H.cats.find(c => c.name === 'Groceries').id, seq: 99 })), B = balances(jan);
  const old = compareSheet(jan, B, [...all, year([['Groceries', 170, '']], '2026 (12/31/2026)')], MAP); eq([old.year, old.lines.filter(l => !l.expected).length], ['2026', 0]);
  const tx27 = [TX[0], HEAD, [serial('2027-01-02'), '', 'GREEN VALLEY 12', 7, '', '', 'Groceries', 'Plains Bank', '']], fresh = compareSheet(jan, B, [read(tx27), year([['Groceries', 7, '']], '2027 (1/3/2027)'), month([['Groceries', 7, '']], '1/3/2027')], MAP);
  eq([fresh.year, fresh.lines.length, fresh.extra.length], ['2027', 0, 0]);
});
await t('spending written as negatives, and years before any plan', () => {
  const r = compareSheet(H, balances(H), [...all, year([['Groceries', -30, -99], ['Food', 30, 5]], '2025 (12/31/2025)')], MAP); eq(r.lines.filter(l => l.area.startsWith('2025')), []);
});
await t('a workbook survives being written and read', async () => {
  const w = await openWorkbook(await writeWorkbook([{ name: 'Tx & more', rows: TX }, { name: 'B', rows: BALS }]).arrayBuffer()); eq(w.names, ['Tx & more', 'B']);
  eq(read(await w.sheet('Tx & more')).rows.length, 6);
});
await t('an account the map drops stays out and is reported', () => {
  const m = buildMove(household(base), [read(TX)], { ...MAP, accounts: MAP.accounts.map(a => (a.name === 'Big Card' ? { ...a, drop: true } : a)) }, { newId, today }); eq([m.counts.txn, m.counts.acct], [4, 3]); ok(m.notes.some(x => /big card/i.test(x)));
});
await t('a rate in an account name is read, and only from something that is a rate', () => {
  eq(H.accts.map(a => [a.name, a.rate ?? null]).slice(0, 2), [['Family Checking', 0.03], ['Rainy Day', 4]]);
  eq(['Rainy Day -4821 (4.00% APY)', 'Plains Checking (.03%) - Avg Bal: $1', 'Loan 6.5% APR', 'Fund 60% stocks', 'Pension', 'X (as of 6/12/25)'].map(rateIn), [4, 0.03, 6.5, null, null, null]);
});
done('move-in');
