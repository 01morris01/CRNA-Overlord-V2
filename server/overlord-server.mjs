// overlord-server.mjs: serves the institute, and keeps progress for the people walking around in it.
//
// Two halves:
//   static    the checkout, read-only, refusing anything that escapes the root or starts with a dot
//   /api/sync accounts and save slots, so the same person on a phone is the same person
//
// Zero dependencies, so it can run anywhere Node runs with nothing installed.
//
// Environment:
//   OVERLORD_ROOT        the checkout to serve            (default: the parent of this file's directory)
//   OVERLORD_DATA        where accounts and saves live    (default: <root>/../overlord-data)
//   OVERLORD_PORT        HTTP port                        (default: 8800)
//   OVERLORD_HTTPS_PORT  HTTPS port, when a cert is given (default: 8801)
//   OVERLORD_TLS_CERT    PEM certificate chain, the DEFAULT one  (optional)
//   OVERLORD_TLS_KEY     its private key                          (optional)
//   OVERLORD_TLS_TAILNET_CERT / _TAILNET_KEY   served instead when the client asks for a *.ts.net name
//   OVERLORD_COMMIT / OVERLORD_BRANCH   last-resort version reporting when there is no .git and no VERSION file
//   OVERLORD_INSTANCE    a name for this instance, reported on /api/sync/health ("staging"; default "live")
//   OVERLORD_CONTENT_SET what the root is: "checkout" or "pilot-export" (default: detected, see ops.mjs)
//   OVERLORD_REGISTRATION  "open" (default) or "closed": closed refuses new accounts, the operator creates them
//   OVERLORD_TRUST_PROXY   "1" when a local reverse proxy (Tailscale Funnel/Serve) is in front, so limits use the forwarded address
//   OVERLORD_DEVICE_TESTS  "1" to accept device-test results (POST /api/device-test/result, signed in) into <data>/device-tests
//   OVERLORD_GATED_ASSETS  "1" to send cast, patient, garment and narration files only to a signed-in session (server/gated.mjs; default off)
//   OVERLORD_GATED_PATHS   comma-separated /assets/.../ folders to gate instead of the default list
//   OVERLORD_REVIEW_CONTAINER "1" (with the gate on) to offer /assets/review/ files only inside a per-session encrypted container
//   OVERLORD_STATIC_DENY   "off" to serve server/, tools/, docs/ and the rest of the deny list in ops.mjs (default: denied)
//   OVERLORD_PATIENT_MODEL  set to "ollama" to turn on the local AI patient (server/features.mjs). Off by default.
//   OVERLORD_OLLAMA_URL     where Ollama listens           (default: http://192.168.1.78:11434)
//   OVERLORD_OLLAMA_MODEL   the model it is asked for      (default: qwen2.5:7b)
//
// A password crossing a LAN in clear text is a password anyone on that LAN can read, so point
// OVERLORD_TLS_* at a real certificate wherever one exists. Over Tailscale the tunnel is already
// encrypted; over the bare LAN it is not.
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { createReadStream, statSync, existsSync, realpathSync, readFileSync } from 'node:fs';
import { createBrotliCompress, createGzip, constants as zlibConstants } from 'node:zlib';
import { join, extname, normalize, sep, dirname, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openStore, openWorldStore } from './store.mjs';
import { openPilot, TOMBSTONE_SW } from './pilot.mjs';
import { isPrivate, bannerText, cookieToken, sessionCookie, clearCookie, isLanAddress, signInPage, htmlWithBanner } from './private.mjs';
import { openExam } from './exam.mjs';
import { gatedOn, reviewOn, isGated, isReviewPath, reviewName, newSecret, reviewKey, seal, secureIf, GATED_HEADERS, REVIEW_PREFIX } from './gated.mjs';
import { pilotFlagsFor } from './ops.mjs';
import { instanceInfo, staticDenied, createThrottle, clientAddress, registrationMode, openDeviceTests, LIMITS } from './ops.mjs';
import { createFeatures, featuresFromEnv } from './features.mjs';
import { reviewersFrom, reviewGet } from './review.mjs';
import { openXrDiag } from './xrdiag.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = realpathSync(process.env.OVERLORD_ROOT || join(HERE, '..'));
const DATA = process.env.OVERLORD_DATA || join(ROOT, '..', 'overlord-data');
const PORT = Number(process.env.OVERLORD_PORT || 8800);
const HTTPS_PORT = Number(process.env.OVERLORD_HTTPS_PORT || 8801);
const MAX_BODY = 5 * 1024 * 1024;

