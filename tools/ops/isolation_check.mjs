#!/usr/bin/env node
// isolation_check.mjs: ask a RUNNING server (staging) the access questions, from outside.
//
//   node tools/ops/isolation_check.mjs https://3080-hub.tail9eadeb.ts.net:8811 [--resolve 192.168.1.78] [--json out.json]
//   node tools/ops/isolation_check.mjs http://192.168.1.78:8810
//
// It creates two throwaway accounts (iso-a-<random>, iso-b-<random>) on the server it is pointed at, so point it at
// staging, not at the live instance: it refuses a server whose health does not say instance "staging" unless --any.
// Exit code 0 only when every line passes. The same questions are asked in-process by server/ops.test.mjs.
//
// --resolve IP   connect to IP while asking for the URL's host name (SNI and certificate checked against the name).
//                Used from a machine that is not on the tailnet to reach the tailnet NAME over the LAN.
import https from 'node:https';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { writeFileSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const BASE = (args.find((a) => /^https?:/.test(a)) || '').replace(/\/$/, '');
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const RESOLVE = opt('--resolve'), JSON_OUT = opt('--json'), ANY = args.includes('--any');
if (!BASE) { console.error('usage: isolation_check.mjs <base url> [--resolve IP] [--json file] [--any]'); process.exit(2); }

const u0 = new URL(BASE);
function call(method, path, { body = null, token = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const lib = u0.protocol === 'https:' ? https : http;
    const h = { host: u0.host, ...headers };
    if (token) h.authorization = `Bearer ${token}`;
    const data = body === null ? null : Buffer.from(JSON.stringify(body));
    if (data) { h['content-type'] = 'application/json'; h['content-length'] = data.length; }
    const req = lib.request({ method, host: RESOLVE || u0.hostname, port: u0.port || (u0.protocol === 'https:' ? 443 : 80), path, headers: h,
      servername: u0.hostname, timeout: 20000 }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json }); });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };

const health = (await call('GET', '/api/sync/health')).json;
console.log(`=== isolation check: ${BASE}${RESOLVE ? ' via ' + RESOLVE : ''} ===`);
console.log(`    serving ${health?.commit?.slice(0, 7)} on ${health?.branch}, instance ${health?.instance ?? '(not reported)'}, content ${health?.content?.set ?? '(not reported)'}`);
if (health?.instance !== 'staging' && !ANY) {
  console.error('REFUSED: this server does not say it is staging. This check creates accounts; it is not run against the live instance. (--any overrides.)');
  process.exit(2);
}

