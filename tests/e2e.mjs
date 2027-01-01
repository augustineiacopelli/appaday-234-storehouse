// Drives the real app in Chrome. Run: node tests/e2e.mjs [path to the playwright package]
// Google and the portal's shared files are stood in for, so nothing leaves this machine. Port 8234.
// PART=house, move, sample, speed, link, read, start or daily runs one part, so they can run side by side.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { done, eq, ok, t } from './lib.mjs';
import { fakeGoogle } from './fakegoogle.mjs';
import { writeWorkbook } from '../js/core/xlsx.js';
import { BANK, CARD, pdf } from './makepdf.mjs';

const { chromium } = createRequire(import.meta.url)(process.argv[2] || 'playwright');
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mjs': 'text/javascript' }, PARTS = ['house', 'move', 'sample', 'speed', 'link', 'read', 'start', 'daily'], PART = process.env.PART || '', PORT = 8234 + Math.max(0, PARTS.indexOf(PART)), URL_ = `http://localhost:${PORT}/`;
const server = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); try { const b = fs.readFileSync(f); s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'text/plain' }); s.end(b); } catch (e) { s.writeHead(404); s.end(); } }).listen(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const STUB = { 'save.js': '', 'models.js': 'window.AppModels={get:async()=>"test-model",fill(){},effort:()=>null};', 'keys.js': 'window.AppKeys={has:()=>false,get:async()=>"",mountSettings(){}};' };
const problems = [], outside = []; let last = null;
async function open({ width = 375, scheme = 'light', url = '', stub = STUB, cloud = null, agent } = {}) {
  const c = await browser.newContext({ userAgent: agent, viewport: { width, height: width < 600 ? 812 : 900 }, colorScheme: scheme, acceptDownloads: true, timezoneId: 'America/Chicago' });
  await c.route(u => u.hostname !== 'localhost', r => {
    const u = new URL(r.request().url());
    if (u.hostname === 'augustineiacopelli.github.io') { const n = u.pathname.split('/').pop(); return r.fulfill({ status: 200, body: stub[n] || '', contentType: n.endsWith('.js') ? 'text/javascript' : 'application/json' }); }
    const reply = cloud && cloud(u, r.request()); if (reply) return r.fulfill(reply);
    if (!/fonts\.g/.test(u.hostname)) outside.push(u.hostname);
    return r.fulfill({ status: 200, body: '', contentType: 'text/css' });
  });
  const p = await c.newPage(); p.setDefaultTimeout(6000); last = p;
  p.on('pageerror', e => problems.push('page: ' + e.message)); p.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  await p.goto(URL_ + url); await p.waitForSelector('h1');
  return p;
}
const go = async (p, r) => { await p.evaluate(x => { location.hash = '#/' + x; }, r); await p.waitForTimeout(120); };
const main = p => p.locator('main').innerText(), tap = (p, name) => p.getByRole('button', { name, exact: true }).first().click();
const PASS = 'correct horse battery', state = p => p.evaluate(async () => { const s = await import('./js/state.js'); return { txns: s.db.h.txns.length, net: (s.bal().net(s.today()) || {}).net, cats: s.db.h.cats.length, accts: s.db.h.accts.map(a => a.name), mode: s.db.mode }; });
const upload = async (p, click, name, body) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), click()]); await c.setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(body) }); };
const CSV = 'Date,Description,Amount,Status\n' + ['12/02/2026,PLANTED MERCHANT 77,-41.10,Posted', '12/03/2026,GREEN VALLEY,-20.00,Posted', '12/03/2026,GREEN VALLEY,-20.00,Posted', '12/04/2026,PAYROLL,1500.00,Posted', '12/05/2026,NOT YET,-9.99,Pending'].join('\n');

process.on('uncaughtException', async e => { console.error(e.message.slice(0, 600)); console.error(problems.slice(0, 5)); if (last) { console.error((await last.locator('body').innerText().catch(() => '')).slice(0, 700)); await last.screenshot({ path: '/tmp/e2e-fail.png' }).catch(() => {}); } process.exit(1); });

const part = async (name, f) => { if (!PART || PART === name) await f(); };

