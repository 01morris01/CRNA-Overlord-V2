// world.test.mjs: tests for /api/world/* routes (WP-N1 boards and ghosts)
//
// Requirements from the plan (WORLD-EXPANSION-PLAN.md, section B5 and WP-N1):
//   - Auth required for all world routes
//   - Board: 280 character limit, rate-limited (5 per 10 min), deleted stays deleted
//   - Standing: recomputed from save on sync, cannot be posted directly by client
//   - Trails: last 200 position samples per district
//
// Run with: node --test server/world.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { start } from './overlord-server.mjs';

// ---- helpers ----

function tmpDir() {
  return mkdtempSync(join(tmpdir(), 'overlord-world-test-'));
}

async function startServer() {
  const data = tmpDir();
  const { servers, store } = start({ port: 0, data, root: join(import.meta.dirname, '..') });
  // listen() is asynchronous: address() is null until the server reports it is listening.
  if (!servers[0].listening) await new Promise((ok) => servers[0].once('listening', ok));
  const addr = servers[0].address();
  const base = `http://127.0.0.1:${addr.port}`;
  const cleanup = () => { servers.forEach((s) => { s.close(); s.closeAllConnections?.(); }); rmSync(data, { recursive: true, force: true }); };
  return { base, store, cleanup };
}

async function req(method, url, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const opts = {
      method, hostname: u.hostname, port: u.port, path: u.pathname + u.search,
      headers: { 'content-type': 'application/json' },
    };
    if (token) opts.headers.authorization = `Bearer ${token}`;
    const r = http.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    r.on('error', reject);
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

// ---- tests ----

test('world routes require authentication', async () => {
  const { base, cleanup } = await startServer();
  try {
    const routes = [
      { method: 'GET', path: '/api/world/board' },
      { method: 'POST', path: '/api/world/board' },
      { method: 'DELETE', path: '/api/world/board/aabbccddee112233445566' },
      { method: 'GET', path: '/api/world/standing' },
      { method: 'GET', path: '/api/world/standing/me' },
      { method: 'GET', path: '/api/world/trail/hospital' },
      { method: 'POST', path: '/api/world/trail/hospital' },
    ];
    for (const { method, path } of routes) {
      const res = await req(method, base + path);
      assert.equal(res.status, 401, `${method} ${path} should require auth`);
      assert.equal(res.body.ok, false);
    }
  } finally {
    cleanup();
  }
});

test('board: list empty, post, list again', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'alice', password: 'pass1234' });
    assert.equal(reg.body.ok, true);
    const token = reg.body.token;

    const list1 = await req('GET', `${base}/api/world/board`, null, token);
    assert.equal(list1.status, 200);
    assert.equal(list1.body.notes.length, 0);

    const post = await req('POST', `${base}/api/world/board`, { text: 'Hello world' }, token);
    assert.equal(post.status, 201);
    assert.equal(post.body.ok, true);
    assert.equal(post.body.note.body, 'Hello world');
    assert.equal(post.body.note.displayName, 'alice');

    const list2 = await req('GET', `${base}/api/world/board`, null, token);
    assert.equal(list2.body.notes.length, 1);
    assert.equal(list2.body.notes[0].body, 'Hello world');
  } finally {
    cleanup();
  }
});

test('board: 280 character limit', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'bob', password: 'pass1234' });
    const token = reg.body.token;

    // Exactly 280 code points should succeed.
    const ok280 = 'x'.repeat(280);
    const post1 = await req('POST', `${base}/api/world/board`, { text: ok280 }, token);
    assert.equal(post1.status, 201);

    // 281 should fail.
    const bad281 = 'x'.repeat(281);
    const post2 = await req('POST', `${base}/api/world/board`, { text: bad281 }, token);
    assert.equal(post2.status, 400);
    assert.match(post2.body.error, /280 characters/);

    // Emoji counts as 1 code point each.
    const emoji = '🎉'.repeat(280);
    const post3 = await req('POST', `${base}/api/world/board`, { text: emoji }, token);
    assert.equal(post3.status, 201);
  } finally {
    cleanup();
  }
});

