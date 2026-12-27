// Subscriptions: what renews, what it adds up to, and what looks wrong. Found on this device, from the ledger.
import { btn, crumbs, dialog, go, h, head, openRow, panel, rows, toast } from './parts.js';
import { db, today } from '../state.js';
import { findSubs } from '../core/subs.js';
import { EVERY } from '../core/forecast.js';
import { usd } from '../core/money.js';
import { fullDate, shortDate } from '../core/dates.js';
import { acctName, catName } from '../core/household.js';

const mark = async (s, set, say) => { await db.save([{ id: s.id, set: { t: 'sub', del: false, ...set } }], say); toast(say, 'Undo', () => db.undo()); };
const month = s => usd(Math.round(s.yearly / 12));
const search = s => `https://www.google.com/search?q=${encodeURIComponent('how to cancel ' + s.payee + ' subscription')}`;

function howTo(s) {
  dialog(`Cancel ${s.name}`, close => h('div', { class: 'stack' }, h('p', null, 'Storehouse has no way into your accounts, so this part is yours. It will watch for another charge afterward.'),
    h('ol', { class: 'steps' }, h('li', null, h('h3', null, 'Cancel where you signed up'), h('p', { class: 'soft' }, 'On the company\'s site, look under Account or Billing. If it was bought through a phone, look under Subscriptions in your Apple or Google account settings.')), h('li', null, h('h3', null, 'Keep the confirmation'), h('p', { class: 'soft' }, 'Save the email or a picture of the last screen.')), h('li', null, h('h3', null, 'Tell Storehouse'), h('p', { class: 'soft' }, 'If it charges you again, it goes to the top of this page. Your bank can then dispute or block it.'))),
    h('div', { class: 'btns' }, btn('I cancelled it', () => { close(); mark(s, { cancelled: today() }, 'Marked as cancelled'); }, 'main'), h('a', { class: 'btn', href: search(s), target: '_blank', rel: 'noopener noreferrer' }, 'Search for steps')), h('p', { class: 'soft' }, 'The search opens Google with this company\'s name.')));
}
function open(s) {
  const facts = [`${usd(s.amt)}, ${EVERY[s.every].toLowerCase()}`, `${usd(s.yearly)} a year`, acctName(db.h, s.acct), s.cat && catName(db.h, s.cat)].filter(Boolean).join('. ') + '.';
  dialog(s.name, close => h('div', { class: 'stack' }, h('p', null, facts), h('p', { class: 'soft' }, `Last charged ${fullDate(s.last)}.${s.state === 'on' ? ` Expected again about ${shortDate(s.next)}.` : ''}${s.cancelled ? ` Marked as cancelled on ${fullDate(s.cancelled)}.` : ''}${s.was ? ` It was ${usd(s.was)} until ${shortDate(s.since)}.` : ''}`),
    h('div', { class: 'btns' }, s.cancelled ? btn('I still have it', () => { close(); mark(s, { cancelled: '' }, 'Marked as active'); }) : s.sub && btn('Cancel it', () => { close(); howTo(s); }, 'main'), h('a', { class: 'btn', href: '#/activity?q=' + encodeURIComponent(s.name), onclick: close }, 'See each charge'), btn(s.sub ? 'Not a subscription' : 'This is a subscription', () => { close(); mark(s, { kind: s.sub ? 'bill' : 'sub' }, 'Moved'); }))));
}
export function subs() {
  const r = findSubs(db.h, today()), live = r.list.filter(s => s.sub && s.state !== 'stopped'), gone = r.list.filter(s => s.sub && s.state === 'stopped'), other = r.list.filter(s => !s.sub), one = id => r.list.find(s => s.id === id);
  const line = s => openRow(s.name, h('span', null, month(s), h('span', { class: 'soft' }, 'a month')), [EVERY[s.every], s.every !== 'month' && usd(s.amt) + ' each time', acctName(db.h, s.acct), s.state === 'on' ? `next about ${shortDate(s.next)}` : s.state === 'waiting' ? 'cancelled, watching' : s.state === 'charging' ? 'still charging' : ''].filter(Boolean).join(', '), () => open(s));
  if (!r.list.length) return h('div', null, crumbs('More', '#/more'), head('Subscriptions'), panel('Nothing found yet', 'Storehouse looks for charges that come back at a steady price. It needs about three months of history, and a little over a year to see yearly ones.', h('div', { class: 'btns' }, go('Import a file', '#/import', 'main'))));
  return h('div', null, crumbs('More', '#/more'), head('Subscriptions'),
    h('section', { class: 'panel' }, h('div', { class: 'figs' }, [['Each month', usd(Math.round(r.yearly / 12))], ['Each year', usd(r.yearly, true)], ['Active', String(r.count)]].map(([a, b]) => h('div', { class: 'fig' }, h('span', { class: 'soft' }, a), h('b', null, b)))), h('p', { class: 'soft gap' }, 'Found in your own transactions, on this device.')),
    r.alerts.length > 0 && panel(`${r.alerts.length} worth checking`, '', h('ul', { class: 'rows' }, r.alerts.map(a => { const s = one(a.id); return h('li', { class: 'row', style: 'flex-wrap:wrap' }, h('span', { class: 'l', style: 'flex:1 1 260px' }, h('b', null, a.name), h('span', { class: 'soft' + (a.type === 'charging' ? ' bad' : '') }, a.text)), h('span', { style: 'display:flex;gap:8px' }, a.type === 'charging' ? btn('I still have it', () => mark(s, { cancelled: '' }, 'Marked as active'), 'small') : [btn('Cancel it', () => howTo(s), 'small'), btn('That\'s fine', () => mark(s, { ok: today() }, 'Noted'), 'small')])); }))),
    live.length > 0 && panel('What you pay for', 'Largest first. Open one to cancel it or see its history.', rows(live.map(line))),
    gone.length > 0 && panel('Cancelled', 'No charge since.', rows(gone.map(line))),
    other.length > 0 && h('section', { class: 'panel' }, h('details', null, h('summary', null, `Other regular charges (${other.length})`), h('p', { class: 'soft prose' }, 'Bills like insurance, loans and the phone. If one is a subscription, open it and say so.'), rows(other.map(line)))));
}
