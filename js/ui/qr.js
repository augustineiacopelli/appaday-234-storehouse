// Draws a QR code on this device, so an invite is never sent to a picture service.
// Byte mode, error correction M, versions 1 to 10, which is up to 213 characters.
import { svg } from './parts.js';

const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26]; // correction bytes in each block, by version
const BLOCKS = [0, [1, 16, 0, 0], [1, 28, 0, 0], [1, 44, 0, 0], [2, 32, 0, 0], [2, 43, 0, 0], [4, 27, 0, 0], [4, 31, 0, 0], [2, 38, 2, 39], [3, 36, 2, 37], [4, 43, 1, 44]];
const ALIGN = [0, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
const room = v => BLOCKS[v][0] * BLOCKS[v][1] + BLOCKS[v][2] * BLOCKS[v][3];

const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function correction(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) g = [...g, 0].map((c, j) => c ^ (j ? times(g[j - 1], EXP[i]) : 0));
  const r = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const c = r[i]; if (c) g.forEach((q, j) => { r[i + j] ^= times(q, c); }); }
  return r.slice(data.length);
}

function codewords(bytes, v) {
  const bits = [], add = (value, n) => { for (let k = n - 1; k >= 0; k--) bits.push((value >>> k) & 1); };
  add(4, 4); add(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => add(b, 8)); add(0, Math.min(4, room(v) * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < room(v); i++) data.push(i % 2 ? 0x11 : 0xec);
  const [n1, len1, n2, len2] = BLOCKS[v], blocks = []; let at = 0;
  for (let i = 0; i < n1 + n2; i++) { const len = i < n1 ? len1 : len2; blocks.push(data.slice(at, at + len)); at += len; }
  const weave = list => { const out = []; for (let i = 0; i < Math.max(...list.map(b => b.length)); i++) list.forEach(b => { if (i < b.length) out.push(b[i]); }); return out; };
  return [...weave(blocks), ...weave(blocks.map(b => correction(b, EC[v])))];
}

// How hard a pattern would be to scan. The mask with the lowest score wins.
function penalty(M) {
  const n = M.length; let p = 0, dark = 0;
  for (const cell of [(a, b) => M[a][b], (a, b) => M[b][a]]) for (let a = 0; a < n; a++) {
    let run = 0, s = '';
    for (let b = 0; b < n; b++) { s += cell(a, b) ? 1 : 0; run = b && s[b] === s[b - 1] ? run + 1 : 1; if (run === 5) p += 3; else if (run > 5) p++; }
    s = `0000${s}0000`; for (let i = s.indexOf('1011101'); i >= 0; i = s.indexOf('1011101', i + 1)) if (s.slice(i - 4, i) === '0000' || s.slice(i + 7, i + 11) === '0000') p += 40;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const c = M[y][x]; if (c) dark++; if (y && x && c === M[y - 1][x] && c === M[y][x - 1] && c === M[y - 1][x - 1]) p += 3; }
  return p + 10 * Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5);
}

// The squares as rows of true and false, or null when the text is too long.
export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)]; let v = 1;
  while (v <= 10 && room(v) - (v < 10 ? 2 : 3) < bytes.length) v++;
  if (v > 10) return null;
  const n = 17 + 4 * v, M = Array.from({ length: n }, () => Array(n).fill(false)), fixed = M.map(r => r.slice()), words = codewords(bytes, v);
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) { M[y][x] = !!on; fixed[y][x] = true; } };
  const square = (cx, cy, size, light) => { for (let y = -size; y <= size; y++) for (let x = -size; x <= size; x++) set(cx + x, cy + y, !light.includes(Math.max(Math.abs(x), Math.abs(y)))); };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  square(3, 3, 4, [2, 4]); square(n - 4, 3, 4, [2, 4]); square(3, n - 4, 4, [2, 4]);
  const spots = ALIGN[v], end = spots[spots.length - 1];
  for (const x of spots) for (const y of spots) if (!(x === 6 && y === 6 || x === 6 && y === end || x === end && y === 6)) square(x, y, 2, [1]);
  const format = mask => {
    let rem = mask; for (let k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((mask << 10) | rem) ^ 0x5412;
    for (let k = 0; k < 15; k++) {
      const on = (bits >>> k) & 1;
      if (k < 8) { set(8, k < 6 ? k : k + 1, on); set(n - 1 - k, 8, on); } else { set(k === 8 ? 7 : 14 - k, 8, on); set(8, n - 15 + k, on); }
    }
    set(8, n - 8, true);
  };
  format(0);
  if (v >= 7) {
    let rem = v; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    for (let i = 0; i < 18; i++) { const on = (((v << 12) | rem) >>> i) & 1, a = n - 11 + i % 3, b = Math.floor(i / 3); set(a, b, on); set(b, a, on); }
  }
  // The data snakes up and down in pairs of columns, stepping over the timing column.
  let k = 0;
  for (let right = n - 1; right >= 1; right -= right === 8 ? 3 : 2) for (let i = 0; i < n; i++) for (const x of [right, right - 1]) {
    const y = (right > 6 ? right : right + 1) & 2 ? i : n - 1 - i;
    if (!fixed[y][x] && k < words.length * 8) { M[y][x] = !!((words[k >>> 3] >>> (7 - (k & 7))) & 1); k++; }
  }
  const flip = m => M.forEach((r, y) => r.forEach((c, x) => { if (!fixed[y][x] && !MASKS[m](x, y)) r[x] = !c; }));
  const scores = MASKS.map((_, m) => { flip(m); format(m); const p = penalty(M); flip(m); return p; }), best = scores.indexOf(Math.min(...scores));
  flip(best); format(best);
  return M;
}

// Always black on white with a wide edge, in dark mode too, because that is what cameras read best.
export function qrPicture(text, label) {
  const M = qr(text); if (!M) return null;
  const n = M.length + 8, d = M.map((r, y) => r.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('');
  return svg('svg', { class: 'qr', viewBox: `0 0 ${n} ${n}`, role: 'img', 'aria-label': label, 'shape-rendering': 'crispEdges' }, svg('rect', { width: n, height: n, fill: '#fff' }), svg('path', { d, fill: '#000' }));
}
