// answerKeys.js: the one place a draft answer key is fetched from.
//
// ============================== SEAM: pilot/ops2 (answer keys behind sign-in) ==============================
// Today a key is a static file beside the charts (<content set>/answer-keys/<id>.json), so anyone who can reach the server
// can read every key. The ops work (branch pilot/ops2, server/pilot.mjs, not merged when this was written) moves the pilot
// keys out of the served folder and releases one through GET /api/pilot/key?patient=<id> to a signed-in student once that
// student's plan for the patient is on record. Its small client module does not exist yet. When it does:
//   1. replace `released()` below with a call to it (it owns the route, the token and the plan hand-in);
//   2. the Student Workstation asks for the key when a patient is chosen, BEFORE a plan exists (ui/studentWorkflow.js
//      selectPatient, ui/mockOrDay.js load) and grades the plan with it in the browser (ui/carePlanSheet.js). With released
//      keys that first request answers "not yet", so the workstation must ask again after the plan is handed in and grade
//      then. That change is not made here; until it is, a build with released-only keys grades plans with no key.
//   3. world/js/cases.js loadKey and world/js/periop.js (the bedside decision and the debrief) already ask only after the
//      decision is recorded, so they need no change beyond this file.
// Until then this file does both: the static file first, and if that is not there, the released route with the signed-in
// session's token. A key that is not released yet comes back as null, exactly as a missing key always has.
// ===========================================================================================================
const SESSION_KEY = 'hemodynamic_overlord_session';
const token = (storage = globalThis.localStorage) => { try { return JSON.parse(storage.getItem(SESSION_KEY) || 'null')?.token || null; } catch (e) { return null; } };
async function released(id, fetchImpl, origin) {
  const t = token(); if (!t) return { key: null, why: 'not-signed-in' };
  const r = await fetchImpl(new URL(`/api/pilot/key?patient=${encodeURIComponent(id)}`, origin), { headers: { authorization: 'Bearer ' + t }, cache: 'no-store' });
  if (r.status === 403) return { key: null, why: 'not-released' };
  if (!r.ok) return { key: null, why: 'unavailable' };
  const j = await r.json(); return { key: j && j.key ? j.key : j, why: null };
}
/** One key, or null. `url` is the static address (absolute or a URL object). Never throws for a key that is not there. */
export async function loadAnswerKey(id, url, { fetchImpl = globalThis.fetch } = {}) {
  try { const r = await fetchImpl(url); if (r && r.ok) return await r.json(); } catch (e) { /* fall through to the released route */ }
  try { const u = new URL(String(url), globalThis.location ? globalThis.location.href : 'http://localhost/'); if (!/^https?:$/.test(u.protocol)) return null; return (await released(id, fetchImpl, u.origin)).key; } catch (e) { return null; }
}
