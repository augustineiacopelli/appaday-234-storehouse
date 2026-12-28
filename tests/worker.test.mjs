// The email, AI and backup worker: the real Code.gs with stand-in Google services.
import fs from 'node:fs';
import { done, eq, ok, t } from './lib.mjs';
import { fakeGoogle } from './fakegoogle.mjs';
import { code } from '../tools/make-worker.mjs';
import { backupsToRemove } from '../js/core/backups.js';
import { buildSample } from '../js/data/sample.js';
import { renderEmail } from '../js/core/email.js';
import { factsText } from '../js/core/facts.js';
import { addDays } from '../js/core/dates.js';
import { buildReport } from '../js/core/report.js';
import { household } from '../js/core/household.js';

const recipe = JSON.parse(fs.readFileSync(new URL('../sample/harper.json', import.meta.url), 'utf8')), DAY = '2026-12-27', sample = buildSample(recipe, DAY);
const copy = (email = {}, at = '2026-12-27T11:00:00.000Z', more = {}) => ({ app: 'storehouse', schema: 1, at, records: sample.map(r => (r.t === 'set' ? { ...r, timezone: 'America/Chicago', email: { ...r.email, on: true, trial: true, hour: 6, to: ['a@example.com', 'b@example.com'], summaryOnly: false, ai: true, ...email }, ...more } : r)) });
const ready = (o = {}) => { const g = fakeGoogle(o); g.G.setup(); g.pass = g.P.PASSPHRASE; g.go = (action, more) => g.post({ pass: g.pass, action, ...more }); return g; };

