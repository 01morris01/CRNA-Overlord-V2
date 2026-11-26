// ops.test.mjs: access isolation, sign-in limits, the static deny list, health fields and the device-test endpoint.
//
// Run with: node --test server/ops.test.mjs
// The same isolation questions are asked of a RUNNING server (staging) by tools/ops/isolation_check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { start } from './overlord-server.mjs';
import { staticDenied, createThrottle, instanceInfo, clientAddress, LIMITS } from './ops.mjs';

const REPO = join(import.meta.dirname, '..');

async function startServer(env = {}, root = REPO) {
  const data = mkdtempSync(join(tmpdir(), 'overlord-ops-test-'));
  const { servers, store } = start({ port: 0, data, root, cert: null, key: null, env });
  if (!servers[0].listening) await new Promise((ok) => servers[0].once('listening', ok));
  const base = `http://127.0.0.1:${servers[0].address().port}`;
  const cleanup = () => { servers.forEach((s) => { s.close(); s.closeAllConnections?.(); }); rmSync(data, { recursive: true, force: true }); };
  return { base, store, data, cleanup };
}

async function call(base, method, path, { body = null, token = null, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  if (body !== null) h['content-type'] = 'application/json';
  const res = await fetch(base + path, { method, headers: h, body: body === null ? undefined : JSON.stringify(body), redirect: 'manual' });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, headers: res.headers };
}

const account = async (base, name) => (await call(base, 'POST', '/api/sync/register', { body: { username: name, password: 'pw-' + name } })).json.token;

// ---------------------------------------------------------------- isolation between accounts

test('a second account cannot read or write the first account\'s slots', async () => {
  const { base, cleanup } = await startServer();
  try {
    const a = await account(base, 'alice'); const b = await account(base, 'bob');
    for (const slot of ['world', 'app']) {
      const w = await call(base, 'PUT', `/api/sync/save?slot=${slot}`, { token: a, body: { baseRev: 0, data: { secret: `alice-${slot}` } } });
      assert.equal(w.status, 200);
    }
    for (const slot of ['world', 'app']) {
      // bob reads the same slot name: he gets HIS slot, which is empty
      const r = await call(base, 'GET', `/api/sync/save?slot=${slot}`, { token: b });
      assert.equal(r.status, 200); assert.equal(r.json.rev, 0); assert.equal(r.json.data, null);
      assert.ok(!r.text.includes('alice-'), 'bob must not see alice\'s data');
      // bob writes: it lands in his slot and leaves alice's untouched
      const w = await call(base, 'PUT', `/api/sync/save?slot=${slot}`, { token: b, body: { baseRev: 0, data: { mine: 'bob' } } });
      assert.equal(w.status, 200);
      const ra = await call(base, 'GET', `/api/sync/save?slot=${slot}`, { token: a });
      assert.equal(ra.json.rev, 1); assert.deepEqual(ra.json.data, { secret: `alice-${slot}` });
    }
    // every way of naming someone else in the request is ignored or refused
    for (const q of ['slot=world&user=alice', 'slot=world&userId=alice', 'slot=world&username=alice', 'slot=alice__world', 'slot=../alice__world', 'slot=world%00alice']) {
      const r = await call(base, 'GET', `/api/sync/save?${q}`, { token: b });
      assert.ok(!r.text.includes('alice-'), `bob reached alice's data with ?${q}`);
    }
    const spoof = await call(base, 'GET', '/api/sync/save?slot=world', { token: b, headers: { 'x-user-id': 'alice', cookie: 'userId=alice' } });
    assert.ok(!spoof.text.includes('alice-'));
    const bodySpoof = await call(base, 'PUT', '/api/sync/save?slot=world', { token: b, body: { baseRev: 1, userId: 'alice', username: 'alice', data: { hacked: true } } });
    assert.ok([200, 409].includes(bodySpoof.status));
    const after = await call(base, 'GET', '/api/sync/save?slot=world', { token: a });
    assert.deepEqual(after.json.data, { secret: 'alice-world' }, 'alice\'s save changed');
    // standing: bob's own record is his; the shared list does not carry alice unless she opted in
    const st = await call(base, 'GET', '/api/world/standing', { token: b });
    assert.ok(!JSON.stringify(st.json).includes('alice'));
  } finally { cleanup(); }
});

