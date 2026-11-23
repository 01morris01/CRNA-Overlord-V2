// lib.mjs: shared helpers for the read-only engine probes.
// The probes import the engine straight from the repo (nothing is copied, nothing in the repo is written).
//   OVERLORD_REPO=/path/to/overlord-next node probes/<name>.mjs
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const REPO = process.env.OVERLORD_REPO || fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');   // this checkout
export const HERE = dirname(fileURLToPath(import.meta.url));
export const OUT = join(HERE, 'out');
mkdirSync(OUT, { recursive: true });
const imp = (p) => import(pathToFileURL(`${REPO}/${p}`).href);

export const E = await imp('crisis-sim/sim/index.js');                 // buildPhysRig, buildRig, VentMode, ...
export const { SimRunner } = await imp('crisis-sim/ui/simRunner.js');
export const { CO2_STORE_ML_PER_MMHG } = await imp('crisis-sim/sim/ventilatorSystem.js');
export const SED = await imp('crisis-sim/sim/sedationExperimental.js');

export const r = (v, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? +v.toFixed(d) : v);

/** A fresh SimRunner for a patient, room air (all flows zero), manual mode, natural airway, CO2 rule as asked. */
export function runnerFor({ weightKg = 70, heightCm = 170, ageYears = 45, sex = 'Male', co2 = 'stores', roomAir = true, baselineRR, sedation = false, risk = {} } = {}) {
  const R = new SimRunner();
  R.applyConfig({ weightKg, heightCm, ageYears, sex, ...(baselineRR ? { baselineRR } : {}) });
  R.v.co2Kinetics = co2;
  if (roomAir) { R.v.o2FlowLPerMin = 0; R.v.airFlowLPerMin = 0; R.v.n2oFlowLPerMin = 0; }
  if (sedation) R.setSedationModel('experimental', risk);
  return R;
}

/** One row of what the engine holds, including values the snapshot does not publish (PaCO2, PaO2, drive modifier). */
export function row(R, label = '') {
  const p = R.p, v = R.v, s = R.snapshot();
  return {
    t: r(R.core.simTime, 0), label,
    rr: r(p.respiratoryRate, 2), spontRR: r(p.spontaneousRespiratoryRate, 2), tv: r(v.measuredTidalVolume, 0), spontTV: r(p.spontaneousTidalVolume, 0),
    mv: r(v.measuredMinuteVent, 2), effMV: r(p.minuteVentilation, 2), va: r(p.alveolarVentilationLMin(), 2),
    paco2: r(p.paCO2, 1), etco2: r(p.etCO2, 1), capno: s.capnogramPresent ? 1 : 0,
    spo2: r(p.spO2, 1), pao2: r(p.paO2, 0), fio2: r(p.fiO2, 2), eto2: r(p.endTidalO2Percent, 0),
    hr: r(p.heartRate, 0), sbp: r(p.systolicBP, 0), dbp: r(p.diastolicBP, 0), temp: r(p.temperature, 2), bis: r(p.bisIndex, 0),
    spont: p.isBreathingSpontaneously ? 1 : 0, drugDrive: r(p._rrModifier, 3), complDrive: r(p.respiratoryDriveFactor, 2), centralDrive: r(p.centralDrive, 3),
    patency: r(p.airwayPatency, 2), tofRatio: r(p.trainOfFourRatio, 2), muscle: r(p.respiratoryMuscleCapability, 2),
    propCe: r(p.propofolCe, 2), fentCe: r(p.fentanylCe, 2), remiCe: r(p.remifentanilCe, 2), midazCe: r(p.midazolamCe, 3), mac: r(p.macMultiple, 2),
    vco2: r(p.vco2MlMin, 0), ppeak: r(v.measuredPeakPressure, 0), shunt: r(p.shuntFraction, 2), svr: r(p.svrFactor, 2), vol: r(p.bloodVolumeFraction, 2),
    sedPatency: p.sedation && p.sedation.active ? r(p.sedation.patency, 2) : '', sedEffort: p.sedation && p.sedation.active ? r(p.sedation.effort, 2) : '',
  };
}

/** Step `seconds`, sampling every `every` seconds into `rows`. `R` may be running=false only. */
export function run(R, rows, seconds, { every = 10, label = '' } = {}) {
  for (let t = 0; t < seconds; t += every) { R.core.stepFor(Math.min(every, seconds - t)); R.simTime = R.core.simTime; rows.push(row(R, label)); }
}

export function csv(name, rows, dir = OUT) {
  if (!rows.length) return;
  mkdirSync(dir, { recursive: true });
  const keys = Object.keys(rows[0]);
  writeFileSync(join(dir, name), [keys.join(','), ...rows.map((q) => keys.map((k) => q[k]).join(','))].join('\n') + '\n');
  return join(dir, name);
}

export function table(rows, keys) {
  const head = '| ' + keys.join(' | ') + ' |', sep = '|' + keys.map(() => '---').join('|') + '|';
  return [head, sep, ...rows.map((q) => '| ' + keys.map((k) => q[k]).join(' | ') + ' |')].join('\n');
}

export function fileJSON(p) { return JSON.parse(readFileSync(`${REPO}/${p}`, 'utf8')); }
