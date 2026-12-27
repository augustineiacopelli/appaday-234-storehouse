// Which cards a page shows, and where. A layout belongs to one device, so a laptop, a phone and another person's
// devices can all differ. Wide and narrow screens are kept apart too.
import { btn, h, head, toast } from './parts.js';
import { db, view } from '../state.js';

export const ZONES = { top: 'Top, full width', left: 'Left', right: 'Right', bottom: 'Bottom, full width' };
const wide = () => window.innerWidth >= 900, slot = page => `cards.${page}.${wide() ? 'wide' : 'narrow'}`;
const flat = l => Object.keys(ZONES).flatMap(z => l[z]);

// A saved layout made safe: cards that no longer exist are dropped, and new ones go where the page first puts them.
export function settle(saved, first, ids) {
  const out = { top: [], left: [], right: [], bottom: [], off: [] }, seen = new Set(), put = (zone, id) => { if (ids.includes(id) && !seen.has(id)) { seen.add(id); out[zone].push(id); } };
  for (const l of [saved, first]) for (const z in out) if (l && Array.isArray(l[z])) l[z].forEach(id => put(z, id));
  ids.forEach(id => put('off', id));
  return out;
}
// Moves a card to a zone, before another card or to the end. Returns a new layout.
export function place(l, id, zone, before) {
  const out = {}; for (const z in l) out[z] = l[z].filter(x => x !== id);
  const at = before && before !== id ? out[zone].indexOf(before) : -1; out[zone].splice(at < 0 ? out[zone].length : at, 0, id);
  return out;
}
// One step up or down, going on into the next zone at the end of this one.
export function nudge(l, id, by, zones) {
  const z = zones.find(k => l[k].includes(id)), list = l[z], i = list.indexOf(id), j = i + by;
  if (j >= 0 && j < list.length) { const out = { ...l, [z]: list.slice() }; out[z][i] = list[j]; out[z][j] = id; return out; }
  const next = zones[zones.indexOf(z) + by]; if (!next) return l;
  return place(l, id, next, by > 0 ? l[next][0] : undefined);
}

const now = (page, cards, first) => settle(db.secret(slot(page)), first, Object.keys(cards));
export const arranging = page => view.arrange === page;
export const arrangeButton = (page, kind = 'small') => btn('Arrange', () => { view.arrange = page; view.redraw(); window.scrollTo(0, 0); }, kind, { 'aria-label': 'Choose which cards show, and where' });

export function deck(page, cards, first) {
  const l = now(page, cards, first), draw = (z, half) => l[z].map(id => cards[id].draw(half)).filter(Boolean), left = draw('left', true), right = draw('right', true);
  // With one side empty the other takes the whole width.
  return [draw('top'), left.length && right.length ? h('div', { class: 'cols' }, h('div', null, left), h('div', null, right)) : [left, right], draw('bottom'),
    !flat(l).length && h('section', { class: 'panel' }, h('p', null, 'Every card is hidden on this page.'), h('div', { class: 'btns' }, arrangeButton(page, 'main')))];
}

export function arrange(page, title, cards, first) {
  const l = now(page, cards, first), two = wide(), zones = two ? Object.keys(ZONES) : ['top'];
  // A phone has one column, so its list is one run from top to bottom.
  const cur = two ? l : { top: flat(l), left: [], right: [], bottom: [], off: l.off };
  const save = (next, focus) => { db.setSecret(slot(page), next); view.redraw(); if (focus) { const el = document.querySelector(`[data-card="${focus[0]}"] [data-do="${focus[1]}"]`); if (el && !el.disabled) el.focus(); } };
  let held = '';
  const drop = (zone, before) => ({ ondragover: e => { if (held) { e.preventDefault(); e.stopPropagation(); } }, ondrop: e => { if (!held) return; e.preventDefault(); e.stopPropagation(); save(place(cur, held, zone, before)); } });
  const tile = (id, zone) => {
    const c = cards[id], order = zones.flatMap(z => cur[z]), off = zone === 'off', edge = by => !off && (by < 0 ? order[0] === id && zone === zones[0] : order[order.length - 1] === id && zone === zones[zones.length - 1]);
    const step = (by, name, mark) => btn(mark, () => save(nudge(cur, id, by, zones), [id, name]), 'small', { 'data-do': name, 'aria-label': `Move ${c.name} ${name}`, disabled: edge(by) });
    return h('li', { class: 'tile' + (off ? ' off' : ''), 'data-card': id, draggable: two ? 'true' : null, ondragstart: e => { held = id; e.dataTransfer.setData('text/plain', c.name); e.dataTransfer.effectAllowed = 'move'; }, ondragend: () => { held = ''; }, ...drop(zone, id) },
      h('span', { class: 'l' }, two && h('span', { class: 'grip', 'aria-hidden': 'true' }, '\u22ee\u22ee'), c.name),
      off ? btn('Show', () => save(place(cur, id, two ? c.zone || 'left' : 'top'), [id, 'hide']), 'small', { 'aria-label': `Show ${c.name}` }) : [two && h('select', { 'data-do': 'zone', 'aria-label': `Where ${c.name} goes`, onchange: e => save(place(cur, id, e.target.value), [id, 'zone']) }, Object.keys(ZONES).map(z => h('option', { value: z, selected: z === zone }, z[0].toUpperCase() + z.slice(1)))), step(-1, 'up', '\u2191'), step(1, 'down', '\u2193'), btn('Hide', () => save(place(cur, id, 'off')), 'small', { 'data-do': 'hide', 'aria-label': `Hide ${c.name}` })]);
  };
  const box = (zone, name, cls) => h('section', { class: 'panel zone ' + cls, ...drop(zone) }, h('h2', null, name), cur[zone].length ? h('ul', { class: 'rows' }, cur[zone].map(id => tile(id, zone))) : h('p', { class: 'soft' }, zone === 'off' ? 'Nothing is hidden.' : 'Empty. Drop a card here.'));
  return h('div', null, head(`Arrange ${title}`, btn('Done', () => { view.arrange = ''; view.redraw(); window.scrollTo(0, 0); }, 'main small')),
    h('section', { class: 'panel' }, h('p', { class: 'prose' }, `${two ? 'Drag a card, or use its buttons.' : 'Move, hide or show each card.'} This is saved for this device only, so your phone, your laptop and anyone else's can each look different.`), h('p', { class: 'soft prose gap' }, 'A card with nothing to say stays out of sight until it has something.'),
      h('div', { class: 'btns' }, btn('Put it back as it was', () => { const was = db.secret(slot(page)); db.setSecret(slot(page), null); view.redraw(); toast('Back to the first layout', 'Undo', () => { db.setSecret(slot(page), was); view.redraw(); }); }))),
    two ? [box('top', ZONES.top, ''), h('div', { class: 'cols' }, box('left', ZONES.left, ''), box('right', ZONES.right, '')), box('bottom', ZONES.bottom, '')] : box('top', 'Showing', ''), box('off', 'Hidden', 'hid'));
}
