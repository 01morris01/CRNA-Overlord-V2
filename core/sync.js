/**
 * sync.js: makes a save follow the person instead of the browser.
 *
 * localStorage stays the thing the app reads and writes. That is deliberate — every read path in the two
 * apps is synchronous, the world saves on a timer while you walk, and none of that should wait on a
 * network. So this module is a layer around localStorage, not a replacement for it:
 *
 *     sign in   -> ask the server for the stored save, settle it against what is in this browser, write
 *                  the winner into localStorage, and only then let the app load()
 *     on save   -> the app writes localStorage as it always did; we mark the slot dirty and push, debounced
 *     offline   -> every call fails soft. The app behaves exactly as it did before this file existed.
 *
 * When there is no sync server behind the page — the Vercel deployment, a file:// copy, a plain static
 * host — probe() returns false once and nothing else here ever runs. That is the fallback, not an error.
 *
 * Two copies that disagree. A save is not settled whole any more (that is how a tab left open erased a case recorded on
 * another device: docs/pilot/JOURNEY.md D1). When this browser's copy is behind what the server holds, the two are put
 * together by core/merge.js: every record from both is kept (cases, answers, items earned, decisions, care plans) and a
 * setting is taken from the side that changed it. The server does the merge, because it holds the revision both copies
 * started from; the page does the same merge once more if the person kept working while the request was in the air. The
 * result is written here AND handed to the running page (setLive), because a page that goes on holding the old copy in
 * memory would write it straight back. Whoever was behind is told so (onNotice). Copies are still kept: the server keeps
 * every revision and every stale write as it arrived, and a first sync on a device stashes what the browser held.
 */

import { mergeSave, same, arrivals, arrivalsText, sameSubstance } from './merge.js';

const SYNC_META = 'hemodynamic_overlord_sync_';   // + userId + '_' + slot
const STASH = 'hemodynamic_overlord_stash_';      // + userId + '_' + slot + '_' + timestamp
const PUSH_DEBOUNCE = 1500;

let available = null;        // null = not asked yet, true/false once probed
let info = null;             // what the server said about itself on /health (registration open or closed, build)
let probing = null;

const api = (path) => `/api/sync${path}`;

async function req(path, { method = 'GET', token = null, body = null, keepalive = false } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== null) headers['content-type'] = 'application/json';
  const res = await fetch(api(path), {
    method, headers, keepalive,
    body: body === null ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* a non-JSON reply means not our server */ }
  return { status: res.status, ok: res.ok, json };
}

/** Is there a sync server behind this page? Asked once; the answer is remembered for the page's life. */
export function probe() {
  if (available !== null) return Promise.resolve(available);
  if (probing) return probing;
  probing = (async () => {
    try {
      const r = await req('/health');
      available = !!(r.ok && r.json && r.json.sync === true);
      info = available ? r.json : null;
    } catch {
      available = false;     // no server, wrong host, offline — all the same answer
    }
    probing = null;
    return available;
  })();
  return probing;
}

/** For callers that must not trigger a probe (synchronous paths). null when it has not been asked. */
export const known = () => available;

/** What the server reported on /health, once probed: { registration, instance, commit, ... } or null with no server. */
export const serverInfo = () => info;

/** With gated assets on (server/gated.mjs), the cast, garment and narration files are sent only with the session cookie, which
 *  the server sets at sign-in. A session signed in before the gate was switched on has only its token: ask for the cookie once
 *  per page. Fails soft: without it those files answer 401 and the page shows what it shows when a model does not load. */
let cookieAsked = null;
export async function ensureAssetCookie(token) {
  if (!token || !await probe() || !info || !info.gatedAssets) return false;
  if (!cookieAsked) cookieAsked = req('/cookie', { method: 'POST', token }).then((r) => r.ok).catch(() => { cookieAsked = null; return false; });
  return cookieAsked;
}

// ---------------------------------------------------------------- accounts

