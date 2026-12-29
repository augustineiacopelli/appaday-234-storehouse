// Balances, net worth and history. Every figure comes from dated entries plus the ledger.
//
// An entry sets an account's balance as of the end of that day. After it, a "live" account moves with its own
// transactions. A bank file that carries a running balance is as good as an entry, so its last row of each day is used
// as one. For the same day the newer of the two wins: a balance typed in the afternoon gives way to the file that
// brings the rest of that day in later. Cards and loans are stored as the amount owed.
import { addDays, dayNum, dayStr } from './dates.js';
import { closing } from './holes.js';

// A bank posts more charges to a day after its balance was typed. Those that arrive in a later download came after it.
// The first download since typing cannot say: its rows for that day may or may not have been in the balance. unsure()
// tells the app to ask. The answer is kept as seen: rows that arrived up to that moment were in the balance. asked holds
// when the balance was typed, because saving anything on the record moves its at.
const localDay = iso => { const d = new Date(iso), two = n => (n < 10 ? '0' : '') + n; return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const HOUR = 36e5, since = e => e.seen || e.asked || e.at;
function sameDay(e, rows, batches) {
  const from = since(e) || '~', near = Date.parse(from) - HOUR, out = { late: 0, open: 0, batch: '' };
  rows.forEach(t => {
    if (!(t.batch > from)) return;
    if (e.seen || batches.some(b => b < t.batch && Date.parse(b) > near)) out.late += t.amt;
    else { out.open += t.amt; if (t.batch > out.batch) out.batch = t.batch; }
  });
  return out;
}

export function balances(h) {
  const byAcct = {};
  h.accts.forEach(a => { byAcct[a.id] = { a, entries: [], days: [], sums: [], low: {}, batches: new Set() }; });
  const typed = {}, bank = {}, same = {};
  h.bals.forEach(b => {
    const k = b.acct + b.date, old = typed[k];
    if (!old || (b.at || '~') > (old.at || '~')) typed[k] = b;
  });
  // h.txns is in date order, then file order within a day.
  h.txns.forEach(t => {
    const x = byAcct[t.acct];
    if (!x) return;
    if (t.bal != null && !x.a.owed) {
      const k = t.acct + t.date; if (bank[k]) bank[k].push(t); else bank[k] = [t];
      x.low[t.date] = Math.min(t.date in x.low ? x.low[t.date] : Infinity, t.bal);
    }
    if (!x.a.live) return;
    if (t.batch) { x.batches.add(t.batch); const k = t.acct + t.date; if (typed[k]) { if (same[k]) same[k].push(t); else same[k] = [t]; } }
    const n = x.days.length;
    if (n && x.days[n - 1] === t.date) x.sums[n - 1] += t.amt;
    else { x.days.push(t.date); x.sums.push((n ? x.sums[n - 1] : 0) + t.amt); }
  });
  const merged = { ...typed };
  Object.keys(bank).forEach(k => {
    const list = bank[k], got = list.reduce((m, t) => (t.batch && t.batch > m ? t.batch : m), ''), mine = typed[k];
    if (!mine || mine.at && got > mine.at && byAcct[mine.acct].a.live) merged[k] = { acct: list[0].acct, date: list[0].date, cents: closing(list).bal, bank: true };
  });
  Object.keys(same).forEach(k => {
    const e = merged[k], x = byAcct[e.acct]; if (e.bank) return;
    const got = sameDay(e, same[k], [...x.batches]), way = x.a.owed ? -1 : 1;
    if (got.late || got.open) merged[k] = { ...e, cents: e.cents + way * got.late, open: way * got.open, openBatch: got.batch };
  });
  Object.keys(merged).forEach(k => { const e = merged[k]; if (byAcct[e.acct] && (!e.bank || byAcct[e.acct].a.live)) byAcct[e.acct].entries.push(e); });
  Object.keys(byAcct).forEach(id => byAcct[id].entries.sort((p, q) => (p.date < q.date ? -1 : 1)));

  // Index of the last item dated on or before d, or -1.
  const upTo = (list, d, get) => {
    let lo = 0, hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (get(list[m]) <= d) lo = m + 1; else hi = m; }
    return lo - 1;
  };
  const total = (x, d) => { const i = upTo(x.days, d, v => v); return i < 0 ? 0 : x.sums[i]; };

  const api = {
    // The entry an account's balance rests on that day: { date, cents, bank } or null.
    basis(id, date) { const x = byAcct[id], i = x ? upTo(x.entries, date, e => e.date) : -1; return i < 0 ? null : x.entries[i]; },
    on(id, date) {
      const e = api.basis(id, date), x = byAcct[id];
      if (!e) return null;
      if (!x.a.live) return e.cents;
      const moved = total(x, date) - total(x, e.date);
      return e.cents + (x.a.owed ? -moved : moved);
    },
    // Transactions of the very day a balance was typed for, when nothing says whether it already had them in it:
    // { id, date, off, batch, from, later }, or null. later: the download came on a later day than the typing.
    unsure(id, date) { const e = api.basis(id, date); return e && e.open ? { id: e.id, date: e.date, off: e.open, batch: e.openBatch, from: since(e), later: localDay(e.openBatch) > localDay(since(e)) } : null; },
    // The day of an account's first balance, or ''.
    start(id) { const x = byAcct[id]; return x && x.entries.length ? x.entries[0].date : ''; },
    // What an account held on a day before its first balance: that balance, less what its transactions moved in between.
    before(id, date) {
      const x = byAcct[id], e = x && x.entries[0];
      if (!e) return null;
      const moved = x.a.live ? total(x, e.date) - total(x, date) : 0;
      return e.cents - (x.a.owed ? -moved : moved);
    },
    // What an account held that day, worked back from its first balance when the day is earlier. That only holds while
    // the transactions are complete, so it stops at the last day it would leave a card overpaid or an account overdrawn.
    past(id, date) {
      const x = byAcct[id], e = x && x.entries[0];
      if (!e || date >= e.date) return api.on(id, date);
      if (!x.a.live || !x.days.length) return null;
      if (x.reach === undefined) {
        x.reach = x.days[0];
        for (let i = upTo(x.days, addDays(e.date, -1), v => v); i >= 0; i--) if (api.before(id, x.days[i]) < -5000) { x.reach = i + 1 < x.days.length ? x.days[i + 1] : e.date; break; }
      }
      return date >= x.reach ? api.before(id, date) : null;
    },
    // early: accounts to count before their first balance too.
    net(date, early) {
      let assets = 0, debts = 0, any = false;
      h.accts.forEach(a => {
        if (a.closed && a.closed <= date || a.skip) return;
        let b = api.on(a.id, date);
        if (b === null && early && early.has(a.id)) b = api.before(a.id, date);
        if (b === null) return;
        any = true;
        if (a.owed) debts += b; else assets += b;
      });
      return any ? { assets, debts, net: assets - debts } : null;
    },
    quick(date) { return h.accts.filter(a => a.quick && !(a.closed && a.closed <= date)).reduce((s, a) => s + (api.on(a.id, date) || 0) * (a.owed ? -1 : 1), 0); },
    // The lowest the account got that day, when the bank file says; otherwise the day's closing balance.
    low(id, date) { const x = byAcct[id]; return x && date in x.low ? x.low[date] : api.on(id, date); },
    // Average of each day's low over 28 days including today. Days before the first known balance are left out.
    average28(id, today) {
      const v = api.lows(id, today).filter(p => p.v !== null);
      return v.length ? Math.round(v.reduce((s, p) => s + p.v, 0) / v.length) : null;
    },
    lows(id, today) { return Array.from({ length: 28 }, (_, i) => { const d = addDays(today, i - 27); return { date: d, v: api.low(id, d) }; }); },
    // The first day any account has a balance here.
    first() { return Object.keys(byAcct).reduce((m, id) => { const e = byAcct[id].entries[0]; return e && (!m || e.date < m) ? e.date : m; }, ''); }
  };
  return api;
}

