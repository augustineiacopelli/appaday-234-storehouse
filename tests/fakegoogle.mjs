// Runs the real worker/Code.gs against stand-ins for Google's services, Claude and a Task Manager list.
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

export function fakeGoogle({ now = '2026-12-27T12:05:00Z', code } = {}) {
  let clock = Date.parse(now), serial = 0;
  const P = {}, files = new Map(), mails = [], calls = [], triggers = [], sleeps = [], log = [], cache = {};
  const world = { claude: () => ({ status: 200, body: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ summary: 'All is well.', actions: ['Move $200.00 to savings before Friday'] }) }] } }), tasks: null, dropTasks: false, mailFails: false, chartsFail: false };
  const props = { getProperty: k => (k in P ? P[k] : null), setProperty(k, v) { P[k] = String(v); return props; } };
  const file = f => ({ getName: () => f.name, getBlob: () => ({ getDataAsString: () => f.text }), setContent(s) { f.text = s; return this; }, setTrashed(x) { if (x) files.delete(f.id); return this; } });
  const iter = list => { let i = 0; return { hasNext: () => i < list.length, next: () => file(list[i++]) }; };
  const folder = { getId: () => 'folder', isTrashed: () => false, getFilesByName: n => iter([...files.values()].filter(f => f.name === n)), getFiles: () => iter([...files.values()]), createFile(name, text) { const f = { id: ++serial, name, text }; files.set(f.id, f); return file(f); } };
  const resp = (status, body) => ({ getResponseCode: () => status, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  function fetch(url, o = {}) {
    calls.push({ url, o });
    if (url.includes('config.json')) return resp(200, { models: { sonnet: 'test-model' } });
    if (url.includes('api.anthropic.com')) { const r = world.claude(JSON.parse(o.payload), calls); return resp(r.status, r.body); }
    if (url.includes('tasks.example')) {
      if (world.tasks === null) return resp(500, 'no');
      if (o.method === 'post') { if (!world.dropTasks) world.tasks = JSON.parse(o.payload).data; return resp(302, ''); }
      return resp(200, world.tasks);
    }
    throw new Error('unexpected fetch ' + url);
  }
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } }
  const chain = done => { const c = new Proxy({}, { get: (_, k) => (k === 'build' || k === 'getAs' ? () => done(c, k) : () => c) }); return c; };
  const G = vm.createContext({ Date: Clock, Logger: { log: s => log.push(s) }, PropertiesService: { getScriptProperties: () => props }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put(k, v) { cache[k] = v; } }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: s => ({ setMimeType: () => s }) }, DriveApp: { getFolderById: () => folder, createFolder: () => folder }, UrlFetchApp: { fetch },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail(m) { if (world.mailFails && m.htmlBody) throw new Error('Service invoked too many times for one day: email.'); mails.push(m); } }, Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) },
    Charts: { ColumnType: {}, Position: {}, newDataTable: () => chain(c => c), newAreaChart: () => { if (world.chartsFail) throw new Error('charts'); return chain((c, k) => (k === 'build' ? c : { setName: n => ({ name: n, getBytes: () => [1, 2, 3] }) })); } },
    ScriptApp: { getProjectTriggers: () => triggers.slice(), deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1), newTrigger(fn) { const t = { fn, getHandlerFunction: () => fn }, b = { timeBased: () => b, everyDays: () => b, atHour: h => { t.hour = h; return b; }, inTimezone: z => { t.zone = z; return b; }, create: () => { triggers.push(t); return t; } }; return b; } },
    Utilities: { sleep: ms => sleeps.push(ms), getUuid: () => crypto.randomUUID(), base64Encode: b => Buffer.from(b).toString('base64'), formatDate: (d, zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d.getTime())) } });
  vm.runInContext(code || fs.readFileSync(new URL('../worker/Code.gs', import.meta.url), 'utf8'), G);
  return { G, P, files, mails, calls, triggers, sleeps, log, world, names: () => [...files.values()].map(f => f.name).sort(), set: t => { clock = Date.parse(t); }, post: q => JSON.parse(G.doPost({ postData: { contents: typeof q === 'string' ? q : JSON.stringify(q) } })), get: () => JSON.parse(G.doGet()) };
}
