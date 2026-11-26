// merge.test.mjs: what must stay true when two copies of a save are put together (core/merge.js), and when the server does it
// (server/store.mjs). Run: node --test tools/merge.test.mjs
//
// The properties are checked on generated saves, not on one hand-made example: a seeded generator makes a base save, lets two
// "devices" each do a random run of the things the world records, and the assertions are made on every such pair.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mergeSave, same, recordKey, arrivals, arrivalsText, adoptInto, substance, sameSubstance } from '../core/merge.js';
import { openStore } from '../server/store.mjs';

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clone = (v) => JSON.parse(JSON.stringify(v));
const PATIENTS = ['p11', 'p12', 'p13', 'p14', 'p15'], OBJ = ['plexus.roots', 'plexus.cords', 'or.induction', 'or.emergence', 'airway.ct'], ITEMS = ['plexus-specimen', 'regional-patch', 'stimulator-layer', 'airway-plate', 'coat-short'];
const fresh = () => ({ v: 3, createdAt: 1000, lastSeen: 1000, visits: 1, character: { name: 'Pilot', person: 'tunic', colour: 'ceil' },
  game: { pos: { x: 0, z: 0, yaw: 0 }, prefs: { captions: true }, rewards: [], collection: [], cases: {}, notes: {}, best: {}, progress: {}, lessonDone: false, filmDone: false, or: { cases: {}, seq: {}, co2: 'stores', bays: ['p11', 'p12', 'p13', 'p14'], decisions: {} } },
  learning: { objectives: {}, attempts: [], due: [] }, settings: { shareStanding: false } });

/** One device working for a while: the same kinds of writes world/js/save.js and world/js/periop.js make. `clock` keeps times distinct per device. */
function work(state, r, clock, steps) {
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  for (let i = 0; i < steps; i++) {
    const t = clock.t += 1 + Math.floor(r() * 50), k = r();
    if (k < 0.3) {      // an answer (recordAttempt)
      const objective = pick(OBJ), correct = r() < 0.6, assist = r() < 0.2 ? 'hint' : null, evidence = pick(['identified', 'applied']);
      state.learning.attempts.push({ t, objective, outline: null, item: objective + ':' + Math.floor(r() * 4), evidence, correct, confidence: null, picked: null, assist, ms: 10, where: 'gallery', view: null });
      const o = state.learning.objectives[objective] ||= { seen: 0, correct: 0, byEvidence: {}, last: null };
      if (assist) { o.assisted = (o.assisted || 0) + 1; o.last = t; } else { o.seen++; if (correct) o.correct++; o.last = t; const e = o.byEvidence[evidence] ||= { seen: 0, correct: 0 }; e.seen++; if (correct) e.correct++; }
      const item = state.learning.attempts.at(-1).item; state.learning.due = state.learning.due.filter((d) => d.item !== item); state.learning.due.push({ item, objective, at: t + 86400000, set: t, reason: correct ? 'spaced' : 'missed' });
    } else if (k < 0.5) {      // a recorded case (periop finish)
      const id = pick(PATIENTS); (state.game.or.cases[id] ||= { attempts: [] }).attempts.push({ t, kind: 'standard', induction: Math.floor(r() * 100), ended: 'handover' });
    } else if (k < 0.6) { const id = pick(ITEMS); if (!state.game.collection.some((c) => c.id === id)) state.game.collection.push({ id, at: t, from: 'earned' }); }
    else if (k < 0.68) { const id = pick(PATIENTS); (state.game.or.decisions[id] ||= []).push({ kind: 'convert', choice: 'converted', t }); }
    else if (k < 0.76) state.game.progress[pick(['sawPreop', 'scanTour', 'regionalDone', 'filmSeen'])] = true;
    else if (k < 0.82) { const rw = pick(['plexus-model', 'block-cap', 'nerve-stimulator']); if (!state.game.rewards.includes(rw)) state.game.rewards.push(rw); }
    else if (k < 0.88) state.game.or.bays[Math.floor(r() * 4)] = pick([...PATIENTS, null]);
    else if (k < 0.93) state.game.prefs[pick(['captions', 'motion', 'mouseLook'])] = r() < 0.5;
    else if (k < 0.97) state.game.notes[pick(['n1', 'n2'])] = 'note ' + t;
    else state.game.best.plexus = { right: Math.floor(r() * 10), total: 10, ms: 1000, t };
    state.game.pos = { x: +(r() * 10).toFixed(2), z: +(r() * 10).toFixed(2), yaw: 0 }; state.lastSeen = t;
  }
  return state;
}
const recs = (s) => { const o = recsRaw(s); for (const k of Object.keys(o)) o[k].sort(); return o; };      // which records, not the order the save's keys happen to be in
const recsRaw = (s) => ({
  cases: Object.entries(s.game.or.cases).flatMap(([id, c]) => c.attempts.map((a) => id + '|' + recordKey(a))),
  answers: s.learning.attempts.map(recordKey),
  collection: s.game.collection.map((c) => c.id),
  decisions: Object.entries(s.game.or.decisions).flatMap(([id, d]) => d.map((a) => id + '|' + recordKey(a))),
  rewards: s.game.rewards.slice(),
  milestones: Object.entries(s.game.progress).filter(([, v]) => v).map(([k]) => k),
});
const holdsAll = (merged, part, label) => { const M = recs(merged), P = recs(part); for (const k of Object.keys(P)) for (const x of P[k]) assert.ok(M[k].includes(x), `${label}: ${k} lost ${x}`); };
function trio(seed, { withBase = true } = {}) {
  const r = rng(seed), base = work(fresh(), r, { t: 2000 }, Math.floor(r() * 12));
  const a = work(clone(base), r, { t: 100000 }, 1 + Math.floor(r() * 14)), b = work(clone(base), r, { t: 200001 }, 1 + Math.floor(r() * 14));
  return { base: withBase ? base : null, a, b };
}
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

