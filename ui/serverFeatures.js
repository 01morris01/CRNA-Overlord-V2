/* serverFeatures.js: what the server behind this page can do, asked once, so a page can say so and not call what is off.

   Three things the Student Workstation uses need something on the server: the AI patient (POST /api/patient-chat), Booth the
   AI reviewer (POST /api/sim-operator) and the cast voices (POST /api/tts). A server answers GET /api/features with which of
   them it has. The institute's own server has none by default, and may have a local AI patient (server/features.mjs).

   Until 2026-11-23 the pages called all three on every question and fell back silently when they failed: console errors on
   every turn, a "Booth is reading your plan" line that never resolved, and nothing that said who was answering
   (docs/pilot/JOURNEY.md D9).

   A server that does not answer /api/features (an older deployment) is "unknown": the pages then try the routes as they
   always did. */

const SESSION_KEY = 'hemodynamic_overlord_session';
const tokenOf = (storage) => { try { return JSON.parse(storage?.getItem?.(SESSION_KEY) ?? 'null')?.token ?? null; } catch { return null; } };

export const UNKNOWN = Object.freeze({ known: false, tts: null, patientChat: null, simOperator: null, patientModel: null });

/** Ask once. Returns a promise of { known, tts, patientChat: false | 'local-model' | 'cloud', simOperator, patientModel }. Never rejects. */
export function loadServerFeatures({ fetchImpl = globalThis.fetch?.bind(globalThis), storage = globalThis.localStorage } = {}) {
  if (!fetchImpl) return Promise.resolve(UNKNOWN);
  const token = tokenOf(storage);
  return Promise.resolve().then(() => fetchImpl('/api/features', token ? { headers: { authorization: `Bearer ${token}` } } : undefined))
    .then((res) => (res && res.ok ? res.json() : null))
    .then((j) => (j && j.features === true ? { known: true, tts: !!j.tts, patientChat: j.patientChat === 'local-model' || j.patientChat === 'cloud' ? j.patientChat : false, simOperator: !!j.simOperator, patientModel: j.patientModel ?? null } : UNKNOWN))
    .catch(() => UNKNOWN);
}

/** A fetch that carries the signed-in user's token to this server's own /api/ routes (the local AI patient needs it). */
export function withSession(fetchImpl, storage = globalThis.localStorage) {
  if (!fetchImpl) return fetchImpl;
  return (url, opts = {}) => { const token = typeof url === 'string' && url.startsWith('/api/') ? tokenOf(storage) : null; return fetchImpl(url, token ? { ...opts, headers: { ...(opts.headers || {}), authorization: `Bearer ${token}` } } : opts); };
}

/** Who answers in the interview, in words for the page. Said before the first question, not only after. */
export function interviewKind(f = UNKNOWN) {
  const voice = f.tts === true ? 'Spoken with a cast voice.' : f.tts === false ? 'Spoken with this browser\'s own voice, if it has one; there are no cast voices on this server.' : '';
  if (f.patientChat === 'local-model') return { tag: 'local-model', label: 'AI patient (local model)', text: `AI patient (local model). Answers are written by a language model running on this institute's own server${f.patientModel ? ' (' + f.patientModel + ')' : ''}. It is shown only this chart, and an answer is used only when it can be tied to a line of the chart; otherwise the patient says they do not know. It can still phrase things wrongly: the chart is the record. ${voice}`.trim() };
  if (f.patientChat === 'cloud') return { tag: 'cloud', label: 'AI patient', text: `AI patient. Answers are written by a language model that is shown only this chart. It can still phrase things wrongly: the chart is the record. ${voice}`.trim() };
  if (f.patientChat === false) return { tag: 'chart-matched', label: 'Chart-matched patient', text: `Chart-matched patient. Each answer is picked from this chart by matching words in your question; there is no AI patient on this server. A question the matcher does not recognize gets "I'm not sure". ${voice}`.trim() };
  return { tag: 'unknown', label: 'Patient', text: 'If this server has an AI patient it answers; if not, answers are picked from the chart by matching words in your question. The line under the box says which answered.' };
}

/** Who grades the care plan, in words for the page. */
export function reviewKind(f = UNKNOWN) {
  if (f.simOperator === false) return { tag: 'built-in', text: 'Graded by the built-in check against this patient\'s draft answer key. There is no AI reviewer on this server, so nothing further is coming.' };
  if (f.simOperator === true) return { tag: 'ai', text: 'Graded by the built-in check first, then read by the AI reviewer.' };
  return { tag: 'unknown', text: '' };
}
