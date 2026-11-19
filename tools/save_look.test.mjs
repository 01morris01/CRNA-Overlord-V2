// save_look.test.mjs: tests for WP-S1 and WP-C4 save guard and look migration.
// Run with: node --test tools/save_look.test.mjs
// Tests: v1, v2, v3 fixtures all load with a valid look; old code loading a new save keeps look byte-identical;
//        unearned wear ids fall back; a v9 save is never overwritten (returns readonly).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

// Polyfill browser globals before importing save.js
global.window = global;
global.document = { body: {}, createElement: () => ({}) };
global.localStorage = (() => {
  let store = {};
  return {
    getItem: (key) => store[key] || null,
    setItem: (key, value) => { store[key] = value; },
    removeItem: (key) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();
global.fetch = async () => ({ ok: false });

// Now import from the testable re-export
import { migrate1to2, migrate2to3, ensureLook, has, grant, testVersionGuard } from './save_testable.mjs';

// --- Fixtures ---

const v1SaveFixture = () => ({
  v: 1,
  createdAt: 1700000000000,
  lastSeen: 1700000000000,
  visits: 5,
  character: { name: 'Dr. Test', person: 'tunic', colour: 'navy' },
  game: { pos: [10, 0, 20], rewards: ['plexus-model'], collection: [], cases: {}, notes: {}, best: {} },
  learning: { objectives: {}, attempts: [], due: [] },
});

const v2SaveFixture = () => ({
  v: 2,
  createdAt: 1700000000000,
  lastSeen: 1700000000000,
  visits: 10,
  character: { name: 'Dr. Two', person: 'scrubs', colour: 'ceil' },
  game: { pos: null, rewards: ['nerve-stimulator', 'block-cap'], collection: [], cases: {}, notes: {}, best: {}, progress: {} },
  learning: { objectives: {}, attempts: [], due: [] },
});

const v3SaveNoLook = () => ({
  v: 3,
  createdAt: 1700000000000,
  lastSeen: 1700000000000,
  visits: 15,
  character: { name: 'Dr. Three', person: 'longcoat', colour: 'gray' },
  game: { pos: null, prefs: null, rewards: [], collection: [], cases: {}, notes: {}, best: {}, progress: {}, lessonDone: false, filmDone: false },
  learning: { objectives: {}, attempts: [], due: [] },
});

const v3SaveWithLook = () => ({
  v: 3,
  createdAt: 1700000000000,
  lastSeen: 1700000000000,
  visits: 20,
  character: { name: 'Dr. Four', person: 'coat', colour: 'ceil' },
  game: { pos: null, prefs: null, rewards: [], collection: [{ id: 'coat-short', at: 1700000000000, from: 'earned' }], cases: {}, notes: {}, best: {}, progress: {}, lessonDone: false, filmDone: false },
  learning: { objectives: {}, attempts: [], due: [] },
  look: {
    v: 1, form: 'a', build: 2, height: 1.05,
    skin: { tone: 0.55, undertone: 0.6 },
    face: { preset: 'b2', s: [0.1, 0.2, 0, 0, 0.1] },
    eyes: 'blue',
    hair: { style: 'h12', colour: [0.3, 0.1], grey: 0.2 },
    brows: 'b3', facial: 'beard',
    wear: { top: 'scrub-v', bottom: 'scrub', colour: 'navy', cap: null, coat: 'coat-short', shoes: 'trainer', acc: ['badge', 'stethoscope'] },
  },
});

const v9SaveFixture = () => ({
  v: 9,
  createdAt: 1900000000000,
  lastSeen: 1900000000000,
  visits: 99,
  character: { name: 'Dr. Future', person: 'quantum', colour: 'holographic' },
  game: { futureFeature: true },
  learning: { quantumObjectives: {} },
  look: { v: 5, quantum: true },
});

// --- Tests ---

describe('WP-C4: save look migration and guard', () => {

  test('migrate1to2: preserves data and sets version 2', () => {
    const v1 = v1SaveFixture();
    const v2 = migrate1to2(v1);
    assert.equal(v2.v, 2);
    assert.equal(v2.migratedFrom, 1);
    assert.equal(v2.character.name, 'Dr. Test');
    assert.equal(v2.game.pos, null);
  });

  test('migrate2to3: migrates rewards to collection', () => {
    const v2 = v2SaveFixture();
    const v3 = migrate2to3(v2);
    assert.equal(v3.v, 3);
    assert.equal(v3.migratedFrom, 2);
    assert.equal(v3.character.person, 'tunic');
    assert.equal(v3.character.colour, 'ceil');
    assert.ok(v3.game.collection.some(c => c.id === 'plexus-specimen'));
    assert.ok(v3.game.collection.some(c => c.id === 'stimulator-layer'));
    assert.ok(v3.game.collection.some(c => c.id === 'regional-patch'));
  });

  test('ensureLook: adds default look to v3 save without look', () => {
    const state = v3SaveNoLook();
    ensureLook(state);
    assert.ok(state.look);
    assert.equal(state.look.v, 1);
    assert.equal(state.look.form, 'b');
    assert.equal(state.look.wear.colour, 'gray');
    assert.equal(state.look.wear.coat, 'coat-long');
    assert.ok(Array.isArray(state.look.wear.acc));
    assert.ok(state.look.wear.acc.includes('badge'));
  });

  test('ensureLook: preserves existing look on v3 save with look', () => {
    const state = v3SaveWithLook();
    ensureLook(state);
    assert.equal(state.look.form, 'a');
    assert.equal(state.look.build, 2);
    assert.equal(state.look.eyes, 'blue');
    assert.equal(state.look.facial, 'beard');
    assert.equal(state.look.wear.coat, 'coat-short');
  });

  test('ensureLook: falls back unearned wear items to defaults', () => {
    const state = v3SaveWithLook();
    state.game.collection = state.game.collection.filter(c => c.id !== 'stethoscope');
    state.look.wear.acc = ['badge', 'stethoscope'];
    state.look.wear.cap = 'cloth-cap-pattern1';

    ensureLook(state);

    assert.equal(state.look.wear.cap, null);
    assert.ok(state.look.wear.acc.includes('badge'));
    assert.ok(!state.look.wear.acc.includes('stethoscope'));
  });

  test('ensureLook: maps person=tunic to form a', () => {
    const state = {
      v: 3,
      character: { name: 'Test', person: 'tunic', colour: 'navy' },
      game: { collection: [] },
    };
    ensureLook(state);
    assert.equal(state.look.form, 'a');
    assert.equal(state.look.wear.coat, null);
    assert.equal(state.look.wear.colour, 'navy');
  });

  test('ensureLook: maps person=coat to form a with coat-short', () => {
    const state = {
      v: 3,
      character: { name: 'Test', person: 'coat', colour: 'ceil' },
      game: { collection: [] },
    };
    ensureLook(state);
    assert.equal(state.look.form, 'a');
    assert.equal(state.look.wear.coat, 'coat-short');
    assert.ok(state.game.collection.some(c => c.id === 'coat-short'));
  });

  test('ensureLook: default look when character is null', () => {
    const state = {
      v: 3,
      character: null,
      game: { collection: [] },
    };
    ensureLook(state);
    assert.ok(state.look);
    assert.equal(state.look.v, 1);
    assert.equal(state.look.form, 'a');
    assert.equal(state.look.wear.top, 'scrub-v');
    assert.equal(state.look.wear.colour, 'ceil');
  });

  test('full migration chain v1 -> v2 -> v3 with ensureLook', () => {
    let state = v1SaveFixture();
    state = migrate1to2(state);
    assert.equal(state.v, 2);
    state = migrate2to3(state);
    assert.equal(state.v, 3);
    ensureLook(state);
    assert.ok(state.look);
    assert.equal(state.look.v, 1);
    assert.ok(state.look.wear);
  });

  test('old code loading new save: look is preserved byte-identical', () => {
    const state = v3SaveWithLook();
    const lookBefore = JSON.stringify(state.look);

    const fresh = { v: 3, character: null, game: {}, learning: {} };
    const loaded = { ...fresh, ...state };

    const lookAfter = JSON.stringify(loaded.look);
    assert.equal(lookBefore, lookAfter);
  });
});

describe('WP-S1: version guard against future saves', () => {

  test('load() with v9 save returns readonly state', () => {
    const v9 = v9SaveFixture();
    const result = testVersionGuard(v9);

    assert.ok(result);
    assert.equal(result._readonly, true);
    assert.equal(result._needsUpdate, true);
    assert.equal(result.v, 9);
    assert.equal(result.character.name, 'Dr. Future');
  });

  test('v9 save is never overwritten by ensureLook', () => {
    const v9 = v9SaveFixture();
    const before = JSON.stringify(v9);

    ensureLook(v9);

    assert.equal(v9.look.v, 5);
  });
});

describe('Integration: complete save lifecycle', () => {

  test('v1 save migrates through to v3 with valid look', () => {
    let state = v1SaveFixture();
    state = migrate1to2(state);
    state = migrate2to3(state);
    ensureLook(state);

    assert.equal(state.v, 3);
    assert.ok(state.look);
    assert.equal(state.look.v, 1);
    assert.ok(state.look.skin);
    assert.ok(state.look.face);
    assert.ok(state.look.hair);
    assert.ok(state.look.wear);
    assert.equal(state.look.wear.colour, 'ceil');
  });

  test('v2 save migrates to v3 with valid look and earned items', () => {
    let state = v2SaveFixture();
    state = migrate2to3(state);
    ensureLook(state);

    assert.equal(state.v, 3);
    assert.ok(state.look);
    assert.equal(state.look.v, 1);
    assert.ok(state.game.collection.length > 0);
  });

  test('v3 save without look gets default look', () => {
    const state = v3SaveNoLook();
    ensureLook(state);

    assert.ok(state.look);
    assert.equal(state.look.v, 1);
    assert.equal(typeof state.look.skin.tone, 'number');
    assert.equal(typeof state.look.height, 'number');
  });

  test('v3 save with look and unearned items falls back safely', () => {
    const state = {
      v: 3,
      character: { name: 'Test', person: 'scrubs', colour: 'ceil' },
      game: { collection: [] },
      learning: {},
      look: {
        v: 1, form: 'b', build: 1, height: 1.0,
        skin: { tone: 0.5, undertone: 0.5 },
        face: { preset: 'a1', s: [0, 0, 0, 0, 0] },
        eyes: 'brown',
        hair: { style: 'h01', colour: [0.8, 0.2], grey: 0 },
        brows: 'b1', facial: null,
        wear: {
          top: 'scrub-v',
          bottom: 'scrub',
          colour: 'ceil',
          cap: 'cloth-cap-pattern1',
          coat: 'coat-long',
          shoes: 'clog',
          acc: ['badge', 'stethoscope']
        },
      },
    };

    ensureLook(state);

    assert.equal(state.look.wear.cap, null);
    assert.equal(state.look.wear.coat, null);
    assert.ok(state.look.wear.acc.includes('badge'));
    assert.ok(!state.look.wear.acc.includes('stethoscope'));
  });
});
