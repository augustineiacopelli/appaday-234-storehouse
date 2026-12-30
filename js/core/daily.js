// The daily update: which open accounts want a file or a typed balance today, and which already have one.
import { dateIn } from './dates.js';

// A household can leave the list off (set.daily false), and any account can be left out of it (acct.quiet).
export function dailyList(h, bal, today) {
  const newest = {}, came = {}, days = {}, day = b => days[b] || (days[b] = isNaN(Date.parse(b)) ? '-' : dateIn(h.set.timezone, Date.parse(b)));
  h.txns.forEach(t => {
    if (!(newest[t.acct] >= t.date)) newest[t.acct] = t.date;
    if (t.batch && !came[t.acct] && day(t.batch) === today) came[t.acct] = true;
  });
  const typed = new Set(h.bals.filter(b => b.date === today).map(b => b.acct));
  return h.accts.filter(a => !a.closed && !a.quiet).map(a => {
    const last = a.live ? null : bal.basis(a.id, today);
    return { acct: a, file: !!a.live, done: a.live ? !!came[a.id] : typed.has(a.id), through: newest[a.id] || '', last: last ? last.date : '', cents: a.live ? null : bal.on(a.id, today) };
  });
}
// Done once is done for the day, for everyone who shares the household.
export const dailyDue = (h, bal, today) => h.set.daily !== false && h.set.dailyDone !== today && dailyList(h, bal, today).some(x => !x.done);
