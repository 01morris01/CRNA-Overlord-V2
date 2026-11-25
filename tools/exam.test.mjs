// exam.test.mjs: the in-game practice exam's rules (world/js/exam.js), its bank (data/exam/), the validator and the trace.
// Run with: node --test tools/exam.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, cpSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const W = await import('../world/js/wardrobe.js'), P = await import('../world/js/program.js'), X = await import('../world/js/exam.js');
const { checkDir, validate } = await import('./exam_check.mjs'), { trace } = await import('./exam_trace.mjs');
const DIR = new URL('../data/exam/', import.meta.url).pathname, read = (f) => JSON.parse(readFileSync(join(DIR, f), 'utf8'));
const bankNow = () => X.loadBank(async (f) => read(f)), clone = (x) => JSON.parse(JSON.stringify(x));
const T0 = 1750000000000, HOUR = 3600000, N = W.NCE.casesToSit, ON = { allowDemoExam: true };
const pass = (kind, more = {}) => ({ t: T0, kind, inductionPass: kind === 'emergence' ? null : true, emergencePass: kind === 'emergence' ? true : null, steps: 'memory', rubricOpened: false, ended: 'handover', ...more });
function eligible() { const s = { v: 3, createdAt: T0, character: null, game: { collection: ['plexus-specimen', 'airway-sections', 'regional-patch'].map((id) => ({ id, at: T0, from: 't' })), or: { cases: { p51: { attempts: [pass('standard')] }, p52: { attempts: [pass('rsi')] }, p54: { attempts: [pass('emergence')] } } } }, learning: { objectives: {}, attempts: [], due: [] } };
  for (let i = 1; i <= N; i++) s.game.or.cases['p' + String(i).padStart(2, '0')] = { attempts: [pass('standard', { steps: 'list' })] }; P.settleProgram(s, T0); return s; }
