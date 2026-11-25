/* Crisis states the engine leaves behind, and the treatments a room can now reach (pilot, November 2026).
   Before: after "MH resolved" CO2 production stayed 25 % up and the heat load stayed for good; after a "FAILURE" line the
   monitor read HR 25 with SpO2 100; cooling and stopping an allergen could not be reached through SimRunner at all.
   Everything here is switched on by SimRunner (ScenarioManager.crisisRecovery); a bare ScenarioManager is unchanged, which
   keeps the frozen C# parity fixtures bit-exact (test/parity.test.js). Numbers: crisis-sim/docs/crisis-recovery.md. */
import { describe, expect, it } from 'vitest';
import { SimRunner, VentMode } from '../ui/simRunner.js';
import { MH_PILOT_PROFILE } from '../sim/scenario/scenarioManager.js';

const W = 70;
function steps(runner, seconds, each) { for (let t = 1; t <= seconds; t += 1) { runner.stepFor(1); each?.(runner.snapshot(), t); } }
function ventilated({ settle = 600, co2 = 'stores' } = {}) {
  const r = new SimRunner(); r.pause(); r.v.co2Kinetics = co2; r.preoxygenate(); r.pause(); steps(r, 60);
  r.giveBolus('Propofol', 2 * W, 'Propofol'); r.giveBolus('Rocuronium', 0.6 * W, 'Rocuronium'); steps(r, 90);
  r.attemptIntubation(); r.pause(); steps(r, 35);
  r.setMachine({ mode: VentMode.VCV, setFiO2: 0.5, setTidalVolume: 500, setRespiratoryRate: 12, o2FlowLPerMin: 1, airFlowLPerMin: 1 });
  r.setVolatile({ agent: 'Sevoflurane', dialPercent: 2 }); steps(r, settle); return r;
}
const treat = (r, mgPerKg = 2.5) => { r.setVolatile({ agent: 'Sevoflurane', dialPercent: 0 }); r.giveBolus('Dantrolene', mgPerKg * W, 'Dantrolene'); };

describe('cooling can be reached from SimRunner', () => {
  it('lowers the temperature of a malignant hyperthermia crisis, is logged, and can be stopped', () => {
    const plain = ventilated(), cooled = ventilated();
    for (const r of [plain, cooled]) r.injectComplication('MalignantHyperthermia', { profile: true });
    steps(plain, 600); steps(cooled, 600);
    expect(cooled.setActiveCooling(true)).toMatchObject({ ok: true, cooling: true });
    expect(cooled.crisisState().cooling).toBe(true);
    steps(plain, 600); steps(cooled, 600);
    expect(plain.snapshot().temp - cooled.snapshot().temp).toBeGreaterThan(0.5);
    expect(cooled.log.some((e) => e.kind === 'Cooling' && /started/.test(e.detail))).toBe(true);
    cooled.setActiveCooling(false);
    const heat = cooled.snapshot().heat; steps(cooled, 120);
    expect(cooled.snapshot().heat).toBeGreaterThan(heat);                // the crisis is untreated, so heat builds again
    expect(cooled.log.filter((e) => e.kind === 'Cooling')).toHaveLength(2);
  });
  it('removes heat at the profile rate (2.5 C per 30 minutes) and does nothing to a patient with no heat load', () => {
    const r = ventilated(); const t0 = r.snapshot().temp;
    r.setActiveCooling(true); steps(r, 600);
    expect(Math.abs(r.snapshot().temp - t0)).toBeLessThan(0.15);        // overshoot hypothermia is not modeled
    expect(MH_PILOT_PROFILE.coolingRatePerSec * 1800).toBeCloseTo(2.5, 1);
  });
});

