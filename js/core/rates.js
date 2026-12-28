// What each account earns or costs in a year at its interest rate, and how the accounts compare.
// A rate is a yearly percent. Empty means nobody has said, which is not the same as 0.
import { usd } from './money.js';

const CASH = ['checking', 'savings', 'cash'];
// A house or a car has no rate. An investment may have one, if it is fixed.
export const canRate = a => !!a.owed || !['property', 'vehicle'].includes(a.kind);
export const hasRate = a => a.rate != null && canRate(a);
export const rateText = a => (hasRate(a) ? `${a.rate}% ${a.owed ? 'APR' : 'APY'}` : '');
// A year's interest on this balance at this rate. A card paid off every month costs nothing.
const yearly = (a, cents) => (a.owed && a.kind === 'card' && a.full ? 0 : Math.round(Math.max(0, cents) * a.rate / 100));
const each = (what, rate) => `${what} ${usd(Math.round(rate * 1000), true)}`;

export function rates(h, bal, today) {
  const open = h.accts.filter(a => !(a.closed && a.closed <= today) && canRate(a)).map(a => ({ a, bal: bal.on(a.id, today) })).filter(x => x.bal !== null);
  const line = x => ({ id: x.a.id, name: x.a.name, kind: x.a.kind, bal: x.bal, rate: x.a.rate, full: !!(x.a.owed && x.a.kind === 'card' && x.a.full), year: yearly(x.a, x.bal) }), high = (p, q) => q.rate - p.rate || q.bal - p.bal;
  const known = open.filter(x => hasRate(x.a)), earn = known.filter(x => !x.a.owed).map(line).sort(high), cost = known.filter(x => x.a.owed).map(line).sort(high);
  // Only accounts where a rate is expected are asked about. Investments move with the market.
  const missing = open.filter(x => !hasRate(x.a) && x.bal > 0 && (x.a.owed || CASH.includes(x.a.kind))).map(x => ({ id: x.a.id, name: x.a.name }));
  const sum = l => l.reduce((n, x) => n + x.year, 0), cash = earn.filter(x => CASH.includes(x.kind)), best = cash[0], low = cash.filter(x => x.bal >= 100000).pop(), debt = cost.find(x => !x.full && x.bal > 0), notes = [];
  // Said for each $1,000, because how much can move depends on the bills ahead.
  if (best && low && best.rate - low.rate >= 0.25) notes.push(`Each $1,000 in ${best.name} ${each('earns about', best.rate)} a year. In ${low.name} it ${each('earns about', low.rate)}.`);
  if (debt && best) notes.push(`Each $1,000 owed on ${debt.name} ${each('costs about', debt.rate)} a year. The most your cash earns is ${each('about', best.rate)}, in ${best.name}.`);
  const alike = cost.filter(x => !x.full && x.bal > 0);
  if (alike.length > 1 && alike[0].rate - alike[alike.length - 1].rate >= 0.25) notes.push(`Of what you owe, ${alike[0].name} costs the most for each dollar and ${alike[alike.length - 1].name} the least.`);
  return { earn, cost, missing, earned: sum(earn), paid: sum(cost), notes };
}
