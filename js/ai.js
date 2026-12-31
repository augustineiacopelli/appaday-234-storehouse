// The only file that calls Claude. The key comes from the shared key ring and never touches the household's data.
import { nextTry, summaryRequest } from './core/facts.js';
import { scanRequest, scanTry } from './core/scan.js';

export const hasKey = () => !!(window.AppKeys && window.AppKeys.has());

// Opens the key sheet when there is no key yet.
export const askKey = async () => (window.AppKeys ? !!(await window.AppKeys.get()) : false);

async function send(body, key) {
  let r;
  try { r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify(body) }); }
  catch (e) { throw new Error('Claude could not be reached. Check your connection.'); }
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  throw new Error({ 401: 'Claude did not accept the key. Check it in Settings.', 429: 'Claude is busy or this key has reached its limit. Try again in a minute.', 529: 'Claude is busy. Try again in a minute.' }[r.status] || `Claude sent back a problem: ${j.error && j.error.message || r.status}`);
}
// Returns { summary, actions }, or null when the person closes the key sheet without a key.
export async function askClaude(facts) {
  const key = window.AppKeys ? await window.AppKeys.get() : null;
  if (!key) return null;
  return twice(summaryRequest(await window.AppModels.get('sonnet'), facts), nextTry, key);
}
async function twice(body, read, key) {
  let t;
  for (let i = 0; i < 2; i++) { t = read(await send(body, key), body); if (t.ok) return t.ok; body = t.body; }
  throw new Error(t.error);
}
// files: [{ type, data }], six pictures to a request. Returns the answers in order, or null when there is no key.
export async function readPictures(files, onstep, request = scanRequest, read = scanTry) {
  const key = window.AppKeys ? await window.AppKeys.get() : null, out = [];
  if (!key) return null;
  const model = await window.AppModels.get('sonnet');
  for (let i = 0; i < files.length; i += 6) { if (onstep) onstep(i, files.length); out.push(await twice(request(model, files.slice(i, i + 6)), read, key)); }
  return out;
}
