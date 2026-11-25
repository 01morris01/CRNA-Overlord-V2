// Server scoring of the in-game practice exam (server/exam.mjs).     node --test server/exam.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, cpSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openExam, examDir } from './exam.mjs';
import * as X from '../world/js/exam.js';
import { NCE } from '../world/js/wardrobe.js';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..'), HOUR = 3600000, T0 = 1790000000000;
const full = await X.loadBank(async (f) => JSON.parse(readFileSync(join(REPO, 'data/exam', f), 'utf8'))), form = full.forms[0];
let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
/** An export-shaped site: served folder with a public bank and the demo flag on, protected folder with the full bank. */
function site() { const dir = mkdtempSync(join(tmpdir(), 'exam-srv-')), root = join(dir, 'site'), prot = root + '.protected', data = join(dir, 'data');
  cpSync(join(REPO, 'data/exam'), join(prot, 'exam'), { recursive: true }); cpSync(join(REPO, 'data/exam'), join(root, 'data/exam'), { recursive: true });
  for (const f of readdirSync(join(root, 'data/exam/items'))) { const p = join(root, 'data/exam/items', f), j = JSON.parse(readFileSync(p, 'utf8')); j.items = j.items.map(X.publicItem); writeFileSync(p, JSON.stringify(j)); }
  mkdirSync(join(root, 'data/world'), { recursive: true }); writeFileSync(join(root, 'data/world/pilot.json'), JSON.stringify({ contentSet: 'pilot-original', allowDemoExam: true }));
  return { dir, root, prot, data, exam: openExam(data, { root, env: {} }), done: () => rmSync(dir, { recursive: true, force: true }) }; }
const sit = (id, right, blank = 0) => { const order = X.drawItems(full, form, rand), answers = {}; order.forEach((q, i) => { if (i >= order.length - blank) return; const it = full.items[q]; answers[q] = i < right ? it.key : it.options.find((o) => o.id !== it.key).id; });
  return { id, form: form.id, formVersion: form.version, startedAt: T0, order, itemVersions: Object.fromEntries(order.map((q) => [q, full.items[q].version])), answers }; };
const ann = { userId: 'u-ann', displayName: 'Ann' }, bo = { userId: 'u-bo', displayName: 'Bo' };

test('the full bank is found in the protected folder first, then beside a checkout', () => { const s = site(); assert.equal(examDir(s.root, {}), join(s.prot, 'exam')); assert.equal(examDir(REPO, {}), join(REPO, 'data/exam')); assert.equal(examDir(s.root, { OVERLORD_PROTECTED: s.prot }), join(s.prot, 'exam')); assert.equal(examDir(join(s.dir, 'nowhere'), {}), null); s.done(); });
test('the served bank carries no key, no rationale, no reference and no changelog, and still passes the page\'s own checks', async () => { const s = site();
  const pub = await X.loadBank(async (f) => JSON.parse(readFileSync(join(s.root, 'data/exam', f), 'utf8'))); assert.equal(pub.keysHeld, true); assert.equal(full.keysHeld, false);
  for (const it of pub.raw.items) assert.deepEqual(Object.keys(it).sort(), ['held', 'id', 'objectives', 'options', 'reviewStatus', 'stem', 'version']);
  const text = readdirSync(join(s.root, 'data/exam/items')).map((f) => readFileSync(join(s.root, 'data/exam/items', f), 'utf8')).join(''); assert.ok(!/"key"|"rationale"|"references"|"changelog"/.test(text));
  assert.deepEqual(X.checkBank(pub).filter((e) => !/objective .* version/.test(e)), []); assert.equal(X.offeredForms(pub, { allowDemoExam: true }).length, 1);
  const st = { v: 3, game: { program: { v: 1, milestones: { clinicals: 1, 'nce-eligible': 2 }, unlocks: [], sitting: sit('sabc123', 24), voided: [] }, nce: { attempts: [], passedAt: null } } };
  assert.deepEqual(X.submitSitting(st, pub, T0 + 5), { ok: false, why: 'keys-held' }, 'the page cannot score a held bank'); assert.ok(st.game.program.sitting, 'and the sitting is still there'); s.done(); });
test('server scoring is the old client scoring: the same sittings give the same score, breakdown and review', async () => { const s = site();
  for (const [i, [right, blank]] of [[24, 0], [18, 0], [17, 2], [0, 24], [9, 5]].entries()) { const who = { userId: 'u-' + i, displayName: 'x' }, st = sit('sfix' + i + 'aaaa', right, blank);
    const local = X.scoreSitting({ ...st, formStatus: 'demo' }, full), r = await s.exam.submit(who, { sitting: st }, T0 + HOUR);
    assert.equal(r.ok, true); assert.deepEqual(r.score, JSON.parse(JSON.stringify(local))); assert.equal(r.attempt.correct, Math.min(right, 24 - blank)); assert.equal(r.attempt.pass, local.percent >= 75);
    assert.deepEqual(r.review, JSON.parse(JSON.stringify(X.reviewOf({ answers: local.answers }, full)))); assert.ok(r.review.every((q) => q.key && q.rationale && q.references.length)); }
  s.done(); });
