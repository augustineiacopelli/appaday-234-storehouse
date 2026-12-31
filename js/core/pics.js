// Pictures dropped on the daily update can hold transactions, balances or both, so Claude is asked for both at once.
import { RULES as ROWS, SCHEMA as ROW_SHAPE, scanRows } from './scan.js';
import { RULES as FIGURES, SCHEMA as FIGURE_SHAPE, TYPES, akaKey, balanceRows, matchAcct } from './balshot.js';

const str = description => ({ type: 'string', description });
const WHO = { type: 'object', additionalProperties: false, required: ['bank', 'name', 'ending', 'type'], description: 'The one account the transactions belong to, as printed. Leave each part empty when it is not shown.', properties: { bank: str('Or empty.'), name: str('Or empty.'), ending: str('Last digits, or empty.'), type: { type: 'string', enum: TYPES } } };
const SYSTEM = `The pictures show one screen of a bank, card, loan or investment app, website or statement, sometimes in pieces. It may list transactions, account balances, or both. Do both parts below. Leave a list empty when the pictures have nothing for it.

PART 1, for rows, card, opening, closing and closed.
${ROWS}

PART 2, for accounts.
${FIGURES}`;
export const picRequest = (model, files, maxTokens = 16000) => ({ model, max_tokens: maxTokens, system: SYSTEM,
  messages: [{ role: 'user', content: [...files.flatMap((f, i) => [{ type: 'text', text: `Picture ${i + 1}` }, { type: 'image', source: { type: 'base64', media_type: f.type, data: f.data } }]), { type: 'text', text: 'Copy the transactions and the account balances.' }] }],
  output_config: { effort: 'medium', format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['who', ...ROW_SHAPE.required, ...FIGURE_SHAPE.required], properties: { who: WHO, ...ROW_SHAPE.properties, ...FIGURE_SHAPE.properties } } } } });
// One retry, with more room if it ran out. Returns { ok } or { error, body }.
export function picTry(reply, body) {
  if (reply.stop_reason === 'max_tokens') return { error: 'There was too much to read at once. Try a smaller picture.', body: { ...body, max_tokens: 32000 } };
  if (reply.stop_reason === 'refusal') return { error: 'Claude declined to read this.', body };
  try {
    const said = (reply.content || []).filter(b => b.type === 'text'), j = JSON.parse(said[said.length - 1].text);
    if (Array.isArray(j.rows) && Array.isArray(j.accounts)) return { ok: j };
  } catch (e) { /* falls through to the retry */ }
  return { error: 'Claude\'s answer could not be read.', body };
}

// reads: [{ name, answers }], one for each picture. acct: the account the person chose for all of them, if they did.
// lists: transactions for one account each. figures: balances. empty: pictures with neither.
// Pictures are joined into one list only when they surely show one account: the person said so, or the same digits are
// printed on each. Two cards can look the same otherwise. The digits are not kept.
export function sortPictures(reads, accts, today, acct = '') {
  const lists = [], by = {}, figures = [], empty = [];
  reads.forEach((r, i) => {
    const has = r.answers.some(a => a.rows.length), who = (r.answers.find(a => a.who && (a.who.name || a.who.bank)) || {}).who, one = who ? { bank: who.bank, name: who.name, kind: who.type } : null, end = who ? String(who.ending).replace(/\D/g, '') : '';
    const figs = balanceRows(r.answers, today);
    if (!has && !figs.length) empty.push(r.name);
    if (has) { const k = acct || (end ? akaKey(one) + end : 'p' + i); if (!by[k]) lists.push(by[k] = { names: [], at: [], answers: [], who: one }); by[k].names.push(r.name); by[k].at.push(i); by[k].answers.push(...r.answers); }
    figs.forEach(f => {
      const m = acct && figs.length === 1 ? { id: acct } : matchAcct(f, accts), a = accts.find(x => x.id === m.id);
      // An account that follows its transactions works its own balance out.
      if (a && a.live) { if (!has) figures.push({ ...f, from: r.name, id: m.id, live: true }); return; }
      if (a || !has) figures.push({ ...f, from: r.name, id: m.id || '', maybe: m.maybe || '', aka: akaKey(f) });
    });
  });
  return { empty, figures, lists: lists.map(l => { const m = !l.who || acct ? {} : matchAcct(l.who, accts); return { name: l.names.join(', '), at: l.at, acct: acct || m.id || '', maybe: m.maybe || '', aka: l.who ? akaKey(l.who) : '', read: scanRows(l.answers, today) }; }) };
}
