// A guided walk through the main screens on the sample household. It needs no account and no connection.
import { btn, h, icon } from './parts.js';
import { db, view } from '../state.js';

const STOPS = [
  ['#/home', 'Meet the Harpers, an invented family', 'Home answers the first question: how is the month going? Under it are checking, net worth, and anything that needs you.'],
  ['#/charts', 'The whole picture', 'This month against last month, money in and out, where it went, and where checking is headed. Point at a chart to read it.'],
  ['#/activity', 'Every transaction, every year', 'Search a shop, an amount or a date. Tap a category to change it, and Storehouse offers to do the same next time.'],
  ['#/import', 'Bring in a file from any bank', 'Choose a download or paste rows. You see what is new before anything is saved, repeats are skipped, and pending charges wait until they post.'],
  ['#/review', 'A short list of things to check', 'Missing categories come first. Then large credits and possible duplicates, which you can mark as fine.'],
  ['#/budget', 'Plan against actual', 'By month or by year. Open a group to see its categories, and tap one to see what was bought.'],
  ['#/plan', 'A plan that lasts for years', 'Fixed costs get a monthly amount. The rest gets a share of income. When life changes, start a new version and the old months stay as they were.'],
  ['#/accounts', 'What you own and owe', 'Checking and cards follow your imports. Everything else is typed on one quick screen. Net worth adds itself up.'],
  ['#/bills', 'What is coming', 'Bills and paychecks by date, and the lowest checking should go. Regular charges are spotted for you.'],
  ['#/subs', 'Subscriptions, found for you', 'What renews and what it adds up to. The Harpers have one price rise, one service charging twice, and a gym that kept charging after they cancelled.'],
  ['#/debt', 'When each debt ends', 'Compare highest rate first with smallest first, and see what a little extra each month saves.'],
  ['#/reports', 'Ask your own questions', 'Choose rows, columns and dates, then print it or save it as a file.'],
  ['#/sharing', 'Both of you, on your own phones', 'This is a sample of how sharing looks. For real, it uses a free Firebase project you own, and only accounts you approve get in.'],
  ['#/email', 'The report comes to you', 'Open the sample email to see what could arrive each morning, with a short summary written by Claude. Both are optional.'],
  ['#/home', 'That is the whole house', 'Look around as long as you like. Nothing you change in the sample is kept. When you are ready, start your own.']
];
let at = -1, bar = null;
export const touring = () => at >= 0;
export function startTour() { at = 0; show(); }
export function endTour() { at = -1; if (bar && bar.parentNode) bar.parentNode.removeChild(bar); bar = null; document.body.classList.remove('touring'); }
function show() {
  const [href, title, text] = STOPS[at], last = at === STOPS.length - 1;
  if (location.hash !== href) location.hash = href;
  if (!bar) { bar = h('section', { class: 'tour no-print', 'aria-label': 'Tour' }); document.body.append(bar); document.body.classList.add('touring'); }
  const move = n => { at += n; show(); };
  bar.replaceChildren(h('div', { class: 'title' }, h('h2', { tabindex: '-1' }, title), h('button', { type: 'button', class: 'x', 'aria-label': 'End the tour', onclick: endTour }, icon('close'))), h('p', { role: 'status' }, text), h('div', { class: 'btns', style: 'margin-top:10px;align-items:center' }, h('span', { class: 'soft', style: 'flex:1' }, `${at + 1} of ${STOPS.length}`), at > 0 && btn('Back', () => move(-1), 'small'),
    last ? btn('Start my own', () => { endTour(); db.leaveSample(); location.hash = '#/start'; }, 'main small') : btn('Next', () => move(1), 'main small')));
  bar.querySelector('h2').focus({ preventScroll: true });
}
// The Take the tour item in the menu. With a real household open it explains instead of mixing the two.
export function tour() {
  if (db.mode === 'sample') { setTimeout(startTour); return h('div'); }
  return h('div', { class: 'lone' }, h('h1', { tabindex: '-1' }, 'The tour uses the sample household'), h('p', { class: 'gap' }, 'It opens in a new tab, away from your own data. Nothing of yours is shown or changed.'), h('div', { class: 'btns' }, h('a', { class: 'btn main', href: '?sample=1#/home', target: '_blank' }, 'Open the tour'), h('a', { class: 'btn', href: '#/more' }, 'Back')));
}