export async function remoteRegister(username, password) {
  if (!await probe()) return { ok: false, offline: true };
  try {
    const r = await req('/register', { method: 'POST', body: { username, password } });
    if (r.ok && r.json?.ok) return { ok: true, token: r.json.token, displayName: r.json.displayName };
    return { ok: false, error: r.json?.error || 'The server refused the account.' };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function remoteLogin(username, password) {
  if (!await probe()) return { ok: false, offline: true };
  try {
    const r = await req('/login', { method: 'POST', body: { username, password } });
    if (r.ok && r.json?.ok) return { ok: true, token: r.json.token, displayName: r.json.displayName };
    return { ok: false, error: r.json?.error || 'The server refused the sign-in.' };
  } catch {
    return { ok: false, offline: true };
  }
}

export async function remoteLogout(token) {
  if (!token || available !== true) return;
  try { await req('/logout', { method: 'POST', token }); } catch { /* the token expires on its own */ }
}

// ---------------------------------------------------------------- local bookkeeping

const metaKey = (userId, slot) => SYNC_META + userId + '_' + slot;

function readMeta(userId, slot) {
  try { return JSON.parse(localStorage.getItem(metaKey(userId, slot))) || null; } catch { return null; }
}

function writeMeta(userId, slot, meta) {
  try { localStorage.setItem(metaKey(userId, slot), JSON.stringify(meta)); } catch { /* storage full */ }
}

/** Record that this browser's copy of a slot has changed and has not reached the server yet. */
export function markDirty(userId, slot) {
  const m = readMeta(userId, slot) || { rev: 0, syncedAt: null, dirtyAt: null };
  m.dirtyAt = Date.now();
  writeMeta(userId, slot, m);
}

const STASH_KEEP = 3;

function stash(userId, slot, raw, why) {
  if (raw == null) return;
  try {
    localStorage.setItem(STASH + userId + '_' + slot + '_' + Date.now(), JSON.stringify({ why, at: Date.now(), raw }));
  } catch { /* if there is no room to stash, the server's conflicts/ copy is still the backstop */ }
  // localStorage is a few megabytes for the whole origin and a world save is tens of kilobytes that grow
  // with every answer. Keeping every displaced copy forever would eventually fill it and start failing
  // the saves this is all meant to protect, so only the most recent few are kept here; the server's
  // conflicts/ directory is the one with no such limit.
  try {
    const mine = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STASH + userId + '_' + slot + '_')) mine.push(k);
    }
    mine.sort();                                        // the timestamp suffix makes this oldest-first
    for (const k of mine.slice(0, Math.max(0, mine.length - STASH_KEEP))) localStorage.removeItem(k);
  } catch { /* pruning is housekeeping; failing it changes nothing that matters */ }
}

/** Do the two copies hold the same thing? Both sides go through one parse and one stringify, so this
 *  compares content rather than whitespace or key order. */
function sameContent(localRaw, serverData) {
  if (localRaw == null || serverData == null) return false;
  try { return JSON.stringify(JSON.parse(localRaw)) === JSON.stringify(serverData); } catch { return false; }
}

/** Every stashed copy for a user, newest first. Nothing reads these automatically — they are a safety net
 *  to recover from by hand, and listRecoverable() is how you find out they exist. */
export function listRecoverable(userId) {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith(STASH + userId + '_')) continue;
    try {
      const v = JSON.parse(localStorage.getItem(k));
      out.push({ key: k, slot: k.slice((STASH + userId + '_').length).replace(/_\d+$/, ''), at: v.at, why: v.why });
    } catch { /* skip an unreadable stash */ }
  }
  return out.sort((a, b) => b.at - a.at);
}

// ---------------------------------------------------------------- the running page, and what it is told

const live = new Map();          // slot -> { current(): object | null, adopt(data, info) }
const noticeFns = new Set();

/**
 * A page that holds a slot's save in memory registers here. current() returns that copy as it stands this instant (or null);
 * adopt(data, info) must make the in-memory copy equal to data without replacing the object the page works on. A slot with
 * no entry is one whose page reads localStorage afresh each time (the classic app), which needs nothing more than the write.
 */
export function setLive(slot, hook) { if (hook) live.set(slot, hook); else live.delete(slot); }
/** Be told when this browser's copy turned out to be behind: fn({ slot, behind, arrivals, text, source }). */
export function onNotice(fn) { noticeFns.add(fn); return () => noticeFns.delete(fn); }
function notice(n) { for (const fn of noticeFns) { try { fn(n); } catch { /* a listener must not break a save */ } } }

