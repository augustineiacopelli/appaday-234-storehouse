// The first visit, the lock screen, and the setup steps that a new household works through.
import { HELP } from './help.js';
import { btn, copy, field, go, h, head, isApple, onHomeScreen, crumbs, linkBtn, panel, pickFile, toast } from './parts.js';
import { db, isSample, sync, today, view } from '../state.js';
import { newId } from '../data/db.js';
import { starter } from '../data/starter.js';
import { buildSample, loadSample } from '../data/sample.js';
import { MIN_PASS } from '../data/vault.js';
import { SCHEMA } from '../data/schema.js';
import { readCopy } from '../data/worker.js';
import { signIn } from '../data/auth.js';
import { canRead, probe, readInvite } from '../data/sync.js';
import { hasKey } from '../ai.js';
import { guide } from './sharing.js';
import { startTour } from './tour.js';

// One list for the app and the README. A test checks that both have the same steps.
export const SETUP = [
  { id: 'people', name: 'Add the people', why: 'So accounts and spending limits can belong to someone.', href: '#/people', done: H => H.people.length > 0 },
  { id: 'accounts', name: 'Add accounts and balances', why: 'Checking and cards first. Add savings, loans and the house for net worth.', href: '#/accounts', done: H => H.accts.length > 0 },
  { id: 'categories', name: 'Look over the categories', why: 'A starter set is ready. Rename, add or remove what does not fit.', href: '#/categories' },
  { id: 'import', name: 'Import a bank file', why: 'A few months of history makes everything else better.', href: '#/import', done: H => H.txns.length > 0 },
  { id: 'plan', name: 'Make a budget plan', why: 'It can suggest amounts from what you just imported.', href: '#/plan', done: H => H.plans.length > 0 },
  { id: 'movein', name: 'Move in from a spreadsheet', why: 'Bring years of history from Excel or Google Sheets.', href: '#/movein', optional: true },
  { id: 'sharing', name: 'Share with a spouse', why: 'Free, through a Firebase project you own.', href: '#/sharing', optional: true, done: () => !!(db.secret('share') || {}).ready },
  { id: 'ai', name: 'Turn on the AI summary', why: 'Uses your own Claude key, a cent or two each time.', href: '#/settings', optional: true, done: () => hasKey() },
  { id: 'email', name: 'Set up the morning email', why: 'Also keeps dated backups in your Google Drive.', href: '#/email', optional: true, done: H => !!(H.set.worker || {}).url }
];
const state = s => { const m = (db.h.set.setup || {})[s.id]; return s.done && s.done(db.h) ? 'done' : m || ''; };
const mark = (id, v) => db.save([{ id: 'set', set: { setup: { ...db.h.set.setup, [id]: v } } }]);
export function setupCard() {
  if (isSample() || (db.h.set.setup || {}).hide) return null;
  const left = SETUP.filter(s => !state(s)), next = left[0];
  if (!next) return null;
  return h('section', { class: 'panel' }, h('div', { class: 'title' }, h('h2', null, `Next: ${next.name.toLowerCase()}`), h('span', { class: 'soft' }, `${SETUP.length - left.length} of ${SETUP.length} steps`)), h('p', { class: 'soft' }, next.why), h('div', { class: 'btns' }, go('Do this now', next.href, 'main'), btn(next.optional ? 'Skip' : 'Done already', () => mark(next.id, next.optional ? 'skipped' : 'done')), go('All steps', '#/setup')));
}
export function setup() {
  return h('div', null, crumbs('Settings', '#/settings'), head('Setup steps'), h('section', { class: 'panel' }, h('p', { class: 'soft prose' }, 'Do these in any order. Your place is saved. ', guide('setup-steps', 'The guide covers each one.')), h('ol', { class: 'steps' }, SETUP.map(s => { const st = state(s); return h('li', null, h('div', { class: 'title' }, h('h3', { style: 'flex:1' }, h('a', { href: s.href }, s.name)), h('span', { class: 'soft' }, st === 'done' ? 'Done' : st === 'skipped' ? 'Skipped' : linkBtn(s.optional ? 'Skip' : 'Mark done', () => mark(s.id, s.optional ? 'skipped' : 'done'), { 'aria-label': `${s.optional ? 'Skip' : 'Mark done'}: ${s.name}` }))), h('p', { class: 'soft' }, (s.optional ? 'Optional. ' : '') + s.why)); }))),
    !(db.h.set.setup || {}).hide && h('p', { style: 'padding:0 16px' }, linkBtn('Stop showing setup on Home', () => { mark('hide', true); toast('Hidden. This page stays under Settings.'); })));
}

