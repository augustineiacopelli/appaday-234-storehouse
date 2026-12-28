// Opens a PDF on this device and gives back its lines of text, with where each piece sits. Mozilla's PDF reader does the
// hard part. It is kept in vendor/pdfjs and loads only when a PDF is opened.
const lib = async () => { const p = await import('../../vendor/pdfjs/pdf.min.mjs'); p.GlobalWorkerOptions.workerSrc = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href; return p; };

// Pieces on one baseline make a line. A gap wider than a letter or so starts a new cell.
export function linesFrom(items) {
  const rows = [];
  items.filter(i => i.str && i.str.trim() && Math.abs(i.transform[1]) < 0.01).forEach(i => {
    const size = Math.abs(i.transform[3]) || i.height || 10, y = i.transform[5], one = { x0: i.transform[4], x1: i.transform[4] + i.width, text: i.str, size };
    const r = rows.find(q => Math.abs(q.y - y) < Math.min(q.size, size) * 0.35);
    if (r) r.parts.push(one); else rows.push({ y, size, parts: [one] });
  });
  return rows.sort((a, b) => b.y - a.y).map(r => {
    const cells = [];
    r.parts.sort((a, b) => a.x0 - b.x0).forEach(p => {
      const c = cells[cells.length - 1], gap = c ? p.x0 - c.x1 : 0;
      if (!c || gap > p.size * 0.9) cells.push({ x0: p.x0, x1: p.x1, text: p.text });
      else { c.text += (gap > p.size * 0.15 && !/\s$/.test(c.text) && !/^\s/.test(p.text) ? ' ' : '') + p.text; c.x1 = Math.max(c.x1, p.x1); }
    });
    return { cells: cells.map(c => ({ ...c, text: c.text.trim().replace(/\s+/g, ' ') })) };
  });
}

// Returns { lines, pages, words }. A PDF with hardly any words is a picture of a page. Throws { locked } when it needs a password.
export async function readPdf(data, password) {
  const pdfjs = await lib(), job = pdfjs.getDocument({ data: new Uint8Array(data), password, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  try {
    const doc = await job.promise, lines = [];
    for (let n = 1; n <= doc.numPages; n++) { const page = await doc.getPage(n); lines.push(...linesFrom((await page.getTextContent()).items)); page.cleanup(); }
    return { lines, pages: doc.numPages, words: lines.reduce((k, l) => k + l.cells.reduce((m, c) => m + c.text.length, 0), 0) };
  } catch (e) {
    if (e && e.name === 'PasswordException') { const x = new Error(password ? 'That password did not open it.' : 'This PDF needs a password.'); x.locked = true; throw x; }
    throw new Error('This PDF could not be opened. It may be damaged.');
  } finally { job.destroy(); }
}