test('a signed-out, expired or made-up token gets nothing', async () => {
  const { base, cleanup } = await startServer({ OVERLORD_DEVICE_TESTS: '1' });
  try {
    const a = await account(base, 'carol');
    await call(base, 'PUT', '/api/sync/save?slot=world', { token: a, body: { baseRev: 0, data: { x: 1 } } });
    await call(base, 'POST', '/api/sync/logout', { token: a });
    const routes = [['GET', '/api/sync/me'], ['GET', '/api/sync/save?slot=world'], ['PUT', '/api/sync/save?slot=world'], ['POST', '/api/sync/logout'],
      ['GET', '/api/world/board'], ['POST', '/api/world/board'], ['GET', '/api/world/standing'], ['GET', '/api/world/standing/me'],
      ['GET', '/api/world/trail/hospital'], ['POST', '/api/world/trail/hospital'], ['POST', '/api/device-test/result'], ['GET', '/api/sync/nothing'], ['GET', '/api/world/nothing']];
    for (const token of [null, a, 'f'.repeat(64), '']) {
      for (const [m, p] of routes) {
        const r = await call(base, m, p, { token, body: m === 'GET' ? null : { baseRev: 0, data: {}, text: 'x', samples: [] } });
        assert.equal(r.status, 401, `${m} ${p} with token ${token ? token.slice(0, 6) : token} answered ${r.status}`);
      }
    }
  } finally { cleanup(); }
});

test('without a token only health, sign-in and account creation answer', async () => {
  const { base, cleanup } = await startServer();
  try {
    const h = await call(base, 'GET', '/api/sync/health');
    assert.equal(h.status, 200);
    // health carries no names, no paths, no data directory
    assert.deepEqual(Object.keys(h.json).sort(), ['branch', 'commit', 'content', 'demoExam', 'deviceTests', 'gatedAssets', 'instance', 'ok', 'registration', 'reviewContainer', 'started', 'sync', 'users']);      // gatedAssets, reviewContainer: two booleans (server/gated.mjs)
    assert.equal((await call(base, 'POST', '/api/sync/login', { body: { username: 'nobody', password: 'nothing' } })).status, 401);
    assert.equal((await call(base, 'POST', '/api/sync/register', { body: { username: 'dave', password: 'dave-pw' } })).status, 200);
  } finally { cleanup(); }
});

// ---------------------------------------------------------------- static half

test('dotfiles, .git, server code, tools and notes are not served', async () => {
  const { base, cleanup } = await startServer();
  try {
    const denied = ['/.git/HEAD', '/.git/config', '/.gitignore', '/world/.hidden', '/.env', '/server/store.mjs', '/server/overlord-server.mjs', '/server/',
      '/SERVER/store.mjs', '/server./store.mjs', '/server/store.mjs::$DATA', '/tools/test-account.example.json', '/tools/dev_server.py', '/docs/pilot/ROADMAP.md',
      '/scripts/index.ts', '/api/tts.js', '/analysis/pharm-source-inventory.md', '/00_START_HERE.md', '/package-lock.json', '/vercel.json', '/VERSION',
      '/crisis-sim/test/save-sync.test.js', '/crisis-sim/node_modules/vitest/package.json', '/world/../server/store.mjs', '/world/%2e%2e/server/store.mjs',
      '/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2fetc/passwd', '/world/..%5c..%5cserver%5cstore.mjs', '/users.json', '/overlord-data/users.json', '/../overlord-data/users.json'];
    for (const p of denied) {
      const r = await fetch(base + p, { redirect: 'manual' });
      const body = await r.text();
      assert.ok([403, 404, 400].includes(r.status), `${p} answered ${r.status}`);
      assert.ok(body.length < 40, `${p} sent a body of ${body.length} bytes`);
    }
    for (const p of ['/', '/world/index.html', '/world/js/main.js', '/core/sync.js', '/index.html', '/sw.js', '/manifest.json']) {
      const r = await fetch(base + p); await r.arrayBuffer();
      assert.equal(r.status, 200, `${p} answered ${r.status}`);
    }
    // only GET and HEAD on the static half
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) assert.equal((await fetch(base + '/world/index.html', { method: m })).status, 405);
  } finally { cleanup(); }
});

