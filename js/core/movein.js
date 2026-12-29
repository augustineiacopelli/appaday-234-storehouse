// Moving in from a spreadsheet, and checking the two agree while both are in use.
//
// A map says what each tab holds and what each account name becomes. The same map reads the first copy and every later
// one. It can be made on screen or loaded from a file:
//   { tabs: [{ tab, job, header, columns, ... }], accounts: [{ from: [names], name, kind, ... }], people: [], paidTo: {} }
import { columnsReady, guessColumns, guessDateStyle, tableRows } from './import.js';
import { monthStart, parseDate, yearStart } from './dates.js';
import { toCents } from './money.js';
import { budgetTable } from './budget.js';
import { isPlaceholder, partsOf } from './ledger.js';
import { sameRule } from './rules.js';

const text = v => String(v == null ? '' : v).replace(/&amp;/g, '&').trim().replace(/\s+/g, ' ');
const lower = v => text(v).toLowerCase();

// What a tab can hold, and the columns each kind needs. A star marks the ones it cannot do without.
export const JOBS = {
  txn: { name: 'Transactions', columns: { date: 'Date*', desc: 'Description*', amount: 'Amount', debit: 'Money out', credit: 'Money in', bal: 'Running balance', check: 'Check number', cat: 'Category', acct: 'Account', note: 'Note' } },
  list: { name: 'Account balances on one date', columns: { name: 'Account*', value: 'Balance*' } },
  dated: { name: 'Account balances by date', columns: { date: 'Date*', name: 'Account*', value: 'Balance*' } },
  hist: { name: 'Net worth by date', columns: { date: 'Date*', net: 'Net worth*', cash: 'Quick cash' } },
  plan: { name: 'Budget plan', columns: { name: 'Category*', group: 'Group', type: 'Committed or discretionary' } },
  cats: { name: 'Category list', columns: { name: 'Category*', group: 'Group' } },
  pay: { name: 'Paychecks', columns: { date: 'Date*', employer: 'Employer', person: 'Person', gross: 'Gross pay*', net: 'Take-home*' } },
  rules: { name: 'Category rules', columns: { pattern: 'Text to look for*', cat: 'Category*', match: 'Contains or exact', priority: 'Order', on: 'On or off', note: 'Note' } },
  flags: { name: 'Spending to watch', columns: { name: 'Name*', patterns: 'Text to look for*', match: 'Contains or exact', person: 'Person', yellow: 'First limit*', red: 'Second limit', on: 'On or off' } },
  notes: { name: 'Household notes', columns: { text: 'Note*', from: 'From', to: 'Until' } },
  month: { name: 'This month by category (to compare)', columns: { name: 'Category*', actual: 'Actual*', budget: 'Budget' } },
  year: { name: 'This year by category (to compare)', columns: { name: 'Category*', actual: 'Actual*', budget: 'Budget' } }
};
const WORDS = {
  name: ['account/security', 'account', 'account name', 'category', 'subcategory', 'sub category', 'name', 'expenses'], value: ['current balance', 'balance', 'value', 'amount'], group: ['rollup category', 'group', 'category group', 'parent'], type: ['type'],
  net: ['net worth', 'total net worth', 'net', 'net pay', 'take-home', 'take home'], cash: ['quick cash', 'current assets', 'cash'], employer: ['employer', 'company'], person: ['person', 'recipient', 'who', 'owner'], gross: ['gross pay', 'gross'],
  pattern: ['pattern', 'text', 'contains'], patterns: ['descriptions', 'patterns', 'text'], cat: ['category'], match: ['matchtype', 'match type', 'match'], priority: ['priority', 'order'], on: ['enabled', 'on', 'active'], note: ['notes', 'note'],
  yellow: ['yellowthreshold', 'yellow', 'first limit', 'limit'], red: ['redthreshold', 'red', 'second limit'], text: ['comment', 'comments', 'note', 'notes', 'text'], from: ['valid_date', 'from', 'start', 'start date'], to: ['expiry_date', 'to', 'until', 'end', 'end date'],
  date: ['date', 'pay date', 'check date', 'as of'], actual: ['actual', 'spent'], budget: ['budget', 'budgeted', 'planned']
};
export const jobReady = s => (s.job === 'txn' ? columnsReady(s.columns) : Object.entries(JOBS[s.job].columns).every(([k, n]) => !n.endsWith('*') || s.columns[k] != null));

