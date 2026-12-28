// One series per chart, one axis, drawn in SVG. Every chart has a table under it with the same numbers.
import { h, svg } from './parts.js';
import { usd } from '../core/money.js';
import { fullDate, longMonth, monthYear, shortDate } from '../core/dates.js';

const short = c => { const v = Math.abs(c) / 100, s = v >= 1e6 ? (v / 1e6).toFixed(v < 1e7 ? 1 : 0) + 'M' : v >= 1e4 ? Math.round(v / 1e3) + 'K' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : Math.round(v); return (c < 0 ? '-$' : '$') + s; };
function ticks(lo, hi) {
  const raw = (hi - lo) / 4 || 1, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map(k => k * mag).find(s => s >= raw), out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}
// Half is for charts that sit side by side on a laptop.
const width = half => Math.max(300, Math.min(1000, (window.innerWidth < 900 ? window.innerWidth - 32 : Math.min(1030, window.innerWidth - 270) / (half ? 2 : 1) - 48)));
const table = (heads, body) => h('details', null, h('summary', null, 'Show the numbers'), h('table', null, h('thead', null, h('tr', null, h('th', null, heads[0]), h('th', { class: 'n' }, heads[1]))), h('tbody', null, body.map(([a, b]) => h('tr', null, h('td', null, a), h('td', { class: 'n' }, usd(b, true)))))));

// points: [{ date, v }]. zero keeps the zero line in view, for balances where running out matters.
export function lineChart(points, { label, zero, mark, half } = {}) {
  if (points.length < 2) return h('p', { class: 'soft' }, 'The chart appears once there are a few days to show.');
  // Drawn close to its real width, so the words stay the same size on a phone and a desktop.
  const W = width(half), H = W < 500 ? 190 : 240, L = 52, R = 14, T = 16, B = 26, vs = points.map(p => p.v);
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
  return h('ul', { class: 'rows' }, items.map(i => h('li', { class: 'row' }, h('span', { class: 'l' }, i.href ? h('a', { class: 'tall', href: i.href }, i.name) : i.name, h('div', { class: 'track', 'aria-hidden': 'true', style: 'background:none' }, h('i', { style: `width:${Math.max(0, i.v) / max * 100}%;border-radius:0 4px 4px 0` }))), h('span', { class: 'r' }, usd(i.v, true)))));
}

// months: [{ month, a, b }]. One or two columns for each month, with the figures for one month shown on hover, tap or arrow keys.
export function columns(months, { label, names, half }) {
  const two = names.length > 1, W = width(half), H = W < 500 ? 200 : 230, L = 52, R = 6, T = 14, B = 26, hi = Math.max(100, ...months.flatMap(m => [m.a, two ? m.b : 0])) * 1.06, y = v => T + (H - T - B) * (1 - Math.max(0, v) / hi);
  const step = (W - L - R) / months.length, bar = Math.min(two ? 18 : 30, (step - (two ? 2 : 0)) * (two ? 0.4 : 0.62)), mid = i => L + step * (i + 0.5), fill = ['var(--bar)', 'var(--two)'];
  const col = (x, v, c) => { const top = y(v), r = Math.min(4, bar / 2, H - B - top); return v > 0 && svg('path', { d: `M${x},${H - B}V${top + r}Q${x},${top} ${x + r},${top}H${x + bar - r}Q${x + bar},${top} ${x + bar},${top + r}V${H - B}Z`, fill: c }); };
  const say = m => `${longMonth(m.month)}: ${two ? `${usd(m.a, true)} ${names[0].toLowerCase()}, ${usd(m.b, true)} ${names[1].toLowerCase()}` : usd(m.a, true)}`;
  const tip = h('div', { class: 'tip', hidden: true }), glow = svg('rect', { y: T, height: H - T - B, width: step, fill: 'var(--track)', opacity: 0.6, visibility: 'hidden' }), last = months.length - 1;
  let cur = last;
  const show = i => { cur = i; glow.setAttribute('x', L + step * i); glow.setAttribute('visibility', 'visible'); tip.hidden = false; tip.textContent = say(months[i]); tip.style.left = Math.min(74, Math.max(26, mid(i) / W * 100)) + '%'; }, hide = () => { tip.hidden = true; glow.setAttribute('visibility', 'hidden'); };
  const every = months.length < 7 ? 1 : W < 500 ? 3 : months.length > 12 ? 2 : W < 560 ? 2 : 1;
  const pic = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0, 'aria-label': `${label}. ${say(months[last])}. Use the arrow keys to read each month.` }, glow,
    ticks(0, hi).map(v => [svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: v === 0 ? 'var(--edge)' : 'var(--line)' }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, short(v))]),
    months.map((m, i) => (two ? [col(mid(i) - bar - 1, m.a, fill[0]), col(mid(i) + 1, m.b, fill[1])] : col(mid(i) - bar / 2, m.a, fill[0]))),
    months.map((m, i) => (last - i) % every === 0 && svg('text', { x: mid(i), y: H - 6, 'text-anchor': 'middle' }, monthYear(m.month + '-01').slice(0, 3))));
  const from = e => { const b = pic.getBoundingClientRect(); show(Math.max(0, Math.min(last, Math.floor(((e.clientX - b.left) / b.width * W - L) / step)))); };
  pic.addEventListener('pointermove', from); pic.addEventListener('pointerdown', from); pic.addEventListener('pointerleave', hide); pic.addEventListener('blur', hide);
  pic.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1, Home: -99, End: 99 }[e.key]; if (d) { e.preventDefault(); show(Math.max(0, Math.min(last, cur + d))); } });
  return h('div', null, two && h('div', { class: 'legend' }, names.map((n, i) => h('span', null, h('i', { style: `background:${fill[i]}` }), n))), h('div', { class: 'chart' }, pic, tip),
    h('details', null, h('summary', null, 'Show the numbers'), h('table', null, h('thead', null, h('tr', null, h('th', null, 'Month'), names.map(n => h('th', { class: 'n' }, n)))), h('tbody', null, months.slice().reverse().map(m => h('tr', null, h('td', null, monthYear(m.month + '-01')), h('td', { class: 'n' }, usd(m.a, true)), two && h('td', { class: 'n' }, usd(m.b, true))))))));
}