test('no record from either copy is missing from the merge, with the base known and without it, in both orders', () => {
  for (const seed of SEEDS) for (const withBase of [true, false]) {
    const { base, a, b } = trio(seed, { withBase });
    const ab = mergeSave('world', base, a, b), ba = mergeSave('world', base, b, a);
    for (const [m, n] of [[ab, 'a over b'], [ba, 'b over a']]) { holdsAll(m, a, `seed ${seed} ${n} (base ${withBase})`); holdsAll(m, b, `seed ${seed} ${n} (base ${withBase})`); }
  }
});

test('record lists and learning counts come out the same whichever device writes last', () => {
  for (const seed of SEEDS) {
    const { base, a, b } = trio(seed);
    const ab = mergeSave('world', base, a, b), ba = mergeSave('world', base, b, a);
    assert.deepEqual(recs(ab), recs(ba), `seed ${seed}`);
    assert.deepEqual(ab.learning.attempts, ba.learning.attempts, `seed ${seed} attempts order`);
    assert.ok(same(ab.learning.objectives, ba.learning.objectives), `seed ${seed} objective counts`);
    assert.ok(same(ab.game.or.cases, ba.game.or.cases), `seed ${seed} cases`);
  }
});

test('merging is idempotent: sending the same copy again, or merging the result with either input, changes nothing', () => {
  for (const seed of SEEDS) {
    const { base, a, b } = trio(seed);
    const m = mergeSave('world', base, a, b);
    assert.ok(same(mergeSave('world', base, a, m), m), `seed ${seed}: the stale copy sent a second time`);
    assert.ok(same(mergeSave('world', a, a, m), m), `seed ${seed}: unchanged since it was sent`);
    assert.ok(same(mergeSave('world', null, m, m), m), `seed ${seed}: with itself`);
    assert.ok(same(recs(mergeSave('world', null, b, m)), recs(m)), `seed ${seed}: records after the other copy is merged again with no base`);
  }
});

test('learning counts equal a recount of the merged answers (nothing counted twice, nothing dropped)', () => {
  for (const seed of SEEDS) {
    const { base, a, b } = trio(seed), m = mergeSave('world', base, a, b), want = {};
    for (const x of m.learning.attempts) { const o = want[x.objective] ||= { seen: 0, correct: 0, assisted: 0 }; if (x.assist) o.assisted++; else { o.seen++; if (x.correct) o.correct++; } }
    for (const [id, w] of Object.entries(want)) { const o = m.learning.objectives[id]; assert.equal(o.seen, w.seen, `seed ${seed} ${id} seen`); assert.equal(o.correct, w.correct, `seed ${seed} ${id} correct`); assert.equal(o.assisted || 0, w.assisted, `seed ${seed} ${id} assisted`); }
    const again = mergeSave('world', base, a, m);
    assert.ok(same(again.learning.objectives, m.learning.objectives), `seed ${seed}: counts after a second send`);
  }
});

