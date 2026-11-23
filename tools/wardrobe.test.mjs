// wardrobe.test.mjs: the earned-scrubs rule (world/js/wardrobe.js) and its save migration.
// Run with: node --test tools/wardrobe.test.mjs
// The rule is tested on the real module. The migration is tested through the real world/js/save.js load() and save(),
// with a stand-in for the browser's storage and a signed-in session without a server token.

import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, clear: () => store.clear() };

const W = await import('../world/js/wardrobe.js');
let S = null;
before(async () => { localStorage.setItem('hemodynamic_overlord_session', JSON.stringify({ userId: 'u-test', displayName: 'Tester' })); S = await import('../world/js/save.js'); });

const T0 = 1750000000000, HOUR = 3600000;
const blank = () => ({ v: 3, character: { name: 'A', person: 'tunic', colour: 'ceil' }, game: { collection: [], progress: {} }, learning: { objectives: {}, attempts: [], due: [] } });
const pass = (kind, more = {}) => ({ t: T0, kind, inductionPass: kind === 'emergence' ? null : true, emergencePass: kind === 'emergence' ? true : null, steps: 'memory', rubricOpened: false, ended: 'handover', ...more });
/** A save with every task required before clinicals done. */
function ready() {
  const s = blank(); s.game.collection = ['plexus-specimen', 'airway-sections', 'regional-patch'].map((id) => ({ id, at: T0, from: 'test' }));
  s.game.or = { cases: { p51: { attempts: [pass('standard')] }, p52: { attempts: [pass('rsi')] }, p54: { attempts: [pass('emergence')] } } };
  return s;
}
const withCases = (s, n) => { for (let i = 1; i <= n; i++) s.game.or.cases['p' + String(i).padStart(2, '0')] = { attempts: [pass('standard', { steps: 'list' })] }; return s; };

describe('tiers', () => {
  test('a new learner is a student in street clothes, with no scrubs and no crest', () => {
    const s = blank(); W.ensureWardrobe(s); assert.deepEqual(W.settle(s, T0), []);
    const u = W.unlocked(s);
    assert.equal(u.tier, 'student'); assert.deepEqual(u.scrubs, []); assert.deepEqual(u.emblems, []);
    assert.ok(u.outfits.length >= 1 && u.outfits.every((id) => W.ITEMS[id].tier === 'student'));
    assert.deepEqual(W.wearing(s), { outfit: W.DEFAULT_OUTFIT, crest: false });
    assert.equal(u.next.tier, 'clinical'); assert.equal(u.next.done, 0); assert.equal(u.next.of, W.CLINICAL_TASKS.length);
  });
  test('each required task is read from the record the game already writes', () => {
    const s = ready(); assert.ok(W.clinicalTasks(s).every((t) => t.done));
    for (const t of W.CLINICAL_TASKS) {
      const one = ready();
      if (t.collection) one.game.collection = one.game.collection.filter((c) => c.id !== t.collection);
      else delete one.game.or.cases[{ standard: 'p51', rsi: 'p52', emergence: 'p54' }[t.id]];
      const left = W.clinicalTasks(one).filter((q) => !q.done).map((q) => q.id);
      assert.deepEqual(left, [t.id], 'removing ' + t.id + ' leaves exactly that task undone'); assert.deepEqual(W.settle(one, T0), []); assert.equal(W.tier(one), 'student');
    }
  });
  test('five of six tasks is not enough; the sixth earns the first scrubs and the crest option', () => {
    const s = ready(); delete s.game.or.cases.p54; assert.deepEqual(W.settle(s, T0), []); assert.equal(W.unlocked(s).next.done, 5);
    s.game.or.cases.p54 = { attempts: [pass('emergence')] };
    assert.deepEqual(W.settle(s, T0 + 5), ['clinical']); assert.deepEqual(W.settle(s, T0 + 9), [], 'announced once');
    const u = W.unlocked(s);
    assert.equal(u.tier, 'clinical'); assert.equal(s.game.wardrobe.clinicalAt, T0 + 5);
    assert.deepEqual(u.scrubs, ['scrubs-base-ceil', 'scrubs-base-navy']); assert.deepEqual(u.emblems, [W.SCHOOL.crest]);
    assert.ok(u.outfits.includes(W.DEFAULT_OUTFIT), 'street clothes are kept');
  });
  test('a check-off passed with the step list, or with the rubric open, does not count', () => {
    for (const more of [{ steps: 'list' }, { steps: 'list shown part-way' }, { rubricOpened: true }]) {
      const s = ready(); s.game.or.cases.p52.attempts = [pass('rsi', more)];
      assert.deepEqual(W.clinicalTasks(s).filter((t) => !t.done).map((t) => t.id), ['rsi']);
    }
  });
  test('a failed check-off does not count, and a standard pass is not an RSI pass', () => {
    const s = ready(); s.game.or.cases.p52.attempts = [pass('rsi', { inductionPass: false }), pass('standard')];
    assert.equal(W.clinicalTasks(s).find((t) => t.id === 'rsi').done, false);
  });
  test('emergence passed at the end of a whole case counts as the emergence check-off', () => {
    const s = ready(); delete s.game.or.cases.p54; s.game.or.cases.p51.attempts = [pass('standard', { emergencePass: true })];
    assert.ok(W.clinicalTasks(s).every((t) => t.done));
  });
  test('a tier once reached is kept, even if the record behind it is gone', () => {
    const s = ready(); W.settle(s, T0); s.game.collection = []; s.game.or.cases = {};
    assert.deepEqual(W.settle(s, T0 + 1), []); assert.equal(W.tier(s), 'clinical'); assert.equal(W.unlocked(s).scrubs.length, 2);
  });
  test('unlocked() does not change the save', () => {
    const s = ready(), was = JSON.stringify(s); W.unlocked(s); W.wearing(s); W.canWear(s, 'scrubs-base-navy'); W.maySitNce(s); assert.equal(JSON.stringify(s), was);
  });
});

