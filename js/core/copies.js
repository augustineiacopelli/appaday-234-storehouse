// The same transaction under two wordings. Banks change how much of a description they send, so "Transfer Pat Harper"
// in one download can be "Transfer" in the next. The day, the amount and the account still agree to the cent.
import { isSplit, splitOk } from './ledger.js';

const tidy = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

// True when one wording is the other one cut short: at the end of a word, or anywhere once there is plenty to go by.
export function sameWords(a, b) {
  const p = tidy(a), q = tidy(b), x = p.length <= q.length ? p : q, y = x === p ? q : p;
  if (!x || !y.startsWith(x)) return false;
  const last = x[x.length - 1], next = y[x.length] || ' ';
  return !/[a-z0-9]/.test(next) || !/[a-z0-9]/.test(last) || x.length >= 12 && !(/\d/.test(last) && /\d/.test(next));
}

// True when the bank's own running balance after both is the same. With the same day, amount and account that is one line
// of one statement, whatever the bank calls it: a second purchase would have moved the balance again.
export const sameSpot = (a, b) => a.bal != null && b.bal != null && a.bal === b.bal;

const worth = t => (isSplit(t) && splitOk(t) ? 4 : 0) + (t.cat ? 2 : 0) + (t.note || t.check ? 1 : 0);
// Rows worded exactly alike are never copies: an import only adds one when the file lists it more often than it is here.
const like = (a, b) => { const p = a.raw || a.desc, q = b.raw || b.desc; return tidy(p) !== tidy(q) && (sameSpot(a, b) || sameWords(p, q)); };
// Pairs already in the household, each with the one to keep: the one with more done to it, then the older one.
// One download never lists a purchase twice, so two rows that came in together are two purchases. So are two from a
// spreadsheet. apart is set once the household says so too.
export function copies(txns) {
  const groups = new Map(), out = [];
  txns.forEach(t => { if (t.del || t.apart || !t.amt) return; const k = t.date + '|' + t.amt + '|' + t.acct, g = groups.get(k); if (g) g.push(t); else groups.set(k, [t]); });
  groups.forEach(g => {
    if (g.length < 2) return;
    const list = g.slice().sort((a, b) => worth(b) - worth(a) || (a.seq || 0) - (b.seq || 0)), used = new Set();
    list.forEach((keep, i) => {
      if (used.has(keep)) return;
      const pool = list.filter((x, j) => j > i && !used.has(x) && (x.batch || '') !== (keep.batch || '') && like(x, keep)), drop = pool.find(x => sameSpot(x, keep)) || pool[0];
      if (drop) { used.add(keep); used.add(drop); out.push({ keep, drop }); }
    });
  });
  return out.sort((a, b) => (a.keep.date < b.keep.date ? 1 : a.keep.date > b.keep.date ? -1 : 0));
}
// Removes one of a pair. Whatever only the removed one had moves to the one that stays.
export function dropCopy(keep, drop) {
  const set = {};
  if (!isSplit(keep) && isSplit(drop) && splitOk(drop)) set.parts = drop.parts; else if (!isSplit(keep) && !keep.cat && drop.cat) set.cat = drop.cat;
  ['note', 'check'].forEach(k => { if (!keep[k] && drop[k]) set[k] = drop[k]; });
  return [{ id: drop.id, set: { del: true } }, ...(Object.keys(set).length ? [{ id: keep.id, set }] : [])];
}
