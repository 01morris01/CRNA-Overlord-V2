/**
 * Authentication for both apps.
 *
 * Two modes, chosen by what is actually behind the page rather than by configuration:
 *
 *   synced  there is a sync server (server/overlord-server.mjs) on this origin. Accounts live on it,
 *           passwords are checked there against PBKDF2, and saves are pulled down at sign-in and pushed
 *           back as you work. The same account on a phone is the same account.
 *   local   there is no server — a static host, a file:// copy. Accounts and saves are this browser's
 *           only, exactly as they were before sync existed. Nothing breaks; nothing follows you either.
 *
 * In local mode the password hash is a bare SHA-256 in localStorage, which is not a real defence and never
 * was: anything that can read the hash can read the save beside it. It stays only so an offline copy keeps
 * working. Treat a synced account's password as the real one.
 *
 * The save keys are unchanged in both modes, so core/state.js and world/js/save.js read and write exactly
 * what they always did. Sync is a layer around localStorage, not a replacement for it.
 */

import * as sync from './sync.js';
import * as preop from './preop.js';

const USERS_KEY = 'hemodynamic_overlord_users';
const SESSION_KEY = 'hemodynamic_overlord_session';
const SAVE_PREFIX = 'hemodynamic_overlord_save_';

// Legacy key — used for migration
const LEGACY_SAVE_KEY = 'hemodynamic_overlord_save';

/** The save blobs, and the slot name the server files each under. The third is the pre-op work (core/preop.js): the
 *  Student Workstation writes one key per patient, and this slot's key holds them gathered into one object. */
export const SLOTS = [
  { slot: 'app', key: (userId) => SAVE_PREFIX + userId },
  { slot: 'world', key: (userId) => SAVE_PREFIX + userId + '::world' },
  { slot: 'preop', key: (userId) => SAVE_PREFIX + userId + '::preop' },
];
const PREOP = SLOTS[2];

/** Gather the workstation's keys into the pre-op slot's key. Returns true when that changed what the slot holds. */
function gatherPreop(userId) {
  try {
    const blob = preop.collect(localStorage, userId), key = PREOP.key(userId), text = JSON.stringify(blob), had = localStorage.getItem(key);
    if (had === text) return false;
    if (had === null && !Object.keys(blob.plans).length && !Object.keys(blob.interviews).length && !blob.session) return false;      // nothing done yet: nothing to store
    localStorage.setItem(key, text); return true;
  } catch { return false; }
}
/** When a merged or newer pre-op object lands in the slot's key, write it out to the keys the workstation reads. */
sync.setLive('preop', {
  current() { const s = getSession(); return s ? preop.collect(localStorage, s.userId) : null; },
  adopt(data) { const s = getSession(); if (s) preop.apply(localStorage, data, s.userId); },
});
/**
 * Called on a timer by any page where pre-op work can change (core/preopWatch.js): if the workstation has written anything
 * since the last look, it is queued for the server like any other save. Returns true when something was queued.
 */
export function notePreop() {
  const session = getSession();
  if (!session) return false;
  if (!gatherPreop(session.userId)) return false;
  if (session.token) sync.queuePush(session.userId, 'preop', PREOP.key(session.userId), session.token);
  return true;
}

/**
 * Hash a password using SHA-256. Local mode only — the server never sees this, and uses PBKDF2 instead.
 */
async function hashPassword(password) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Get all registered users.
 */
function getUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY)) || {};
  } catch (e) {
    return {};
  }
}

/**
 * Save users registry.
 */
function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

/**
 * Register a new user. Returns { success, error }.
 */
export async function registerUser(username, password) {
  const trimmed = username.trim();
  if (!trimmed || trimmed.length < 2) {
    return { success: false, error: 'Username must be at least 2 characters.' };
  }
  if (!password || password.length < 4) {
    return { success: false, error: 'Password must be at least 4 characters.' };
  }

  // With a server present the account belongs to it, so it exists for every device at once.
  const remote = await sync.remoteRegister(trimmed, password);
  if (remote.ok) {
    setSession(trimmed.toLowerCase(), remote.displayName, remote.token);
    _migrateLegacySave(trimmed.toLowerCase());
    await syncSession();
    return { success: true, displayName: remote.displayName, synced: true };
  }
  // A server that answered and said no (name taken, password too short) is the answer. Only an
  // unreachable server falls through to a browser-local account.
  if (!remote.offline) return { success: false, error: remote.error };

  const users = getUsers();
  const lowerUser = trimmed.toLowerCase();

  if (users[lowerUser]) {
    return { success: false, error: 'Username already taken.' };
  }

  const hash = await hashPassword(password);
  users[lowerUser] = {
    displayName: trimmed,
    passwordHash: hash,
    createdAt: Date.now(),
  };
  saveUsers(users);

  // Migrate legacy save data if it exists and this is the first user
  _migrateLegacySave(lowerUser);

  // Set session
  setSession(lowerUser, trimmed);

  return { success: true, displayName: trimmed };
}