export function guessFor(job, header) {
  if (job === 'txn') return guessColumns(header.map(text));
  const h = header.map(lower), out = {}, used = {};
  for (const k in JOBS[job].columns) { const i = (WORDS[k] || []).map(w => h.findIndex((x, n) => x === w && !used[n])).find(n => n >= 0); if (i != null) { out[k] = i; used[i] = true; } }
  return out;
}
// The most likely use of a tab, from its first rows. Returns null when nothing fits; the person can still choose.
export function guessTab(rows) {
  for (const job of ['txn', 'pay', 'flags', 'rules', 'hist', 'dated', 'plan', 'list', 'notes']) {
    for (let r = 0; r < Math.min(rows.length, 30); r++) {
      const columns = guessFor(job, rows[r]);
      if (!jobReady({ job, columns })) continue;
      if (job === 'plan' && (columns.type == null || !versionRows(rows, r))) continue;
      return { job, header: r, columns, ...(job === 'plan' ? versionRows(rows, r) : {}) };
    }
  }
  return null;
}
// Plan versions sit side by side: a row of start dates and a row of incomes above the table, one column for each version.
function versionRows(rows, header) {
  const find = re => { const i = rows.slice(0, header).findIndex(r => re.test(lower(r[0]))); return i < 0 ? null : i; };
  const startRow = find(/^(effective|start)/), incomeRow = find(/income/), surplusRow = find(/^planned surplus|^(yearly )?savings/);
  return startRow === null || incomeRow === null ? null : { startRow, incomeRow, surplusRow };
}
export function headerRow(rows) {
  let best = 0, most = 0;
  rows.slice(0, 30).forEach((r, i) => { const n = r.filter(c => typeof c === 'string' && c.trim() && !parseDate(c)).length; if (n > most) { most = n; best = i; } });
  return best;
}

// ---------- account names ----------
// Leaves out what does not belong in a name: account digits, vehicle numbers, rates, "as of" dates, typed-in averages.
export const cleanName = s => text(text(s).replace(/\bVIN:?\s*\S+/gi, '').replace(/\bmileage:?\s*[\d,]+/gi, '').replace(/\((?:as of|[\d.]+\s*%)[^)]*\)/gi, '').replace(/\s-?\s*avg\.? bal.*$/i, '').replace(/\s*-\s*(replenish|joint acct).*$/i, '')
  .replace(/(?:^|\s)[-#x*]+\s*\d{3,}\b/g, '').replace(/\s-\s*$/, '').replace(/^"([^"]*)"/, '$1'));
// A rate written into an account's name, such as (4.00% APY). It is trimmed from the name, so it is kept here instead.
export const rateIn = s => { const m = /\(\s*(\d*\.?\d+)\s*%[^)]*\)|(\d*\.?\d+)\s*%\s*(?:apy|apr)\b/i.exec(text(s)); return m ? Number(m[1] || m[2]) : null; };
// The same account keeps the same key when its balance, date or rate is retyped.
export const nameKey = s => lower(cleanName(s)).replace(/[^a-z]+/g, ' ').trim();
const SUMS = /\btotals?\b|net worth|surplus|deficit|^sum\b/i;
export function findAcct(map, name) {
  const k = nameKey(name);
  return (map.accounts || []).find(a => a.from.some(f => nameKey(f) === k)) || null;
}

// An account already here that may be the same one under a slightly different name, or null. It is only ever a
// suggestion: two cards from one bank look alike too.
const PLAIN = /^(a|and|of|the|my|our|account|acct|bank|card|cc|credit|cash|checking|savings?|loan|fund|joint|cu|fcu|n|s)$/;
export function likeAcct(a, accts) {
  const words = n => nameKey(n).split(' ').filter(w => w && !PLAIN.test(w)), mine = words(a.name);
  let best = null, most = 0;
  accts.forEach(o => {
    if (o.kind !== a.kind && a.kind !== 'other' || lower(o.name) === lower(a.name)) return;
    const his = words(o.name), n = mine.length && his.length ? mine.filter(w => his.includes(w)).length : o.kind === a.kind ? 0.5 : 0;
    if (n > most) { most = n; best = o; }
  });
  return best;
}

// ---------- reading ----------
const cell = (r, i) => (i == null ? '' : r[i] == null ? '' : r[i]);
const yes = v => !(v === false || /^(false|no|off|0)$/i.test(text(v)));
// The date a report was made, from words like "Balances (3/14/2026)" or "Valid 3/1 through 3/14/2026" near its top.
export function reportDate(rows) {
  const top = rows.slice(0, 4).flat().filter(c => typeof c === 'string'), dated = /\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}/g, hit = top.map(c => c.match(dated)).find(Boolean), d = hit ? parseDate(hit[hit.length - 1]) : null;
  // An archived file often goes on writing today's date, so a title such as "2025 Budget" has the last word.
  const title = top.map(c => c.replace(dated, '')).map(c => /\b20\d\d\b/.exec(c)).find(Boolean);
  return title && (!d || d.slice(0, 4) > title[0]) ? title[0] + '-12-31' : d;
}

