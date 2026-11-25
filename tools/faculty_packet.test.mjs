// The faculty packet and its sign-off rule.     node --test tools/faculty_packet.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, collect, standing, versionOf } from './faculty_packet.mjs';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const fresh = () => { const dir = mkdtempSync(join(tmpdir(), 'faculty-')), data = join(dir, 'data'); cpSync(join(REPO, 'data/pilot-original'), data, { recursive: true }); return { dir, data, out: join(dir, 'out') }; };
const sign = (out, key, rec) => { const f = join(out, 'signoffs', key + '.json'); writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, 'utf8')), ...rec }, null, 1)); };
const edit = (file, fn) => { const j = JSON.parse(readFileSync(file, 'utf8')); fn(j); writeFileSync(file, JSON.stringify(j, null, 1)); };

test('the packet covers every checklist, case, patient and question of the pilot set', () => { const items = collect(), n = (k) => items.filter((q) => q.kind === k).length; assert.deepEqual([n('checklist'), n('case'), n('patient'), n('question'), n('form')], [3, 3, 16, 64, 1]); assert.equal(new Set(items.map((q) => q.kind + q.id)).size, items.length); });
test('every page has a version, an objective, expected responses, limitations, references and says it is unreviewed', () => { const { data, out, dir } = fresh(), r = build({ data, out });
  for (const [p, text] of Object.entries(r.pages)) { if (!p.endsWith('.md') || p === 'INDEX.md') continue; assert.match(text, /Version \(SHA-256 of the content\): `[a-f0-9]{64}`/, p); assert.match(text, /\*\*Objective\.\*\* \S/, p); assert.match(text, /Expected response/, p); assert.match(text, /Known limitation/, p); assert.match(text, /References/, p); assert.match(text, /awaiting faculty review/, p); assert.ok(!/\bundefined\b|\[object Object\]/.test(text), p + ' has an unfilled field'); }
  assert.equal(Object.values(r.status).filter((q) => q.standing === 'unreviewed').length, 87); rmSync(dir, { recursive: true }); });
test('the version is the content: key order does not change it, any value does', () => { assert.equal(versionOf({ a: 1, b: [1, { c: 2, d: 3 }] }), versionOf({ b: [1, { d: 3, c: 2 }], a: 1 })); assert.notEqual(versionOf({ a: 1 }), versionOf({ a: 2 })); assert.notEqual(versionOf({ a: [1, 2] }), versionOf({ a: [2, 1] })); });
test('an approval for the current version counts; building again does not touch the record', () => { const { data, out, dir } = fresh(), a = build({ data, out }), it = a.items.find((q) => q.id === 'p62');
  sign(out, 'patient--p62', { reviewer: 'Test Reviewer, DNP, CRNA', date: '2026-12-01', version: it.version, scope: 'all', decision: 'approve' }); const before = readFileSync(join(out, 'signoffs/patient--p62.json'), 'utf8');
  const b = build({ data, out }); assert.equal(b.status['patient--p62'].standing, 'approved'); assert.equal(b.stale.length, 0); assert.equal(readFileSync(join(out, 'signoffs/patient--p62.json'), 'utf8'), before); assert.match(b.pages['INDEX.md'], /approved 1 /); rmSync(dir, { recursive: true }); });
test('changing a chart, its answer key, a checklist criterion, its sources, a scenario or a question makes that approval stale, and only that one', () => { const { data, out, dir } = fresh(), a = build({ data, out });
  const keys = ['patient--p62', 'patient--p63', 'patient--p64', 'checklist--pilot-emergence-extubation', 'checklist--pilot-standard-iv-induction', 'checklist--pilot-rapid-sequence-induction', 'case--pilot_emergence_001', 'question--' + a.items.find((q) => q.kind === 'question').id, 'question--' + a.items.filter((q) => q.kind === 'question')[1].id];
  for (const k of keys) sign(out, k, { reviewer: 'Test Reviewer', date: '2026-12-01', version: a.status[k].version, scope: 'all', decision: 'approve' });
  edit(join(data, 'patients/p62.json'), (j) => { j.allergies.push(['Latex', 'rash', 'mild']); }); edit(join(data, 'answer-keys/p63.json'), (j) => { j.asa.suggested = 'IV'; });
  edit(join(data, 'checklists/pilot-emergence-extubation.json'), (j) => { j.items[0].text += ' Changed.'; }); edit(join(data, 'checklists/pilot-standard-iv-induction.sources.json'), (j) => { j.items[0].limitation = 'changed'; });
  edit(join(data, 'scenarios/pilot_emergence_001.json'), (j) => { j.rubricCriteria.tofRecoveryRatio = 0.7; }); edit(join(data, 'exam/items/pilot-set-2.json'), (j) => { j.items[0].key = j.items[0].key === 'a' ? 'b' : 'a'; });
  const b = build({ data, out }); assert.deepEqual([...b.stale].sort(), [keys[0], keys[1], keys[3], keys[4], keys[6], keys[7]].sort());
  for (const k of b.stale) assert.equal(b.status[k].standing, 'STALE approval'); for (const k of [keys[2], keys[5], keys[8]]) assert.equal(b.status[k].standing, 'approved'); assert.match(b.pages['INDEX.md'], /STALE approvals 6 /); rmSync(dir, { recursive: true }); });
test('changes requested is kept, an incomplete record is called invalid, and neither counts as approved', () => { const { data, out, dir } = fresh(), a = build({ data, out });
  sign(out, 'patient--p61', { reviewer: 'Test Reviewer', date: '2026-12-01', version: a.status['patient--p61'].version, scope: 'key', decision: 'changes-requested', notes: 'ASA class' }); sign(out, 'patient--p65', { decision: 'approve' }); sign(out, 'patient--p66', { reviewer: 'X', date: '2026-12-01', version: a.status['patient--p66'].version, decision: 'approved!' });
  const b = build({ data, out }); assert.equal(b.status['patient--p61'].standing, 'changes requested'); assert.equal(b.status['patient--p65'].standing, 'invalid record'); assert.equal(b.status['patient--p66'].standing, 'invalid record'); assert.equal(Object.values(b.status).filter((q) => q.standing === 'approved').length, 0); rmSync(dir, { recursive: true }); });
test('--check mode writes nothing and reports pages that are out of date', () => { const { data, out, dir } = fresh(); const a = build({ data, out, write: false }); assert.ok(!existsSync(out)); assert.equal(a.outdated.length, Object.keys(a.pages).length); build({ data, out }); assert.equal(build({ data, out, write: false }).outdated.length, 0);
  edit(join(data, 'patients/p70.json'), (j) => { j.wt_kg += 1; }); assert.deepEqual(build({ data, out, write: false }).outdated.sort(), ['INDEX.md', 'patient/p70.md', 'status.json']); rmSync(dir, { recursive: true }); });
test('standing() by itself', () => { const it = { version: 'a'.repeat(64) }; assert.equal(standing(it, null), 'unreviewed'); assert.equal(standing(it, { decision: 'approve', reviewer: 'R', date: '2026-12-01', version: 'b'.repeat(64) }), 'STALE approval'); assert.equal(standing(it, { decision: 'changes-requested', reviewer: 'R', date: '2026-12-01', version: 'b'.repeat(64) }), 'changes requested (on an earlier version)'); });
test('the committed packet matches the committed content', () => { assert.deepEqual(build({ write: false }).outdated, []); });