/**
 * Login an existing user. Returns { success, error, displayName }.
 */
export async function loginUser(username, password) {
  const trimmed = username.trim();
  const lowerUser = trimmed.toLowerCase();

  const remote = await sync.remoteLogin(trimmed, password);
  if (remote.ok) {
    setSession(lowerUser, remote.displayName, remote.token);
    await syncSession();
    return { success: true, displayName: remote.displayName, synced: true };
  }
  if (!remote.offline) return { success: false, error: remote.error };

  const users = getUsers();

  if (!users[lowerUser]) {
    return { success: false, error: 'User not found. Register first.' };
  }

  const hash = await hashPassword(password);
  if (users[lowerUser].passwordHash !== hash) {
    return { success: false, error: 'Incorrect password.' };
  }

  setSession(lowerUser, users[lowerUser].displayName);
  return { success: true, displayName: users[lowerUser].displayName };
}

/**
 * Set the current session. token is present only for a synced account.
 */
function setSession(userId, displayName, token = null) {
  const s = { userId, displayName };
  if (token) s.token = token;
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

/**
 * Get the current session (or null).
 */
export function getSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY)) || null;
  } catch (e) {
    return null;
  }
}

/** True when this session's progress is being kept on the server rather than only in this browser. */
export const isSynced = () => !!(getSession() || {}).token;

/**
 * Bring both save slots into line with the server, then leave the result in localStorage for the apps to
 * load as usual. Awaited by loginUser/registerUser so the app never reads a save that is about to change
 * under it. Returns a per-slot report, or null when there is nothing to sync.
 */
export async function syncSession({ running = false } = {}) {
  const session = getSession();
  if (!session || !session.token) return null;
  await sync.ensureAssetCookie(session.token);      // gated asset files need the cookie (server/gated.mjs); a no-op when the gate is off
  const out = {};
  for (const { slot, key } of SLOTS) {
    try {
      // The pre-op slot's key is a gathered copy of the workstation's keys: gather before asking, so work done since the
      // last look counts as unsent, and write the settled result back out to those keys afterwards.
      if (slot === 'preop' && gatherPreop(session.userId)) sync.markDirty(session.userId, 'preop');
      const r = await sync.pullSlot(session.userId, slot, key(session.userId), session.token, { running });
      out[slot] = r;
      if (slot === 'preop' && r && (r.source === 'server' || r.source === 'merged')) { try { preop.apply(localStorage, JSON.parse(localStorage.getItem(key(session.userId))), session.userId); } catch { /* nothing stored */ } }
      // The token was rejected: the account is gone or the token expired. Drop it and carry on
      // browser-local rather than leaving the app signed in to a server that disowns it.
      if (r && r.unauthorized) { delete session.token; localStorage.setItem(SESSION_KEY, JSON.stringify(session)); return out; }
    } catch (e) {
      out[slot] = { source: 'offline' };
    }
  }
  return out;
}

/**
 * The page is being looked at again (the tab came back, the window got focus). Another device may have saved since, so ask
 * before anything here is sent: what it recorded is brought in, and the page is told (onBehind). Never more often than
 * every few seconds, and never two at once.
 */
let catching = null, caughtAt = 0;
export function catchUp({ minGap = 4000 } = {}) {
  if (catching) return catching;
  if (!isSynced() || Date.now() - caughtAt < minGap) return Promise.resolve(null);
  caughtAt = Date.now();
  catching = syncSession({ running: true }).catch(() => null).finally(() => { catching = null; });
  return catching;
}

