// contentSet.js: the one switch that decides which patients, charts, answer keys, checklists and scenarios are loaded.
//
// data/world/pilot.json holds { "contentSet": "legacy" | "pilot-original" }. Every loader asks here for its paths
// (world/js/cases.js, ui/mockOrDay.js, ui/studentWorkflow.js, ui/modelCarePlan.js, world/js/periop.js) and nothing else in
// the app names a content path. With "pilot-original" no path under the legacy set is ever requested
// (tools/pilot_network_check.py proves it in a browser; tools/pilot_export.mjs builds a folder that does not contain them).
//
// Rules: an unknown value is an error, never a silent fallback. A missing file means "legacy", so the checkout and the
// classic app behave as before; the export always carries the file. In Node, OVERLORD_CONTENT_SET overrides the file so a
// check can run either set without editing it. There is no override in a browser.
const ROOT = new URL('../', import.meta.url);
const DRAFT = 'AI-drafted for this project, awaiting faculty review';
export const CONTENT_SETS = Object.freeze({
  legacy: Object.freeze({
    id: 'legacy', index: 'data/mock-or-day/index.json', patients: 'data/mock-or-day/patients', keys: 'data/mock-or-day/answer-keys', chartViewer: 'mock-or-day/ehr.html',
    scenarioDir: 'crisis-sim/sim/scenarios',
    cases: Object.freeze({ standard: ['crisis-sim/sim/scenarios/standard_iv_healthy_001.json', 'data/rubrics/carson-newman-standard-iv-induction.json'], rsi: ['crisis-sim/sim/scenarios/rsi_full_stomach_001.json', 'data/rubrics/carson-newman-rsi-induction.json'], emergence: ['crisis-sim/sim/scenarios/emergence_residual_block_001.json', 'data/rubrics/carson-newman-anesthesia-emergence.json'] }),
    roomMap: null, planSpecs: 'ui/modelPlanSpecs.js', figures: null,
    ultrasoundTrainer: 'ultrasound/index.html',      // the recorded-clip trainer: its clips' licence is not established (data/world/pilot-content.json), so only this set offers it
    words: Object.freeze({ rubric: "the program's rubric", rubrics: "the program's rubrics", rsi: "the program's rapid sequence rubric", emergence: 'its emergence rubric', steps: "The steps are the program's own rubric items.", key: "The app's draft answer key", note: '' }),
  }),
  'pilot-original': Object.freeze({
    id: 'pilot-original', index: 'data/pilot-original/index.json', patients: 'data/pilot-original/patients', keys: 'data/pilot-original/answer-keys', chartViewer: 'pilot/chart.html',
    scenarioDir: 'data/pilot-original/scenarios',
    cases: Object.freeze({ standard: ['data/pilot-original/scenarios/pilot_standard_induction_001.json', 'data/pilot-original/checklists/pilot-standard-iv-induction.json'], rsi: ['data/pilot-original/scenarios/pilot_rapid_sequence_001.json', 'data/pilot-original/checklists/pilot-rapid-sequence-induction.json'], emergence: ['data/pilot-original/scenarios/pilot_emergence_001.json', 'data/pilot-original/checklists/pilot-emergence-extubation.json'] }),
    roomMap: 'data/pilot-original/checklists/room-map.json', planSpecs: null, figures: 'data/pilot-original/figures.json',
    ultrasoundTrainer: null,
    words: Object.freeze({ rubric: `a practice checklist (${DRAFT})`, rubrics: `practice checklists (${DRAFT})`, rsi: `the rapid sequence practice checklist (${DRAFT})`, emergence: 'the emergence practice checklist (same standing)', steps: `The steps are practice checklist items: ${DRAFT}.`, key: 'The draft answer key', note: `Patients, charts, answer keys and checklists in this build are ${DRAFT}.` }),
  }),
});
const memo = new Map();
async function readConfig(fetchImpl) {
  const env = typeof process !== 'undefined' && process.env ? process.env.OVERLORD_CONTENT_SET : undefined;
  if (env) return { contentSet: env, from: 'OVERLORD_CONTENT_SET' };
  const url = new URL('data/world/pilot.json', ROOT);
  try {
    if (fetchImpl) { const r = await fetchImpl(url); return r && r.ok ? { ...(await r.json()), from: 'data/world/pilot.json' } : { contentSet: 'legacy', from: 'default (data/world/pilot.json not served)' }; }
    if (url.protocol === 'file:') { const { readFile } = await import('node:fs/promises'); return { ...JSON.parse(await readFile(url, 'utf8')), from: 'data/world/pilot.json' }; }
    const r = await globalThis.fetch(url, { cache: 'no-cache' }); return r.ok ? { ...(await r.json()), from: 'data/world/pilot.json' } : { contentSet: 'legacy', from: 'default (data/world/pilot.json not served)' };
  } catch (e) { return { contentSet: 'legacy', from: 'default (data/world/pilot.json could not be read)' }; }
}
/** The active content set: its id, its paths (relative to the site root) and its on-screen wording. */
export function contentSet(fetchImpl) {
  const key = fetchImpl || 'default';
  if (!memo.has(key)) memo.set(key, readConfig(fetchImpl).then((c) => { const set = CONTENT_SETS[c.contentSet]; if (!set) throw new Error(`data/world/pilot.json: unknown contentSet "${c.contentSet}" (expected one of ${Object.keys(CONTENT_SETS).join(', ')})`); return { ...set, from: c.from }; }));
  return memo.get(key);
}
/** The same paths as site-absolute addresses ("/data/..."), for pages that fetch from the site root. */
export const abs = (p) => (p == null ? null : '/' + String(p).replace(/^\/+/, ''));
export function resetContentSetForTests() { memo.clear(); }
