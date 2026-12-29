// Sharing through the household's own Firebase project: setup, the two safety checks, and status afterwards.
import { ask, btn, copy, crumbs, field, h, head, linkBtn, panel, row, rows, toast } from './parts.js';
import { db, isSample, sync, today, view } from '../state.js';
import { readConfig, signIn, tokens } from '../data/auth.js';
import { canRead, canWrite, goodEmail, invite, probe, refusedKind, rulesText } from '../data/sync.js';
import { fullDate } from '../core/dates.js';
import { qrPicture } from './qr.js';

export const GUIDE = 'https://github.com/augustineiacopelli/appaday-234-storehouse#';
export const guide = (anchor, label = 'Read this part of the guide') => h('a', { class: 'tall', href: GUIDE + anchor, target: '_blank', rel: 'noopener' }, label);
// The address Google's own command-line tool gives for a project's database. The Rules tab is on that page.
export const firestorePage = project => `https://console.firebase.google.com/project/${encodeURIComponent(project)}/firestore/databases/-default-/data`;
const out = (href, label) => h('a', { class: 'btn small', href, target: '_blank', rel: 'noopener' }, label);
const draft = () => db.secret('share') || { emails: db.h.people.map(p => p.email).filter(Boolean), tested: {} };
const put = async more => { await db.setSecret('share', { ...draft(), ...more }); view.redraw(); };
const listKey = s => (s.emails || []).slice().sort().join(' ');
const passed = (s, k) => !!s.tested && s.tested[k] === listKey(s) && !!listKey(s);
export const inviteLink = c => `${location.href.split('#')[0]}#/join?join=${invite(c)}`;

// Opens a filled-in message in the person's own mail app. Storehouse sends nothing itself.
export function inviteMail(link, to = '') {
  const text = ['Here is the link to join our household in Storehouse:', link, '',
    'On an iPhone or iPad:', '1. Copy the link above.', `2. Open ${link.split('#')[0]} in Safari. Tap Share, then Add to Home Screen.`, '3. Open Storehouse from its new icon, choose Join my household, and paste the link.', '4. Choose a passphrase for that device, then sign in with Google.', '',
    'On a computer or an Android phone:', '1. Open the link.', '2. Choose a passphrase for that device, then sign in with Google.', '',
    'Use the Google account that was approved. The link alone does not let anyone in.'].join('\r\n');
  return `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent('Join our household in Storehouse')}&body=${encodeURIComponent(text)}`;
}
function invitePanel(s) {
  const link = inviteLink(s.config), others = (s.emails || []).filter(e => e !== s.email), code = qrPicture(link, 'QR code of the invite link');
  return panel('Add a phone, a computer or a person', 'Each device joins once. It needs a passphrase of its own and an approved Google account. The invite holds no passphrase and does not let anyone in by itself.',
    h('div', { class: 'invite' }, code, h('div', null, h('p', null, code ? 'Point the other device\'s camera at this code, or send the link.' : 'This link is too long for a QR code, so send it instead.'),
      h('div', { class: 'btns' }, h('a', { class: 'btn main', href: inviteMail(link, others.length === 1 ? others[0] : '') }, 'Email invite'), btn('Copy the invite link', () => copy(link, 'Link copied')), navigator.share && btn('Share it', () => navigator.share({ title: 'Our Storehouse household', url: link }).catch(() => {}))),
      h('p', { class: 'soft gap' }, 'On an iPhone or iPad, the join page explains how to use Storehouse from the Home Screen.'))));
}

let busy = '', said = null;
const say = (ok, text) => { said = { ok, text }; view.redraw(); };
async function work(name, job) { if (busy) return; busy = name; said = null; view.redraw(); try { await job(); } catch (e) { said = { ok: false, text: e.message || String(e) }; } busy = ''; view.redraw(); }
const WHY = { offline: 'Google could not be reached. Check your connection and try again.', bad: 'Firestore is not ready yet. Check that the database exists in this project.', quota: 'This project has used up today\'s free allowance. Try again tomorrow.', server: 'Google is having trouble. Try again in a minute.' };

