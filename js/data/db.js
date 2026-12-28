// The household in memory, and the one way to change it. Every screen reads db.h and calls db.save().
// A change goes to memory, this device and the outbox in one step; sync.js empties the outbox later.
import { household } from '../core/household.js';
import { newVault, openVault } from './vault.js';
import { openStore } from './store.js';
import { migrate } from './schema.js';

import { changesIn } from '../core/history.js';

// The log doubles as the history of changes. Opening folds it only once it has grown well past the household itself,
// and even then the newest pages stay as they were.
const PAGE = 2000, FOLD = { over: 300, keep: 200, bytes: 12e6 };
const SEND = 300, pages = (list, n = PAGE) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

export function createDb(storeName) {
  let recs = new Map(), h = null, vault = null, store = null, tail = Promise.resolve(), secrets = {}, outbox = [], undoing = null;
  const listeners = new Set();
  const tell = why => { h = null; listeners.forEach(f => f(why)); };
  // Saves run one after another, so the log keeps the order the edits were made in.
  const queue = job => { const p = tail.then(job); tail = p.catch(e => { db.trouble = e; listeners.forEach(f => f('trouble')); }); return p; };
  const merge = changes => changes.forEach(c => { recs.set(c.id, { ...recs.get(c.id), ...c.set, id: c.id }); });

  const db = {
    mode: 'none', trouble: null,
    get h() { return h || (h = household(recs.values())); },
    get all() { return [...recs.values()]; },
    get: id => recs.get(id),
    on(f) { listeners.add(f); return () => listeners.delete(f); },

    // ---------- opening ----------
    // False until start() has finished: on a sample link, or in a browser that blocks storage.
    get ready() { return !!store; },
    async start() { store = await openStore(storeName); return (await store.read('plain', 'lock')) ? 'locked' : 'new'; },
    openSample(list) { recs = new Map(list.map(r => [r.id, r])); db.mode = 'sample'; vault = null; undoing = null; tell('open'); },
    leaveSample() { recs = new Map(); db.mode = 'none'; undoing = null; tell('open'); },
    async create(pass, list) {
      if (!store) throw new Error('Storehouse is not ready to save here. Reload the page and try again.');
      if (await store.read('plain', 'lock')) throw new Error('This device already has a household. Reload the page to open it.');
      const made = await newVault(pass), boxes = await Promise.all(pages(list).map(made.vault.seal));
      await store.write([['log', 'clear'], ['outbox', 'clear'], ['secret', 'clear'], ['plain', 'put', 'lock', made.plain], ...boxes.map(b => ['log', 'add', b])]);
      // Memory changes only after the write, so a failed try leaves nothing behind.
      vault = made.vault; recs = new Map(list.map(r => [r.id, r])); secrets = {}; outbox = [];
      db.mode = 'own'; tell('open');
    },
    async unlock(pass) {
      const v = await openVault(pass, await store.read('plain', 'lock'));
      if (!v) return false;
      const [log, out, sec] = await Promise.all(['log', 'outbox', 'secret'].map(s => store.read(s)));
      const [lists, sent, vals] = await Promise.all([log, out, sec].map(list => Promise.all(list.map(([, b]) => v.open(b)))));
      const loaded = new Map();
      for (const page of lists) for (const r of page) loaded.set(r.id, r);
      const changes = migrate([...loaded.values()]);
      recs = loaded; vault = v; secrets = Object.fromEntries(sec.map(([k], i) => [k, vals[i]])); outbox = out.map(([k], i) => ({ k, changes: sent[i] }));
      db.mode = 'own';
      const size = ([, b]) => b.ct.byteLength, base = Math.ceil(loaded.size / PAGE), extra = log.slice(base).reduce((n, x) => n + size(x), 0);
      if (log.length > base + FOLD.over || extra > 2 * FOLD.bytes) {
        let cut = log.length, room = FOLD.bytes;
        while (cut && log.length - cut < FOLD.keep && size(log[cut - 1]) <= room) room -= size(log[--cut]);
        const old = new Map(); lists.slice(0, cut).forEach(page => page.forEach(r => old.set(r.id, r)));
        queue(async () => { const boxes = await Promise.all(pages([...old.values()]).map(vault.seal)); await store.write([['log', 'clear'], ...boxes.concat(log.slice(cut).map(x => x[1])).map(b => ['log', 'add', b])]); });
      }
      if (changes.length) await db.save(changes);
      tell('open');
      return true;
    },

    // ---------- changing ----------
    // changes: [{ id, set: { field: value } }]. Resolves when this device has it. label makes it undoable.
    save(changes, label) {
      if (!changes.length) return Promise.resolve();
      const at = new Date().toISOString(), share = db.mode === 'own' && !!(secrets.share && (secrets.share.ready || secrets.share.paused));
      // Undoing an addition also frees its import key, so the same file can be read again.
      const back = changes.map(({ id, set }) => { const old = recs.get(id); return { id, set: old ? Object.fromEntries(Object.keys(set).map(k => [k, old[k] === undefined ? null : old[k]])) : { del: true, ...(set.k && { k: 'undone|' + id }) } }; });
      const mine = secrets.share && secrets.share.email || '';
      merge(changes.map(c => ({ id: c.id, set: { ...c.set, at, by: mine } })));
      undoing = label ? { label, changes: back } : null;
      tell('edit');
      if (db.mode !== 'own') return Promise.resolve();
      const parts = share ? pages(changes, SEND).map(c => ({ k: null, changes: c })) : [], full = [...new Set(changes.map(c => c.id))].map(id => recs.get(id));
      outbox.push(...parts);
      return queue(async () => {
        const logs = await Promise.all(pages(full).map(vault.seal)), out = await Promise.all(parts.map(p => vault.seal(p.changes)));
        const keys = await store.write([...logs.map(b => ['log', 'add', b]), ...out.map(b => ['outbox', 'add', b])]);
        parts.forEach((p, i) => { p.k = keys[logs.length + i]; });
      });
    },
    get undoable() { return undoing; },
    undo() { const u = undoing; undoing = null; return u ? db.save(u.changes) : Promise.resolve(); },
    settled: () => tail,
    // Every change this device still remembers, newest first.
    async history() { await tail; return db.mode === 'own' ? changesIn(await Promise.all((await store.read('log')).map(([, b]) => vault.open(b)))) : []; },

    // ---------- device settings, sealed like everything else ----------
    secret: k => secrets[k],
    setSecret(k, v) {
      secrets[k] = v;
      return db.mode === 'own' ? queue(async () => store.write([v == null ? ['secret', 'delete', k] : ['secret', 'put', k, await vault.seal(v)]])) : Promise.resolve();
    },

    // ---------- for sync.js ----------
    // Records from the shared copy. A field still waiting in the outbox keeps the local value.
    async receive(list) {
      migrateCheck(list);
      const waiting = new Map();
      outbox.forEach(p => p.changes.forEach(c => waiting.set(c.id, { ...waiting.get(c.id), ...c.set })));
      const fresh = list.filter(r => { const o = recs.get(r.id); return !o || o.at !== r.at || waiting.has(r.id); }).map(r => ({ ...recs.get(r.id), ...r, ...waiting.get(r.id) }));
      if (!fresh.length) return 0;
      // Our own edits come back with a server time. Only a real difference is worth redrawing for.
      const plain = r => JSON.stringify(Object.keys(r).filter(k => k !== 'at' && k !== 'by').sort().map(k => [k, r[k]]));
      const news = fresh.some(r => { const o = recs.get(r.id); return !o || plain(o) !== plain(r); });
      fresh.forEach(r => recs.set(r.id, r));
      if (news) tell('sync'); else h = null;
      await queue(async () => { const boxes = await Promise.all(pages(fresh).map(vault.seal)); await store.write(boxes.map(b => ['log', 'add', b])); });
      return fresh.length;
    },
    get waiting() { return outbox.reduce((n, p) => n + p.changes.length, 0); },
    async outPages() { await tail; return outbox.filter(p => p.k !== null); },
    async sent(list) { await queue(() => store.write(list.map(p => ['outbox', 'delete', p.k]))); outbox = outbox.filter(p => !list.includes(p)); },
    // Turning sharing on sends everything once, in pages, so an interrupted upload resumes where it stopped.
    async sendAll() {
      const changes = db.all.map(({ id, at, by, ...set }) => ({ id, set }));
      for (const part of pages(changes, SEND)) {
        const page = { k: null, changes: part };
        outbox.push(page);
        await queue(async () => { page.k = (await store.write([['outbox', 'add', await vault.seal(page.changes)]]))[0]; });
      }
    },
    async replaceAll(list) {
      recs = new Map(list.map(r => [r.id, r])); outbox = []; undoing = null;
      await queue(async () => { const boxes = await Promise.all(pages(list).map(vault.seal)); await store.write([['log', 'clear'], ['outbox', 'clear'], ...boxes.map(b => ['log', 'add', b])]); });
      tell('open');
    },
    async erase() { await tail; await store.destroy(); recs = new Map(); secrets = {}; outbox = []; vault = null; db.mode = 'none'; },
    close() { store.close(); }
  };
  const migrateCheck = list => { const s = list.find(r => r.t === 'set'); if (s) migrate([s]); };
  return db;
}
export const newId = () => crypto.randomUUID();
export const add = (t, fields) => ({ id: newId(), set: { t, del: false, ...fields } });
