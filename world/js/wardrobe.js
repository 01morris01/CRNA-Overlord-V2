// wardrobe.js: what a learner has earned the right to wear. Rules only: no models, no textures, no screen.
//
// Three tiers, in order. Nothing is bought and there is no currency.
//   student    street and school clothes. Everyone starts here.
//   clinical   earned by finishing the tasks required before clinicals (CLINICAL_TASKS below). It unlocks the base
//              scrubs in a small choice of colors, and the school crest as an option on them.
//   graduate   earned by passing the in-game NCE. It unlocks every scrubs set, with the crest as an option on each.
//
// A tier, once reached, is kept: the date is written into the save (game.wardrobe) and is never taken back, even if a
// later version changes the task list. Everything else is worked out from records the save already holds.
//
// This file imports nothing and touches no page, so it runs in Node as it is (tools/wardrobe.test.mjs).
// Many item ids below have no model yet. Each says so with `asset: null`; NEEDS_ASSET lists them.

/** The school. The display name lives here and nowhere else; code refers to the crest by its id. */
export const SCHOOL = { crest: 'school_crest', name: 'Merriwether University', program: 'Merriwether School of Nurse Anesthesia',
  place: 'Charlottesville, Virginia', founded: 1836, motto: 'Custos somni', mottoMeaning: 'guardian of sleep', crestBlazon: 'a gold shield on navy' };

export const TIERS = ['student', 'clinical', 'graduate'];
export const WARDROBE_VERSION = 1;

/** Every wearable the rules know about. `tier` is the tier that unlocks it. `asset` is the file or person id that shows
 *  it today, or null when there is nothing to show yet (a professional asset has to be sourced). */
export const ITEMS = {
  // student: street and school clothes
  'street-casual':        { kind: 'outfit', tier: 'student', label: 'Street clothes', asset: null },
  'street-smart':         { kind: 'outfit', tier: 'student', label: 'Smart street clothes', asset: null },
  'school-quarterzip':    { kind: 'outfit', tier: 'student', label: 'School quarter-zip and trousers', asset: null },
  // clinical: the base scrubs, two colors
  'scrubs-base-ceil':     { kind: 'scrubs', tier: 'clinical', label: 'Scrubs, ceil blue', asset: null },
  'scrubs-base-navy':     { kind: 'scrubs', tier: 'clinical', label: 'Scrubs, navy', asset: null },
  // graduate: every other scrubs set. New sets are added here as their assets arrive; a graduate holds all of them.
  'scrubs-base-teal':     { kind: 'scrubs', tier: 'graduate', label: 'Scrubs, teal', asset: null },
  'scrubs-base-wine':     { kind: 'scrubs', tier: 'graduate', label: 'Scrubs, wine', asset: null },
  'scrubs-base-graphite': { kind: 'scrubs', tier: 'graduate', label: 'Scrubs, graphite', asset: null },
  'scrubs-jogger-navy':   { kind: 'scrubs', tier: 'graduate', label: 'Jogger scrubs, navy', asset: null },
  'scrubs-jacket-navy':   { kind: 'scrubs', tier: 'graduate', label: 'Scrubs with warm-up jacket, navy', asset: null },
  // the crest: an embroidered chest emblem, an option on any scrubs the learner holds. Never on street clothes.
  [SCHOOL.crest]:         { kind: 'emblem', tier: 'clinical', label: 'School crest, embroidered on the chest', on: 'scrubs', asset: null },
};
export const NEEDS_ASSET = Object.keys(ITEMS).filter((id) => !ITEMS[id].asset);
export const DEFAULT_OUTFIT = 'street-casual';

// ---- what counts as a required task before clinicals -------------------------------------------------------------
// Each one is something the world records today. Three are held in game.collection (granted by learn.js and scan.js);
// three are skills check-offs run on the engine against the program's own rubrics (written by periop.js into
// game.or.cases[patient].attempts). A check-off counts only when it was passed from memory, without the step list and
// without opening the rubric: the save already calls anything else "assisted" and never counts it as recall.
export const CLINICAL_TASKS = [
  { id: 'plexus',    label: 'Identify the brachial plexus without labels',        collection: 'plexus-specimen' },
  { id: 'airway',    label: 'Identify the airway and neck on the model and scan', collection: 'airway-sections' },
  { id: 'regional',  label: 'Complete the regional series',                       collection: 'regional-patch' },
  { id: 'standard',  label: 'Check-off: standard IV induction',                   checkoff: 'standard',  field: 'inductionPass' },
  { id: 'rsi',       label: 'Check-off: rapid sequence induction',                checkoff: 'rsi',       field: 'inductionPass' },
  { id: 'emergence', label: 'Check-off: emergence and extubation',                field: 'emergencePass' },
];
export const CHECKOFF_UNAIDED = true;

