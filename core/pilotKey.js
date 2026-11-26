// pilotKey.js: how a page gets a patient's answer key in the pilot build.
//
// The keys are no longer files. The server holds them outside the served folder and releases one patient's key to one
// signed-in student after that student's plan (or decision) for that patient is on record (server/pilot.mjs). This module
// is the only place the app talks to those routes:
//
//   loadKey(base, id)                the key, or null when it has not been released to this student (or there is none)
//   recordPlan(id, plan, kind)       tell the server the plan was submitted; resolves { ok, released }
//   keyAfterPlan(base, id, plan)     recordPlan, then loadKey: what a submit handler calls before it grades
//
// `base` is the content set's key folder (CONTENT.keys, e.g. "data/pilot-original/answer-keys"). For any other content
// set, and on a copy with no pilot routes behind it (a static host, tools/dev_server.py), loadKey falls back to the file,
// exactly as the loaders did before. On the pilot server that file answers 404 by design.
const SESSION_KEY = 'hemodynamic_overlord_session';
const PILOT_BASE = /(^|\/)data\/pilot-original\/answer-keys\/?$/;

function token() {
  try { const s = JSON.parse(localStorage.getItem(SESSION_KEY)); return (s && s.token) || null; } catch { return null; }
}
async function fileKey(base, id) {
  try { const r = await fetch(`${String(base).replace(/\/$/, '')}/${encodeURIComponent(id)}.json`); return r.ok ? await r.json() : null; } catch { return null; }
}

/** The answer key for a patient, or null. Never throws. `why` on the result of status() says which. */
export async function loadKey(base, id) {
  return (await status(base, id)).key;
}

/** { key, released, why }: why is 'released' | 'not-yet' (plan not on record) | 'signed-out' | 'file' | 'none'. */
export async function status(base, id) {
  if (!PILOT_BASE.test(String(base || ''))) { const key = await fileKey(base, id); return { key, released: !!key, why: key ? 'file' : 'none' }; }
  const t = token();
  if (t) {
    try {
      // Ask which patients are unlocked first (always 200). Asking for a key that is not released yet answers 403 by design,
      // and a browser logs every 403 as a console error; a student opening a bay before submitting a plan is not an error.
      const rl = await fetch('/api/pilot/released', { headers: { authorization: `Bearer ${t}` }, cache: 'no-store' });
      const jl = rl.ok ? await rl.json().catch(() => null) : null;
      if (jl && jl.ok && Array.isArray(jl.patients) && !jl.patients.includes(String(id))) return { key: null, released: false, why: 'not-yet' };
      const r = await fetch(`/api/pilot/key?patient=${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${t}` }, cache: 'no-store' });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.ok) return { key: j.key, released: true, why: 'released', releasedAt: j.releasedAt };
      if (r.status === 403) return { key: null, released: false, why: 'not-yet', message: j && j.error };
      if (r.status === 401) return { key: null, released: false, why: 'signed-out' };
      if (j && j.ok === false) return { key: null, released: false, why: 'none' };          // our server, no key for this patient
    } catch { /* offline or no server: fall through to the file */ }
  }
  const key = await fileKey(base, id);                  // a copy with no pilot routes (static host, local dev server)
  return { key, released: !!key, why: key ? 'file' : (t ? 'none' : 'signed-out') };
}

/** Put the submitted plan (or decision) on record for this patient. Resolves { ok, released, error? }. Never throws. */
export async function recordPlan(id, plan, kind = 'plan') {
  const t = token();
  if (!t) return { ok: false, released: false, error: 'signed-out' };
  try {
    const r = await fetch(`/api/pilot/plan?patient=${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: JSON.stringify({ kind, plan }) });
    const j = await r.json().catch(() => null);
    return { ok: !!(r.ok && j && j.ok), released: !!(j && j.released), error: j && j.error };
  } catch { return { ok: false, released: false, error: 'offline' }; }
}

/** Record the plan, then fetch the key it releases. What a submit handler calls before grading. */
export async function keyAfterPlan(base, id, plan, kind = 'plan') {
  await recordPlan(id, plan, kind);
  return loadKey(base, id);
}