test('a setting changed on one side only keeps that change; changed on both, the copy being written wins; position never blocks', () => {
  const base = fresh(), a = clone(base), b = clone(base);
  a.game.prefs.captions = false; b.game.or.bays[3] = 'p15'; b.game.pos = { x: 9, z: 9, yaw: 1 };
  const m = mergeSave('world', base, a, b);
  assert.equal(m.game.prefs.captions, false); assert.deepEqual(m.game.or.bays, ['p11', 'p12', 'p13', 'p15']); assert.deepEqual(m.game.pos, { x: 9, z: 9, yaw: 1 });
  a.game.or.bays[0] = 'p14';
  assert.deepEqual(mergeSave('world', base, a, b).game.or.bays, ['p14', 'p12', 'p13', 'p11'].map((_, i) => a.game.or.bays[i]), 'both changed the bay list: the writer\'s list stands whole');
});

test('with no base, an empty save from a new device cannot blank what is stored', () => {
  const stored = work(fresh(), rng(7), { t: 5000 }, 20), empty = fresh(); empty.character = null; empty.lastSeen = 9e12; empty.game.or.bays = ['p15', null, null, null];
  const m = mergeSave('world', null, empty, stored);
  assert.deepEqual(m.character, stored.character); assert.deepEqual(m.game.or.bays, stored.game.or.bays); holdsAll(m, stored, 'stored');
  assert.equal(m.lastSeen, 9e12);
});

test('a removal made on one side stands only where records are not kept: a note can be deleted, a case cannot', () => {
  const base = fresh(); base.game.notes.n1 = 'x'; base.game.or.cases.p11 = { attempts: [{ t: 5, kind: 'standard' }] };
  const a = clone(base), b = clone(base); delete a.game.notes.n1; delete a.game.or.cases.p11;
  const m = mergeSave('world', base, a, b);
  assert.equal('n1' in m.game.notes, false); assert.equal(m.game.or.cases.p11.attempts.length, 1);
});

test('the classic app slot: id lists are sets, points never go down, a removal on one side is kept', () => {
  const base = { totalPts: 100, missedQuestionIds: ['q1', 'q2'], savedForLater: [], badges: ['b1'], completed: { n1: true }, lastMode: 'or-rounds' };
  const a = { ...clone(base), totalPts: 140, missedQuestionIds: ['q2', 'q3'], lastMode: 'recall' }, b = { ...clone(base), totalPts: 120, savedForLater: ['q9'], badges: ['b1', 'b2'], completed: { n1: true, n2: true } };
  const m = mergeSave('app', base, a, b);
  assert.equal(m.totalPts, 140); assert.deepEqual(m.missedQuestionIds.sort(), ['q2', 'q3']); assert.deepEqual(m.savedForLater, ['q9']); assert.deepEqual(m.badges.sort(), ['b1', 'b2']); assert.deepEqual(m.completed, { n1: true, n2: true }); assert.equal(m.lastMode, 'recall');
});

