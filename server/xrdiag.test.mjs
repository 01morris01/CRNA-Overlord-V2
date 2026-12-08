// xrdiag.test.mjs: the XR diagnostics' session-log route (server/xrdiag.mjs): signed in only, size and rate limits,
// no credential-like fields, each account reads only its own, written under the data directory.
//
// Run with: node --test server/xrdiag.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { start } from './overlord-server.mjs';
import { XR_DIAG_LIMITS, credentialKey, CODE_RE } from './xrdiag.mjs';

const REPO = join(import.meta.dirname, '..');
async function startServer(env = {}) {
  const data = mkdtempSync(join(tmpdir(), 'overlord-xrdiag-test-'));
  const { servers } = start({ port: 0, data, root: REPO, cert: null, key: null, env });
  if (!servers[0].listening) await new Promise((ok) => servers[0].once('listening', ok));
  const base = `http://127.0.0.1:${servers[0].address().port}`;
  return { base, data, cleanup: () => { servers.forEach((s) => { s.close(); s.closeAllConnections?.(); }); rmSync(data, { recursive: true, force: true }); } };
}
async function call(base, method, path, { body = null, token = null } = {}) {
  const h = {}; if (token) h.authorization = `Bearer ${token}`; if (body !== null) h['content-type'] = 'application/json';
  const res = await fetch(base + path, { method, headers: h, body: body === null ? undefined : JSON.stringify(body) });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}
const account = async (base, name) => (await call(base, 'POST', '/api/sync/register', { body: { username: name, password: 'pw-' + name } })).json.token;
const LOG = (code = 'KVN-482', extra = {}) => ({ schema: 'overlord-xr-diag/1', code, build: { commit: 'abc' }, events: [{ t: 1, type: 'session-start' }], samples: [], ...extra });

test('a log is accepted from a signed-in account, written under the data directory and read back by its code', async () => {
  const { base, data, cleanup } = await startServer();
  try {
    assert.equal((await call(base, 'POST', '/api/xr-diag/log', { body: LOG() })).status, 401);
    const t = await account(base, 'ana');
    const r = await call(base, 'POST', '/api/xr-diag/log', { token: t, body: LOG() });
    assert.equal(r.status, 201); assert.equal(r.json.code, 'KVN-482');
    const files = readdirSync(join(data, 'xr-diag')); assert.equal(files.length, 1); assert.ok(files[0].includes('KVN-482'));
    const saved = JSON.parse(readFileSync(join(data, 'xr-diag', files[0]), 'utf8'));
    assert.match(saved.commit, /^[0-9a-f]{40}$/); assert.equal(saved.log.code, 'KVN-482');
    assert.equal(saved.userId, undefined); assert.equal(saved.displayName, undefined); assert.match(saved.owner, /^[0-9a-f]{16}$/);
    const back = await call(base, 'GET', '/api/xr-diag/log?code=KVN-482', { token: t }); assert.equal(back.status, 200); assert.deepEqual(back.json.log, LOG());
    const last = await call(base, 'GET', '/api/xr-diag/log', { token: t }); assert.equal(last.json.log.code, 'KVN-482');
    assert.equal((await call(base, 'GET', '/api/xr-diag/log?code=ZZZ-000', { token: t })).status, 404);
    assert.equal((await call(base, 'GET', '/api/xr-diag/log?code=../../x', { token: t })).status, 404);
  } finally { cleanup(); }
});

test('an account cannot read another account\'s logs; unsafe or oversized or credential-carrying logs are refused', async () => {
  const { base, cleanup } = await startServer();
  try {
    const a = await account(base, 'ana'), b = await account(base, 'ben');
    assert.equal((await call(base, 'POST', '/api/xr-diag/log', { token: a, body: LOG('AAA-111') })).status, 201);
    assert.equal((await call(base, 'GET', '/api/xr-diag/log?code=AAA-111', { token: b })).status, 404);
    assert.equal((await call(base, 'GET', '/api/xr-diag/log', { token: b })).status, 404);
    assert.equal((await call(base, 'POST', '/api/xr-diag/log', { token: a, body: [1] })).status, 400);
    assert.equal((await call(base, 'POST', '/api/xr-diag/log', { token: a, body: { ...LOG(), schema: 'other' } })).status, 400);
    assert.equal((await call(base, 'POST', '/api/xr-diag/log', { token: a, body: LOG('bad code') })).status, 400);
    assert.equal((await call(base, 'POST', '/api/xr-diag/log', { token: a, body: LOG('BBB-222', { page: { Token: 'x' } }) })).status, 400);
    assert.equal((await call(base, 'POST', '/api/xr-diag/log', { token: a, body: LOG('BBB-222', { events: [{ deep: { displayName: 'Z' } }] }) })).status, 400);
    assert.equal((await call(base, 'POST', '/api/xr-diag/log', { token: a, body: LOG('CCC-333', { big: 'x'.repeat(XR_DIAG_LIMITS.BYTES) }) })).status, 413);
  } finally { cleanup(); }
});

test('the route is off with OVERLORD_XR_DIAG=0 and a single account is rate limited', async () => {
  const off = await startServer({ OVERLORD_XR_DIAG: '0' });
  try { const t = await account(off.base, 'kim'); assert.equal((await call(off.base, 'POST', '/api/xr-diag/log', { token: t, body: LOG() })).status, 404); } finally { off.cleanup(); }
  const { base, cleanup } = await startServer();
  try {
    const t = await account(base, 'lee'); let last = 0;
    for (let i = 0; i < XR_DIAG_LIMITS.MAX + 2; i++) last = (await call(base, 'POST', '/api/xr-diag/log', { token: t, body: LOG('LEE-' + String(i % 1000).padStart(3, '0')) })).status;
    assert.equal(last, 429);
  } finally { cleanup(); }
});

test('credentialKey finds forbidden keys anywhere and code format is strict', () => {
  assert.equal(credentialKey({ a: [{ b: { Authorization: 1 } }] }), 'Authorization'); assert.equal(credentialKey({ a: { tokens: 1, tracked: 2 } }), null);
  assert.ok(CODE_RE.test('KVN-482')); assert.ok(!CODE_RE.test('kvn-482')); assert.ok(!CODE_RE.test('KVN-4821'));
});
