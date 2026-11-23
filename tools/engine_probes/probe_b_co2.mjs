// probe_b_co2.mjs: the CO2 path. READ-ONLY.
//  1. the inputs by body weight (production, dead space, spontaneous tidal volume) and what they balance at
//  2. the resting offset under each rule
//  3. three worked cases, both rules, written to co2/<case>.csv (5 s samples)
import { join } from 'node:path';
import { runnerFor, csv, table, r, HERE, SED, CO2_STORE_ML_PER_MMHG } from './lib.mjs';
const CO2DIR = join(HERE, 'co2');

// ---------- 1. inputs by weight
const people = [['20 kg child (floor)', 20, 115, 6, 'Male', 22], ['p26, 7 y', 22.4, 122, 7, 'Male', 20], ['70 kg adult', 70, 170, 45, 'Male', 14], ['p52, 110 kg', 110, 178, 52, 'Male', 14], ['p25 endoscopy, 139.4 kg', 139.4, 178, 58, 'Male', 14], ['p04, 166 kg', 166, 175, 46, 'Male', 14]];
const inputs = people.map(([who, w, h, a, sex, rr]) => { const R = runnerFor({ weightKg: w, heightCm: h, ageYears: a, sex, baselineRR: rr }), p = R.p, vd = R.v.getDeadSpaceMl(), ibw = SED.idealBodyWeightKg(h, sex);
  const va = (tv, f) => Math.max(0, (tv - vd) * f) / 1000, ss = (v) => (v > 0 ? 0.863 * p.vco2MlMin / v : Infinity);
  const vaRest = va(p.spontaneousTidalVolume, rr), vaLegacy = va(400, rr), vaVent = va(500, 12), vaIbw = va(7 * ibw, 12);
  return { who, kg: w, ibwKg: r(ibw, 1), vco2: r(p.vco2MlMin, 0), vo2: r(p.vo2MlMin, 0), deadSpaceMl: r(vd, 0), 'deadSpace mL/kg': r(vd / w, 2), spontTV: r(p.spontaneousTidalVolume, 0), baselineRR: rr,
    'rest VA (stores)': r(vaRest, 2), 'rest PaCO2 ss (stores)': r(ss(vaRest), 1), 'rest VA (legacy: 400 mL)': r(vaLegacy, 2), 'rest PaCO2 ss (legacy)': r(Math.min(130, ss(vaLegacy)), 1),
    'VA at vent 500x12': r(vaVent, 2), 'PaCO2 ss at 500x12': r(Math.min(150, ss(vaVent)), 1), 'VA at 7 mL/kg IBW x12': r(vaIbw, 2), 'PaCO2 ss at 7 mL/kg IBW x12': r(Math.min(150, ss(vaIbw)), 1) }; });
console.log('## 1. Inputs by body weight (formula values from the running engine)\n' + table(inputs, Object.keys(inputs[0]))); csv('B_inputs_by_weight.csv', inputs);
console.log(`\nCO2 store capacity (stores rule): ${CO2_STORE_ML_PER_MMHG.toFixed(2)} mL/mmHg, the same for every body size.`);

// ---------- 2. resting offset, 70 kg awake, room air, 120 min
const rest = []; for (const co2 of ['legacy', 'stores']) { const R = runnerFor({ co2 }); const start = R.p.paCO2; const pts = {}; for (const m of [1, 2, 5, 10, 20, 30, 60, 120]) { R.core.stepFor((m - (pts.last || 0)) * 60); pts.last = m; pts[m] = r(R.p.paCO2, 1); } delete pts.last;
  rest.push({ rule: co2, 'start PaCO2': r(start, 1), ...Object.fromEntries(Object.entries(pts).map(([m, v]) => [`${m} min`, v])), 'EtCO2 shown at 120 min': r(R.p.etCO2, 1), 'offset vs start': r(R.p.paCO2 - start, 1) }); }
console.log('\n## 2. Resting drift, 70 kg awake adult, room air, untouched\n' + table(rest, Object.keys(rest[0]))); csv('B_resting_offset.csv', rest);
// the same at other sizes, stores, 60 min
const restBySize = people.map(([who, w, h, a, sex, rr]) => { const o = { who }; for (const co2 of ['legacy', 'stores']) { const R = runnerFor({ weightKg: w, heightCm: h, ageYears: a, sex, baselineRR: rr, co2 }); R.core.stepFor(5 * 60); o[`${co2} PaCO2 5 min`] = r(R.p.paCO2, 1); R.core.stepFor(55 * 60); o[`${co2} PaCO2 60 min`] = r(R.p.paCO2, 1); o[`${co2} SpO2 60 min`] = r(R.p.spO2, 0); } return o; });
console.log('\n## 2b. Resting awake on room air by size (start 41)\n' + table(restBySize, Object.keys(restBySize[0]))); csv('B_resting_by_size.csv', restBySize);