test('pre-op slot: a submitted plan is never replaced by a draft; the later of two drafts stands; interviews keep both sides', () => {
  const turn = (role, content) => ({ role, content });
  const a = { v: 1, plans: { p11: { values: { asa: '2' }, savedAt: '2026-11-23T10:00:00.000Z', submittedAt: '2026-11-23T10:00:00.000Z' }, p12: { values: { asa: '1' }, savedAt: '2026-11-23T09:00:00.000Z' } }, interviews: { p11: [turn('trainee', 'Hi'), turn('patient', 'Hello'), turn('trainee', 'Allergies?')] }, session: { patientId: 'p11', step: 'plan', updatedAt: 50 }, updatedAt: 1 };
  const b = { v: 1, plans: { p11: { values: { asa: '3' }, savedAt: '2026-11-23T11:00:00.000Z' }, p12: { values: { asa: '2' }, savedAt: '2026-11-23T09:30:00.000Z' }, p13: { values: {}, savedAt: '2026-11-23T08:00:00.000Z' } }, interviews: { p11: [turn('trainee', 'Hi'), turn('patient', 'Hello'), turn('trainee', 'Hi')] }, session: { patientId: 'p12', step: 'chart', updatedAt: 90 }, updatedAt: 2 };
  for (const [m, n] of [[mergeSave('preop', null, a, b), 'a over b'], [mergeSave('preop', null, b, a), 'b over a']]) {
    assert.equal(m.plans.p11.submittedAt, '2026-11-23T10:00:00.000Z', n); assert.equal(m.plans.p12.values.asa, '2', n); assert.ok(m.plans.p13, n); assert.equal(m.session.patientId, 'p12', n);
    assert.equal(m.interviews.p11.length, 4, n + ': the shared opening once, then what each went on to say');
    assert.ok(same(mergeSave('preop', null, a, m), m) && same(mergeSave('preop', null, b, m), m), n + ' idempotent');
  }
});

test('exam sittings: one sitting is one entry whichever device wrote it, and the stored copy is never replaced or doubled', () => {
  const base = fresh(); base.game.nce = { attempts: [], passedAt: null };
  const stored = clone(base); stored.game.nce.attempts.push({ id: 'sabc12345', t: 5000, correct: 18, total: 24, percent: 75, pass: true }); stored.game.nce.passedAt = 5000;
  const device = clone(base); device.game.nce.attempts.push({ id: 'sabc12345', t: 5400, correct: 24, total: 24, percent: 100, pass: true }, { id: 'sother678', t: 6000, correct: 10, total: 24, percent: 42, pass: false }); device.game.nce.passedAt = 5400;
  for (const b of [base, null]) {
    const m = mergeSave('world', b, device, stored);
    assert.deepEqual(m.game.nce.attempts.map((a) => a.id), ['sabc12345', 'sother678']);
    assert.deepEqual(m.game.nce.attempts[0], stored.game.nce.attempts[0], 'the copy already stored stands');
    assert.equal(m.game.nce.passedAt, 5000, 'the earliest pass date stands');
    assert.ok(same(mergeSave('world', b, device, m), m), 'sending it again changes nothing');
  }
});

test('character and look: chosen on one device, kept by the other; changed on both, the copy being written wins; a new device cannot blank them', () => {
  const base = fresh(); base.look = { v: 1, form: 'a', wear: { colour: 'ceil' } };
  const a = clone(base), b = clone(base); a.character = { name: 'Pilot', person: 'scrubs', colour: 'ceil' }; a.look = { v: 1, form: 'b', wear: { colour: 'ceil' } }; b.game.progress.sawPreop = true;
  let m = mergeSave('world', base, b, a); assert.deepEqual(m.character, a.character); assert.deepEqual(m.look, a.look); assert.equal(m.game.progress.sawPreop, true);
  b.character = { name: 'Pilot', person: 'coat', colour: 'ceil' }; m = mergeSave('world', base, b, a); assert.equal(m.character.person, 'coat');
  const blank = fresh(); blank.character = null; delete blank.look; m = mergeSave('world', null, blank, a); assert.deepEqual(m.character, a.character); assert.deepEqual(m.look, a.look);
});

test('arrivals says what came in, in words', () => {
  const { base, a, b } = trio(42), m = mergeSave('world', base, a, b), n = arrivals('world', a, m);
  assert.equal(n.cases, recs(m).cases.length - recs(a).cases.length); assert.equal(n.answers, m.learning.attempts.length - a.learning.attempts.length);
  assert.equal(arrivalsText({ cases: 1, answers: 2, items: 0, decisions: 0, plans: 0 }), '1 recorded case and 2 answers'); assert.equal(arrivalsText({ cases: 0, answers: 0, items: 0, decisions: 0, plans: 0 }), '');
});

test('adoptInto changes a save in place: the lists and objects other code holds are the same ones afterwards', () => {
  const { base, a, b } = trio(9), live = clone(a), bays = live.game.or.bays, col = live.game.collection, G = live.game.or, m = mergeSave('world', base, a, b);
  adoptInto(live, m);
  assert.ok(same(live, m)); assert.equal(live.game.or.bays, bays); assert.equal(live.game.collection, col); assert.equal(live.game.or, G);
});

