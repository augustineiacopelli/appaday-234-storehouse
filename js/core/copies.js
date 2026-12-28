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

const worth = t => (isSplit(t) && splitOk(t) ? 4 : 0) + (t.cat ? 2 : 0) + (t.note || t.check ? 1 : 0);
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
      const drop = list.find((x, j) => j > i && !used.has(x) && (x.batch || '') !== (keep.batch || '') && tidy(x.raw || x.desc) !== tidy(keep.raw || keep.desc) && sameWords(x.raw || x.desc, keep.raw || keep.desc));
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
