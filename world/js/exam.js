// exam.js: the in-game practice exam, without a page. The bank (data/exam/), the rules a form must meet before it may be
// offered, a sitting from start to submit, scoring, and the review. Rules only; world/js/exam_ui.js is the screen.
//
// This is an exam of this app's own questions. It is not the National Certification Examination, it is not affiliated
// with the NBCRNA, and nothing here predicts a result on any real examination. Every screen says so.
//
// The rule for a sitting that is interrupted (a refresh, a closed tab, another device):
//   - A sitting is part of the account's save from the moment it starts: the form, its version, each item's version, the
//     order of the questions and every answer given so far. It is resumed where it was left, on any device, with the
//     same questions in the same order. Nothing is scored and no attempt is recorded until it is submitted.
//   - It is not timed and cannot be swapped for a fresh one: it is resumed, submitted or withdrawn (EXAM_POLICY below).
//     Unanswered questions count as wrong when it is submitted.
//   - If the form or any of its items has changed version since the sitting began, the sitting is void: it is closed
//     without a score, without an attempt on record and without a wait, and a new one may be started.
//   - A form may hold more questions than one sitting asks (form.draw). Each sitting then takes draw.count of them, spread
//     evenly over the learning objectives, preferring questions this learner has not been asked in an earlier sitting. The
//     chosen questions and their order are fixed when the sitting starts and are part of the save, so a resumed sitting
//     never changes. A revision voids only the sittings that contain the revised question.
//   - Where the answers are held by the server (a pilot export): the bank the page loads has the stems and options only
//     (publicItem below; each item is marked `held`), so nothing in the browser can score a sitting or show a rationale.
//     The page hands the finished sitting to the server (server/exam.mjs), which scores it with this same file's
//     scoreSitting against the full bank, keeps the result on its own record, and returns the score and the review.
//     recordScored() then writes that result into the save exactly as submitSitting() would have.
//   - A sitting is recorded once. Submitting the same sitting again, from this or another device, changes nothing.
//
// Imports only the rules modules, so it runs in Node (tools/exam.test.mjs, tools/exam_check.mjs).
import { NCE } from './wardrobe.js';
import { ensureProgram, maySit, recordSitting, settleProgram, CASE_RULE } from './program.js';
import { clinicalTasks, handoverCases } from './wardrobe.js';

/** The exam's rules for hand-ins, blanks, abandonment and review, in one place (docs/pilot/EXAM-POLICY.md says why).
 *  Every one of these is a game rule, owner to confirm. The server (server/exam.mjs) and the page both read this object. */
export const EXAM_POLICY = Object.freeze({
  /** A sitting with unanswered questions is handed in only after an explicit "hand in unfinished" confirmation. */
  unfinishedNeedsConfirmation: true,
  /** Unanswered questions are scored as wrong. */
  blankIsWrong: true,
  /** After scoring, the key, rationale and references are shown only for questions the learner answered. */
  withholdBlankAnswers: true,
  /** A sitting left open this long is closed as withdrawn the next time the account asks about the exam. */
  abandonHours: 72,
  /** A withdrawn sitting (by choice or left open too long) reveals nothing and records no score ... */
  withdrawnRevealsNothing: true,
  /** ... and the wait between sittings applies after it, exactly as after a scored one (so questions cannot be browsed for free). */
  withdrawnCountsForWait: true,
  /** A sitting closed because the form or one of its questions changed records nothing and has no wait. */
  voidHasNoWait: true,
  /** Practice review shows answers, records nothing, and uses only questions that are never drawn in a scored sitting. */
  practiceIsDisjoint: true,
  label: 'game rule, owner to confirm',
});
export const DEMO_LABEL = 'Demonstration form: questions not yet faculty-reviewed';
export const REVIEW_STATUSES = ['draft-unreviewed', 'faculty-approved', 'changes-requested', 'retired'];
const arr = (x) => (Array.isArray(x) ? x : []), obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