test('where you are standing is not a change worth sending', () => {
  const a = fresh(), b = clone(a); b.game.pos = { x: 5, z: 5, yaw: 2 }; b.lastSeen = 99999;
  assert.equal(substance('world', a), substance('world', b)); assert.ok(sameSubstance('world', a, b));
  b.game.progress.sawPreop = true; assert.notEqual(substance('world', a), substance('world', b));
});

// ---------------------------------------------------------------- the server
test('server: a stale write is merged, not refused and not allowed to replace; every revision and the stale copy are kept', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'overlord-merge-'));
  try {
    const s = openStore(dir); await s.register('pilot', 'pw-1234');
    const base = work(fresh(), rng(3), { t: 2000 }, 6); assert.equal(s.write('pilot', 'world', 0, base).rev, 1);
    const a = work(clone(base), rng(4), { t: 100000 }, 8), b = work(clone(base), rng(5), { t: 200001 }, 8);
    assert.deepEqual({ ...s.write('pilot', 'world', 1, b), updatedAt: 0 }, { ok: true, rev: 2, updatedAt: 0 });
    const r = s.write('pilot', 'world', 1, a);      // device A never saw revision 2
    assert.equal(r.ok, true); assert.equal(r.merged, true); assert.equal(r.rev, 3); assert.equal(r.behind, 1);
    holdsAll(r.data, a, 'A'); holdsAll(r.data, b, 'B'); assert.ok(same(s.read('pilot', 'world').data, r.data));
    assert.ok(same(r.data, mergeSave('world', base, a, b)), 'the kept revision 1 was used as the base');
    const again = s.write('pilot', 'world', 1, a);      // the same stale copy again (a page closed before it heard back)
    assert.equal(again.rev, 3, 'nothing new: no new revision'); assert.ok(same(again.data, r.data));
    assert.deepEqual(s.revisions('pilot', 'world').map((q) => q.rev), [1, 2, 3]); assert.ok(same(s.revision('pilot', 'world', 2).data, b));
    assert.equal(readdirSync(join(dir, 'conflicts')).length, 2, 'both stale writes kept as they arrived');
    assert.equal(s.stats().revisions, 3);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('server: every order of two devices saving ends with both devices\' records stored', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'overlord-merge-'));
  try {
    const s = openStore(dir); let n = 0;
    for (const seed of SEEDS.slice(0, 60)) {
      const user = 'u' + (++n); await s.register(user, 'pw-1234');
      const { base, a, b } = trio(seed); s.write(user, 'world', 0, base);
      const a2 = work(clone(a), rng(seed + 1000), { t: 300000 }, 4);      // A goes on working after its first save
      const orders = [['a', 'b', 'a2'], ['b', 'a', 'a2'], ['a', 'a2', 'b'], ['b', 'a2', 'a']], copies = { a, b, a2 };
      const order = orders[seed % orders.length]; const revOf = { a: 1, b: 1, a2: 1 };
      for (const who of order) { const r = s.write(user, 'world', revOf[who], copies[who]); assert.equal(r.ok, true); if (who === 'a') revOf.a2 = r.merged ? 1 : r.rev; }      // a2 builds on a's accepted revision only if a went up as sent
      const end = s.read(user, 'world').data; for (const k of ['a', 'b', 'a2']) holdsAll(end, copies[k], `seed ${seed} order ${order.join('>')} copy ${k}`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('server: revisions are pruned to the newest kept, and an unknown base still merges without losing records', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'overlord-merge-'));
  try {
    const s = openStore(dir); await s.register('pilot', 'pw-1234');
    let cur = fresh(), rev = 0; const first = clone(cur);
    for (let i = 0; i < 70; i++) { cur = clone(cur); cur.visits = i + 2; cur.game.progress['m' + i] = true; rev = s.write('pilot', 'world', rev, cur).rev; }
    assert.equal(s.revisions('pilot', 'world').length, 60); assert.equal(s.revision('pilot', 'world', 1), null);
    const old = work(clone(first), rng(11), { t: 100000 }, 10), r = s.write('pilot', 'world', 1, old);
    assert.equal(r.merged, true); holdsAll(r.data, old, 'old device'); holdsAll(r.data, cur, 'stored');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
