// program.js: where a learner stands in the school, worked out from the save. Rules only: no page, no models.
//
// Four stages, in order, each entered once and never left:
//   sim-center     everyone starts here: the tasks and check-offs required before clinicals
//   clinicals      entered when all six tasks are done. Unlocks the Merriwether clinical scrubs.
//   nce-eligible   entered when enough whole cases have been taken to handover. Unlocks the in-game practice exam.
//   graduate       entered on the first pass of the in-game practice exam. Unlocks the full scrub selection.
//
// Everything here is a GAME RULE of this app. None of it is a rule of the NBCRNA, of the National Certification
// Examination, or of any real program, and nothing here predicts a result on any real examination.
//
// The rules themselves (the six tasks, the pass mark, the wait, the number of cases, what each tier may wear) live in
// wardrobe.js. This file adds what a screen needs: stages with their requirements and the record that satisfied each,
// one-way milestones written into the save with dates (game.program), the two unlocks, the sitting in progress, what
// may be chosen at the mirror, and how two devices' copies of this record are brought together.
//
// It imports only wardrobe.js, so it runs in Node as it is (tools/program.test.mjs).
import { CLINICAL_TASKS, NCE, ITEMS, TIERS, SCHOOL, ensureWardrobe, settle as settleTier, tier, unlocked, canWear, wearing, clinicalTasks, handoverCases, recordNce, CHECKOFF_UNAIDED } from './wardrobe.js';

export const PROGRAM_VERSION = 1;
export const OWNER_TO_CONFIRM = 'game rule, owner to confirm';
export const EXAM_NAME = 'In-game practice exam';
export const EXAM_DISCLAIMER = 'This is an in-game practice exam written for this app. It is not the National Certification Examination, it is not affiliated with or endorsed by the NBCRNA, and a score here does not predict a result on any real examination.';

export const STAGES = [
  { id: 'sim-center',   label: 'Simulation Center',      blurb: 'The tasks and check-offs required before clinicals. There is no Simulation Center building yet: the tasks are done in the anatomy gallery and the operating room.' },
  { id: 'clinicals',    label: 'Clinicals',              blurb: 'Whole cases on the day’s patients, from the first monitor to handover. The hospital tower is not built: cases run in this building\u2019s operating room and endoscopy suite.' },
  { id: 'nce-eligible', label: 'Practice-exam eligible', blurb: 'The in-game practice exam is open to you.' },
  { id: 'graduate',     label: 'Graduate',               blurb: 'You passed the in-game practice exam.' },
];
const STAGE_IDS = STAGES.map((s) => s.id), MILESTONES = STAGE_IDS.slice(1);

/** The case requirement for the in-game practice exam, in words and in numbers. One place, so a screen, a test and the
 *  report all say the same thing. */
export const CASE_RULE = {
  count: NCE.casesToSit, excluded: NCE.checkoffPatients,
  kind: 'a whole general anesthetic in the operating room or the endoscopy suite, ended at handover (not stopped early)',
  counts: 'One per patient: a second case on the same patient does not add to the count. Cases run with the step list count. Cases run before clinicals began count. The four check-off patients do not count.',
  status: OWNER_TO_CONFIRM,
};

/** The two things a learner is given, each exactly once, each tied to one milestone. Nothing else is ever handed out. */
export const UNLOCKS = {
  'clinical-scrubs': { milestone: 'clinicals', label: 'Merriwether clinical scrubs', what: 'The base scrubs in ceil blue and navy, with the school crest as an option.' },
  'full-scrubs':     { milestone: 'graduate',  label: 'The full scrub selection',    what: 'Every scrubs set, with the school crest as an option on each.' },
};
const unlockItems = (id) => Object.keys(ITEMS).filter((k) => ITEMS[k].tier === (id === 'clinical-scrubs' ? 'clinical' : 'graduate'));

/** What can be shown on a person today for a wardrobe item: the existing "scrubs" person in a color. Items that are not
 *  listed have no model yet (wardrobe.js asset: null) and are shown as earned but not yet wearable. These are stand-ins
 *  that already exist in the build, not new art. */
