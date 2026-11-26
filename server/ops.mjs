// ops.mjs: the parts of the server that exist for running it somewhere other than one desk.
//
//   instanceInfo()      which instance this is (live or staging) and which content set it serves, for /api/sync/health
//   staticDenied()      paths inside the root that are never sent to a browser (server code, tools, notes)
//   createThrottle()    per-client limits on sign-in and account creation, on top of the per-username lockout in store.mjs
//   registrationMode()  open (anyone who can reach the page can create an account) or closed (accounts are made by the operator)
//   openDeviceTests()   where the device-test page's results are written: <data>/device-tests/*.json
//
// Zero dependencies, like the rest of the server. Everything here is driven by environment variables so that the
// same commit can run as the live instance and as staging without a code difference.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

// ---------------------------------------------------------------- which instance, which content

/**
 * The content set is what the static half is serving:
 *   "checkout"      the whole repository checkout (everything that is not denied below)
 *   "pilot-export"  a folder built by tools/pilot_export.mjs that holds only the files cleared for the pilot
 * It is read from OVERLORD_CONTENT_SET when the deploy states it, otherwise detected: an export folder has no .git and
 * carries a manifest (PILOT_EXPORT.json or pilot-export.json) at its top.
 */
/** Demonstration exam forms (questions not yet faculty-reviewed) switched on for THIS INSTANCE by its operator, without
 *  touching the build: OVERLORD_ALLOW_DEMO_EXAM=1 (the staging deploy's -DemoExam on). server/exam.mjs reads the same
 *  variable; pilotFlagsFor() is what the page is told, so the page and the server agree. */
export const demoExamOn = (env = process.env) => env.OVERLORD_ALLOW_DEMO_EXAM === '1';

/** data/world/pilot.json as this instance serves it: the file's own flags, with allowDemoExam switched on when the
 *  operator switched it on for the instance. contentSet is never changed. Returns null when there is nothing to change. */
