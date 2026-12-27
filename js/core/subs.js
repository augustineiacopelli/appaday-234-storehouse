// Finds subscriptions and other regular charges in the household's own history. Nothing leaves the device to do it.
import { addDays, dayNum, shortDate } from './dates.js';
import { median, usd } from './money.js';
import { acctName, catName } from './household.js';

export const PER_YEAR = { week: 52, '2week': 26, halfmonth: 24, month: 12, quarter: 4, year: 1 };
// Kinds where two or more are often more than a household meant to have.
const KINDS = [['video', 2, /netflix|hulu|disney ?(plus|\+)|\bhbo|\bmax com|paramount ?(plus|\+)|peacock|youtube (premium|tv)|prime video|apple tv|crunchyroll|movie stream|show box|\bstream/],
  ['music', 1, /spotify|apple music|pandora|tidal|sirius|youtube music|audible|\bmusic|\btune/], ['storage', 1, /icloud|google (one|storage)|dropbox|onedrive|backblaze|cloud storage/],
  ['delivery', 1, /instacart|doordash|dashpass|walmart ?(plus|\+)|shipt|uber ?one|grubhub/], ['fitness', 1, /\bgym|fitness|peloton|ymca|strava|\bfit /], ['news', 2, /new york times|nytimes|wall street|washington post|wsj|newspaper|\bnews|magazine/]];
const LIKELY = /subscri|membership|\bapple com bill|microsoft|adobe|canva|openai|anthropic|claude|chatgpt|github|nordvpn|norton|mcafee|ancestry|duolingo|patreon|substack|amazon prime|hallow|formed|\bvpn/;
const NOT_SUB = /utilit|electric|water|gas|mortgage|rent|loan|insur|payment|tax|tuition|child|giving|charit|tithe|debt|phone|internet|school/i;

