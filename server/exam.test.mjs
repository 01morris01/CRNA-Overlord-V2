// The in-game practice exam as the server runs it (server/exam.mjs): who may sit, who owns a sitting, what a hand-in reveals,
// and that a sitting is recorded once. Module-level tests control the clock; the HTTP tests go through the real server on a
// real export.      node --test server/exam.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, cpSync, readFileSync, writeFileSync, mkdirSync, readdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openExam, examDir } from './exam.mjs';
import { start } from './overlord-server.mjs';
import { writeExport } from '../tools/pilot_export.mjs';
import * as X from '../world/js/exam.js';
import * as P from '../world/js/program.js';
import { NCE } from '../world/js/wardrobe.js';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..'), HOUR = 3600000, T0 = 1790000000000, WAIT = NCE.retakeHours * HOUR;
const full = await X.loadBank(async (f) => JSON.parse(readFileSync(join(REPO, 'data/exam', f), 'utf8'))), form = full.forms[0];
const ANSWERS = /"key"\s*:|"rationale"|"references"\s*:\s*\[\s*\{|"supports"/;
/** A save whose RECORDS make the account eligible (six tasks, ten cases), as the page would have written them. */
function eligibleSave() { const a = (kind, more = {}) => ({ t: T0 - 9 * 24 * HOUR, kind, inductionPass: kind === 'emergence' ? null : true, emergencePass: true, steps: 'memory', rubricOpened: false, ended: 'handover', ...more });
  const s = { v: 3, createdAt: T0 - 10 * 24 * HOUR, character: null, game: { collection: ['plexus-specimen', 'airway-sections', 'regional-patch'].map((id) => ({ id, at: T0 - 9 * 24 * HOUR, from: 't' })), or: { cases: { p51: { attempts: [a('standard')] }, p52: { attempts: [a('rsi')] } } } }, learning: { objectives: {}, attempts: [], due: [] } };
  for (let i = 1; i <= NCE.casesToSit; i++) s.game.or.cases['p' + String(i).padStart(2, '0')] = { attempts: [a('standard', { steps: 'list' })] }; P.settleProgram(s, T0 - 24 * HOUR); return s; }
/** A save that only CLAIMS eligibility: milestones and dates set, no records behind them. */
const claimedSave = () => ({ v: 3, game: { program: { v: 1, milestones: { clinicals: { at: 1 }, 'nce-eligible': { at: 2 } }, unlocks: [], sitting: null, voided: [] }, wardrobe: { v: 1, clinicalAt: 1, graduateAt: null, outfit: null, crest: false }, nce: { attempts: [], passedAt: null } } });
/** An export-shaped site in a temp folder, and an exam opened on it with saves the test controls. */
function site({ demo = true } = {}) { const dir = mkdtempSync(join(tmpdir(), 'exam-srv-')), root = join(dir, 'site'), prot = root + '.protected', data = join(dir, 'data'), saves = new Map(); let seed = 11;
  cpSync(join(REPO, 'data/exam'), join(prot, 'exam'), { recursive: true }); mkdirSync(join(root, 'data/world'), { recursive: true }); const flag = (on) => writeFileSync(join(root, 'data/world/pilot.json'), JSON.stringify({ contentSet: 'pilot-original', allowDemoExam: on })); flag(demo);
  const exam = openExam(data, { root, env: {}, readSave: (u) => saves.get(u) ?? null, rand: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } });
  return { dir, root, prot, data, exam, saves, flag, who: (n, save = eligibleSave()) => { const w = { userId: 'u-' + n, displayName: n }; if (save) saves.set(w.userId, save); return w; }, done: () => rmSync(dir, { recursive: true, force: true }) }; }
const fill = (sitting, right, blank = 0) => { const a = {}; sitting.order.forEach((q, i) => { if (i >= sitting.order.length - blank) return; const it = full.items[q]; a[q] = i < right ? it.key : it.options.find((o) => o.id !== it.key).id; }); return a; };

// ------------------------------------------------------------------------------------------------ eligibility and creation
test('the full bank is found in the protected folder first, then beside a checkout', () => { const s = site(); assert.equal(examDir(s.root, {}), join(s.prot, 'exam')); assert.equal(examDir(REPO, {}), join(REPO, 'data/exam')); assert.equal(examDir(join(s.dir, 'nowhere'), {}), null); s.done(); });
test('eligibility is the server\'s: no save, a save that only claims it, and short records are all refused at start', async () => { const s = site();
  const none = await s.exam.start(s.who('none', null), {}, T0); assert.equal(none.why, 'not-eligible'); assert.equal(none.code, 403);
  const claim = await s.exam.start(s.who('claim', claimedSave()), {}, T0); assert.equal(claim.why, 'not-eligible'); assert.equal(claim.eligibility.tasksDone, 0); assert.equal(claim.eligibility.cases, 0);
  const short = eligibleSave(); delete short.game.or.cases.p01; const sh = await s.exam.start(s.who('short', short), {}, T0); assert.equal(sh.why, 'not-eligible'); assert.equal(sh.eligibility.cases, NCE.casesToSit - 1);
  const aided = eligibleSave(); aided.game.or.cases.p51.attempts[0].steps = 'list'; assert.equal((await s.exam.start(s.who('aided', aided), {}, T0)).why, 'not-eligible');
  const st = await s.exam.status(s.who('claim2', claimedSave()), T0); assert.equal(st.maySit, false); assert.equal(st.why, 'not-eligible'); assert.equal(st.policy.label, 'game rule, owner to confirm');
  assert.equal(readdirSync(join(s.data, 'exam/accounts')).length, 0, 'a refused start leaves no record'); s.done(); });
test('the server creates the sitting: its own id, its own draw, balanced, never a practice question; the page\'s wishes are ignored', async () => { const s = site(), ann = s.who('ann');
  const r = await s.exam.start(ann, { id: 'smine000001', order: ['DEMO-MON-001'], form: 'demo-a', itemVersions: {} }, T0); assert.equal(r.ok, true); assert.equal(r.resumed, false); const sit = r.sitting;
  assert.match(sit.id, /^s[a-f0-9]{24}$/); assert.notEqual(sit.id, 'smine000001'); assert.equal(sit.order.length, 24); assert.equal(new Set(sit.order).size, 24); assert.ok(sit.order.every((q) => form.items.includes(q) && !form.practice.includes(q)));
  const per = {}; for (const q of sit.order) per[full.items[q].objectives[0]] = (per[full.items[q].objectives[0]] || 0) + 1; assert.equal(Object.keys(per).length, Object.keys(full.objectives).length); assert.ok(Math.max(...Object.values(per)) - Math.min(...Object.values(per)) <= 1);
  assert.ok(!ANSWERS.test(JSON.stringify(r)), 'creating a sitting reveals no answer'); assert.deepEqual(Object.keys(sit).sort(), ['form', 'formStatus', 'formVersion', 'id', 'itemVersions', 'order', 'startedAt']);
  const again = await s.exam.start(ann, {}, T0 + HOUR); assert.equal(again.resumed, true); assert.deepEqual(again.sitting, sit, 'one open sitting at a time: asking again returns the same one');
  assert.equal((await s.exam.start(ann, { form: 'nope' }, T0 + HOUR)).resumed, true); s.done(); });
test('a demonstration form is offered only where the build allows it, at start and again at submit', async () => { const s = site({ demo: false }), ann = s.who('ann');
  assert.equal((await s.exam.start(ann, {}, T0)).why, 'no-form'); s.flag(true); const r = await s.exam.start(ann, {}, T0); assert.equal(r.ok, true);
  s.flag(false); const sub = await s.exam.submit(ann, { id: r.sitting.id, answers: fill(r.sitting, 24) }, T0 + HOUR); assert.equal(sub.why, 'void'); assert.match(sub.detail, /switched off/);
  s.flag(true); assert.equal(s.exam.attempts(ann).attempts.length, 0); assert.equal((await s.exam.start(ann, {}, T0 + HOUR + 1)).resumed, false, 'a void sitting has no wait'); s.done(); });

// ------------------------------------------------------------------------------------------------ ownership and forged ids
test('a sitting belongs to the session that created it: another account, a made-up id and a client-built sitting are all refused the same way', async () => { const s = site(), ann = s.who('ann'), bo = s.who('bo'), r = await s.exam.start(ann, {}, T0), answers = fill(r.sitting, 24);
  for (const [who, body] of [[bo, { id: r.sitting.id, answers }], [bo, { id: 's' + 'a'.repeat(24), answers }], [ann, { id: 's' + 'b'.repeat(24), answers }], [bo, { sitting: { id: 'sforged00001', form: 'demo-a', formVersion: form.version, order: r.sitting.order, itemVersions: r.sitting.itemVersions }, answers }]]) {
    const x = await s.exam.submit(who, body, T0 + HOUR); assert.equal(x.ok, false); assert.equal(x.why, 'no-sitting'); assert.equal(x.code, 404); assert.ok(!ANSWERS.test(JSON.stringify(x))); }
  assert.equal((await s.exam.withdraw(bo, { id: r.sitting.id }, T0 + HOUR)).why, 'no-sitting'); assert.equal((await s.exam.review(bo, r.sitting.id)).code, 404);
  for (const bad of [null, [], { id: '../x' }, { id: 5 }, {}]) assert.equal((await s.exam.submit(ann, bad, T0 + HOUR)).why, 'bad-request');
  assert.deepEqual(s.exam.attempts(bo).attempts, []); assert.equal(s.exam.attempts(ann).open, r.sitting.id, 'her sitting is untouched'); s.done(); });
test('the server scores ITS questions: answers to questions it did not draw are ignored, and the score equals the page\'s own scoring', async () => { const s = site(), ann = s.who('ann'), r = await s.exam.start(ann, {}, T0), outside = form.items.find((q) => !r.sitting.order.includes(q));
  const answers = { ...fill(r.sitting, 17), [outside]: full.items[outside].key, 'NOT-AN-ITEM': 'a' }, sub = await s.exam.submit(ann, { id: r.sitting.id, answers, order: [outside], itemVersions: {} }, T0 + HOUR);
  const local = X.scoreSitting({ ...r.sitting, answers: fill(r.sitting, 17) }, full); assert.equal(sub.ok, true); assert.deepEqual(sub.score, JSON.parse(JSON.stringify(local))); assert.equal(sub.attempt.percent, 70); assert.equal(sub.attempt.pass, false); assert.equal(sub.review.length, 24); s.done(); });

// ------------------------------------------------------------------------------------------------ the policy
test('POLICY unfinished: a hand-in with blanks needs the explicit confirmation; then blanks are wrong and their answers are withheld', async () => { const s = site(), ann = s.who('ann'), r = await s.exam.start(ann, {}, T0), answers = fill(r.sitting, 20, 4), blanks = r.sitting.order.slice(20);
  const no = await s.exam.submit(ann, { id: r.sitting.id, answers }, T0 + HOUR); assert.equal(no.why, 'unfinished'); assert.equal(no.left, 4); assert.ok(!ANSWERS.test(JSON.stringify(no))); assert.equal(s.exam.attempts(ann).open, r.sitting.id, 'still open');
  assert.equal((await s.exam.submit(ann, { id: r.sitting.id, answers, unfinished: 'yes' }, T0 + HOUR)).why, 'unfinished', 'only the literal confirmation counts');
  const yes = await s.exam.submit(ann, { id: r.sitting.id, answers, unfinished: true }, T0 + HOUR); assert.equal(yes.ok, true); assert.equal(yes.attempt.correct, 20); assert.equal(yes.attempt.unanswered, 4); assert.equal(yes.attempt.percent, 83);
  const text = JSON.stringify(yes); for (const q of blanks) { const row = yes.review.find((x) => x.id === q); assert.equal(row.withheld, true); assert.ok(!('key' in row) && !('rationale' in row)); assert.ok(!text.includes(full.items[q].rationale)); }
  assert.equal(yes.review.filter((x) => x.key && x.rationale).length, 20); const later = await s.exam.review(ann, r.sitting.id); assert.equal(later.review.filter((x) => x.withheld).length, 4, 'and stays withheld in every later review'); s.done(); });
test('POLICY blank hand-in: an entirely blank sitting scores 0, reveals no answer at all, and the wait applies', async () => { const s = site(), ann = s.who('ann'), r = await s.exam.start(ann, {}, T0);
  const sub = await s.exam.submit(ann, { id: r.sitting.id, answers: {}, unfinished: true }, T0 + HOUR); assert.equal(sub.attempt.correct, 0); assert.equal(sub.attempt.unanswered, 24); assert.ok(sub.review.every((q) => q.withheld)); assert.ok(!ANSWERS.test(JSON.stringify(sub)), 'nothing in the response gives an answer away');
  assert.ok(!ANSWERS.test(JSON.stringify(await s.exam.review(ann, r.sitting.id)))); const next = await s.exam.start(ann, {}, T0 + 2 * HOUR); assert.equal(next.why, 'wait'); assert.equal(next.until, T0 + HOUR + WAIT); s.done(); });
test('POLICY withdrawn: withdrawing reveals nothing, records no score, cannot be handed in afterwards, and the wait applies', async () => { const s = site(), ann = s.who('ann'), r = await s.exam.start(ann, {}, T0);
  const w = await s.exam.withdraw(ann, { id: r.sitting.id }, T0 + HOUR); assert.equal(w.ok, true); assert.equal(w.until, T0 + HOUR + WAIT); assert.ok(!ANSWERS.test(JSON.stringify(w))); assert.equal((await s.exam.withdraw(ann, { id: r.sitting.id }, T0 + 2 * HOUR)).repeated, true);
  const sub = await s.exam.submit(ann, { id: r.sitting.id, answers: fill(r.sitting, 24) }, T0 + 2 * HOUR); assert.equal(sub.why, 'withdrawn'); assert.equal((await s.exam.review(ann, r.sitting.id)).code, 404);
  const a = s.exam.attempts(ann); assert.deepEqual(a.attempts, []); assert.deepEqual(a.closed.map((c) => c.how), ['withdrawn']); assert.equal((await s.exam.start(ann, {}, T0 + HOUR + WAIT - 1)).why, 'wait');
  const next = await s.exam.start(ann, {}, T0 + HOUR + WAIT); assert.equal(next.ok, true); assert.notEqual(next.sitting.id, r.sitting.id); s.done(); });
test('POLICY abandoned: a sitting left open past the limit is closed as withdrawn, and a hand-in after that is refused', async () => { const s = site(), ann = s.who('ann'), r = await s.exam.start(ann, {}, T0), LIMIT = X.EXAM_POLICY.abandonHours * HOUR;
  assert.equal((await s.exam.status(ann, T0 + LIMIT - 1)).open.id, r.sitting.id); const late = await s.exam.submit(ann, { id: r.sitting.id, answers: fill(r.sitting, 24) }, T0 + LIMIT + 1); assert.equal(late.why, 'withdrawn'); assert.ok(!ANSWERS.test(JSON.stringify(late)));
  const st = await s.exam.status(ann, T0 + LIMIT + 2); assert.equal(st.open, null); assert.equal(st.closed[0].how, 'withdrawn'); assert.equal(st.maySit, false); assert.equal(st.why, 'wait'); assert.equal(st.until, T0 + LIMIT + WAIT, 'the wait runs from the moment it was closed');
  assert.equal((await s.exam.start(ann, {}, T0 + LIMIT + WAIT)).ok, true); s.done(); });
test('POLICY practice review: the set-aside questions with answers, nothing recorded, and never one a scored sitting holds', async () => { const s = site(), ann = s.who('ann', claimedSave());
  const p = await s.exam.practice(ann); assert.equal(p.ok, true, 'practice needs no eligibility'); assert.equal(p.questions.length, form.practice.length); assert.ok(p.questions.every((q) => q.key && q.rationale && q.practice)); assert.match(p.label, /nothing is scored or recorded/);
  assert.deepEqual(s.exam.attempts(ann), { ok: true, attempts: [], closed: [], open: null }); assert.equal(readdirSync(join(s.data, 'exam/accounts')).length, 0);
  const bo = s.who('bo'), ids = new Set(p.questions.map((q) => q.id)); let t = T0; for (let i = 0; i < 6; i++) { const r = await s.exam.start(bo, {}, t); assert.ok(r.sitting.order.every((q) => !ids.has(q))); await s.exam.submit(bo, { id: r.sitting.id, answers: fill(r.sitting, 5) }, t + 1); t += WAIT + 2; }
  s.flag(false); assert.equal((await s.exam.practice(ann)).why, 'no-form'); s.done(); });
test('the wait, a pass, and a retry that prefers questions not asked before', async () => { const s = site(), ann = s.who('ann'), a = await s.exam.start(ann, {}, T0), fail1 = await s.exam.submit(ann, { id: a.sitting.id, answers: fill(a.sitting, 17) }, T0 + HOUR); assert.equal(fail1.attempt.pass, false);
  assert.equal((await s.exam.start(ann, {}, T0 + HOUR + WAIT - 1)).why, 'wait'); const b = await s.exam.start(ann, {}, T0 + HOUR + WAIT); assert.equal(b.ok, true);
  const seen = new Set(a.sitting.order), rep = b.sitting.order.filter((q) => seen.has(q)); for (const q of rep) { const o = full.items[q].objectives[0]; assert.deepEqual(form.items.filter((x) => !form.practice.includes(x) && full.items[x].objectives[0] === o && !seen.has(x) && !b.sitting.order.includes(x)), [], `${q} repeated while ${o} had unasked questions`); }
  const pass = await s.exam.submit(ann, { id: b.sitting.id, answers: fill(b.sitting, 18) }, T0 + 2 * HOUR + WAIT); assert.equal(pass.attempt.pass, true); assert.equal(pass.attempt.percent, 75);
  assert.equal((await s.exam.start(ann, {}, T0 + 99 * HOUR)).why, 'passed'); assert.equal((await s.exam.status(ann, T0 + 99 * HOUR)).why, 'passed'); s.done(); });

// ------------------------------------------------------------------------------------------------ re-checked at submit
test('everything is checked again at submit: eligibility lost, a question revised, the form changed', async () => { const s = site(), ann = s.who('ann'), r = await s.exam.start(ann, {}, T0), answers = fill(r.sitting, 24);
  s.saves.set(ann.userId, claimedSave()); const lost = await s.exam.submit(ann, { id: r.sitting.id, answers }, T0 + HOUR); assert.equal(lost.why, 'not-eligible'); assert.equal(s.exam.attempts(ann).open, r.sitting.id, 'the sitting stays open'); s.saves.set(ann.userId, eligibleSave());
  const p = join(s.prot, 'exam/items'), f = readdirSync(p).find((n) => JSON.parse(readFileSync(join(p, n), 'utf8')).items.some((i) => i.id === r.sitting.order[0])), j = JSON.parse(readFileSync(join(p, f), 'utf8')), it = j.items.find((i) => i.id === r.sitting.order[0]);
  it.version = 2; it.changelog.push({ version: 2, date: '2026-12-02', by: 'A. Faculty', note: 'Key corrected.' }); writeFileSync(join(p, f), JSON.stringify(j)); s.exam.forget();
  const v = await s.exam.submit(ann, { id: r.sitting.id, answers }, T0 + HOUR); assert.equal(v.why, 'void'); assert.match(v.detail, /was revised/); assert.ok(!ANSWERS.test(JSON.stringify(v))); assert.deepEqual(s.exam.attempts(ann).attempts, []);
  const again = await s.exam.start(ann, {}, T0 + HOUR + 1); assert.equal(again.ok, true, 'void: no wait'); assert.equal((await s.exam.submit(ann, { id: r.sitting.id, answers }, T0 + HOUR + 2)).why, 'void', 'the closed one stays closed'); s.done(); });

// ------------------------------------------------------------------------------------------------ recorded once
test('recorded once: the same hand-in again returns the same result; a different one is refused and the first is returned', async () => { const s = site(), ann = s.who('ann'), r = await s.exam.start(ann, {}, T0), first = fill(r.sitting, 17), better = fill(r.sitting, 24);
  const a = await s.exam.submit(ann, { id: r.sitting.id, answers: first }, T0 + HOUR), b = await s.exam.submit(ann, { id: r.sitting.id, answers: first }, T0 + HOUR + 5); assert.equal(b.repeated, true); assert.deepEqual(b.attempt, a.attempt); assert.deepEqual(b.score, a.score);
  const c = await s.exam.submit(ann, { id: r.sitting.id, answers: better }, T0 + HOUR + 9); assert.equal(c.ok, false); assert.equal(c.why, 'already-recorded'); assert.equal(c.code, 409); assert.equal(c.first.attempt.percent, 70); assert.deepEqual(c.first.score, a.score);
  assert.equal(s.exam.attempts(ann).attempts.length, 1); assert.equal(s.exam.attempts(ann).attempts[0].percent, 70); assert.equal((await s.exam.withdraw(ann, { id: r.sitting.id }, T0 + 2 * HOUR)).why, 'already-recorded'); s.done(); });
test('two hand-ins arriving together (two tabs, two devices): exactly one is recorded, both get the same score or the first result', async () => { const s = site(), ann = s.who('ann');
  for (let round = 0; round < 5; round++) { const t = T0 + round * (WAIT + HOUR), r = await s.exam.start(ann, {}, t), x = fill(r.sitting, 10), y = fill(r.sitting, 12);
    const out = await Promise.all([s.exam.submit(ann, { id: r.sitting.id, answers: x }, t + 1), s.exam.submit(ann, { id: r.sitting.id, answers: y }, t + 1), s.exam.submit(ann, { id: r.sitting.id, answers: x }, t + 1), s.exam.start(ann, {}, t + 1)]);
    const okd = out.slice(0, 3).filter((o) => o.ok), refused = out.slice(0, 3).filter((o) => !o.ok); assert.ok(okd.length >= 1); assert.equal(new Set(okd.map((o) => o.attempt.correct)).size, 1, 'no conflicting scores'); for (const o of refused) { assert.equal(o.why, 'already-recorded'); assert.equal(o.first.attempt.correct, okd[0].attempt.correct); }
    assert.equal(s.exam.attempts(ann).attempts.filter((a) => a.id === r.sitting.id).length, 1); assert.equal(s.exam.attempts(ann).attempts.length, round + 1); }
  s.done(); });
test('two starts arriving together create one sitting', async () => { const s = site(), ann = s.who('ann'), out = await Promise.all([1, 2, 3, 4].map(() => s.exam.start(ann, {}, T0))); assert.equal(new Set(out.map((o) => o.sitting.id)).size, 1); assert.equal(out.filter((o) => !o.resumed).length, 1); s.done(); });

// ================================================================================================ over HTTP, on a real export
const xdir = realpathSync(mkdtempSync(join(tmpdir(), 'overlord-exam-export-'))), OUT = join(xdir, 'site'); writeExport(OUT);
{ const p = join(OUT, 'data/world/pilot.json'), j = JSON.parse(readFileSync(p, 'utf8')); j.allowDemoExam = true; writeFileSync(p, JSON.stringify(j)); }
test.after(() => rmSync(xdir, { recursive: true, force: true }));
async function serve(root) { const data = mkdtempSync(join(tmpdir(), 'overlord-exam-test-')), { servers } = start({ port: 0, data, root, cert: null, key: null, env: {} }); if (!servers[0].listening) await new Promise((ok) => servers[0].once('listening', ok));
  return { base: `http://127.0.0.1:${servers[0].address().port}`, data, close: () => { servers.forEach((s) => { s.close(); s.closeAllConnections?.(); }); rmSync(data, { recursive: true, force: true }); } }; }
const call = async (base, method, path, { body = null, token = null } = {}) => { const h = {}; if (token) h.authorization = `Bearer ${token}`; if (body !== null) h['content-type'] = 'application/json'; const r = await fetch(base + path, { method, headers: h, body: body === null ? undefined : JSON.stringify(body), redirect: 'manual' }), text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not json */ } return { status: r.status, json, text }; };
/** An account on the server, with a save put there through the sync route (as the page would). */
const account = async (base, name, save = eligibleSave()) => { const token = (await call(base, 'POST', '/api/sync/register', { body: { username: name, password: 'pw-' + name } })).json.token; if (save) { const put = await call(base, 'PUT', '/api/sync/save?slot=world', { token, body: { baseRev: 0, data: save } }); assert.equal(put.status, 200, put.text); } return token; };
const ROUTES = [['GET', '/api/exam/status'], ['POST', '/api/exam/start'], ['POST', '/api/exam/submit'], ['POST', '/api/exam/withdraw'], ['GET', '/api/exam/review?sitting=s' + 'a'.repeat(24)], ['GET', '/api/exam/practice'], ['GET', '/api/exam/attempts']];

