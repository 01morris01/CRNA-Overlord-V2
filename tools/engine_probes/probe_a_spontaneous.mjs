// probe_a_spontaneous.mjs: what the engine does to a spontaneously breathing adult. READ-ONLY: nothing in the repo is changed.
// 70 kg / 170 cm / 45 y male, natural airway ("mask" state, manual mode), room air unless stated. CO2 rule 'stores'
// (the rule the 3D room uses) unless the scenario name says legacy. Sampled every 10 s into out/A_<name>.csv.
import { runnerFor, row, run, csv, table, r } from './lib.mjs';

const KEYS = ['t', 'label', 'rr', 'spontTV', 'mv', 'va', 'paco2', 'etco2', 'capno', 'spo2', 'fio2', 'spont', 'drugDrive', 'patency', 'bis', 'propCe', 'fentCe'];
const summary = [];
/** steps: [{ at, label, do(R) }]; total seconds. Returns rows. */
function scenario(name, opts, steps, total, { show = 60, keys = KEYS } = {}) {
  const R = runnerFor(opts), rows = [row(R, 'start')]; let t = 0, label = 'baseline';
  const sorted = [...steps].sort((a, b) => a.at - b.at);
  for (const st of [...sorted, { at: total, label: 'end', do: () => {} }]) { if (st.at > t) { run(R, rows, st.at - t, { every: 10, label }); t = st.at; } st.do(R); label = st.label; }
  csv(`A_${name}.csv`, rows);
  const apnea = rows.filter((q) => q.spont === 0).length * 10, first = rows.find((q) => q.spont === 0), back = first ? rows.find((q) => q.t > first.t && q.spont === 1) : null;
  const live = rows.slice(1), min = (k) => Math.min(...live.map((q) => q[k])), max = (k) => Math.max(...live.map((q) => q[k]));      // the 'start' row is before the first tick (MV not yet measured)
  summary.push({ scenario: name, minRR: r(min('rr'), 1), minMV: r(min('mv'), 2), apneaSec: apnea, apneaFrom: first ? first.t : '-', breathingAgainAt: back ? back.t : (first ? 'never' : '-'), maxPaCO2: r(max('paco2'), 1), endPaCO2: rows.at(-1).paco2, minSpO2: r(min('spo2'), 1), endSpO2: rows.at(-1).spo2, minPatency: min('patency'), maxPropCe: r(max('propCe'), 2), maxFentCe: r(max('fentCe'), 2) });
  console.log(`\n### ${name}\n` + table(rows.filter((q) => q.t % show === 0), keys));
  return rows;
}
const give = (drug, mg) => (R) => R.giveBolus(drug, mg);

