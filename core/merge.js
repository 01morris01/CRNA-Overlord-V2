/**
 * merge.js: put two copies of a save together without losing what either one recorded.
 *
 * Why this exists. A save used to be settled whole: whichever copy was written last replaced the other. A tab left open on
 * one device then erased a case recorded on a second device the next time it saved anything at all (docs/pilot/JOURNEY.md,
 * defect D1). A save is not one thing. It holds RECORDS (each case attempt, each answer, each item earned, each decision) and
 * SETTINGS (where you stand, which patient is in which bay, preferences). Records are only ever added, so two copies can
 * always be put together by keeping every record from both. Settings are settled field by field: a side that did not touch a
 * field never overrides a side that did.
 *
 * mergeSave(slot, base, mine, theirs) -> merged
 *   base    the copy both sides started from, or null when it is not known
 *   mine    the copy being written now (the device that is saving)
 *   theirs  the copy already stored (what another device wrote in the meantime)
 *
 * Properties the tests hold this to (tools/merge.test.mjs):
 *   - no record in either copy is missing from the result (case attempts, learning attempts, collection, decisions, rewards,
 *     progress flags), whatever the order of the two copies and whether or not the base is known
 *   - merging is idempotent: merging the result with either input again changes nothing, so a save that is sent twice
 *     (a lost reply, a page closed mid-request) cannot double anything
 *   - record lists come out the same whichever side is "mine"
 *   - a setting changed on one side only keeps that change; changed on both, the copy being written now wins;
 *     with no base, the stored copy's settings win (an empty save from a new device cannot blank a character)
 *
 * Pure: no storage, no network, no clock. The server (server/store.mjs) and the pages (core/sync.js) both import it.
 * Nothing here is capped: the apps trim their own lists when they write, the merge never drops an entry.
 */

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);

/** Structural equality that does not care about key order. */
export function same(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a)) { if (!Array.isArray(b) || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false; return true; }
  if (isObj(a)) { if (!isObj(b)) return false; const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined); if (ka.length !== kb.length) return false; for (const k of ka) if (!has(b, k) || !same(a[k], b[k])) return false; return true; }
  return false;
}
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** A stable identity for one record in a list. Records carry an id or a time; anything else is identified by its content. */
export function recordKey(o) {
  if (!isObj(o)) return 'v:' + JSON.stringify(o);
  if (o.id != null && o.t == null) return 'id:' + o.id;
  if (o.t != null) return 't:' + o.t + '|' + (o.id ?? '') + '|' + (o.kind ?? '') + '|' + (o.item ?? '') + '|' + (o.objective ?? '') + '|' + (o.evidence ?? '');
  return 'j:' + JSON.stringify(o, Object.keys(o).sort());
}
const timeOf = (o) => (isObj(o) ? (Number(o.t ?? o.at ?? o.set ?? 0) || 0) : 0);

/** Every record from both lists, once each, oldest first. When both sides hold the same record, pick() chooses which copy. */
function unionRecords(mine, theirs, { key = recordKey, pick = (a, b) => b, sort = true } = {}) {
  const out = new Map();
  for (const r of Array.isArray(theirs) ? theirs : []) out.set(key(r), r);
  for (const r of Array.isArray(mine) ? mine : []) { const k = key(r); out.set(k, out.has(k) ? pick(r, out.get(k)) : r); }
  const list = [...out.values()].map(clone);
  if (sort) list.sort((a, b) => timeOf(a) - timeOf(b) || (recordKey(a) < recordKey(b) ? -1 : recordKey(a) > recordKey(b) ? 1 : 0));
  return list;
}
/** An interview: an ordered list of turns with no times on them, where the same words can rightly occur twice. One copy that
 *  continues the other is the longer one. Two that parted keep the stored one and add what only the other went on to say. */
