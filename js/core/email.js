// The daily email, and the quarter and year ones: report object in, { subject, html, text } out.
// Runs unchanged in the app (preview) and in the Apps Script worker (sending).
import { usd } from './money.js';
import { versus } from './recap.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const F = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const C = { ink: '#1d2a24', soft: '#5a6a62', line: '#dfe6e1', page: '#eef2ef', card: '#ffffff', deep: '#17593b', bar: '#289664', track: '#e3eae5', bad: '#b3261e', warn: '#8a5a00' };
const p = (html, x = '') => `<div style="${F}font-size:15px;line-height:1.5;color:${C.ink};${x}">${html}</div>`;
const row2 = (l, r, sub = '', x = '') => `<tr><td class="ln" style="${F}padding:10px 0;border-top:1px solid ${C.line};font-size:15px;line-height:1.35;color:${C.ink}">${l}${sub ? `<div class="sf" style="font-size:13px;color:${C.soft};padding-top:2px">${sub}</div>` : ''}</td><td class="ln" align="right" valign="top" style="${F}padding:10px 0 10px 12px;border-top:1px solid ${C.line};font-size:15px;color:${C.ink};white-space:nowrap;${x}">${r}</td></tr>`;
const headRow = (l, r, sub = '') => `<tr><td class="tx" style="${F}padding:18px 0 8px;font-size:16px;line-height:1.35;font-weight:700;color:${C.ink}">${esc(l)}${sub ? `<div class="sf" style="font-size:13px;font-weight:400;color:${C.soft};padding-top:2px">${esc(sub)}</div>` : ''}</td><td class="tx" align="right" valign="top" style="${F}padding:18px 0 8px 12px;font-size:16px;line-height:1.35;font-weight:700;color:${C.ink};white-space:nowrap">${r}</td></tr>`;
const table = rows => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${rows}</table>`;
const section = (title, body, note = '') => `<tr><td class="cd" style="background:${C.card};padding:22px 20px 18px;border-top:8px solid ${C.page}"><h2 class="tx" style="${F}margin:0 0 ${note ? 2 : 10}px;font-size:18px;line-height:1.3;font-weight:700;color:${C.ink}">${esc(title)}</h2>${note ? `<div class="sf" style="${F}font-size:13px;line-height:1.45;color:${C.soft};padding-bottom:10px">${note}</div>` : ''}${body}</td></tr>`;
const button = (label, url) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:14px"><tr><td style="background:${C.deep};border-radius:6px"><a href="${esc(url)}" style="${F}display:inline-block;padding:12px 18px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${esc(label)}</a></td></tr></table>`;
const figure = (label, big, small, w) => `<td width="${w}" valign="top" style="${F}padding:0 6px 0 0"><div class="sf" style="font-size:13px;color:${C.soft}">${esc(label)}</div><div class="tx" style="font-size:20px;line-height:1.35;font-weight:700;color:${C.ink};white-space:nowrap">${big}</div><div class="sf" style="font-size:13px;line-height:1.35;color:${C.soft}">${small}</div></td>`;
// A bar never relies on color: the words beside it say over or left.
const bar = (spent, budget) => {
  const over = spent > budget, full = Math.max(spent, budget, 1), a = Math.max(1, Math.round(100 * Math.min(spent, budget) / full)), b = 100 - a;
  const cell = (w, bg) => `<td width="${w}%" style="background:${bg};height:8px;line-height:8px;font-size:1px">&nbsp;</td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 4px"><tr>${cell(a, C.bar)}${b ? `<td width="2" style="font-size:1px;line-height:8px">&nbsp;</td>${cell(b, over ? C.bad : C.track)}` : ''}</tr></table>`;
};
const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
const cap = (list, max, render, more) => list.slice(0, max).map(render).join('') + (list.length > max ? row2(`<span class="sf" style="color:${C.soft}">${list.length - max} more in Storehouse</span>`, '') : '');

