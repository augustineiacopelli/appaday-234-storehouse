// The daily update: which open accounts want a file or a typed balance, which already have one, and in what order.
import { addDays, addMonths, dateIn, monthEnd } from './dates.js';
import { still } from './closed.js';

export const EVERY = { day: 'Every day', week: 'Once a week', two: 'Every two weeks', month: 'Once a month', quarter: 'Every three months', never: 'Never' };
// quiet is how leaving an account out was stored at first.
export const rhythm = a => a.every || (a.quiet ? 'never' : 'day');
// The day an account comes up again, counted from its last update. The 31st becomes the last day of a shorter month.
export function comesUp(every, last) {
  if (every === 'week' || every === 'two') return addDays(last, every === 'week' ? 7 : 14);
  if (every !== 'month' && every !== 'quarter') return addDays(last, 1);
  const first = addMonths(last, every === 'month' ? 1 : 3) + '-01', day = first.slice(0, 8) + last.slice(8);
  return day < monthEnd(first) ? day : monthEnd(first);
}
// Every open account, in the household's own order (set.dailyOrder), then files before balances. due: it belongs in
// today's list. asked is the last day it was dealt with there, which an update that brought nothing new needs.
// closed: it would be due, but its bank or market has not been open since.
export function dailyList(h, bal, today) {
  const newest = {}, came = {}, own = h.set.dailyOrder || [], at = x => { const i = own.indexOf(x.acct.id); return i < 0 ? own.length : i; };
  h.txns.forEach(t => {
    if (!(newest[t.acct] >= t.date)) newest[t.acct] = t.date;
    if (t.batch && !(came[t.acct] >= t.batch) && !isNaN(Date.parse(t.batch))) came[t.acct] = t.batch;
  });
  return h.accts.filter(a => !a.closed).map(a => {
    const basis = a.live ? null : bal.basis(a.id, today), last = a.live ? came[a.id] ? dateIn(h.set.timezone, Date.parse(came[a.id])) : '' : basis ? basis.date : '';
    const every = rhythm(a), seen = a.asked > last ? a.asked : last, next = seen && comesUp(every, seen), up = every === 'day' || every !== 'never' && (!next || next <= today), closed = up && h.set.closures !== false && still(a.kind, seen, today);
    return { acct: a, file: !!a.live, done: last === today, through: newest[a.id] || '', last, cents: a.live ? null : bal.on(a.id, today), every, next, closed, due: up && !closed };
  }).map((x, i) => ({ x, i })).sort((p, q) => at(p.x) - at(q.x) || q.x.file - p.x.file || p.i - q.i).map(p => p.x);
}
// Done once is done for the day, for everyone who shares the household.
export const dailyDue = (h, bal, today) => h.set.daily !== false && h.set.dailyDone !== today && dailyList(h, bal, today).some(x => x.due && !x.done);
