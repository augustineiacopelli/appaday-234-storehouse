// What was actually spent and earned. amt is signed cents: money in is +, money out is -.

// A split is parts of one transaction, so nothing is ever counted twice.
export const isSplit = t => !!(t.parts && t.parts.length);
export const splitOk = t => !isSplit(t) || t.parts.reduce((s, p) => s + p.amt, 0) === t.amt;
// Until a split adds up, the whole amount counts as uncategorized.
export const partsOf = t => (!isSplit(t) ? [{ cat: t.cat || '', amt: t.amt }] : splitOk(t) ? t.parts : [{ cat: '', amt: t.amt }]);

// Net cents by category from a through b, inclusive.
export function netByCat(txns, a, b) {
  const out = {};
  for (const t of txns) {
    if (t.del || t.date < a || t.date > b) continue;
    for (const p of partsOf(t)) out[p.cat || ''] = (out[p.cat || ''] || 0) + p.amt;
  }
  return out;
}