describe('after "MH resolved" the patient returns to baseline', () => {
  it('CO2 production returns to resting and the heat load is lost (original MH rule, as the console injects it)', () => {
    const r = ventilated(); const rest = r.snapshot().vco2;
    r.injectComplication('MalignantHyperthermia', { onset: 'instant' }); steps(r, 240);
    expect(r.snapshot().vco2).toBeGreaterThan(rest * 3);
    treat(r); steps(r, 240);
    expect(r.activeComplications()).not.toContain('MalignantHyperthermia');
    expect(r.crisisState().mh.recovering).toBe(true);
    const hot = r.snapshot().heat; expect(hot).toBeGreaterThan(1);
    steps(r, 180);
    expect(r.snapshot().vco2).toBeCloseTo(rest, 0);                     // was: 25 % above resting for good
    expect(r.snapshot().hrOffset).toBe(0); expect(r.snapshot().airwayRes).toBe(1);
    r.setActiveCooling(true); steps(r, 300);
    expect(r.snapshot().heat).toBe(0);                                  // was: the heat load stayed for good
    expect(r.crisisState().mh.recovering).toBe(false);
  });
  it('without active cooling the temperature falls on the stated passive course, about 1 C in 55 minutes', () => {
    const r = ventilated(); r.injectComplication('MalignantHyperthermia', { profile: true }); steps(r, 720);
    treat(r); steps(r, 600);
    expect(r.crisisState().mh).toMatchObject({ active: false, recovering: true });
    const h0 = r.snapshot().heat; steps(r, 600);
    expect(h0 - r.snapshot().heat).toBeGreaterThan(0.15); expect(h0 - r.snapshot().heat).toBeLessThan(0.21);
  });
  it('a bare ScenarioManager is unchanged: the switch is off unless SimRunner sets it', () => {
    const r = ventilated(); r.s.crisisRecovery = false; const rest = r.snapshot().vco2;
    r.injectComplication('MalignantHyperthermia', { onset: 'instant' }); steps(r, 240); treat(r); steps(r, 600);
    expect(r.snapshot().vco2).toBeGreaterThan(rest * 1.15);             // the residue the fix removes
  });
  it('anaphylaxis: once resolved the drivers are back at baseline', () => {
    const r = ventilated(); r.injectComplication('Anaphylaxis'); steps(r, 60);
    r.giveBolus('Epinephrine', 0.1, 'Epinephrine'); steps(r, 240);
    expect(r.activeComplications()).not.toContain('Anaphylaxis');
    const s = r.snapshot(); expect(s.svr).toBe(1); expect(s.shunt).toBe(0); expect(s.airwayRes).toBe(1); expect(s.hrOffset).toBe(0);
  });
});

describe('after a "FAILURE" the patient is in circulatory arrest, on every screen', () => {
  const arrested = (r) => { let at = null; steps(r, 2600, (s, t) => { if (s.arrest && at == null) at = t; }); return at; };
  it('untreated malignant hyperthermia: no pulse, no pressure, no oximeter signal, end-tidal CO2 falling', () => {
    const r = ventilated(); r.injectComplication('MalignantHyperthermia', { profile: { failAfterSec: 120 } });
    const seen = []; let at = null;
    steps(r, 700, (s, t) => { if (s.arrest && at == null) at = t; if (at != null) seen.push(s); });
    expect(at).toBeGreaterThan(200);
    const end = seen.at(-1);
    expect(end.hr).toBe(0); expect(end.sbp).toBe(0); expect(end.map).toBe(0);
    expect(end.pulseSignal).toBe(false); expect(end.spo2).toBe(0);
    expect(end.etco2).toBeLessThan(12);
    expect(seen[30].etco2).toBeLessThan(seen[0].etco2);
    for (const s of seen.slice(20)) expect(s.hr > 20 && s.spo2 > 90).toBe(false);      // never again "HR 25 with SpO2 100"
    expect(r.activeComplications()).not.toContain('MalignantHyperthermia');
    expect(r.crisisState().arrested).toBe(true);
  });
  it('the same is true under the original rule and for anaphylaxis', () => {
    const mh = ventilated({ co2: 'legacy' }); mh.injectComplication('MalignantHyperthermia', { onset: 'instant' });
    expect(arrested(mh)).toBeGreaterThan(1700);
    expect(mh.snapshot()).toMatchObject({ hr: 0, sbp: 0, spo2: 0, pulseSignal: false, arrest: true }); expect(mh.snapshot().etco2).toBeLessThan(12);
    const an = ventilated(); an.injectComplication('Anaphylaxis'); expect(arrested(an)).toBeGreaterThan(60);
    expect(an.snapshot()).toMatchObject({ hr: 0, sbp: 0, spo2: 0, pulseSignal: false, arrest: true });
    an.giveBolus('Epinephrine', 0.1, 'Epinephrine'); steps(an, 120);
    expect(an.snapshot().hr).toBe(0);                                   // no path back: resuscitation is not modeled
  });
  it('a new patient starts without the arrest', () => {
    const r = ventilated(); r.injectComplication('MalignantHyperthermia', { profile: { failAfterSec: 60 } }); steps(r, 400);
    expect(r.snapshot().arrest).toBe(true); r.reset(); r.pause(); steps(r, 5);
    expect(r.snapshot()).toMatchObject({ arrest: false, pulseSignal: true }); expect(r.snapshot().hr).toBeGreaterThan(50);
  });
});

