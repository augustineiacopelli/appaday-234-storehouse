// Lists, PDF statements and pictures. Every row is invented.
import * as I from '../js/core/import.js';
import { readListing, readPages, readStatement } from '../js/core/listing.js';
import { scanRequest, scanRows, scanTry, stitch } from '../js/core/scan.js';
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
done('reading');
