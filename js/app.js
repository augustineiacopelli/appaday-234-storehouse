// Start-up, the frame around every screen, and the router.
import { h, icon, logo, toast, btn, onHomeScreen } from './ui/parts.js';
import { db, isSample, report, sync, view } from './state.js';
import { courier } from './ui/courier.js';
import { home } from './ui/home.js';
import { activity } from './ui/activity.js';
import { dropped, importer } from './ui/import.js';
import { budget, plan } from './ui/budget.js';
import { account, accounts, quickEntry } from './ui/accounts.js';
import { copiesPage, more, notes, payroll, reports, review, statement } from './ui/more.js';
import { editTxn } from './ui/txn.js';
import { subs } from './ui/subs.js';
import { charts } from './ui/trends.js';
import { flags, rules } from './ui/rules.js';
import { bills, debt, goals, ratesPage } from './ui/ahead.js';
import { backup, categories, people, settings } from './ui/settings.js';
import { sharing } from './ui/sharing.js';
import { recap } from './ui/recap.js';
import { history as recentChanges } from './ui/history.js';
import { morning } from './ui/morning.js';
import { shots } from './ui/shots.js';
import { dailyPage, moved, offer, takes } from './ui/daily.js';
import { compare, movein } from './ui/movein.js';
import { forgot, join, locked, openSample, setup, start, welcome } from './ui/welcome.js';
import { startTheme } from './ui/theme.js';
import { endTour, tour } from './ui/tour.js';

const PORTFOLIO = 'https://augustineiacopelli.github.io/appaday/';
// [screen, tab, keeps typing]. A screen that keeps typing is not redrawn when a sync arrives.
const ROUTES = {
  home: [home, 'home'], daily: [dailyPage, 'home'], activity: [activity, 'activity'], import: [importer, 'activity', true], budget: [budget, 'budget'], plan: [plan, 'budget', true], accounts: [accounts, 'accounts'], account: [account, 'accounts'], balances: [quickEntry, 'accounts', true], shots: [shots, 'accounts', true],
  more: [more, 'more'], review: [review, 'more'], copies: [copiesPage, 'more'], history: [recentChanges, 'more'], rules: [rules, 'more'], flags: [flags, 'more'], bills: [bills, 'more'], subs: [subs, 'more'], charts: [charts, 'home'], goals: [goals, 'more'], debt: [debt, 'more'], rates: [ratesPage, 'more'], reports: [reports, 'more'], recap: [recap, 'more'], payroll: [payroll, 'more'], notes: [notes, 'more'], statement: [statement, 'more', true], tour: [tour, 'more'],
  settings: [settings, '', true], people: [people, ''], categories: [categories, ''], sharing: [sharing, '', true], email: [morning, '', true], backup: [backup, ''], setup: [setup, ''], movein: [movein, 'more', true], compare: [compare, 'more', true]
};
const TABS = [['home', 'Home'], ['activity', 'Activity'], ['budget', 'Budget'], ['accounts', 'Accounts'], ['more', 'More']];
// Shown beside the tabs when there is room, because the daily work happens at a computer.
const TASKS = [['daily', 'Daily update'], ['import', 'Import a file'], ['balances', 'Enter balances'], ['review', 'Review'], ['bills', 'Bills ahead'], ['subs', 'Subscriptions'], ['charts', 'Charts'], ['reports', 'Reports']];
const root = document.getElementById('app');
let status = 'new', shown = '', stale = false;

function where() {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?'), name = path || 'home';
  return { name, args: Object.fromEntries(new URLSearchParams(query || '')) };
}
const footer = () => h('p', { class: 'foot' }, 'Storehouse is part of ', h('a', { href: PORTFOLIO }, 'AppADay'), '. "Bring the full tithe into the storehouse." Malachi 3:10');
// The way back to AppADay is in the footer. Up here the logo means Home, or the first page before a household is open.
const logoLink = () => h('a', { href: db.mode === 'none' ? '#/' : '#/home', 'aria-label': 'Storehouse home', title: 'Home' }, logo());