const testAnon = () => work('anon', async () => {
  const s = draft(), read = await canRead(probe(s)), write = refusedKind(read) ? await canWrite(probe(s)) : read;
  if (refusedKind(read) && refusedKind(write)) { await put({ tested: { ...s.tested, anon: listKey(s) } }); say(true, 'Good: someone who is not signed in was refused.'); }
  else say(false, read === 'allowed' || write === 'allowed' ? 'Someone with no sign-in could open the database. Paste the rules again, choose Publish, wait a minute and test again.' : WHY[read] || WHY.bad);
});
const testOwner = () => work('owner', async () => {
  const s = draft(), who = await signIn(s.config);
  if (!s.emails.includes(who.email)) { say(false, `${who.email} is not on the approved list. Sign in with an approved address, or add it and paste the rules again.`); return; }
  const k = await canRead(probe({ config: s.config, email: who.email, id: who.id }));
  if (k === 'allowed') { await put({ email: who.email, refresh: who.refresh, tested: { ...s.tested, owner: listKey(s) } }); say(true, `Good: ${who.email} can open the household.`); }
  else say(false, refusedKind(k) ? `${who.email} was refused. Check that the rules were published, wait a minute and try again.` : WHY[k] || WHY.bad);
});
const testStranger = () => work('stranger', async () => {
  const s = draft(), who = await signIn(s.config);
  if (s.emails.includes(who.email)) { say(false, `${who.email} is on the approved list. For this test choose an account that is not.`); return; }
  const p = probe({ config: s.config, email: who.email, id: who.id }), read = await canRead(p), write = refusedKind(read) ? await canWrite(p) : read;
  if (refusedKind(read) && refusedKind(write)) { await put({ tested: { ...s.tested, stranger: listKey(s) } }); say(true, `Refused. ${who.email} could not read or change anything, which is what you want.`); }
  else say(false, read === 'allowed' || write === 'allowed' ? `${who.email} got in, and should not have. Paste the rules again, publish them and repeat every test.` : WHY[read] || WHY.bad);
});
const turnOn = () => work('on', async () => {
  const s = draft(), dir = { ready: true, cursor: null };
  let theirs = 0;
  // Coming back after changing the approved list: this device already knows the shared copy, so it just carries on.
  if (s.paused) { await db.setSecret('share', { ...s, ready: true, paused: false }); sync.connect(); toast('Sharing is on again.'); return; }
  const id = await tokens(s.config.apiKey, s.refresh)();
  await probe({ config: s.config, email: s.email, id }).pull(null, () => { theirs = 1; const e = new Error(); e.kind = 'some'; throw e; }).catch(e => { if (e.kind !== 'some') throw new Error(WHY[e.kind] || e.message); });
  const start = async keep => { await db.setSecret('share', { ...draft(), ...dir }); if (keep) await db.sendAll(); else await db.replaceAll([]); sync.connect(); view.redraw(); };
  if (!theirs) { await start(true); toast('Sharing is on. The first upload has started.'); return; }
  ask('This project already has a household', 'Use the shared one here? What is on this device now is replaced, so save a backup first if it matters.', 'Use the shared one', () => start(false), true);
});

