// pilot.mjs: faculty answer keys are released by the server, one patient at a time, and only after the asking student
// has a plan or decision on record for that patient.
//
// Until 2026-11-24 the keys were static files (data/pilot-original/answer-keys/pNN.json) and the server sends any static
// file to anyone, signed in or not. A student could read every key before opening a chart. Now:
//
//   * the export tool puts the keys OUTSIDE the served folder (<export>.protected/answer-keys/), and the static half
//     refuses the old path even when a whole checkout is served (ops.mjs, staticDenied);
//   * POST /api/pilot/plan?patient=p61   (signed in)  records that this student submitted a plan or a decision for p61.
//     The first submission is kept unchanged; later ones are kept beside it. What was submitted is stored so that the
//     person running the pilot can see that a key was unlocked with a real plan and not an empty one;
//   * GET  /api/pilot/key?patient=p61    (signed in)  answers 403 until that record exists, then the key.
//   * GET  /api/pilot/released           (signed in)  the patient ids this student has unlocked.
//
// The gate is per student and per patient. It does not stop a student who has submitted a plan from passing the key to
// someone else; nothing on a web page can. Keys are drafts for faculty review and say so in their own text.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const ID = /^[a-z][a-z0-9_-]{1,31}$/;                 // p61, and nothing that could be a path
const MAX_PLAN_BYTES = 64 * 1024;
const MAX_LATER = 20;

/** Where the keys are. The deploy states it (OVERLORD_PROTECTED); otherwise the folder the export tool writes beside
 *  the export (<root>.protected); otherwise, in a plain checkout, the tracked files (which the static half refuses). */
export function keysDir(root, env = process.env) {
  const stated = (env.OVERLORD_PROTECTED || '').trim();
  for (const d of [stated && join(stated, 'answer-keys'), `${root}.protected/answer-keys`, join(root, 'data', 'pilot-original', 'answer-keys')]) {
    if (d && existsSync(d)) return d;
  }
  return null;
}

/** True when a submitted plan says something: an object with at least one non-empty value somewhere in it. */
export function hasContent(v, depth = 0) {
  if (depth > 6 || v == null) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (typeof v === 'number' || typeof v === 'boolean') return true;
  if (Array.isArray(v)) return v.some((x) => hasContent(x, depth + 1));
  if (typeof v === 'object') return Object.values(v).some((x) => hasContent(x, depth + 1));
  return false;
}

export function openPilot(dataDir, { root, env = process.env } = {}) {
  const plansDir = join(dataDir, 'pilot', 'plans');
  mkdirSync(plansDir, { recursive: true });
  const dir = keysDir(root, env);
  const file = (userId, patient) => join(plansDir, `${sha256(userId)}__${patient}.json`);
  const read = (userId, patient) => { try { return JSON.parse(readFileSync(file(userId, patient), 'utf8')); } catch { return null; } };
  const known = (patient) => ID.test(String(patient || '')) && !!dir && existsSync(join(dir, `${patient}.json`));
  return {
    get keysAvailable() { return !!dir; },
    get keyCount() { try { return readdirSync(dir).filter((f) => f.endsWith('.json')).length; } catch { return 0; } },

    /** Record a plan or decision. Returns { ok, released, first } or { ok: false, code, error }. */
    recordPlan(who, patient, body) {
      if (!ID.test(String(patient || ''))) return { ok: false, code: 400, error: 'Unknown patient.' };
      if (!known(patient)) return { ok: false, code: 404, error: 'There is no key for this patient.' };
      const kind = body && body.kind === 'decision' ? 'decision' : 'plan';
      const plan = body && typeof body === 'object' ? (body.plan ?? body.decision ?? null) : null;
      if (!plan || typeof plan !== 'object' || !hasContent(plan)) return { ok: false, code: 400, error: 'Submit your plan first: an empty plan does not release the key.' };
      const text = JSON.stringify(plan);
      if (Buffer.byteLength(text) > MAX_PLAN_BYTES) return { ok: false, code: 413, error: 'The plan is too large.' };
      const entry = { at: new Date().toISOString(), kind, plan };
      const cur = read(who.userId, patient);
      const next = cur ? { ...cur, later: [...(cur.later || []), entry].slice(-MAX_LATER), submissions: (cur.submissions || 1) + 1 }
        : { userId: who.userId, displayName: who.displayName, patient, first: entry, later: [], submissions: 1 };
      const f = file(who.userId, patient), tmp = `${f}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(next), 'utf8'); renameSync(tmp, f);
      return { ok: true, released: true, first: !cur, firstAt: next.first.at };
    },

    /** The key, if this student has a plan on record for this patient. */
    key(who, patient) {
      if (!ID.test(String(patient || '')) || !known(patient)) return { ok: false, code: 404, error: 'There is no key for this patient.' };
      const rec = read(who.userId, patient);
      if (!rec) return { ok: false, code: 403, error: 'The key for this patient is released after you submit your plan for them.', released: false };
      try { return { ok: true, key: JSON.parse(readFileSync(join(dir, `${patient}.json`), 'utf8')), releasedAt: rec.first.at }; }
      catch { return { ok: false, code: 500, error: 'The key could not be read.' }; }
    },

    released(who) {
      const prefix = `${sha256(who.userId)}__`;
      try { return readdirSync(plansDir).filter((f) => f.startsWith(prefix) && f.endsWith('.json')).map((f) => f.slice(prefix.length, -5)).sort(); } catch { return []; }
    },
  };
}

// ---------------------------------------------------------------- a build that must make browsers forget an older one

/**
 * The service worker a pilot export answers with at /sw.js. The classic app (index.html, not in the export) registered
 * /sw.js with a cache-first worker that precached the classic shell, including question-bank scripts. A browser that
 * visited such a build keeps that worker and its cache for this origin indefinitely: the export has no sw.js, the update
 * check gets a 404, and a failed update check leaves the old worker in charge. So the export answers /sw.js with this
 * instead: it takes over at once, deletes every cache of the origin, unregisters itself, and reloads the open pages so
 * that they are served from the network. localStorage (the session and the saves) is not touched.
 */
export const TOMBSTONE_SW = `// Overlord pilot export: this build has no offline cache. This worker replaces an older one and removes its caches.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) await caches.delete(k);
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({ type: 'window' })) { try { c.navigate(c.url); } catch (e) { /* the page reloads on its next visit */ } }
  })());
});
// No fetch handler: every request goes to the network.
`;
