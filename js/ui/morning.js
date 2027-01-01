// The morning email: what it is, connecting the household's own Apps Script worker, and its settings.
import { HELP } from './help.js';
import { ask, btn, copy, crumbs, dialog, field, h, head, panel, row, rows, toast } from './parts.js';
import { courier } from './courier.js';
import { db, isSample, report, view } from '../state.js';
import { callWorker, copyOf, goodLink } from '../data/worker.js';
import { renderEmail } from '../core/email.js';
import { goodEmail } from '../data/sync.js';
import { restore } from './settings.js';
import { guide } from './sharing.js';

let busy = false;
const run = async (job, done) => { if (busy) return; busy = true; view.redraw(); try { const r = await job(); if (done) toast(typeof done === 'function' ? done(r) : done); } catch (e) { toast(e.message); } busy = false; view.redraw(); };
export const show = (html, title = 'The morning email') => dialog(title, h('div', null, h('iframe', { title: 'Email preview', sandbox: '', srcdoc: html, style: 'width:100%;height:68dvh;border:1px solid var(--line);border-radius:8px;background:#fff' })));
export function preview() {
  const r = report(), ai = db.get('ai');
  show(renderEmail({ ...r, ai: ai ? { summary: ai.summary, actions: ai.actions } : null }).html);
}
export const send = (action, more) => callWorker(db.h.set.worker, 'save', { copy: copyOf(db) }).catch(e => { if (!/newer copy/.test(e.message)) throw e; }).then(() => callWorker(db.h.set.worker, action, more));
const setEmail = more => db.save([{ id: 'set', set: { email: { ...db.h.set.email, ...more } } }], 'Email setting changed');

const copyScript = () => btn('Copy the script', async () => { try { const r = await fetch('worker/Code.gs', { cache: 'no-cache' }); if (!r.ok) throw 0; copy(await r.text(), 'Script copied'); } catch (e) { toast('The script could not be loaded. Check your connection.'); } }, 'small');

