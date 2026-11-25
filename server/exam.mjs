// exam.mjs: the in-game practice exam is scored by the server, and the answers stay with it until a sitting is handed in.
//
// Before 2026-11-25 the bank files (data/exam/items/*.json) carried every item's key and rationale and the server sent them
// to anyone, signed in or not, and the browser scored the sitting itself and wrote the result into its own save. Now, in a
// pilot export:
//   * the export tool serves a public copy of each item file (stem and options only: world/js/exam.js publicItem) and puts
//     the full files OUTSIDE the served folder (<export>.protected/exam/, beside the answer keys);
//   * POST /api/exam/submit   (signed in)  takes the finished sitting, checks it against the full bank with the exam's own
//     rules (the same world/js/exam.js the page uses: sittingProblem, scoreSitting, reviewOf), records the result under the
//     data directory, and answers with the score and the review (keys, rationales, references) for THAT sitting's questions;
//   * GET  /api/exam/review?sitting=ID   the review of a sitting this student has on the server's record; 404 for any other;
//   * GET  /api/exam/attempts            what the server has on record for this student.
// There is no route that returns a key for a question the student has not submitted an answer sheet for.
//
// The server's record is the one to trust: the save in the browser can be edited by its owner, the files here cannot.
// It also enforces what it can without the save: a sitting is recorded once (the same sitting id returns the recorded
// result, unchanged), a new sitting is refused inside the wait after a failed one and after a pass, and a sitting must be
// one this bank could have drawn (the form's version, its length, its own questions at their current versions).
// It does NOT check eligibility (the cases a student has run are in the save, which the server does not judge), and a
// student who hands in a blank sheet does see the answers to those questions, at the price of a recorded failed sitting
// and the wait; the next draw prefers questions they have not been asked.
//
// In a plain checkout (no protected folder) the full bank is read from data/exam/ and the page still scores locally,
// because the files it loads carry their keys; the routes work there too, which is how the tests run them.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBank, checkBank, offeredForms, sittingProblem, scoreSitting, reviewOf, sittingLength, PASS_PERCENT } from '../world/js/exam.js';
import { NCE } from '../world/js/wardrobe.js';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const SITTING_ID = /^s[a-z0-9]{4,40}$/, HOUR = 3600000, MAX_BODY = 64 * 1024, KEEP = 24;

/** Where the full bank is: the deploy states it (OVERLORD_PROTECTED), or the folder the export tool writes beside the export
 *  (<root>.protected/exam), or, in a plain checkout, data/exam itself. null when there is no bank. */