/** Read the whole bank. `read(path)` returns the parsed JSON of a file under data/exam/. */
export async function loadBank(read) {
  const index = await read('index.json'), [objectives, sources, forms, ...files] = await Promise.all([read(index.objectives), read(index.sources), read(index.forms), ...index.items.map((f) => read(f))]);
  return makeBank({ objectives: objectives.objectives, sources: sources.sources, forms: forms.forms, items: files.flatMap((f) => f.items) });
}
/** Index the raw lists by id. Duplicates are kept in `.raw` so checkBank can report them. */
export function makeBank({ objectives = [], sources = [], items = [], forms = [] }) {
  const by = (list) => Object.fromEntries(list.map((x) => [x.id, x]));
  return { objectives: by(objectives), sources: by(sources), items: by(items), forms, keysHeld: items.some((i) => i && i.held === true), raw: { objectives, sources, items, forms } };
}

/** An item as a page may see it before its sitting is scored: the stem and the options, and nothing that gives the answer away
 *  (no key, no rationale, no references, no changelog notes). `held: true` says the rest is with the server. */
export function publicItem(it) { return { id: it.id, version: it.version, objectives: [...arr(it.objectives)], stem: it.stem, options: arr(it.options).map((o) => ({ id: o.id, text: o.text })), reviewStatus: it.reviewStatus, held: true }; }
/** What is wrong with one item beyond its shape. [] when nothing is. A held item (publicItem) has no key or changelog to check. */
export function itemProblems(bank, it) {
  const e = [], ids = arr(it.options).map((o) => o.id), log = arr(it.changelog);
  if (new Set(ids).size !== ids.length) e.push('option ids repeat');
  if (it.held === true) { if ('key' in it || 'rationale' in it) e.push('a held item must not carry its key or rationale'); if (new Set(arr(it.options).map((o) => o.text.trim().toLowerCase())).size !== ids.length) e.push('two options have the same text'); for (const o of arr(it.objectives)) if (!bank.objectives[o]) e.push(`objective ${o} is not in objectives.json`); return e; }
  if (!ids.includes(it.key)) e.push(`key "${it.key}" is not one of its options`);
  if (new Set(arr(it.options).map((o) => o.text.trim().toLowerCase())).size !== ids.length) e.push('two options have the same text');
  for (const o of arr(it.objectives)) if (!bank.objectives[o]) e.push(`objective ${o} is not in objectives.json`);
  for (const r of arr(it.references)) if (!bank.sources[r.source]) e.push(`source ${r.source} is not in sources.json`);
  if (!log.length || log.at(-1).version !== it.version) e.push(`version ${it.version} does not match the last changelog entry`);
  if (log.some((c, i) => c.version !== i + 1)) e.push('changelog versions are not 1, 2, 3 ... in order');
  const reviewed = it.reviewStatus === 'faculty-approved' || it.reviewStatus === 'changes-requested';
  if (reviewed && (!it.reviewer || !it.reviewedAt)) e.push(`${it.reviewStatus} needs a reviewer and a review date`);
  if (it.reviewStatus === 'draft-unreviewed' && (it.reviewer || it.reviewedAt)) e.push('draft-unreviewed must not name a reviewer or a review date');
  if (it.reviewStatus === 'faculty-approved' && /^ai/i.test(String(it.reviewer || ''))) e.push('a faculty-approved item must be approved by a person');
  return e;
}
/** What stops a form from being offered. [] when nothing does. This is the rule the page itself applies, so a form
 *  that the validator would fail is never put in front of a learner even if the validator was not run. */
