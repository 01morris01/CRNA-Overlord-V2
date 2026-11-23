// probe_d_crises.mjs: every complication the engine can start, untreated and treated, as the monitors would see it. READ-ONLY.
// Driven through SimRunner (the only surface the classic console and the 3D room use). Where a treatment exists only on the
// ScenarioManager's own action path (not reachable from SimRunner or any UI), the run says so in its name ("scenario-path only").
import { SimRunner, csv, table, r } from './lib.mjs';
const W = 70;
function base(kind, co2 = 'stores') {
  const R = new SimRunner(); R.applyConfig({ weightKg: W, heightCm: 170, ageYears: 45, sex: 'Male' }); R.v.co2Kinetics = co2;
  if (kind === 'ga') {            // induced, intubated, ventilated 500 x 12, sevoflurane 2 %, FiO2 about 0.6
    R.setMachine({ o2FlowLPerMin: 10, airFlowLPerMin: 0, n2oFlowLPerMin: 0 }); R.core.stepFor(180);
    R.giveBolus('Fentanyl', 0.1); R.giveBolus('Propofol', 140); R.giveBolus('Rocuronium', 42); R.core.stepFor(90);
    R.setAirwayDevice('intubated'); R.setVentMode(1); R.setMachine({ setTidalVolume: 500, setRespiratoryRate: 12, setPeep: 5, o2FlowLPerMin: 1, airFlowLPerMin: 1 }); R.setVolatile({ agent: 'Sevoflurane', dialPercent: 2 });
    R.core.stepFor(900);
  } else if (kind === 'awake') { R.v.o2FlowLPerMin = 0; R.core.stepFor(120); }
  else if (kind === 'awake_fentanyl') { R.v.o2FlowLPerMin = 0; R.giveBolus('Fentanyl', 0.1); R.core.stepFor(300); }
  else if (kind === 'emerging_mask') {   // light plane on a mask after a small propofol dose: the setting the console allows laryngospasm in
    R.setMachine({ o2FlowLPerMin: 6, airFlowLPerMin: 0, n2oFlowLPerMin: 0 }); R.giveBolus('Propofol', 40); R.core.stepFor(240); }
  return R;
}
const snapRow = (R, t, label) => { const s = R.snapshot(), p = R.p; return { t, label, hr: r(s.hr, 0), sbp: r(s.sbp, 0), dbp: r(s.dbp, 0), map: r(s.map, 0), spo2: r(s.spo2, 0), etco2: r(s.etco2, 0), capno: s.capnogramPresent ? 1 : 0, rr: r(s.rr, 0), temp: r(s.temp, 1), ppeak: r(s.ppeak, 0), mv: r(s.mv, 1), rhythm: s.derivedRhythm, bis: r(s.bis, 0),
  svr: r(s.svr, 2), vol: r(s.vol, 2), shunt: r(s.shunt, 2), airwayRes: r(s.airwayRes, 2), patency: r(p.airwayPatency, 2), respDrive: r(s.respDrive, 2), heat: r(s.heat, 2), vco2: r(s.vco2, 0), lidoPlasma: r(s.lidocainePlasmaTotalMcgMl, 1), active: R.activeComplications().join('+') || '-' }; };
