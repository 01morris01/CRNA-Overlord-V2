// gated.mjs: some static files are sent only to a signed-in session. Off unless OVERLORD_GATED_ASSETS=1.
//
// What it does. With the flag on, a GET or HEAD for a file under one of the gated folders (the cast and patient models, the
// player's garments, the narration audio, by default) is answered 401 without a session and 200 with one. The session is
// the account's own token, carried for these plain file requests by the HttpOnly cookie the server sets at sign-in (a
// GLTFLoader or an <audio> element cannot send a bearer header). Gated answers carry `cache-control: no-store, private`, so
// neither the browser's HTTP cache nor a shared proxy keeps a copy, and a folder is never listed (404).
//
// Review-only character files (OVERLORD_REVIEW_CONTAINER=1 as well) live under /assets/review/ and are never sent as they
// are, not even to a signed-in session: GET /api/assets/review?f=NAME returns them inside a container encrypted with
// AES-256-CTR under a key derived from this server process's random secret and the session's token, and
// GET /api/assets/review-key gives that session its key. The page decrypts in memory (core/reviewAsset.js).
//
// What it does NOT do. It limits who can fetch the files. It cannot stop a signed-in person from keeping what their browser
// receives: the decrypted model is in the page's memory, the narration plays through the speakers, and anyone with the
// browser's developer tools can save either. The container only means that a response saved from the network tab, or copied
// out of a proxy log, is not a usable file by itself and is tied to one session; it is obfuscation, not DRM. Files outside
// the gated folders (the building, the props, the code) are served as before. A pilot export run with the flag off is
// unchanged.
import { createHmac, createCipheriv, randomBytes } from 'node:crypto';

export const GATED_DEFAULT = Object.freeze(['/assets/characters/', '/assets/people/', '/assets/models/patient/', '/assets/garments/', '/assets/audio/narration/', '/assets/review/']);
export const REVIEW_PREFIX = '/assets/review/';
export const CONTAINER_MAGIC = 'OVRC1';            // 5 bytes, then a 16-byte counter block, then the ciphertext
// x-overlord-gated tells the offline worker (sw.js) not to keep the response in its cache either.
export const GATED_HEADERS = Object.freeze({ 'cache-control': 'no-store, private', vary: 'Cookie', 'x-content-type-options': 'nosniff', 'x-overlord-gated': '1' });

export const gatedOn = (env = process.env) => env.OVERLORD_GATED_ASSETS === '1';
export const reviewOn = (env = process.env) => gatedOn(env) && env.OVERLORD_REVIEW_CONTAINER === '1';

/** The gated folders: OVERLORD_GATED_PATHS (comma-separated, each under /assets/ and ending in /) or the default list.
 *  /assets/review/ is always included when the flag is on, so a review file is never sent raw. */
export function gatedPrefixes(env = process.env) {
  const own = String(env.OVERLORD_GATED_PATHS || '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => /^\/assets\/[a-z0-9_\-/]+\/$/.test(s) && !s.includes('..'));
  const list = own.length ? own : [...GATED_DEFAULT];
  if (!list.includes(REVIEW_PREFIX)) list.push(REVIEW_PREFIX);
  return list;
}

/** Is this (decoded) request path one the gate holds? Compared case-insensitively, because the checkout may sit on a
 *  case-insensitive disk (macOS, Windows) where /Assets/People/ opens the same file. */
export function isGated(p, env = process.env) {
  if (!gatedOn(env)) return false;
  const q = String(p).toLowerCase().replace(/\/{2,}/g, '/');
  return gatedPrefixes(env).some((pre) => q.startsWith(pre) || q === pre.slice(0, -1));
}
export const isReviewPath = (p) => String(p).toLowerCase().replace(/\/{2,}/g, '/').startsWith(REVIEW_PREFIX);

/** A review file's name as asked for in ?f=: one path segment or a few, no dots at the start of any, nothing else. */
export function reviewName(f) {
  const s = String(f || '');
  if (!s || s.length > 200 || !/^[A-Za-z0-9_\-./]+$/.test(s)) return null;
  const parts = s.split('/');
  if (parts.some((x) => !x || x.startsWith('.'))) return null;
  return parts.join('/');
}

/** One server process's secret for review keys. A restart changes every key, which is intended: a key is good for one
 *  session on one running server. */
export function newSecret() { return randomBytes(32); }
/** The 32-byte AES key for one session's token. */
export function reviewKey(secret, token) { return createHmac('sha256', secret).update('overlord review container v1\0' + String(token)).digest(); }
/** The container: magic, a random 16-byte initial counter block, then AES-256-CTR(file). */
export function seal(buf, key, iv = randomBytes(16)) {
  const c = createCipheriv('aes-256-ctr', key, iv);
  return Buffer.concat([Buffer.from(CONTAINER_MAGIC, 'latin1'), iv, c.update(buf), c.final()]);
}
/** The inverse, for tests (the page uses WebCrypto: core/reviewAsset.js). */
export function open(container, key) {
  const b = Buffer.from(container);
  if (b.subarray(0, 5).toString('latin1') !== CONTAINER_MAGIC) return null;
  const iv = b.subarray(5, 21), c = createCipheriv('aes-256-ctr', key, iv);
  return Buffer.concat([c.update(b.subarray(21)), c.final()]);
}
/** The session cookie with Secure added when the request arrived over TLS. */
export const secureIf = (cookie, req) => (req && req.socket && req.socket.encrypted ? cookie + '; Secure' : cookie);