test('staticDenied: the list, and the switch that turns it off', () => {
  for (const p of ['/server/x', '/Tools/x', '/docs', '/README.md', '/a/node_modules/b', '/crisis-sim/test/x.js', '/x/__pycache__/y']) assert.equal(staticDenied(p, {}), true, p);
  for (const p of ['/', '/world/index.html', '/world/device-test.html', '/crisis-sim/sim/engine.js', '/assets/a.glb', '/world/credits.html', '/crisis-sim/docs/x.md', '/scene-registry-test.html']) assert.equal(staticDenied(p, {}), false, p);
  assert.equal(staticDenied('/server/x', { OVERLORD_STATIC_DENY: 'off' }), false);
});

test('the data directory is outside the root, so no URL reaches it', async () => {
  const { base, data, cleanup } = await startServer();
  try {
    await account(base, 'erin');
    assert.ok(readdirSync(data).includes('users.json'));
    assert.ok(!data.startsWith(REPO + '/'));
    for (const p of ['/users.json', '/tokens.json', '/saves/', '/device-tests/', '/conflicts/']) assert.notEqual((await fetch(base + p)).status, 200);
  } finally { cleanup(); }
});

// ---------------------------------------------------------------- sign-in limits

test('repeated wrong passwords lock the username, and the right password does not get through during the lock', async () => {
  const { base, cleanup } = await startServer();
  try {
    await account(base, 'frank');
    let last;
    for (let i = 0; i < 10; i++) last = await call(base, 'POST', '/api/sync/login', { body: { username: 'frank', password: 'wrong' + i } });
    assert.equal(last.status, 401);
    const locked = await call(base, 'POST', '/api/sync/login', { body: { username: 'frank', password: 'wrong-again' } });
    assert.equal(locked.status, 429);
    assert.ok(Number(locked.headers.get('retry-after')) > 0, 'a 429 says how long to wait');
    const right = await call(base, 'POST', '/api/sync/login', { body: { username: 'frank', password: 'pw-frank' } });
    assert.equal(right.status, 429, 'the lock must hold against the right password too, or it is not a lock');
    // another person is not locked out by frank's lock
    await account(base, 'grace');
    assert.equal((await call(base, 'POST', '/api/sync/login', { body: { username: 'grace', password: 'pw-grace' } })).status, 200);
  } finally { cleanup(); }
});

test('one address walking through many usernames is refused after LOGIN_FAIL_MAX failures', async () => {
  const { base, cleanup } = await startServer();
  try {
    await account(base, 'heidi');
    for (let i = 0; i < LIMITS.LOGIN_FAIL_MAX; i++) {
      const r = await call(base, 'POST', '/api/sync/login', { body: { username: 'guess' + i, password: 'x' } });
      assert.equal(r.status, 401);
    }
    const blocked = await call(base, 'POST', '/api/sync/login', { body: { username: 'heidi', password: 'pw-heidi' } });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    // an existing session keeps working: the limit is on signing in, not on being signed in
  } finally { cleanup(); }
});

test('account creation from one address is capped per hour', async () => {
  const { base, cleanup } = await startServer();
  try {
    for (let i = 0; i < LIMITS.REGISTER_MAX; i++) assert.equal((await call(base, 'POST', '/api/sync/register', { body: { username: 'bulk' + i, password: 'pw-bulk' } })).status, 200);
    assert.equal((await call(base, 'POST', '/api/sync/register', { body: { username: 'bulk-over', password: 'pw-bulk' } })).status, 429);
  } finally { cleanup(); }
});