const answerAll = (s, bank, right) => { const sit = s.game.program.sitting; sit.order.forEach((id, i) => { const it = bank.items[id]; X.answer(s, id, i < right ? it.key : it.options.find((o) => o.id !== it.key).id, sit.startedAt + i + 1); }); };
let seed = 1; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('the demonstration bank', () => {
  test('is sound: schemas, rules, trace anchors and the rights check all pass', async () => { const { errors, bank } = await checkDir(DIR); assert.deepEqual(errors, []); assert.ok(bank.raw.items.length >= 20 && bank.raw.items.length <= 24); });
  test('every item is AI-drafted, unreviewed, original to this bank, on a mapped objective, with a checked open source', async () => {
    const bank = await bankNow(), kinds = ['guideline', 'guideline-summary', 'fda-label', 'open-access-article', 'open-reference'];
    for (const it of bank.raw.items) { assert.equal(it.author, 'AI-drafted', it.id); assert.equal(it.reviewStatus, 'draft-unreviewed', it.id); assert.equal(it.reviewer, null); assert.equal(it.reviewedAt, null);
      assert.ok(it.references.length >= 1); for (const r of it.references) { const s = bank.sources[r.source]; assert.ok(s && kinds.includes(s.kind) && /^https:\/\//.test(s.url) && /^\d{4}-\d{2}-\d{2}$/.test(s.checkedOn), it.id + ' ' + r.source); }
      assert.equal(it.options.filter((o) => o.id === it.key).length, 1, it.id); assert.ok(it.rationale.length > 40, it.id); }
    assert.equal(new Set(bank.raw.items.map((i) => i.stem)).size, bank.raw.items.length, 'no stem is repeated');
    for (const o of bank.raw.objectives) assert.ok(o.taughtBy.length >= 1 && bank.raw.items.some((i) => i.objectives.includes(o.id)), o.id);
    const keys = bank.raw.items.map((i) => i.key); for (const k of 'abcd') assert.ok(keys.filter((q) => q === k).length >= 3, 'the key is not always in the same place');
  });
  test('nothing in the bank or the exam code touches the excluded question files', () => {
    for (const f of ['../world/js/exam.js', '../world/js/exam_ui.js', '../world/js/program.js', '../world/js/program_ui.js']) { let src = ''; try { src = readFileSync(new URL(f, import.meta.url), 'utf8'); } catch (e) { continue; }
      assert.ok(!/data\/questions|recall-questions|questionEngine/.test(src), f); }
  });
  test('the one form is a labeled demonstration form whose length is its own', async () => {
    const bank = await bankNow(); assert.equal(bank.forms.length, 1); const f = bank.forms[0];
    assert.equal(f.status, 'demo'); assert.equal(f.label, 'Demonstration form: questions not yet faculty-reviewed'); assert.equal(f.label, X.DEMO_LABEL); assert.equal(f.items.length, bank.raw.items.length); assert.notEqual(f.items.length, W.NCE.questions);
  });
});

describe('which forms a build may offer', () => {
  test('a demonstration form is offered only when the build flag is on', async () => {
    const bank = await bankNow(); assert.deepEqual(X.offeredForms(bank, {}), []); assert.deepEqual(X.offeredForms(bank, { allowDemoExam: false }), []); assert.deepEqual(X.pickForm(bank, {}), { form: null, why: 'demo-off' });
    assert.deepEqual(X.offeredForms(bank, ON).map((f) => f.id), ['demo-a']); assert.equal(X.pickForm(bank, ON).form.id, 'demo-a');
    const s = eligible(); assert.deepEqual(X.startSitting(s, bank, 'demo-a', {}, T0 + 1, rand), { ok: false, why: 'form-not-offered', sitting: null }); assert.equal(s.game.program.sitting, null);
  });
  test('a reviewed form may contain only faculty-approved items: the page refuses it and the validator fails', async () => {
    const raw = clone((await bankNow()).raw); raw.forms.push({ ...raw.forms[0], id: 'form-1', status: 'reviewed', label: 'Form 1', title: 'Form 1' });
    let bank = X.makeBank(raw); assert.match(X.formProblems(bank, bank.forms[1]).join('\n'), /reviewed form holds item DEMO-MON-001, which is draft-unreviewed/); assert.deepEqual(X.offeredForms(bank, ON).map((f) => f.id), ['demo-a']);
    for (const it of raw.items) Object.assign(it, { reviewStatus: 'faculty-approved', reviewer: 'A. Faculty, DNP, CRNA', reviewedAt: '2026-12-01' });
    bank = X.makeBank(raw); assert.deepEqual(X.formProblems(bank, bank.forms[1]), []); assert.deepEqual(X.offeredForms(bank, {}).map((f) => f.id), ['form-1'], 'a reviewed form needs no flag, and comes first');
    raw.items[3].reviewStatus = 'changes-requested'; bank = X.makeBank(raw); assert.deepEqual(X.offeredForms(bank, {}), []); assert.equal(X.pickForm(bank, {}).why, 'demo-off');
  });
  test('the validator fails, with a non-zero exit, on a reviewed form holding an unreviewed item', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'exam-bank-')); cpSync(DIR, tmp, { recursive: true });
    const forms = JSON.parse(readFileSync(join(tmp, 'forms.json'), 'utf8')); forms.forms[0].status = 'reviewed'; forms.forms[0].label = 'Form A'; writeFileSync(join(tmp, 'forms.json'), JSON.stringify(forms));
    let code = 0, out = ''; try { out = execFileSync('node', [new URL('./exam_check.mjs', import.meta.url).pathname, tmp], { encoding: 'utf8' }); } catch (e) { code = e.status; out = e.stdout; }
    assert.equal(code, 1); assert.match(out, /FAIL form demo-a: reviewed form holds item DEMO-MON-001, which is draft-unreviewed/); assert.match(out, /24 problems/);
    assert.equal(execFileSync('node', [new URL('./exam_check.mjs', import.meta.url).pathname], { encoding: 'utf8' }).trim().split('\n').at(-1), 'The bank is sound.'); rmSync(tmp, { recursive: true, force: true });
  });
  test('the validator also catches a wrong key, a retired item in a form, a bad status, a missing field, a mislabeled demo form and a broken trace', async () => {
    const run = async (change) => { const tmp = mkdtempSync(join(tmpdir(), 'exam-bank-')); cpSync(DIR, tmp, { recursive: true }); const f = (n) => join(tmp, n), rw = (n, fn) => { const d = JSON.parse(readFileSync(f(n), 'utf8')); fn(d); writeFileSync(f(n), JSON.stringify(d)); }; change(rw); const r = await checkDir(tmp); rmSync(tmp, { recursive: true, force: true }); return r.errors.join('\n'); };
    assert.match(await run((rw) => rw('items/demo-core.json', (d) => { d.items[0].key = 'e'; })), /key "e" is not one of its options/);
    assert.match(await run((rw) => rw('items/demo-core.json', (d) => { d.items[1].reviewStatus = 'retired'; })), /form demo-a: item DEMO-MON-002 is retired/);
    assert.match(await run((rw) => rw('items/demo-core.json', (d) => { d.items[2].reviewStatus = 'approved'; })), /"approved" is not one of draft-unreviewed, faculty-approved, changes-requested, retired/);
    assert.match(await run((rw) => rw('items/demo-core.json', (d) => { delete d.items[4].rationale; })), /item DEMO-PREOX-002: rationale: missing/);
    assert.match(await run((rw) => rw('items/demo-core.json', (d) => { d.items[5].version = 2; })), /version 2 does not match the last changelog entry/);
    assert.match(await run((rw) => rw('items/demo-core.json', (d) => { d.items[6].reviewStatus = 'faculty-approved'; })), /faculty-approved needs a reviewer and a review date/);
    assert.match(await run((rw) => rw('forms.json', (d) => { d.forms[0].label = 'Practice form'; })), /a demo form's label must be exactly/);
    assert.match(await run((rw) => rw('objectives.json', (d) => { d.objectives[0].taughtBy[0].anchor = 'no such text in the file'; })), /objective OBJ-MON: world\/js\/cases.js no longer contains/);
    assert.match(await run((rw) => rw('items/demo-core.json', (d) => { d.items[7].references[0].source = 'MILLER-TEXTBOOK'; })), /source MILLER-TEXTBOOK is not in sources.json/);
    assert.deepEqual(validate({ id: 'x' }, read('schema/form.schema.json')).length > 3, true);
  });
});

