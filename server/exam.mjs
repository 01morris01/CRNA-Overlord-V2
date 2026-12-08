// exam.mjs: the in-game practice exam is run by the server. It creates each sitting, decides who may sit, scores what is
// handed in, and gives out answers only as the policy allows. The policy itself is one object, EXAM_POLICY in
// world/js/exam.js, explained in docs/pilot/EXAM-POLICY.md; every rule in it is a game rule, owner to confirm.
//
// Routes (all need a signed-in session; the session's user is the only owner a sitting can have):
//   GET  /api/exam/status      may this account sit now, and why not; its open sitting (to resume); its record
//   POST /api/exam/start       create a sitting: the server picks the id and draws the questions. One open sitting at a time:
//                              asking again returns the same one.
//   POST /api/exam/submit      { id, answers, unfinished }: score the open sitting, record it once, close it
//   POST /api/exam/withdraw    { id }: close the open sitting without a score; nothing is revealed
//   GET  /api/exam/review?sitting=ID   the review of a scored sitting on this account's record
//   GET  /api/exam/practice    the practice-review questions with their answers (never drawn in a scored sitting)
//   GET  /api/exam/attempts    what is on record for this account
//
// What the server decides from its own state, never from what the page claims:
//   - who owns a sitting (the session), which questions it has and in what order (drawn here), its id (made here);
//   - attempts, the wait, a pass already on record, and that only one sitting is open (the record under OVERLORD_DATA/exam);
//   - whether the form may be offered (the build's allowDemoExam flag, the form's own checks, item versions);
//   - eligibility, worked out again from the RECORDS in the account's stored save with the page's own rules
//     (world/js/exam.js eligibilityFromRecords): the save's claim to be eligible is ignored.
// What is still only as strong as the save: those records themselves (three collection entries, three check-offs, ten cases
// at handover) are written by the page. See docs/pilot/EXAM-POLICY.md, "What the server cannot vouch for".
//
// Everything is checked again at submit: the account may have changed since the sitting was created.
// A sitting is recorded once. The first hand-in stands; the same hand-in again returns the same result; a different one is
// refused and the recorded result is returned with the refusal. The read-check-write of every route is done in one
// synchronous stretch (the bank is loaded before it), so two requests arriving together cannot both record.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBank, checkBank, offeredForms, sittingProblem, scoreSitting, reviewOf, practiceOf, drawItems, sittingLength, eligibilityFromRecords, unanswered, EXAM_POLICY, PASS_PERCENT } from '../world/js/exam.js';
import { NCE } from '../world/js/wardrobe.js';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const SITTING_ID = /^s[a-z0-9]{8,40}$/, HOUR = 3600000, MAX_BODY = 32 * 1024, KEEP = 24;

/** Where the full bank is: the deploy states it (OVERLORD_PROTECTED), or the folder the export tool writes beside the export
 *  (<root>.protected/exam), or, in a plain checkout, data/exam itself. null when there is no bank. */
