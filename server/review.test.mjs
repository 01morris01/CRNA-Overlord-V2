// review.test.mjs: who may read review drafts (review.mjs).   node --test server/review.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { reviewersFrom, reviewGet } from './review.mjs';

test('reviewers come from the operator only: env and <data>/reviewers.json, case-insensitive', () => {
  const d = mkdtempSync(join(tmpdir(), 'rv-')); writeFileSync(join(d, 'reviewers.json'), JSON.stringify(['Dr Faculty', 7, '']));
  const r = reviewersFrom(d, { OVERLORD_REVIEWERS: ' DevOne , ' });
  assert.deepEqual([...r].sort(), ['devone', 'dr faculty']);
  writeFileSync(join(d, 'reviewers.json'), '{ broken'); assert.deepEqual([...reviewersFrom(d, {})], []);
});
test('signed out 401, others 403, reviewer 200, unknown item 404', () => {
  const r = new Set(['devone']);
  assert.equal(reviewGet('spinal-kit', null, r).code, 401);
  assert.equal(reviewGet('spinal-kit', { userId: 'student' }, r).code, 403);
  const ok = reviewGet('spinal-kit', { userId: 'DevOne' }, r); assert.equal(ok.code, 200); assert.equal(ok.body.item.steps.length, 15); assert.match(ok.body.item.status, /Not reviewed by faculty/);
  assert.equal(reviewGet('../review/spinal-kit-draft', { userId: 'devone' }, r).code, 404);
});
test('every draft step names its kinds and has a source or says it is uncertain', () => {
  const { item } = reviewGet('spinal-kit', { userId: 'x' }, new Set(['x'])).body;
  for (const s of item.steps) { assert.ok(s.kinds.length); assert.ok(s.sources.every((k) => item.sources[k]), s.id); assert.ok(s.scoring); }
  assert.ok(!/validated(?! )/i.test(JSON.stringify(item).replace(/Not clinically validated/g, '')));
});

test('access answers 200 for everyone and names only whether this account reviews', () => {
  const r = new Set(['devone']);
  assert.deepEqual(reviewGet('access', null, r), { code: 200, body: { ok: true, signedIn: false, reviewer: false } });
  assert.deepEqual(reviewGet('access', { userId: 'student' }, r), { code: 200, body: { ok: true, signedIn: true, reviewer: false } });
  assert.deepEqual(reviewGet('access', { userId: 'DevOne' }, r), { code: 200, body: { ok: true, signedIn: true, reviewer: true } });
  assert.ok(!JSON.stringify(reviewGet('access', { userId: 'DevOne' }, r)).includes('steps'));
  assert.equal(reviewGet('spinal-kit', { userId: 'student' }, r).code, 403);
});