export function pilotFlagsFor(fileText, env = process.env) {
  if (!demoExamOn(env)) return null;
  let j; try { j = JSON.parse(fileText); } catch { return null; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  return JSON.stringify({ ...j, allowDemoExam: true, allowDemoExamSetBy: 'this server instance (operator switch), not the build' }, null, 1) + '\n';
}

export function instanceInfo(root, env = process.env) {
  let manifest = null;
  for (const name of ['PILOT_EXPORT.json', 'pilot-export.json']) {
    try { manifest = JSON.parse(readFileSync(join(root, name), 'utf8')); break; } catch { /* not an export */ }
  }
  const stated = (env.OVERLORD_CONTENT_SET || '').trim();
  const set = stated || (manifest ? 'pilot-export' : 'checkout');
  const content = { set, root: existsSync(join(root, '.git')) ? 'git checkout' : 'folder' };
  if (manifest && typeof manifest === 'object') {
    // Only a few plain facts from the manifest; never the whole thing (it may list file paths).
    for (const k of ['commit', 'builtAt', 'files', 'fileCount', 'denied', 'deniedCount', 'heldBack', 'manifestSha256']) {
      const v = manifest[k];
      if (typeof v === 'string' || typeof v === 'number') content[k] = v;
      else if (Array.isArray(v)) content[k + 'Count'] = v.length;
    }
  }
  return {
    instance: (env.OVERLORD_INSTANCE || '').trim() || 'live',
    content,
    registration: registrationMode(env),
    deviceTests: env.OVERLORD_DEVICE_TESTS === '1',
    demoExam: demoExamOn(env),
  };
}

// ---------------------------------------------------------------- what the static half never sends

// Top-level directories that hold server code, build tools and working notes. None of them is loaded by any page
// (checked 2026-11-23: no href, src, import or fetch in the app points into them). The pilot export is the real
// boundary for licensed content (roadmap R7); this list is the floor that holds even when the whole checkout is served.
const DENY_TOP_DIRS = new Set(['server', 'tools', 'docs', 'scripts', 'analysis', 'api']);
const DENY_TOP_FILES = new Set(['version', 'package.json', 'package-lock.json', 'vercel.json']);
const DENY_ANY_SEGMENT = new Set(['node_modules', 'test', 'tests', '__pycache__']);

/** True when a decoded URL path must not be served. Case-insensitive, because the box's filesystem is. */
export function staticDenied(urlPath, env = process.env) {
  if ((env.OVERLORD_STATIC_DENY || '').trim() === 'off') return false;
  const segs = String(urlPath).split(/[\\/]+/).filter(Boolean).map((s) => s.toLowerCase());
  if (!segs.length) return false;
  if (DENY_TOP_DIRS.has(segs[0])) return true;
  if (segs.length === 1 && (DENY_TOP_FILES.has(segs[0]) || segs[0].endsWith('.md'))) return true;
  // Faculty answer keys are released through /api/pilot/key, never as files (server/pilot.mjs). And the export's own
  // manifest lists every file and every pending item; it is for the operator, on disk.
  if (segs.includes('answer-keys')) return true;
  if (segs.length === 1 && /^pilot[_-]export.*\.json$/.test(segs[0])) return true;
  // Windows resolves "server." and "server " to "server", and "x::$DATA" to x. Refuse anything shaped like that.
  if (segs.some((s) => DENY_ANY_SEGMENT.has(s) || /[. ]$/.test(s) || s.includes(':'))) return true;
  return false;
}

// ---------------------------------------------------------------- sign-in limits per client

export const registrationMode = (env = process.env) =>
  ((env.OVERLORD_REGISTRATION || 'open').trim().toLowerCase() === 'closed' ? 'closed' : 'open');

/**
 * The address a request came from. Behind a local reverse proxy (Tailscale Funnel or Serve forward to 127.0.0.1) every
 * request arrives from loopback, so the forwarded address is used instead — but only when the socket really is
 * loopback and OVERLORD_TRUST_PROXY=1, because the header is otherwise something any client can type.
 */
export function clientAddress(req, env = process.env) {
  const sock = (req.socket && req.socket.remoteAddress) || 'unknown';
  const loopback = sock === '127.0.0.1' || sock === '::1' || sock === '::ffff:127.0.0.1';
  if (loopback && env.OVERLORD_TRUST_PROXY === '1') {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (fwd) return fwd.slice(0, 64);
  }
  return sock;
}

export const LIMITS = {
  // Sized for a class behind one address (a campus network, or every student arriving through one Funnel proxy):
  // twenty people mistyping a password a few times each must not lock the room out. One username is still locked
  // after 10 failures (store.mjs), and each guess costs 210,000 PBKDF2 rounds.
  LOGIN_FAIL_MAX: 60,                 // failed sign-ins from one address ...
  LOGIN_FAIL_WINDOW: 15 * 60000,      // ... in 15 minutes, across all usernames, before that address is refused
  REGISTER_MAX: 40,                   // accounts created from one address ...
  REGISTER_WINDOW: 60 * 60000,        // ... in an hour
  DEVICE_TEST_MAX: 30,                // device-test results from one account per hour
  DEVICE_TEST_WINDOW: 60 * 60000,
  DEVICE_TEST_BYTES: 256 * 1024,
};

/** A fixed-window counter per key, in memory. A restart clears it; that is not a weakness worth a file. */
export function createThrottle({ max, windowMs, now = () => Date.now() }) {
  const hits = new Map();
  const live = (key) => {
    const h = hits.get(key);
    if (!h) return null;
    if (now() - h.first > windowMs) { hits.delete(key); return null; }
    return h;
  };
  return {
    /** Seconds until the key may try again, or 0 when it is not blocked. */
    blockedFor(key) {
      const h = live(key);
      return h && h.n >= max ? Math.max(1, Math.ceil((h.first + windowMs - now()) / 1000)) : 0;
    },
    note(key) {
      const h = live(key);
      if (h) h.n++; else hits.set(key, { n: 1, first: now() });
      if (hits.size > 5000) for (const k of hits.keys()) { live(k); if (hits.size <= 4000) break; }   // bound the map
    },
    clear(key) { hits.delete(key); },
    get size() { return hits.size; },
  };
}

// ---------------------------------------------------------------- device-test results

/**
 * Results posted by world/device-test.html. One JSON file per result under <data>/device-tests/, named by time and a
 * random id. The server stamps who sent it, when, from which build and from what address; the report itself is stored
 * as sent (it is the tester's own device describing itself) after a size check. Nothing here is served back to
 * browsers except a count to the account that sent them.
 */
export function openDeviceTests(dataDir) {
  const dir = join(dataDir, 'device-tests');
  mkdirSync(dir, { recursive: true });
  const perUser = createThrottle({ max: LIMITS.DEVICE_TEST_MAX, windowMs: LIMITS.DEVICE_TEST_WINDOW });
  return {
    dir,
    save(who, report, meta) {
      if (!report || typeof report !== 'object' || Array.isArray(report)) return { ok: false, code: 400, error: 'The result must be a JSON object.' };
      const text = JSON.stringify({ receivedAt: new Date().toISOString(), userId: who.userId, displayName: who.displayName, ...meta, report });
      if (Buffer.byteLength(text) > LIMITS.DEVICE_TEST_BYTES) return { ok: false, code: 413, error: 'The result is too large.' };
      const wait = perUser.blockedFor(who.userId);
      if (wait) return { ok: false, code: 429, error: 'Too many results from this account. Try again later.', retryAfter: wait };
      perUser.note(who.userId);
      const id = `${new Date().toISOString().replace(/[:.]/g, '-')}_${randomBytes(4).toString('hex')}`;
      const file = join(dir, `${id}.json`);
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, text, 'utf8');
      renameSync(tmp, file);
      return { ok: true, id };
    },
    count() { try { return readdirSync(dir).filter((f) => f.endsWith('.json')).length; } catch { return 0; } },
  };
}