const summary = [];
function crisis(name, kind, inject, treat, { minutes = 20, show = 60, keys, co2 = 'stores' } = {}) {
  const R = base(kind, co2), rows = [snapRow(R, 0, 'before')], t0log = R.s.eventLog.length; inject(R);
  const cues = {}, mark = (k, cond, t) => { if (cond && cues[k] === undefined) cues[k] = t; };
  const pending = [...(treat || [])].sort((a, b) => a.at - b.at); let label = 'crisis';
  for (let t = 10; t <= minutes * 60; t += 10) {
    while (pending.length && pending[0].at <= t - 10) { const st = pending.shift(); st.do(R); label = st.label; }
    R.core.stepFor(10); const q = snapRow(R, t, label); rows.push(q);
    mark('HR>100', q.hr > 100, t); mark('HR<50', q.hr < 50, t); mark('SBP<90', q.sbp < 90, t); mark('MAP<60', q.map < 60, t); mark('SpO2<92', q.spo2 < 92, t); mark('EtCO2>50', q.etco2 > 50, t); mark('EtCO2>60', q.etco2 > 60, t); mark('Temp>38', q.temp > 38, t); mark('Temp>39', q.temp > 39, t); mark('Ppeak>30', q.ppeak > 30, t); mark('rhythm!=sinus', q.rhythm !== 'sinus', t); mark('HR<30 (arrest)', q.hr < 30, t);
  }
  csv(`D_${name}.csv`, rows);
  const log = [...new Set(R.s.eventLog.slice(t0log).filter((l) => !/Prompt:/.test(l)).map((l) => l.replace(/^\[\d\d:\d\d\] /, '')))];      // repeated lines (the failure line is written every tick) are shown once
  const end = rows.at(-1);
  summary.push({ run: name, before: `HR ${rows[0].hr} BP ${rows[0].sbp}/${rows[0].dbp} SpO2 ${rows[0].spo2} EtCO2 ${rows[0].etco2} T ${rows[0].temp} Ppeak ${rows[0].ppeak}`, cuesFirstSeenAtSec: Object.entries(cues).map(([k, v]) => `${k}@${v}`).join(' ') || 'none', engineLog: log.join(' | ').slice(0, 260) || '-', end: `HR ${end.hr} BP ${end.sbp}/${end.dbp} SpO2 ${end.spo2} EtCO2 ${end.etco2} T ${end.temp} Ppeak ${end.ppeak}`, stillActiveAtEnd: end.active });
  console.log(`\n### ${name}\n` + table(rows.filter((q) => q.t % show === 0), keys || ['t', 'label', 'hr', 'sbp', 'dbp', 'spo2', 'etco2', 'rr', 'temp', 'ppeak', 'mv', 'rhythm', 'active']));
}
const inj = (type, onset) => (R) => R.injectComplication(type, onset ? { onset } : {});
const bolus = (d, mg) => (R) => R.giveBolus(d, mg);
const K_MH = ['t', 'label', 'hr', 'sbp', 'spo2', 'etco2', 'temp', 'ppeak', 'vco2', 'heat', 'active'];
// ---- malignant hyperthermia
crisis('MH_realistic_untreated', 'ga', inj('MalignantHyperthermia'), null, { minutes: 40, show: 120, keys: K_MH });
crisis('MH_realistic_untreated_LEGACY_CO2_rule', 'ga', inj('MalignantHyperthermia'), null, { minutes: 20, show: 120, keys: K_MH, co2: 'legacy' });
crisis('MH_instant_untreated', 'ga', inj('MalignantHyperthermia', 'instant'), null, { minutes: 35, show: 120, keys: K_MH });
crisis('MH_realistic_treated_at_6min_volatile_off_dantrolene_hypervent', 'ga', inj('MalignantHyperthermia'), [{ at: 360, label: 'sevo off + dantrolene 2.5 mg/kg + RR 20 + O2 10', do: (R) => { R.setVolatile({ agent: 'Sevoflurane', dialPercent: 0 }); R.giveBolus('Dantrolene', 2.5 * W); R.setMachine({ setRespiratoryRate: 20, o2FlowLPerMin: 10, airFlowLPerMin: 0 }); } }], { minutes: 40, show: 120, keys: K_MH });
crisis('MH_treated_dantrolene_only_volatile_left_on', 'ga', inj('MalignantHyperthermia'), [{ at: 360, label: 'dantrolene only', do: bolus('Dantrolene', 2.5 * W) }], { minutes: 30, show: 120, keys: K_MH });
crisis('MH_treated_volatile_off_only', 'ga', inj('MalignantHyperthermia'), [{ at: 360, label: 'sevo off only', do: (R) => R.setVolatile({ agent: 'Sevoflurane', dialPercent: 0 }) }], { minutes: 30, show: 180, keys: K_MH });
crisis('MH_treated_plus_cooling_scenario-path-only', 'ga', inj('MalignantHyperthermia'), [{ at: 360, label: 'sevo off + dantrolene', do: (R) => { R.setVolatile({ agent: 'Sevoflurane', dialPercent: 0 }); R.giveBolus('Dantrolene', 2.5 * W); } }, { at: 420, label: '+ cooling (scenario path)', do: (R) => R.s.recordStudentAction('ActiveCooling') }, { at: 480, label: '+ cooling again', do: (R) => R.s.recordStudentAction('ActiveCooling') }], { minutes: 30, show: 120, keys: K_MH });
// ---- anaphylaxis
const K_AN = ['t', 'label', 'hr', 'sbp', 'dbp', 'spo2', 'etco2', 'ppeak', 'svr', 'vol', 'shunt', 'active'];
crisis('Anaphylaxis_realistic_untreated', 'ga', inj('Anaphylaxis'), null, { minutes: 15, show: 60, keys: K_AN });
crisis('Anaphylaxis_treated_at_3min_epi_50mcg_x2_fluid', 'ga', inj('Anaphylaxis'), [{ at: 180, label: 'epi 50 mcg + LR 1 L', do: (R) => { R.giveBolus('Epinephrine', 0.05); R.giveFluid({ type: 'LR', volumeMl: 1000, overMin: 10 }); } }, { at: 300, label: 'epi 50 mcg again', do: bolus('Epinephrine', 0.05) }], { minutes: 15, show: 60, keys: K_AN });
crisis('Anaphylaxis_treated_at_60s_epi_50mcg_x2_fluid', 'ga', inj('Anaphylaxis'), [{ at: 60, label: 'epi 50 mcg + LR 1 L', do: (R) => { R.giveBolus('Epinephrine', 0.05); R.giveFluid({ type: 'LR', volumeMl: 1000, overMin: 10 }); } }, { at: 180, label: 'epi 50 mcg again', do: bolus('Epinephrine', 0.05) }], { minutes: 15, show: 60, keys: K_AN });
crisis('Anaphylaxis_treated_epi_10mcg_only', 'ga', inj('Anaphylaxis'), [{ at: 180, label: 'epi 10 mcg', do: bolus('Epinephrine', 0.01) }], { minutes: 15, show: 60, keys: K_AN });
// ---- bronchospasm
const K_BR = ['t', 'label', 'hr', 'sbp', 'spo2', 'etco2', 'ppeak', 'mv', 'airwayRes', 'shunt', 'active'];
crisis('Bronchospasm_realistic_untreated', 'ga', inj('Bronchospasm'), null, { minutes: 15, show: 60, keys: K_BR });
crisis('Bronchospasm_treated_at_3min_albuterol', 'ga', inj('Bronchospasm'), [{ at: 180, label: 'albuterol 0.72 mg', do: bolus('Albuterol', 0.72) }], { minutes: 15, show: 60, keys: K_BR });
crisis('Bronchospasm_treated_at_3min_deepen_sevo_3pct', 'ga', inj('Bronchospasm'), [{ at: 180, label: 'sevo 3 %', do: (R) => R.setVolatile({ agent: 'Sevoflurane', dialPercent: 3 }) }], { minutes: 15, show: 60, keys: K_BR });
// ---- laryngospasm
const K_LS = ['t', 'label', 'hr', 'sbp', 'spo2', 'etco2', 'capno', 'rr', 'mv', 'patency', 'active'];
crisis('Laryngospasm_untreated', 'emerging_mask', inj('Laryngospasm'), null, { minutes: 6, show: 30, keys: K_LS });
crisis('Laryngospasm_treated_at_60s_sux_20mg', 'emerging_mask', inj('Laryngospasm'), [{ at: 60, label: 'sux 20 mg', do: bolus('Succinylcholine', 20) }], { minutes: 8, show: 30, keys: K_LS });
crisis('Laryngospasm_treated_at_60s_propofol_50mg', 'emerging_mask', inj('Laryngospasm'), [{ at: 60, label: 'propofol 50 mg', do: bolus('Propofol', 50) }], { minutes: 6, show: 30, keys: K_LS });
crisis('Laryngospasm_treated_CPAP_jaw_scenario-path-only', 'emerging_mask', inj('Laryngospasm'), [{ at: 60, label: 'CPAP + jaw thrust (scenario path)', do: (R) => { R.s.recordStudentAction('CPAP'); R.s.recordStudentAction('JawThrust'); } }], { minutes: 4, show: 30, keys: K_LS });
// ---- high spinal
const K_HS = ['t', 'label', 'hr', 'sbp', 'dbp', 'spo2', 'rr', 'etco2', 'svr', 'respDrive', 'active'];
crisis('HighSpinal_realistic_untreated', 'awake', inj('HighSpinal'), null, { minutes: 16, show: 60, keys: K_HS });
crisis('HighSpinal_instant_untreated', 'awake', inj('HighSpinal', 'instant'), null, { minutes: 14, show: 60, keys: K_HS });
crisis('HighSpinal_treated_at_2min_phenylephrine_100mcg', 'awake', inj('HighSpinal'), [{ at: 120, label: 'phenylephrine 100 mcg', do: bolus('Phenylephrine', 0.1) }], { minutes: 10, show: 60, keys: K_HS });
crisis('HighSpinal_treated_at_2min_ephedrine_10mg', 'awake', inj('HighSpinal'), [{ at: 120, label: 'ephedrine 10 mg', do: bolus('Ephedrine', 10) }], { minutes: 10, show: 60, keys: K_HS });
// ---- LAST
const K_LA = ['t', 'label', 'hr', 'sbp', 'dbp', 'spo2', 'rr', 'rhythm', 'lidoPlasma', 'bis'];
crisis('LAST_untreated', 'awake', inj('LocalAnestheticToxicity'), null, { minutes: 30, show: 120, keys: K_LA });
crisis('LAST_treated_at_2min_lipid_bolus_infusion', 'awake', inj('LocalAnestheticToxicity'), [{ at: 120, label: 'lipid 1.5 mL/kg + infusion', do: (R) => { R.giveLipidEmulsionBolus(); R.startLipidEmulsionInfusion(); } }], { minutes: 20, show: 60, keys: K_LA });
// ---- hemorrhage
const K_HE = ['t', 'label', 'hr', 'sbp', 'dbp', 'map', 'spo2', 'etco2', 'vol', 'svr', 'active'];
crisis('Hemorrhage_untreated', 'ga', inj('Hemorrhage'), null, { minutes: 12, show: 60, keys: K_HE });
crisis('Hemorrhage_fluids_and_blood_only', 'ga', inj('Hemorrhage'), [{ at: 180, label: 'LR 1 L over 5 min', do: (R) => R.giveFluid({ type: 'LR', volumeMl: 1000, overMin: 5 }) }, { at: 360, label: 'PRBC 2 x 350 mL', do: (R) => R.giveFluid({ type: 'PRBC', volumeMl: 700, overMin: 5 }) }], { minutes: 25, show: 120, keys: K_HE });
crisis('Hemorrhage_control_scenario-path-only_then_fluids', 'ga', inj('Hemorrhage'), [{ at: 180, label: 'bleeding controlled (scenario path) + LR 1 L', do: (R) => { R.s.recordStudentAction('ControlBleeding'); R.giveFluid({ type: 'LR', volumeMl: 1000, overMin: 5 }); } }, { at: 480, label: 'PRBC 700 mL', do: (R) => R.giveFluid({ type: 'PRBC', volumeMl: 700, overMin: 5 }) }], { minutes: 25, show: 120, keys: K_HE });
// ---- opioid respiratory depression (the scripted complication, separate from the drug's own effect)
const K_OP = ['t', 'label', 'hr', 'sbp', 'spo2', 'etco2', 'capno', 'rr', 'mv', 'respDrive', 'active'];
crisis('OpioidRespDepression_untreated', 'awake_fentanyl', inj('OpioidRespDepression'), null, { minutes: 10, show: 60, keys: K_OP });
crisis('OpioidRespDepression_naloxone_40mcg_x3', 'awake_fentanyl', inj('OpioidRespDepression'), [0, 1, 2].map((i) => ({ at: 120 + i * 120, label: `naloxone ${40 * (i + 1)} mcg total`, do: bolus('Naloxone', 0.04) })), { minutes: 12, show: 60, keys: K_OP });
crisis('OpioidRespDepression_naloxone_400mcg_at_once', 'awake_fentanyl', inj('OpioidRespDepression'), [{ at: 120, label: 'naloxone 0.4 mg', do: bolus('Naloxone', 0.4) }], { minutes: 10, show: 60, keys: K_OP });
// ---- static driver sets with no state machine
crisis('TensionPneumothorax_no_treatment_exists', 'ga', inj('TensionPneumothorax'), null, { minutes: 5, show: 60, keys: ['t', 'label', 'hr', 'sbp', 'spo2', 'etco2', 'ppeak', 'shunt', 'svr', 'active'] });
crisis('VentricularFibrillation_no_treatment_exists', 'ga', inj('VentricularFibrillation'), null, { minutes: 3, show: 30, keys: ['t', 'label', 'hr', 'sbp', 'spo2', 'etco2', 'capno', 'rhythm', 'active'] });
console.log('\n## Summary\n' + table(summary, Object.keys(summary[0]))); csv('D_summary.csv', summary);