test('a student who has not handed in a sitting gets no key from any route', async () => { const s = site();
  assert.deepEqual((await s.exam.review(ann, 'snever1234')).code, 404); assert.deepEqual(s.exam.attempts(ann), { ok: true, attempts: [] });
  await s.exam.submit(bo, { sitting: sit('sbo000001', 10) }, T0 + HOUR); assert.equal((await s.exam.review(ann, 'sbo000001')).code, 404, 'another student\'s sitting is not hers to review'); assert.equal((await s.exam.review(bo, 'sbo000001')).ok, true);
  assert.equal((await s.exam.review(bo, '../../x')).code, 404); const att = s.exam.attempts(bo).attempts; assert.equal(att.length, 1); assert.ok(!('score' in att[0]) && !JSON.stringify(att).includes('"key"')); s.done(); });
test('a sitting is recorded once; the wait and a pass are enforced by the server', async () => { const s = site(), first = sit('sann00001', 17);
  const a = await s.exam.submit(ann, { sitting: first }, T0 + HOUR); assert.equal(a.attempt.pass, false); assert.equal(a.attempt.percent, 70);
  const changed = { ...first, answers: Object.fromEntries(first.order.map((q) => [q, full.items[q].key])) }, again = await s.exam.submit(ann, { sitting: changed }, T0 + HOUR + 5);
  assert.equal(again.repeated, true); assert.equal(again.attempt.percent, 70, 'a second answer sheet for the same sitting changes nothing'); assert.equal(s.exam.attempts(ann).attempts.length, 1);
  const early = await s.exam.submit(ann, { sitting: sit('sann00002', 24) }, T0 + 2 * HOUR); assert.equal(early.ok, false); assert.equal(early.why, 'wait'); assert.equal(early.until, T0 + HOUR + NCE.retakeHours * HOUR);
  const later = await s.exam.submit(ann, { sitting: sit('sann00002', 18) }, T0 + HOUR + NCE.retakeHours * HOUR); assert.equal(later.attempt.pass, true); assert.equal(later.attempt.percent, 75);
  const after = await s.exam.submit(ann, { sitting: sit('sann00003', 24) }, T0 + 99 * HOUR); assert.equal(after.why, 'passed'); assert.equal(s.exam.attempts(ann).attempts.length, 2);
  assert.ok(readdirSync(join(s.data, 'exam/attempts')).length === 1, 'the record is a file under the data directory'); s.done(); });
test('only a sitting this bank could have drawn is scored', async () => { const s = site(), ok = sit('sok000001', 24), bad = async (change, who = { userId: 'u' + Math.random(), displayName: 'x' }) => { const x = JSON.parse(JSON.stringify(ok)); x.id = 's' + Math.floor(Math.random() * 1e9).toString(36) + 'zz'; change(x); return s.exam.submit(who, { sitting: x }, T0 + HOUR); };
  assert.equal((await bad((x) => { x.order = x.order.slice(0, 3); })).why, 'not-a-sitting', 'three easy questions are not a sitting');
  assert.equal((await bad((x) => { x.order[1] = x.order[0]; })).why, 'not-a-sitting'); assert.equal((await bad((x) => { x.formVersion = 1; })).why, 'void'); assert.equal((await bad((x) => { x.itemVersions[x.order[0]] = 9; })).why, 'void');
  assert.equal((await bad((x) => { x.order[0] = 'NOT-AN-ITEM'; })).why, 'void'); assert.equal((await bad((x) => { x.form = 'nope'; })).why, 'void'); assert.equal((await bad((x) => { x.id = '../x'; })).why, 'bad-request'); assert.equal((await bad((x) => { x.startedAt = T0 + 99 * HOUR; })).why, 'not-a-sitting');
  assert.equal((await s.exam.submit(ann, null, T0)).why, 'bad-request'); assert.equal((await s.exam.submit(ann, { sitting: { ...ok, answers: { ...ok.answers, EXTRA: 'a' } } }, T0 + HOUR)).ok, true, 'an answer to a question not in the sitting is ignored');
  s.done(); });
test('a demonstration form is scored only where the build allows it', async () => { const s = site(); writeFileSync(join(s.root, 'data/world/pilot.json'), JSON.stringify({ allowDemoExam: false })); const r = await s.exam.submit(ann, { sitting: sit('sdemo0001', 24) }, T0 + HOUR); assert.equal(r.why, 'void'); assert.equal(s.exam.attempts(ann).attempts.length, 0); s.done(); });
