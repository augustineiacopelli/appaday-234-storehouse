// Gives every file of the app an address that changes when the file does, so a browser can never mix an old file with new
// ones after an update. It writes the list into index.html. Run it after changing anything in js/ or css/: node tools/stamp.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), page = path.join(root, 'index.html');
const list = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? list(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : [])).sort();
const stamped = f => `${f}?v=${crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex').slice(0, 10)}`;
export function stamp(html) {
  const map = JSON.stringify({ imports: Object.fromEntries(list('js').filter(f => f !== 'js/boot.js').map(f => ['./' + f, './' + stamped(f)])) }), hash = crypto.createHash('sha256').update(map).digest('base64');
  return html.replace(/(<script type="importmap">)[^<]*/, (_, tag) => tag + map).replace(/'sha256-[^']*'/, () => `'sha256-${hash}'`)
    .replace(/((?:src|href)=")((?:js|css)\/[\w./-]+)(?:\?v=\w+)?"/g, (_, attr, f) => `${attr}${stamped(f)}"`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { fs.writeFileSync(page, stamp(fs.readFileSync(page, 'utf8'))); console.log('index.html is up to date'); }
