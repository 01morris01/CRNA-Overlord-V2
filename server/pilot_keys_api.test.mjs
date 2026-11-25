// Answer-key release, attacked through the API directly (real HTTP against the real server on a real export).
// Companion to server/pilot.test.mjs: this file is only about who can make a key come out.     node --test server/pilot_keys_api.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { start } from './overlord-server.mjs';
import { writeExport } from '../tools/pilot_export.mjs';
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'overlord-keys-export-'))), OUT = join(dir, 'site'); writeExport(OUT); test.after(() => rmSync(dir, { recursive: true, force: true }));
async function serve() { const data = mkdtempSync(join(tmpdir(), 'overlord-keys-test-')), { servers } = start({ port: 0, data, root: OUT, cert: null, key: null, env: {} }); if (!servers[0].listening) await new Promise((ok) => servers[0].once('listening', ok));
  return { base: `http://127.0.0.1:${servers[0].address().port}`, close: () => { servers.forEach((s) => { s.close(); s.closeAllConnections?.(); }); rmSync(data, { recursive: true, force: true }); } }; }
const call = async (base, method, path, { body = null, token = null, headers = {} } = {}) => { const h = { ...headers }; if (token) h.authorization = `Bearer ${token}`; if (body !== null) h['content-type'] = 'application/json'; const r = await fetch(base + path, { method, headers: h, body: body === null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), redirect: 'manual' }), text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ } return { status: r.status, json, text }; };
const account = async (base, name) => (await call(base, 'POST', '/api/sync/register', { body: { username: name, password: 'pw-' + name } })).json.token;
const login = async (base, name) => (await call(base, 'POST', '/api/sync/login', { body: { username: name, password: 'pw-' + name } })).json.token;
const KEY = /redFlags|planItems|"recommendation"|"rationale"/, PLAN = { plan: { asa: 'II', decision: 'proceed', technique: 'GA with ETT' } };

test('no plan, no key: 403 for the signed-in student, for every patient, whatever else is sent', async () => { const s = await serve();
  try { const t = await account(s.base, 'amy');
    for (const p of ['p61', 'p62', 'p69', 'p76']) { const r = await call(s.base, 'GET', `/api/pilot/key?patient=${p}`, { token: t }); assert.equal(r.status, 403, p); assert.ok(!KEY.test(r.text)); }
    for (const q of ['patient=p61&released=1', 'patient=p61&plan=yes', 'patient=p61&patient=p62', 'patient=p61%00', 'patient=P61', 'patient=p61.json', 'patient=../answer-keys/p61', 'patient=', '']) { const r = await call(s.base, 'GET', `/api/pilot/key?${q}`, { token: t }); assert.ok([400, 403, 404].includes(r.status), `${q} -> ${r.status}`); assert.ok(!KEY.test(r.text), q); }
    for (const [m, path] of [['POST', '/api/pilot/key?patient=p61'], ['PUT', '/api/pilot/key?patient=p61'], ['GET', '/api/pilot/keys'], ['GET', '/api/pilot/plan?patient=p61'], ['GET', '/api/pilot/key/p61']]) { const r = await call(s.base, m, path, { token: t, body: m === 'GET' ? null : PLAN }); assert.ok(!KEY.test(r.text), `${m} ${path}`); assert.notEqual(r.status, 200); }
    assert.deepEqual((await call(s.base, 'GET', '/api/pilot/released', { token: t })).json.patients, []);
  } finally { s.close(); } });
test('a plan that says nothing does not release a key', async () => { const s = await serve();
  try { const t = await account(s.base, 'bea');
    for (const body of [{}, { plan: {} }, { plan: { a: '', b: '   ', c: [] } }, { plan: [] }, { plan: 'proceed' }, { plan: null }, { kind: 'decision' }, { kind: 'decision', decision: {} }, 'not json', '[]']) { const r = await call(s.base, 'POST', '/api/pilot/plan?patient=p61', { token: t, body }); assert.ok(r.status >= 400 && r.status < 500, JSON.stringify(body) + ' -> ' + r.status); }
    assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: t })).status, 403);
  } finally { s.close(); } });