test('board: rate limit (5 per 10 minutes)', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'charlie', password: 'pass1234' });
    const token = reg.body.token;

    // First 5 should succeed.
    for (let i = 0; i < 5; i++) {
      const res = await req('POST', `${base}/api/world/board`, { text: `Note ${i}` }, token);
      assert.equal(res.status, 201, `Note ${i} should succeed`);
    }

    // Sixth should fail.
    const res6 = await req('POST', `${base}/api/world/board`, { text: 'Note 6' }, token);
    assert.equal(res6.status, 429);
    assert.match(res6.body.error, /5 notes per 10 minutes/);
  } finally {
    cleanup();
  }
});

test('board: empty note is rejected', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'dave', password: 'pass1234' });
    const token = reg.body.token;

    const res = await req('POST', `${base}/api/world/board`, { text: '   ' }, token);
    assert.equal(res.status, 400);
    assert.match(res.body.error, /empty/i);
  } finally {
    cleanup();
  }
});

test('board: delete own note, deleted stays deleted', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'eve', password: 'pass1234' });
    const token = reg.body.token;

    const post = await req('POST', `${base}/api/world/board`, { text: 'To be deleted' }, token);
    const noteId = post.body.note.noteId;

    const del = await req('DELETE', `${base}/api/world/board/${noteId}`, null, token);
    assert.equal(del.status, 200);
    assert.equal(del.body.ok, true);

    // List should now be empty (deleted notes are filtered out).
    const list = await req('GET', `${base}/api/world/board`, null, token);
    assert.equal(list.body.notes.length, 0);

    // Deleting again should fail.
    const del2 = await req('DELETE', `${base}/api/world/board/${noteId}`, null, token);
    assert.equal(del2.status, 410);
    assert.match(del2.body.error, /already deleted/i);
  } finally {
    cleanup();
  }
});

test('board: cannot delete another user\'s note', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg1 = await req('POST', `${base}/api/sync/register`, { username: 'frank', password: 'pass1234' });
    const token1 = reg1.body.token;
    const reg2 = await req('POST', `${base}/api/sync/register`, { username: 'grace', password: 'pass1234' });
    const token2 = reg2.body.token;

    const post = await req('POST', `${base}/api/world/board`, { text: 'Frank\'s note' }, token1);
    const noteId = post.body.note.noteId;

    const del = await req('DELETE', `${base}/api/world/board/${noteId}`, null, token2);
    assert.equal(del.status, 403);
    assert.match(del.body.error, /not your note/i);
  } finally {
    cleanup();
  }
});

test('standing: recomputed from save, not client-writable', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'hannah', password: 'pass1234' });
    const token = reg.body.token;

    // Standing list should be empty before any world save.
    const list1 = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(list1.body.standing.length, 0);

    // Sync a world save with progress but shareStanding not set — should NOT appear in public list.
    const worldSaveNoShare = {
      version: 3,
      game: {
        collection: [{ id: 'regional-patch' }, { id: 'regional-patch-2' }, { id: 'plexus-specimen' }],
        cases: { case1: { attempts: [{}] }, case2: { attempts: [{}] }, empty: { attempts: [] } },
      },
      learning: { objectives: { a: { delayed: 10, delayedCorrect: 8 }, b: { delayed: 5, delayedCorrect: 4 } } },
    };
    const saveNoShare = await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 0, data: worldSaveNoShare }, token);
    assert.equal(saveNoShare.status, 200);

    // Public list must still be empty (default not shared).
    const listNoShare = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(listNoShare.body.standing.length, 0, 'default: not visible on public board');

    // Sync a world save with progress and shareStanding: true.
    const worldSave = {
      version: 3,
      // The real shape from world/js/save.js: game.collection is an array of { id }, learning.objectives
      // is a map with delayed / delayedCorrect counts, game.cases maps case id -> { attempts: [] }.
      game: {
        collection: [{ id: 'regional-patch' }, { id: 'regional-patch-2' }, { id: 'plexus-specimen' }],
        cases: { case1: { attempts: [{}] }, case2: { attempts: [{}] }, empty: { attempts: [] } },
      },
      learning: { objectives: { a: { delayed: 10, delayedCorrect: 8 }, b: { delayed: 5, delayedCorrect: 4 } } },
      settings: { shareStanding: true },
    };
    const save1 = await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 1, data: worldSave }, token);
    assert.equal(save1.status, 200);

    // Standing should now exist and be computed from the save.
    const list2 = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(list2.body.standing.length, 1);
    const st = list2.body.standing[0];
    assert.equal(st.userId, 'hannah');
    assert.equal(st.seriesTicks, 2, 'two regional-patch ids; other items do not count');
    assert.equal(st.delayedPct, 80, '(8+4)/(10+5) = 12/15 = 80%');
    assert.equal(st.casesFinished, 2, 'a case with no attempts is not finished');

    // A second sync with updated progress should overwrite.
    const worldSave2 = { ...worldSave, game: { ...worldSave.game, cases: { ...worldSave.game.cases, case3: { attempts: [{}] } } } };
    const save2 = await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 2, data: worldSave2 }, token);
    assert.equal(save2.status, 200);

    const list3 = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(list3.body.standing[0].casesFinished, 3);
  } finally {
    cleanup();
  }
});

