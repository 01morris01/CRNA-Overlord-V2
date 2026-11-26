/**
 * reviewAsset.js: fetch a review-only character file (server/gated.mjs, OVERLORD_REVIEW_CONTAINER=1) and open it in memory.
 *
 *   const buf = await loadReviewAsset('walter/walter.glb', token);   // an ArrayBuffer, e.g. for GLTFLoader.parse(buf, '', ok, fail)
 *
 * The server sends the file only inside a container: 'OVRC1', a 16-byte counter block, then AES-256-CTR ciphertext under a
 * key that belongs to this session on this running server. This is obfuscation, not protection from the person signed in:
 * the decrypted bytes are in this page's memory and the developer tools can save them. What it prevents is a response saved
 * from the network panel or a proxy log being a usable model by itself.
 */
const MAGIC = 'OVRC1';
let keyFor = { token: null, key: null };

async function sessionKey(token) {
  if (keyFor.token === token && keyFor.key) return keyFor.key;
  const r = await fetch('/api/assets/review-key', { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || !j.ok) throw new Error('review key refused (' + r.status + ')');
  const raw = Uint8Array.from(atob(j.key), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, { name: 'AES-CTR' }, false, ['decrypt']);
  keyFor = { token, key };
  return key;
}

/** Open a container already fetched. Exported for tests. */
export async function openContainer(buf, key) {
  const b = new Uint8Array(buf);
  if (String.fromCharCode(...b.subarray(0, 5)) !== MAGIC) throw new Error('not a review container');
  return crypto.subtle.decrypt({ name: 'AES-CTR', counter: b.slice(5, 21), length: 128 }, key, b.subarray(21));
}

export async function loadReviewAsset(name, token) {
  const key = await sessionKey(token);
  const r = await fetch('/api/assets/review?f=' + encodeURIComponent(name), { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!r.ok) throw new Error('review file refused (' + r.status + ')');
  return openContainer(await r.arrayBuffer(), key);
}
