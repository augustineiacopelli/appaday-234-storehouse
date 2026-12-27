// Needs Google's Firestore emulator and Java 25:
//   npx firebase setup:emulators:firestore        (downloads the jar)
//   node tests/rules.test.mjs path/to/cloud-firestore-emulator.jar path/to/java
import 'fake-indexeddb/auto';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { t, done, eq, ok } from './lib.mjs';
import { firestoreStore, codec } from '../js/data/firestore.js';
import { canRead, canWrite, createSync, probe, refusedKind, rulesText } from '../js/data/sync.js';
import { createDb, add } from '../js/data/db.js';

const [jar, java = 'java'] = process.argv.slice(2), PORT = 8085, host = `http://127.0.0.1:${PORT}`, project = 'demo-storehouse';
// The rules under test are the text the app writes, with an address that has a quote in it.
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sh-')), 'rules');
fs.writeFileSync(file, rulesText(fs.readFileSync(new URL('../rules/firestore.rules', import.meta.url), 'utf8'), ['a@example.com', 'B@example.com', "o'neil@example.com"]));
const emu = spawn(java, ['-jar', jar, '--host', '127.0.0.1', '--port', String(PORT), '--project_id', project, '--rules', file], { stdio: 'ignore' });
process.on('exit', () => emu.kill());
for (let i = 0; ; i++) { try { await fetch(host); break; } catch (e) { if (i > 80) throw new Error('The emulator did not start.'); await new Promise(r => setTimeout(r, 250)); } }

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (email, x = {}) => { const now = Math.floor(Date.now() / 1000); return [b64({ alg: 'none', typ: 'JWT' }), b64({ iss: 'https://securetoken.google.com/' + project, aud: project, sub: email, user_id: email, iat: now, exp: now + 3600, auth_time: now, email, email_verified: x.verified ?? true, firebase: { sign_in_provider: x.via || 'google.com', identities: {} } }), ''].join('.'); };
const as = (email, x) => firestoreStore({ projectId: project, host, email: email.toLowerCase(), getToken: async () => token(email, x), page: x?.page || 1000 });
const A = as('a@example.com'), B = as('b@example.com'), one = { id: 'x1', set: { t: 'txn', amt: -500, parts: [{ cat: 'a', amt: -500 }], note: '', rate: 0.05, del: false } };
const all = async (s, cur) => { const m = new Map(), r = await s.pull(cur, p => p.forEach(d => m.set(d.id, d))); return { m, ...r }; };
const refused = async f => { let k = 'allowed'; try { await f(); } catch (e) { k = e.kind; } ok(refusedKind(k), k); };

await t('both people read and write, capitals and quotes in addresses included', async () => {
  await A.push([one]); await as('A@Example.com').push([{ id: 'x1', set: { cat: 'g' } }]); await as("o'neil@example.com").push([{ id: 'x1', set: { check: '7' } }]);
  const g = (await all(B)).m.get('x1'); eq([g.amt, g.rate, g.cat, g.check, g.by], [-500, 0.05, 'g', '7', "o'neil@example.com"]); eq(g.parts, one.set.parts);
});
for (const [name, s] of [['a stranger', as('stranger@example.com')], ['an unverified address', as('a@example.com', { verified: false })], ['a password sign-in', as('a@example.com', { via: 'password' })], ['a look-alike address', as('a@example.com.evil.com')], ['no sign-in', firestoreStore({ projectId: project, host, email: '', getToken: async () => '' })]])
  await t(name + ' is refused', async () => { await refused(() => all(s)); await refused(() => s.push([one])); });
await t('nobody can delete, forge a time, change a type, sign as someone else, or write elsewhere', async () => {
  await refused(() => A.push([{ id: 'x1', set: { t: 'acct' } }])); await refused(() => firestoreStore({ projectId: project, host, email: 'b@example.com', getToken: async () => token('a@example.com') }).push([one]));
  const raw = (p, method, body) => fetch(`${host}/v1/projects/${project}/databases/(default)/documents/${p}`, { method, body: body && JSON.stringify(body), headers: { Authorization: 'Bearer ' + token('a@example.com'), 'Content-Type': 'application/json' } }).then(r => r.status);
  eq(await raw('households/main/records/x1', 'DELETE'), 403); eq(await raw('other/doc', 'PATCH', { fields: { a: codec.enc(1) } }), 403); eq(await raw('households/other/records/x', 'PATCH', { fields: { a: codec.enc(1) } }), 403);
  eq(await raw('households/main/records/back', 'PATCH', { fields: { t: codec.enc('txn'), by: codec.enc('a@example.com'), at: { timestampValue: '2020-01-01T00:00:00Z' } } }), 403);
});
await t('the two connection checks give the right answers', async () => {
  const p = (email, id) => probe({ config: { projectId: project }, email, id }, { data: host });
  ok(refusedKind(await canRead(p()))); ok(refusedKind(await canWrite(p()))); ok(refusedKind(await canRead(p('stranger@example.com', token('stranger@example.com'))))); eq(await canRead(p('a@example.com', token('a@example.com'))), 'allowed');
});

