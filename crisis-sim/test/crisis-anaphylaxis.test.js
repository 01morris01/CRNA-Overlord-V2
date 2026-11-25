/* The timed, dose- and route-dependent anaphylaxis rule (ANAPHYLAXIS_PILOT_PROFILE), used only when a profile is passed.
   The original rule is kept for the classic console and is pinned first, so that what was wrong with it stays written down:
   any dose of epinephrine reversed the reaction, and an untreated patient arrested about three and a half minutes after onset.
   Every test in the second block would fail on the original rule. Numbers and their labels: crisis-sim/docs/crisis-recovery.md. */
import { describe, expect, it } from 'vitest';
import { SimRunner } from '../ui/simRunner.js';
import { ANAPHYLAXIS_PILOT_PROFILE } from '../sim/scenario/scenarioManager.js';

const W = 68;
const step = (r, seconds) => { r.pause(); r.stepFor(seconds); };
function patient(profile = true) {
  const r = new SimRunner(); r.applyConfig({ weightKg: W, heightCm: 165, ageYears: 41, sex: 'Female' }); r.pause(); r.v.co2Kinetics = 'stores'; r.preoxygenate(); step(r, 60);
  r.giveBolus('Propofol', 2 * W, 'p'); r.giveBolus('Rocuronium', 0.6 * W, 'r'); step(r, 90); r.attemptIntubation(); step(r, 36);
  r.setVentMode(1); r.setMachine({ setTidalVolume: 470, setRespiratoryRate: 13, setPeep: 5, o2FlowLPerMin: 1, airFlowLPerMin: 1 }); r.setVolatile({ agent: 'Sevoflurane', dialPercent: 2 }); step(r, 600);
  r.base = r.snapshot(); r.injectComplication('Anaphylaxis', profile ? { profile } : {}); return r;
}
const epi = (r, mcg) => { r.giveBolus('Epinephrine', mcg / 1000, 'Epinephrine'); r.pause(); };
const ana = (r) => r.crisisState().anaphylaxis;
/** Run a plan of [second, fn] and return the runner; `watch` is called every second. */
function run(plan, { total = 1500, profile = true, watch = null } = {}) { const r = patient(profile), todo = [...plan].sort((a, b) => a[0] - b[0]);
  for (let t = 1; t <= total; t++) { step(r, 1); while (todo.length && todo[0][0] <= t) { todo.shift()[1](r); r.pause(); } watch && watch(r, t); } return r; }

describe('the original rule, as the classic console still runs it (pinned, not endorsed)', () => {
  it('any dose of epinephrine reverses it: 10 mcg ends the reaction', () => {
    const r = run([[60, (q) => epi(q, 10)]], { profile: null, total: 400 }); expect(ana(r).active).toBe(false); expect(ana(r).profile).toBe('original');
  });
  it('untreated, it reaches arrest in under five minutes', () => {
    let at = null; run([], { profile: null, total: 400, watch: (r, t) => { if (r.snapshot().arrest && at == null) at = t; } }); expect(at).toBeLessThan(300);
  });
});

