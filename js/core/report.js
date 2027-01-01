// Gathers one day's report from the household. The email, Home and the AI facts all read this one object,
// so they cannot disagree.
import { addDays, addMonths, dayNum, fullDate, monthEnd, shortDate, weekday } from './dates.js';
import { usd } from './money.js';
import { acctName, catName, headingOf } from './household.js';
import { isSplit, partsOf } from './ledger.js';
import { budgetTable } from './budget.js';
import { balances, mainAcct, netSeries } from './balances.js';
import { cashBills, everyday, forecast, occurrences } from './forecast.js';
import { flagged, review } from './review.js';
import { findSubs } from './subs.js';

export const catLabel = (h, t) => (isSplit(t) ? 'Split: ' : '') + [...new Set(partsOf(t).map(p => catName(h, p.cat)))].join(', ');

// Days since the newest transaction, once it is long enough to throw the month off. A long weekend is not.
const late = days => (days >= 5 ? days : 0);

// The most accounts listed under one heading.
const MOST = 8;

// Checking over the next days: { rows, low, start, daily } or null when there is no checking account.
export function cashAhead(h, bal, today, days) {
  const main = mainAcct(h), start = main ? bal.on(main.id, today) : null;
  if (start === null) return null;
  const daily = h.set.everyday != null ? h.set.everyday : everyday(h, today);
  return { start, daily, ...forecast(start, cashBills(h, main.id), today, days, daily) };
}

export function buildReport(h, today, opts = {}) {
  const bal = balances(h), main = mainAcct(h), month = budgetTable(h, 'month', today), year = budgetTable(h, 'year', today);
  const since = opts.since || addDays(today, -30), net = bal.net(today), series = netSeries(h, bal, addDays(since, 0), today);
  const was = series.length ? series[0] : null, yearOf = Object.fromEntries(year.groups.map(g => [g.id, g]));
  const ahead = cashAhead(h, bal, today, 14), list = review(h, today), over = month.groups.filter(g => g.spent - g.budget >= 50);
  const bills = h.bills.flatMap(b => occurrences(b, today, addDays(today, 7)).map(d => ({ d, name: b.name, amt: b.amt }))).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(0, 12);
  const value = a => bal.on(a.id, today), open = h.accts.filter(a => !a.closed && value(a) !== null);
  // The same headings as the Accounts page, in the same order, with the largest first under each. A list past the limit keeps
  // the smaller ones in one line, so every list still adds up to its total. Empty accounts are only counted.
  const kinds = {}, line = a => ({ name: a.name + (a.owed ? ', owed' : ''), cents: value(a), note: a.live ? '' : `As of ${shortDate(bal.basis(a.id, today).date)}` });
  open.filter(a => value(a)).forEach(a => { const k = headingOf(a); (kinds[k] = kinds[k] || []).push(a); });
  const where = Object.keys(kinds).map(name => {
    const list = kinds[name].sort((a, b) => value(b) - value(a)), allOwed = list.every(a => a.owed), sum = l => l.reduce((s, a) => s + value(a) * (a.owed && !allOwed ? -1 : 1), 0), few = list.length > MOST + 1 ? list.slice(0, MOST) : list, more = list.slice(few.length);
    return { name, total: sum(list), rows: few.map(line).concat(more.length ? { name: `${more.length} smaller ones`, cents: sum(more), note: '' } : []) };
  });
  const past = h.txns.filter(t => t.date >= addDays(today, -3) && t.date < today).reverse(), last = h.txns[h.txns.length - 1];
  const newest = h.bals.reduce((d, b) => (b.date > d ? b.date : d), '');
  const gap = month.spent - month.budget, subs = findSubs(h, today), fresh = addDays(today, -7);
  return {
    household: h.set.household, day: today, date: `${weekday(today)}, ${shortDate(today)}`, url: opts.url || '', summaryOnly: !!h.set.email.summaryOnly,
    subject: 'Storehouse: ' + [month.budget && !h.set.email.summaryOnly ? `${usd(Math.abs(gap), true)} ${gap > 0 ? 'over' : 'under'} plan` : `report for ${shortDate(today)}`, list.length ? `${list.length} to sort` : ''].filter(Boolean).join(', '),
    month: { spent: month.spent, budget: month.budget }, year: { spent: year.spent, budget: year.budget },
    checking: { name: main ? main.name : '', now: main ? value(main) || 0 : 0, avg: main ? bal.average28(main.id, today) || 0 : 0 },
    net: { now: net ? net.net : 0, was: was ? was.net : 0, since: was && was.date < today ? shortDate(was.date) : '' }, quick: bal.quick(today),
    ai: opts.ai || null, aiProblem: opts.aiProblem || '', problem: opts.problem || '',
    review: list.map(x => ({ id: x.txn.id, date: shortDate(x.txn.date), desc: x.txn.desc, amt: x.txn.amt, acct: acctName(h, x.txn.acct), why: x.why })),
    flags: flagged(h, today).filter(f => f.on).map(f => ({ name: f.flag.name, total: f.total, limit: f.limit, count: f.hits.length, red: f.red, who: (h.people.find(p => p.id === f.flag.person) || { name: 'the household' }).name })),
    over: over.map(g => { const y = yearOf[g.id] || { spent: 0, budget: 0 }; return { id: g.id, name: g.name, spent: g.spent, budget: g.budget, ySpent: y.spent, yBudget: y.budget }; }).sort((a, b) => b.spent - b.budget - a.spent + a.budget),
    // The email mentions each finding for a week, so it does not nag.
    subs: { count: subs.count, yearly: subs.yearly, news: subs.alerts.filter(a => a.type !== 'same' && a.date >= fresh).map(a => ({ name: a.name, text: a.text })) },
    withinCount: month.groups.length - over.length,
    bills: bills.map(b => ({ date: `${weekday(b.d).slice(0, 3)}, ${shortDate(b.d)}`, name: b.name, amt: b.amt })),
    low: ahead && { bal: ahead.low.bal, date: shortDate(ahead.low.date), through: shortDate(addDays(today, 14)) },
    recent: past.map(t => ({ date: shortDate(t.date), desc: t.desc, amt: t.amt, cat: catLabel(h, t), acct: acctName(h, t.acct) })),
    where, empty: open.filter(a => !value(a)).length,
    asOf: { txns: last ? fullDate(last.date) : 'no imports yet', balances: newest ? fullDate(newest) : 'no one yet', behind: last ? late(dayNum(today) - dayNum(last.date)) : 0 }
  };
}

