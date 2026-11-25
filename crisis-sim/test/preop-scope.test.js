// preop-scope.test.js: pre-op work (care plan, interview, chart ticks) belongs to the signed-in user and follows them.
//
//   J2  a second account in the same browser starts with nothing, and signing out of a synced account clears it
//   J3  a plan submitted on device A is on device B after sign-in
//
// Like save-sync.test.js this runs the real client modules (core/auth.js, core/sync.js, core/preop.js and the workstation's
// own storage helpers) against a real HTTP server with one stub localStorage per device.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../../server/overlord-server.mjs';
import { openStore } from '../../server/store.mjs';
import { loadStoredPlan, saveStoredPlan } from '../../ui/carePlanSheet.js';
import { readInterview, writeInterview } from '../../ui/studentWorkflow.js';
import { readStudentSession, writeStudentSession } from '../../ui/studentChannel.js';
import { planStatus, pointWorkstationAt } from '../../world/js/cases.js';
import { createStorageSync } from '../../ui/remoteLink.js';
import { planKey, interviewKey, studentSessionKey, parseKey, neutralKey, localKey, SESSION_KEY } from '../../core/userScope.js';
import * as preop from '../../core/preop.js';

function storage() {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); }, key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; }, map };
}
const signIn = (st, userId) => st.setItem(SESSION_KEY, JSON.stringify({ userId, displayName: userId }));
const plan = (asa, submitted = true) => ({ values: { asa }, savedAt: '2026-11-23T10:00:00.000Z', submittedAt: submitted ? '2026-11-23T10:00:00.000Z' : null, grade: { percent: 80, completeness: [] } });

describe('whose key it is', () => {
  it('keeps the old keys when nobody is signed in, and names the user when somebody is', () => {
    const st = storage();
    expect(planKey(st, 'p11')).toBe('overlord.careplan.v1.p11');
    expect(studentSessionKey(st)).toBe('overlord.student.session.v1');
    signIn(st, 'ana.b');
    expect(planKey(st, 'p11')).toBe('overlord.careplan.v1.u.ana%2Eb.p11');
    expect(interviewKey(st, 'p11')).toBe('overlord.interview.v1.u.ana%2Eb.p11');
    expect(studentSessionKey(st)).toBe('overlord.student.session.v1.u.ana%2Eb');
    expect(parseKey(planKey(st, 'p11'))).toEqual({ kind: 'plan', user: 'ana%2Eb', patient: 'p11' });
    expect(neutralKey(planKey(st, 'p11'))).toBe('overlord.careplan.v1.p11');
    expect(localKey(st, 'overlord.careplan.v1.p11')).toBe(planKey(st, 'p11'));
    expect(parseKey('hemodynamic_overlord_session')).toBe(null);
  });
});