function turns(mine, theirs) {
  let p = 0; while (p < mine.length && p < theirs.length && same(mine[p], theirs[p])) p++;
  if (p === mine.length) return clone(theirs); if (p === theirs.length) return clone(mine);
  const tail = mine.slice(p);
  for (let i = p; i + tail.length <= theirs.length; i++) if (tail.every((q, j) => same(q, theirs[i + j]))) return clone(theirs);      // already added by an earlier merge
  return clone([...theirs, ...tail]);
}
const asList = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

/** A set of plain values. Never-drop sets keep everything; ordinary sets honor a removal made on one side since the base. */
function mergeSet(base, mine, theirs, neverDrop) {
  const m = asList(mine), t = asList(theirs), out = [];
  const gone = new Set();
  if (!neverDrop && Array.isArray(base)) for (const v of base) if (!m.includes(v) || !t.includes(v)) gone.add(v);
  for (const v of [...t, ...m]) if (!out.includes(v) && !gone.has(v)) out.push(v);
  return out;
}

/** One field that is a single value. */
function scalar(base, mine, theirs, known, rule) {
  if (same(mine, theirs)) return clone(mine);
  if (rule === 'max') return Math.max(Number(mine) || 0, Number(theirs) || 0);
  if (rule === 'min') { const a = Number(mine), b = Number(theirs); return Number.isFinite(a) && Number.isFinite(b) ? Math.min(a, b) : Number.isFinite(a) ? a : theirs; }
  if (rule === 'or') return !!(mine || theirs);
  if (rule === 'newest') return clone(timeOf(mine) >= timeOf(theirs) ? (mine ?? theirs) : (theirs ?? mine));
  if (!known) return clone(theirs === null || theirs === undefined ? mine : theirs);      // no base: what is stored stays, unless it is empty
  if (same(mine, base)) return clone(theirs);
  if (same(theirs, base)) return clone(mine);
  return clone(mine);                                                                     // both changed: the copy being written now
}

// ---------------------------------------------------------------- the rules, by where a field sits in the save
// A rule is found by the field's path, with * for any one key. First match wins.
const WORLD_RULES = [
  ['lastSeen', 'max'], ['visits', 'max'], ['createdAt', 'min'],
  ['learning.attempts', 'records'],
  ['learning.due', 'due'],
  ['learning.objectives', 'skip'],                 // rebuilt after the attempts are merged: see objectives()
  ['game.collection', 'collection'],
  ['game.rewards', 'set!'],
  ['game.lessonDone', 'or'], ['game.filmDone', 'or'],
  ['game.progress', 'keep'], ['game.progress.*', 'flag'],
  ['game.best', 'keep'], ['game.best.*', 'newest'],
  ['game.cases', 'keep'], ['game.cases.*', 'keep'], ['game.cases.*.attempts', 'records'],
  ['game.or.cases', 'keep'], ['game.or.cases.*', 'keep'], ['game.or.cases.*.attempts', 'records'],
  ['game.or.decisions', 'keep'], ['game.or.decisions.*', 'records*'],
  ['game.or.bays', 'value'], ['game.pos', 'value'], ['game.or.inOR', 'value'],
  // the school program (world/js/program.js): what only moves forward. The earliest date something was reached stands.
  ['game.nce.attempts', 'sittings'], ['game.nce.passedAt', 'earliest'], ['game.wardrobe.clinicalAt', 'earliest'], ['game.wardrobe.graduateAt', 'earliest'],
  ['game.program.milestones', 'keep'], ['game.program.milestones.*', 'earliest-at'], ['game.program.unlocks', 'unlocks'], ['game.program.sitting', 'value'],
  ['look', 'value'], ['character', 'value'],
];
const APP_RULES = [
  ['totalPts', 'max'], ['bankedPts', 'max'], ['highScore', 'max'], ['gamesPlayed', 'max'],
  ['completed', 'keep'], ['bestScores', 'keep'], ['bestScores.*', 'max?'], ['dailyMissions', 'keep'], ['nodeCompletion', 'keep'], ['recallStats', 'keep'], ['topicStats', 'keep'],
  ['badges', 'set!'],
];
/** Pre-op work (core/preop.js): one entry per patient per kind, each stamped with the time it was last written. */
const PREOP_RULES = [
  ['updatedAt', 'max'],
  ['plans', 'keep'], ['plans.*', 'plan'],
  ['interviews', 'keep'], ['interviews.*', 'turns'],
  ['session', 'newest-session'],
];
const RULES = { world: WORLD_RULES, app: APP_RULES, preop: PREOP_RULES };

