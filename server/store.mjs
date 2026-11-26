// store.mjs: accounts and save slots on disk. Zero dependencies — node:crypto and node:fs only.
//
// This is the thing that makes progress follow a person between devices. Until it existed, accounts and
// saves were localStorage, so the same person on a phone was a stranger with an empty save.
//
// Three decisions worth knowing before changing anything here:
//
//   1. The data directory is NOT inside the checkout. A deploy re-clones the repo; a save directory inside
//      it would be destroyed by the next deploy. OVERLORD_DATA defaults to a sibling of the checkout.
//   2. The server versions blobs and never validates their shape. It does one thing with their contents: when a
//      write arrives that was based on an older revision (a second device, a tab left open), it puts the two
//      copies together with core/merge.js, the same code the pages use, instead of letting either replace the
//      other. Records (cases, answers, items earned, decisions, care plans) are kept from both; a setting is
//      taken from the side that changed it. Until 2026-11-23 a stale write was refused and the client chose a
//      winner, which is how a tab left open erased a case recorded elsewhere (docs/pilot/JOURNEY.md D1).
//   3. Nothing is ever overwritten without a copy. Every accepted revision is kept under revisions/ (the newest
//      REVISIONS_KEPT per person per slot), and every stale write is kept as it arrived under conflicts/.
import { createHash, randomBytes, pbkdf2, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { unlinkSync } from 'node:fs';
import { mergeSave, same } from '../core/merge.js';

// OWASP's current floor for PBKDF2-HMAC-SHA512. Raising it later is safe: the cost is recorded in each
// stored hash, so old passwords keep verifying at the iteration count they were written with.
const ITERATIONS = 210000;
const KEYLEN = 64;
const DIGEST = 'sha512';

const TOKEN_TTL = 30 * 86400000;        // 30 days. A study session should not be interrupted by a re-login.
const MAX_BLOB = 4 * 1024 * 1024;       // 4 MB. The world save is ~20 KB today; this is a sanity ceiling.
const SLOTS = new Set(['app', 'world', 'preop']);      // preop: care plans, interviews and chart ticks (core/preop.js)
const REVISIONS_KEPT = 60;              // per person per slot. Each accepted write is kept, so a merge has the copy both sides started from, and a bad write can be undone by hand.

// Login throttle, per username. In memory on purpose: a restart clearing it is not a weakness worth a file.
const FAIL_WINDOW = 15 * 60000;
const FAIL_MAX = 10;

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const pbkdf2Async = (pw, salt) => new Promise((ok, no) =>
  pbkdf2(pw, salt, ITERATIONS, KEYLEN, DIGEST, (e, k) => (e ? no(e) : ok(k))));

/** Write through a temporary file in the same directory, then rename. A crash mid-write leaves the old
 *  file intact rather than a truncated one — this holds every account on the box. */
function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, file);
}

