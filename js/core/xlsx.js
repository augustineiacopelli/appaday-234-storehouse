// Reads and writes Excel workbooks with nothing but the browser. Reads stored values only, never formulas.
const bytes = s => new TextEncoder().encode(s), chars = b => new TextDecoder().decode(b);
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&amp;/g, '&');
const attr = (s, n) => { const m = new RegExp(`(?:^|\\s)${n}="([^"]*)"`).exec(s); return m ? unxml(m[1]) : ''; };

async function inflate(b) {
  const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export async function unzip(buf) {
  const d = new DataView(buf), u = new Uint8Array(buf), files = {};
  let e = buf.byteLength - 22;
  while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This is not an Excel workbook (.xlsx).');
  let p = d.getUint32(e + 16, true);
  for (let i = d.getUint16(e + 10, true); i > 0; i--) {
    const how = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), n = d.getUint16(p + 28, true), at = d.getUint32(p + 42, true);
    const name = chars(u.subarray(p + 46, p + 46 + n)), from = at + 30 + d.getUint16(at + 26, true) + d.getUint16(at + 28, true);
    files[name] = async () => { const raw = u.subarray(from, from + size); return chars(how ? await inflate(raw) : raw); };
    p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  return files;
}
const colNum = ref => { let n = 0; for (const c of ref) { const k = c.charCodeAt(0); if (k < 65 || k > 90) break; n = n * 26 + k - 64; } return n - 1; };

// Returns { names, sheet(name) }. sheet(name) resolves to rows of values; a tab that is never asked for is never read.
export async function openWorkbook(buf) {
  const files = await unzip(buf), text = async n => (files[n] ? files[n]() : '');
  const rels = {}, tabs = {};
  for (const m of (await text('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\b([^>]*)>/g)) rels[attr(m[1], 'Id')] = attr(m[1], 'Target').replace(/^\/?(xl\/)?/, 'xl/');
  for (const m of (await text('xl/workbook.xml')).matchAll(/<sheet\b([^>]*)>/g)) tabs[attr(m[1], 'name')] = rels[attr(m[1], 'r:id')];
  let shared = null;
  const strings = async () => shared || (shared = [...(await text('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => unxml(x[1])).join('')));
  return { names: Object.keys(tabs), async sheet(name) {
    if (!tabs[name]) throw new Error(`There is no tab named ${name}.`);
    const xml = await text(tabs[name]), str = await strings(), rows = [];
    for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row = [], n = +attr(r[1], 'r');
      for (const c of (r[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const t = attr(c[1], 't'), v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(c[2] || ''), ref = attr(c[1], 'r');
        let val = '';
        if (t === 'inlineStr') val = [...(c[2] || '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => unxml(x[1])).join('');
        else if (v) val = t === 's' ? str[+v[1]] : t === 'str' ? unxml(v[1]) : t === 'b' ? v[1] === '1' : t === 'e' ? '' : t === 'd' ? v[1] : Number(v[1]);
        row[ref ? colNum(ref) : row.length] = val;
      }
      rows[n ? n - 1 : rows.length] = Array.from(row, x => (x === undefined ? '' : x));
    }
    return Array.from(rows, x => x || []);
  } };
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; };
export function zip(files) {
  const parts = [], dir = []; let at = 0;
  const head = (sig, size, fill) => { const v = new DataView(new ArrayBuffer(size)); v.setUint32(0, sig, true); fill(v); return new Uint8Array(v.buffer); };
  for (const name in files) {
    const n = bytes(name), b = bytes(files[name]), c = crc(b);
    const common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, c, true); v.setUint32(o + 14, b.length, true); v.setUint32(o + 18, b.length, true); v.setUint16(o + 22, n.length, true); };
    const local = head(0x04034b50, 30, v => common(v, 4));
    parts.push(local, n, b);
    dir.push(head(0x02014b50, 46, v => { v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, at, true); }), n);
    at += local.length + n.length + b.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0), count = Object.keys(files).length;
  return new Blob([...parts, ...dir, head(0x06054b50, 22, v => { v.setUint16(8, count, true); v.setUint16(10, count, true); v.setUint32(12, size, true); v.setUint32(16, at, true); })],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
// sheets: [{ name, rows }]. Numbers stay numbers; everything else is text.
export function writeWorkbook(sheets) {
  const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  const top = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', ns = 'http://schemas.openxmlformats.org/', main = `xmlns="${ns}spreadsheetml/2006/main"`;
  const files = {
    '[Content_Types].xml': `${top}<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${top}<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${top}<workbook ${main} xmlns:r="${ns}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${top}<Relationships xmlns="${ns}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${ns}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = `${top}<worksheet ${main}><sheetData>${s.rows.map(r => `<row>${r.map(v => (typeof v === 'number' ? `<c><v>${v}</v></c>` : v == null || v === '' ? '<c/>' : `<c t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  return zip(files);
}
