// probe_f_weight.mjs: where the 20 kg limit is, and what the engine does on either side of it. READ-ONLY.
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { REPO, SimRunner, runnerFor, table, csv, r, fileJSON, E } from './lib.mjs';
const imp = (p) => import(pathToFileURL(`${REPO}/${p}`).href);
const { parsePatientConfig } = await imp('ui/liveSimModel.js');
const { startGate } = await imp('ui/mockOrDay.js');
const { DrugSystem } = E;

// ---- 1. the three gates, at 19.9 / 20 / 20.1 kg (115 cm, 6 y, baseline RR 22: a build chosen only to exercise the gates)
const gates = [];
for (const kg of [19.9, 20, 20.1]) {
  let classic; try { parsePatientConfig({ weightKg: kg, heightCm: 115, ageYears: 6, sex: 'Male' }); classic = 'accepted'; } catch (e) { classic = 'REFUSED: ' + e.message; }
  let runner; try { const R = new SimRunner(); R.applyConfig({ weightKg: kg, heightCm: 115, ageYears: 6, sex: 'Male' }); R.core.stepFor(60); runner = `runs (weight ${R.p.weightKg} kg, no error)`; } catch (e) { runner = 'REFUSED: ' + e.message; }
  let loader; try { const sc = fileJSON('crisis-sim/sim/scenarios/standard_iv_healthy_001.json'), rub = fileJSON('data/rubrics/carson-newman-standard-iv-induction.json'); sc.patientProfile = { ...sc.patientProfile, weightKg: kg, heightCm: 115, ageYears: 6 }; const R = new SimRunner(), l = R.loadRubricScenario({ scenario: sc, rubric: rub }); loader = l && l.ok === false ? 'REFUSED: ' + l.reason : 'loads and runs'; } catch (e) { loader = 'REFUSED: ' + e.message; }
  gates.push({ weightKg: kg, 'classic console form (ui/liveSimModel.js parsePatientConfig)': classic, 'SimRunner.applyConfig (engine)': runner, 'SimRunner.loadRubricScenario (what the 3D room calls)': loader });
}
console.log('## 1. Gates at the limit\n' + table(gates, Object.keys(gates[0])));

// ---- 2. the 3D room's own gate is the data flag, not the weight
const store = new Map(); globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const fetchImpl = async (u) => { try { const t = readFileSync(fileURLToPath(new URL(u))); return { ok: true, status: 200, json: async () => JSON.parse(t) }; } catch (e) { return { ok: false, status: 404, json: async () => null }; } };
const { loadSchedule, createCase } = await imp('world/js/cases.js');
const sched = await loadSchedule(fetchImpl), P = (id) => sched.find((p) => p.id === id);
const room = [];
const tryCase = async (label, entry) => { try { const C = await createCase(entry, { fetchImpl }); C.runner.pause(); C.runner.stepFor(60); const s = C.runner.snapshot(); room.push({ entry: label, weightKg: entry.physiology.weightKg, flag: entry.engineSupported, result: `case starts: ${C.weightKg} kg, HR ${r(s.hr, 0)}, spont RR ${r(s.spontaneousRR, 0)}, spont TV ${r(s.spontaneousTV, 0)} mL` }); C.dispose(); } catch (e) { room.push({ entry: label, weightKg: entry.physiology.weightKg, flag: entry.engineSupported, result: 'REFUSED: ' + e.message }); } };
await tryCase('p01 as shipped (4 y)', P('p01'));
await tryCase('p13 as shipped (5 wk)', P('p13'));
await tryCase('p26 as shipped (7 y, runnable today)', P('p26'));
await tryCase('p50 as shipped (9 y, runnable today)', P('p50'));
await tryCase('p01 with ONLY the flag flipped to true (probe copy, not saved)', { ...P('p01'), engineSupported: true });
await tryCase('p13 (3.9 kg) with ONLY the flag flipped to true (probe copy, not saved)', { ...P('p13'), engineSupported: true });
await tryCase('p26 with weight edited to 19.9 kg, flag left true (probe copy)', { ...P('p26'), physiology: { ...P('p26').physiology, weightKg: 19.9 } });
console.log('\n## 2. world/js/cases.js createCase: decided by the engineSupported flag in data/mock-or-day/index.json\n' + table(room, Object.keys(room[0])));
const kids = sched.filter((p) => p.physiology.ageYears < 18).map((p) => ({ id: p.id, age: p.age, kg: p.physiology.weightKg, cm: p.physiology.heightCm, baselineRR: p.physiology.baselineRR, engineSupported: p.engineSupported, anesthesia: p.anesthesia, 'runs in 3D OR today': p.engineSupported && /^\W*general/i.test(p.anesthesia || '') ? 'YES' : 'no', note: p.engineNote || '' }));
console.log('\n## 2b. Every patient under 18 on the schedule\n' + table(kids, Object.keys(kids[0])));

