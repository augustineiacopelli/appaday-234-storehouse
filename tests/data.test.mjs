import 'fake-indexeddb/auto';
import { t, done, eq, ok } from './lib.mjs';
import { createDb, add } from '../js/data/db.js';
import { openStore } from '../js/data/store.js';
import { canTakeBack, takeBack } from '../js/core/history.js';
import { migrate, TooNew } from '../js/data/schema.js';
import { readConfig, tokens } from '../js/data/auth.js';
import { goodEmail, invite, readInvite, rulesText } from '../js/data/sync.js';

const PASS = 'a long enough passphrase', SECRET = 'Planted Merchant 4417';
await t('vault: nothing readable is stored, and it opens again', async () => {
  const a = createDb('v1'); eq(await a.start(), 'new');
  await a.create(PASS, [{ id: 'set', t: 'set', schema: 1, household: SECRET }]);
  const c = add('txn', { desc: SECRET, amt: -5, date: '2026-01-01', acct: 'x' });
  await a.save([c], 'Added'); await a.setSecret('share', { refresh: SECRET + 'token', ready: true }); await a.save([{ id: c.id, set: { note: SECRET } }]);
  const s = await openStore('v1'), raw = [];
  for (const n of ['plain', 'log', 'outbox', 'secret']) for (const [k, v] of await s.read(n)) raw.push(JSON.stringify([k, v.salt ? [...v.salt] : '', Buffer.from((v.check || v).ct).toString('latin1')]));
  ok(raw.length >= 6); ok(!raw.join('').includes('Planted')); s.close(); a.close();
  const b = createDb('v1'); eq(await b.start(), 'locked'); eq(await b.unlock('wrong passphrase'), false); eq(b.all.length, 0); eq(await b.unlock(PASS), true);
  eq(b.get(c.id).note, SECRET); eq(b.secret('share').refresh, SECRET + 'token'); eq(b.waiting, 1); eq(b.h.txns.length, 1); b.close();
});
await t('undo: an edit, an addition', async () => {
  const a = createDb('u1'); await a.start(); a.openSample([{ id: 'x', t: 'txn', desc: 'A', date: '2026-01-01', amt: -1 }]);
  await a.save([{ id: 'x', set: { cat: 'g', desc: 'B' } }], 'Changed'); await a.undo(); eq([a.get('x').desc, a.get('x').cat], ['A', null]);
  const c = add('txn', { date: '2026-01-02', amt: -2 }); await a.save([c], 'Added'); eq(a.h.txns.length, 2); await a.undo(); eq(a.h.txns.length, 1); eq(a.undoable, null);
  eq((await (await openStore('u1')).read('log')).length, 0, 'the sample is never stored');
});
await t('many small saves are folded together on opening, and the newest stay as history', async () => {
  const a = createDb('c1'); await a.start(); await a.create(PASS, [{ id: 'set', t: 'set', schema: 1 }]);
  for (let i = 0; i < 70; i++) await a.save([{ id: 'n' + i % 7, set: { t: 'note', text: 'v' + i, del: false } }]);
  a.close(); const size = async () => { const s = await openStore('c1'), n = (await s.read('log')).length; s.close(); return n; };
  const b = createDb('c1'); await b.start(); await b.unlock(PASS); await b.settled(); eq(await size(), 71, 'a day of edits is left alone');
  for (let i = 70; i < 320; i++) { if (i === 319) await new Promise(r => setTimeout(r, 5)); await b.save([{ id: 'n' + i % 7, set: { text: 'v' + i } }]); }
  b.close(); const c = createDb('c1'); await c.start(); await c.unlock(PASS); await c.settled(); eq(await size(), 201); eq([c.all.length, c.get('n4').text], [8, 'v319']); const now = await c.history(); c.close();
  const d = createDb('c1'); await d.start(); await d.unlock(PASS); await d.settled(); eq([d.all.length, d.get('n4').text, await size()], [8, 'v319', 201]); eq(await d.history(), now); ok(now.reduce((n, c) => n + c.items.length, 0) > 190); eq(now[0].items[0].now, { text: 'v319' }); eq(now[0].items[0].was, { text: 'v312' }); d.close();
});
await t('one change is taken back later, and newer edits stay', async () => {
  const wait = () => new Promise(r => setTimeout(r, 3)), a = createDb('h1'); await a.start(); await a.create(PASS, [{ id: 'set', t: 'set', schema: 1 }]);
  const list = Array.from({ length: 6 }, (_, i) => ({ ...add('txn', { desc: 'T' + i, date: '2026-01-0' + (i + 1), amt: -100, cat: 'c' + i }), id: 't' + i })); list[5].set.parts = [{ cat: 'p', amt: -100 }];
  await a.save(list, 'Import'); await wait(); await a.save(list.map(c => ({ id: c.id, set: { cat: 'wrong', parts: null } })), 'Oops'); await wait(); await a.save([{ id: 't1', set: { cat: 'fixed' } }], 'By hand'); await wait(); await a.save([{ id: 't2', set: { note: 'later' } }], 'Note'); a.close();
  const b = createDb('h1'); await b.start(); await b.unlock(PASS); const past = await b.history(); eq(past.map(c => c.items.length), [1, 1, 6, 6]); eq(past[3].items.every(x => x.added), true); ok(canTakeBack(past[2]));
  const back = takeBack(past[2], b.get); eq([back.changes.length, back.later], [5, 1]); await b.save(back.changes, 'Back'); eq(['t0', 't1', 't2', 't5'].map(id => b.get(id).cat), ['c0', 'fixed', 'c2', 'c5']); eq(b.get('t5').parts, [{ cat: 'p', amt: -100 }]); eq(b.get('t2').note, 'later'); await b.undo(); eq(b.get('t0').cat, 'wrong');
  eq(takeBack(past[3], b.get).changes.length, 6); ok(!canTakeBack({ items: [{ t: 'acct', added: true }] })); b.close();
});
await t('migrations run in order, and older apps never touch newer data', () => {
  const steps = { 1: r => r.filter(x => x.t === 'txn').map(x => ({ id: x.id, set: { amt: x.dollars * 100 } })), 2: r => r.filter(x => x.t === 'txn').map(x => ({ id: x.id, set: { double: x.amt * 2 } })) };
  const c = migrate([{ id: 'set', t: 'set', schema: 1 }, { id: 'a', t: 'txn', dollars: 3 }], steps, 3); eq(c.map(x => x.set), [{ amt: 300 }, { schema: 2 }, { double: 600 }, { schema: 3 }]);
  let e; try { migrate([{ id: 'set', t: 'set', schema: 9 }]); } catch (x) { e = x; } ok(e instanceof TooNew);
});
await t('a newer household arriving by sync is refused before anything changes', async () => {
  const a = createDb('n1'); await a.start(); await a.create(PASS, [{ id: 'set', t: 'set', schema: 1 }]); let kind; await a.receive([{ id: 'set', t: 'set', schema: 9, at: 'x' }]).catch(e => { kind = e.kind; }); eq(kind, 'toonew'); eq(a.get('set').schema, 1);
});
await t('settings block, invite, rules text', () => {
  const c = readConfig('const firebaseConfig = {\n  apiKey: "AIzaTest_1",\n  authDomain: "demo-x.firebaseapp.com",\n  projectId: "demo-x",\n  storageBucket: "s" };');
  eq(c, { apiKey: 'AIzaTest_1', authDomain: 'demo-x.firebaseapp.com', projectId: 'demo-x' }); eq(readConfig('hello'), null); eq(readInvite('https://a.b/c/#/welcome?join=' + invite(c)), c); eq(readInvite(invite({ ...c, authDomain: 'login.example.com' })).authDomain, 'login.example.com'); eq(readInvite('nonsense nonsense nonsense'), null);
  eq(rulesText('in [__EMAILS__]', ['Jo@X.com ', "o'b\\@x.com"]), "in ['jo@x.com', 'o\\'b\\\\@x.com']"); ok(goodEmail('a@b.co')); ok(!goodEmail('a"@b.co')); ok(!goodEmail('ab.co'));
});
await t('ID tokens are reused, renewed, and a dead sign-in says so', async () => {
  const real = globalThis.fetch; let calls = 0, saved = '', status = 200;
  globalThis.fetch = async () => { calls++; return { ok: status === 200, status, json: async () => ({ id_token: 'id' + calls, refresh_token: 'r2', expires_in: '3600' }) }; };
  const get = tokens('k', 'r1', r => { saved = r; }); eq(await get(), 'id1'); eq(await get(), 'id1'); eq(saved, 'r2'); eq(await get(true), 'id2'); status = 400; let kind; await get(true).catch(e => { kind = e.kind; }); eq(kind, 'signin'); globalThis.fetch = real;
});
done('data');