/** The in-game NCE. One sitting, a fixed number of questions drawn from the app's own banks, one pass mark. */
export const NCE = { questions: 100, passPercent: 75, retakeHours: 20,
  /** Whole cases taken to handover on patients other than the check-off patients, before the exam opens. */
  casesToSit: 10, checkoffPatients: ['p51', 'p52', 'p53', 'p54'] };

const arr = (x) => (Array.isArray(x) ? x : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const orAttempts = (state) => Object.entries(obj(obj(obj(state && state.game).or).cases)).map(([id, c]) => [id, arr(obj(c).attempts)]);
const unaided = (a) => !CHECKOFF_UNAIDED || (a.steps === 'memory' && !a.rubricOpened);

function taskDone(state, task) {
  if (task.collection) return arr(obj(state && state.game).collection).some((c) => c && c.id === task.collection);
  return orAttempts(state).some(([, list]) => list.some((a) => a && a[task.field] === true && (!task.checkoff || a.kind === task.checkoff) && unaided(a)));
}

/** The task list with what is done: [{ id, label, done }]. */
export function clinicalTasks(state) { return CLINICAL_TASKS.map((t) => ({ id: t.id, label: t.label, done: taskDone(state, t) })); }

/** Distinct patients, other than the check-off patients, whose case was taken to handover. */
export function casesAtHandover(state) {
  return orAttempts(state).filter(([id, list]) => !NCE.checkoffPatients.includes(id) && list.some((a) => a && a.ended === 'handover')).length;
}

/** Add game.wardrobe and game.nce to a save that has none, and repair one that is malformed. Changes nothing else:
 *  the save's version, character and look are left as they are, so an older page still reads the save it wrote.
 *  Returns true when it changed the state. */
export function ensureWardrobe(state) {
  if (!state || typeof state !== 'object' || state._readonly) return false;
  const g = (state.game = obj(state.game)); let changed = false;
  const w = obj(g.wardrobe), n = obj(g.nce);
  const stamp = (v) => (Number.isFinite(v) && v > 0 ? v : null);
  const wantW = { v: WARDROBE_VERSION, clinicalAt: stamp(w.clinicalAt), graduateAt: stamp(w.graduateAt),
    outfit: typeof w.outfit === 'string' && ITEMS[w.outfit] && ITEMS[w.outfit].kind !== 'emblem' ? w.outfit : null, crest: w.crest === true };
  const wantN = { attempts: arr(n.attempts).filter((a) => a && Number.isFinite(a.t) && Number.isFinite(a.total) && Number.isFinite(a.correct)).slice(-12), passedAt: stamp(n.passedAt) };
  if (JSON.stringify(g.wardrobe) !== JSON.stringify(wantW)) { g.wardrobe = wantW; changed = true; }
  if (JSON.stringify(g.nce) !== JSON.stringify(wantN)) { g.nce = wantN; changed = true; }
  return changed;
}

/** Write down any tier the record now supports. Call it after anything that could finish a task (see HOOKS).
 *  Returns the tiers newly reached by this call, in order: [], ['clinical'], ['graduate'] or ['clinical', 'graduate']. */
export function settle(state, now = Date.now()) {
  if (!state || state._readonly) return [];
  ensureWardrobe(state); const w = state.game.wardrobe, n = state.game.nce, reached = [];
  if (!w.clinicalAt && (clinicalTasks(state).every((t) => t.done) || n.passedAt)) { w.clinicalAt = now; reached.push('clinical'); }
  if (!w.graduateAt && n.passedAt) { w.graduateAt = now; reached.push('graduate'); }
  return reached;
}

/** The tier held now. Reads only what settle() has written, so it never changes under a learner's feet. */
export function tier(state) {
  const w = obj(obj(state && state.game).wardrobe);
  return w.graduateAt ? 'graduate' : w.clinicalAt ? 'clinical' : 'student';
}

/** Everything the save unlocks: the tier, the item ids, and what is still to do for the next tier. Pure: it does not
 *  change the state. A save that was never settled reads as 'student'. */
export function unlocked(state) {
  const t = tier(state), rank = TIERS.indexOf(t), ids = Object.keys(ITEMS).filter((id) => TIERS.indexOf(ITEMS[id].tier) <= rank);
  const of = (kind) => ids.filter((id) => ITEMS[id].kind === kind), tasks = clinicalTasks(state), cases = casesAtHandover(state);
  return { tier: t, items: ids, outfits: of('outfit'), scrubs: of('scrubs'), emblems: of('emblem'),
    needsAsset: ids.filter((id) => !ITEMS[id].asset),
    next: t === 'student' ? { tier: 'clinical', tasks, done: tasks.filter((q) => q.done).length, of: tasks.length }
      : t === 'clinical' ? { tier: 'graduate', exam: 'nce', casesAtHandover: cases, casesToSit: NCE.casesToSit, maySit: maySitNce(state).ok } : null };
}

/** May this be worn now? `crest` asks for the school crest on it: only on scrubs, and only once the crest is held. */
export function canWear(state, id, { crest = false } = {}) {
  const u = unlocked(state), it = ITEMS[id];
  if (!it || it.kind === 'emblem' || !u.items.includes(id)) return false;
  return !crest || (it.kind === 'scrubs' && u.emblems.includes(SCHOOL.crest));
}

/** What the learner is wearing: their saved choice if they still may wear it, otherwise the plain default.
 *  { outfit, crest }. Pure. */
export function wearing(state) {
  const w = obj(obj(state && state.game).wardrobe), outfit = w.outfit && canWear(state, w.outfit) ? w.outfit : DEFAULT_OUTFIT;
  return { outfit, crest: !!w.crest && canWear(state, outfit, { crest: true }) };
}

/** Choose what to wear. Refused (false, nothing changed) when it is not unlocked. */
export function wear(state, id, { crest = false } = {}) {
  if (!state || state._readonly || !canWear(state, id, { crest })) return false;
  ensureWardrobe(state); state.game.wardrobe.outfit = id; state.game.wardrobe.crest = !!crest; return true;
}

/** May the learner sit the NCE now? { ok, why }. */
export function maySitNce(state, now = Date.now()) {
  const n = obj(obj(state && state.game).nce), last = arr(n.attempts).at(-1);
  if (n.passedAt) return { ok: false, why: 'passed' };
  if (tier(state) === 'student') return { ok: false, why: 'clinicals not reached' };
  if (casesAtHandover(state) < NCE.casesToSit) return { ok: false, why: 'cases' };
  if (last && now - last.t < NCE.retakeHours * 3600000) return { ok: false, why: 'wait' };
  return { ok: true, why: null };
}

/** Record one sitting of the NCE and settle the tier. The exam screen (not built) calls this once, at the end, with
 *  how many questions were asked and how many were right. A short form never passes, whatever its score.
 *  Returns { pass, percent, reached }. */
export function recordNce(state, { correct, total, form = null }, now = Date.now()) {
  if (!state || state._readonly || !Number.isFinite(correct) || !Number.isFinite(total) || total <= 0 || correct < 0 || correct > total) return { pass: false, percent: null, reached: [] };
  ensureWardrobe(state); const n = state.game.nce, percent = Math.floor(100 * correct / total), pass = total >= NCE.questions && percent >= NCE.passPercent;
  n.attempts.push({ t: now, total, correct, percent, pass, form }); if (n.attempts.length > 12) n.attempts.splice(0, n.attempts.length - 12);
  if (pass && !n.passedAt) n.passedAt = now;
  return { pass, percent, reached: settle(state, now) };
}

/** Where the game calls this module. Only the first is wired today (save.js); the rest are for whoever builds the
 *  screens, and are listed here so they are found by reading one file. */
export const HOOKS = [
  ['world/js/save.js load()',            'ensureWardrobe(state); settle(state)   WIRED: every save gains the fields, and a save that already meets the rule is settled on load'],
  ['world/js/learn.js finishRun()',      'settle(state) after grant(); a returned "clinical" is the moment to announce the scrubs'],
  ['world/js/scan.js (airway round)',    'settle(state) after grant(state, "airway-sections")'],
  ['world/js/periop.js finish()',        'settle(state) after the attempt is pushed to game.or.cases'],
  ['the NCE screen (not built)',         'maySitNce(state) to open it; recordNce(state, { correct, total, form }) once at the end'],
  ['the wardrobe / character screen',    'unlocked(state) for what to offer; wear(state, id, { crest }) to choose; wearing(state) for what to draw'],
  ['world/js/places.js next()',          'unlocked(state).next for the one line that says what is left before clinicals'],
];
