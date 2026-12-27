// One series per chart, one axis, drawn in SVG. Every chart has a table under it with the same numbers.
import { h, svg } from './parts.js';
import { usd } from '../core/money.js';
import { fullDate, monthYear, shortDate } from '../core/dates.js';

const short = c => { const v = Math.abs(c) / 100, s = v >= 1e6 ? (v / 1e6).toFixed(v < 1e7 ? 1 : 0) + 'M' : v >= 1e4 ? Math.round(v / 1e3) + 'K' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : Math.round(v); return (c < 0 ? '-$' : '$') + s; };
function ticks(lo, hi) {
  const raw = (hi - lo) / 4 || 1, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(k => k * mag).find(s => s >= raw), out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}
const table = (heads, body) => h('details', null, h('summary', null, 'Show the numbers'), h('table', null, h('thead', null, h('tr', null, h('th', null, heads[0]), h('th', { class: 'n' }, heads[1]))), h('tbody', null, body.map(([a, b]) => h('tr', null, h('td', null, a), h('td', { class: 'n' }, usd(b, true)))))));

// points: [{ date, v }]. zero keeps the zero line in view, for balances where running out matters.
export function lineChart(points, { label, zero, mark, half } = {}) {
  if (points.length < 2) return h('p', { class: 'soft' }, 'The chart appears once there are a few days to show.');
  // Drawn close to its real width, so the words stay the same size on a phone and a desktop.
  const W = Math.max(300, Math.min(1000, (window.innerWidth < 900 ? window.innerWidth - 32 : Math.min(1030, window.innerWidth - 270) / (half ? 2 : 1) - 48))), H = W < 500 ? 190 : 240, L = 52, R = 14, T = 16, B = 26, vs = points.map(p => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (zero) lo = Math.min(0, lo);
  const pad = (hi - lo || Math.abs(hi) || 100) * 0.08; hi += pad; if (!(zero && lo === 0)) lo -= pad;
  const x = i => L + (W - L - R) * i / (points.length - 1), y = v => T + (H - T - B) * (hi - v) / (hi - lo);
  // Wide series are thinned to about two points a pixel; the shape does not change.
  const step = Math.max(1, Math.floor(points.length / 640)), use = points.map((p, i) => i).filter(i => i % step === 0 || i === points.length - 1);
  const dot = svg('circle', { r: 5, fill: 'var(--bar)', stroke: 'var(--card)', 'stroke-width': 2 }), rule = svg('line', { y1: T, y2: H - B, stroke: 'var(--edge)', 'stroke-width': 1, visibility: 'hidden' });
  const tip = h('div', { class: 'tip', hidden: true }), last = points.length - 1;
  const at = i => { dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(points[i].v)); };
  at(last);
  const show = i => { at(i); rule.setAttribute('x1', x(i)); rule.setAttribute('x2', x(i)); rule.setAttribute('visibility', 'visible'); tip.hidden = false; tip.textContent = `${fullDate(points[i].date)}: ${usd(points[i].v, true)}`; tip.style.left = Math.min(82, Math.max(18, x(i) / W * 100)) + '%'; };
  const hide = () => { at(last); rule.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  let cur = last;
  const pic = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0, 'aria-label': `${label}. From ${usd(points[0].v, true)} on ${fullDate(points[0].date)} to ${usd(points[last].v, true)} on ${fullDate(points[last].date)}. Use the arrow keys to read each day.` },
    ticks(lo, hi).map(v => [svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: v === 0 ? 'var(--edge)' : 'var(--line)' }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, short(v))]),
    svg('polyline', { points: use.map(i => x(i).toFixed(1) + ',' + y(points[i].v).toFixed(1)).join(' '), fill: 'none', stroke: 'var(--bar)', 'stroke-width': 2, 'stroke-linejoin': 'round' }),
    mark != null && svg('text', { x: Math.min(W - 60, Math.max(L + 40, x(mark))), y: Math.min(H - B - 4, y(points[mark].v) + 18), 'text-anchor': 'middle', class: 'v' }, 'Low ' + short(points[mark].v)),
    [0, 0.5, 1].map(f => { const i = Math.round(f * last); return svg('text', { x: x(i), y: H - 6, 'text-anchor': f === 0 ? 'start' : f === 1 ? 'end' : 'middle' }, last > 300 ? monthYear(points[i].date) : shortDate(points[i].date)); }), rule, dot);
  const from = e => { const b = pic.getBoundingClientRect(); cur = Math.max(0, Math.min(last, Math.round(((e.clientX - b.left) / b.width * W - L) / (W - L - R) * last))); show(cur); };
  pic.addEventListener('pointermove', from); pic.addEventListener('pointerdown', from); pic.addEventListener('pointerleave', hide); pic.addEventListener('blur', hide);
  pic.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1, Home: -1e6, End: 1e6 }[e.key]; if (!d) return; e.preventDefault(); cur = Math.max(0, Math.min(last, cur + d * (last > 120 ? 7 : 1))); show(cur); });
  const each = Math.max(1, Math.ceil(points.length / 60));
  return h('div', null, h('div', { class: 'chart' }, pic, tip), table(['Date', 'Amount'], points.filter((_, i) => i % each === 0 || i === last).reverse().map(p => [fullDate(p.date), p.v])));
}

// items: [{ name, v }]. Horizontal bars with the figure at the end of each.
export function barList(items) {
  const max = Math.max(1, ...items.map(i => i.v));
  return h('ul', { class: 'rows' }, items.map(i => h('li', { class: 'row' }, h('span', { class: 'l' }, i.name, h('div', { class: 'track', 'aria-hidden': 'true', style: 'background:none' }, h('i', { style: `width:${Math.max(0, i.v) / max * 100}%;border-radius:0 4px 4px 0` }))), h('span', { class: 'r' }, usd(i.v, true)))));
}
