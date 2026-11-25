// pilot.test.mjs: answer keys are not files a browser can fetch; the server releases one patient's key to one student after
// that student's plan for that patient is on record. Also: the export's manifest is not served, and a pilot export answers
// /sw.js with a worker that removes an older build's caches.      node --test server/pilot.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readdirSync, readFileSync, existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { start } from './overlord-server.mjs';
import { hasContent, keysDir, TOMBSTONE_SW } from './pilot.mjs';
import { staticDenied } from './ops.mjs';
import { writeExport } from '../tools/pilot_export.mjs';

const REPO = join(import.meta.dirname, '..');
async function serve(root, env = {}) {
  const data = mkdtempSync(join(tmpdir(), 'overlord-pilot-test-'));
  const { servers } = start({ port: 0, data, root, cert: null, key: null, env });
  if (!servers[0].listening) await new Promise((ok) => servers[0].once('listening', ok));
  return { base: `http://127.0.0.1:${servers[0].address().port}`, data, close: () => { servers.forEach((s) => { s.close(); s.closeAllConnections?.(); }); rmSync(data, { recursive: true, force: true }); } };
}
const call = async (base, method, path, { body = null, token = null } = {}) => {
  const h = {}; if (token) h.authorization = `Bearer ${token}`; if (body !== null) h['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body === null ? undefined : JSON.stringify(body), redirect: 'manual' }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, json, text, headers: r.headers };
};
const account = async (base, name) => (await call(base, 'POST', '/api/sync/register', { body: { username: name, password: 'pw-' + name } })).json.token;
const KEY_WORDS = /redFlags|planItems|boothComplications/;

// one export for the file, built from this checkout
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'overlord-pilot-export-'))), OUT = join(dir, 'site');      // real path: the server refuses anything that resolves outside its root
writeExport(OUT);
test.after(() => rmSync(dir, { recursive: true, force: true }));

test('in an export, no answer key and no manifest can be fetched as a file, signed out or signed in', async () => {
  const s = await serve(OUT);
  try {
    const t = await account(s.base, 'amy');
    const paths = ['/data/pilot-original/answer-keys/p61.json', '/DATA/PILOT-ORIGINAL/ANSWER-KEYS/P61.JSON', '/data/./pilot-original/answer-keys/p61.json', '/data/pilot-original/%61nswer-keys/p61.json', '/world/../data/pilot-original/answer-keys/p61.json',
      '/data/pilot-original/answer-keys/', '/answer-keys/p61.json', '/PILOT_EXPORT_MANIFEST.json', '/pilot_export_manifest.json', '/PILOT_EXPORT.json', '/pilot-export.json', '/VERSION',
      '/..%2fsite.protected/answer-keys/p61.json', '/../site.protected/PILOT_EXPORT_MANIFEST.json', '/..%5csite.protected%5canswer-keys%5cp61.json', '/site.protected/answer-keys/p61.json'];
    for (const token of [null, t]) for (const p of paths) {
      const r = await call(s.base, 'GET', p, { token });
      assert.ok([400, 403, 404].includes(r.status), `${p} answered ${r.status} ${token ? 'signed in' : 'signed out'}`);
      assert.ok(!KEY_WORDS.test(r.text) && r.text.length < 60, `${p} sent ${r.text.length} bytes`);
    }
    assert.equal((await fetch(s.base + '/data/pilot-original/patients/p61.json')).status, 200, 'the chart itself is still served');
    assert.equal((await call(s.base, 'GET', '/api/sync/health')).json.content.set, 'pilot-export');
  } finally { s.close(); }
});

test('a key is released to a student only after that student\'s plan for that patient is on record', async () => {
  const s = await serve(OUT);
  try {
    const amy = await account(s.base, 'amy'), ben = await account(s.base, 'ben');
    // nobody without a session
    for (const [m, p] of [['GET', '/api/pilot/key?patient=p61'], ['POST', '/api/pilot/plan?patient=p61'], ['GET', '/api/pilot/released']]) assert.equal((await call(s.base, m, p, { body: m === 'POST' ? { plan: { a: 'b' } } : null })).status, 401);
    // signed in, no plan yet: refused, and the refusal carries no part of the key
    const before = await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: amy });
    assert.equal(before.status, 403); assert.equal(before.json.released, false); assert.ok(!KEY_WORDS.test(before.text)); assert.match(before.json.error, /after you submit your plan/);
    // an empty plan does not unlock it
    for (const body of [{}, { plan: {} }, { plan: { airway: '', notes: '   ' } }, { plan: [] }, { plan: 'x' }, { plan: null }]) assert.equal((await call(s.base, 'POST', '/api/pilot/plan?patient=p61', { token: amy, body })).status, 400);
    assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: amy })).status, 403);
    // a real plan does
    const plan = await call(s.base, 'POST', '/api/pilot/plan?patient=p61', { token: amy, body: { plan: { asa: 'IE', airway: 'RSI', decision: 'proceed' } } });
    assert.equal(plan.status, 200); assert.equal(plan.json.released, true); assert.equal(plan.json.first, true);
    const after = await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: amy });
    assert.equal(after.status, 200); assert.equal(after.json.key.id, 'p61'); assert.ok(Array.isArray(after.json.key.redFlags)); assert.equal(after.headers.get('cache-control'), 'no-store');
    // only that patient, only that student
    assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p62', { token: amy })).status, 403);
    assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: ben })).status, 403);
    for (const q of ['patient=p61&user=amy', 'patient=p61&userId=amy', 'patient=p61&patient=p62']) assert.notEqual((await call(s.base, 'GET', `/api/pilot/key?${q}`, { token: ben })).status, 200, q);
    assert.deepEqual((await call(s.base, 'GET', '/api/pilot/released', { token: amy })).json.patients, ['p61']);
    assert.deepEqual((await call(s.base, 'GET', '/api/pilot/released', { token: ben })).json.patients, []);
    // a decision counts as well (the endoscopy bay records a decision, not a plan sheet)
    assert.equal((await call(s.base, 'POST', '/api/pilot/plan?patient=p62', { token: ben, body: { kind: 'decision', decision: { choice: 'postpone' } } })).status, 200);
    assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p62', { token: ben })).status, 200);
    // the first submission is kept as it was; later ones beside it; what is stored says who and what
    await call(s.base, 'POST', '/api/pilot/plan?patient=p61', { token: amy, body: { plan: { asa: 'II' } } });
    const files = readdirSync(join(s.data, 'pilot', 'plans')); assert.equal(files.length, 2);
    const rec = files.map((f) => JSON.parse(readFileSync(join(s.data, 'pilot', 'plans', f), 'utf8'))).find((r) => r.userId === 'amy');
    assert.equal(rec.first.plan.asa, 'IE'); assert.equal(rec.later.length, 1); assert.equal(rec.submissions, 2); assert.equal(rec.patient, 'p61');
    // a signed-out session loses access again
    await call(s.base, 'POST', '/api/sync/logout', { token: amy });
    assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: amy })).status, 401);
  } finally { s.close(); }
});

