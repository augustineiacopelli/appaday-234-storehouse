// Before a picture goes to Claude, the person is told what leaves the device and chooses to send it.
import { btn, crumbs, h, head, panel, toast } from './parts.js';

export const BY_COPYING = 'On an iPhone, iPad or Mac, press and hold the words in the picture, choose Select All, then Copy. On Android, use Google Lens. On Windows, use Text actions in the Snipping Tool.';

// p: { files: [{ name, parts, thumb }], pdf, why, busy }. how: { back, crop, instead, redraw(), cancel(), add(), read(parts, step) }
export function beforeSending(p, how) {
  const redraw = how.redraw, parts = p.files.flatMap(f => f.parts), what = p.pdf ? 'this PDF' : p.files.length === 1 ? 'this picture' : `these ${p.files.length} pictures`;
  const send = async () => {
    if (p.busy) return; p.busy = `Reading ${what}...`; redraw();
    try { if (await how.read(parts, (n, all) => { if (n) { p.busy = `Reading ${n + 1} of ${all}...`; redraw(); } }, what)) return; }
    catch (e) { toast(e.message); }
    p.busy = ''; redraw();
  };
  return h('div', null, crumbs(...how.back), head(p.pdf ? 'Read this PDF with Claude?' : p.files.length > 1 ? 'Read these pictures with Claude?' : 'Read this picture with Claude?', btn('Cancel', how.cancel, 'small')),
    h('section', { class: 'panel' }, p.why && h('p', null, p.why), h('p', { class: 'prose' }, h('b', null, `Reading sends ${what} to Anthropic`), ', the company that makes Claude, using your own key. Everything that shows goes along, so crop out account numbers and anything else that is not needed. Storehouse does not keep a copy. It usually costs a few cents.'),
      !p.pdf && h('ul', { class: 'thumbs' }, p.files.map((f, i) => h('li', null, h('img', { src: f.thumb, alt: `Picture ${i + 1}, ${f.name}` }), btn('Remove', () => { p.files.splice(i, 1); if (!p.files.length) how.cancel(); else redraw(); }, 'small', { 'aria-label': `Remove picture ${i + 1}`, disabled: !!p.busy })))),
      h('div', { class: 'btns' }, btn(p.busy || 'Send and read', send, 'main', { disabled: !!p.busy }), !p.pdf && btn('Add more', how.add, '', { disabled: !!p.busy })),
      p.busy && h('p', { class: 'soft', role: 'status' }, 'This can take up to a minute for each few pictures.')),
    panel('Rather not send it?', how.instead));
}
