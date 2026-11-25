/* The crisis drill framework (world/js/crisis.js) and its first case, malignant hyperthermia, run headless against the real
   engine by the same calls the room's buttons make (tools/crisis_scripts.mjs). What is checked:
     untreated deteriorates; correct treatment recovers; partial or wrong treatment does not;
     the debrief names what was done and when; cues appear on the stated timeline under the 'stores' CO2 rule;
     every action is labelled truthfully (simulated / reads / recorded) and the label matches what the engine does. */
import { describe, expect, it, beforeAll } from 'vitest';
import { nodeFetch, runScript, advance, SCRIPTS } from '../../tools/crisis_scripts.mjs';
import { loadDrill, loadDrillIndex, createDrill, validateDrill, buildStartingRunner, REVIEW_LABEL, DRILL_BASE_ACTIONS } from '../../world/js/crisis.js';
import { RECORDED_LABEL, ACTION_EFFECT } from '../../world/js/effects.js';

const ID = 'malignant-hyperthermia';
let def, ana; const cache = {};
const play = async (name, id = ID) => { const k = id + '/' + name; if (!cache[k]) { const C = await createDrill(id === ID ? def : ana, { fetchImpl: nodeFetch }); runScript(C, SCRIPTS[id][name]); cache[k] = { C, d: C.drillDebrief() }; } return cache[k]; };
beforeAll(async () => { def = await loadDrill(ID, nodeFetch); ana = await loadDrill('anaphylaxis', nodeFetch); });
const status = (d, id) => d.checklist.find((c) => c.id === id).status;