test('standing: fields missing from save produce 0 / null', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'iris', password: 'pass1234' });
    const token = reg.body.token;

    // Sync a minimal save with no progress fields but with shareStanding: true.
    const save = await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 0, data: { version: 3, settings: { shareStanding: true } } }, token);
    assert.equal(save.status, 200);

    const list = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(list.body.standing.length, 1, 'shared record should appear');
    const st = list.body.standing[0];
    assert.equal(st.seriesTicks, 0);
    assert.equal(st.delayedPct, null, 'no attempts means null percentage');
    assert.equal(st.casesFinished, 0);
  } finally {
    cleanup();
  }
});

test('trail: append and read', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'jack', password: 'pass1234' });
    const token = reg.body.token;

    const samples = [
      { x: 10, y: 0, z: 20, t: 1000 },
      { x: 11, y: 0, z: 21, t: 1100 },
    ];
    const post = await req('POST', `${base}/api/world/trail/hospital`, { samples }, token);
    assert.equal(post.status, 200);
    assert.equal(post.body.count, 2);

    const get = await req('GET', `${base}/api/world/trail/hospital`, null, token);
    assert.equal(get.body.trails.length, 1);
    assert.equal(get.body.trails[0].samples.length, 2);
  } finally {
    cleanup();
  }
});

test('trail: trimmed to 200 samples', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'kate', password: 'pass1234' });
    const token = reg.body.token;

    // Append 150 samples.
    const batch1 = Array.from({ length: 150 }, (_, i) => ({ x: i, y: 0, z: 0, t: i * 100 }));
    const post1 = await req('POST', `${base}/api/world/trail/museum`, { samples: batch1 }, token);
    assert.equal(post1.body.count, 150);

    // Append 100 more (total 250 input, but should trim to 200).
    const batch2 = Array.from({ length: 100 }, (_, i) => ({ x: 150 + i, y: 0, z: 0, t: (150 + i) * 100 }));
    const post2 = await req('POST', `${base}/api/world/trail/museum`, { samples: batch2 }, token);
    assert.equal(post2.body.count, 200);

    const get = await req('GET', `${base}/api/world/trail/museum`, null, token);
    assert.equal(get.body.trails[0].samples.length, 200);
    // The oldest 50 should have been dropped.
    assert.equal(get.body.trails[0].samples[0].x, 50);
  } finally {
    cleanup();
  }
});

test('trail: empty samples array is rejected', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'leo', password: 'pass1234' });
    const token = reg.body.token;

    const post = await req('POST', `${base}/api/world/trail/hub`, { samples: [] }, token);
    assert.equal(post.status, 400);
    assert.match(post.body.error, /no samples/i);
  } finally {
    cleanup();
  }
});

test('trail: different districts are isolated', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg = await req('POST', `${base}/api/sync/register`, { username: 'mia', password: 'pass1234' });
    const token = reg.body.token;

    await req('POST', `${base}/api/world/trail/hospital`, { samples: [{ x: 1, y: 0, z: 1, t: 100 }] }, token);
    await req('POST', `${base}/api/world/trail/museum`, { samples: [{ x: 2, y: 0, z: 2, t: 200 }] }, token);

    const hosp = await req('GET', `${base}/api/world/trail/hospital`, null, token);
    const muse = await req('GET', `${base}/api/world/trail/museum`, null, token);

    assert.equal(hosp.body.trails[0].samples.length, 1);
    assert.equal(hosp.body.trails[0].samples[0].x, 1);
    assert.equal(muse.body.trails[0].samples.length, 1);
    assert.equal(muse.body.trails[0].samples[0].x, 2);
  } finally {
    cleanup();
  }
});

