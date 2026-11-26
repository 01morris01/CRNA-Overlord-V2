// private.test.mjs: an owner-only instance sends nothing without a session.      node --test server/private.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { start } from './overlord-server.mjs';
import { openStore } from './store.mjs';
import { isLanAddress, cookieToken, COOKIE } from './private.mjs';

const REPO = join(import.meta.dirname, '..');
const ENV = { OVERLORD_PRIVATE: '1', OVERLORD_REGISTRATION: 'closed', OVERLORD_LAN_ONLY: '1', OVERLORD_BANNER: 'Cast review — not part of the pilot build' };
async function serve(env) {
  const data = mkdtempSync(join(tmpdir(), 'overlord-private-test-'));
  await openStore(data).register('owner', 'owner-pass-1');                     // the one account, made before the server starts
  const { servers } = start({ port: 0, data, root: REPO, cert: null, key: null, env });
  if (!servers[0].listening) await new Promise((ok) => servers[0].once('listening', ok));
  return { base: `http://127.0.0.1:${servers[0].address().port}`, close: () => { servers.forEach((s) => { s.close(); s.closeAllConnections?.(); }); rmSync(data, { recursive: true, force: true }); } };
}
const get = (base, path, headers = {}) => fetch(base + path, { headers, redirect: 'manual' });

test('without a session: no page, no model, no data, no API; a browser gets the sign-in page', async () => {
  const s = await serve(ENV);
  try {
    for (const p of ['/world/js/main.js', '/assets/level/level.json', '/core/sync.js', '/manifest.json', '/data/world/pilot.json', '/api/sync/me', '/api/world/board', '/api/pilot/released', '/sw.js', '/world/index.html']) {
      const r = await get(s.base, p); const body = await r.text();
      assert.equal(r.status, 401, p); assert.ok(body.length < 80, `${p} sent ${body.length} bytes`);
    }
    const page = await get(s.base, '/world/index.html?cast=mh', { accept: 'text/html,*/*' }); const html = await page.text();
    assert.equal(page.status, 401); assert.match(html, /Owner sign-in/); assert.match(html, /Cast review — not part of the pilot build/); assert.ok(!/three|importmap|js\/main\.js/.test(html), 'the sign-in page carries nothing of the app');
    const h = await (await get(s.base, '/api/sync/health')).json(); assert.deepEqual(Object.keys(h).sort(), ['ok', 'private', 'registration', 'sync']);
    assert.equal((await fetch(s.base + '/api/sync/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'someone', password: 'abcdef' }) })).status, 401);
    assert.equal((await fetch(s.base + '/api/sync/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'owner', password: 'wrong' }) })).status, 401);
    for (const cookie of [`${COOKIE}=${'f'.repeat(64)}`, `${COOKIE}=`, 'session=owner']) assert.equal((await get(s.base, '/world/js/main.js', { cookie })).status, 401);
  } finally { s.close(); }
});

test('signed in: the cookie opens pages and files, the banner is on every HTML page, registration stays closed', async () => {
  const s = await serve(ENV);
  try {
    const r = await fetch(s.base + '/api/sync/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'owner', password: 'owner-pass-1' }) });
    assert.equal(r.status, 200); const set = r.headers.get('set-cookie'); assert.match(set, new RegExp(`^${COOKIE}=[0-9a-f]{64}; Path=/; HttpOnly; SameSite=Strict`));
    const cookie = set.split(';')[0], token = (await r.json()).token;
    const page = await get(s.base, '/world/index.html', { cookie }); const html = await page.text();
    assert.equal(page.status, 200); assert.match(html, /ovPrivateBanner/); assert.match(html, /Cast review — not part of the pilot build/); assert.match(html, /js\/main\.js/); assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.equal((await get(s.base, '/world/js/main.js', { cookie })).status, 200);
    assert.equal((await get(s.base, '/api/sync/me', { cookie })).status, 401, 'API routes still want the bearer token, as the app sends it');
    assert.equal((await get(s.base, '/api/sync/me', { authorization: `Bearer ${token}` })).status, 200);
    assert.equal((await get(s.base, '/server/store.mjs', { cookie })).status, 404, 'the static deny list still holds for the owner');
    assert.equal((await fetch(s.base + '/api/sync/register', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ username: 'someone', password: 'abcdef' }) })).status, 403);
    await fetch(s.base + '/api/sync/logout', { method: 'POST', headers: { authorization: `Bearer ${token}` } });
    assert.equal((await get(s.base, '/world/js/main.js', { cookie })).status, 401, 'signing out closes the cookie session too');
  } finally { s.close(); }
});

test('an ordinary instance is unchanged: no cookie, no banner, pages open without signing in', async () => {
  const s = await serve({});
  try {
    const page = await get(s.base, '/world/index.html'); assert.equal(page.status, 200); assert.ok(!/ovPrivateBanner/.test(await page.text()));
    const r = await fetch(s.base + '/api/sync/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'owner', password: 'owner-pass-1' }) });
    assert.equal(r.headers.get('set-cookie'), null);
  } finally { s.close(); }
});

test('isLanAddress and cookieToken', () => {
  for (const a of ['127.0.0.1', '::1', '::ffff:192.168.1.182', '10.0.0.5', '172.16.0.1', '172.31.255.1', '169.254.1.1', 'fd7a:115c:a1e0::1', 'fe80::1']) assert.equal(isLanAddress(a), true, a);
  for (const a of ['8.8.8.8', '172.32.0.1', '100.109.174.126', '2001:db8::1', '', undefined]) assert.equal(isLanAddress(a), false, String(a));
  assert.equal(cookieToken({ headers: { cookie: `a=b; ${COOKIE}=${'a'.repeat(64)}; c=d` } }), 'a'.repeat(64));
  assert.equal(cookieToken({ headers: { cookie: `x${COOKIE}=${'a'.repeat(64)}` } }), null);
});