// Old split rows: a parent marked SPLIT, then rows of the same day and account that add up to it.
export function foldSplits(rows, c) {
  const amt = r => (c.amount != null ? toCents(cell(r, c.amount)) || 0 : (toCents(cell(r, c.credit)) || 0) - (toCents(cell(r, c.debit)) || 0)), isParent = r => /^split\b/i.test(text(cell(r, c.cat)));
  const out = [], parts = new Map(), open = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    out.push(r);
    if (c.cat == null || !isParent(r)) continue;
    const want = amt(r), near = [], words = lower(cell(r, c.desc)); let sum = 0, n = 0, alike = 0;
    for (let j = i + 1; want && j < rows.length && near.length < 40 && !isParent(rows[j]); j++) {
      const x = rows[j], who = text(cell(x, c.acct));
      if (cell(x, c.date) !== cell(r, c.date) || who && who !== text(cell(r, c.acct))) break;
      near.push(x); sum += amt(x);
      if (alike === near.length - 1 && lower(cell(x, c.desc)) === words) alike++;
      // A cent or two off is rounding when the rows carry the parent's own description.
      if (sum === want || alike === near.length && Math.abs(sum - want) <= 2) { n = near.length; break; }
    }
    // Rows with the parent's description are its parts even when they do not add up. The app then asks for a fix, and
    // nothing is counted twice.
    const list = near.slice(0, n || alike), off = n ? want - list.reduce((s, x) => s + amt(x), 0) : 0;
    if (list.length) {
      parts.set(r, list.map((x, k) => ({ cat: text(cell(x, c.cat)), amt: amt(x) + (k ? 0 : off), note: /^split alloc/i.test(text(cell(x, c.note))) ? '' : text(cell(x, c.note)) }))); i += list.length;
      if (!n) open.push(r);
    }
    else open.push(r);
  }
  return { rows: out, parts, open };
}