describe('the timed rule: dose', () => {
  it('an underdose does not reverse it: 20 mcg in a grade 3 reaction, and the patient still arrests', () => {
    let low = 1, arrest = null; const r = run([[120, (q) => epi(q, 20)]], { total: 900, watch: (q, t) => { if (t > 200 && t < 400) low = Math.min(low, ana(q).severity); if (q.snapshot().arrest && arrest == null) arrest = t; } });
    expect(low).toBeGreaterThan(0.7); expect(arrest).not.toBeNull(); expect(r.snapshot().arrest).toBe(true);
  });
  it('the response grows with the dose: one minute after 20, 50, 100 and 200 mcg the mean pressure is higher each time', () => {
    const at = [20, 50, 100, 200].map((mcg) => { const r = run([[120, (q) => epi(q, mcg)]], { total: 180 }); return { map: r.snapshot().map, s: ana(r).severity }; });
    for (let i = 1; i < at.length; i++) { expect(at[i].map).toBeGreaterThan(at[i - 1].map); expect(at[i].s).toBeLessThanOrEqual(at[i - 1].s); }
    expect(at[0].s).toBeGreaterThan(0.8); expect(at[2].s).toBeLessThan(0.35);
  });
  it('50 mcg once is a partial answer: better for a few minutes, then worse again as it wears off', () => {
    const seen = {}; run([[120, (q) => epi(q, 50)]], { total: 700, watch: (q, t) => { if ([120, 300, 700].includes(t)) seen[t] = ana(q).severity; } });
    expect(seen[300]).toBeLessThan(seen[120] - 0.15); expect(seen[300]).toBeGreaterThan(0.2); expect(seen[700]).toBeGreaterThan(seen[300] + 0.3);
  });
  it('over-treatment has a cost the monitor shows: 1 mg IV with a pulse gives a systolic pressure of 200 or more and a heart rate of 150 or more; 100 mcg does not', () => {
    let big = { sbp: 0, hr: 0 }, ok = { sbp: 0, hr: 0 };
    run([[120, (q) => epi(q, 1000)]], { total: 400, watch: (q) => { const s = q.snapshot(); big = { sbp: Math.max(big.sbp, s.sbp), hr: Math.max(big.hr, s.hr) }; } });
    run([[120, (q) => epi(q, 100)]], { total: 400, watch: (q) => { const s = q.snapshot(); ok = { sbp: Math.max(ok.sbp, s.sbp), hr: Math.max(ok.hr, s.hr) }; } });
    expect(big.sbp).toBeGreaterThanOrEqual(200); expect(big.hr).toBeGreaterThanOrEqual(150); expect(ok.sbp).toBeLessThan(160); expect(ok.hr).toBeLessThan(125);
  });
});

describe('the timed rule: route', () => {
  it('intravenous acts at once, intramuscular over minutes: 45 s after the dose 50 mcg IV has raised the pressure and 500 mcg IM has not', () => {
    const none = run([], { total: 165 }).snapshot().map, iv = run([[120, (q) => epi(q, 50)]], { total: 165 }).snapshot().map, im = run([[120, (q) => q.giveEpinephrineIM(0.5)]], { total: 165 }).snapshot().map;
    expect(iv - none).toBeGreaterThan(6); expect(im - none).toBeLessThan(3);
  });
  it('the intramuscular dose does arrive: three minutes on it has done little, eight minutes on the reaction is much less severe and there is no arrest', () => {
    let at3 = null; const r = run([[120, (q) => q.giveEpinephrineIM(0.5)]], { total: 600, watch: (q, t) => { if (t === 300) at3 = ana(q).severity; } });
    expect(at3).toBeGreaterThan(0.9); expect(ana(r).severity).toBeLessThan(0.4); expect(r.snapshot().arrest).toBe(false); expect(r.log.some((e) => /500 mcg IM/.test(e.detail))).toBe(true);
    expect(r.giveEpinephrineIM(5)).toMatchObject({ ok: false });
  });
  it('absorption from muscle follows the stated rate constant (peak near 8 minutes at a normal pressure)', () => {
    const k = ANAPHYLAXIS_PILOT_PROFILE.imAbsorbPerMin, ke = 0.15, tPeak = Math.log(k / ke) / (k - ke); expect(tPeak).toBeGreaterThan(6); expect(tPeak).toBeLessThan(10);
  });
});

