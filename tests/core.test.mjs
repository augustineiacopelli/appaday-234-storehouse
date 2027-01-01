import { bankClosed, marketClosed, still } from '../js/core/closed.js';
import { comesUp, dailyDue, dailyList } from '../js/core/daily.js';
import { t, done, eq, ok } from './lib.mjs';
import * as D from '../js/core/dates.js';
import { addDays, weekday } from '../js/core/dates.js';
import * as M from '../js/core/money.js';
import * as L from '../js/core/ledger.js';
import * as B from '../js/core/budget.js';
import * as Bal from '../js/core/balances.js';
import * as F from '../js/core/forecast.js';
import * as I from '../js/core/import.js';
import * as C from '../js/core/copies.js';
import * as R from '../js/core/rules.js';
import * as V from '../js/core/review.js';
import * as X from '../js/core/xlsx.js';
import { payoff } from '../js/core/debt.js';
import { rates } from '../js/core/rates.js';
import { buildRecap, due, isKey, periods, span } from '../js/core/recap.js';
import { pace, runReport, csv, trend } from '../js/core/reports.js';
import { household } from '../js/core/household.js';
import { alike, budgetTasks, freshActions, newTask } from '../js/core/tasks.js';
import { findSubs } from '../js/core/subs.js';
import { nudge, place, settle } from '../js/ui/cards.js';
import { contrast, palette } from '../js/ui/theme.js';
import { balances } from '../js/core/balances.js';
import { renderEmail } from '../js/core/email.js';
import { buildReport } from '../js/core/report.js';
import { factsText, nextTry } from '../js/core/facts.js';

let id = 0;
const rec = (t, o) => ({ t, id: o.id || 'r' + ++id, ...o });
const T = (date, desc, amt, acct = 'chk', x = {}) => rec('txn', { date, desc, amt, acct, cat: 'g', ...x });

// ---------- money and dates ----------
const fresh = (rows, have) => I.settle(rows, have).fresh;
await t('money', () => { for (const [a, b] of [['$1,234.50', 123450], ['(12.00)', -1200], ['-5', -500], ['-$5.10', -510], ['$(5.10)', -510], [0.29, 29], ['12-', -1200], ['', null], ['n/a', null], ['.5', 50], ['1.2.3', null], ['1-2', null], [1.005, 101], ['1.005', 101], [-1.005, -101], ['0.00', 0], ['+7', 700]]) eq(M.toCents(a), b, String(a)); });
await t('usd', () => { eq(M.usd(-123456), '-$1,234.56'); eq(M.usd(-40, true), '$0'); eq(M.usd(150, true), '$2'); eq(M.plain(1200), '12'); });
await t('dates', () => {
  const p = (a, b, o) => eq(D.parseDate(a, o), b, String(a));
  p('3/4/2026', '2026-03-04'); p('3/4/2026', '2026-04-03', 'dmy'); p('03-04-26', '2026-03-04'); p('2026-02-29', null); p('2028-02-29', '2028-02-29'); p('20260304120000[-6:CST]', '2026-03-04');
  p('December 9, 2026', '2026-12-09'); p('Dec 9 2026', '2026-12-09'); p('Wed, Dec 9, 2026', '2026-12-09'); p('9-Dec-26', '2026-12-09'); p(46023, '2026-01-01'); p('13/40/2026', null); p('', null); p('Check 1187', null); p("1/5'26", '2026-01-05'); p('12.50', null);
  eq(D.addMonths('2026-01', -1), '2025-12'); eq(D.monthEnd('2028-02-10'), '2028-02-29'); eq(D.weekday('2026-12-27'), 'Sunday');
  // Late evening in Kansas is already tomorrow in London, and daylight saving days still count as one day.
  eq(D.dateIn('America/Chicago', Date.parse('2027-01-01T04:30:00Z')), '2026-12-31'); eq(D.dateIn('Europe/London', Date.parse('2027-01-01T04:30:00Z')), '2027-01-01');
  eq(D.addDays('2026-03-07', 2), '2026-03-09'); eq(D.addDays('2026-10-31', 2), '2026-11-02'); eq(D.dateIn('America/Chicago', Date.parse('2026-03-08T08:30:00Z')), '2026-03-08');
});

// ---------- ledger ----------
await t('splits', () => {
  const s = T('2026-03-02', 'Big Box', -10000, 'chk', { parts: [{ cat: 'a', amt: -6000 }, { cat: 'b', amt: -4000 }] });
  ok(L.splitOk(s)); eq(L.netByCat([s], '2026-03-01', '2026-03-31'), { a: -6000, b: -4000 });
  eq(L.netByCat([{ ...s, amt: -11000 }], '2026-03-01', '2026-03-31'), { '': -11000 }, 'an unfinished split counts whole, as uncategorized');
});
await t('refunds net, transfers and removed rows stay out', () => {
  const h = household([rec('cat', { id: 'g', name: 'Groceries', kind: 'expense', group: 'f' }), rec('cat', { id: 'x', name: 'Transfer', kind: 'transfer' }), rec('cat', { id: 'p', name: 'Pay', kind: 'income' }), rec('group', { id: 'f', name: 'Food' }),
    T('2026-03-02', 'Shop', -5000), T('2026-03-03', 'Refund', 1000), T('2026-03-03', 'Move', -9000, 'chk', { cat: 'x' }), T('2026-03-04', 'Pay', 80000, 'chk', { cat: 'p' }), T('2026-03-04', 'Gone', -700, 'chk', { del: true }), T('2026-03-05', 'Mystery', -300, 'chk', { cat: '' })]);
  const b = B.budgetTable(h, 'month', '2026-03-10');
  eq([b.groups[0].spent, b.loose, b.spent, b.got], [4000, 300, 4300, 80000]);
});

// ---------- budget ----------
const com = { id: 'c', name: 'C', type: 'committed', kind: 'expense' }, dis = { id: 'd', name: 'D', type: 'discretionary', kind: 'expense' };
const plan = { fullMonth: true, versions: [{ start: '2026-01-01', income: 6000000, lines: { c: 10000, d: 0.05 } }, { start: '2026-08-01', income: 7200000, lines: { c: 12000, d: 0.04 } }] };
await t('budget versions', () => {
  const by = (d, h, k) => Math.round((120000 * d + 144000 * h) / k);
  eq(B.yearBudget(com, plan, '2026-10-10'), by(212, 71, 365)); eq(B.yearBudget(dis, plan, '2026-10-10'), Math.round((300000 * 212 + 288000 * 71) / 365));
  eq(B.monthBudget(com, plan, '2026-10-10'), 12000); eq(B.monthBudget(com, { ...plan, fullMonth: false }, '2026-10-10'), Math.round(144000 * 10 / 365)); eq(B.monthBudget(dis, plan, '2026-10-10'), Math.round(288000 * 10 / 365));
});
await t('January, New Year and leap years need no rollover', () => {
  eq(B.monthBudget(com, plan, '2027-01-01'), 12000); eq(B.yearBudget(com, plan, '2027-01-01'), Math.round(144000 / 365)); eq(B.yearBudget(com, plan, '2027-01-05'), Math.round(144000 * 5 / 365)); eq(B.yearBudget(com, plan, '2028-12-31'), 144000); eq(B.yearBudget(com, plan, '2026-12-31'), by2());
  function by2() { return Math.round((120000 * 212 + 144000 * 153) / 365); }
});
await t('two versions in one month', () => {
  const p = { fullMonth: false, versions: [{ start: '2026-01-01', income: 0, lines: { c: 10000 } }, { start: '2026-03-11', income: 0, lines: { c: 20000 } }] };
  eq(B.monthBudget(com, p, '2026-03-20'), Math.round((120000 * 10 + 240000 * 10) / 365)); eq(B.monthBudget(com, { ...p, fullMonth: true }, '2026-03-05'), 10000); eq(B.monthBudget(com, { ...p, fullMonth: true }, '2026-03-20'), 20000);
});
const hh = (extra = []) => household([rec('cat', com), rec('cat', { ...dis, roll: true }), ...plan.versions.map((v, i) => rec('plan', { id: 'p' + i, ...v })), ...extra]);
await t('closed category keeps its past', () => {
  const h = household([rec('cat', { ...com, closed: '2026-06-01' }), T('2026-02-02', 'x', -500, 'chk', { cat: 'c' })]);
  eq(B.budgetTable(h, 'year', '2026-10-10').groups[0].cats[0].spent, 500); eq(B.budgetTable(h, 'month', '2026-10-10').groups.length, 0);
});
await t('rollover within the year only', () => {
  const h = hh([T('2026-08-10', 'x', -10000, 'chk', { cat: 'd' }), T('2025-12-10', 'x', -999999, 'chk', { cat: 'd' })]);
  let want = 0; for (let m = 1; m <= 8; m++) want += B.monthBudget(dis, plan, D.monthEnd(`2026-0${m}-01`));
  eq(B.carried(h, h.cat.d, '2026-09-15'), want - 10000); eq(B.carried(h, h.cat.d, '2027-01-15'), 0); eq(B.carried(h, h.cat.c, '2026-09-15'), 0);
});
await t('plan check', () => {
  const v = { income: 1000000, surplus: 50000, lines: { c: 50000, d: 0.34 } };
  eq(B.planCheck(v, [com, dis], 10000), { committed: 600000, discretionary: 340000, left: 10000, ok: true }); eq(B.planCheck({ ...v, surplus: 0 }, [com, dis], 10000).ok, false);
});
await t('suggested committed amount', () => {
  const m = i => `2026-${String(i).padStart(2, '0')}-05`, a = [];
  for (let i = 1; i <= 9; i++) a.push(T(m(i), 'bill', -(10000 + i * 100), 'chk', { cat: 'c' }));
  eq(B.suggestCommitted(household([rec('cat', com), ...a]), 'c', '2026-10-10').amount, 10800);
  const rare = household([rec('cat', com), T('2026-01-02', 's', -1, 'chk', { cat: 'z' }), T('2026-03-02', 'tags', -9000, 'chk', { cat: 'c' })]);
  eq(B.suggestCommitted(rare, 'c', '2026-10-10').amount, 1000); eq(B.suggestCommitted(household([]), 'c', '2026-10-10').amount, 0);
});