// Turns one tab into plain data. rows is the whole tab, spec the map's entry for it.
export function readTab(rows, spec) {
  const c = spec.columns, body = rows.slice(spec.header + 1, spec.last ? spec.last + 1 : undefined).filter(r => r.some(x => text(x))), at = (r, k) => text(cell(r, c[k])), day = (r, k) => parseDate(cell(r, c[k])), cents = (r, k) => toCents(cell(r, c[k])), out = { job: spec.job, tab: spec.tab, asOf: null, rows: [], bad: 0 };
  const take = (list, ok) => list.forEach(x => (ok(x) ? out.rows.push(x) : out.bad++));
  if (spec.job === 'txn') {
    const f = foldSplits(body, c), got = tableRows(f.rows, { columns: c, sign: spec.sign || 'normal', dateStyle: spec.dateStyle || guessDateStyle(body, c.date), keep: true });
    out.rows = got.rows.filter(r => !r.pending).map(({ row, pending, ...r }) => ({ ...r, acct: r.acct || spec.account || '', cat: /^split\b/i.test(r.cat) ? '' : r.cat, ...(f.parts.has(row) ? { parts: f.parts.get(row) } : {}) }));
    out.bad = got.bad.length; out.openSplits = f.open.length;
    out.asOf = out.rows.length ? out.rows[out.rows.length - 1].date : null;
  } else if (spec.job === 'list') {
    out.asOf = spec.date || reportDate(rows);
    out.rows = body.map(r => ({ name: at(r, 'name'), cents: typeof cell(r, c.value) === 'string' && /[a-z]/i.test(cell(r, c.value)) ? null : cents(r, 'value') })).filter(x => x.name && x.cents !== null);
  } else if (spec.job === 'dated') take(body.map(r => ({ date: day(r, 'date'), name: at(r, 'name'), cents: cents(r, 'value') })), x => x.date && x.name && x.cents !== null);
  else if (spec.job === 'hist') take(body.map(r => ({ date: day(r, 'date'), net: cents(r, 'net'), cash: cents(r, 'cash') })), x => x.date && x.net !== null);
  else if (spec.job === 'plan') Object.assign(out, readPlan(rows, spec));
  else if (spec.job === 'cats') out.rows = body.map(r => ({ name: at(r, 'name'), group: at(r, 'group') })).filter(x => x.name && !SUMS.test(x.name));
  else if (spec.job === 'pay') {
    const known = Object.values(c), extra = rows[spec.header].map((n, i) => [text(n), i]).filter(([n, i]) => n && !known.includes(i));
    take(body.map(r => ({ date: day(r, 'date'), employer: at(r, 'employer'), person: at(r, 'person'), gross: cents(r, 'gross'), net: cents(r, 'net'), lines: Object.fromEntries(extra.map(([n, i]) => [n, toCents(cell(r, i))]).filter(x => x[1])) })), x => x.date && x.gross !== null && x.net !== null);
  } else if (spec.job === 'rules') take(body.map(r => ({ pattern: at(r, 'pattern'), cat: at(r, 'cat'), match: /exact|equal/i.test(at(r, 'match')) ? 'exact' : 'contains', priority: Number(at(r, 'priority')) || 0, on: yes(cell(r, c.on)), note: at(r, 'note') })), x => x.pattern && x.cat);
  else if (spec.job === 'flags') take(body.map(r => ({ name: at(r, 'name'), patterns: String(cell(r, c.patterns)).split(/\r?\n|\|/).map(text).filter(Boolean), match: /exact|equal/i.test(at(r, 'match')) ? 'exact' : 'contains', person: at(r, 'person'), yellow: cents(r, 'yellow'), red: cents(r, 'red'), on: yes(cell(r, c.on)) })), x => x.name && x.patterns.length && x.yellow !== null);
  else if (spec.job === 'notes') out.rows = body.map(r => ({ text: String(cell(r, c.text)).trim(), from: day(r, 'from'), to: day(r, 'to') })).filter(x => x.text);
  else { out.asOf = spec.date || reportDate(rows); out.rows = body.map(r => ({ name: at(r, 'name'), actual: cents(r, 'actual'), budget: cents(r, 'budget') })).filter(x => x.name && (x.actual !== null || x.budget !== null)); }
  return out;
}
function readPlan(rows, s) {
  const c = s.columns, known = Object.values(c), starts = rows[s.startRow] || [], out = { rows: [], versions: [], bad: 0 };
  const cols = starts.map((v, i) => [parseDate(v), i]).filter(([d, i]) => d && !known.includes(i));
  const lines = rows.slice(s.header + 1).filter(r => /^(committed|discretionary|fixed|variable)/i.test(text(cell(r, c.type))) && text(cell(r, c.name)));
  out.rows = lines.map(r => ({ name: text(cell(r, c.name)), group: text(cell(r, c.group)), type: /^(committed|fixed)/i.test(text(cell(r, c.type))) ? 'committed' : 'discretionary' }));
  out.versions = cols.map(([start, i]) => {
    // Flexible lines are written as a share of income, either 0.12 or 12.
    const num = r => Number(cell(r, i)) || 0, flex = lines.filter((_, k) => out.rows[k].type === 'discretionary').reduce((m, r) => m + num(r), 0), scale = flex > 1.5 ? 100 : 1;
    return { start, income: toCents(cell(rows[s.incomeRow] || [], i)) || 0, surplus: s.surplusRow == null ? 0 : toCents(cell(rows[s.surplusRow] || [], i)) || 0, lines: Object.fromEntries(lines.map((r, k) => [out.rows[k].name, out.rows[k].type === 'committed' ? toCents(num(r)) : num(r) / scale]).filter(x => x[1])) };
  });
  return out;
}

// ---------- pairing rows ----------
// Matches spreadsheet rows to stored ones: the same words first, then the same day, amount and account, since a bank
// often words a row differently on its website and in its files. Each stored row is used once.
export function pairUp(rows, stored) {
  const exact = new Map(), loose = new Map(), used = new Set(), put = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  const lk = r => [r.date, r.amt, r.acct].join('|'), ek = r => lk(r) + '|' + lower(r.raw || r.desc), take = (m, k) => { const l = m.get(k); while (l && l.length) { const x = l.shift(); if (!used.has(x)) { used.add(x); return x; } } return null; };
  stored.forEach(t => { put(exact, ek(t), t); put(loose, lk(t), t); });
  const pairs = [], left = [], fresh = [];
  rows.forEach(r => { const t = take(exact, ek(r)); if (t) pairs.push([r, t]); else left.push(r); });
  left.forEach(r => { const t = take(loose, lk(r)); if (t) pairs.push([r, t]); else fresh.push(r); });
  return { pairs, fresh, extra: stored.filter(t => !used.has(t)) };
}

