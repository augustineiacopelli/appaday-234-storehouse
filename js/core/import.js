// Reads what banks hand out: CSV or pasted tables, OFX and QFX, and QIF. Lists and statements are in listing.js.
// Every reader returns the same rows: { date, desc, amt, check, bal, cat, acct, note, pending }.
import { addDays, dayNum, dayWithin, parseDate } from './dates.js';
import { readPages } from './listing.js';
import { toCents } from './money.js';
import { matchRule } from './rules.js';
import { sameSpot, sameWords } from './copies.js';

const text = v => String(v == null ? '' : v).replace(/&amp;/g, '&').trim().replace(/\s+/g, ' ');
const lower = v => text(v).toLowerCase();

// toCents, plus what banks add around a number: currency signs and codes, CR and DR, a true minus sign, decimal commas.
export function cents(v, comma) {
  if (typeof v === 'number') return toCents(v);
  let s = text(v).replace(/[\u2212\u2013]/g, '-').replace(/[\u00a3\u20ac\u00a5]/g, '').replace(/(^|[^A-Za-z])(USD|EUR|GBP|CAD|AUD)(?![A-Za-z])/i, '$1').trim(), way = 0;
  const m = /^(.*\d\)?)\s*(CR|DR|C|D)\.?$/i.exec(s);
  if (m) { s = m[1]; way = /^c/i.test(m[2]) ? 1 : -1; }
  if (comma) s = s.replace(/[.\s'](?=\d{3})/g, '').replace(',', '.');
  const c = toCents(s);
  return c !== null && way ? way * Math.abs(c) : c;
}
// True when a file writes 12,50 for twelve and a half.
const usesComma = rows => { let yes = 0, no = 0; rows.slice(0, 200).forEach(r => r.forEach(c => { const x = text(c); if (/^\D{0,5}\d[\d.\s]*,\d{2}\D{0,5}$/.test(x)) yes++; else if (/^\D{0,5}\d[\d,]*\.\d{1,2}\D{0,5}$/.test(x)) no++; })); return yes > no; };

// ---------- identical rows are told apart by count ----------
export const txnKey = t => [t.date, lower(t.desc), t.amt, t.acct].join('|');

// Pairs incoming rows with stored ones, each stored one used once, so the nth copy of a row is new only if fewer than n
// are here. k is the key saved at import, so later edits do not make a row look new. Rows the household removed still
// count, so they do not come back. What is left over is tried again for a bank that now words the same row differently.
// Returns { fresh, gone: removed ones that matched, reworded: [row, stored], used }.
export function settle(incoming, existing) {
  const pile = new Map(), used = new Set(), keyOf = t => t.k || txnKey(t), put = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); }, live = (a, b) => !!a.del - !!b.del;
  existing.forEach(t => put(pile, keyOf(t), t)); pile.forEach(l => { if (l.length > 1) l.sort(live); });
  const met = [], left = [], next = new Map(), exact = new Map();
  // Two alike on one day: the running balance says which of them is here, so the other one arrives with its own balance.
  incoming.forEach(r => { const l = pile.get(keyOf(r)), t = l && l.length && r.bal != null && l.find(x => !used.has(x) && !x.del && sameSpot(x, r)); if (t) { used.add(t); exact.set(r, t); } });
  pile.forEach((l, k) => pile.set(k, l.filter(t => !used.has(t))));
  incoming.forEach(r => { if (exact.has(r)) { met.push(exact.get(r)); return; } const k = keyOf(r), n = next.get(k) || 0, t = (pile.get(k) || [])[n]; next.set(k, n + 1); if (t) { used.add(t); met.push(t); } else left.push(r); });
  const taken = met.filter(t => t.del), split = t => { const p = keyOf(t).split('|'); return { at: [p[0], ...p.slice(-2)].join('|'), words: p.slice(1, -2).join('|') }; };
  const near = new Map(), days = new Set(taken.concat(left).map(t => split(t).at));
  if (days.size) existing.forEach(t => { if (!used.has(t)) { const s = split(t); if (days.has(s.at)) put(near, s.at, { t, words: s.words }); } });
  near.forEach(l => l.sort((a, b) => live(a.t, b.t)));
  const twin = (r, only) => { const s = split(r), pool = (near.get(s.at) || []).filter(y => !used.has(y.t) && (!only || !y.t.del)), x = pool.find(y => sameSpot(y.t, r)) || pool.find(y => sameWords(y.words, s.words)); if (x) used.add(x.t); return x && x.t; };
  // A removed copy whose twin is still here is not missing, so nobody is asked about bringing it back.
  const gone = taken.filter(t => !twin(t, true)), reworded = [], fresh = [];
  left.forEach(r => { const t = r.keep ? null : twin(r); if (!t) fresh.push(r); else if (t.del) gone.push(t); else reworded.push([r, t]); });
  return { fresh, gone, reworded, used };
}