export function examDir(root, env = process.env) {
  const stated = (env.OVERLORD_PROTECTED || '').trim();
  for (const d of [stated && join(stated, 'exam'), join(`${root}.protected`, 'exam'), join(root, 'data', 'exam')]) if (d && existsSync(join(d, 'index.json'))) return d;
  return null;
}
/** readSave(userId) returns the account's stored world save (the data, or null). Without it nobody is eligible. */
export function openExam(dataDir, { root, env = process.env, readSave = () => null, rand = Math.random } = {}) {
  const outDir = join(dataDir, 'exam', 'accounts'); mkdirSync(outDir, { recursive: true });
  const dir = examDir(root, env), file = (userId) => join(outDir, `${sha256(userId)}.json`);
  const read = (who) => { try { const r = JSON.parse(readFileSync(file(who.userId), 'utf8')); return { attempts: [], closed: [], open: null, ...r }; } catch { return { userId: who.userId, displayName: who.displayName, attempts: [], closed: [], open: null }; } };
  const write = (who, rec) => { const f = file(who.userId), tmp = `${f}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`; writeFileSync(tmp, JSON.stringify(rec), 'utf8'); renameSync(tmp, f); };
  const flags = () => { try { return { allowDemoExam: JSON.parse(readFileSync(join(root, 'data', 'world', 'pilot.json'), 'utf8')).allowDemoExam === true || env.OVERLORD_ALLOW_DEMO_EXAM === '1' }; } catch { return { allowDemoExam: env.OVERLORD_ALLOW_DEMO_EXAM === '1' }; } };
  let cache = null;
  const bank = async () => { if (cache) return cache; const b = await loadBank(async (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))); if (b.keysHeld) throw new Error('the bank the server reads has no keys'); const bad = checkBank(b); if (bad.length) throw new Error('the bank does not pass its checks: ' + bad[0]); return (cache = b); };
  const safe = async () => { try { return await bank(); } catch { return null; } };
  const pub = (a) => ({ id: a.id, t: a.t, form: a.form, formVersion: a.formVersion, formStatus: a.formStatus, total: a.total, correct: a.correct, percent: a.percent, pass: a.pass, unanswered: a.unanswered ?? 0 });
  const openPub = (o) => (o ? { id: o.id, form: o.form, formVersion: o.formVersion, formStatus: o.formStatus, startedAt: o.startedAt, order: o.order, itemVersions: o.itemVersions } : null);
  const fail = (code, why, error, more = {}) => ({ ok: false, code, why, error, ...more });
  const BANK_DOWN = () => fail(500, 'bank', 'The question bank could not be read.');
  const saveOf = (who) => { try { const s = readSave(who.userId); return s && typeof s === 'object' ? s : null; } catch { return null; } };

  /** Close a sitting left open past the limit as withdrawn. Changes `rec`; returns true when it did. */
  function expire(rec, now) { const o = rec.open; if (!o || now - o.startedAt < EXAM_POLICY.abandonHours * HOUR) return false;
    rec.closed.push({ id: o.id, form: o.form, startedAt: o.startedAt, t: o.startedAt + EXAM_POLICY.abandonHours * HOUR, how: 'withdrawn', why: `left open for ${EXAM_POLICY.abandonHours} hours` }); rec.closed = rec.closed.slice(-KEEP); rec.open = null; return true; }
  /** The time the wait started: the last scored sitting, or the last withdrawn one when the policy counts those. */
  const lastCounted = (rec) => Math.max(0, ...rec.attempts.map((a) => a.t), ...(EXAM_POLICY.withdrawnCountsForWait ? rec.closed.filter((c) => c.how === 'withdrawn').map((c) => c.t) : []));
  /** May this account have a sitting now? Everything but the open sitting. { ok } or a refusal. `b` is the bank. */
  function gate(who, rec, b, now, formId = null) {
    if (rec.attempts.some((a) => a.pass)) return fail(409, 'passed', 'This account has already passed. The exam is closed to it.');
    const last = lastCounted(rec); if (last && now - last < NCE.retakeHours * HOUR) return fail(409, 'wait', `There are ${NCE.retakeHours} hours between sittings.`, { until: last + NCE.retakeHours * HOUR });
    const fl = flags(), forms = offeredForms(b, fl), form = formId ? forms.find((f) => f.id === formId) : forms[0];
    if (!form) return fail(409, 'no-form', b.forms.some((f) => f.status === 'demo') && !fl.allowDemoExam ? 'Demonstration forms are switched off in this build, and there is no faculty-reviewed form yet.' : 'There is no form to sit.');
    const save = saveOf(who); if (!save) return fail(403, 'not-eligible', 'There is no saved progress on the server for this account, so it is not eligible yet.', { eligibility: eligibilityFromRecords(null, now) });
    const e = eligibilityFromRecords(save, now); if (!e.ok) return fail(403, 'not-eligible', 'The records in your saved progress do not yet meet the requirements to sit.', { eligibility: e });
    return { ok: true, form, flags: fl, eligibility: e };
  }
  /** The result of a recorded sitting, as every route returns it. */
  const result = (a, b, more = {}) => ({ ok: true, attempt: pub(a), score: a.score, review: reviewOf({ answers: a.score.answers }, b), ...more });
  const sameAnswers = (x, y) => { const k = (o) => JSON.stringify(Object.keys(o || {}).sort().map((q) => [q, o[q]])); return k(x) === k(y); };
  const clean = (answers, order) => Object.fromEntries(Object.entries(answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {}).filter(([k, v]) => order.includes(k) && typeof v === 'string' && /^[a-e]$/.test(v)));

  return {
    get available() { return !!dir; },
    get dir() { return dir; },
    forget() { cache = null; },

    async status(who, now = Date.now()) { const b = await safe(); if (!b) return BANK_DOWN();
      const rec = read(who); if (expire(rec, now)) write(who, rec);
      const g = rec.open ? { ok: true } : gate(who, rec, b, now), bad = rec.open ? sittingProblem({ ...rec.open, answers: {} }, b, flags()) : null;
      return { ok: true, maySit: g.ok && !bad, why: g.ok ? (bad ? 'void' : null) : g.why, message: g.ok ? null : g.error, until: g.until ?? null, eligibility: g.eligibility ?? (rec.open ? null : eligibilityFromRecords(saveOf(who), now)), open: bad ? null : openPub(rec.open), openProblem: bad,
        attempts: rec.attempts.map(pub), closed: rec.closed.map((c) => ({ id: c.id, t: c.t, how: c.how, why: c.why })), policy: EXAM_POLICY }; },

    /** Create a sitting, or return the one already open. The server picks the id and the questions. */
    async start(who, body = {}, now = Date.now()) { const b = await safe(); if (!b) return BANK_DOWN();
      const rec = read(who); let changed = expire(rec, now);
      if (rec.open) { const bad = sittingProblem({ ...rec.open, answers: {} }, b, flags());
        if (!bad) { if (changed) write(who, rec); return { ok: true, resumed: true, sitting: openPub(rec.open) }; }
        rec.closed.push({ id: rec.open.id, form: rec.open.form, startedAt: rec.open.startedAt, t: now, how: 'void', why: bad }); rec.closed = rec.closed.slice(-KEEP); rec.open = null; changed = true; }      // the bank changed under it: closed, no score, no wait
      const g = gate(who, rec, b, now, typeof body.form === 'string' ? body.form : null); if (!g.ok) { if (changed) write(who, rec); return g; }
      const seen = new Set(rec.attempts.flatMap((a) => a.score.answers.map((q) => q.id))), order = drawItems(b, g.form, rand, seen);
      if (order.length !== sittingLength(g.form)) return fail(500, 'bank', 'The form could not give a full sitting.');
      rec.open = { id: 's' + randomBytes(12).toString('hex'), form: g.form.id, formVersion: g.form.version, formStatus: g.form.status, startedAt: now, order, itemVersions: Object.fromEntries(order.map((id) => [id, b.items[id].version])) };
      write(who, rec); return { ok: true, resumed: false, sitting: openPub(rec.open) }; },

    /** Score the open sitting and record it once. */
    async submit(who, body, now = Date.now()) {
      if (!body || typeof body !== 'object' || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body)) > MAX_BODY) return fail(400, 'bad-request', 'That is not a hand-in.');
      const id = String(body.id ?? (body.sitting && body.sitting.id) ?? ''); if (!SITTING_ID.test(id)) return fail(400, 'bad-request', 'That is not a sitting.');
      const b = await safe(); if (!b) return BANK_DOWN();
      // ---- from here to the write there is no await: one hand-in at a time
      const rec = read(who), done = rec.attempts.find((a) => a.id === id);
      if (done) { const answers = clean(body.answers, done.score.answers.map((q) => q.id)), same = sameAnswers(answers, done.given);
        return same ? result(done, b, { repeated: true }) : { ...fail(409, 'already-recorded', 'This sitting was already handed in. The first hand-in stands.'), first: result(done, b, { repeated: true }) }; }
      if (rec.closed.some((c) => c.id === id)) { const c = rec.closed.find((q) => q.id === id); return fail(409, c.how === 'void' ? 'void' : 'withdrawn', c.how === 'void' ? 'That sitting was closed without a score because the question bank changed.' : 'That sitting was withdrawn. Nothing was scored.', { detail: c.why }); }
      if (!rec.open || rec.open.id !== id) return fail(404, 'no-sitting', 'There is no such sitting open for this account.');      // someone else's id, a made-up id, or one already gone: all the same answer
      if (expire(rec, now)) { write(who, rec); return fail(409, 'withdrawn', `That sitting was left open for more than ${EXAM_POLICY.abandonHours} hours and was closed without a score.`); }
      const o = rec.open, fl = flags(), bad = sittingProblem({ ...o, answers: {} }, b, fl);
      if (bad) { rec.closed.push({ id: o.id, form: o.form, startedAt: o.startedAt, t: now, how: 'void', why: bad }); rec.closed = rec.closed.slice(-KEEP); rec.open = null; write(who, rec); return fail(409, 'void', 'The sitting no longer matches the question bank. It was closed without a score and there is no wait.', { detail: bad }); }
      if (rec.attempts.some((a) => a.pass)) return fail(409, 'passed', 'This account has already passed.');
      const save = saveOf(who), e = eligibilityFromRecords(save, now); if (!e.ok) return fail(403, 'not-eligible', 'The records in your saved progress no longer meet the requirements to sit. The sitting stays open.', { eligibility: e });
      const answers = clean(body.answers, o.order), left = unanswered({ order: o.order, answers });
      if (left.length && EXAM_POLICY.unfinishedNeedsConfirmation && body.unfinished !== true) return fail(409, 'unfinished', `${left.length} question${left.length === 1 ? ' is' : 's are'} unanswered. Hand in unfinished only on purpose: unanswered questions count as wrong and their answers are not shown afterwards.`, { left: left.length });
      const score = scoreSitting({ ...o, answers }, b), attempt = { id: o.id, t: now, startedAt: o.startedAt, form: o.form, formVersion: o.formVersion, formStatus: o.formStatus, total: score.total, correct: score.correct, percent: score.percent, pass: score.percent >= PASS_PERCENT, unanswered: left.length, given: answers, score };
      rec.attempts.push(attempt); if (rec.attempts.length > KEEP) rec.attempts.splice(0, rec.attempts.length - KEEP); rec.open = null; write(who, rec);
      return result(attempt, b, { repeated: false }); },

    /** Close the open sitting without a score. Nothing is revealed; the wait applies as the policy says. */
    async withdraw(who, body, now = Date.now()) { const id = String((body && body.id) || ''); if (!SITTING_ID.test(id)) return fail(400, 'bad-request', 'That is not a sitting.');
      const rec = read(who); if (rec.closed.some((c) => c.id === id && c.how === 'withdrawn')) return { ok: true, repeated: true, withdrawn: id, until: EXAM_POLICY.withdrawnCountsForWait ? lastCounted(rec) + NCE.retakeHours * HOUR : null };
      if (rec.attempts.some((a) => a.id === id)) return fail(409, 'already-recorded', 'That sitting was already handed in and scored.');
      if (!rec.open || rec.open.id !== id) return fail(404, 'no-sitting', 'There is no such sitting open for this account.');
      rec.closed.push({ id, form: rec.open.form, startedAt: rec.open.startedAt, t: now, how: 'withdrawn', why: 'withdrawn by the student' }); rec.closed = rec.closed.slice(-KEEP); rec.open = null; write(who, rec);
      return { ok: true, repeated: false, withdrawn: id, until: EXAM_POLICY.withdrawnCountsForWait ? now + NCE.retakeHours * HOUR : null }; },

    /** The review of a scored sitting on this account's record. */
    async review(who, sittingId) { const rec = read(who), a = SITTING_ID.test(String(sittingId || '')) ? rec.attempts.find((q) => q.id === sittingId) : null;
      if (!a) return fail(404, 'no-sitting', 'There is no such scored sitting on your record.');
      const b = await safe(); if (!b) return BANK_DOWN(); return result(a, b); },

    /** Practice review: the set-aside questions with their answers. Records nothing. Offered wherever a form is. */
    async practice(who) { const b = await safe(); if (!b) return BANK_DOWN(); const form = offeredForms(b, flags())[0]; if (!form) return fail(409, 'no-form', 'There is no form in this build.');
      return { ok: true, form: form.id, formVersion: form.version, label: 'Practice review: answers are shown, nothing is scored or recorded, and these questions are never asked in a scored sitting.', questions: practiceOf(b, form) }; },

    attempts(who) { const rec = read(who); return { ok: true, attempts: rec.attempts.map(pub), closed: rec.closed.map((c) => ({ id: c.id, t: c.t, how: c.how })), open: rec.open ? rec.open.id : null }; },
  };
}