describe('J2: a second student on the same computer', () => {
  it('starts with no care plan, no interview, no chart ticks and a locked operating room', () => {
    const st = storage();
    signIn(st, 'ana');
    saveStoredPlan(st, 'p11', plan('2'));
    writeInterview(st, 'p11', [{ role: 'trainee', content: 'Any allergies?' }]);
    writeStudentSession(st, { patientId: 'p11', step: 'plan', reviewed: { allergies: true }, questions: 3, updatedAt: 5 });
    expect(planStatus('p11', st)).toMatchObject({ started: true, submitted: true, percent: 80 });

    signIn(st, 'ben');      // the first student walked away without signing out
    expect(loadStoredPlan(st, 'p11')).toBe(null);
    expect(readInterview(st, 'p11')).toEqual([]);
    expect(readStudentSession(st)).toBe(null);
    expect(planStatus('p11', st)).toEqual({ started: false, submitted: false, percent: null });      // 'Take to the operating room' stays held back
    pointWorkstationAt('p11', st);
    expect(readStudentSession(st)).toMatchObject({ patientId: 'p11', step: 'chart', reviewed: {}, questions: 0 });

    signIn(st, 'ana');      // and the first student's work is still theirs
    expect(loadStoredPlan(st, 'p11').values.asa).toBe('2');
    expect(readStudentSession(st).reviewed).toEqual({ allergies: true });
  });

  it('does not show a signed-in user what an older copy of the app left under keys with no user', () => {
    const st = storage();
    st.setItem('overlord.careplan.v1.p11', JSON.stringify(plan('3')));
    st.setItem('overlord.student.session.v1', JSON.stringify({ patientId: 'p11', step: 'or' }));
    signIn(st, 'ben');
    expect(loadStoredPlan(st, 'p11')).toBe(null);
    expect(readStudentSession(st)).toBe(null);
    expect(preop.collect(st).plans).toEqual({});
  });

  it('collects, applies and clears one user\'s work without touching another\'s', () => {
    const st = storage();
    signIn(st, 'ana'); saveStoredPlan(st, 'p11', plan('2')); writeInterview(st, 'p11', [{ role: 'trainee', content: 'Hi' }]);
    signIn(st, 'ben'); saveStoredPlan(st, 'p12', plan('1', false));
    st.setItem('overlord.careplan.v1.p13', JSON.stringify(plan('4')));      // nobody's
    const bens = preop.collect(st);
    expect(Object.keys(bens.plans)).toEqual(['p12']);
    expect(JSON.stringify(preop.collect(st))).toBe(JSON.stringify(bens));      // the same work gives the same object: nothing to send twice
    const gone = preop.clear(st);
    expect(gone.sort()).toEqual(['overlord.careplan.v1.p13', 'overlord.careplan.v1.u.ben.p12']);
    signIn(st, 'ana');
    expect(Object.keys(preop.collect(st).plans)).toEqual(['p11']);
    const other = storage(); signIn(other, 'ana');
    expect(preop.apply(other, preop.collect(st))).toBe(2);
    expect(loadStoredPlan(other, 'p11').values.asa).toBe('2');
    expect(readInterview(other, 'p11')).toHaveLength(1);
  });

  it('the instructor link exchanges keys with the user taken out, and never another user\'s', () => {
    const student = storage(), instructor = storage();
    signIn(student, 'ana'); saveStoredPlan(student, 'p11', plan('2'));
    student.setItem(planKey(student, 'p12', 'ben'), JSON.stringify(plan('1')));      // left by someone else on the student's computer
    signIn(instructor, 'faculty');
    const out = createStorageSync(student).all();
    expect(Object.keys(out)).toEqual(['overlord.careplan.v1.p11']);
    expect(createStorageSync(instructor).apply(out)).toBe(1);
    expect(loadStoredPlan(instructor, 'p11').values.asa).toBe('2');
    expect(createStorageSync(instructor).apply({ 'overlord.careplan.v1.u.ana.p11': '{}' })).toBe(0);
  });
});

// ---------------------------------------------------------------- with the server
let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'overlord-preop-')); });
afterEach(() => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* windows holds files */ } });
async function withServer(fn) {
  const srv = start({ port: 0, httpsPort: 0, data: dir, root: join(import.meta.dirname, '..', '..'), cert: null, key: null });
  await new Promise((r) => srv.servers[0].once('listening', r));
  try { await fn(`http://127.0.0.1:${srv.servers[0].address().port}`); } finally { await srv.close(); }
}
const nodeFetch = globalThis.fetch;
/** One browser: its own storage and its own copy of core/auth.js (and so of core/sync.js), as in save-sync.test.js. */
async function device(base) {
  const st = storage(), d = { storage: st };
  const activate = () => { globalThis.localStorage = st; globalThis.window = globalThis; globalThis.fetch = (url, opts) => nodeFetch(String(url).startsWith('http') ? url : base + url, opts); };
  activate(); vi.resetModules();
  const mod = await import('../../core/auth.js');
  for (const k of Object.keys(mod)) { const v = mod[k]; d[k] = typeof v === 'function' ? (...a) => { activate(); return v(...a); } : v; }
  await d.syncAvailable();
  return d;
}
const settle = () => new Promise((r) => setTimeout(r, 1800));      // the debounced push