// ---------- 3. worked cases
/** phases: [{ until (s), name, set(R) }]; one run per rule, same seed and same actions. */
function worked(file, who, phases, variants = [['legacy', {}], ['stores', {}]]) {
  const runs = variants.map(([name, extra]) => { const R = runnerFor({ ...who, co2: extra.co2 || name }); if (extra.deadSpaceBasis) R.v.deadSpaceBasis = extra.deadSpaceBasis; return { name, R }; });
  const rows = []; let t = 0;
  const sample = (phase) => { const o = { t, phase }; for (const { name, R } of runs) { const p = R.p, v = R.v; Object.assign(o, { [`rr_${name}`]: r(p.respiratoryRate, 1), [`tv_${name}`]: r(v.measuredTidalVolume, 0), [`va_${name}`]: r(p.alveolarVentilationLMin(), 2), [`vco2_${name}`]: r(p.vco2MlMin, 0), [`paco2_${name}`]: r(p.paCO2, 2), [`etco2_${name}`]: r(p.etCO2, 2), [`spo2_${name}`]: r(p.spO2, 1), [`fio2_${name}`]: r(p.fiO2, 2), [`capno_${name}`]: p.capnogramPresent ? 1 : 0 }); } rows.push(o); };
  sample('start');
  for (const ph of phases) { for (const { R } of runs) ph.set(R); while (t < ph.until) { for (const { R } of runs) R.core.stepFor(5); t += 5; sample(ph.name); } }
  csv(file, rows, CO2DIR);
  const marks = rows.filter((q, i) => i === 0 || q.t % 300 === 0 || phases.some((ph) => ph.until === q.t));
  console.log(`\n### ${file}\n` + table(marks, ['t', 'phase', ...variants.flatMap(([n]) => [`rr_${n}`, `tv_${n}`, `va_${n}`, `paco2_${n}`, `etco2_${n}`, `spo2_${n}`])]));
  return rows;
}
const tube = (tv, rr, fio2 = 0.5) => (R) => { if (R.p.airwayDeviceState !== 'intubated') R.setAirwayDevice('intubated'); R.v.setMode(1); R.v.setTidalVolume = tv; R.v.setRespiratoryRate = rr; R.v.setFiO2 = fio2; R.v.o2FlowLPerMin = 2; R.v.airFlowLPerMin = 2; R.p.setForcedApnea(true); };      // fresh gas must be flowing or the engine holds FiO2 at 0.21 whatever is set (ventilatorSystem.js:100);      // forced apnea: no spontaneous contribution under the ventilator
const none = () => {};
console.log('\n## 3. Worked cases (legacy vs stores). CSVs in co2/');
// A. normal adult: awake 10 min, then intubated and ventilated 500 x 12 for 30 min
worked('case1_normal_adult_70kg.csv', { weightKg: 70, heightCm: 170, ageYears: 45, sex: 'Male' }, [{ until: 600, name: 'awake, spontaneous, room air', set: none }, { until: 2400, name: 'ETT, VCV 500 x 12, FiO2 0.5', set: tube(500, 12) }]);
// B. obese adult (the endoscopy patient's size): awake 10 min, then ventilated 560 x 12 (about 7.5 mL/kg IBW) for 30 min; third column set: stores with ideal-weight dead space
worked('case2_obese_adult_139kg.csv', { weightKg: 139.4, heightCm: 178, ageYears: 58, sex: 'Male' }, [{ until: 600, name: 'awake, spontaneous, room air', set: none }, { until: 2400, name: 'ETT, VCV 560 x 12, FiO2 0.5', set: tube(560, 12) }], [['legacy', {}], ['stores', {}], ['storesIBWdeadspace', { co2: 'stores', deadSpaceBasis: 'ideal' }]]);
// C. hypoventilated: ventilated normally, then under-ventilated, then apnea, then normal, then hyperventilated
worked('case3_hypoventilated_70kg.csv', { weightKg: 70, heightCm: 170, ageYears: 45, sex: 'Male' }, [
  { until: 300, name: 'ETT, VCV 500 x 12', set: tube(500, 12) }, { until: 1200, name: 'under-ventilated 300 x 8', set: tube(300, 8) },
  { until: 1380, name: 'apnea 3 min (ventilator off, no effort)', set: (R) => { R.v.setMode(0); R.p.setForcedApnea(true); } },
  { until: 2280, name: 'ETT, VCV 500 x 12', set: tube(500, 12) }, { until: 2580, name: 'hyperventilated 500 x 24', set: tube(500, 24) }]);