describe('the NCE', () => {
  test('a student cannot sit it; a clinical student needs the cases first', () => {
    const s = blank(); assert.deepEqual(W.maySitNce(s, T0), { ok: false, why: 'clinicals not reached' });
    const c = ready(); W.settle(c, T0); assert.equal(W.casesAtHandover(c), 0, 'check-off patients are not counted'); assert.deepEqual(W.maySitNce(c, T0), { ok: false, why: 'cases' });
    withCases(c, W.NCE.casesToSit - 1); assert.equal(W.maySitNce(c, T0).ok, false);
    withCases(c, W.NCE.casesToSit); assert.deepEqual(W.maySitNce(c, T0), { ok: true, why: null });
    c.game.or.cases.p01.attempts = [pass('standard', { ended: 'stopped early' })]; assert.equal(W.casesAtHandover(c), W.NCE.casesToSit - 1, 'a case stopped early is not a case');
  });
  test('below the pass mark: recorded, not passed, and a wait before the next sitting', () => {
    const s = withCases(ready(), 10); W.settle(s, T0);
    const r = W.recordNce(s, { correct: 74, total: 100 }, T0);
    assert.deepEqual(r, { pass: false, percent: 74, reached: [] }); assert.equal(W.tier(s), 'clinical'); assert.equal(s.game.nce.attempts.length, 1);
    assert.deepEqual(W.maySitNce(s, T0 + 19 * HOUR), { ok: false, why: 'wait' }); assert.equal(W.maySitNce(s, T0 + 21 * HOUR).ok, true);
  });
  test('74.9% is not 75%', () => { const s = ready(); W.settle(s, T0); assert.equal(W.recordNce(s, { correct: 149, total: 200 }, T0).pass, false); });
  test('a short form never passes, and nonsense is refused without a record', () => {
    const s = ready(); W.settle(s, T0);
    assert.equal(W.recordNce(s, { correct: 10, total: 10 }, T0).pass, false);
    for (const bad of [{ correct: 101, total: 100 }, { correct: -1, total: 100 }, { correct: NaN, total: 100 }, { correct: 5, total: 0 }]) assert.equal(W.recordNce(s, bad, T0).percent, null);
    assert.equal(s.game.nce.attempts.length, 1); assert.equal(W.tier(s), 'clinical');
  });
  test('passing unlocks every scrubs set, with the crest as an option on each', () => {
    const s = ready(); W.settle(s, T0);
    const r = W.recordNce(s, { correct: 75, total: 100, form: 'A' }, T0 + 1);
    assert.deepEqual(r, { pass: true, percent: 75, reached: ['graduate'] });
    const u = W.unlocked(s), all = Object.keys(W.ITEMS).filter((id) => W.ITEMS[id].kind === 'scrubs');
    assert.equal(u.tier, 'graduate'); assert.deepEqual(u.scrubs, all); assert.ok(all.length > 2); assert.equal(u.next, null);
    for (const id of all) { assert.ok(W.canWear(s, id)); assert.ok(W.canWear(s, id, { crest: true })); }
    assert.deepEqual(W.maySitNce(s, T0 + 99 * HOUR), { ok: false, why: 'passed' });
  });
  test('a recorded pass on a save that never settled clinicals gives both tiers at once', () => {
    const s = blank(); W.ensureWardrobe(s); s.game.nce.passedAt = T0;
    assert.deepEqual(W.settle(s, T0), ['clinical', 'graduate']);
  });
});