await part('house', async () => {
const p = await open();
await t('a first visit makes a household', async () => {
  await tap(p, /Start my own/); await p.getByLabel('Household name').fill('Test house'); await p.getByLabel('Your first name').fill('Pat');
  await p.getByLabel('Choose a passphrase').fill('short'); await tap(p, 'Create it'); ok((await main(p)).includes('Use at least'));
  await p.getByLabel('Choose a passphrase').fill(PASS); await p.getByLabel('Type it again').fill(PASS); await tap(p, 'Create it');
  await p.waitForSelector('.nav'); eq((await state(p)).mode, 'own');
});
await t('every setup step can be skipped or marked, and Home then stops asking', async () => {
  await go(p, 'setup'); let n = 0; for (; n < 12; n++) { const b = p.locator('main .steps button').first(); if (!await b.count()) break; await b.click(); await p.waitForTimeout(80); }
  eq(n, 8); ok(!(await main(p)).includes('Mark done')); await go(p, 'home'); ok(!(await main(p)).includes('Next:')); // adding a name already finished the ninth
});
await t('an account is added, with its opening balance', async () => {
  await go(p, 'accounts'); await tap(p, 'Add an account'); const d = p.locator('dialog'); await d.getByLabel('Name', { exact: true }).fill('Family checking'); await d.getByLabel(/^Balance now/).fill('1,000.00'); await d.getByLabel(/^As of/).fill('2026-12-01'); await d.getByRole('button', { name: 'Add account' }).click(); await d.waitFor({ state: 'detached' });
  await tap(p, 'Add an account'); await d.getByLabel('Name', { exact: true }).fill('Old jar'); await d.locator('[name=kind]').selectOption('cash'); await d.getByLabel(/^Balance now/).fill('25'); await d.getByRole('button', { name: 'Add account' }).click(); await d.waitFor({ state: 'detached' });
  eq((await state(p)).net, 102500);
});
await t('account setup says which balance and which day, and a pending charge counts once when it posts', async () => {
  const q = await open({ url: '?sample=1#/accounts' }); await q.waitForSelector('.nav'); await tap(q, 'Add an account'); const d = q.locator('dialog'), says = x => d.innerText().then(s => ok(s.includes(x), x)), day = d.getByLabel(/^As of/), today = await q.evaluate(async () => (await import('./js/state.js')).today());
  await says('use Current (or Posted), not Available'); await says('newest posted transaction'); eq(await day.inputValue(), ''); await d.getByLabel('Name', { exact: true }).fill('New checking'); await d.getByLabel(/^Balance now/).fill('500'); await d.getByRole('button', { name: 'Add account' }).click(); await says('Choose the day for this balance');
  await d.locator('[name=kind]').selectOption('property'); eq(await day.inputValue(), today); await says('Today is fine'); await d.locator('[name=kind]').selectOption('card'); eq(await day.inputValue(), ''); await says('not Statement balance');
  await d.locator('[name=kind]').selectOption('checking'); const plus = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10); await day.fill(plus(-3)); await d.locator('[name=kind]').selectOption('savings'); eq(await day.inputValue(), plus(-3)); await d.locator('[name=kind]').selectOption('checking'); await d.getByRole('button', { name: 'Add account' }).click(); await d.waitFor({ state: 'detached' });
  eq(await q.evaluate(async on => { const { db, bal, today } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), a = db.h.accts.find(x => x.name === 'New checking'), was = bal().on(a.id, today()); await db.save([add('txn', { acct: a.id, date: on, amt: -2000, desc: 'WAS PENDING', cat: '', seq: 1e6 })]); return [was, bal().on(a.id, today())]; }, plus(-1)), [50000, 48000]); await q.context().close();
});
await t('a file is imported: repeats kept, pending skipped, then undone and brought in again', async () => {
  const bring = async () => { await go(p, 'import'); await upload(p, () => tap(p, 'Choose files'), 'bank.csv', CSV); await p.waitForTimeout(200); if (await p.locator('main [name=acct]').inputValue() === '') await p.locator('main [name=acct]').selectOption({ label: 'Family checking' }); await p.waitForTimeout(100); };
  await bring(); ok(/1\s+pending, skipped/.test(await main(p))); await tap(p, 'Add 4 to Family checking'); await p.waitForTimeout(200); eq((await state(p)).txns, 4); eq((await state(p)).net, 102500 + 150000 - 8110);
  await p.locator('.toast button').click(); await p.waitForTimeout(200); eq((await state(p)).txns, 0);
  await bring(); await tap(p, 'Add 4 to Family checking'); await p.waitForTimeout(200); eq((await state(p)).txns, 4); await bring(); ok((await main(p)).includes('Nothing new to add')); await tap(p, 'Cancel');
});
await t('a category sticks and can become a rule', async () => {
  await go(p, 'activity'); await p.locator('main select').filter({ has: p.locator('option:checked', { hasText: 'Needs a category' }) }).first().selectOption({ label: 'Groceries' }); await p.waitForTimeout(200);
  eq(await p.evaluate(async () => { const { db } = await import('./js/state.js'); return db.h.txns.filter(x => x.cat === 'c-groceries').length; }), 1);
});
await t('a rule goes by amount, direction and account too, and shows what it matches', async () => {
  const q = await open({ width: 375 }), D = q.locator('dialog'), said = x => q.waitForFunction(w => (document.querySelector('dialog .preview') || {}).innerText?.includes(w), x), cats = () => q.evaluate(async () => { const { db } = await import('./js/state.js'); return db.h.txns.slice().sort((a, b) => a.seq - b.seq).map(t => t.cat); });
  await q.getByRole('button', { name: /Start my own/ }).first().click(); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await q.getByRole('button', { name: 'Create it' }).click(); await q.waitForSelector('.nav');
  await q.evaluate(async () => { const { db, today } = await import('./js/state.js'), { add } = await import('./js/data/db.js'); const a = add('acct', { name: 'Side bank', kind: 'checking', live: true }), b = add('acct', { name: 'Other bank', kind: 'checking', live: true }), c = (id, name) => ({ ...add('cat', { name, kind: 'expense' }), id }); await db.save([a, b, c('c-rent', 'Test rent'), c('c-move', 'Test moves'), ...[[-10000, a], [-10000, a], [10000, a], [-2500, a], [-10000, b]].map(([amt, x], i) => add('txn', { date: today(), desc: 'Transfer', raw: 'Transfer', amt, acct: x.id, cat: '', seq: i + 1 }))], 'x'); });
  await go(q, 'activity'); await q.locator('main button.open').filter({ hasText: 'Transfer' }).filter({ hasText: '25.00' }).click(); await D.getByRole('button', { name: 'Make a rule' }).click(); await q.waitForFunction(() => document.querySelectorAll('dialog').length === 1);
  await said('Matches 1 already here'); await D.locator('[name=is]').fill('100.00'); await said('This transaction is not one of them'); await D.locator('[name=size]').selectOption(''); await D.locator('[name=way]').selectOption(''); await D.locator('[name=acct]').selectOption(''); await said('Matches 5 already here'); eq(await D.locator('[name=is]').isVisible(), false);
  await D.getByRole('button', { name: 'Add rule' }).click(); await q.waitForFunction(() => /Choose the category/.test(document.querySelector('dialog .error').textContent)); await q.keyboard.press('Escape'); await q.waitForSelector('dialog', { state: 'detached' });
  await q.locator('main button.open').filter({ hasText: '-$100.00' }).last().click().catch(async () => { throw new Error(await q.locator('main').innerText()); }); await D.getByRole('button', { name: 'Make a rule' }).click(); await q.waitForFunction(() => document.querySelectorAll('dialog').length === 1); await D.locator('[name=acct]').selectOption({ label: 'Side bank' }); await D.locator('[name=cat]').selectOption({ label: 'Test rent' }); await said('Matches 2 already here. 2 without a category will be sorted'); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/rule.png' });
  eq(await q.evaluate(() => document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth), true); await D.getByRole('button', { name: 'Add rule' }).click(); await q.waitForSelector('dialog', { state: 'detached' }); eq(await cats(), ['c-rent', 'c-rent', '', '', '']);
  await go(q, 'rules'); await q.locator('main').getByRole('button', { name: 'Add a rule' }).click(); await D.locator('[name=pattern]').fill('transfer'); await D.locator('[name=cat]').selectOption({ label: 'Test moves' }); await said('2 go to an earlier rule'); await D.getByRole('button', { name: 'Add rule' }).click(); await q.waitForSelector('dialog', { state: 'detached' });
  eq(await cats(), ['c-rent', 'c-rent', 'c-move', 'c-move', 'c-move']); const list = await q.locator('main').innerText(); ok(list.indexOf('transfer, exactly $100.00, money out, in Side bank') > 0 && list.indexOf('exactly $100.00') < list.indexOf('Test moves'), list);
  await q.locator('main button.row').filter({ hasText: 'exactly' }).first().click(); eq([await D.locator('[name=size]').inputValue(), await D.locator('[name=is]').inputValue()], ['is', '100']); await D.locator('[name=size]').selectOption('range'); await D.locator('[name=lo]').fill('90'); await D.locator('[name=hi]').fill('80'); await D.getByRole('button', { name: 'Save' }).click(); await q.waitForFunction(() => /smaller amount/.test(document.querySelector('dialog .error').textContent)); await D.locator('[name=hi]').fill(''); await D.getByRole('button', { name: 'Save' }).click(); await q.waitForSelector('dialog', { state: 'detached' }); ok((await q.locator('main').innerText()).includes('$90.00 or more')); await q.context().close();
});
await t('many at once: the bar stays in view, a long list asks first, and it can be taken back after a restart', async () => {
  const q = await open({ width: 1200, height: 700 }), D = q.locator('dialog'), cats = () => q.evaluate(async () => { const { db } = await import('./js/state.js'), n = {}; db.h.txns.forEach(t => { n[t.cat] = (n[t.cat] || 0) + 1; }); return n; });
  await q.getByRole('button', { name: /Start my own/ }).first().click(); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await q.getByRole('button', { name: 'Create it' }).click(); await q.waitForSelector('.nav');
  await q.evaluate(async () => { const { db, today } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), a = add('acct', { name: 'Side bank', kind: 'checking', live: true }); await db.save([a], 'x'); await new Promise(r => setTimeout(r, 5)); await db.save(Array.from({ length: 60 }, (_, i) => add('txn', { date: today(), desc: (i < 8 ? 'Transfer ' : 'Shop ') + i, raw: 'x', amt: -100 - i, acct: a.id, cat: i % 2 ? 'c-groceries' : 'c-clothing', seq: i })), 'y'); }); const was = await cats();
  await go(q, 'activity'); await q.locator('main').getByRole('button', { name: 'Select', exact: true }).click(); await q.getByRole('button', { name: 'Select all 60' }).click(); const bar = q.locator('.bulk');
  for (const [w, y] of [[1200, 0], [1200, 900], [375, 900]]) { await q.setViewportSize({ width: w, height: 700 }); await q.evaluate(n => scrollTo(0, n), y); await q.waitForTimeout(150); const b = await bar.boundingBox(); ok(b.y >= 50 && b.y + b.height <= 640 && b.x >= 0 && b.x + b.width <= w, JSON.stringify([w, y, b])); eq(await bar.evaluate(e => { const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.x + 5, r.y + r.height / 2); return e.contains(t); }), true); if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}/bulk${w}-${y}.png` }); }
  await q.setViewportSize({ width: 1200, height: 700 }); await bar.locator('select').selectOption({ label: 'Groceries' }); await D.getByText('30 of them already have a different category').waitFor(); await D.getByRole('button', { name: 'Cancel' }).click(); eq(await cats(), was); await bar.locator('select').selectOption({ label: 'Groceries' }); await D.getByRole('button', { name: 'Yes, all 60' }).click(); await q.waitForTimeout(300); eq(await cats(), { 'c-groceries': 60 });
  await q.reload(); await q.getByLabel(/passphrase/i).first().fill(PASS); await q.keyboard.press('Enter'); await q.waitForSelector('.nav'); await go(q, 'history'); await q.getByText('30 transactions set to Groceries').waitFor(); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/history.png' });
  await q.getByRole('button', { name: /^Take back: 30 transactions set to Groceries/ }).click(); await D.getByRole('button', { name: 'Take it back' }).click(); await q.waitForTimeout(300); eq(await cats(), was); await q.context().close();
});
await t('a transaction is split', async () => {
  await go(p, 'activity'); await p.getByRole('button', { name: /PLANTED MERCHANT/ }).first().click(); await p.locator('dialog').getByRole('button', { name: /Split/ }).click(); await p.waitForTimeout(100);
  const d = p.locator('dialog'); const s = d.locator('select'), m = d.locator('input.money'); await s.nth(0).selectOption({ label: 'Groceries' }); await m.nth(0).fill('30.00'); await s.nth(1).selectOption({ label: 'Clothing' }); await m.nth(1).fill('11.10'); await d.getByRole('button', { name: /^Save/ }).click(); await p.waitForTimeout(200);
  eq(await p.evaluate(async () => { const { db } = await import('./js/state.js'); return db.h.txns.find(x => /PLANTED/.test(x.desc)).parts.map(x => x.amt); }), [-3000, -1110]);
});
await t('what is stored cannot be read', async () => {
  const raw = await p.evaluate(() => new Promise(r => { const o = indexedDB.open('appaday-234'); o.onsuccess = async () => { const out = []; for (const s of o.result.objectStoreNames) out.push(...await new Promise(g => { const q = o.result.transaction(s).objectStore(s).getAll(); q.onsuccess = () => g(q.result); })); const text = x => (x instanceof ArrayBuffer ? new TextDecoder('latin1').decode(x) : ArrayBuffer.isView(x) ? new TextDecoder('latin1').decode(x) : x && typeof x === 'object' ? Object.values(x).map(text).join(' ') : String(x)); r(out.map(text).join(' ') + JSON.stringify(localStorage) + JSON.stringify(sessionStorage)); }; }));
  ok(raw.length > 500); for (const w of ['PLANTED', 'Family checking', 'Test house', PASS]) ok(!raw.includes(w), w);
});
let backup;
await t('a backup is saved, a wrong passphrase is refused, the right one opens', async () => {
  await go(p, 'backup'); const [d] = await Promise.all([p.waitForEvent('download'), p.locator('main button').filter({ hasText: /backup/i }).first().click()]); backup = fs.readFileSync(await d.path(), 'utf8'); ok(JSON.parse(backup).records.length > 40);
  await p.reload(); await p.waitForSelector('h1'); ok((await main(p)).includes('locked')); await p.getByLabel('Passphrase').fill('wrong wrong wrong'); await tap(p, 'Unlock'); await p.waitForSelector('.error:not([hidden])');
  await p.getByLabel('Passphrase').fill(PASS); await tap(p, 'Unlock'); await p.waitForSelector('.nav'); eq((await state(p)).txns, 4);
});
await t('a second tab is told the first has it', async () => { const q = await p.context().newPage(); await q.goto(URL_); await q.waitForSelector('h1'); ok((await q.locator('main').innerText()).includes('another tab')); await q.close(); });
await t('a backup opens on a new device with the same net worth', async () => {
  const want = await state(p), q = await open(); await upload(q, () => tap(q, /Restore a backup/), 'b.json', backup); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Restore'); await q.waitForSelector('.nav'); eq(await state(q), want); await q.context().close();
});
await t('a new plan version leaves earlier months as they were', async () => {
  const make = async (start, income) => { const d = p.locator('dialog'); await d.getByLabel('Starts on').fill(start); await d.getByLabel(/^Yearly take-home/).fill(income); await d.getByRole('button', { name: 'Continue' }).click(); await d.waitFor({ state: 'detached' }); };
  await go(p, 'plan'); await tap(p, 'Make a plan'); await make('2026-01-01', '60,000'); await tap(p, 'New version'); await make('2027-01-01', '72,000');
  eq(await p.evaluate(async () => { const { db } = await import('./js/state.js'); return db.h.plans.map(x => [x.start, x.income]).sort(); }), [['2026-01-01', 6000000], ['2027-01-01', 7200000]]);
});
await t('the financial statement keeps no Social Security number', async () => {
  await go(p, 'statement'); await p.getByLabel(/Social Security/).first().fill('078-05-1120'); await go(p, 'home'); await go(p, 'statement'); eq(await p.getByLabel(/Social Security/).first().inputValue(), '');
  const all = await p.evaluate(async () => { const { db } = await import('./js/state.js'); return JSON.stringify(db.all) + JSON.stringify(localStorage) + location.href; }); ok(!all.includes('078-05-1120') && !all.includes('078051120'));
});
});

// ---------- moving in ----------
await part('move', async () => {
const day = d => Date.parse(d) / 864e5 + 25569, HEAD = ['Date', 'Check', 'Description', 'Debit', 'Credit', 'Balance', 'Category', 'Account', 'Notes'];
const tx = [['This year'], HEAD, [day('2026-12-20'), '', 'MARKET', 80, '', '', 'Groceries', 'Plains Bank', ''], [day('2026-12-18'), '', 'BIG STORE', 100, '', '', 'SPLIT', 'Big Card', ''], [day('2026-12-18'), '', 'BIG STORE', 60, '', '', 'Groceries', 'Big Card', 'Split allocation'], [day('2026-12-18'), '', 'BIG STORE', 40, '', '', 'Coats', 'Big Card', 'Split allocation'], [day('2026-12-15'), '', 'PAYROLL', '', 2000, '', 'Salary', 'Plains Bank', '']];
const sheets = extra => [{ name: 'Tx', rows: [...tx, ...(extra || [])] }, { name: 'Accounts', rows: [['Balances (12/21/2026)'], ['Account', 'Balance'], ['Plains Checking (.03%)', 2920], ['Rainy Day -4821 (4.00% APY)', 500], ['Big Card CC', 100], ['Total', 3320]] }, { name: 'Plan', rows: [['Budget Plan'], ['Effective Date', '', '', day('2026-01-01')], ['Annual Income', '', '', 36500], ['Subcategory', 'Rollup Category', 'Type', 'Version 1'], ['Rent', 'Housing', 'Committed', 900], ['Groceries', 'Food', 'Discretionary', 0.1], ['Coats', 'Wear', 'Discretionary', 0.02]] }, { name: 'Private', rows: [['Social Security', '078-05-1120']] }];
const book = async extra => Buffer.from(await writeWorkbook(sheets(extra)).arrayBuffer());
const m = await open({ width: 1280 });
await t('a spreadsheet moves in without a map', async () => {
  await tap(m, /Start my own/); await m.getByLabel('Choose a passphrase').fill(PASS); await m.getByLabel('Type it again').fill(PASS); await tap(m, 'Create it'); await m.waitForSelector('.nav');
  await go(m, 'movein'); const b = await book(); await upload(m, () => tap(m, 'Choose a file'), 'budget.xlsx', b); await m.waitForSelector('text=budget.xlsx'); await tap(m, 'Next'); await m.waitForSelector('text=What each tab holds');
  eq(await m.locator('main li select[aria-label^="What Tx"]').inputValue(), 'txn'); eq(await m.getByLabel('What Private holds').inputValue(), ''); for (const width of [375, 1280]) { await m.setViewportSize({ width, height: 800 }); eq(await m.evaluate(() => [...document.querySelectorAll('.row .l')].filter(e => e.getBoundingClientRect().width < 110).length + Math.max(0, document.documentElement.scrollWidth - innerWidth)), 0); } await tap(m, 'Next'); await m.waitForSelector('text=What each account is');
  await m.getByLabel('What Plains Checking is').selectOption({ label: 'Plains Bank' }, { timeout: 800 }).catch(() => m.getByLabel('What Plains Bank is').selectOption({ label: 'Plains Checking' })); await m.waitForTimeout(80);
  await m.getByLabel('What Big Card CC is').selectOption({ label: 'Big Card' }); await m.waitForTimeout(80); await tap(m, 'Next'); await m.waitForSelector('text=What will be added'); ok((await main(m)).includes('3 transactions')); await tap(m, 'Move it in'); await m.waitForTimeout(400);
  const s = await state(m); eq([s.txns, s.net], [3, 292000 + 50000 - 10000]); ok(!s.accts.some(a => /\d/.test(a)));
  ok(!await m.evaluate(async () => { const { db } = await import('./js/state.js'); return JSON.stringify(db.all).includes('078-05'); }));
});
await t('an account typed by hand is spotted, joined, and not doubled', async () => {
  const q = await open({ width: 375 }); await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  await q.evaluate(async () => { const { db } = await import('./js/state.js'), { add } = await import('./js/data/db.js'); await db.save([add('acct', { name: 'Rainy Savings (Plains)', kind: 'savings' }), add('acct', { name: 'big card', kind: 'card', owed: true, live: true })], 'x'); });
  await go(q, 'movein'); const b = await book(); await upload(q, () => tap(q, 'Choose a file'), 'budget.xlsx', b); await q.waitForSelector('text=budget.xlsx'); await tap(q, 'Next'); await q.waitForSelector('text=What each tab holds'); await tap(q, 'Next'); await q.waitForSelector('text=What each account is');
  await q.waitForSelector('text=Looks like Rainy Savings (Plains), already here'); eq(await q.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await tap(q, 'Next'); await q.waitForSelector('text=What will be added'); ok((await main(q)).includes('It looks like Rainy Savings (Plains)')); await tap(q, 'Back'); await q.getByRole('button', { name: /^Rainy Day is the same account/ }).click(); await q.waitForSelector('text=goes into Rainy Savings (Plains), already here');
  await q.getByLabel('What Big Card CC is').selectOption({ label: 'big card' }).catch(() => {}); await q.waitForTimeout(80); await tap(q, 'Next'); await q.waitForSelector('text=What will be added'); ok(!(await main(q)).includes('It looks like')); await tap(q, 'Move it in'); await q.waitForTimeout(400);
  const names = (await state(q)).accts.slice().sort(); eq(names.filter(x => /rainy|big card/i.test(x)), ['Rainy Savings (Plains)', 'big card']); eq(await q.evaluate(async () => { const { db } = await import('./js/state.js'); const a = db.h.accts.find(x => /^Rainy/.test(x.name)); return db.h.bals.filter(x => x.acct === a.id).map(x => x.cents); }), [50000]); await q.context().close();
});
await t('a fresh copy is compared and caught up', async () => {
  await go(m, 'compare'); const b = await book([[day('2026-12-21'), '', 'LATE ONE', 7, '', '', 'Groceries', 'Plains Bank', '']]); await upload(m, () => tap(m, 'Choose a file'), 'later.xlsx', b); await m.waitForSelector('text=Only in the spreadsheet (1)');
  await tap(m, 'Catch up from the spreadsheet'); await m.locator('dialog').getByRole('button', { name: 'Add 1' }).click(); await m.waitForTimeout(300); eq((await state(m)).txns, 4); ok(!(await main(m)).includes('Only in the spreadsheet'));
});
});

// ---------- every way to a first household ----------
await part('daily', async () => {
const sent = []; let reply = null; const claude = (u, r) => { if (u.hostname !== 'api.anthropic.com') return null; sent.push(JSON.parse(r.postData())); return { status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(reply(sent.length)) }] }) }; };
const q = await open({ width: 1280, stub: { ...STUB, 'keys.js': 'window.AppKeys={has:()=>true,get:async()=>"test-key",mountSettings(){}};' }, cloud: claude }), D = q.locator('dialog.daily'), said = x => q.waitForFunction(w => (document.querySelector('dialog.daily') || {}).innerText?.replace(/\s+/g, ' ').includes(w), x).catch(async () => { throw new Error(`no "${x}" in ${await q.locator('body').innerText()}`); });
const unlock = async () => { await q.reload(); await q.getByLabel('Passphrase').fill(PASS); await tap(q, 'Unlock'); await q.waitForSelector('.nav'); }, pick = async file => { const [c] = await Promise.all([q.waitForEvent('filechooser'), D.getByRole('button', { name: 'Choose files', exact: true }).click()]); await c.setFiles(file); };
const drop = (name, body) => q.evaluate(([n, b]) => { const d = new DataTransfer(); d.items.add(new File([b], n, { type: 'text/csv' })); document.querySelector('.dropbox').dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, [name, body]), jar = D.getByLabel('Coin jar, balance');
let at;
const bank = (from, to) => 'Date,Description,Amount\n' + at.slice(from, to).map(([d, n]) => `${d},SHOP ${n},-${n}.25`).join('\n'), figures = () => q.evaluate(async () => { const { db, bal, today } = await import('./js/state.js'); return [db.h.txns.length, bal().on('side', today()), bal().on('jar', today()), db.h.set.dailyDone === today()]; });
await t('the daily update opens after unlocking, and finds the account of a dropped file', async () => {
  await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  at = await q.evaluate(async () => {
    const { db, today } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), { addDays } = await import('./js/core/dates.js'), days = Array.from({ length: 12 }, (_, i) => [addDays(today(), i - 12), i + 10]), acct = (id, o) => ({ id, set: { t: 'acct', del: false, order: 0, ...o } });
    await db.save([acct('side', { name: 'Side bank', kind: 'checking', live: true }), acct('card', { name: 'Big card', kind: 'card', live: true, owed: true }), acct('jar', { name: 'Coin jar', kind: 'cash' }), acct('home', { name: 'The house', kind: 'property', quiet: true }), add('bal', { acct: 'side', date: addDays(today(), -20), cents: 100000 }), add('bal', { acct: 'jar', date: addDays(today(), -20), cents: 2500 }),
      ...days.slice(0, 8).map(([d, n], i) => add('txn', { acct: 'side', date: d, desc: 'SHOP ' + n, amt: -(n * 100 + 25), cat: '', seq: i, batch: addDays(today(), -4) + 'T18:00:00.000Z' }))], 'x'); return days;
  });
  ok(!await D.count()); await unlock(); await said('Side bank'); await said('Big card'); await said('Coin jar'); ok(!(await D.innerText()).includes('The house'));
  await drop('side.csv', bank(4, 12)); await said('4 new'); eq(await D.getByLabel('Account for side.csv').inputValue(), 'side'); eq((await figures())[0], 8, 'nothing is saved yet');
});
await t('a file nobody can place is asked about, and typed figures wait through a closer look', async () => {
  await jar.fill('31'); await said('Up $6 '); if (process.env.SHOTS) await D.screenshot({ path: process.env.SHOTS + '/daily.png' });
  await pick({ name: 'other.csv', mimeType: 'text/csv', buffer: Buffer.from('When,What,Money out,Money in\n12/01/2025,OLD SHOP,5.00,\n12/02/2025,OLD SHOP TWO,6.00,') }); await D.getByLabel('Account for other.csv').waitFor();
  await tap(q, 'Done for today'); await said('other.csv still needs an answer'); await D.getByLabel('Account for other.csv').selectOption({ label: 'Big card' }); await said('This stops at Dec 2, 2025');
  await D.getByRole('button', { name: 'Look closer at side.csv' }).click(); await q.waitForSelector('text=Reading side.csv'); await tap(q, "Back to today's update"); await D.waitFor(); eq(await jar.inputValue(), '31'); await said('4 new');
  await D.getByRole('button', { name: 'Leave out other.csv' }).click(); await q.waitForTimeout(100); ok(!(await D.innerText()).includes('other.csv'));
});
await t('Not now keeps what is there, a bad figure is refused, and a scanned PDF goes to the import page and back', async () => {
  await tap(q, 'Not now'); await D.waitFor({ state: 'detached' }); await go(q, 'home'); await tap(q, 'Open the daily update'); await said('4 new'); await jar.fill('abc'); await tap(q, 'Done for today'); await said('Coin jar should be an amount'); await jar.fill('31');
  await pick({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('x') }); await said('That picture could not be opened'); await pick({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdf([]) }); await said('needs the import page'); await tap(q, 'Open it there'); await q.waitForSelector('text=This PDF is a scan'); await go(q, 'home'); await said('4 new');
});
await t('screenshots are read right in the list: rows to an account, a balance to its box', async () => {
  const png = await q.screenshot(), pic = name => ({ name, mimeType: 'image/png', buffer: png }), none = { bank: '', name: '', ending: '', type: 'other' }, base = { rows: [], card: false, opening: '', closing: '', closed: '', accounts: [] }, day = d => `${d.slice(5, 7)}/${d.slice(8)}/${d.slice(0, 4)}`;
  reply = n => (n === 1 ? { ...base, who: { bank: 'Prairie', name: 'Gold card', ending: '1111', type: 'card' }, card: true, rows: [{ picture: 1, date: day(at[11][0]), name: 'PIC SHOP', detail: '', amount: '6.50', way: 'out', status: 'posted', clear: true }] }
    : { ...base, who: none, accounts: [['Coin jar', '32.00'], ['The house', '900.00'], ['Odd fund', '5.00']].map(([name, amount]) => ({ picture: 1, bank: '', name, ending: '', type: 'cash', figures: [{ label: 'Current balance', amount, minus: false }], asof: '', newest: '', clear: true })) });
  await pick([pic('one.png'), pic('two.png')]); await said('sends these 2 pictures to Anthropic'); eq(sent.length, 0); await tap(q, 'Done for today'); await said('one.png has not been read yet'); if (process.env.SHOTS) await D.screenshot({ path: process.env.SHOTS + '/daily-pics.png' });
  await tap(q, 'Send and read'); await said('Odd fund: $5.00'); eq(sent.length, 2); eq(await jar.inputValue(), '32.00'); await said('Read from two.png, "Current balance"'); eq(await D.getByLabel('The house, balance').inputValue(), '900.00', 'one that is never asked for still shows');
  await tap(q, 'Done for today'); await said('one.png still needs an answer'); await D.getByLabel('Account for one.png').selectOption({ label: 'Big card' }); await said('1 new'); await D.getByRole('button', { name: 'Leave out Odd fund' }).click(); await D.getByLabel('The house, balance').fill(''); await jar.fill('31');
  if (process.env.SHOTS) await D.screenshot({ path: process.env.SHOTS + '/daily-read.png' });
});
await t('a screenshot with older transactions in it finds its own account', async () => {
  const day = d => `${d.slice(5, 7)}/${d.slice(8)}/${d.slice(0, 4)}`, R = (i, name) => ({ picture: 1, date: day(at[i][0]), name, detail: '', amount: at[i][1] + '.25', way: 'out', status: 'posted', clear: true });
  reply = () => ({ who: { bank: 'Prairie', name: 'Gold card', ending: '', type: 'card' }, card: false, opening: '', closing: '', closed: '', accounts: [], rows: [R(3, 'Shop'), R(2, 'Shop'), R(1, 'Shop')] });
  await pick({ name: 'old.png', mimeType: 'image/png', buffer: await q.screenshot() }); await tap(q, 'Send and read'); await said('Matched to Side bank by 3 transactions already there'); eq(await D.getByLabel('Account for old.png').inputValue(), 'side'); await D.getByRole('button', { name: 'Leave out old.png' }).click();
});
await t('Done saves everything once, skips the rest, and does not come back until tomorrow', async () => {
  await tap(q, 'Done for today'); await q.waitForSelector('text=5 transactions added, 1 balance saved'); eq(await q.evaluate(async () => { const { db } = await import('./js/state.js'); return [db.h.acct.card.aka, JSON.stringify(db.all).includes('1111')]; }), [['prairie gold card'], false]); eq(await figures(), [13, 100000 - at.reduce((n, d) => n + d[1] * 100 + 25, 0), 3100, true]);
  await q.waitForTimeout(300); await unlock(); await q.waitForTimeout(400); eq(await D.count(), 0); ok(!(await main(q)).includes('is not finished'));
  await go(q, 'daily'); await said('Done today'); await tap(q, 'Not now'); eq(await q.evaluate(() => location.hash), '#/home');
  await q.evaluate(async () => { const { db, today } = await import('./js/state.js'), { addDays } = await import('./js/core/dates.js'); await db.save([{ id: 'set', set: { dailyDone: addDays(today(), -1) } }, ...db.h.bals.filter(b => b.date === today()).map(b => ({ id: b.id, set: { date: addDays(today(), -1) } }))]); }); await unlock(); await said('Side bank');
});
await t('accounts are arranged, hidden, and asked for less often', async () => {
  const names = () => D.locator('section li label, section li .l').evaluateAll(l => [...new Set(l.map(x => (['Side bank', 'Big card', 'Coin jar', 'The house'].find(n => x.innerText.startsWith(n)))).filter(Boolean))]);
  eq(await names(), ['Side bank', 'Big card', 'Coin jar'].sort((x, y) => (x === 'Coin jar') - (y === 'Coin jar') || x.localeCompare(y))); await tap(q, 'Arrange or hide'); await D.getByLabel('How often to ask for The house').waitFor();
  await tap(q, 'Move Coin jar up'); await tap(q, 'Move Coin jar up'); await D.getByLabel('How often to ask for Big card').selectOption('never'); await D.getByLabel('How often to ask for The house').selectOption('month'); await D.locator('[data-id=home]').dragTo(D.locator('[data-id=jar]'), { sourcePosition: { x: 40, y: 25 } }); if (process.env.SHOTS) await D.screenshot({ path: process.env.SHOTS + '/daily-arrange.png' });
  await tap(q, 'Save the list'); await said('1 account not up today'); eq(await names(), ['The house', 'Coin jar', 'Side bank']); await said('1 account not up today'); await tap(q, 'Skip The house this time'); await said('Skipped until'); await tap(q, 'Done for today'); await q.waitForTimeout(300);
  await go(q, 'daily'); await said('Side bank'); eq(await names(), ['Coin jar', 'Side bank']); await tap(q, 'Arrange or hide'); await q.setViewportSize({ width: 375, height: 740 }); eq(await D.evaluate(d => d.scrollWidth - d.clientWidth), 0); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/daily-arrange-phone.png' }); await tap(q, 'Cancel');
});
await t('it fits a phone, and can be turned off', async () => {
  await q.setViewportSize({ width: 375, height: 740 }); await drop('side.csv', bank(4, 12)); await said('side.csv: 0 new, 8 already here'); eq(await D.evaluate(d => d.scrollWidth - d.clientWidth), 0); eq(await D.locator('button').evaluateAll(l => l.filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.textContent)), []);
  if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/daily-phone.png' }); await q.keyboard.press('Escape'); await q.waitForTimeout(100); await go(q, 'settings'); await q.getByLabel('Open the daily update once a day').uncheck(); await q.waitForTimeout(200); await unlock(); await q.waitForTimeout(400); eq(await D.count(), 0); await q.context().close();
});
await t('over a holiday weekend, accounts that could not have changed are left alone', async () => {
  const c = await open({ width: 375 }), B = c.locator('dialog.daily'), on = async day => { await c.clock.setFixedTime(new Date(day + 'T17:00:00Z')); await c.reload(); await c.getByLabel('Passphrase').fill(PASS); await tap(c, 'Unlock'); await c.waitForSelector('.nav'); await c.waitForTimeout(300); return await B.count() ? (await B.innerText()).replace(/\s+/g, ' ') : ''; };
  await c.clock.setFixedTime(new Date('2027-07-02T17:00:00Z')); await tap(c, /Start my own/); await c.getByLabel('Choose a passphrase').fill(PASS); await c.getByLabel('Type it again').fill(PASS); await tap(c, 'Create it'); await c.waitForSelector('.nav');
  await c.evaluate(async () => { const { db } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), acct = (id, o) => ({ id, set: { t: 'acct', del: false, order: 0, ...o } }); await db.save([acct('fund', { name: 'Broad fund', kind: 'investment' }), acct('nest', { name: 'Nest egg', kind: 'savings' }), acct('jar', { name: 'Coin jar', kind: 'cash' }), ...['fund', 'nest', 'jar'].map(id => add('bal', { acct: id, date: '2027-07-02', cents: 5000 }))], 'x'); });
  let s = await on('2027-07-03'); ok(s.includes('Broad fund') && s.includes('Nest egg')); await B.getByLabel('Broad fund, balance').fill('60'); await tap(c, 'Done for today'); await c.waitForTimeout(300);
  s = await on('2027-07-05'); ok(!s.includes('Broad fund') && s.includes('Nest egg') && s.includes('Coin jar') && s.includes('1 account up to date. Banks or markets have been closed'), s); eq(await c.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); if (process.env.SHOTS) await c.screenshot({ path: process.env.SHOTS + '/rest.png' });
  await tap(c, 'Done for today'); s = await on('2027-07-06'); ok(!s.includes('Broad fund') && s.includes('Nest egg')); s = await on('2027-07-07'); ok(s.includes('Broad fund')); await c.context().close();
});
});
await part('start', async () => {
const create = async q => { await q.waitForSelector('text=Start your household'); await q.getByLabel('Household name').fill('Test house'); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); };
const own = (q, where) => q.locator(where).getByRole('button', { name: 'Start my own' }).click();
const kept = async q => { await q.waitForSelector('.nav'); eq(await q.locator('header strong').innerText(), 'Test house'); await q.reload(); await q.waitForSelector('text=Storehouse is locked'); await q.getByLabel('Passphrase').fill(PASS); await tap(q, 'Unlock'); await q.waitForSelector('.nav'); eq(await q.locator('header strong').innerText(), 'Test house'); };
const boxes = q => q.evaluate(() => new Promise(r => { const o = indexedDB.open('appaday-234'); o.onsuccess = async () => { let n = 0; for (const s of o.result.objectStoreNames) n += await new Promise(g => { const c = o.result.transaction(s).objectStore(s).count(); c.onsuccess = () => g(c.result); }); o.result.close(); r(n); }; }));
for (const url of ['?sample=1', '?sample=1#/import']) await t(`from the banner of ${url}, a household is created and kept`, async () => { const q = await open({ url }); await q.waitForSelector('.nav'); await own(q, '.note'); await create(q); await kept(q); ok(!q.url().includes('sample')); await q.context().close(); });
await t('from the end of the tour on a sample link, a household is created and kept', async () => {
  const q = await open({ url: '?sample=1#/tour' }); await q.waitForSelector('.tour'); for (let i = 1; i < 15; i++) { await q.locator('.tour').getByRole('button', { name: 'Next' }).click(); await q.waitForTimeout(40); }
  await own(q, '.tour'); await create(q); await kept(q); await q.context().close();
});
await t('from the sample opened on the first screen, a household is created and kept', async () => { const q = await open(); await tap(q, /Look around the sample/); await q.waitForSelector('.nav'); await own(q, '.note'); await create(q); await kept(q); await q.context().close(); });
await t('a failed save says so, leaves nothing behind, and the next try works', async () => {
  const q = await open(); await tap(q, /Start my own/);
  await q.evaluate(() => { const real = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (s, mode) { if (mode === 'readwrite') { IDBDatabase.prototype.transaction = real; throw new Error('No room'); } return real.apply(this, arguments); }; });
  await create(q); await q.waitForSelector('.error:not([hidden])'); ok((await main(q)).includes('No room')); eq(await boxes(q), 0); eq(await q.evaluate(async () => { const { db } = await import('./js/state.js'); return [db.mode, db.all.length]; }), ['none', 0]);
  await tap(q, 'Create it'); await kept(q); await q.context().close();
});
await t('a household already on the device is never written over from a sample link', async () => {
  const q = await open(); await tap(q, /Start my own/); await create(q); await q.waitForSelector('.nav'); const c = q.context(), n = await boxes(q);
  const s = await c.newPage(); await s.goto(URL_ + '?sample=1'); await s.waitForSelector('.nav'); await own(s, '.note'); await s.waitForSelector('text=open in another tab');
  await s.evaluate(() => { location.hash = '#/join'; }); await s.waitForTimeout(100); ok((await s.locator('main').innerText()).includes('another tab')); await s.close();
  await q.goto(URL_ + '?sample=1'); await q.waitForSelector('.nav'); await own(q, '.note'); await q.waitForSelector('text=Storehouse is locked'); eq(await boxes(q), n);
  eq(await q.evaluate(async p => { const { db } = await import('./js/state.js'); return db.create(p, []).then(() => 'written', e => e.message); }, PASS), 'This device already has a household. Reload the page to open it.'); eq(await boxes(q), n);
  await q.getByLabel('Passphrase').fill(PASS); await tap(q, 'Unlock'); await q.waitForSelector('.nav'); eq(await q.locator('header strong').innerText(), 'Test house'); await c.close();
});
});

// ---------- the tour and every screen on the sample ----------
await part('sample', async () => {
const SCREENS = 'home charts activity budget plan accounts balances more review copies history rules flags bills subs goals debt rates reports recap payroll notes statement settings people categories sharing email backup setup import movein compare'.split(' ');
const sweep = async (width, scheme) => {
  const q = await open({ width, scheme, url: '?sample=1' });
  for (const r of SCREENS) {
    await go(q, r);
    const bad = await q.evaluate(() => { const list = [...document.querySelectorAll('button,a,select,input,summary')].filter(e => { const b = e.getBoundingClientRect(); return b.width && !e.classList.contains('sr') && e.type !== 'checkbox' && b.height < 43.5 && !e.closest('p'); }); const thin = [...document.querySelectorAll('.row .l')].filter(e => e.innerText.length > 6 && e.getBoundingClientRect().width < 110 && e.getBoundingClientRect().width > 0).map(e => e.innerText.slice(0, 30)); return { thin, over: document.documentElement.scrollWidth - innerWidth, small: list.slice(0, 3).map(e => e.outerHTML.slice(0, 80)), text: document.querySelector('main').innerText.length, h1: document.querySelectorAll('main h1').length }; });
    eq({ r, over: bad.over, small: bad.small, h1: bad.h1 }, { r, over: 0, small: [], h1: 1 }); ok(bad.text > 60, r + ' is nearly empty'); eq(bad.thin, []);
  }
  await q.context().close();
};
await t('every screen fits, has a heading and full-size targets, at two widths in light and dark', () => Promise.all([sweep(375, 'light'), sweep(375, 'dark'), sweep(1280, 'light'), sweep(1280, 'dark')]));
await t('every "?" opens its words by tap or keyboard, stays inside the page, and closes again', async () => {
  const all = async (q, where) => { const n = await q.locator(where + ' .q').count(); for (let i = 0; i < n; i++) { const b = q.locator(where + ' .q').nth(i); if (!await b.isVisible()) continue; await b.focus(); await q.keyboard.press(i % 2 ? 'Enter' : 'Space'); eq(await b.getAttribute('aria-expanded'), 'true'); ok((await q.locator('#' + await b.getAttribute('aria-controls')).innerText()).length > 30, where + i + ' ' + await b.innerText()); const z = await b.boundingBox(); ok(z.width >= 44 && z.height >= 44); } eq(await q.evaluate(w => { const e = document.querySelector(w); return [Math.max(0, document.documentElement.scrollWidth - innerWidth), Math.max(0, e.scrollWidth - e.clientWidth)]; }, where), [0, 0], where); return n; };
  await Promise.all([375, 1280].map(async width => {
    const q = await open({ width, url: '?sample=1' }); let n = 0;
    for (const r of ['accounts', 'balances', 'budget', 'plan', 'bills', 'debt', 'rules', 'reports', 'settings']) { await go(q, r); const k = await all(q, 'main'); ok(k > 0, r); n += k; }
    for (const [r, name] of [['accounts', 'Add an account'], ['bills', 'Add'], ['goals', 'Add a goal'], ['rules', 'Add a rule'], ['flags', 'Add'], ['categories', 'Add a category'], ['people', 'Add a person'], ['payroll', 'Add a paycheck'], ['notes', 'Add a note'], ['activity', 'Add']]) { await go(q, r); await q.locator('main').getByRole('button', { name, exact: true }).first().click(); await q.waitForSelector('dialog'); const k = await all(q, 'dialog'); ok(k > 0, r); n += k; await q.keyboard.press('Escape'); await q.waitForSelector('dialog', { state: 'detached' }); }
    ok(n > 45, String(n)); await q.context().close();
  }));
  const q = await open({ width: 375, url: '?sample=1#/accounts' }); await q.waitForSelector('.nav'); await q.getByRole('button', { name: 'Add an account' }).click(); const tick = q.getByLabel('Count it toward net worth'), b = q.getByRole('button', { name: 'About Count it toward net worth' });
  await q.getByLabel('Name', { exact: true }).fill('Half typed'); await b.click(); ok(await tick.isChecked()); ok((await q.locator('dialog').innerText()).includes('everything you own minus everything you owe')); await b.click(); ok(!(await q.locator('dialog').innerText()).includes('everything you own minus everything you owe')); eq(await q.getByLabel('Name', { exact: true }).inputValue(), 'Half typed');
  await q.getByLabel('Type', { exact: true }).selectOption('loan'); ok(await q.getByRole('button', { name: 'About Interest rate' }).isVisible()); await q.context().close();
});
await t('the tour runs to the end with no account, and leaves nothing behind', async () => {
  const q = await open(); await tap(q, /Take the tour/); await q.waitForSelector('.tour');
  for (let i = 1; i < 15; i++) { ok((await q.locator('.tour').innerText()).includes(`${i} of 15`)); await q.locator('.tour').getByRole('button', { name: 'Next' }).click(); await q.waitForTimeout(80); }
  await q.locator('.tour').getByRole('button', { name: 'Start my own' }).click(); await q.waitForTimeout(100); ok((await main(q)).includes('Start your household')); eq(await q.evaluate(() => new Promise(r => { const o = indexedDB.open('appaday-234'); o.onsuccess = async () => { let n = 0; for (const s of o.result.objectStoreNames) n += await new Promise(g => { const c = o.result.transaction(s).objectStore(s).count(); c.onsuccess = () => g(c.result); }); r(n); }; })), 0); await q.context().close();
});
await t('the keyboard can open, change and close a form', async () => {
  const q = await open({ width: 1280, url: '?sample=1' }); await go(q, 'goals'); await q.getByRole('button', { name: 'Add a goal' }).focus(); await q.keyboard.press('Enter'); await q.waitForSelector('dialog'); await q.keyboard.press('Escape'); await q.waitForTimeout(80); eq(await q.locator('dialog').count(), 0); await q.context().close();
});
});

await part('sample', async () => {
await t('subscriptions: findings, marking one cancelled, moving one, and the charts read by keyboard', async () => {
  const q = await open({ width: 1366, url: '?sample=1' }); await go(q, 'subs'); let s = await main(q); for (const w of ['4 worth checking', 'You marked this cancelled', '2 separate charges', 'Went from $15.99 to $18.99', 'One of 3 video services']) ok(s.includes(w), w);
  await q.locator('main button.row').filter({ hasText: 'Photo Cloud' }).click(); await q.locator('dialog').getByRole('button', { name: 'Cancel it' }).click(); ok((await q.getByRole('link', { name: 'Search for steps' }).getAttribute('href')).endsWith('photo%20cloud%20storage%20subscription')); await q.locator('dialog').getByRole('button', { name: 'I cancelled it' }).click(); await q.waitForTimeout(150); ok(/cancelled, watching/.test(await main(q)));
  await q.locator('main li').filter({ hasText: '2 separate charges' }).getByRole('button', { name: 'fine' }).click(); await q.waitForTimeout(150); ok((await main(q)).includes('3 worth checking'));
  await q.locator('main button.row').filter({ hasText: 'Home Team' }).click(); await q.locator('dialog').getByRole('button', { name: 'Not a subscription' }).click(); await q.waitForTimeout(150); ok((await main(q)).includes('2 worth checking'));
  await go(q, 'charts'); eq(await q.locator('main .chart svg').count(), 5); for (const c of await q.locator('main .chart').all()) { await c.locator('svg').focus(); await q.keyboard.press('ArrowLeft'); ok(/\$/.test(await c.locator('.tip').innerText())); } await q.context().close();
});
await t('interest rates: added on an account, compared, and left empty when unknown', async () => {
  const q = await open({ width: 1366, url: '?sample=1' }), d = q.locator('dialog'); await go(q, 'rates'); let s = await main(q); for (const w of ['Emergency Savings', '4.1%', 'paid off every month', 'How they compare', 'Each $1,000 owed on Store Card costs about $274']) ok(s.includes(w), w);
  if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/rates.png', fullPage: true });
  await q.locator('main button.row').filter({ hasText: 'Vacation Savings' }).click(); const f = d.getByLabel('Interest rate or APY (% a year)', { exact: true }); eq(await f.inputValue(), '0.4'); ok((await d.innerText()).includes('The APY your bank shows')); await d.locator('[name=kind]').selectOption('property'); ok(!await f.isVisible()); await d.locator('[name=kind]').selectOption('card'); ok(await d.getByText('We pay this card off every month', { exact: true }).isVisible()); ok((await d.innerText()).includes('The APR on the statement')); await d.locator('[name=kind]').selectOption('savings');
  await f.fill('4.5%'); await d.getByRole('button', { name: 'Save' }).click(); await d.waitFor({ state: 'detached' }); await q.waitForTimeout(150); ok((await main(q)).includes('4.5%'));
  await q.locator('main button.row').filter({ hasText: 'Vacation Savings' }).click(); await f.fill(''); await d.getByRole('button', { name: 'Save' }).click(); await d.waitFor({ state: 'detached' }); await q.waitForTimeout(150); ok((await main(q)).includes('No rate yet')); await q.context().close();
});
await t('an account heading is picked from a list, or made once and then picked', async () => {
  const q = await open({ width: 375, url: '?sample=1' }), d = q.locator('dialog'), pick = d.getByLabel('Heading to list it under', { exact: true }), fresh = d.getByLabel('New heading', { exact: true }), done = () => d.waitFor({ state: 'detached' }), group = name => q.evaluate(async n => { const { db } = await import('./js/state.js'); return db.h.accts.find(a => a.name === n).group; }, name);
  const make = async (name, choose) => { await tap(q, 'Add an account'); await d.getByLabel('Name', { exact: true }).fill(name); await d.locator('[name=kind]').selectOption('savings'); await choose(); await d.getByRole('button', { name: 'Add account', exact: true }).click(); };
  await go(q, 'accounts'); await make('Sock drawer', async () => { ok(!await fresh.isVisible()); await pick.selectOption({ label: 'Make a new heading' }); ok(await fresh.isVisible()); }); ok((await d.innerText()).includes('Type the new heading')); await fresh.fill('Kids'); await d.getByRole('button', { name: 'Add account', exact: true }).click(); await done(); eq(await group('Sock drawer'), 'Kids');
  await make('Piggy bank', () => pick.selectOption('Kids')); await done(); await make('Jam jar', async () => { await pick.selectOption('+new'); await fresh.fill('kids'); }); await done(); eq([await group('Piggy bank'), await group('Jam jar')], ['Kids', 'Kids']); await q.waitForTimeout(150); eq(await q.locator('main h3').filter({ hasText: /^kids$/i }).count(), 1);
  await make('Plain', async () => {}); await done(); eq(await group('Plain'), ''); await q.locator('main a.row').filter({ hasText: 'Piggy bank' }).click(); await tap(q, 'Edit'); eq(await pick.inputValue(), 'Kids'); await pick.selectOption(''); await d.getByRole('button', { name: 'Save' }).click(); await done(); eq(await group('Piggy bank'), ''); await q.context().close();
});
await t('the logo leads Home, and AppADay is linked from the footer only', async () => {
  const q = await open({ width: 375 }), logo = q.getByRole('link', { name: 'Storehouse home' }), out = () => q.locator('a[href$="/appaday/"]').evaluateAll(l => l.map(a => !!a.closest('.foot'))); await logo.waitFor(); eq(await out(), [true]); await go(q, 'start'); await logo.click(); await q.waitForSelector('text=Know where your household stands');
  const s = await open({ width: 375, url: '?sample=1#/activity' }); await s.waitForSelector('.nav'); eq(await s.locator('a[href$="/appaday/"]').count(), 1); if (process.env.SHOTS) await s.screenshot({ path: process.env.SHOTS + '/logo.png' }); await s.getByRole('link', { name: 'Storehouse home' }).click(); await s.waitForFunction(() => location.hash === '#/home'); ok(s.url().includes('sample=1')); await s.context().close(); await q.context().close();
});
await t('quarter and year reports: pick one, open a group, see it as an email', async () => {
  const q = await open({ width: 1366, url: '?sample=1' }); await go(q, 'reports'); await q.getByRole('link', { name: 'Quarter report' }).click(); await q.waitForSelector('text=Month by month'); const pick = q.getByLabel('Quarter or year', { exact: true }), keys = await pick.locator('option').evaluateAll(l => l.map(o => o.value)), done = keys.filter(k => k.includes('Q'))[1];
  await pick.selectOption(done); await q.waitForFunction(k => location.hash.endsWith(k), done); await q.waitForTimeout(100); let s = await main(q); for (const w of ['Came in', 'Compared with before', 'What changed most', 'Largest one-time purchases', 'Spending against the plan']) ok(s.includes(w), w);
  for (const [w, k] of [[1366, done], [375, keys[0]]]) { await q.setViewportSize({ width: w, height: 860 }); await q.evaluate(k => { location.hash = '#/recap?p=' + k; }, k); await q.waitForTimeout(900); if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}/recap${w}.png`, fullPage: true }); }
  await q.locator('main details').last().locator('summary').click(); await tap(q, 'See it as an email'); const f = q.frameLocator('dialog iframe'); ok((await f.locator('body').innerText()).includes('Largest one-time purchases')); if (process.env.SHOTS) { const html = await q.locator('dialog iframe').getAttribute('srcdoc'); (await import('node:fs')).writeFileSync(process.env.SHOTS + '/recap.html', html); } await q.context().close();
});
await t('at a laptop: drop a file, sort by typing, jump with keys, one line for each transaction', async () => {
  const q = await open({ width: 1366, url: '?sample=1' }), drop = (name, body) => q.evaluate(([n, b]) => { const d = new DataTransfer(); d.items.add(new File([b], n)); document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, [name, body]);
  for (const name of ['Import a file', 'Enter balances', 'Bills ahead', 'Reports']) { await q.locator('.nav').getByRole('link', { name }).click(); await q.waitForTimeout(80); eq(await q.locator('.nav [aria-current=page]').innerText(), name); }
  await drop('year.xlsx', 'x'); await q.waitForFunction(() => /not an Excel workbook/.test(document.body.innerText)); await drop('bank.csv', CSV); await q.waitForSelector('text=Reading bank.csv');
  await go(q, 'activity'); const before = await state(q), tall = await q.locator('.txn').first().evaluate(e => e.getBoundingClientRect().height); ok(tall < 56, 'row ' + tall);
  const cats = () => q.evaluate(async () => { const { db } = await import('./js/state.js'); return db.h.txns.slice(-1)[0].cat; }), first = q.locator('.txn select').first(), was = await cats();
  await first.focus(); await first.evaluate(e => { e.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true })); e.selectedIndex = 3; e.dispatchEvent(new Event('change', { bubbles: true })); }); await q.waitForTimeout(150); eq(await cats(), was); // on the way, not chosen yet
  const want = await first.evaluate(e => { e.selectedIndex = 5; e.dispatchEvent(new Event('change', { bubbles: true })); return e.value; }); await q.keyboard.press('Tab'); await q.waitForTimeout(200); eq(await cats(), want);
  await q.locator('h1').click(); await q.keyboard.press('/'); await q.waitForTimeout(150); await q.keyboard.type('n'); eq(await q.locator('main input[type=search]').inputValue(), 'n'); eq(await q.locator('dialog').count(), 0);
  await go(q, 'home'); await q.keyboard.press('n'); await q.waitForSelector('dialog'); ok((await q.locator('dialog').innerText()).includes('Add a transaction')); eq((await state(q)).txns, before.txns); await q.context().close();
});
await t('cards are hidden, moved, dragged and put back, for this size of screen only', async () => {
  const q = await open({ width: 1366, url: '?sample=1' }), titles = side => q.locator(`main .cols > div:nth-child(${side}) > .panel > h2`).allInnerTexts(), at = (zone, i) => q.locator('main .zone').nth(i).locator('.tile').filter({ hasText: zone });
  await q.getByRole('button', { name: 'Choose which cards show' }).click(); await q.waitForTimeout(80); eq(await q.locator('h1').innerText(), 'Arrange Home'); eq(await q.locator('.zone').count(), 5);
  await q.getByRole('button', { name: 'Hide Groups over plan' }).click(); await q.getByLabel('Where Savings goals goes').selectOption('left'); await q.getByRole('button', { name: 'Move Savings goals up' }).click(); await q.getByRole('button', { name: 'Show Money in and out' }).click();
  await at('Coming up', 2).dragTo(at('Transactions to sort', 1), { sourcePosition: { x: 12, y: 22 }, targetPosition: { x: 40, y: 20 } }); await q.waitForTimeout(100); eq((await q.locator('.zone').nth(1).locator('.tile .l').allInnerTexts()).map(s => s.replace(/^\W+/, ''))[0], 'Coming up');
  await tap(q, 'Done'); await q.waitForTimeout(80); const left = await titles(1); eq(left[0], 'Coming up'); ok(left.includes('Savings goals')); ok(!(await main(q)).includes('over plan\nMonth to date')); ok((await titles(2)).some(x => /kept over/.test(x)));
  await go(q, 'budget'); await go(q, 'home'); eq((await titles(1))[0], 'Coming up'); await q.setViewportSize({ width: 375, height: 812 }); await go(q, 'budget'); await go(q, 'home'); ok(/need a look/.test((await main(q)).slice(0, 700)));
  await q.getByRole('button', { name: 'Choose which cards show' }).click(); await q.waitForTimeout(80); eq(await q.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); eq(await q.locator('main button').evaluateAll(l => l.filter(b => b.getBoundingClientRect().height < 43.5).length), 0);
  for (let i = 0; i < 30; i++) { const b = q.locator('.zone').first().getByRole('button', { name: /^Hide/ }).first(); if (!await b.count()) break; await b.click(); await q.waitForTimeout(20); } await tap(q, 'Done'); await q.waitForTimeout(60); ok((await main(q)).includes('Every card is hidden'));
  await q.getByRole('button', { name: 'Choose which cards show' }).last().click(); await q.waitForTimeout(60); await tap(q, 'Put it back as it was'); await q.waitForTimeout(60); await tap(q, 'Done'); await q.waitForTimeout(60); ok(/Key figures|Net worth/.test(await main(q))); await q.context().close();
});
await t('themes and a color of your own apply at once and are kept, on the lock screen too', async () => {
  const q = await open({ width: 1366, url: '?sample=1' }), v = k => q.evaluate(x => getComputedStyle(document.documentElement).getPropertyValue('--' + x).trim(), k), first = await v('deep'); await go(q, 'settings');
  await tap(q, 'Lake blue'); const blue = await v('deep'); ok(blue !== first); await tap(q, 'Dark'); eq(await q.evaluate(() => document.documentElement.dataset.mode), 'dark'); ok((await v('page')) < '#30');
  await q.getByLabel('Your own color').fill('#ff00aa'); await q.waitForTimeout(80); const own = await v('deep'); ok(own !== blue); await q.goto(URL_); await q.waitForSelector('h1'); eq(await v('deep'), own); eq(await q.evaluate(() => document.documentElement.dataset.mode), 'dark');
  await q.goto(URL_ + '?sample=1#/settings'); await q.waitForSelector('#look'); await tap(q, 'Back to the first look'); eq(await v('deep'), first); eq(await q.evaluate(() => document.documentElement.dataset.mode), 'light'); await q.context().close();
});
await t('a link to one page of the sample opens that page', async () => { const q = await open({ url: '?sample=1#/subs' }); await q.waitForSelector('.nav'); eq(await q.locator('h1').innerText(), 'Subscriptions'); await q.context().close(); });
await t('at a glance on a phone: the month, checking and net worth show without scrolling', async () => {
  const q = await open({ width: 375, url: '?sample=1' }); const low = await q.evaluate(() => Math.max(...[...document.querySelectorAll('.lead h1, .fig')].map(e => e.getBoundingClientRect().bottom)) - document.querySelector('.nav').getBoundingClientRect().top); ok(low < 0, 'hidden by ' + low); eq(await q.locator('.task:visible').count(), 0); await q.context().close();
});
});

