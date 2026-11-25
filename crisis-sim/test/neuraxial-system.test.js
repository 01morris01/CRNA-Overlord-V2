/* The neuraxial model: block height over time and what the height does. Sourced anchors are tested as anchors; everything
   else is tested as the engineering behavior it is (direction, ordering, limits), not as clinical truth. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { NeuraxialSystem, SEGMENTS, segmentIndex, segmentName, predictPeakLevel, predictPeakCoded, regressionSupport, REGRESSION_POPULATION, SOURCED, ASSUMPTIONS } from '../sim/neuraxialSystem.js';
import { buildPhysRig, buildRig } from '../sim/index.js';
import { SimRunner } from '../ui/simRunner.js';

const man = { sex: 'Male', weightKg: 70, heightCm: 170, ageYears: 45 };
function lone(patient = man) { const nx = new NeuraxialSystem(); nx.patient = { ...patient }; return nx; }
function advance(nx, minutes, each = null) { const n = Math.round(minutes * 60 / 0.5); for (let i = 0; i < n; i += 1) { nx.tick(0.5); if (each) each(nx); } return nx; }
function runner(cfg = man) { const r = new SimRunner(); r.applyConfig(cfg); r.stepFor(60); return r; }
const mins = (r, m) => r.stepFor(m * 60);

describe('segments', () => {
  it('counts segments above S5 the way the source does', () => {
    expect(SEGMENTS).toHaveLength(30); expect(segmentIndex('S5')).toBe(0); expect(segmentIndex('S1')).toBe(4); expect(segmentIndex('L1')).toBe(9);
    expect(segmentIndex('T10')).toBe(12); expect(segmentIndex('T4')).toBe(18); expect(segmentIndex('T1')).toBe(21); expect(segmentIndex('C8')).toBe(22); expect(segmentIndex('C1')).toBe(29);
    expect(segmentName(18.99)).toBe('T4'); expect(segmentName(19)).toBe('T3'); expect(segmentName(-0.5)).toBeNull(); expect(segmentName(99)).toBe('C1');
    expect(() => segmentIndex('T13')).toThrow(RangeError);
  });
});

describe('peak height: the published regression, unchanged', () => {
  it('uses the paper\'s coding (S5 = 1): its mean patient at its mean dose lands on its mean level, T7', () => {
    const mean = { doseMg: 9, sex: 'Male', heightCm: 162, weightKg: 68, ageYears: 58 };
    expect(predictPeakCoded(mean)).toBeCloseTo(15.04, 10); expect(predictPeakLevel(mean)).toBeCloseTo(14.04, 10);
    // the cohort was 46.6% female: the cohort-average prediction is the paper's reported mean of 16 (T7) within half a segment
    const cohort = predictPeakCoded(mean) + 0.466 * 1.59; expect(Math.abs(cohort - 16)).toBeLessThan(0.5); expect(SEGMENTS[16 - 1]).toBe('T7'); expect(SEGMENTS[22 - 1]).toBe('T1'); expect(SEGMENTS[5 - 1]).toBe('S1');
    expect(predictPeakCoded({ ...mean, ageYears: 75 })).toBe(predictPeakCoded(mean)); expect(predictPeakCoded({ ...mean, ageYears: 76 }) - predictPeakCoded(mean)).toBeCloseTo(0.95, 10);
  });
  it('says who the regression covers, at the exact edges of the published ranges', () => {
    const ok = { sex: 'Female', heightCm: 160, weightKg: 60, ageYears: 40 }; expect(regressionSupport(ok, 10)).toEqual({ supported: true, reasons: [], aboveObserved: false });
    for (const [patch, dose, word] of [[{ ageYears: 19 }, 10, 'age 19'], [{ ageYears: 17 }, 10, 'under 18'], [{ ageYears: 100 }, 10, 'age 100'], [{ heightCm: 131 }, 10, 'height'], [{ heightCm: 187 }, 10, 'height'], [{ weightKg: 35 }, 10, 'weight'], [{ weightKg: 120, heightCm: 186 }, 10, 'weight'], [{ weightKg: 110, heightCm: 160 }, 10, 'body mass index'], [{ pregnant: true }, 10, 'pregnan'], [{}, 2.4, 'dose'], [{}, 16.1, 'dose'], [{ sex: '' }, 10, 'sex']]) {
      const r = regressionSupport({ ...ok, ...patch }, dose); expect(r.supported).toBe(false); expect(r.reasons.join(' ')).toContain(word); }
    for (const [patch, dose] of [[{ ageYears: 20 }, 2.5], [{ ageYears: 99 }, 16], [{ heightCm: 132, weightKg: 36 }, 10], [{ heightCm: 186, weightKg: 119 }, 10]]) expect(regressionSupport({ ...ok, ...patch }, dose).supported).toBe(true);
    expect(REGRESSION_POPULATION.validated).toBe(false); expect(REGRESSION_POPULATION.n).toBe(401);
  });
  it('inside the fitted ranges a prediction above the highest level the study saw (T1) is flagged, never silent', () => {
    let flagged = 0, total = 0;
    for (const sex of ['Male', 'Female']) for (const h of [132, 160, 186]) for (const w of [36, 70, 119]) for (const age of [20, 60, 99]) for (const d of [2.5, 9, 16]) { const sup = regressionSupport({ sex, heightCm: h, weightKg: w, ageYears: age }, d); if (!sup.supported) continue; total += 1; const coded = predictPeakCoded({ doseMg: d, sex, heightCm: h, weightKg: w, ageYears: age }); expect(coded).toBeGreaterThan(4); expect(sup.aboveObserved).toBe(coded > 22); if (sup.aboveObserved) flagged += 1; }
    expect(total).toBeGreaterThan(40); expect(flagged).toBeGreaterThan(0); expect(regressionSupport({ sex: 'Male', heightCm: 178, weightKg: 82, ageYears: 58 }, 15).aboveObserved).toBe(false);
  });
  it('reproduces the reference patient and each coefficient', () => {
    const ref = { doseMg: 9, sex: 'Male', heightCm: 162, weightKg: 68, ageYears: 50 };
    expect(predictPeakCoded(ref)).toBeCloseTo(7.12 + 0.88 * 9, 10); expect(predictPeakLevel(ref)).toBeCloseTo(7.12 + 0.88 * 9 - 1, 10);
    expect(predictPeakLevel({ ...ref, sex: 'Female' }) - predictPeakLevel(ref)).toBeCloseTo(1.59, 10);
    expect(predictPeakLevel({ ...ref, doseMg: 10 }) - predictPeakLevel(ref)).toBeCloseTo(0.88, 10);
    expect(predictPeakLevel({ ...ref, heightCm: 172 }) - predictPeakLevel(ref)).toBeCloseTo(-1.1, 10);
    expect(predictPeakLevel({ ...ref, weightKg: 88 }) - predictPeakLevel(ref)).toBeCloseTo(1.0, 10);
    expect(predictPeakLevel({ ...ref, ageYears: 75 })).toBe(predictPeakLevel(ref));
    expect(predictPeakLevel({ ...ref, ageYears: 76 }) - predictPeakLevel(ref)).toBeCloseTo(0.95, 10);
    expect(predictPeakLevel({ ...ref, ageYears: 85 }) - predictPeakLevel(ref)).toBeCloseTo(0.95, 10);
    expect(predictPeakLevel({ ...ref, ageYears: 86 }) - predictPeakLevel(ref)).toBeCloseTo(2.57, 10);
  });
  it('flags doses outside the range the regression was fitted on, at the exact edges', () => {
    for (const [dose, outside] of [[2.4, true], [2.5, false], [16, false], [16.1, true]]) { const nx = lone(); expect(nx.administerIntrathecal({ doseMg: dose }).outsideFittedRange).toBe(outside); expect(nx.status().outsideFittedRange).toBe(outside); }
    expect(lone().administerIntrathecal({ doseMg: 10, baricity: 'isobaric' }).outsideFittedRange).toBe(true);
  });
});

describe('inputs are refused at the boundaries', () => {
  it('rejects a dose of zero, a negative dose, a non-number and one above 200 mg', () => {
    for (const d of [0, -1, NaN, Infinity, 200.01, undefined]) expect(() => lone().administerIntrathecal({ doseMg: d })).toThrow(RangeError);
    expect(lone().administerIntrathecal({ doseMg: 200 }).ok).toBe(true);
  });
  it('rejects unknown drugs, baricities, interspaces and positions', () => {
    expect(() => lone().administerIntrathecal({ doseMg: 10, drug: 'ropivacaine' })).toThrow(RangeError);
    expect(() => lone().administerIntrathecal({ doseMg: 10, baricity: 'hypobaric' })).toThrow(RangeError);
    expect(() => lone().administerIntrathecal({ doseMg: 10, interspace: 'L1-2' })).toThrow(RangeError);
    expect(() => lone().setPosition('prone')).toThrow(RangeError);
    for (const bad of [{ volumeMl: 0, concentrationPercent: 0.25 }, { volumeMl: 41, concentrationPercent: 0.25 }, { volumeMl: 5, concentrationPercent: 0 }, { volumeMl: 5, concentrationPercent: 2.1 }]) expect(() => lone().administerEpidural(bad)).toThrow(RangeError);
  });
  it('the runner returns a refusal instead of throwing', () => { const r = runner(); expect(r.administerIntrathecal({ doseMg: -3 })).toMatchObject({ ok: false }); expect(r.setNeuraxialPosition('prone')).toMatchObject({ ok: false }); expect(r.neuraxialStatus().hasBlock).toBe(false); });
});

describe('time course of a hyperbaric spinal', () => {
  it('has no block before a dose, and does nothing to the patient', () => {
    const nx = advance(lone(), 30); const st = nx.status();
    expect(st).toMatchObject({ hasBlock: false, sensoryLevel: -1, sensorySegment: null, bromage: 0, sympatheticFraction: 0, cardiacFraction: 0, respiratoryFactor: 1, highBlock: false }); expect(nx.isBlocked('S5')).toBe(false);
  });
  it('is felt within a minute and is within half a segment of its peak by 15 minutes (label anchors)', () => {
    const nx = lone(); nx.administerIntrathecal({ doseMg: 12 }); advance(nx, 1); expect(nx.sensoryLevel).toBeGreaterThan(ASSUMPTIONS.startLevel); expect(nx.isBlocked('S1')).toBe(true);
    advance(nx, 14); const at15 = nx.sensoryLevel; advance(nx, 45); expect(nx.sensoryLevel - at15).toBeLessThan(0.5); expect(SOURCED.minutesToPeakMostCases).toBe(15);
    expect(nx.sensoryLevel).toBeCloseTo(predictPeakLevel({ doseMg: 12, ...man }), 0);
  });
  it('rises monotonically to the peak and never passes it', () => { const nx = lone(); nx.administerIntrathecal({ doseMg: 10 }); let last = nx.sensoryLevel; const peak = predictPeakLevel({ doseMg: 10, ...man }); advance(nx, 60, (s) => { expect(s.sensoryLevel).toBeGreaterThanOrEqual(last - 1e-9); expect(s.sensoryLevel).toBeLessThanOrEqual(peak + 1e-6); last = s.sensoryLevel; }); });
  it('more drug gives a higher block, by the regression slope', () => { const peak = (d) => { const nx = lone(); nx.administerIntrathecal({ doseMg: d }); return advance(nx, 40).sensoryLevel; }; const a = peak(7.5), b = peak(10), c = peak(12), d = peak(15); expect(b).toBeGreaterThan(a); expect(c).toBeGreaterThan(b); expect(d).toBeGreaterThan(c); expect(c - a).toBeCloseTo(0.88 * 4.5, 0); });
  it('loses two segments about 2 hours after 12 mg and the legs move again at about 3.5 hours (label anchors)', () => {
    const nx = lone(); nx.administerIntrathecal({ doseMg: 12 }); advance(nx, 60); const peak = nx.sensoryLevel; let twoSeg = null, motor = null;
    for (let m = 61; m <= 400; m += 1) { advance(nx, 1); if (twoSeg === null && nx.sensoryLevel <= peak - 2) twoSeg = m; if (motor === null && nx.bromage === 0) motor = m; }
    expect(twoSeg).toBeGreaterThanOrEqual(110); expect(twoSeg).toBeLessThanOrEqual(130); expect(motor).toBeGreaterThanOrEqual(190); expect(motor).toBeLessThanOrEqual(230);
  });
  it('regresses to no block at all, and the patient fields return to rest', () => { const nx = lone(); nx.administerIntrathecal({ doseMg: 7.5 }); advance(nx, 600); expect(nx.sensoryLevel).toBe(-1); expect(nx.status().sympatheticFraction).toBe(0); expect(nx.patient.neuraxialSympatheticFraction).toBe(0); expect(nx.patient.neuraxialRespiratoryFactor).toBe(1); expect(nx.isBlocked('S5')).toBe(false); });
  it('a smaller dose wears off sooner', () => { const off = (d) => { const nx = lone(); nx.administerIntrathecal({ doseMg: d }); let m = 0; while (nx.sensoryLevel >= 0 && m < 1000) { advance(nx, 1); m += 1; } return m; }; expect(off(7.5)).toBeLessThan(off(12)); });
  it('never reports a level above C1, whatever the dose', () => { const nx = lone({ sex: 'Female', weightKg: 120, heightCm: 140, ageYears: 90 }); nx.administerIntrathecal({ doseMg: 200 }); advance(nx, 60, (s) => expect(s.sensoryLevel).toBeLessThanOrEqual(29)); expect(['C2', 'C1']).toContain(nx.status().sensorySegment); });
});

describe('posture and baricity', () => {
  const after = (pos, sitMin, bar = 'hyperbaric') => { const nx = lone(); nx.setPosition(pos); nx.administerIntrathecal({ doseMg: 10, baricity: bar }); advance(nx, sitMin); nx.setPosition('supine'); advance(nx, 60 - sitMin); return nx.sensoryLevel; };
  it('sitting longer before lying down leaves a lower hyperbaric block', () => { const s0 = after('supine', 0), s2 = after('sitting', 2), s10 = after('sitting', 10), s25 = after('sitting', 25); expect(s2).toBeLessThan(s0); expect(s2).toBeGreaterThan(s0 - 2); expect(s10).toBeLessThan(s2); expect(s25).toBeLessThan(s10); expect(s25).toBeLessThan(s0 - 4); });
  it('head-down raises and head-up lowers a hyperbaric block; lateral is as supine', () => { expect(after('head_down', 30)).toBeGreaterThan(after('supine', 0)); expect(after('head_up', 30)).toBeLessThan(after('supine', 0)); expect(after('lateral', 30)).toBeCloseTo(after('supine', 0), 6); });
  it('a posture change after the drug has fixed (40 minutes) moves the level by less than a tenth of a segment', () => { const nx = lone(); nx.administerIntrathecal({ doseMg: 10 }); advance(nx, 40); const before = nx.sensoryLevel; nx.setPosition('sitting'); advance(nx, 20); expect(Math.abs(nx.sensoryLevel - before)).toBeLessThan(0.1); });
  it('an isobaric solution ignores posture', () => { expect(after('sitting', 20, 'isobaric')).toBeCloseTo(after('supine', 0, 'isobaric'), 6); expect(after('head_down', 20, 'isobaric')).toBeCloseTo(after('supine', 0, 'isobaric'), 6); });
  it('records each position change with its time', () => { const nx = lone(); advance(nx, 1); nx.setPosition('sitting'); nx.setPosition('sitting'); advance(nx, 1); nx.setPosition('supine'); expect(nx.positionHistory.map((h) => h.position)).toEqual(['supine', 'sitting', 'supine']); expect(nx.positionHistory[1].tSec).toBeCloseTo(60, 3); });
});

describe('what a level check and a motor check find', () => {
  it('blocks every dermatome at and below the level and none above it', () => { const nx = lone(); nx.administerIntrathecal({ doseMg: 12 }); advance(nx, 30); const top = nx.status().sensorySegment, i = segmentIndex(top); expect(nx.isBlocked(top)).toBe(true); expect(nx.isBlocked(SEGMENTS[i + 1])).toBe(false); expect(nx.isBlocked('S5')).toBe(true); expect(nx.isBlocked('L1')).toBe(true); expect(nx.isBlocked('C5')).toBe(false); });
  it('gives the modified Bromage grade from the motor level, 0 to 3', () => { const nx = lone(); nx.administerIntrathecal({ doseMg: 12 }); const seen = new Set(); advance(nx, 30, (s) => seen.add(s.bromage)); expect([...seen].sort()).toEqual([0, 1, 2, 3]); expect(nx.bromage).toBe(3); expect(nx.motorLevel).toBeCloseTo(nx.sensoryLevel - ASSUMPTIONS.motorBelowSensory, 9); });
});

describe('sympathectomy by level drives the existing hemodynamics', () => {
  const trial = (cfg, dose, pos = 'supine', m = 25) => { const r = runner(cfg), base = r.snapshot(); r.setNeuraxialPosition(pos); r.administerIntrathecal({ doseMg: dose }); mins(r, m); return { r, base, s: r.snapshot(), n: r.neuraxialStatus() }; };
  it('a rig with the system attached and no dose is bit-identical to the engine without it', () => {
    const a = buildPhysRig(7), b = buildPhysRig(7); b.core.neuraxialSystem = null; a.d.administerBolus('Propofol', 150); b.d.administerBolus('Propofol', 150); a.core.stepFor(120); b.core.stepFor(120);
    for (const k of ['heartRate', 'systolicBP', 'diastolicBP', 'spO2', 'respiratoryRate', 'etCO2']) expect(a.p[k]).toBe(b.p[k]);
  });
  it('the fall in pressure grows with the height of the block', () => { const low = trial(man, 5), mid = trial(man, 9), high = trial(man, 14); expect(low.n.sensoryLevel).toBeLessThan(mid.n.sensoryLevel); expect(mid.n.sensoryLevel).toBeLessThan(high.n.sensoryLevel); expect(low.s.map).toBeLessThan(low.base.map); expect(mid.s.map).toBeLessThan(low.s.map - 2); expect(high.s.map).toBeLessThan(mid.s.map - 2); });
  it('a block below L2 on the sympathetic side leaves the pressure alone (boundary)', () => { const r = runner(), base = r.snapshot(); r.setNeuraxialPosition('sitting'); r.administerIntrathecal({ doseMg: 2.5 }); mins(r, 2); const n = r.neuraxialStatus(); expect(n.sensoryLevel + ASSUMPTIONS.sympatheticAboveSensory).toBeLessThan(segmentIndex('L2')); expect(n.sympatheticFraction).toBe(0); expect(Math.abs(r.snapshot().map - base.map)).toBeLessThan(2); });
  it('the heart rate does not fall with a T10 block and does fall once T1 to T4 are blocked', () => {
    const t10 = trial({ ...man, weightKg: 82, heightCm: 178 }, 7.5); expect(segmentIndex(t10.n.sensorySegment)).toBeLessThanOrEqual(segmentIndex('T9')); expect(t10.n.cardiacFraction).toBe(0); expect(t10.s.hr).toBeGreaterThanOrEqual(t10.base.hr - 1);
    const high = trial({ sex: 'Female', weightKg: 60, heightCm: 150, ageYears: 40 }, 16, 'head_down'); expect(high.n.cardiacFraction).toBe(1); expect(high.n.highBlock).toBe(true); expect(high.s.hr).toBeLessThan(high.base.hr - 12); expect(high.s.map).toBeLessThan(high.base.map * 0.7);
  });
  it('the sympathetic fraction is the share of T1 to L2 below (level + 2), with exact ends', () => {
    const nx = lone(); nx.administerIntrathecal({ doseMg: 12 }); nx._sp.level = segmentIndex('L2') - 2; nx._write(); expect(nx.sympatheticFraction).toBe(0);
    nx._sp.level = segmentIndex('T1') - 2 + 1; nx._write(); expect(nx.sympatheticFraction).toBe(1); nx._sp.level = segmentIndex('T4') - 2; nx._write(); expect(nx.cardiacFraction).toBe(0); expect(nx.sympatheticFraction).toBeCloseTo(10 / 14, 9);
    nx._sp.level = 29; nx._write(); expect(nx.sympatheticFraction).toBe(1); expect(nx.cardiacFraction).toBe(1);
  });
  it('phenylephrine, ephedrine and a fluid bolus each raise the pressure of a blocked patient; atropine and ephedrine raise the rate', () => {
    const start = () => trial({ sex: 'Female', weightKg: 60, heightCm: 150, ageYears: 40 }, 16, 'head_down').r;
    const none = start(); mins(none, 3); const m0 = none.snapshot();
    const phe = start(); phe.giveBolus('Phenylephrine', 0.1); mins(phe, 1.5); expect(phe.snapshot().map).toBeGreaterThan(m0.map + 4);
    const eph = start(); eph.giveBolus('Ephedrine', 10); mins(eph, 3); expect(eph.snapshot().map).toBeGreaterThan(m0.map + 3); expect(eph.snapshot().hr).toBeGreaterThan(m0.hr + 3);
    const atr = start(); atr.giveBolus('Atropine', 0.5); mins(atr, 3); expect(atr.snapshot().hr).toBeGreaterThan(m0.hr + 5);
    const fl = start(); fl.giveFluid({ type: 'LR', volumeMl: 1000, overMin: 3 }); mins(fl, 3); expect(fl.snapshot().map).toBeGreaterThan(m0.map + 2);
  });
});

describe('a high block is recognized from the level, not from a script', () => {
  it('signs appear in order as the level passes T1, C8, C6 and C3', () => {
    const nx = lone({ sex: 'Female', weightKg: 60, heightCm: 150, ageYears: 40 }); nx.administerIntrathecal({ doseMg: 25 }); const first = {};
    advance(nx, 30, (s) => { for (const g of s.status().signs) first[g] ??= s.sensoryLevel; });
    expect(first.dyspnea).toBeGreaterThanOrEqual(21); expect(first.dyspnea).toBeLessThan(21.1); expect(first.arm_weakness).toBeGreaterThanOrEqual(22); expect(first.weak_voice).toBeGreaterThanOrEqual(24); expect(first.apnea).toBeGreaterThanOrEqual(27);
    expect(nx.status()).toMatchObject({ highBlock: true, totalBlock: true, respiratoryFactor: 0, outsideFittedRange: true });
  });
  it('one level below T1 is not a high block', () => { const nx = lone(); nx.administerIntrathecal({ doseMg: 12 }); nx._sp.level = 20.99; nx._write(); expect(nx.status().highBlock).toBe(false); expect(nx.status().signs).toEqual([]); nx._sp.level = 21; nx._write(); expect(nx.status().highBlock).toBe(true); expect(nx.status().signs).toEqual(['dyspnea']); });
  it('breathing stops and the saturation falls when the block reaches C3 in the engine', () => { const r = runner({ sex: 'Female', weightKg: 60, heightCm: 150, ageYears: 40 }); r.administerIntrathecal({ doseMg: 25 }); mins(r, 18); const s = r.snapshot(); expect(r.neuraxialStatus().totalBlock).toBe(true); expect(s.rr).toBeLessThan(1); expect(s.spo2).toBeLessThan(85); });
  it('the scenario event rides on the block when a spinal is on record, and stays scripted (and frozen) when none is', () => {
    const withDose = buildRig(11); withDose.s.loadRaw(JSON.parse(readFileSync(new URL('../sim/scenarios/high_spinal_001.json', import.meta.url)))); withDose.s.startScenario();
    withDose.nx.administerIntrathecal({ doseMg: 10 }); withDose.core.stepFor(120); expect(withDose.s._sympActive).toBe(false); expect(withDose.nx._forced).not.toBeNull(); expect(withDose.p.svrFactor).toBe(1);
    withDose.core.stepFor(240); expect(withDose.nx.status().highBlock).toBe(true); expect(withDose.p.heartRate).toBeLessThan(withDose.p.baselineHR - 10);
    const none = buildRig(11); none.s.loadRaw(JSON.parse(readFileSync(new URL('../sim/scenarios/high_spinal_001.json', import.meta.url)))); none.s.startScenario(); none.core.stepFor(60); expect(none.s._sympActive).toBe(true); expect(none.nx.hasBlock).toBe(false);
  });
  it('forcing spread without a spinal on record is refused', () => { expect(lone().forceCephaladSpread()).toMatchObject({ ok: false }); });
  it('the block-height scenario file scripts no complication', () => { const sc = JSON.parse(readFileSync(new URL('../sim/scenarios/high_spinal_002.json', import.meta.url))); expect(sc.events.every((e) => e.typeName === 'learner_prompt')).toBe(true); expect(sc.neuraxial.doseMg).toBe(16);
    const r = new SimRunner(); r.applyConfig(sc.patientProfile); r.setNeuraxialPosition(sc.neuraxial.position); r.administerIntrathecal(sc.neuraxial); r.stepFor(20 * 60); expect(r.neuraxialStatus().highBlock).toBe(true); });
});

describe('epidural boluses', () => {
  it('increments add up: two 5 mL doses reach the level of one 10 mL dose', () => { const a = lone(), b = lone(); a.administerEpidural({ concentrationPercent: 0.25, volumeMl: 10 }); b.administerEpidural({ concentrationPercent: 0.25, volumeMl: 5 }); advance(b, 5); b.administerEpidural({ concentrationPercent: 0.25, volumeMl: 5 }); advance(a, 40); advance(b, 40); expect(b.sensoryLevel).toBeCloseTo(a.sensoryLevel, 1); expect(b.history.at(-1).totalVolumeMl).toBe(10); });
  it('spreads as a band about the catheter: segments below the band are not blocked', () => { const nx = lone(); nx.administerEpidural({ concentrationPercent: 0.25, volumeMl: 6 }); advance(nx, 30); expect(nx.isBlocked('L3')).toBe(true); expect(nx.isBlocked('S5')).toBe(false); expect(nx.isBlocked('T4')).toBe(false); });
  it('15 mL reaches about T10 and a dilute solution lowers the pressure less than a strong one', () => {
    const run = (pc) => { const r = runner(); r.administerEpiduralBolus({ concentrationPercent: pc, volumeMl: 15 }); mins(r, 30); return { n: r.neuraxialStatus(), s: r.snapshot() }; };
    const dilute = run(0.125), strong = run(0.5); expect(['T11', 'T10', 'T9']).toContain(dilute.n.sensorySegment); expect(dilute.n.sensoryLevel).toBeCloseTo(strong.n.sensoryLevel, 6); expect(strong.s.map).toBeLessThan(dilute.s.map - 2); expect(dilute.n.bromage).toBe(0); expect(strong.n.bromage).toBeGreaterThan(0);
  });
  it('a test dose of lidocaine given into the CSF produces a spinal block within five minutes', () => { const nx = lone(); nx.administerIntrathecal({ drug: 'lidocaine', doseMg: 45 }); advance(nx, 5); expect(nx.isBlocked('S1')).toBe(true); expect(nx.bromage).toBeGreaterThanOrEqual(1); expect(nx.status().outsideFittedRange).toBe(true); });
  it('wears off', () => { const nx = lone(); nx.administerEpidural({ concentrationPercent: 0.25, volumeMl: 10 }); advance(nx, 400); expect(nx.hasBlock).toBe(false); expect(nx.sensoryLevel).toBe(-1); });
});

describe('determinism', () => {
  it('two runs of the same case give the same numbers', () => { const go = () => { const r = runner(); r.administerIntrathecal({ doseMg: 12 }); mins(r, 20); r.giveBolus('Phenylephrine', 0.1); mins(r, 5); const s = r.snapshot(); return [s.hr, s.map, s.spo2, r.neuraxialStatus().sensoryLevel]; }; expect(go()).toEqual(go()); });
  it('reset clears the block', () => { const nx = lone(); nx.administerIntrathecal({ doseMg: 12 }); advance(nx, 10); nx.reset(); expect(nx.status()).toMatchObject({ hasBlock: false, sensoryLevel: -1, peakLevel: -1, position: 'supine' }); expect(nx.history).toEqual([]); });
});
