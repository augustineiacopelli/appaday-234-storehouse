// The app lock. Every AppADay app shares one web address, so any of their pages can read this app's storage.
// Everything stored is therefore encrypted with a key made from the household passphrase, and the key lives in memory only.
const ROUNDS = 600000, te = new TextEncoder(), td = new TextDecoder(), CHECK = 'storehouse';
export const MIN_PASS = 10;

async function keyFrom(pass, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const wrap = key => ({
  async seal(value) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv, ct: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(value))) };
  },
  async open(box) { return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, key, box.ct))); }
});
// Returns { vault, plain }: plain is the only part stored readable, a salt and a check value.
export async function newVault(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), vault = wrap(await keyFrom(pass, salt));
  return { vault, plain: { salt, check: await vault.seal(CHECK) } };
}
// The vault, or null when the passphrase is wrong.
export async function openVault(pass, plain) {
  const vault = wrap(await keyFrom(pass, plain.salt));
  try { return (await vault.open(plain.check)) === CHECK ? vault : null; } catch (e) { return null; }
}
