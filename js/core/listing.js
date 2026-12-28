// Reads transactions that are not in a table: a list copied from a website or an app, and the lines of a PDF statement.
// Rows come back as in import.js. look says why a person should check a row before it is saved.
import { addDays, dayWithin, parseDate } from './dates.js';
import { cents, inOrder } from './import.js';

const text = v => String(v == null ? '' : v).trim().replace(/\s+/g, ' ');
const MONEY = '[+\\-\\u2212\\u2013]?\\s*\\(?[+\\-\\u2212]?\\$?\\s?[+\\-\\u2212]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)?\\.\\d{2}\\)?-?(?:\\s?(?:CR|DR))?';
const LONE_MONEY = new RegExp(`^${MONEY}$`, 'i'), LAST_MONEY = new RegExp(`^(.*\\S)\\s+(${MONEY})$`, 'i');
const DATE = '(?:\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?|\\d{4}-\\d{2}-\\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+\\d{1,2}(?:,?\\s+\\d{4})?|\\d{1,2}[\\s-](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:[\\s-]\\d{2,4})?)';
const PENDING = /^pending\b/i, POSTED = /^(posted|completed|cleared)( transactions| activity)?$/i;
// A cash back rate, an arrow, a clock, or a heading. None of these name a shop.
const NOISE = /^([+-]?\d+(\.\d+)?\s?%( cash ?back)?|[<>\u203a\u2039\u2192$|.]+|\d{1,2}:\d{2}( ?[ap]m)?|(recent |all )?(transactions|activity)|see (all|more)|view all)$/i;

// ---------- a list ----------
// The same list can put its parts in any order, so each order is tried and the one that explains the most rows wins.
export function readListing(src, today) {
  const isDay = l => (l.length < 40 ? dayWithin(l, today || '') : null), lines = [];
  src.split(/\r?\n/).map(l => text(l).replace(/\s+(>|\u203a|[+-]?\d+(\.\d+)?\s?%( cash ?back)?)$/i, '')).filter(l => l && !NOISE.test(l)).forEach(l => {
    const m = !LONE_MONEY.test(l) && LAST_MONEY.exec(l);
    // "Shop, Dec 5" and an amount on one line are taken apart.
    const d = m && new RegExp(`^(.*?)[\\s,]*\\b(${DATE})$`, 'i').exec(m[1]);
    if (m && d && isDay(d[2])) lines.push(...[d[1], d[2], m[2]].filter(Boolean)); else if (m && !new RegExp(`^${DATE}\\s`, 'i').test(m[1])) lines.push(m[1], m[2]); else lines.push(l);
  });
  const heading = lines.findIndex(l => PENDING.test(l)), sections = heading >= 0 && lines.slice(heading).some(l => POSTED.test(l));
  const item = (date, words, line, pending) => ({ date: date || '', desc: words.slice(-2).join(' | '), line, pending });
  const dateThenMoney = () => {
    const out = []; let words = [], waiting = false;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], date = isDay(l);
      if (POSTED.test(l)) { words = []; waiting = false; }
      else if (PENDING.test(l)) waiting = true;
      else if (date) {
        const at = [1, 2, 3].map(k => i + k).find(k => lines[k] && LONE_MONEY.test(lines[k]));
        if (at && words.length) out.push(item(date, words, lines[at], waiting || lines.slice(i, at).some(x => PENDING.test(x))));
        if (at) i = at;
        words = []; waiting = waiting && sections;
      } else if (LONE_MONEY.test(l)) {
        // An amount with "Pending" where its date would be.
        if (waiting && words.length) { out.push(item('', words, l, true)); words = []; waiting = sections; }
      } else words.push(l);
    }
    return out;
  };
  const moneyThenDate = () => {
    const out = []; let words = [], money = '', waiting = false, extra = [];
    for (const l of lines) {
      const date = isDay(l);
      if (POSTED.test(l)) { words = []; money = ''; waiting = false; }
      else if (PENDING.test(l)) { if (money && !sections) { out.push(item('', words, money, true)); words = []; money = ''; } else waiting = true; }
      else if (LONE_MONEY.test(l)) { if (money) words = extra; money = l; extra = []; }
      else if (date) { if (money && words.length) out.push(item(date, words.concat(extra), money, waiting)); words = []; money = ''; extra = []; waiting = waiting && sections; }
      else (money ? extra : words).push(l);
    }
    return out;
  };
  const underDates = () => {
    const out = []; let words = [], day = '', waiting = false;
    for (const l of lines) {
      const date = isDay(l);
      if (POSTED.test(l)) { words = []; waiting = false; } else if (PENDING.test(l)) { waiting = true; day = ''; }
      else if (date) { day = date; words = []; if (!sections) waiting = false; }
      else if (LONE_MONEY.test(l)) { if (words.length && (day || waiting)) out.push(item(day, words, l, waiting)); words = []; }
      else words.push(l);
    }
    return out;
  };
  const got = [dateThenMoney(), moneyThenDate(), underDates()].reduce((a, b) => (b.length > a.length ? b : a)), money = lines.filter(l => LONE_MONEY.test(l)).length;
  // Apps show spending with no sign or with a minus. When both appear, the minus is what differs, so it is money in.
  const minus = x => cents(x.line.replace('+', '')) < 0, mixed = got.some(minus) && got.some(x => !minus(x) && !x.line.includes('+'));
  const rows = got.map(({ line, ...x }) => { const amt = Math.abs(cents(line)); return { ...x, amt: /\+/.test(line) || mixed && minus({ line }) ? amt : -amt }; });
  return { rows: inOrder(rows), missed: money - got.length };
}

