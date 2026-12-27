// The one household this page has open, and figures worked out from it. Figures are kept until the household changes.
import { createDb } from './data/db.js';
import { createSync } from './data/sync.js';
import { dateIn } from './core/dates.js';
import { balances } from './core/balances.js';
import { buildReport } from './core/report.js';

export const db = createDb();
export const sync = createSync(db);
export const today = () => dateIn(db.h.set.timezone, Date.now());

const memo = make => { let forH, forDay, value; return () => { const d = today(); if (forH !== db.h || forDay !== d) { forH = db.h; forDay = d; value = make(db.h, d); } return value; }; };
export const bal = memo(h => balances(h));
export const report = memo((h, d) => buildReport(h, d, { url: location.href.split('#')[0] }));

// Choices that last while the page is open: filters, months, sort orders.
export const view = {};
export const isSample = () => db.mode === 'sample';