describe('wearing', () => {
  test('unearned scrubs are refused and the save is not changed', () => {
    const s = blank(); W.ensureWardrobe(s); const was = JSON.stringify(s);
    assert.equal(W.wear(s, 'scrubs-base-ceil'), false); assert.equal(W.wear(s, 'no-such-thing'), false); assert.equal(W.wear(s, W.SCHOOL.crest), false); assert.equal(JSON.stringify(s), was);
  });
  test('clinical tier: base scrubs with or without the crest; graduate sets still refused', () => {
    const s = ready(); W.settle(s, T0);
    assert.equal(W.wear(s, 'scrubs-base-navy', { crest: true }), true); assert.deepEqual(W.wearing(s), { outfit: 'scrubs-base-navy', crest: true });
    assert.equal(W.wear(s, 'scrubs-base-ceil'), true); assert.deepEqual(W.wearing(s), { outfit: 'scrubs-base-ceil', crest: false });
    assert.equal(W.wear(s, 'scrubs-base-wine'), false); assert.deepEqual(W.wearing(s), { outfit: 'scrubs-base-ceil', crest: false });
  });
  test('the crest never goes on street clothes', () => {
    const s = ready(); W.settle(s, T0); assert.equal(W.canWear(s, 'street-casual', { crest: true }), false); assert.equal(W.wear(s, 'street-casual', { crest: true }), false); assert.equal(W.wear(s, 'street-casual'), true);
  });
  test('a saved choice that is not unlocked falls back to the default without touching the save', () => {
    const s = blank(); W.ensureWardrobe(s); s.game.wardrobe.outfit = 'scrubs-base-wine'; s.game.wardrobe.crest = true;
    assert.deepEqual(W.wearing(s), { outfit: W.DEFAULT_OUTFIT, crest: false }); assert.equal(s.game.wardrobe.outfit, 'scrubs-base-wine');
  });
  test('every item has a known tier and kind; the crest id is school_crest; items without a model are listed', () => {
    assert.equal(W.SCHOOL.crest, 'school_crest'); assert.equal(W.ITEMS.school_crest.kind, 'emblem');
    for (const [id, it] of Object.entries(W.ITEMS)) { assert.ok(W.TIERS.includes(it.tier), id); assert.ok(['outfit', 'scrubs', 'emblem'].includes(it.kind), id); assert.equal(W.NEEDS_ASSET.includes(id), !it.asset, id); }
    assert.equal(W.ITEMS[W.DEFAULT_OUTFIT].tier, 'student');
  });
});

