// The small set of pieces every screen is built from. Text always goes in as text, never as markup.
import { usd, toCents, plain } from '../core/money.js';

const put = (el, kids) => { for (const k of kids.flat(Infinity)) if (k != null && k !== false && k !== '') el.append(k); return el; };
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'htmlFor') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  return put(el, kids);
}
export function svg(tag, props, ...kids) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in props) if (props[k] != null) el.setAttribute(k, props[k]);
  return put(el, kids);
}
// Outline icons, 24 by 24.
const PATHS = {
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z', activity: 'M4 6h16M4 12h16M4 18h10', budget: 'M5 20V10M12 20V4M19 20v-7', accounts: 'M3 9l9-5 9 5zM5 9v8M10 9v8M14 9v8M19 9v8M3 20h18', more: 'M5 12h.01M12 12h.01M19 12h.01',
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1',
  lock: 'M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11', close: 'M6 6l12 12M18 6 6 18'
};
// The same picture as the app's icon, in its own colors whatever the theme. The drawing is "warehouse" from Lucide (ISC license).
export const logo = () => svg('svg', { viewBox: '0 0 36 36', width: 36, height: 36, 'aria-hidden': 'true' }, svg('rect', { width: 36, height: 36, rx: 8, fill: '#289664' }),
  svg('path', { transform: 'translate(6.6 6) scale(.95)', fill: 'none', stroke: '#fff', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d: 'M18 21V10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v11M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 1.132-1.803l7.95-3.974a2 2 0 0 1 1.837 0l7.948 3.974A2 2 0 0 1 22 8zM6 13h12M6 17h12' }));
