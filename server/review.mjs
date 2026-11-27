// review.mjs: material that faculty and developers review before students may see it, served only to named reviewer accounts.
//
//   GET /api/review/access       200 { reviewer: true|false } for anyone, signed in or not. The page asks this first, so a
//                                student's browser never requests the draft and never logs a refused request; it reveals only
//                                whether this account is a reviewer, which the account holder already knows.
//   GET /api/review/spinal-kit   the kit-based spinal sequence draft (server/review/spinal-kit-draft.json): 200 for a reviewer,
//                                401 signed out, 403 for anyone else. The file sits under server/, which the static half never
//                                sends (ops.mjs staticDenied), and the pilot export does not carry it.
//
// Reviewers are listed by the operator, never by the page: OVERLORD_REVIEWERS (comma-separated usernames) and/or
// <data>/reviewers.json (["name", ...]). Usernames compare case-insensitively, as accounts do (store.mjs). Create the reviewer's
// account first, then list it: on an instance with open registration a listed name that does not exist yet could be taken.
// Nothing a student can set (a URL, a console call, an edited save) changes this list.
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REVIEW_FILES = { 'spinal-kit': join(HERE, 'review', 'spinal-kit-draft.json') };

export function reviewersFrom(dataDir, env = process.env) {
  const out = new Set(String(env.OVERLORD_REVIEWERS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  const f = dataDir ? join(dataDir, 'reviewers.json') : null;
  if (f && existsSync(f)) { try { for (const n of JSON.parse(readFileSync(f, 'utf8'))) if (typeof n === 'string' && n.trim()) out.add(n.trim().toLowerCase()); } catch { /* a broken list grants nothing */ } }
  return out;
}

/** -> { code, body }. `who` is store.whoIs(token) or null. */
export function reviewGet(name, who, reviewers) {
  if (name === 'access') return { code: 200, body: { ok: true, signedIn: !!who, reviewer: !!who && reviewers.has(String(who.userId || '').toLowerCase()) } };
  if (!who) return { code: 401, body: { ok: false, error: 'Sign in again.' } };
  if (!reviewers.has(String(who.userId || '').toLowerCase())) return { code: 403, body: { ok: false, error: 'This material is for faculty and developer review only.' } };
  const f = REVIEW_FILES[name]; if (!f || !existsSync(f)) return { code: 404, body: { ok: false, error: 'No such review item.' } };
  return { code: 200, body: { ok: true, reviewOnly: true, item: JSON.parse(readFileSync(f, 'utf8')) } };
}
