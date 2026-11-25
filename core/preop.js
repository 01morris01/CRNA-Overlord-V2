/**
 * preop.js: the pre-op work as one thing that can be saved to the server and brought back on another device.
 *
 * The Student Workstation writes a care plan and an interview per patient and one session (core/userScope.js names the keys).
 * None of that used to leave the browser, so a plan submitted on one device was missing on the next (docs/pilot/JOURNEY.md
 * D3). collect() gathers the signed-in user's keys into one object; apply() writes such an object back into the keys the
 * workstation reads. core/auth.js stores the object under the user's save key with a "::preop" suffix and syncs it as a
 * third slot beside the app and the world; core/merge.js settles two copies per patient (a submitted plan is never replaced
 * by a draft; interview turns from both are kept).
 *
 * Pure functions over a storage object: no network and no window, so the checks run them under Node.
 */
import { userOf, parseKey, isMine, planKey, interviewKey, studentSessionKey } from './userScope.js';

const read = (storage, key) => { try { const raw = storage.getItem(key); return raw == null ? null : JSON.parse(raw); } catch { return null; } };
const keysOf = (storage) => { const out = []; try { for (let i = 0; i < storage.length; i++) out.push(storage.key(i)); } catch { /* storage blocked */ } return out.filter((k) => typeof k === 'string'); };
const stamp = (v) => (typeof v === 'number' ? v : typeof v === 'string' ? (Date.parse(v) || 0) : 0);

/** Everything the signed-in user has done at the workstation in this browser. The same work always gives the same object. */
export function collect(storage = globalThis.localStorage, userId = userOf(storage)) {
  const out = { v: 1, plans: {}, interviews: {}, session: null, updatedAt: 0 };
  if (!userId) return out;
  for (const key of keysOf(storage).sort()) {
    if (!isMine(key, userId)) continue;
    const k = parseKey(key), val = read(storage, key); if (val == null) continue;
    if (k.kind === 'plan') { out.plans[k.patient] = val; out.updatedAt = Math.max(out.updatedAt, stamp(val.savedAt), stamp(val.submittedAt)); }
    else if (k.kind === 'interview') { if (Array.isArray(val) && val.length) out.interviews[k.patient] = val; }
    else { out.session = val; out.updatedAt = Math.max(out.updatedAt, stamp(val.updatedAt)); }
  }
  return out;
}

/** Write a collected object into the keys the workstation reads, for the signed-in user. Returns how many keys changed. */
export function apply(storage, blob, userId = userOf(storage)) {
  if (!userId || !blob || typeof blob !== 'object') return 0;
  let n = 0;
  const put = (key, val) => { const text = JSON.stringify(val); try { if (storage.getItem(key) !== text) { storage.setItem(key, text); n++; } } catch { /* storage full or blocked */ } };
  for (const [id, plan] of Object.entries(blob.plans || {})) if (plan) put(planKey(storage, id, userId), plan);
  for (const [id, turns] of Object.entries(blob.interviews || {})) if (Array.isArray(turns)) put(interviewKey(storage, id, userId), turns);
  if (blob.session && typeof blob.session === 'object') put(studentSessionKey(storage, userId), blob.session);
  return n;
}

/**
 * Remove pre-op work from this browser: the given user's, and anything under the old keys that carry no user (left by a
 * copy of the app from before the keys were scoped; it belongs to nobody who can be named). Returns the keys removed.
 */
export function clear(storage = globalThis.localStorage, userId = userOf(storage)) {
  const gone = [];
  for (const key of keysOf(storage)) {
    const k = parseKey(key); if (!k) continue;
    if (k.user === null || (userId && isMine(key, userId))) { try { storage.removeItem(key); gone.push(key); } catch { /* storage blocked */ } }
  }
  return gone;
}
