// program.test.mjs: the school-progression model (world/js/program.js) on the real modules.
// Run with: node --test tools/program.test.mjs
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, clear: () => store.clear(), get length() { return store.size; }, key: (i) => [...store.keys()][i] };

const W = await import('../world/js/wardrobe.js'), P = await import('../world/js/program.js');
let S = null;
before(async () => { localStorage.setItem('hemodynamic_overlord_session', JSON.stringify({ userId: 'u-test', displayName: 'Tester' })); S = await import('../world/js/save.js'); });

const T0 = 1750000000000, HOUR = 3600000, N = W.NCE.casesToSit;
const blank = () => ({ v: 3, createdAt: T0 - 5 * HOUR, character: { name: 'A', person: 'tunic', colour: 'ceil' }, game: { collection: [], progress: {} }, learning: { objectives: {}, attempts: [], due: [] } });
const pass = (kind, more = {}) => ({ t: T0, kind, induction: 96, emergence: 94, inductionPass: kind === 'emergence' ? null : true, emergencePass: kind === 'emergence' ? true : null, steps: 'memory', rubricOpened: false, ended: 'handover', ...more });
function ready() { const s = blank(); s.game.collection = ['plexus-specimen', 'airway-sections', 'regional-patch'].map((id, i) => ({ id, at: T0 + i, from: 'test' }));
  s.game.or = { cases: { p51: { attempts: [pass('standard')] }, p52: { attempts: [pass('rsi')] }, p54: { attempts: [pass('emergence')] } } }; return s; }
const withCases = (s, n, t = T0 + HOUR) => { s.game.or ||= { cases: {} }; for (let i = 1; i <= n; i++) s.game.or.cases['p' + String(i).padStart(2, '0')] = { attempts: [pass('standard', { steps: 'list', t: t + i })] }; return s; };
const sit = (s, correct, total, now, id = 'sit-' + now) => P.recordSitting(s, { id, form: 'demo-a', formVersion: 1, formStatus: 'demo', of: total, correct, total, startedAt: now - 1000, byObjective: [], answers: [] }, now);

