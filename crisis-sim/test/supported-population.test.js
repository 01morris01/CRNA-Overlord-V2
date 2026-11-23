import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUPPORTED_POPULATION, assessPopulation, applyPopulationRule, applyPopulationRuleToIndex } from '../sim/supportedPopulation.js';
import { createCase, loadSchedule } from '../../world/js/cases.js';
import { startGate } from '../../ui/mockOrDay.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
const index = read('data/mock-or-day/index.json');
// the 3D room loads its files with fetch; in Node they come from disk
const fetchImpl = async (url) => { try { const u = String(url); const text = readFileSync(u.startsWith('file:') ? fileURLToPath(u) : resolve(root, u.replace(/^(\.\.\/)+/, '').replace(/^\//, '')), 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(text) }; } catch { return { ok: false, status: 404, json: async () => null }; } };
const adult = (weightKg, ageYears = 34) => ({ weightKg, ageYears });

describe('who a learner may run on the engine', () => {
  it('states its own status: a limit, not a validation', () => {
    expect(SUPPORTED_POPULATION.basis).toMatch(/not validated/);
    expect(SUPPORTED_POPULATION).toMatchObject({ minWeightKg: 20, minAgeYears: 18 });
  });

  it('draws the weight line at 20 kg, inclusive: just below, at, and just above', () => {
    expect(assessPopulation(adult(19.9))).toMatchObject({ assignable: false, code: 'below-weight-limit', weightInRange: false });
    expect(assessPopulation(adult(19.99))).toMatchObject({ assignable: false, code: 'below-weight-limit' });
    expect(assessPopulation(adult(20))).toMatchObject({ assignable: true, code: 'ok', weightInRange: true });
    expect(assessPopulation(adult(20.1))).toMatchObject({ assignable: true, code: 'ok' });
    expect(assessPopulation(adult(19.9)).note).toBe("weight 19.9 kg is below the engine's 20 kg lower limit");
  });

  it('draws the age line at the 18th birthday, inclusive: just below, at, and just above', () => {
    expect(assessPopulation({ weightKg: 60, ageYears: 17.99 })).toMatchObject({ assignable: false, code: 'pediatric-unreviewed', adult: false, weightInRange: true });
    expect(assessPopulation({ weightKg: 60, ageYears: 18 })).toMatchObject({ assignable: true, code: 'ok', adult: true });
    expect(assessPopulation({ weightKg: 60, ageYears: 18.01 })).toMatchObject({ assignable: true, code: 'ok' });
  });

  it('keeps a child above 20 kg out, and says why in words a learner can read', () => {
    const a = assessPopulation({ weightKg: 22.4, ageYears: 7 });
    expect(a).toMatchObject({ assignable: false, code: 'pediatric-unreviewed', weightInRange: true });
    expect(a.note).toMatch(/age 7 y is under 18/); expect(a.note).toMatch(/has not been reviewed for children/);
    expect(a.note).not.toMatch(/validated/);
  });

  it('gives both reasons to a small child, weight first', () => {
    const a = assessPopulation({ weightKg: 17, ageYears: 4 });
    expect(a.code).toBe('below-weight-limit'); expect(a.note).toMatch(/weight 17\.0 kg.*; age 4 y is under 18/);
    expect(assessPopulation({ weightKg: 3.9, ageYears: 0.1 }).note).toMatch(/age under 1 year/);
  });

  it('refuses a record with no weight or no age rather than guessing', () => {
    for (const bad of [{}, { weightKg: 70 }, { ageYears: 40 }, { weightKg: NaN, ageYears: 40 }, { weightKg: '70', ageYears: 40 }, undefined]) {
      expect(assessPopulation(bad)).toMatchObject({ assignable: false, code: 'missing-data' });
    }
  });

  it('never turns an unsupported row into a supported one, and overrides a stale flag', () => {
    const outside = { id: 'x', engineSupported: false, engineNote: 'held for another reason', physiology: adult(80) };
    expect(applyPopulationRule(outside)).toMatchObject({ engineSupported: false, engineNote: 'held for another reason' });
    const stale = { id: 'y', engineSupported: true, engineNote: null, physiology: { weightKg: 26, ageYears: 9 } };
    const fixed = applyPopulationRule(stale);
    expect(fixed.engineSupported).toBe(false); expect(fixed.population).toBe('pediatric-unreviewed'); expect(fixed.engineNote).toMatch(/under 18/);
    expect(stale.engineSupported).toBe(true);      // the input is not mutated
    expect(applyPopulationRule({ id: 'z', engineSupported: true, physiology: adult(70) })).toMatchObject({ engineSupported: true, population: 'ok' });
  });

  it('agrees with the schedule file for every one of the 56 patients', () => {
    expect(index.patients).toHaveLength(56);
    const ruled = applyPopulationRuleToIndex(index).patients;
    for (const [i, entry] of index.patients.entries()) {
      const a = assessPopulation(entry.physiology);
      if (entry.engineSupported) expect(a.assignable, `${entry.id} is flagged runnable but is outside the rule: ${a.note}`).toBe(true);
      if (!a.assignable) { expect(entry.engineSupported, entry.id).toBe(false); expect(entry.engineNote, entry.id).toBeTruthy(); }
      expect(ruled[i].engineSupported, entry.id).toBe(entry.engineSupported);
      expect(entry.engineNote || '', entry.id).not.toMatch(/validated/i);
    }
    const held = index.patients.filter((p) => !assessPopulation(p.physiology).assignable).map((p) => p.id).sort();
    expect(held).toEqual(['p01', 'p13', 'p26', 'p37', 'p45', 'p50']);
  });

  it('applies the rule when the 3D room loads its schedule', async () => {
    const sched = await loadSchedule(fetchImpl);
    expect(sched.filter((p) => p.engineSupported)).toHaveLength(50);
    for (const p of sched) if (p.physiology.ageYears < 18 || p.physiology.weightKg < 20) expect(p.engineSupported, p.id).toBe(false);
  });

  it('will not start a case for a child even when the flag says yes (a stale or edited file)', async () => {
    for (const id of ['p26', 'p45', 'p50', 'p01', 'p13']) {
      const forced = { ...index.patients.find((p) => p.id === id), engineSupported: true, engineNote: null };
      await expect(createCase(forced, { fetchImpl }), id).rejects.toThrow(/under 18|lower limit/);
    }
  });

  it('will not start a case at 19.9 kg, and does at 20.0 and 20.1 kg, for an otherwise identical adult', async () => {
    const base = index.patients.find((p) => p.engineSupported && !p.cnRubric && /^\W*general/i.test(p.anesthesia));
    const at = (weightKg) => ({ ...base, physiology: { ...base.physiology, weightKg } });
    await expect(createCase(at(19.9), { fetchImpl })).rejects.toThrow(/weight 19\.9 kg is below the engine's 20 kg lower limit/);
    for (const w of [20, 20.1]) { const c = await createCase(at(w), { fetchImpl }); expect(c, String(w)).toBeTruthy(); }
  });

  it('keeps the classic workstation shut for the same patients', () => {
    const ruled = applyPopulationRuleToIndex(index).patients;
    for (const id of ['p01', 'p13', 'p26', 'p37', 'p45', 'p50']) {
      const e = ruled.find((p) => p.id === id);
      const gate = startGate({ active: true, engineSupported: e.engineSupported, engineNote: e.engineNote, planSubmitted: true, label: e.label });
      expect(gate.allowed, id).toBe(false); expect(gate.reason, id).toMatch(/chart and care plan only/);
    }
  });
});