export const STAND_INS = {
  'scrubs-base-ceil': { person: 'scrubs', colour: 'ceil' }, 'scrubs-base-navy': { person: 'scrubs', colour: 'navy' },
  'scrubs-base-teal': { person: 'scrubs', colour: 'teal' }, 'scrubs-base-wine': { person: 'scrubs', colour: 'wine' }, 'scrubs-base-graphite': { person: 'scrubs', colour: 'graphite' },
};
const itemForLook = (person, colour) => Object.keys(STAND_INS).find((id) => STAND_INS[id].person === person && STAND_INS[id].colour === colour) || null;

const arr = (x) => (Array.isArray(x) ? x : []);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const stamp = (v) => (Number.isFinite(v) && v > 0 ? v : null);
const HOUR = 3600000;

// ---------------------------------------------------------------------------------------------------------------- the save
/** Add game.program to a save that has none and repair one that is malformed. Additive: nothing else is touched and the
 *  save's version is not changed, so a page from before this file still reads the save. Returns true when it changed. */
export function ensureProgram(state) {
  if (!state || typeof state !== 'object' || state._readonly) return false;
  ensureWardrobe(state); const g = state.game, p = obj(g.program), m = obj(p.milestones), want = { v: PROGRAM_VERSION, milestones: {}, unlocks: [], sitting: null, voided: arr(p.voided).filter((q) => q && typeof q.id === 'string' && stamp(q.at)).slice(-5) };
  for (const id of MILESTONES) { const q = obj(m[id]); want.milestones[id] = stamp(q.at) ? { at: q.at, by: q.by === undefined ? null : q.by } : null; }
  const seen = new Set();
  for (const u of arr(p.unlocks)) if (u && UNLOCKS[u.id] && stamp(u.at) && !seen.has(u.id)) { seen.add(u.id); want.unlocks.push({ id: u.id, milestone: UNLOCKS[u.id].milestone, at: u.at, seenAt: stamp(u.seenAt) }); }
  const s = p.sitting;
  if (s && typeof s === 'object' && typeof s.id === 'string' && typeof s.form === 'string' && stamp(s.startedAt) && arr(s.order).length) want.sitting = { ...s, answers: obj(s.answers), at: obj(s.at) };
  if (JSON.stringify(g.program) !== JSON.stringify(want)) { g.program = want; return true; }
  return false;
}

/** Write down every stage the record now supports, and hand out what that stage unlocks. Called from save.js on every
 *  load and every save, so no screen has to remember to. Returns what this call newly wrote:
 *  { milestones: [ids], unlocks: [ids] }. A milestone once written is never removed, whatever happens to the records. */
export function settleProgram(state, now = Date.now()) {
  const out = { milestones: [], unlocks: [] };
  if (!state || state._readonly) return out;
  ensureProgram(state); settleTier(state, now);
  const g = state.game, p = g.program, w = g.wardrobe, n = g.nce, M = p.milestones;
  const reach = (id, at, by) => { if (M[id]) return; M[id] = { at, by }; out.milestones.push(id); };
  if (w.clinicalAt) reach('clinicals', w.clinicalAt, { tasks: clinicalTasks(state).filter((t) => t.done).map((t) => ({ id: t.id, record: t.evidence.record, at: t.evidence.at })) });
  if (M.clinicals) { const cases = handoverCases(state);
    if (cases.length >= CASE_RULE.count) reach('nce-eligible', now, { cases: cases.slice(0, CASE_RULE.count).map((c) => ({ patient: c.patient, at: c.at })) });
    else if (n.passedAt) reach('nce-eligible', n.passedAt, { note: 'a pass was already on record' }); }
  if (n.passedAt && M['nce-eligible']) { const a = arr(n.attempts).find((q) => q && q.pass); reach('graduate', w.graduateAt || n.passedAt, a ? { attempt: a.id || null, form: a.form || null, percent: a.percent } : { note: 'a pass was already on record' }); }
  for (const id of Object.keys(UNLOCKS)) { const ms = M[UNLOCKS[id].milestone]; if (ms && !p.unlocks.some((u) => u.id === id)) { p.unlocks.push({ id, milestone: UNLOCKS[id].milestone, at: ms.at, seenAt: null }); out.unlocks.push(id); } }
  return out;
}