const parse = (raw) => { try { return raw == null ? null : JSON.parse(raw); } catch { return null; } };

// A slot may also register a pass of its own, fn(kept, other) -> true when it changed `kept`. It runs on this page after a
// merge and applies rules only that slot's code knows (the school program: the earliest date a stage was reached stands, one
// sitting in progress at most). core/merge.js has already kept every record; this settles what they add up to.
const mergers = new Map();
export function setMerger(slot, fn) { if (typeof fn === 'function') mergers.set(slot, fn); else mergers.delete(slot); }
function fold(slot, kept, other) {
  const fn = mergers.get(slot);
  if (!fn || kept == null || other == null) return kept;
  try { const copy = JSON.parse(JSON.stringify(kept)); return fn(copy, other) ? copy : kept; } catch { return kept; }
}
/** For a page that holds no live copy (setLive): tell it the copy in localStorage is no longer the one it loaded. */
function announce(slot, storageKey) {
  try { if (!live.has(slot) && typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent === 'function') globalThis.dispatchEvent(new CustomEvent('overlord:save-replaced', { detail: { slot, storageKey } })); } catch { /* nobody listening */ }
}
const liveCopy = (slot, storageKey) => { const h = live.get(slot); let v = null; try { v = h && h.current ? h.current() : null; } catch { v = null; } return v ?? parse(localStorage.getItem(storageKey)); };
/** Leave `data` as this browser's copy of the slot, in storage and in the running page. */
function land(userId, slot, storageKey, data, rev, dirty, info) {
  try { localStorage.setItem(storageKey, JSON.stringify(data)); } catch { return false; }
  writeMeta(userId, slot, { rev, syncedAt: Date.now(), dirtyAt: dirty ? Date.now() : null });
  const h = live.get(slot); if (h && h.adopt) { try { h.adopt(data, info || {}); } catch (e) { console.warn('[sync] the page could not take the merged save', e); } } else announce(slot, storageKey);
  return true;
}

// ---------------------------------------------------------------- pull / push

/**
 * Bring one slot into line with the server and leave the result in localStorage.
 *
 * storageKey is the localStorage key the app itself uses, so the app's own load() picks the result up
 * with no changes to how it reads. running: true when the page is already up and working from this slot
 * (a return to the tab), so the result is also handed to the page and the person is told what arrived.
 *
 * Returns { source, rev } where source is one of:
 *   'server'   the stored save was taken as it is (this browser had nothing unsent)
 *   'local'    this browser's copy went up as it is (the server had not moved)
 *   'merged'   both had moved: every record from both is kept
 *   'same'     nothing to do
 *   'offline'  the server could not be reached; localStorage is untouched
 */
