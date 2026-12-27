// Colors. One accent makes a whole set for light and one for dark, and each text color is moved until it is easy to read.
// The choice is kept on this device in the clear, because the lock screen wears it too. It says nothing about money.
const KEY = 'appaday-234-look';
export const THEMES = [['Storehouse green', ''], ['Lake blue', '#1f5f9e'], ['Teal', '#0a7a70'], ['Plum', '#74408f'], ['Gold', '#8a6410'], ['Slate', '#4c5a67'], ['Rose', '#a83a62']];

// ---------- color math: hex to OKLCH and back ----------
const lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), gam = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const rgb = hex => [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
function toLch(hex) {
  const [r, g, b] = rgb(hex), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, k = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { c: Math.hypot(a, k), h: (Math.atan2(k, a) * 180 / Math.PI + 360) % 360 };
}
function hex(L, c, h) {
  // A color the screen cannot show loses strength until it can.
  for (let k = c; ; k = Math.max(0, k - 0.004)) {
    const a = k * Math.cos(h * Math.PI / 180), b = k * Math.sin(h * Math.PI / 180), l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (!k || v.every(x => x > -0.001 && x < 1.001)) return '#' + v.map(x => Math.round(Math.min(1, Math.max(0, gam(Math.max(0, x)))) * 255).toString(16).padStart(2, '0')).join('');
  }
}
const light = x => { const [r, g, b] = rgb(x); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Moves lightness by step until the color stands out enough from every surface it is used on.
const until = (L, step, c, h, on, want) => { let x = hex(L, c, h); for (let i = 0; i < 90 && on.some(s => contrast(x, s) < want); i++) x = hex(L = Math.min(1, Math.max(0, L + step)), c, h); return x; };
const apart = (a, b) => Math.abs((a - b + 540) % 360 - 180);

export function palette(accent, dark) {
  const { c: chroma, h } = toLch(accent), c = Math.min(chroma, 0.15), t = Math.min(1, chroma / 0.08), n = (L, k) => hex(L, k * t, h);
  // Red means over plan. An accent near it colors the frame, and the bars turn to a quiet gray.
  const near = chroma > 0.04 && apart(h, 27) < 48, bc = near ? 0.02 : Math.max(0.02, c), bh = near ? 250 : h, blue = !near && chroma > 0.04 && apart(h, 262) > 75, two = blue ? [0.16, 262] : [0.15, 65];
  if (dark) {
    const page = n(0.19, 0.012), card = n(0.245, 0.016), field = n(0.205, 0.013), pick = n(0.33, 0.045), deep = until(0.34, -0.01, Math.min(c, 0.08), h, ['#ffffff'], 7), all = [page, card, field, pick];
    return { page, card, field, pick, deep, ink: until(0.94, 0.01, 0.01 * t, h, all, 7), soft: until(0.75, 0.01, 0.02 * t, h, all, 4.5), line: n(0.33, 0.018), 'on-deep': '#ffffff', 'on-deep-soft': until(0.84, 0.01, 0.035 * t, h, [deep], 4.5), bar: until(0.66, 0.01, bc, bh, [card], 3.2), two: until(near ? 0.7 : 0.67, 0.01, two[0], two[1], [card], 3.2), track: n(0.33, 0.018), edge: until(0.58, 0.01, 0.022 * t, h, [card, field], 3), link: until(0.8, 0.01, Math.min(c, 0.11), h, all, 4.5), bad: until(0.79, 0.01, 0.12, 27, all, 4.5), warn: until(0.83, 0.01, 0.12, 80, all, 4.5) };
  }
  const page = n(0.955, 0.007), card = '#ffffff', field = n(0.978, 0.005), pick = n(0.94, 0.024), deep = until(0.42, -0.01, c, h, ['#ffffff'], 7), all = [page, card, field, pick];
  return { page, card, field, pick, deep, ink: until(0.27, -0.01, 0.02 * t, h, all, 7), soft: until(0.49, -0.01, 0.022 * t, h, all, 4.5), line: n(0.905, 0.012), 'on-deep': '#ffffff', 'on-deep-soft': until(0.9, 0.01, 0.03 * t, h, [deep], 4.5), bar: until(near ? 0.55 : 0.61, -0.01, bc, bh, [card], 3.2), two: until(0.56, -0.01, two[0], two[1], [card], 3.2), track: n(0.915, 0.012), edge: until(0.62, -0.01, 0.022 * t, h, [card, field], 3), link: until(0.42, -0.01, c, h, all, 4.5), bad: until(0.5, -0.01, 0.17, 27, all, 4.5), warn: until(0.48, -0.01, 0.1, 75, all, 4.5) };
}

// ---------- this device's choice ----------
const good = a => (/^#[0-9a-f]{6}$/i.test(a || '') ? a.toLowerCase() : '');
export function look() { try { const v = JSON.parse(localStorage.getItem(KEY)) || {}; return { mode: ['light', 'dark'].includes(v.mode) ? v.mode : 'auto', accent: good(v.accent) }; } catch (e) { return { mode: 'auto', accent: '' }; } }
export function setLook(more) { const v = { ...look(), ...more }; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* it still applies until the page closes */ } wear(v); }
const night = () => window.matchMedia('(prefers-color-scheme: dark)');
export function wear(v = look()) {
  const root = document.documentElement, dark = v.mode === 'dark' || v.mode === 'auto' && night().matches, set = v.accent ? palette(v.accent, dark) : null;
  root.dataset.mode = dark ? 'dark' : 'light';
  for (const k of Object.keys(palette('#289664', false))) if (set) root.style.setProperty('--' + k, set[k]); else root.style.removeProperty('--' + k);
}
export function startTheme() {
  wear();
  night().addEventListener('change', () => wear());
  window.addEventListener('storage', e => { if (e.key === KEY) wear(); });
}
