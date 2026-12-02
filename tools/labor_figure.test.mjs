// labor_figure.test.mjs: the labor room's patient is one person in the files. Run: node --test tools/labor_figure.test.mjs
// What is checked: the figure the labor room poses was built from the numbers on that patient's chart (age, height, weight); every gown
// file the room can ask for exists and was made for that figure; the room's code names no other patient's body for its door; and the
// words on screen no longer describe the body the room showed before 2 Dec. What is not checked: how she looks (the owner).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATIENTS, LABOR_STAND_IN, LABOR_FIGURE, LABOR_FIGURE_TAG } from '../world/data/neuraxial.js';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), read = (p) => readFileSync(join(ROOT, p), 'utf8');
const pose = read('world/js/neuraxial_pose.js'), room = read('world/js/neuraxial.js');
const entry = /labor: \{ id: '([^']+)', file: '([^']+)', meta: '([^']+)', gowns: '([^']+)'/.exec(pose);

test('the labor room poses a figure of its own patient, built from her chart', () => {
  assert.ok(entry, 'neuraxial_pose.js names a labor figure'); const [, id, file, meta] = entry;
  assert.match(room, /labor: \{[^}]*figure: 'labor'/, 'the labor room asks for it');
  assert.ok(existsSync(join(ROOT, 'assets', file)), file); const m = JSON.parse(read('assets/' + meta)), chart = PATIENTS.labor.profile;
  assert.equal(m.id, id); assert.equal(m.chart.ageYears, chart.ageYears); assert.equal(m.chart.heightCm, chart.heightCm); assert.equal(m.chart.weightKg, chart.weightKg);
  assert.equal(chart.sex, 'Female'); assert.match(m.name, /Okonjo-Reyes/); assert.match(PATIENTS.labor.name, /Okonjo-Reyes/);
  assert.ok(Math.abs(m.build.bmiReached - chart.weightKg / (chart.heightCm / 100) ** 2) < 0.5, 'the body reaches the chart weight at the chart height');
  assert.ok(m.pregnantShape > 0, 'with a pregnancy shape');
});

test('every gown the labor room can ask for exists and was made for that figure', () => {
  const [, id, , , dir] = entry;
  for (const n of ['supine_tied', 'sitting_tied', 'sitting_open', 'lateral_tied', 'lateral_open']) {
    assert.ok(existsSync(join(ROOT, 'assets', dir, `gown_${n}.glb`)), n); const j = JSON.parse(read(`assets/${dir}/gown_${n}.json`));
    assert.equal(j.figure, id, n); assert.equal(`${j.pose}_${j.state}`, n); for (const b of ['neck01', 'upperarm01.L', 'upperarm01.R', 'lowerarm01.L', 'lowerarm01.R', 'upperleg01.L', 'lowerleg01.R', 'spine03']) assert.equal(j.joints[b].length, 3, `${n} ${b}`);
  }
});

test('no other patient\'s body stands in for her, and the screen no longer describes the old stand-in', () => {
  assert.doesNotMatch(room, /labor: 'people\/patients\//, 'the door figure is not another roster patient');
  for (const t of [LABOR_STAND_IN, LABOR_FIGURE, LABOR_FIGURE_TAG]) { assert.doesNotMatch(t, /not pregnant, not female|adult male/); assert.match(t, /not reviewed|needs? faculty review/); }
  assert.match(LABOR_FIGURE, /engineering assumption/);
});
