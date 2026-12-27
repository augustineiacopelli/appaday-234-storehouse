// Talks to the household's own Apps Script worker, and builds the copy it keeps. The same copy is the backup file.
import { SCHEMA } from './schema.js';

// The worker's own link and passphrase are left out, so a backup file cannot be used to reach it.
export function copyOf(db) {
  const records = db.all.map(r => { if (r.t !== 'set') return r; const { worker, ...rest } = r; return rest; });
  return { app: 'storehouse', schema: SCHEMA, at: records.reduce((m, r) => (r.at > m ? r.at : m), ''), records };
}
export function readCopy(text) {
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error('That is not a Storehouse backup file.'); }
  if (!j || j.app !== 'storehouse' || !Array.isArray(j.records) || !j.records.some(r => r.t === 'set') || !j.records.every(r => r && typeof r.id === 'string' && typeof r.t === 'string')) throw new Error('That is not a Storehouse backup file.');
  if (j.schema > SCHEMA) throw new Error('That backup was made by a newer Storehouse. Refresh the page, then try again.');
  return j;
}
export const goodLink = u => /^https:\/\/script\.google\.com\/(a\/)?macros\/.+\/exec$/.test(u.trim());

export async function callWorker(worker, action, more = {}) {
  let r;
  // text/plain keeps the browser from asking Apps Script a question it cannot answer.
  try { r = await fetch(worker.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ pass: worker.pass, action, ...more }) }); }
  catch (e) { throw new Error('The email script could not be reached. Check the link, and that it was deployed with access set to Anyone.'); }
  const j = await r.json().catch(() => null);
  if (!j) throw new Error('The link answered, but not like the Storehouse script. Check that it was deployed with access set to Anyone.');
  if (!j.ok) throw new Error(j.error || 'The email script reported a problem.');
  return j;
}

// Sends the household to the worker a minute after the last change, and again next time if this page closes first.
export function createCourier(db, wait = 60000) {
  let timer = 0;
  const courier = {
    state: '',
    edited() { if (!(db.h.set.worker || {}).url || db.mode !== 'own') return; db.setSecret('unsent', true); clearTimeout(timer); timer = setTimeout(courier.run, wait); },
    async run() {
      const w = db.h.set.worker;
      if (db.mode !== 'own' || !w || !w.url || !db.secret('unsent')) return;
      try { const c = copyOf(db); await db.setSecret('unsent', null); await callWorker(w, 'save', { copy: c }); courier.state = ''; }
      catch (e) { if (!/newer copy/.test(e.message)) { await db.setSecret('unsent', true); courier.state = e.message; } }
    }
  };
  return courier;
}