/** The stage held now. Reads only what settleProgram() has written. */
export function stage(state) { const M = obj(obj(obj(state && state.game).program).milestones); for (let i = MILESTONES.length - 1; i >= 0; i--) if (M[MILESTONES[i]] && M[MILESTONES[i]].at) return MILESTONES[i]; return 'sim-center'; }

/** Unlocks the learner has not been told about yet, oldest first. markSeen() is called when the notice is shown. */
export function unseenUnlocks(state) { return arr(obj(obj(state && state.game).program).unlocks).filter((u) => !u.seenAt).map((u) => ({ ...u, ...UNLOCKS[u.id] })); }
export function markSeen(state, id, now = Date.now()) { if (!state || state._readonly) return false; ensureProgram(state); const u = state.game.program.unlocks.find((q) => q.id === id); if (!u || u.seenAt) return false; u.seenAt = now; return true; }

// ---------------------------------------------------------------------------------------------------------------- the exam gate
/** May the learner start or resume a sitting now? { ok, why, until, resume }.
 *  why: null | 'passed' | 'not-eligible' | 'wait'. A sitting already in progress may always be resumed. */
export function maySit(state, now = Date.now()) {
  const g = obj(state && state.game), n = obj(g.nce), p = obj(g.program), last = arr(n.attempts).at(-1);
  if (n.passedAt) return { ok: false, why: 'passed', until: null, resume: false };
  if (!obj(p.milestones)['nce-eligible']) return { ok: false, why: 'not-eligible', until: null, resume: false };
  if (p.sitting) return { ok: true, why: null, until: null, resume: true };
  if (last && now - last.t < NCE.retakeHours * HOUR) return { ok: false, why: 'wait', until: last.t + NCE.retakeHours * HOUR, resume: false };
  return { ok: true, why: null, until: null, resume: false };
}

/** Record one finished sitting. Called once by exam.js submitSitting(); a second call with the same sitting id changes
 *  nothing and returns the attempt already on record. Returns { attempt, pass, percent, first, milestones, unlocks }. */
export function recordSitting(state, { id, form, formVersion, formStatus, of, correct, total, startedAt, byObjective, answers }, now = Date.now()) {
  if (!state || state._readonly || typeof id !== 'string' || !id) return { attempt: null, pass: false, percent: null, first: false, milestones: [], unlocks: [] };
  ensureProgram(state); const n = state.game.nce, had = n.attempts.find((a) => a && a.id === id);
  if (had) return { attempt: had, pass: !!had.pass, percent: had.percent, first: false, milestones: [], unlocks: [] };
  const before = !!n.passedAt, r = recordNce(state, { correct, total, form, of, more: { id, formVersion, formStatus, of, startedAt, byObjective, answers } }, now);
  if (r.percent === null) return { attempt: null, pass: false, percent: null, first: false, milestones: [], unlocks: [] };
  if (state.game.program.sitting && state.game.program.sitting.id === id) state.game.program.sitting = null;
  const s = settleProgram(state, now);
  return { attempt: n.attempts.find((a) => a.id === id), pass: r.pass, percent: r.percent, first: r.pass && !before, milestones: s.milestones, unlocks: s.unlocks };
}

// ---------------------------------------------------------------------------------------------------------------- what a screen shows
const when = (at) => (stamp(at) ? at : null);
/** Everything the "Your program" sheet shows. Pure: it does not change the save.
 *  Every requirement carries done/not-done and the evidence: which record satisfied it, and when. */