// ---------- what moving in would do ----------
// data: readTab results. stored: every transaction record, removed ones too, so nothing removed comes back.
// Returns { changes, counts, notes }: ready to save, but nothing is saved here.
export function buildMove(h, data, map, { newId, today, stored = h.txns }) {
  const changes = [], counts = {}, notes = [], say = s => { if (!notes.includes(s)) notes.push(s); };
  const add = (t, rec) => { const { id = newId(), ...rest } = rec, r = { id, t, ...rest }; changes.push({ id, set: { t, del: false, ...rest } }); counts[t] = (counts[t] || 0) + 1; return r; };
  const of = job => data.filter(d => d.job === job), named = list => new Map(list.map(x => [lower(x.name), x]));
  const people = named(h.people), person = n => { if (!text(n)) return ''; const k = lower(n); if (!people.has(k)) people.set(k, add('person', { name: text(n) })); return people.get(k).id; };
  (map.people || []).forEach(person);

  // Categories: from the plan and category lists first, since those say the group and type, then any a row mentions.
  const cats = named(h.cats), groups = named(h.groups), firstMove = !h.txns.length && !h.plans.length;
  const lists = of('plan').length + of('cats').length > 0;
  if (firstMove && lists) {
    // The starter set gives way to the household's own names. Anything with the same name is kept.
    const mine = new Set(of('plan').concat(of('cats')).flatMap(d => d.rows).map(r => lower(r.name))), theirGroups = new Set(of('plan').concat(of('cats')).flatMap(d => d.rows).map(r => lower(r.group)));
    h.cats.forEach(c => { if (/^c-/.test(c.id) && c.kind !== 'transfer' && !mine.has(lower(c.name))) { changes.push({ id: c.id, set: { del: true } }); cats.delete(lower(c.name)); } });
    h.groups.forEach(g => { if (/^g-/.test(g.id) && !theirGroups.has(lower(g.name)) && !h.cats.some(c => c.group === g.id && cats.has(lower(c.name)))) { changes.push({ id: g.id, set: { del: true } }); groups.delete(lower(g.name)); } });
  }
  const transfer = h.cats.find(c => c.kind === 'transfer'), group = n => { if (!text(n)) return ''; const k = lower(n); if (!groups.has(k)) groups.set(k, add('group', { name: text(n), order: groups.size })); return groups.get(k).id; };
  const flow = {}, spent = new Set(), unlisted = { in: [], out: [] };
  of('txn').forEach(d => d.rows.forEach(r => (r.parts || [r]).forEach(x => { const k = lower(x.cat); flow[k] = (flow[k] || 0) + x.amt; if (x.amt < 0) spent.add(k); })));
  const cat = (n, how = {}) => {
    const k = lower(n);
    if (!k || isPlaceholder(k) || (map.uncategorized || []).some(x => lower(x) === k)) return '';
    if (transfer && ((map.transfers || []).some(x => lower(x) === k) || /^(cash |internal )?transfers?$|^(credit )?card payments?$/i.test(k))) return transfer.id;
    if (!cats.has(k)) {
      // One nobody listed is income when it only ever brings money in.
      const kind = how.kind || (!how.listed && flow[k] > 0 && !spent.has(k) ? 'income' : 'expense');
      cats.set(k, add('cat', { name: text(n), group: groups.has(k) ? groups.get(k).id : group(how.group), kind, type: kind === 'income' ? '' : how.type || 'discretionary', roll: false, order: cats.size })); if (!how.listed) (kind === 'income' ? unlisted.in : unlisted.out).push(text(n));
    }
    return cats.get(k).id;
  };
  data.forEach(d => { if (d.job === 'plan' || d.job === 'cats') d.rows.forEach(r => {
    const old = h.cats.find(c => lower(c.name) === lower(r.name)), id = cat(r.name, { listed: true, group: r.group, type: r.type, kind: d.as });
    // A starter category that shares a name takes the spreadsheet's spelling, group and type.
    if (firstMove && old && id === old.id) changes.push({ id, set: { name: r.name, group: group(r.group), kind: d.as || 'expense', type: d.as === 'income' ? '' : r.type || old.type } });
  }); });

  // Plan versions, matched by start date.
  of('plan').forEach(d => d.versions.forEach(v => {
    if (h.plans.some(p => p.start === v.start)) return;
    const lines = {}; for (const n in v.lines) { const id = cat(n, { listed: true }); if (id) lines[id] = v.lines[n]; }
    add('plan', { start: v.start, income: v.income, surplus: v.surplus, lines });
  }));

  // Accounts.
  const accts = named(h.accts), taken = new Set((map.accounts || []).filter(a => !a.drop).map(a => lower(a.name))), free = h.accts.filter(a => !a.closed && !taken.has(lower(a.name)));
  const acctId = name => {
    const a = findAcct(map, name);
    if (!a || a.drop) return '';
    const k = lower(a.name);
    if (!accts.has(k)) { const near = likeAcct(a, free); if (near) say(`${a.name} is added as a new account. It looks like ${near.name}, which is already here. If they are the same, go back and join them.`); const { from, drop, extra, person: who, ...rest } = a; accts.set(k, add('acct', { group: '', ...rest, person: person(who), order: accts.size })); }
    return accts.get(k).id;
  };
  (map.accounts || []).forEach(a => { if (!a.drop) acctId(a.from[0]); });

  // Transactions, oldest first.
  const txns = [], lost = {};
  of('txn').forEach(d => {
    if (d.bad) say(`${d.bad} rows in ${d.tab} have no readable date, description or amount.`);
    if (d.openSplits) say(`${d.openSplits} split rows in ${d.tab} do not add up. They arrive marked as unfinished.`);
    d.rows.forEach(r => { const id = acctId(r.acct); if (id) txns.push({ ...r, acct: id }); else { const k = text(r.acct) || 'no account'; lost[k] = (lost[k] || 0) + 1; } });
  });
  for (const k in lost) say(`${lost[k]} transactions with ${k === 'no account' ? 'no account name' : 'account "' + k + '"'} are left out.`);
  // Two files can overlap, so rows are paired with what is stored one file at a time.
  const placed = pairUp(txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)), stored);
  let seq = stored.reduce((n, t) => Math.max(n, t.seq || 0), 0);
  placed.fresh.forEach(r => add('txn', txnFrom(r, cat, ++seq)));
  if (placed.pairs.length) say(`${placed.pairs.length} transactions are already here, so they are left alone.`);

  // Typed balances. A live account needs one to start from.
  const typed = new Set(h.bals.map(b => b.acct + b.date)), bal = (id, date, c) => { if (id && date && date <= today && !typed.has(id + date)) { typed.add(id + date); add('bal', { acct: id, date, cents: c }); } };
  of('list').forEach(d => { if (!d.asOf) say(`${d.tab} has no date, so its balances count as today's.`); d.rows.forEach(r => bal(acctId(r.name), d.asOf || today, r.cents)); });
  of('dated').forEach(d => d.rows.forEach(r => bal(acctId(r.name), r.date, r.cents)));

  // Rates written into the names, for accounts that have none yet. The newest file is read first.
  let rated = 0; const seenRate = new Set();
  [...of('list'), ...of('dated')].forEach(d => d.rows.forEach(r => {
    const rate = rateIn(r.name), id = rate === null ? '' : acctId(r.name); if (!id || seenRate.has(id)) return; seenRate.add(id);
    const old = h.acct[id], made = changes.find(c => c.id === id && c.set.t === 'acct');
    if (made) { if (made.set.rate == null) { made.set.rate = rate; rated++; } } else if (old && old.rate == null) { changes.push({ id, set: { rate } }); rated++; }
  }));
  if (rated) say(`${rated} ${rated === 1 ? 'account gets its' : 'accounts get their'} interest rate from the name in the spreadsheet. Check them under Interest rates.`);

  // Net worth history, one record a month.
  const months = {}; of('hist').forEach(d => d.rows.forEach(r => { if (r.date <= today) (months[r.date.slice(0, 7)] = months[r.date.slice(0, 7)] || {})[r.date.slice(8)] = [r.net, r.cash]; }));
  for (const m in months) { const old = h.hists.find(x => x.month === m); if (old) changes.push({ id: old.id, set: { days: { ...months[m], ...old.days } } }); else add('hist', { id: 'h-' + m, month: m, days: months[m] }); }

  const has = (list, f) => list.some(f) || changes.some(c => c.set.t && f(c.set));
  of('pay').forEach(d => d.rows.forEach(r => { const who = person(r.person || (map.paidTo || {})[r.employer]); if (!has(h.pays, p => p.gross != null && p.date === r.date && p.gross === r.gross && lower(p.employer) === lower(r.employer))) add('pay', { ...r, person: who }); }));
  of('rules').forEach(d => d.rows.forEach(r => { if (!has(h.rules, x => x.pattern && sameRule(x, r))) add('rule', { ...r, cat: cat(r.cat) }); }));
  of('flags').forEach(d => d.rows.forEach(r => { if (!has(h.flags, x => x.patterns && lower(x.name) === lower(r.name))) add('flag', { ...r, person: person(r.person) }); }));
  of('notes').forEach(d => d.rows.forEach(r => { if (!has(h.notes, x => x.text === r.text)) add('note', r); }));
  if (firstMove && lists) {
    // Starter groups whose categories all went to the spreadsheet's own groups are left with nothing in them.
    const at = new Map(h.cats.map(c => [c.id, c.group])), gone = new Set(); changes.forEach(({ id, set }) => { if (set.del) { at.delete(id); gone.add(id); } else if (set.t === 'cat' || at.has(id) && 'group' in set) at.set(id, set.group); });
    const held = new Set(at.values()); h.groups.forEach(g => { if (/^g-/.test(g.id) && !gone.has(g.id) && !held.has(g.id)) changes.push({ id: g.id, set: { del: true } }); });
  }
  if (unlisted.out.length) say(`These were on transactions but not in a category list, so they come in as flexible spending: ${unlisted.out.join(', ')}.`);
  if (unlisted.in.length) say(`These only ever brought money in, so they come in as income: ${unlisted.in.join(', ')}.`);
  return { changes, counts, notes };
}
function txnFrom(r, cat, seq) {
  const t = { date: r.date, desc: r.desc, raw: r.desc, amt: r.amt, acct: r.acct, cat: r.parts ? '' : cat(r.cat), seq, src: 'xls', k: [r.date, lower(r.desc), r.amt, r.acct].join('|') };
  if (r.parts) t.parts = r.parts.map(p => ({ cat: cat(p.cat), amt: p.amt, note: p.note }));
  if (r.check) t.check = r.check;
  if (r.note) t.note = r.note;
  if (r.bal != null) t.bal = r.bal;
  return t;
}