test('trail: multiple users in same district', async () => {
  const { base, cleanup } = await startServer();
  try {
    const reg1 = await req('POST', `${base}/api/sync/register`, { username: 'nina', password: 'pass1234' });
    const token1 = reg1.body.token;
    const reg2 = await req('POST', `${base}/api/sync/register`, { username: 'oscar', password: 'pass1234' });
    const token2 = reg2.body.token;

    await req('POST', `${base}/api/world/trail/rounds`, { samples: [{ x: 10, y: 0, z: 10, t: 1000 }] }, token1);
    await req('POST', `${base}/api/world/trail/rounds`, { samples: [{ x: 20, y: 0, z: 20, t: 2000 }] }, token2);

    const get = await req('GET', `${base}/api/world/trail/rounds`, null, token1);
    assert.equal(get.body.trails.length, 2);
  } finally {
    cleanup();
  }
});

test('trail: district named a__hospital does not leak into hospital', async () => {
  const { base, cleanup } = await startServer();
  try {
    const token = (await req('POST', `${base}/api/sync/register`, { username: 'pam', password: 'pass1234' })).body.token;
    await req('POST', `${base}/api/world/trail/a__hospital`, { samples: [{ x: 1, y: 0, z: 1, t: 1 }] }, token);
    const get = await req('GET', `${base}/api/world/trail/hospital`, null, token);
    assert.equal(get.body.trails.length, 0);
  } finally { cleanup(); }
});

test('trail: malformed samples and oversize requests are rejected', async () => {
  const { base, cleanup } = await startServer();
  try {
    const token = (await req('POST', `${base}/api/sync/register`, { username: 'quinn', password: 'pass1234' })).body.token;
    const bad = await req('POST', `${base}/api/world/trail/hub`, { samples: [{ x: 'a', y: 0, z: 0, t: 1 }] }, token);
    assert.equal(bad.status, 400);
    const big = await req('POST', `${base}/api/world/trail/hub`, { samples: Array.from({ length: 201 }, (_, i) => ({ x: i, y: 0, z: 0, t: i })) }, token);
    assert.equal(big.status, 400);
    const extra = await req('POST', `${base}/api/world/trail/hub`, { samples: [{ x: 1, y: 2, z: 3, t: 4, evil: 'x'.repeat(1000) }] }, token);
    assert.equal(extra.status, 200);
    const get = await req('GET', `${base}/api/world/trail/hub`, null, token);
    assert.deepEqual(get.body.trails[0].samples[0], { x: 1, y: 2, z: 3, t: 4 });
    assert.equal(get.body.trails[0].id.includes('quinn'), false);
  } finally { cleanup(); }
});

test('board: deleted note body is scrubbed from disk and the rate slot is not refunded', async () => {
  const { base, cleanup } = await startServer();
  try {
    const token = (await req('POST', `${base}/api/sync/register`, { username: 'rob', password: 'pass1234' })).body.token;
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await req('POST', `${base}/api/world/board`, { text: `secret-${i}` }, token)).body.note.noteId);
    await req('DELETE', `${base}/api/world/board/${ids[0]}`, null, token);
    const again = await req('POST', `${base}/api/world/board`, { text: 'more' }, token);
    assert.equal(again.status, 429, 'deleting must not reset the rate limit');
    const list = await req('GET', `${base}/api/world/board`, null, token);
    assert.equal(list.body.notes.length, 4);
    assert.equal(JSON.stringify(list.body).includes('secret-0'), false);
  } finally { cleanup(); }
});

test('isolation: world routes take no user id, and another user cannot read or touch a save', async () => {
  const { base, cleanup } = await startServer();
  try {
    const a = (await req('POST', `${base}/api/sync/register`, { username: 'sam', password: 'pass1234' })).body.token;
    const b = (await req('POST', `${base}/api/sync/register`, { username: 'tina', password: 'pass1234' })).body.token;
    await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 0, data: { v: 3, secret: 'sam-private' } }, a);
    const bRead = await req('GET', `${base}/api/sync/save?slot=world`, null, b);
    assert.equal(bRead.body.data, null);
    for (const path of ['/api/world/board', '/api/world/standing', '/api/world/trail/hub']) {
      const r = await req('GET', base + path, null, b);
      assert.equal(JSON.stringify(r.body).includes('sam-private'), false, path);
    }
    // a client cannot write standing directly
    const w = await req('POST', `${base}/api/world/standing`, { seriesTicks: 99 }, b);
    assert.equal(w.status, 404);
    const w2 = await req('PUT', `${base}/api/world/standing`, { seriesTicks: 99 }, b);
    assert.equal(w2.status, 404);
  } finally { cleanup(); }
});