/** Hand the sync layer the page's in-memory copy of a slot: see sync.setLive. */
export const setLive = (slot, hook) => sync.setLive(slot, hook);
/** Be told when this browser's copy was behind another device's: fn({ slot, behind, arrivals, text, source }). */
export const onBehind = (fn) => sync.onNotice(fn);

/**
 * Called by the apps' save paths right after they write localStorage. Debounced, non-blocking, and a
 * no-op in local mode.
 */
export function noteSaved(slot) {
  const session = getSession();
  if (!session || !session.token) return;
  const entry = SLOTS.find((s) => s.slot === slot);
  if (!entry) return;
  sync.queuePush(session.userId, slot, entry.key(session.userId), session.token);
}

/** Send anything still queued before the page goes away. */
export function flushSaves() {
  const session = getSession();
  if (!session || !session.token) return;
  for (const { slot, key } of SLOTS) sync.flushNow(session.userId, slot, key(session.userId), session.token);
}

/**
 * Log out. The save stays in this browser for the next sign-in, as it always did.
 */
export function logout() {
  const session = getSession();
  if (session && session.token) {
    flushSaves();
    sync.remoteLogout(session.token);
  }
  localStorage.removeItem(SESSION_KEY);
}

/**
 * Sign out of a computer other people use. Everything unsent is sent first and the answer waited for; then this account's
 * saves and pre-op work (care plans, interviews, chart ticks) are cleared from this browser, so the next student does not
 * find them.
 *
 * It is cleared only when the server is known to hold it. With no server behind the page, or when the send failed, it is
 * left in place under this user's own keys: nobody else is shown it (the keys carry the user id), and removing the only
 * copy would be worse than leaving it. Returns { sent, cleared }.
 */
export async function signOut() {
  const session = getSession();
  let sent = false, cleared = [];
  if (session && session.token) {
    gatherPreop(session.userId) && sync.markDirty(session.userId, 'preop');
    sent = true;
    for (const { slot, key } of SLOTS) {
      try { const r = await sync.pushNow(session.userId, slot, key(session.userId), session.token); if (!r.ok && !r.empty) sent = false; }
      catch { sent = false; }
    }
    if (sent) {
      // The server holds all of it, so none of it stays here: the pre-op work (which, once a plan is graded, carries the
      // patient's answer key), the world save (character, exam sittings, decisions), the classic app's save, and the sync
      // notes and set-aside copies. The next sign-in brings everything back from the server.
      cleared = preop.clear(localStorage, session.userId);
      for (const { key } of SLOTS) { try { localStorage.removeItem(key(session.userId)); cleared.push(key(session.userId)); } catch { /* storage blocked */ } }
      cleared.push(...sync.forgetUser(session.userId));
    }
    await sync.remoteLogout(session.token);
  } else {
    cleared = preop.clear(localStorage, null);      // nobody's keys from before they carried a user
  }
  localStorage.removeItem(SESSION_KEY);
  return { sent, cleared: cleared.length };
}

/**
 * Get the localStorage key for the current user's save data.
 */
export function getUserSaveKey() {
  const session = getSession();
  if (!session) return LEGACY_SAVE_KEY; // fallback
  return SAVE_PREFIX + session.userId;
}

/**
 * Migrate legacy save data (if any) to the first registered user.
 */
function _migrateLegacySave(userId) {
  const legacyRaw = localStorage.getItem(LEGACY_SAVE_KEY);
  if (!legacyRaw) return;

  const userKey = SAVE_PREFIX + userId;
  // Only migrate if user has no existing save
  if (!localStorage.getItem(userKey)) {
    localStorage.setItem(userKey, legacyRaw);
    console.log('[AUTH] Migrated legacy save data to user:', userId);
  }
}

/**
 * Check if any users are registered. Local mode only; with a server the answer is not this browser's
 * to give, which is the point of having one.
 */
export function hasRegisteredUsers() {
  return Object.keys(getUsers()).length > 0;
}

/** Saves this browser set aside when another device's copy won. For recovery by hand, not automatic. */
export function recoverableSaves() {
  const session = getSession();
  return session ? sync.listRecoverable(session.userId) : [];
}

// Expose getUserSaveKey globally so legacy (non-module) scripts can use it
window._getUserSaveKey = getUserSaveKey;

// Ask once, early, whether there is a server here. The sign-in screen uses the answer to say truthfully
// whether an account will follow the person to another device.
export const syncAvailable = () => sync.probe();
