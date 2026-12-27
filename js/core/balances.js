// Balances, net worth and history. Every figure comes from dated entries plus the ledger.
//
// An entry sets an account's balance as of the end of that day. After it, a "live" account moves with its own
// transactions. A bank file that carries a running balance is as good as an entry, so its last row of each day is used
// as one. What a person typed for a day wins over the file. Cards and loans are stored as the amount owed.
import { addDays, dayNum, dayStr } from './dates.js';

export function balances(h) {
  const byAcct = {};
  h.accts.forEach(a => { byAcct[a.id] = { a, entries: [], days: [], sums: [], low: {} }; });
  const typed = {}, bank = {};
  h.bals.forEach(b => {
    const k = b.acct + b.date, old = typed[k];
    if (!old || (b.at || '~') > (old.at || '~')) typed[k] = b;
  });
  // h.txns is in date order, then file order within a day.
  h.txns.forEach(t => {
    const x = byAcct[t.acct];
    if (!x) return;
    if (t.bal != null && !x.a.owed) {
      bank[t.acct + t.date] = { acct: t.acct, date: t.date, cents: t.bal, bank: true };
      x.low[t.date] = Math.min(t.date in x.low ? x.low[t.date] : Infinity, t.bal);
    }
    if (!x.a.live) return;
    const n = x.days.length;
    if (n && x.days[n - 1] === t.date) x.sums[n - 1] += t.amt;
    else { x.days.push(t.date); x.sums.push((n ? x.sums[n - 1] : 0) + t.amt); }
  });
  const merged = { ...bank, ...typed };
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
    net(date) {
      let assets = 0, debts = 0, any = false;
      h.accts.forEach(a => {
        if (a.closed && a.closed <= date || a.skip) return;
        const b = api.on(a.id, date);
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

// Net worth by day: history brought in from before Storehouse up to its last day, then calculated.
export function netSeries(h, bal, from, to) {
  const old = {};
  let last = '', first = '';
  h.hists.forEach(r => { for (const d in r.days) { const day = `${r.month}-${d}`; old[day] = r.days[d][0]; if (day > last) last = day; if (!first || day < first) first = day; } });
  const start = first || bal.first();
  if (!start) return [];
  const out = [];
  let carry = null;
  if (first && from > first) for (let d = from; d >= first; d = addDays(d, -1)) if (d in old) { carry = old[d]; break; }
  for (let n = dayNum(from > start ? from : start), end = dayNum(to); n <= end; n++) {
    const d = dayStr(n);
    if (d <= last) { if (d in old) carry = old[d]; if (carry !== null) out.push({ date: d, net: carry }); }
    else { const w = bal.net(d); if (w) out.push({ date: d, net: w.net }); }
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