export const icon = name => svg('svg', { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor', 'stroke-width': name === 'more' ? 3.4 : 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, svg('path', { d: PATHS[name] }));

export const money = (c, whole) => h('span', { class: c > 0 ? 'in' : null }, (c > 0 ? '+' : '') + usd(c, whole));
export const btn = (label, onclick, kind = '', props) => h('button', { type: 'button', class: ('btn ' + kind).trim(), onclick, ...props }, label);
export const linkBtn = (label, onclick, props) => h('button', { type: 'button', class: 'link', onclick, ...props }, label);
export const go = (label, href, kind = '') => h('a', { class: ('btn ' + kind).trim(), href }, label);
// A "?" beside something, which opens a short explanation under it. It is a button, so a tap, a click and the keyboard
// all work, and the words stay open while the person reads and types.
let made = 0;
export function asked(el, name, text) {
  const id = 'help-' + (++made), note = h('p', { class: 'help', id, hidden: true }, text);
  const q = h('button', { type: 'button', class: 'q', title: 'What is this?', 'aria-expanded': 'false', 'aria-controls': id, onclick: () => { note.hidden = !note.hidden; q.setAttribute('aria-expanded', String(!note.hidden)); } }, h('i', { 'aria-hidden': 'true' }, '?'), h('span', { class: 'sr' }, 'About ' + name));
  return h('div', { class: 'ask' }, h('div', { class: 'askrow' }, el, q), note);
}
export const askedTitle = (title, text) => asked(h('h2', null, title), title, text);
// title: words, or [words, explanation]
export const panel = (title, note, ...kids) => h('section', { class: 'panel' }, title && (Array.isArray(title) ? askedTitle(...title) : h('h2', null, title)), note && h('p', { class: 'soft prose' }, note), kids);
export const row = (left, right, sub, cls = '') => h('li', { class: ('row ' + cls).trim() }, h('span', { class: 'l' }, left, sub && h('span', { class: 'soft' }, sub)), right != null && h('span', { class: 'r' }, right));
export const openRow = (left, right, sub, onclick, props) => h('li', null, h('button', { type: 'button', class: 'row', onclick, ...props }, h('span', { class: 'l' }, left, sub && h('span', { class: 'soft' }, sub)), right != null && h('span', { class: 'r' }, right)));
export const rows = (...kids) => h('ul', { class: 'rows' }, kids);
export const head = (title, ...side) => h('div', { class: 'head' }, h('h1', { tabindex: '-1' }, title), side);
export const crumbs = (label, href) => h('p', { class: 'crumbs' }, h('a', { href }, '\u2190 ' + label));
export const seg = (label, options, value, onpick) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, Object.entries(options).map(([k, v]) => h('button', { type: 'button', 'aria-pressed': String(k === value), onclick: () => onpick(k) }, v)));
// Words beside every bar say over or left, so color is never the only sign.
export function meter(spent, budget) {
  const full = Math.max(spent, budget, 1), a = Math.max(0, Math.min(spent, budget)) / full * 100, over = spent > budget;
  return h('div', { class: 'track', 'aria-hidden': 'true' }, h('i', { style: `width:${a}%` }), over && h('i', { class: 'over', style: `flex:1` }));
}

// ---------- fields ----------
// spec: { k, label, type, options, hint, help, required, min, show(values), props }
// A hint may be a function of the form's values, for words that depend on another field.
// type: text, money (cents), percent, number, date, select, check, area, email, password
export function field(spec, value, onchange) {
  const { k, label, type = 'text', options, hint, help } = spec, common = { name: k, 'aria-describedby': hint ? 'h-' + k : null, ...spec.props };
  let el;
  if (type === 'select') el = h('select', common, optionList(options, value));
  else if (type === 'area') el = h('textarea', { ...common, value: value || '' });
  else if (type === 'check') el = h('input', { type: 'checkbox', ...common, checked: !!value });
  else el = h('input', { type: { money: 'text', percent: 'text', number: 'text' }[type] || type, inputmode: { money: 'decimal', percent: 'decimal', number: 'numeric' }[type], class: type === 'money' ? 'money' : null, autocomplete: 'off', ...common,
    value: type === 'money' ? plain(value) : value == null ? '' : String(value) });
  if (onchange) el.addEventListener(type === 'select' || type === 'check' || type === 'date' ? 'change' : 'input', () => onchange(el));
  const tip = hint && h('span', { class: 'hint', id: 'h-' + k }, typeof hint === 'function' ? '' : hint);
  const ticked = type === 'check' && h('label', { class: 'tick' }, el, h('span', null, label));
  if (help && !ticked) el.id = 'field-' + (++made);
  const wrap = ticked ? h('div', { class: 'f' }, help ? asked(ticked, label, help) : ticked, tip) : help ? h('div', { class: 'f' }, asked(h('label', { class: 'lab', htmlFor: el.id }, h('span', null, label)), label, help), el, tip) : h('div', { class: 'f' }, h('label', { class: 'lab' }, h('span', null, label), el), tip);
  return { wrap, el, spec, tip, read() {
    const v = el.value.trim();
    if (type === 'check') return { value: el.checked };
    if (!v) return spec.required ? { error: spec.missing || `Fill in ${label.toLowerCase()}.` } : { value: type === 'money' || type === 'percent' || type === 'number' ? null : '' };
    if (type === 'money') { const c = toCents(v); return c === null || c < 0 && !spec.negative ? { error: `${label} should be an amount, like 45.10.` } : { value: c }; }
    if (type === 'percent' || type === 'number') { const n = Number(v.replace(/[%,]/g, '')); return Number.isFinite(n) && n >= (spec.min || 0) && n <= (spec.max || 1e6) ? { value: n } : { error: `${label} should be a number${spec.max ? ` from ${spec.min || 0} to ${spec.max}` : ''}.` }; }
    return { value: v };
  } };
}
// options: { value: label } or [[value, label]] or [{ group, items: [[value, label]] }]
export function optionList(options, value) {
  const one = ([v, l]) => { const o = h('option', { value: v }, l); if (String(v) === String(value == null ? '' : value)) o.selected = true; return o; };
  return (Array.isArray(options) ? options : Object.entries(options)).map(o => (o.items ? h('optgroup', { label: o.group }, o.items.map(one)) : one(o)));
}

// ---------- dialogs ----------
export function dialog(title, body, { onclose } = {}) {
  const box = h('dialog', { 'aria-label': title }), close = () => box.close();
  const top = h('div', { class: 'dhead' }, h('h2', null, title), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: close }, icon('close')));
  const inner = typeof body === 'function' ? body(close) : body;
  if (inner.tagName === 'FORM') { inner.prepend(top); box.append(inner); } else box.append(h('div', { class: 'in-box' }, top, inner));
  box.addEventListener('click', e => { if (e.target === box && !box.querySelector('form')) close(); });
  box.addEventListener('close', () => { box.parentNode.removeChild(box); if (onclose) onclose(); document.dispatchEvent(new Event('dialogclosed')); });
  document.body.append(box); box.showModal();
  return { close, box };
}
// A form in a dialog. preview gets the values as they are typed and returns what to show under the fields. onsave gets the values and may return an error message. extra adds buttons beside Save.
export function editor(title, fields, values, onsave, { save = 'Save', preview, remove, removeLabel = 'Delete', intro, extra } = {}) {
  return dialog(title, close => {
    const cur = { ...values }, err = h('p', { class: 'error', role: 'alert', hidden: true });
    const made = fields.map(f => field(f, values[f.k], el => { cur[f.k] = f.type === 'check' ? el.checked : el.value; show(); }));
    const show = () => { made.forEach(m => { if (m.spec.show) m.wrap.hidden = !m.spec.show(cur); if (typeof m.spec.hint === 'function') m.tip.textContent = m.spec.hint(cur); }); if (preview) { clearTimeout(later); later = setTimeout(look, 200); } };
    const seen = h('div', { class: 'preview', 'aria-live': 'polite' });
    let later = 0;
    const look = () => { const v = {}; for (const m of made) if (!m.wrap.hidden) v[m.spec.k] = m.read().value; seen.replaceChildren(preview(v)); };
    const fail = m => { err.textContent = m; err.hidden = false; };
    const form = h('form', { novalidate: true, class: 'stack', onsubmit: async e => {
      e.preventDefault(); err.hidden = true;
      const out = {};
      for (const m of made) { if (m.wrap.hidden) continue; const r = m.read(); if (r.error) { fail(r.error); m.el.focus(); return; } out[m.spec.k] = r.value; }
      const problem = await onsave(out);
      if (problem) fail(problem); else close();
    } }, intro && h('p', { class: 'soft' }, intro), made.map(m => m.wrap), preview && seen, err, h('div', { class: 'btns' }, h('button', { class: 'btn main' }, save), extra && extra(close, made), remove && btn(removeLabel, () => { close(); remove(); }, 'danger')));
    show(); if (preview) { clearTimeout(later); look(); }
    return form;
  });
}
export function ask(title, text, yes, onyes, danger) {
  dialog(title, close => h('div', { class: 'stack' }, typeof text === 'string' ? h('p', null, text) : text, h('div', { class: 'btns' }, btn(yes, () => { close(); onyes(); }, danger ? 'danger' : 'main'), btn('Cancel', close))));
}
let toastTimer = 0;
// action: one label with what it does, or a list of [label, what it does].
export function toast(text, action, onaction) {
  const acts = Array.isArray(action) ? action : action ? [[action, onaction]] : [];
  document.querySelectorAll('.toast').forEach(t => t.parentNode.removeChild(t));
  const t = h('div', { class: 'toast', role: 'status' }, h('span', null, text), acts.length > 0 && h('div', null, acts.map(([label, act]) => btnIn(label, () => { gone(); act(); }))));
  const gone = () => { if (t.parentNode) t.parentNode.removeChild(t); };
  document.body.append(t); clearTimeout(toastTimer); toastTimer = setTimeout(gone, acts.length > 1 ? 12000 : acts.length ? 8000 : 4000);
}
const btnIn = (label, onclick) => h('button', { type: 'button', onclick }, label);

export function download(name, content, type = 'text/plain') {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type })), a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.parentNode.removeChild(a); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
// An iPhone keeps a Home Screen app's data apart from Safari's, and a link always opens in the browser.
export const onHomeScreen = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export async function copy(text, done = 'Copied') { try { await navigator.clipboard.writeText(text); toast(done); return true; } catch (e) { toast('Copying is blocked here. Select the text and copy it yourself.'); return false; } }
export function pickFile(accept, onfile, many) {
  const i = h('input', { type: 'file', accept, multiple: !!many, class: 'sr', 'aria-label': 'Choose a file' });
  i.addEventListener('change', () => { const f = [...i.files]; if (i.parentNode) i.parentNode.removeChild(i); if (f.length) onfile(many ? f : f[0]); });
  document.body.append(i); i.click();
}