describe('stages', () => {
  test('there are four, in order, and a new learner is in the Simulation Center with nothing unlocked', () => {
    assert.deepEqual(P.STAGES.map((s) => s.id), ['sim-center', 'clinicals', 'nce-eligible', 'graduate']);
    const s = blank(); assert.deepEqual(P.settleProgram(s, T0), { milestones: [], unlocks: [] });
    const st = P.status(s, T0); assert.equal(st.stage, 'sim-center'); assert.equal(st.stageIndex, 0); assert.deepEqual(st.unlocks, []);
    assert.equal(st.next.stage, 'clinicals'); assert.equal(st.next.left.length, 6); assert.deepEqual(st.next.unlocks, ['Merriwether clinical scrubs']);
    assert.deepEqual(s.game.program, { v: 1, milestones: { clinicals: null, 'nce-eligible': null, graduate: null }, unlocks: [], sitting: null, voided: [] });
  });
  test('every requirement says done or not done, and a done one names the record that satisfied it and when', () => {
    const s = ready(); delete s.game.or.cases.p52; P.settleProgram(s, T0 + 9);
    const reqs = P.status(s, T0 + 9).stages.find((q) => q.id === 'clinicals').requirements, by = Object.fromEntries(reqs.map((r) => [r.id, r]));
    assert.deepEqual(reqs.map((r) => r.id), W.CLINICAL_TASKS.map((t) => t.id));
    assert.deepEqual(by.plexus.evidence, { record: 'game.collection', id: 'plexus-specimen', at: T0, note: 'test' });
    assert.equal(by.standard.evidence.record, 'game.or.cases.p51.attempts'); assert.equal(by.standard.evidence.patient, 'p51'); assert.equal(by.standard.evidence.at, T0);
    assert.equal(by.rsi.done, false); assert.equal(by.rsi.evidence, null); assert.equal(P.stage(s), 'sim-center');
    for (const r of reqs) assert.equal(r.done, !!r.evidence, r.id);
  });
  test('the sixth task begins clinicals: the milestone is dated, and the clinical scrubs unlock exactly once', () => {
    const s = ready(); const r = P.settleProgram(s, T0 + 50);
    assert.deepEqual(r, { milestones: ['clinicals'], unlocks: ['clinical-scrubs'] }); assert.equal(P.stage(s), 'clinicals');
    assert.equal(s.game.program.milestones.clinicals.at, T0 + 50); assert.equal(s.game.program.milestones.clinicals.by.tasks.length, 6);
    assert.deepEqual(s.game.program.unlocks, [{ id: 'clinical-scrubs', milestone: 'clinicals', at: T0 + 50, seenAt: null }]);
    for (let i = 0; i < 5; i++) assert.deepEqual(P.settleProgram(s, T0 + 60 + i), { milestones: [], unlocks: [] });
    assert.equal(s.game.program.unlocks.length, 1); assert.equal(s.game.program.milestones.clinicals.at, T0 + 50, 'the date does not move');
    assert.deepEqual(P.status(s).wardrobe.held.filter((i) => i.kind === 'scrubs').map((i) => i.id), ['scrubs-base-ceil', 'scrubs-base-navy']);
  });
  test('the case rule: N different patients at handover, check-off patients and stopped cases not counted', () => {
    assert.equal(P.CASE_RULE.count, N); assert.equal(P.CASE_RULE.status, 'game rule, owner to confirm'); assert.deepEqual(P.CASE_RULE.excluded, ['p51', 'p52', 'p53', 'p54']);
    const s = ready(); P.settleProgram(s, T0); withCases(s, N - 1);
    s.game.or.cases.p53 = { attempts: [pass('rsi', { steps: 'list' })] };                              // a check-off patient at handover
    s.game.or.cases.p30 = { attempts: [pass('standard', { ended: 'stopped early' })] };                // stopped early
    s.game.or.cases.p01.attempts.push(pass('standard', { t: T0 + 3 * HOUR }));                         // the same patient twice
    assert.deepEqual(P.settleProgram(s, T0 + 4 * HOUR), { milestones: [], unlocks: [] });
    const c = P.status(s).stages[2].requirements.find((r) => r.id === 'cases'); assert.equal(c.done, false); assert.equal(c.have, N - 1); assert.equal(c.need, N); assert.equal(c.evidence.cases.length, N - 1);
    assert.deepEqual(P.maySit(s, T0 + 4 * HOUR), { ok: false, why: 'not-eligible', until: null, resume: false });
    s.game.or.cases.p40 = { attempts: [pass('rsi', { steps: 'list', t: T0 + 5 * HOUR })] };
    assert.deepEqual(P.settleProgram(s, T0 + 6 * HOUR), { milestones: ['nce-eligible'], unlocks: [] }, 'eligibility is a milestone, not a reward');
    assert.equal(P.stage(s), 'nce-eligible'); assert.equal(s.game.program.milestones['nce-eligible'].by.cases.length, N); assert.equal(P.maySit(s, T0 + 6 * HOUR).ok, true);
  });
  test('cases alone do not make a learner eligible: clinicals must have begun', () => {
    const s = withCases(blank(), N); assert.deepEqual(P.settleProgram(s, T0), { milestones: [], unlocks: [] }); assert.equal(P.stage(s), 'sim-center'); assert.equal(P.maySit(s, T0).why, 'not-eligible');
    const reqs = P.status(s).stages[2].requirements; assert.equal(reqs[0].done, false); assert.equal(reqs[1].done, true, 'the cases are on record and counted once clinicals begin');
  });
  test('a milestone once written is kept even when the records behind it are gone', () => {
    const s = withCases(ready(), N); P.settleProgram(s, T0); assert.equal(P.stage(s), 'nce-eligible');
    s.game.collection = []; s.game.or.cases = {}; assert.deepEqual(P.settleProgram(s, T0 + 1), { milestones: [], unlocks: [] });
    assert.equal(P.stage(s), 'nce-eligible'); assert.equal(P.maySit(s, T0 + 1).ok, true); assert.equal(P.status(s).stages[2].requirements[1].done, true);
  });
  test('status() does not change the save', () => { const s = withCases(ready(), N); P.settleProgram(s, T0); const was = JSON.stringify(s); P.status(s, T0 + 5); P.maySit(s); P.stage(s); P.unseenUnlocks(s); P.lookAllowed(s, { person: 'scrubs', colour: 'wine' }); assert.equal(JSON.stringify(s), was); });
});

