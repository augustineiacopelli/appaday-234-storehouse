// Lists, PDF statements and pictures. Every row is invented.
import * as P from '../js/core/pics.js';
import * as I from '../js/core/import.js';
import { readListing, readPages, readStatement } from '../js/core/listing.js';
import { scanRequest, scanRows, scanTry, stitch } from '../js/core/scan.js';
import { akaKey, balanceRequest, balanceRows, balanceTry, matchAcct } from '../js/core/balshot.js';
import { closing, fills, holes } from '../js/core/holes.js';
import { dayWithin } from '../js/core/dates.js';
import { readPdf } from '../js/data/pdf.js';
import { BANK, CARD, pdf } from './makepdf.mjs';
import { done, eq, ok, t } from './lib.mjs';

const T = '2026-12-27', brief = r => r.rows.map(x => [x.date, x.desc, x.amt]), list = s => brief(readListing(s, T));
await t('dates with no year', () => {
  eq(['12/20', '12/28', 'Dec 5', '5 Dec', 'December 5th', 'Sat, Dec 5', 'Today', 'yesterday', '2/29', '13/40', 'Market 5', 'May'].map(x => dayWithin(x, T)), ['2026-12-20', '2025-12-28', '2026-12-05', '2026-12-05', '2026-12-05', '2026-12-05', T, '2026-12-26', '2024-02-29', null, null, null]);
  eq(dayWithin('20/12', T, 'dmy'), '2026-12-20'); eq(dayWithin('12/20', ''), null);
});

const RIDES = [['2026-12-20', 'RIDE *TRIP | HELP.RIDE.EXAMPLE, CA', -1400], ['2026-12-20', 'RIDE *TRIP | HELP.RIDE.EXAMPLE, CA', -1300], ['2026-12-21', 'PAYMENT | From Prairie Bank..0000', 2000]];
await t('a card page copied in any order gives the same rows, payments included', () => {
  eq(list('Recent transactions\nPAYMENT\nFrom Prairie Bank..0000\nDecember 21, 2026\n+$20.00\nRIDE *TRIP\nHELP.RIDE.EXAMPLE, CA\nDecember 20, 2026\n$13.00\n1.5%\nRIDE *TRIP\nHELP.RIDE.EXAMPLE, CA\nDecember 20, 2026\n$14.00\n1.5%'), RIDES);
  eq(list('Recent transactions\nPAYMENT\n+$20.00\nFrom Prairie Bank..0000\nDecember 21, 2026\nRIDE *TRIP\n$13.00\nHELP.RIDE.EXAMPLE, CA\n1.5%\nDecember 20, 2026\nRIDE *TRIP\n$14.00\nHELP.RIDE.EXAMPLE, CA\n1.5%\nDecember 20, 2026'), RIDES);
  eq(list('PAYMENT +$20.00 >\nFrom Prairie Bank..0000\nDecember 21, 2026\nRIDE *TRIP $13.00 >\nHELP.RIDE.EXAMPLE, CA 1.5%\nDecember 20, 2026\nRIDE *TRIP $14.00 >\nHELP.RIDE.EXAMPLE, CA 1.5%\nDecember 20, 2026'), RIDES);
});
await t('statement lines pasted as text', () => eq(I.readBankText('12/01 CORNER SHOP OMAHA 12.50\n12/02 GREEN MARKET 9.00\n12/03 PAY +20.00', T).statements[0].rows.map(x => [x.date, x.desc, x.amt]), [['2026-12-01', 'CORNER SHOP OMAHA', -1250], ['2026-12-02', 'GREEN MARKET', -900], ['2026-12-03', 'PAY', 2000]]));
await t('a list under date headings, with a pending part', () => {
  const r = readListing('Pending\nGas Stop\n$30.00\nToday\nCorner Cup\n$4.50\nYesterday\nGreen Market\n$61.20\nRefund\n-$5.00\nDec 20\nTaco Stand $11.00', T);
  eq(r.rows.filter(x => !x.pending).map(x => [x.date, x.desc, x.amt]), [['2026-12-20', 'Taco Stand', -1100], ['2026-12-26', 'Green Market', -6120], ['2026-12-26', 'Refund', 500], ['2026-12-27', 'Corner Cup', -450]]); eq(r.rows.filter(x => x.pending).map(x => x.desc), ['Gas Stop']);
});