function banner() {
  if (isSample()) return h('div', { class: 'note' }, h('span', null, 'A sample household. Nothing here is real, and changes are not kept.'), btn(status === 'locked' ? 'Open my own' : 'Start my own', view.leave, 'main small'));
  if (db.trouble) return h('div', { class: 'note bad', role: 'alert' }, 'This device could not save your last change. Free some space, save a backup under Settings, then reload.');
  if (sync.state === 'toonew') return h('div', { class: 'note' }, 'This household was saved by a newer Storehouse. ', btn('Refresh', () => location.reload(), 'small'));
  return null;
}
function frame(body, tab) {
  const count = report().review.length, at = where().name, badge = h('span', { class: 'count' }, String(count), h('span', { class: 'sr' }, ' to review'));
  return [h('header', { class: 'top' }, h('div', null, logoLink(), h('div', { class: 'name' }, h('strong', null, db.h.set.household), h('span', { class: 'state', id: 'state' }, isSample() ? 'Sample' : sync.text)), !isSample() && h('button', { type: 'button', 'aria-label': 'Lock Storehouse', title: 'Lock', onclick: () => location.reload() }, icon('lock')), h('a', { href: '#/settings', 'aria-label': 'Settings', title: 'Settings' }, icon('gear')))),
    banner(), h('nav', { class: 'nav', 'aria-label': 'Main' }, TABS.map(([k, name]) => h('a', { href: '#/' + k, 'aria-current': k === tab ? (TASKS.some(t => t[0] === at) ? 'true' : 'page') : null }, icon(k), name, k === 'more' && count > 0 && badge.cloneNode(true))),
      h('b', { class: 'task' }, 'Daily'), TASKS.map(([k, name]) => h('a', { class: 'task', href: '#/' + k, 'aria-current': k === at ? 'page' : null }, name, k === 'review' && count > 0 && badge)), h('p', { class: 'task keys' }, h('kbd', null, '/'), ' to search', h('br'), h('kbd', null, 'N'), ' to add one')),
    h('div', { class: 'shell' }, h('main', { tabindex: '-1' }, body), footer())];
}

// Finds the same control again after a redraw, so a keyboard user does not lose their place.
const controls = () => [...root.querySelectorAll('main button, main a, main input, main select, main textarea, main summary')];
function render() {
  stale = false;
  // Until this device's storage is open, begin() decides what shows.
  if (db.mode === 'none' && !db.ready) return;
  const { name, args } = where(), fresh = shown !== location.hash, spot = fresh ? -1 : controls().indexOf(document.activeElement), tag = spot >= 0 ? document.activeElement.tagName : '';
  let out;
  if (db.mode === 'none') {
    if (status === 'locked') out = name === 'forgot' ? forgot() : locked();
    else out = (name === 'start' ? start : name === 'join' ? join : welcome)(args);
    root.replaceChildren(h('header', { class: 'top', style: 'padding-left:0' }, h('div', null, logoLink(), h('div', { class: 'name' }, h('strong', null, 'Storehouse')))), h('main', { style: 'min-height:calc(100dvh - 130px)' }, out), footer());
  } else {
    // An invite opened on a device that already has a household leads to Sharing, not to a second copy.
    // A Home Screen icon can remember the invite it was made from, so there it leads Home.
    const r = ROUTES[name === 'join' ? (onHomeScreen() ? 'home' : 'sharing') : name] || ROUTES.home;
    root.replaceChildren(...frame(r[0](args), r[1]).filter(Boolean));
  }
  if (fresh) {
    window.scrollTo(0, 0); const t = root.querySelector('h1');
    if (t && shown && !document.querySelector('.tour')) t.focus({ preventScroll: true });
    if (window.AppModels) window.AppModels.fill(root);
  } else if (spot >= 0) { const c = controls()[spot]; if (c && c.tagName === tag) c.focus({ preventScroll: true }); }
  shown = location.hash;
}
startTheme();
view.redraw = render;
// From the sample to a household of one's own. A sample link never opened this device's storage, so it starts again the
// normal way, which also finds a household that is already here or open in another tab.
view.leave = () => {
  endTour();
  const next = status === 'locked' ? '#/' : '#/start';
  if (db.ready) { db.leaveSample(); location.hash = next; return; }
  history.replaceState(null, '', location.pathname + next); location.reload();
};
const typing = () => document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName) && root.contains(document.activeElement);
const drawState = () => { const s = document.getElementById('state'); if (s && !isSample()) s.textContent = sync.text; };