test('one student\'s plan releases the key to that student only, and for that patient only', async () => { const s = await serve();
  try { const amy = await account(s.base, 'cat'), bo = await account(s.base, 'dan');
    const put = await call(s.base, 'POST', '/api/pilot/plan?patient=p61', { token: amy, body: PLAN }); assert.equal(put.status, 200); assert.ok(!KEY.test(put.text), 'recording a plan does not itself return the key');
    const mine = await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: amy }); assert.equal(mine.status, 200); assert.equal(mine.json.key.id, 'p61'); assert.ok(KEY.test(mine.text));
    for (const p of ['p62', 'p69']) assert.equal((await call(s.base, 'GET', `/api/pilot/key?patient=${p}`, { token: amy })).status, 403, 'her plan for p61 does not release ' + p);
    const his = await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: bo }); assert.equal(his.status, 403, 'another student\'s plan does not release it to him'); assert.ok(!KEY.test(his.text));
    for (const h of [{ 'x-user': 'cat' }, { 'x-user-id': 'cat' }, { cookie: `token=${amy}` }, { 'x-forwarded-user': 'cat' }]) assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: bo, headers: h })).status, 403);
    assert.deepEqual((await call(s.base, 'GET', '/api/pilot/released', { token: bo })).json.patients, []); assert.deepEqual((await call(s.base, 'GET', '/api/pilot/released', { token: amy })).json.patients, ['p61']);
    const dec = await call(s.base, 'POST', '/api/pilot/plan?patient=p69', { token: bo, body: { kind: 'decision', plan: { choice: 'optimize first and postpone', reasons: 'K 6.1 with peaked T waves' } } }); assert.equal(dec.status, 200); assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p69', { token: bo })).status, 200, 'a bedside decision with reasons releases that patient\'s key'); assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p69', { token: amy })).status, 403);
  } finally { s.close(); } });
test('signed out, a made-up token, and a token replayed after sign-out are all refused, for reading and for recording', async () => { const s = await serve();
  try { const t = await account(s.base, 'eli'); await call(s.base, 'POST', '/api/pilot/plan?patient=p61', { token: t, body: PLAN }); assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: t })).status, 200);
    for (const token of [null, 'x', t + 'x', t.slice(0, -1), 'Bearer ' + t, 'null', 'undefined']) for (const [m, path] of [['GET', '/api/pilot/key?patient=p61'], ['POST', '/api/pilot/plan?patient=p62'], ['GET', '/api/pilot/released']]) { const r = await call(s.base, m, path, { token, body: m === 'POST' ? PLAN : null }); assert.equal(r.status, 401, `${m} ${path} with ${token}`); assert.ok(!KEY.test(r.text)); }
    assert.equal((await call(s.base, 'GET', `/api/pilot/key?patient=p61&token=${t}`)).status, 401, 'a token in the address is not a session');
    await call(s.base, 'POST', '/api/sync/logout', { token: t });
    for (const [m, path] of [['GET', '/api/pilot/key?patient=p61'], ['POST', '/api/pilot/plan?patient=p62'], ['GET', '/api/pilot/released']]) { const r = await call(s.base, m, path, { token: t, body: m === 'POST' ? PLAN : null }); assert.equal(r.status, 401, 'replayed after sign-out: ' + path); assert.ok(!KEY.test(r.text)); }
    const again = await login(s.base, 'eli'); assert.notEqual(again, t); assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: again })).status, 200, 'the release belongs to the account, so a new sign-in still has it'); assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p62', { token: again })).status, 403, 'and the plan the signed-out token tried to record was not recorded');
  } finally { s.close(); } });
test('the key is not a file under any spelling, before or after it has been released to someone', async () => { const s = await serve();
  try { const t = await account(s.base, 'fox'); await call(s.base, 'POST', '/api/pilot/plan?patient=p61', { token: t, body: PLAN });
    for (const token of [null, t]) for (const p of ['/data/pilot-original/answer-keys/p61.json', '/data/pilot-original/answer-keys/', '/site.protected/answer-keys/p61.json', '/..%2fsite.protected/answer-keys/p61.json', '/data/pilot-original/%61nswer-keys/p61.json', '/DATA/PILOT-ORIGINAL/ANSWER-KEYS/P61.JSON', '/data/pilot-original/answer-keys/p61.json?x=1', '/data/pilot-original/patients/../answer-keys/p61.json']) { const r = await call(s.base, 'GET', p, { token }); assert.ok([400, 403, 404].includes(r.status), `${p} -> ${r.status}`); assert.ok(!KEY.test(r.text), p); }
  } finally { s.close(); } });