test('closed registration refuses new accounts and still signs existing ones in', async () => {
  const data = mkdtempSync(join(tmpdir(), 'overlord-ops-test-'));
  let s1 = start({ port: 0, data, root: REPO, cert: null, key: null, env: {} });
  await new Promise((ok) => s1.servers[0].once('listening', ok));
  await account(`http://127.0.0.1:${s1.servers[0].address().port}`, 'ivan');
  s1.servers.forEach((s) => { s.close(); s.closeAllConnections?.(); });
  const s2 = start({ port: 0, data, root: REPO, cert: null, key: null, env: { OVERLORD_REGISTRATION: 'closed' } });
  await new Promise((ok) => s2.servers[0].once('listening', ok));
  const base = `http://127.0.0.1:${s2.servers[0].address().port}`;
  try {
    const r = await call(base, 'POST', '/api/sync/register', { body: { username: 'judy', password: 'pw-judy' } });
    assert.equal(r.status, 403); assert.match(r.json.error, /not open/);
    assert.equal((await call(base, 'POST', '/api/sync/login', { body: { username: 'ivan', password: 'pw-ivan' } })).status, 200);
    assert.equal((await call(base, 'GET', '/api/sync/health')).json.registration, 'closed');
  } finally { s2.servers.forEach((s) => { s.close(); s.closeAllConnections?.(); }); rmSync(data, { recursive: true, force: true }); }
});

test('createThrottle: counts in a window, reports the wait, forgets after the window', () => {
  let t = 0; const th = createThrottle({ max: 3, windowMs: 1000, now: () => t });
  th.note('a'); th.note('a'); assert.equal(th.blockedFor('a'), 0);
  th.note('a'); assert.equal(th.blockedFor('a'), 1); assert.equal(th.blockedFor('b'), 0);
  t = 1001; assert.equal(th.blockedFor('a'), 0);
});

test('clientAddress: the forwarded header counts only from loopback with OVERLORD_TRUST_PROXY=1', () => {
  const req = (sock, fwd) => ({ socket: { remoteAddress: sock }, headers: fwd ? { 'x-forwarded-for': fwd } : {} });
  assert.equal(clientAddress(req('192.168.1.5', '9.9.9.9'), { OVERLORD_TRUST_PROXY: '1' }), '192.168.1.5');
  assert.equal(clientAddress(req('127.0.0.1', '9.9.9.9, 10.0.0.1'), { OVERLORD_TRUST_PROXY: '1' }), '9.9.9.9');
  assert.equal(clientAddress(req('127.0.0.1', '9.9.9.9'), {}), '127.0.0.1');
});

// ---------------------------------------------------------------- health: which build, which content set

test('health reports commit, branch, instance and content set for a checkout', async () => {
  const { base, cleanup } = await startServer({ OVERLORD_INSTANCE: 'staging' });
  try {
    const h = (await call(base, 'GET', '/api/sync/health')).json;
    assert.match(h.commit, /^[0-9a-f]{40}$/); assert.ok(h.branch === null || typeof h.branch === 'string', 'a branch name, or null on a detached checkout');
    assert.equal(h.instance, 'staging'); assert.equal(h.content.set, 'checkout'); assert.equal(h.content.root, 'git checkout');
    assert.equal(h.deviceTests, false);
  } finally { cleanup(); }
});