describe('the timed, dose-dependent MH profile', () => {
  const run = (mgPerKg, { agentOff = true, at = 420, total = 1500 } = {}) => { const r = ventilated(); r.injectComplication('MalignantHyperthermia', { profile: true }); steps(r, at);
    if (agentOff) r.setVolatile({ agent: 'Sevoflurane', dialPercent: 0 }); if (mgPerKg) r.giveBolus('Dantrolene', mgPerKg * W, 'Dantrolene'); steps(r, total - at); return r.crisisState().mh; };
  it('2.5 mg/kg with the agent off reverses the crisis', () => { expect(run(2.5)).toMatchObject({ active: false }); });
  it('1 mg/kg once slows it and does not reverse it', () => { const m = run(1); expect(m.active).toBe(true); expect(m.severity).toBeGreaterThan(0.9); });
  it('no dantrolene: stopping the agent alone does not reverse it', () => { expect(run(0).severity).toBe(1); });
  it('2.5 mg/kg with the agent left on works at half strength: still active when the same dose with the agent off has long since controlled it, and controlled later', () => { const m = run(2.5, { agentOff: false }); expect(m.active).toBe(true); expect(m.severity).toBeGreaterThan(0.1); expect(m.severity).toBeLessThan(0.9); expect(run(2.5, { agentOff: false, total: 2400 }).active).toBe(false); });
  it('two doses of 1 mg/kg five minutes apart reverse it', () => { const r = ventilated(); r.injectComplication('MalignantHyperthermia', { profile: true }); steps(r, 420); r.setVolatile({ agent: 'Sevoflurane', dialPercent: 0 });
    r.giveBolus('Dantrolene', W, 'Dantrolene'); steps(r, 300); r.giveBolus('Dantrolene', W, 'Dantrolene'); steps(r, 900); expect(r.crisisState().mh.active).toBe(false); });
  it('refuses a profile for another crisis and a profile with impossible numbers', () => {
    const r = ventilated({ settle: 10 });
    expect(() => r.injectComplication('Bronchospasm', { profile: true })).toThrow(/profile/);
    expect(() => r.injectComplication('MalignantHyperthermia', { profile: { riseRatePerSec: -1 } })).toThrow(/nonnegative/);
    expect(() => r.injectComplication('MalignantHyperthermia', { profile: { dantroleneFull: 0.1 } })).toThrow(/exceed/);
  });
  it('temperature rises with the heat load, with no half-degree jump when the crisis starts', () => {
    const r = ventilated(); const t0 = r.snapshot().temp; r.injectComplication('MalignantHyperthermia', { profile: true });
    steps(r, 150); expect(r.snapshot().temp - t0).toBeLessThan(0.2);
    steps(r, 450); expect(r.snapshot().temp - t0).toBeGreaterThan(1); expect(r.snapshot().temp - t0).toBeLessThan(2.5);
  });
});

describe('found while preparing the sensitivity grid, and fixed', () => {
  it('turning the vaporizer off during a timed MH crisis does not make the patient hotter than leaving it on', () => {
    const on = ventilated(), off = ventilated(); for (const r of [on, off]) r.injectComplication('MalignantHyperthermia', { profile: true });
    steps(on, 400); steps(off, 400); off.setVolatile({ agent: 'Sevoflurane', dialPercent: 0 });
    for (let i = 0; i < 6; i++) { steps(on, 100); steps(off, 100); expect(off.snapshot().heat).toBeCloseTo(on.snapshot().heat, 3); expect(off.snapshot().temp - on.snapshot().temp).toBeLessThan(0.05); }
  });
});

describe('what the room can now read', () => {
  it('the snapshot carries PaCO2, the arrest flags and the crisis state', () => {
    const r = ventilated({ settle: 60 }); const s = r.snapshot();
    expect(s.paco2 - s.etco2).toBeCloseTo(3, 3); expect(s.pao2).toBeGreaterThan(60); expect(s.arrest).toBe(false); expect(s.pulseSignal).toBe(true);
    expect(r.crisisState()).toMatchObject({ mh: { active: false, recovering: false, profile: 'original' }, cooling: false, arrested: false });
  });
  it('stopping the suspected allergen is reachable and slows anaphylaxis', () => {
    const a = ventilated(), b = ventilated(); a.injectComplication('Anaphylaxis'); b.injectComplication('Anaphylaxis');
    expect(b.stopSuspectedAllergen('cefazolin')).toMatchObject({ ok: true, already: false }); steps(a, 60); steps(b, 60);
    expect(b.crisisState().anaphylaxis.severity).toBeLessThan(a.crisisState().anaphylaxis.severity);
    expect(b.log.some((e) => e.kind === 'Allergen')).toBe(true);
  });
});
