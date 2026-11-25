# Crisis states: recovery, arrest, cooling, and the timed MH rule

Added 2026-11-23 on branch `pilot/crisis-mh`. Written by an AI; not reviewed by faculty. Tests: `test/crisis-recovery.test.js` (18), `test/crisis-drill.test.js` (29).

## What changed, and what did not

| Change | Where | Applies to |
|---|---|---|
| `ScenarioManager.crisisRecovery` (default **false**) | `sim/scenario/scenarioManager.js` | Switched on by `SimRunner.build`, so the classic console and the 3D room both get it. A bare `ScenarioManager` (the frozen C# parity fixtures, `test/parity.test.js`) is bit-for-bit unchanged |
| After "MH resolved" the machine keeps running until severity is 0 and the heat load is 0, then sets CO2 production, airway resistance and the heart-rate offset back to baseline exactly | `advanceMhRecovery` | `crisisRecovery` only. Before: CO2 production stayed 25 % above resting and the heat load stayed for good |
| After "Anaphylaxis resolved" SVR, shunt, airway resistance and the heart-rate offset return to baseline (lost volume stays lost) | `advanceAnaphylaxis` | `crisisRecovery` only |
| A "FAILURE" is a circulatory arrest: `patient.circulatoryArrest` | `arrest()`, `patientPhysiology.js`, `ventilatorSystem.js` | `crisisRecovery` only. Heart rate and pressure reach 0 within five seconds; the oximeter value is 0 with `pulseSignal: false`; end-tidal CO2 washes out toward 0 with a 15 s constant while ventilated. Before: HR 25, BP 25/12, SpO2 100, EtCO2 unchanged. There is no path back: resuscitation is not modeled |
| Cooling can be reached: `SimRunner.setActiveCooling(on)` | `ui/simRunner.js` | Lowers the MH heat load only. Never cools below baseline |
| Stopping the allergen can be reached: `SimRunner.stopSuspectedAllergen()` | `ui/simRunner.js` | The engine's existing +0.003/s recovery term for anaphylaxis |
| The snapshot carries `paco2`, `pao2`, `arrest`, `pulseSignal`; `SimRunner.crisisState()` reads the state machines | `ui/simRunner.js` | all |
| The timed, dose-dependent MH rule, `MH_PILOT_PROFILE` | `scenarioManager.js` | **Only** when `injectComplication('MalignantHyperthermia', { profile })` is called with a profile. The 3D room's drill does; the classic console does not, so its MH is the original rule (any dantrolene reverses it) plus the recovery and arrest fixes |
| With a profile, the heat load is added to the anesthetized temperature (`heatAddsToAnesthesia`) | `patientPhysiology.updateTemperature` | profile only. Without it the anesthetic temperature offset vanished the moment any heat load appeared: a half-degree jump in two minutes |

## The timed MH rule, number by number

Severity s runs 0 to 1. D is dantrolene's effect: 0 below an effect-site level of 0.3, 1 at 0.7 or more, linear between (the engine's unit: 1.0 is the level a 2.5 mg/kg bolus approaches; the effect site follows with ke0 0.3/min). With the vaporizer dial above zero D is multiplied by 0.4.

    ds/dt = 0.003 x (1 - D) - 0.005 x D        per second, held to 0..1
    CO2 production = resting x (1 + 2.5 s)     airway resistance x (1 + 0.4 s)     heart rate + 30 s
    heat load: + 0.004 x s C/s, - 0.0014 C/s while cooling, 0 to 6 C
    resolved when s < 0.1 after a peak of 0.2 or more; then s falls 0.001/s, heat falls 0.0003 C/s (plus cooling)
    arrest when s has been above 0.5 for 1,800 s

| Number | Label | Source or comparison (all read 2026-11-23) |
|---|---|---|
| Rise 0.003/s: full severity about 5 min after onset | engineering assumption, needs faculty judgement | "A reaction may become apparent within 10 min of exposure to triggering agents or the onset may be delayed for several hours" (Hopkins 2021, doi:10.1111/anae.15317) |
| CO2 production to 3.5 x resting | engineering assumption | No open source giving a multiple was found |
| Heat 1.2 C per 5 min at full severity | sourced (range) | "an increase in core temperature at a rate of 1–2 °C every five minutes" (Rosenberg 2015, doi:10.1186/s13023-015-0310-1) |
| Heat cap 6 C; heart rate +30; resistance +40 % | engineering assumption | none |
| Dantrolene threshold 0.3, full 0.7 | engineering assumption, needs faculty judgement | Anchors only: MHAUS "2.5 mg/kg"; FDA labels "minimum dose of 1 mg/kg"; European group "2 mg kg−1" |
| Effect x 0.4 with the agent on | engineering assumption, needs faculty judgement | none |
| Fall 0.005/s at full effect | engineering assumption, needs faculty judgement | "a further 1 mg.kg−1 every 5 min until treatment goals are reached" (Hopkins 2021) |
| Dantrolene elimination: about 87 min half-life (unchanged engine constant) | engineering assumption; differs from the labels | "between 4 to 8 hours" (Dantrium label, DailyMed setid 4df35098-8702-46be-ac67-30cfdf1aa570) |
| Cooling 0.0014 C/s = 2.5 C per 30 min | sourced, from volunteers | "core temperature decreased 2.5 +/- 0.4 degrees C" after 40 mL/kg of 4 C saline over 30 min (Rajek 2000, doi:10.1097/00000542-200009000-00010, abstract) |
| Passive heat loss 1 C per 55 min; last 0.1 of severity clears in under 2 min | engineering assumption, needs faculty judgement | none |
| Arrest 30 min after severity passes 0.5 | engineering assumption, needs faculty judgement | none |
| Arrest picture (0 pulse, 0 pressure, no oximeter signal, EtCO2 washing out) | engineering assumption | none |

## Timeline under the 'stores' CO2 rule (the room's rule)

76 kg adult, volume control 520 mL x 13, sevoflurane 2 %, ventilation unchanged, from `tools/crisis_probe.mjs malignant-hyperthermia untreated`:
heart rate +10 at 1.6 min after onset; end-tidal CO2 +5 at 2.3 min; peak pressure +3 at 3.8 min; end-tidal CO2 55 at 4.6 min; temperature +0.5 C at about 5 min and 39 C at about 12.7 min; arrest at 32.5 min.
The assumption stated: these times follow from the rise rate above and from the CO2 store of 55.6 mL/mmHg, which faculty have not reviewed (`docs/co2-kinetics.md`). Under the original `legacy` rule end-tidal CO2 would pass 50 within a minute of full severity.

## Not modeled

Rigidity and masseter spasm, potassium, pH, lactate, creatine kinase, arrhythmia, a rise in oxygen consumption, dantrolene mixing time, repeat episodes (recrudescence), cooling below baseline, resuscitation after arrest.
