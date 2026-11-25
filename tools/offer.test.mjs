// offer.test.mjs: what each of the 56 scheduled patients is offered (world/js/offer.js), against the schedule file itself.
// Run: node --test tools/offer.test.mjs      Roadmap J4 (docs/pilot/JOURNEY.md D4, D13).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { offerFor, sortSchedule, runsInRoom, ROOM_RUNS } from '../world/js/offer.js';
import { applyPopulationRuleToIndex, assessPopulation } from '../crisis-sim/sim/supportedPopulation.js';

const index = applyPopulationRuleToIndex(JSON.parse(readFileSync(new URL('../data/mock-or-day/index.json', import.meta.url), 'utf8'))), P = index.patients;

test('every patient gets exactly one answer, with a sentence for the bay', () => {
  assert.equal(P.length, 56);
  for (const p of P) { const o = offerFor(p); assert.ok(['case', 'decision', 'plan-only'].includes(o.kind), p.id); assert.ok(o.line.length > 30, p.id); assert.ok(o.short, p.id); }
  const s = sortSchedule(P); assert.equal(s.case.length + s.decision.length + s['plan-only'].length, 56);
});

test('the counts: 38 whole cases in the operating room, 1 bedside decision in endoscopy, 17 chart-and-plan only', () => {
  const s = sortSchedule(P);
  assert.deepEqual({ case: s.case.length, decision: s.decision.length, plan: s['plan-only'].length }, { case: 38, decision: 1, plan: 17 });
  assert.equal(s['plan-only'].filter((q) => q.tag === 'outside-range').length, 6, 'under 18 years or under 20 kg');
  assert.equal(s['plan-only'].filter((q) => q.tag === 'technique-not-run').length, 11, 'booked for a spinal, a block or sedation outside endoscopy');
});

test('nobody under 18 years or under 20 kg is offered a case or a decision', () => {
  for (const p of P) if (!assessPopulation(p.physiology || {}).assignable) assert.equal(offerFor(p).kind, 'plan-only', p.id);
});

test('a case is offered exactly when the operating room would start it', () => {
  for (const p of P) assert.equal(offerFor(p).kind === 'case', runsInRoom(p), p.id);
});

test('15 of the 38 run as something plainer than booked, and each says what is not run', () => {
  const plain = P.map((p) => [p, offerFor(p)]).filter(([, o]) => o.tag === 'case-plainer-than-booked');
  assert.equal(plain.length, 15);
  for (const [p, o] of plain) { assert.ok(o.line.includes('Not run here: '), p.id); assert.ok(o.line.includes(p.anesthesia), p.id); assert.ok(o.line.includes(ROOM_RUNS), p.id); assert.ok(o.notRun.length >= 1, p.id); }
  const names = (re) => plain.filter(([p]) => re.test(p.anesthesia)).every(([, o]) => o.notRun.length);
  for (const re of [/LMA/, /TIVA/, /block/i, /arterial line/, /TEE/, /DLT/]) assert.ok(names(re), String(re));
});

test('a case booked plainly as general anesthesia is said to run as booked, with nothing listed as not run', () => {
  for (const p of P) { const o = offerFor(p); if (o.tag === 'case-as-booked') { assert.deepEqual(o.notRun, [], p.id); assert.ok(o.line.startsWith('What will run: '), p.id); } }
  assert.equal(P.filter((p) => offerFor(p).tag === 'case-as-booked').length, 23);
});

test('a chart-and-plan patient is never told a case is somewhere they cannot reach alone', () => {
  for (const p of P) { const o = offerFor(p); if (o.kind !== 'plan-only') continue; assert.ok(/No case runs for this patient/.test(o.line), p.id); assert.ok(!/case is in the Student Workstation/.test(o.line), p.id); }
});

test('the pilot content set (data/pilot-original): 16 patients, 15 whole cases, 1 chart-and-plan only; a block that is asked for is named, a spinal that is ruled out is not', () => {
  const Q = applyPopulationRuleToIndex(JSON.parse(readFileSync(new URL('../data/pilot-original/index.json', import.meta.url), 'utf8'))).patients, s = sortSchedule(Q);
  assert.equal(Q.length, 16); assert.deepEqual({ case: s.case.length, decision: s.decision.length, plan: s['plan-only'].length }, { case: 15, decision: 0, plan: 1 });
  for (const p of Q) { const o = offerFor(p); assert.ok(o.line.length > 30 && o.short, p.id); assert.equal(o.kind === 'case', runsInRoom(p), p.id); if (o.kind === 'plan-only') assert.match(o.line, /^Chart and care plan only\..*No case runs for this patient/, p.id); }
  const asked = Q.filter((p) => /asks for an? \w+ block/i.test(p.anesthesia)), ruledOut = Q.filter((p) => /\bno spinal\b/i.test(p.anesthesia));
  assert.ok(asked.length >= 1 && ruledOut.length >= 1, 'the set still has both kinds of line');
  for (const p of asked) assert.ok(offerFor(p).notRun.includes('a nerve or regional block'), p.id);
  for (const p of ruledOut) assert.deepEqual(offerFor(p).notRun, [], p.id);
});

test('without an endoscopy suite the endoscopy patient is chart and plan only', () => {
  const endo = P.find((p) => /^endo/i.test(p.room) && p.engineSupported); assert.ok(endo);
  assert.equal(offerFor(endo, { hasEndo: true }).kind, 'decision'); assert.equal(offerFor(endo, { hasEndo: false }).kind, 'plan-only');
});