export function status(state, now = Date.now()) {
  const g = obj(state && state.game), p = obj(g.program), M = obj(p.milestones), n = obj(g.nce), cur = stage(state), tasks = clinicalTasks(state), cases = handoverCases(state);
  const passing = arr(n.attempts).find((a) => a && a.pass) || null, sit = maySit(state, now);
  const req = {
    'sim-center': [{ id: 'enrolled', label: 'Enrolled at ' + SCHOOL.name, done: true, evidence: { record: 'createdAt', at: when(state && state.createdAt), note: null } }],
    clinicals: tasks.map((t) => ({ id: t.id, label: t.label, done: t.done, evidence: t.evidence, note: t.id === 'standard' || t.id === 'rsi' || t.id === 'emergence' ? (CHECKOFF_UNAIDED ? 'Counts only when run from memory with the rubric closed.' : null) : null })),
    'nce-eligible': [
      { id: 'clinicals', label: 'Clinicals begun', done: !!M.clinicals, evidence: M.clinicals ? { record: 'game.program.milestones.clinicals', at: M.clinicals.at, note: null } : null },
      { id: 'cases', label: `${CASE_RULE.count} whole cases taken to handover, on ${CASE_RULE.count} different patients`, done: cases.length >= CASE_RULE.count || !!M['nce-eligible'], have: Math.min(cases.length, CASE_RULE.count), need: CASE_RULE.count, counted: cases.length,
        evidence: cases.length ? { record: 'game.or.cases', at: cases[Math.min(cases.length, CASE_RULE.count) - 1].at, note: null, cases } : null, note: `${CASE_RULE.counts} (${CASE_RULE.status}.)` },
    ],
    graduate: [
      { id: 'eligible', label: 'Eligible for the in-game practice exam', done: !!M['nce-eligible'], evidence: M['nce-eligible'] ? { record: 'game.program.milestones.nce-eligible', at: M['nce-eligible'].at, note: null } : null },
      { id: 'exam', label: `Pass the in-game practice exam at ${NCE.passPercent}% or more`, done: !!n.passedAt, evidence: passing ? { record: 'game.nce.attempts', at: passing.t, note: `${passing.correct} of ${passing.total} (${passing.percent}%) on form ${passing.form || '?'}${passing.formStatus === 'demo' ? ', a demonstration form' : ''}`, attempt: passing.id || null } : null,
        note: `${NCE.retakeHours} hours between sittings. (${OWNER_TO_CONFIRM}.)` },
    ],
  };
  const stages = STAGES.map((s, i) => { const ms = i === 0 ? { at: when(state && state.createdAt) } : M[s.id]; const un = Object.keys(UNLOCKS).filter((id) => UNLOCKS[id].milestone === s.id);
    return { ...s, reached: i === 0 || !!ms, at: ms ? ms.at : null, current: s.id === cur, requirements: req[s.id],
      unlocks: un.map((id) => { const u = arr(p.unlocks).find((q) => q.id === id); return { id, ...UNLOCKS[id], items: unlockItems(id), held: !!u, at: u ? u.at : null }; })
        .concat(s.id === 'nce-eligible' ? [{ id: 'exam', label: 'The in-game practice exam opens', what: 'An exam of this app’s own questions. Not a real examination.', items: [], held: !!M['nce-eligible'], at: M['nce-eligible'] ? M['nce-eligible'].at : null, access: true }] : []) }; });
  const ni = STAGE_IDS.indexOf(cur) + 1, nextStage = ni < STAGES.length ? stages[ni] : null;
  const next = nextStage ? { stage: nextStage.id, label: nextStage.label, left: nextStage.requirements.filter((r) => !r.done).map((r) => ({ id: r.id, label: r.label, have: r.have, need: r.need })), unlocks: nextStage.unlocks.map((u) => u.label) } : null;
  // the wardrobe: every item, held or locked, and why
  const u = unlocked(state), wear = wearing(state), rank = TIERS.indexOf(u.tier);
  const items = Object.keys(ITEMS).map((id) => { const it = ITEMS[id], held = TIERS.indexOf(it.tier) <= rank, stand = STAND_INS[id] || null;
    return { id, label: it.label, kind: it.kind, tier: it.tier, held, hasModel: !!it.asset, standIn: stand, wearable: held && (!!it.asset || !!stand), worn: wear.outfit === id || (it.kind === 'emblem' && wear.crest),
      reason: held ? (it.asset ? 'Held.' : stand ? 'Held. Worn today as the existing scrubs figure in this color; its own model has not been approved yet.' : 'Earned, not yet wearable: no model has been approved for it yet.')
        : it.tier === 'clinical' ? 'Locked: unlocks when clinicals begin.' : it.tier === 'graduate' ? 'Locked: unlocks when you pass the in-game practice exam.' : 'Locked.' }; });
  const last = arr(n.attempts).at(-1) || null;
  return { stage: cur, stageIndex: STAGE_IDS.indexOf(cur), stages, next,
    wardrobe: { tier: u.tier, wearing: wear, items, held: items.filter((i) => i.held), locked: items.filter((i) => !i.held) },
    exam: { name: EXAM_NAME, passPercent: NCE.passPercent, retakeHours: NCE.retakeHours, eligible: !!M['nce-eligible'], passedAt: stamp(n.passedAt), maySit: sit, sitting: p.sitting ? { id: p.sitting.id, form: p.sitting.form, startedAt: p.sitting.startedAt, answered: Object.keys(obj(p.sitting.answers)).length, of: arr(p.sitting.order).length } : null,
      attempts: arr(n.attempts).map((a) => ({ id: a.id || null, t: a.t, form: a.form, formVersion: a.formVersion ?? null, formStatus: a.formStatus || null, total: a.total, correct: a.correct, percent: a.percent, pass: !!a.pass })), last },
    unlocks: arr(p.unlocks).map((q) => ({ ...q, ...UNLOCKS[q.id] })) };
}

