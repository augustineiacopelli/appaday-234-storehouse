// Reads what banks hand out: CSV or pasted tables, OFX and QFX, QIF, and lists with one item per line.
// Every reader returns the same rows: { date, desc, amt, check, bal, cat, acct, note, pending }.
import { parseDate } from './dates.js';
import { toCents } from './money.js';
import { matchRule } from './rules.js';

const text = v => String(v == null ? '' : v).replace(/&amp;/g, '&').trim().replace(/\s+/g, ' ');
const lower = v => text(v).toLowerCase();

// ---------- identical rows are told apart by count ----------
export const txnKey = t => [t.date, lower(t.desc), t.amt, t.acct].join('|');

// The nth copy of a row is new only if fewer than n copies are already stored. k is the key saved at import, so later
// edits do not make a row look new. Rows the household removed still count, so they do not come back.
export function newRows(incoming, existing) {
  const have = new Map(), seen = new Map();
  for (const t of existing) { const k = t.k || txnKey(t); have.set(k, (have.get(k) || 0) + 1); }
  return incoming.filter(t => {
    const k = txnKey(t), n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    return n > (have.get(k) || 0);
  });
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
// Banks list both a transaction and a posted date; the posted date is the one that matches the statement.
const DATE_FIRST = ['posted date', 'post date', 'posting date', 'date posted'];

export function guessColumns(header) {
  const h = header.map(lower), out = {}, used = {};
  const pick = (k, words) => { for (const w of words) { const i = h.indexOf(w); if (i >= 0 && !used[i]) { out[k] = i; used[i] = true; return; } } };
  pick('date', DATE_FIRST.concat(WORDS.date));
  // A blank posted date beside a filled transaction date means the bank has not posted the row yet.
  if (DATE_FIRST.includes(h[out.date])) pick('made', WORDS.date);
  for (const k in WORDS) if (k !== 'date') pick(k, WORDS[k]);
  if (out.debit != null && out.credit != null) delete out.amount;
  return out;
}
export const columnsReady = c => c.date != null && c.desc != null && (c.amount != null || c.debit != null || c.credit != null);

// No header row: tell columns apart by what is in them.
function guessByContent(cells) {
  const n = Math.max(...cells.map(r => r.length)), out = {}, sample = cells.slice(0, 60), money = [];
  for (let c = 0; c < n; c++) {
    const v = sample.map(r => text(r[c])).filter(Boolean);
    if (!v.length) continue;
    const share = f => v.filter(f).length / v.length;
    if (out.date == null && share(x => parseDate(x)) > 0.8) out.date = c;
    else if (share(x => /^(posted|pending|cleared)$/i.test(x)) > 0.8) out.status = c;
    else if (share(x => /[.$(]/.test(x) && toCents(x) !== null) > 0.8) money.push(c);
    else if (share(x => toCents(x) === null) > 0.6 && (out.desc == null || share(x => x.length > 8) > 0.6 && v.join('').length > sample.map(r => text(r[out.desc])).join('').length)) out.desc = c;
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
    const columns = guessColumns(cells[r]);
    if (columnsReady(columns) && !cells[r].some(c => parseDate(c))) return { header: cells[r], rows: cells.slice(r + 1), columns, signature: 'h:' + cells[r].map(lower).join('|') };
  }
  const width = Math.max(0, ...cells.map(r => r.length)), columns = guessByContent(cells);
  // A header we do not recognise still counts as a header when nothing in it is a date or an amount.
  const odd = cells.length > 1 && cells[0].length > 1 && cells[0].every(c => !parseDate(c) && toCents(c) === null);
  return { header: odd ? cells[0] : cells[0].map((_, i) => `Column ${i + 1}`), rows: odd ? cells.slice(1) : cells, columns: odd ? guessByContent(cells.slice(1)) : columns,
    signature: odd ? 'h:' + cells[0].map(lower).join('|') : 'n:' + width };
}
// 'mdy' unless a date in the file can only be day first.
export const guessDateStyle = (rows, c) => (rows.some(r => { const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(text(r[c])); return m && +m[1] > 12; }) ? 'dmy' : 'mdy');
// Card files often write purchases as plain positive numbers.
export const guessSign = (rows, columns, owed) => {
  if (columns.amount == null) return 'normal';
  const v = rows.map(r => toCents(r[columns.amount])).filter(x => x);
  return owed && v.filter(x => x > 0).length > v.length / 2 ? 'flipped' : 'normal';
};

const NOT_POSTED = /pending|processing|authori[sz]/i;
// fmt: { columns, sign, dateStyle }. Rows with no readable date or amount come back in bad, never dropped silently.
export function tableRows(rows, fmt) {
  const c = fmt.columns, out = [], bad = [];
  const debits = c.debit == null ? [] : rows.map(r => toCents(r[c.debit])).filter(x => x);
  const outIsNegative = debits.filter(x => x < 0).length > debits.length / 2;
  for (const r of rows) {
    const at = k => (c[k] == null ? '' : text(r[c[k]])), date = parseDate(c.date == null ? '' : r[c.date], fmt.dateStyle);
    let amt = null;
    if (c.amount != null) { amt = toCents(r[c.amount]); if (amt !== null && fmt.sign === 'flipped') amt = -amt; }
    else {
      const d = toCents(at('debit')), k = toCents(at('credit'));
      if (d !== null || k !== null) amt = (k || 0) + (outIsNegative ? d || 0 : -(d || 0));
    }
    const made = c.made != null && !at('date') && parseDate(r[c.made], fmt.dateStyle);
    if (made) { out.push({ date: made, desc: at('desc'), amt: amt || 0, pending: true }); continue; }
    // A bank always says what a row was. A hand-kept spreadsheet may not, and its amount still counts.
    if (!date || amt === null || !at('desc') && !fmt.keep) { bad.push(r); continue; }
    out.push({ date, desc: at('desc') || 'No description', amt: amt || 0, check: at('check'), bal: c.bal == null ? null : toCents(at('bal')), cat: at('cat'), acct: at('acct'), note: at('note'), pending: NOT_POSTED.test(at('status')), ...(fmt.keep ? { row: r } : {}) });
  }
  return { rows: inOrder(out), bad };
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

// ---------- one item per line: description, date, amount ----------
const LONE_MONEY = /^[+-]?\s*\$?\(?\$?[\d,]*\.\d{2}\)?$/;
const PENDING = /^pending\b/i, POSTED = /^(posted|completed|cleared)( transactions| activity)?$/i;
export function readStacked(src) {
  const lines = src.split(/\r?\n/).map(text).filter(Boolean), out = [];
  // "Pending" is a heading when a "Posted" heading follows it, and a label on one item when none does.
  const heading = lines.findIndex(l => PENDING.test(l)), sections = heading >= 0 && lines.slice(heading).some(l => POSTED.test(l));
  let words = [], waiting = false;
  const add = (date, desc, line, pending) => { const amt = Math.abs(toCents(line)); out.push({ date, desc, amt: /^\+/.test(line) ? amt : -amt, pending }); };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], date = parseDate(l);
    if (POSTED.test(l)) { words = []; waiting = false; }
    else if (PENDING.test(l)) waiting = true;
    else if (date) {
      const at = [1, 2, 3].map(k => i + k).find(k => lines[k] && LONE_MONEY.test(lines[k]));
      if (at && words.length) add(date, words.slice(-2).join(' | '), lines[at], waiting || lines.slice(i, at).some(x => PENDING.test(x)));
      if (at) i = at;
      words = []; waiting = waiting && sections;
    } else if (LONE_MONEY.test(l)) {
      // An amount with "Pending" where its date would be.
      if (waiting && words.length) { add('', words.slice(-2).join(' | '), l, true); words = []; waiting = sections; }
    } else if (!/^(from .*|payment)$/i.test(l)) words.push(l);
  }
  return inOrder(out);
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
export function readBankText(src) {
  if (/<OFX>|<STMTTRN>/i.test(src)) return { kind: 'ofx', statements: readOfx(src) };
  if (/^!Type:/im.test(src)) return { kind: 'qif', statements: [{ signature: 'qif', ledger: null, ...readQif(src) }] };
  const cells = parseDelimited(src);
  if (!cells.length) return { kind: 'empty', statements: [] };
  const oneColumn = cells.filter(r => r.filter(Boolean).length < 2 || r.length < 3).length > cells.length * 0.8;
  if (oneColumn) { const rows = readStacked(src); if (rows.length) return { kind: 'list', statements: [{ signature: 'list', rows, bad: [], ledger: null }] }; }
  return { kind: 'table', table: readTable(cells) };
}

// What an import would do, before anything is saved. existing is every transaction record, removed ones included.
export function planImport({ rows, acct, existing, rules, cats, seq = 0, owed }) {
  const byName = {};
  cats.forEach(c => { byName[lower(c.name)] = c.id; });
  const posted = rows.filter(r => !r.pending).map(r => ({ ...r, acct: r.acctId || acct }));
  const fresh = newRows(posted, existing), isFresh = new Set(fresh), gone = {}, restore = [];
  existing.forEach(t => { if (t.del) { const k = t.k || txnKey(t); (gone[k] = gone[k] || []).push(t); } });
  posted.forEach(r => { if (!isFresh.has(r)) { const g = gone[txnKey(r)]; if (g && g.length) restore.push(g.pop()); } });
  return {
    fresh: fresh.map((r, i) => {
      const rule = matchRule(r.desc, rules);
      const t = { t: 'txn', date: r.date, desc: r.desc, raw: r.desc, amt: r.amt, acct: r.acct, cat: rule ? rule.cat : byName[lower(r.cat)] || '', seq: seq + i + 1, k: txnKey(r), del: false };
      if (r.check) t.check = r.check;
      if (r.note) t.note = r.note;
      if (r.bal != null && !owed) t.bal = r.bal;
      return t;
    }),
    already: posted.length - fresh.length - restore.length, restore, pending: rows.length - posted.length
  };
}
