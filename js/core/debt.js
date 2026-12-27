// Debt payoff, month by month: interest first, then every minimum, then whatever is left to one debt at a time.
// debts: [{ id, name, bal, rate, min }], cents and yearly percent. How the "one at a time" order is chosen:
// 'snowball' smallest balance first, 'avalanche' highest rate first, 'custom' the order given.
const CAP = 1200;
export function payoff(debts, extra, how) {
  const list = debts.filter(d => d.bal > 0).map((d, i) => ({ ...d, i, paid: 0, interest: 0, month: 0 }));
  const order = list.slice().sort((a, b) =>
    (how === 'avalanche' ? b.rate - a.rate || a.bal - b.bal : how === 'snowball' ? a.bal - b.bal || b.rate - a.rate : 0) || a.i - b.i);
  const budget = list.reduce((s, d) => s + d.min, Math.max(0, extra));
  const start = list.reduce((s, d) => s + d.bal, 0), series = [start];
  // A minimum below the first month's interest means that debt grows until extra money reaches it.
  const short = list.filter(d => d.min <= Math.round(d.bal * d.rate / 1200)).map(d => d.id);
  let month = 0, left = start, interest = 0;
  while (left > 0 && month < CAP && left < start * 100 + 1e9) {
    month++;
    let money = budget;
    const pay = (d, most) => { const p = Math.min(most, d.bal, money); d.bal -= p; d.paid += p; money -= p; };
    list.forEach(d => { if (d.bal > 0) { const x = Math.round(d.bal * d.rate / 1200); d.bal += x; d.interest += x; interest += x; } });
    list.forEach(d => pay(d, d.min));
    order.forEach(d => pay(d, money));
    list.forEach(d => { if (d.bal <= 0 && !d.month) d.month = month; });
    left = list.reduce((s, d) => s + d.bal, 0);
    series.push(left);
  }
  return { months: month, never: left > 0, interest, start, series, short, budget,
    debts: order.map(d => ({ id: d.id, name: d.name, month: d.month, interest: d.interest })).sort((a, b) => (a.month || CAP) - (b.month || CAP)) };
}
// Accounts that can go into the plan.
export const debtsOf = (h, bal, today) => h.accts.filter(a => a.owed && !a.closed)
  .map(a => ({ id: a.id, name: a.name, bal: bal.on(a.id, today) || 0, rate: a.rate || 0, min: a.payment || 0 })).filter(d => d.bal > 0);