describe('trace: what a correction touches', () => {
  test('from an objective to the cases and exhibits that teach it, the questions on it and the forms they are in', async () => {
    const r = await trace('OBJ-PLEX'); assert.equal(r.found, true);
    for (const want of ['world/data/plexus.js', 'world/js/learn.js', 'DEMO-PLEX-001', 'DEMO-PLEX-002', 'DEMO-PLEX-003', 'Forms affected: demo-a v1 (demo)']) assert.ok(r.text.includes(want), want);
  });
  test('from a question to its objective, where that is taught, its sibling questions and its sources; from a source to its questions', async () => {
    const r = await trace('DEMO-NMB-003'); assert.equal(r.found, true); for (const want of ['OBJ-NMB', 'world/js/cases.js', 'carson-newman-anesthesia-emergence.json', 'DEMO-NMB-001', 'FDA-BRIDION-2026', 'demo-a v1']) assert.ok(r.text.includes(want), want);
    const s = await trace('ASA-MON-2025'); assert.ok(s.text.includes('Cited by 3 questions')); assert.equal((await trace('NOPE-1')).found, false);
  });
});

describe('a sitting', () => {
  test('the gate: not before eligibility; then one sitting at a time, pinned to the form and item versions, in a fixed order', async () => {
    const bank = await bankNow(), early = { v: 3, game: {} }; P.settleProgram(early, T0); assert.equal(X.startSitting(early, bank, 'demo-a', ON, T0, rand).why, 'not-eligible');
    const s = eligible(), r = X.startSitting(s, bank, 'demo-a', ON, T0 + 1, rand); assert.equal(r.ok, true);
    const sit = s.game.program.sitting; assert.equal(sit.form, 'demo-a'); assert.equal(sit.formVersion, 1); assert.equal(sit.formStatus, 'demo'); assert.equal(sit.order.length, 24); assert.deepEqual([...sit.order].sort(), [...bank.forms[0].items].sort());
    assert.notDeepEqual(sit.order, bank.forms[0].items, 'the order is shuffled'); assert.deepEqual(Object.values(sit.itemVersions), Array(24).fill(1));
    assert.equal(X.startSitting(s, bank, 'demo-a', ON, T0 + 2, rand).why, 'in-progress'); assert.equal(s.game.program.sitting.id, sit.id); assert.equal(s.game.nce.attempts.length, 0, 'starting records no attempt');
    assert.deepEqual(P.maySit(s, T0 + 3), { ok: true, why: null, until: null, resume: true });
  });
  test('interrupted and resumed: the sitting survives a save and a load, on any device, with its answers and order', async () => {
    const bank = await bankNow(), s = eligible(); X.startSitting(s, bank, 'demo-a', ON, T0 + 1, rand); const order = [...s.game.program.sitting.order];
    X.answer(s, order[0], 'a', T0 + 2); X.answer(s, order[1], 'b', T0 + 3); X.answer(s, order[0], 'c', T0 + 4); X.setCursor(s, 2);
    const other = clone(s); P.ensureProgram(other); P.settleProgram(other, T0 + 5);                 // what another device loads
    assert.deepEqual(other.game.program.sitting.order, order); assert.deepEqual(other.game.program.sitting.answers, { [order[0]]: 'c', [order[1]]: 'b' }); assert.equal(other.game.program.sitting.cursor, 2);
    assert.equal(X.sittingProblem(other.game.program.sitting, bank), null); assert.equal(X.answer(other, 'NOT-IN-FORM', 'a'), false);
    assert.equal(P.status(other).exam.sitting.answered, 2); assert.equal(P.status(other).exam.sitting.of, 24);
  });
  test('scoring: unanswered is wrong, percent is floored, the breakdown is per objective and adds up', async () => {
    const bank = await bankNow(), s = eligible(); X.startSitting(s, bank, 'demo-a', ON, T0 + 1, rand); const sit = s.game.program.sitting;
    sit.order.slice(0, 17).forEach((id) => X.answer(s, id, bank.items[id].key, T0 + 2)); X.answer(s, sit.order[17], bank.items[sit.order[17]].options.find((o) => o.id !== bank.items[sit.order[17]].key).id, T0 + 3);
    const sc = X.scoreSitting(sit, bank); assert.equal(sc.total, 24); assert.equal(sc.correct, 17); assert.equal(sc.percent, 70); assert.equal(sc.answers.filter((a) => a.picked === null).length, 6);
    assert.equal(sc.byObjective.length, 8); assert.equal(sc.byObjective.reduce((n, o) => n + o.total, 0), 24); assert.equal(sc.byObjective.reduce((n, o) => n + o.correct, 0), 17); assert.ok(sc.byObjective.every((o) => o.title && o.total === 3));
  });
  test('submit below the mark: recorded once with its breakdown, sitting closed, wait enforced, no reward', async () => {
    const bank = await bankNow(), s = eligible(); X.startSitting(s, bank, 'demo-a', ON, T0 + 1, rand); answerAll(s, bank, 17); const id = s.game.program.sitting.id;
    const r = X.submitSitting(s, bank, T0 + HOUR); assert.equal(r.ok, true); assert.equal(r.pass, false); assert.equal(r.percent, 70); assert.equal(r.first, false); assert.deepEqual(r.unlocks, []);
    assert.equal(s.game.program.sitting, null); const a = s.game.nce.attempts[0]; assert.equal(a.id, id); assert.equal(a.form, 'demo-a'); assert.equal(a.formVersion, 1); assert.equal(a.formStatus, 'demo'); assert.equal(a.answers.length, 24); assert.equal(a.byObjective.length, 8);
    assert.deepEqual(X.submitSitting(s, bank, T0 + HOUR + 1), { ok: false, why: 'no-sitting' }); assert.equal(s.game.nce.attempts.length, 1);
    assert.equal(X.startSitting(s, bank, 'demo-a', ON, T0 + 2 * HOUR, rand).why, 'wait'); assert.equal(P.maySit(s, T0 + 2 * HOUR).until, T0 + HOUR + W.NCE.retakeHours * HOUR);
    assert.equal(X.startSitting(s, bank, 'demo-a', ON, T0 + HOUR + W.NCE.retakeHours * HOUR, rand).ok, true, 'after the wait a new sitting may start');
    assert.notEqual(s.game.program.sitting.id, id);
  });
  test('submit at the mark: 18 of 24 passes, graduates, unlocks the full selection once, and closes the exam', async () => {
    const bank = await bankNow(), s = eligible(); X.startSitting(s, bank, 'demo-a', ON, T0 + 1, rand); answerAll(s, bank, 18);
    const r = X.submitSitting(s, bank, T0 + HOUR); assert.equal(r.pass, true); assert.equal(r.percent, 75); assert.equal(r.first, true); assert.deepEqual(r.milestones, ['graduate']); assert.deepEqual(r.unlocks, ['full-scrubs']);
    assert.equal(P.stage(s), 'graduate'); assert.equal(X.startSitting(s, bank, 'demo-a', ON, T0 + 99 * HOUR, rand).why, 'passed'); assert.equal(s.game.program.unlocks.length, 2);
  });
  test('review: every question with what was chosen, the key, the rationale and its references', async () => {
    const bank = await bankNow(), s = eligible(); X.startSitting(s, bank, 'demo-a', ON, T0 + 1, rand); answerAll(s, bank, 20); const r = X.submitSitting(s, bank, T0 + HOUR), rev = X.reviewOf(r.attempt, bank);
    assert.equal(rev.length, 24); assert.equal(rev.filter((q) => q.ok).length, 20);
    for (const q of rev) { assert.ok(q.stem && q.rationale && q.key && q.options.length >= 3); assert.equal(q.ok, q.picked === q.key); assert.ok(q.references.length >= 1 && q.references.every((x) => x.citation.length > 20 && x.url && x.locator)); assert.equal(q.revised, false); assert.equal(q.reviewStatus, 'draft-unreviewed'); }
  });
});