export function morning() {
  const S = db.h.set, E = S.email, w = S.worker || {}, on = !!w.url, sample = isSample();
  const hours = Array.from({ length: 24 }, (_, i) => [i, `${i % 12 || 12} ${i < 12 ? 'AM' : 'PM'}`]);
  const see = panel('See today\'s email', 'How the month stands, what needs sorting, bills ahead and balances, laid out for a phone.', h('div', { class: 'btns' }, btn(sample ? 'Open the sample email' : 'Preview', preview, 'main'), on && btn('Preview with charts', () => run(async () => { const r = await send('preview'); show(r.html); }), '', { disabled: busy })));
  if (sample) return h('div', null, crumbs('Settings', '#/settings'), head('Morning email (sample)'), see, panel('With your own household', 'A small script in your own Google account sends this each morning, even when nobody has opened the app. It also keeps dated backups in your Google Drive. Setting it up takes about 10 minutes, and Storehouse works fine without it.', h('p', null, guide('email-ai-and-backups'))));
  const url = field({ k: 'url', label: 'The web app link', help: HELP.email.url, props: { placeholder: 'https://script.google.com/macros/s/.../exec' } }, w.url), pass = field({ k: 'pass', label: 'The passphrase the script showed you', type: 'password', help: HELP.email.pass }, w.pass);
  const connect = () => run(async () => {
    const link = url.el.value.trim(), word = pass.el.value.trim();
    if (!goodLink(link)) throw new Error('The link should start with https://script.google.com and end with /exec.');
    if (!word) throw new Error('Paste the passphrase too.');
    const worker = { url: link, pass: word }; await callWorker(worker, 'ping'); await db.save([{ id: 'set', set: { worker } }]); await callWorker(worker, 'save', { copy: copyOf(db) });
  }, 'Connected, and the first backup is saved');
  const setup = panel('Set it up', 'The script runs in your own Google account. Only you can see its keys and backups.', h('ol', { class: 'steps' },
    h('li', null, h('h3', null, 'Make the script'), h('p', { class: 'soft' }, 'Open Apps Script and start a new project. Delete what is there, paste this in and save.'), h('div', { class: 'btns', style: 'margin:8px 0 0' }, copyScript(), h('a', { class: 'btn small', href: 'https://script.google.com/home/projects/create', target: '_blank', rel: 'noopener' }, 'Open Apps Script'))),
    h('li', null, h('h3', null, 'Run setup once'), h('p', { class: 'soft' }, 'Choose setup in the list at the top and press Run. Google asks for permission to send mail as you, keep files in Drive, and run each day. The log then shows your passphrase.')),
    h('li', null, h('h3', null, 'Deploy it'), h('p', { class: 'soft' }, 'Choose Deploy, New deployment, Web app. Set Execute as to Me and Who has access to Anyone. The passphrase is what keeps others out. Copy the link.')),
    h('li', null, h('h3', null, 'Connect'), h('div', { class: 'stack' }, url.wrap, pass.wrap, btn(busy ? 'Checking...' : 'Connect', connect, 'main', { disabled: busy }))),
    h('li', null, h('h3', null, 'For the AI summary (optional)'), h('p', { class: 'soft' }, 'In the script\'s Project settings, under Script properties, add ANTHROPIC_API_KEY with a key from the Claude Console. Set a spending limit on it.'))), h('p', null, guide('email-ai-and-backups')));
  const to = field({ k: 'to', label: 'Send it to, one address on each line', type: 'area', help: HELP.email.to, hint: 'Used once you switch it on for everyone.' }, (E.to || []).join('\n'));
  to.el.addEventListener('change', () => { const list = to.el.value.split(/[\s,;]+/).filter(Boolean), bad = list.find(e => !goodEmail(e)); if (bad) toast(`${bad} does not look like an address.`); else { setEmail({ to: list }); toast('Saved'); } });
  const tick = (k, label, hint, help) => field({ k, label, hint, help, type: 'check' }, E[k], el => setEmail({ [k]: el.checked })).wrap;
  return h('div', null, crumbs('Settings', '#/settings'), head('Morning email'), see, !on ? setup : [
    panel(!E.on ? 'The daily email is off' : E.trial ? 'Trial: it goes only to you' : `It goes to ${E.to.length === 1 ? E.to[0] : `${E.to.length} people`}`, E.on && E.trial ? 'While you try Storehouse out, the email goes only to the Google account that owns the script, whoever is listed below.' : '', courier.state && h('p', { class: 'bad' }, courier.state),
      h('div', { class: 'stack gap' }, tick('on', 'Send it every morning'), field({ k: 'hour', label: 'Around', type: 'select', options: hours }, E.hour, el => setEmail({ hour: +el.value })).wrap, to.wrap, tick('ai', 'Include the AI summary', 'Needs a Claude key in the script.', HELP.email.ai), tick('recaps', 'Also send a report when a quarter or a year ends', '', HELP.email.recaps), tick('summaryOnly', 'Leave out transactions and balances', 'Email stays in inboxes for years. This sends only how the month stands and how many items need sorting.')),
      h('div', { class: 'btns' }, btn(busy ? 'Working...' : 'Send me a test now', () => run(() => send('sendTest'), r => `Sent to ${r.to}`), '', { disabled: busy }), E.trial ? btn('Switch to daily email for everyone', () => { if (!E.to.length) { toast('List at least one address first.'); return; } ask('Send it to everyone listed?', `Starting with the next morning, it goes to ${E.to.join(' and ')}.`, 'Switch it on', () => setEmail({ on: true, trial: false })); }) : btn('Go back to trial', () => setEmail({ trial: true })))),
    panel('Backups in your Drive', 'The script keeps 30 daily copies, 12 monthly ones, and every December 31.', btn('Restore one of these', () => run(async () => { const r = await callWorker(w, 'restoreList'); dialog('Choose a backup', close => rows(r.list.map(f => h('li', { class: 'row' }, h('span', { class: 'l' }, f.name.replace(/^storehouse-|\.json$/g, '')), btn('Restore', () => { close(); ask('Restore this backup?', 'Everything in the household now is replaced, for everyone who shares it.', 'Restore', () => run(async () => { const c = await callWorker(w, 'restore', { name: f.name }); await restore(c.copy, db.secret('share') && db.secret('share').ready); }), true); }, 'small'))))); }), '', { disabled: busy })),
    panel('Update the script', 'The email is made by the script in your Google account, which keeps the version you pasted. When the email changes, give it the new one. Your passphrase, keys and backups stay.', h('ol', { class: 'steps' }, h('li', null, h('p', null, 'Copy the script, open your Storehouse project in Apps Script, select everything in Code.gs, paste over it and save. The next morning\'s email uses it.')), h('li', null, h('p', null, 'For the test and preview buttons here, also choose Deploy, Manage deployments, the pencil, New version, then Deploy. The link stays the same.'))), h('div', { class: 'btns' }, copyScript(), h('a', { class: 'btn small', href: 'https://script.google.com/home', target: '_blank', rel: 'noopener' }, 'Open Apps Script'))),
    panel('Disconnect', 'The script stays in your Google account until you delete it there.', btn('Disconnect', () => ask('Disconnect the script?', 'No more copies are sent to it. To stop its email too, turn off the daily email first and wait a minute.', 'Disconnect', () => db.save([{ id: 'set', set: { worker: null } }]), true)))]);
}