// ---------- the lines of a statement ----------
const CREDITS = /^(payments?|deposits?|credits?|refunds?|returns|additions)\b|payments?,? (and|&|credits|made|received)|deposits? (and|&)|other credits|credits? (and|&) (adjust|deposit)|interest (paid|earned)|money in/i;
const DEBITS = /^(purchases?|withdrawals?|debits?|checks?( paid)?|fees?|charges|subtractions|transactions)\b|purchases|withdrawals|(atm|card|electronic|other) (debits|withdrawals|transactions)|fees charged|interest charged|checks paid|cash advances|money out/i;
const SKIP = /\b(payment due|due date|minimum (payment|due)|new balance|previous balance|statement (closing|date|period|balance)|closing date|opening\/closing|credit (limit|line)|available credit|past due|next statement|balance (as of|on|forward)|(beginning|ending|opening|closing|starting) balance|total)\b/i;
const HEADS = { amount: /^(transaction )?amount( \(?\$\)?)?$/i, debit: /^(withdrawals?|debits?|charges|subtractions|money out|paid out|payments?|outflow)( ?(\/ ?)?(subtractions|debits|amount|\(-\)))*( \(?\$\)?)?$/i, credit: /^(deposits?|credits?|additions|money in|paid in|inflow)( ?(\/ ?)?(additions|credits|amount|\(\+\)))*( \(?\$\)?)?$/i, bal: /^(running |ending |daily |ending daily |account )?balance( \(?\$\)?)?$/i };
const CARD = /\b(credit limit|credit line|minimum payment|payment due date|cash advances?|annual percentage rate|purchase apr)\b/i;
const START = new RegExp(`^(${DATE})(?=\\s|$)[\\s*]*`, 'i');

const CHECK = `(\\d{3,6})\\s?\\*?\\s+(${DATE})\\s+(${MONEY})`, ONLY_CHECKS = new RegExp(`^(?:${CHECK}\\s*)+$`, 'i');

