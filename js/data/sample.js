// Builds the invented Harper household from sample/harper.json, ending today, so the sample is never out of date.
// It is only ever held in memory. A real household's data is opened by a different path and the two never mix.
import { addDays, addMonths, dayNum, dayStr, monthEnd } from '../core/dates.js';
import { txnKey } from '../core/import.js';
import { payee, subId } from '../core/subs.js';
import { starter } from './starter.js';
import { SCHEMA } from './schema.js';

const DAYS = 790;
export function buildSample(s, today) {
  let seed = 234;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const out = starter(), from = addDays(today, -DAYS), txns = [];
  let n = 0;
  const add = (t, o, id) => { const r = { id: id || `s-${t}-${++n}`, t, del: false, ...o }; out.push(r); return r; };
  add('set', { schema: SCHEMA, household: s.household, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago', fullMonth: true, tolerance: 10000, bigCredit: 50000, milestones: [15000000, 20000000, 25000000], email: { on: true, trial: true, hour: 6, to: ['jo@example.com', 'sam@example.com'], summaryOnly: false, ai: true } }, 'set');
  s.people.forEach(([id, name, email]) => add('person', { name, email }, id));
  const spend = (date, desc, amt, cat, acct, more) => { if (date >= from && date <= today) txns.push({ date, desc, amt, cat: cat && 'c-' + cat, acct, ...more }); };

  for (let m = from.slice(0, 7); m <= today.slice(0, 7); m = addMonths(m, 1)) {
    s.monthly.forEach(([day, desc, amt, cat, acct, wave]) => { const swing = wave ? 1 + wave * Math.cos((+m.slice(5) - 1) / 6 * Math.PI) * 0.7 : 1; spend(`${m}-${String(day).padStart(2, '0')}`, desc, Math.round(amt * swing), cat, acct); });
    // Each price runs from so many months ago until the next one starts.
    s.subscriptions.forEach(([desc, day, acct, prices]) => { const p = prices.filter(([ago]) => m >= addMonths(today.slice(0, 7), -ago)).pop(); if (p) spend(`${m}-${String(day).padStart(2, '0')}`, desc, -p[1], 'subscriptions', acct); });
    // The card is paid off each month with what was charged the month before.
    const prev = addMonths(m, -1), owed = -txns.filter(t => t.acct === 'card' && t.date.slice(0, 7) === prev && t.amt < 0).reduce((a, t) => a + t.amt, 0), day = m + '-21';
    if (owed && day <= today) { spend(day, 'Everyday Card payment', -owed, 'transfer', 'checking'); spend(day, 'Payment thank you', owed, 'transfer', 'card'); }
    // Habits, day by day, so each month's card total is known before the next month's payment.
    for (let d = m + '-01'; d <= monthEnd(m + '-01') && d <= today; d = addDays(d, 1)) s.habits.forEach(([odds, names, [lo, hi], cat]) => { if (rand() < odds) spend(d, names[Math.floor(rand() * names.length)], -Math.round(lo + rand() * (hi - lo)), cat, rand() < 0.86 ? 'card' : 'checking'); });
  }
  s.pay.forEach(([every, start, desc, amt, cat, person, gross, lines]) => {
    for (let k = dayNum(start) % every; k <= dayNum(today); k += every) { const d = dayStr(k); if (d < from) continue; spend(d, desc, amt, cat, 'checking'); add('pay', { date: d, person, employer: desc.replace(' payroll', ''), gross, net: amt, lines }); }
  });
  // Things for the review list and the tour to show.
  const d = k => addDays(today, -k);
  spend(d(2), 'Tony\'s Auto and Brake', -38600, 'car-repair', 'card'); spend(d(1), 'Prairie Hardware 0417', -6284, '', 'card'); spend(d(1), 'Check 1187', -12000, '', 'checking', { check: '1187' }); spend(d(3), 'Lakeside Clinic refund', 54000, 'medical', 'checking');
  const split = { date: d(4), desc: 'Big Box Store', amt: -13240, acct: 'card', cat: 'c-household', parts: [{ cat: 'c-household', amt: -8240, note: 'Paper goods, soap' }, { cat: 'c-groceries', amt: -5000, note: '' }] };
  if (split.date >= from) txns.push(split);

  txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.amt - a.amt));
  // The opening checking balance is worked back from today's, so the sample always ends on a sensible figure.
  const move = id => txns.filter(t => t.acct === id).reduce((a, t) => a + t.amt, 0);
  txns.forEach((t, i) => add('txn', { ...t, raw: t.desc, seq: i, k: txnKey(t) }, 's-txn-' + i));
  const months = []; for (let m = from.slice(0, 7); m <= today.slice(0, 7); m = addMonths(m, 1)) months.push(m);
  s.accounts.forEach(([id, name, kind, more, now, grow], i) => {
    add('acct', { name, kind, order: i, group: '', owed: false, live: false, quick: false, ...more }, id);
    if (more.live) add('bal', { acct: id, date: addDays(from, -1), cents: more.owed ? now + move(id) : now - move(id) });
    else months.forEach((m, k) => { const back = months.length - 1 - k, date = back ? m + '-01' : addDays(today, -3); if (date >= from) add('bal', { acct: id, date: date < from ? from : date, cents: Math.round(now - (grow || 0) * back * (1 + 0.25 * Math.sin(k))) }); });
  });
  const lines = {};
  Object.entries(s.plan.committed).forEach(([k, v]) => { lines['c-' + k] = v; }); Object.entries(s.plan.discretionary).forEach(([k, v]) => { lines['c-' + k] = v; });
  add('plan', { start: from.slice(0, 5) + '01-01', income: Math.round(s.plan.income * 0.96), surplus: s.plan.surplus, lines: { ...lines, 'c-mortgage': 118900 } });
  add('plan', { start: addMonths(today.slice(0, 7), -9) + '-01', income: s.plan.income, surplus: s.plan.surplus, lines });
  s.rules.forEach(([pattern, cat], i) => add('rule', { pattern, match: 'contains', cat: 'c-' + cat, priority: (i + 1) * 10, on: true, note: '' }));
  s.flags.forEach(([name, patterns, yellow, red, person]) => add('flag', { name, patterns, match: 'contains', yellow, red, person, on: true }));
  s.subscriptions.filter(x => x[4]).forEach(([desc, , acct, , ago]) => add('sub', { cancelled: d(ago) }, subId(payee(desc) + '|' + acct)));
  s.goals.forEach(([name, target, acct, days], i) => add('goal', { name, target, acct, by: addDays(today, days), order: i }));
  add('ai', { date: today, ...s.summary }, 'ai');
  s.notes.forEach((text, i) => add('note', { text, from: i ? '' : d(6), to: i ? '' : addDays(today, 25) }));
  // Next dates come from the recipe, so bills line up with the ledger.
  s.monthly.filter(x => x[4] === 'checking').forEach(([day, name, amt, cat, acct]) => add('bill', { name, amt, acct, cat: 'c-' + cat, every: 'month', next: `${addMonths(today.slice(0, 7), -1)}-${String(day).padStart(2, '0')}`, until: '', auto: true }));
  add('bill', { name: 'Everyday Card payment', amt: -150000, acct: 'checking', cat: 'c-transfer', every: 'month', next: addMonths(today.slice(0, 7), -1) + '-21', until: '', auto: true });
  s.pay.forEach(([every, start, name, amt, cat]) => add('bill', { name, amt, acct: 'checking', cat: 'c-' + cat, every: '2week', next: dayStr(dayNum(today) - ((dayNum(today) - dayNum(start)) % every + every) % every), until: '', auto: true }));
  return out;
}
export const loadSample = async () => (await fetch('sample/harper.json', { cache: 'no-cache' })).json();
