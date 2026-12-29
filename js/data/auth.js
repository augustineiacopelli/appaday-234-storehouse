// Google sign-in for the household's own Firebase project. Google's SDK is loaded only when someone taps Sign in,
// used once to get a refresh token, then dropped. After that everything is plain fetch.
const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
let loading = null;
const sdk = () => loading || (loading = Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js')]).catch(e => { loading = null; throw e; }));

export class AuthError extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }
const SAY = {
  'auth/popup-blocked': ['again', 'Your browser held back the Google window. Tap the button once more.'],
  'auth/cancelled-popup-request': ['again', 'Tap the button once more.'],
  'auth/popup-closed-by-user': ['closed', 'The Google window was closed before you finished.'],
  'auth/unauthorized-domain': ['setup', 'Firebase does not know this web address yet. Add it under Authentication, Settings, Authorized domains.'],
  'auth/operation-not-allowed': ['setup', 'Google sign-in is not turned on yet. Turn it on under Authentication, Sign-in method.'],
  'auth/configuration-not-found': ['setup', 'Authentication is not set up yet. In Firebase, open Security, then Authentication, and choose Get started.'],
  'auth/network-request-failed': ['offline', 'Google could not be reached. Check your connection and try again.']
};
// Returns { refresh, email, id }. id is a Firebase ID token good for one hour.
export async function signIn(config) {
  let mods;
  try { mods = await sdk(); } catch (e) { throw new AuthError('offline', 'Google sign-in could not load. Check your connection and try again.'); }
  const [A, U] = mods, app = A.initializeApp(config, 'storehouse-' + Date.now());
  try {
    const auth = U.initializeAuth(app, { persistence: U.inMemoryPersistence, popupRedirectResolver: U.browserPopupRedirectResolver });
    const ask = new U.GoogleAuthProvider(); ask.setCustomParameters({ prompt: 'select_account' });
    const { user } = await U.signInWithPopup(auth, ask);
    return { refresh: user.refreshToken, email: user.email.toLowerCase(), id: await user.getIdToken() };
  } catch (e) {
    const [kind, msg] = SAY[e.code] || ['other', `Google sign-in did not finish (${e.code || e.message}).`];
    throw new AuthError(kind, msg);
  } finally { A.deleteApp(app).catch(() => {}); }
}
// A function that always returns a current ID token. onRefresh saves a replacement refresh token when Google sends one.
export function tokens(apiKey, refresh, onRefresh, host = 'https://securetoken.googleapis.com') {
  let id = '', until = 0;
  return async force => {
    if (id && !force && Date.now() < until) return id;
    let r;
    try { r = await fetch(`${host}/v1/token?key=${encodeURIComponent(apiKey)}`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }) }); }
    catch (e) { throw new AuthError('offline', 'No connection.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new AuthError(r.status >= 500 || r.status === 429 ? 'server' : 'signin', 'Please sign in again.');
    id = j.id_token; until = Date.now() + (Number(j.expires_in) - 300) * 1000;
    if (j.refresh_token && j.refresh_token !== refresh) { refresh = j.refresh_token; if (onRefresh) onRefresh(refresh); }
    return id;
  };
}
// Reads the settings block Firebase shows, pasted whole. Only three values matter.
export function readConfig(src) {
  const get = k => { const m = new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`).exec(src); return m ? m[1] : ''; };
  const c = { apiKey: get('apiKey'), authDomain: get('authDomain'), projectId: get('projectId') };
  return c.apiKey && /^[a-z0-9.-]+$/i.test(c.authDomain) && /^[a-z0-9-]+$/i.test(c.projectId) ? c : null;
}