function readJSON(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

export function openStore(dir) {
  const root = dir;
  const savesDir = join(root, 'saves');
  const conflictDir = join(root, 'conflicts');
  const revisionDir = join(root, 'revisions');
  for (const d of [root, savesDir, conflictDir, revisionDir]) mkdirSync(d, { recursive: true });

  const usersFile = join(root, 'users.json');
  const tokensFile = join(root, 'tokens.json');

  let users = readJSON(usersFile, {});       // userId -> { displayName, pw, createdAt }
  let tokens = readJSON(tokensFile, {});     // sha256(token) -> { userId, expiresAt }
  const fails = new Map();                   // userId -> { n, first }

  const flushUsers = () => writeAtomic(usersFile, JSON.stringify(users, null, 2));
  const flushTokens = () => writeAtomic(tokensFile, JSON.stringify(tokens));

  // A username may be anything the apps already allow, including spaces and non-Latin text, so it must
  // never reach the filesystem. The hash does, and it is stable for the life of the account.
  const slotFile = (userId, slot) => join(savesDir, `${sha256(userId)}__${slot}.json`);
  const revPrefix = (userId, slot) => `${sha256(userId)}__${slot}__`;
  const revFile = (userId, slot, rev) => join(revisionDir, `${revPrefix(userId, slot)}${String(rev).padStart(8, '0')}.json`);
  /** Keep one accepted revision, and drop the oldest beyond REVISIONS_KEPT. Best-effort: the save itself is already stored. */
  function keepRevision(userId, slot, rec) {
    try {
      writeAtomic(revFile(userId, slot, rec.rev), JSON.stringify(rec));
      const mine = readdirSync(revisionDir).filter((f) => f.startsWith(revPrefix(userId, slot)) && f.endsWith('.json')).sort();
      for (const f of mine.slice(0, Math.max(0, mine.length - REVISIONS_KEPT))) unlinkSync(join(revisionDir, f));
    } catch { /* history is a safety net; failing to write it must not fail the save */ }
  }

  function dropExpiredTokens() {
    const now = Date.now();
    let changed = false;
    for (const [k, v] of Object.entries(tokens)) if (v.expiresAt <= now) { delete tokens[k]; changed = true; }
    if (changed) flushTokens();
  }
  dropExpiredTokens();

  function issueToken(userId) {
    const token = randomBytes(32).toString('hex');
    tokens[sha256(token)] = { userId, issuedAt: Date.now(), expiresAt: Date.now() + TOKEN_TTL };
    flushTokens();
    return token;
  }

  function throttled(userId) {
    const f = fails.get(userId);
    if (!f) return false;
    if (Date.now() - f.first > FAIL_WINDOW) { fails.delete(userId); return false; }
    return f.n >= FAIL_MAX;
  }

  function noteFailure(userId) {
    const f = fails.get(userId);
    if (!f || Date.now() - f.first > FAIL_WINDOW) fails.set(userId, { n: 1, first: Date.now() });
    else f.n++;
  }

  return {
    get dir() { return root; },
    get userCount() { return Object.keys(users).length; },

    /** Create an account. Returns { ok, token, displayName } or { ok: false, error, code }. */
    async register(username, password) {
      const name = String(username ?? '').trim();
      const pw = String(password ?? '');
      if (name.length < 2) return { ok: false, code: 400, error: 'Username must be at least 2 characters.' };
      if (name.length > 64) return { ok: false, code: 400, error: 'Username is too long.' };
      if (pw.length < 4) return { ok: false, code: 400, error: 'Password must be at least 4 characters.' };
      if (pw.length > 1024) return { ok: false, code: 400, error: 'Password is too long.' };

      const userId = name.toLowerCase();
      if (users[userId]) return { ok: false, code: 409, error: 'Username already taken.' };

      const salt = randomBytes(16);
      const hash = await pbkdf2Async(pw, salt);
      users[userId] = {
        displayName: name,
        pw: `pbkdf2$${DIGEST}$${ITERATIONS}$${salt.toString('base64')}$${hash.toString('base64')}`,
        createdAt: Date.now(),
      };
      flushUsers();
      return { ok: true, token: issueToken(userId), userId, displayName: name };
    },

    /** Verify a password. Returns { ok, token, displayName } or { ok: false, error, code }. */
    async login(username, password) {
      const name = String(username ?? '').trim();
      const userId = name.toLowerCase();
      const rec = users[userId];

      if (throttled(userId)) return { ok: false, code: 429, error: 'Too many attempts. Wait a few minutes.' };
      // Same message for an unknown user and a wrong password: the difference tells an outsider which
      // usernames exist, and costs the person who typo'd their name nothing to lose.
      if (!rec) { noteFailure(userId); return { ok: false, code: 401, error: 'Wrong username or password.' }; }

      const [, digest, iter, saltB64, hashB64] = rec.pw.split('$');
      const want = Buffer.from(hashB64, 'base64');
      const got = await new Promise((ok, no) => pbkdf2(String(password ?? ''), Buffer.from(saltB64, 'base64'),
        Number(iter), want.length, digest, (e, k) => (e ? no(e) : ok(k))));
      if (got.length !== want.length || !timingSafeEqual(got, want)) {
        noteFailure(userId);
        return { ok: false, code: 401, error: 'Wrong username or password.' };
      }
      fails.delete(userId);
      return { ok: true, token: issueToken(userId), userId, displayName: rec.displayName };
    },

    /** Resolve a bearer token to { userId, displayName }, or null. */
    whoIs(token) {
      if (!token) return null;
      const rec = tokens[sha256(String(token))];
      if (!rec) return null;
      if (rec.expiresAt <= Date.now()) { delete tokens[sha256(String(token))]; flushTokens(); return null; }
      const u = users[rec.userId];
      return u ? { userId: rec.userId, displayName: u.displayName } : null;
    },

    revoke(token) {
      const k = sha256(String(token ?? ''));
      if (tokens[k]) { delete tokens[k]; flushTokens(); return true; }
      return false;
    },

    isSlot(slot) { return SLOTS.has(slot); },

    /** The stored blob for a slot: { rev, updatedAt, data } — rev 0 and data null when nothing is stored. */
    read(userId, slot) {
      if (!SLOTS.has(slot)) throw new Error(`unknown slot: ${slot}`);
      return readJSON(slotFile(userId, slot), { rev: 0, updatedAt: null, data: null });
    },

    /** One kept revision: { rev, updatedAt, data }, or null when it was never kept or has been pruned. */
    revision(userId, slot, rev) {
      if (!SLOTS.has(slot)) throw new Error(`unknown slot: ${slot}`);
      return readJSON(revFile(userId, slot, rev), null);
    },

    /** The revisions kept for a slot, oldest first: [{ rev, updatedAt }]. */
    revisions(userId, slot) {
      if (!SLOTS.has(slot)) throw new Error(`unknown slot: ${slot}`);
      let files = [];
      try { files = readdirSync(revisionDir).filter((f) => f.startsWith(revPrefix(userId, slot)) && f.endsWith('.json')).sort(); } catch { /* none */ }
      return files.map((f) => { const r = readJSON(join(revisionDir, f), null); return r ? { rev: r.rev, updatedAt: r.updatedAt, merged: !!r.mergedFrom } : null; }).filter(Boolean);
    },

    /** Store a blob.
     *
     *  baseRev matches  -> accepted as sent, rev + 1.
     *  baseRev is stale -> the incoming copy and the stored copy are MERGED (core/merge.js), using the kept revision
     *                      baseRev as the copy both started from when it is still on disk. The result is stored as
     *                      rev + 1 and sent back, so the device that was behind can show it. The copy as it arrived
     *                      is written to conflicts/ first: merging must never be the only record of what was sent.
     *
     *  Returns { ok, rev, updatedAt } and, after a merge, { merged: true, behind, data }.
     */
    write(userId, slot, baseRev, data) {
      if (!SLOTS.has(slot)) throw new Error(`unknown slot: ${slot}`);
      const serialized = JSON.stringify(data);
      if (serialized === undefined) return { ok: false, code: 400, error: 'Save data is not serializable.' };
      if (Buffer.byteLength(serialized) > MAX_BLOB) return { ok: false, code: 413, error: 'Save data is too large.' };

      const cur = this.read(userId, slot);
      if (Number(baseRev) === cur.rev) {
        const next = { rev: cur.rev + 1, updatedAt: Date.now(), data };
        writeAtomic(slotFile(userId, slot), JSON.stringify(next));
        keepRevision(userId, slot, next);
        return { ok: true, rev: next.rev, updatedAt: next.updatedAt };
      }

      // A base revision the server has never had is not something to merge on: the caller is told where the server is.
      if (!(Number(baseRev) >= 0) || Number(baseRev) > cur.rev) return { ok: false, code: 409, error: 'This save is based on a revision the server does not have.', server: cur };
      const stamp = `${sha256(userId).slice(0, 12)}__${slot}__${Date.now()}.json`;
      try {
        writeAtomic(join(conflictDir, stamp), JSON.stringify({
          userId, slot, rejectedBaseRev: Number(baseRev), serverRev: cur.rev, at: Date.now(), data,
        }));
      } catch { /* keeping the copy is best-effort; the merge below keeps every record from it anyway */ }

      // A baseRev from the future is a client that is confused about where it is; it is treated as having no known base.
      const baseRec = Number(baseRev) > 0 && Number(baseRev) < cur.rev ? readJSON(revFile(userId, slot, Number(baseRev)), null) : null;
      let merged;
      try { merged = mergeSave(slot, baseRec ? baseRec.data : null, data, cur.data); }
      catch (e) { return { ok: false, code: 409, error: 'This save is based on an older revision and could not be merged.', server: cur }; }
      const mergedText = JSON.stringify(merged);
      if (Buffer.byteLength(mergedText) > MAX_BLOB) return { ok: false, code: 413, error: 'Save data is too large.' };
      if (same(merged, cur.data)) return { ok: true, rev: cur.rev, updatedAt: cur.updatedAt, merged: true, behind: cur.rev - Number(baseRev), data: cur.data };      // the stale copy held nothing new: nothing to store
      const next = { rev: cur.rev + 1, updatedAt: Date.now(), data: merged, mergedFrom: { baseRev: Number(baseRev), serverRev: cur.rev, baseKnown: !!baseRec } };
      writeAtomic(slotFile(userId, slot), JSON.stringify(next));
      keepRevision(userId, slot, next);
      return { ok: true, rev: next.rev, updatedAt: next.updatedAt, merged: true, behind: cur.rev - Number(baseRev), data: merged };
    },

    /** For the operator: what is stored, without any blob contents. */
    stats() {
      let saves = 0;
      try { saves = readdirSync(savesDir).filter((f) => f.endsWith('.json')).length; } catch { /* empty dir */ }
      let conflicts = 0;
      try { conflicts = readdirSync(conflictDir).filter((f) => f.endsWith('.json')).length; } catch { /* empty dir */ }
      let revisions = 0;
      try { revisions = readdirSync(revisionDir).filter((f) => f.endsWith('.json')).length; } catch { /* empty dir */ }
      return { users: Object.keys(users).length, saves, conflicts, revisions, dir: root };
    },

    /** Re-read from disk. Only used by the tests, which write through a second handle. */
    _reload() {
      users = readJSON(usersFile, {});
      tokens = readJSON(tokensFile, {});
    },
  };
}

// ─── World social layer (WP-N1) ─────────────────────────────────────────────
//
// Three sub-stores, all file-backed, all in <data>/world/:
//
//   board/   – notice-board posts.  One JSON array per note id, keyed by note id.
//              Posts are immutable after creation; deletion sets { deleted: true }.
//   standing/ – per-user derived standing.  Written by the server when a save is
//               synced; never accepted from the client.
//   trails/   – last N position samples per user per district.  Ring-buffer in memory,
//               flushed to disk on write.  Clients read a list of trails for
//               rendering "ghosts".

const NOTE_MAX_CHARS = 280;
const TRAIL_MAX_SAMPLES = 200;

// Rate limit: at most 5 posts per user per 10-minute window.
const BOARD_RATE_WINDOW = 10 * 60000;
const BOARD_RATE_MAX = 5;
const BOARD_LIST_MAX = 100;       // newest notes returned; the board is not an archive

// Trails: at most 60 appends a minute per user, 24 ghosts returned per district.
const TRAIL_RATE_WINDOW = 60000;
const TRAIL_RATE_MAX = 60;
const TRAIL_GHOSTS_MAX = 24;

export function openWorldStore(dir) {
  const boardDir = join(dir, 'world', 'board');
  const standingDir = join(dir, 'world', 'standing');
  const trailsDir = join(dir, 'world', 'trails');
  for (const d of [boardDir, standingDir, trailsDir]) mkdirSync(d, { recursive: true });

  // Trail POST throttle, per user, in memory (a restart clearing it is not worth a file).
  const trailHits = new Map();

  // ---- helpers ----
  const noteFile = (noteId) => join(boardDir, `${noteId}.json`);
  const standingFile = (userId) => join(standingDir, `${sha256(userId)}.json`);
  const trailFile = (userId, district) => join(trailsDir, `${sha256(userId)}__${district}.json`);

  function allNotes() {
    let files;
    try { files = readdirSync(boardDir).filter((f) => f.endsWith('.json')); } catch { return []; }
    return files.map((f) => readJSON(join(boardDir, f), null)).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt);
  }

  // The board limit is counted from the notes on disk, so it survives a restart and deleting a note does
  // not hand the slot back (a deleted note stays on disk as a tombstone with its createdAt).
  function boardRateLimited(userId) {
    const since = Date.now() - BOARD_RATE_WINDOW;
    return allNotes().filter((n) => n.userId === userId && n.createdAt > since).length >= BOARD_RATE_MAX;
  }

  function trailRateLimited(userId) {
    const now = Date.now();
    const rec = trailHits.get(userId);
    if (!rec || now - rec.start > TRAIL_RATE_WINDOW) { trailHits.set(userId, { n: 1, start: now }); return false; }
    if (rec.n >= TRAIL_RATE_MAX) return true;
    rec.n++;
    return false;
  }

  return {
    // ---- board ----

    /** All non-deleted notes, oldest first. */
    boardList() {
      return allNotes().filter((n) => !n.deleted).slice(-BOARD_LIST_MAX);
    },

    /** Post a new note.  Returns { ok, note } or { ok: false, error, code }. */
    boardPost(userId, displayName, text) {
      const body = String(text ?? '').trim();
      if (!body) return { ok: false, code: 400, error: 'Note is empty.' };
      // Count Unicode code points, not UTF-16 chars, so emoji don't surprise people.
      const codePoints = [...body].length;
      if (codePoints > NOTE_MAX_CHARS) {
        return { ok: false, code: 400, error: `Note must be ${NOTE_MAX_CHARS} characters or fewer.` };
      }
      if (boardRateLimited(userId)) {
        return { ok: false, code: 429, error: `At most ${BOARD_RATE_MAX} notes per 10 minutes.` };
      }
      const noteId = randomBytes(12).toString('hex');
      const note = { noteId, userId, displayName, body, createdAt: Date.now(), deleted: false };
      writeAtomic(noteFile(noteId), JSON.stringify(note));
      return { ok: true, note };
    },

    /** Mark a note deleted.  Only succeeds for the owner, or if isOwner is true (admin delete). */
    boardDelete(noteId, userId, isOwner = false) {
      const file = noteFile(noteId);
      const note = readJSON(file, null);
      if (!note) return { ok: false, code: 404, error: 'Note not found.' };
      if (!isOwner && note.userId !== userId) return { ok: false, code: 403, error: 'Not your note.' };
      if (note.deleted) return { ok: false, code: 410, error: 'Note already deleted.' };
      // Keep a tombstone (id, owner, createdAt for the rate limit) but not the words.
      writeAtomic(file, JSON.stringify({ noteId: note.noteId, userId: note.userId, displayName: note.displayName,
        body: '', createdAt: note.createdAt, deleted: true, deletedAt: Date.now() }));
      return { ok: true };
    },

    // ---- standing ----

    /** Read a user's standing record.  Returns null if no record exists. */
    standingRead(userId) {
      return readJSON(standingFile(userId), null);
    },

    /** Recompute and persist standing from a world-save blob (the shape world/js/save.js writes).
     *
     *  The server never accepts a standing value from a client: it derives the numbers from the save it
     *  just stored, and no route writes a standing record directly.
     *
     *    seriesTicks   – distinct game.collection ids starting "regional-patch" (a further series adds a tick)
     *    delayedPct    – sum(delayedCorrect) / sum(delayed) over learning.objectives, as save.js summary()
     *    casesFinished – game.cases entries with at least one recorded attempt
     *    shared        – true if data.settings.shareStanding === true, false otherwise
     *
     *  Anything missing or malformed counts as 0 / null; a hostile save can zero its own standing, no more. */
    standingRecompute(userId, displayName, worldSaveData) {
      const save = worldSaveData && typeof worldSaveData === 'object' ? worldSaveData : {};
      const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

      const col = Array.isArray(save.game?.collection) ? save.game.collection : [];
      const seriesTicks = new Set(col.map((c) => c?.id).filter((id) => typeof id === 'string' && id.startsWith('regional-patch'))).size;

      let delayed = 0, delayedOk = 0;
      const objs = save.learning?.objectives;
      if (objs && typeof objs === 'object') {
        for (const o of Object.values(objs)) {
          if (!o || typeof o !== 'object') continue;
          delayed += num(o.delayed);
          delayedOk += num(o.delayedCorrect);
        }
      }
      const delayedPct = delayed > 0 ? Math.min(100, Math.round((100 * delayedOk) / delayed)) : null;

      const cases = save.game?.cases;
      const casesFinished = cases && typeof cases === 'object'
        ? Object.values(cases).filter((c) => Array.isArray(c?.attempts) && c.attempts.length > 0).length : 0;

      const shared = save.settings?.shareStanding === true;

      const record = { userId, displayName, seriesTicks, delayedPct, casesFinished, shared, updatedAt: Date.now() };
      writeAtomic(standingFile(userId), JSON.stringify(record));
      return record;
    },

    /** All standing records for the board display, filtered to only shared records.  Sorted by casesFinished desc. */
    standingAll() {
      let files;
      try { files = readdirSync(standingDir).filter((f) => f.endsWith('.json')); } catch { return []; }
      return files
        .map((f) => readJSON(join(standingDir, f), null))
        .filter(Boolean)
        .filter((rec) => rec.shared === true)
        .sort((a, b) => (b.casesFinished ?? 0) - (a.casesFinished ?? 0));
    },

    // ---- trails ----

    /** Append position samples for a user in a district. Trims to the last TRAIL_MAX_SAMPLES.
     *  Samples are rebuilt as { x, y, z, t } finite numbers; anything else in them is dropped, and a
     *  request of more than TRAIL_MAX_SAMPLES samples or with a malformed sample is refused. */
    trailAppend(userId, district, samples) {
      if (!Array.isArray(samples) || samples.length === 0) return { ok: false, code: 400, error: 'No samples.' };
      if (samples.length > TRAIL_MAX_SAMPLES) return { ok: false, code: 400, error: `At most ${TRAIL_MAX_SAMPLES} samples per request.` };
      const clean = [];
      for (const p of samples) {
        const x = Number(p?.x), y = Number(p?.y), z = Number(p?.z), t = Number(p?.t);
        if (![x, y, z, t].every(Number.isFinite) || Math.abs(x) > 1e5 || Math.abs(y) > 1e5 || Math.abs(z) > 1e5) {
          return { ok: false, code: 400, error: 'Each sample needs numeric x, y, z and t.' };
        }
        clean.push({ x, y, z, t });
      }
      if (trailRateLimited(userId)) return { ok: false, code: 429, error: 'Too many trail updates. Slow down.' };
      const file = trailFile(userId, district);
      const combined = readJSON(file, []).concat(clean);
      const trimmed = combined.length > TRAIL_MAX_SAMPLES ? combined.slice(combined.length - TRAIL_MAX_SAMPLES) : combined;
      writeAtomic(file, JSON.stringify(trimmed));
      return { ok: true, count: trimmed.length };
    },

    /** Read the trail for a specific user+district. */
    trailRead(userId, district) {
      return readJSON(trailFile(userId, district), []);
    },

    /** Trails for one district only, newest first, at most TRAIL_GHOSTS_MAX. The id is opaque: derived from
     *  the owner's hash with a label, so it cannot be turned back into a username by hashing guesses. */
    trailsForDistrict(district) {
      let files;
      try { files = readdirSync(trailsDir); } catch { return []; }
      // File names are <64 hex of sha256(userId)>__<district>. Match the whole name, not a suffix: a district
      // called "a__hospital" must not be mistaken for "hospital".
      const suffix = `__${district}.json`;
      const mine = files.filter((f) => f.length === 64 + suffix.length && f.endsWith(suffix) && /^[a-f0-9]{64}$/.test(f.slice(0, 64)));
      return mine
        .map((f) => { let m = 0; try { m = statSync(join(trailsDir, f)).mtimeMs; } catch { /* gone */ } return { f, m }; })
        .sort((a, b) => b.m - a.m)
        .slice(0, TRAIL_GHOSTS_MAX)
        .map(({ f }) => ({ id: sha256(`ghost:${f.slice(0, 64)}`).slice(0, 16), samples: readJSON(join(trailsDir, f), []) }))
        .filter((t) => t.samples.length > 0);
    },
  };
}

export const _internals = { ITERATIONS, MAX_BLOB, TOKEN_TTL, FAIL_MAX, SLOTS, existsSync,
  NOTE_MAX_CHARS, TRAIL_MAX_SAMPLES, BOARD_RATE_MAX, BOARD_RATE_WINDOW, TRAIL_GHOSTS_MAX };