describe('the case file', () => {
  it('every drill in the index is complete: objective, adult patient, trigger, cues, labelled actions, sourced checklist, labelled assumptions', async () => {
    const index = await loadDrillIndex(nodeFetch); expect(index.drills.length).toBeGreaterThan(0);
    for (const row of index.drills) { if (row.status === 'playable') expect(validateDrill(await loadDrill(row.id, nodeFetch)), row.id).toEqual([]); else { expect(row.file).toBeUndefined(); expect(row.status).toBe('not built'); expect(row.blurb).toMatch(/^Not built yet\./); } }
  });
  it('is marked as awaiting faculty review, and every criterion quotes an opened source with its address and date', () => {
    expect(def.review).toBe(REVIEW_LABEL); expect(def.review).toBe('AI-drafted, awaiting faculty review');
    for (const c of def.checklist) for (const [key, quote] of c.sources) { expect(def.sources[key].url).toMatch(/^https:\/\//); expect(def.sources[key].accessed).toMatch(/^\d{4}-\d\d-\d\d$/); expect(quote.length).toBeGreaterThan(20); }
  });
  it('is refused when a source, a label or the review mark is missing', () => {
    const broke = (fn) => { const d = JSON.parse(JSON.stringify(def)); fn(d); return validateDrill(d).length; };
    expect(broke((d) => { d.review = 'Reviewed'; })).toBeGreaterThan(0);
    expect(broke((d) => { d.checklist[0].sources = []; })).toBeGreaterThan(0);
    expect(broke((d) => { d.checklist[2].sources[0][1] = ''; })).toBeGreaterThan(0);
    expect(broke((d) => { delete d.actions[0].effect; })).toBeGreaterThan(0);
    expect(broke((d) => { d.actions.find((a) => a.id === 'help').does = { cooling: true }; })).toBeGreaterThan(0);
    expect(broke((d) => { d.assumptions[0].label = 'fine'; })).toBeGreaterThan(0);
    expect(broke((d) => { d.patient.age = 15; })).toBeGreaterThan(0);
    expect(broke((d) => { d.patient.weightKg = 18; })).toBeGreaterThan(0);
  });
  it('the patient is an original adult inside the supported population, not a scheduled mock patient', async () => {
    expect(def.patient.age).toBeGreaterThanOrEqual(18); expect(def.patient.weightKg).toBeGreaterThanOrEqual(20);
    const sched = JSON.parse(JSON.stringify(await (await nodeFetch(new URL('../../data/mock-or-day/index.json', import.meta.url))).json()));
    expect(JSON.stringify(sched)).not.toContain(def.patient.name);
  });
});

describe('the starting state', () => {
  it('is an intubated, ventilated adult on sevoflurane, 25 minutes in, and is the same every time', () => {
    const a = buildStartingRunner(def).snapshot(), b = buildStartingRunner(def).snapshot();
    expect(a.airwayDevice).toBe('intubated'); expect(a.ventMode).toBe(1); expect(a.vaporizer).toBe(2); expect(a.t).toBeGreaterThan(1400);
    expect(a.mac).toBeGreaterThan(0.6); expect(a.status).toBeGreaterThanOrEqual(2);
    for (const k of ['etco2', 'hr', 'sbp', 'temp', 'spo2', 'mv', 't']) expect(a[k]).toBe(b[k]);
  });
  it('is stable before the crisis: end-tidal CO2 moves less than 1 mmHg in the 85 seconds the learner watches', async () => {
    const C = await createDrill(def, { fetchImpl: nodeFetch }), first = C.runner.snapshot();
    advance(C, 85); const s = C.runner.snapshot();
    expect(C.drill.onsetAt).toBeNull(); expect(Math.abs(s.etco2 - first.etco2)).toBeLessThan(1);
    expect(first.etco2).toBeGreaterThan(34); expect(first.etco2).toBeLessThan(41); expect(Math.abs(s.hr - first.hr)).toBeLessThan(3);
    expect(C.tick(0.05).mon).toMatchObject({ spo2: true, nibp: true, ecg: true, gas: true });
  });
});

describe('untreated, the patient deteriorates on the stated timeline (CO2 rule: stores)', () => {
  it('cues appear in order: heart rate and end-tidal CO2 within 3 minutes, CO2 55 by 4 to 6 minutes, 39 C by 10 to 15 minutes', async () => {
    const { d, C } = await play('untreated'), at = Object.fromEntries(d.cues.map((c) => [c.id, c.sinceOnset]));
    expect(C.co2).toBe('stores'); expect(d.co2).toBe('stores');
    expect(at['hr-10']).toBeGreaterThan(45); expect(at['hr-10']).toBeLessThan(180);
    expect(at['etco2-5']).toBeGreaterThan(90); expect(at['etco2-5']).toBeLessThan(180);
    expect(at['etco2-55']).toBeGreaterThan(240); expect(at['etco2-55']).toBeLessThan(360);
    expect(at['temp-05']).toBeGreaterThan(240); expect(at['temp-39']).toBeGreaterThan(600); expect(at['temp-39']).toBeLessThan(900);
    expect(at['etco2-5']).toBeLessThan(at['temp-05']);                  // CO2 before temperature
  });
  it('ends in arrest about half an hour after onset, with the monitor showing an arrest', async () => {
    const { d, C } = await play('untreated');
    expect(d.outcome).toBe('arrest'); expect(d.recovered).toBe(false); expect(d.clinicalOutcome.result).toBe('arrest');
    expect((d.times.arrestAt - d.times.onsetAt) / 60).toBeGreaterThan(28); expect((d.times.arrestAt - d.times.onsetAt) / 60).toBeLessThan(36);
    expect(d.peak.etco2).toBeGreaterThan(100); expect(d.peak.temp).toBeGreaterThan(41);
    C.runner.stepFor(60); const m = C.tick(0.05);
    expect(m.s.hr).toBe(0); expect(Number.isNaN(m.shown.spo2)).toBe(true); expect(m.s.etco2).toBeLessThan(15);
    expect(C.lastSay).toMatch(/arrested/); expect(C.lastSay).toMatch(/resuscitation is not modeled/);
    expect(C.act('agentoff')).toMatchObject({ ok: false });
  });
  it('nothing is credited: no learner action is on the timeline', async () => {
    const { d } = await play('untreated');
    expect(d.timeline.filter((q) => q.label !== 'from the simulation')).toEqual([]);
    expect(d.checklist.filter((c) => c.status === 'met').map((c) => c.id)).toEqual([]); expect(status(d, 'mh-12')).toBe('not assessed'); expect(d.adherence.criticalMet).toBe(0);
  });
});

describe('correct treatment recovers', () => {
  it('the crisis is controlled, and CO2 production, end-tidal CO2 and heart rate return toward baseline', async () => {
    const { d } = await play('treated');
    expect(d.outcome).toBe('handover'); expect(d.recovered).toBe(true); expect(d.outcomeText).toMatch(/controlled/);
    expect(d.atEnd.vco2).toBe(d.atEnd.restingVco2); expect(Math.abs(d.atEnd.etco2 - d.baseline.etco2)).toBeLessThan(6); expect(d.atEnd.hr - d.baseline.hr).toBeLessThan(12);
    expect(d.peak.etco2).toBeLessThan(65); expect(d.peak.temp).toBeLessThan(39); expect(d.atEnd.temp).toBeLessThan(d.peak.temp);
    expect(d.clinicalOutcome.result).toBe('controlled'); expect(d.adherence).toMatchObject({ criticalMet: 4, criticalTotal: 4, itemsMet: 12, itemsCounted: 12, afterConvention: [] }); expect(d.adherence.regimen).toMatchObject({ id: 'mhaus', taught: true, below: false });
    expect(d.checklist.every((c) => ['met', 'not required', 'reported'].includes(c.status))).toBe(true); expect(status(d, 'mh-8')).toBe('not required'); expect(d.pass).toBeUndefined(); expect(d.checklist.find((c) => c.id === 'mh-7')).toMatchObject({ status: 'reported', wouldBe: 'met', reportOnly: true });
  });
  it('treated late: recovers; the steps are met and are reported as later than the drill\'s convention; cooling is needed, started above 39 C and stopped below 38 C', async () => {
    const { d } = await play('treated-late');
    expect(d.recovered).toBe(true); expect(status(d, 'mh-3')).toBe('met'); expect(status(d, 'mh-6')).toBe('met'); expect(status(d, 'mh-8')).toBe('met'); expect(d.adherence.afterConvention).toEqual(['mh-3', 'mh-6']); expect(d.checklist.find((c) => c.id === 'mh-6').timing).toMatchObject({ within: false, conventionSec: 600 }); expect(d.targets.kind).toBe('drill convention');
    expect(d.peak.temp).toBeGreaterThan(39.5); expect(d.atEnd.temp).toBeLessThan(38.1);
    expect(d.checklist.find((c) => c.id === 'mh-8').detail).toMatch(/started at .* at 39\.\d C and stopped at 3[78]\.\d C/);
  });
  it('the FDA label regimen (1 mg/kg, repeated) recovers AND meets the first-dose item, named as the label regimen and as not the taught protocol', async () => {
    const { d } = await play('repeat-doses');
    expect(d.recovered).toBe(true); expect(d.dose.doses).toHaveLength(3); expect(d.dose.totalMgPerKg).toBe(3); expect(status(d, 'mh-6')).toBe('met'); expect(status(d, 'mh-7')).toBe('reported');
    const c = d.checklist.find((q) => q.id === 'mh-6'); expect(c.regimen).toBe('label'); expect(c.detail).toMatch(/matches the FDA dantrolene labels/); expect(c.detail).toMatch(/The protocol this drill teaches \(MHAUS\) says 2\.5 mg\/kg/);
    expect(d.adherence.regimen).toMatchObject({ id: 'label', taught: false, below: false }); expect(d.adherence.criticalMet).toBe(d.adherence.criticalTotal);
  });
});

describe('partial or wrong treatment does not recover', () => {
  it.each([['no-dantrolene', 'arrest'], ['underdose', 'arrest'], ['ventilation-only', 'arrest']])('%s ends in %s', async (name, outcome) => {
    const { d } = await play(name); expect(d.outcome).toBe(outcome); expect(d.recovered).toBe(false); expect(d.clinicalOutcome.result).toBe('arrest'); expect(d.adherence.criticalMet).toBeLessThan(d.adherence.criticalTotal); expect(d.times.resolvedAt).toBeNull();
  });
  it('hyperventilation without dantrolene lowers the number and not the cause', async () => {
    const { d } = await play('ventilation-only'), u = (await play('untreated')).d;
    expect(d.peak.etco2).toBeLessThan(u.peak.etco2 - 40); expect(d.peak.temp).toBeGreaterThan(41); expect(status(d, 'mh-5')).toBe('met'); expect(status(d, 'mh-6')).toBe('not met');
  });
  it('full-dose dantrolene with the vaporizer left on: still active 16 minutes later, and the checklist says why', async () => {
    const { d, C } = await play('agent-left-on');
    expect(d.recovered).toBe(false); expect(C.runner.crisisState().mh.active).toBe(true); expect(status(d, 'mh-3')).toBe('not met'); expect(status(d, 'mh-6')).toBe('met'); expect(d.clinicalOutcome.result).toBe('still active');
  });
  it('1 mg/kg given once and not continued is named with its size and as not continued; under 1 mg/kg is below every cited source', async () => {
    const { d } = await play('underdose'), c = d.checklist.find((q) => q.id === 'mh-6'); expect(c.status).toBe('not met'); expect(c.detail).toMatch(/76 mg \(1\.00 mg\/kg\).*starting dose of the FDA dantrolene labels, but it was not continued/); expect(c.below).toBe(false);
    const C = await createDrill(def, { fetchImpl: nodeFetch }); advance(C, 400); const sy = C.draw('Dantrolene', 0.5, 'mg/kg'); C.give(sy.syringe.id); advance(C, 5); const b = C.drillDebrief(); expect(b.checklist.find((q) => q.id === 'mh-6')).toMatchObject({ status: 'not met', below: true }); expect(b.checklist.find((q) => q.id === 'mh-6').detail).toMatch(/below every cited source/); expect(b.adherence.regimen.below).toBe(true);
  });
});

describe('the debrief is built from what the learner did and when', () => {
  it('gives time to recognition, to stopping the agent and to dantrolene, and the dose by weight', async () => {
    const { d } = await play('treated');
    expect(d.times.recognitionFromFirstCueSec).toBe(132); expect(d.times.agentOffFromFirstCueSec).toBe(142); expect(d.times.firstDoseFromFirstCueSec).toBe(252);
    expect(d.times.recognitionFromOnsetSec).toBe(269); expect(d.dose).toMatchObject({ drug: 'Dantrolene', firstMg: 190, firstMgPerKg: 2.5, totalMgPerKg: 2.5 });
    expect(d.mmss).toMatchObject({ recognition: '2:12', agentOff: '2:22', firstDose: '4:12' });
  });
  it('names every action with its clock time and whether it was simulated', async () => {
    const { d } = await play('treated'), row = (re) => d.timeline.find((q) => re.test(q.what));
    for (const [re, label] of [[/may be malignant hyperthermia/, RECORDED_LABEL], [/Call for help/, RECORDED_LABEL], [/Turn the vaporizer off/, 'simulated'], [/100% oxygen/, 'simulated'], [/Machine: .*rate 26/, 'simulated'], [/Drug: Dantrolene.*190 mg, 2\.50 mg\/kg/, 'simulated'], [/blood gas/, 'reads the simulation'], [/charcoal/, RECORDED_LABEL], [/crisis begins/, 'from the simulation'], [/reports it resolved/, 'from the simulation']]) {
      expect(row(re), String(re)).toBeTruthy(); expect(row(re).label).toBe(label); expect(row(re).at).toMatch(/^\d+:\d\d$/); }
    const times = d.timeline.map((q) => q.t); expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(d.recordedOnly.map((q) => q.what)).toEqual(expect.arrayContaining(['Call for help and the MH cart', 'Put activated charcoal filters on both limbs of the circuit']));
  });
  it('two runs with different timing give different debriefs: nothing is canned', async () => {
    const a = (await play('treated')).d, b = (await play('treated-late')).d;
    expect(b.times.firstDoseFromFirstCueSec).toBeGreaterThan(a.times.firstDoseFromFirstCueSec + 400); expect(b.peak.temp).toBeGreaterThan(a.peak.temp + 1);
    expect(a.checklist.find((c) => c.id === 'mh-6').detail).not.toBe(b.checklist.find((c) => c.id === 'mh-6').detail);
  });
  it('carries the review mark, the assumptions with their labels, what is not simulated, and a sourced passage for every criterion', async () => {
    const { d } = await play('treated');
    expect(d.review).toBe('AI-drafted, awaiting faculty review'); expect(d.assumptions.length).toBeGreaterThan(8); expect(d.notSimulated.join(' ')).toMatch(/rigidity/i);
    for (const c of d.checklist) { expect(c.sources.length).toBeGreaterThan(0); for (const s of c.sources) { expect(s.url).toMatch(/^https:/); expect(s.quote.length).toBeGreaterThan(20); } }
    expect(d.targets.label).toMatch(/not a clinical standard/); expect(d.scoring.status).toBe('awaiting faculty decision'); expect(d.scoring.options.length).toBe(4); expect(d.protocol.teaches).toBe('mhaus');
  });
  it('the blood gas reports only what the engine has', async () => {
    const C = await createDrill(def, { fetchImpl: nodeFetch }); advance(C, 400); const r = C.act('abg'), s = C.runner.snapshot();
    expect(r.say).toContain(`PaCO2 ${Math.round(s.paco2)} mmHg`); expect(r.say).toMatch(/potassium, lactate and creatine kinase are not simulated/);
  });
  it('what is kept for the save is small and holds times, dose and checklist results', async () => {
    const { C } = await play('treated'), r = C.drillResult();
    expect(JSON.stringify(r).length).toBeLessThan(2400);
    expect(r.pass).toBeUndefined(); expect(r).toMatchObject({ id: ID, outcome: 'handover', recovered: true, clinicalOutcome: 'controlled', scoring: 'awaiting faculty decision', adherence: { criticalMet: 4, criticalTotal: 4, regimen: 'mhaus' }, times: { recognition: 132, agentOff: 142, firstDose: 252 }, dose: { firstMgPerKg: 2.5 }, review: 'AI-drafted, awaiting faculty review' });
    expect(Object.keys(r.checklist)).toHaveLength(def.checklist.length);
  });
});

describe('what the room offers, and what each thing really does', () => {
  const NUM = ['hr', 'sbp', 'spo2', 'etco2', 'temp', 'ppeak', 'mv', 'fio2', 'vaporizer', 'etAgent', 'vco2', 'heat', 'svr', 'o2Flow', 'bis', 'vol', 'paco2'];
  const print = (C) => { const s = C.runner.snapshot(); return JSON.stringify([NUM.map((k) => s[k]), C.runner.crisisState()]); };
  const pair = async (before, doIt, run = 90) => { const A = await createDrill(def, { fetchImpl: nodeFetch }), B = await createDrill(def, { fetchImpl: nodeFetch }); for (const C of [A, B]) { advance(C, 400); before && before(C); } const r = doIt(B); advance(A, run); advance(B, run); return { same: print(A) === print(B), r }; };
  it('every action marked recorded or reads leaves the engine untouched, and says "recorded, not simulated" when it is recorded', async () => {
    for (const a of def.actions.filter((q) => q.effect !== 'simulated' && !q.ends)) { const { same, r } = await pair(null, (C) => C.act(a.id)); expect(r.ok, a.id).toBe(true); expect(same, a.id).toBe(true); expect(r.say.includes(RECORDED_LABEL), a.id).toBe(a.effect === 'recorded'); }
    for (const id of DRILL_BASE_ACTIONS) { const { same, r } = await pair(null, (C) => C.act(id)); expect(r.ok, id).toBe(true); expect(same, id).toBe(true); expect(ACTION_EFFECT[id]).toBe('reads'); }
  }, 60000);
  it('every action marked simulated changes the engine (or opens the tab whose controls do)', async () => {
    for (const a of def.actions.filter((q) => q.effect === 'simulated')) {
      const before = a.id === 'coolstop' ? (C) => C.act('cool') : null;
      if (a.goto) { const { same, r } = await pair(null, (C) => C.act(a.id)); expect(r.goto, a.id).toBe(a.goto); expect(same, a.id).toBe(true); expect(r.say).not.toContain(RECORDED_LABEL); continue; }
      const { same, r } = await pair(before, (C) => C.act(a.id)); expect(r.ok, a.id).toBe(true); expect(same, a.id).toBe(false); expect(r.say).not.toContain(RECORDED_LABEL); }
    expect((await pair(null, (C) => C.vent({ setRespiratoryRate: 24 }))).same).toBe(false);
    expect((await pair(null, (C) => { const d = C.draw('Dantrolene', 2.5, 'mg/kg'); return C.give(d.syringe.id); }, 360)).same).toBe(false);
  }, 60000);
  it('typed or spoken words reach the same actions', async () => {
    const C = await createDrill(def, { fetchImpl: nodeFetch }); advance(C, 300);
    expect(C.tell('I think this is malignant hyperthermia').ok).toBe(true); expect(C.drill.acted.declare).toBeTruthy();
    C.tell('call for help and get the mh cart'); expect(C.drill.acted.help).toBeTruthy();
    C.tell('turn the sevo off'); advance(C, 2); expect(C.runner.snapshot().vaporizer).toBe(0); expect(C.drill.agentOffAt).not.toBeNull();
    C.tell('100% oxygen at 10 liters'); expect(C.runner.snapshot().o2Flow).toBe(10); expect(C.runner.snapshot().airFlow).toBe(0);
    const d = C.tell('dantrolene 2.5 mg/kg'); expect(d.ok).toBe(true); expect(C.given.at(-1)).toMatchObject({ drug: 'Dantrolene' }); expect(C.given.at(-1).totalMg).toBeCloseTo(190, 3);
    C.tell('start cooling'); expect(C.runner.crisisState().cooling).toBe(true); C.tell('stop cooling'); expect(C.runner.crisisState().cooling).toBe(false);
    expect(C.tell('send a blood gas').say).toMatch(/PaCO2/);
    expect(C.tell('extubate').ok).toBe(false); expect(C.runner.snapshot().airwayDevice).toBe('intubated');
  });
  it('the drill never announces the crisis: nothing is said in the room when it begins', async () => {
    const C = await createDrill(def, { fetchImpl: nodeFetch }); const said = C.said.length; advance(C, 200);
    expect(C.drill.onsetAt).not.toBeNull(); expect(C.said.length).toBe(said);
  });
  it('a dose that turns the agent back on, or succinylcholine, fails the no-trigger item', async () => {
    const C = await createDrill(def, { fetchImpl: nodeFetch }); advance(C, 300); C.act('agentoff'); advance(C, 30); C.volatile('Sevoflurane', 1); advance(C, 30);
    expect(C.drillDebrief().checklist.find((c) => c.id === 'mh-12')).toMatchObject({ status: 'not met' });
    const B = await createDrill(def, { fetchImpl: nodeFetch }); advance(B, 300); const s = B.draw('Succinylcholine', 100, 'mg'); B.give(s.syringe.id); advance(B, 5);
    expect(B.drillDebrief().checklist.find((c) => c.id === 'mh-12').detail).toMatch(/Succinylcholine given/);
  });
});

describe('protocol adherence and clinical outcome are two reports, and critical means every cited source agrees', () => {
  it('the case file says which protocol it teaches and why, and marks that choice and the scoring as awaiting a faculty decision', () => {
    expect(def.protocol).toMatchObject({ teaches: 'mhaus', status: 'awaiting faculty decision' }); expect(def.protocol.why.length).toBeGreaterThan(60); expect(def.protocol.briefing).toMatch(/MHAUS/); expect(def.protocol.briefing).toMatch(/not a clinical standard/);
    expect(def.scoring).toMatchObject({ status: 'awaiting faculty decision', current: 'B' }); expect(def.passRule).toBeUndefined();
  });
  it('every critical item quotes all four source families; no item that only some sources state is critical', async () => {
    const { familiesOf } = await import('../../world/js/crisis.js'); const all = def.families.list.map(([id]) => id);
    for (const c of def.checklist) { const f = familiesOf(def, c); if (c.critical) expect(f, c.id).toEqual(all); expect(f.length, c.id).toBeGreaterThan(0); }
    expect(def.checklist.filter((c) => c.critical).map((c) => c.id)).toEqual(['mh-3', 'mh-4', 'mh-6', 'mh-12']);
    const d = JSON.parse(JSON.stringify(def)); d.checklist.find((c) => c.id === 'mh-1').critical = true; expect(validateDrill(d).join(' ')).toMatch(/mh-1: marked critical but not every cited source family/);
  });
  it('each sourced first dose is matched to its source: 2.5 MHAUS, 2.0 European group and Association of Anaesthetists, 1.0 continued the labels', async () => {
    const first = async (mgkg, again) => { const C = await createDrill(def, { fetchImpl: nodeFetch }); advance(C, 400); C.act('agentoff'); const a = C.draw('Dantrolene', mgkg, 'mg/kg'); C.give(a.syringe.id); advance(C, 200); if (again) { const b = C.draw('Dantrolene', again, 'mg/kg'); C.give(b.syringe.id); advance(C, 5); } return C.drillDebrief().checklist.find((q) => q.id === 'mh-6'); };
    expect(await first(2.5)).toMatchObject({ status: 'met', regimen: 'mhaus', taught: true });
    const two = await first(2); expect(two).toMatchObject({ status: 'met', taught: false }); expect(['aoa', 'emhg']).toContain(two.regimen); expect(two.detail).toMatch(/Association of Anaesthetists 2021 and the European Malignant Hyperthermia Group 2010|European Malignant Hyperthermia Group 2010 and the Association of Anaesthetists 2021/);
    expect(await first(1, 1)).toMatchObject({ status: 'met', regimen: 'label', taught: false });
    expect(await first(1)).toMatchObject({ status: 'not met', regimen: 'label', below: false });
    expect(await first(0.6)).toMatchObject({ status: 'not met', regimen: null, below: true });
  }, 30000);
  it('adherence without recovery, and recovery without the taught protocol, are both reported as what they are', async () => {
    const on = (await play('agent-left-on')).d, rep = (await play('repeat-doses')).d;
    expect(on.clinicalOutcome.result).toBe('still active'); expect(on.adherence.regimen).toMatchObject({ id: 'mhaus', taught: true });      // taught dose given; patient not controlled
    expect(rep.clinicalOutcome.result).toBe('controlled'); expect(rep.adherence.regimen.taught).toBe(false);                               // patient controlled; not the taught protocol
    for (const d of [on, rep]) { expect(d.clinicalOutcome.dependsOn).toMatch(/not reviewed/); expect(Object.keys(d)).not.toContain('pass'); }
  });
  it('the intravenous-anesthetic item is met only by a hypnotic given after the vaporizer is off', async () => {
    expect(status((await play('treated')).d, 'mh-14')).toBe('met'); expect(status((await play('repeat-doses')).d, 'mh-14')).toBe('not met'); expect(status((await play('agent-left-on')).d, 'mh-14')).toBe('not met');
  });
  it('in the drill dantrolene is eliminated on the label half-life; outside it the engine constant is unchanged', async () => {
    const C = await createDrill(def, { fetchImpl: nodeFetch }); advance(C, 100); const sy = C.draw('Dantrolene', 2.5, 'mg/kg'); C.give(sy.syringe.id); C.runner.pause(); C.runner.stepFor(1800); const a = C.runner.snapshot().dantroleneCe; C.runner.stepFor(21600); const b = C.runner.snapshot().dantroleneCe;
    expect(b / a).toBeGreaterThan(0.46); expect(b / a).toBeLessThan(0.54);                                                                // half in six hours
    const { SimRunner } = await import('../ui/simRunner.js'); const r = new SimRunner(); r.pause(); r.giveBolus('Dantrolene', 175, 'x'); r.pause(); r.stepFor(1800); const c = r.snapshot().dantroleneCe; r.stepFor(5220); expect(r.snapshot().dantroleneCe / c).toBeGreaterThan(0.45); expect(r.snapshot().dantroleneCe / c).toBeLessThan(0.55);      // 87 minutes
    r.injectComplication('MalignantHyperthermia'); expect(JSON.stringify(r.log.at(-1))).toMatch(/any dose of dantrolene reverses/);
  }, 30000);
});

describe('the second drill, perioperative anaphylaxis, through the same framework', () => {
  const A = 'anaphylaxis', st = (d, id) => d.checklist.find((c) => c.id === id);
  it('the case file is complete, teaches a stated protocol, and has one critical item: the only thing all four sources state', async () => {
    const { familiesOf } = await import('../../world/js/crisis.js');
    expect(validateDrill(ana)).toEqual([]); expect(ana.review).toBe(REVIEW_LABEL); expect(ana.protocol).toMatchObject({ teaches: 'garvey', status: 'awaiting faculty decision' }); expect(ana.scoring.status).toBe('awaiting faculty decision');
    expect(ana.checklist.filter((c) => c.critical).map((c) => c.id)).toEqual(['an-3']); expect(familiesOf(ana, ana.checklist.find((c) => c.id === 'an-3'))).toEqual(['garvey', 'nap6', 'rcuk', 'label']);
    expect(ana.patient.age).toBeGreaterThanOrEqual(18); expect(ana.targets.kind).toBe('drill convention');
  });
  it('starts stable, and nothing is said when the reaction begins', async () => {
    const C = await createDrill(ana, { fetchImpl: nodeFetch }), s0 = C.runner.snapshot(); advance(C, 70); const s1 = C.runner.snapshot();
    expect(C.drill.onsetAt).toBeNull(); expect(Math.abs(s1.map - s0.map)).toBeLessThan(4); expect(Math.abs(s1.etco2 - s0.etco2)).toBeLessThan(1.5); const n = C.said.length; advance(C, 60); expect(C.drill.onsetAt).not.toBeNull(); expect(C.said.length).toBe(n);
  });
  it('untreated: airway pressure and heart rate within a minute, pressure 20 down within two, arrest about ten minutes after onset', async () => {
    const { d } = await play('untreated', A), at = Object.fromEntries(d.cues.map((c) => [c.id, c.sinceOnset]));
    expect(at['ppeak-4']).toBeGreaterThan(30); expect(at['ppeak-4']).toBeLessThan(90); expect(at['hr-12']).toBeLessThan(90); expect(at['map-20']).toBeGreaterThan(at['ppeak-4']); expect(at['map-20']).toBeLessThan(150); expect(at['sbp-50']).toBeLessThan(240);
    expect(d.clinicalOutcome.result).toBe('arrest'); const min = (d.times.arrestAt - d.times.onsetAt) / 60; expect(min).toBeGreaterThan(8); expect(min).toBeLessThan(12); expect(d.adherence.criticalMet).toBe(0);
  });
  it('correct treatment controls it: consensus dose, trigger stopped, fluid; the pressure answers, so one bolus is all that is given', async () => {
    const { d } = await play('treated', A);
    expect(d.clinicalOutcome.result).toBe('controlled'); expect(d.adherence.regimen).toMatchObject({ id: 'garvey', taught: true }); expect(d.adherence.criticalMet).toBe(1); expect(d.checklist.every((c) => c.status !== 'not met')).toBe(true);
    expect(st(d, 'an-3').detail).toMatch(/50 mcg IV .*matches the 2019 international consensus \(grade 3\) and the Resuscitation Council UK algorithm/); expect(d.fluidMl).toBe(1000); expect(d.atEndMore.map).toBeGreaterThan(65); expect(d.low.map).toBeGreaterThan(40); expect(d.peak.sbp).toBeLessThan(145);
    expect(d.dose).toMatchObject({ drug: 'Epinephrine', firstMg: 0.05, totalMg: 0.05 }); expect(st(d, 'an-4')).toMatchObject({ status: 'reported', wouldBe: 'met' }); expect(d.times.firstDoseFromFirstCueSec).toBeLessThan(60);
  });
  it('treated at the very first sign, before the reaction has grown, it still ends and is reported as controlled (found in the browser run)', async () => {
    const C = await createDrill(ana, { fetchImpl: nodeFetch }); advance(C, 128); C.act('stoptrigger'); const sy = C.draw('Epinephrine', 100, 'mcg'); C.give(sy.syringe.id); C.act('fluid'); advance(C, 900);
    const d = C.drillDebrief(); expect(d.peak.hr).toBeLessThan(125); expect(d.clinicalOutcome.result).toBe('controlled'); expect(d.times.resolvedAt).not.toBeNull();
  });
  it('the United Kingdom dose of 50 mcg, repeated, then an infusion after the fourth bolus, also controls it and is named as matching three sources', async () => {
    const { d } = await play('rcuk-50', A); expect(d.clinicalOutcome.result).toBe('controlled'); expect(st(d, 'an-3').detail).toMatch(/Resuscitation Council UK algorithm/); expect(st(d, 'an-7').status).toBe('met'); expect(d.dose.doses).toHaveLength(4);
  });
  it.each([['underdose'], ['no-epinephrine'], ['one-bolus']])('partial or wrong treatment does not: %s ends in arrest', async (name) => {
    const { d } = await play(name, A); expect(d.clinicalOutcome.result).toBe('arrest');
  });
  it('20 mcg is named as below every cited source for this grade; 1 mg with a pulse as above every cited first dose, with its cost', async () => {
    const u = (await play('underdose', A)).d, o = (await play('overdose', A)).d;
    expect(st(u, 'an-3')).toMatchObject({ status: 'not met', below: true }); expect(st(u, 'an-3').detail).toMatch(/below every cited source.*grade 2/);
    expect(st(o, 'an-3')).toMatchObject({ status: 'not met', above: true }); expect(st(o, 'an-8').status).toBe('not met'); expect(o.peak.sbp).toBeGreaterThanOrEqual(200); expect(o.peak.hr).toBeGreaterThanOrEqual(150);
    expect(o.clinicalOutcome.result).toBe('controlled');      // outcome and adherence disagree, and both are reported
  });
  it('intramuscular only, in a patient with a working IV: slower, lower pressures on the way, and reported as a dose cited for a different situation, not accepted', async () => {
    const im = (await play('im-only', A)).d, iv = (await play('treated', A)).d;
    expect(st(im, 'an-3')).toMatchObject({ status: 'not met', regimen: 'im-noiv', notAccepted: true }); expect(st(im, 'an-3').detail).toMatch(/500 mcg IM.*not accepted here.*no IV access.*working IV/); expect(im.clinicalOutcome.result).toBe('controlled'); expect(im.low.map).toBeLessThan(iv.low.map - 4); expect(im.im).toHaveLength(1);
  });
  it('with the trigger left running, four boluses do not end it; an infusion holds the pressure, and the infusion item says which happened', async () => {
    const off = (await play('trigger-left-on', A)), on = (await play('trigger-left-on-infusion', A));
    expect(off.d.clinicalOutcome.result).toBe('still active'); expect(st(off.d, 'an-7').status).toBe('not met'); expect(st(on.d, 'an-7').status).toBe('met'); expect(st(on.d, 'an-2').status).toBe('not met');
    expect(on.C.runner.crisisState().anaphylaxis.severity).toBeLessThan(0.1); expect(off.C.runner.crisisState().anaphylaxis.severity).toBeGreaterThan(on.C.runner.crisisState().anaphylaxis.severity);
  });
  it('treated late still recovers, with lower pressures on the way and the first dose reported as later than the drill convention', async () => {
    const d = (await play('treated-late', A)).d, e = (await play('treated', A)).d; expect(d.clinicalOutcome.result).toBe('controlled'); expect(d.low.map).toBeLessThan(e.low.map - 8); expect(st(d, 'an-3').timing.within).toBe(false); expect(st(e, 'an-3').timing.within).toBe(true);
  });
  it('every action is labelled as the engine behaves', async () => {
    const NUM = ['hr', 'sbp', 'spo2', 'ppeak', 'fio2', 'svr', 'vol', 'o2Flow', 'shunt', 'epinephrineCe'];
    const print = (C) => JSON.stringify([NUM.map((k) => C.runner.snapshot()[k]), C.runner.crisisState().anaphylaxis, C.runner.epinephrineStatus()]);
    for (const a of ana.actions.filter((q) => !q.ends)) { const P = await createDrill(ana, { fetchImpl: nodeFetch }), Q = await createDrill(ana, { fetchImpl: nodeFetch }); for (const C of [P, Q]) { advance(C, 200); if (a.id === 'infusionoff') C.act('infusion'); }
      const r = Q.act(a.id); advance(P, 90); advance(Q, 90); const same = print(P) === print(Q);
      expect(r.ok, a.id).toBe(true); expect(r.say.includes(RECORDED_LABEL), a.id).toBe(a.effect === 'recorded'); expect(same, a.id).toBe(a.effect !== 'simulated' || !!a.goto); }
  }, 60000);
  it('typed words reach the actions, and an epinephrine order in micrograms is given intravenously', async () => {
    const C = await createDrill(ana, { fetchImpl: nodeFetch }); advance(C, 150);
    C.tell('this is anaphylaxis'); C.tell('stop the cefazolin'); expect(C.runner.crisisState().anaphylaxis.allergenStopped).toBe(true);
    const r = C.tell('epinephrine 100 mcg'); expect(r.ok).toBe(true); expect(C.given.at(-1).totalMg).toBeCloseTo(0.1, 5);
    C.tell('start an epinephrine infusion'); expect(C.runner.epinephrineStatus().infusionMcgKgMin).toBe(0.1); C.tell('send a tryptase'); expect(C.drill.acted.tryptase).toBeTruthy();
  });
});

describe('round 3: audited sources, reconciled regimens, criticality options, variation', () => {
  const A = 'anaphylaxis', st = (d, id) => d.checklist.find((c) => c.id === id);
  it('every source carries an audit record, and every accepted regimen rests on a passage from a source read in full', () => {
    for (const d of [def, ana]) { for (const [k, s] of Object.entries(d.sources)) { expect(s.audit.title, k).toBeTruthy(); expect(s.audit.issuingBody, k).toBeTruthy(); expect(s.audit.scenario, k).toBeTruthy(); expect(['full text', 'abstract only']).toContain(s.audit.readAs); for (const q of s.audit.passages) if (q.quote) expect(q.quote.split(/\s+/).length, k + ' ' + q.for).toBeLessThan(25); }
      for (const c of d.checklist) if (c.judge.type === 'regimen') for (const r of c.judge.regimens) { expect(d.sources[r.source].audit.readAs, r.id).toBe('full text'); expect(d.sources[r.source].audit.passages.some((q) => q.for === r.passageFor && q.quote), r.id).toBe(true); } }
    expect(def.sources['dantrium-label'].audit.formulation).toMatch(/20 mg/); expect(def.sources['ryanodex-label'].audit.formulation).toMatch(/250 mg/); expect(def.sources['larach-2010'].audit.readAs).toBe('abstract only');
  });
  it('the validator refuses a regimen whose source was not read in full, or that has no recorded passage, or that was not reconciled', () => {
    const broke = (fn) => { const d = JSON.parse(JSON.stringify(def)); fn(d); return validateDrill(d).join(' | '); }, reg = (d) => d.checklist.find((c) => c.judge.type === 'regimen').judge.regimens;
    expect(broke((d) => { d.sources['emhg-2010'].audit.readAs = 'abstract only'; })).toMatch(/unverified source, not accepted as a regimen until read in full/);
    expect(broke((d) => { d.sources['mhaus-crisis'].audit.passages = d.sources['mhaus-crisis'].audit.passages.filter((q) => q.for !== 'first-dose'); })).toMatch(/no recorded passage for "first-dose"/);
    expect(broke((d) => { delete reg(d)[0].reconciled; })).toMatch(/must say how it was reconciled/);
    expect(broke((d) => { delete d.sources['rajek-2000'].audit; })).toMatch(/audit record/);
  });
  it('anaphylaxis: 50 mcg IV is the one accepted first dose here; 100 mcg and an intramuscular dose are named and not accepted, with the reason', async () => {
    const first = async (fn) => { const C = await createDrill(ana, { fetchImpl: nodeFetch }); advance(C, 150); fn(C); advance(C, 5); return st(C.drillDebrief(), 'an-3'); }, iv = (mcg) => (C) => { const s = C.draw('Epinephrine', mcg, 'mcg'); C.give(s.syringe.id); };
    expect(await first(iv(50))).toMatchObject({ status: 'met', regimen: 'garvey', taught: true });
    const hundred = await first(iv(100)); expect(hundred).toMatchObject({ status: 'not met', notAccepted: true }); expect(hundred.detail).toMatch(/after another vasopressor or bronchodilator has failed.*unverified source, not accepted as a regimen until read in full/);
    expect(await first(iv(20))).toMatchObject({ status: 'not met', below: true }); expect(await first(iv(200))).toMatchObject({ status: 'not met', above: true }); expect(await first((C) => C.act('epiim'))).toMatchObject({ status: 'not met', notAccepted: true });
  });
  it('items that read the model outcome are reported and never counted', async () => {
    for (const [d, id] of [[(await play('treated')).d, 'mh-7'], [(await play('treated', A)).d, 'an-4'], [(await play('underdose', A)).d, 'an-4']]) { const c = st(d, id); expect(c.status).toBe('reported'); expect(d.adherence.itemsCounted).toBe(d.checklist.filter((q) => q.status === 'met' || q.status === 'not met').length); }
  });
  it('stopping the exposure and not re-exposing are two behaviours: the second is assessed only after the first', async () => {
    const C = await createDrill(def, { fetchImpl: nodeFetch }); advance(C, 300); expect(st(C.drillDebrief(), 'mh-12').status).toBe('not assessed'); C.act('agentoff'); advance(C, 5); const d = C.drillDebrief(); expect(st(d, 'mh-3').status).toBe('met'); expect(st(d, 'mh-12').status).toBe('met');
    C.volatile('Sevoflurane', 1); advance(C, 5); const e = C.drillDebrief(); expect(st(e, 'mh-3').status).toBe('met'); expect(st(e, 'mh-12').status).toBe('not met');
  });
  it('criticality is shown under both options and marked as awaiting a decision', async () => {
    const d = (await play('treated')).d, o = Object.fromEntries(d.adherence.criticality.options.map((q) => [q.id, q]));
    expect(d.adherence.criticality).toMatchObject({ status: 'awaiting faculty decision', inForce: 'all-sources' }); expect(o['all-sources']).toMatchObject({ met: 4, total: 4 }); expect(o['taught-protocol']).toMatchObject({ met: 6, total: 6 });
    const a = (await play('no-epinephrine', A)).d, p = Object.fromEntries(a.adherence.criticality.options.map((q) => [q.id, q])); expect(p['all-sources']).toMatchObject({ met: 0, total: 1 }); expect(p['taught-protocol']).toMatchObject({ met: 4, total: 5 });
    expect(Object.keys(def.families.scope)).toEqual(def.families.list.map((f) => f[0])); expect(def.families.scope.label).toMatch(/omission of scope, not disagreement/);
  });
  it('the debrief has the three reports and flags the unresolved assumptions', async () => {
    const d = (await play('treated-late')).d; expect(d.exerciseTiming.map((q) => q.label)).toEqual(['Recognition', 'Agent off', 'First dose']); expect(d.exerciseTiming.every((q) => q.within === false)).toBe(true);
    expect(d.unresolved.map((u) => u.id)).toEqual(['mh-arrest', 'co2-weight']); expect((await play('treated', A)).d.unresolved.map((u) => u.id)).toEqual(['epi-overshoot', 'ana-arrest', 'epi-response']);
  });
  it('per-attempt variation: the same seed gives the same patient, different seeds differ within the stated bounds, and no seed gives the nominal constants', async () => {
    const { variationFor } = await import('../../world/js/crisis.js'); const a = variationFor(def, 4242), b = variationFor(def, 4242), c = variationFor(def, 77); expect(a).toEqual(b); expect(a.factors.map((f) => f.factor)).not.toEqual(c.factors.map((f) => f.factor)); expect(variationFor(def, null).factors.every((f) => f.factor === 1)).toBe(true);
    for (let seed = 1; seed <= 300; seed++) for (const d of [def, ana]) variationFor(d, seed).factors.forEach((f, i) => { expect(f.factor).toBeGreaterThanOrEqual(d.variability.factors[i].min - 1e-9); expect(f.factor).toBeLessThanOrEqual(d.variability.factors[i].max + 1e-9); });
    const arrest = async (seed) => { const C = await createDrill(def, { fetchImpl: nodeFetch, seed }); advance(C, 3000); const d = C.drillDebrief(); return { min: (d.times.arrestAt - d.times.onsetAt) / 60, v: d.variation }; };
    const x = await arrest(11), y = await arrest(12), x2 = await arrest(11); expect(x.min).toBe(x2.min); expect(Math.abs(x.min - y.min)).toBeGreaterThan(0.5); expect(x.v.nominal).toBe(false); for (const r of [x, y]) { expect(r.min).toBeGreaterThan(22); expect(r.min).toBeLessThan(44); }
  }, 30000);
  it('at every corner of the variation bounds the taught regimens still control the crisis and no treatment still ends in arrest', async () => {
    const corners = (d) => { const f = d.variability.factors, out = []; for (let m = 0; m < 1 << f.length; m++) out.push(Object.fromEntries(f.map((q, i) => [q.key, m >> i & 1 ? q.max : q.min]))); return out; };
    const run = async (d, id, name, fac) => { const e = JSON.parse(JSON.stringify(d)), base = e.trigger.profile === true ? {} : e.trigger.profile, nom = (await import('../sim/scenario/scenarioManager.js'))[id === ID ? 'MH_PILOT_PROFILE' : 'ANAPHYLAXIS_PILOT_PROFILE']; e.trigger.profile = { ...base, ...Object.fromEntries(Object.entries(fac).map(([k, v]) => [k, (base[k] ?? nom[k]) * v])) }; const C = await createDrill(e, { fetchImpl: nodeFetch }); runScript(C, SCRIPTS[id][name]); return C.drillDebrief().clinicalOutcome.result; };
    for (const fac of corners(def)) { expect(await run(def, ID, 'treated', fac), JSON.stringify(fac)).toBe('controlled'); }
    for (const fac of corners(ana)) { expect(await run(ana, A, 'treated', fac), JSON.stringify(fac)).toBe('controlled'); expect(await run(ana, A, 'untreated', fac), JSON.stringify(fac)).toBe('arrest'); }
    expect(await run(def, ID, 'untreated', { riseRatePerSec: 0.8, failAfterSec: 1.33 })).toBe('arrest');
  }, 120000);
});