// ---------- first visit ----------
export async function openSample(tour, keep) {
  try { const s = await loadSample(); db.openSample(buildSample(s, new Intl.DateTimeFormat('en-CA').format(new Date()))); }
  catch (e) { toast('The sample could not be loaded. Check your connection.'); return; }
  if (!keep) location.hash = '#/home'; view.redraw(); if (tour) startTour();
}
export function welcome() {
  const choice = (name, sub, act, main) => h('button', { type: 'button', class: 'choice' + (main ? ' main' : ''), onclick: act }, h('b', null, name), h('span', { class: 'soft' }, sub));
  return h('div', { class: 'lone' }, h('h1', { tabindex: '-1' }, 'Know where your household stands'), h('p', { class: 'gap' }, 'Storehouse keeps every transaction, the plan, and what you own and owe in one place. It stays on this device unless you choose to share it.'),
    h('div', { class: 'gap' }, choice('Start my own', 'Free, on this device, with a passphrase you choose.', () => { location.hash = '#/start'; }, true), h('h2', { class: 'gap' }, 'See it first'), choice('Take the tour', 'Two minutes with an invented family. No account, no setup.', () => openSample(true)), choice('Look around the sample', 'The same family, at your own pace.', () => openSample()), h('h2', { class: 'gap' }, 'Already have a household?'), choice('Join my household', 'Someone already set it up and sent you a link.', () => { location.hash = '#/join'; }), choice('Restore a backup', 'From a Storehouse backup file.', () => pickFile('.json,application/json', async f => { try { view.restoring = readCopy(await f.text()); location.hash = '#/start'; view.redraw(); } catch (e) { toast(e.message); } }))));
}
const PASS_NOTE = 'It locks this household on this device. Nobody can recover it, including us. If you forget it, you need a backup file or a shared copy to get back in.';
function passFields(form) {
  const a = field({ k: 'pass', label: 'Choose a passphrase', type: 'password', help: HELP.start.pass, hint: `At least ${MIN_PASS} characters. A short sentence works well.`, props: { autocomplete: 'new-password' } }), b = field({ k: 'again', label: 'Type it again', type: 'password', props: { autocomplete: 'new-password' } });
  // A user name beside it is what lets a phone save the passphrase and fill it with a face or fingerprint.
  form.append(h('input', { type: 'text', autocomplete: 'username', name: 'username', value: 'storehouse', class: 'sr', tabindex: -1, 'aria-hidden': 'true', readonly: true }), a.wrap, b.wrap, h('p', { class: 'soft' }, PASS_NOTE));
  return () => { const p = a.el.value; if (p.length < MIN_PASS) return { error: `Use at least ${MIN_PASS} characters.`, el: a.el }; if (p !== b.el.value) return { error: 'The two do not match.', el: b.el }; return { pass: p }; };
}
function lone(title, text, build, label, onsubmit) {
  const err = h('p', { class: 'error', role: 'alert', hidden: true }), button = h('button', { class: 'btn main' }, label), form = h('form', { class: 'stack gap', novalidate: true, onsubmit: async e => { e.preventDefault(); if (button.disabled) return; err.hidden = true; button.disabled = true; button.textContent = 'Working...'; const bad = await onsubmit().catch(x => x.message || String(x)); if (!button.isConnected) return; button.disabled = false; button.textContent = label; if (bad) { err.textContent = bad; err.hidden = false; } } });
  build(form); form.append(err, h('div', { class: 'btns' }, button, go('Back', '#/')));
  return h('div', { class: 'lone' }, h('h1', { tabindex: '-1' }, title), h('p', { class: 'gap' }, text), form);
}
export function start() {
  const c = view.restoring; let get, name, me;
  return lone(c ? 'Restore your household' : 'Start your household', c ? `This backup has ${c.records.filter(r => r.t === 'txn' && !r.del).length.toLocaleString('en-US')} transactions. Choose a passphrase for this device.` : 'You can change all of this later.', f => { if (!c) { name = field({ k: 'household', label: 'Household name', help: HELP.start.household, props: { placeholder: 'The Harper household' } }, ''); me = field({ k: 'me', label: 'Your first name', help: HELP.start.me }, ''); f.append(name.wrap, me.wrap); } get = passFields(f); }, c ? 'Restore' : 'Create it', async () => {
    const p = get(); if (p.error) { p.el.focus(); return p.error; }
    const at = new Date().toISOString(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago';
    const list = c ? c.records : [{ id: 'set', t: 'set', schema: SCHEMA, household: name.el.value.trim() || 'My household', timezone: zone, fullMonth: true }, ...starter(), ...(me.el.value.trim() ? [{ id: newId(), t: 'person', name: me.el.value.trim(), email: '', del: false }] : [])].map(r => ({ ...r, at }));
    await db.create(p.pass, list); view.restoring = null; location.hash = '#/home'; toast(c ? 'Welcome back' : 'Your household is ready');
  });
}
export function join(args) {
  let conf = args.join ? readInvite(args.join) : null, get, box;
  const page = lone('Join your household', conf ? `This link opens the household kept in ${conf.projectId}. Choose a passphrase for this device, then sign in with the Google account that was approved.` : 'Paste the invite link you were sent. It comes from Settings, Sharing on the first person\'s device.', f => { if (!conf) { box = field({ k: 'link', label: 'Invite link', help: HELP.start.invite }, ''); f.append(box.wrap); } get = passFields(f); }, 'Sign in with Google', async () => {
    if (!conf) { conf = readInvite(box.el.value); if (!conf) return 'That does not look like a Storehouse invite link.'; }
    const p = get(); if (p.error) { p.el.focus(); return p.error; }
    const who = await signIn(conf), k = await canRead(probe({ config: conf, email: who.email, id: who.id }));
    if (k !== 'allowed') return k === 'refused' || k === 'signin' ? `${who.email} is not on the approved list. Ask the person who invited you to add it and publish the rules again.` : 'The household could not be reached. Try again in a minute.';
    await db.create(p.pass, []); await db.setSecret('share', { config: conf, email: who.email, refresh: who.refresh, emails: [], ready: true, cursor: null }); location.hash = '#/home'; toast('You are in. The history is on its way.'); await sync.connect();
  });
  if (conf && isApple() && !onHomeScreen()) page.querySelector('form').before(h('section', { class: 'panel gap' }, h('h2', null, 'Want Storehouse on your Home Screen?'), h('p', { class: 'soft' }, 'Do that first. The Home Screen app keeps its own data, so joining here would not carry over to it.'),
    h('ol', { class: 'steps' }, h('li', null, 'Copy the invite.', h('div', { class: 'btns' }, btn('Copy the invite link', () => copy(location.href, 'Link copied'), 'main'))), h('li', null, 'Tap Share, then Add to Home Screen.'), h('li', null, 'Open Storehouse from its new icon, choose Join my household, and paste.')), h('p', { class: 'soft' }, 'To use it only in this browser, carry on below.')));
  return page;
}
export function locked() {
  const p = field({ k: 'pass', label: 'Passphrase', type: 'password', props: { autocomplete: 'current-password', autofocus: true } });
  const page = lone('Storehouse is locked', 'Type your passphrase to open the household on this device.', f => f.append(h('input', { type: 'text', autocomplete: 'username', name: 'username', value: 'storehouse', class: 'sr', tabindex: -1, 'aria-hidden': 'true', readonly: true }), p.wrap), 'Unlock', async () => { if (await db.unlock(p.el.value)) return ''; p.el.select(); return 'That is not the passphrase.'; });
  page.querySelector('.btns a').replaceWith(linkBtn('I forgot it', () => { location.hash = '#/forgot'; }));
  return page;
}
export function forgot() {
  return h('div', { class: 'lone' }, h('h1', { tabindex: '-1' }, 'Starting over on this device'), h('div', { class: 'stack gap' }, h('p', null, 'The passphrase cannot be recovered, because nobody else ever has it. You can clear this device and get your household back in one of two ways.'), h('p', null, h('b', null, 'If you share it: '), 'open an invite link from the other person and sign in again. Everything syncs back.'), h('p', null, h('b', null, 'If you have a backup file: '), 'choose Restore a backup after clearing.'), h('p', { class: 'bad' }, 'With neither, what is here is gone for good once you clear it.'), h('div', { class: 'btns' }, go('Try the passphrase again', '#/', 'main'), btn('Clear this device', async e => { const b = e.target; if (b.dataset.sure) { await db.erase(); location.hash = ''; location.reload(); } else { b.dataset.sure = 1; b.textContent = 'Tap again to clear it for good'; } }, 'danger'))));
}
