// save.js: the world's saved state for the signed-in user. It lives beside the app's existing save, under the same
// per-user key with a "::world" suffix, so nothing the classic app stores is read, changed or put at risk.
// Two ledgers, kept apart on purpose:
//   game      what is yours: character, position, preferences, the collection, the case archive, your notes
//   learning  what you showed you know: every answer with its objective, correctness, confidence, help used and time,
//             and what is due again
// Accounts come from core/auth.js. With a sync server behind the page the save is pulled down at sign-in
// and pushed back as you work, so it follows you to another device; without one it stays in this browser.
import { getSession, getUserSaveKey, noteSaved } from '../../core/auth.js';
import { substance, adoptInto } from '../../core/merge.js';
import { setMerger } from '../../core/sync.js';
import { ensureWardrobe } from './wardrobe.js';
import { ensureProgram, settleProgram, mergeProgress } from './program.js';

// Two copies of a save are merged by core/merge.js (on the server and here). This pass runs on this page after such a merge and
// applies the program's own rules to what only moves forward: a stage reached, an exam sat, a sitting in progress (program.js mergeProgress).
setMerger('world', mergeProgress);

const VERSION = 3;   // 3: the institute. The island's plot and blocks are retired; what was earned there is kept.
const fresh = () => ({
  v: VERSION, createdAt: Date.now(), lastSeen: null, visits: 0,
  character: null,                                   // { name, person, colour }  (saved key: kept as written so existing saves load)
  game: { pos: null, prefs: null, rewards: [], collection: [], cases: {}, notes: {}, best: {}, progress: {}, lessonDone: false, filmDone: false },
  learning: { objectives: {}, attempts: [], due: [] },
  settings: { shareStanding: false },
});
export const key = () => getUserSaveKey() + '::world';
/** What was last handed to the sync layer, leaving aside where you are standing (core/merge.js substance). */
let sentSubstance = null;
/** A stored save brought to the shape this version works on, or null when it is not one this version can read. */
function shape(raw) { if (raw && raw.v === 1) raw = migrate1to2(raw); if (raw && raw.v === 2) raw = migrate2to3(raw);
  if (raw && raw.v === VERSION) { const state = { ...fresh(), ...raw, game: { ...fresh().game, ...raw.game }, learning: { ...fresh().learning, ...raw.learning }, settings: { ...fresh().settings, ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) } }; ensureLook(state); ensureWardrobe(state); settleProgram(state); return state; }
  return null; }
export function load() {
  if (!getSession()) return null;
  try { const raw = JSON.parse(localStorage.getItem(key())); sentSubstance = raw ? substance('world', raw) : null; const state = shape(raw); if (state) return state;
    if (raw && raw.v > VERSION) return { ...raw, _readonly: true, _needsUpdate: true }; } catch (e) { /* fall through to a fresh save */ }
  const state = fresh(); ensureProgram(state); return state;
}
/** Another device's work has been merged into the save (core/sync.js). Make the copy the building is working on hold exactly
 *  that, in place: the rooms keep references into it (the bay list, the collection), and a new object would leave them
 *  writing the old one back. Returns false when the merged copy is not one this version can read. */
export function adopt(state, data) { const next = shape(data && typeof data === 'object' ? JSON.parse(JSON.stringify(data)) : null); if (!state || state._readonly || !next) return false;
  adoptInto(state, next); sentSubstance = substance('world', state); return true; }      // as the page now holds it: the same fields in another order must not read as a change
export function migrate1to2(raw) { const g = raw.game || {}; return { ...raw, v: 2, migratedFrom: 1, game: { ...g, pos: null } }; }
/** Version 2 saves were made on the block island. Learning records are kept untouched. What was earned becomes its
 *  counterpart in the collection; the plot, its blocks and the block character have no counterpart and are dropped. */
