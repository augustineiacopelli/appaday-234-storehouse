// The record format's version, and how older data is brought up to date.
// To add a field: write it, and treat a missing value as its default. No migration needed.
// To change what a field means: raise SCHEMA, add a function here, and add a test.
export const SCHEMA = 1;

// MIGRATIONS[n] takes every record at version n and returns the changes that bring it to n + 1.
export const MIGRATIONS = {};

export class TooNew extends Error { constructor() { super('This household was saved by a newer Storehouse. Refresh the page to update.'); this.kind = 'toonew'; } }

export function migrate(recs, steps = MIGRATIONS, target = SCHEMA) {
  const set = recs.find(r => r.t === 'set');
  let v = set && set.schema || target;
  if (v > target) throw new TooNew();
  const all = new Map(recs.map(r => [r.id, r])), out = [];
  for (; v < target; v++) for (const c of steps[v]([...all.values()]).concat({ id: 'set', set: { schema: v + 1 } })) { out.push(c); all.set(c.id, { ...all.get(c.id), id: c.id, ...c.set }); }
  return out;
}