// ---------- tables ----------
export function parseDelimited(src) {
  const s = src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), head = s.split('\n').slice(0, 10).join('\n').replace(/"[^"]*"/g, '');
  const count = c => head.split(c).length - 1;
  const sep = ['\t', ';', ',', '|'].reduce((a, b) => (count(b) > count(a) ? b : a), count('\t') ? '\t' : ',');
  const rows = []; let row = [], cell = '', quoted = false;
  const endRow = () => { row.push(cell); if (row.some(c => c.trim())) rows.push(row.map(c => c.trim())); row = []; cell = ''; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') endRow();
    else cell += c;
  }
  endRow();
  return rows;
}

// Header words, best match first. The first header that fits wins, so "Posted Date" beats "Transaction Date".
const WORDS = {
  date: ['date', 'posted date', 'post date', 'posting date', 'date posted', 'transaction date', 'trans date', 'trans. date', 'effective date'],
  desc: ['description', 'payee', 'merchant', 'name', 'transaction description', 'original description', 'details', 'transaction', 'memo'],
  amount: ['amount', 'transaction amount', 'amount (usd)', 'amt'],
  debit: ['debit', 'debits', 'withdrawal', 'withdrawals', 'money out', 'debit amount', 'withdrawal amount', 'paid out'],
  credit: ['credit', 'credits', 'deposit', 'deposits', 'money in', 'credit amount', 'deposit amount', 'paid in'],
  bal: ['balance', 'running balance', 'running bal.', 'ending balance'],
  check: ['check', 'check number', 'check no', 'check no.', 'check #', 'num', 'number'],
  cat: ['category', 'classification', 'sub category', 'subcategory'],
  acct: ['account', 'account name'],
  note: ['notes', 'note', 'comments', 'memo'],
  status: ['status', 'state']
};
// Words that only count when the rows can be looked at too, to see that the column holds what its name says.
const MORE = {
  date: ['datetime', 'date time', 'run date', 'started date', 'buchungsdatum', 'buchungstag', 'fecha', 'datum'],
  desc: ['original statement', 'counterparty', 'narrative', 'narration', 'particulars', 'action', 'notes', 'note', 'name of sender/receiver'],
  amount: ['net amount', 'net', 'amount', 'transaction amount', 'amt', 'gross', 'value'],
  debit: ['outflow', 'debit amt', 'payments'], credit: ['inflow', 'credit amt'],
  bal: ['current balance', 'account running balance', 'available balance', 'balance after'],
  check: ['check or slip #', 'check serial number', 'cheque number', 'checknumber'], cat: ['category group/category'], acct: ['account number'], note: [], status: ['cleared']
};
const squash = v => lower(v).replace(/\([^)]*\)/g, '').replace(/[^a-z0-9#/]/g, '');
// Banks list both a transaction and a posted date; the posted date is the one that matches the statement.
const DATE_FIRST = ['posted date', 'post date', 'posting date', 'date posted', 'clearing date', 'completed date', 'settlement date', 'booking date'];
const WAY = /^(debit|credit|dr|cr|db|withdrawal|deposit|money (in|out))$/i, MONEY_IN = /^(c|deposit|money in)/i;
const isDay = x => !!(dayWithin(x, '2099-12-31') || dayWithin(x, '2099-12-31', 'dmy'));
const mostly = (rows, c, f, share = 0.5) => { const v = rows.map(r => text(r[c])).filter(Boolean); return v.length > 0 && v.filter(f).length >= v.length * share; };

export function guessColumns(header, rows) {
  const h = header.map(squash), out = {}, used = {}, comma = rows && usesComma(rows);
  const fits = { date: isDay, amount: x => cents(x, comma) !== null, desc: x => !WAY.test(x) && cents(x, comma) === null };
  const pick = (k, words) => { for (const w of words) { const i = h.indexOf(squash(w)); if (i >= 0 && !used[i] && (!rows || !rows.length || !fits[k] || mostly(rows, i, fits[k]))) { out[k] = i; used[i] = true; return; } } };
  const words = k => (rows ? (k === 'amount' ? MORE[k] : WORDS[k].concat(MORE[k])) : WORDS[k]);
  pick('date', DATE_FIRST.concat(words('date')));
  // A blank posted date beside a filled transaction date means the bank has not posted the row yet.
  if (DATE_FIRST.some(w => squash(w) === h[out.date])) pick('made', words('date'));
  for (const k in WORDS) if (k !== 'date') pick(k, words(k));
  if (out.debit != null && out.credit != null) delete out.amount;
  if (rows) {
    pick('alt', ['type', 'transaction type', 'action']);
    // Amounts with no sign at all, beside a column that says debit or credit.
    if (out.amount != null && !rows.some(r => cents(r[out.amount], comma) < 0)) { const i = h.findIndex((_, c) => c !== out.amount && mostly(rows, c, x => WAY.test(x), 0.8)); if (i >= 0) { for (const k in out) if (out[k] === i) delete out[k]; out.way = i; } }
  }
  return out;
}
export const columnsReady = c => c.date != null && c.desc != null && (c.amount != null || c.debit != null || c.credit != null);

// No header row: tell columns apart by what is in them.
function guessByContent(cells) {
  const comma = usesComma(cells), toCents = x => cents(x, comma);
  const n = Math.max(...cells.map(r => r.length)), out = {}, sample = cells.slice(0, 60), money = [];
  for (let c = 0; c < n; c++) {
    const v = sample.map(r => text(r[c])).filter(Boolean);
    if (!v.length) continue;
    const share = f => v.filter(f).length / v.length;
    if (out.date == null && share(isDay) > 0.8) out.date = c;
    else if (share(x => /^(posted|pending|cleared)$/i.test(x)) > 0.8) out.status = c;
    else if (share(x => /[.,$(\u00a3\u20ac]/.test(x) && toCents(x) !== null) > 0.8) money.push(c);
    else if (share(x => toCents(x) === null) > 0.6 && (out.desc == null || v.join('').length > sample.map(r => text(r[out.desc])).join('').length)) out.desc = c;
  }
  const filled = c => sample.filter(r => text(r[c])).length;
  // Two part-filled money columns side by side are out and in; a full one after them is the running balance.
  if (money.length >= 2 && filled(money[0]) + filled(money[1]) <= sample.length + 1) { out.debit = money[0]; out.credit = money[1]; if (money[2] != null) out.bal = money[2]; }
  // Every row went the same way, so the other column is empty. Which side of the filled one it sits on tells them apart.
  else if (money.length === 2 && !filled(money[0] + 1)) { out.debit = money[0]; out.credit = money[0] + 1; out.bal = money[1]; }
  else if (money.length === 2 && money[0] > 1 && !filled(money[0] - 1) && out.desc !== money[0] - 1) { out.debit = money[0] - 1; out.credit = money[0]; out.bal = money[1]; }
  else if (money.length) { out.amount = money[0]; if (money[1] != null) out.bal = money[1]; }
  return out;
}

export function readTable(cells) {
  for (let r = 0; r < Math.min(cells.length, 20); r++) {
    const columns = guessColumns(cells[r], cells.slice(r + 1).filter(x => x.length > cells[r].length / 2).slice(0, 60));
    if (columnsReady(columns) && !cells[r].some(c => parseDate(c))) return { header: cells[r], rows: cells.slice(r + 1), columns, signature: 'h:' + cells[r].map(lower).join('|') };
  }
  const width = Math.max(0, ...cells.map(r => r.length)), columns = guessByContent(cells);
  // A header we do not recognise still counts as a header when nothing in it is a date or an amount.
  const odd = cells.length > 1 && cells[0].length > 1 && cells[0].every(c => !parseDate(c) && cents(c) === null);
  return { header: odd ? cells[0] : cells[0].map((_, i) => `Column ${i + 1}`), rows: odd ? cells.slice(1) : cells, columns: odd ? guessByContent(cells.slice(1)) : columns,
    signature: odd ? 'h:' + cells[0].map(lower).join('|') : 'n:' + width };
}
// 'mdy' unless a date in the file can only be day first, or it is written the way day-first countries do.
export const guessDateStyle = (rows, c) => (rows.some(r => { const m = /^(\d{1,2})([-/.])\d{1,2}(?:[-/.]\d{2,4})?/.exec(text(r[c])); return m && (+m[1] > 12 || m[2] === '.'); }) || rows.some(r => /[\u00a3\u20ac]/.test(r.join(''))) ? 'dmy' : 'mdy');
// Card files often write purchases as plain positive numbers.
export const guessSign = (rows, columns, owed) => {
  if (columns.amount == null || columns.way != null) return 'normal';
  const comma = usesComma(rows), v = rows.map(r => cents(r[columns.amount], comma)).filter(x => x);
  return owed && v.filter(x => x > 0).length > v.length / 2 ? 'flipped' : 'normal';
};
export const guessFormat = (table, owed, today) => ({ columns: { ...table.columns }, dateStyle: guessDateStyle(table.rows, table.columns.date), sign: guessSign(table.rows, table.columns, owed), today });

// One file can hold several accounts, each named in a column. Each becomes a table of its own.
export function byAccount(table) {
  const c = table.columns.acct, names = c == null || !/^account(name|number)?$/.test(squash(table.header[c])) ? [] : [...new Set(table.rows.map(r => text(r[c])).filter(Boolean))];
  if (names.length < 2 || names.length > 20) return [{ name: '', table }];
  return names.map(name => ({ name, table: { ...table, rows: table.rows.filter(r => text(r[c]) === name), signature: `${table.signature}|=${lower(name)}` } }));
}

const NOT_POSTED = /pending|processing|authori[sz]|declined|failed|denied|cancell?ed|reverted/i, NOT_A_ROW = /^((beginning|ending|opening|closing|starting) balance|(grand )?totals?)\b/i;
// A bank's fine print above or below the transactions: a sentence from the first column on, in one piece or cut up at its
// commas, with no cell that is a date or an amount. A line with both inside it may be a transaction that came out joined.
function isFinePrint(r, isValue) {
  const cells = r.map(text), said = cells.filter(Boolean), all = said.join(' '), words = s => s.split(/\s+/).filter(w => /[a-z]{2}/i.test(w)).length;
  if (!cells[0] || cells.slice(0, said.length).some(x => !x) || said.some(isValue)) return false;
  if (said.length > 1 && (/\d/.test(cells[0]) || words(cells[0]) < 2)) return false;
  if (/\d[/.-]\d{1,2}[/.-]\d|\d{4}-\d\d/.test(all) && /\d[.,]\d\d(?!\d)/.test(all)) return false;
  return words(all) >= 8 || words(all) >= 4 && /[.!]["')]?$/.test(all);
}
// fmt: { columns, sign, dateStyle, today }. today settles dates written with no year. Rows with no readable date or amount come back in bad, and a bank's fine print in notes, never dropped silently.
export function tableRows(rows, fmt) {
  const c = fmt.columns, out = [], bad = [], comma = usesComma(rows), toCents = x => cents(x, comma), day = x => (fmt.today ? dayWithin(x, fmt.today, fmt.dateStyle) : parseDate(x, fmt.dateStyle));
  // Some banks write money out as a negative in its own column, and some do that to money in.
  const minus = k => { const v = c[k] == null ? [] : rows.map(r => toCents(r[c[k]])).filter(x => x); return v.filter(x => x < 0).length > v.length / 2; }, outIsNegative = minus('debit'), inIsNegative = minus('credit');
  let first = -1, last = -1; const where = [];
  for (const [i, r] of rows.entries()) {
    const at = k => (c[k] == null ? '' : text(r[c[k]])), date = day(c.date == null ? '' : r[c.date]);
    let amt = null;
    if (c.amount != null) { amt = toCents(r[c.amount]); if (amt !== null && c.way != null) amt = MONEY_IN.test(at('way')) ? Math.abs(amt) : -Math.abs(amt); else if (amt !== null && fmt.sign === 'flipped') amt = -amt; }
    else {
      const d = toCents(at('debit')), k = toCents(at('credit'));
      if (d !== null || k !== null) amt = (inIsNegative ? -(k || 0) : k || 0) + (outIsNegative ? d || 0 : -(d || 0));
    }
    const made = c.made != null && !at('date') && day(r[c.made]), desc = at('desc') || at('alt');
    if (made) { out.push({ date: made, desc, amt: amt || 0, pending: true }); continue; }
    if (!fmt.keep && NOT_A_ROW.test(desc) && (!date || amt === null)) continue;
    // A bank always says what a row was. A hand-kept spreadsheet may not, and its amount still counts.
    if (!date || amt === null || !desc && !fmt.keep) { bad.push(r); where.push(i); continue; }
    if (first < 0) first = i; last = i;
    out.push({ date, desc: desc || 'No description', amt: amt || 0, check: at('check'), bal: c.bal == null ? null : toCents(at('bal')), cat: at('cat'), acct: at('acct'), note: at('note'), pending: NOT_POSTED.test(at('status')), ...(fmt.keep ? { row: r } : {}) });
  }
  // Between two transactions, or with none at all, nothing is taken for fine print.
  const fine = bad.map((r, i) => !fmt.keep && first >= 0 && (where[i] < first || where[i] > last) && isFinePrint(r, x => day(x) || toCents(x) !== null));
  return { rows: inOrder(out), bad: bad.filter((_, i) => !fine[i]), notes: bad.filter((_, i) => fine[i]) };
}

// Oldest first, whichever way the bank listed them. A one-day file is settled by its running balance.
export function inOrder(rows) {
  if (rows.length < 2) return rows;
  const a = rows[0].date, b = rows[rows.length - 1].date;
  let newestFirst = a > b;
  if (a === b) {
    let up = 0, down = 0;
    rows.slice(1).forEach((r, i) => { const p = rows[i]; if (r.bal != null && p.bal != null) { if (r.bal === p.bal + r.amt) up++; if (p.bal === r.bal + p.amt) down++; } });
    newestFirst = down > up;
  }
  const list = newestFirst ? rows.slice().reverse() : rows;
  return list.map((r, i) => [r, i]).sort((x, y) => (x[0].date < y[0].date ? -1 : x[0].date > y[0].date ? 1 : x[1] - y[1])).map(x => x[0]);
}

// Days between the newest transaction already here and the first one arriving: { from, to, sure } or null. A running
// balance settles it either way. Without one, a whole day with nothing in it is only worth a mention.
export function gapBefore(rows, stored) {
  const had = stored.filter(t => t.src !== 'hand'), last = had[had.length - 1], first = rows.find(r => !r.pending && !r.skip && r.date);
  if (!last || !first || first.date <= last.date) return null;
  const known = last.bal != null && first.bal != null;
  if (known ? last.bal + first.amt === first.bal : dayNum(first.date) - dayNum(last.date) < 2) return null;
  return { from: last.date, to: first.date, sure: known };
}

// Does a file belong to this account? 'yes', 'no', or '' when there is not enough to tell. txns: what the account has
// from files, in date order. bals: balances entered for it. Two accounts at one bank share a layout, so the layout alone
// says nothing. The same rows on the same days do, and so does a balance that agrees to the cent.
export function accountFit(rows, txns, bals = []) {
  const mine = rows.filter(r => !r.pending && !r.skip && r.date && r.amt != null), had = txns.filter(t => t.src !== 'hand' && !t.del);
  if (!mine.length) return { fit: '', same: 0, of: 0 };
  const from = mine[0].date, to = mine[mine.length - 1].date, close = {}; mine.forEach(r => { if (r.bal != null) close[r.date] = r.bal; });
  const days = Object.keys(close).sort(), at = d => { let v = null; for (const x of days) { if (x > d) break; v = close[x]; } return v; };
  const known = bals.filter(b => b.date >= from && Math.abs(b.cents) >= 100 && days.length), agree = known.filter(b => at(b.date) === b.cents).length;
  let same = 0, exact = 0, of = 0;
  if (had.length) {
    const a = from > had[0].date ? from : had[0].date, b = to < had[had.length - 1].date ? to : had[had.length - 1].date, pile = {}, inside = had.filter(t => t.date >= a && t.date <= b), key = t => t.date + '|' + t.amt;
    inside.forEach(t => { (pile[key(t)] = pile[key(t)] || []).push(t); });
    const arriving = mine.filter(r => r.date >= a && r.date <= b); of = Math.min(inside.length, arriving.length);
    arriving.forEach(r => { const l = pile[key(r)]; if (l && l.length) { const t = l.pop(); same++; if (r.bal != null && t.bal === r.bal) exact++; } });
    // Or it carries straight on from the newest row here.
    const last = had[had.length - 1], next = mine.find(r => r.date > last.date); if (next && last.bal != null && next.bal != null && next === mine[0] && last.bal + next.amt === next.bal) exact++;
  }
  const fit = exact || agree > 1 || agree && known.length < 4 || same > 2 && same >= of * 0.6 ? 'yes' : of > 4 && same < of * 0.2 ? 'no' : '';
  return { fit, same, of };
}

// Which account a picture, a PDF or a pasted list belongs to, going by the transactions it shares with one: { id, n } when
// that is clear, { maybe, n } when only one matches, or null. The day may be a few off, because a screen can show when a
// purchase was made and a file when it posted, but then the names must share a word. Two cards that look alike differ here.
export function pairAcct(rows, txns, open) {
  const mine = rows.filter(r => !r.pending && !r.skip && r.date && r.amt), amounts = new Set(mine.map(r => r.amt)), have = {}, span = {}, words = s => String(s).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && /[a-z]/.test(w));
  txns.forEach(t => {
    if (t.del || !open.includes(t.acct)) return;
    const s = span[t.acct] || (span[t.acct] = [t.date, t.date]); if (t.date < s[0]) s[0] = t.date; if (t.date > s[1]) s[1] = t.date;
    if (amounts.has(t.amt)) (have[t.acct] = have[t.acct] || []).push(t);
  });
  const found = Object.keys(have).map(id => {
    const used = new Set(), left = [], take = (r, ok) => { const t = have[id].find(x => x.amt === r.amt && !used.has(x) && ok(x)); if (t) used.add(t); return !!t; };
    // Same day first, so a near one is not used up by a row that has a better match.
    mine.forEach(r => { if (!take(r, t => t.date === r.date)) left.push(r); });
    left.forEach(r => { const w = words(r.desc); take(r, t => Math.abs(dayNum(t.date) - dayNum(r.date)) <= 4 && words(t.raw || t.desc).some(x => w.includes(x))); });
    return { id, n: used.size, of: mine.filter(r => r.date >= span[id][0] && r.date <= span[id][1]).length };
  }).filter(x => x.n).sort((a, b) => b.n - a.n), [best, next] = found;
  if (!best || next && next.n * 2 > best.n) return null;
  return best.n > 1 && best.n >= best.of * 0.3 ? { id: best.id, n: best.n } : { maybe: best.id, n: best.n };
}

// The first day an import takes rows from, or '' for all of them. days is the household's limit, counted back from today.
// When the last import into this account is older than that, it reaches back to it, so a month away skips nothing.
// What came from a spreadsheet or was typed says nothing about where a download left off.
export function importFrom(days, today, stored) {
  if (!(days > 0)) return '';
  const cut = addDays(today, -days), last = stored.reduce((d, t) => (t.batch && t.date > d ? t.date : d), '');
  return last && last < cut ? last : cut;
}

// The newest day in a file that is not up to date, or ''. A bank's download page can hand over last year by mistake.
// It counts when that is more than a month ago, or more than a week behind the newest day already here (newest).
// An account nobody has used since is not one: its file ends on the newest day already here.
export function endsEarly(rows, today, newest) {
  const end = rows.reduce((d, r) => (r.date && r.date > d ? r.date : d), '');
  return end && end !== newest && (end < addDays(today, -31) || newest && end < addDays(newest, -7)) ? end : '';
}

// ---------- OFX and QFX ----------
const plainText = s => text(s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' '));
export function readOfx(src) {
  const tag = (s, n) => { const m = new RegExp(`<${n}>([^<\\r\\n]*)`, 'i').exec(s); return m ? plainText(m[1]) : ''; };
  return src.split(/<(?=(?:CC)?STMTRS>)/i).slice(1).map(st => {
    const id = tag(st, 'ACCTID'), led = /<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|$)/i.exec(st);
    const rows = st.split(/<STMTTRN>/i).slice(1).map(x => {
      const name = tag(x, 'NAME') || tag(x, 'PAYEE'), memo = tag(x, 'MEMO');
      return { date: parseDate(tag(x, 'DTPOSTED')), desc: name || memo || tag(x, 'TRNTYPE'), amt: toCents(tag(x, 'TRNAMT')), check: tag(x, 'CHECKNUM'), note: name && memo && memo !== name ? memo : '' };
    });
    return { signature: 'ofx:' + id.slice(-4), rows: inOrder(rows.filter(r => r.date && r.amt !== null && r.desc)), bad: rows.filter(r => !r.date || r.amt === null || !r.desc),
      ledger: led && toCents(tag(led[1], 'BALAMT')) !== null && parseDate(tag(led[1], 'DTASOF')) ? { date: parseDate(tag(led[1], 'DTASOF')), cents: toCents(tag(led[1], 'BALAMT')) } : null };
  });
}

// ---------- QIF ----------
export function readQif(src) {
  const out = [], bad = [];
  src.split(/^\^\s*$/m).forEach(block => {
    const f = {};
    block.split(/\r?\n/).forEach(l => { if (l && l[0] !== '!' && !(l[0] in f)) f[l[0]] = text(l.slice(1)); });
    if (!f.D && !f.T && !f.U) return;
    const date = parseDate((f.D || '').replace(/\s/g, '')), amt = toCents(f.T || f.U), desc = f.P || f.M;
    if (!date || amt === null || !desc) bad.push(f); else out.push({ date, desc, amt, check: f.N || '', cat: f.L || '', note: f.P && f.M || '' });
  });
  return { rows: inOrder(out), bad };
}

// Works out what a file is. Returns { kind, statements } or { kind: 'table', table }.
export function readBankText(src, today) {
  if (/<OFX>|<STMTTRN>/i.test(src)) return { kind: 'ofx', statements: readOfx(src) };
  if (/^!Type:/im.test(src)) return { kind: 'qif', statements: [{ signature: 'qif', ledger: null, ...readQif(src) }] };
  const cells = parseDelimited(src);
  if (!cells.length) return { kind: 'empty', statements: [] };
  const oneColumn = cells.filter(r => r.filter(Boolean).length < 2 || r.length < 3).length > cells.length * 0.8;
  if (oneColumn) { const got = readPages(src.split(/\r?\n/), today); if (got.rows.length) return { kind: 'list', statements: [{ signature: 'list', bad: [], ...got, ledger: null }] }; }
  return { kind: 'table', table: readTable(cells) };
}

// A picture, a statement and a download rarely word a purchase the same way, and may date it a few days apart. Rows with
// the same amount in the same account within 4 days of one already here are pointed out, each stored one only once.
export function lookAlikes(fresh, existing, taken) {
  const near = (a, b) => Math.abs(dayNum(a) - dayNum(b)) <= 4, left = existing.filter(t => !t.del && !taken.has(t)), out = new Map();
  fresh.forEach(r => { const i = left.findIndex(t => t.amt === r.amt && t.acct === r.acct && near(t.date, r.date)); if (i >= 0) out.set(r, left.splice(i, 1)[0]); });
  return out;
}

// What an import would do, before anything is saved. existing is every transaction record, removed ones included.
// from, alike and reworded give back the rows they were handed. Reworded ones are already here and count as such. loose turns on the look-alike check. A row with keep set has been looked at and is added anyway.
export function planImport({ rows, acct, existing, rules, cats, seq = 0, owed, loose }) {
  const byName = {};
  cats.forEach(c => { byName[lower(c.name)] = c.id; });
  const posted = rows.filter(r => !r.pending).map(r => ({ ...r, acct: r.acctId || acct, of: r }));
  const met = settle(posted, existing), restore = met.gone;
  const alike = loose ? lookAlikes(met.fresh.filter(r => !r.keep), existing, met.used) : new Map(), fresh = met.fresh.filter(r => !alike.has(r));
  return {
    from: fresh.map(r => r.of), alike: [...alike].map(([r, t]) => ({ row: r.of, txn: t })), reworded: met.reworded.map(([r, t]) => ({ row: r.of, txn: t })),
    fresh: fresh.map((r, i) => {
      const rule = matchRule({ desc: r.desc, amt: r.amt, acct: r.acct }, rules);
      const t = { t: 'txn', date: r.date, desc: r.desc, raw: r.desc, amt: r.amt, acct: r.acct, cat: rule ? rule.cat : byName[lower(r.cat)] || '', seq: seq + i + 1, k: r.k || txnKey(r), del: false };
      if (r.check) t.check = r.check;
      if (r.note) t.note = r.note;
      if (r.bal != null && !owed) t.bal = r.bal;
      return t;
    }),
    already: posted.length - fresh.length - alike.size - restore.length, restore, pending: rows.length - posted.length
  };
}