// lines: [{ cells: [{ text, x0, x1 }] }] from a PDF, or plain strings. today caps dates that have no year.
export function readStatement(lines, today) {
  const L = lines.map(l => (typeof l === 'string' ? { cells: l.split(/\t|\s{2,}/).filter(Boolean).map(x => ({ text: text(x) })) } : l)).filter(l => l.cells.length).map(l => ({ cells: l.cells, all: text(l.cells.map(c => c.text).join(' ')) }));
  const whole = L.map(l => l.all).join('\n'), card = CARD.test(whole), last = lastDay(L, today), dmy = L.some(l => { const m = START.exec(l.all), n = m && /^(\d{1,2})[/-](\d{1,2})/.exec(m[1]); return n && +n[1] > 12; }) ? 'dmy' : 'mdy';
  const figure = re => { for (const l of L) { const m = re.exec(l.all); if (m) { const c = cents(m[1]); if (c !== null) return c; } } return null; };
  const open = figure(new RegExp(`\\b(?:previous|beginning|opening|starting) balance\\b[^$\\d-]*?(?:(?:as of |on )?${DATE}[^$\\d-]*)?[:\\s.]*(${MONEY})`, 'i')), close = figure(new RegExp(`\\b(?:new|ending|closing)(?: statement)? balance\\b[^$\\d-]*?(?:(?:as of |on )?${DATE}[^$\\d-]*)?[:\\s.]*(${MONEY})`, 'i'));
  const rows = []; let way = 0, anchors = null, open_ = null;
  for (const l of L) {
    // Checks are often listed as number, date, amount, two or three to a line.
    if (ONLY_CHECKS.test(l.all)) { for (const m of l.all.matchAll(new RegExp(CHECK, 'gi'))) { const date = dayWithin(m[2], last, dmy); if (date) rows.push({ date, desc: `Check ${m[1]}`, check: m[1], money: [{ text: m[3] }], way: -1 }); } open_ = null; continue; }
    const start = START.exec(l.all);
    if (!start || !dayWithin(start[1], last, dmy)) {
      const heads = l.cells.map(c => [Object.keys(HEADS).find(k => HEADS[k].test(c.text)), c]).filter(x => x[0]);
      if (heads.length && l.cells.some(c => /date|description|details|activity/i.test(c.text)) || heads.length > 1) { anchors = heads.filter(x => x[1].x1 != null).map(([k, c]) => ({ k, x0: c.x0, x1: c.x1 })); open_ = null; continue; }
      if (l.all.length < 70 && !LAST_MONEY.test(l.all) && !LONE_MONEY.test(l.all)) {
        const t = l.all.replace(/\(continued\)|continued/i, '').trim(), named = CREDITS.test(t) ? 1 : DEBITS.test(t) ? -1 : 0;
        if (named && t.split(' ').length < 9 && !/[.!?]$/.test(t)) { way = /^transactions/i.test(t) ? 0 : named; open_ = null; continue; }
      }
      // A row whose amount sits on the next line, or whose name does.
      if (open_ && !open_.money.length) { const m = LONE_MONEY.test(l.all) ? ['', '', l.all] : LAST_MONEY.exec(l.all); if (m) { open_.desc = text(`${open_.desc} ${m[1]}`); open_.money = [{ text: m[2], ...(l.cells[l.cells.length - 1].x1 != null ? { x0: l.cells[l.cells.length - 1].x0, x1: l.cells[l.cells.length - 1].x1 } : {}) }]; } }
      else if (open_ && !open_.desc && !LAST_MONEY.test(l.all)) open_.desc = l.all;
      continue;
    }
    let rest = l.all.slice(start[0].length), when = start[1];
    const second = START.exec(rest); // the posted date, after the date it was made
    if (second && dayWithin(second[1], last, dmy)) { when = second[1]; rest = rest.slice(second[0].length); }
    const money = [], cells = l.cells.slice();
    for (let m; money.length < 4 && (LONE_MONEY.test(rest) || (m = LAST_MONEY.exec(rest))); m = null) {
      const one = m ? m[2] : rest, c = cells.length && LONE_MONEY.test(cells[cells.length - 1].text) ? cells.pop() : null;
      money.unshift({ text: one, ...(c && c.x1 != null ? { x0: c.x0, x1: c.x1 } : {}) }); rest = m ? m[1] : '';
    }
    if (SKIP.test(rest)) { open_ = null; continue; }
    open_ = { date: dayWithin(when, last, dmy), desc: text(rest.replace(/^[-|]\s*/, '')), money, way, anchors }; rows.push(open_);
  }
  const out = rows.filter(r => r.money.length && r.desc).map(r => shape(r, card)), miss = rows.filter(r => !r.money.length || !r.desc);
  settle(out, card, open, close);
  const sum = out.reduce((n, r) => n + r.amt, 0), want = open == null || close == null ? null : card ? open - close : close - open;
  out.forEach(r => { delete r.known; });
  return { rows: inOrder(out), missed: miss.filter(r => r.money.length || r.desc && !r.desc.match(/^(through|to|-)/i)).length, card, check: want == null || !out.length ? null : { open, close, off: sum - want }, ledger: close == null || !last || !out.length ? null : { date: last, cents: card ? -close : close } };
}

