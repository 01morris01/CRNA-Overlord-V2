// save_testable.mjs: test-only exports of pure functions from save.js without browser dependencies.
// This file re-exports the migration and ensureLook logic inline so tests can run in Node.

const VERSION = 3;

export function migrate1to2(raw) {
  const g = raw.game || {};
  return { ...raw, v: 2, migratedFrom: 1, game: { ...g, pos: null } };
}

export function migrate2to3(raw) {
  const g = raw.game || {}, had = g.rewards || [], at = raw.lastSeen || Date.now(), col = [];
  if (had.includes('plexus-model') || had.includes('nerve-stimulator')) col.push({ id: 'plexus-specimen', at, from: 'earned before the institute' });
  if (had.includes('nerve-stimulator')) col.push({ id: 'stimulator-layer', at, from: 'earned before the institute' });
  if (had.includes('block-cap')) col.push({ id: 'regional-patch', at, from: 'earned before the institute' });
  return {
    ...raw, v: 3, migratedFrom: raw.migratedFrom || 2,
    character: raw.character ? { name: raw.character.name, person: 'tunic', colour: 'ceil' } : null,
    game: { pos: null, prefs: null, rewards: had, collection: col, cases: {}, notes: {}, best: {}, progress: g.progress || {}, lessonDone: !!g.lessonDone, filmDone: false }
  };
}

export const has = (state, id) => state.game.collection.some((c) => c.id === id);
export function grant(state, id, from) {
  if (has(state, id)) return false;
  state.game.collection.push({ id, at: Date.now(), from });
  return true;
}

const DEFAULT_LOOK = {
  v: 1, form: 'a', build: 1, height: 1.0,
  skin: { tone: 0.42, undertone: 0.5 },
  face: { preset: 'a3', s: [0, 0, 0, 0, 0] },
  eyes: 'brown',
  hair: { style: 'h07', colour: [0.8, 0.2], grey: 0 },
  brows: 'b2', facial: null,
  wear: { top: 'scrub-v', bottom: 'scrub', colour: 'ceil', cap: null, coat: null, shoes: 'clog', acc: ['badge'] },
};

const FREE_WEAR = { top: 'scrub-v', bottom: 'scrub', colour: 'ceil', cap: null, coat: null, shoes: 'clog', acc: ['badge'] };

function _personToLook(person, colour) {
  const form = (person === 'scrubs' || person === 'longcoat') ? 'b' : 'a';
  const coat = (person === 'coat') ? 'coat-short' : (person === 'longcoat') ? 'coat-long' : null;
  const top = (person === 'scrubs' || person === 'longcoat') ? 'scrub-v' : 'scrub-v';
  return { form, coat, top, colour: colour || 'ceil' };
}

export function ensureLook(state) {
  if (state.look && typeof state.look === 'object' && state.look.v) {
    const w = state.look.wear || {};
    const freeWear = { ...FREE_WEAR };
    if (w.cap && !has(state, w.cap)) w.cap = freeWear.cap;
    if (w.coat && !has(state, w.coat)) w.coat = freeWear.coat;
    if (Array.isArray(w.acc)) {
      w.acc = w.acc.filter((id) => id === 'badge' || has(state, id));
      if (!w.acc.includes('badge')) w.acc.unshift('badge');
    } else {
      w.acc = freeWear.acc;
    }
    state.look.wear = { ...freeWear, ...w };
    return;
  }

  const ch = state.character;
  if (ch && ch.person) {
    const { form, coat, top, colour } = _personToLook(ch.person, ch.colour);
    if (coat && !has(state, coat)) grant(state, coat, 'migrated from character.person');
    state.look = {
      ...DEFAULT_LOOK,
      form,
      skin: { ...DEFAULT_LOOK.skin },
      face: { ...DEFAULT_LOOK.face, s: [...DEFAULT_LOOK.face.s] },
      hair: { ...DEFAULT_LOOK.hair, colour: [...DEFAULT_LOOK.hair.colour] },
      wear: { ...FREE_WEAR, top, colour, coat, acc: [...FREE_WEAR.acc] },
    };
  } else {
    state.look = {
      ...DEFAULT_LOOK,
      skin: { ...DEFAULT_LOOK.skin },
      face: { ...DEFAULT_LOOK.face, s: [...DEFAULT_LOOK.face.s] },
      hair: { ...DEFAULT_LOOK.hair, colour: [...DEFAULT_LOOK.hair.colour] },
      wear: { ...FREE_WEAR, acc: [...FREE_WEAR.acc] },
    };
  }
}

// Test helper: simulate what load() does for version guard
export function testVersionGuard(raw) {
  if (raw && raw.v > VERSION) {
    return { ...raw, _readonly: true, _needsUpdate: true };
  }
  return null;
}