export function formProblems(bank, form) {
  const e = [], ids = arr(form.items), log = arr(form.changelog);
  if (new Set(ids).size !== ids.length) e.push('an item is listed twice');
  if (!log.length || log.at(-1).version !== form.version) e.push(`version ${form.version} does not match the last changelog entry`);
  for (const id of ids) { const it = bank.items[id];
    if (!it) { e.push(`item ${id} is not in the bank`); continue; }
    if (it.reviewStatus === 'retired') e.push(`item ${id} is retired`);
    if (form.status === 'reviewed' && it.reviewStatus !== 'faculty-approved') e.push(`reviewed form holds item ${id}, which is ${it.reviewStatus}`);
    for (const p of itemProblems(bank, it)) e.push(`item ${id}: ${p}`); }
  if (form.status === 'demo' && form.label !== DEMO_LABEL) e.push(`a demo form's label must be exactly "${DEMO_LABEL}"`);
  if (form.status === 'reviewed' && /demonstration/i.test(form.label || '')) e.push('a reviewed form must not be labeled as a demonstration');
  if (form.status !== 'demo' && form.status !== 'reviewed') e.push(`unknown status ${form.status}`);
  const practice = arr(form.practice);
  if (form.practice !== undefined) { if (new Set(practice).size !== practice.length) e.push('a practice item is listed twice'); for (const id of practice) if (!ids.includes(id)) e.push(`practice item ${id} is not one of the form's items`); }
  if (form.draw !== undefined && Number.isInteger(obj(form.draw).count) && obj(form.draw).count > new Set(ids).size - new Set(practice).size) e.push(`draw.count ${form.draw.count} is more than the ${new Set(ids).size - new Set(practice).size} questions left after the practice items`);
  if (form.draw !== undefined) { const d = obj(form.draw);
    if (!Number.isInteger(d.count) || d.count < 1) e.push('draw.count must be a whole number of at least 1');
    else if (d.count > new Set(ids).size) e.push(`draw.count ${d.count} is more than the ${new Set(ids).size} questions the form holds`);
    if (d.balance !== 'objective') e.push('draw.balance must be "objective"'); }
  return e;
}
/** Every problem in the bank, as lines of text. Shape (the JSON schemas) is checked separately by tools/exam_check.mjs. */
export function checkBank(bank) {
  const e = [];
  for (const kind of ['objectives', 'sources', 'items', 'forms']) { const seen = new Set(); for (const x of bank.raw[kind]) { if (seen.has(x.id)) e.push(`${kind}: id ${x.id} is used twice`); seen.add(x.id); } }
  for (const it of bank.raw.items) for (const p of itemProblems(bank, it)) e.push(`item ${it.id}: ${p}`);
  for (const f of bank.forms) for (const p of formProblems(bank, f)) if (!p.startsWith('item ') || !/: /.test(p)) e.push(`form ${f.id}: ${p}`);
  for (const o of bank.raw.objectives) { const log = arr(o.changelog); if (!log.length || log.at(-1).version !== o.version) e.push(`objective ${o.id}: version ${o.version} does not match the last changelog entry`); }
  return e;
}

/** The forms this build may put in front of a learner: sound forms only, reviewed forms first, demonstration forms only
 *  when the build's flag allows them. */
export function offeredForms(bank, { allowDemoExam = false } = {}) {
  const ok = bank.forms.filter((f) => !formProblems(bank, f).length);
  return [...ok.filter((f) => f.status === 'reviewed'), ...(allowDemoExam ? ok.filter((f) => f.status === 'demo') : [])];
}
/** The one form to sit now, or why there is none: { form, why }. why: null | 'no-forms' | 'demo-off'. */
export function pickForm(bank, flags = {}) {
  const forms = offeredForms(bank, flags); if (forms.length) return { form: forms[0], why: null };
  return { form: null, why: bank.forms.some((f) => f.status === 'demo' && !formProblems(bank, f).length) ? 'demo-off' : 'no-forms' };
}

// ---------------------------------------------------------------------------------------------------------------- a sitting
const shuffle = (list, rand) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** How many questions one sitting of this form asks: draw.count when the form draws, otherwise every question it holds. */
export const sittingLength = (form) => (form && form.draw && Number.isInteger(form.draw.count) ? Math.min(form.draw.count, arr(form.items).length - arr(form.practice).length) : arr(form && form.items).length - arr(form && form.practice).length);
/** The questions for one sitting. A form without `draw` gives all of its items. A form with `draw` gives draw.count of them:
 *  the items are grouped by their first objective, the objectives are taken in turn (one question each, round after round)
 *  so no objective is asked twice before every objective with questions left has been asked once more, and within an
 *  objective a question this learner has not seen in an earlier sitting (`seen`, a Set of item ids) comes before one they
 *  have. Retired items are never drawn. The order of the result is shuffled. */