function ruleFor(rules, path) {
  for (const [pat, rule] of rules) {
    const a = pat.split('.'); if (a.length !== path.length) continue;
    if (a.every((seg, i) => seg === '*' || seg === path[i])) return rule;
  }
  return null;
}

const when = (v) => (typeof v === 'number' ? v : typeof v === 'string' ? (Date.parse(v) || Number(v) || 0) : 0);      // care plans stamp ISO text, sessions stamp milliseconds
const planTime = (r) => (isObj(r) ? Math.max(when(r.submittedAt), when(r.savedAt), when(r.updatedAt)) : 0);

function m3(rules, path, base, mine, theirs, known) {
  const rule = ruleFor(rules, path);
  if (rule === 'skip') return undefined;
  if (mine === undefined && theirs === undefined) return undefined;
  if (rule === 'records' || rule === 'records*') return unionRecords(asList(mine), asList(theirs));
  if (rule === 'collection') return unionRecords(mine, theirs, { key: (c) => 'id:' + (isObj(c) ? c.id : c), pick: (a, b) => ((Number(a.at) || Infinity) < (Number(b.at) || Infinity) ? a : b) });
  if (rule === 'due') return unionRecords(mine, theirs, { key: (d) => 'item:' + (isObj(d) ? d.item : d), pick: (a, b) => ((Number(a.set) || 0) > (Number(b.set) || 0) ? a : b) });
  if (rule === 'turns') return turns(asList(mine), asList(theirs));
  if (rule === 'set!') return mergeSet(base, mine, theirs, true);
  // Exam sittings. The server scores them and keeps its own record (server/exam.mjs); the save holds a copy for display. One
  // sitting is one entry, whatever time each device wrote on its copy, and the copy already stored is the one kept: a
  // device's copy never replaces it and never appears beside it.
  if (rule === 'sittings') return unionRecords(asList(mine), asList(theirs), { key: (a) => (isObj(a) && a.id ? 'sitting:' + a.id : recordKey(a)), pick: (a, b) => b });
  if (rule === 'earliest') { const a = Number(mine) > 0 ? Number(mine) : null, b = Number(theirs) > 0 ? Number(theirs) : null; return a && b ? Math.min(a, b) : a || b || clone(mine ?? theirs ?? null); }
  if (rule === 'earliest-at') { const a = isObj(mine) && Number(mine.at) > 0 ? mine : null, b = isObj(theirs) && Number(theirs.at) > 0 ? theirs : null; return clone(a && b ? (a.at <= b.at ? a : b) : a || b || mine || theirs); }
  if (rule === 'unlocks') return unionRecords(asList(mine), asList(theirs), { key: (u) => 'id:' + (isObj(u) ? u.id : u), pick: (a, b) => { const first = (Number(a.at) || Infinity) <= (Number(b.at) || Infinity) ? a : b, seen = [a.seenAt, b.seenAt].map(Number).filter((v) => v > 0); return { ...first, ...(seen.length ? { seenAt: Math.min(...seen) } : {}) }; } });
  if (rule === 'plan') {      // one patient's care plan: a submitted plan is never replaced by an unsubmitted one; otherwise the later write
    if (!isObj(mine)) return clone(theirs); if (!isObj(theirs)) return clone(mine);
    if (!!mine.submittedAt !== !!theirs.submittedAt) return clone(mine.submittedAt ? mine : theirs);
    return clone(planTime(mine) >= planTime(theirs) ? mine : theirs);
  }
  if (rule === 'newest-session') { if (!isObj(mine)) return clone(theirs); if (!isObj(theirs)) return clone(mine); return clone(when(mine.updatedAt) >= when(theirs.updatedAt) ? mine : theirs); }
  if (rule === 'flag') {      // a milestone: once true it stays true; a count only goes up
    if (typeof mine === 'number' || typeof theirs === 'number') return Math.max(Number(mine) || 0, Number(theirs) || 0);
    if (typeof mine === 'boolean' || typeof theirs === 'boolean') return !!(mine || theirs);
    if (isObj(mine) || isObj(theirs)) return objects(rules, path, base, mine, theirs, known, true);
    return scalar(base, mine, theirs, known, null) ?? clone(mine ?? theirs);
  }
  if (rule === 'max?') return typeof mine === 'number' && typeof theirs === 'number' ? Math.max(mine, theirs) : isObj(mine) && isObj(theirs) ? objects(rules, path, base, mine, theirs, known, true) : scalar(base, mine, theirs, known, null);
  if (rule === 'max' || rule === 'min' || rule === 'or' || rule === 'newest') return mine === undefined ? clone(theirs) : theirs === undefined ? clone(mine) : scalar(base, mine, theirs, known, rule);
  if (rule === 'value') return scalar(base, mine, theirs, known, null);
  if (isObj(mine) && isObj(theirs)) return objects(rules, path, base, mine, theirs, known, rule === 'keep');
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    if (same(mine, theirs)) return clone(mine);
    const recs = [...mine, ...theirs].some(isObj);
    if (recs) return unionRecords(mine, theirs);                                   // a list of records nobody named: still never dropped
    if (rules === APP_RULES) return mergeSet(known ? base : null, mine, theirs, false);      // the classic app's lists are sets of ids
    return scalar(base, mine, theirs, known, null);                                // a fixed-shape list (a color, a face) is one value
  }
  return scalar(base, mine, theirs, known, null);
}

