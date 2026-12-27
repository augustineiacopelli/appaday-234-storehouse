// The only file that calls Claude. The key comes from the shared key ring and never touches the household's data.
import { nextTry, summaryRequest } from './core/facts.js';

export const hasKey = () => !!(window.AppKeys && window.AppKeys.has());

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
  let body = summaryRequest(await window.AppModels.get('sonnet'), facts), t;
  for (let i = 0; i < 2; i++) { t = nextTry(await send(body, key), body); if (t.ok) return t.ok; body = t.body; }
  throw new Error(t.error);
}
