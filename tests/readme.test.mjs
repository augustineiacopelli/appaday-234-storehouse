// The README and the app must tell people the same thing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { done, eq, ok, t } from './lib.mjs';
import { stamp } from '../tools/stamp.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8'), md = read('README.md');
const files = (dir = '') => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).filter(e => !/^(\.git|node_modules|vendor)$/.test(e.name)).flatMap(e => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const anchors = [...md.matchAll(/^#{2,3} (.+)$/gm)].map(m => m[1].toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-'));

await t('setup steps are the same, in the same order', () => { const app = [...read('js/ui/welcome.js').matchAll(/\{ id: '\w+', name: '([^']+)'/g)].map(m => m[1]), part = md.split('## Setup steps')[1].split('###')[0]; eq([...part.matchAll(/^\d+\. \*\*([^*]+?)\.?\*\*/gm)].map(m => m[1]), app); });
await t('every link the app makes into the README exists', () => { const used = files('js').flatMap(f => [...read(f).matchAll(/guide\('([\w-]+)'/g)].map(m => m[1])); ok(used.length >= 4); used.forEach(a => ok(anchors.includes(a), a)); });
await t('every link inside the README exists', () => { [...md.matchAll(/\]\(#([\w-]+)\)/g)].forEach(m => ok(anchors.includes(m[1]), m[1])); [...md.matchAll(/\]\((?!https?:|#)([^)]+)\)/g)].forEach(m => ok(fs.existsSync(path.join(root, m[1])), m[1])); });
await t('sources are plain ASCII, with nothing the house rules leave out', () => { files().filter(f => /\.(js|mjs|gs|css|html|json|md|rules)$/.test(f)).forEach(f => { const s = read(f); ok(!/[^\x00-\x7f]/.test(s), f); if (f.startsWith('js')) ok(!/roundRect|\.ellipse\(|\bconfirm\(|\.remove\(\)|claude-(sonnet|opus|haiku|fable)/.test(s), f); }); });
await t('the page says who it is', () => { const p = read('index.html'); eq((p.match(/234\.webmanifest/g) || []).length, 1); eq((p.match(/<title>Storehouse \| AppADay 234<\/title>/g) || []).length, 1); ok(!fs.existsSync(path.join(root, '.github/workflows/pages.yml'))); });
await t('index.html is stamped for the files as they are now', () => ok(stamp(read('index.html')) === read('index.html'), 'run node tools/stamp.mjs'));
done('readme');