function objects(rules, path, base, mine, theirs, known, keep) {
  const out = {}, b = isObj(base) ? base : {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const inM = has(mine, k), inT = has(theirs, k), inB = known && has(b, k);
    let v;
    if (inM && inT) v = m3(rules, [...path, k], inB ? b[k] : undefined, mine[k], theirs[k], inB);
    else if (keep || !inB) v = m3(rules, [...path, k], undefined, inM ? mine[k] : undefined, inT ? theirs[k] : undefined, false);      // new on one side, or a place records are never removed from
    else {      // it was in the base and one side no longer has it: a removal stands only if the other side left it alone
      const kept = inM ? mine[k] : theirs[k];
      v = same(kept, b[k]) ? undefined : clone(kept);
    }
    if (v !== undefined) out[k] = v;
  }
  return out;
}

// ---------------------------------------------------------------- the learning counters
// learning.objectives holds running counts (seen, correct, by kind of evidence) that the world adds to with every answer. Adding
// two copies' counts would double everything they share, and would double again if a save were sent twice. So the counts are
// settled from the answers themselves: each side's count, plus the answers only the OTHER side holds. The larger of the two
// ways of counting is kept, so a count never goes down and never counts one answer twice.
function bump(o, a) {
  o.last = Math.max(Number(o.last) || 0, Number(a.t) || 0) || o.last || null;
  if (a.outline) o.outline = a.outline;
  if (a.assist) { o.assisted = (o.assisted || 0) + 1; return; }
  o.seen = (o.seen || 0) + 1; if (a.correct) o.correct = (o.correct || 0) + 1;
  const e = (o.byEvidence ||= {})[a.evidence] ||= { seen: 0, correct: 0 }; e.seen++; if (a.correct) e.correct++;
}
const TRIM = 800;      // world/js/save.js recordAttempt keeps this many
const blankObjective = () => ({ seen: 0, correct: 0, byEvidence: {}, last: null });
function countsMax(a, b) {
  const out = { ...clone(b), ...clone(a) };
  for (const k of ['seen', 'correct', 'assisted', 'delayed', 'delayedCorrect']) if (a[k] != null || b[k] != null) out[k] = Math.max(Number(a[k]) || 0, Number(b[k]) || 0);
  out.last = Math.max(Number(a.last) || 0, Number(b.last) || 0) || null;
  out.byEvidence = {};
  for (const k of new Set([...Object.keys(a.byEvidence || {}), ...Object.keys(b.byEvidence || {})])) { const x = (a.byEvidence || {})[k] || {}, y = (b.byEvidence || {})[k] || {}; out.byEvidence[k] = { seen: Math.max(x.seen || 0, y.seen || 0), correct: Math.max(x.correct || 0, y.correct || 0) }; }
  if ((Number(b.last) || 0) > (Number(a.last) || 0) && b.outline) out.outline = b.outline;
  return out;
}
function objectives(mine, theirs) {
  const mo = (mine.learning && mine.learning.objectives) || {}, to = (theirs.learning && theirs.learning.objectives) || {};
  const ma = (mine.learning && mine.learning.attempts) || [], ta = (theirs.learning && theirs.learning.attempts) || [];
  const mk = new Set(ma.map(recordKey)), tk = new Set(ta.map(recordKey)), out = {};
  // The world trims its own answer list to the newest TRIM. An answer older than everything a full list holds was trimmed
  // from it, not unknown to it, and its count is already in that side's numbers.
  const floor = (list) => (list.length >= TRIM ? Math.min(...list.map((a) => Number(a.t) || 0)) : -Infinity), mFloor = floor(ma), tFloor = floor(ta);
  for (const id of new Set([...Object.keys(to), ...Object.keys(mo), ...ma.map((a) => a.objective), ...ta.map((a) => a.objective)])) {
    if (id == null) continue;
    const fromMine = clone(mo[id] || blankObjective()), fromTheirs = clone(to[id] || blankObjective());
    for (const a of ta) if (a.objective === id && !mk.has(recordKey(a)) && (Number(a.t) || 0) >= mFloor) bump(fromMine, a);          // mine, plus what only they hold
    for (const a of ma) if (a.objective === id && !tk.has(recordKey(a)) && (Number(a.t) || 0) >= tFloor) bump(fromTheirs, a);        // theirs, plus what only I hold
    out[id] = countsMax(fromMine, fromTheirs);
  }
  return out;
}