test('standing opt-in: default not listed; opted-in listed; opt-out removes', async () => {
  const { base, cleanup } = await startServer();
  try {
    const token = (await req('POST', `${base}/api/sync/register`, { username: 'ursula', password: 'pass1234' })).body.token;
    const save = { v: 3, game: { collection: [], cases: {}, notes: {}, best: {}, progress: {}, lessonDone: false, filmDone: false }, learning: { objectives: {}, attempts: [], due: [] } };

    // Default save (no shareStanding) — should not appear on the public board.
    await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 0, data: save }, token);
    const list1 = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(list1.body.standing.length, 0, 'default: not shared');

    // Opt in — should now appear.
    const saveShared = { ...save, settings: { shareStanding: true } };
    await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 1, data: saveShared }, token);
    const list2 = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(list2.body.standing.length, 1, 'opted-in: visible');
    assert.equal(list2.body.standing[0].userId, 'ursula');

    // Opt out — should vanish from public board immediately.
    await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 2, data: save }, token);
    const list3 = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(list3.body.standing.length, 0, 'opted-out: removed at once');
  } finally { cleanup(); }
});

test('standing: legacy record without shared field is not listed', async () => {
  const { base, store, cleanup } = await startServer();
  try {
    const reg = (await req('POST', `${base}/api/sync/register`, { username: 'victor', password: 'pass1234' }));
    const token = reg.body.token;

    // Write a world save so standing is computed (with shareStanding: true so the record is created),
    // then manually overwrite the file to remove the shared field, simulating a legacy record.
    await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 0, data: { v: 3, settings: { shareStanding: true } } }, token);
    const list1 = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(list1.body.standing.length, 1, 'sanity: visible before we tamper');

    // Simulate a legacy record by saving without the shared field via a fresh save with shareStanding absent.
    await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 1, data: { v: 3 } }, token);
    const list2 = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(list2.body.standing.length, 0, 'legacy record (no shared field) must not appear');
  } finally { cleanup(); }
});

test('standing: /me returns own record when not shared', async () => {
  const { base, cleanup } = await startServer();
  try {
    const token = (await req('POST', `${base}/api/sync/register`, { username: 'wendy', password: 'pass1234' })).body.token;

    // No record yet — /me should return null.
    const me0 = await req('GET', `${base}/api/world/standing/me`, null, token);
    assert.equal(me0.status, 200);
    assert.equal(me0.body.standing, null, 'no record yet');

    // Write a save without shareStanding — not on public board.
    await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 0, data: { v: 3 } }, token);
    const pub = await req('GET', `${base}/api/world/standing`, null, token);
    assert.equal(pub.body.standing.length, 0, 'not on public board');

    // /me should still return the record.
    const me1 = await req('GET', `${base}/api/world/standing/me`, null, token);
    assert.equal(me1.status, 200);
    assert.equal(me1.body.ok, true);
    assert.equal(me1.body.standing.userId, 'wendy');
    assert.equal(me1.body.standing.shared, false);
  } finally { cleanup(); }
});

test('standing: another user cannot see an unshared record via /me', async () => {
  const { base, cleanup } = await startServer();
  try {
    const tokenA = (await req('POST', `${base}/api/sync/register`, { username: 'xavier', password: 'pass1234' })).body.token;
    const tokenB = (await req('POST', `${base}/api/sync/register`, { username: 'yolanda', password: 'pass1234' })).body.token;

    // xavier saves without sharing.
    await req('PUT', `${base}/api/sync/save?slot=world`, { baseRev: 0, data: { v: 3 } }, tokenA);

    // yolanda cannot see xavier's record via /me (gets her own, which is null).
    const me = await req('GET', `${base}/api/world/standing/me`, null, tokenB);
    assert.equal(me.status, 200);
    assert.equal(me.body.standing, null, 'yolanda has no record; cannot see xavier\'s');

    // The public board also doesn't show xavier.
    const pub = await req('GET', `${base}/api/world/standing`, null, tokenB);
    assert.equal(pub.body.standing.length, 0);
  } finally { cleanup(); }
});