test('an export folder is detected by its manifest and reported as pilot-export', () => {
  const dir = mkdtempSync(join(tmpdir(), 'overlord-export-'));
  try {
    mkdirSync(join(dir, 'world'), { recursive: true });
    writeFileSync(join(dir, 'PILOT_EXPORT.json'), JSON.stringify({ commit: 'abc1234', builtAt: '2026-11-23T00:00:00Z', files: ['a', 'b'], secretPath: '/Users/x' }));
    const info = instanceInfo(dir, {});
    assert.equal(info.instance, 'live'); assert.equal(info.content.set, 'pilot-export'); assert.equal(info.content.root, 'folder');
    assert.equal(info.content.commit, 'abc1234'); assert.equal(info.content.filesCount, 2); assert.equal(info.content.secretPath, undefined);
    assert.equal(instanceInfo(dir, { OVERLORD_CONTENT_SET: 'checkout' }).content.set, 'checkout', 'the deploy\'s statement wins over detection');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- device-test results

test('device-test results: off by default, signed-in only, written under the data directory', async () => {
  const off = await startServer();
  try {
    const t = await account(off.base, 'kim');
    assert.equal((await call(off.base, 'POST', '/api/device-test/result', { token: t, body: { a: 1 } })).status, 404);
  } finally { off.cleanup(); }

  const { base, data, cleanup } = await startServer({ OVERLORD_DEVICE_TESTS: '1', OVERLORD_INSTANCE: 'staging' });
  try {
    assert.equal((await call(base, 'GET', '/api/sync/health')).json.deviceTests, true);
    assert.equal((await call(base, 'POST', '/api/device-test/result', { body: { a: 1 } })).status, 401);
    const t = await account(base, 'lee');
    const r = await call(base, 'POST', '/api/device-test/result', { token: t, body: { emulated: true, steps: [{ id: 'signin', ok: true }] }, headers: { 'user-agent': 'TestAgent/1' } });
    assert.equal(r.status, 201);
    const files = readdirSync(join(data, 'device-tests'));
    assert.equal(files.length, 1);
    const saved = JSON.parse(readFileSync(join(data, 'device-tests', files[0]), 'utf8'));
    assert.equal(saved.userId, 'lee'); assert.equal(saved.instance, 'staging'); assert.equal(saved.userAgent, 'TestAgent/1');
    assert.match(saved.commit, /^[0-9a-f]{40}$/); assert.equal(saved.report.emulated, true);
    assert.equal((await call(base, 'POST', '/api/device-test/result', { token: t, body: [1, 2] })).status, 400);
    assert.equal((await call(base, 'POST', '/api/device-test/result', { token: t, body: { big: 'x'.repeat(LIMITS.DEVICE_TEST_BYTES) } })).status, 413);
    // results are not readable back over HTTP by anyone
    for (const p of ['/api/device-test/result', '/api/device-test/', '/device-tests/' + files[0]]) assert.notEqual((await call(base, 'GET', p, { token: t })).status, 200);
  } finally { cleanup(); }
});

test('demonstration exam forms can be switched on for one instance without changing the build', async () => {
  const off = await startServer({});
  try {
    assert.equal((await call(off.base, 'GET', '/api/sync/health')).json.demoExam, false);
    const f = (await call(off.base, 'GET', '/data/world/pilot.json')).json; assert.equal(f.allowDemoExam, false); assert.equal(f.allowDemoExamSetBy, undefined);
  } finally { off.cleanup(); }
  const on = await startServer({ OVERLORD_ALLOW_DEMO_EXAM: '1' });
  try {
    assert.equal((await call(on.base, 'GET', '/api/sync/health')).json.demoExam, true);
    for (const p of ['/data/world/pilot.json', '/DATA/world/PILOT.json']) { const r = await call(on.base, 'GET', p); if (r.status === 200) { assert.equal(r.json.allowDemoExam, true); assert.match(r.json.allowDemoExamSetBy, /operator switch/); assert.equal(r.headers.get('cache-control'), 'no-store'); } }
    const onDisk = JSON.parse(readFileSync(join(REPO, 'data', 'world', 'pilot.json'), 'utf8'));
    assert.equal(onDisk.allowDemoExam, false, 'the file in the build is untouched'); assert.equal((await call(on.base, 'GET', '/data/world/pilot.json')).json.contentSet, onDisk.contentSet, 'contentSet is never changed');
    const t = await account(on.base, 'nina'); const st = (await call(on.base, 'GET', '/api/exam/status', { token: t })).json;
    assert.notEqual(st.why, 'no-form', 'with the switch on the server offers the demonstration form (subject to eligibility)');
  } finally { on.cleanup(); }
});