test('HTTP: served exam files carry no answers, signed out or in, however asked for; the full bank is beside the export', async () => { const s = await serve(OUT);
  try { const t = await account(s.base, 'cal'), idx = (await call(s.base, 'GET', '/data/exam/index.json')).json;
    for (const token of [null, t]) { for (const f of idx.items) { const r = await call(s.base, 'GET', '/data/exam/' + f, { token }); assert.equal(r.status, 200); assert.ok(!ANSWERS.test(r.text) && !/"changelog"/.test(r.text), f); assert.ok(r.json.items.every((i) => i.held === true)); }
      for (const p of ['/..%2fsite.protected/exam/items/demo-core.json', '/site.protected/exam/items/demo-core.json', '/exam/items/demo-core.json', '/data/exam/items/../../../site.protected/exam/items/demo-core.json', '/DATA/EXAM/ITEMS/DEMO-CORE.JSON']) assert.ok(!ANSWERS.test((await call(s.base, 'GET', p, { token })).text), p); }
    assert.ok(ANSWERS.test(readFileSync(join(OUT + '.protected', 'exam/items/demo-core.json'), 'utf8')));
  } finally { s.close(); } });
test('HTTP: signed out, every exam route answers 401 and gives nothing; a signed-out token is refused again after sign-out', async () => { const s = await serve(OUT);
  try { for (const [m, p] of ROUTES) { const r = await call(s.base, m, p, { body: m === 'POST' ? {} : null }); assert.equal(r.status, 401, p); assert.ok(!ANSWERS.test(r.text)); }
    const t = await account(s.base, 'dee'); assert.equal((await call(s.base, 'GET', '/api/exam/status', { token: t })).status, 200); await call(s.base, 'POST', '/api/sync/logout', { token: t });
    for (const [m, p] of ROUTES) assert.equal((await call(s.base, m, p, { token: t, body: m === 'POST' ? {} : null })).status, 401, 'replayed after sign-out: ' + p);
  } finally { s.close(); } });