// An account's first balance only says when somebody typed it, not when the account began. So on the day after the
// history ends, its last total decides which of the accounts first entered later were already in it: those typed within
// a month of moving in, together, and any later one that closes most of its own size of the gap.
function alreadyThere(h, bal, day, total) {
  const late = h.accts.filter(a => !a.skip && !(a.closed && a.closed <= day)).map(a => ({ id: a.id, first: bal.start(a.id), v: (bal.before(a.id, day) || 0) * (a.owed ? -1 : 1) })).filter(x => x.first > day);
  const now = bal.net(day), near = late.filter(x => x.first <= addDays(day, 31)), sum = near.reduce((s, x) => s + x.v, 0), ids = new Set();
  let gap = total - (now ? now.net : 0);
  if (Math.abs(gap - sum) < Math.abs(gap)) { gap -= sum; near.forEach(x => ids.add(x.id)); }
  late.filter(x => !near.includes(x)).sort((p, q) => Math.abs(q.v) - Math.abs(p.v)).forEach(x => { if (Math.abs(gap) - Math.abs(gap - x.v) > Math.abs(x.v) / 2) { gap -= x.v; ids.add(x.id); } });
  return ids;
}
// With no history to go by, net worth starts once the accounts that make up most of it are in. Otherwise a year of
// imported checking followed by a first evening of typing in the house and savings would look like a windfall.
function wholeFrom(h, bal, to) {
  const days = [...new Set(h.accts.filter(a => !a.skip).map(a => bal.start(a.id)).filter(d => d && d <= to))].sort().reverse(), first = bal.first();
  // The jump is what the day did to the total, so a house bought with a loan and savings is not one.
  return days.find(d => { const w = bal.net(d), was = bal.net(addDays(d, -1)); return w && was && Math.abs(w.net - was.net) > Math.abs(w.net) / 2; }) || first;
}