export const payee = s => s.toLowerCase().replace(/[#*]?\d[\d-]*/g, ' ').replace(/[^a-z+ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const kindOf = name => { const k = KINDS.find(x => x[2].test(name)); return k ? k[0] : ''; };
export const subId = key => 'sub-' + key.replace(/[^a-z0-9]+/gi, '-').slice(0, 90);

function cadence(list) {
  const gaps = list.slice(1).map((t, i) => dayNum(t.date) - dayNum(list[i].date)), g = median(gaps), near = (a, b) => g >= a && g <= b;
  const every = near(6, 8) ? 'week' : near(13, 14.9) ? '2week' : near(15, 16.5) ? 'halfmonth' : near(28, 32) ? 'month' : near(88, 95) ? 'quarter' : near(355, 376) ? 'year' : '';
  return every && gaps.filter(x => Math.abs(x - g) <= (every === 'year' ? 12 : 4)).length >= 0.75 * gaps.length ? { every, gap: g } : null;
}
// A steady price, or one that moved once from one steady price to another. Anything else is shopping, not a subscription.
function price(list) {
  const amts = list.map(t => -t.amt), last = amts[amts.length - 1], close = (a, b) => Math.abs(a - b) <= Math.max(50, 0.02 * b);
  let i = amts.length - 1; while (i > 0 && close(amts[i - 1], last)) i--;
  if (i === 0) return { amt: last };
  const before = amts.slice(0, i), was = before[before.length - 1];
  if (before.length > 1 && close(before[before.length - 2], was)) return { amt: last, was, since: list[i].date };
  if (amts.length < 3) return null;
  const mid = median(amts.slice(-4));
  return amts.slice(-4).every(a => Math.abs(a - mid) <= Math.max(300, 0.25 * mid)) ? { amt: Math.round(mid), varies: true } : null;
}

// { list, alerts, monthly }. list holds subscriptions and bills; what a person marked is in records of type sub.
export function findSubs(h, today) {
  const from = addDays(today, -800), by = {}, marks = {}, out = [];
  h.subs.forEach(m => { marks[m.id] = m; });
  for (const t of h.txns) {
    if (t.date < from || t.date > today || t.amt >= 0 || h.cat[t.cat] && h.cat[t.cat].kind !== 'expense') continue;
    const k = payee(t.desc); if (k) (by[k + '|' + t.acct] = by[k + '|' + t.acct] || []).push(t);
  }
  const consider = (key, list) => {
    if (list.length < 2) return false;
    const recent = list.slice(-14), c = cadence(recent), p = c && price(recent); if (!p) return false;
    const last = list[list.length - 1], name = key.split('|')[0], cat = h.cat[last.cat] ? catName(h, last.cat) : '', kind = kindOf(name), sure = !!kind || LIKELY.test(name) || /subscri|member|stream|software/i.test(cat);
    if (list.length < 3 && !(sure && !p.varies) && c.every !== 'year' || c.every === 'week' && !sure) return false;
    const mark = marks[subId(key)] || {}, amt = p.amt, late = dayNum(today) - dayNum(last.date) > c.gap + (c.gap > 80 ? 20 : 10);
    const isSub = mark.kind ? mark.kind === 'sub' : sure || !p.varies && amt <= 6000 && !NOT_SUB.test(cat) && !NOT_SUB.test(name);
    const after = mark.cancelled ? list.filter(t => t.date > addDays(mark.cancelled, 3)) : [];
    if (late && !mark.cancelled) return true; // regular once, over now
    out.push({ key, id: subId(key), payee: name, name: last.desc, acct: last.acct, cat: last.cat || '', kind, sub: isSub, every: c.every, amt, was: p.was && Math.abs(p.was - amt) > 49 ? p.was : 0, since: p.since || '', varies: !!p.varies, yearly: Math.round(amt * PER_YEAR[c.every]), last: last.date, first: list[0].date,
      next: addDays(last.date, Math.round(c.gap)), cancelled: mark.cancelled || '', ok: mark.ok || '', state: !mark.cancelled ? 'on' : after.length ? 'charging' : late || addDays(last.date, Math.round(c.gap) + 5) < today ? 'stopped' : 'waiting', after: after.length ? after[after.length - 1].date : '' });
    return true;
  };
  for (const key in by) {
    if (consider(key, by[key])) continue;
    // Two plans from one company in one account: each price is a series of its own.
    const each = {}; by[key].forEach(t => { (each[t.amt] = each[t.amt] || []).push(t); });
    const sets = Object.keys(each).filter(a => each[a].length > 2); if (sets.length > 1 && sets.length < 5) sets.forEach(a => consider(key + '|' + -a, each[a]));
  }
  out.sort((a, b) => b.yearly - a.yearly);
  const live = out.filter(s => s.sub && s.state !== 'stopped'), alerts = [], say = (s, type, date, text) => { if (!(s.ok && s.ok >= date)) alerts.push({ id: s.id, type, date, name: s.name, text }); };
  live.forEach(s => {
    if (s.state === 'charging') alerts.push({ id: s.id, type: 'charging', date: s.after, name: s.name, text: `You marked this cancelled on ${shortDate(s.cancelled)}, and it charged ${usd(s.amt)} on ${shortDate(s.after)}.` });
    else if (s.was && s.amt > s.was && s.since > addDays(today, -120)) say(s, 'up', s.since, `Went from ${usd(s.was)} to ${usd(s.amt)} on ${shortDate(s.since)}. That is ${usd((s.amt - s.was) * PER_YEAR[s.every])} more a year.`);
  });
  const groups = (key, min) => { const g = {}; live.filter(s => s.state === 'on' && s[key]).forEach(s => { (g[s[key]] = g[s[key]] || []).push(s); }); return Object.keys(g).filter(k => g[k].length > (min(k))).map(k => [k, g[k]]); };
  groups('payee', () => 1).forEach(([, l]) => { const d = l.reduce((m, s) => (s.first > m ? s.first : m), ''), accts = [...new Set(l.map(s => acctName(h, s.acct)))]; say(l[0], 'twice', d, `${l.length} separate charges${accts.length > 1 ? `, on ${accts.join(' and ')}` : ''}: ${l.map(s => usd(s.amt)).join(' and ')}.`); });
  groups('kind', k => KINDS.find(x => x[0] === k)[1]).forEach(([k, l]) => { const names = [...new Set(l.map(s => s.name))]; if (names.length > KINDS.find(x => x[0] === k)[1]) say(l[0], 'same', l.reduce((m, s) => (s.first > m ? s.first : m), ''), `One of ${names.length} ${k} services: ${names.join(', ')}. Together ${usd(Math.round(l.reduce((n, s) => n + s.yearly, 0) / 12))} a month.`); });
  const rank = { charging: 0, twice: 1, up: 2, same: 3 };
  alerts.sort((a, b) => rank[a.type] - rank[b.type]);
  return { list: out, alerts, yearly: live.reduce((n, s) => n + s.yearly, 0), count: live.length };
}
