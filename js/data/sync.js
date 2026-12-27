// Keeps this device and the shared copy the same: send the outbox, then read what changed since last time.
// There are no listeners, because one that drops for 30 minutes is billed as reading the whole ledger again.
import { firestoreStore } from './firestore.js';
import { tokens } from './auth.js';

const EVERY = 60000, PAUSE = 2000;
export const SAY = {
  off: 'On this device only', idle: 'Up to date', busy: 'Syncing', offline: 'Offline. Your changes are saved here and will sync later.',
  quota: 'Sync is paused until about midnight Pacific. Your changes are saved here.', signin: 'Sign in again to keep syncing.',
  refused: 'The shared household refused this account. Check the approved list.', server: 'Google is having trouble. Storehouse will try again.', toonew: 'Refresh the page to update Storehouse.', bad: 'Sync stopped with a problem.'
};

export function createSync(db, hosts = {}) {
  let running = null, timer = 0, soon = 0, again = false, remote = null;
  const listeners = new Set();
  const sync = {
    state: 'off', last: null, detail: '',
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    get text() { return SAY[sync.state] || SAY.bad; },
    // share: { config, refresh, email, emails, tested, ready, cursor }
    connect() {
      const s = db.secret('share');
      if (!s || !s.ready || !s.refresh) { sync.stop(); return; }
      const token = tokens(s.config.apiKey, s.refresh, r => db.setSecret('share', { ...db.secret('share'), refresh: r }), hosts.token);
      remote = firestoreStore({ projectId: s.config.projectId, email: s.email, getToken: token, host: hosts.data });
      set('idle');
      clearInterval(timer); timer = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) sync.run(); }, EVERY);
      return sync.run();
    },
    stop() { remote = null; clearInterval(timer); clearTimeout(soon); set('off'); },
    edited() { if (!remote) return; clearTimeout(soon); soon = setTimeout(sync.run, PAUSE); },
    run() {
      if (!remote) return Promise.resolve(false);
      if (running) { again = true; return running; }
      running = pass().finally(() => { running = null; if (again) { again = false; sync.edited(); } });
      return running;
    }
  };
  const set = (state, detail = '') => { sync.state = state; sync.detail = detail; listeners.forEach(f => f(state)); };

  async function push() {
    for (;;) {
      const pages = await db.outPages();
      if (!pages.length) return;
      // Small edits travel together; the same record is sent once with its latest values.
      const group = [], byId = new Map();
      for (const p of pages) { if (group.length && byId.size + p.changes.length > 300) break; group.push(p); p.changes.forEach(c => byId.set(c.id, { ...byId.get(c.id), ...c.set })); }
      await remote.push([...byId].map(([id, s]) => ({ id, set: s })));
      await db.sent(group);
    }
  }
  async function pass() {
    set('busy');
    try {
      await push();
      const s = db.secret('share'), got = await remote.pull(s.cursor || null, page => db.receive(page.map(r => ({ ...r }))));
      const now = db.secret('share');
      if (now && got.cursor !== now.cursor) await db.setSecret('share', { ...now, cursor: got.cursor });
      sync.last = Date.now();
      set('idle');
      return true;
    } catch (e) { set(SAY[e.kind] ? e.kind : 'bad', e.message); return false; }
  }
  return sync;
}

// ---------- the checks that must pass before real data goes up ----------
export const probe = ({ config, email = '', id = '' }, hosts = {}) => firestoreStore({ projectId: config.projectId, email, getToken: async () => id, host: hosts.data, page: 1 });
const kindOf = async f => { try { await f(); return 'allowed'; } catch (e) { return e.kind; } };
// Reads one record at most. 'refused' is the good answer for strangers, 'allowed' for the household.
export const canRead = p => kindOf(async () => { const stop = new Error(); stop.kind = 'allowed'; await p.pull(null, () => { throw stop; }); });
export const canWrite = p => kindOf(() => p.push([{ id: 'probe', set: { t: 'probe', del: true } }]));
export const refusedKind = k => k === 'refused' || k === 'signin';

export function rulesText(template, emails) {
  const list = emails.map(e => `'${e.trim().toLowerCase().replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`);
  return template.replace('__EMAILS__', () => list.join(', '));
}
export const goodEmail = e => /^[^\s@"<>()]+@[^\s@"<>()]+\.[^\s@"<>()]+$/.test(e.trim());
// The invite carries only the project settings, which Firebase treats as public. The rules are what keep people out.
// The usual sign-in address is left out, because a shorter link makes a QR code that is easier to scan.
const usual = projectId => `${projectId}.firebaseapp.com`;
export const invite = config => btoa(JSON.stringify([config.apiKey, config.authDomain === usual(config.projectId) ? 0 : config.authDomain, config.projectId])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function readInvite(s) {
  try { const m = /(?:join=)?([\w-]{20,})\s*$/.exec(s.trim()), [apiKey, authDomain, projectId] = JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))); return apiKey && projectId ? { apiKey, authDomain: authDomain || usual(projectId), projectId } : null; } catch (e) { return null; }
}