export function examDir(root, env = process.env) {
  const stated = (env.OVERLORD_PROTECTED || '').trim();
  for (const d of [stated && join(stated, 'exam'), `${root}.protected/exam`, join(root, 'data', 'exam')]) if (d && existsSync(join(d, 'index.json'))) return d;
  return null;
}
export function openExam(dataDir, { root, env = process.env } = {}) {
  const outDir = join(dataDir, 'exam', 'attempts'); mkdirSync(outDir, { recursive: true });
  const dir = examDir(root, env), file = (userId) => join(outDir, `${sha256(userId)}.json`);
  const read = (userId) => { try { return JSON.parse(readFileSync(file(userId), 'utf8')); } catch { return null; } };
  const write = (userId, rec) => { const f = file(userId), tmp = `${f}.${process.pid}.tmp`; writeFileSync(tmp, JSON.stringify(rec), 'utf8'); renameSync(tmp, f); };
  const flags = () => { try { return { allowDemoExam: JSON.parse(readFileSync(join(root, 'data', 'world', 'pilot.json'), 'utf8')).allowDemoExam === true || env.OVERLORD_ALLOW_DEMO_EXAM === '1' }; } catch { return { allowDemoExam: env.OVERLORD_ALLOW_DEMO_EXAM === '1' }; } };
  let cache = null;
  const bank = async () => { if (cache) return cache; const b = await loadBank(async (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))); if (b.keysHeld) throw new Error('the bank the server reads has no keys'); const bad = checkBank(b); if (bad.length) throw new Error('the bank does not pass its checks: ' + bad[0]); return (cache = b); };
  const publicAttempt = (a) => ({ id: a.id, t: a.t, form: a.form, formVersion: a.formVersion, formStatus: a.formStatus, total: a.total, correct: a.correct, percent: a.percent, pass: a.pass });
  return {
    get available() { return !!dir; },
    get dir() { return dir; },
    forget() { cache = null; },

    /** Score and record one finished sitting. { ok, attempt, score, review } or { ok: false, code, error, why }. */
    async submit(who, body, now = Date.now()) {
      const s = body && typeof body === 'object' ? body.sitting : null;
      if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, code: 400, why: 'bad-request', error: 'No sitting was sent.' };
      if (Buffer.byteLength(JSON.stringify(s)) > MAX_BODY) return { ok: false, code: 413, why: 'too-large', error: 'The sitting is too large.' };
      if (!SITTING_ID.test(String(s.id || '')) || typeof s.form !== 'string' || !Array.isArray(s.order) || !s.order.every((x) => typeof x === 'string') || !s.answers || typeof s.answers !== 'object' || Array.isArray(s.answers) || !s.itemVersions || typeof s.itemVersions !== 'object')
        return { ok: false, code: 400, why: 'bad-request', error: 'That is not a sitting.' };
      let b; try { b = await bank(); } catch (e) { return { ok: false, code: 500, why: 'bank', error: 'The question bank could not be read.' }; }
      const rec = read(who.userId) || { userId: who.userId, displayName: who.displayName, attempts: [] };
      const done = rec.attempts.find((a) => a.id === s.id);
      if (done) return { ok: true, repeated: true, attempt: publicAttempt(done), score: done.score, review: reviewOf({ answers: done.score.answers }, b) };      // recorded once: the first answer sheet stands
      if (rec.attempts.some((a) => a.pass)) return { ok: false, code: 409, why: 'passed', error: 'This account has already passed. The exam is closed to it.' };
      const last = rec.attempts.at(-1);
      if (last && now - last.t < NCE.retakeHours * HOUR) return { ok: false, code: 409, why: 'wait', until: last.t + NCE.retakeHours * HOUR, error: `There are ${NCE.retakeHours} hours between sittings.` };
      const fl = flags(), form = offeredForms(b, fl).find((f) => f.id === s.form);
      if (!form) return { ok: false, code: 409, why: 'void', detail: 'the form is not offered in this build', error: 'That form is not offered here.' };
      const sitting = { id: s.id, form: s.form, formVersion: s.formVersion, formStatus: form.status, startedAt: Number.isFinite(s.startedAt) ? s.startedAt : now, order: s.order, itemVersions: s.itemVersions,
        answers: Object.fromEntries(Object.entries(s.answers).filter(([k, v]) => s.order.includes(k) && typeof v === 'string' && v.length <= 2)) };
      const bad = sittingProblem(sitting, b, fl); if (bad) return { ok: false, code: 409, why: 'void', detail: bad, error: 'The sitting no longer matches the bank.' };
      if (sitting.order.length !== sittingLength(form) || new Set(sitting.order).size !== sitting.order.length || !sitting.order.every((id) => form.items.includes(id)))
        return { ok: false, code: 400, why: 'not-a-sitting', error: 'That is not a sitting this form gives.' };
      if (sitting.startedAt > now + 5 * 60000) return { ok: false, code: 400, why: 'not-a-sitting', error: 'That sitting starts in the future.' };
      const score = scoreSitting(sitting, b), attempt = { id: sitting.id, t: now, startedAt: sitting.startedAt, form: form.id, formVersion: form.version, formStatus: form.status, total: score.total, correct: score.correct, percent: score.percent, pass: score.percent >= PASS_PERCENT, score };
      rec.attempts.push(attempt); if (rec.attempts.length > KEEP) rec.attempts.splice(0, rec.attempts.length - KEEP); write(who.userId, rec);
      return { ok: true, repeated: false, attempt: publicAttempt(attempt), score, review: reviewOf({ answers: score.answers }, b) };
    },
    /** The review of a sitting on this student's record. */
    async review(who, sittingId) {
      const rec = read(who.userId), a = rec && SITTING_ID.test(String(sittingId || '')) ? rec.attempts.find((q) => q.id === sittingId) : null;
      if (!a) return { ok: false, code: 404, error: 'There is no such sitting on your record.' };
      let b; try { b = await bank(); } catch (e) { return { ok: false, code: 500, error: 'The question bank could not be read.' }; }
      return { ok: true, attempt: publicAttempt(a), score: a.score, review: reviewOf({ answers: a.score.answers }, b) };
    },
    attempts(who) { const rec = read(who.userId); return { ok: true, attempts: rec ? rec.attempts.map(publicAttempt) : [] }; },
  };
}