describe('the timed rule: a course that outlasts boluses', () => {
  const three = [[120, (q) => epi(q, 100)], [240, (q) => epi(q, 100)], [360, (q) => epi(q, 100)]];
  it('with the trigger still running, three 100 mcg boluses control it and it comes back when they wear off', () => {
    let low = 1; const r = run(three, { total: 1800, watch: (q, t) => { if (t > 300 && t < 700) low = Math.min(low, ana(q).severity); } });
    expect(low).toBeLessThan(0.1); expect(ana(r).active).toBe(true); expect(ana(r).severity).toBeGreaterThan(0.3);
  });
  it('an infusion of 0.1 mcg/kg/min after the third bolus keeps it controlled', () => {
    const r = run([...three, [365, (q) => q.setEpinephrineInfusion(0.1)]], { total: 1800 });
    expect(ana(r).severity).toBeLessThan(0.1); expect(r.snapshot().map).toBeGreaterThan(65); expect(r.epinephrineStatus().infusionMcgKgMin).toBe(0.1); expect(r.epinephrineStatus().infusedMg).toBeGreaterThan(0.1);
    expect(r.setEpinephrineInfusion(5)).toMatchObject({ ok: false });
  });
  it('stopping the trigger is what lets it end: the same boluses with the trigger stopped resolve it, and it is logged', () => {
    const r = run([[110, (q) => q.stopSuspectedAllergen('cefazolin')], ...three], { total: 1500 });
    expect(ana(r).active).toBe(false); expect(ana(r).exposure).toBeLessThan(0.2); expect(r.s.eventLog.some((e) => /Anaphylaxis resolved/.test(e))).toBe(true);
    const s = r.snapshot(); expect(s.svr).toBe(1); expect(s.shunt).toBe(0); expect(s.arrest).toBe(false);
  });
});

describe('the timed rule: time, grade, fluids', () => {
  it('untreated grade 3: pressure under 50 within three minutes, arrest between 8 and 12 minutes after onset', () => {
    let lowAt = null, arrest = null; run([], { total: 900, watch: (q, t) => { const s = q.snapshot(); if (s.map < 50 && lowAt == null) lowAt = t; if (s.arrest && arrest == null) arrest = t; } });
    expect(lowAt).toBeLessThan(180); expect(arrest).toBeGreaterThan(480); expect(arrest).toBeLessThan(720);
  });
  it('untreated grade 2: moderate hypotension and tachycardia, no arrest in 25 minutes', () => {
    let low = 999; const r = run([], { profile: { grade: 2 }, total: 1500, watch: (q) => { low = Math.min(low, q.snapshot().map); } });
    expect(r.snapshot().arrest).toBe(false); expect(low).toBeGreaterThan(42); expect(low).toBeLessThan(r.base.map - 12); expect(ana(r).grade).toBe(2); expect(ana(r).peak).toBeLessThanOrEqual(0.46);
  });
  it('volume leaves the circulation while the reaction is severe, stays lost after epinephrine, and fluid brings pressure back', () => {
    const late = [[110, (q) => q.stopSuspectedAllergen()], [420, (q) => epi(q, 100)], [540, (q) => epi(q, 100)]];
    const dry = run(late, { total: 1500 }), wet = run([...late, [430, (q) => q.giveFluid({ type: 'LR', volumeMl: 1000, overMin: 5 })], [740, (q) => q.giveFluid({ type: 'LR', volumeMl: 1000, overMin: 5 })]], { total: 1500 });
    expect(dry.snapshot().vol).toBeLessThan(0.9); expect(wet.snapshot().vol).toBeGreaterThan(dry.snapshot().vol + 0.08); expect(wet.snapshot().map).toBeGreaterThan(dry.snapshot().map + 4);
  });
  it('refuses a grade it does not have and impossible numbers', () => {
    const r = new SimRunner(); r.pause();
    expect(() => r.injectComplication('Anaphylaxis', { profile: { grade: 4 } })).toThrow(/grade/); expect(() => r.injectComplication('Anaphylaxis', { profile: { epiFull: 0.1 } })).toThrow(/exceed/);
    expect(() => r.injectComplication('Bronchospasm', { profile: true })).toThrow(/profile/);
  });
});