// Net worth by day: history brought in from before Storehouse up to its last day, then calculated.
export function netSeries(h, bal, from, to) {
  const old = {};
  let last = '', first = '';
  h.hists.forEach(r => { for (const d in r.days) { const day = `${r.month}-${d}`; old[day] = r.days[d][0]; if (day > last) last = day; if (!first || day < first) first = day; } });
  const start = first || wholeFrom(h, bal, to);
  if (!start) return [];
  const out = [], early = last && last < to ? alreadyThere(h, bal, addDays(last, 1), old[last]) : new Set();
  let carry = null;
  if (first && from > first) for (let d = from; d >= first; d = addDays(d, -1)) if (d in old) { carry = old[d]; break; }
  for (let n = dayNum(from > start ? from : start), end = dayNum(to); n <= end; n++) {
    const d = dayStr(n);
    if (d <= last) { if (d in old) carry = old[d]; if (carry !== null) out.push({ date: d, net: carry }); }
    else { const w = bal.net(d, early); if (w) out.push({ date: d, net: w.net }); }
  }
  return out;
}

// Least squares of date on net worth over the last 365 days: the day the trend reaches the target.
export function milestoneDate(points, target, today) {
  const p = points.filter(x => x.date >= addDays(today, -365));
  if (p.length < 30) return null;
  const xs = p.map(x => x.net), ys = p.map(x => dayNum(x.date));
  const mx = xs.reduce((a, b) => a + b, 0) / p.length, my = ys.reduce((a, b) => a + b, 0) / p.length;
  let sxy = 0, sxx = 0;
  p.forEach((_, i) => { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; });
  if (!sxx || sxy <= 0) return null;
  const d = Math.floor(my + (sxy / sxx) * (target - mx));
  return d < dayNum(today) || d > dayNum(today) + 36525 ? null : dayStr(d);
}

// The account Home and the email call "checking": the first live checking account, else the first quick-cash one.
export const mainAcct = h => {
  const open = h.accts.filter(a => !a.closed && !a.owed);
  return open.find(a => a.kind === 'checking' && a.live) || open.find(a => a.kind === 'checking') || open.find(a => a.quick) || null;
};
