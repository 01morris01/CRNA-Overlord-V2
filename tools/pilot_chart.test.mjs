// The pilot chart page's renderer, on every pilot chart.     node --test tools/pilot_chart.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { renderChart, SECTIONS, esc } from '../pilot/chartView.js';
const DIR = new URL('../data/pilot-original/patients/', import.meta.url), files = readdirSync(DIR).filter((f) => f.endsWith('.json'));
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
test('there are 16 charts', () => assert.equal(files.length, 16));
for (const f of files) test(`${f}: everything the chart file holds is on the page`, () => {
  const c = JSON.parse(readFileSync(new URL(f, DIR), 'utf8')), html = renderChart(c), t = text(html), norm = (v) => String(v).replace(/\s+/g, ' ').trim();
  for (const [id] of SECTIONS) assert.ok(html.includes(`<section id="${id}"`), id);
  const must = [c.name, c.mrn, c.dob, c.case.procedure, c.case.anesthesia_requested, c.preop.npo_solids, c.preop.npo_clears, c.preop.nursing_note, c.preop.airway_exam.mallampati, c.preop.airway_exam.neck, c.directives, c.blood_bank.abo_rh,
    ...c.allergies.flat(), ...c.problems.map((r) => r[0]), ...c.history.pmh, ...c.history.family, ...c.home_meds.flatMap((r) => [r[0], r[1], r[3]]), ...c.mar.map((r) => r[0]), ...c.notes.map((r) => r[4]), ...c.vitals.map((r) => r[1]), ...c.orders.map((r) => r[0]), ...c.consents.flatMap((r) => [r[0], r[1]]), ...c.anesthesia_history.map((r) => r[3]), ...c.cardiology.map((r) => r[2]), ...c.imaging.map((r) => r[2]), ...(c.labs.other || []).map((r) => r[2])];
  for (const m of must) if (m !== '' && m != null) assert.ok(t.includes(norm(m)), `missing: ${String(m).slice(0, 60)}`);
  for (const col of c.labs.cols) for (const [k, v] of Object.entries(col.vals)) if (v[0] !== '') assert.ok(t.includes(String(v[0])), `lab ${k}`);
  const flagged = c.labs.cols.flatMap((col) => Object.values(col.vals)).filter((v) => v[1]).length; assert.equal((html.match(/class="flag"/g) || []).length, flagged, 'every flagged lab value is marked, and no other');
  assert.match(t, /Fictional patient\. AI-drafted for this project/); assert.match(t, /draft for faculty review/);
});
test('markup in a chart is shown as text, never run', () => { const c = JSON.parse(readFileSync(new URL(files[0], DIR), 'utf8')); c.name = '<img src=x onerror=alert(1)>'; c.notes[0][4] = '<script>x</script>'; const html = renderChart(c); assert.ok(!html.includes('<img src=x')); assert.ok(!html.includes('<script>x')); assert.ok(html.includes(esc('<script>x</script>'))); });
test('a chart with no allergies says so and one with allergies is marked', () => { const c = JSON.parse(readFileSync(new URL(files[0], DIR), 'utf8')); c.allergies = []; assert.match(renderChart(c), /No known allergies/); c.allergies = [['Latex', 'hives', 'moderate']]; assert.match(renderChart(c), /class="allergy has"/); });
