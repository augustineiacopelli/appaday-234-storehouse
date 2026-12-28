// Joins js/core and worker/worker.js into worker/Code.gs, the one file a household pastes into Apps Script.
// Run it after changing anything in js/core or worker/: node tools/make-worker.mjs
// Each module becomes a function that returns its exports, so two files may use the same private name.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA } from '../js/data/schema.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), core = path.join(root, 'js/core');
const NEEDED = ['household', 'report', 'recap', 'email', 'facts', 'tasks', 'backups'], done = new Set(), out = [];
function add(name) {
  if (done.has(name)) return;
  done.add(name);
  const names = [], uses = [];
  let src = fs.readFileSync(path.join(core, name + '.js'), 'utf8');
  src = src.replace(/^import \{([^}]*)\} from '\.\/(\w+)\.js';\n/gm, (_, what, from) => { add(from); uses.push(`  const {${what.replace(/ as /g, ': ')}} = core.${from};`); return ''; });
  src = src.replace(/^export (const|let|function|class) (\w+)/gm, (_, kind, id) => { names.push(id); return `${kind} ${id}`; });
  if (/^(import|export)\b/m.test(src)) throw new Error(`${name}.js uses an import or export this tool does not read.`);
  out.push(`// js/core/${name}.js\ncore.${name} = (function () {\n${uses.join('\n')}${uses.length ? '\n' : ''}${src.trimEnd()}\nreturn { ${names.join(', ')} };\n})();\n`);
}
NEEDED.forEach(add);
export const code = `// Storehouse worker. Made by tools/make-worker.mjs from js/core and worker/worker.js. Do not edit it here.\n// Paste this whole file into a new Apps Script project, save, then run setup.\nvar SCHEMA = ${SCHEMA}, core = {};\n\n${out.join('\n')}\n${fs.readFileSync(path.join(root, 'worker/worker.js'), 'utf8')}`;
const file = path.join(root, 'worker/Code.gs');
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { fs.writeFileSync(file, code); console.log(`worker/Code.gs, ${Math.round(code.length / 1024)} KB`); }
