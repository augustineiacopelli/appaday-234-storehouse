// Category rules and spending flags share one matcher.
const tidy = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

export function matches(match, pattern, text) {
  const s = tidy(text), p = tidy(pattern);
  if (!p) return false;
  if (match === 'exact') return s === p;
  if (match === 'starts') return s.startsWith(p);
  if (match === 'regex') { try { return new RegExp(pattern, 'i').test(s); } catch (e) { return false; } }
  return s.includes(p);
}
export const orderRules = rules => rules.filter(r => r.on !== false && !r.del).sort((a, b) => (a.priority || 0) - (b.priority || 0) || (a.id < b.id ? -1 : 1));
// Everything a rule asks for has to be true. pattern: words in the description. not: words that rule it out, with commas
// between. lo and hi: cents, without a sign, either may be empty. way: 'in' or 'out'. acct: one account.
const none = v => v == null || v === '';
const sized = r => !none(r.lo) || !none(r.hi);
export const ruleReady = r => !!tidy(r.pattern) || sized(r);
const wordsFit = (r, text) => (tidy(r.pattern) ? matches(r.match, r.pattern, text) : sized(r)) && !tidy(r.not).split(',').some(w => w.trim() && text.includes(w.trim()));
const restFits = (r, t) => { const size = Math.abs(t.amt); return (none(r.lo) || size >= r.lo) && (none(r.hi) || size <= r.hi) && (!r.way || (r.way === 'in' ? t.amt > 0 : t.amt < 0)) && (!r.acct || r.acct === t.acct); };
const textOf = t => tidy(t.raw || t.desc);
export const fits = (r, t) => restFits(r, t) && wordsFit(r, textOf(t));
// Lower priority numbers are tried first.
export const matchRule = (t, rules) => { const text = textOf(t); return orderRules(rules).find(r => restFits(r, t) && wordsFit(r, text)) || null; };

const LIMITS = ['not', 'way', 'acct', 'lo', 'hi'];
// The same question asked twice, whatever category each one gives.
export const sameRule = (a, b) => tidy(a.pattern) === tidy(b.pattern) && a.match === b.match && LIMITS.every(k => tidy(none(a[k]) ? '' : String(a[k])) === tidy(none(b[k]) ? '' : String(b[k])));
// True when b would also catch everything a does, as far as can be told from the two rules alone.
export function narrower(a, b) {
  const p = tidy(a.pattern), q = tidy(b.pattern), same = p === q && a.match === b.match;
  const words = !q || same || a.match !== 'regex' && b.match !== 'regex' && b.match !== 'exact' && (b.match === 'starts' ? a.match !== 'contains' && p.startsWith(q) : p.includes(q));
  return words && !sameRule(a, b) && (!tidy(b.not) || tidy(a.not) === tidy(b.not)) && (!b.way || a.way === b.way) && (!b.acct || a.acct === b.acct) && (none(b.lo) || !none(a.lo) && a.lo >= b.lo) && (none(b.hi) || !none(a.hi) && a.hi <= b.hi);
}
// A new rule goes first, but never ahead of one that covers a special case of it.
export function placeFor(rule, rules) {
  const list = orderRules(rules), at = r => r.priority || 0, special = list.filter(r => narrower(r, rule));
  if (!special.length) return Math.min(10, ...rules.map(at)) - 1;
  const last = at(special[special.length - 1]), next = list.find(r => at(r) > last);
  return next ? (last + at(next)) / 2 : last + 10;
}

// How each rule is doing, worked out from the ledger: how often it decides, how often an earlier rule
// beats it to a match (shadowed), and how often the household chose something else.
export function ruleReport(rules, txns) {
  const list = orderRules(rules), stat = {};
  rules.forEach(r => { stat[r.id] = { hits: 0, shadowed: 0, by: {}, agree: 0, last: '', sum: 0 }; });
  const seen = new Map();
  for (const t of txns) {
    const d = textOf(t);
    if (!seen.has(d)) seen.set(d, list.filter(r => wordsFit(r, d)));
    seen.get(d).filter(r => restFits(r, t)).forEach((r, i, all) => {
      const s = stat[r.id];
      if (i) { s.shadowed++; s.by[all[0].id] = (s.by[all[0].id] || 0) + 1; return; }
      s.hits++; s.sum += t.amt;
      if (t.cat === r.cat) s.agree++;
      if (t.date > s.last) s.last = t.date;
    });
  }
  return stat;
}
// What the rules would change in these transactions. The person looks before anything is saved.
export function replay(rules, txns, onlyEmpty) {
  const out = [];
  for (const t of txns) {
    if (t.parts && t.parts.length || onlyEmpty && t.cat) continue;
    const r = matchRule(t, rules);
    if (r && r.cat !== t.cat) out.push({ txn: t, cat: r.cat, rule: r });
  }
  return out;
}