export function drawItems(bank, form, rand = Math.random, seen = new Set()) {
  const kept = new Set(arr(form.practice)), pool = arr(form.items).filter((id) => !kept.has(id) && bank.items[id] && bank.items[id].reviewStatus !== 'retired');      // practice-review items are never drawn
  if (!form.draw) return shuffle(pool, rand);
  const groups = new Map(); for (const id of shuffle(pool, rand)) { const o = arr(bank.items[id].objectives)[0] || ''; if (!groups.has(o)) groups.set(o, []); groups.get(o).push(id); }
  for (const list of groups.values()) list.sort((a, b) => (seen.has(a) ? 1 : 0) - (seen.has(b) ? 1 : 0));      // stable: unseen first, the shuffle's order otherwise
  const turn = shuffle([...groups.keys()].sort(), rand), out = [], n = Math.min(form.draw.count, pool.length);
  while (out.length < n) for (const o of turn) { const list = groups.get(o); if (list.length && out.length < n) out.push(list.shift()); }
  return shuffle(out, rand);
}
/** The item ids this learner has been asked in sittings already on record. */
export const seenItems = (state) => new Set(arr(obj(obj(state && state.game).nce).attempts).flatMap((a) => arr(a && a.answers).map((q) => q && q.id)).filter(Boolean));

/** Start a sitting of a form. Refused when the gate is closed, when one is already in progress, or when the form may
 *  not be offered. { ok, why, sitting } */
export function startSitting(state, bank, formId, flags = {}, now = Date.now(), rand = Math.random) {
  if (!state || state._readonly) return { ok: false, why: 'readonly', sitting: null };
  ensureProgram(state); const gate = maySit(state, now), p = state.game.program;
  if (p.sitting) return { ok: false, why: 'in-progress', sitting: p.sitting };
  if (!gate.ok) return { ok: false, why: gate.why, sitting: null };
  const form = offeredForms(bank, flags).find((f) => f.id === formId); if (!form) return { ok: false, why: 'form-not-offered', sitting: null };
  p.sitting = { id: 's' + now.toString(36) + Math.floor(rand() * 1e6).toString(36), form: form.id, formVersion: form.version, formStatus: form.status, startedAt: now,
    order: [], itemVersions: {}, answers: {}, at: {}, cursor: 0 };
  p.sitting.order = drawItems(bank, form, rand, seenItems(state)); p.sitting.itemVersions = Object.fromEntries(p.sitting.order.map((id) => [id, bank.items[id].version]));
  return { ok: true, why: null, sitting: p.sitting };
}
/** Is the sitting still the form it was started on? null when it is; otherwise why it is void. */
export function sittingProblem(sitting, bank, flags = { allowDemoExam: true }) {
  const form = bank.forms.find((f) => f.id === sitting.form);
  if (!form) return 'the form is no longer in the bank';
  if (form.version !== sitting.formVersion) return `the form changed (version ${sitting.formVersion} to ${form.version})`;
  if (formProblems(bank, form).length) return 'the form no longer passes its checks';
  if (form.status === 'demo' && !flags.allowDemoExam) return 'demonstration forms are switched off in this build';
  for (const id of sitting.order) { const it = bank.items[id]; if (!it) return `question ${id} is no longer in the bank`; if (it.version !== sitting.itemVersions[id]) return `question ${id} was revised (version ${sitting.itemVersions[id]} to ${it.version})`; }
  return null;
}
/** Close a void sitting: no score, no attempt, no wait. The reason is kept (the last five). */
export function voidSitting(state, why, now = Date.now()) {
  if (!state || state._readonly) return false; ensureProgram(state); const p = state.game.program, s = p.sitting; if (!s) return false;
  p.voided.push({ id: s.id, form: s.form, at: now, why: String(why).slice(0, 160) }); if (p.voided.length > 5) p.voided.splice(0, p.voided.length - 5); p.sitting = null; return true;
}
/** Choose an option for a question of the sitting in progress (or change the choice; nothing is final until submit). */
export function answer(state, itemId, optionId, now = Date.now()) {
  const s = obj(obj(obj(state && state.game).program).sitting); if (state._readonly || !arr(s.order).includes(itemId) || typeof optionId !== 'string') return false;
  s.answers[itemId] = optionId; s.at[itemId] = now; return true;
}
export function setCursor(state, i) { const s = obj(obj(state && state.game).program).sitting; if (!s || state._readonly) return false; s.cursor = Math.max(0, Math.min(s.order.length - 1, i | 0)); return true; }