// 1. untouched, 30 min (legacy and stores)
scenario('01_rest_stores', {}, [], 1800, { show: 300 });
scenario('02_rest_legacy', { co2: 'legacy' }, [], 1800, { show: 300 });
// 3. stepped propofol: 35 mg (0.5 mg/kg) every 2 min x 6 = 3 mg/kg, then 20 min recovery
scenario('03_propofol_stepped', {}, [0, 1, 2, 3, 4, 5].map((i) => ({ at: 60 + i * 120, label: `prop ${35 * (i + 1)} mg total`, do: give('Propofol', 35) })), 60 + 6 * 120 + 1200, { show: 120 });
// 4. propofol induction dose alone 2.5 mg/kg (175 mg), nobody ventilating, 20 min
scenario('04_propofol_175mg', {}, [{ at: 60, label: 'prop 175 mg', do: give('Propofol', 175) }], 60 + 1200, { show: 60 });
// 5. stepped fentanyl: 50 mcg every 2 min x 6 = 300 mcg, then 30 min recovery
scenario('05_fentanyl_stepped', {}, [0, 1, 2, 3, 4, 5].map((i) => ({ at: 60 + i * 120, label: `fent ${50 * (i + 1)} mcg total`, do: give('Fentanyl', 0.05) })), 60 + 6 * 120 + 1800, { show: 120 });
// 6. fentanyl 250 mcg then naloxone 0.04 mg x2 and 0.4 mg
scenario('06_fentanyl_naloxone', {}, [{ at: 60, label: 'fent 250 mcg', do: give('Fentanyl', 0.25) }, { at: 360, label: 'naloxone 0.04', do: give('Naloxone', 0.04) }, { at: 480, label: 'naloxone 0.04 again', do: give('Naloxone', 0.04) }, { at: 600, label: 'naloxone 0.4', do: give('Naloxone', 0.4) }], 1500, { show: 60 });
// 7. both: propofol 70 mg + fentanyl 100 mcg (sedation-range doses), 20 min
scenario('07_propofol70_fentanyl100', {}, [{ at: 60, label: 'prop 70 + fent 100', do: (R) => { R.giveBolus('Fentanyl', 0.1); R.giveBolus('Propofol', 70); } }], 60 + 1200, { show: 60 });
// 8. standard induction, nobody ventilating: fentanyl 100 mcg + propofol 140 mg (no relaxant), 20 min
scenario('08_induction_no_relaxant', {}, [{ at: 60, label: 'fent 100 + prop 140', do: (R) => { R.giveBolus('Fentanyl', 0.1); R.giveBolus('Propofol', 140); } }], 60 + 1200, { show: 60 });
// 9. midazolam 2 mg + fentanyl 100 mcg
scenario('09_midazolam2_fentanyl100', {}, [{ at: 60, label: 'midaz 2 + fent 100', do: (R) => { R.giveBolus('Midazolam', 2); R.giveBolus('Fentanyl', 0.1); } }], 60 + 1200, { show: 120 });
// 10. rocuronium 0.6 mg/kg alone (awake paralysis: the "rate stays ~14" lead), 60 min, then sugammadex 4 mg/kg at 20 min in a second run
const KN = ['t', 'label', 'rr', 'spontRR', 'spontTV', 'mv', 'va', 'paco2', 'spo2', 'spont', 'tofRatio', 'muscle', 'centralDrive'];
scenario('10_rocuronium_alone', {}, [{ at: 60, label: 'roc 42 mg', do: give('Rocuronium', 42) }], 60 + 3600, { show: 300, keys: KN });
scenario('11_rocuronium_sugammadex', {}, [{ at: 60, label: 'roc 42 mg', do: give('Rocuronium', 42) }, { at: 660, label: 'sugammadex 280 mg', do: give('Sugammadex', 280) }], 60 + 1500, { show: 120, keys: KN });
// 12. remifentanil: bolus 70 mcg then 0.1 mcg/kg/min for 10 min (PK is tracked; is there any effect?)
scenario('12_remifentanil', {}, [{ at: 60, label: 'remi 70 mcg + 0.42 mg/h', do: (R) => { R.giveBolus('Remifentanil', 0.07); R.startInfusion('Remifentanil', 0.42); } }, { at: 660, label: 'remi off', do: (R) => R.stopInfusion('Remifentanil') }], 60 + 900, { show: 120, keys: [...KEYS, 'remiCe'] });
// 13. CO2 response: triple CO2 production for 10 min; 14. hypoxic response: 50% shunt for 5 min
scenario('13_vco2_x3', {}, [{ at: 60, label: 'VCO2 x3', do: (R) => { R.p.vco2MlMin *= 3; } }], 60 + 600, { show: 120 });
scenario('14_shunt_50pct', {}, [{ at: 60, label: 'shunt 0.5', do: (R) => { R.p.shuntFraction = 0.5; } }], 60 + 300, { show: 60 });
// 15. obstruction: the only airway-patency change in the default engine is an injected laryngospasm
scenario('15_laryngospasm_awake', {}, [{ at: 60, label: 'laryngospasm', do: (R) => R.injectComplication('Laryngospasm') }, { at: 180, label: 'CPAP + jaw thrust', do: (R) => { R.s.recordStudentAction('CPAP'); R.s.recordStudentAction('JawThrust'); } }], 60 + 300, { show: 30, keys: [...KEYS, 'hr'] });
// 16. supplemental oxygen on the natural airway in the default engine: 2 and 4 L/min O2 (no device model)
scenario('16_o2_2Lmin_default', {}, [{ at: 60, label: 'O2 2 L/min', do: (R) => { R.v.o2FlowLPerMin = 2; } }, { at: 180, label: 'O2 2 + air 2', do: (R) => { R.v.airFlowLPerMin = 2; } }], 300, { show: 60 });
// 17. volatile by mask in a spontaneously breathing patient: sevoflurane 4% dial, O2 6 L/min
scenario('17_sevo_mask_spont', {}, [{ at: 60, label: 'sevo 4% dial O2 6', do: (R) => { R.setMachine({ o2FlowLPerMin: 6, airFlowLPerMin: 0, n2oFlowLPerMin: 0 }); R.setVolatile({ agent: 'Sevoflurane', dialPercent: 4 }); } }, { at: 960, label: 'sevo off', do: (R) => R.setVolatile({ agent: 'Sevoflurane', dialPercent: 0 }) }], 60 + 1800, { show: 180, keys: [...KEYS, 'mac'] });
// 18-21. EXPERIMENTAL sedation layer switched on (nothing in the product switches it on)
const KS = ['t', 'label', 'rr', 'spontTV', 'va', 'paco2', 'etco2', 'spo2', 'fio2', 'spont', 'drugDrive', 'sedEffort', 'sedPatency', 'bis', 'propCe', 'fentCe'];
scenario('18_EXP_rest', { sedation: true }, [], 1800, { show: 300, keys: KS });
scenario('19_EXP_propofol_175mg', { sedation: true }, [{ at: 60, label: 'prop 175 mg', do: give('Propofol', 175) }], 60 + 1200, { show: 60, keys: KS });
scenario('20_EXP_propofol70_fentanyl100_cannula2', { sedation: true }, [{ at: 0, label: 'cannula 2', do: (R) => R.setSupplementalO2('cannula', 2) }, { at: 60, label: 'prop 70 + fent 100', do: (R) => { R.giveBolus('Fentanyl', 0.1); R.giveBolus('Propofol', 70); } }, { at: 240, label: 'jaw thrust', do: (R) => R.setAirwayManeuver('jawThrust', true) }], 60 + 1200, { show: 60, keys: KS });
scenario('21_EXP_fentanyl_stepped', { sedation: true }, [0, 1, 2, 3, 4, 5].map((i) => ({ at: 60 + i * 120, label: `fent ${50 * (i + 1)} mcg total`, do: give('Fentanyl', 0.05) })), 60 + 6 * 120 + 1800, { show: 120, keys: KS });

console.log('\n## Summary\n' + table(summary, Object.keys(summary[0])));
csv('A_summary.csv', summary);