// ---------------------------------------------------------------------------------------------------------------- the mirror
/** May this person-and-color be chosen now? Only the scrubs figure's named colors are earned; every other choice is
 *  as free as it was. A look that is already saved is always kept, even if today's rule would not offer it new:
 *  nobody's character changes under them. { ok, item, why, kept } */
export function lookAllowed(state, { person, colour }, saved = obj(state && state.character)) {
  const item = itemForLook(person, colour);
  if (!item || canWear(state, item)) return { ok: true, item, why: null, kept: false };
  if (saved && saved.person === person && saved.colour === colour) return { ok: true, item, why: 'Kept from before scrubs were earned.', kept: true };
  return { ok: false, item, why: ITEMS[item].tier === 'clinical' ? 'Unlocks when clinicals begin.' : 'Unlocks when you pass the in-game practice exam.', kept: false };
}
/** Save a choice made at the mirror. Refused, with nothing changed, when it is locked. */
export function chooseLook(state, { name, person, colour }) {
  if (!state || state._readonly) return { ok: false, why: 'This save cannot be changed.' };
  const a = lookAllowed(state, { person, colour }); if (!a.ok) return a;
  ensureProgram(state); state.character = { name, person, colour };
  state.game.wardrobe.outfit = a.item && canWear(state, a.item) ? a.item : null; if (!state.game.wardrobe.outfit) state.game.wardrobe.crest = false;
  return a;
}

// ---------------------------------------------------------------------------------------------------------------- two devices
/** Fold another copy of the same account's save into this one, for the parts that only ever move forward: the
 *  collection, the cases on record, the exam attempts, the milestones, the unlocks and the sitting in progress.
 *  Used when two devices wrote at once and one copy displaced the other (core/sync.js), so a stage reached or an exam
 *  sat on one device is never lost to an older copy on another. Everything else in the save is left as it is in `into`.
 *  Earliest date wins for anything dated. Returns true when `into` changed. */
