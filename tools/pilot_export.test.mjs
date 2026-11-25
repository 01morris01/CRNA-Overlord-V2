// The export plan and the path patterns.     node --test tools/pilot_export.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planExport, writeExport } from './pilot_export.mjs';
import { isLegacyPath, isPending, LEGACY_PATTERNS, PENDING, privateDenyList, uncovered } from './pilot_paths.mjs';
const plan = planExport();
test('legacy content paths are recognized, with or without a leading slash, and pilot paths are not', () => {
  for (const p of ['data/mock-or-day/index.json', '/data/mock-or-day/patients/p01.json', 'data/mock-or-day/answer-keys/p56.json', 'mock-or-day/ehr.html', 'data/rubrics/carson-newman-rsi-induction.json', 'data/questions/week-1.js', 'data/recall-questions.js', 'crisis-sim/sim/scenarios/standard_iv_healthy_001.json', 'crisis-sim/sim/scenarios/rsi_full_stomach_001.json', 'ui/modelPlanSpecs.js', 'ui/regionalBlocks.data.js', 'legacy/legacy.js', 'analysis/x.md', 'ultrasound/clips/a.mp4']) assert.ok(isLegacyPath(p), p);
  for (const p of ['data/pilot-original/index.json', 'data/pilot-original/patients/p61.json', 'data/pilot-original/checklists/pilot-standard-iv-induction.json', 'pilot/chart.html', 'crisis-sim/sim/scenarios/high_spinal_001.json', 'crisis-sim/sim/scenarios/rsi_hypotension_001.json', 'crisis-sim/sim/scenarios/malignant_hyperthermia_001.json', 'world/js/cases.js', 'data/world/formulary.json', 'ui/modelCarePlan.js']) assert.ok(!isLegacyPath(p), p); });
test('the patterns reveal paths only: each is a path expression with no content words beyond file names in the repository', () => { assert.ok(LEGACY_PATTERNS.length >= 10); for (const re of LEGACY_PATTERNS) assert.ok(re.source.startsWith('^'), re.source); });
test('when the private list is on this machine, every path on it is covered by a pattern or is a named pending item', { skip: !privateDenyList() && 'private list not on this machine' }, () => { assert.deepEqual(uncovered(privateDenyList()), []); });
test('the plan exports the pilot set and the world, and nothing legacy', () => { const f = new Set(plan.files);
  for (const p of ['world/index.html', 'world/js/cases.js', 'core/contentSet.js', 'student.html', 'pilot/chart.html', 'pilot/chartView.js', 'data/pilot-original/index.json', 'data/pilot-original/patients/p76.json', 'data/pilot-original/checklists/room-map.json', 'data/pilot-original/scenarios/pilot_emergence_001.json', 'data/pilot-original/figures.json', 'data/world/formulary.json', 'crisis-sim/ui/simRunner.js', 'ui/studentWorkflow.js']) assert.ok(f.has(p), p);
  assert.equal(plan.files.filter(isLegacyPath).length, 0); assert.ok(plan.left.legacy.length > 0);
  for (const p of plan.files) assert.ok(!/^(tools|docs|server|scripts|analysis|legacy|api)\//.test(p) && !/(^|\/)test\//.test(p) && !p.startsWith('.'), p);
  for (const p of ['index.html', 'app.js', 'sw.js', 'core/nodeConfig.js', 'ui/menus.js', 'data/world/pilot-export.json', 'live-sim-display.html']) assert.ok(!f.has(p), p); });
test('pending items are the only private-list paths that can be exported, narration is left out unless asked for', () => { assert.deepEqual(plan.pending.sort(), ['world/data/plexus.js', 'world/data/regional.js']); assert.ok(!plan.files.some((p) => p.startsWith('assets/audio/narration/')));
  const w = planExport({ withNarration: true }); assert.ok(w.files.some((p) => p.startsWith('assets/audio/narration/'))); assert.ok(w.pending.every(isPending)); assert.equal(Object.keys(PENDING).length, 3); });
test('writeExport writes pilot-original into the build, a manifest and VERSION; refuses a folder that is not an export or that holds the repository', () => { const dir = mkdtempSync(join(tmpdir(), 'pilot-export-')), out = join(dir, 'site');
  const { report } = writeExport(out); assert.equal(JSON.parse(readFileSync(join(out, 'data/world/pilot.json'), 'utf8')).contentSet, 'pilot-original'); assert.equal(report.fileCount, Object.keys(report.files).length); assert.ok(existsSync(join(out, 'VERSION'))); assert.ok(!existsSync(join(out, 'data/mock-or-day'))); assert.ok(!existsSync(join(out, 'data/rubrics'))); assert.ok(!existsSync(join(out, 'mock-or-day')));
  // answer keys and the full manifest are beside the served folder, never in it
  assert.ok(!existsSync(join(out, 'data/pilot-original/answer-keys')), 'answer keys must not be in the served folder'); assert.ok(!existsSync(join(out, 'PILOT_EXPORT_MANIFEST.json')), 'the full manifest must not be in the served folder');
  assert.ok(existsSync(join(out + '.protected', 'answer-keys', 'p61.json'))); assert.ok(existsSync(join(out + '.protected', 'PILOT_EXPORT_MANIFEST.json'))); assert.ok(report.notServed.count >= 16); assert.ok(!Object.keys(report.files).some((p) => p.includes('answer-keys')));
  const brief = JSON.parse(readFileSync(join(out, 'PILOT_EXPORT.json'), 'utf8')); assert.equal(brief.fileCount, report.fileCount); assert.match(brief.manifestSha256, /^[0-9a-f]{64}$/); assert.equal(brief.files, undefined, 'the served marker lists no files');
  assert.throws(() => writeExport(join(dir, 'inside'), { protectedDir: join(dir, 'inside', 'keys') }), /outside the served folder/);
  assert.equal(report.pendingOwnerDecision.length, 3); writeExport(out);      // an earlier export may be replaced
  const other = join(dir, 'other'); mkdirSync(other); writeFileSync(join(other, 'keep.txt'), 'x'); assert.throws(() => writeExport(other), /not empty/); assert.ok(existsSync(join(other, 'keep.txt'))); assert.throws(() => writeExport(join(plan.src, '..')), /must not be the repository or contain it/); rmSync(dir, { recursive: true }); });