// ---------------------------------------------------------------- the one entry point
export function mergeSave(slot, base, mine, theirs) {
  if (!isObj(mine)) return clone(theirs);
  if (!isObj(theirs)) return clone(mine);
  const rules = RULES[slot] || [], known = isObj(base);
  if (slot === 'world' && mine.v !== theirs.v) return clone((Number(mine.v) || 0) > (Number(theirs.v) || 0) ? mine : theirs);      // two save formats are never mixed: the newer format stands, and the other copy is kept by the caller
  const out = objects(rules, [], known ? base : {}, mine, theirs, known, false);
  if (slot === 'world' && (isObj(mine.learning) || isObj(theirs.learning))) { out.learning ||= {}; out.learning.objectives = objectives(mine, theirs); }
  return out;
}

/** What `after` holds that `before` does not, in the words a student would use. Used to say what arrived from another device. */
export function arrivals(slot, before, after) {
  const n = { cases: 0, answers: 0, items: 0, decisions: 0, plans: 0 };
  if (!isObj(after)) return n; const b = isObj(before) ? before : {};
  if (slot === 'world') {
    const keys = (s, f) => new Set(f(s).map(recordKey)), miss = (f) => { const had = keys(b, f); return f(after).filter((r) => !had.has(recordKey(r))).length; };
    const orAtt = (s) => Object.entries((s.game && s.game.or && s.game.or.cases) || {}).flatMap(([id, c]) => ((c && c.attempts) || []).map((a) => ({ ...a, id })));
    const gAtt = (s) => Object.entries((s.game && s.game.cases) || {}).flatMap(([id, c]) => ((c && c.attempts) || []).map((a, i) => (isObj(a) ? { ...a, id } : { id, i, a })));
    const dec = (s) => Object.entries((s.game && s.game.or && s.game.or.decisions) || {}).flatMap(([id, d]) => asList(d).map((a) => ({ ...a, id })));
    n.cases = miss(orAtt) + miss(gAtt); n.answers = miss((s) => (s.learning && s.learning.attempts) || []); n.items = miss((s) => (s.game && s.game.collection) || []); n.decisions = miss(dec);
  } else if (slot === 'preop') {
    for (const [id, p] of Object.entries(after.plans || {})) if (!same(p, (b.plans || {})[id])) n.plans++;
  }
  return n;
}
/** One plain sentence for a count of arrivals, or '' when nothing a student would name arrived. */
export function arrivalsText(n) {
  const parts = [], say = (k, one, many) => { if (n[k]) parts.push(`${n[k]} ${n[k] === 1 ? one : many}`); };
  say('cases', 'recorded case', 'recorded cases'); say('plans', 'care plan', 'care plans'); say('answers', 'answer', 'answers'); say('items', 'collection item', 'collection items'); say('decisions', 'decision', 'decisions');
  return parts.length ? parts.slice(0, -1).join(', ') + (parts.length > 1 ? ' and ' : '') + parts.at(-1) : '';
}