/** Score a sitting against the bank. Unanswered questions are wrong.
 *  { total, correct, percent, of, byObjective: [{ id, title, area, total, correct }], answers: [{ id, v, picked, ok }] } */
export function scoreSitting(sitting, bank) {
  const byObj = new Map(), answers = []; let correct = 0;
  for (const id of sitting.order) { const it = bank.items[id], picked = sitting.answers[id] ?? null, ok = picked !== null && picked === it.key; if (ok) correct++;
    answers.push({ id, v: it.version, picked, ok });
    for (const o of it.objectives) { const q = byObj.get(o) || { id: o, title: (bank.objectives[o] || {}).title || o, area: (bank.objectives[o] || {}).area || '', total: 0, correct: 0 }; q.total++; if (ok) q.correct++; byObj.set(o, q); } }
  const total = sitting.order.length;
  return { total, correct, percent: Math.floor(100 * correct / total), of: total, byObjective: [...byObj.values()], answers };
}
/** Submit the sitting in progress: score it, record it once, hand out what a first pass unlocks.
 *  { ok, why, attempt, pass, percent, first, milestones, unlocks, score } */
export function submitSitting(state, bank, now = Date.now(), flags = { allowDemoExam: true }, { unfinished = false } = {}) {
  if (!state || state._readonly) return { ok: false, why: 'readonly' };
  ensureProgram(state); const s = state.game.program.sitting; if (!s) return { ok: false, why: 'no-sitting' };
  const bad = sittingProblem(s, bank, flags); if (bad) { voidSitting(state, bad, now); return { ok: false, why: 'void', detail: bad }; }
  if (bank.keysHeld) return { ok: false, why: 'keys-held' };
  if (EXAM_POLICY.unfinishedNeedsConfirmation && !unfinished && unanswered(s).length) return { ok: false, why: 'unfinished', left: unanswered(s).length };      // this page cannot score: the server does (exam_remote.js), then recordScored()
  return recordScored(state, scoreSitting(s, bank), now);
}
/** Write a scored sitting into the save: the sitting in progress, with a score worked out here or by the server. The score must
 *  be for this sitting: the same questions in the same number. { ok, why, attempt, pass, percent, first, milestones, unlocks, score } */
export function recordScored(state, score, now = Date.now()) {
  if (!state || state._readonly) return { ok: false, why: 'readonly' };
  ensureProgram(state); const s = state.game.program.sitting; if (!s) return { ok: false, why: 'no-sitting' };
  const ids = arr(obj(score).answers).map((a) => a && a.id);
  if (!Number.isInteger(score.correct) || score.total !== s.order.length || ids.length !== s.order.length || s.order.some((id, i) => ids[i] !== id) || score.correct !== score.answers.filter((a) => a.ok).length || score.correct > score.total) return { ok: false, why: 'score-mismatch' };
  const r = recordSitting(state, { id: s.id, form: s.form, formVersion: s.formVersion, formStatus: s.formStatus, of: s.order.length, correct: score.correct, total: score.total, startedAt: s.startedAt, byObjective: score.byObjective, answers: score.answers }, now);
  return { ok: !!r.attempt, why: r.attempt ? null : 'not-recorded', ...r, score };
}

/** A finished attempt, question by question, for review: what was chosen, the key, the rationale and its references.
 *  An item revised since the sitting is shown as it is now and marked, so nobody studies a withdrawn answer. */