export async function pullSlot(userId, slot, storageKey, token, { running = false } = {}) {
  if (!await probe()) return { source: 'offline' };

  const meta = readMeta(userId, slot);
  let server;
  try {
    const r = await req(`/save?slot=${encodeURIComponent(slot)}${running && meta ? '&have=' + (meta.rev || 0) : ''}`, { token });
    if (r.status === 401) return { source: 'offline', unauthorized: true };
    if (!r.ok || !r.json?.ok) return { source: 'offline' };
    server = r.json;
  } catch {
    return { source: 'offline' };
  }

  const push = async () => {
    const r = await pushSlot(userId, slot, storageKey, token);
    return r.ok ? { source: r.merged ? 'merged' : 'local', rev: r.rev } : r.empty ? { source: 'same', rev: server.rev } : { source: 'offline' };
  };
  // Nothing moved on the server since this page last looked.
  if (server.unchanged) return meta && meta.dirtyAt ? push() : { source: 'same', rev: server.rev };

  const localRaw = localStorage.getItem(storageKey);

  // The two sides already agree. This is the normal state after a page is closed: flushNow() sends the
  // last save with keepalive and the page dies before it can record that the send landed, so the slot
  // still looks unsent. Without this check the next visit would treat its own work as a rival device's.
  if (sameContent(localRaw, server.data)) {
    writeMeta(userId, slot, { rev: server.rev, syncedAt: Date.now(), dirtyAt: null });
    return { source: 'same', rev: server.rev };
  }

  const takeServer = (why) => {
    if (server.data == null) return { source: 'same', rev: server.rev };
    const before = running ? liveCopy(slot, storageKey) : parse(localRaw);
    if (localRaw != null && why) stash(userId, slot, localRaw, why);
    if (!land(userId, slot, storageKey, server.data, server.rev, false, { source: 'server' })) return { source: 'offline' };
    if (running) { const got = arrivals(slot, before, server.data); notice({ slot, source: 'server', behind: meta ? server.rev - (meta.rev || 0) : null, arrivals: got, text: arrivalsText(got) }); }
    return { source: 'server', rev: server.rev };
  };

  // Nothing stored for this account yet: whatever is in this browser becomes the starting point.
  if (server.rev === 0 || server.data == null) return localRaw == null ? { source: 'same', rev: server.rev } : push();

  // This browser has never synced this slot. Its copy could be anything: progress from before there was
  // a server, an empty save from a glance at the sign-in screen, or another person's browser-only account
  // of the same name. It is not merged into the account, because it cannot be shown to belong to it. The
  // stored save stands and the local copy is stashed rather than discarded.
  if (!meta) return takeServer(localRaw ? 'first sync on this device' : null);

  // A running page may hold things it has not saved yet (a room that set itself up, an answer given a moment ago). Those
  // count as unsent work: they are written down and merged, never overwritten by what the server has.
  if (running && live.has(slot) && !meta.dirtyAt) {
    const now = liveCopy(slot, storageKey);
    if (now && !sameSubstance(slot, now, parse(localRaw))) { try { localStorage.setItem(storageKey, JSON.stringify(now)); } catch { /* storage full */ } markDirty(userId, slot); return push(); }
  }

  // Nothing unsent here: take what the server has.
  if (!meta.dirtyAt) return server.rev === meta.rev ? { source: 'same', rev: server.rev } : takeServer(null);

  // Unsent work here. If the server has not moved it goes up as it is; if it has, the server merges the two.
  return push();
}

/**
 * Push one slot. Called debounced from the save paths, and by pullSlot.
 * The server accepts it as sent when it was based on the stored revision. When it was not (another device
 * saved in between) the server merges the two and sends the result back; that result is merged once more
 * with anything done here while the request was in the air, written to localStorage, and handed to the page.
 */
export async function pushSlot(userId, slot, storageKey, token) {
  if (available !== true) return { ok: false, offline: true };

  const sentRaw = localStorage.getItem(storageKey);
  if (sentRaw == null) return { ok: false, empty: true };
  const sent = parse(sentRaw);
  if (sent == null) return { ok: false, empty: true };
  const baseRev = (readMeta(userId, slot) || {}).rev || 0;

  let r;
  try { r = await req(`/save?slot=${encodeURIComponent(slot)}`, { method: 'PUT', token, body: { baseRev, data: sent } }); }
  catch { return { ok: false, offline: true }; }

  if (r.ok && r.json?.ok && !r.json.merged) {
    // Anything saved here while the request was in the air has not gone up yet: it stays marked as unsent.
    const nowRaw = localStorage.getItem(storageKey), moved = nowRaw !== sentRaw && !sameSubstance(slot, parse(nowRaw), sent);
    writeMeta(userId, slot, { rev: r.json.rev, syncedAt: Date.now(), dirtyAt: moved ? Date.now() : null });
    if (moved) requeue(userId, slot, storageKey, token);
    return { ok: true, rev: r.json.rev };
  }

  if (r.ok && r.json?.ok && r.json.merged) {
    const stored = r.json.data, now = liveCopy(slot, storageKey);
    const final = fold(slot, fold(slot, now == null || same(now, sent) ? stored : mergeSave(slot, sent, now, stored), sent), stored);
    const dirty = !sameSubstance(slot, final, stored);
    land(userId, slot, storageKey, final, r.json.rev, dirty, { source: 'merged' });
    const got = arrivals(slot, sent, final);
    notice({ slot, source: 'merged', behind: r.json.behind ?? null, arrivals: got, text: arrivalsText(got) });
    if (dirty) requeue(userId, slot, storageKey, token);
    return { ok: true, merged: true, rev: r.json.rev };
  }

  // A server from before merging existed answers a stale write with 409 and its own copy. Merge here, without a
  // known base, and write the result on top of its revision.
  if (r.status === 409 && r.json?.server) {
    const srv = r.json.server, mineNow = liveCopy(slot, storageKey) ?? sent, final = srv.data == null ? mineNow : fold(slot, mergeSave(slot, null, mineNow, srv.data), mineNow);
    try {
      const again = await req(`/save?slot=${encodeURIComponent(slot)}`, { method: 'PUT', token, body: { baseRev: srv.rev, data: final } });
      if (again.ok && again.json?.ok) {
        land(userId, slot, storageKey, final, again.json.rev, false, { source: 'merged' });
        const got = arrivals(slot, sent, final); notice({ slot, source: 'merged', behind: null, arrivals: got, text: arrivalsText(got) });
        return { ok: true, merged: true, rev: again.json.rev };
      }
    } catch { /* fall through: it stays unsent and goes again on the next save */ }
    return { ok: false, conflict: true };
  }

  if (r.status === 401) return { ok: false, unauthorized: true };
  return { ok: false, error: r.json?.error || 'The save did not reach the server.' };
}

