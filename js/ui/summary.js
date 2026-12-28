// The AI summary button and the page that says exactly what it sends.
import { btn, dialog, h, toast } from './parts.js';
import { askClaude, hasKey } from '../ai.js';
import { db, report, today, view } from '../state.js';
import { factsText } from '../core/facts.js';

export const aiReady = () => hasKey();
const facts = () => factsText(db.h, report(), today());
export function whatIsSent(then) {
  dialog('What Claude is sent', close => h('div', { class: 'stack' }, h('p', null, 'These figures and the last 28 days of transactions, and your list of subscriptions, go from this device to Anthropic with your own key. Names of accounts and shops are included, and so are any interest rates you entered. Social Security numbers and sign-in details are never part of Storehouse\'s data.'), h('pre', { class: 'code', tabindex: 0 }, facts()), h('div', { class: 'btns' }, typeof then === 'function' && btn('Send it', () => { close(); db.setSecret('aiShown', true); then(); }, 'main'), btn('Close', close))));
}
export async function summarize(button) {
  if (!db.secret('aiShown')) { whatIsSent(() => summarize(button)); return; }
  if (view.asking) return;
  view.asking = true; if (button) { button.disabled = true; button.textContent = 'Reading the month...'; }
  try { const r = await askClaude(facts()); if (r) await db.save([{ id: 'ai', set: { t: 'ai', date: today(), ...r } }]); }
  catch (e) { toast(e.message); }
  view.asking = false; view.redraw();
}
