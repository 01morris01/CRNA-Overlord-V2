// The one engine addition the hands-on laryngoscopy needs (crisis-sim/sim/airwayProcedureSystem.js endIntubationAttempt, and
// SimRunner.endIntubationAttempt / intubationAttemptStatus): an attempt that the operator ends, in place of the 30 s timer.
//   node --test tools/airway_engine.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { AirwayProcedureSystem, PatientPhysiology } from '../crisis-sim/sim/index.js';
import { SimRunner } from '../crisis-sim/ui/simRunner.js';

function rig() { const patient = new PatientPhysiology(); patient.resetToBaseline(); const airway = new AirwayProcedureSystem(); airway.patient = patient; airway.reset(); const events = []; airway.addEventListener((e) => events.push(e)); return { patient, airway, events }; }
const run = (airway, s, dt = 0.05) => { for (let i = 0; i < Math.round(s / dt); i++) airway.tick(dt); };

test('unchanged: with nothing configured an attempt still ends itself after 30 s with the tube in', () => {
  const { patient, airway, events } = rig(); assert.equal(airway.attemptIntubation().ok, true); run(airway, 29.9); assert.equal(airway.intubationInProgress, true); run(airway, 0.2);
  assert.equal(airway.intubationInProgress, false); assert.equal(airway.lastIntubationOutcome, 'succeeded'); assert.equal(patient.airwayDeviceState, 'intubated');
  const rec = airway.intubationAttempts[0]; assert.equal(rec.endedBy, undefined, 'a timer-ended record has no new fields'); assert.equal(events.at(-1).type, 'intubation_attempt_succeeded');
});

test('with a long duration configured the attempt does not end itself: it keeps recording time, apnoea continues, and the operator ends it', () => {
  const { patient, airway, events } = rig(); airway.configureIntubation({ attemptDurationSeconds: 86400 }); airway.attemptIntubation(); run(airway, 95);
  assert.equal(airway.intubationInProgress, true, 'still in progress long after 30 s'); assert.equal(patient.proceduralApneaActive, true); assert.equal(patient.airwayDeviceState, 'mask');
  const r = airway.endIntubationAttempt({ outcome: 'succeeded', reason: 'tracheal, cuff up, circuit on' });
  assert.equal(r.ok, true); assert.equal(r.outcome, 'succeeded'); assert.ok(Math.abs(r.durationSec - 95) < 0.1, 'the duration is the time that passed: ' + r.durationSec);
  assert.equal(patient.airwayDeviceState, 'intubated'); assert.equal(patient.proceduralApneaActive, false); assert.equal(airway.intubationInProgress, false);
  const rec = airway.intubationAttempts[0]; assert.equal(rec.endedBy, 'operator'); assert.equal(rec.endReason, 'tracheal, cuff up, circuit on'); assert.equal(events.at(-1).type, 'intubation_attempt_succeeded'); assert.equal(events.at(-1).meta.endedBy, 'operator');
});

test('ended as failed (abandoned, or the tube was not in the trachea): the airway stays the mask, apnoea ends, and a new attempt can start', () => {
  const { patient, airway, events } = rig(); airway.configureIntubation({ attemptDurationSeconds: 86400 }); airway.attemptIntubation(); run(airway, 12);
  const r = airway.endIntubationAttempt({ outcome: 'failed', reason: 'abandoned' }); assert.equal(r.ok, true); assert.equal(r.outcome, 'failed'); assert.equal(r.scriptedFailure, false);
  assert.equal(patient.airwayDeviceState, 'mask'); assert.equal(patient.proceduralApneaActive, false); assert.equal(airway.lastIntubationOutcome, 'failed'); assert.equal(events.at(-1).type, 'intubation_attempt_failed'); assert.equal(events.at(-1).meta.endReason, 'abandoned');
  assert.equal(airway.deliverMaskVentilation({ durationSeconds: 5 }).ok, true, 'mask ventilation is possible again');
  airway.stopMaskVentilation(); const again = airway.attemptIntubation(); assert.equal(again.ok, true); assert.equal(again.attemptNumber, 2);
});

test('a scripted failure still fails, whatever the operator asks; and the status says so beforehand', () => {
  const { patient, airway } = rig(); airway.configureIntubation({ failedIntubationAttempts: [1], attemptDurationSeconds: 86400 }); airway.attemptIntubation(); assert.equal(airway.intubationAttemptScriptedToFail, true);
  const r = airway.endIntubationAttempt({ outcome: 'succeeded' }); assert.equal(r.outcome, 'failed'); assert.equal(r.scriptedFailure, true); assert.equal(patient.airwayDeviceState, 'mask'); assert.equal(airway.intubationAttempts[0].endReason, 'scripted_failure');
  airway.attemptIntubation(); assert.equal(airway.intubationAttemptScriptedToFail, false); airway.failIntubationAttempt(); assert.equal(airway.intubationAttemptScriptedToFail, true, 'the instructor\'s control marks the attempt in progress');
});

test('refusals: nothing in progress, or an outcome that is neither', () => {
  const { airway } = rig(); assert.equal(airway.endIntubationAttempt({ outcome: 'succeeded' }).ok, false); airway.attemptIntubation(); assert.equal(airway.endIntubationAttempt({ outcome: 'esophageal' }).ok, false); assert.equal(airway.intubationInProgress, true);
});

test('SimRunner: the same through the runner, and the status it reports', () => {
  const r = new SimRunner(); const st0 = r.intubationAttemptStatus(); assert.equal(st0.inProgress, false); assert.equal(st0.plannedDurationSec, 30);
  r.configureIntubationAttempts({ failedIntubationAttempts: st0.failedIntubationAttempts, attemptDurationSeconds: 86400 }); const a = r.attemptIntubation(); assert.equal(a.ok, true); r.pause(); r.stepFor(40);
  const st = r.intubationAttemptStatus(); assert.equal(st.inProgress, true); assert.ok(st.elapsedSec > 39 && st.elapsedSec < 41, String(st.elapsedSec)); assert.equal(st.scriptedFailure, false); assert.equal(r.snapshot().airwayDevice, 'mask');
  const e = r.endIntubationAttempt({ outcome: 'succeeded', reason: 'test' }); assert.equal(e.ok, true); assert.equal(r.snapshot().airwayDevice, 'intubated'); assert.equal(r.snapshot().lastIntubationOutcome, 'succeeded');
  assert.ok(r.log.some((q) => q.meta && q.meta.action === 'intubation_attempt_succeeded' && q.meta.endedBy === 'operator'));
});