// The statement's closing date: the latest full date near words that mean so, else the latest full date printed.
function lastDay(L, today) {
  const dates = s => (s.match(new RegExp(DATE, 'gi')) || []).map(x => parseDate(x)).filter(d => d && (!today || d <= today)), max = a => a.sort()[a.length - 1];
  const near = L.filter(l => /statement|closing|period|through|ending balance|new balance| - | to /i.test(l.all) && !/due/i.test(l.all)).slice(0, 40).flatMap(l => {
    const m = /([A-Za-z]{3,9} \d{1,2}) ?(?:-|\u2013|to|through) ?([A-Za-z]{3,9} \d{1,2}, \d{4})/.exec(l.all); return dates(l.all).concat(m ? dates(m[2]) : []);
  });
  return max(near) || max(L.flatMap(l => dates(l.all))) || today;
}

// Which number is the amount, and which way it went.
function shape(r, card) {
  let amt = null, bal = null, known = false;
  const near = m => (r.anchors && r.anchors.length && m.x1 != null ? r.anchors.map(a => [Math.min(Math.abs(a.x1 - m.x1), Math.abs(a.x0 - m.x0), Math.abs((a.x0 + a.x1 - m.x0 - m.x1) / 2)), a.k]).sort((a, b) => a[0] - b[0])[0][1] : null);
  const put = (k, c) => { if (k === 'bal') bal = c; else if (amt === null) { amt = k === 'debit' ? -Math.abs(c) : k === 'credit' ? Math.abs(c) : c; known = k !== 'amount'; } };
  const kinds = r.money.map(near), sure = kinds.every(Boolean) && new Set(kinds).size === kinds.length;
  if (sure) r.money.forEach((m, i) => put(kinds[i], cents(m.text)));
  if (amt === null) { amt = cents(r.money[0].text); known = false; bal = r.money.length > 1 ? cents(r.money[r.money.length - 1].text) : null; }
  if (!known) {
    const minus = amt < 0, plus = /\+|CR$/i.test(r.money[0].text);
    if (card) amt = minus || plus || r.way > 0 ? Math.abs(amt) : -Math.abs(amt);
    else if (!minus && !plus && r.way) { amt = r.way * Math.abs(amt); known = true; } else known = minus || plus;
  }
  return { date: r.date, desc: r.desc, ...(r.check ? { check: r.check } : {}), amt, bal: card ? null : bal, pending: false, known };
}

// A bank row with no sign and no heading is settled by the balance beside it.
function settle(rows, card, open, close) {
  if (card) return;
  let was = open;
  rows.forEach(r => { if (!r.known && r.bal != null && was != null) { if (was + Math.abs(r.amt) === r.bal) { r.amt = Math.abs(r.amt); r.known = true; } else if (was - Math.abs(r.amt) === r.bal) { r.amt = -Math.abs(r.amt); r.known = true; } } if (r.bal != null) was = r.bal; else if (was != null) was += r.amt; });
  rows.forEach(r => { if (!r.known) { r.amt = -Math.abs(r.amt); r.look = 'Money out or in? The statement does not say.'; } });
  if (open != null && close != null && rows.some(r => r.look)) {
    const need = close - open - rows.reduce((n, r) => n + r.amt, 0), odd = rows.filter(r => r.look);
    if (!need) odd.forEach(r => { delete r.look; });
    else { const one = odd.filter(r => -2 * r.amt === need); if (one.length === 1) { one[0].amt = -one[0].amt; odd.forEach(r => { delete r.look; }); } }
  }
}

// Whichever way of reading the lines of a PDF, or pasted text, explains more of it. A web page saved as a PDF is a list, not a statement.
export function readPages(lines, today) {
  const s = readStatement(lines, today), l = readListing(lines.map(x => (typeof x === 'string' ? x : x.cells.map(c => c.text).join(' '))).join('\n'), today);
  return l.rows.length > s.rows.length ? { ...l, check: null, ledger: null } : s;
}
