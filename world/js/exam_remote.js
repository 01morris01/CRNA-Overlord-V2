// exam_remote.js: the page's side of the server-run exam (server/exam.mjs). The only place the exam talks to the server.
// Used when the bank the page loaded has its answers held (bank.keysHeld). Every call resolves to the server's JSON, or to
// { ok: false, why, error } when it was refused or could not be reached. Never throws.
//   statusRemote()                 may this account sit, its open sitting, its record
//   startRemote()                  create a sitting (or get the one already open): the server picks the questions
//   submitRemote(sitting, unfinished)   hand in: only the sitting's id and the answers are sent
//   withdrawRemote(id)             close the open sitting without a score
//   reviewRemote(id)               the review of a scored sitting on the server's record
//   practiceRemote()               the practice-review questions with their answers
const SESSION_KEY = 'hemodynamic_overlord_session';
const token = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')?.token || null; } catch (e) { return null; } };
async function call(path, body) {
  const t = token(); if (!t) return { ok: false, why: 'signed-out', error: 'Sign in again: the exam is kept by the server.' };
  try { const r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', cache: 'no-store', headers: { authorization: 'Bearer ' + t, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) }), j = await r.json().catch(() => null);
    if (r.ok && j && j.ok) return j;
    return { ...(j || {}), ok: false, why: (j && j.why) || (r.status === 401 ? 'signed-out' : r.status === 404 ? 'no-route' : 'refused'), error: (j && j.error) || `The server answered ${r.status}.` };
  } catch (e) { return { ok: false, why: 'offline', error: 'The server could not be reached.' }; }
}
export const statusRemote = () => call('/api/exam/status');
export const startRemote = () => call('/api/exam/start', {});
export const submitRemote = (sitting, unfinished = false) => call('/api/exam/submit', { id: sitting.id, answers: sitting.answers, unfinished: unfinished === true });
export const withdrawRemote = (id) => call('/api/exam/withdraw', { id });
export const reviewRemote = (id) => call('/api/exam/review?sitting=' + encodeURIComponent(id));
export const practiceRemote = () => call('/api/exam/practice');
