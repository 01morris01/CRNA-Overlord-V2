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
let def; const cache = {};
const play = async (name) => { if (!cache[name]) { const C = await createDrill(def, { fetchImpl: nodeFetch }); runScript(C, SCRIPTS[ID][name]); cache[name] = { C, d: C.drillDebrief() }; } return cache[name]; };
beforeAll(async () => { def = await loadDrill(ID, nodeFetch); });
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
    expect(d.outcome).toBe('arrest'); expect(d.recovered).toBe(false); expect(d.pass).toBe(false);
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
    expect(d.checklist.filter((c) => c.status === 'met').map((c) => c.id)).toEqual(['mh-12']);
  });
});

describe('correct treatment recovers', () => {
  it('the crisis is controlled, and CO2 production, end-tidal CO2 and heart rate return toward baseline', async () => {
    const { d } = await play('treated');
    expect(d.outcome).toBe('handover'); expect(d.recovered).toBe(true); expect(d.outcomeText).toMatch(/controlled/);
    expect(d.atEnd.vco2).toBe(d.atEnd.restingVco2); expect(Math.abs(d.atEnd.etco2 - d.baseline.etco2)).toBeLessThan(6); expect(d.atEnd.hr - d.baseline.hr).toBeLessThan(12);
    expect(d.peak.etco2).toBeLessThan(65); expect(d.peak.temp).toBeLessThan(39); expect(d.atEnd.temp).toBeLessThan(d.peak.temp);
    expect(d.pass).toBe(true); expect(d.criticalMet).toBe(d.criticalTotal);
    expect(d.checklist.every((c) => c.status === 'met' || c.status === 'not required')).toBe(true); expect(status(d, 'mh-8')).toBe('not required');
  });
  it('treated late: recovers, the late steps are marked late, and cooling is needed, started above 39 C and stopped below 38 C', async () => {
    const { d } = await play('treated-late');
    expect(d.recovered).toBe(true); expect(status(d, 'mh-3')).toBe('met late'); expect(status(d, 'mh-6')).toBe('met late'); expect(status(d, 'mh-8')).toBe('met');
    expect(d.peak.temp).toBeGreaterThan(39.5); expect(d.atEnd.temp).toBeLessThan(38.1);
    expect(d.checklist.find((c) => c.id === 'mh-8').detail).toMatch(/started at .* at 39\.\d C and stopped at 3[78]\.\d C/);
  });
  it('the label minimum of 1 mg/kg repeated every five minutes also recovers, and the first-dose item says it was below 2.5 mg/kg', async () => {
    const { d } = await play('repeat-doses');
    expect(d.recovered).toBe(true); expect(d.dose.doses).toHaveLength(3); expect(d.dose.totalMgPerKg).toBe(3); expect(status(d, 'mh-6')).toBe('not met'); expect(status(d, 'mh-7')).toBe('met');
  });
});

describe('partial or wrong treatment does not recover', () => {
  it.each([['no-dantrolene', 'arrest'], ['underdose', 'arrest'], ['ventilation-only', 'arrest']])('%s ends in %s', async (name, outcome) => {
    const { d } = await play(name); expect(d.outcome).toBe(outcome); expect(d.recovered).toBe(false); expect(d.pass).toBe(false); expect(d.times.resolvedAt).toBeNull();
  });
  it('hyperventilation without dantrolene lowers the number and not the cause', async () => {
    const { d } = await play('ventilation-only'), u = (await play('untreated')).d;
    expect(d.peak.etco2).toBeLessThan(u.peak.etco2 - 40); expect(d.peak.temp).toBeGreaterThan(41); expect(status(d, 'mh-5')).toBe('met'); expect(status(d, 'mh-6')).toBe('not met');
  });
  it('full-dose dantrolene with the vaporizer left on: still active 16 minutes later, and the checklist says why', async () => {
    const { d, C } = await play('agent-left-on');
    expect(d.recovered).toBe(false); expect(C.runner.crisisState().mh.active).toBe(true); expect(status(d, 'mh-3')).toBe('not met'); expect(status(d, 'mh-6')).toBe('met'); expect(d.pass).toBe(false);
  });
  it('an underdose is named with its size', async () => {
    const { d } = await play('underdose'); expect(d.checklist.find((c) => c.id === 'mh-6').detail).toMatch(/76 mg \(1\.00 mg\/kg\).*below 2\.5 mg\/kg/);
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
    expect(d.targets.label).toMatch(/needs faculty judgement/);
  });
  it('the blood gas reports only what the engine has', async () => {
    const C = await createDrill(def, { fetchImpl: nodeFetch }); advance(C, 400); const r = C.act('abg'), s = C.runner.snapshot();
    expect(r.say).toContain(`PaCO2 ${Math.round(s.paco2)} mmHg`); expect(r.say).toMatch(/potassium, lactate and creatine kinase are not simulated/);
  });
  it('what is kept for the save is small and holds times, dose and checklist results', async () => {
    const { C } = await play('treated'), r = C.drillResult();
    expect(JSON.stringify(r).length).toBeLessThan(1500);
    expect(r).toMatchObject({ id: ID, outcome: 'handover', recovered: true, pass: true, times: { recognition: 132, agentOff: 142, firstDose: 252 }, dose: { firstMgPerKg: 2.5 }, review: 'AI-drafted, awaiting faculty review' });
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