describe('J3: pre-op work follows the student', () => {
  it('a plan, an interview and the chart ticks submitted on device A are on device B after sign-in', async () => {
    await withServer(async (base) => {
      const A = await device(base);
      expect((await A.registerUser('Ana', 'hunter2!')).synced).toBe(true);
      saveStoredPlan(A.storage, 'p11', plan('2'));
      writeInterview(A.storage, 'p11', [{ role: 'trainee', content: 'When did you last eat?' }, { role: 'patient', content: 'Last night.' }]);
      writeStudentSession(A.storage, { patientId: 'p11', step: 'grade', reviewed: { allergies: true, meds: true }, questions: 1, updatedAt: 77 });
      expect(A.notePreop()).toBe(true);
      expect(A.notePreop()).toBe(false);      // nothing new: nothing queued
      await settle();
      expect(openStore(dir).read('ana', 'preop').data.plans.p11.submittedAt).toBeTruthy();

      const B = await device(base);
      expect((await B.loginUser('Ana', 'hunter2!')).synced).toBe(true);
      expect(loadStoredPlan(B.storage, 'p11')).toMatchObject({ values: { asa: '2' }, submittedAt: '2026-11-23T10:00:00.000Z' });
      expect(planStatus('p11', B.storage)).toMatchObject({ submitted: true, percent: 80 });
      expect(readInterview(B.storage, 'p11')).toHaveLength(2);
      expect(readStudentSession(B.storage)).toMatchObject({ patientId: 'p11', reviewed: { allergies: true, meds: true } });
    });
  });

  it('two devices that each plan a different patient both end with both plans', async () => {
    await withServer(async (base) => {
      const A = await device(base); await A.registerUser('Ana', 'hunter2!');
      const B = await device(base); await B.loginUser('Ana', 'hunter2!');
      saveStoredPlan(A.storage, 'p11', plan('2')); A.notePreop(); await settle();
      saveStoredPlan(B.storage, 'p12', plan('3')); B.notePreop(); await settle();      // B never saw A's plan: its write is behind and is merged
      expect(Object.keys(openStore(dir).read('ana', 'preop').data.plans).sort()).toEqual(['p11', 'p12']);
      expect(loadStoredPlan(B.storage, 'p11')).toBeTruthy();                             // and B was handed the merged copy
      await A.catchUp({ minGap: 0 });
      expect(loadStoredPlan(A.storage, 'p12')).toBeTruthy();
    });
  }, 15000);

  it('signing out of a synced account sends the work, then clears it from the browser; signing in brings it back', async () => {
    await withServer(async (base) => {
      const A = await device(base); await A.registerUser('Ana', 'hunter2!');
      saveStoredPlan(A.storage, 'p11', plan('2'));      // not yet noticed by the watcher: sign-out must still send it
      const out = await A.signOut();
      expect(out.sent).toBe(true);
      expect([...A.storage.map.keys()].filter((k) => parseKey(k))).toEqual([]);
      expect([...A.storage.map.keys()].filter((k) => /ana/.test(k))).toEqual([]);      // no save, no pre-op slot, no sync note of this account is left in the browser
      expect(A.getSession()).toBe(null);
      expect(openStore(dir).read('ana', 'preop').data.plans.p11).toBeTruthy();

      await A.registerUser('Ben', 'hunter2!');           // the next student, same browser
      expect(loadStoredPlan(A.storage, 'p11')).toBe(null);
      expect(planStatus('p11', A.storage).submitted).toBe(false);
      await A.signOut();

      await A.loginUser('Ana', 'hunter2!');
      expect(loadStoredPlan(A.storage, 'p11').values.asa).toBe('2');
    });
  });

  it('with no server behind the page, signing out leaves the work under the user\'s own keys (it is the only copy)', async () => {
    const A = await device('http://127.0.0.1:9');      // nothing listens there
    expect((await A.registerUser('Ana', 'hunter2!')).synced).toBeUndefined();
    saveStoredPlan(A.storage, 'p11', plan('2'));
    const out = await A.signOut();
    expect(out.sent).toBe(false);
    expect(A.storage.getItem('overlord.careplan.v1.u.ana.p11')).toBeTruthy();
    await A.registerUser('Ben', 'hunter2!');
    expect(loadStoredPlan(A.storage, 'p11')).toBe(null);
  });
});