// ---- which version is actually running -------------------------------------
// A liveness check cannot tell a current world from a world that was rolled
// back a month ago, which is how a bad deploy stays invisible. The process
// reads the commit it was started from, once, and reports it on
// /api/sync/health, so a deploy can assert that the server now answering is
// the version it meant to ship.
//
// Ground truth is the checkout's own .git, because that is what the static
// half is serving. VERSION is the fallback for a deploy that strips .git, and
// OVERLORD_COMMIT the last resort for running from somewhere else entirely.
function readGitHead(root) {
  // In a linked worktree .git is a file ("gitdir: <path>") and the refs live in the main repository
  // (named by the worktree's "commondir" file). Without following both, a server started from a
  // worktree reports no commit at all.
  let gitDir = join(root, '.git'), common = gitDir;
  if (statSync(gitDir).isFile()) {
    const m = readFileSync(gitDir, 'utf8').match(/^gitdir:\s*(.+)$/m);
    if (!m) return { commit: null, branch: null };
    gitDir = isAbsolute(m[1].trim()) ? m[1].trim() : join(root, m[1].trim());
    common = gitDir;
    try { const c = readFileSync(join(gitDir, 'commondir'), 'utf8').trim(); common = isAbsolute(c) ? c : join(gitDir, c); } catch { /* not a worktree */ }
  }
  const head = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim();
  if (!head.startsWith('ref: ')) return { commit: head, branch: null };
  const ref = head.slice(5).trim();
  const branch = ref.replace(/^refs\/heads\//, '');
  try {
    return { commit: readFileSync(join(common, ref), 'utf8').trim(), branch };
  } catch {
    // A fresh clone packs its refs, so refs/heads/<name> may not exist as a file.
    const packed = readFileSync(join(common, 'packed-refs'), 'utf8');
    for (const line of packed.split(/\r?\n/)) {
      const m = line.match(/^([0-9a-f]{40})\s+(.+)$/);
      if (m && m[2].trim() === ref) return { commit: m[1], branch };
    }
    return { commit: null, branch };
  }
}
const VERSION = (() => {
  const sha = (v) => (typeof v === 'string' && /^[0-9a-f]{7,40}$/.test(v.trim()) ? v.trim() : null);
  let commit = null, branch = null;
  try { const g = readGitHead(ROOT); commit = sha(g.commit); branch = g.branch; } catch { /* no .git */ }
  if (!commit) { try { commit = sha(readFileSync(join(ROOT, 'VERSION'), 'utf8')); } catch { /* none */ } }
  if (!commit) commit = sha(process.env.OVERLORD_COMMIT);
  if (!branch) branch = (process.env.OVERLORD_BRANCH || '').trim() || null;
  return { commit, branch, started: new Date().toISOString() };
})();


const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.hdr': 'image/vnd.radiance', '.ktx2': 'image/ktx2', '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.npy': 'application/octet-stream',
  '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};

/**
 * Which certificate answers which name.
 *
 * SNICallback runs only when the client sends a server name. A client opening https://<ip>:<port> sends
 * none, because SNI cannot carry an IP literal, and gets the default context instead. So the default has
 * to be the certificate for the LAN address, with the tailnet certificate as the named case. Getting this
 * the wrong way round presents a .ts.net certificate to every browser on the LAN, which warns every time
 * — and it looks correct until someone actually opens the LAN address in a browser.
 */
export const isTailnetName = (servername) => !!servername && servername.endsWith('.ts.net');

export function tlsPlan({ cert, key, tailnetCert, tailnetKey }) {
  if (!cert || !key) return null;
  const haveTailnet = !!(tailnetCert && tailnetKey);
  return {
    default: { cert, key },                                   // every no-SNI connection, i.e. every bare IP
    tailnet: haveTailnet ? { cert: tailnetCert, key: tailnetKey } : null,
    for: (servername) => (haveTailnet && isTailnetName(servername)
      ? { cert: tailnetCert, key: tailnetKey }
      : { cert, key }),
  };
}

export function createHandler(store, { root = ROOT, worldStore = null, deviceTests = null, pilot = null, exam = null, env = process.env, features = null, xrDiag = null } = {}) {
  const feature = createFeatures(features || {});
  const info = instanceInfo(root, env);
  // Per-address limits. The per-username lockout in store.mjs stops guessing one account; these stop one client
  // walking through many usernames, or filling the disk with accounts.
  const loginFails = createThrottle({ max: LIMITS.LOGIN_FAIL_MAX, windowMs: LIMITS.LOGIN_FAIL_WINDOW });
  const registrations = createThrottle({ max: LIMITS.REGISTER_MAX, windowMs: LIMITS.REGISTER_WINDOW });
  const tooMany = (res, wait) => {
    res.writeHead(429, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': String(wait) });
    res.end(JSON.stringify({ ok: false, error: 'Too many attempts. Wait a few minutes.' }));
  };
  const send = (res, code, obj) => {
    const body = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(body);
  };

  const readBody = (req) => new Promise((ok, no) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { no(Object.assign(new Error('too large'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return ok({});
      try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { no(Object.assign(new Error('bad json'), { code: 400 })); }
    });
    req.on('error', no);
  });

  const reviewSecret = newSecret();      // review-container keys are good for one session on this running process (server/gated.mjs)
  const bearer = (req) => {
    const h = req.headers.authorization || '';
    return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
  };

  async function api(req, res, path, url) {
    // ---- what this server has and has not: the AI patient, the AI reviewer, the cast voices (server/features.mjs) ----
    if (path === '/api/features' || path === '/api/tts' || path === '/api/sim-operator' || path === '/api/patient-chat') {
      if (await feature(req, res, path, { who: store.whoIs(bearer(req)), readBody, send })) return;
    }
    // Nothing else lives under /api/ on this server. (The files in the checkout's api/ folder are the hosted deployment's functions; they are not served.)
    if (!path.startsWith('/api/sync') && !path.startsWith('/api/world') && !path.startsWith('/api/device-test') && !path.startsWith('/api/xr-diag') && !path.startsWith('/api/pilot') && !path.startsWith('/api/exam') && !path.startsWith('/api/review/') && !(path.startsWith('/api/assets/') && gatedOn(env))) { res.writeHead(404); return res.end('not found'); }
    // ---- open routes ----
    if (path === '/api/sync/health' && req.method === 'GET') {
      return send(res, 200, { ok: true, sync: true, users: store.userCount,
                             commit: VERSION.commit, branch: VERSION.branch,
                             started: VERSION.started,
                             instance: info.instance, content: info.content,
                             registration: info.registration, deviceTests: !!(deviceTests && info.deviceTests), demoExam: info.demoExam,
                             gatedAssets: gatedOn(env), reviewContainer: reviewOn(env) });
    }

    if ((path === '/api/sync/register' || path === '/api/sync/login') && req.method === 'POST') {
      let body;
      try { body = await readBody(req); }
      catch (e) { return send(res, e.code || 400, { ok: false, error: 'Could not read the request.' }); }
      const from = clientAddress(req, env);
      const isRegister = path.endsWith('register');
      if (isRegister && registrationMode(env) === 'closed') {
        return send(res, 403, { ok: false, error: 'New accounts are not open here. Ask the person running the pilot for one.' });
      }
      const wait = isRegister ? registrations.blockedFor(from) : loginFails.blockedFor(from);
      if (wait) return tooMany(res, wait);
      const r = isRegister
        ? await store.register(body.username, body.password)
        : await store.login(body.username, body.password);
      if (!r.ok) {
        if (!isRegister && r.code === 401) loginFails.note(from);
        if (r.code === 429) { res.setHeader('retry-after', '900'); }
        return send(res, r.code, { ok: false, error: r.error });
      }
      if (isRegister) registrations.note(from);
      if (isPrivate(env) || gatedOn(env)) res.setHeader('set-cookie', secureIf(sessionCookie(r.token), req));      // pages and models are fetched without a bearer token; the cookie carries the session for those
      return send(res, 200, { ok: true, token: r.token, displayName: r.displayName });
    }

    // ---- /api/review/* — draft material for named reviewer accounts only (review.mjs); answers 401/403 itself ----
    if (path.startsWith('/api/review/')) {
      if (req.method !== 'GET') return send(res, 405, { ok: false, error: 'Method not allowed.' });
      const r = reviewGet(path.slice('/api/review/'.length), store.whoIs(bearer(req)), reviewersFrom(store.dir || null, env));
      res.setHeader('cache-control', 'no-store'); return send(res, r.code, r.body);
    }

    // ---- everything below needs a token ----
    const who = store.whoIs(bearer(req));
    if (!who) return send(res, 401, { ok: false, error: 'Sign in again.' });

    if (path === '/api/sync/me' && req.method === 'GET') {
      return send(res, 200, { ok: true, displayName: who.displayName });
    }

    if (path === '/api/sync/logout' && req.method === 'POST') {
      store.revoke(bearer(req));
      if (gatedOn(env)) res.setHeader('set-cookie', clearCookie());
      return send(res, 200, { ok: true });
    }
    // A session signed in before the gate was switched on has a token and no cookie: the page asks once (core/sync.js).
    if (path === '/api/sync/cookie' && req.method === 'POST' && gatedOn(env)) {
      res.setHeader('set-cookie', secureIf(sessionCookie(bearer(req)), req));
      return send(res, 200, { ok: true });
    }
    if (path === '/api/assets/review-key' && req.method === 'GET') {
      if (!reviewOn(env)) return send(res, 404, { ok: false, error: 'No such endpoint.' });
      return send(res, 200, { ok: true, alg: 'AES-CTR', length: 128, key: reviewKey(reviewSecret, bearer(req)).toString('base64') });
    }
    if (path === '/api/assets/review' && req.method === 'GET') {
      const name = reviewOn(env) ? reviewName(url.searchParams.get('f')) : null;
      if (!name) return send(res, 404, { ok: false, error: 'not found' });
      const file = normalize(join(root, REVIEW_PREFIX, name)), base = normalize(join(root, REVIEW_PREFIX));
      let real; try { real = realpathSync(file); } catch { real = null; }
      if (!real || !real.startsWith(realpathSync(root) + sep) || !file.startsWith(base) || !statSync(real).isFile()) return send(res, 404, { ok: false, error: 'not found' });
      res.writeHead(200, { 'content-type': 'application/octet-stream', ...GATED_HEADERS });
      return res.end(seal(readFileSync(real), reviewKey(reviewSecret, bearer(req))));
    }

    if (path === '/api/sync/save') {
      const slot = url.searchParams.get('slot');
      if (!store.isSlot(slot)) return send(res, 400, { ok: false, error: 'Unknown save slot.' });

      if (req.method === 'GET') {
        const cur = store.read(who.userId, slot);
        // ?have=N: the caller already holds revision N and only wants to know whether anything moved (asked on every
        // return to the tab, so it must be cheap). The blob is left out when it has not.
        const have = url.searchParams.get('have');
        if (have !== null && Number(have) === cur.rev) return send(res, 200, { ok: true, slot, rev: cur.rev, updatedAt: cur.updatedAt, unchanged: true });
        return send(res, 200, { ok: true, slot, rev: cur.rev, updatedAt: cur.updatedAt, data: cur.data });
      }
      if (req.method === 'PUT') {
        let body;
        try { body = await readBody(req); }
        catch (e) { return send(res, e.code || 400, { ok: false, error: 'Could not read the request.' }); }
        if (!Number.isInteger(body.baseRev) || body.baseRev < 0) {
          return send(res, 400, { ok: false, error: 'baseRev must be a whole number.' });
        }
        const r = store.write(who.userId, slot, body.baseRev, body.data);
        if (!r.ok) return send(res, r.code, { ok: false, error: r.error, server: r.server });
        // Recompute standing from the world save every time it is written successfully (from the merged copy, when the
        // write was behind and was merged: that is what is stored).
        if (slot === 'world' && worldStore) {
          try { worldStore.standingRecompute(who.userId, who.displayName, r.merged ? r.data : body.data); }
          catch (e) { console.error('[overlord] standing recompute failed', e.message); }   // never fail a save that was stored
        }
        if (r.merged) return send(res, 200, { ok: true, slot, rev: r.rev, updatedAt: r.updatedAt, merged: true, behind: r.behind, data: r.data });
        return send(res, 200, { ok: true, slot, rev: r.rev, updatedAt: r.updatedAt });
      }
      return send(res, 405, { ok: false, error: 'Method not allowed.' });
    }

    // ---- /api/pilot/* — answer keys, released per student and per patient after a plan is on record ----
    if (path.startsWith('/api/pilot')) {
      if (!pilot || !pilot.keysAvailable) return send(res, 404, { ok: false, error: 'No such endpoint.' });
      const patient = url.searchParams.get('patient');
      if (path === '/api/pilot/plan' && req.method === 'POST') {
        let body;
        try { body = await readBody(req); }
        catch (e) { return send(res, e.code || 400, { ok: false, error: 'Could not read the request.' }); }
        const r = pilot.recordPlan(who, patient, body);
        if (!r.ok) return send(res, r.code, { ok: false, error: r.error });
        return send(res, 200, { ok: true, released: true, first: r.first, firstAt: r.firstAt });
      }
      if (path === '/api/pilot/key' && req.method === 'GET') {
        const r = pilot.key(who, patient);
        if (!r.ok) return send(res, r.code, { ok: false, error: r.error, released: false });
        return send(res, 200, { ok: true, released: true, releasedAt: r.releasedAt, key: r.key });
      }
      if (path === '/api/pilot/released' && req.method === 'GET') return send(res, 200, { ok: true, patients: pilot.released(who) });
      return send(res, 404, { ok: false, error: 'No such endpoint.' });
    }

    // ---- /api/exam/* — the in-game practice exam is scored here; keys and rationales leave only for a submitted sitting (exam.mjs) ----
    if (path.startsWith('/api/exam')) {
      if (!exam || !exam.available) return send(res, 404, { ok: false, error: 'No such endpoint.' });
      const out = (r) => send(res, r.ok ? 200 : r.code, r.ok ? r : (({ code, ...rest }) => rest)(r));
      if (req.method === 'POST' && ['/api/exam/start', '/api/exam/submit', '/api/exam/withdraw'].includes(path)) {
        let body;
        try { body = await readBody(req); }
        catch (e) { return send(res, e.code || 400, { ok: false, error: 'Could not read the request.' }); }
        return out(await (path.endsWith('start') ? exam.start(who, body || {}) : path.endsWith('submit') ? exam.submit(who, body) : exam.withdraw(who, body)));
      }
      if (req.method === 'GET' && path === '/api/exam/status') return out(await exam.status(who));
      if (req.method === 'GET' && path === '/api/exam/review') return out(await exam.review(who, url.searchParams.get('sitting')));
      if (req.method === 'GET' && path === '/api/exam/practice') return out(await exam.practice(who));
      if (req.method === 'GET' && path === '/api/exam/attempts') return send(res, 200, exam.attempts(who));
      return send(res, 404, { ok: false, error: 'No such endpoint.' });
    }

    // ---- /api/xr-diag/* — the XR diagnostics' session logs (server/xrdiag.mjs): signed in, each account reads only its own ----
    if (path.startsWith('/api/xr-diag')) {
      if (!xrDiag) return send(res, 404, { ok: false, error: 'No such endpoint.' });
      if (path === '/api/xr-diag/log' && req.method === 'POST') {
        let body;
        try { body = await readBody(req); }
        catch (e) { return send(res, e.code || 400, { ok: false, error: 'Could not read the request.' }); }
        const r = xrDiag.save(who, body, { from: clientAddress(req, env), userAgent: String(req.headers['user-agent'] || '').slice(0, 400), commit: VERSION.commit, branch: VERSION.branch, instance: info.instance });
        if (!r.ok) { if (r.retryAfter) res.setHeader('retry-after', String(r.retryAfter)); return send(res, r.code, { ok: false, error: r.error }); }
        return send(res, 201, { ok: true, id: r.id, code: r.code, bytes: r.bytes });
      }
      if (path === '/api/xr-diag/log' && req.method === 'GET') {
        const r = xrDiag.read(who, url.searchParams.get('code'));
        return r ? send(res, 200, { ok: true, ...r }) : send(res, 404, { ok: false, error: 'No such log.' });
      }
      if (path === '/api/xr-diag/list' && req.method === 'GET') return send(res, 200, { ok: true, logs: xrDiag.list(who) });
      return send(res, 404, { ok: false, error: 'No such endpoint.' });
    }

    // ---- /api/device-test/* — only where the operator switched it on (staging) ----
    if (path.startsWith('/api/device-test')) {
      if (!deviceTests || !info.deviceTests) return send(res, 404, { ok: false, error: 'No such endpoint.' });
      if (path === '/api/device-test/result' && req.method === 'POST') {
        let body;
        try { body = await readBody(req); }
        catch (e) { return send(res, e.code || 400, { ok: false, error: 'Could not read the request.' }); }
        const r = deviceTests.save(who, body, {
          from: clientAddress(req, env), userAgent: String(req.headers['user-agent'] || '').slice(0, 400),
          commit: VERSION.commit, branch: VERSION.branch, instance: info.instance, contentSet: info.content.set,
        });
        if (!r.ok) { if (r.retryAfter) res.setHeader('retry-after', String(r.retryAfter)); return send(res, r.code, { ok: false, error: r.error }); }
        return send(res, 201, { ok: true, id: r.id });
      }
      return send(res, 404, { ok: false, error: 'No such endpoint.' });
    }

    // ---- /api/world/* — requires worldStore ----
    if (worldStore && path.startsWith('/api/world/')) {
      // GET /api/world/board — list all non-deleted notes
      if (path === '/api/world/board' && req.method === 'GET') {
        return send(res, 200, { ok: true, notes: worldStore.boardList() });
      }

      // POST /api/world/board — post a new note
      if (path === '/api/world/board' && req.method === 'POST') {
        let body;
        try { body = await readBody(req); }
        catch (e) { return send(res, e.code || 400, { ok: false, error: 'Could not read the request.' }); }
        const r = worldStore.boardPost(who.userId, who.displayName, body && body.text);
        if (!r.ok) return send(res, r.code, { ok: false, error: r.error });
        return send(res, 201, { ok: true, note: r.note });
      }

      // DELETE /api/world/board/:noteId — delete a note (own note only; server never parses who is "owner")
      const boardDeleteMatch = path.match(/^\/api\/world\/board\/([a-f0-9]{24})$/);
      if (boardDeleteMatch && req.method === 'DELETE') {
        const r = worldStore.boardDelete(boardDeleteMatch[1], who.userId);
        if (!r.ok) return send(res, r.code, { ok: false, error: r.error });
        return send(res, 200, { ok: true });
      }

      // GET /api/world/standing — all standing records (shared only)
      if (path === '/api/world/standing' && req.method === 'GET') {
        return send(res, 200, { ok: true, standing: worldStore.standingAll() });
      }

      // GET /api/world/standing/me — authenticated user's own standing record
      if (path === '/api/world/standing/me' && req.method === 'GET') {
        const record = worldStore.standingRead(who.userId);
        return send(res, 200, { ok: true, standing: record });
      }

      // GET /api/world/trail/:district — ghost trails for a district
      const trailMatch = path.match(/^\/api\/world\/trail\/([a-z0-9_-]{1,64})$/);
      if (trailMatch && req.method === 'GET') {
        return send(res, 200, { ok: true, trails: worldStore.trailsForDistrict(trailMatch[1]) });
      }

      // POST /api/world/trail/:district — append position samples for the signed-in user
      if (trailMatch && req.method === 'POST') {
        let body;
        try { body = await readBody(req); }
        catch (e) { return send(res, e.code || 400, { ok: false, error: 'Could not read the request.' }); }
        if (!body || !Array.isArray(body.samples)) return send(res, 400, { ok: false, error: 'samples must be an array.' });
        const r = worldStore.trailAppend(who.userId, trailMatch[1], body.samples);
        if (!r.ok) return send(res, r.code, { ok: false, error: r.error });
        return send(res, 200, { ok: true, count: r.count });
      }

      return send(res, 404, { ok: false, error: 'No such world endpoint.' });
    }

    return send(res, 404, { ok: false, error: 'No such endpoint.' });
  }

  return function handle(req, res) {
    let url;
    try { url = new URL(req.url, 'http://x'); }
    catch { res.writeHead(400); return res.end('bad path'); }

    let p;
    try { p = decodeURIComponent(url.pathname); }
    catch { res.writeHead(400); return res.end('bad path'); }

    // ---- an owner-only instance (private.mjs): no session, nothing ----
    if (isPrivate(env)) {
      if (env.OVERLORD_LAN_ONLY === '1' && !isLanAddress(req.socket && req.socket.remoteAddress)) { res.writeHead(403, { 'cache-control': 'no-store' }); return res.end('not from this network'); }
      const h = req.headers.authorization || '';
      const who = store.whoIs(h.startsWith('Bearer ') ? h.slice(7).trim() : null) || store.whoIs(cookieToken(req));
      const openApi = (p === '/api/sync/login' && req.method === 'POST');
      if (!who && !openApi) {
        if (p === '/api/sync/health') { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ ok: true, sync: true, private: true, registration: 'closed' })); }
        const wantsPage = req.method === 'GET' && !p.startsWith('/api/') && (p === '/' || p.endsWith('/') || p.endsWith('.html')) && String(req.headers.accept || '').includes('text/html');
        if (wantsPage) { res.writeHead(401, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'set-cookie': clearCookie() }); return res.end(signInPage(env)); }
        res.writeHead(401, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); return res.end(JSON.stringify({ ok: false, error: 'Sign in first.' }));
      }
    }

    if (p.startsWith('/api/')) {
      return api(req, res, p, url).catch((e) => {
        console.error('[overlord] api error', e);
        if (!res.headersSent) { res.writeHead(500, { 'content-type': 'application/json' }); }
        res.end(JSON.stringify({ ok: false, error: 'Server error.' }));
      });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end('method not allowed'); }
    // A pilot export has no offline worker. A browser that met an older build may still run that build's worker and hold
    // its cache, so /sw.js answers with one that removes them (see TOMBSTONE_SW). Clear-Site-Data "cache" also empties
    // the HTTP cache where the browser honors it (secure contexts); it does not touch localStorage.
    if (p === '/sw.js' && info.content.set === 'pilot-export' && env.OVERLORD_EXPORT_SW !== 'off' && !existsSync(join(root, 'sw.js'))) {      // 'off' exists only so tools/ops/cache_check.py can show the problem this solves
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store', 'clear-site-data': '"cache"', 'service-worker-allowed': '/' });
      return res.end(req.method === 'HEAD' ? undefined : TOMBSTONE_SW);
    }
    if (p === '/') p = '/world/index.html';

    // Resolve, then confirm the result is still inside the root. normalize() alone is not enough on
    // Windows, where a symlink or a junction could still point out of the tree.
    const target = normalize(join(root, p));
    if (target !== root && !target.startsWith(root + sep)) {
      res.writeHead(403); return res.end('outside root');
    }
    // Never serve the repository's own metadata or dotfiles. The repo is public, so .git/config holds no
    // secret today, but serving a .git tree over a network is a bad habit that stops being harmless the
    // moment a credential helper or a private remote appears in it.
    if (p.split('/').some((seg) => seg.startsWith('.'))) {
      res.writeHead(403); return res.end('forbidden');
    }
    // Server code, build tools and working notes are inside the root but are not part of what a browser needs.
    // 404, not 403: the answer should not say whether the file exists.
    if (staticDenied(p, env)) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end('not found'); }
    // Gated folders (server/gated.mjs): no session, 401; a review file is never sent raw; a folder is never listed.
    const gated = isGated(p, env);
    if (gated) {
      const hb = req.headers.authorization || '';
      const who = store.whoIs(cookieToken(req)) || store.whoIs(hb.startsWith('Bearer ') ? hb.slice(7).trim() : null);
      if (!who) { res.writeHead(401, { 'content-type': 'text/plain; charset=utf-8', ...GATED_HEADERS }); return res.end('sign in first'); }
      if (isReviewPath(p) || p.endsWith('/')) { res.writeHead(404, GATED_HEADERS); return res.end('not found'); }
    }
    if (!existsSync(target)) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end('not found'); }

    let real, st;
    try { real = realpathSync(target); st = statSync(real); }
    catch { res.writeHead(404); return res.end('not found'); }
    if (real !== root && !real.startsWith(root + sep)) {
      res.writeHead(403); return res.end('outside root');
    }
    // The pilot flags file, as this instance is configured: the operator may switch demonstration exam forms on for the
    // instance (ops.mjs pilotFlagsFor). The file on disk, and so the build, is not changed.
    if (p.toLowerCase() === '/data/world/pilot.json') {
      const over = pilotFlagsFor(readFileSync(real, 'utf8'), env);
      if (over) { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); return res.end(req.method === 'HEAD' ? undefined : over); }
    }
    if (st.isDirectory()) {
      if (gated) { res.writeHead(404, GATED_HEADERS); return res.end('not found'); }
      const idx = join(real, 'index.html');
      if (!existsSync(idx)) { res.writeHead(403); return res.end('no index'); }
      return sendFile(idx, res, req, env);
    }
    sendFile(real, res, req, env, gated);
  };
}