db.on(why => {
  if (why === 'sync') { if ((ROUTES[where().name] || [])[2]) return; if (typing()) { stale = true; return; } }
  if (why === 'edit') { sync.edited(); courier.edited(); }
  if (why === 'sync') courier.edited();
  if (why === 'open') { shown = ''; if (db.mode === 'own') { sync.connect(); courier.run(); if (status === 'locked') setTimeout(offer, 60); } }
  // Several saves in one tap draw once.
  clearTimeout(render.soon); render.soon = setTimeout(render);
});
sync.on(state => { drawState(); if (state === 'toonew') render(); });
const flush = () => setTimeout(() => { if (stale && !typing()) render(); });
document.addEventListener('focusout', flush); document.addEventListener('dialogclosed', flush);
window.addEventListener('hashchange', () => { view.arrange = ''; document.querySelectorAll('dialog[open]').forEach(d => d.close()); if (where().name !== 'import') { view.imp = null; view.pics = null; } if (where().name !== 'shots') view.shots = null; render(); moved(where().name); });
window.addEventListener('online', () => sync.run());
window.addEventListener('focus', () => { if (db.mode === 'own') sync.run(); });
window.addEventListener('unhandledrejection', e => { console.error(e.reason); toast('Something went wrong. Your last change may not be saved.'); });

// ---------- at a computer ----------
document.addEventListener('keydown', e => {
  if (db.mode === 'none' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open], .tour') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === '/') { e.preventDefault(); if (where().name !== 'activity') { location.hash = '#/activity'; } setTimeout(() => { const s = root.querySelector('main input[type=search]'); if (s) { s.focus(); s.select(); } }, 60); }
  else if (e.key.toLowerCase() === 'n') { e.preventDefault(); editTxn(null); }
});
const carriesFile = e => db.mode !== 'none' && e.dataTransfer && [...e.dataTransfer.types].includes('Files');
document.addEventListener('dragover', e => { if (carriesFile(e)) { e.preventDefault(); document.body.classList.add('drop'); } });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
document.addEventListener('drop', e => { document.body.classList.remove('drop'); if (carriesFile(e)) { e.preventDefault(); const files = [...e.dataTransfer.files]; if (files.length && !takes(files) && !document.querySelector('dialog[open]')) dropped(files); } });

// ---------- lock after time out of sight ----------
let hiddenAt = 0;
const late = () => hiddenAt && Date.now() - hiddenAt > (db.h.set.lockMinutes || 15) * 60000;
document.addEventListener('visibilitychange', () => {
  if (db.mode !== 'own') return;
  if (document.hidden) { hiddenAt = Date.now(); setTimeout(() => { if (document.hidden && late()) location.reload(); }, (db.h.set.lockMinutes || 15) * 60000 + 500); }
  else { if (late()) { location.reload(); return; } hiddenAt = 0; const d = view.day, now = new Date().toDateString(); view.day = now; if (d && d !== now) { render(); offer(); } sync.run(); }
});

// ---------- start ----------
// Two pages writing the same household would overwrite each other's log, so only one page may have it open.
async function begin(steal) {
  if (new URLSearchParams(location.search).has('sample')) { await openSample(false, /^#\/\w/.test(location.hash)); return; }
  if (navigator.locks) {
    const got = await new Promise(done => navigator.locks.request('storehouse-234', steal ? { steal: true } : { ifAvailable: true }, lock => { done(!!lock); return lock ? new Promise(() => {}) : null; }).catch(() => { if (db.mode === 'own') { sync.stop(); location.reload(); } }));
    if (!got) { root.replaceChildren(h('main', { class: 'lone' }, h('h1', null, 'Storehouse is open in another tab'), h('p', { class: 'gap' }, 'Only one tab can have it open at a time, so nothing gets overwritten.'), h('div', { class: 'btns' }, btn('Use it here', () => begin(true), 'main')))); return; }
  }
  try { status = await db.start(); }
  catch (e) { root.replaceChildren(h('main', { class: 'lone' }, h('h1', null, 'This browser will not let Storehouse save'), h('p', { class: 'gap' }, 'Private windows and some settings block storage. You can still look around the sample.'), h('div', { class: 'btns' }, btn('Open the sample', () => openSample(), 'main')))); return; }
  if (status === 'locked' && where().name !== 'forgot' && where().name !== 'home') view.after = location.hash;
  render();
}
view.day = new Date().toDateString();
begin();