const step = (done, title, ...body) => h('li', null, h('h3', null, title, done && h('span', { class: 'soft' }, ' (done)')), body);
export function sharing() {
  if (isSample()) return sampleSharing();
  const s = draft(), note = said && h('p', { role: 'status', class: 'gap strong' + (said.ok ? '' : ' bad') }, said.text), b = (name, label, job, kind) => btn(busy === name ? 'Working...' : label, job, kind, { disabled: !!busy });
  if (s.ready) return h('div', null, crumbs('Settings', '#/settings'), head('Sharing'),
    panel(sync.text, `Signed in as ${s.email}. ${db.waiting ? `${db.waiting} changes waiting to send. ` : ''}${sync.last ? `Last checked ${new Date(sync.last).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : ''}`, sync.state === 'bad' && h('p', { class: 'bad' }, sync.detail), note, h('div', { class: 'btns' }, btn('Sync now', () => sync.run(), 'main'), b('again', 'Sign in again', () => work('again', async () => { const who = await signIn(s.config); await put({ email: who.email, refresh: who.refresh }); await sync.connect(); })))),
    invitePanel(s),
    s.emails && s.emails.length > 0 && panel('Approved Google accounts', 'To add or remove someone, change the list and publish the new rules in Firebase. Someone removed there is refused from then on, but keeps what their device already has.', rows(s.emails.map(e => row(e))), h('div', { class: 'btns' }, btn('Change the list', () => ask('Change who can open the household?', 'Sharing pauses on this device until the new rules are published and tested.', 'Change', async () => { sync.stop(); await put({ ready: false, paused: true }); })))),
    panel('Stop sharing here', 'This device keeps its copy and stops sending and receiving.', btn('Stop sharing', () => ask('Stop sharing on this device?', 'Changes made here will no longer reach the others.', 'Stop', async () => { sync.stop(); await db.setSecret('share', null); view.redraw(); }, true), 'danger')));

  const conf = h('textarea', { 'aria-label': 'Firebase settings block', placeholder: 'const firebaseConfig = { ... };' }), who = h('textarea', { 'aria-label': 'Approved addresses, one on each line', value: (s.emails || []).join('\n') }), rulesBox = h('pre', { class: 'code', tabindex: 0 }, 'Loading...'), site = location.hostname;
  let rules = '';
  if (s.config && s.emails.length) fetch('rules/firestore.rules', { cache: 'no-cache' }).then(r => r.text()).then(t => { rules = rulesText(t, s.emails); rulesBox.textContent = rules; }).catch(() => { rulesBox.textContent = 'The rules could not be loaded. Check your connection.'; });
  const P = s.config && s.config.projectId, all = passed(s, 'anon') && passed(s, 'owner') && passed(s, 'stranger');
  return h('div', null, crumbs('Settings', '#/settings'), head('Sharing'),
    panel('Share the household between your devices', 'Your data goes into a free Firebase project that you own. Only the Google accounts you approve can open it. Nobody else, including whoever made Storehouse, ever sees it. Plan on 15 to 20 minutes, once.', h('p', null, guide('share-with-a-spouse', 'Read the full guide'))),
    h('section', { class: 'panel' }, note, h('ol', { class: 'steps' },
      step(!!s.config, 'Make a Firebase project', h('p', { class: 'soft' }, 'Choose Create a project, give it any name, and turn Google Analytics off. Stay on the free Spark plan. It never asks for a card.'), out('https://console.firebase.google.com/', 'Open Firebase')),
      step(!!s.config, 'Turn on Google sign-in', h('p', { class: 'soft' }, 'In the menu on the left, open Security, then Authentication. Choose Get started, pick Google and turn it on. Then, under Settings and Authorized domains, add this address:'), h('code', { class: 'code' }, site), btn('Copy address', () => copy(site), 'small')),
      step(!!s.config, 'Create the database', h('p', { class: 'soft' }, 'In the menu, open Databases & Storage, then Firestore, and choose Create database. Pick Standard edition, the location nearest you, and production mode. The location cannot be changed later.')),
      step(!!s.config, 'Paste the project\'s settings here', h('p', { class: 'soft' }, 'In the menu, open Settings (the gear), then the project settings. Under Your apps, add a web app (the </> button). Copy the block that starts with firebaseConfig. These settings are not secret.'), s.config ? h('p', null, `Connected to ${P}. `, linkBtn('Change', () => put({ config: null, tested: {} }))) : [conf, h('div', { class: 'btns' }, btn('Use these settings', () => { const c = readConfig(conf.value); if (c) put({ config: c, tested: {} }); else say(false, 'That block is missing the apiKey, authDomain or projectId line. Copy all of it.'); }, 'main'))]),
      s.config && step(false, 'Say who may open it', h('p', { class: 'soft' }, 'One Google address on each line. Include your own.'), who, h('div', { class: 'btns' }, btn('Save the list', () => { const list = [...new Set(who.value.toLowerCase().split(/[\s,;]+/).filter(Boolean))], bad = list.find(e => !goodEmail(e)); if (bad || !list.length) say(false, bad ? `${bad} does not look like an address.` : 'Add at least your own address.'); else put({ emails: list }); }, 'small'))),
      s.config && s.emails.length > 0 && step(false, 'Publish the rules', h('p', { class: 'soft' }, 'Open Firestore, choose its Rules tab, replace everything there with this, and choose Publish. Do it again whenever the list changes. If the button lands on Project Overview, choose Firestore in the menu, under Project shortcuts or Databases & Storage. If Firestore offers Create database, do step 3 first.'), rulesBox, h('div', { class: 'btns', style: 'margin-top:0' }, btn('Copy the rules', () => copy(rules, 'Rules copied'), 'main small'), out(firestorePage(P), 'Open Firestore'))),
      s.config && s.emails.length > 0 && step(all, 'Test the lock', h('p', { class: 'soft' }, 'Nothing is uploaded until all three pass. Rules can take a minute to start working. Changing the list clears these.'),
        rows(h('li', { class: 'row' }, h('span', { class: 'l' }, 'Nobody signed in', h('span', { class: 'soft' }, passed(s, 'anon') ? 'Refused, as it should be' : 'Must be refused')), b('anon', 'Test', testAnon, 'small')), h('li', { class: 'row' }, h('span', { class: 'l' }, 'You', h('span', { class: 'soft' }, passed(s, 'owner') ? `${s.email} can open it` : 'Must be let in')), b('owner', 'Sign in with Google', testOwner, 'small')), h('li', { class: 'row' }, h('span', { class: 'l' }, 'A Google account that is not on the list', h('span', { class: 'soft' }, passed(s, 'stranger') ? 'Refused, as it should be' : 'Must be refused. Use any other account you have, or ask a friend.')), b('stranger', 'Sign in with Google', testStranger, 'small')))),
      s.config && s.emails.length > 0 && step(false, 'Turn it on', h('p', { class: 'soft' }, 'Uploads this device\'s household, then keeps every device up to date.'), btn(busy === 'on' ? 'Working...' : 'Start sharing', turnOn, 'main', { disabled: !all || !!busy })))));
}
function sampleSharing() {
  return h('div', null, crumbs('Settings', '#/settings'), head('Sharing (sample)'), panel('This is what sharing looks like', 'Nothing here is connected. With your own household, a QR code or an email adds each new device, both of you see the same figures on your own phones, and each change shows up on the other within about a minute.'),
    panel('Up to date', 'Signed in as jo@example.com. Last checked just now.', h('h3', { class: 'gap' }, 'Lately'), rows(row('Sam sorted 4 transactions', null, `${fullDate(today())}, from their phone`), row('Jo entered 6 balances', null, 'Yesterday'), row('Jo and Sam changed the same purchase', null, 'Jo set the category and Sam added a note. Both were kept.')), h('h3', { class: 'gap' }, 'Approved Google accounts'), rows(row('jo@example.com'), row('sam@example.com'))),
    panel('How it works', 'Your data lives in a free Firebase project you own. Only the Google accounts you approve can open it, and Storehouse proves strangers are refused before anything is uploaded.', h('p', null, guide('share-with-a-spouse', 'Read the full guide'))));
}