await t('Code.gs matches its sources', () => eq(fs.readFileSync(new URL('../worker/Code.gs', import.meta.url), 'utf8'), code));
await t('setup makes one passphrase and keeps it', () => { const g = ready(); ok(g.pass.length === 32 && g.log[0].includes(g.pass)); g.G.setup(); eq(g.P.PASSPHRASE, g.pass); });
await t('a wrong, missing or odd passphrase gets nothing, slowly', () => { const g = ready(); for (const pass of ['x', '', null, undefined, {}, [g.pass]]) { const r = g.post({ pass, action: 'ping' }); eq(r.ok, false); } eq(g.sleeps.length, 6); ok(!g.post('not json').ok); eq(fakeGoogle().post({ pass: null, action: 'ping' }).ok, false); });
await t('only named actions run', () => { const g = ready(); for (const a of ['constructor', 'toString', '__proto__', 'daily', 'nope']) ok(!g.go(a).ok, a); ok(g.go('ping').ok); eq(g.get(), { ok: true, app: 'storehouse', schema: 1 }); });
await t('nothing returned ever holds a secret', () => {
  const g = ready(); Object.assign(g.P, { ANTHROPIC_API_KEY: 'sk-secret-1', TASKS_URL: 'https://tasks.example/x', TASKS_PASS: 'tp-secret-2' }); g.go('save', { copy: copy() });
  g.world.claude = () => { throw new Error('bad header sk-secret-1 at https://tasks.example/x'); };
  const all = ['ping', 'preview', 'sendTest', 'summary', 'restoreList'].map(a => JSON.stringify(g.go(a))).join('') + JSON.stringify(g.get()) + JSON.stringify(g.mails); for (const s of [g.pass, 'sk-secret-1', 'tp-secret-2', 'tasks.example']) ok(!all.includes(s), s);
});
await t('an older copy never replaces a newer one', () => { const g = ready(); ok(g.go('save', { copy: copy() }).ok); const r = g.go('save', { copy: copy({}, '2026-12-27T10:00:00.000Z') }); ok(!r.ok && /newer copy/.test(r.error)); ok(g.go('save', { copy: copy() }).ok); ok(!g.go('save', { copy: { ...copy(), schema: 9 } }).ok); ok(!g.go('save', { copy: { app: 'other' } }).ok); ok(!g.go('save').ok); });
await t('the trigger follows the hour, zone and switch', () => { const g = ready(); g.go('save', { copy: copy() }); eq(g.triggers.map(x => [x.hour, x.zone]), [[6, 'America/Chicago']]); g.go('save', { copy: copy() }); eq(g.triggers.length, 1); g.go('save', { copy: copy({ hour: 7 }) }); eq(g.triggers.map(x => x.hour), [7]); g.go('save', { copy: copy({ on: false }) }); eq(g.triggers.length, 0); });
await t('trial mode mails only the owner, whoever is listed', () => { const g = ready(); for (const trial of [true, undefined, null]) { g.go('save', { copy: copy({ trial }) }); g.P.LAST_SENT = ''; g.G.daily(); } eq(g.mails.map(m => m.to), ['owner@example.com', 'owner@example.com', 'owner@example.com']); ok(g.mails[0].subject.startsWith('Trial: ')); g.go('save', { copy: copy({ trial: false }) }); g.go('sendTest'); eq(g.mails[3].to, 'owner@example.com'); });
await t('once switched on it goes to everyone, once a day', () => { const g = ready(); g.go('save', { copy: copy({ trial: false }) }); g.G.daily(); g.G.daily(); eq(g.mails.map(m => m.to), ['a@example.com,b@example.com']); g.set('2026-12-28T04:00:00Z'); g.G.daily(); eq(g.mails.length, 1); g.set('2026-12-28T12:05:00Z'); g.G.daily(); eq(g.mails.length, 2); ok(g.mails[1].htmlBody.includes('Monday, Dec 28')); });
await t('switched off, it stays quiet', () => { const g = ready(); g.go('save', { copy: copy({ on: false }) }); g.G.daily(); eq(g.mails.length, 0); });
await t('a failure is explained to the owner and tried again next time', () => { const g = ready(); g.go('save', { copy: copy({ trial: false }) }); g.world.mailFails = true; g.G.daily(); eq([g.mails.length, g.mails[0].to], [1, 'owner@example.com']); ok(/too many times/.test(g.mails[0].body)); g.world.mailFails = false; g.G.daily(); eq(g.mails[1].to, 'a@example.com,b@example.com'); const e = ready(); e.G.daily(); ok(/No household/.test(e.mails[0].body)); });
await t('the email has the figures the app shows, charts, and stays small', () => {
  const g = ready(); g.go('save', { copy: copy() }); g.G.daily(); const m = g.mails[0], h = household(copy().records), here = renderEmail(buildReport(h, DAY, { url: 'x' })); eq(m.subject, 'Trial: ' + here.subject); ok(m.htmlBody.includes('cid:chart0') && m.inlineImages.chart0); ok(m.htmlBody.length < 85000, String(m.htmlBody.length)); ok(m.body.length > 500);
  g.world.chartsFail = true; const r = g.go('preview'); ok(r.ok && !r.html.includes('data:image')); g.world.chartsFail = false; ok(g.go('preview').html.includes('data:image/png'));
});
await t('a busy household\'s email still fits under Gmail\'s cut', () => { const recs = copy().records.concat(Array.from({ length: 400 }, (_, i) => ({ id: 'z' + i, t: 'txn', del: false, date: addDays(DAY, -1 - i % 3), desc: 'A RATHER LONG MERCHANT NAME & CO <' + i + '>', amt: -1234 - i, acct: sample.find(r => r.t === 'acct').id, cat: '', seq: 9000 + i }))); const g = ready(); g.go('save', { copy: { ...copy(), records: recs } }); g.G.daily(); ok(g.mails[0].htmlBody.length < 85000, String(g.mails[0].htmlBody.length)); ok(!g.mails[0].htmlBody.includes('<1>')); });
await t('summary only leaves out amounts by shop and account', () => { const g = ready(); g.P.ANTHROPIC_API_KEY = 'k'; g.go('save', { copy: copy({ summaryOnly: true }) }); g.G.daily(); const all = g.mails[0].htmlBody + g.mails[0].body; ok(!all.includes('Prairie Hardware') && !all.includes('Emergency Savings') && !all.includes('cid:')); eq(g.calls.filter(c => c.url.includes('anthropic')).length, 0); });
await t('stale figures say so', () => { const g = ready(); g.go('save', { copy: copy({}, '2026-12-20T11:00:00.000Z') }); g.G.daily(); ok(g.mails[0].htmlBody.includes('Dec 20, 2026')); });
const ai = (claude, more) => { const g = ready(); g.P.ANTHROPIC_API_KEY = 'k'; g.go('save', { copy: copy(more) }); if (claude) g.world.claude = claude; g.asked = () => g.calls.filter(c => c.url.includes('anthropic')); return g; };
await t('the AI summary is included, and not paid for twice on the same figures', () => { const g = ai(); g.G.daily(); ok(g.mails[0].htmlBody.includes('All is well.')); g.go('sendTest'); eq(g.asked().length, 1); const b = JSON.parse(g.asked()[0].o.payload); eq([b.model, b.max_tokens, 'thinking' in b], ['test-model', 8000, false]); });
await t('AI trouble never stops the report', () => {
  let n = 0; const text = s => ({ status: 200, body: { stop_reason: 'end_turn', content: [{ type: 'text', text: s }] } });
  for (const [f, say, asks] of [[() => ({ status: 401, body: {} }), 'did not accept the key', 1], [() => ({ status: 529, body: {} }), 'was busy', 2], [() => text('nonsense'), 'could not be read', 2], [() => ({ status: 200, body: { stop_reason: 'refusal', content: [] } }), 'declined', 2], [() => ({ status: 200, body: { stop_reason: 'max_tokens', content: [] } }), 'ran out of room', 2]]) { const g = ai(f); g.G.daily(); eq(g.mails.length, 1); ok(g.mails[0].body.includes(say), say); eq(g.asked().length, asks); n++; } eq(n, 5);
  const g = ai(b => (b.max_tokens === 16000 ? text('{"summary":"Second try.","actions":[]}') : { status: 200, body: { stop_reason: 'max_tokens', content: [] } })); g.G.daily(); ok(g.mails[0].body.includes('Second try.'));
});
await t('without a key the email simply has no summary', () => { const g = ready(); g.go('save', { copy: copy() }); g.G.daily(); ok(!g.mails[0].body.includes('NO SUMMARY') && !g.mails[0].body.includes('WHAT STANDS OUT')); });
const TASKS = () => ({ nextId: 7, tasks: [{ id: 6, uid: 'u', task: 'Feed the dog', notes: 'mine', doneDates: {} }] });
await t('tasks are added only after trial, never twice, and checked', () => {
  const link = g => Object.assign(g.P, { TASKS_URL: 'https://tasks.example/x', TASKS_PASS: 'p' });
  let g = ai(); link(g); g.world.tasks = TASKS(); g.G.daily(); eq(g.world.tasks.tasks.length, 1);
  g = ai(null, { trial: false }); link(g); g.world.tasks = TASKS(); g.G.daily(); eq([g.world.tasks.tasks.length, g.world.tasks.nextId, g.world.tasks.tasks[1].id], [2, 8, 7]); ok(!g.mails[0].body.includes('may not have reached'));
  g.set('2026-12-28T12:05:00Z'); g.go('save', { copy: copy({ trial: false }, '2026-12-28T11:00:00.000Z') }); g.G.daily(); eq([g.mails.length, g.world.tasks.tasks.length], [2, 2]);
  g = ai(null, { trial: false }); link(g); g.world.tasks = TASKS(); g.world.dropTasks = true; g.G.daily(); ok(g.mails[0].body.includes('may not have reached'));
  g = ai(null, { trial: false }); link(g); g.G.daily(); ok(g.mails[0].body.includes('could not be read')); eq(g.calls.filter(c => c.o.method === 'post' && c.url.includes('tasks')).length, 0);
});
await t('backups: 30 days, 12 months, and the end of every year', () => {
  let names = []; for (let i = 0; i < 1200; i++) { names.push(`storehouse-${addDays('2024-01-01', i)}.json`); names = names.filter(n => !backupsToRemove(names).includes(n)); }
  const last = addDays('2024-01-01', 1199); ok(names.includes(`storehouse-${last}.json`)); ok(names.includes('storehouse-2024-12-31.json') && names.includes('storehouse-2025-12-31.json')); ok(names.length >= 40 && names.length <= 44, String(names.length)); eq(backupsToRemove(['storehouse-latest.json', 'my notes.txt']), []);
});
await t('a backup can be listed and restored, and nothing else can be read', () => { const g = ready(); g.go('save', { copy: copy() }); eq(g.names(), ['storehouse-2026-12-27.json', 'storehouse-latest.json']); eq(g.go('restoreList').list, [{ name: 'storehouse-2026-12-27.json' }]); eq(g.go('restore', { name: 'storehouse-2026-12-27.json' }).copy.records.length, copy().records.length); ok(!g.go('restore', { name: 'storehouse-latest.json' }).ok && !g.go('restore', { name: '../x' }).ok && !g.go('restore', { name: 'storehouse-2020-01-01.json' }).ok); });
await t('old transactions are pointed out in the email and to Claude, recent ones are not', () => {
  const h = household(copy().records), last = h.txns[h.txns.length - 1].date, at = n => { const d = addDays(last, n), r = buildReport(h, d, { url: 'x' }); return [renderEmail(r), factsText(h, r, d)]; };
  const [near, nearFacts] = at(4), [far, farFacts] = at(5); ok(!near.html.includes('not counted yet') && !nearFacts.includes('NEWEST')); ok(far.html.includes('not counted yet') && far.text.includes('not counted yet') && farFacts.includes('NEWEST TRANSACTION'));
});
await t('quarter and year reports go out once, when the imports reach past the end, or on the tenth day', () => {
  const upTo = d => ({ records: buildSample(recipe, d).map(r => (r.t === 'set' ? { ...copy().records.find(x => x.t === 'set') } : r)) }), run = (last, now, email = {}) => { const g = ready(); g.set(now + 'T12:05:00Z'); const c = { ...copy(email, last + 'T11:00:00.000Z'), ...upTo(last) }; c.records = c.records.map(r => (r.t === 'set' ? { ...r, email: { ...r.email, trial: false, ...email } } : r)); ok(g.go('save', { copy: c }).ok); g.G.daily(); return g; }, subjects = g => g.mails.map(m => m.subject).filter(s => /report$/.test(s));
  const both = ['Storehouse: your 2026 report', 'Storehouse: your 4th quarter 2026 report'];
  let g = run('2027-01-04', '2027-01-05'); eq(subjects(g), both); eq(g.mails[1].to, 'a@example.com,b@example.com'); ok(g.mails[1].htmlBody.includes('#/recap?p=2026') && g.mails[1].htmlBody.length < 85000);
  g.set('2027-01-06T12:05:00Z'); g.G.daily(); eq(subjects(g), both, 'once only');
  eq(subjects(run('2026-12-30', '2027-01-05')), [], 'waits for the last days'); eq(subjects(run('2026-12-30', '2027-01-10')), both); eq(subjects(run('2027-01-04', '2027-01-20')), []); eq(subjects(run('2027-01-04', '2027-01-05', { recaps: false })), []); eq(subjects(run('2027-04-03', '2027-04-04')), ['Storehouse: your 1st quarter 2027 report']);
  g = run('2027-01-04', '2027-01-05', { trial: true }); eq(g.mails.map(m => m.to), Array(3).fill('owner@example.com')); ok(g.mails[1].subject.startsWith('Trial: '));
  const again = { ...copy({}, '2027-01-05T11:00:00.000Z'), ...upTo('2027-01-04') }; again.records = again.records.map(r => (r.t === 'set' ? { ...r, email: { ...r.email, trial: false } } : r)); g.go('save', { copy: again }); g.set('2027-01-06T12:05:00Z'); g.G.daily(); eq(g.mails.slice(-2).map(m => m.to), Array(2).fill('a@example.com,b@example.com'), 'trial copies do not use up the real ones');
  eq(g.go('recap', { key: '2026-Q3' }).to, 'owner@example.com'); ok(!g.go('recap', { key: 'x' }).ok); g = run('2027-01-04', '2027-01-05', { summaryOnly: true }); ok(!g.mails[1].body.includes('LARGEST') && g.mails[1].body.includes('REPORT IS READY'));
});
done('worker');
