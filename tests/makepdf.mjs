// Writes small PDF statements for the tests. Every name and number is invented.
// lines: strings, or [[x, text], ...]. A negative x sets the text's right edge there.
export function pdf(lines) {
  const esc = s => s.replace(/[\\()]/g, '\\$&'), wide = s => s.length * 5.4; let y = 750;
  const body = lines.map(l => { y -= 14; return (typeof l === 'string' ? [[50, l]] : l).map(([x, s]) => `BT /F1 9 Tf ${(x < 0 ? -x - wide(s) : x).toFixed(1)} ${y} Td (${esc(s)}) Tj ET`).join('\n'); }).join('\n');
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];
  let out = '%PDF-1.4\n'; const at = parts.map((p, i) => { const n = out.length; out += `${i + 1} 0 obj\n${p}\nendobj\n`; return n; }), end = out.length;
  return Buffer.from(`${out}xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${end}\n%%EOF`, 'latin1');
}
export const BANK = [
  'Prairie Example Bank', 'Statement period 11/16/2026 through 12/15/2026', 'Beginning balance on 11/16/2026   $1,000.00', 'Ending balance on 12/15/2026   $2,424.29', '',
  [[50, 'Date'], [110, 'Description'], [-400, 'Withdrawals'], [-470, 'Deposits'], [-550, 'Balance']],
  [[50, '11/18'], [110, 'Purchase authorized on 11/16 Corner Shop'], [-400, '12.50'], [-550, '987.50']], [[110, 'Card 0000 Omaha NE']],
  [[50, '11/20'], [110, 'Payroll Example Co'], [-470, '1,500.00'], [-550, '2,487.50']], [[50, '12/03'], [110, 'Green Market'], [-400, '13.21'], [-550, '2,474.29']],
  'Checks paid', '1187   12/05   $20.00      1189*  12/09   $30.00', 'Ending balance on 12/15   2,424.29', 'Questions? Call 1-800-555-0100'
];
export const CARD = [
  'Example Card', 'Opening/Closing Date 12/11/26 - 01/10/27', 'Payment Due Date 02/05/27', 'Minimum Payment Due $35.00', 'Previous Balance $200.00', 'New Balance $73.00', 'Credit Limit $5,000', '',
  [[50, 'Date'], [130, 'Merchant Name or Transaction Description'], [-520, '$ Amount']],
  'PAYMENTS AND OTHER CREDITS', [[50, '12/20'], [130, 'Payment Thank You - Web'], [-520, '-200.00']], [[50, '12/28'], [130, 'GREEN MARKET RETURN'], [-520, '-10.00']],
  'PURCHASE', [[50, '12/15'], [130, 'CORNER SHOP OMAHA NE'], [-520, '12.50']], [[50, '12/31'], [130, 'STREAM VIDEO 555-0100'], [-520, '19.25']], [[50, '01/02'], [130, 'TACO STAND'], [-520, '50.00']],
  'INTEREST CHARGED', [[50, '01/10'], [130, 'PURCHASE INTEREST CHARGE'], [-520, '1.25']], 'Total interest charged in 2027 $1.25'
];