function sendFile(file, res, req, env = process.env, gated = false) {
  const t = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
  if (bannerText(env) && extname(file).toLowerCase() === '.html') {          // a labelled build says what it is on every page
    res.writeHead(200, { 'content-type': t, 'cache-control': isPrivate(env) ? 'no-store' : 'no-cache' });
    return res.end(req && req.method === 'HEAD' ? undefined : htmlWithBanner(file, env));
  }
  // 9 Dec 2026: an ordinary (not gated) file is sent with a validator and, where it shrinks, compressed. 'no-cache' stays: the browser asks every time, and a file that
  // has not changed is answered 304 with no body. Before this every load fetched every file whole, which over a relayed tailnet link (measured 0.43 MB/s) took minutes.
  const head = { 'content-type': t, ...(gated ? GATED_HEADERS : { 'cache-control': 'no-cache' }) }, plain = !gated;
  let st = null; if (plain) { try { st = statSync(file); } catch { st = null; } }
  if (st) { const tag = `W/"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"`; head.etag = tag; head['last-modified'] = st.mtime.toUTCString();
    const inm = req && req.headers && req.headers['if-none-match']; if (inm && String(inm).split(',').some((v) => v.trim() === tag)) { res.writeHead(304, head); return res.end(); } }
  const ae = String((req && req.headers && req.headers['accept-encoding']) || ''), zip = st && st.size > 1024 && SHRINKS.has(extname(file).toLowerCase()) ? (/\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : null) : null;
  if (zip) { head['content-encoding'] = zip; head.vary = 'Accept-Encoding'; } else if (st) head['content-length'] = String(st.size);
  res.writeHead(200, head);
  if (req && req.method === 'HEAD') return res.end();
  const src = createReadStream(file).on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
  if (zip) src.pipe(zip === 'br' ? createBrotliCompress({ params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } }) : createGzip({ level: 5 })).pipe(res); else src.pipe(res);
}
const SHRINKS = new Set(['.js', '.mjs', '.json', '.css', '.html', '.svg', '.txt', '.md', '.glb', '.gltf', '.bin', '.obj', '.wasm', '.map']);      // file kinds worth compressing on the way out (measured: the institute model to 45%, a figure to 74%)