// The two email charts as plain points. The worker draws them.
export function chartData(h, today) {
  const bal = balances(h), main = mainAcct(h), out = [], say = p => usd(p.v, true);
  const s = netSeries(h, bal, addDays(today, -365), today), by = {};
  s.forEach(p => { by[p.date.slice(0, 7)] = { label: shortDate(p.date), v: p.net }; });
  const nw = Object.keys(by).sort().map(k => by[k]);
  if (nw.length > 2) out.push({ title: 'Net worth, last 12 months', points: nw, alt: `Net worth went from ${say(nw[0])} to ${say(nw[nw.length - 1])}.` });
  const ck = main ? bal.lows(main.id, today).filter(p => p.v !== null).map(p => ({ label: shortDate(p.date), v: p.v })) : [];
  if (ck.length > 2) { const v = ck.map(p => p.v); out.push({ title: `${main.name}, lowest balance each day`, points: ck, alt: `Over ${ck.length} days it ranged from ${usd(Math.min(...v), true)} to ${usd(Math.max(...v), true)} and is ${say(ck[ck.length - 1])} today.` }); }
  return out;
}

// The last day to use when looking at an earlier month or year; today for the current one.
export const asOfMonth = (m, today) => (m >= today.slice(0, 7) ? today : monthEnd(m + '-01'));
export const asOfYear = (y, today) => (String(y) >= today.slice(0, 4) ? today : y + '-12-31');
export const monthsBack = (today, n) => Array.from({ length: n }, (_, i) => addMonths(today.slice(0, 7), -i));
