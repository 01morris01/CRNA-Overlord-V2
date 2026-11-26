// core/pilotKey.js asks /api/pilot/released before /api/pilot/key, so a student who opens a bay before submitting a plan does
// not cause a 403 (which every browser logs as a console error). Run: node --test tools/ops/pilot_key_client.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const calls = [];
let released = [];
globalThis.localStorage = { getItem: (k) => (k === 'hemodynamic_overlord_session' ? JSON.stringify({ token: 't1' }) : null) };
globalThis.fetch = async (url) => {
  calls.push(String(url));
  const j = (status, body) => ({ ok: status === 200, status, json: async () => body });
  if (url === '/api/pilot/released') return j(200, { ok: true, patients: released });
  if (String(url).startsWith('/api/pilot/key')) return released.includes('p61') ? j(200, { ok: true, key: { id: 'p61' }, releasedAt: 'x' }) : j(403, { ok: false, released: false });
  return j(404, {});
};
const pk = await import('../../core/pilotKey.js');
const BASE = '/data/pilot-original/answer-keys';

test('not released: no request for the key itself, so no 403', async () => {
  calls.length = 0; released = [];
  const s = await pk.status(BASE, 'p61');
  assert.equal(s.released, false); assert.equal(s.why, 'not-yet'); assert.equal(s.key, null);
  assert.deepEqual(calls, ['/api/pilot/released']);
});

test('released: the key is fetched and returned', async () => {
  calls.length = 0; released = ['p61'];
  const s = await pk.status(BASE, 'p61');
  assert.equal(s.released, true); assert.deepEqual(s.key, { id: 'p61' });
  assert.deepEqual(calls, ['/api/pilot/released', '/api/pilot/key?patient=p61']);
});

test('another patient released does not release this one', async () => {
  calls.length = 0; released = ['p62'];
  assert.equal((await pk.status(BASE, 'p61')).released, false);
  assert.equal(calls.filter((c) => c.startsWith('/api/pilot/key')).length, 0);
});