// ---------------------------------------------------------------- the debounced writer

const timers = new Map();
function requeue(userId, slot, storageKey, token) {
  const k = userId + '_' + slot;
  clearTimeout(timers.get(k));
  timers.set(k, setTimeout(() => {
    timers.delete(k);
    pushSlot(userId, slot, storageKey, token).catch(() => { /* stays unsent; the next save tries again */ });
  }, PUSH_DEBOUNCE));
}

/** Called by the apps' own save functions, right after they write localStorage. Cheap and never throws. */
export function queuePush(userId, slot, storageKey, token) {
  if (available !== true || !token) return;
  markDirty(userId, slot);
  requeue(userId, slot, storageKey, token);
}

/** Remove every stashed copy and every sync note this browser holds for a user (sign-out on a shared computer). */
export function forgetUser(userId) {
  const gone = [];
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && (k.startsWith(STASH + userId + '_') || k.startsWith(SYNC_META + userId + '_'))) { localStorage.removeItem(k); gone.push(k); } } } catch { /* storage blocked */ }
  return gone;
}

/** Forget what this browser knew about a slot's place on the server, so the next sign-in takes the stored copy afresh. */
export function forget(userId, slot) { try { localStorage.removeItem(metaKey(userId, slot)); } catch { /* storage blocked */ } }

/** Is there anything in this slot that has not reached the server? */
export const isDirty = (userId, slot) => !!(readMeta(userId, slot) || {}).dirtyAt;

/** Send what is waiting and wait for the answer (sign-out, where the copy here is about to be cleared). */
export async function pushNow(userId, slot, storageKey, token) {
  if (available !== true || !token) return { ok: false, offline: true };
  const k = userId + '_' + slot;
  if (timers.has(k)) { clearTimeout(timers.get(k)); timers.delete(k); }
  if (!isDirty(userId, slot)) return { ok: true, clean: true };
  return pushSlot(userId, slot, storageKey, token);
}

/** Send anything still waiting, now. Used when the page is going away, where a timer will not fire. */
export function flushNow(userId, slot, storageKey, token) {
  if (available !== true || !token) return;
  const k = userId + '_' + slot;
  if (timers.has(k)) { clearTimeout(timers.get(k)); timers.delete(k); }
  const meta = readMeta(userId, slot);
  if (!meta || !meta.dirtyAt) return;
  const raw = localStorage.getItem(storageKey);
  if (raw == null) return;
  try {
    // keepalive lets the request outlive the page. Fire and forget: there is no one left to tell. If the server
    // was ahead it merges this copy in; the slot stays marked unsent here, so the next visit sends it again and
    // receives the merged result (sending twice changes nothing: the merge is idempotent).
    req(`/save?slot=${encodeURIComponent(slot)}`, {
      method: 'PUT', token, keepalive: true,
      body: { baseRev: meta.rev || 0, data: JSON.parse(raw) },
    }).catch(() => {});
  } catch { /* unparseable local copy; nothing to send */ }
}

export const _test = { readMeta, writeMeta, metaKey, sameContent, SYNC_META, STASH, STASH_KEEP, PUSH_DEBOUNCE };