export function migrate2to3(raw) {
  const g = raw.game || {}, had = g.rewards || [], at = raw.lastSeen || Date.now(), col = [];
  if (had.includes('plexus-model') || had.includes('nerve-stimulator')) col.push({ id: 'plexus-specimen', at, from: 'earned before the institute' });
  if (had.includes('nerve-stimulator')) col.push({ id: 'stimulator-layer', at, from: 'earned before the institute' });
  if (had.includes('block-cap')) col.push({ id: 'regional-patch', at, from: 'earned before the institute' });
  return { ...raw, v: 3, migratedFrom: raw.migratedFrom || 2, character: raw.character ? { name: raw.character.name, person: 'tunic', colour: 'ceil' } : null,
    game: { pos: null, prefs: null, rewards: had, collection: col, cases: {}, notes: {}, best: {}, progress: g.progress || {}, lessonDone: !!g.lessonDone, filmDone: false } };
}
/** Signed out, there is no key to write to: getUserSaveKey() falls back to the legacy key, which is shared
 *  by everyone who has ever used this browser. A save that lands there is one person's work under a name
 *  the next person also gets. load() has always refused without a session; so does this now. */
export function save(state) { if (!getSession()) return false;
  settleProgram(state);      // every save writes down any stage the record now supports, so no screen has to remember to
  // Written here every time. Sent to the server only when something other than where you are standing changed: a tab left
  // open used to mark its old copy as the newest each time it saved its position, and then replace another device's work.
  state.lastSeen = Date.now(); try { localStorage.setItem(key(), JSON.stringify(state)); const now = substance('world', state); if (now !== sentSubstance) { sentSubstance = now; noteSaved('world'); } return true; } catch (e) { return false; } }

const DAY = 86400000;
/** Record one answer.
 *  evidence    'identified' | 'related' | 'applied' | 'recognised' | 'recalled (self-rated)'
 *  confidence  1..3 where it was asked
 *  assist      null when the answer was unaided; otherwise what helped: 'hint', 'retry' (a second try after feedback), 'labels'
 *  ms          time from the question appearing to the answer
 *  where       the route that asked: 'gallery', 'studio', 'direct', 'review'
 * Assisted answers are kept, and never counted as independent retrieval or scheduled as known. */
export function recordAttempt(state, { objective, outline = null, item, evidence, correct, confidence = null, picked = null, assist = null, ms = null, where = null, view = null }) {
  const now = Date.now(), L = state.learning;
  L.attempts.push({ t: now, objective, outline, item, evidence, correct, confidence, picked, assist, ms, where, view }); if (L.attempts.length > 800) L.attempts.splice(0, L.attempts.length - 800);
  const o = L.objectives[objective] ||= { seen: 0, correct: 0, byEvidence: {}, last: null }; if (outline) o.outline = outline;
  if (assist) { o.assisted = (o.assisted || 0) + 1; o.last = now; return; }                       // help was used: it does not move what is known or when it is due
  o.seen++; if (correct) o.correct++; o.last = now;
  const e = o.byEvidence[evidence] ||= { seen: 0, correct: 0 }; e.seen++; if (correct) e.correct++;
  const prior = L.due.find((d) => d.item === item); if (prior && prior.at <= now && now - (prior.set || 0) > 20 * 3600000) { o.delayed = (o.delayed || 0) + 1; if (correct) o.delayedCorrect = (o.delayedCorrect || 0) + 1; }   // it came back after a day or more
  // missed, or right but a guess: it comes back soon. Right and sure: it comes back later.
  L.due = L.due.filter((d) => d.item !== item);
  const step = !correct ? 1 : confidence === 1 ? 2 : 6;
  L.due.push({ item, objective, at: now + step * DAY, set: now, reason: !correct ? 'missed' : confidence === 1 ? 'guessed' : 'spaced' });
}
export const dueNow = (state, now = Date.now()) => state.learning.due.filter((d) => d.at <= now);
/** Four different things, never merged into one number: coverage, assisted work, independent retrieval, delayed retention. */
export function summary(state) {
  const A = state.learning.attempts, own = A.filter((a) => !a.assist), pct = (xs) => xs.length ? Math.round(100 * xs.filter((a) => a.correct).length / xs.length) : null, ev = (k) => own.filter((a) => a.evidence === k);
  const byOutline = {}; for (const a of own) if (a.outline) { const o = byOutline[a.outline] ||= { seen: 0, correct: 0 }; o.seen++; if (a.correct) o.correct++; }
  const O = Object.values(state.learning.objectives), delayed = O.reduce((s, o) => s + (o.delayed || 0), 0), delayedOk = O.reduce((s, o) => s + (o.delayedCorrect || 0), 0);
  return { identified: pct(ev('identified')), related: pct(ev('related')), applied: pct(ev('applied')), recognised: pct(ev('recognised')), attempts: own.length, assisted: A.length - own.length, covered: O.length,
    delayed, delayedPct: delayed ? Math.round(100 * delayedOk / delayed) : null, due: dueNow(state).length, missedWaiting: state.learning.due.filter((d) => d.reason !== 'spaced').length, byOutline };
}
export const has = (state, id) => state.game.collection.some((c) => c.id === id);
export function grant(state, id, from) { if (has(state, id)) return false; state.game.collection.push({ id, at: Date.now(), from }); return true; }