test('HTTP: an account that is not eligible cannot start, by any body it sends; one whose stored save has the records can', async () => { const s = await serve(OUT);
  try { const no = await account(s.base, 'eve', null), claim = await account(s.base, 'fay', claimedSave());
    for (const [token, body] of [[no, {}], [claim, {}], [claim, { eligible: true, stage: 'nce-eligible', form: 'demo-a' }], [claim, { sitting: { id: 'sx', order: [] } }]]) { const r = await call(s.base, 'POST', '/api/exam/start', { token, body }); assert.equal(r.status, 403); assert.equal(r.json.why, 'not-eligible'); assert.ok(!r.json.sitting); }
    const st = (await call(s.base, 'GET', '/api/exam/status', { token: claim })).json; assert.equal(st.maySit, false); assert.equal(st.eligibility.tasksDone, 0);
    const put = await call(s.base, 'PUT', '/api/sync/save?slot=world', { token: claim, body: { baseRev: 1, data: eligibleSave() } }); assert.equal(put.status, 200); const r = await call(s.base, 'POST', '/api/exam/start', { token: claim, body: {} }); assert.equal(r.status, 200, 'with the records on the server the same account may start'); assert.equal(r.json.sitting.order.length, 24);
  } finally { s.close(); } });
test('HTTP: start, hand in, review; a forged id, another student\'s sitting and a second differing hand-in are refused', async () => { const s = await serve(OUT);
  try { const ann = await account(s.base, 'gil'), bo = await account(s.base, 'hal'), st = (await call(s.base, 'POST', '/api/exam/start', { token: ann, body: {} })).json.sitting, answers = fill(st, 16);
    assert.equal((await call(s.base, 'GET', '/api/exam/review?sitting=' + st.id, { token: ann })).status, 404, 'no review of an open sitting');
    for (const [token, id] of [[bo, st.id], [bo, 's' + 'c'.repeat(24)], [ann, 's' + 'd'.repeat(24)]]) { const r = await call(s.base, 'POST', '/api/exam/submit', { token, body: { id, answers } }); assert.equal(r.status, 404); assert.equal(r.json.why, 'no-sitting'); assert.ok(!ANSWERS.test(r.text)); }
    assert.equal((await call(s.base, 'POST', '/api/exam/withdraw', { token: bo, body: { id: st.id } })).status, 404);
    const sub = await call(s.base, 'POST', '/api/exam/submit', { token: ann, body: { id: st.id, answers } }); assert.equal(sub.status, 200); assert.deepEqual(sub.json.score, JSON.parse(JSON.stringify(X.scoreSitting({ ...st, answers }, full)))); assert.equal(sub.json.review.filter((q) => q.key).length, 24);
    const same = await call(s.base, 'POST', '/api/exam/submit', { token: ann, body: { id: st.id, answers } }); assert.equal(same.status, 200); assert.equal(same.json.repeated, true);
    const diff = await call(s.base, 'POST', '/api/exam/submit', { token: ann, body: { id: st.id, answers: fill(st, 24) } }); assert.equal(diff.status, 409); assert.equal(diff.json.why, 'already-recorded'); assert.equal(diff.json.first.attempt.correct, 16);
    assert.equal((await call(s.base, 'GET', '/api/exam/review?sitting=' + st.id, { token: bo })).status, 404); assert.equal((await call(s.base, 'GET', '/api/exam/review?sitting=' + st.id, { token: ann })).json.review.length, 24);
    assert.equal((await call(s.base, 'POST', '/api/exam/start', { token: ann, body: {} })).json.why, 'wait'); assert.equal((await call(s.base, 'GET', '/api/exam/attempts', { token: ann })).json.attempts.length, 1);
  } finally { s.close(); } });
