// Transactions that never arrived. A bank's running balance has to carry on from one day to the next, so where it does
// not, something is missing in between, and by how much is known to the cent.

// The row that closes a day: one no other row of the day starts from. Files list a day in different orders, and rows can
// arrive later than others of the same day, so the last one in the list may not be it. want is the balance expected.
export function closing(known, want) {
  if (known.length < 2) return known[0];
  const hit = want == null ? null : known.find(t => t.bal === want); if (hit) return hit;
  const starts = new Set(known.map(t => t.bal - t.amt)), ends = known.filter(t => !starts.has(t.bal));
  return ends.length ? ends[ends.length - 1] : known[known.length - 1];
}

// txns: one account's, in date order. Returns [{ from, to, off }], oldest first: the balance held on the evening of from
// moved by off more than the transactions here explain, some time up to the first row of to.
export function holes(txns) {
  const out = [], days = [];
  txns.forEach(t => { const d = days[days.length - 1]; if (d && d.date === t.date) d.list.push(t); else days.push({ date: t.date, list: [t] }); });
  let close = null, from = '', since = 0;
  days.forEach(({ date, list }) => {
    const known = list.filter(t => t.bal != null), sum = list.reduce((n, t) => n + t.amt, 0);
    since += sum;
    if (!known.length) return;
    const end = closing(known, close === null ? null : close + since).bal;
    if (close !== null && end !== close + since) out.push({ from, to: date, off: end - close - since });
    close = end; from = date; since = 0;
  });
  return out;
}
// The arriving rows that fill a hole: the ones dated inside it, once they add up to exactly what is missing. Rows on its
// first and last day are tried too, since the hole can begin or end partway through a day.
export function fills(list, rows) {
  const out = new Map();
  list.forEach(g => {
    const inside = rows.filter(r => r.date > g.from && r.date < g.to), first = rows.filter(r => r.date === g.from), last = rows.filter(r => r.date === g.to), sum = l => l.reduce((n, r) => n + r.amt, 0);
    const hit = [inside, inside.concat(last), first.concat(inside), first.concat(inside, last)].find(l => l.length && sum(l) === g.off);
    if (hit) hit.forEach(r => out.set(r, g));
  });
  return out;
}