// ---- 3. what the engine computes for small patients (formula outputs and a short run), stores CO2
const who = [['3.9 kg (p13)', 3.9, 53, 0.1, 44], ['11.2 kg (p37)', 11.2, 81, 1.5, 26], ['17 kg (p01)', 17, 102, 4, 26], ['19.9 kg', 19.9, 115, 6, 22], ['20 kg', 20, 115, 6, 22], ['20.1 kg', 20.1, 115, 6, 22], ['22.4 kg (p26)', 22.4, 121, 7, 24], ['26 kg (p50)', 26, 123, 9, 22], ['70 kg adult', 70, 170, 45, 14]];
const phys = who.map(([name, w, h, a, rr]) => { const R = runnerFor({ weightKg: w, heightCm: h, ageYears: a, baselineRR: rr }), p = R.p, d = R.d; R.core.stepFor(1);
  const lbm = DrugSystem.remifentanilJamesLbmKg(w, h, 'Male'), vd = R.v.getDeadSpaceMl(), tv = p.spontaneousTidalVolume, mv = tv * rr / 1000;
  const o = { patient: name, 'VO2 mL/min (per kg)': `${r(p.vo2MlMin, 0)} (${r(p.vo2MlMin / w, 1)})`, 'VCO2 (per kg)': `${r(p.vco2MlMin, 0)} (${r(p.vco2MlMin / w, 1)})`, 'FRC L (mL/kg)': `${r(p.frcLiters, 2)} (${r(p.frcLiters * 1000 / w, 0)})`, 'dead space mL (mL/kg)': `${r(vd, 0)} (${r(vd / w, 1)})`, 'spont TV mL': r(tv, 0), 'rest MV L/min': r(mv, 2), 'VD/VT': r(vd / tv, 2),
    'Eleveld V1 L / CL L/min': `${r(d.ppfV1, 2)} / ${r(d.ppfCL, 2)}`, 'Minto LBM kg / flag outsideFittedRange': `${r(lbm, 1)} / ${DrugSystem.remifentanilOutsideFittedRange(p, lbm)}` };
  R.core.stepFor(1800); o['rest PaCO2 at 30 min (stores)'] = r(p.paCO2, 1); o['rest SpO2 room air'] = r(p.spO2, 0); return o; });
console.log('\n## 3. Size-dependent quantities (engine formulas, as run)\n' + table(phys, Object.keys(phys[0]))); csv('F_size_quantities.csv', phys);

// ---- 4. a short identical sequence at each size: engine scenario doses (propofol 2 mg/kg, fentanyl 2 mcg/kg, rocuronium 0.6 mg/kg), then the ventilator at the
// scenario file's own default (500 mL x 12) versus 7 mL/kg at the patient's baseline rate. This shows behaviour, not correct paediatric practice.
const runs = [];
for (const [name, w, h, a, rr] of who) { for (const vent of ['scenario default 500 x 12', '7 mL/kg x baseline RR']) {
  const R = runnerFor({ weightKg: w, heightCm: h, ageYears: a, baselineRR: rr }); R.core.stepFor(60);
  R.giveBolus('Fentanyl', 0.002 * w); R.giveBolus('Propofol', 2 * w); R.giveBolus('Rocuronium', 0.6 * w);
  let t90 = null, minSpO2 = 100, minBis = 100; for (let t = 1; t <= 120; t++) { R.core.stepFor(1); minSpO2 = Math.min(minSpO2, R.p.spO2); minBis = Math.min(minBis, R.p.bisIndex); if (t90 === null && R.p.spO2 < 90) t90 = t; }
  const ce = r(R.p.propofolCe, 2), tof = r(R.p.trainOfFourRatio, 2);
  R.setAirwayDevice('intubated'); R.v.setMode(1); R.v.o2FlowLPerMin = 2; R.v.airFlowLPerMin = 2; R.v.setFiO2 = 0.5; R.v.setPeep = 5;
  if (vent.startsWith('scenario')) { R.v.setTidalVolume = 500; R.v.setRespiratoryRate = 12; } else { R.v.setTidalVolume = Math.round(7 * w); R.v.setRespiratoryRate = rr; }
  R.core.stepFor(600); const p = R.p;
  runs.push({ patient: name, 'propofol Ce at 2 min': ce, 'min BIS': r(minBis, 0), 'TOF ratio at 2 min': tof, 'room-air sec to SpO2<90 after drugs': t90 ?? '>120', 'SpO2 at 2 min': r(minSpO2, 0), ventilator: vent, 'set TV mL/kg': r(R.v.setTidalVolume / w, 1), 'Ppeak': r(R.v.measuredPeakPressure, 0), 'EtCO2 after 10 min': r(p.etCO2, 0), 'SpO2 after 10 min': r(p.spO2, 0) }); } }      // baseline HR and BP are left at the runner defaults in this table, so they are not reported
console.log('\n## 4. Same sequence at each size\n' + table(runs, Object.keys(runs[0]))); csv('F_same_sequence_by_size.csv', runs);

// ---- 5. thresholds in the room's own scoring that do not scale with size (world/js/cases.js:214, :264)
const fixed = who.map(([name, w, , , rr]) => { const tv = 7 * w, mv = tv * rr / 1000; return { patient: name, 'rest spont MV L/min': r(mv, 2), "emergence '+spontok' needs RR>=8, TV>=5 mL/kg, MV>=4 L/min": mv >= 4 ? 'can pass' : 'CANNOT pass at rest (MV < 4)', 'hand ventilation counted only at MV >= 4 L/min (scenario minimumPpvMinuteVentilation)': `${r(4000 / w, 0)} mL/kg/min needed` }; });
console.log('\n## 5. Fixed adult thresholds applied to every size\n' + table(fixed, Object.keys(fixed[0])));