// ---------- do the two agree? ----------
const LISTED = 'The transactions listed below account for it.';
// Reads the household as of the spreadsheet's own date, so a file from before New Year is compared with that year.
// Each line that differs says why when the reason is known, and what is still unexplained when it is not.
export function compareSheet(h, bal, data, map, stored = h.txns) {
  const lines = [], of = job => data.filter(d => d.job === job), cats = new Map(h.cats.map(c => [lower(c.name), c])), groups = new Map(h.groups.map(g => [lower(g.name), g]));
  const catId = n => { const c = cats.get(lower(n)); return c ? c.id : (map.transfers || []).concat('cash transfer', 'transfer').some(x => lower(x) === lower(n)) ? (h.cats.find(x => x.kind === 'transfer') || {}).id || '' : ''; };
  const acct = n => { const a = findAcct(map, n); return a && !a.drop ? h.accts.find(x => lower(x.name) === lower(a.name)) || null : null; };
  let same = 0; const unknown = [];
  const put = (area, name, sheet, ours, why) => { if (sheet === ours || Math.abs(sheet - ours) < 2) same++; else lines.push({ area, name, sheet, ours, diff: ours - sheet, why: why || '', expected: !!why }); };

  // Row by row first: these differences explain most of the others.
  const rows = of('txn').flatMap(d => d.rows).map(r => { const a = acct(r.acct); return a && { ...r, acct: a.id }; }).filter(Boolean), dates = rows.map(r => r.date).sort(), last = dates[dates.length - 1];
  // A few rows left over from the end of an earlier year do not make that year complete.
  const first = dates[0] && dates[0].slice(5, 7) > '01' && dates[0].slice(0, 4) < last.slice(0, 4) ? `${+dates[0].slice(0, 4) + 1}-01-01` : dates[0];
  const gone = stored.filter(t => t.del), live = h.txns.filter(t => t.date >= first && t.date <= last), p = pairUp(rows.filter(r => r.date >= first), live), hidden = pairUp(p.fresh, gone);
  const missing = hidden.fresh, removed = hidden.pairs.map(x => x[0]), extra = p.extra, moved = [], shift = {};
  const nudge = (date, id, amt, n) => { (shift[id] = shift[id] || []).push({ date, amt, n }); };
  const sheetParts = r => (r.parts ? r.parts.map(x => ({ cat: catId(x.cat), amt: x.amt })) : [{ cat: catId(r.cat), amt: r.amt }]);
  const tally = list => { const o = {}; list.forEach(x => { o[x.cat || ''] = (o[x.cat || ''] || 0) + x.amt; }); return o; };
  p.pairs.forEach(([r, t]) => {
    const a = tally(sheetParts(r)), b = tally(partsOf(t)), ids = Object.keys({ ...a, ...b }).filter(id => (a[id] || 0) !== (b[id] || 0));
    if (ids.length) { moved.push({ row: r, txn: t }); ids.forEach(id => nudge(t.date, id, (b[id] || 0) - (a[id] || 0))); }
  });
  missing.concat(removed).forEach(r => sheetParts(r).forEach(x => nudge(r.date, x.cat, -x.amt)));
  extra.forEach(t => partsOf(t).forEach(x => nudge(t.date, x.cat, x.amt)));
  const known = (ids, from, to) => ids.reduce((s, id) => s + (shift[id] || []).filter(x => x.date >= from && x.date <= to).reduce((n, x) => n + x.amt, 0), 0);

  const early = (ids, from) => rows.filter(r => r.date < from).flatMap(sheetParts).filter(x => ids.includes(x.cat)).reduce((n, x) => n + x.amt, 0);

  const asOf = (of('month')[0] || of('year')[0] || of('list')[0] || {}).asOf || last || null;
  [['month', 'This month'], ['year', '']].forEach(([view, name]) => of(view).forEach(d => {
    // Some spreadsheets write spending as negative numbers, on the category lines, the group lines or both.
    const isGroup = r => groups.has(lower(r.name)), isSpend = r => { const c = cats.get(lower(r.name)); return !isGroup(r) && c && c.kind === 'expense'; };
    [isGroup, isSpend].forEach(f => { const some = d.rows.filter(f); if (some.filter(r => r.actual < 0).length > some.filter(r => r.actual > 0).length) some.forEach(r => { if (r.actual) r.actual = -r.actual; if (r.budget) r.budget = -r.budget; }); });
    const at = d.asOf || asOf, area = name || at.slice(0, 4), planned = h.plans.length && h.plans[0].start <= at, t = budgetTable(h, view, at), byCat = {}, byGroup = {}, from = view === 'month' ? monthStart(at) : yearStart(at);
    t.groups.forEach(g => { byGroup[g.id] = g; g.cats.forEach(r => { byCat[r.cat.id] = r; }); });
    d.rows.forEach(r => {
      // Older years may use a group's name as a category too. In a report, that line is the group.
      const g = groups.get(lower(r.name)), c = g ? null : cats.get(lower(r.name));
      const actual = (ours, ids, sign) => {
        if (r.actual === null) return;
        // sheet + listed differences - rows from an earlier year should land on our figure.
        const why = known(ids, from, at) * sign, old = view === 'year' ? early(ids, from) * sign : 0, gap = ours - r.actual;
        put(area, r.name, r.actual, ours, !gap ? '' : gap === why ? LISTED : gap === why - old ? `The spreadsheet's year includes transactions dated before ${from.slice(0, 4)}.${why ? ' ' + LISTED : ''}` : '');
      };
      if (c && c.kind === 'income') { const i = t.income.find(x => x.cat.id === c.id); actual(i ? i.got : 0, [c.id], 1); }
      else if (c && byCat[c.id]) { actual(byCat[c.id].spent, [c.id], -1); if (r.budget !== null && planned) put(area + ', budget', r.name, r.budget, byCat[c.id].budget - byCat[c.id].carry); }
      else if (g) { if (byGroup[g.id]) actual(byGroup[g.id].spent, byGroup[g.id].cats.map(x => x.cat.id), -1); }
      else if (!SUMS.test(r.name) && (r.actual || r.budget) && !isPlaceholder(r.name) && !(map.uncategorized || []).some(x => lower(x) === lower(r.name)) && !unknown.includes(r.name)) unknown.push(r.name);
    });
  }));

  const net = (map.net || {});
  of('list').forEach(d => {
    const at = d.asOf || asOf, seen = {}; let extraSum = 0;
    d.rows.forEach(r => {
      const a = acct(r.name);
      if (!a || seen[a.id]) return;
      seen[a.id] = true;
      const ours = bal.on(a.id, at), m = findAcct(map, r.name), b = bal.basis(a.id, at);
      if (m && m.extra && ours !== null) extraSum += a.owed ? -ours : ours;
      put('Balances', a.name, r.cents, ours || 0, ours === null ? '' : a.live && b && b.date < at ? 'It has moved with the transactions since it was last typed.' : '');
    });
    const total = net.row && d.rows.filter(r => lower(r.name) === lower(net.row)).pop(), w = bal.net(at);
    if (total && w) {
      const others = lines.filter(l => l.area === 'Balances').reduce((s, l) => { const a = h.accts.find(x => x.name === l.name); return s + (a && a.owed ? -l.diff : l.diff); }, 0);
      put('Net worth', 'Net worth', total.cents, w.net, Math.abs(w.net - total.cents - extraSum - others) < 100 && (extraSum || others) ? [extraSum && `Storehouse counts ${(map.accounts || []).filter(a => a.extra).map(a => a.name).join(' and ')}, which the spreadsheet leaves out.`, others && 'The balances above account for the rest.'].filter(Boolean).join(' ') : '');
    }
  });
  return { asOf, year: asOf ? asOf.slice(0, 4) : '', first, last, lines, same, unknown, missing, removed, extra, moved, matched: p.pairs.length };
}
