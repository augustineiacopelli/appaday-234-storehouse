// What changed and when, worked out from the log this device keeps, and how to take one change back.
const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
// Things other records lean on. Taking back their arrival would leave the rest pointing at nothing.
const LEANED_ON = ['acct', 'cat', 'group', 'person', 'set'];

// log: pages of whole records, oldest first. One save stamps the same time on everything in it. A page with mixed times
// is a copy of the household or came from sharing, so it only says where things stood.
// Returns changes, newest first: { at, by, items: [{ id, t, was, now, added }] }, was and now holding only what differs.
export function changesIn(log) {
  const at = new Map(), out = [];
  let open = null;
  log.forEach(page => {
    const time = page.length && page[0].at, one = !!time && page.every(r => r.at === time);
    if (!one || !open || open.at !== time) open = one ? { at: time, by: page[0].by || '', items: [] } : null;
    page.forEach(r => {
      const old = at.get(r.id); at.set(r.id, r);
      if (!open) return;
      const was = {}, now = {};
      new Set(Object.keys(r).concat(Object.keys(old || {}))).forEach(k => { if (k !== 'at' && k !== 'by' && k !== 'id' && !same(r[k], old && old[k])) { was[k] = old && old[k] != null ? old[k] : null; now[k] = r[k] == null ? null : r[k]; } });
      if (!Object.keys(now).length) return;
      if (!open.items.length) out.push(open);
      open.items.push({ id: r.id, t: r.t, was, now, added: !old });
    });
  });
  return out.reverse();
}
export const canTakeBack = c => c.items.every(x => !x.added || !LEANED_ON.includes(x.t));
// The edits that take a change back. Anything altered again since then stays as it is now, and is counted in later.
export function takeBack(change, get) {
  const changes = []; let later = 0;
  change.items.forEach(x => {
    const r = get(x.id); if (!r) return;
    if (x.added) { if (!r.del) changes.push({ id: x.id, set: { del: true, ...(r.k && { k: 'undone|' + x.id }) } }); return; }
    const set = {}, keys = Object.keys(x.now).filter(k => same(r[k], x.now[k]));
    // A category and a split are one choice, so they go back together or not at all.
    const sorted = ['cat', 'parts'].filter(k => k in x.now), moved = sorted.some(k => !keys.includes(k));
    keys.forEach(k => { if (!moved || !sorted.includes(k)) set[k] = x.was[k]; });
    if (Object.keys(set).length) changes.push({ id: x.id, set });
    if (keys.length < Object.keys(x.now).length) later++;
  });
  return { changes, later };
}