export function mergeProgress(into, from) {
  if (!into || into._readonly || !from || typeof from !== 'object' || into.v !== from.v) return false;
  const was = JSON.stringify(into.game); ensureProgram(into); const g = into.game, f = obj(from.game), fp = obj(f.program), fw = obj(f.wardrobe), fn = obj(f.nce);
  const early = (a, b) => (stamp(a) && stamp(b) ? Math.min(a, b) : stamp(a) || stamp(b));
  // what was earned and what was done
  g.collection = arr(g.collection); for (const c of arr(f.collection)) if (c && c.id && !g.collection.some((q) => q.id === c.id)) g.collection.push(c);
  const fc = obj(obj(f.or).cases);
  if (Object.keys(fc).length) { const or = (g.or = obj(g.or)), gc = (or.cases = obj(or.cases));
    for (const [id, c] of Object.entries(fc)) { const mine = (gc[id] = obj(gc[id])), list = (mine.attempts = arr(mine.attempts));
      for (const a of arr(obj(c).attempts)) if (a && Number.isFinite(a.t) && !list.some((q) => q.t === a.t)) list.push(a);
      list.sort((a, b) => a.t - b.t); if (list.length > 12) { const keep = list.filter((a) => a.ended === 'handover').slice(0, 1), rest = list.filter((a) => !keep.includes(a)).slice(-(12 - keep.length)); mine.attempts = [...keep, ...rest].sort((a, b) => a.t - b.t); } } }
  // the exam
  const n = g.nce, ids = new Set(n.attempts.map((a) => a.id || 't' + a.t));
  for (const a of arr(fn.attempts)) if (a && Number.isFinite(a.t) && Number.isFinite(a.total) && Number.isFinite(a.correct) && !ids.has(a.id || 't' + a.t)) { n.attempts.push(a); ids.add(a.id || 't' + a.t); }
  n.attempts.sort((a, b) => a.t - b.t); if (n.attempts.length > 12) n.attempts.splice(0, n.attempts.length - 12);
  n.passedAt = early(n.passedAt, fn.passedAt);
  // tiers, milestones, unlocks
  const w = g.wardrobe; w.clinicalAt = early(w.clinicalAt, fw.clinicalAt); w.graduateAt = early(w.graduateAt, fw.graduateAt);
  const p = g.program, fm = obj(fp.milestones);
  for (const id of MILESTONES) { const b = fm[id]; if (b && stamp(b.at) && (!p.milestones[id] || b.at < p.milestones[id].at)) p.milestones[id] = { at: b.at, by: b.by === undefined ? null : b.by }; }
  for (const u of arr(fp.unlocks)) { if (!u || !UNLOCKS[u.id] || !stamp(u.at)) continue; const mine = p.unlocks.find((q) => q.id === u.id);
    if (!mine) p.unlocks.push({ id: u.id, milestone: UNLOCKS[u.id].milestone, at: u.at, seenAt: stamp(u.seenAt) }); else { mine.at = Math.min(mine.at, u.at); mine.seenAt = early(mine.seenAt, u.seenAt); } }
  // the sitting in progress: one sitting at most, and never one that has already been recorded
  const fs = fp.sitting && typeof fp.sitting === 'object' && typeof fp.sitting.id === 'string' ? fp.sitting : null, done = (s) => !!s && n.attempts.some((a) => a.id === s.id);
  if (done(p.sitting)) p.sitting = null;
  if (fs && !done(fs)) {
    if (!p.sitting && !n.passedAt) p.sitting = { ...fs, answers: { ...obj(fs.answers) }, at: { ...obj(fs.at) } };
    else if (p.sitting && p.sitting.id === fs.id) { const A = (p.sitting.answers = obj(p.sitting.answers)), T = (p.sitting.at = obj(p.sitting.at));
      for (const [k, v] of Object.entries(obj(fs.answers))) { const ft = obj(fs.at)[k] || 0; if (!(k in A) || ft > (T[k] || 0)) { A[k] = v; T[k] = ft; } } }
    else if (p.sitting && stamp(fs.startedAt) && fs.startedAt < p.sitting.startedAt && !n.passedAt) p.sitting = { ...fs, answers: { ...obj(fs.answers) }, at: { ...obj(fs.at) } };      // two sittings begun at once: the earlier one stands
  }
  if (n.passedAt) p.sitting = null;
  settleProgram(into, Date.now());
  return JSON.stringify(into.game) !== was;
}