export function reviewOf(attempt, bank, { withhold = EXAM_POLICY.withholdBlankAnswers } = {}) {
  return arr(obj(attempt).answers).map((a, i) => { const it = bank.items[a.id];
    if (!it) return { n: i + 1, id: a.id, missing: true, picked: a.picked, ok: a.ok };
    if (withhold && (a.picked === null || a.picked === undefined)) return { n: i + 1, id: it.id, version: it.version, satVersion: a.v, revised: it.version !== a.v, stem: it.stem, options: it.options, picked: null, ok: false, withheld: true, reviewStatus: it.reviewStatus,
      objectives: it.objectives.map((o) => ({ id: o, title: (bank.objectives[o] || {}).title || o })), references: [] };      // not answered: the key and the rationale stay with the bank
    return { n: i + 1, id: it.id, version: it.version, satVersion: a.v, revised: it.version !== a.v, stem: it.stem, options: it.options, picked: a.picked, key: it.key, ok: a.ok, rationale: it.rationale, reviewStatus: it.reviewStatus,
      objectives: it.objectives.map((o) => ({ id: o, title: (bank.objectives[o] || {}).title || o })),
      references: it.references.map((r) => { const s = bank.sources[r.source] || {}; return { source: r.source, citation: s.citation || r.source, url: s.url || null, doi: s.doi || null, locator: r.locator, supports: r.supports }; }) }; });
}
export const PASS_PERCENT = NCE.passPercent;
/** The practice-review questions of a form, in full (key, rationale, references). These are never drawn in a scored sitting. */
export function practiceOf(bank, form) { return reviewOf({ answers: arr(form && form.practice).filter((id) => bank.items[id]).map((id) => ({ id, v: bank.items[id].version, picked: bank.items[id].key, ok: true })) }, bank, { withhold: false }).map((q) => ({ ...q, picked: null, ok: null, practice: true })); }
/** Unanswered question ids of a sitting, in order. */
export const unanswered = (sitting) => arr(sitting && sitting.order).filter((id) => !(id in obj(sitting.answers)));

/** Is this account eligible to sit, judged from the RECORDS in a save and not from the milestones or dates the save claims?
 *  The program, wardrobe and exam fields are thrown away and worked out again by the same rules the page uses
 *  (settleProgram): the three collection records, the three check-offs passed from memory, and the cases taken to handover.
 *  { ok, tasksDone, tasksOf, missingTasks, cases, casesOf }. The records themselves are written by the page, so this is as
 *  strong as the save; what it removes is a save that simply sets "eligible" with nothing behind it. */
export function eligibilityFromRecords(save, now = Date.now()) {
  let s; try { s = JSON.parse(JSON.stringify(save && typeof save === 'object' ? save : {})); } catch (e) { s = {}; }
  s.game = obj(s.game); delete s.game.program; delete s.game.wardrobe; delete s.game.nce; delete s._readonly;
  settleProgram(s, now); const tasks = clinicalTasks(s), cases = handoverCases(s).length, M = obj(obj(s.game.program).milestones);
  return { ok: !!M['nce-eligible'], tasksDone: tasks.filter((t) => t.done).length, tasksOf: tasks.length, missingTasks: tasks.filter((t) => !t.done).map((t) => t.label), cases, casesOf: CASE_RULE.count };
}
/** Put a sitting the server created into the save, so its answers are kept and it resumes on any device. The server chose
 *  the id and the questions; nothing here can change them. { ok, why, sitting } */
export function adoptSitting(state, bank, srv) {
  if (!state || state._readonly) return { ok: false, why: 'readonly', sitting: null };
  ensureProgram(state); const p = state.game.program, s = obj(srv);
  if (typeof s.id !== 'string' || !arr(s.order).length || !bank.forms.some((f) => f.id === s.form)) return { ok: false, why: 'bad-sitting', sitting: null };
  if (p.sitting && p.sitting.id === s.id) return { ok: true, why: null, sitting: p.sitting };      // already here: keep the answers
  p.sitting = { id: s.id, form: s.form, formVersion: s.formVersion, formStatus: s.formStatus, startedAt: s.startedAt, order: [...s.order], itemVersions: { ...obj(s.itemVersions) }, answers: {}, at: {}, cursor: 0, server: true };
  return { ok: true, why: null, sitting: p.sitting };
}
