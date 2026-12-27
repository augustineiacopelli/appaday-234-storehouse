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
// Lower priority numbers are tried first.
export const matchRule = (desc, rules) => orderRules(rules).find(r => matches(r.match, r.pattern, desc)) || null;

// How each rule is doing, worked out from the ledger: how often it decides, how often an earlier rule
// beats it to a match (shadowed), and how often the household chose something else.
export function ruleReport(rules, txns) {
  const list = orderRules(rules), stat = {};
  rules.forEach(r => { stat[r.id] = { hits: 0, shadowed: 0, by: {}, agree: 0, last: '', sum: 0 }; });
  const seen = new Map();
  for (const t of txns) {
    const d = tidy(t.raw || t.desc);
    if (!seen.has(d)) seen.set(d, list.filter(r => matches(r.match, r.pattern, d)));
    seen.get(d).forEach((r, i, all) => {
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
    const r = matchRule(t.raw || t.desc, rules);
    if (r && r.cat !== t.cat) out.push({ txn: t, cat: r.cat, rule: r });
  }
  return out;
}
