// Turns the flat list of records into the household the rest of core reads. One record list, one shape.
export const TYPES = { txn: 'txns', acct: 'accts', bal: 'bals', cat: 'cats', group: 'groups', plan: 'plans', rule: 'rules', flag: 'flags',
  person: 'people', bill: 'bills', goal: 'goals', pay: 'pays', hist: 'hists', note: 'notes', fmt: 'fmts', sub: 'subs' };
export const DEFAULTS = { household: 'My household', timezone: 'America/Chicago', fullMonth: true, tolerance: 10000, bigCredit: 50000, milestones: [], lockMinutes: 15, importDays: 0, daily: true, closures: true,
  email: { on: false, trial: true, hour: 6, to: [], summaryOnly: false, ai: true, recaps: true } };

const byOrder = (a, b) => (a.order || 0) - (b.order || 0) || String(a.name || '').localeCompare(String(b.name || ''));

export function household(records) {
  const h = { set: { ...DEFAULTS } };
  for (const k in TYPES) h[TYPES[k]] = [];
  for (const r of records) {
    if (r.t === 'set') h.set = { ...DEFAULTS, ...r, email: { ...DEFAULTS.email, ...r.email } };
    else if (!r.del && TYPES[r.t]) h[TYPES[r.t]].push(r);
  }
  h.txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq || 0) - (b.seq || 0)));
  for (const k of ['accts', 'cats', 'groups', 'goals']) h[k].sort(byOrder);
  h.plans.sort((a, b) => (a.start < b.start ? -1 : 1));
  h.cat = Object.fromEntries(h.cats.map(c => [c.id, c]));
  h.acct = Object.fromEntries(h.accts.map(a => [a.id, a]));
  return h;
}
export const planOf = h => ({ fullMonth: h.set.fullMonth, versions: h.plans });
export const catName = (h, id) => (h.cat[id] ? h.cat[id].name : 'Needs a category');
export const acctName = (h, id) => (h.acct[id] ? h.acct[id].name : 'Unknown account');

// The heading an account sits under, here and in the email: its own, or the one for its type.
export const PLURAL = { checking: 'Checking', savings: 'Savings', cash: 'Cash', card: 'Credit cards', loan: 'Loans and mortgages', investment: 'Investments', retirement: 'Retirement', health: 'Health accounts', property: 'Property', vehicle: 'Vehicles', other: 'Other' };
export const headingOf = a => a.group || PLURAL[a.kind] || 'Other';