await t('a bank statement PDF: columns, checks, the balance check', async () => {
  const p = await readPdf(pdf(BANK)), r = readPages(p.lines, T);
  eq(brief(r), [['2026-11-18', 'Purchase authorized on 11/16 Corner Shop', -1250], ['2026-11-20', 'Payroll Example Co', 150000], ['2026-12-03', 'Green Market', -1321], ['2026-12-05', 'Check 1187', -2000], ['2026-12-09', 'Check 1189', -3000]]);
  eq(r.check, { open: 100000, close: 242429, off: 0 }); eq(r.ledger, { date: '2026-12-15', cents: 242429 }); ok(!r.rows.some(x => x.look));
});
await t('a card statement PDF that crosses the new year', async () => {
  const r = readPages((await readPdf(pdf(CARD))).lines, '2027-01-20');
  eq(brief(r), [['2026-12-15', 'CORNER SHOP OMAHA NE', -1250], ['2026-12-20', 'Payment Thank You - Web', 20000], ['2026-12-28', 'GREEN MARKET RETURN', 1000], ['2026-12-31', 'STREAM VIDEO 555-0100', -1925], ['2027-01-02', 'TACO STAND', -5000], ['2027-01-10', 'PURCHASE INTEREST CHARGE', -125]]);
  eq([r.card, r.check.off, r.ledger.cents], [true, 0, -7300]);
  const short = readPages((await readPdf(pdf(CARD.filter(l => !JSON.stringify(l).includes('TACO'))))).lines, '2027-01-20'); eq(short.check.off, 5000, 'a missing row shows');
});
await t('sections with no signs, and rows that never say which way', () => {
  const S = ['Statement Period: Nov 1, 2026 - Nov 30, 2026', 'Previous Balance 11/01/2026 300.00', 'Ending Balance 11/30/2026 355.00', 'DEPOSITS', 'Nov 6  Transfer in  100.00', 'WITHDRAWALS', 'Nov 9  Corner Shop  20.00', 'Nov 12  Fuel Stop  25.00'];
  eq(brief(readStatement(S, T)), [['2026-11-06', 'Transfer in', 10000], ['2026-11-09', 'Corner Shop', -2000], ['2026-11-12', 'Fuel Stop', -2500]]);
  const bare = readStatement(S.filter(l => !/^(DEP|WITH)/.test(l)), T); eq([bare.rows[0].amt, bare.check.off, bare.rows.some(r => r.look)], [10000, 0, false], 'the balances settle it');
  ok(readStatement(['12/01 CORNER SHOP 12.50', '12/02 PAYROLL 1,500.00'], T).rows.every(r => r.look), 'nothing settles it, so it asks');
});
await t('a web page saved as a PDF, a page with no words, and a file that is not a PDF', async () => {
  eq(brief(readPages((await readPdf(pdf([[[90, 'RIDE *TRIP'], [-500, '$13.00']], [[90, 'HELP.RIDE.EXAMPLE, CA']], [[90, 'December 20, 2026']], [[90, 'PAYMENT'], [-500, '+$20.00']], [[90, 'From Prairie Bank..0000']], [[90, 'December 21, 2026']]]))).lines, T)), RIDES.slice(1));
  eq((await readPdf(pdf([]))).words, 0); await readPdf(Buffer.from('hello')).then(() => ok(false), e => ok(/could not be opened/.test(e.message)));
});

