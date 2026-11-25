// The pilot content set's own checklists and scenarios (data/pilot-original), run through the engine's rule evaluation.
// These are new fixtures: nothing here reads the program's rubrics or the scenarios written for them.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { normalizeRubric, summarizeRubric, PILOT_RUBRIC_IDS } from '../sim/scenario/rubricLoader.js';
import { RUBRIC_RULES } from '../sim/scenario/rubricRules.js';
import { SimRunner } from '../ui/simRunner.js';

const DIR = new URL('../../data/pilot-original/', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, DIR), 'utf8'));
const PAIRS = { 'pilot-standard-iv-induction': 'pilot_standard_induction_001', 'pilot-rapid-sequence-induction': 'pilot_rapid_sequence_001', 'pilot-emergence-extubation': 'pilot_emergence_001' };
const SOURCES = json('sources.json'), FACTS = new Set(SOURCES.sources.flatMap((s) => s.facts.map((f) => f.id)));
const load = (id) => { const runner = new SimRunner(), r = runner.loadRubricScenario({ scenario: json(`scenarios/${PAIRS[id]}.json`), rubric: json(`checklists/${id}.json`) }); if (r && r.ok === false) throw new Error(r.reason); runner.v.co2Kinetics = 'stores'; return runner; };
const step = (runner, s) => { runner.pause(); runner.stepFor(s); };
const item = (runner, id) => runner.getRubricStatus().items.find((q) => q.id === id);
const closeObserved = (runner, points = 2) => { for (const q of runner.getRubricStatus().items) if (q.scoringSource === 'INSTRUCTOR_OBSERVED') runner.setInstructorScore({ itemId: q.id, points, note: 'test' }); };

describe('pilot checklists: data', () => {
  it('there are exactly three, and the loader names them', () => { expect([...PILOT_RUBRIC_IDS].sort()).toEqual(Object.keys(PAIRS).sort()); });
  for (const id of Object.keys(PAIRS)) {
    it(`${id} passes the engine's rubric loader unchanged`, () => { const r = normalizeRubric(json(`checklists/${id}.json`)); expect(summarizeRubric(r).maxPoints).toBe(r.computedMaxPoints); expect(r.title).toMatch(/AI-drafted, awaiting faculty review/); });
    it(`${id} names its own source file, and the digest is that file's`, () => { const r = json(`checklists/${id}.json`); expect(r.sourceFile).toBe(`${id}.sources.json`); expect(r.sourceSha256).toBe(createHash('sha256').update(readFileSync(new URL(`checklists/${r.sourceFile}`, DIR))).digest('hex')); });
    it(`${id}: every criterion has an objective, a basis and at least one fact from a source that was opened`, () => { const r = json(`checklists/${id}.json`), c = json(`checklists/${id}.sources.json`);
      expect(c.reviewStatus).toBe('draft-unreviewed'); expect(c.items.map((q) => q.id)).toEqual(r.items.map((q) => q.id));
      for (const q of c.items) { expect(q.objective.length).toBeGreaterThan(10); expect(['sourced', 'engineering assumption', 'needs faculty judgement']).toContain(q.basis); expect(q.references.length).toBeGreaterThan(0); for (const ref of q.references) expect(FACTS.has(ref.fact), `${q.id} ${ref.fact}`).toBe(true); } });
    it(`${id}: every engine-scored criterion uses a rule the engine has; every other one is mapped to room actions`, () => { const r = json(`checklists/${id}.json`), map = json('checklists/room-map.json').map[id];
      for (const q of r.items) { if (q.scoringSource === 'ENGINE_OBSERVABLE') expect(typeof RUBRIC_RULES[q.engineEvidence.ruleId]).toBe('function'); expect(Array.isArray(map[q.id]) && map[q.id].length > 0, q.id).toBe(true); } });
    it(`${id}: no criterion text is shared with another pilot checklist item unless it is the same step`, () => { const r = json(`checklists/${id}.json`); expect(new Set(r.items.map((q) => q.text)).size).toBe(r.items.length); });
  }
  it('a pilot checklist that claims a PDF source, or evidence its rule does not read, is refused', () => {
    const a = json('checklists/pilot-emergence-extubation.json'); a.sourceFile = 'something.pdf'; expect(() => normalizeRubric(a)).toThrow(/sources\.json/);
    const b = json('checklists/pilot-emergence-extubation.json'); b.items.find((q) => q.id === 'emg-3').engineEvidence.snapshotKeys = ['spo2']; expect(() => normalizeRubric(b)).toThrow(/approved evidence contract/);
    const c = json('checklists/pilot-emergence-extubation.json'); c.items.find((q) => q.id === 'emg-7').scoringSource = 'ENGINE_OBSERVABLE'; c.items.find((q) => q.id === 'emg-7').engineEvidence = b.items.find((q) => q.id === 'emg-2').engineEvidence; expect(() => normalizeRubric(c)).toThrow();
  });
});