// ---------- balances ----------
const accts = [rec('acct', { id: 'chk', name: 'Checking', kind: 'checking', live: true, quick: true }), rec('acct', { id: 'card', name: 'Card', kind: 'card', live: true, owed: true }), rec('acct', { id: 'house', name: 'House', kind: 'property' })];
const ent = [['chk', '2026-01-01', 100000], ['card', '2026-01-01', 5000], ['house', '2026-01-01', 9000000], ['chk', '2026-02-01', 70000]].map(([acct, date, cents]) => rec('bal', { acct, date, cents }));
const tx = [T('2026-01-10', 'x', -2000), T('2026-01-12', 'y', -3000, 'card'), T('2026-01-20', 'pay', 4000, 'card'), T('2026-02-01', 'same day as the entry', -5), T('2026-02-03', 'z', -1000)];
await t('balances', () => {
  const b = Bal.balances(household([...accts, ...ent, ...tx]));
  eq(b.on('chk', '2026-01-31'), 98000); eq(b.on('chk', '2026-02-05'), 69000); eq(b.on('card', '2026-01-15'), 8000); eq(b.net('2026-02-05'), { assets: 9069000, debts: 4000, net: 9065000 }); eq(b.on('chk', '2025-12-31'), null); eq(b.quick('2026-02-05'), 69000);
});
await t('bank running balance is an entry, a typed one wins, order within a day holds', () => {
  const run = [T('2026-03-01', 'a', -100, 'chk', { bal: 9900, seq: 1 }), T('2026-03-01', 'b', -9000, 'chk', { bal: 900, seq: 2 }), T('2026-03-01', 'c', 5000, 'chk', { bal: 5900, seq: 3 }), T('2026-03-03', 'manual', -400, 'chk', { seq: 4 })];
  let b = Bal.balances(household([...accts, ...run].reverse()));
  eq(b.on('chk', '2026-03-01'), 5900); eq(b.on('chk', '2026-03-04'), 5500); eq(b.low('chk', '2026-03-01'), 900); eq(b.low('chk', '2026-03-02'), 5900);
  eq(b.average28('chk', '2026-03-04'), Math.round((900 + 5900 + 5500 + 5500) / 4));
  b = Bal.balances(household([...accts, ...run, rec('bal', { acct: 'chk', date: '2026-03-01', cents: 7000 })])); eq(b.on('chk', '2026-03-04'), 6600);
});
await t('closed and uncounted accounts', () => {
  const b = Bal.balances(household([{ ...accts[2], closed: '2026-06-01' }, rec('acct', { id: 's', name: 'S', skip: true }), ent[2], rec('bal', { acct: 's', date: '2026-01-01', cents: 5 })]));
  eq(b.net('2026-05-31').net, 9000000); eq(b.net('2026-06-01'), null);
});
await t('history hands over to calculated net worth', () => {
  const h = household([...accts, ...ent, rec('hist', { month: '2025-12', days: { '01': [100, 1], 30: [300, 1] } })]), b = Bal.balances(h), s = Bal.netSeries(h, b, '2025-12-15', '2026-01-02');
  eq(s[0], { date: '2025-12-15', net: 100 }); eq(s.find(p => p.date === '2025-12-30').net, 300); eq(s.find(p => p.date === '2026-01-01').net, 9095000); eq(s.some(p => p.date === '2025-12-31'), false);
});
await t('milestone', () => {
  const p = Array.from({ length: 200 }, (_, i) => ({ date: D.addDays('2026-01-01', i), net: 1000000 + i * 1000 }));
  eq(Bal.milestoneDate(p, 1300000, '2026-07-20'), D.addDays('2026-01-01', 300)); eq(Bal.milestoneDate(p.map(x => ({ ...x, net: -x.net })), 5, '2026-07-20'), null);
});

