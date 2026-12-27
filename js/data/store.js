// The device's own copy, in IndexedDB. It holds sealed boxes and never sees readable data.
//   plain   the salt and check value for the passphrase
//   log     pages of records, oldest first; a later page wins, so loading is replaying the log
//   outbox  pages of changes not yet sent to the shared copy
//   secret  sign-in, sharing and device settings
const NAME = 'appaday-234', STORES = ['plain', 'log', 'outbox', 'secret'];

export function openStore(name = NAME) {
  return new Promise((done, fail) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => STORES.forEach(s => r.result.createObjectStore(s, s === 'log' || s === 'outbox' ? { autoIncrement: true } : undefined));
    r.onerror = () => fail(r.error);
    r.onsuccess = () => done(wrap(r.result, name));
  });
}
function wrap(idb, name) {
  // One transaction for everything in ops, so a change is saved whole or not at all.
  const write = ops => new Promise((done, fail) => {
    const tx = idb.transaction(STORES, 'readwrite'), keys = [];
    tx.oncomplete = () => done(keys); tx.onerror = tx.onabort = () => fail(tx.error || new Error('This device could not save.'));
    ops.forEach(([store, op, a, b]) => { const s = tx.objectStore(store), r = op === 'add' ? s.add(a) : op === 'put' ? s.put(b, a) : op === 'delete' ? s.delete(a) : s.clear(); r.onsuccess = () => { if (op === 'add') keys.push(r.result); }; });
  });
  const read = (store, key) => new Promise((done, fail) => {
    const s = idb.transaction(store).objectStore(store);
    if (key !== undefined) { const r = s.get(key); r.onsuccess = () => done(r.result); r.onerror = () => fail(r.error); return; }
    const k = s.getAllKeys(), v = s.getAll();
    v.onsuccess = () => done(k.result.map((x, i) => [x, v.result[i]])); v.onerror = () => fail(v.error);
  });
  return { write, read, close: () => idb.close(), destroy: () => new Promise(done => { idb.close(); const r = indexedDB.deleteDatabase(name); r.onsuccess = r.onerror = r.onblocked = () => done(); }) };
}