describe('the exam gate, the result and the rewards', () => {
  const eligible = () => { const s = withCases(ready(), N); P.settleProgram(s, T0); return s; };
  test('a fail is recorded once, keeps the stage, and starts the wait', () => {
    const s = eligible(), r = sit(s, 17, 24, T0 + HOUR);
    assert.equal(r.pass, false); assert.equal(r.percent, 70); assert.equal(r.first, false); assert.deepEqual(r.unlocks, []); assert.equal(P.stage(s), 'nce-eligible');
    assert.deepEqual(P.maySit(s, T0 + HOUR + 19 * HOUR), { ok: false, why: 'wait', until: T0 + HOUR + W.NCE.retakeHours * HOUR, resume: false });
    assert.equal(P.maySit(s, T0 + HOUR + W.NCE.retakeHours * HOUR).ok, true);
    const again = sit(s, 24, 24, T0 + 2 * HOUR, r.attempt.id); assert.equal(again.pass, false, 'the same sitting cannot be recorded twice with a better score'); assert.equal(s.game.nce.attempts.length, 1);
  });
  test('the pass mark is the rule\'s 75% of the form sat: 18 of 24 passes, 17 does not, and an incomplete form never does', () => {
    assert.equal(sit(eligible(), 18, 24, T0 + HOUR).pass, true); assert.equal(sit(eligible(), 17, 24, T0 + HOUR).pass, false);
    const s = eligible(); assert.equal(P.recordSitting(s, { id: 'short', form: 'demo-a', formVersion: 1, formStatus: 'demo', of: 24, correct: 20, total: 20, answers: [] }, T0 + HOUR).pass, false);
  });
  test('the first pass graduates, unlocks the full selection exactly once, and closes the exam', () => {
    const s = eligible(); sit(s, 10, 24, T0 + HOUR); const r = sit(s, 20, 24, T0 + 30 * HOUR);
    assert.equal(r.pass, true); assert.equal(r.first, true); assert.deepEqual(r.milestones, ['graduate']); assert.deepEqual(r.unlocks, ['full-scrubs']);
    assert.equal(P.stage(s), 'graduate'); assert.deepEqual(s.game.program.unlocks.map((u) => [u.id, u.milestone]), [['clinical-scrubs', 'clinicals'], ['full-scrubs', 'graduate']]);
    assert.equal(s.game.program.unlocks[1].at, s.game.program.milestones.graduate.at); assert.equal(s.game.program.milestones.graduate.by.attempt, r.attempt.id);
    assert.equal(s.game.nce.attempts.length, 2, 'the failed attempt stays in the history'); assert.equal(P.maySit(s, T0 + 999 * HOUR).why, 'passed');
    for (let i = 0; i < 4; i++) P.settleProgram(s, T0 + 40 * HOUR + i); assert.equal(s.game.program.unlocks.length, 2);
    const st = P.status(s); assert.equal(st.next, null); assert.equal(st.wardrobe.locked.length, 0); assert.equal(st.exam.attempts.length, 2);
    assert.deepEqual(st.wardrobe.held.filter((i) => i.kind === 'scrubs').length, Object.values(W.ITEMS).filter((i) => i.kind === 'scrubs').length);
  });
  test('an unlock is announced once: unseen until marked, then never again', () => {
    const s = eligible(); assert.deepEqual(P.unseenUnlocks(s).map((u) => u.id), ['clinical-scrubs']); assert.equal(P.markSeen(s, 'clinical-scrubs', T0 + 5), true); assert.equal(P.markSeen(s, 'clinical-scrubs', T0 + 6), false);
    assert.deepEqual(P.unseenUnlocks(s), []); P.settleProgram(s, T0 + 7); assert.deepEqual(P.unseenUnlocks(s), []); assert.equal(s.game.program.unlocks[0].seenAt, T0 + 5);
  });
  test('wording: the exam is never called the NCE, and the disclaimer denies affiliation and prediction', () => {
    const text = JSON.stringify(P.status(eligible())) + P.EXAM_NAME + JSON.stringify(P.STAGES) + JSON.stringify(P.UNLOCKS);
    assert.ok(!/\bNCE\b/.test(text.replace(/nce-eligible/g, '')), 'no bare "NCE" in anything a screen is given'); assert.match(P.EXAM_NAME, /in-game practice exam/i);
    assert.match(P.EXAM_DISCLAIMER, /not the National Certification Examination/); assert.match(P.EXAM_DISCLAIMER, /not affiliated/); assert.match(P.EXAM_DISCLAIMER, /does not predict/);
  });
});