/** Start the server(s). Exported so the tests can run one on an ephemeral port. */
export function start({ port = PORT, httpsPort = HTTPS_PORT, data = DATA, root = ROOT,
  cert = process.env.OVERLORD_TLS_CERT, key = process.env.OVERLORD_TLS_KEY, env = process.env, features = featuresFromEnv(env) } = {}) {
  const store = openStore(data);
  const worldStore = openWorldStore(data);
  const deviceTests = env.OVERLORD_DEVICE_TESTS === '1' ? openDeviceTests(data) : null;
  const xrDiag = env.OVERLORD_XR_DIAG === '0' ? null : openXrDiag(data);
  const pilot = openPilot(data, { root, env });
  const exam = openExam(data, { root, env, readSave: (userId) => store.read(userId, 'world').data });      // eligibility is judged from the save the server holds
  const handle = createHandler(store, { root, worldStore, deviceTests, pilot, exam, env, features, xrDiag });
  if (features && features.patientModel) console.log(`[overlord]   AI patient: local model ${features.patientModel.model} at ${features.patientModel.url}`);
  const servers = [];

  const plain = http.createServer(handle);
  servers.push(plain);
  plain.listen(port, '0.0.0.0', () => {
    console.log(`[overlord] serving ${root} on http://0.0.0.0:${port}`);
    console.log(`[overlord]   accounts and saves in ${store.dir}`);
  });

  let certWatch = null;
  if (cert && key && existsSync(cert) && existsSync(key)) {
    try {
      // Two certificates, picked by the name the client asked for. A public CA will certify the tailnet
      // name and will never certify a bare LAN address, so one certificate cannot serve both paths —
      // the same reason JARVIS on this box does it this way.
      //
      // Which one is the DEFAULT matters more than it looks. SNICallback only runs when the client sends
      // a server name, and a client opening https://192.168.1.78:8801 sends none, because SNI cannot
      // carry an IP literal. Those connections get the default context. So the default has to be the
      // certificate for the LAN address; putting the tailnet one there presents a .ts.net certificate to
      // every browser on the LAN, which warns on every visit.
      let tsCert = process.env.OVERLORD_TLS_TAILNET_CERT, tsKey = process.env.OVERLORD_TLS_TAILNET_KEY;
      if (!(tsCert && tsKey && existsSync(tsCert) && existsSync(tsKey))) { tsCert = tsKey = null; }
      const plan = tlsPlan({ cert, key, tailnetCert: tsCert, tailnetKey: tsKey });
      const read = (pair) => ({ cert: readFileSync(pair.cert), key: readFileSync(pair.key) });
      const load = () => {
        const opts = read(plan.default);
        if (plan.tailnet) {
          const tailnet = tls.createSecureContext(read(plan.tailnet));
          const lan = tls.createSecureContext(read(plan.default));
          opts.SNICallback = (servername, cb) => cb(null, isTailnetName(servername) ? tailnet : lan);
        }
        return opts;
      };

      const sec = https.createServer(load(), handle);
      servers.push(sec);
      sec.listen(httpsPort, '0.0.0.0', () => console.log(`[overlord] also on https://0.0.0.0:${httpsPort}`));

      // These certificates last 90 days and are replaced by a scheduled renewal. A server that read the
      // files once at boot would go on presenting the expired one until somebody noticed — months later,
      // with no warning. Re-read them when they change instead, which needs no coordination with whatever
      // does the renewing.
      let seen = statSync(cert).mtimeMs;
      certWatch = setInterval(() => {
        try {
          const now = statSync(cert).mtimeMs;
          if (now === seen) return;
          seen = now;
          sec.setSecureContext(load());
          console.log('[overlord] TLS certificate reloaded');
        } catch (e) {
          console.error('[overlord] certificate reload failed, keeping the one in use:', e.message);
        }
      }, 3600000);
      certWatch.unref?.();
    } catch (e) {
      // A bad certificate must not take the world offline — it degrades to HTTP and says so loudly.
      console.error('[overlord] TLS certificate unusable, continuing on HTTP only:', e.message);
    }
  } else if (cert || key) {
    console.error('[overlord] OVERLORD_TLS_CERT/KEY set but not both readable — HTTP only.');
  }

  return {
    store, servers,
    close: () => { if (certWatch) clearInterval(certWatch); return Promise.all(servers.map((s) => new Promise((r) => s.close(r)))); },
  };
}

// pathToFileURL, not `file://${argv[1]}` — the second is never equal on Windows, which is exactly the bug
// that made JARVIS exit silently on this machine.
if (import.meta.url === pathToFileURL(process.argv[1]).href) start();
