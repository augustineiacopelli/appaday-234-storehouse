// The to-do list for the ledger: things that are wrong, then things worth a look. Also spending flags and goals.
import { addDays, dayNum } from './dates.js';
import { isPlaceholder, isSplit, partsOf, splitOk } from './ledger.js';
import { matches } from './rules.js';
import { copies } from './copies.js';

export function review(h, today) {
  const year = today.slice(0, 4), recent = addDays(today, -27), big = h.set.bigCredit, out = [], twins = {};
  const add = (txn, why, problem) => out.push({ txn, why, problem });
  const key = t => [t.date, t.acct, t.amt].join('|');
  h.txns.forEach(t => { if (t.date >= recent) (twins[key(t)] = twins[key(t)] || []).push(t); });
  // However old a copy is, it is counted twice, so these come first and are never timed out.
  const pairs = copies(h.txns), drops = new Set(), mate = new Map();
  pairs.forEach(({ keep, drop }) => { add(drop, `Here twice, also as ${keep.desc}`, true); out[out.length - 1].copyOf = keep; drops.add(drop); mate.set(keep, drop); });
  for (const t of h.txns) {
    if (drops.has(t)) continue;
    if (t.date.slice(0, 4) < year && t.date < recent || !t.amt) continue;
    if (isSplit(t) && !splitOk(t)) { add(t, 'Split does not add up', true); continue; }
    const cats = partsOf(t).map(p => p.cat);
    if (cats.some(c => !c)) { add(t, 'No category', true); continue; }
    if (cats.some(c => !h.cat[c])) { add(t, 'Its category no longer exists', true); continue; }
    const vague = cats.find(c => isPlaceholder(h.cat[c].name)); if (vague) { add(t, `Still in "${h.cat[vague].name}"`, true); continue; }
    if (partsOf(t).some(p => h.cat[p.cat].kind === 'income' && p.amt < 0)) { add(t, 'Income category on money out', true); continue; }
    if (t.date < recent || t.ok) continue;
    const kind = h.cat[cats[0]].kind, owed = h.acct[t.acct] && h.acct[t.acct].owed;
    if (kind === 'expense' && t.amt >= big) add(t, 'Large credit in an expense category', false);
    else if (kind === 'transfer' && t.amt >= big && !owed) add(t, 'Transfer in that may have funded spending', false);
    const twin = twins[key(t)].find(x => x !== t && x !== mate.get(t) && x.desc.toLowerCase() !== t.desc.toLowerCase());
    if (twin) add(t, `Possible duplicate of ${twin.desc}`, false);
  }
  return out.sort((a, b) => b.problem - a.problem || (a.txn.date < b.txn.date ? 1 : -1));
}

// Flags that have passed their yellow or red limit in the last 28 days.
export function flagged(h, today) {
  const from = addDays(today, -27);
  return h.flags.filter(f => f.on !== false).map(f => {
    const hits = h.txns.filter(t => t.date >= from && t.date <= today && t.amt < 0 && (f.patterns || []).some(p => matches(f.match, p, t.raw || t.desc)));
    const total = -hits.reduce((s, t) => s + t.amt, 0), red = !!f.red && total >= f.red;
    return { flag: f, hits, total, red, on: red || !!f.yellow && total >= f.yellow, limit: red ? f.red : f.red || f.yellow };
  });
}

// Savings goals: what is there, what is left, and what each month has to bring.
export function goalStatus(g, bal, today) {
  const have = g.acct ? bal.on(g.acct, today) || 0 : g.saved || 0, left = Math.max(0, g.target - have);
  const months = g.by ? Math.max(0, (dayNum(g.by) - dayNum(today)) / 30.4375) : null;
  return { have, left, done: !left, share: g.target ? Math.min(1, Math.max(0, have / g.target)) : 0, late: left > 0 && months === 0,
    monthly: left && months ? Math.ceil(left / Math.max(1, months)) : null };
}