// now and was: running totals for each day of a month. The month before is drawn as a quiet dashed line behind this one.
export function paceChart(now, was, { label, names, half }) {
  const W = width(half), H = W < 500 ? 190 : 230, L = 52, R = 14, T = 14, B = 26, days = Math.max(28, now.length, was.length), hi = Math.max(100, ...now, ...was) * 1.06, x = i => L + (W - L - R) * i / (days - 1), y = v => T + (H - T - B) * (1 - Math.max(0, v) / hi);
  const line = (list, more) => svg('polyline', { points: list.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), fill: 'none', 'stroke-linejoin': 'round', ...more }), end = now.length - 1;
  const say = i => `Day ${i + 1}: ${i <= end ? usd(now[i], true) : 'not yet'}, ${usd(was[Math.min(i, was.length - 1)] || 0, true)} last month`;
  const tip = h('div', { class: 'tip', hidden: true }), rule = svg('line', { y1: T, y2: H - B, stroke: 'var(--edge)', visibility: 'hidden' }); let cur = end;
  const show = i => { cur = i; rule.setAttribute('x1', x(i)); rule.setAttribute('x2', x(i)); rule.setAttribute('visibility', 'visible'); tip.hidden = false; tip.textContent = say(i); tip.style.left = Math.min(72, Math.max(28, x(i) / W * 100)) + '%'; }, hide = () => { tip.hidden = true; rule.setAttribute('visibility', 'hidden'); };
  const pic = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0, 'aria-label': `${label}. ${say(end)}. Use the arrow keys to read each day.` },
    ticks(0, hi).map(v => [svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: v === 0 ? 'var(--edge)' : 'var(--line)' }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, short(v))]),
    was.length > 1 && line(was, { stroke: 'var(--edge)', 'stroke-width': 2, 'stroke-dasharray': '5 5' }), line(now, { stroke: 'var(--bar)', 'stroke-width': 2.5 }), svg('circle', { cx: x(end), cy: y(now[end]), r: 5, fill: 'var(--bar)', stroke: 'var(--card)', 'stroke-width': 2 }),
    [1, 8, 15, 22, 29].filter(d => d <= days).map(d => svg('text', { x: x(d - 1), y: H - 6, 'text-anchor': 'middle' }, String(d))), rule);
  const from = e => { const b = pic.getBoundingClientRect(); show(Math.max(0, Math.min(days - 1, Math.round(((e.clientX - b.left) / b.width * W - L) / (W - L - R) * (days - 1))))); };
  pic.addEventListener('pointermove', from); pic.addEventListener('pointerdown', from); pic.addEventListener('pointerleave', hide); pic.addEventListener('blur', hide);
  pic.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1, Home: -99, End: 99 }[e.key]; if (d) { e.preventDefault(); show(Math.max(0, Math.min(days - 1, cur + d))); } });
  return h('div', null, h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--bar)' }), names[0]), h('span', null, h('i', { class: 'dash' }), names[1])), h('div', { class: 'chart' }, pic, tip),
    h('details', null, h('summary', null, 'Show the numbers'), h('table', null, h('thead', null, h('tr', null, h('th', null, 'Day'), names.map(n => h('th', { class: 'n' }, n)))), h('tbody', null, Array.from({ length: days }, (_, i) => i).filter(i => i % 7 === 0 || i === end || i === days - 1).map(i => h('tr', null, h('td', null, String(i + 1)), h('td', { class: 'n' }, i <= end ? usd(now[i], true) : ''), h('td', { class: 'n' }, i < was.length ? usd(was[i], true) : '')))))));
}