/** The parts of a save that only say where a device is standing right now. A save that differs from the last one sent only
 *  in these has nothing worth a new revision: sending it is what let an idle tab stamp its stale copy as the newest. */
const VOLATILE = { world: [['lastSeen'], ['game', 'pos']], app: [], preop: [] };
/** A save with its volatile parts left out, as text, for asking "did anything that matters change?". */
function strip(slot, data) {
  if (!isObj(data)) return data ?? null;
  const c = clone(data);
  for (const path of VOLATILE[slot] || []) { let o = c; for (const k of path.slice(0, -1)) o = isObj(o) ? o[k] : null; if (isObj(o)) delete o[path.at(-1)]; }
  return c;
}
export const substance = (slot, data) => JSON.stringify(strip(slot, data));
/** Do two copies of a save hold the same thing, leaving aside where the device is standing? Key order does not matter. */
export const sameSubstance = (slot, a, b) => same(strip(slot, a), strip(slot, b));

/** Make `target` hold exactly what `source` holds, without replacing the objects and lists other code already points at.
 *  The world keeps references into its save (the bay list, the collection); swapping the save for a new object would leave
 *  those pointing at the old one, which is how a stale copy gets written back. skip(pathString) -> true leaves a field alone. */
export function adoptInto(target, source, skip = null, path = '') {
  if (!isObj(target) || !isObj(source)) return target;
  // A field the source does not have is removed only when it is a plain value. An object or a list stays (emptied of nothing):
  // a room may have made it since the last save and be holding it, and removing it would cut that room off from the save.
  for (const k of Object.keys(target)) if (!has(source, k) && !(skip && skip(path + k)) && !k.startsWith('_') && (target[k] === null || typeof target[k] !== 'object')) delete target[k];
  for (const [k, v] of Object.entries(source)) {
    if (skip && skip(path + k)) continue;
    const cur = target[k];
    if (isObj(v) && isObj(cur)) adoptInto(cur, v, skip, path + k + '.');
    else if (Array.isArray(v) && Array.isArray(cur)) { if (!same(cur, v)) { cur.length = 0; for (const x of v) cur.push(clone(x)); } }
    else if (!same(cur, v)) target[k] = clone(v);
  }
  return target;
}