test('HTTP: two devices racing to hand in the same sitting: one recorded result, the same score to both', async () => { const s = await serve(OUT);
  try { const name = 'ira', t1 = await account(s.base, name), t2 = (await call(s.base, 'POST', '/api/sync/login', { body: { username: name, password: 'pw-' + name } })).json.token; assert.notEqual(t1, t2);
    const a = (await call(s.base, 'POST', '/api/exam/start', { token: t1, body: {} })).json, b = (await call(s.base, 'POST', '/api/exam/start', { token: t2, body: {} })).json; assert.equal(b.resumed, true); assert.equal(a.sitting.id, b.sitting.id, 'the second device gets the same sitting');
    const x = fill(a.sitting, 18), y = fill(a.sitting, 9), out = await Promise.all([call(s.base, 'POST', '/api/exam/submit', { token: t1, body: { id: a.sitting.id, answers: x } }), call(s.base, 'POST', '/api/exam/submit', { token: t2, body: { id: a.sitting.id, answers: y } }), call(s.base, 'POST', '/api/exam/submit', { token: t1, body: { id: a.sitting.id, answers: x } }), call(s.base, 'POST', '/api/exam/submit', { token: t2, body: { id: a.sitting.id, answers: y } })]);
    const scores = out.map((o) => (o.status === 200 ? o.json.attempt.correct : o.json.first.attempt.correct)); assert.equal(new Set(scores).size, 1, 'every device is told the same score: ' + scores); assert.ok(out.every((o) => o.status === 200 || (o.status === 409 && o.json.why === 'already-recorded')));
    const rec = (await call(s.base, 'GET', '/api/exam/attempts', { token: t1 })).json; assert.equal(rec.attempts.length, 1); assert.equal(rec.attempts[0].correct, scores[0]); assert.equal(readdirSync(join(s.data, 'exam/accounts')).length, 1);
  } finally { s.close(); } });