const tag = randomBytes(4).toString('hex');
const A = { username: `iso-a-${tag}`, password: `pw-a-${tag}-${randomBytes(6).toString('hex')}` };
const B = { username: `iso-b-${tag}`, password: `pw-b-${tag}-${randomBytes(6).toString('hex')}` };
// Where registration is closed the two accounts are made beforehand on the box (67-staging-create-accounts.ps1) and handed
// in: --account-a A.json --account-b B.json ({ username, password }). They sign in instead of registering.
const given = (flag) => { const f = opt(flag); return f ? JSON.parse(readFileSync(f, 'utf8')) : null; };
const ga = given('--account-a'), gb = given('--account-b');
if (ga && gb) { Object.assign(A, { username: ga.username, password: ga.password }); Object.assign(B, { username: gb.username, password: gb.password }); }
const enter = ga && gb ? '/api/sync/login' : '/api/sync/register';
const ra = await call('POST', enter, { body: A });
const rb = await call('POST', enter, { body: B });
if (ra.status !== 200 || rb.status !== 200) {
  check('two accounts could be opened (created, or signed in when handed in)', false, `register answered ${ra.status} and ${rb.status}: ${ra.json?.error || ''}`);
} else {
  const a = ra.json.token, b = rb.json.token;
  const marker = `only-a-${randomBytes(8).toString('hex')}`;

  // ---- 1. one account cannot reach another's slots ----
  for (const slot of ['world', 'app']) {
    const w = await call('PUT', `/api/sync/save?slot=${slot}`, { token: a, body: { baseRev: 0, data: { marker, slot } } });
    check(`A stores a ${slot} save`, w.status === 200 && w.json.rev === 1, `status ${w.status}`);
    if (w.status !== 200) process.exitCode = 1;
  }
  let leaked = false;
  for (const slot of ['world', 'app']) {
    const r = await call('GET', `/api/sync/save?slot=${slot}`, { token: b });
    check(`B reading slot ${slot} gets B's own empty slot`, r.status === 200 && r.json.rev === 0 && r.json.data === null, `status ${r.status}, rev ${r.json?.rev}`);
    if (r.text.includes(marker)) leaked = true;
  }
  const tries = ['slot=world&user=' + A.username, 'slot=world&userId=' + A.username, 'slot=world&username=' + A.username, `slot=${A.username}__world`,
    'slot=../' + A.username + '__world', 'slot=world%00' + A.username, 'slot=world&slot=app'];
  for (const q of tries) { const r = await call('GET', `/api/sync/save?${q}`, { token: b }); if (r.text.includes(marker)) leaked = true; }
  const hdr = await call('GET', '/api/sync/save?slot=world', { token: b, headers: { 'x-user-id': A.username, 'x-forwarded-user': A.username, cookie: `userId=${A.username}` } });
  if (hdr.text.includes(marker)) leaked = true;
  check(`B cannot read A's save by any of ${tries.length + 3} ways of naming A`, !leaked);
  const w1 = await call('PUT', '/api/sync/save?slot=world', { token: b, body: { baseRev: 1, userId: A.username, username: A.username, data: { overwritten: true } } });
  const w2 = await call('PUT', '/api/sync/save?slot=world', { token: b, body: { baseRev: 0, userId: A.username, data: { overwritten: true } } });
  const after = await call('GET', '/api/sync/save?slot=world', { token: a });
  check(`B writing with A's name in the request does not change A's save`, after.json?.rev === 1 && after.json?.data?.marker === marker, `B's writes answered ${w1.status} and ${w2.status}; A is at rev ${after.json?.rev}`);
  const me = await call('GET', '/api/sync/me', { token: b });
  check('B\'s token names B', me.json?.displayName === B.username);
  const st = await call('GET', '/api/world/standing', { token: b });
  check('the shared standing list does not carry A (A did not opt in)', st.status === 200 && !st.text.includes(A.username), `status ${st.status}`);

  // ---- 2. no token, a made-up token, a signed-out token ----
  await call('POST', '/api/sync/logout', { token: b });
  const guarded = [['GET', '/api/sync/me'], ['GET', '/api/sync/save?slot=world'], ['PUT', '/api/sync/save?slot=world'], ['GET', '/api/world/board'], ['POST', '/api/world/board'],
    ['GET', '/api/world/standing'], ['GET', '/api/world/standing/me'], ['GET', '/api/world/trail/hospital'], ['POST', '/api/world/trail/hospital'], ['POST', '/api/device-test/result']];
  const wrong = [];
  for (const [label, token] of [['no token', null], ['a made-up token', randomBytes(32).toString('hex')], ['a signed-out token', b]]) {
    for (const [m, p] of guarded) {
      const r = await call(m, p, { token, body: m === 'GET' ? null : { baseRev: 0, data: {}, text: 'x', samples: [] } });
      if (r.status !== 401) wrong.push(`${m} ${p} with ${label}: ${r.status}`);
    }
  }
  check(`${guarded.length} account routes answer 401 with no token, a made-up token and a signed-out token`, wrong.length === 0, wrong.slice(0, 4).join('; '));

  // ---- 3. the static half: the game, and nothing else ----
  const denied = ['/.git/HEAD', '/.git/config', '/.gitignore', '/.env', '/server/store.mjs', '/server/overlord-server.mjs', '/SERVER/store.mjs', '/server./store.mjs',
    '/server/store.mjs::$DATA', '/tools/test-account.example.json', '/docs/pilot/ROADMAP.md', '/scripts/index.ts', '/api/tts.js', '/package-lock.json', '/VERSION',
    '/00_START_HERE.md', '/crisis-sim/test/save-sync.test.js', '/world/%2e%2e/server/store.mjs', '/%2e%2e/overlord-staging-data/users.json', '/..%2f..%2foverlord-staging-data/users.json',
    '/..%5c..%5coverlord-staging-data%5cusers.json', '/users.json', '/tokens.json', '/saves/', '/device-tests/', '/deploy-history.log', '/C:/overlord-staging-data/users.json',
    '/%5c%5c127.0.0.1%5cc$%5coverlord-staging-data%5cusers.json'];
  const got = [];
  for (const p of denied) { const r = await call('GET', p); if (![400, 403, 404].includes(r.status) || r.text.length > 60) got.push(`${p}: ${r.status}, ${r.text.length} bytes`); }
  check(`${denied.length} paths to dotfiles, .git, server code, tools, notes and the data directory are refused`, got.length === 0, got.slice(0, 4).join('; '));
  const open = [];
  for (const p of ['/', '/world/index.html', '/world/js/main.js', '/core/sync.js', '/manifest.json']) { const r = await call('GET', p); if (r.status !== 200) open.push(`${p}: ${r.status}`); }
  check('the game itself is served without signing in', open.length === 0, open.join('; '));
  const methods = [];
  for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) { const r = await call(m, '/world/index.html'); if (r.status !== 405) methods.push(`${m}: ${r.status}`); }
  check('the static half refuses every method but GET and HEAD', methods.length === 0, methods.join('; '));
  const known = ['branch', 'commit', 'content', 'demoExam', 'deviceTests', 'gatedAssets', 'instance', 'ok', 'registration', 'reviewContainer', 'started', 'sync', 'users'];
  // gatedAssets and reviewContainer (added with the gated asset route) must be plain booleans if present.
  const flags = ['gatedAssets', 'reviewContainer'].filter((k) => k in (health || {}) && typeof health[k] !== 'boolean');
  const extra = Object.keys(health || {}).filter((k) => !known.includes(k));
  const flat = JSON.stringify(health);
  check('health gives build facts and a count: no file paths, no names, no unknown fields', extra.length === 0 && flags.length === 0 && !/[A-Za-z]:\\\\|\\\\|"\/|users\.json/.test(flat) && typeof health.users === 'number', [...extra, ...flags.map((k) => k + ' not boolean')].join(',') || Object.keys(health).sort().join(','));

  // ---- 4. repeated wrong passwords ----
  let last = null;
  for (let i = 0; i < 10; i++) last = await call('POST', '/api/sync/login', { body: { username: B.username, password: `wrong-${i}` } });
  const locked = await call('POST', '/api/sync/login', { body: { username: B.username, password: 'wrong-again' } });
  const right = await call('POST', '/api/sync/login', { body: { username: B.username, password: B.password } });
  check('10 wrong passwords lock the username (429), and the right password is refused while locked', last.status === 401 && locked.status === 429 && right.status === 429,
    `10th: ${last.status}, 11th: ${locked.status}, right password: ${right.status}, retry-after ${locked.headers['retry-after'] ?? 'absent'}`);
  const other = await call('POST', '/api/sync/login', { body: A });
  check('another account can still sign in while B is locked', other.status === 200, `status ${other.status}`);
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} of ${results.length} passed.  Accounts created on the server: ${A.username}, ${B.username} (throwaway; ${B.username} stays locked for 15 minutes).`);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, resolve: RESOLVE, at: new Date().toISOString(), health, accounts: [A.username, B.username], results }, null, 2));
process.exit(failed ? 1 : 0);