await part('speed', async () => {
await t('50,000 transactions open and search quickly', async () => {
  const q0 = await open({ url: '?sample=1' }), copy = await q0.evaluate(async () => { const { db } = await import('./js/state.js'), { copyOf } = await import('./js/data/worker.js'); return copyOf(db); }); await q0.context().close();
  const acct = copy.records.find(r => r.t === 'acct').id, big = { ...copy, records: copy.records.concat(Array.from({ length: 50000 }, (_, i) => ({ id: 'b' + i, t: 'txn', del: false, date: new Date(Date.UTC(2010, 0, 1) + (i % 6200) * 864e5).toISOString().slice(0, 10), desc: 'SHOP ' + i % 900, raw: 'SHOP', amt: -(100 + i % 9000), acct, cat: 'c-groceries', seq: i }))) };
  const q = await open(); await upload(q, () => tap(q, /Restore a backup/), 'b.json', JSON.stringify(big)); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Restore'); await q.waitForSelector('.nav', { timeout: 60000 }); await q.waitForTimeout(500); await q.reload(); await q.waitForSelector('h1'); await q.getByLabel('Passphrase').fill(PASS);
  const t0 = Date.now(); await tap(q, 'Unlock'); await q.waitForSelector('.nav', { timeout: 60000 }); const opened = Date.now() - t0; await go(q, 'activity');
  const took = await q.evaluate(async () => { const { search } = await import('./js/ui/activity.js'), a = performance.now(); search((await import('./js/state.js')).db.h, { q: 'shop 512' }); return performance.now() - a; }); console.log(`  50,000 rows: unlocked in ${opened} ms, search ${Math.round(took)} ms`); ok(took < 200, 'search ' + took); ok(opened < 4000, 'open ' + opened); await q.context().close();
});
});
// ---------- sharing, and the email script ----------
// A pretend Firebase project: sign-in, tokens and Firestore, with the same decision the published rules make.
function pretendProject() {
  const docs = new Map(), state = { list: null, open: false, who: '', down: false, writes: 0, n: 0 }, json = (status, body) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  const APP = 'export const initializeApp = c => c, deleteApp = async () => {};', AUTH = () => `export const inMemoryPersistence = 1, browserPopupRedirectResolver = 1, initializeAuth = () => ({}); export class GoogleAuthProvider { setCustomParameters() {} } export const signInWithPopup = async () => { const w = await window.whoSigns(); return { user: { refreshToken: 'r:' + w, email: w, getIdToken: async () => 'id:' + w } }; };`;
  const cloud = (u, q) => {
    if (u.hostname === 'www.gstatic.com') return { status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: /auth/.test(u.pathname) ? AUTH() : APP };
    if (u.hostname === 'securetoken.googleapis.com') { const r = new URLSearchParams(q.postData()).get('refresh_token'); return json(200, { id_token: r.replace('r:', 'id:'), refresh_token: r, expires_in: '3600' }); }
    if (u.hostname !== 'firestore.googleapis.com') return null;
    if (q.method() === 'OPTIONS') return { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } };
    if (state.down) return json(503, { error: { message: 'down' } });
    const email = (q.headers().authorization || '').replace('Bearer id:', ''); if (!state.open && !(state.list || []).includes(email)) return json(403, { error: { message: 'refused' } });
    const b = JSON.parse(q.postData());
    if (b.writes) { for (const w of b.writes) { const d = docs.get(w.update.name) || {}; for (const k of w.updateMask.fieldPaths) if (k in w.update.fields) d[k] = w.update.fields[k]; else delete d[k]; d.at = { timestampValue: new Date(Date.now() + ++state.n / 1e3).toISOString() }; docs.set(w.update.name, d); state.writes++; } return json(200, {}); }
    const s = b.structuredQuery, from = s.where && s.where.fieldFilter.value.timestampValue, key = ([name, d]) => d.at.timestampValue + name; let list = [...docs].filter(([, d]) => !from || d.at.timestampValue > from).sort((x, y) => (key(x) < key(y) ? -1 : 1));
    if (s.startAt) { const [at, name] = s.startAt.values; list = list.filter(x => key(x) > at.timestampValue + name.referenceValue); }
    return json(200, list.slice(0, s.limit || 1000).map(([name, fields]) => ({ document: { name, fields } })));
  };
  return { cloud, state, docs };
}
await part('link', async () => {
const fire = pretendProject(), google = fakeGoogle({ now: new Date().toISOString() }); google.G.setup(); let who = 'pat@example.com';
const cloud = (u, q) => (u.hostname === 'script.google.com' ? { status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(google.post(q.postData())) } : fire.cloud(u, q));
const a = await open({ cloud }), sync = p => p.evaluate(async () => { const s = await import('./js/state.js'); await s.sync.run(); }), said = async (p, text) => { await p.waitForFunction(x => document.querySelector('main').innerText.includes(x), text); };
await a.exposeFunction('whoSigns', () => who); let invite;
const row = (p, name) => p.locator('main li.row').filter({ hasText: name }).getByRole('button');
await t('sharing starts only after a stranger is refused and you are let in', async () => {
  await tap(a, /Start my own/); await a.getByLabel('Choose a passphrase').fill(PASS); await a.getByLabel('Type it again').fill(PASS); await tap(a, 'Create it'); await a.waitForSelector('.nav');
  await go(a, 'sharing'); await a.getByLabel('Firebase settings block').fill('const firebaseConfig = { apiKey: "k", authDomain: "x.firebaseapp.com" };'); await tap(a, 'Use these settings'); await said(a, 'missing the apiKey');
  await a.getByLabel('Firebase settings block').fill('const firebaseConfig = {\n apiKey: "k",\n authDomain: "our-house.firebaseapp.com",\n projectId: "our-house"\n};'); await tap(a, 'Use these settings'); await said(a, 'Connected to our-house');
  await a.getByLabel(/^Approved addresses/).fill('Pat@Example.com\nsam@example.com'); await tap(a, 'Save the list'); await said(a, "'pat@example.com', 'sam@example.com'".replace(/'/g, (await a.locator('main pre').innerText()).includes('"pat@') ? '"' : "'"));
  fire.state.open = true; await row(a, 'Nobody signed in').click(); await said(a, 'could open the database'); fire.state.open = false; fire.state.list = ['pat@example.com', 'sam@example.com'];
  ok(/^https:\/\/console\.firebase\.google\.com\/project\/[^/]+\/firestore\/databases\/-default-\/data$/.test(await a.getByRole('link', { name: 'Open Firestore' }).getAttribute('href'))); await said(a, 'choose its Rules tab');
  await row(a, 'Nobody signed in').click(); await said(a, 'was refused.'); ok(await a.getByRole('button', { name: 'Start sharing' }).isDisabled());
  await row(a, 'not on the list').click(); await said(a, 'choose an account that is not'); who = 'nosy@example.com'; await row(a, 'not on the list').click(); await said(a, 'Refused. nosy@example.com');
  await row(a, 'You').first().click(); await said(a, 'nosy@example.com is not on the approved list'); who = 'pat@example.com'; await row(a, 'You').first().click(); await said(a, 'pat@example.com can open the household');
  eq(fire.docs.size, 0); await tap(a, 'Start sharing'); await said(a, 'Add a phone, a computer or a person'); await sync(a); ok(fire.docs.size > 40, String(fire.docs.size));
  invite = await a.evaluate(async () => (await import('./js/ui/sharing.js')).inviteLink((await import('./js/state.js')).db.secret('share').config));
});
await t('the invite is a QR code and a filled-in email, and neither holds a passphrase', async () => {
  const d = await a.locator('svg.qr path').getAttribute('d'), n = +(await a.locator('svg.qr').getAttribute('viewBox')).split(' ')[2] - 8, { qr } = await import('../js/ui/qr.js'); eq(d.split('M').length - 1, qr(invite).flat().filter(Boolean).length); eq(n, qr(invite).length);
  const mail = new URL(await a.getByRole('link', { name: 'Email invite' }).getAttribute('href')), body = mail.searchParams.get('body'); eq(mail.pathname, 'sam@example.com'); ok(body.split('\r\n').includes(invite)); ok(body.includes('Add to Home Screen')); ok(!body.includes(PASS) && !invite.includes(PASS));
  for (const w of [375, 1366]) { await a.setViewportSize({ width: w, height: 812 }); eq(await a.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); } await a.setViewportSize({ width: 375, height: 812 });
});
await t('on an iPhone the invite explains the Home Screen first, and a pasted link joins', async () => {
  const c = await open({ cloud, url: '#' + invite.split('#')[1], agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' }); ok((await main(c)).includes('Want Storehouse on your Home Screen?')); eq(await c.locator('main button, main .btn').evaluateAll(l => l.filter(x => x.getBoundingClientRect().height < 43.5).length), 0);
  await c.exposeFunction('whoSigns', () => 'sam@example.com'); await go(c, 'join'); ok(!(await main(c)).includes('Home Screen?')); await c.getByLabel('Invite link').fill(invite); await c.getByLabel('Choose a passphrase').fill(PASS); await c.getByLabel('Type it again').fill(PASS); await tap(c, 'Sign in with Google'); await c.waitForSelector('.nav'); await sync(c); eq((await state(c)).cats, (await state(a)).cats); await c.context().close();
});
let b;
await t('someone not on the list cannot join, and someone on it gets the whole household', async () => {
  b = await open({ cloud, url: '#' + invite.split('#')[1] }); let she = 'nosy@example.com'; await b.exposeFunction('whoSigns', () => she); await b.getByLabel('Choose a passphrase').fill(PASS); await b.getByLabel('Type it again').fill(PASS); await tap(b, 'Sign in with Google'); await said(b, 'nosy@example.com is not on the approved list');
  she = 'sam@example.com'; await tap(b, 'Sign in with Google'); await b.waitForSelector('.nav'); await sync(b); eq((await state(b)).cats, (await state(a)).cats);
});
const save = (p, id, set) => p.evaluate(async ([i, s]) => { const { db } = await import('./js/state.js'); await db.save([{ id: i, set: s }]); }, [id, set]), rec = (p, id) => p.evaluate(async i => { const { db } = await import('./js/state.js'); const r = db.get(i); return [r.desc, r.cat, r.note]; }, id);
await t('two people changing one purchase both keep their work, even after being offline', async () => {
  await save(a, 'x1', { t: 'txn', del: false, date: '2026-12-01', desc: 'SHOP', amt: -500, acct: 'none', cat: '', note: '', seq: 1 }); await sync(a); await sync(b); eq(await rec(b, 'x1'), ['SHOP', '', '']);
  fire.state.down = true; await save(a, 'x1', { cat: 'c-groceries' }); await save(b, 'x1', { note: 'for Sunday' }); await sync(a).catch(() => {}); await sync(b).catch(() => {}); fire.state.down = false;
  await sync(a); await sync(b); await sync(a); eq(await rec(a, 'x1'), ['SHOP', 'c-groceries', 'for Sunday']); eq(await rec(b, 'x1'), ['SHOP', 'c-groceries', 'for Sunday']);
});
await t('the email script connects, starts in trial, and its backup can be restored', async () => {
  await go(a, 'email'); await a.getByLabel('The web app link').fill('https://script.google.com/macros/s/abc/exec'); await a.getByLabel(/^The passphrase/).fill('wrong'); await tap(a, 'Connect'); await a.waitForSelector('.toast'); ok(!google.P.LATEST_AT);
  await a.waitForTimeout(100); await a.getByLabel('The web app link').fill('https://script.google.com/macros/s/abc/exec'); await a.getByLabel(/^The passphrase/).fill(google.P.PASSPHRASE); await tap(a, 'Connect'); await said(a, 'Backups in your Drive'); for (let i = 0; i < 40 && google.names().length < 2; i++) await a.waitForTimeout(50); eq(google.names().length, 2);
  ok((await main(a)).includes('Update the script')); await a.context().grantPermissions(['clipboard-read', 'clipboard-write']); await tap(a, 'Copy the script'); await a.waitForFunction(() => document.body.innerText.includes('Script copied')); ok((await a.evaluate(() => navigator.clipboard.readText())).startsWith('// Storehouse worker.')); eq(await a.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); if (process.env.SHOTS) await a.screenshot({ path: process.env.SHOTS + '/script.png', fullPage: true });
  await a.waitForTimeout(100); await tap(a, 'Send me a test now'); await a.waitForFunction(() => /Sent to owner@example.com/.test(document.body.innerText)); eq(google.mails.map(m => m.to), ['owner@example.com']); ok(![...google.files.values()].some(f => f.text.includes(google.P.PASSPHRASE)));
  await tap(a, 'Restore one of these'); await a.waitForSelector('dialog li'); await a.locator('dialog li button').first().click(); await a.locator('dialog').getByRole('button', { name: 'Restore' }).click(); await a.waitForTimeout(400); eq((await state(a)).txns, 1);
});
problems.splice(0, problems.length, ...problems.filter(x => !/status of (403|503)/.test(x))); // the refusals above are the point
});
await part('read', async () => {
const KEYS = { ...STUB, 'keys.js': 'window.AppKeys={has:()=>true,get:async()=>"test-key",mountSettings(){}};' }, asked = []; let says = null;
const cloud = (u, q) => { if (u.hostname !== 'api.anthropic.com') return null; const b = JSON.parse(q.postData()); asked.push(b); return { status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(says) }] }) }; };
const p = await open({ width: 1366, stub: KEYS, cloud }), acct = async name => { await p.locator('main [name=acct]').selectOption({ label: name }); await p.waitForTimeout(120); }, see = text => p.waitForFunction(x => document.querySelector('main').innerText.includes(x), text), stored = () => p.evaluate(async () => { const { db } = await import('./js/state.js'); return db.h.txns.map(x => [x.date, x.desc, x.amt]).sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1)); });
const pick = async (button, files) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), tap(p, button)]); await c.setFiles(files); };
await tap(p, /Start my own/); await p.getByLabel('Choose a passphrase').fill(PASS); await p.getByLabel('Type it again').fill(PASS); await tap(p, 'Create it'); await p.waitForSelector('.nav');
await p.evaluate(async () => { const { db } = await import('./js/state.js'), { add } = await import('./js/data/db.js'); await db.save([add('acct', { name: 'Checking', kind: 'checking', live: true }), add('acct', { name: 'Card', kind: 'card', owed: true, live: true })], 'x'); });
await t('a statement PDF is read on the device, corrected, and added once', async () => {
  await go(p, 'import'); await pick('Choose files', { name: 'statement.pdf', mimeType: 'application/pdf', buffer: pdf(BANK) }); await see('5 transactions found'); await acct('Checking'); await see('add up to the statement'); ok(await p.getByRole('button', { name: 'Add 5 to Checking' }).count());
  await p.locator('main button.row').filter({ hasText: 'Green Market' }).click(); const d = p.locator('dialog'); await d.getByLabel('Description').fill('Green Market, fixed'); await d.getByLabel('Amount').fill('14.00'); await d.getByRole('button', { name: 'Save' }).click(); await d.waitFor({ state: 'detached' }); await see('Green Market, fixed');
  await p.locator('main button.row').filter({ hasText: 'Check 1189' }).click(); await d.getByRole('button', { name: 'Leave it out' }).click(); await d.waitFor({ state: 'detached' }); await see('Left out.'); await see('$29.21 away'); await tap(p, 'Add 4 to Checking'); await p.waitForTimeout(250);
  const got = await stored(); eq(got.length, 4); ok(got.some(x => x[1] === 'Green Market, fixed' && x[2] === -1400)); eq(asked.length, 0);
  await go(p, 'import'); await pick('Choose files', { name: 'statement.pdf', mimeType: 'application/pdf', buffer: pdf(BANK) }); await see('Matched to Checking by 3 transactions already there'); await see('already here'); ok(await p.getByRole('button', { name: 'Add 1 to Checking' }).count(), 'only the one left out is new'); await tap(p, 'Cancel');
});
const shot = async (h, name) => ({ name, mimeType: 'image/png', buffer: Buffer.from(await p.evaluate(h => { const c = document.createElement('canvas'); c.width = 600; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 600, h); g.fillStyle = '#000'; g.font = '30px sans-serif'; g.fillText('RIDE *TRIP $13.00', 20, 80); return c.toDataURL('image/png').split(',')[1]; }, h), 'base64') });
await t('pictures go to Claude only after the notice, and their rows are checked first', async () => {
  const R = (picture, date, name, amount, more) => ({ picture, date, name, detail: '', amount, way: 'out', status: 'posted', clear: true, ...more });
  says = { card: true, opening: '', closing: '', closed: '', rows: [R(1, 'December 21, 2026', 'PAYMENT', '20.00', { way: 'in' }), R(1, 'December 20, 2026', 'RIDE *TRIP', '13.00'), R(1, 'December 20, 2026', 'RIDE *TRIP', '14.00'), R(2, 'December 20, 2026', 'RIDE *TRIP', '14.00'), R(2, 'December 5, 2026', 'BOOKS', '9.00', { clear: false }), R(2, '', 'LATER', '3.00', { status: 'pending' })] };
  await go(p, 'import'); await pick('Choose pictures', [await shot(900, 'one.png'), await shot(900, 'two.png')]); await see('sends these 2 pictures to Anthropic'); eq(asked.length, 0); eq(await p.locator('.thumbs img').count(), 2);
  await tap(p, 'Send and read'); await see('5 transactions found'); eq(asked.length, 1); eq(asked[0].messages[0].content.filter(c => c.type === 'image').length, 2); await acct('Card'); await see('Part of this was hard to read'); ok(/3\nnew|4\nnew/.test(await main(p)));
  await p.getByRole('button', { name: 'Fix BOOKS' }).click(); await p.locator('dialog').getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(150); ok(!(await main(p)).includes('Worth checking')); await tap(p, 'Add 4 to Card'); await p.waitForTimeout(250); const got = await stored(); eq(got.length, 8); eq(got.filter(x => x[1] === 'RIDE *TRIP').map(x => x[2]).sort(), [-1300, -1400]); ok(got.some(x => x[1] === 'PAYMENT' && x[2] === 2000));
});
await t('a download after the pictures points out the look-alikes', async () => {
  await go(p, 'import'); await pick('Choose files', { name: 'card.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount\n12/19/2026,RIDE TRIP HELP,13.00\n12/22/2026,NEW SHOP,8.00\n12/23/2026,OTHER SHOP,8.50') }); await p.waitForSelector('main [name=acct]'); await acct('Card'); await see('Looks like "RIDE *TRIP" on Dec 20'); ok(await p.getByRole('button', { name: 'Add 2 to Card' }).count());
  await tap(p, 'Add RIDE TRIP HELP anyway'); ok(await p.getByRole('button', { name: 'Add 3 to Card' }).count()); await tap(p, 'Cancel');
});
await t('balances from a picture: notice first, every figure checked, saved with undo', async () => {
  const A = (name, type, amount, more) => ({ picture: 1, bank: 'Prairie Bank', name, ending: '4321', type, figures: [{ label: 'Available balance', amount: '1.00', minus: false }, { label: 'Current balance', amount, minus: false }], asof: '', newest: '', clear: true, ...more });
  const bals = () => p.evaluate(async () => { const { db } = await import('./js/state.js'), h = db.h; return h.bals.map(b => [h.acct[b.acct].name, b.date, b.cents]).sort(); }), was = says, n = asked.length, before = await bals(); says = { accounts: [A('Checking', 'checking', '500.25', { newest: 'December 20, 2026' }), A('Rainy day', 'savings', '900.00'), A('Mystery', 'card', '12.00', { clear: false })] };
  await go(p, 'accounts'); await p.getByRole('link', { name: 'From a picture' }).click(); await see('Choose a picture of your balances'); await pick('Choose pictures', await shot(900, 'b.png')); await see('sends this picture to Anthropic'); eq(asked.length, n); await tap(p, 'Send and read'); await see('Check the balances'); eq(asked.length, n + 1);
  const card = x => p.locator('main section.panel').filter({ has: p.getByRole('heading', { name: x }) }); await see('"Current balance" $500.25'); ok((await card('Checking').innerText()).includes('Ready')); eq(await card('Checking').locator('input[type=date]').inputValue(), '2026-12-20');
  await card('Mystery').getByLabel('Goes to').selectOption('out'); await see('Left out.'); await card('Rainy day').getByLabel('Name', { exact: true }).fill('Rainy day fund');
  if (await card('Rainy day').locator('input[type=date]').inputValue() === '') await card('Rainy day').locator('input[type=date]').fill('2026-12-20');
  await p.setViewportSize({ width: 375, height: 812 }); eq(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); eq(await p.locator('main button').evaluateAll(l => l.filter(b => b.getBoundingClientRect().height < 43.5 && !b.classList.contains('link')).map(b => b.textContent)), []); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/bal375.png', fullPage: true }); await p.setViewportSize({ width: 1366, height: 860 }); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/bal1366.png', fullPage: true });
  await tap(p, 'Save 2 balances'); await p.waitForTimeout(250); const got = await bals(); eq(got.length, before.length + 2); ok(got.some(b => b[0] === 'Checking' && b[1] === '2026-12-20' && b[2] === 50025) && got.some(b => b[0] === 'Rainy day fund' && b[2] === 90000));
  ok(!(await p.evaluate(async () => { const { db } = await import('./js/state.js'); return JSON.stringify(db.h.accts); })).includes('4321')); await tap(p, 'Undo'); await p.waitForTimeout(250); eq(await bals(), before); says = was;
});
await t('years of old transactions stay out, are counted, and can come in once', async () => {
  const q = await open({ width: 375 }), said = x => q.waitForFunction(w => document.querySelector('main').innerText.includes(w), x), put = async body => { await go(q, 'home'); await go(q, 'import'); const [c] = await Promise.all([q.waitForEvent('filechooser'), tap(q, 'Choose files')]); await c.setFiles({ name: 'all.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount\n' + body.join('\n')) }); await q.waitForSelector('main [name=acct]'); };
  await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  await q.evaluate(async () => { const { db } = await import('./js/state.js'), { add } = await import('./js/data/db.js'); await db.save([add('acct', { name: 'Side bank', kind: 'checking', live: true })], 'x'); });
  const day = n => q.evaluate(async n => { const { today } = await import('./js/state.js'), { addDays } = await import('./js/core/dates.js'); return addDays(today(), -n); }, n), base = Date.parse(await day(0) + 'T00:00:00Z'), at = n => new Date(base - n * 864e5).toISOString().slice(0, 10), count = () => q.evaluate(async () => { const { db } = await import('./js/state.js'); return [db.h.txns.length, db.h.set.importDays]; });
  const lines = Array.from({ length: 10000 }, (_, i) => `${at(Math.floor(i / 5))},SHOP ${i % 97},-${(i % 50) + 1}.25`); await put(lines); await q.locator('main [name=acct]').selectOption({ label: 'Side bank' }); await said('Add 10000 to Side bank');
  const t0 = Date.now(); await q.locator('main [name=reach]').selectOption('30'); await said('9,845\nolder, left out'); ok(Date.now() - t0 < 4000, 'slow'); await said('Add 155 to Side bank'); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/reach.png', fullPage: true });
  await q.getByLabel('Bring in the older ones too, just this time').check(); await said('Add 10000 to Side bank'); await q.getByLabel('Bring in the older ones too, just this time').uncheck(); await tap(q, 'Add 155 to Side bank'); await q.waitForTimeout(400); eq(await count(), [155, 30]);
  await put(lines); await said('Nothing new to add'); await said('9,845\nolder, left out'); await go(q, 'settings'); eq(await q.locator('main [name=importDays]').inputValue(), '30'); await q.locator('main [name=importDays]').selectOption('0'); await q.waitForTimeout(200); await put(lines); await said('Add 9845 to Side bank'); await q.context().close();
});
await t('a reworded download adds nothing, and copies already here can be cleared', async () => {
  const q = await open({ width: 375 }), said = x => q.waitForFunction(w => document.querySelector('main').innerText.includes(w), x), main = q.locator('main'), left = () => q.evaluate(async () => { const { db } = await import('./js/state.js'); return db.h.txns.map(t => [t.desc, t.cat, t.note || '']).sort().join('; '); });
  const put = async (...body) => { await go(q, 'home'); await go(q, 'import'); const [c] = await Promise.all([q.waitForEvent('filechooser'), tap(q, 'Choose files')]); await c.setFiles({ name: 'all.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount\n' + body.join('\n')) }); await q.waitForSelector('main [name=acct]'); await q.locator('main [name=acct]').selectOption({ label: 'Side bank' }); };
  await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  await q.evaluate(async () => { const { db } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), a = add('acct', { name: 'Side bank', kind: 'checking', live: true }), T = (date, desc, amt, x) => add('txn', { date, desc, raw: desc, amt, acct: a.id, cat: '', k: [date, desc.toLowerCase(), amt, a.id].join('|'), ...x }); await db.save([a, T('2026-06-01', 'Transfer Pat Harper', -7100, { cat: 'c-groceries', seq: 1, src: 'xls' }), T('2026-06-01', 'Transfer', -7100, { note: 'weekly', seq: 5, batch: 'b1' }), T('2026-06-08', 'Payroll Prairie Harper P', 90000, { seq: 2, src: 'xls' }), T('2026-06-08', 'Payroll Prairie', 90000, { seq: 6, batch: 'b1' }), T('2026-06-09', 'Transfer Pat Harper', -500, { cat: 'c-groceries', seq: 3, src: 'xls' })], 'x'); });
  await put('2026-06-09,Transfer,-5.00', '2026-06-10,Transfer,-5.00'); await said('Add 1 to Side bank'); await said('1 already here under another name'); await go(q, 'review'); await said('2 here twice'); await tap(q, 'Look at the copies').catch(() => q.getByRole('link', { name: 'Look at the copies' }).click()); await said('2 copies to remove'); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/copies.png', fullPage: true });
  await q.getByRole('button', { name: 'Keep Payroll Prairie instead' }).click(); await q.getByRole('button', { name: 'Keep Payroll Prairie Harper P instead' }).waitFor(); await tap(q, 'Remove 2 copies'); await said('No copies'); eq(await left(), 'Payroll Prairie,,; Transfer Pat Harper,c-groceries,; Transfer Pat Harper,c-groceries,weekly');
  await put('2026-06-01,Transfer,-71.00', '2026-06-08,Payroll Prairie,900.00'); await said('Nothing new to add'); ok(!(await main.innerText()).includes('Bring back')); await q.context().close();
});
await t('a file for one account does not quietly go into another at the same bank', async () => {
  const q = await open({ width: 375 }), said = x => q.waitForFunction(w => document.querySelector('main').innerText.includes(w), x), main = q.locator('main'), at = () => main.locator('[name=acct]').evaluate(e => e.options[e.selectedIndex].text), D = n => `2026-0${1 + Math.floor(n / 28)}-${String(1 + n % 28).padStart(2, '0')}`;
  const put = async (rows, name = 'all.csv', head = 'Date,Description,Amount,Balance\n') => { await go(q, 'home'); await go(q, 'import'); const [c] = await Promise.all([q.waitForEvent('filechooser'), tap(q, 'Choose files')]); await c.setFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(head + rows.join('\n')) }); await q.waitForSelector('main [name=acct]'); };
  const nums = () => q.evaluate(async () => { const { db, bal } = await import('./js/state.js'); return db.h.accts.map(a => [a.name, db.h.txns.filter(t => t.acct === a.id).length, bal().on(a.id, '2026-06-30')]); });
  await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  await q.evaluate(async () => { const { db } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), a = add('acct', { name: 'Day bank', kind: 'checking', live: true }), b = add('acct', { name: 'Rainy bank', kind: 'savings', live: true }), c = add('acct', { name: 'Third bank', kind: 'savings', live: true }); await db.save([a, b, c, add('bal', { acct: a.id, date: '2025-12-31', cents: 100000 }), add('bal', { acct: b.id, date: '2025-12-31', cents: 7000 }), add('bal', { acct: b.id, date: '2026-02-08', cents: 40000 })], 'x'); });
  let v = 1000; const days = Array.from({ length: 60 }, (_, i) => `${D(i)},SHOP ${i},-${i + 1}.00,${(v -= i + 1).toFixed(2)}`), rainy = [0, 7, 14, 21, 28, 35].map((n, i) => `${D(n)},DEPOSIT,55.00,${(125 + 55 * i).toFixed(2)}`), other = [1, 8, 15, 22, 29].map((n, i) => `${D(n)},SAVED,9.00,${(9 + 9 * i).toFixed(2)}`);
  await put(days); await main.locator('[name=acct]').selectOption({ label: 'Day bank' }); await tap(q, 'Add 60 to Day bank'); await q.waitForTimeout(400); const before = await nums(); await put(days); eq(await at(), 'Day bank'); await said('Nothing new to add');
  await put(rainy); eq(await at(), 'Rainy bank', 'its typed balance gives it away'); await main.locator('[name=acct]').selectOption({ label: 'Day bank' }); await said('This does not look like Day bank'); await said('none of them match. The amounts and balances match Rainy bank'); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/wrong.png' });
  await tap(q, 'Add 6 to Day bank'); await q.locator('dialog').getByRole('button', { name: 'Yes, it is Day bank' }).click(); await q.waitForTimeout(400); ok(JSON.stringify(await nums()) !== JSON.stringify(before)); await go(q, 'import'); await q.getByRole('button', { name: 'Undo this import into Day bank, 6 transactions' }).click(); await q.locator('dialog').getByRole('button', { name: 'Undo import' }).click(); await q.waitForTimeout(400); eq(await nums(), before, 'undoing puts everything back');
  await put(rainy); await main.locator('[name=acct]').selectOption({ label: 'Day bank' }); await tap(q, 'Use Rainy bank instead'); await tap(q, 'Add 6 to Rainy bank'); await q.waitForTimeout(400); eq((await nums())[1], ['Rainy bank', 6, 40000]);
  await put(other); eq(await at(), 'Choose an account'); await said('More than one account could use this layout'); await main.locator('[name=acct]').selectOption({ label: 'Third bank' }); await said('Add 5 to Third bank'); ok(!(await main.innerText()).includes('does not look like')); await put(days); eq(await at(), 'Day bank'); await put(rainy); eq(await at(), 'Rainy bank');
  await q.evaluate(async () => { const { db } = await import('./js/state.js'), { add } = await import('./js/data/db.js'); await db.save([add('bal', { acct: db.h.accts[2].id, date: '2026-05-01', cents: 777 })], 'x'); }); const was = await nums();
  await put(['<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><ACCTID>000111222\n</BANKACCTFROM><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260430<TRNAMT>-4.00<FITID>1<NAME>Cafe</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>50.00<DTASOF>20260501</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>'], 'a.ofx', ''); await main.locator('[name=acct]').selectOption({ label: 'Third bank' }); await tap(q, 'Add 1 to Third bank'); await q.waitForTimeout(400); eq((await nums())[2], ['Third bank', 1, 5000]);
  await go(q, 'import'); await q.getByRole('button', { name: 'Undo this import into Third bank, 1 transactions' }).click(); await q.locator('dialog').getByRole('button', { name: 'Undo import' }).click(); await q.waitForTimeout(400); eq(await nums(), was, 'a balance the file replaced comes back'); await q.context().close();
});
await t('several files come in together, each with its own account', async () => {
  const q = await open({ width: 375 }), main = q.locator('main'), D = q.locator('dialog'), said = x => q.waitForFunction(w => document.querySelector('main').innerText.includes(w), x, { timeout: 6000 }).catch(async () => { throw new Error(`no "${x}" in ${await main.innerText()}`); });
  const csv = (name, rows, headings = 'Date,Description,Amount,Balance') => ({ name, mimeType: 'text/csv', buffer: Buffer.from([headings, ...rows].join('\n')) }), pick = async (label, ...files) => { const [c] = await Promise.all([q.waitForEvent('filechooser'), tap(q, label)]); await c.setFiles(files); }, who = name => q.getByLabel(`Account for ${name}`, { exact: true }), at = name => who(name).evaluate(e => e.options[e.selectedIndex].text);
  const nums = () => q.evaluate(async () => { const { db } = await import('./js/state.js'); return ['Day bank', 'Rainy bank', 'Test card', 'New bank'].map(name => [name, db.h.txns.filter(t => t.acct === db.h.accts.find(a => a.name === name).id).length]); }), run = (from, n, start, step) => Array.from({ length: n }, (_, i) => `2026-05-${String(from + i).padStart(2, '0')},SHOP ${step} ${from + i},-${step}.00,${(start - step * (from + i)).toFixed(2)}`);
  await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  await q.evaluate(async () => { const { db } = await import('./js/state.js'), { add } = await import('./js/data/db.js'); await db.save([['Day bank', 'checking'], ['Rainy bank', 'savings'], ['Test card', 'card', true], ['New bank', 'checking']].map(([name, kind, owed]) => add('acct', { name, kind, live: true, owed: !!owed })), 'x'); });
  await go(q, 'import'); await pick('Choose files', csv('day.csv', run(1, 8, 1000, 3)), csv('rainy.csv', run(1, 8, 9000, 7)), csv('card.csv', ['05/02/2026,CARD SHOP,12.00', '05/03/2026,CARD CAFE,4.00', '05/04/2026,CARD FUEL,30.00'], 'Trans Date,Merchant,Amount'), csv('empty.csv', []), { name: 'old.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from('x') });
  await said('3 files to bring in'); await said('Not read'); await said('cannot read that kind of file'); await said('3 files still need you'); ok(await q.getByRole('button', { name: 'Nothing new to add' }).isDisabled());
  await who('day.csv').selectOption({ label: 'Day bank' }); await said('Add 8 to 1 account'); await who('rainy.csv').selectOption({ label: 'Day bank' }); await said('day.csv is going there too'); await said('Add 8 to 1 account'); await who('rainy.csv').selectOption({ label: 'Rainy bank' }); await said('Add 16 to 2 accounts'); await who('card.csv').selectOption({ label: 'Test card' }); await said('Add 19 to 3 accounts'); await said('Money out $46.00, money in $0.00');
  eq(await q.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/files.png', fullPage: true });
  await q.getByRole('button', { name: 'Look closer at card.csv' }).click(); await said('Reading card.csv'); await main.locator('button.row').filter({ hasText: 'CARD CAFE' }).click(); await D.getByRole('button', { name: 'Leave it out' }).click(); await said('2\nnew'); await tap(q, 'Done, back to all files'); await said('Add 18 to 3 accounts');
  await tap(q, 'Add 18 to 3 accounts'); await q.waitForTimeout(400); eq(await nums(), [['Day bank', 8], ['Rainy bank', 8], ['Test card', 2], ['New bank', 0]]); await q.locator('.toast button').click(); await q.waitForTimeout(300); eq((await nums()).map(x => x[1]), [0, 0, 0, 0], 'one undo takes them all back');
  await go(q, 'import'); await pick('Choose files', csv('day.csv', run(1, 8, 1000, 3)), csv('rainy.csv', run(1, 8, 9000, 7))); await who('day.csv').selectOption({ label: 'Day bank' }); await who('rainy.csv').selectOption({ label: 'Rainy bank' }); await tap(q, 'Add 16 to 2 accounts'); await q.waitForTimeout(400);
  // Next month: the files say whose they are, two that overlap add each row once, and one in the wrong place waits.
  await go(q, 'import'); await pick('Choose files', csv('later.csv', run(12, 9, 1000, 3)), csv('sooner.csv', run(6, 9, 1000, 3)), csv('rainy.csv', run(6, 9, 9000, 7))); await said('3 files to bring in'); eq([await at('sooner.csv'), await at('rainy.csv')], ['Day bank', 'Rainy bank']); await who('later.csv').selectOption({ label: 'Day bank' }); await said('Add 18 to 2 accounts');
  await who('rainy.csv').selectOption({ label: 'Day bank' }); await said('This does not look like Day bank'); await said('1 file still needs you'); await tap(q, 'Add 12 to 1 account'); await q.waitForTimeout(400); eq((await nums()).map(x => x[1]), [20, 8, 0, 0]); await said('1 file to bring in'); await tap(q, 'Use Rainy bank instead'); await tap(q, 'Add 6 to 1 account'); await q.waitForTimeout(400); eq((await nums()).map(x => x[1]), [20, 14, 0, 0]);
  eq(await q.evaluate(async () => { const { db } = await import('./js/state.js'); return db.h.fmts.length; }), 2, 'one layout an account');
  await go(q, 'import'); await said('Recent imports'); await q.getByRole('button', { name: /Undo this import into Rainy bank, 6/ }).click(); await D.getByRole('button', { name: 'Undo import' }).click(); await q.waitForTimeout(300); eq((await nums()).map(x => x[1]), [20, 8, 0, 0]);
  await pick('Choose files', csv('both.csv', ['2026-06-01,A,-1.00,One', '2026-06-02,B,-2.00,Two'], 'Date,Description,Amount,Account')); await said('2 files to bring in'); await who('both.csv, One').selectOption({ label: 'New bank' }); await q.getByRole('button', { name: 'Leave out both.csv, Two' }).click(); await tap(q, 'Add 1 to 1 account'); await q.waitForTimeout(300); eq((await nums()).map(x => x[1]), [20, 8, 0, 1]); await q.context().close();
});
await t('filters on Activity stay after a change, also when a link brought them', async () => {
  const q = await open({ width: 375 }), main = q.locator('main'), D = q.locator('dialog'), said = x => q.waitForFunction(w => document.querySelector('main').innerText.includes(w), x, { timeout: 6000 }).catch(async () => { throw new Error(`no "${x}" in ${await main.innerText()}`); }), now = () => Promise.all(['acct', 'cat', 'from', 'to'].map(k => main.locator(`.filters [name=${k}]`).inputValue()));
  await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  const ids = await q.evaluate(async () => { const { db } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), a = add('acct', { name: 'Side bank', kind: 'checking', live: true }), b = add('acct', { name: 'Other bank', kind: 'checking', live: true }); await db.save([a, b, ...Array.from({ length: 12 }, (_, i) => add('txn', { date: `2026-05-${String(i + 1).padStart(2, '0')}`, desc: `SHOP ${i + 1}`, raw: 'x', amt: -100, acct: (i % 2 ? b : a).id, cat: '', seq: i }))], 'x'); return [a.id, b.id]; });
  await go(q, `activity?acct=${ids[0]}&from=2026-05-02&to=2026-05-06`); await said('2 transactions'); await main.locator('.filters [name=to]').fill('2026-05-09'); await said('4 transactions'); await main.locator('.filters [name=acct]').selectOption(''); await said('8 transactions');
  const want = ['', '', '2026-05-02', '2026-05-09']; await main.locator('.rows select').first().selectOption({ label: 'Groceries' }); await q.waitForTimeout(300); eq(await now(), want, 'after a category'); await said('8 transactions');
  await main.locator('button.open').filter({ hasText: 'SHOP 5' }).click(); await D.locator('[name=note]').fill('seen'); await D.getByRole('button', { name: 'Save' }).click(); await q.waitForTimeout(300); eq(await now(), want, 'after an edit');
  await main.locator('button.open').filter({ hasText: 'SHOP 4' }).click(); await D.getByRole('button', { name: /Remove|Delete/ }).first().click(); await q.waitForTimeout(200); if (await D.count()) await D.last().getByRole('button', { name: /Remove|Delete/ }).last().click(); await said('7 transactions'); eq(await now(), want, 'after a removal');
  await go(q, 'home'); await go(q, 'activity'); eq(await now(), want, 'and after another page'); await main.getByRole('searchbox').fill('seen'); await said('1 transaction'); await go(q, `activity?acct=${ids[1]}`); await said('5 transactions'); eq(await now(), [ids[1], '', '', ''], 'a new link starts over'); await tap(q, 'Clear filters'); await said('11 transactions'); await q.context().close();
});
await t('a category chosen on Review can be undone or made a rule', async () => {
  const q = await open({ width: 375 }), main = q.locator('main'), bar = q.locator('.toast'), pickCat = async name => { await main.locator('.txn select').first().selectOption({ label: name }); await bar.waitFor(); }, cats = () => q.evaluate(async () => { const { db } = await import('./js/state.js'); return db.h.txns.map(t => t.cat); });
  await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  await q.evaluate(async () => { const { db, today } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), a = add('acct', { name: 'Side bank', kind: 'checking', live: true }); await db.save([a, add('txn', { date: today(), desc: 'A SHOP WITH QUITE A LONG NAME INDEED', raw: 'x', amt: -1234, acct: a.id, cat: '', seq: 1 })], 'x'); });
  await go(q, 'review'); await pickCat('Groceries'); eq(await bar.locator('button').allInnerTexts(), ['Always do this', 'Undo']); eq(await main.locator('.txn select').count(), 0); if (process.env.SHOTS) { await q.waitForTimeout(400); await q.screenshot({ path: process.env.SHOTS + '/undo.png' }); };
  eq(await bar.locator('button').evaluateAll(l => l.every(b => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.left >= 0 && r.right <= innerWidth; })), true); await tap(q, 'Undo'); await main.locator('.txn select').waitFor(); eq(await cats(), ['']); eq(await bar.count(), 0);
  await pickCat('Groceries'); await tap(q, 'Always do this'); await q.locator('dialog').getByRole('button', { name: 'Add rule' }).waitFor(); eq(await cats(), ['c-groceries']); await q.context().close();
});
await t('a card balance typed before the bank finished the day is settled with one tap', async () => {
  const q = await open({ width: 375 }), main = q.locator('main'), said = x => q.waitForFunction(w => document.querySelector('main').innerText.includes(w), x, { timeout: 6000 }).catch(async () => { throw new Error(`no "${x}" in ${await main.innerText()}`); });
  await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  const at = await q.evaluate(async () => { const { db, today } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), { addDays } = await import('./js/core/dates.js'), real = Date, D = addDays(today(), -1), c = add('acct', { name: 'Test card', kind: 'card', live: true, owed: true }), then = real.now() - 864e5; window.Date = class extends real { constructor(...a) { super(...(a.length ? a : [then])); } static now() { return then; } }; await db.save([c, add('bal', { acct: c.id, date: D, cents: 50000 })], 'x'); window.Date = real; return { id: c.id, D, old: addDays(D, -9) }; });
  const bring = async (...body) => { await go(q, 'home'); await go(q, 'import'); const [c] = await Promise.all([q.waitForEvent('filechooser'), tap(q, 'Choose files')]); await c.setFiles({ name: 'card.csv', mimeType: 'text/csv', buffer: Buffer.from('Posted Date,Description,Debit,Credit\n' + body.join('\n')) }); await q.waitForSelector('main [name=acct]'); await main.locator('[name=acct]').selectOption({ label: 'Test card' }); await main.getByRole('button', { name: /^Add \d+ to Test card/ }).click(); };
  await bring(`${at.D},LATE SHOP,12.34,`, `${at.old},OLD SHOP,99.00,`); await said('What does the bank say for Test card?'); await said('$12.34 in charges'); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/late.png', fullPage: true });
  await main.getByRole('button', { name: /^\$512\.34/ }).click(); await q.waitForTimeout(300); ok(!(await main.innerText()).includes('What does the bank say')); await go(q, 'account?id=' + at.id); await said('$512.34'); await tap(q, 'Undo'); await said('What does the bank say?'); await main.getByRole('button', { name: /^\$512\.34/ }).click();
  await bring(`${at.D},LATE SHOP,12.34,`, `${at.D},LATER SHOP,1.00,`, `${at.old},OLDER SHOP,40.00,`); await q.waitForTimeout(300); await go(q, 'account?id=' + at.id); await said('$513.34'); ok(!(await main.innerText()).includes('What does the bank say')); await q.context().close();
});
await t('days that were never entered are found, filled from an old file, and drawn', async () => {
  const q = await open({ width: 375 }), main = q.locator('main'), said = x => q.waitForFunction(w => document.querySelector('main').innerText.includes(w), x);
  await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav');
  const at = await q.evaluate(async () => { const { db, today } = await import('./js/state.js'), { add } = await import('./js/data/db.js'), { addDays } = await import('./js/core/dates.js'), D = n => addDays(today(), -n); let bal = 100000; const all = Array.from({ length: 120 }, (_, i) => ({ date: D(200 - i), desc: 'Shop ' + i, amt: i % 10 ? -500 : 9000, bal: bal += i % 10 ? -500 : 9000 })), a = add('acct', { name: 'Side bank', kind: 'checking', live: true }), c = add('acct', { name: 'Side card', kind: 'card', live: true, owed: true });
    const keep = all.filter((_, i) => i < 50 || i > 65).filter((_, i) => i !== 20); await db.save([a, c, add('bal', { acct: c.id, date: D(1), cents: 5000 }), add('txn', { acct: c.id, date: D(60), desc: 'Card shop', amt: -2000, cat: '', seq: 900 }), ...keep.map((t, i) => add('txn', { ...t, acct: a.id, cat: 'c-groceries', seq: i, src: 'xls' })), { id: 'set', set: { importDays: 30 } }], 'x'); return { csv: 'Date,Description,Amount,Balance\n' + all.map(t => `${t.date},${t.desc},${(t.amt / 100).toFixed(2)},${(t.bal / 100).toFixed(2)}`).join('\n'), mid: all[58].date, midBal: all[58].bal, a: a.id, c: c.id, end: all[119].bal }; });
  await go(q, 'review'); await said('2 gaps'); await go(q, 'account?id=' + at.a); await said('2 gaps in the transactions'); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/gaps.png', fullPage: true }); await go(q, 'account?id=' + at.c); await said('are worked back from the transactions');
  await go(q, 'import'); const [f] = await Promise.all([q.waitForEvent('filechooser'), tap(q, 'Choose files')]); await f.setFiles({ name: 'all.csv', mimeType: 'text/csv', buffer: Buffer.from(at.csv) }); await q.waitForSelector('main [name=acct]'); await main.locator('[name=acct]').selectOption({ label: 'Side bank' });
  await said('Fill in 17 missing from earlier days'); await said('They fit 2 of the 2 gaps'); await said(`Side bank will then show $${(at.end / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/fill.png', fullPage: true }); await q.getByLabel('Fill in 17 missing from earlier days').uncheck(); await said('Nothing new to add'); await q.getByLabel('Fill in 17 missing from earlier days').check();
  await tap(q, 'The bank says something else'); await q.locator('dialog [name=cents]').fill('123.45'); await tap(q, 'Use this'); await said('will then show $123.45'); await tap(q, 'Add 17 to Side bank'); await q.waitForTimeout(400);
  const now = () => q.evaluate(async x => { const { db, bal, today } = await import('./js/state.js'); return [db.h.txns.filter(t => t.acct === x.a).length, bal().on(x.a, x.mid), bal().on(x.a, today())]; }, at); eq(await now(), [120, at.midBal, 12345]); await go(q, 'account?id=' + at.a); ok(!(await main.innerText()).includes('in the transactions\n')); await go(q, 'review'); ok(!(await main.innerText()).includes('Transactions missing'));
  await go(q, 'import'); await tap(q, 'Undo this import').catch(() => q.getByRole('button', { name: /Undo this import into Side bank/ }).click()); await q.locator('dialog').getByRole('button', { name: 'Undo import' }).click(); await q.waitForTimeout(400); eq([(await now())[0], (await now())[2]], [103, at.end]); await q.context().close();
});
await t('a download that skips days says so', async () => {
  await go(p, 'import'); await pick('Choose files', { name: 'late.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount\n12/26/2026,LATE SHOP,8.00\n12/27/2026,OTHER SHOP,8.50') }); await p.waitForSelector('main [name=acct]'); await acct('Card'); await see('There may be days missing'); await see('Dec 21, 2026'); await tap(p, 'Cancel');
});
await t('last year handed over by mistake says where the file stops', async () => {
  const old = { name: 'old.csv', mimeType: 'text/csv', buffer: Buffer.from('Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2025-12-28,2025-12-29,0000,OLD SHOP,Dining,8.00,\n2025-12-27,2025-12-29,0000,OLDER SHOP,Dining,9.00,') };
  await go(p, 'import'); await pick('Choose files', old); await p.waitForSelector('main [name=acct]'); await acct('Card'); await see('This stops at Dec 29, 2025'); await tap(p, 'Cancel');
  await pick('Choose files', [old, { name: 'late.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount\n12/26/2026,LATE SHOP,8.00') }]); await see('2 files to bring in'); await p.getByLabel('Account for old.csv').selectOption({ label: 'Card' }); await see('This stops at Dec 29, 2025'); await tap(p, 'Cancel');
});
await t('a PDF, a scan, a picture and a table can be chosen together', async () => {
  await go(p, 'import'); await pick('Choose files', [{ name: 'statement.pdf', mimeType: 'application/pdf', buffer: pdf(BANK) }, { name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdf([]) }, await shot(700, 'one.png'), { name: 'late.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount\n12/26/2026,LATE SHOP,8.00') }]);
  await see('2 files to bring in'); await see('No transactions could be read from this PDF'); await see('Pictures are read on their own'); await see('5 transactions, '); await tap(p, 'Cancel'); await see('Choose files from your bank');
});
await t('a scan, a long capture, a workbook, and a pasted picture', async () => {
  await go(p, 'import'); await pick('Choose files', { name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdf([]) }); await see('This PDF is a scan'); await tap(p, 'Send and read'); await see('Matched to Card by'); eq(asked[asked.length - 1].messages[0].content[1].type, 'document'); await tap(p, 'Cancel');
  await pick('Choose pictures', await shot(5000, 'long.png')); await see('sends this picture'); await tap(p, 'Send and read'); await see('Matched to Card by'); ok(asked[asked.length - 1].messages[0].content.filter(c => c.type === 'image').length > 3); await tap(p, 'Cancel');
  await pick('Choose files', { name: 'bank.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(await writeWorkbook([{ name: 'About', rows: [['Hello']] }, { name: 'Rows', rows: [['Date', 'Payee', 'Amount'], ['12/01/2026', 'SHOP', -5], ['12/02/2026', 'PAY', 9]] }]).arrayBuffer()) }); await see('2 transactions found'); await tap(p, 'Cancel');
  await p.getByLabel('Pasted transactions').evaluate((el, b) => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'clip.png', { type: 'image/png' })); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, (await shot(700, 'x')).buffer.toString('base64')); await see('sends this picture');
  await p.setViewportSize({ width: 375, height: 812 }); eq(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); eq(await p.locator('main button').evaluateAll(l => l.filter(b => b.getBoundingClientRect().height < 43.5).map(b => b.textContent)), []); await tap(p, 'Cancel');
});
});
await part('start', async () => {
await t('a file that cannot load is asked for again, then explained, and the household is still there after', async () => {
  const q = await open(), first = []; await tap(q, /Start my own/); await q.getByLabel('Choose a passphrase').fill(PASS); await q.getByLabel('Type it again').fill(PASS); await tap(q, 'Create it'); await q.waitForSelector('.nav'); await go(q, 'accounts'); await tap(q, 'Add an account'); const d = q.locator('dialog'); await d.getByLabel('Name', { exact: true }).fill('Jar'); await d.locator('[name=kind]').selectOption('cash'); await d.getByLabel(/^Balance now/).fill('25'); await d.getByRole('button', { name: 'Add account', exact: true }).click(); await d.waitFor({ state: 'detached' }); await q.waitForTimeout(300);
  let bad = 'old', loads = 0; await q.route(u => u.pathname.endsWith('/js/ui/parts.js'), r => { loads++; return bad === 'old' ? r.fulfill({ status: 200, contentType: 'text/javascript', body: 'export const h = 1;' }) : bad ? r.fulfill({ status: 404, body: '' }) : r.continue(); });
  const heading = q.getByRole('heading', { name: 'Storehouse has not opened yet' }), unlock = async () => { await q.locator('input[type=password]').fill(PASS); await q.keyboard.press('Enter'); await q.waitForSelector('.nav'); eq((await state(q)).net, 2500); };
  await q.reload(); await heading.waitFor(); ok(loads >= 3, 'asked again by itself once'); const text = await q.locator('#app').innerText(); ok(text.includes('on this device is still there') && text.includes('does not provide an export') && text.includes('Do not clear')); eq(await q.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0); if (process.env.SHOTS) await q.screenshot({ path: process.env.SHOTS + '/stuck.png' });
  bad = 'gone'; await tap(q, 'Try again'); await q.waitForFunction(() => document.body.innerText.includes('answered 404')); bad = ''; await tap(q, 'Try again'); await unlock();
  // One bad copy, right again on the second asking: nobody has to do anything.
  let once = true; await q.unroute(() => true).catch(() => {}); await q.route(u => u.pathname.endsWith('/js/ui/home.js'), r => { const f = once; once = false; return f ? r.fulfill({ status: 200, contentType: 'text/javascript', body: 'export {};' }) : r.continue(); }); await q.waitForTimeout(700); await q.reload(); await unlock();
  first.push(...problems.splice(0)); ok(first.length && first.every(x => /does not provide an export|404/.test(x)), first.join()); await q.context().close();
});
});
eq(problems, []); eq(outside, []);
await browser.close(); server.close();
done('browser' + (PART && ', ' + PART));
