// gated.test.mjs: with OVERLORD_GATED_ASSETS=1, cast, patient, garment and narration files go only to a signed-in session.
//     node --test server/gated.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { webcrypto } from 'node:crypto';
import { start } from './overlord-server.mjs';
import { openStore } from './store.mjs';
import { COOKIE } from './private.mjs';
import { isGated, gatedPrefixes, reviewName, reviewKey, seal, open, newSecret, GATED_DEFAULT } from './gated.mjs';
import { openContainer } from '../core/reviewAsset.js';

const REPO = join(import.meta.dirname, '..');
const ON = { OVERLORD_GATED_ASSETS: '1' }, REVIEW = { OVERLORD_GATED_ASSETS: '1', OVERLORD_REVIEW_CONTAINER: '1' };
const GATED_FILES = ['/assets/people/patients.json', '/assets/characters/scrubs.glb', '/assets/characters/characters.json', '/assets/models/patient/patient-supine.glb', '/assets/audio/narration/manifest.json'];
const OPEN_FILES = ['/assets/level/level.json', '/world/js/main.js', '/assets/favicon.svg'];

async function serve(env, root = REPO) {
  const data = mkdtempSync(join(tmpdir(), 'overlord-gated-test-'));
  await openStore(data).register('student', 'student-pass-1');
  const { servers } = start({ port: 0, data, root, cert: null, key: null, env });
  if (!servers[0].listening) await new Promise((ok) => servers[0].once('listening', ok));
  return { base: `http://127.0.0.1:${servers[0].address().port}`, close: () => { servers.forEach((s) => { s.close(); s.closeAllConnections?.(); }); rmSync(data, { recursive: true, force: true }); } };
}
const get = (base, path, headers = {}, method = 'GET') => fetch(base + path, { headers, method, redirect: 'manual' });
async function signIn(base) {
  const r = await fetch(base + '/api/sync/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'student', password: 'student-pass-1' }) });
  assert.equal(r.status, 200); const set = r.headers.get('set-cookie') || ''; return { cookie: set.split(';')[0], set, token: (await r.json()).token };
}

test('the fixture files exist in the checkout (so a 200 below means the gate let it through, not that a file is missing)', async () => {
  const s = await serve({});
  try { for (const p of [...GATED_FILES, ...OPEN_FILES]) assert.equal((await get(s.base, p)).status, 200, p); } finally { s.close(); }
});

test('gate off (the default): every file is served as before, no cookie at sign-in, health says gatedAssets false', async () => {
  const s = await serve({});
  try {
    for (const p of GATED_FILES) { const r = await get(s.base, p); assert.equal(r.status, 200, p); assert.equal(r.headers.get('cache-control'), 'no-cache'); }
    const { set } = await signIn(s.base); assert.equal(set, '');
    const h = await (await get(s.base, '/api/sync/health')).json(); assert.equal(h.gatedAssets, false); assert.equal(h.reviewContainer, false);
    assert.equal((await get(s.base, '/api/assets/review-key')).status, 404);
  } finally { s.close(); }
});

test('gate on: signed out, every gated file is 401 with no body worth having; open files are unchanged', async () => {
  const s = await serve(ON);
  try {
    for (const p of GATED_FILES) for (const method of ['GET', 'HEAD']) {
      const r = await get(s.base, p, {}, method); const body = await r.text();
      assert.equal(r.status, 401, `${method} ${p}`); assert.ok(body.length < 40, p); assert.match(r.headers.get('cache-control'), /no-store/);
    }
    for (const p of ['/ASSETS/People/patients.json', '//assets/people/patients.json', '/assets/people/./patients.json', '/assets/people/../people/patients.json']) assert.notEqual((await get(s.base, p)).status, 200, `case or path tricks: ${p}`);
    for (const cookie of [`${COOKIE}=${'f'.repeat(64)}`, `${COOKIE}=`, 'session=student']) assert.equal((await get(s.base, GATED_FILES[0], { cookie })).status, 401, cookie);
    assert.equal((await get(s.base, GATED_FILES[0], { authorization: 'Bearer ' + 'a'.repeat(64) })).status, 401);
    for (const p of OPEN_FILES) assert.equal((await get(s.base, p)).status, 200, p);
    const h = await (await get(s.base, '/api/sync/health')).json(); assert.equal(h.gatedAssets, true);
  } finally { s.close(); }
});

test('gate on: signed in (cookie from sign-in, or a bearer token), gated files are 200 and no-store; folders are never listed', async () => {
  const s = await serve(ON);
  try {
    const { cookie, set, token } = await signIn(s.base);
    assert.match(set, new RegExp(`^${COOKIE}=[0-9a-f]{64}; Path=/; HttpOnly; SameSite=Strict`));
    for (const p of GATED_FILES) {
      const r = await get(s.base, p, { cookie }); await r.arrayBuffer();
      assert.equal(r.status, 200, p); assert.equal(r.headers.get('cache-control'), 'no-store, private'); assert.equal(r.headers.get('x-overlord-gated'), '1');
    }
    assert.equal((await get(s.base, GATED_FILES[1], { authorization: `Bearer ${token}` })).status, 200);
    for (const p of ['/assets/people/', '/assets/people', '/assets/people/patients/', '/assets/characters/', '/assets/audio/narration/']) assert.equal((await get(s.base, p, { cookie })).status, 404, `no listing: ${p}`);
    assert.equal((await get(s.base, '/assets/people/no-such.glb', { cookie })).status, 404);
    // a session signed in before the gate: token only, asks for the cookie
    const c2 = await fetch(s.base + '/api/sync/cookie', { method: 'POST', headers: { authorization: `Bearer ${token}` } }); assert.equal(c2.status, 200); assert.match(c2.headers.get('set-cookie'), new RegExp(`^${COOKIE}=${token};`));
    assert.equal((await fetch(s.base + '/api/sync/cookie', { method: 'POST' })).status, 401);
    // signing out closes the cookie too
    const out = await fetch(s.base + '/api/sync/logout', { method: 'POST', headers: { authorization: `Bearer ${token}` } }); assert.match(out.headers.get('set-cookie') || '', /Max-Age=0/);
    assert.equal((await get(s.base, GATED_FILES[0], { cookie })).status, 401);
  } finally { s.close(); }
});

test('review container: never sent raw; the container opens with this session key (node and WebCrypto) and not with another', async () => {
  const root = mkdtempSync(join(tmpdir(), 'overlord-gated-root-'));
  mkdirSync(join(root, 'assets/review/walter'), { recursive: true }); mkdirSync(join(root, 'world'), { recursive: true });
  const file = Buffer.from('glTF' + 'x'.repeat(5000)); writeFileSync(join(root, 'assets/review/walter/walter.glb'), file); writeFileSync(join(root, 'world/index.html'), '<p>x</p>');
  const s = await serve(REVIEW, root);
  try {
    const a = await signIn(s.base), b = await signIn(s.base);
    assert.equal((await get(s.base, '/assets/review/walter/walter.glb')).status, 401);
    assert.equal((await get(s.base, '/assets/review/walter/walter.glb', { cookie: a.cookie })).status, 404, 'not raw even when signed in');
    assert.equal((await get(s.base, '/api/assets/review?f=walter/walter.glb')).status, 401);
    for (const f of ['../../server/store.mjs', '.hidden', 'walter/../../world/index.html', '', 'walter']) assert.equal((await get(s.base, '/api/assets/review?f=' + encodeURIComponent(f), { authorization: `Bearer ${a.token}` })).status, 404, f);
    const r = await get(s.base, '/api/assets/review?f=walter/walter.glb', { authorization: `Bearer ${a.token}` }); const box = Buffer.from(await r.arrayBuffer());
    assert.equal(r.status, 200); assert.match(r.headers.get('cache-control'), /no-store/); assert.ok(!box.includes(Buffer.from('glTF')), 'the container does not carry the file in clear');
    const ka = (await (await get(s.base, '/api/assets/review-key', { authorization: `Bearer ${a.token}` })).json()).key, kb = (await (await get(s.base, '/api/assets/review-key', { authorization: `Bearer ${b.token}` })).json()).key;
    assert.notEqual(ka, kb, 'each session has its own key');
    assert.deepEqual(open(box, Buffer.from(ka, 'base64')), file);
    assert.notDeepEqual(open(box, Buffer.from(kb, 'base64')), file);
    const wk = await webcrypto.subtle.importKey('raw', Buffer.from(ka, 'base64'), { name: 'AES-CTR' }, false, ['decrypt']);
    globalThis.crypto ??= webcrypto; assert.deepEqual(Buffer.from(await openContainer(box, wk)), file, 'the page helper opens it');
  } finally { s.close(); rmSync(root, { recursive: true, force: true }); }
});

test('the rules on their own: which paths, which names, the container round trip', () => {
  assert.ok(!isGated('/assets/people/p.glb', {}));
  for (const p of ['/assets/people/p.glb', '/Assets/People/p.glb', '/assets/audio/narration/a.mp3', '/assets/characters/scrubs.glb', '/assets/garments/top.glb', '/assets/review/x']) assert.ok(isGated(p, ON), p);
  for (const p of ['/assets/level/clinical.glb', '/assets/audio/sfx.mp3', '/world/js/main.js', '/assets/peoplex/a']) assert.ok(!isGated(p, ON), p);
  assert.deepEqual(gatedPrefixes({ ...ON, OVERLORD_GATED_PATHS: '/assets/level/, ../x, /etc/' }), ['/assets/level/', '/assets/review/']);
  assert.deepEqual(gatedPrefixes(ON), [...GATED_DEFAULT]);
  for (const f of ['../a', 'a/../b', '.git/config', 'a//b', 'a b']) assert.equal(reviewName(f), null, f);
  assert.equal(reviewName('walter/walter.glb'), 'walter/walter.glb');
  const k = reviewKey(newSecret(), 't'), buf = Buffer.from('hello review'); assert.deepEqual(open(seal(buf, k), k), buf);
});