describe('the wardrobe on the sheet and at the mirror', () => {
  test('every item is listed as held or locked with a reason; items without a model are earned but not yet wearable, never hidden', () => {
    const s = ready(); P.settleProgram(s, T0); const w = P.status(s).wardrobe, by = Object.fromEntries(w.items.map((i) => [i.id, i]));
    assert.equal(w.items.length, Object.keys(W.ITEMS).length); assert.ok(w.items.every((i) => i.reason && i.hasModel === false), 'no item has an approved model yet');
    assert.equal(by['scrubs-base-ceil'].held, true); assert.equal(by['scrubs-base-ceil'].wearable, true); assert.match(by['scrubs-base-ceil'].reason, /existing scrubs figure/);
    assert.equal(by.school_crest.held, true); assert.equal(by.school_crest.wearable, false); assert.match(by.school_crest.reason, /Earned, not yet wearable/);
    assert.equal(by['scrubs-base-wine'].held, false); assert.match(by['scrubs-base-wine'].reason, /pass the in-game practice exam/);
    assert.equal(by['street-casual'].held, true); assert.match(by['street-casual'].reason, /not yet wearable/);
  });
  test('the stand-in colors are colors the character screen really has', () => {
    const src = readFileSync(new URL('../world/js/person.js', import.meta.url), 'utf8'), ids = [...src.matchAll(/\{ id: '([a-z]+)', label:/g)].map((m) => m[1]);
    for (const [item, look] of Object.entries(P.STAND_INS)) { assert.ok(W.ITEMS[item] && W.ITEMS[item].kind === 'scrubs', item); assert.equal(look.person, 'scrubs'); assert.ok(ids.includes(look.colour), look.colour); assert.ok(/scrubs: \{ label:/.test(src)); }
  });
  test('a student cannot choose an earned scrubs color; other choices are as free as before', () => {
    const s = blank(); P.settleProgram(s, T0);
    for (const colour of ['ceil', 'navy', 'teal', 'wine', 'graphite']) { const a = P.lookAllowed(s, { person: 'scrubs', colour }); assert.equal(a.ok, false, colour); assert.ok(a.why); }
    for (const look of [{ person: 'scrubs', colour: 'asmade' }, { person: 'tunic', colour: 'wine' }, { person: 'coat', colour: 'asmade' }, { person: 'longcoat', colour: 'asmade' }]) assert.equal(P.lookAllowed(s, look).ok, true, JSON.stringify(look));
    const was = JSON.stringify(s); assert.equal(P.chooseLook(s, { name: 'A', person: 'scrubs', colour: 'navy' }).ok, false); assert.equal(JSON.stringify(s), was, 'a refused choice changes nothing');
  });
  test('at clinicals the two clinical colors can be chosen and are recorded as worn; the graduate colors wait for the pass', () => {
    const s = ready(); P.settleProgram(s, T0);
    assert.equal(P.chooseLook(s, { name: 'A', person: 'scrubs', colour: 'navy' }).ok, true); assert.deepEqual(s.character, { name: 'A', person: 'scrubs', colour: 'navy' }); assert.equal(s.game.wardrobe.outfit, 'scrubs-base-navy');
    assert.equal(P.lookAllowed(s, { person: 'scrubs', colour: 'wine' }).ok, false);
    assert.equal(P.chooseLook(s, { name: 'A', person: 'tunic', colour: 'teal' }).ok, true); assert.equal(s.game.wardrobe.outfit, null);
    withCases(s, N); P.settleProgram(s, T0 + 1); sit(s, 24, 24, T0 + HOUR);
    for (const colour of ['ceil', 'navy', 'teal', 'wine', 'graphite']) assert.equal(P.chooseLook(s, { name: 'A', person: 'scrubs', colour }).ok, true, colour);
    assert.equal(s.game.wardrobe.outfit, 'scrubs-base-graphite');
  });
  test('a look saved before the rule is kept as it is, and can be kept again, but is not offered new once left', () => {
    const s = blank(); s.character = { name: 'Old', person: 'scrubs', colour: 'teal' }; P.settleProgram(s, T0);
    const a = P.lookAllowed(s, { person: 'scrubs', colour: 'teal' }); assert.equal(a.ok, true); assert.equal(a.kept, true);
    assert.equal(P.chooseLook(s, { name: 'Old', person: 'scrubs', colour: 'teal' }).ok, true); assert.deepEqual(s.character, { name: 'Old', person: 'scrubs', colour: 'teal' }); assert.equal(s.game.wardrobe.outfit, null, 'kept, not recorded as earned');
    P.chooseLook(s, { name: 'Old', person: 'tunic', colour: 'ceil' }); assert.equal(P.lookAllowed(s, { person: 'scrubs', colour: 'teal' }).ok, false);
  });
});

describe('older saves, through the real save.js', () => {
  const put = (raw) => localStorage.setItem(S.key(), JSON.stringify(raw));
  test('a save written by the code before the wardrobe existed migrates, keeps its history, and lands in the right stage', () => {
    const old = JSON.parse(readFileSync(new URL('./fixtures/world-save-pre-wardrobe.json', import.meta.url), 'utf8'));
    assert.equal(old.game.wardrobe, undefined); assert.equal(old.game.program, undefined); assert.equal(old.game.nce, undefined);
    put(old); const s = S.load();
    assert.equal(s.v, 3); assert.deepEqual(s.character, old.character); assert.deepEqual(s.game.collection.filter((c) => !/^coat/.test(c.id)), old.game.collection); assert.deepEqual(s.game.or.cases, old.game.or.cases);
    assert.deepEqual(s.learning.attempts, old.learning.attempts); assert.deepEqual(s.game.notes, old.game.notes);
    assert.equal(P.stage(s), 'clinicals', 'all six tasks were already on record, and four tower cases are not yet enough');
    assert.ok(s.game.program.milestones.clinicals.at > 0); assert.deepEqual(s.game.program.unlocks.map((u) => u.id), ['clinical-scrubs']);
    const c = P.status(s).stages[2].requirements.find((r) => r.id === 'cases'); assert.equal(c.have, 4); assert.equal(c.done, false);
    assert.equal(P.lookAllowed(s, { person: s.character.person, colour: s.character.colour }).ok, true, 'the saved look still loads');
    assert.equal(S.save(s), true); const again = S.load(); assert.equal(again.game.program.milestones.clinicals.at, s.game.program.milestones.clinicals.at); assert.equal(again.game.program.unlocks.length, 1);
    assert.equal(JSON.parse(localStorage.getItem(S.key())).v, 3, 'the version is not bumped, so the older page still reads it');
  });
  test('every save writes down what the record now supports, whoever changed the record', () => {
    localStorage.removeItem(S.key()); const s = S.load(); assert.equal(P.stage(s), 'sim-center');
    Object.assign(s.game, { collection: ready().game.collection, or: ready().game.or }); S.save(s);
    assert.equal(P.stage(s), 'clinicals'); assert.equal(JSON.parse(localStorage.getItem(S.key())).game.program.unlocks.length, 1);
  });
  test('malformed program fields are repaired, not trusted', () => {
    const bad = blank(); bad.game.program = { milestones: { clinicals: { at: 'yes' }, graduate: 7 }, unlocks: [{ id: 'gold-coins', at: T0 }, { id: 'full-scrubs', at: -1 }], sitting: { id: 3 } }; put(bad);
    const s = S.load(); assert.deepEqual(s.game.program, { v: 1, milestones: { clinicals: null, 'nce-eligible': null, graduate: null }, unlocks: [], sitting: null, voided: [] }); assert.equal(P.stage(s), 'sim-center');
  });
  test('a hand-written unlock without its milestone is not a reward: the wardrobe follows the milestone, not the list', () => {
    const s = blank(); s.game.program = { v: 1, milestones: {}, unlocks: [{ id: 'full-scrubs', milestone: 'graduate', at: T0 }] }; put(s); const l = S.load();
    assert.equal(P.stage(l), 'sim-center'); assert.equal(P.lookAllowed(l, { person: 'scrubs', colour: 'wine' }).ok, false); assert.equal(P.status(l).wardrobe.held.filter((i) => i.kind === 'scrubs').length, 0);
  });
});

describe('two devices', () => {
  const clone = (x) => JSON.parse(JSON.stringify(x));
  test('a stage reached and an exam passed on one device survive an older copy from another', () => {
    const base = withCases(ready(), N); P.settleProgram(base, T0);
    const phone = clone(base); sit(phone, 22, 24, T0 + HOUR); assert.equal(P.stage(phone), 'graduate');
    const laptop = clone(base); laptop.game.pos = [1, 2, 3];                       // an older copy that kept walking
    assert.equal(P.mergeProgress(laptop, phone), true);
    assert.equal(P.stage(laptop), 'graduate'); assert.deepEqual(laptop.game.program.unlocks.map((u) => u.id), ['clinical-scrubs', 'full-scrubs']); assert.equal(laptop.game.nce.attempts.length, 1);
    assert.deepEqual(laptop.game.pos, [1, 2, 3], 'everything else stays as it was on the copy that won'); assert.equal(laptop.game.program.milestones.graduate.at, phone.game.program.milestones.graduate.at);
    assert.equal(P.mergeProgress(laptop, phone), false, 'merging again changes nothing'); assert.equal(laptop.game.program.unlocks.length, 2);
  });
  test('the same unlock reached on both devices is still one unlock, at the earlier date', () => {
    const a = ready(), b = ready(); P.settleProgram(a, T0 + 500); P.settleProgram(b, T0 + 100); P.markSeen(b, 'clinical-scrubs', T0 + 200);
    P.mergeProgress(a, b); assert.equal(a.game.program.unlocks.length, 1); assert.equal(a.game.program.unlocks[0].at, T0 + 100); assert.equal(a.game.program.unlocks[0].seenAt, T0 + 200); assert.equal(a.game.wardrobe.clinicalAt, T0 + 100);
  });
  test('tasks and cases done on two devices add up', () => {
    const a = blank(), b = blank(); a.game.collection = ready().game.collection.slice(0, 2); b.game.collection = ready().game.collection.slice(1); b.game.or = ready().game.or; withCases(a, 3);
    P.mergeProgress(a, b); assert.equal(a.game.collection.length, 3); assert.equal(Object.keys(a.game.or.cases).length, 6); assert.equal(P.stage(a), 'clinicals');
  });
  test('a sitting in progress follows the account: adopted, merged answer by answer, never revived once recorded', () => {
    const base = withCases(ready(), N); P.settleProgram(base, T0);
    const A = clone(base); A.game.program.sitting = { id: 's1', form: 'demo-a', formVersion: 1, formStatus: 'demo', startedAt: T0 + 10, order: ['q1', 'q2', 'q3'], itemVersions: { q1: 1, q2: 1, q3: 1 }, answers: { q1: 'a' }, at: { q1: T0 + 11 }, cursor: 1 };
    const B = clone(base); P.mergeProgress(B, A); assert.equal(B.game.program.sitting.id, 's1'); assert.deepEqual(B.game.program.sitting.answers, { q1: 'a' });
    B.game.program.sitting.answers.q2 = 'c'; B.game.program.sitting.at.q2 = T0 + 20; B.game.program.sitting.answers.q1 = 'b'; B.game.program.sitting.at.q1 = T0 + 21;
    P.mergeProgress(A, B); assert.deepEqual(A.game.program.sitting.answers, { q1: 'b', q2: 'c' }, 'the later answer to a question wins');
    P.recordSitting(B, { id: 's1', form: 'demo-a', formVersion: 1, formStatus: 'demo', of: 3, correct: 1, total: 3, answers: [] }, T0 + 30); assert.equal(B.game.program.sitting, null);
    P.mergeProgress(B, A); assert.equal(B.game.program.sitting, null, 'a recorded sitting is not reopened by a stale copy'); assert.equal(B.game.nce.attempts.length, 1);
    P.mergeProgress(A, B); assert.equal(A.game.program.sitting, null); assert.equal(A.game.nce.attempts.length, 1, 'and the stale copy learns it was recorded');
    assert.equal(P.recordSitting(A, { id: 's1', form: 'demo-a', formVersion: 1, formStatus: 'demo', of: 3, correct: 3, total: 3, answers: [] }, T0 + 40).first, false); assert.equal(A.game.nce.attempts.length, 1);
  });
  test('copies of different save versions are not merged', () => { const a = blank(), b = ready(); b.v = 2; assert.equal(P.mergeProgress(a, b), false); assert.equal(a.game.collection.length, 0); });
});