// ---------- forecast ----------
await t('recurring dates', () => {
  const o = (next, every, a, b) => F.occurrences({ next, every }, a, b);
  eq(o('2026-01-31', 'month', '2026-01-01', '2026-04-30'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']); eq(o('2026-01-02', '2week', '2026-01-10', '2026-02-01'), ['2026-01-16', '2026-01-30']);
  eq(o('2026-01-15', 'halfmonth', '2026-01-01', '2026-02-28'), ['2026-01-15', '2026-01-30', '2026-02-15', '2026-02-28']); eq(o('2026-01-20', 'halfmonth', '2026-01-01', '2026-02-28'), ['2026-01-20', '2026-02-05', '2026-02-20']); eq(o('2028-02-29', 'year', '2028-01-01', '2030-12-31'), ['2028-02-29', '2029-02-28', '2030-02-28']); eq(o('2026-01-01', 'nonsense', '2026-01-01', '2026-02-01'), []);
});
await t('forecast', () => {
  const f = F.forecast(50000, [{ name: 'Pay', amt: 80000, next: '2026-03-13', every: '2week' }, { name: 'Rent', amt: -110000, next: '2026-04-01', every: 'month' }], '2026-03-10', 30, 1000);
  eq(f.rows.length, 30); eq(f.rows[29].bal, 50000 + 160000 - 110000 - 30000); eq(f.low.date, '2026-03-12');
});
await t('bills are suggested from steady charges only', () => {
  const list = [];
  for (let m = 1; m <= 6; m++) { list.push(T(`2026-0${m}-03`, `Water Co 00${m}`, -4100 - m)); list.push(T(`2026-0${m}-09`, 'Market', -3000 * m)); }
  const s = F.suggestBills(household([...accts, ...list]), '2026-06-20'); eq(s.map(b => [b.every, b.next, b.amt]), [['month', '2026-07-03', -4105]]);
});

// ---------- debt ----------
await t('payoff', () => {
  const d = [{ id: 'a', name: 'A', bal: 100000, rate: 0, min: 10000 }, { id: 'b', name: 'B', bal: 50000, rate: 24, min: 5000 }];
  eq(payoff([d[0]], 0, 'snowball').months, 10); const s = payoff(d, 5000, 'avalanche'); eq(s.debts[0].id, 'b'); eq(s.series[1], 150000 + 1000 - 20000); ok(!s.never);
  const bad = payoff([{ id: 'c', name: 'C', bal: 1000000, rate: 30, min: 20000 }], 0, 'snowball'); ok(bad.never); eq(bad.short, ['c']);
});

// ---------- import ----------
await t('count dedupe', () => {
  const a = T('2026-03-01', 'Cafe', -500);
  eq(fresh([a, a, a], [a]).length, 2); eq(fresh([a, a], [a, a]).length, 0); eq(fresh([a], [{ ...a, del: true }]).length, 0); eq(fresh([a], [{ ...a, k: I.txnKey(a), desc: 'Renamed', date: '2026-03-02' }]).length, 0);
});
const table = (src, owed) => { const r = I.readBankText(src); eq(r.kind, 'table'); const f = { columns: r.table.columns, dateStyle: I.guessDateStyle(r.table.rows, r.table.columns.date), sign: I.guessSign(r.table.rows, r.table.columns, owed) }; return I.tableRows(r.table.rows, f); };
await t('CSV: quotes, commas, parentheses, minus styles, newest first', () => {
  const r = table('Account export\n\nDate,Description,Amount,Running Balance\n03/03/2026,"Smith, Jones ""& Co""",(12.50),"1,000.00"\n03/03/2026,Coffee,-3.10,"1,012.50"\n03/02/2026,Deposit,"$1,015.60",1015.60\n03/01/2026,Odd,12-,0\n,Total,5,\n');
  eq(r.rows.map(x => [x.date, x.desc, x.amt]), [['2026-03-01', 'Odd', -1200], ['2026-03-02', 'Deposit', 101560], ['2026-03-03', 'Coffee', -310], ['2026-03-03', 'Smith, Jones "& Co"', -1250]]); eq(r.bad.length, 0);
});
await t('debit and credit columns, either sign', () => {
  eq(table('Date;Payee;Debit;Credit\n1/2/2026;A;5.00;\n1/3/2026;B;;7.00').rows.map(r => r.amt), [-500, 700]); eq(table('Date,Payee,Debit,Credit\n1/2/2026,A,-5.00,\n1/3/2026,B,,7.00').rows.map(r => r.amt), [-500, 700]);
  eq(table('Date,Payee,Debit,Credit\n1/2/2026,A,5.00,\n1/3/2026,B,6.00,\n1/4/2026,Reversal,-6.00,').rows.map(r => r.amt), [-500, -600, 600]);
});
await t('card file with positive purchases', () => eq(table('Date,Name,Amount\n1/2/2026,A,5.00\n1/3/2026,B,6.00\n1/3/2026,Payment,-9.00', true).rows.map(r => r.amt), [-500, -600, 900]));
await t('day first dates', () => eq(table('Date,Name,Amount\n02/01/2026,A,5.00\n15/01/2026,B,6.00').rows.map(r => r.date), ['2026-01-02', '2026-01-15']));
await t('pending is skipped wherever the bank shows it', () => {
  eq(table('Date,Description,Amount,Status\n1/2/2026,A,-5,Posted\n1/3/2026,B,-6,Pending\n1/3/2026,C,-6,Processing').rows.map(r => !!r.pending), [false, true, true]);
  eq(table('Transaction Date,Posted Date,Description,Debit,Credit\n1/2/2026,1/3/2026,A,5,\n1/4/2026,,B,6,').rows.map(r => [r.date, !!r.pending]), [['2026-01-03', false], ['2026-01-04', true]], 'blank posted date');
  eq(table('1/2/2026\t\tShop one\t$5.00\t\tPosted\t$95.00\n1/3/2026\t1187\tShop two\t$6.00\t\tPending\t$89.00').rows.map(r => [r.amt, r.bal, !!r.pending]), [[-500, 9500, false], [-600, 8900, true]], 'pasted table with no header');
  const list = s => I.readBankText(s).statements[0].rows.map(r => [r.desc, r.amt, r.pending]);
  eq(list('Corner Cup\nPending\n$4.00\nGreen Market\n12/20/2026\n$11.00\nRefund Desk\n12/19/2026\n+$3.00'), [['Corner Cup', -400, true], ['Refund Desk', 300, false], ['Green Market', -1100, false]], 'Pending in place of a date');
  eq(list('Corner Cup\n12/21/2026\nPending\n$4.00\nGreen Market\n12/20/2026\n$11.00').map(r => r[2]), [false, true], 'Pending under the date');
  eq(list('Pending\nCorner Cup\n12/21/2026\n$4.00\nTaco Stand\n12/21/2026\n$5.00\nPosted\nGreen Market\n12/20/2026\n$11.00').map(r => r[2]), [false, true, true], 'Pending as a heading');
  const p = I.planImport({ rows: table('Date,Description,Amount,Status\n1/2/2026,A,-5,Posted\n1/3/2026,B,-6,Pending').rows, acct: 'chk', existing: [], rules: [], cats: [] }); eq([p.fresh.length, p.pending], [1, 1]);
});
await t('OFX and QFX', () => {
  const s = I.readBankText('OFXHEADER:100\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><ACCTID>000111222\n</BANKACCTFROM><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260303120000[-6:CST]<TRNAMT>-45.10<FITID>1<NAME>Tom &amp; Co<MEMO>Lunch</STMTTRN><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260302<TRNAMT>+100.00<FITID>2<NAME>Pay</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>954.90<DTASOF>20260304</LEDGERBAL><AVAILBAL><BALAMT>1.00</AVAILBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>').statements;
  eq(s.length, 1); eq(s[0].rows.map(r => [r.date, r.desc, r.amt, r.note]), [['2026-03-02', 'Pay', 10000, ''], ['2026-03-03', 'Tom & Co', -4510, 'Lunch']]); eq(s[0].ledger, { date: '2026-03-04', cents: 95490 }); eq(s[0].signature, 'ofx:1222');
});
await t('QIF', () => eq(I.readBankText("!Type:Bank\nD1/ 5'26\nT-1,200.00\nPRent\nN101\nMJan\n^\nD1/6'26\nT50\nPGift\n^\n").statements[0].rows.map(r => [r.date, r.desc, r.amt, r.check, r.note]), [['2026-01-05', 'Rent', -120000, '101', 'Jan'], ['2026-01-06', 'Gift', 5000, '', '']]));
await t('past balances are worked back while the transactions hold up, and the newer balance of a day wins', () => {
  const S = [{ id: 'set', t: 'set' }], A = (id, more) => ({ id, t: 'acct', name: id, live: true, ...more }), E = (acct, date, cents, at) => ({ id: 'b' + acct + date, t: 'bal', acct, date, cents, at }), X = (acct, date, amt, more) => rec('txn', { acct, date, amt, desc: 'x', ...more });
  const h = household([...S, A('card', { owed: true }), A('bad', { owed: true }), A('own'), A('still', { live: false }), E('card', '2026-06-30', 20000), E('bad', '2026-06-30', 1000), E('own', '2026-06-30', 50000), E('still', '2026-06-30', 7), X('card', '2026-05-01', -5000), X('card', '2026-06-01', -15000), X('bad', '2026-04-01', -90000), X('bad', '2026-05-01', -9000), X('bad', '2026-06-01', -500), X('own', '2026-06-10', 20000)]), b = Bal.balances(h);
  eq(['2026-04-30', '2026-05-01', '2026-06-01', '2026-06-30'].map(d => b.past('card', d)), [null, 5000, 20000, 20000]); eq(['2026-04-20', '2026-05-15', '2026-06-01'].map(d => b.past('bad', d)), [null, 500, 1000], 'it stops where a card would be overpaid'); eq([b.past('own', '2026-06-09'), b.past('own', '2026-06-10'), b.past('still', '2026-06-01')], [null, 50000, null]); eq(b.on('card', '2026-06-01'), null);
  const day = (typedAt, batch) => Bal.balances(household([...S, A('own'), E('own', '2026-06-30', 100, typedAt), X('own', '2026-06-30', -5, { bal: 95, batch, seq: 1 })])).on('own', '2026-06-30'); eq([day('2026-06-30T20:00:00Z', '2026-07-01T10:00:00Z'), day('2026-07-02T10:00:00Z', '2026-07-01T10:00:00Z'), day('2026-07-02T10:00:00Z', undefined), day(undefined, 'z')], [95, 100, 100, 100]);
  eq(Bal.balances(household([...S, A('own'), X('own', '2026-06-30', -5, { bal: 85, seq: 1 }), X('own', '2026-06-30', -10, { bal: 90, seq: 2 })])).on('own', '2026-06-30'), 85, 'rows that arrive later do not reorder the day');
});
await t('charges the bank adds to a day after its balance was typed', () => {
  const S = [{ id: 'set', t: 'set' }, { id: 'c', t: 'acct', name: 'c', live: true, owed: true }], D = '2026-06-30', E = more => ({ id: 'e', t: 'bal', acct: 'c', date: D, cents: 10000, at: '2026-06-30T18:00:00.000Z', ...more }), X = (date, amt, batch) => rec('txn', { acct: 'c', date, amt, desc: 'x', batch });
  const see = (e, ...tx) => { const b = Bal.balances(household([...S, e, ...tx])), u = b.unsure('c', '2026-07-09'); return [b.on('c', '2026-07-09'), u && u.off, u && u.later]; }, one = '2026-07-01T15:00:00.000Z', two = '2026-07-03T15:00:00.000Z';
  eq(see(E(), X(D, -700, one)), [10000, 700, true], 'the first download cannot say'); eq(see(E(), X(D, -700, '2026-06-30T18:05:00.000Z')), [10000, 700, false]); eq(see(E(), X(D, -700, one), X('2026-07-01', -50, one)), [10050, 700, true]);
  eq(see(E(), X('2026-06-29', -5, one), X(D, -700, two)), [10700, null, null], 'a later one can'); eq(see(E(), X(D, -40, one), X(D, -700, two)), [10700, 40, true]); eq(see(E(), X(D, -700, '2026-06-30T17:00:01.000Z'), X(D, -9, two)), [10009, null, null], 'imported just before typing');
  eq(see(E(), X('2026-06-29', -700, one), X('2025-01-01', -999, two)), [10000, null, null], 'older history never moves it'); eq(see(E(), X(D, -700)), [10000, null, null], 'typed and moved-in rows do not either'); eq(see(E(), X(D, -700, '2026-06-30T10:00:00.000Z')), [10000, null, null]);
  const at = '2026-07-02T09:00:00.000Z'; eq(see(E({ at, seen: E().at }), X(D, -700, one)), [10700, null, null], 'answered: after'); eq(see(E({ at, seen: one }), X(D, -700, one)), [10000, null, null], 'answered: already in it'); eq(see(E({ at, seen: one }), X(D, -700, one), X(D, 200, two)), [9800, null, null]);
  const b = Bal.balances(household([...S, E({ at, seen: E().at }), X(D, -700, one)])); eq([b.on('c', D), b.past('c', '2026-06-29')], [10700, null]);
});
await t('a bank that shortens its descriptions adds nothing twice', () => {
  ok(C.sameWords('Transfer Pat Harper', 'TRANSFER') && C.sameWords('Harper Orig', 'Harper Orig Pat Har') && C.sameWords('PRAIRIE POWER PAYM', 'Prairie Power Payment') && C.sameWords('Shop #12', 'shop  #12')); ok(!C.sameWords('Shop #1', 'Shop #12') && !C.sameWords('Corner Market 1', 'Corner Market 12') && !C.sameWords('Trans', 'Transfer') && !C.sameWords('', 'x') && !C.sameWords('Transfer to Pat', 'Transfer from Pat'));
  const D = '2026-06-01', R = (desc, amt = -7100) => ({ date: D, desc, amt }), S = (id, desc, x) => T(D, desc, -7100, 'chk', { id, seq: 1, ...x }), plan = (rows, existing) => { const p = I.planImport({ rows, acct: 'chk', existing, rules: [], cats: [] }); return [p.fresh.length, p.already, p.reworded.length, p.restore.length]; };
  const L = S('l', 'Transfer Pat Harper'), L2 = S('l2', 'Transfer Pat Harper'), s = S('s', 'Transfer', { batch: 'b', seq: 9, cat: '' });
  eq(plan([R('Transfer')], [L]), [0, 1, 1, 0]); eq(plan([R('Transfer Pat Harper')], [s]), [0, 1, 1, 0], 'either way round'); eq(plan([R('Transfer'), R('Transfer')], [L]), [1, 1, 1, 0], 'a second purchase is still new'); eq(plan([R('Transfer'), R('Transfer')], [L, L2]), [0, 2, 2, 0]);
  eq(plan([R('Transfer'), R('Transfer Pat Harper')], [L]), [1, 1, 0, 0], 'the exact one is matched first'); eq(plan([R('Transfer', -7101)], [L]), [1, 0, 0, 0]); eq(plan([{ ...R('Transfer'), date: '2026-06-02' }], [L]), [1, 0, 0, 0]); eq(plan([{ ...R('Transfer'), keep: true }], [L]), [1, 0, 0, 0]);
  eq(plan([R('Transfer')], [L, { ...s, del: true }]), [0, 1, 0, 0], 'a cleared copy is not offered back'); eq(plan([R('Transfer')], [{ ...L, del: true }]), [0, 0, 0, 1]); eq(plan([R('Transfer')], [{ ...s, del: true }]), [0, 0, 0, 1]); eq(plan([R('Transfer'), R('Transfer')], [L, { ...s, del: true }]), [1, 1, 0, 0]);
  eq(plan([R('Transfer')], [{ ...L, desc: 'Rent', date: '2026-07-01', k: I.txnKey(L) }]), [0, 1, 1, 0], 'edits do not matter');
  const pairs = x => C.copies(x).map(p => [p.keep.id, p.drop.id]); eq(pairs([s, L]), [['l', 's']]); eq(pairs([L, L2, s]), [['l', 's']]); eq(pairs([L, L2, s, { ...s, id: 's2' }]), [['l', 's'], ['l2', 's2']]); eq(pairs([L, { ...s, batch: undefined }]), [], 'two rows of one spreadsheet are two'); eq(pairs([L, { ...s, apart: true }]), []); eq(pairs([L, { ...s, del: true }]), []); eq(pairs([L, { ...s, desc: 'Cafe' }]), []);
  eq(pairs([{ ...L, cat: '' }, { ...s, cat: 'g' }]), [['s', 'l']], 'the one that is sorted stays'); eq(C.dropCopy({ ...L, cat: '' }, { ...s, cat: 'g', note: 'n' }), [{ id: 's', set: { del: true } }, { id: 'l', set: { cat: 'g', note: 'n' } }]); eq(C.dropCopy(L, s), [{ id: 's', set: { del: true } }]);
  const B = (x, bal) => ({ ...x, bal }), other = { ...s, desc: 'Online Move', cat: '' };
  eq(pairs([B(L, 900), B(other, 900)]), [['l', 's']], 'the same running balance is the same line, whatever it is called'); eq(pairs([B(L, 900), B(other, 800)]), []); eq(pairs([B(L, 900), other]), []); eq(pairs([B(L, 900), { ...B(other, 900), batch: undefined }]), []); eq(pairs([B(L, 900), { ...B(other, 900), apart: true }]), []);
  eq(pairs([B(L, 900), B({ ...L2, id: 'l3' }, 800), B(other, 800)]), [['l3', 's']], 'the balance picks between two');
  { const file = [B(R('Transfer Pat Harper'), 900), B(R('Transfer Pat Harper'), 800)], got = I.planImport({ rows: file, acct: 'chk', existing: [B(L, 800)], rules: [], cats: [] }); eq(got.fresh.map(t => t.bal), [900], 'of two alike, the one that is missing arrives'); eq(pairs([B(L, 800), { ...got.fresh[0], id: 'n', batch: 'b' }]), []); eq(pairs([B(L, 800), B({ ...L, id: 'n', batch: 'b' }, 800)]), [], 'two worded alike are two, even with one balance');
    eq(plan(file, [B(L, 800), { ...L2, bal: null }]), [0, 2, 0, 0]); eq(plan(file, [B(L, 700), B(L2, 600)]), [0, 2, 0, 0], 'balances that all moved do not matter'); eq(plan(file, [B(L, 800), B({ ...L2, del: true }, 900)]), [0, 1, 0, 1]); }
  eq(plan([B(R('Online Move'), 900)], [B(L, 900)]), [0, 1, 1, 0]); eq(plan([B(R('Online Move'), 800)], [B(L, 900)]), [1, 0, 0, 0]); eq(plan([R('Online Move')], [L]), [1, 0, 0, 0]); eq(plan([B(R('Online Move'), 900), B(R('Online Move'), 800)], [B(L, 900)]), [1, 1, 1, 0]); eq(plan([{ ...B(R('Online Move'), 900), keep: true }], [B(L, 900)]), [1, 0, 0, 0]);
  const v = V.review(household([rec('cat', { id: 'g', name: 'G', kind: 'expense' }), ...accts, L, s]), '2026-12-28'); eq(v.map(x => [x.txn.id, x.problem, x.copyOf.id]), [['s', true, 'l']], 'old copies show too, and only once');
});
await t('import plan: rules, category names, removed rows', () => {
  const old = T('2026-01-02', 'Cafe', -500, 'chk', { del: true }), rows = [{ date: '2026-01-02', desc: 'Cafe', amt: -500 }, { date: '2026-01-03', desc: 'Fuel stop', amt: -600, cat: 'groceries' }, { date: '2026-01-03', desc: 'Other', amt: -1, cat: 'Groceries' }];
  const p = I.planImport({ rows, acct: 'chk', existing: [old], rules: [{ id: 'r', pattern: 'fuel', match: 'contains', cat: 'gas', priority: 1 }], cats: [{ id: 'g', name: 'Groceries' }], seq: 10 });
  eq(p.restore, [old]); eq(p.already, 0); eq(p.fresh.map(f => [f.cat, f.seq]), [['gas', 11], ['g', 12]]);
  eq(I.planImport({ rows, acct: 'chk', existing: [old, ...p.fresh], rules: [], cats: [] }).fresh.length, 0, 'the same file twice adds nothing');
});

// ---------- rules, flags, review ----------
await t('rules', () => {
  const r = [{ id: 'a', pattern: 'market', match: 'contains', priority: 20, cat: 'g' }, { id: 'b', pattern: '^corner', match: 'regex', priority: 10, cat: 'x' }, { id: 'c', pattern: '(', match: 'regex', priority: 1 }, { id: 'd', pattern: 'zzz', match: 'exact', on: false }];
  eq(R.matchRule({ desc: 'Corner  MARKET 12', amt: -1 }, r).cat, 'x'); eq(R.matchRule({ desc: 'zzz', amt: -1 }, r), null);
  const s = R.ruleReport(r, [T('2026-01-01', 'Corner Market', -1), T('2026-01-02', 'Big Market', -1)]); eq([s.a.hits, s.a.shadowed, s.a.by.b, s.a.agree], [1, 1, 1, 1]);
  eq(R.replay(r, [T('2026-01-01', 'Corner Market', -1)]).map(x => x.cat), ['x']);
});
await t('rules with more than words', () => {
  const x = (desc, amt, acct = 'chk') => ({ desc, amt, acct }), rent = { id: 'a', pattern: 'transfer', match: 'contains', lo: 10000, hi: 10000, way: 'out', acct: 'chk', cat: 'rent', priority: 1 }, any = { id: 'b', pattern: 'transfer', match: 'contains', cat: 'move', priority: 2 }, all = [any, rent];
  const cat = t => (R.matchRule(t, all) || {}).cat; eq([cat(x('Transfer', -10000)), cat(x('Transfer', 10000)), cat(x('Transfer', -10001)), cat(x('Transfer', -10000, 'sav')), cat(x('Shop', -10000))], ['rent', 'move', 'move', 'move', undefined]);
  const f = (r, t) => R.fits({ match: 'contains', ...r }, t); ok(f({ pattern: 'costco', not: 'gas, Tire' }, x('COSTCO 12', -1))); ok(!f({ pattern: 'costco', not: 'gas, Tire' }, x('Costco  TIRE shop', -1))); ok(f({ pattern: 'costco', not: ' , ' }, x('costco', -1)));
  ok(f({ pattern: '', lo: 500 }, x('anything', -500)) && !f({ pattern: '', lo: 500 }, x('anything', -499)) && f({ hi: 500 }, x('refund', 20)), 'an amount alone is enough'); ok(!f({ pattern: '' }, x('a', -1)) && !f({ pattern: ' ', way: 'in' }, x('a', 1)), 'nothing to look for never matches'); ok(f({ pattern: 'a', lo: null, hi: null, way: '', acct: '', not: '' }, x('a', 0)));
  ok(R.narrower(rent, any) && !R.narrower(any, rent) && !R.narrower(any, { ...any, id: 'z' })); ok(R.narrower({ pattern: 'costco gas', match: 'contains' }, { pattern: 'costco', match: 'contains' })); ok(!R.narrower({ pattern: 'x', match: 'regex' }, { pattern: 'x', match: 'contains' })); ok(!R.narrower({ pattern: 'my shop', match: 'contains' }, { pattern: 'my', match: 'starts' })); ok(!R.narrower({ pattern: 'transfer', match: 'contains' }, { pattern: 'transfer', match: 'contains', not: 'fee' }));
  const at = (r, list) => R.placeFor({ match: 'contains', ...r }, list); eq([at({ pattern: 'new' }, all), at({ pattern: 'transfer' }, [rent, { ...any, pattern: 'other', priority: 5 }]), at({ pattern: 'transfer' }, [rent]), at({ pattern: 'new' }, [])], [0, 3, 11, 9]);
  ok(R.sameRule(rent, { ...rent, id: 'q', cat: 'z' }) && R.sameRule(any, { ...any, lo: null, way: '' }) && !R.sameRule(rent, any)); const s = R.ruleReport(all, [T('2026-01-01', 'Transfer', -10000), T('2026-01-02', 'Transfer', -5)]); eq([s.a.hits, s.b.hits, s.b.shadowed], [1, 1, 1]);
});
await t('review', () => {
  const cats = [rec('cat', { id: 'g', name: 'G', kind: 'expense' }), rec('cat', { id: 'p', name: 'P', kind: 'income' }), rec('cat', { id: 'x', name: 'X', kind: 'transfer' })], d = '2026-06-20';
  const h = household([...accts, ...cats, T(d, 'none', -1, 'chk', { cat: '' }), T('2026-02-01', 'old none', -2, 'chk', { cat: 'zz' }), T(d, 'split', -10, 'chk', { parts: [{ cat: 'g', amt: -4 }] }), T(d, 'inc', -3, 'chk', { cat: 'p' }), T(d, 'big', 60000), T(d, 'big ok', 70000, 'chk', { ok: true }), T(d, 'move', 50000, 'chk', { cat: 'x' }), T(d, 'card pay', 50000, 'card', { cat: 'x' }), T(d, 'twin a', -88), T(d, 'twin b', -88), T('2025-06-01', 'last year', -9, 'chk', { cat: '' })]);
  const r = V.review(h, '2026-06-25'); eq(r.filter(x => x.problem).map(x => x.txn.desc).sort(), ['inc', 'none', 'old none', 'split']); eq(r.filter(x => !x.problem).map(x => x.txn.desc).sort(), ['big', 'move', 'twin a', 'twin b']);
  eq(V.review(h, '2027-01-02').length, 0, 'a new year starts clean');
  const v = V.review(household([...accts, ...cats, rec('cat', { id: 'u', name: 'Uncategorized', kind: 'expense' }), T(d, 'whole', -9, 'chk', { cat: 'u', ok: true }), T(d, 'part', -9, 'chk', { parts: [{ cat: 'g', amt: -4 }, { cat: 'u', amt: -5 }] }), T(d, 'fine', -8)]), '2026-06-25'); eq(v.map(x => [x.txn.desc, x.why, x.problem]).sort(), [['part', 'Still in "Uncategorized"', true], ['whole', 'Still in "Uncategorized"', true]]);
  ok(['Uncategorised', ' No category', '??', 'Needs a category'].every(L.isPlaceholder) && !['Other', 'Other Income', 'Category', '', 'Unknown Lake Trip'].some(L.isPlaceholder));
});
await t('flags', () => {
  const h = household([rec('flag', { name: 'Coffee', patterns: ['cup', 'bean'], match: 'contains', yellow: 1000, red: 2000 }), T('2026-06-20', 'Corner Cup', -900), T('2026-06-21', 'Bean Bar', -300), T('2026-05-01', 'Bean Bar', -5000), T('2026-06-22', 'Bean refund', 100)]);
  const f = V.flagged(h, '2026-06-25')[0]; eq([f.total, f.on, f.red, f.hits.length], [1200, true, false, 2]);
});

await t('interest rates: yearly figures, comparisons, and empty is not zero', () => {
  const A = (id, kind, rate, cents, more) => [{ id, t: 'acct', name: id, kind, rate, ...more }, { id: 'b' + id, t: 'bal', acct: id, date: '2026-01-01', cents }], owe = { owed: true };
  const H = household([{ id: 'set', t: 'set' }, ...A('Check', 'checking', 0, 500000), ...A('Save', 'savings', 4, 1000000), ...A('Jar', 'cash', null, 20000), ...A('Store', 'card', 25, 100000, owe), ...A('Blue', 'card', 30, 200000, { ...owe, full: true }), ...A('Home', 'loan', 3, 10000000, owe), ...A('Lost', 'loan', undefined, 5000, owe), ...A('House', 'property', 9, 100), ...A('Fund', 'investment', null, 100), ...A('Old', 'savings', 5, 100, { closed: '2026-01-15' })]), r = rates(H, balances(H), '2026-02-01');
  eq(r.earn.map(x => [x.name, x.year]), [['Save', 40000], ['Check', 0]]); eq(r.cost.map(x => [x.name, x.year]), [['Blue', 0], ['Store', 25000], ['Home', 300000]]); eq([r.earned, r.paid], [40000, 325000]); eq(r.missing.map(x => x.name), ['Jar', 'Lost']);
  eq(r.notes, ['Each $1,000 in Save earns about $40 a year. In Check it earns about $0.', 'Each $1,000 owed on Store costs about $250 a year. The most your cash earns is about $40, in Save.', 'Of what you owe, Store costs the most for each dollar and Home the least.']);
  const f = factsText(H, buildReport(H, '2026-02-01'), '2026-02-01'); ok(f.includes('Store | $1,000.00 | 25% | costs about $250 a year') && f.includes('Blue | $2,000.00 | 30% | paid off every month') && f.includes('Rate not entered: Jar, Lost'));
  const bare = household([{ id: 'set', t: 'set' }, ...A('Jar', 'cash', null, 20000)]); ok(!factsText(bare, buildReport(bare, '2026-02-01'), '2026-02-01').includes('INTEREST RATES'));
});
await t('net worth carries on from the history when balances are typed days later', () => {
  const A = (id, cents, date, more) => [{ id, t: 'acct', name: id, kind: 'savings', ...more }, { id: 'b' + id, t: 'bal', acct: id, date, cents }], hist = { id: 'h', t: 'hist', month: '2026-12', days: { '01': [89000000, 0], 22: [90000000, 0] } }, set = { id: 'set', t: 'set' };
  const base = [set, hist, ...A('Check', 1000000, '2026-12-20', { kind: 'checking', live: true }), ...A('House', 70000000, '2026-12-28', { kind: 'property' }), ...A('Nest', 40000000, '2026-12-28'), ...A('Loan', 21000000, '2026-12-28', { owed: true }), ...A('Card', 50000, '2026-12-28', { owed: true, live: true }), { id: 'x', t: 'txn', date: '2026-12-26', desc: 'x', amt: -20000, acct: 'Card' }];
  const S = (recs, from, to) => { const h = household(recs); return Bal.netSeries(h, balances(h), from, to).map(p => p.net); };
  eq(S(base, '2026-12-22', '2026-12-28'), [90000000, 89970000, 89970000, 89970000, 89950000, 89950000, 89950000], 'no dip, and imported spending still counts');
  const r = buildReport(household(base), '2026-12-28', { since: '2026-12-24' }); eq([r.net.was, r.net.now], [89970000, 89950000]); eq(buildRecap(household(base), '2026-Q4', '2026-12-28').net.to, 89950000);
  const opened = base.concat(A('New', 500000, '2027-03-01')); eq(S(opened, '2027-02-28', '2027-03-01'), [89950000, 90450000], 'one opened later is not put into the past'); eq(S(opened, '2026-12-23', '2026-12-23'), [89970000]);
  const forgot = base.filter(r => r.id !== 'bNest').concat({ id: 'bNest', t: 'bal', acct: 'Nest', date: '2027-02-20', cents: 40000000 }); eq(S(forgot, '2027-01-15', '2027-01-15'), [89950000], 'one forgotten for weeks is');
  const fresh = [set, ...A('Check', 1000000, '2026-01-01', { kind: 'checking', live: true }), ...A('House', 70000000, '2026-12-28', { kind: 'property' })]; eq(S(fresh, '2026-11-28', '2026-12-28'), [71000000], 'a first evening of typing is not a windfall'); eq(buildReport(household(fresh), '2026-12-28').net.since, '');
  const bought = [set, ...A('Save', 10000000, '2026-01-01'), { id: 's2', t: 'bal', acct: 'Save', date: '2026-06-01', cents: 2000000 }, ...A('Home', 40000000, '2026-06-01', { kind: 'property' }), ...A('Mortgage', 32000000, '2026-06-01', { owed: true })]; eq(S(bought, '2026-05-31', '2026-06-01'), [10000000, 10000000], 'buying a house keeps the years before');
});
// ---------- reports, workbook, tasks, AI replies ----------
await t('quarter and year reports agree with each other and with the budget', () => {
  const X = (id, date, amt, cat, more) => ({ id, t: 'txn', date, desc: id, amt, cat, acct: 'a', ...more }), H = household([{ id: 'set', t: 'set' }, { id: 'a', t: 'acct', name: 'A', kind: 'checking', live: true }, { id: 'b', t: 'bal', acct: 'a', date: '2025-12-31', cents: 100000 }, { id: 'g', t: 'group', name: 'Home' }, { id: 'pay', t: 'cat', name: 'Pay', kind: 'income' }, { id: 'food', t: 'cat', name: 'Food', kind: 'expense', type: 'committed', group: 'g' }, { id: 'move', t: 'cat', name: 'Move', kind: 'transfer' },
    { id: 'p', t: 'plan', start: '2025-01-01', income: 1200000, surplus: 0, lines: { food: 10000 } }, X('old', '2025-01-01', -5000, 'food'), X('o4', '2025-11-01', -20000, 'food'), X('in', '2026-10-01', 90000, 'pay'), X('buy', '2026-10-02', -30000, 'food'), X('back', '2026-12-31', 4000, 'food'), X('shift', '2026-11-01', -50000, 'move'), X('loose', '2026-12-30', -1500, ''), X('jan', '2027-01-02', -100, 'food'), X('spring', '2026-02-01', -7000, 'food')]);
  const q = buildRecap(H, '2026-Q4', '2027-01-05'), y = buildRecap(H, '2026', '2027-01-05'), all = [1, 2, 3, 4].map(n => buildRecap(H, '2026-Q' + n, '2027-01-05'));
  eq([q.got, q.spent, q.kept, q.soFar, q.when], [90000, 27500, 62500, false, 'Oct 1, 2026 to Dec 31, 2026']); eq(q.months.map(m => [m.month, m.got, m.spent]), [['2026-10', 90000, 30000], ['2026-11', 0, 0], ['2026-12', 0, -2500]]);
  eq(all.reduce((n, r) => n + r.spent, 0), y.spent); ok(Math.abs(all.reduce((n, r) => n + r.plan.budget, 0) - y.plan.budget) <= 4); eq(y.plan.budget, 120000); eq(y.spent, B.budgetTable(H, 'year', '2026-12-31').spent);
  eq(q.past.map(p => [p.name, p.spent]), [['3rd quarter 2026', 0], ['4th quarter 2025', 20000]]); eq(q.moved, [{ name: 'Food', now: 26000, was: 20000 }]); eq(q.big.map(b => b.desc), ['buy', 'loose']); ok(q.notes.some(n => n.includes('no category'))); eq(q.net.to - q.net.from, 90000 - 30000 + 4000 - 50000 - 1500);
  const part = buildRecap(H, '2026-Q4', '2026-10-31'); ok(part.soFar && part.past[1].name.endsWith('by this point')); eq([part.past[1].spent, part.spent], [0, 30000]); eq(buildRecap(H, '2025', '2027-01-05').past, [], 'nothing earlier to compare with');
  eq(due(H, '2027-01-05'), ['2026', '2026-Q4']); eq(due(H, '2027-01-01'), []); eq(due(H, '2027-04-02'), []); eq(due(H, '2027-04-10'), ['2027-Q1']); eq(periods(H, '2027-01-05').slice(0, 4).map(p => p.key), ['2027', '2027-Q1', '2026', '2026-Q4']); eq(span('2028-Q1').to, '2028-03-31'); ok(!isKey('2026-Q5') && !isKey('x') && !isKey(undefined));
});
await t('reports', () => {
  const h = household([...accts, rec('cat', { id: 'g', name: 'Groceries', kind: 'expense' }), T('2026-01-05', 'A', -500), T('2026-02-05', 'A', -700), T('2026-02-06', 'A', 200)]);
  const r = runReport(h, { rows: 'cat', cols: 'month', from: '2026-01-01', to: '2026-02-28', show: 'spent' }); eq(r.rows, [{ name: 'Groceries', cells: [500, 500], total: 1000 }]);
  eq(csv([['=SUM(A1)', -5, 'a,"b"']]), "'=SUM(A1),-5,\"a,\"\"b\"\"\"");
});
await t('workbook there and back', async () => {
  const b = X.writeWorkbook([{ name: 'A & B', rows: [['Date', 'Amt'], ['2026-01-01 <x>', -12.5], ['', 3]] }, { name: 'Two', rows: [['z']] }]), w = await X.openWorkbook(await b.arrayBuffer());
  eq(w.names, ['A & B', 'Two']); eq(await w.sheet('A & B'), [['Date', 'Amt'], ['2026-01-01 <x>', -12.5], ['', 3]]);
  let threw = ''; await X.openWorkbook(new ArrayBuffer(50)).catch(e => { threw = e.message; }); ok(/not an Excel/.test(threw));
});
await t('tasks: same advice in new words is not added twice', () => {
  ok(alike('Call the water company about the $41 increase on the May bill.', 'Call water company about the $38.20 increase on May bill')); ok(!alike('Call the water company', 'Move $150 from vacation savings'));
  const k = budgetTasks([newTask('Pay the dentist', 1, 'u', '2026-06-01', '2026-06-01T10:00:00Z'), { task: 'mine', notes: '' }, { task: 'Old', notes: 'from budget report 2026-05-01', doneDates: { '2026-05-02': true } }], '2026-06-05', D.addDays);
  eq(k, { open: ['Pay the dentist'], done: [] }); eq(freshActions(['Pay the dentist!', 'Buy tires', 'Buy new tires'], k.open), ['Buy tires']);
});
await t('AI replies', () => {
  const r = (text, stop) => nextTry({ stop_reason: stop || 'end_turn', content: [{ type: 'thinking' }, { type: 'text', text }] }, { max_tokens: 8000 });
  eq(r('{"summary":"Fine.","actions":["a","b","c","d"]}').ok.actions.length, 3); eq(r('', 'max_tokens').body.max_tokens, 16000); ok(r('nope').error); ok(r('x', 'refusal').error);
});

await t('speed: 100,000 transactions', () => {
  const big = Array.from({ length: 100000 }, (_, i) => ({ t: 'txn', id: 'b' + i, date: D.addDays('2010-01-01', i % 6000), desc: 'm' + i % 900, amt: -i % 9000, acct: 'chk', cat: 'c' + i % 60, seq: i }));
  const s = performance.now(), h = household([...accts, ...ent, ...big]), b = Bal.balances(h); L.netByCat(h.txns, '2026-01-01', '2026-12-31'); I.settle(big.slice(0, 500), big); Bal.netSeries(h, b, '2025-06-01', '2026-06-01'); V.review(h, '2026-06-01');
  const ms = Math.round(performance.now() - s); console.log('  100k rows: household, year totals, duplicates, a year of net worth, review:', ms, 'ms'); ok(ms < 3000);
});
// ---------- subscriptions ----------
const subsOf = (list, today = '2026-06-20', extra = []) => findSubs(household([{ id: 'ck', t: 'acct', name: 'Checking', kind: 'checking' }, { id: 'cd', t: 'acct', name: 'Card', kind: 'card' }, { id: 'xf', t: 'cat', name: 'Transfer', kind: 'transfer' }, ...list.map((x, i) => ({ id: 's' + i, t: 'txn', del: false, seq: i, acct: 'cd', cat: '', date: x[0], desc: x[1], amt: x[2], ...x[3] })), ...extra]), today);
const each = (days, desc, amt, more) => days.map(d => [d, desc, amt, more]), MO = ['2026-01-05', '2026-02-05', '2026-03-05', '2026-04-06', '2026-05-05', '2026-06-05'];
await t('subscriptions: steady ones found, shopping and transfers left alone', () => {
  const r = subsOf([...each(MO, 'NETFLIX.COM 8662', -1549), ...MO.map((d, i) => [d, 'CORNER MARKET', -[4100, 9900, 2200, 7300, 15000, 800][i]]), ...each(MO, 'CARD PAYMENT', -5000, { cat: 'xf' }), ...each(['2024-06-11', '2025-06-12', '2026-06-11'], 'DOMAIN HOST', -2400), ...each(MO.slice(0, 3), 'OLD APP', -500)]);
  eq(r.list.map(s => [s.payee, s.every, s.amt, s.sub]), [['netflix com', 'month', 1549, true], ['domain host', 'year', 2400, true]]); eq([r.yearly, r.alerts.length], [1549 * 12 + 2400, 0]);
});
await t('subscriptions: a price rise, a second plan and a charge after cancelling', () => {
  const up = subsOf(MO.map((d, i) => [d, 'SPOTIFY', i < 4 ? -999 : -1199])); eq(up.alerts.map(a => [a.type, a.date]), [['up', '2026-05-05']]); ok(up.alerts[0].text.includes('$24.00 more a year'));
  eq(subsOf(MO.map((d, i) => [d, 'SPOTIFY', i < 4 ? -999 : -1199]), '2026-06-20', [{ id: up.list[0].id, t: 'sub', del: false, ok: '2026-06-01' }]).alerts.length, 0);
  eq(subsOf([...each(MO, 'HULU', -999), ...each(MO, 'HULU', -999, { acct: 'ck' })]).alerts.map(a => a.type), ['twice']);
  eq(subsOf([...each(MO, 'HULU', -999), ...each(MO, 'HULU', -1799)]).alerts.map(a => a.type), ['twice']);
  const gym = each(MO, 'TOWN GYM', -2500), id = subsOf(gym).list[0].id, st = c => { const r = subsOf(gym, '2026-06-20', [{ id, t: 'sub', del: false, cancelled: c }]); return [r.list[0].state, r.alerts.map(a => a.type).join()]; };
  eq(st('2026-05-20'), ['charging', 'charging']); eq(st('2026-06-10'), ['waiting', '']); eq(subsOf(gym, '2026-08-01', [{ id, t: 'sub', del: false, cancelled: '2026-06-10' }]).list[0].state, 'stopped'); eq(subsOf(gym, '2026-08-01').list.length, 0);
});
await t('the month by month and day by day figures match the ledger', () => {
  const h2 = household([{ id: 'g', t: 'group', name: 'Food' }, { id: 'c', t: 'cat', name: 'Food', kind: 'expense', group: 'g' }, { id: 'i', t: 'cat', name: 'Pay', kind: 'income' }, ...[['2026-05-31', -700, 'c'], ['2026-06-01', -500, 'c'], ['2026-06-03', 200, 'c'], ['2026-06-03', 9000, 'i'], ['2026-06-04', -50, '']].map((x, i) => ({ id: 'q' + i, t: 'txn', del: false, date: x[0], desc: 'x', amt: x[1], cat: x[2], acct: 'a', seq: i }))]);
  eq(trend(h2, 2, '2026-06-05'), [{ month: '2026-05', got: 0, spent: 700, groups: { g: 700 } }, { month: '2026-06', got: 9000, spent: 350, groups: { g: 300, none: 50 } }]); eq(pace(h2, '2026-06', '2026-06-05'), [500, 500, 300, 350, 350]);
});
// ---------- cards and colors ----------
await t('a saved layout survives new cards, removed cards and nonsense', () => {
  const first = { top: ['a'], left: ['b', 'c'], right: ['d'] }, ids = ['a', 'b', 'c', 'd', 'e'];
  eq(settle(null, first, ids), { top: ['a'], left: ['b', 'c'], right: ['d'], bottom: [], off: ['e'] });
  eq(settle({ left: ['c', 'gone', 'c', 'e'], off: ['a'], right: 'x' }, first, ids), { top: [], left: ['c', 'e', 'b'], right: ['d'], bottom: [], off: ['a'] });
  const l = settle(null, first, ids), Z = ['top', 'left', 'right', 'bottom']; eq(place(l, 'd', 'left', 'c').left, ['b', 'd', 'c']); eq(place(l, 'b', 'left').left, ['c', 'b']);
  eq(nudge(l, 'c', -1, Z).left, ['c', 'b']); eq([nudge(l, 'c', 1, Z).right, nudge(l, 'c', 1, Z).left], [['c', 'd'], ['b']]); eq(nudge(l, 'b', -1, Z).top, ['a', 'b']); eq(nudge(l, 'a', -1, Z), l);
});
await t('words stay readable in every color, light and dark', () => {
  let n = 0; for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) for (const dark of [false, true]) {
    const a = '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join(''), p = palette(a, dark), on = [p.page, p.card, p.field, p.pick], least = (c, list, want) => list.forEach(s => ok(contrast(c, s) >= want, `${a} ${dark} ${c} on ${s}: ${contrast(c, s).toFixed(2)}`));
    least(p.ink, on, 7); for (const k of ['soft', 'link', 'bad', 'warn']) least(p[k], on, 4.5); least(p['on-deep'], [p.deep], 7); least(p['on-deep-soft'], [p.deep], 4.5); least(p.bar, [p.card], 3); least(p.two, [p.card], 3); least(p.edge, [p.card, p.field], 3); n++;
  } eq(n, 432);
});
await t('the daily update lists open accounts, and is due until it is done', () => {
  const at = '2026-12-30T15:00:00.000Z', base = [{ id: 'set', t: 'set', timezone: 'America/Chicago' }, { id: 'a', t: 'acct', name: 'Bank', live: true, order: 0 }, { id: 'b', t: 'acct', name: 'Jar', order: 1 }, { id: 'c', t: 'acct', name: 'House', quiet: true, order: 2 }, { id: 'd', t: 'acct', name: 'Gone', closed: '2026-01-01', order: 3 }, { id: 'x', t: 'txn', acct: 'a', date: '2026-12-27', amt: -5, batch: '2026-12-28T15:00:00.000Z' }, { id: 'y', t: 'bal', acct: 'b', date: '2026-12-20', cents: 500 }];
  const run = (...more) => { const h = household([...base, ...more]), b = balances(h); return [dailyList(h, b, '2026-12-30').filter(x => x.due).map(x => [x.acct.id, x.file, x.done, x.through, x.last]), dailyDue(h, b, '2026-12-30')]; };
  eq(run(), [[['a', true, false, '2026-12-27', '2026-12-28'], ['b', false, false, '', '2026-12-20']], true]);
  eq(run({ id: 'z', t: 'txn', acct: 'a', date: '2026-12-29', amt: -5, batch: at }, { id: 'w', t: 'bal', acct: 'b', date: '2026-12-30', cents: 700 }), [[['a', true, true, '2026-12-29', '2026-12-30'], ['b', false, true, '', '2026-12-30']], false]);
  eq(run({ ...base[0], dailyDone: '2026-12-30' })[1], false); eq(run({ ...base[0], dailyDone: '2026-12-29' })[1], true); eq(run({ ...base[0], daily: false })[1], false);
});
await t('an account comes up as often as it is set to, in the household\'s own order', () => {
  eq([comesUp('week', '2026-12-28'), comesUp('two', '2026-12-28'), comesUp('month', '2026-01-31'), comesUp('quarter', '2026-11-30'), comesUp('month', '2026-12-15')], ['2027-01-04', '2027-01-11', '2026-02-28', '2027-02-28', '2027-01-15']);
  const at = (every, last, asked, today) => { const h = household([{ id: 'set', t: 'set', dailyOrder: ['z', 'b'] }, { id: 'a', t: 'acct', name: 'A', live: true, order: 0 }, { id: 'b', t: 'acct', name: 'B', every, asked, order: 1 }, { id: 'z', t: 'acct', name: 'Z', every: 'never', order: 2 }, { id: 'y', t: 'bal', acct: 'b', date: last, cents: 1 }]); return dailyList(h, balances(h), today).map(x => x.acct.id + (x.due ? '+' : '-')).join(' '); };
  eq(at('week', '2026-12-20', undefined, '2026-12-26'), 'z- b- a+'); eq(at('week', '2026-12-20', undefined, '2026-12-27'), 'z- b+ a+'); eq(at('month', '2026-11-01', '2026-12-20', '2026-12-30'), 'z- b- a+', 'skipped this time'); eq(at('month', '2026-11-01', null, '2026-12-30'), 'z- b+ a+');
});
await t('the email lists accounts under their headings, largest first, and every list adds up', () => {
  let at = 0; const D = '2026-12-31', A = (id, kind, cents, more) => [rec('acct', { id, name: id, kind, order: at++, ...more }), ...(cents === null ? [] : [rec('bal', { acct: id, date: D, cents })])];
  const h = household([...A('Small', 'savings', 120, { quick: true }), ...A('Main', 'checking', 50000, { quick: true, live: true }), ...A('Big', 'savings', 900000), ...A('Trip', 'savings', 70000, { quick: true, group: 'Trips' }), ...A('Trip card', 'card', 20000, { owed: true, group: 'Trips' }), ...A('Nil', 'savings', 0), ...A('New', 'savings', null), ...A('Gold', 'card', 3000, { owed: true }), ...A('Blue', 'card', 8000, { owed: true }), ...Array.from({ length: 11 }, (_, i) => A('I' + i, 'investment', 100 * (i + 1))).flat()]), r = buildReport(h, D, { url: 'x' }), g = Object.fromEntries(r.where.map(x => [x.name, x]));
  eq(r.where.map(x => x.name), ['Savings', 'Checking', 'Trips', 'Credit cards', 'Investments']); eq(g.Savings.rows.map(x => x.name), ['Big', 'Small']); eq(g['Credit cards'].rows.map(x => x.cents), [8000, 3000]); eq([g['Credit cards'].total, g.Trips.total, r.empty], [11000, 50000, 1]);
  eq(g.Investments.rows.length, 9); eq(g.Investments.rows[8], { name: '3 smaller ones', cents: 600, note: '' }); eq(g.Investments.total, 6600);
  const m = renderEmail(r); ok(m.text.includes('Savings: $9,001.20\n  Big: $9,000.00\n  Small: $1.20') && m.text.includes('1 account at zero left out.') && m.html.indexOf('>Big<') < m.html.indexOf('>Small<'));
});
await t('bank and market holidays match the published calendars', () => {
  const week = (f, y) => { const out = []; for (let d = `${y}-01-01`; d < `${y + 1}`; d = addDays(d, 1)) if (!/^S/.test(weekday(d)) && f(d)) out.push(d.slice(5)); return out.join(' '); };
  // Federal Reserve, 2026 to 2030.
  eq([2026, 2027, 2028, 2029, 2030].map(y => week(bankClosed, y)), ['01-01 01-19 02-16 05-25 06-19 09-07 10-12 11-11 11-26 12-25', '01-01 01-18 02-15 05-31 07-05 09-06 10-11 11-11 11-25', '01-17 02-21 05-29 06-19 07-04 09-04 10-09 11-23 12-25', '01-01 01-15 02-19 05-28 06-19 07-04 09-03 10-08 11-12 11-22 12-25', '01-01 01-21 02-18 05-27 06-19 07-04 09-02 10-14 11-11 11-28 12-25']);
  // New York Stock Exchange, 2027 to 2029.
  eq([2027, 2028, 2029].map(y => week(marketClosed, y)), ['01-01 01-18 02-15 03-26 05-31 06-18 07-05 09-06 11-25 12-24', '01-17 02-21 04-14 05-29 06-19 07-04 09-04 11-23 12-25', '01-01 01-15 02-19 03-30 05-28 06-19 07-04 09-03 11-22 12-25']);
});
await t('an account rests while its bank or market is closed, and one that was missed keeps asking', () => {
  // Friday January 1, 2027 is a holiday, then a weekend.
  const at = (kind, last) => ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05'].map(d => (still(kind, last, d) ? '-' : '+')).join('');
  eq([at('checking', '2026-12-31'), at('checking', '2027-01-01'), at('investment', '2027-01-01'), at('card', '2027-01-01'), at('loan', '2027-01-01'), at('checking', '')], ['+++++', '+---+', '+---+', '+++++', '+++++', '+++++']);
  eq([still('investment', '2027-03-26', '2027-03-27'), still('savings', '2027-03-26', '2027-03-27'), still('health', '2027-03-26', '2027-03-27'), still('checking', '2027-10-11', '2027-10-12'), still('retirement', '2027-10-11', '2027-10-12')], [true, false, false, true, false]);
  const h = o => household([{ id: 'set', t: 'set', timezone: 'America/Chicago', ...o }, { id: 'a', t: 'acct', name: 'A', kind: 'checking', live: true, asked: '2027-01-02' }, { id: 'b', t: 'acct', name: 'B', kind: 'investment' }, { id: 'y', t: 'bal', acct: 'b', date: '2027-01-02', cents: 1 }]), due = o => dailyDue(h(o), balances(h(o)), '2027-01-03');
  eq([due({}), due({ closures: false })], [false, true]); eq(dailyList(h({}), balances(h({})), '2027-01-02').map(x => [x.due, x.closed]), [[true, false], [true, false]]);
});
done('core');