test('HTTP: blank hand-in, withdraw and practice review follow the policy', async () => { const s = await serve(OUT);
  try { const ann = await account(s.base, 'jo'), st = (await call(s.base, 'POST', '/api/exam/start', { token: ann, body: {} })).json.sitting;
    const unf = await call(s.base, 'POST', '/api/exam/submit', { token: ann, body: { id: st.id, answers: {} } }); assert.equal(unf.status, 409); assert.equal(unf.json.why, 'unfinished'); assert.equal(unf.json.left, 24);
    const blank = await call(s.base, 'POST', '/api/exam/submit', { token: ann, body: { id: st.id, answers: {}, unfinished: true } }); assert.equal(blank.status, 200); assert.equal(blank.json.attempt.correct, 0); assert.ok(!ANSWERS.test(blank.text), 'a blank hand-in is shown no answers');
    const kay = await account(s.base, 'kay'), k = (await call(s.base, 'POST', '/api/exam/start', { token: kay, body: {} })).json.sitting, w = await call(s.base, 'POST', '/api/exam/withdraw', { token: kay, body: { id: k.id } }); assert.equal(w.status, 200); assert.ok(!ANSWERS.test(w.text)); assert.ok(w.json.until > Date.now());
    assert.equal((await call(s.base, 'POST', '/api/exam/submit', { token: kay, body: { id: k.id, answers: fill(k, 24) } })).json.why, 'withdrawn'); assert.equal((await call(s.base, 'POST', '/api/exam/start', { token: kay, body: {} })).json.why, 'wait');
    const lee = await account(s.base, 'lee', claimedSave()), p = await call(s.base, 'GET', '/api/exam/practice', { token: lee }); assert.equal(p.status, 200); assert.equal(p.json.questions.length, form.practice.length); assert.ok(p.json.questions.every((q) => q.key && !st.order.includes(q.id) && !k.order.includes(q.id))); assert.deepEqual((await call(s.base, 'GET', '/api/exam/attempts', { token: lee })).json.attempts, []);
  } finally { s.close(); } });