describe('migration, through the real save.js', () => {
  const put = (raw) => localStorage.setItem(S.key(), JSON.stringify(raw));
  test('signed out, nothing loads', () => { const sess = localStorage.getItem('hemodynamic_overlord_session'); localStorage.removeItem('hemodynamic_overlord_session'); assert.equal(S.load(), null); localStorage.setItem('hemodynamic_overlord_session', sess); });
  test('no save at all: a fresh one already has the fields', () => {
    localStorage.removeItem(S.key()); const s = S.load();
    assert.deepEqual(s.game.wardrobe, { v: 1, clinicalAt: null, graduateAt: null, outfit: null, crest: false }); assert.deepEqual(s.game.nce, { attempts: [], passedAt: null }); assert.equal(W.tier(s), 'student');
  });
  test('a v1 island save and a v2 save load as students, with what they earned kept', () => {
    put({ v: 1, lastSeen: T0, character: { name: 'One' }, game: { rewards: ['plexus-model'] }, learning: { objectives: {}, attempts: [{ t: 1 }], due: [] } });
    let s = S.load(); assert.equal(s.v, 3); assert.equal(W.tier(s), 'student'); assert.ok(S.has(s, 'plexus-specimen')); assert.equal(s.learning.attempts.length, 1); assert.equal(W.unlocked(s).next.done, 1);
    put({ v: 2, lastSeen: T0, character: { name: 'Two' }, game: { rewards: ['nerve-stimulator', 'block-cap'], progress: {} }, learning: { objectives: {}, attempts: [], due: [] } });
    s = S.load(); assert.equal(W.tier(s), 'student'); assert.equal(W.unlocked(s).next.done, 2);
  });
  test('a v3 save from before this change gains the fields and loses nothing', () => {
    const old = blank(); old.game.collection = [{ id: 'plexus-specimen', at: T0, from: 'x' }]; old.game.notes = { a: 'mine' }; old.look = undefined; delete old.look; put(old);
    const s = S.load();
    assert.equal(s.v, 3); assert.deepEqual(s.character, old.character); assert.deepEqual(s.game.collection, old.game.collection); assert.deepEqual(s.game.notes, { a: 'mine' });
    assert.ok(s.look && s.look.v === 1, 'the look migration still runs'); assert.ok(s.game.wardrobe && s.game.nce); assert.equal(W.tier(s), 'student');
  });
  test('a v3 save that already meets the rule is settled on load, saved, and stays settled', () => {
    put(ready()); const s = S.load(); assert.equal(W.tier(s), 'clinical'); const at = s.game.wardrobe.clinicalAt; assert.ok(at > 0);
    assert.equal(S.save(s), true); const again = S.load(); assert.equal(again.game.wardrobe.clinicalAt, at); assert.deepEqual(W.settle(again), []);
  });
  test('malformed fields are repaired, not trusted', () => {
    const bad = blank(); bad.game.wardrobe = { clinicalAt: 'yes', graduateAt: -4, outfit: 'school_crest', crest: 'true' }; bad.game.nce = { attempts: 'none', passedAt: 'soon' }; put(bad);
    const s = S.load(); assert.deepEqual(s.game.wardrobe, { v: 1, clinicalAt: null, graduateAt: null, outfit: null, crest: false }); assert.deepEqual(s.game.nce, { attempts: [], passedAt: null });
  });
  test('a save from a newer version is still read-only and is not given fields', () => {
    put({ v: 9, game: { collection: [] } }); const s = S.load(); assert.equal(s._readonly, true); assert.equal(s.game.wardrobe, undefined);
    assert.equal(W.ensureWardrobe(s), false); assert.deepEqual(W.settle(s), []); assert.equal(W.wear(s, 'street-casual'), false);
  });
  test('the page before this change can still read a save written after it', () => {
    put(ready()); const s = S.load(); S.save(s); const raw = JSON.parse(localStorage.getItem(S.key()));
    assert.equal(raw.v, 3, 'the version is not bumped, so the older page does not treat it as newer and lock it'); assert.ok(raw.game.wardrobe.clinicalAt);
  });
});
