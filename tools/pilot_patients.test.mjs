// node --test tools/pilot_patients.test.mjs
// Runs the pilot chart checker over the real files, then proves it fails on broken charts and keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runAll, loadAll, checkChart, checkKey, checkSet, checkRegistry, IDS } from './pilot_patients_check.mjs';

const { registry, charts, keys } = loadAll();
const sourceIds = new Set(registry.sources.map((s) => s.id));
const clone = (o) => JSON.parse(JSON.stringify(o));
const chart = (id = 'p61') => clone(charts.find((p) => p.id === id));
const key = (id = 'p61') => clone(keys.find((k) => k.id === id));
const fails = (list, pattern) => assert.ok(list.some((line) => pattern.test(line)), `expected a failure matching ${pattern}, got: ${JSON.stringify(list)}`);

test('all 16 charts, 16 keys, the source registry and the set rules pass', () => {
  const result = runAll();
  const failures = result.units.flatMap((u) => u.failures.map((f) => `${u.name}: ${f}`));
  assert.deepEqual(failures, []);
  assert.equal(result.total, 2 + 16 + 16 + 1);
  assert.equal(result.passed, result.total);
  assert.equal(charts.length, IDS.length);
});

test('an untouched chart and key pass on their own', () => {
  assert.deepEqual(checkChart(chart(), sourceIds), []);
  assert.deepEqual(checkKey(key(), sourceIds, chart()), []);
});

test('wrong BMI fails', () => {
  const p = chart(); p.bmi = '25.0';
  fails(checkChart(p, sourceIds), /bmi 25\.0 does not equal/);
});

test('a lab value without a row fails', () => {
  const p = chart(); p.labs.rows = p.labs.rows.filter((r) => r.key !== 'K');
  fails(checkChart(p, sourceIds), /lab key K .* has no row/);
});

test('a child fails the population rule', () => {
  const p = chart(); p.age = '9 y'; p.dob = '03/14/2017';
  const out = checkChart(p, sourceIds);
  fails(out, /outside the supported population/);
  fails(out, /outside the pilot range 19 to 84/);
});

test('a patient under the weight range fails', () => {
  const p = chart(); p.wt_kg = 18; p.bmi = (18 / ((p.ht_cm / 100) ** 2)).toFixed(1);
  fails(checkChart(p, sourceIds), /outside the supported population/);
});

test('bad dates fail', () => {
  const a = chart(); a.vitals[a.vitals.length - 1][0] = '10/27/2026 12:45';
  fails(checkChart(a, sourceIds), /vitals date-time .* is not MM\/DD\/YYYY HHMM/);
  const b = chart(); b.preop.npo_solids = 'Dinner last night';
  fails(checkChart(b, sourceIds), /npo_solids does not start with/);
  const c = chart(); c.home_meds[0][3] = '02/30/2026 0800';
  fails(checkChart(c, sourceIds), /last dose/);
  const d = chart(); d.dob = '2004-03-14';
  fails(checkChart(d, sourceIds), /dob is not MM\/DD\/YYYY/);
});

test('missing or wrong provenance fails', () => {
  const a = chart(); delete a.provenance;
  fails(checkChart(a, sourceIds), /provenance block is missing/);
  const b = chart(); b.provenance.sources.push({ id: 'made-up', citation: 'x', url: 'https://example.org', used_for: 'x' });
  fails(checkChart(b, sourceIds), /"made-up" is not in patient-sources\.json/);
  const c = chart(); c.provenance.reviewStatus = 'faculty-reviewed';
  fails(checkChart(c, sourceIds), /reviewStatus must be draft-unreviewed/);
  const k = key(); delete k.provenance;
  fails(checkKey(k, sourceIds), /provenance block is missing/);
});

test('a spinal anesthetic fails', () => {
  const p = chart(); p.case.anesthesia_requested = 'Spinal anesthesia with sedation';
  fails(checkChart(p, sourceIds), /must start with "General"/);
});

test('a lab flag that disagrees with its reference range fails', () => {
  const p = chart(); p.labs.cols[0].vals.WBC = ['14.2', ''];
  fails(checkChart(p, sourceIds), /lab WBC 14\.2 .* flagged ""/);
});

test('hematocrit that is not about three times hemoglobin fails', () => {
  const p = chart(); p.labs.cols[0].vals.Hct = ['30.0', 'L'];
  fails(checkChart(p, sourceIds), /is not about 3 x Hgb/);
});

test('pre-op vitals outside the simulator ranges or on the wrong day fail', () => {
  const a = chart(); a.vitals[a.vitals.length - 1][2] = 130;
  fails(checkChart(a, sourceIds), /pre-op HR 130 outside/);
  const b = chart(); b.vitals[b.vitals.length - 1][0] = '10/26/2026 1245';
  fails(checkChart(b, sourceIds), /not 10\/27\/2026|not oldest first/);
  const c = chart(); c.vitals[c.vitals.length - 1][5] = 38.4;
  fails(checkChart(c, sourceIds), /pre-op temperature 38\.4 outside/);
});

test('a tuple of the wrong length fails', () => {
  const p = chart(); p.home_meds[0].pop();
  fails(checkChart(p, sourceIds), /home_meds\[0\] is not a tuple of 5/);
});

test('answer key rules: keywords, decision wording, domain, status, counts', () => {
  const a = key(); a.redFlags[0].keywords[0] = 'Aspiration';
  fails(checkKey(a, sourceIds), /not a lowercase trimmed string/);
  const b = key(); b.decision.recommendation = 'Go ahead';
  fails(checkKey(b, sourceIds), /does not start "proceed"/);
  const c = key(); c.planItems[0].domain = 'vibes';
  fails(checkKey(c, sourceIds), /domain "vibes" is not in the list/);
  const d = key(); d.status = 'validated';
  fails(checkKey(d, sourceIds), /status must be "draft"/);
  const e = key(); e.redFlags = e.redFlags.slice(0, 2);
  fails(checkKey(e, sourceIds), /redFlags has 2/);
  const f = key(); f.reviewNote = 'Reviewed by faculty.';
  fails(checkKey(f, sourceIds), /reviewNote is not the agreed sentence/);
  const g = key(); g.boothComplications = ['laryngospasm'];
  fails(checkKey(g, sourceIds), /boothComplications must be \[\]/);
});

test('set rules: shared name, shared body, wrong count of unsigned consents', () => {
  const a = clone(charts); a[1].name = a[0].name;
  fails(checkSet(a, keys, registry), /share the name/);
  const b = clone(charts); Object.assign(b[1], { age: b[0].age, sex: b[0].sex, ht_cm: b[0].ht_cm, wt_kg: b[0].wt_kg });
  fails(checkSet(b, keys, registry), /share age, sex, height and weight/);
  const c = clone(charts); for (const p of c) for (const row of p.consents) if (/anesthesia/i.test(row[0])) row[1] = 'Signed';
  fails(checkSet(c, keys, registry), /anesthesia consent not signed; exactly 2 wanted/);
});

test('registry rules', () => {
  const r = clone(registry); r.sources[0].factsUsed = [];
  fails(checkRegistry(r), /factsUsed is empty/);
});
