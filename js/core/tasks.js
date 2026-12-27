// Suggested actions go to a Task Manager list. The same advice comes back in new words from day to day, so an action
// is skipped when it matches one that is open or was finished in the last few days.
const PREFIX = 'from budget report ', RECENT = 5;
const STOP = new Set(('a an the to of for and or in on at by with from into onto its it is are be been this that these those once next before after so as if any all your our their until when then than now per via up out back about over each which who will would should can could may might do does please also still just very').split(' '));
const stem = w => (/\d/.test(w) ? w : w.length > 5 && /ing$/.test(w) ? w.slice(0, -3) : w.length > 4 && /ed$/.test(w) ? w.slice(0, -2) : w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + 'y' : w.length > 3 && /s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
// Dollar amounts are left out because they drift daily.
const words = s => new Set(String(s).toLowerCase().replace(/\$\s*[\d,]*\.?\d+|\b\d{1,3}(,\d{3})+(\.\d+)?\b|\b\d+\.\d{2}\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(w => w.length > 1 && !STOP.has(w)).map(stem));
const same = s => String(s).toLowerCase().replace(/\s+/g, ' ').replace(/[\s.!;:,]+$/, '').trim();

export function alike(a, b) {
  if (same(a) === same(b)) return true;
  const x = words(a), y = words(b), shared = [...x].filter(w => y.has(w)).length;
  if (!shared) return false;
  return shared / (x.size + y.size - shared) >= 0.5 || shared >= 4 && shared / Math.min(x.size, y.size) >= 0.7;
}
// Budget tasks that are open, or were finished since the cutoff date.
export function budgetTasks(tasks, today, addDays) {
  const cutoff = addDays(today, -RECENT), out = { open: [], done: [] };
  (tasks || []).forEach(t => {
    if (!t || String(t.notes || '').indexOf(PREFIX) !== 0 || !String(t.task || '').trim()) return;
    const days = Object.keys(t.doneDates || {}).filter(d => t.doneDates[d]).sort();
    if (!days.length) out.open.push(t.task); else if (days[days.length - 1] >= cutoff) out.done.push(t.task);
  });
  return out;
}
export function freshActions(actions, known) {
  const out = [];
  actions.forEach(a => { if (!known.concat(out).some(k => alike(a, k))) out.push(a); });
  return out;
}
export const newTask = (text, id, uid, today, now) => ({ id, uid, priority: '*', location: 'H', task: text, cost: 'N', minutes: '30', repeats: 'N', notes: PREFIX + today,
  dateCreated: now.slice(0, 19).replace('T', ' '), lastModified: now, doneDates: {}, snoozeUntil: '' });