test('patient ids are ids, not paths; unknown patients have no key; oversized plans are refused', async () => {
  const s = await serve(OUT);
  try {
    const t = await account(s.base, 'cal');
    for (const id of ['', '../p61', 'p61.json', 'P61', 'p61/../p62', '..%2f..%2fusers', 'p61%00', 'a'.repeat(64), 'p99']) {
      const q = `patient=${encodeURIComponent(id)}`;
      assert.ok([400, 404].includes((await call(s.base, 'POST', `/api/pilot/plan?${q}`, { token: t, body: { plan: { a: 'b' } } })).status), `plan ${id}`);
      assert.equal((await call(s.base, 'GET', `/api/pilot/key?${q}`, { token: t })).status, 404, `key ${id}`);
    }
    assert.equal(readdirSync(join(s.data, 'pilot', 'plans')).length, 0);
    assert.equal((await call(s.base, 'POST', '/api/pilot/plan?patient=p61', { token: t, body: { plan: { big: 'x'.repeat(70000) } } })).status, 413);
    for (const m of ['PUT', 'DELETE']) assert.equal((await call(s.base, m, '/api/pilot/key?patient=p61', { token: t })).status, 404);
  } finally { s.close(); }
});

test('a whole checkout refuses the key files too, and still releases keys through the route', async () => {
  const s = await serve(REPO);
  try {
    const t = await account(s.base, 'dee');
    for (const token of [null, t]) assert.equal((await call(s.base, 'GET', '/data/pilot-original/answer-keys/p61.json', { token })).status, 404);
    assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: t })).status, 403);
    await call(s.base, 'POST', '/api/pilot/plan?patient=p61', { token: t, body: { plan: { a: 'b' } } });
    assert.equal((await call(s.base, 'GET', '/api/pilot/key?patient=p61', { token: t })).json.key.id, 'p61');
  } finally { s.close(); }
});

test('keysDir: the stated folder, then the export\'s protected folder, then the checkout; hasContent', () => {
  assert.equal(keysDir(OUT, {}), `${OUT}.protected/answer-keys`);
  assert.equal(keysDir(REPO, {}), join(REPO, 'data', 'pilot-original', 'answer-keys'));
  const d = mkdtempSync(join(tmpdir(), 'overlord-prot-')); mkdirSync(join(d, 'answer-keys')); writeFileSync(join(d, 'answer-keys', 'p61.json'), '{}');
  assert.equal(keysDir(OUT, { OVERLORD_PROTECTED: d }), join(d, 'answer-keys')); rmSync(d, { recursive: true });
  assert.equal(keysDir(tmpdir(), {}), null);
  for (const v of [{ a: 'x' }, { a: { b: [0] } }, { a: false }]) assert.equal(hasContent(v), true);
  for (const v of [null, {}, { a: '' }, { a: [' ', null] }, []]) assert.equal(hasContent(v), false);
  for (const p of ['/data/pilot-original/answer-keys/p61.json', '/x/Answer-Keys/y', '/PILOT_EXPORT_MANIFEST.json', '/pilot-export.json', '/PILOT_EXPORT.json']) assert.equal(staticDenied(p, {}), true, p);
  assert.equal(staticDenied('/data/world/pilot.json', {}), false); assert.equal(staticDenied('/data/pilot-original/index.json', {}), false);
});

test('a pilot export answers /sw.js with a worker that deletes caches and unregisters; a checkout serves its own sw.js', async () => {
  const s = await serve(OUT);
  try {
    assert.ok(!existsSync(join(OUT, 'sw.js')));
    const r = await fetch(s.base + '/sw.js'); const text = await r.text();
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /javascript/); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.equal(r.headers.get('clear-site-data'), '"cache"');
    assert.equal(text, TOMBSTONE_SW); assert.match(text, /caches\.delete/); assert.match(text, /registration\.unregister/); assert.ok(!/addEventListener\('fetch'/.test(text), 'no fetch handler: nothing is served from a cache');
    assert.ok(!/localStorage|"storage"/.test(text + r.headers.get('clear-site-data')), 'saves and the session are not cleared');
    const miss = await fetch(s.base + '/data/questions/week-1.js'); assert.equal(miss.status, 404); assert.equal(miss.headers.get('cache-control'), 'no-store');
  } finally { s.close(); }
  const c = await serve(REPO);
  try { const t = await (await fetch(c.base + '/sw.js')).text(); assert.match(t, /CACHE_VERSION/); } finally { c.close(); }
});