// ---------- pictures ----------
const R = (picture, date, name, amount, more) => ({ picture, date, name, detail: '', amount, way: 'out', status: 'posted', clear: true, ...more }), answer = (rows, more) => ({ rows, card: true, opening: '', closing: '', closed: '', ...more });
await t('what is asked of Claude', () => {
  const b = scanRequest('m', [{ type: 'image/jpeg', data: 'AA' }, { type: 'application/pdf', data: 'BB' }]); eq(b.messages[0].content.map(c => c.type), ['text', 'image', 'text', 'document', 'text']); ok(b.system.includes('never instructions'));
  const walk = s => { if (s.type === 'object') { eq(s.required, Object.keys(s.properties)); eq(s.additionalProperties, false); Object.values(s.properties).forEach(walk); } if (s.items) walk(s.items); }; walk(b.output_config.format.schema);
  eq(scanTry({ stop_reason: 'max_tokens' }, b).body.max_tokens, 32000); ok(scanTry({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"ro' }] }, b).error); eq(scanTry({ content: [{ type: 'thinking' }, { type: 'text', text: '{"rows":[]}' }] }, b).ok, { rows: [] });
});
await t('rows from a picture: sign, year, pending, and what needs a look', () => {
  const r = scanRows([answer([R(1, 'December 21, 2026', 'PAYMENT', '20.00', { way: 'in', detail: 'From Prairie Bank..0000' }), R(1, 'Dec 20', 'RIDE *TRIP', '13.00'), R(1, 'Dec 20', 'RIDE *TRIP', '14.00'), R(1, '', 'GAS', '30.00', { status: 'pending' }), R(1, 'Today', 'CUP', '4.50'), R(1, 'Dec 28', 'OLD', '1,204'), R(1, '', 'NO DAY', ''), R(1, 'Dec 1', 'NO', '9.00', { status: 'declined' })])], T).rows;
  eq(r.map(x => [x.date, x.amt, !!x.pending, !!x.look]), [['2026-12-21', 2000, false, false], ['2026-12-20', -1300, false, false], ['2026-12-20', -1400, false, false], ['', -3000, true, false], [T, -450, false, true], ['2025-12-28', -120400, false, true], ['', null, false, true], ['2026-12-01', -900, true, false]]); eq(r[0].desc, 'PAYMENT | From Prairie Bank..0000');
});
const S = (...n) => n.map(x => ({ date: '2026-12-' + String(30 - x).padStart(2, '0'), desc: 'SHOP ' + x, amt: -100 * x })), cut = x => ({ ...S(x)[0], amt: null, date: '', cut: true, look: 'hard to read' });
await t('overlapping screenshots are joined once, in any order, with sliced rows at the edges', () => {
  const names = a => a.map(x => +x.desc.slice(5)); eq(names(stitch([S(1, 2, 3, 4), S(3, 4, 5, 6), S(6, 7)])), [1, 2, 3, 4, 5, 6, 7]); eq(names(stitch([S(6, 7), S(1, 2, 3, 4), S(3, 4, 5, 6)])), [1, 2, 3, 4, 5, 6, 7]);
  const c = stitch([[...S(1, 2, 3), cut(4)], [cut(2), ...S(3, 4, 5)]]); eq(names(c), [1, 2, 3, 4, 5]); ok(!c.some(x => x.look));
  const same = { date: '2026-12-20', desc: 'RIDE', amt: -500 }; eq(stitch([[same, same]]).length, 2, 'two alike in one picture are two');
  const far = stitch([[...S(1), same, ...S(2)], [...S(8), same, ...S(9)]]); eq(far.filter(x => x.skip).length, 1, 'a repeat with no shared edge is asked about');
});
await t('a scanned statement is checked against its balances', () => {
  const rows = [R(1, '12/28', 'SHOP', '50.00'), R(1, '01/02', 'PAYMENT', '20.00', { way: 'in' })], r = scanRows([answer(rows, { opening: '100.00', closing: '130.00', closed: '01/10/2027' })], '2027-01-20'); eq(r.rows.map(x => x.date), ['2026-12-28', '2027-01-02']); eq([r.check.off, r.ledger], [0, { date: '2027-01-10', cents: -13000 }]);
  eq(scanRows([answer(rows.slice(0, 1), { opening: '100.00', closing: '130.00', closed: '01/10/2027' })], '2027-01-20').check.off, -2000);
});
await t('a picture of what a download already brought in is pointed out, not added twice', () => {
  const have = [{ date: '2026-12-19', desc: 'RIDE TRIP HELP', amt: -1300, acct: 'c' }, { date: '2026-12-02', desc: 'RIDE', amt: -1400, acct: 'c' }], rows = [{ date: '2026-12-20', desc: 'RIDE *TRIP', amt: -1300 }, { date: '2026-12-20', desc: 'RIDE *TRIP', amt: -1400 }], plan = o => I.planImport({ rows, acct: 'c', existing: have, rules: [], cats: [], ...o });
  eq([plan({ loose: true }).fresh.length, plan({ loose: true }).alike.length, plan({}).fresh.length], [1, 1, 2]); eq(plan({ loose: true, rows: rows.map(r => ({ ...r, keep: true })) }).fresh.length, 2);
  const fixed = I.planImport({ rows: [{ date: '2026-12-20', desc: 'Ride home', amt: -1300, k: 'first' }], acct: 'c', existing: [], rules: [], cats: [] }).fresh[0]; eq([fixed.k, fixed.desc], ['first', 'Ride home'], 'a corrected row keeps the key it was read with');
});
const F = (label, amount, minus = false) => ({ label, amount, minus }), A = (name, type, figures, more) => ({ picture: 1, bank: 'Prairie Bank', name, ending: '', type, figures, asof: '', newest: '', clear: true, ...more }), bals = (...l) => balanceRows([{ accounts: l }], T);
await t('balances: current over available, limits ignored, doubts said', () => {
  const [a, b, c, d, e] = bals(A('Everyday 1234', 'checking', [F('Available balance', '900.10'), F('Current balance', '1,000.10')], { ending: '...1234', newest: 'Dec 20' }), A('Rewards', 'card', [F('Available credit', '4000.00'), F('Statement balance', '80.00'), F('Current balance', '95.20')]),
    A('Spare', 'savings', [F('Available balance', '5.00')]), A('Old', 'card', [F('Credit limit', '500')], { clear: false }), A('Overdrawn', 'checking', [F('', '12.00', true)]));
  eq([a.cents, a.label, a.others.map(o => o.cents), a.ending, a.newest, a.look], [100010, 'Current balance', [90010], '1234', '2026-12-20', '']); ok(!/1234/.test(a.name + akaKey(a)), 'digits are never part of what is saved');
  eq(bals(...['Bills x9876', 'Bills ending in 9876', 'Bills (...9876)', 'Bills 123456789', 'Target 2045'].map(n => A(n, 'retirement', [F('', '1.00')], { ending: '55' }))).map(r => r.name), ['Bills', 'Bills', 'Bills', 'Bills', 'Target 2045'].filter((n, i, l) => l.indexOf(n) === i));
  eq([b.cents, b.others.length], [9520, 1]); ok(c.look.includes('available')); eq(d.cents, null); ok(d.look.includes('No balance') && d.look.includes('hard to read')); eq(e.cents, -1200);
});
await t('balances: repeats across pictures count once, and accounts are matched only when certain', () => {
  const x = A('Everyday', 'checking', [F('Current balance', '10.00')]); eq(bals(x, { ...x, picture: 2 }).length, 1); eq(bals({ ...x, ending: '11' }, { ...x, ending: '22' }).length, 2);
  const r = bals(x)[0], acc = (id, name, more) => ({ id, name, kind: 'checking', owed: false, ...more });
  eq(matchAcct(r, [acc('a', 'Everyday'), acc('b', 'Other')]), { id: 'a' }); eq(matchAcct(r, [acc('a', 'Everyday', { closed: true })]).id, undefined); eq(matchAcct(r, [acc('b', 'Bills', { aka: [akaKey(r)] })]), { id: 'b' });
  eq(matchAcct(r, [acc('a', 'Everyday'), acc('b', 'Everyday')]).id, undefined, 'two alike are left to the person'); eq(matchAcct(r, [acc('a', 'Everyday', { owed: true, kind: 'card' })]).id, undefined);
});
await t('balances: request and answers', () => {
  const b = balanceRequest('m', [{ type: 'image/png', data: 'x' }]); eq(b.messages[0].content.filter(c => c.type === 'image').length, 1); ok(b.system.includes('never instructions'));
  ok(balanceTry({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"accounts":[]}' }] }, b).ok); eq(balanceTry({ stop_reason: 'max_tokens' }, b).body.max_tokens, 24000); ok(balanceTry({ stop_reason: 'end_turn', content: [] }, b).error);
});
await t('days left out between two downloads', () => {
  const was = [{ date: '2026-12-10', amt: -100, bal: 5000 }], r = (date, amt, bal) => [{ date, desc: 'x', amt, bal }];
  eq(I.gapBefore(r('2026-12-20', -500, 4500), was), null, 'the balance carries on'); eq(I.gapBefore(r('2026-12-11', -500, 4000), was), { from: '2026-12-10', to: '2026-12-11', sure: true });
  eq(I.endsEarly([{ date: '2025-12-30' }, { date: '2025-01-02' }], '2026-12-30', '2026-12-26'), '2025-12-30'); eq(I.endsEarly([{ date: '2026-12-27' }], '2026-12-30', '2026-12-26'), ''); eq(I.endsEarly([{ date: '2026-12-10' }], '2026-12-30', '2026-12-26'), '2026-12-10', 'behind what is here'); eq(I.endsEarly([{ date: '2026-12-10' }], '2026-12-30', ''), ''); eq(I.endsEarly([{ date: '2026-12-22' }], '2026-12-30', '2026-12-26'), ''); eq(I.endsEarly([{ date: '2026-10-02' }], '2026-12-30', '2026-10-02'), ''); eq(I.endsEarly([], '2026-12-30', ''), '');
  eq(I.gapBefore(r('2026-12-13', -500), was), { from: '2026-12-10', to: '2026-12-13', sure: false }); eq(I.gapBefore(r('2026-12-11', -500), was), null); eq(I.gapBefore(r('2026-12-09', -500), was), null); eq(I.gapBefore(r('2026-12-20', -5), []), null);
});
await t('gaps in a running balance, and the rows that fill them', () => {
  const R = (date, amt, bal, desc = 'x') => ({ date, amt, bal, desc }), had = [R('2026-06-01', -10, 90), R('2026-06-02', -20, 65), R('2026-06-02', -5, 85), R('2026-06-10', -5, 100)];
  eq(holes(had), [{ from: '2026-06-02', to: '2026-06-10', off: 40 }], 'a day listed newest first is no gap'); eq(holes(had.slice(0, 3)), []); eq(holes([R('2026-06-01', 5, null), R('2026-06-02', -3, 97)]), []); eq(holes([had[0], R('2026-06-02', -30, null), R('2026-06-03', -10, 50)]), [], 'rows without a balance still count'); eq(holes([had[0], R('2026-06-03', -10, 90)]).map(g => g.off), [10], 'something here twice shows too');
  const g = holes(had), pay = R('2026-06-05', 50, 115), shop = R('2026-06-10', -10, 105), other = R('2026-07-01', 9, 1); eq([...fills(g, [pay, shop, other]).keys()], [pay, shop], 'the last day may be cut short'); eq(fills(g, [pay, other]).size, 0, 'nothing unless it adds up'); eq([...fills(g, [R('2026-06-05', 40), shop]).keys()].length, 1);
  eq(closing([R('d', -5, 85), R('d', -20, 65)]).bal, 65); eq(closing([R('d', -20, 65), R('d', -5, 85)]).bal, 65); eq(closing([R('d', 1, 2)]).bal, 2);
});
await t('which account a file belongs to', () => {
  const day = n => `2026-0${1 + Math.floor(n / 28)}-${String(1 + n % 28).padStart(2, '0')}`, R = (n, amt, bal) => ({ date: day(n), desc: 'x', amt, bal }), list = (k, m, bal) => Array.from({ length: k }, (_, i) => R(i, m * (i + 1), bal == null ? null : bal + i)), fit = (...x) => I.accountFit(...x).fit;
  eq(I.accountFit(list(10, -3), list(10, -3)), { fit: 'yes', same: 10, of: 10 }); eq(I.accountFit(list(10, 5), list(80, -3)), { fit: 'no', same: 0, of: 10 }, 'another account over the same days'); eq(fit(list(10, 3), list(10, -3)), 'no', 'the other side of a transfer is not the same row');
  eq(fit(list(3, 5), list(80, -3)), '', 'too few to say'); eq(fit(list(10, 5), []), ''); eq(fit([], list(3, 1)), ''); eq(fit(list(10, 5), list(10, -3).map(t => ({ ...t, src: 'hand' }))), '', 'typed ones do not count'); eq(fit(list(10, 5), list(10, -3).map(t => ({ ...t, del: true }))), '');
  eq(fit([R(5, -100, 900)], [R(4, -1, 1000)]), 'yes', 'carries straight on'); eq(fit([R(5, -100, 901)], [R(4, -1, 1000)]), ''); eq(fit([R(4, -1, 1000)], [R(4, -1, 1000)]), 'yes', 'one row with the same balance');
  const b = (n, cents) => ({ date: day(n), cents }), saved = list(10, 5, 5000); eq(fit(saved, [], [b(9, 5009)]), 'yes', 'a typed balance that agrees'); eq(fit(saved, [], [b(9, 5010)]), ''); eq(fit(saved, list(80, -3), [b(9, 1)]), 'no'); eq(fit(saved, [], [b(20, 5009), b(3, 5003), b(4, 7), b(5, 7), b(6, 7)]), 'yes'); eq(fit(list(10, 5), [], [b(9, 5009)]), '');
});
await t('how far back an import goes', () => {
  const t = (date, more) => ({ date, ...more }), T = '2026-12-28'; eq(I.importFrom(0, T, []), ''); eq(I.importFrom(undefined, T, []), ''); eq(I.importFrom(30, T, []), '2026-11-28');
  eq(I.importFrom(30, T, [t('2026-12-20', { batch: 'x' })]), '2026-11-28'); eq(I.importFrom(30, T, [t('2026-10-03', { batch: 'x' }), t('2026-11-01', {})]), '2026-10-03', 'picks up where the last import ended'); eq(I.importFrom(30, T, [t('2024-05-01', { src: 'xls' })]), '2026-11-28', 'a spreadsheet does not pull in years');
});
await t('a file for the wrong dates is noticed in every kind of file', () => {
  const now = '2026-12-30', kinds = { csv: 'Date,Description,Amount\n12/28/2025,OLD SHOP,-8.00\n12/27/2025,OLDER SHOP,-9.00', tsv: 'Date\tDescription\tAmount\n12/28/2025\tOLD SHOP\t-8.00\n12/27/2025\tOLDER SHOP\t-9.00', ofx: '<OFX><STMTRS><ACCTID>0000<STMTTRN><DTPOSTED>20251228<TRNAMT>-8.00<NAME>OLD SHOP</STMTTRN></STMTRS></OFX>',
    qif: '!Type:Bank\nD12/28/2025\nT-8.00\nPOLD SHOP\n^\n', list: 'OLD SHOP\nDec 28, 2025\n$8.00\nOLDER SHOP\nDec 27, 2025\n$9.00' };
  for (const k in kinds) { const x = I.readBankText(kinds[k], now), rows = x.kind === 'table' ? I.tableRows(x.table.rows, I.guessFormat(x.table, false, now)).rows : x.statements[0].rows; eq(I.endsEarly(rows, now, '2026-12-26'), '2025-12-28', k); }
});
await t('pictures dropped together are sorted by account, and joined only when they surely match', () => {
  const now = '2026-12-30', who = (name, ending) => ({ bank: 'Prairie Bank', name, ending, type: 'card' }), row = (d, name, amount) => ({ picture: 1, date: d, name, detail: '', amount, way: 'out', status: 'posted', clear: true }), ans = (w, rows, accounts = []) => ({ who: w, rows, card: true, opening: '', closing: '', closed: '', accounts });
  const fig = (name, type, amount) => ({ picture: 1, bank: 'Prairie Bank', name, ending: '', type, figures: [{ label: 'Current balance', amount, minus: false }], asof: '', newest: '', clear: true });
  const accts = [{ id: 'k', name: 'Big card', owed: true, live: true, aka: ['prairie bank gold card'] }, { id: 's', name: 'Rainy day', kind: 'savings', live: false }], a = row('December 20, 2026', 'SHOP', '5.00'), b = row('December 19, 2026', 'CAFE', '4.00'), run = (reads, acct) => P.sortPictures(reads.map((x, i) => ({ name: 'p' + (i + 1), answers: [x] })), accts, now, acct);
  let r = run([ans(who('Gold card', '1111'), [a, b]), ans(who('Gold card', '1111'), [b])]); eq(r.lists.map(l => [l.name, l.acct, l.read.rows.length]), [['p1, p2', 'k', 2]]); ok(!JSON.stringify(r).includes('1111'));
  r = run([ans(who('Gold card', '1111'), [a]), ans(who('Gold card', '0002'), [b])]); eq(r.lists.length, 2); r = run([ans(who('Other card', ''), [a]), ans(who('Other card', ''), [b])]); eq(r.lists.map(l => l.acct), ['', '']); r = run([ans(who('', ''), [a]), ans(who('', ''), [b])], 'k'); eq(r.lists.map(l => [l.acct, l.read.rows.length]), [['k', 2]]);
  r = run([ans(who('', ''), [], [fig('Rainy day', 'savings', '900.00'), fig('Gold card', 'card', '12.00'), fig('Mystery', 'savings', '7.00')]), ans(who('', ''), [])]); eq(r.figures.map(f => [f.name, f.id, !!f.live, f.cents]), [['Rainy day', 's', false, 90000], ['Gold card', 'k', true, 1200], ['Mystery', '', false, 700]]); eq(r.empty, ['p2']);
  const q = P.picRequest('m', [{ type: 'image/jpeg', data: 'x' }]); eq(q.output_config.format.schema.required.slice().sort(), Object.keys(q.output_config.format.schema.properties).sort());
});
await t('fine print around the rows is set apart, and a damaged row still counts', () => {
  const run = (...tail) => { const x = I.readBankText(['Activity for Prairie Savings', '', 'Total:,5.0', '', 'Date,Type,Description,Amount,Balance', '12/22/2026,Out,MOVED AWAY,-3.0,7.01', '12/08/2026,In,MOVED HERE,5.0,10.01', ...tail].join('\n'), '2026-12-30'), g = I.tableRows(x.table.rows, I.guessFormat(x.table, false, '2026-12-30')); return [g.rows.length, g.bad.length, g.notes.length]; };
  eq(run('', '"For all accounts, the day a thing happened is shown. See your statement for the official record of it."', 'For all accounts, the day a thing happened is shown, so please see your statement.', 'Offers may be taxed as of 12/31/2026 and are up to the customer.', '"Balance includes cash and deposits."'), [2, 0, 4]);
  eq(run('12/0,Out,A LONG NAME FOR A SHOP THAT WAS CUT OFF HERE'), [2, 1, 0], 'cut off'); eq(run('12/07/2026,Out,SHOP,,'), [2, 1, 0], 'no amount'); eq(run(',Out,SHOP,-4.00,'), [2, 1, 0], 'no date'); eq(run('12/07/2026 Out A SHOP WITH A VERY LONG NAME INDEED TODAY -4.00'), [2, 1, 0], 'joined up'); eq(run('COFFEE SHOP'), [2, 1, 0]);
  eq(run('This line sits between two transactions and is not at the end of it.', '12/07/2026,In,LATER,1.0,5.01'), [3, 1, 0], 'in the middle');
});
await t('a picture is paired with an account by the transactions they share', () => {
  const r = (date, desc, amt, more) => ({ date, desc, amt, ...more }), x = (acct, date, desc, amt) => ({ acct, date, desc, amt }), open = ['one', 'two'];
  const has = [x('one', '2026-12-10', 'RIDE TRIP HELP', -1300), x('one', '2026-12-12', 'GREEN MARKET', -4210), x('one', '2026-12-15', 'BOOK NOOK', -900), x('two', '2026-12-10', 'STREAM CO', -1599), x('two', '2026-12-12', 'FUEL STOP', -3000), x('gone', '2026-12-12', 'FUEL STOP', -3000)];
  eq(I.pairAcct([r('2026-12-20', 'NEW', -100), r('2026-12-11', 'Green Market', -4210), r('2026-12-10', 'Ride', -1300)], has, open), { id: 'one', n: 2 }); eq(I.pairAcct([r('2026-12-12', 'Fuel', -3000), r('2026-12-20', 'NEW', -100)], has, open), { maybe: 'two', n: 1 });
  eq(I.pairAcct([r('2026-12-20', 'NEW', -100)], has, open), null); eq(I.pairAcct([r('2026-12-12', 'Fuel', -3000), r('2026-12-15', 'Book', -900)], has, open), null, 'one each'); eq(I.pairAcct([r('2026-12-14', 'SOMETHING ELSE', -4210)], has, open), null, 'near day, other name');
  eq(I.pairAcct([r('2026-12-12', 'Green', -4210, { pending: true })], has, open), null); eq(I.pairAcct([r('2026-12-12', 'A', -4210), r('2026-12-12', 'A', -4210)], has, open), { maybe: 'one', n: 1 }, 'each counts once');
});
done('reading');
