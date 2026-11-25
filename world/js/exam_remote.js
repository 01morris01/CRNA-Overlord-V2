// exam_remote.js: the page's side of server scoring (server/exam.mjs). The only place the exam talks to the server.
//   submitRemote(sitting)   hand in a finished sitting: { ok, score, review, attempt } or { ok: false, why, detail, until, error }
//   reviewRemote(id)        the review of a sitting on the server's record: { ok, review, score } or { ok: false }
// Used only when the bank the page loaded has its answers held (bank.keysHeld). Never throws.
const SESSION_KEY = 'hemodynamic_overlord_session';
const token = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')?.token || null; } catch (e) { return null; } };
async function call(path, init = {}) {
  const t = token(); if (!t) return { ok: false, why: 'signed-out', error: 'Sign in again to hand in the sitting.' };
  try { const r = await fetch(path, { ...init, cache: 'no-store', headers: { ...(init.headers || {}), authorization: 'Bearer ' + t } }), j = await r.json().catch(() => null);
    if (r.ok && j && j.ok) return j;
    return { ok: false, why: (j && j.why) || (r.status === 401 ? 'signed-out' : r.status === 404 ? 'no-route' : 'refused'), detail: j && j.detail, until: j && j.until, error: (j && j.error) || `The server answered ${r.status}.` };
  } catch (e) { return { ok: false, why: 'offline', error: 'The server could not be reached.' }; }
}
export const submitRemote = (sitting) => call('/api/exam/submit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sitting: { id: sitting.id, form: sitting.form, formVersion: sitting.formVersion, startedAt: sitting.startedAt, order: sitting.order, itemVersions: sitting.itemVersions, answers: sitting.answers } }) });
export const reviewRemote = (id) => call('/api/exam/review?sitting=' + encodeURIComponent(id));