// --- look defaults and migration ------------------------------------------------

const DEFAULT_LOOK = {
  v: 1, form: 'a', build: 1, height: 1.0,
  skin: { tone: 0.42, undertone: 0.5 },
  face: { preset: 'a3', s: [0, 0, 0, 0, 0] },
  eyes: 'brown',
  hair: { style: 'h07', colour: [0.8, 0.2], grey: 0 },
  brows: 'b2', facial: null,
  wear: { top: 'scrub-v', bottom: 'scrub', colour: 'ceil', cap: null, coat: null, shoes: 'clog', acc: ['badge'] },
};

// Free-tier wear items that any character has without earning.
const FREE_WEAR = { top: 'scrub-v', bottom: 'scrub', colour: 'ceil', cap: null, coat: null, shoes: 'clog', acc: ['badge'] };

// Map old character.person values to form and coat.
function _personToLook(person, colour) {
  const form = (person === 'scrubs' || person === 'longcoat') ? 'b' : 'a';
  const coat = (person === 'coat') ? 'coat-short' : (person === 'longcoat') ? 'coat-long' : null;
  const top = (person === 'scrubs' || person === 'longcoat') ? 'scrub-v' : 'scrub-v';
  return { form, coat, top, colour: colour || 'ceil' };
}

/** Attach a valid `look` to `state` if it is missing or incomplete.
 *  Called from `load()` after every successful migration. Mutates `state` in place.
 *  Old code that does not know about `look` will read back the state it wrote
 *  (spread keeps unknown keys), so this is purely additive. */
export function ensureLook(state) {
  if (state.look && typeof state.look === 'object' && state.look.v) {
    // look exists: validate wear ids, fall back any unearned ones to free defaults.
    const w = state.look.wear || {};
    const freeWear = { ...FREE_WEAR };
    // Earned-only items: cap and coat.  acc items other than 'badge' are also earned.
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

  // Build look from character.person / colour if present, otherwise full default.
  const ch = state.character;
  if (ch && ch.person) {
    const { form, coat, top, colour } = _personToLook(ch.person, ch.colour);
    // Grant the coat for free because the learner had it already.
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

/** Another device's copy of this account's save arrived while this page was open (core/sync.js). Take in the parts that
 *  only move forward (a stage reached, an exam sat, something earned) so this page's next save does not undo them.
 *  Returns true when the state in memory changed. */
export function absorb(state) {
  if (!getSession() || !state || state._readonly) return false;
  try { const stored = JSON.parse(localStorage.getItem(key())); return !!stored && mergeProgress(state, stored); } catch (e) { return false; }
}