// ---------- two devices, through the real db and sync modules ----------
let status = 0;                                                 // set to a number to make the data host fail with it
const realFetch = globalThis.fetch;
let badToken = false;
globalThis.fetch = async (url, o) => {
  const u = String(url);
  if (u.startsWith('http://token')) { if (badToken) return new Response('{}', { status: 400 }); const who = o.body.get('refresh_token'); return new Response(JSON.stringify({ id_token: token(who), refresh_token: who, expires_in: '3600' })); }
  if (status === -1) throw new TypeError('offline');
  if (status) return new Response(JSON.stringify({ error: { message: 'x' } }), { status });
  return realFetch(url, o);
};
const PASS = 'correct horse battery';
const device = async (name, email, list) => { const db = createDb(name); await db.start(); await db.create(PASS, list); const sync = createSync(db, { data: host, token: 'http://token' });
  await db.setSecret('share', { config: { apiKey: 'k', projectId: project }, refresh: email, email, ready: true, cursor: null }); return { db, sync, name }; };
const wipe = () => realFetch(`${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
await wipe();
const start = [{ id: 'set', t: 'set', schema: 1 }, ...Array.from({ length: 1500 }, (_, i) => ({ id: 'm' + i, t: 'txn', date: '2026-01-01', desc: 'Row ' + i, amt: -i, acct: 'c', del: false }))];
const p1 = await device('p1', 'a@example.com', start), p2 = await device('p2', 'b@example.com', []);
await t('interrupted first upload resumes with no duplicates', async () => {
  await p1.db.sendAll(); eq(p1.db.waiting, 1501);
  let n = 0; const f = globalThis.fetch; globalThis.fetch = async (u, o) => { if (String(u).includes(':commit') && ++n === 3) throw new TypeError('cut off'); return f(u, o); };
  await p1.sync.connect(); globalThis.fetch = f; eq(p1.sync.state, 'offline'); ok(p1.db.waiting > 0 && p1.db.waiting < 1501);
  await p1.sync.run(); eq([p1.sync.state, p1.db.waiting], ['idle', 0]); await p2.sync.connect(); eq(p2.db.all.length, 1501);
});
const both = async () => { await p1.sync.run(); await p2.sync.run(); await p1.sync.run(); };
await t('different fields edited at once both survive', async () => { await p1.db.save([{ id: 'm1', set: { cat: 'food' } }]); await p2.db.save([{ id: 'm1', set: { note: 'lunch' } }]); await both(); for (const p of [p1, p2]) eq([p.db.get('m1').cat, p.db.get('m1').note], ['food', 'lunch']); });
await t('the same field goes to the later save', async () => { await p1.db.save([{ id: 'm2', set: { cat: 'one' } }]); await p2.db.save([{ id: 'm2', set: { cat: 'two' } }]); await both(); eq([p1.db.get('m2').cat, p2.db.get('m2').cat], ['two', 'two']); });
await t('removed on one, edited on the other: stays removed, on both', async () => { await p1.db.save([{ id: 'm3', set: { del: true } }]); await p2.db.save([{ id: 'm3', set: { note: 'late' } }]); await both(); eq([p1.db.get('m3').del, p2.db.get('m3').del, p1.db.get('m3').note], [true, true, 'late']); });
await t('a pull never overwrites an edit still waiting', async () => { await p2.db.save([{ id: 'm4', set: { cat: 'theirs' } }]); await p2.sync.run(); await p1.db.save([{ id: 'm4', set: { cat: 'mine' } }]); await p1.db.receive([{ id: 'm4', t: 'txn', cat: 'theirs', desc: 'Row 4', at: 'later' }]); eq(p1.db.get('m4').cat, 'mine'); await both(); eq(p2.db.get('m4').cat, 'mine'); });
await t('offline, quota and server trouble keep the outbox', async () => {
  for (const [code, state] of [[-1, 'offline'], [429, 'quota'], [503, 'server'], [403, 'refused']]) { status = code; await p1.db.save([{ id: 'm5', set: { note: state } }]); await p1.sync.run(); eq(p1.sync.state, state); ok(p1.db.waiting > 0); }
  status = 0; await both(); eq(p2.db.get('m5').note, 'refused'); eq(p1.db.waiting, 0);
});
await t('the outbox survives closing the app', async () => {
  status = -1; await p1.db.save([{ id: 'm6', set: { note: 'kept' } }]); await p1.sync.run(); p1.sync.stop(); p1.db.close(); status = 0;
  const db = createDb('p1'); await db.start(); await db.unlock(PASS); eq(db.waiting, 1); const sync = createSync(db, { data: host, token: 'http://token' }); await sync.connect(); eq(db.waiting, 0); await p2.sync.run(); eq(p2.db.get('m6').note, 'kept'); p1.db = db; p1.sync = sync;
});
await t('an ended sign-in asks to sign in again', async () => { badToken = true; const s = createSync(p2.db, { data: host, token: 'http://token' }); await s.connect(); eq(s.state, 'signin'); s.stop(); badToken = false; });
await t('a quiet sync reads only the last two minutes', async () => { const cur = new Date(Date.parse(p1.db.secret('share').cursor) + 121000).toISOString(); eq((await all(A, cur)).count, 0); });
await t('nothing to redraw when only our own edit comes back', async () => { let news = 0; const off = p1.db.on(w => { if (w === 'sync') news++; }); await p1.db.save([{ id: 'm7', set: { note: 'z' } }]); await p1.sync.run(); off(); eq(news, 0); });
p1.sync.stop(); p2.sync.stop();
done('rules and sync');
process.exit(0);