describe('versioning', () => {
  const started = async () => { const bank = await bankNow(), s = eligible(); X.startSitting(s, bank, 'demo-a', ON, T0 + 1, rand); answerAll(s, bank, 24); return { bank, s }; };
  test('a question revised during a sitting voids the sitting: no score, no attempt, no wait, and a new one may start', async () => {
    const { bank, s } = await started(), raw = clone(bank.raw), it = raw.items.find((i) => i.id === 'DEMO-CAP-002'); it.version = 2; it.key = 'b'; it.changelog.push({ version: 2, date: '2026-12-02', by: 'A. Faculty', note: 'Key corrected.' });
    const next = X.makeBank(raw); assert.match(X.sittingProblem(s.game.program.sitting, next), /question DEMO-CAP-002 was revised \(version 1 to 2\)/);
    const r = X.submitSitting(s, next, T0 + HOUR); assert.equal(r.ok, false); assert.equal(r.why, 'void'); assert.equal(s.game.nce.attempts.length, 0); assert.equal(s.game.program.sitting, null); assert.equal(s.game.program.voided.length, 1); assert.equal(P.stage(s), 'nce-eligible');
    assert.equal(P.maySit(s, T0 + HOUR + 1).ok, true); assert.equal(X.startSitting(s, next, 'demo-a', ON, T0 + HOUR + 2, rand).ok, true); assert.equal(s.game.program.sitting.itemVersions['DEMO-CAP-002'], 2);
  });
  test('a form whose list changed, or that left the bank, or a demo form switched off, voids a sitting begun on it', async () => {
    const { bank, s } = await started(), raw = clone(bank.raw); raw.forms[0].version = 2; raw.forms[0].items.pop(); raw.forms[0].changelog.push({ version: 2, date: '2026-12-02', by: 'x', note: 'One item removed.' });
    assert.match(X.sittingProblem(s.game.program.sitting, X.makeBank(raw)), /the form changed \(version 1 to 2\)/);
    const none = clone(bank.raw); none.forms = []; assert.match(X.sittingProblem(s.game.program.sitting, X.makeBank(none)), /no longer in the bank/);
    assert.match(X.sittingProblem(s.game.program.sitting, bank, { allowDemoExam: false }), /switched off/); assert.equal(X.sittingProblem(s.game.program.sitting, bank, ON), null);
  });
  test('a recorded attempt keeps the versions it was sat on, and review marks a question revised since', async () => {
    const { bank, s } = await started(), r = X.submitSitting(s, bank, T0 + HOUR); assert.ok(r.attempt.answers.every((a) => a.v === 1)); assert.equal(r.attempt.formVersion, 1);
    const raw = clone(bank.raw), it = raw.items.find((i) => i.id === r.attempt.answers[0].id); it.version = 2; it.changelog.push({ version: 2, date: '2026-12-02', by: 'A. Faculty', note: 'Stem reworded.' });
    const rev = X.reviewOf(r.attempt, X.makeBank(raw)); assert.equal(rev[0].revised, true); assert.equal(rev[0].satVersion, 1); assert.equal(rev[0].version, 2); assert.equal(rev.filter((q) => q.revised).length, 1);
    assert.equal(s.game.nce.attempts[0].percent, 100, 'a later revision does not rescore a recorded attempt');
  });
});