const page = ({ subject, pre, head, sections: s, foot, url }) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(subject)}</title><style>@media (prefers-color-scheme:dark){.pg{background:#101613!important}.cd{background:#1a231e!important;border-top-color:#101613!important}.tx,.cd div,.ln{color:#e8efea!important}.sf,.cd .sf{color:#a5b5ac!important}.ln{border-top-color:#2e3a33!important}.bd{color:#ff9a90!important}.lk{color:#7fd3a6!important}}</style></head><body class="pg" style="margin:0;padding:0;background:${C.page}"><div style="display:none;max-height:0;overflow:hidden">${esc(pre)}</div><table role="presentation" class="pg" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page}"><tr><td align="center" style="padding:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">${head}${s.join('')}<tr><td style="padding:18px 20px 28px">${p(esc(foot) + `<br><a href="${esc(url)}" style="color:${C.deep}" class="lk">Open Storehouse</a>`, `font-size:13px;color:${C.soft}`).replace('<div', '<div class="sf"')}</td></tr></table></td></tr></table></body></html>`;
const banner = (small, lead, note) => `<tr><td style="background:${C.deep};padding:20px"><div style="${F}font-size:14px;color:#d5e8dc">${esc(small)}</div><h1 style="${F}margin:6px 0 0;font-size:26px;line-height:1.25;font-weight:700;color:#ffffff">${esc(lead)}</h1>${note ? `<div style="${F}font-size:15px;line-height:1.45;color:#ffffff;padding-top:8px">${esc(note)}</div>` : ''}</td></tr>`;
const figures = cells => `<tr><td class="cd" style="background:${C.card};padding:18px 14px 18px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells}</tr></table></td></tr>`;

export function renderEmail(r) {
  const left = r.month.budget - r.month.spent, over = left < 0;
  const lead = !r.month.budget ? `${usd(r.month.spent, true)} spent so far this month.` : over ? `Spending is ${usd(-left, true)} over the plan so far this month.` : `Spending is ${usd(left, true)} under the plan so far this month.`;
  const s = [], t = [];
  const add = (title, html, lines, note) => { s.push(section(title, html, note && esc(note))); t.push(title.toUpperCase() + (note ? '\n' + note : ''), ...lines, ''); };
  const pct = r.net.was ? ` (${Math.abs(100 * (r.net.now - r.net.was) / Math.abs(r.net.was)).toFixed(1)}%)` : '';
  const dNet = r.net.now - r.net.was, netNote = r.net.since ? `${dNet >= 0 ? 'Up' : 'Down'} ${usd(Math.abs(dNet), true)}${pct} since ${r.net.since}` : '';

  if (r.problem) add('This report has a problem', p(esc(r.problem), `border-left:4px solid ${C.bad};padding-left:12px`), [r.problem]);
  if (!r.summaryOnly && r.aiProblem) add('No summary today', p(esc(r.aiProblem)), [r.aiProblem]);
  if (!r.summaryOnly && r.ai) add('What stands out', p(esc(r.ai.summary)) + (r.ai.actions.length ? `<div class="tx" style="${F}font-size:15px;font-weight:700;color:${C.ink};padding:14px 0 4px">Worth doing</div>` + table(r.ai.actions.map(a => row2(esc(a), '')).join('')) : ''), [r.ai.summary, ...r.ai.actions.map(a => '- ' + a)]);
  if (r.review.length) add(`${n(r.review.length, 'transaction needs', 'transactions need')} a look`,
    (r.summaryOnly ? '' : table(cap(r.review, 10, x => row2(esc(x.desc), usd(x.amt), esc(`${x.date}, ${x.acct}. ${x.why}`)), ''))) + button('Sort these in Storehouse', r.url + '#/review'),
    r.summaryOnly ? [] : r.review.map(x => `${x.date}  ${x.desc}  ${usd(x.amt)}  ${x.why}`));
  if (!r.summaryOnly) {
    if (r.flags.length) add('Spending to watch', table(r.flags.map(f => row2(`<strong>${esc(f.name)}</strong>`, usd(f.total), esc(`${f.red ? 'Past the limit' : 'Getting close'}: limit ${usd(f.limit, true)}, ${n(f.count, 'purchase', 'purchases')} in 28 days. For ${f.who}.`), `font-weight:700;color:${f.red ? C.bad : C.warn}`)).join('')), r.flags.map(f => `${f.name}: ${usd(f.total)} of ${usd(f.limit, true)} (${f.who})`));
    if (r.month.budget || r.over.length) add(r.over.length ? `${n(r.over.length, 'group is', 'groups are')} over plan` : 'Every group is within plan',
      r.over.map(g => `<div style="padding:8px 0 4px">${table(`<tr><td class="tx" style="${F}font-size:15px;font-weight:600;color:${C.ink}">${esc(g.name)}</td><td align="right" style="${F}font-size:15px;font-weight:700;color:${C.bad};white-space:nowrap" class="bd">${usd(g.spent - g.budget, true)} over</td></tr>`)}${bar(g.spent, g.budget)}<div class="sf" style="${F}font-size:13px;color:${C.soft}">${usd(g.spent, true)} spent, ${usd(g.budget, true)} planned. Year: ${usd(g.ySpent, true)} of ${usd(g.yBudget, true)}.</div></div>`).join(''),
      r.over.map(g => `${g.name}: ${usd(g.spent, true)} spent, ${usd(g.budget, true)} planned, ${usd(g.spent - g.budget, true)} over`), `Month to date. ${n(r.withinCount, 'other group is', 'other groups are')} within plan.`);
    if (r.bills.length && r.low) add('Coming up', table(r.bills.map(b => row2(esc(b.name), usd(b.amt), esc(b.date))).join('')), r.bills.map(b => `${b.date}  ${b.name}  ${usd(b.amt)}`), `Checking should stay above ${usd(r.low.bal, true)} through ${r.low.through}, with the low on ${r.low.date}.`);
    if (r.subs && r.subs.news.length) add('Subscriptions to check', table(r.subs.news.map(x => row2(esc(x.name), '', esc(x.text))).join('')) + button('See subscriptions', r.url + '#/subs'), r.subs.news.map(x => `${x.name}: ${x.text}`));
    if (r.recent.length) add('Last three days', table(cap(r.recent, 40, x => row2(esc(x.desc), (x.amt > 0 ? '+' : '') + usd(x.amt), esc(`${x.date}, ${x.cat}`) + `<br>${esc(x.acct)}`), '')), r.recent.map(x => `${x.date}  ${x.desc}  ${usd(x.amt)}  ${x.cat}`), `${n(r.recent.length, 'transaction', 'transactions')}, not counting today.`);
    if (r.where.length) add('Where the money is', r.where.map(g => table(headRow(g.name, g.rows.length > 1 ? usd(g.total) : '') + g.rows.map(b => row2(esc(b.name), usd(b.cents), esc(b.note))).join(''))).join('') + table(headRow('Quick cash', usd(r.quick), 'Accounts marked as easy to reach')),
      r.where.flatMap(g => [g.rows.length > 1 ? `${g.name}: ${usd(g.total)}` : g.name, ...g.rows.map(b => `  ${b.name}: ${usd(b.cents)}`)]).concat(`Quick cash: ${usd(r.quick)}`), `Largest first under each heading.${r.empty ? ` ${n(r.empty, 'account', 'accounts')} at zero left out.` : ''}`);
    if (r.charts) r.charts.forEach(c => { s.push(section(c.title, `<img src="${esc(c.src)}" width="560" alt="${esc(c.alt)}" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:4px">`)); t.push(c.title.toUpperCase(), c.alt, ''); });
  }
  const behind = r.asOf.behind ? `The newest transaction is from ${r.asOf.txns}. Anything spent since then is not counted yet.` : '';
  const pre = r.summaryOnly ? 'Your Storehouse report is ready.' : `${lead} Checking ${usd(r.checking.now, true)}. ${n(r.review.length, 'item needs', 'items need')} a look.`;
  const head = banner(`${r.household}, ${r.date}`, lead, behind)
    + (r.summaryOnly ? '' : figures(`${figure('This month', usd(r.month.spent, true), r.month.budget ? `of ${usd(r.month.budget, true)} planned` : 'No plan yet', '33%')}${figure('Checking', usd(r.checking.now, true), `28-day average ${usd(r.checking.avg, true)}`, '32%')}${figure('Net worth', usd(r.net.now, true), esc(netNote), '35%')}`));
  const foot = `Figures use transactions through ${r.asOf.txns} and balances entered by ${r.asOf.balances}.`;
  const html = page({ subject: r.subject, pre, head, sections: s, foot, url: r.url });
  const figs = r.summaryOnly ? [] : [`This month: ${usd(r.month.spent, true)} of ${usd(r.month.budget, true)} planned`, `Checking: ${usd(r.checking.now)} (28-day average ${usd(r.checking.avg)})`, `Net worth: ${usd(r.net.now, true)}. ${netNote}`];
  return { subject: r.subject, html, text: [`${r.household}, ${r.date}`, lead, ...(behind ? [behind] : []), '', ...figs, '', ...t, foot, r.url].join('\n') };
}

export const planWords = g => [g.budget > 0 ? `${usd(Math.abs(g.spent - g.budget), true)} ${g.spent > g.budget ? 'over' : 'under'} ${usd(g.budget, true)} planned` : 'Nothing planned', g.was === null ? '' : `${usd(g.was, true)} before`].filter(Boolean).join('. ') + '.';

// The quarter or year report as an email. The whole report is in Storehouse, so the email keeps to what matters most.
export function renderRecap(r) {
  const s = [], t = [], link = `${r.url}#/recap?p=${r.key}`, lead = `${r.lead} in ${r.year ? r.name : `the ${r.name}`}`;
  const add = (title, html, lines, note) => { s.push(section(title, html, note && esc(note))); t.push(title.toUpperCase() + (note ? '\n' + note : ''), ...lines, ''); };
  const whole = button('Open the full report', link);
  if (r.summaryOnly) add('Your report is ready', whole, []);
  else {
    if (r.notes.length) add('Before you read on', r.notes.map(x => p(esc(x), 'padding-bottom:6px')).join(''), r.notes);
    if (r.past.length) add('Compared with before', table(r.past.map(x => row2(esc(x.name), usd(x.spent, true), esc(`${usd(x.got, true)} in, ${usd(Math.abs(x.kept), true)} ${x.kept >= 0 ? 'kept' : 'overspent'}. Spending is ${versus(r.spent, x.spent)}.`))).join('')), r.past.map(x => `${x.name}: ${usd(x.spent, true)} spent, ${usd(x.got, true)} in`));
    add('Month by month', table(r.months.map(m => row2(esc(m.name), usd(m.spent, true), esc(`${usd(m.got, true)} in, ${usd(Math.abs(m.got - m.spent), true)} ${m.got >= m.spent ? 'kept' : 'overspent'}`))).join('')), r.months.map(m => `${m.name}: ${usd(m.spent, true)} spent, ${usd(m.got, true)} in`), 'What was spent, with what came in beneath it.');
    add(r.plan ? `${usd(Math.abs(r.plan.gap), true)} ${r.plan.gap > 0 ? 'over' : 'under'} plan` : 'Where it went', r.groups.slice(0, 15).map(g => `<div style="padding:8px 0 4px">${table(`<tr><td class="tx" style="${F}font-size:15px;font-weight:600;color:${C.ink}">${esc(g.name)}</td><td align="right" class="tx" style="${F}font-size:15px;font-weight:700;color:${C.ink};white-space:nowrap">${usd(g.spent, true)}</td></tr>`)}${g.budget > 0 ? bar(Math.max(0, g.spent), g.budget) : ''}<div class="sf" style="${F}font-size:13px;color:${C.soft}">${esc(planWords(g))}</div></div>`).join('') + whole,
      r.groups.slice(0, 15).map(g => `${g.name}: ${usd(g.spent, true)}. ${planWords(g)}`));
    if (r.moved.length) add('What changed most', table(r.moved.map(c => row2(esc(c.name), usd(c.now, true), esc(`${usd(c.was, true)} before, so ${versus(c.now, c.was)}`))).join('')), r.moved.map(c => `${c.name}: ${usd(c.now, true)}, was ${usd(c.was, true)}`), `Against ${r.base}.`);
    if (r.big.length) add('Largest one-time purchases', table(r.big.map(x => row2(esc(x.desc), usd(x.amt), esc(`${x.date}, ${x.cat}`))).join('')), r.big.map(x => `${x.date}  ${x.desc}  ${usd(x.amt)}`));
  }
  const net = r.net ? `${versus(r.net.to, r.net.from)} since ${r.net.since}` : '';
  const head = banner(`${r.household}, ${r.when}`, lead, '') + (r.summaryOnly ? '' : figures(`${figure('Came in', usd(r.got, true), r.rate === null ? '' : `${r.rate}% kept`, '33%')}${figure('Spent', usd(r.spent, true), r.plan ? `of ${usd(r.plan.budget, true)} planned` : '', '33%')}${r.net ? figure('Net worth', usd(r.net.to, true), esc(net), '34%') : ''}`));
  const foot = 'Transfers and card payments are left out. If you sort or add transactions later, the report in Storehouse updates.';
  return { subject: r.subject, html: page({ subject: r.subject, pre: r.summaryOnly ? 'Your report is ready.' : `${usd(r.got, true)} came in and ${usd(r.spent, true)} went out.`, head, sections: s, foot, url: link }),
    text: [`${r.household}, ${r.when}`, lead, '', ...(r.summaryOnly ? [] : [`Came in: ${usd(r.got, true)}`, `Spent: ${usd(r.spent, true)}${r.plan ? ` of ${usd(r.plan.budget, true)} planned` : ''}`, ...(r.net ? [`Net worth: ${usd(r.net.to, true)}, ${net}`] : []), '']), ...t, foot, link].join('\n') };
}
