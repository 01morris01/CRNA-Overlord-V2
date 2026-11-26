/* Ephedrine tachyphylaxis (sim/drugSystem.js). Sourced: repeated doses can produce tachyphylaxis (Akovaz label, section 5.2).
   The size of the loss is an engineering assumption; these tests hold its direction and its limits, not clinical values. */
import { describe, it, expect } from 'vitest';
import { SimRunner } from '../ui/simRunner.js';
import { DrugSystem } from '../sim/drugSystem.js';

const man = { sex: 'Male', weightKg: 70, heightCm: 170, ageYears: 45 };
function runner() { const r = new SimRunner(); r.applyConfig(man); r.stepFor(60); return r; }
const map = (r) => r.snapshot().map;

describe('ephedrine: repeated doses lose effect', () => {
  it('the first 20 mg act as before the change (the response factor is 1)', () => {
    const d = new DrugSystem(); expect(d._ephedRecentMg).toBe(0); expect(DrugSystem.EPHEDRINE_FULL_MG).toBe(20); expect(DrugSystem.EPHEDRINE_TACHY_MG).toBe(15);
    const a = runner(); const m0 = map(a); a.giveBolus('Ephedrine', 10); a.stepFor(180); expect(map(a)).toBeGreaterThan(m0 + 2);
  });
  it('a 10 mg dose 30 minutes after three others raises the pressure less than the same dose with none before', () => {
    const a = runner(), b = runner(); for (let i = 0; i < 3; i += 1) { a.giveBolus('Ephedrine', 10); a.stepFor(60); b.stepFor(60); }
    a.stepFor(30 * 60); b.stepFor(30 * 60); const a0 = map(a), b0 = map(b);
    a.giveBolus('Ephedrine', 10); b.giveBolus('Ephedrine', 10); a.stepFor(240); b.stepFor(240);
    expect(map(b) - b0).toBeGreaterThan(2); expect(map(a) - a0).toBeLessThan((map(b) - b0) * 0.8);
  });
  it('eight 10 mg doses a minute apart cannot drive a normal adult to a mean pressure of 130 (it did before: linear, no ceiling)', () => {
    const r = runner(); let peak = 0; for (let i = 0; i < 8; i += 1) { r.giveBolus('Ephedrine', 10); r.stepFor(60); peak = Math.max(peak, map(r)); }
    for (let i = 0; i < 10; i += 1) { r.stepFor(60); peak = Math.max(peak, map(r)); } expect(peak).toBeLessThan(130);
  });
  it('the response comes back as the recent doses wear off (60-minute half-life)', () => {
    const r = runner(); for (let i = 0; i < 4; i += 1) { r.giveBolus('Ephedrine', 10); r.stepFor(60); }
    expect(r.d._ephedRecentMg).toBeGreaterThan(35); r.stepFor(180 * 60); expect(r.d._ephedRecentMg).toBeLessThan(40 / 4);
    const m0 = map(r); r.giveBolus('Ephedrine', 10); r.stepFor(180); expect(map(r)).toBeGreaterThan(m0 + 2);
  });
  it('two runs of the same doses give the same numbers', () => {
    const go = () => { const r = runner(); for (let i = 0; i < 5; i += 1) { r.giveBolus('Ephedrine', 10); r.stepFor(90); } return JSON.stringify(r.snapshot()); };
    expect(go()).toBe(go());
  });
});
