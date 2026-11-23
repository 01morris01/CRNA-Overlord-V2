// probe_a_dose_sweep.mjs: single IV boluses in an awake 70 kg adult on the natural airway, nobody ventilating, 30 min each.
// Answers: which drugs and doses ever reduce the rate, and which ever reach the engine's "not breathing" state (rate < 2/min).
// Default engine (CO2 'stores' as the 3D room uses) and, separately, the experimental sedation layer. READ-ONLY.
import { runnerFor, row, csv, table, r } from './lib.mjs';

function one(name, opts, doses, { o2 = false } = {}) {
  const R = runnerFor(opts); if (o2) { R.v.o2FlowLPerMin = 10; }
  R.core.stepFor(60); for (const [d, mg] of doses) R.giveBolus(d, mg);
  let minRR = 99, minDrive = 9, apnea = 0, firstApnea = null, back8 = null, minSpO2 = 100, maxPaCO2 = 0, maxProp = 0, maxFent = 0, maxMid = 0, t90 = null, sawLow = false;
  for (let t = 1; t <= 1800; t++) { R.core.stepFor(1); const p = R.p;
    minRR = Math.min(minRR, p.respiratoryRate); minDrive = Math.min(minDrive, p._rrModifier); minSpO2 = Math.min(minSpO2, p.spO2); maxPaCO2 = Math.max(maxPaCO2, p.paCO2);
    maxProp = Math.max(maxProp, p.propofolCe); maxFent = Math.max(maxFent, p.fentanylCe); maxMid = Math.max(maxMid, p.midazolamCe);
    if (!p.isBreathingSpontaneously) { apnea++; firstApnea ??= t; }
    if (p.respiratoryRate < 8) sawLow = true; else if (sawLow && back8 === null) back8 = t;
    if (t90 === null && p.spO2 < 90) t90 = t; }
  return { run: name, model: opts.sedation ? 'experimental' : 'default', air: o2 ? 'O2 10 L/min' : 'room air', peakPropCe: r(maxProp, 2), peakFentCe: r(maxFent, 2), peakMidazCe: r(maxMid, 3), minDrive: r(minDrive, 2), minRR: r(minRR, 1), apneaSec: apnea, apneaStartsAt: firstApnea ?? '-', rrBackTo8At: sawLow ? (back8 ?? '>1800') : 'never below 8', secToSpO2under90: t90 ?? 'never', minSpO2: r(minSpO2, 0), maxPaCO2: r(maxPaCO2, 0) };
}
const W = 70, out = [];
const sets = [
  ...[1, 2, 2.5, 4, 6, 10].map((k) => [`propofol ${k} mg/kg`, [['Propofol', k * W]]]),
  ...[100, 250, 500, 750, 1000, 1500].map((m) => [`fentanyl ${m} mcg`, [['Fentanyl', m / 1000]]]),
  ...[2, 5, 10].map((m) => [`midazolam ${m} mg`, [['Midazolam', m]]]),
  ['propofol 2 mg/kg + fentanyl 100 mcg', [['Fentanyl', 0.1], ['Propofol', 2 * W]]],
  ['propofol 2 mg/kg + fentanyl 250 mcg', [['Fentanyl', 0.25], ['Propofol', 2 * W]]],
  ['propofol 2 mg/kg + fentanyl 100 mcg + midazolam 2 mg', [['Midazolam', 2], ['Fentanyl', 0.1], ['Propofol', 2 * W]]],
  ['propofol 1 mg/kg + fentanyl 50 mcg (sedation range)', [['Fentanyl', 0.05], ['Propofol', 1 * W]]],
  ['etomidate 0.3 mg/kg', [['Etomidate', 0.3 * W]]], ['ketamine 2 mg/kg', [['Ketamine', 2 * W]]],
  ['remifentanil 1 mcg/kg', [['Remifentanil', 0.07]]], ['remifentanil 5 mcg/kg', [['Remifentanil', 0.35]]],
  ['succinylcholine 1 mg/kg', [['Succinylcholine', W]]], ['rocuronium 0.6 mg/kg', [['Rocuronium', 0.6 * W]]],
];
for (const [name, doses] of sets) out.push(one(name, {}, doses));
for (const [name, doses] of sets.filter(([n]) => /propofol 2\.5|propofol 2 mg\/kg \+ fentanyl 100 mcg$|fentanyl 500/.test(n))) out.push(one(name, {}, doses, { o2: true }));
for (const [name, doses] of sets.filter(([n]) => /propofol|fentanyl|midazolam/.test(n) && !/remi/.test(n))) out.push(one(name, { sedation: true }, doses));
// the drug floor is 0.1 x baseline rate and "not breathing" is rate < 2/min, so the same dose never reaches apnea when the baseline rate is 20 or more
for (const rr of [14, 19, 20, 24]) { const o = one(`fentanyl 1000 mcg, baseline RR ${rr}`, { baselineRR: rr }, [['Fentanyl', 1]]); out.push(o); }
console.log(table(out, Object.keys(out[0]))); csv('A_dose_sweep.csv', out);