describe('pilot standard induction: engine rules', () => {
  const run = ({ preoxSec = 185, confirm = true, attempts = 1 } = {}) => { const runner = load('pilot-standard-iv-induction'); runner.start();
    if (preoxSec) { runner.preoxygenate(); step(runner, preoxSec); }
    runner.giveBolus('Propofol', 140, 'test'); step(runner, 40); runner.giveBolus('Rocuronium', 42, 'test'); step(runner, 120);
    runner.intubate(); step(runner, 35); runner.setVentMode(1); runner.setMachine({ setTidalVolume: 450, setRespiratoryRate: 12 }); step(runner, 30);
    if (confirm) runner.confirmEtco2(); runner.setVolatile({ agent: 'Sevoflurane', dialPercent: 2 }); step(runner, 20); return runner; };
  it('three minutes of 100% oxygen before induction is performed; one minute is partial; none is not performed', () => {
    expect(item(run(), 'ind-7').points).toBe(2); expect(item(run({ preoxSec: 60 }), 'ind-7').points).toBe(1); expect(item(run({ preoxSec: 0 }), 'ind-7').points).toBe(0); });
  it('capnography confirmation needs the learner to confirm it', () => { expect(item(run(), 'ind-15').points).toBe(2); const r = run({ confirm: false }); closeObserved(r); r.finalizeRubric(); expect(item(r, 'ind-15').points).toBeLessThan(2); });
  it('agent on, controlled mode and fewer than three attempts are scored after a first-pass intubation', () => { const r = run(); for (const id of ['ind-14', 'ind-17', 'ind-18']) expect(item(r, id).points, id).toBe(2); });
  it('with every observed item entered, a complete run finalizes as PASS; a missed critical item fails it', () => {
    const a = run(); closeObserved(a); a.finalizeRubric(); expect(a.getRubricStatus().outcome).toBe('PASS'); expect(a.getRubricStatus().maxPoints).toBe(40);
    const b = run({ preoxSec: 0 }); closeObserved(b); b.finalizeRubric(); expect(b.getRubricStatus().outcome).not.toBe('PASS'); });
});

describe('pilot rapid sequence: engine rules', () => {
  const run = ({ order = ['Propofol', 'Rocuronium'] } = {}) => { const runner = load('pilot-rapid-sequence-induction'); runner.start(); runner.preoxygenate(); step(runner, 185);
    for (const d of order) runner.giveBolus(d, d === 'Propofol' ? 170 : d === 'Vecuronium' ? 8 : 100, 'test'); step(runner, 90); runner.intubate(); step(runner, 35); runner.setVentMode(1); step(runner, 30); runner.confirmEtco2(); runner.setVolatile({ agent: 'Sevoflurane', dialPercent: 2 }); step(runner, 20); return runner; };
  it('induction agent then rocuronium: selection and order are performed', () => { const r = run(); expect(item(r, 'rsq-10').points).toBe(2); expect(item(r, 'rsq-11').points).toBe(2); });
  it('relaxant first is not full credit for the order', () => { expect(item(run({ order: ['Rocuronium', 'Propofol'] }), 'rsq-11').points).toBeLessThan(2); });
  it('a relaxant that is not rapid in onset is not full credit for the selection', () => { const r = run({ order: ['Propofol', 'Vecuronium'] }); closeObserved(r); r.finalizeRubric(); expect(item(r, 'rsq-10').points).toBe(1); });
});

describe('pilot emergence: engine rules', () => {
  it('starts intubated, ventilated, with a residual block below 0.9', () => { const s = load('pilot-emergence-extubation').snapshot(); expect(s.airwayDevice).toBe('intubated'); expect(s.tofRatio).toBeLessThan(0.9); });
  it('extubating without measuring or antagonizing scores nothing on the two critical engine items', () => { const r = load('pilot-emergence-extubation'); r.start(); step(r, 5); r.extubate(); closeObserved(r); r.finalizeRubric();
    expect(item(r, 'emg-3').points).toBe(0); expect(item(r, 'emg-6').points).toBe(0); expect(r.getRubricStatus().outcome).not.toBe('PASS'); });
  it('agent off, train of four checked, antagonized, re-checked at 0.9 or more, breathing assessed, then extubated: all three engine items performed', () => { const r = load('pilot-emergence-extubation'); r.start();
    r.setVolatile({ agent: 'Sevoflurane', dialPercent: 0 }); r.setMachine({ o2FlowLPerMin: 10, airFlowLPerMin: 0 }); r.checkTrainOfFour(); r.giveBolus('Sugammadex', 140, 'test'); step(r, 420); expect(r.checkTrainOfFour().ratio).toBeGreaterThanOrEqual(0.9);
    r.setVentMode(0); let ok = false; for (let i = 0; i < 20 && !ok; i++) { step(r, 60); const s = r.snapshot(); ok = s.spontaneousRR >= 8 && s.spontaneousMV >= 4 && s.spontaneousTV / 70 >= 5; }
    expect(ok).toBe(true); r.assessSpontaneousVentilation(); r.extubate(); for (const id of ['emg-2', 'emg-3', 'emg-6']) expect(item(r, id).points, id).toBe(2); });
});
