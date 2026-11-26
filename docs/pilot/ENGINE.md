# Engine trace: what the anesthesia engine computes today

Read-only audit of this repository, branch `overlord/integration` at `39ea409` (working tree clean before and after).
Date of the runs: 2026-11-22. Nothing in the repository was changed or committed.

This document reports software behaviour: what the code does and what a run shows. It does not say what is clinically right.
Where a clinical source would be needed, the question is written out for a reviewer instead.

**Labels used for every model assumption**

- **sourced**: the repository itself cites where the value or rule comes from (the citation is quoted).
- **engineering assumption**: a value chosen to make the model behave, with no citation in the repository.
- **needs faculty judgement**: a choice the repository itself hands to faculty, or one that changes what a learner is taught.

**How to re-run everything here**

```
cd tools/engine_probes
node probe_a_spontaneous.mjs      # 21 scenarios  -> out/A_*.csv, out/A_report.md
node probe_a_dose_sweep.mjs       # single boluses -> out/A_dose_sweep.csv
node probe_b_co2.mjs              # CO2 inputs, resting offset, 3 worked cases -> co2/*.csv, out/B_*.csv
node probe_b_world_path.mjs       # the 3D room's own case layer -> out/B_world_monitor_path.csv
node probe_d_crises.mjs           # 32 crisis runs -> out/D_*.csv, out/D_report.md
node probe_f_weight.mjs           # the 20 kg limit -> out/F_*.csv, out/F_report.md
```

The probes import the engine from the repository by path (`OVERLORD_REPO` overrides it) and write only inside this folder.
The engine is deterministic for a seed, so the numbers below reproduce exactly.

Engine suite today (`cd crisis-sim && npx vitest run`): 50 files, 1,292 tests, **1,290 pass, 2 fail**. Both failures are
`test/pwa-contract.test.js` (service-worker cache strings). Nine of the passing tests are expected failures (`it.fails`), listed in section H.

---

## Summary table

| | Status | Smallest next step | Effort |
|---|---|---|---|
| **A. Spontaneous ventilation** | **Partly.** Rate, tidal volume, minute and alveolar ventilation, drug depression of rate, apnea, recovery and CO2/O2 coupling all run in the default engine. Absent in the default engine: propofol-alone apnea, any fall in tidal volume with drugs, airway obstruction, a CO2 or hypoxic response, open oxygen devices, any remifentanil effect. An experimental layer that adds most of these is merged, tested, and switched on by nothing. | Wire the existing switch (`SimRunner.setSedationModel`, `setSupplementalO2`, `setAirwayManeuver`, `setPatientPosition`) into a `sedation` case kind in `world/js/cases.js`, labelled experimental. Faculty review of its 21 unsourced parameters is a separate, larger item. | M (wiring), L (review and calibration) |
| **B. CO2 path** | **Partly.** Production, dead space, alveolar ventilation, PaCO2 and EtCO2 are computed and reach the monitor number and trace. PaCO2 itself is not published. The debrief holds no CO2 value. Two calibration problems are reproduced (below). | Put PaCO2 and the peak/last EtCO2 into the snapshot and debrief; stop the capnogram clipping at 50 mmHg. The calibration choices are faculty's. | S (display), needs faculty (calibration) |
| **C. Recorded-only choices** | 27 room actions and 6 decisions change the record and nothing else (list below). | Say "recorded, not simulated" on each one in the step list and the debrief, or wire them one at a time. | S (label), M to L (wire) |
| **D. Crises** | **Partly.** Ten complication types can be started; eight have a state machine with treatment and recovery (seven in the scenario manager, LAST in the lidocaine system) and two are static presets. None is wired to a 3D case. Non-drug treatments (cooling, stopping the allergen, CPAP and jaw thrust, bleeding control) cannot be reached through `SimRunner` at all. | Malignant hyperthermia first (reasons in D). Add one `SimRunner` call for cooling, a trigger rule in `cases.js`, and a debrief block. | M |
| **E. Regional and neuraxial** | **Partly, engine only.** Lidocaine by infiltration, peripheral and epidural routes, with systemic absorption, a 0 to 1 block magnitude, epidural sympathectomy, LAST staging and lipid rescue. "High spinal" is a scripted fall in tone not linked to any drug or level. Absent: a spinal route, a block level, any other local anesthetic, any 3D case. | No small step gives a neuraxial case. The smallest honest one is an epidural lidocaine case in the classic console, which already has the controls. | L for 3D |
| **F. Under 20 kg** | **The limit is not in the engine.** It is a form range in the classic console and a flag in the schedule data. The engine and the loader the 3D room uses accept 0.1 to 500 kg. Two children (22.4 kg, 26 kg) and a 15-year-old are runnable in the 3D room today on adult-scaled rules. | Enforce the range inside `createCase` and `loadRubricScenario`, and add an explicit "validated for" flag by age as well as weight. | S (guard), needs faculty (what counts as validated) |
| **G. Hands and ultrasound** | **Hands: works as an interaction layer** (pick up, place, press and hold) with no visible hand. **Ultrasound: recorded clips with a segmentation overlay.** No probe model, no probe input, no image that changes with a probe. Clip, sample and model licences are not stated anywhere in the repository. | Record the source and licence of the ultrasound clips, sample frames and ONNX models before building on them. | S (provenance), L (probe-driven image) |

**Recommended first crisis: malignant hyperthermia.** See D.

---

## A. Spontaneous ventilation

### A.1 State variables that exist

All in `crisis-sim/sim/patientPhysiology.js` unless noted. "Published" means present in `SimRunner.snapshot()` (`crisis-sim/ui/simRunner.js:1237-1332`), which is all a room can read.

| Quantity | Where | Rule | Published |
|---|---|---|---|
| Central drive | `:213-217` | forced apnea (0 or 1) x drug depression x complication drive x procedural apnea (0 or 1) | `centralDrive` |
| Drug depression of drive | `:312-373`, read at `:209` | `_rrModifier`, starts at 1, each drug subtracts (table A.2), floored at 0.1 (`:372`) | `drugDepressionContribution` |
| Complication drive | `:49`, set by scenario manager | `respiratoryDriveFactor`: 0.6 in a high spinal above 70 % severity (`scenarioManager.js:710`), 1 to 0.2 in scripted opioid depression (`:802`) | `respDrive`, `complicationDriveContribution` |
| Respiratory rate | `:423-438` | target = baseline rate x drug depression x complication drive, clamped 0 to 40, approached with `Lerp(dt x 0.5)` | `rr`, `spontaneousRR` |
| "Breathing" flag | `:436-437` | true when rate >= 2 /min and muscle capability > 0.01 and no forced or procedural apnea | `spont` |
| Tidal volume | `:225-228`; display copy `ventilatorSystem.js:256-259` | 7 mL/kg of total weight x muscle capability. Not reduced by any drug. The displayed value adds +/-20 mL of noise every tick | `spontaneousTV`, `tv` |
| Muscle capability | `:155-157` | train-of-four ratio / 0.9, clamped 0 to 1 | `respiratoryMuscleCapability` |
| Minute ventilation | `:230-232`; `ventilatorSystem.js:260` | rate x tidal volume | `spontaneousMV`, `mv` |
| Alveolar ventilation | `:467-488` | (tidal volume - dead space) x rate x airway patency; dead space max(60, 2.2 mL/kg total weight) | **not published** |
| Airway patency | `:59` | 1 unless a laryngospasm is injected (0.05, 0.35) (`scenarioManager.js:656, 823, 838`). No other code writes it | **not published** |
| Capnogram present | `:239` | minute ventilation > 0.3 L/min | `capnogramPresent` |
| Apnea threshold for CO2 | none | does not exist | |
| CO2 response of breathing | none in the default engine | PaCO2 is not an input to rate or volume (`:431-434`) | |
| Hypoxic response | none | PaO2 and SpO2 feed nothing but the SpO2 number (`:497-503`) | |
| Attribution of inadequate ventilation | `:243-268` | names the dominant cause: forced apnea, intubation attempt, NMB, drug depression, complication | in the debrief object |

Experimental layer only (`crisis-sim/sim/sedationExperimental.js`, off unless `SimRunner.setSedationModel('experimental')` is called, `simRunner.js:1839`): drive floor 0, a propofol drive-loss curve (`:175-180`), a CO2 term (`:201-209`), upper-airway obstruction from BIS and risk factors relieved by chin lift, jaw thrust, oral or nasal airway and position (`:211-219`), tidal volume and dead space on ideal body weight with shallowing (`:230-231`), nasal cannula FiO2 by flow (`:195-199`), an oxygen mass balance (`patientPhysiology.js:458-465`).
**No file outside the tests calls `setSedationModel`** (grep over `*.js`, `*.html`, `*.mjs`, `*.py`); `world/js/periop.js:195` only checks whether it happens to be on.

### A.2 What depresses breathing, and by what function

Default engine, `patientPhysiology.js:312-373`. `e` is the clamped fraction shown; each term is subtracted from 1.

| Agent | Function of effect-site concentration | Largest loss | Lines | Label |
|---|---|---|---|---|
| Propofol | `clamp01(Ce / 4) x 0.6` | 0.6 (rate never below 40 % of baseline from propofol alone) | `:315-324` | engineering assumption. `sedationExperimental.js:31` records these coefficients as "ported from the Unity trainer without a verified literature anchor" |
| Fentanyl | `clamp01(Ce / 1.2) x 1.1`, multiplied by `1 - clamp01(naloxoneCe / 0.8)` | 1.1 (reaches the floor) | `:325-337` | engineering assumption |
| Midazolam | `clamp01(Ce / 0.2) x 0.3` | 0.3 | `:338-343` | engineering assumption |
| Volatile | `MAC multiple x 0.4`, not clamped | grows with MAC | `:344-348` | engineering assumption |
| Etomidate | `clamp01(Ce / 4) x 0.55` (propofol-equivalent units) | 0.55 | `:353-358` | engineering assumption |
| Ketamine | `clamp01(Ce / 3) x 0.15` | 0.15 | `:359-365` | engineering assumption |
| Remifentanil | **none.** Plasma and effect-site concentrations are computed (`drugSystem.js:384-433`, Minto 1997, **sourced** at `drugSystem.js:7-11`) and copied to the patient (`:126-128`), and nothing reads them | 0 | | |
| Neuromuscular block | not through drive: tidal volume x muscle capability; the flag goes false at capability <= 0.01. Rate is untouched | | `:155-157`, `:225-228`, `:437` | rocuronium curve "calibrated to the labeled 0.6 mg/kg adult onset and clinical-duration anchors" (`neuromuscularModel.js:11-12`): **sourced** to the label, Hill constants engineering |
| CO2, oxygen | no effect on drive | | | |
| Interaction | the terms add. There is no propofol-opioid interaction term for breathing, though BIS has one (`:513-522`) | | | |

The drugs add, the sum is floored at 0.1, and "not breathing" is a rate under 2 a minute. So the default engine **does** reach apnea from drugs when 0.1 x baseline rate is under 2, that is when the baseline rate is under 20. The comment at `patientPhysiology.js:371` ("The engine never lets drugs stop breathing") is not what the code does.

### A.3 Probe results

70 kg, 170 cm, 45-year-old man, natural airway, room air, nobody ventilating, CO2 rule `stores` (the rule the 3D room uses). Full time series in `probes/out/A_*.csv`; 30 minutes each.

**Single boluses (`probes/out/A_dose_sweep.csv`)**

| Bolus | Model | Peak Ce | Lowest drive | Lowest rate | Seconds "not breathing" | Rate back to 8 at (s) | Seconds to SpO2 < 90 | Lowest SpO2 | Highest PaCO2 |
|---|---|---|---|---|---|---|---|---|---|
| propofol 1 mg/kg | default | 1.74 | 0.74 | 10.3 | 0 | never below 8 | never | 97 | 43 |
| propofol 2 mg/kg | default | 3.48 | 0.48 | 6.7 | 0 | 406 | never | 91 | 50 |
| propofol 2.5 mg/kg | default | 4.35 | 0.40 | 5.6 | **0** | 559 | 174 | 54 | 53 |
| propofol 10 mg/kg | default | 17.4 | 0.40 | 5.6 | **0** | >1800 | 112 | 1 | 72 |
| fentanyl 100 mcg | default | 0.24 | 0.78 | 10.9 | 0 | never below 8 | never | 97 | 43 |
| fentanyl 250 mcg | default | 0.60 | 0.45 | 6.3 | 0 | 745 | 246 | 81 | 55 |
| fentanyl 500 mcg | default | 1.21 | 0.10 | 1.4 | **656** (from 89 s) | 1684 | 95 | 1 | 90 |
| fentanyl 1000 mcg | default | 2.41 | 0.10 | 1.4 | **1652** | >1800 | 60 | 1 | 140 |
| fentanyl 1000 mcg, baseline rate 20 | default | 2.41 | 0.10 | 2.0 | **0** | >1800 | 72 | 1 | 109 |
| midazolam 2 / 5 / 10 mg | default | 0.18 / 0.44 / 0.88 | 0.74 / 0.70 / 0.70 | 10.3 / 9.8 / 9.8 | 0 | never below 8 | never | 96 | 46 / 50 / 50 |
| propofol 2 mg/kg + fentanyl 100 mcg | default | 3.48 / 0.24 | 0.26 | 3.6 | 0 | 757 | 141 | 1 | 59 |
| propofol 2 mg/kg + fentanyl 250 mcg | default | 3.48 / 0.60 | 0.10 | 1.4 | **433** (from 91 s) | 1274 | 97 | 1 | 78 |
| propofol 2 mg/kg + fentanyl 100 mcg + midazolam 2 mg | default | | 0.13 | 1.8 | **139** (from 202 s) | 1609 | 127 | 1 | 75 |
| propofol 1 mg/kg + fentanyl 50 mcg | default | 1.74 / 0.12 | 0.63 | 8.8 | 0 | never below 8 | never | 96 | 46 |
| etomidate 0.3 mg/kg | default | | 0.59 | 8.2 | 0 | never below 8 | never | 96 | 45 |
| ketamine 2 mg/kg | default | | 0.85 | 11.9 | 0 | never below 8 | never | 97 | 41 |
| remifentanil 1 and 5 mcg/kg | default | | 1.00 | 14.0 | 0 | never below 8 | never | 97 | 41 |
| succinylcholine 1 mg/kg | default | | 1.00 | 14.0 (rate unchanged) | 207 (from 89 s) | | 72 | 1 | 67 |
| rocuronium 0.6 mg/kg | default | | 1.00 | 14.0 (rate unchanged) | 1228 (from 164 s) | | 80 | 1 | 144 |
| propofol 2.5 mg/kg, oxygen 10 L/min | default | 4.35 | 0.40 | 5.6 | 0 | 559 | never | 100 | 53 |
| propofol 2.5 mg/kg | experimental | 4.35 | 0.09 | 1.3 | 118 (from 149 s) | 411 | 86 | 1 | 72 |
| propofol 4 mg/kg | experimental | 6.96 | 0.00 | 0 | 552 | 705 | 70 | 1 | 91 |
| fentanyl 500 mcg | experimental | 1.21 | 0.00 | 0 | 621 | 966 | 84 | 1 | 88 |
| propofol 2 mg/kg + fentanyl 100 mcg | experimental | | 0.13 | 1.9 | 40 | 428 | 90 | 1 | 70 |

**Scenario runs (`probes/out/A_report.md`)**

| Scenario | What the engine did |
|---|---|
| Untouched 30 min, `stores` | rate 14, tidal volume 490, MV about 6.9, PaCO2 41.0 to 36.2, SpO2 97 |
| Untouched 30 min, `legacy` | PaCO2 41 to 49.1 within two minutes and stays; SpO2 96 |
| Propofol 35 mg every 2 min x 6 | rate falls in steps to 5.6 and stops there; tidal volume stays 490; PaCO2 peaks 56; SpO2 falls to 49 on room air with the patient still "breathing"; recovers to 96 |
| Fentanyl 50 mcg every 2 min x 6 (300 mcg) | peak Ce 0.65; rate to 5.6; no apnea; PaCO2 59; SpO2 45; recovers |
| Fentanyl 250 mcg, then naloxone 0.04, 0.04, 0.4 mg | rate 6.3 at 5 min; first 0.04 mg brings it to 10.5 in 60 s and 12.8 in 120 s; second returns it to 14 |
| Fentanyl 100 mcg + propofol 140 mg, no relaxant, nobody ventilating | rate 3.6 at 4 min, never "not breathing"; SpO2 1 % from 5 to 10 min; PaCO2 58; SpO2 back to 94 by 21 min untouched |
| Rocuronium 42 mg alone | **rate reads 14 throughout**; tidal volume 490 to 1 mL; flag false from 230 s to 1460 s; at capability 0.01 to 0.3 the flag is true and MV shows 0.08 to 2.1 L/min while alveolar ventilation is 0 |
| Rocuronium 42 mg, sugammadex 280 mg at 10 min | flag true again within 10 s of the dose; PaCO2 peak 76 |
| Remifentanil 70 mcg + 0.42 mg/h | effect-site concentration is tracked; rate, tidal volume, BIS, HR, BP all unchanged |
| CO2 production tripled for 10 min | rate 14, MV unchanged; PaCO2 41 to 83. **No CO2 response** |
| Shunt set to 0.5 | SpO2 97 to 83; rate unchanged. **No hypoxic response** |
| Injected laryngospasm, awake, room air | patency 0.05; alveolar ventilation 4.8 to 0.23; SpO2 1 % in 90 s; **rate stays 14, displayed MV stays about 6.9, capnogram stays present**, EtCO2 creeps 38 to 44 |
| Oxygen 2 L/min, default engine | FiO2 0.21 to **1.00**. With air 2 L/min added, 0.61. Flow over total flow, whatever the device (`ventilatorSystem.js:97-105`) |
| Sevoflurane 4 % dial by mask, breathing | MAC 1.44 at 15 min; rate 14 to 5.9; PaCO2 to 58; washes out and returns to 13.6 by 30 min |
| Experimental layer, at rest | rate 13 to 14, PaCO2 39.8 (its CO2 term holds it near 40) |
| Experimental, propofol 70 mg + fentanyl 100 mcg, cannula 2 L/min | FiO2 0.29; patency 1.0 to 0.70; rate 10 to 11; tidal volume 462 to 369; PaCO2 to 47; jaw thrust returns patency to 0.91; SpO2 stays 98 |

### A.4 Verdicts

| Behaviour | Default engine | With the experimental layer on |
|---|---|---|
| Spontaneous ventilation at rest | **works** (rate, volume, MV, alveolar ventilation, capnogram, O2 and CO2 follow) | works |
| Respiratory depression | **partly**: rate only; tidal volume never falls; linear capped terms; no interaction; remifentanil has no effect | partly: adds shallowing and a propofol curve its own table calls "A PLACEHOLDER, NOT CALIBRATED" (`sedationExperimental.js:32`) |
| Apnea | **partly**: yes from fentanyl at about 500 mcg and up, from propofol with enough opioid or midazolam, from paralysis, and from forced or procedural apnea. **Never from propofol alone** at any dose. Never from any drug when the baseline rate is 20 or more | works for propofol and opioid |
| Recovery | **works** as the drugs redistribute; naloxone and sugammadex shorten it. There is no CO2-driven return of breathing | works, with a CO2 term |
| CO2 behaviour | **partly**: see B | partly |
| Airway obstruction | **absent** (only an injected laryngospasm) | present, parameters unsourced |
| Oxygen by cannula or open mask | **absent**: any oxygen flow is 100 % | cannula present (O'Reilly Nugent 2014, **sourced**, `sedationExperimental.js:59`) |
| CO2 response, hypoxic response | **absent** | CO2 response present (slope chosen inside a cited range, `:34`); hypoxic response absent |
| Pressure support | present in the engine but the delivered volume ignores effort (`ventilatorSystem.js:231-246`); the 3D room refuses the mode (`world/js/cases.js:202`) | same |

**Smallest missing piece.** For a sedation case, the physiology is already written and tested in the experimental layer; what is missing is a caller. `world/js/periop.js:197` already branches on `C.kind === 'sedation'` for the position plan and `:195` already forwards the position to the layer when it is on, but `cases.js` has no `sedation` kind and never switches the layer on. For the default engine, the single rule behind "propofol alone never stops breathing" is the 0.6 cap at `patientPhysiology.js:323`; changing it would change every existing case and is not a wiring task.

**Side effects seen in the oxygen store (default engine).** Oxygen stores are blended toward empty by `adequacy = VA / (0.045 L/min per kg)` (`patientPhysiology.js:440-453`), so partial hypoventilation drains the store as if it were partial apnea: a ventilated 70 kg patient at 300 mL x 8 on FiO2 0.5 falls to SpO2 31 % in 15 minutes (`co2/case3_hypoventilated_70kg.csv`), and propofol alone at a rate of 5.6 on room air falls to 54 %. The experimental layer replaces this rule and says why (`sedationExperimental.js:56`). Label: engineering assumption. Hypoxia has no effect on heart rate or pressure anywhere (`patientPhysiology.js:375-421` has no oxygen term).

**Questions for a reviewer**
1. Should propofol alone be able to stop breathing, and at what dose range in which patients? (The repository pins this as an expected failure, `test/sedation-evidence.test.js:56`.)
2. Should tidal volume fall with opioid and hypnotic depression, and by how much relative to rate?
3. Is "rate under 2 a minute" the right definition of not breathing, given that it makes drug apnea depend on the baseline rate?
4. Should the rate stay at baseline through deep neuromuscular block with only the volume shrinking?
5. Which interaction model for propofol with opioid on ventilation? The repository holds Nieuwenhuijs 2003 coefficients as reference data, not wired (`sedationExperimental.js:130-153`).

---

## B. The CO2 path, end to end

### B.1 The path

| Step | Code | Rule | Label |
|---|---|---|---|
| Production | `patientPhysiology.js:294-296`, set at reset `:130` | VCO2 = max(15, 2.8 mL/kg/min x total weight). Raised only by malignant hyperthermia (`scenarioManager.js:727`) | engineering assumption; needs faculty judgement (question 4 of `docs/overlord-world/CO2-FACULTY-REVIEW.md`) |
| Dead space | `ventilatorSystem.js:315-318` | max(60 mL, 2.2 mL/kg x total weight). A switch `deadSpaceBasis = 'ideal'` (Devine) exists and is set by nothing | engineering assumption |
| Tidal volume used for CO2 | `ventilatorSystem.js:330-336` | ventilator's measured volume when ventilated; when breathing: a constant **400 mL** under `legacy`, the patient's own 7 mL/kg under `stores` | engineering assumption |
| Alveolar ventilation | `ventilatorSystem.js:338` | max(0, (TV - dead space) x rate) / 1000 x patency | standard form |
| PaCO2, `legacy` | `:349-355` | VA > 0.3: move toward 0.863 x VCO2 / VA (limits 10 to 130) with a 25 s constant; else +0.06 x VCO2/200 mmHg per second | the defect documented in `crisis-sim/docs/co2-kinetics.md` |
| PaCO2, `stores` | `:340-348`, capacity `:16` | dPaCO2/dt = (VCO2 - VA x PaCO2 / 0.863) / 55.6 mL/mmHg, limits 10 to 150 | capacity "chosen so that apnoea ... rises 3.6 mmHg/min", not from a reference (`co2-kinetics.md` section 3, assumption 2): engineering assumption, needs faculty judgement. The apnea comparison figure is **sourced** to Barash 9th ed. (`co2-kinetics.md:20-22`) |
| EtCO2 | `:356` | PaCO2 - 3, always, whatever the ventilation, shunt or airway resistance | engineering assumption |
| Which rule runs | default `legacy` (`ventilatorSystem.js:36`); the 3D room sets `stores` (`world/js/cases.js:119`) and re-applies it every frame (`:249`) | | the room's choice is described in `CO2-FACULTY-REVIEW.md` as "a choice made by an AI assistant ... not a faculty decision": needs faculty judgement |
| Snapshot | `simRunner.js:1245` | `etco2`, `capnogramPresent`, `vco2`, `rr`, `mv` | |
| Room's case layer | `world/js/cases.js:248-258` | `gas` is true only with a sealed mask (`preox` done) or a tube with the circuit connected (`:256`); without it the trace renderer is told there is no capnogram (`:257`) | |
| Trace | `ui/liveWaveformRenderer.js:23-29, 134, 163-166` | one fixed shape per breath, height = EtCO2 / 50 clamped to 1 | engineering assumption |
| Monitor | `world/js/clinical.js:38, 43` | EtCO2 number and the trace when `gas` and `capnogramPresent`; RR shown from the same gate | |
| Ventilator display | `world/js/clinical.js:50-56` | MV, VT, RR, Ppeak, PEEP, FiO2, flows, agent | |
| Debrief | `world/js/cases.js:279` | the rule's name (`co2: 'stores'`) and nothing else about CO2 | |

### B.2 Computed but not shown, shown but not driven

| Finding | Evidence |
|---|---|
| **PaCO2 is computed and never published.** The snapshot has no `paco2` or `pao2` field | `grep -i paco2 crisis-sim/ui/simRunner.js` returns nothing |
| Alveolar ventilation, airway patency and dead space are not in the snapshot | `simRunner.js:1237-1332` |
| The engine's `capnogramPresent` is true for an awake patient with nothing connected; the room hides it until a mask is sealed | `out/B_world_path.md`, rows at 2 s and 62 s |
| The capnogram trace clips at EtCO2 50: at 53 and at 67 mmHg the trace peak is the same 1.0 | `liveWaveformRenderer.js:134`; `out/B_world_path.md` |
| The capnogram shape never changes: no slope with raised airway resistance, no rebreathing baseline, no change with a laryngospasm | `capnoMorphology` takes only the phase |
| During a complete laryngospasm the displayed MV, rate and capnogram are unchanged | `out/A_15_laryngospasm_awake.csv` |
| The debrief contains no CO2 number: keys are `patient, kind, co2, minutes, induction, emergence, drugs, sites, attempts, extubation, log, said, lowestSpo2` | `out/B_world_path.md` |
| The rubric rule for EtCO2 confirmation reads `capnogramPresent` and `etco2 > 0` only | `crisis-sim/sim/scenario/rubricRules.js:909-910, 931-932` |
| "Listen to both lungs", "chest rise", "misting", "nothing over the stomach" are fixed sentences that depend only on whether a tube is in | `world/js/cases.js:146` |
| With zero fresh gas flow the inspired fraction is 0.21 whatever FiO2 is set on the ventilator | `ventilatorSystem.js:100` returns before the mode check at `:104` |

### B.3 The two known findings, reproduced

**1. Scaling on total body weight** (`out/B_inputs_by_weight.csv`). Production, dead space and spontaneous tidal volume all scale linearly with total weight, so an awake patient of any adult size balances at the same PaCO2 under `stores`. The problem appears when ventilation is set to anything not scaled the same way.

| Patient | VCO2 mL/min | Dead space mL | Own TV mL | Rest PaCO2, `stores` | Rest PaCO2, `legacy` (400 mL assumed) | PaCO2 at ventilator 500 x 12 | PaCO2 at 7 mL/kg ideal weight x 12 |
|---|---|---|---|---|---|---|---|
| 20 kg | 56 | 60 (floor, 3.0 mL/kg) | 140 | 27.5 | 10 (lower limit) | 9.2 | 26.8 |
| p26, 22.4 kg | 63 | 60 | 157 | 28.0 | 10 | 10.3 | 30.1 |
| 70 kg | 196 | 154 | 490 | 36.0 | 49.1 | 40.7 | 45.8 |
| p52, 110 kg | 308 | 242 | 770 | 36.0 | 120.2 | 85.9 | 82.0 |
| p25, 139.4 kg | 390 | 307 | 976 | 36.0 | 130 (upper limit) | 145.2 | 136.5 |
| p04, 166 kg | 465 | 365 | 1162 | 36.0 | 130 | 150 (limit) | 150 (limit) |

Steady-state values from the engine's own formulas. Run confirmation: the 139.4 kg patient ventilated at 560 x 12 reaches EtCO2 97 at 30 minutes under `stores` and is still rising; with the unused `deadSpaceBasis = 'ideal'` switch the same run reaches 65 (`co2/case2_obese_adult_139kg.csv`). In the 3D room, p07 (98 kg) on the scenario's own default of 500 x 12 reads EtCO2 53 six minutes after the ventilator is switched on and is still climbing; after five minutes at a rate of 6 it reads 67, and five more minutes back at 12 leave it at 67, because 500 x 12 balances at a PaCO2 of about 69 for that weight (`out/B_world_path.md`). The storage capacity (55.6 mL/mmHg) does not scale with size at all.

**2. Resting offset under `stores`** (`out/B_resting_offset.csv`), 70 kg awake adult, untouched:

| Rule | Start | 1 min | 2 min | 5 min | 10 min | 20 min | 30 min | 60 min | 120 min | EtCO2 shown at 120 min |
|---|---|---|---|---|---|---|---|---|---|---|
| legacy | 41 | 48.4 | 49.0 | 49.1 | 49.1 | 49.1 | 49.1 | 49.1 | 49.1 | 46.1 |
| stores | 41 | 40.5 | 40.1 | 39.0 | 37.8 | 36.7 | 36.2 | 36.0 | 36.0 | 33.0 |

Under `stores` the patient settles **5.0 mmHg below** the 41 mmHg start, because 490 mL x 14 with 154 mL dead space and 196 mL/min of CO2 balance at 36.0. Baseline EtCO2 is 38 and the monitor ends at 33. Children at the floor settle lower still (about 27 to 29, table above), because dead space stops scaling below 27.3 kg. This is the open calibration question pinned at `test/co2-kinetics.test.js:131`.

### B.4 Three worked cases, both rules

Five-second samples, both rules side by side, same seed and same actions: `co2/case1_normal_adult_70kg.csv`, `co2/case2_obese_adult_139kg.csv` (a third column set runs `stores` with ideal-weight dead space), `co2/case3_hypoventilated_70kg.csv`. Columns per rule: `rr, tv, va, vco2, paco2, etco2, spo2, fio2, capno`.

| Case | Phase (end time) | PaCO2 legacy | PaCO2 stores |
|---|---|---|---|
| 1. 70 kg | awake, room air (10 min) | 49.1 | 37.9 |
| | tube, 500 x 12, FiO2 0.5 (40 min) | 40.8 | 40.5 |
| 2. 139.4 kg | awake, room air (5 min) | 130.0, SpO2 1 % | 37.9, SpO2 97 % |
| | tube, 560 x 12, FiO2 0.5 (+5 min) | 110.8 | 56.5 |
| | (+30 min) | 111.0 | 99.7 (65.3 with ideal-weight dead space, column set 3) |
| 3. 70 kg | 500 x 12 (5 min) | 40.9 | 41.1 |
| | under-ventilated 300 x 8 (+5 / +15 min) | 130.0 / 130.0 | 52.9 / 72.7 |
| | apnea 3 min | 140.6 | 83.2 |
| | 500 x 12 again (+2 / +15 min) | 42.1 / 40.7 | 77.0 / 52.5 |
| | hyperventilated 500 x 24 (+2 / +5 min) | 20.5 / 20.3 | 43.0 / 33.8 |

`legacy` reaches its new level within about two minutes in every phase; `stores` moves over tens of minutes. Which of these is the behaviour to teach is question 3 of `CO2-FACULTY-REVIEW.md`.

---

## C. Choices that are only recorded

"Recorded" here means: the action writes a line, marks a rubric item, or changes a drawing, and no engine input changes. Verified by reading each handler in `world/js/cases.js:130-157`; an entry is listed only if its function calls nothing on `runner` that alters state.

### C.1 Decisions

| Choice | Where | What happens |
|---|---|---|
| Endoscopy: "Proceed as booked: sedation with propofol" | `world/js/periop.js:123, 132, 135` | Stored in `G.decisions` with the status "recorded; not run (sedation is not simulated yet)". No case starts |
| Endoscopy: "Postpone and speak to the endoscopist" | `periop.js:125, 132, 136` | Stored; "Nothing further happens for this patient" |
| "Go without a plan, as practice" | `periop.js:111, 116` | Sets `unplanned`; written to the result (`:299`). The case is identical |
| Step list or from memory; opening the rubric | `periop.js:228, 257, 263` | Recorded as the assist level (`:298-299`). The simulation is identical |
| The position plan (ramped, left lateral, semi-upright) | `periop.js:192-196`, data `data/world/case-setups.json` | Recorded in `C.positions`; the figure is posed if it can be. Forwarded to the engine only if the sedation layer is on (`:195`), which nothing does. No effect on oxygen reserve or anything else |
| Which finger and which arm for the oximeter and cuff | `world/js/bedside.js:12-13, 49-50` | Site written to the record; "a reading does not depend on which finger or arm you chose" |
| Every field of the care plan (technique, airway plans A to C, go / no go, risk scores, extubation criteria, PACU report) | `ui/carePlanSheet.js:27-32, 61-126` | Graded by the workstation. In the 3D room only "submitted or not" is read (`world/js/cases.js:28-31`, `periop.js:110`). In the classic console the plan's caught findings also steer which complication the automated director favours (`crisis-sim/test/booth-instructor.test.js:59`); in the 3D room they steer nothing |

Not recorded-only, for contrast: "Standard induction" or "Rapid sequence" (`periop.js:115`) selects a different scenario and rubric; "Convert to general anesthesia" (`periop.js:124, 143`) starts a real rapid-sequence case in the endoscopy suite.

### C.2 Room actions with no effect on the simulation

All in `world/js/cases.js`. Each returns a fixed sentence and marks the step.

| Line | Actions |
|---|---|
| 130 | `ppe`, `timeout` (the consent branch can never fire: `C.consent.needed` is initialised false at `:121` and set nowhere) |
| 133 | `machine`, `suction`, `airwaykit`, `iv` |
| 134 | `sniff` (text and, for a posable figure, the pose) |
| 136 | `cricoid`, `uncricoid`: these do call the engine, which records the interval for the rubric (`airwayProcedureSystem.js:171-195`), with no physiological effect |
| 141 | `eyes`, `callready` |
| 142 | `open` |
| 144 | `view` (always "Pharynx, epiglottis, glottis, vocal cords."), `tube`, `bladeout`, `stylet`, `cuff`, `circuit` (the last changes only whether the room shows the gas trace, `:256`; the engine ventilates through the tube either way) |
| 146 | `chest`, `breath`, `epigastric`, `mist` (sentence depends only on tube in or not) |
| 147 | `secure` |
| 152 | `untape`, `suctionop`, `loosen` |
| 153 | `cuffdown` (extubation does not require it) |
| 157 | `handover` (ends the case) |

Actions that only read the engine and report: `baseline`, `eto2`, `lash`, `apnea`, `reassess1-3`, `agentcheck`, `commands`, `obstruction`, `stable`, `tof`, `spont`, `etco2` (the last three also log an event the rubric rules read).
Actions that do change the simulation: `spo2`, `ecg`, `nibp` (what the monitor shows), `preox`, `mask`, `blade` (starts the timed attempt), `ready` and `closing` (surgical stimulus 0.5 and 0.1, `:148-150`), `extubate`, `o2device`, and everything on the Drugs and Machine tabs.

Also credited without any action: the flag `+prn` always returns true (`cases.js:263`), so rubric item `rsi-3d` is satisfied by default.
Also prepared and unused: the "recorded only" and "refused" drug tiers (`cases.js:45-59, 191`). `data/world/formulary.json` lists 16 drugs and marks none of them that way, so today every drug on the cart is modelled.
The step that the room cannot judge is already declared in the code as such: `CAVEAT` (`cases.js:98-100`) marks eleven rubric items "given / set / said: not judged here".

---

## D. Crises

### D.1 What exists

`ScenarioManager.applyComplication` (`crisis-sim/sim/scenario/scenarioManager.js:624-684`), reachable through `SimRunner.injectComplication(type, { onset })` (`simRunner.js:1824`, list at `:50-55`). Callers: the classic instructor console and its automated director only (`ui/liveSimView.js:2749`, `ui/simOperator.js:1241, 1260`, `ui/simOperatorView.js:749`). **Nothing in `world/js` calls it.**

**Treatment reachability matters.** `applyActionPhysiology` (`scenarioManager.js:370-459`) holds the non-drug treatments: cooling, stop the allergen, CPAP, jaw thrust, bleeding control, blood. It is called only from `recordStudentAction`, and no file outside the tests calls that (`grep` over the repository). Through `SimRunner` a learner can give drugs, set the vaporizer and ventilator, run fluids and blood (`giveFluid`, `:1420`) and give lipid (`:1610`). So four crises have treatments in the engine that no room or console can perform.

All timing below is from `probes/out/D_report.md` (70 kg adult; "under anesthesia" = induced, intubated, 500 x 12, sevoflurane 2 % dial, FiO2 about 0.6, CO2 rule `stores`; baseline there HR 61, BP 88/59, EtCO2 38, T 36.1, Ppeak 15).

| Crisis | Trigger and onset | Monitor cues (time first seen, untreated) | Untreated end | Treatment the engine recognises | Recovery | Tests |
|---|---|---|---|---|---|---|
| **Malignant hyperthermia** `:718-741` | Injected. Gradual: severity 0.05 rising 0.003/s (full in about 5 min), heat 0.004 C/s x severity. Instant: severity 1, heat 0.02 C/s. No check that a trigger agent is present (that check lives in the console's director, `ui/simOperator.js:115-118`) | CO2 production x up to 3.5 (the EtCO2 rise comes through the CO2 model, not a scripted number); HR +30 x severity; Ppeak x 1.4; heat load to +4 C. `stores`: EtCO2 > 50 at 4 min, > 60 at 5.5 min, T > 38 at 9 min, > 39 at 13 min; HR peaks 94. `legacy`: EtCO2 > 50 at 50 s, plateau 127 by 6 min | "MH FAILURE" after 1,800 s above severity 0.5: HR 25, BP 25/12, with SpO2 100 and EtCO2 133 unchanged | Dantrolene (`clamp01(Ce / 0.8)`), full speed with the vaporizer off, half speed with it on. Vaporizer off alone does nothing. Raising ventilation lowers EtCO2 through the CO2 model. Cooling: scenario path only | Treated at 6 min (agent off, dantrolene 2.5 mg/kg, rate 20): "MH resolved" within 2 min; EtCO2 64 to 39 in 10 min. **Residue:** CO2 production stays 25 % up (245 against 196) and the heat load stays (T 37.8) for good, because the machine stops updating once severity is under 0.1 | `parity.test.js` (frozen C# fixture, legacy rule), `clinical-timing.test.js:115, 157`, `case-scenarios.test.js:202, 211, 254`, `booth-instructor.test.js:111, 124, 231`, `sim-operator.test.js` |
| **Anaphylaxis** `:743-762` | Injected. Gradual starts at 0.4, +0.002/s | SVR to 0.45, shunt to 0.5, Ppeak x 2.5, HR +40, volume loss to 0.6. BP 61/41 at 1 min, SpO2 < 92 at 90 s | "ANAPHYLAXIS FAILURE" when MAP < 45 for 120 s with severity > 0.4: at 3.5 min from this baseline | Epinephrine (`clamp01(Ce / 0.6) x 0.025/s`). Stop the allergen (+0.003/s): scenario path only | Epinephrine 50 mcg at 60 s: resolved within a minute. At 3 min: too late, and after the failure line the patient stays at HR 25, BP 25/12 even once "Anaphylaxis resolved" is logged | `clinical-timing.test.js:140`, `evidence.test.js:146` (drivers only), `sim-operator.test.js` |
| **Bronchospasm** `:764-782` | Injected. Gradual starts at 0.4 | Airway resistance x up to 4, shunt to 0.4, HR +25. Ppeak > 30 at 1 min, SpO2 < 92 at 2.5 min. **EtCO2, the capnogram and MV do not change** | Plateaus at SpO2 88, Ppeak 45 on FiO2 0.6. The failure needs SpO2 < 85 for 120 s, so it never fires here | Albuterol, epinephrine, or a vaporizer **dial** of 2.5 % or more (the dial position, not the alveolar level, `:768`) | Albuterol at 3 min: resolved, Ppeak 18, SpO2 99 | `live-runner.test.js:577`, `case-scenarios.test.js:43, 100`, `clinical-timing.test.js:140`, `evidence.test.js:131`, `test/live-case-smoke.mjs` |
| **Laryngospasm** `:654-657, 812-844` | Injected, always instant: patency 0.05 | Alveolar ventilation falls. On 100 % oxygen SpO2 holds 100 for at least 6 min while EtCO2 creeps to 58; on room air SpO2 is 1 % in 90 s. **Rate, MV and the capnogram stay normal.** Below SpO2 85 the baseline HR is dragged to 40, then 0 | No failure state | Succinylcholine Ce > 0.1, or propofol Ce > 1.5. CPAP with jaw thrust (two stages): scenario path only | Immediate on either drug | `clinical-timing.test.js:168` (onset flag only), `sim-operator.test.js:188` (gating). **No test of the state machine itself** |
| **High spinal** `:633-636, 697-716` | Injected. Gradual 0.2 rising 0.007/s (about 2 min) | SVR to 0.52, HR -26, drive 0.6 above 0.7 severity. BP < 90 at 1 min, MAP < 60 at 1.5 min, HR < 50 at 100 s, rate 14 to 8 | **Resolves by itself** in about 13 min. No failure state | Any pressor with summed Ce > 0.35 speeds recovery 8-fold | Phenylephrine 100 mcg or ephedrine 10 mg at 2 min: normal by 10 min | `parity.test.js` (fixture), `clinical-timing.test.js:129` |
| **LAST** `:659-665, 864-878`, `lidocaineSystem.js` | Injected: plasma lidocaine set to 10 mcg/mL | Stage `cns` at once, seizure flag adds HR +25 for under 2 min, then `warning`, then `none` by itself as the drug distributes. 10 mcg/mL is the top of the `cns` band, so the `cardiac` stage (> 10) is never entered by the injection. BP, SpO2, rate, BIS unchanged. The 3D monitor draws one ECG shape, so a rhythm change would not show | Self-resolves | 20 % lipid bolus and infusion (`simRunner.js:1610-1642`) | Indistinguishable from untreated on the monitor in this run | `lidocaine-system.test.js:217, 256`, `lidocaine-evidence.test.js:79-108`, `live-runner.test.js:595, 605` |
| **Hemorrhage** `:650-653, 846-862` | Injected. Blood volume -0.12 %/s (about 350 mL/min here) | HR up to +75, SVR rises then collapses past 30 % loss. HR > 100 at 2.7 min, MAP < 60 at 4.3 min. ATLS class logged | "HEMORRHAGE FAILURE" at 8.5 min | Bleeding control: scenario path only. Fluids and blood raise volume but the loss continues | **Cannot be survived through `SimRunner`**: 1 L crystalloid and 700 mL blood still end in failure at 8.5 min | none of the state machine (`booth-instructor.test.js` and `mock-or-day.test.js` mention the name only) |
| **Opioid respiratory depression** `:645-649, 784-810` | Injected (separate from the drug's own effect): complication drive to 0.2 | Rate to under 2, SpO2 < 92 at 50 s on room air; bradycardia toward zero after SpO2 < 80 for 60 s (HR 25 at 140 s) | Stays depressed; severity decays 0.00003/s | Naloxone. Naloxone Ce > 2 logs "Naloxone SLAM" and adds HR +45, SVR +40 %, shunt 0.35 | Three 40 mcg doses two minutes apart crossed the same threshold as a single 400 mcg dose in this run | `sim-operator.test.js` (gating only); `evidence.test.js` mentions naloxone. **No test of the state machine** |
| **Tension pneumothorax** `:666-672` | Injected: four drivers set once | BP 50/33, SpO2 88, Ppeak 35, HR +35 | Static | None exists | None | none |
| **Ventricular fibrillation** `:673-679` | Injected: drivers set once | HR 25, BP 25/12, SpO2 73, rhythm label `ventricular_fibrillation`; EtCO2 stays 38 | Static | None exists | None | `lidocaine-*.test.js` (the label only) |

Common properties, all engineering assumptions with no citation in the code: the severity rates, the driver multipliers, the failure timers, and `arrest()` (`:880-883`), which sets HR offset and SVR and leaves SpO2, EtCO2 and the rhythm label alone. Once a failure line has fired there is no path back; and when a machine resolves, whatever its drivers were at severity 0.1 stays (anaphylaxis leaves SVR 0.95, shunt 0.05).

### D.2 Recommendation: malignant hyperthermia first

Reasons, each from the repository:

1. **Its main cue is produced by the physiology, not painted on.** MH raises CO2 production; EtCO2 then rises through the same ventilation equation as every other case, so raising the rate or volume has a true partial effect and the learner's ventilator actions matter (`scenarioManager.js:727`). Bronchospasm and laryngospasm, by contrast, leave the capnogram and MV untouched.
2. **Every cue is already on the 3D room's screens:** EtCO2 number and trace, heart rate, temperature (`world/js/clinical.js:38, 43`), Ppeak on the ventilator display (`:52`).
3. **Every drug and machine treatment is already in the 3D room's hands:** vaporizer off (`cases.js:206`), dantrolene on the cart (it is one of the engine's 19 drugs, `ui/boothOrders.js:32`), ventilator rate and volume (`cases.js:201`), oxygen flow.
4. **It is the only crisis with sourced teaching content in the repository:** `docs/case-clinical-sourcing.md:267-290` ("DOC-E", the program's own MH lecture) covers triggers, sign order, dantrolene dose and supportive steps, and `:353-360` records an engine check against it, including a **disclosed** simplification (the instant onset compresses the timeline about five-fold).
5. **It has the most tests**, a scenario file with expected and dangerous actions and debrief text (`crisis-sim/sim/scenarios/malignant_hyperthermia_001.json`), and a scheduled patient written for it (p56, "NPO violation, MH family history, difficult airway").
6. It needs an intubated, ventilated patient on a volatile agent, which is exactly the state the 3D room already reaches.

What it would take to wire it into a 3D case and its debrief:

| Item | Detail | Effort |
|---|---|---|
| Trigger | In `world/js/cases.js`, call `runner.injectComplication('MalignantHyperthermia')` (gradual) when a flagged patient receives succinylcholine (`C.push`) or a volatile (`C.volatile`). Today p56 runs in the room as an ordinary induction: `createCase` ignores `cnRubric.kind === 'teaching'` (`cases.js:113`) | S |
| Cooling | Add one `SimRunner` method that reaches `_coolingUntil` (today only `recordStudentAction('ActiveCooling')` does, `scenarioManager.js:419-423`), and a room action for it. Cooling only acts while MH is active (`:731-732`) | S |
| Help, MH cart | New recorded actions in `ACTIONS` and `SAYS` (`cases.js:63-99`). They would be recorded-only and should say so | S |
| Alarm | The room alarms only on SpO2 < 90 (`clinical.js:134`). A high-EtCO2 or temperature alarm is a decision, not a given | S, needs faculty judgement |
| Debrief | Add: time of onset, EtCO2 and temperature at recognition, time to vaporizer off, time and dose of dantrolene, peak EtCO2 and temperature, time to resolution. All are derivable from `runner.log`, `C.given` and a per-tick peak; none is collected today (`cases.js:279`) | M |
| Scoring | No MH rubric exists in `data/rubrics` (three rubrics: standard induction, rapid sequence, emergence). The scenario file's expected actions are the only scoring definition | needs faculty judgement |
| CO2 rule | MH timing was tuned on `legacy`; four tests change under `stores` (`co2-kinetics.md` section 4). The room uses `stores`, where EtCO2 passes 60 at 5.5 min instead of 90 s | needs faculty judgement |
| Engine residue | After "resolved", CO2 production stays +25 % and temperature stays up; after "failure" SpO2 and EtCO2 stay normal at HR 25 | S to M engine fixes, each breaks or adds tests |
| Not modelled, to be said in the room | Rigidity and masseter spasm, potassium, acidosis, arrhythmia, repeat dantrolene dosing, urine output. The engine has none of these | |

**Questions for a reviewer:** the onset and temperature rates to teach in real time; whether one 2.5 mg/kg dose should fully resolve the episode; whether tachycardia peaking near 94 from a baseline of 61 is the picture wanted; what the untreated end state should look like.

---

## E. Regional and neuraxial

| Exists | Where | Label |
|---|---|---|
| Lidocaine two-compartment kinetics with concentration-dependent protein binding and an effect site | `crisis-sim/sim/lidocaineSystem.js:77-100, 204-217, 633-689` | **sourced**: `docs/lidocaine-model.md:232-239` cites the DailyMed label, a stable-isotope epidural PK study (PubMed 3665324), an axillary-block PK study (PubMed 18370545), the ASRA LAST checklist and the FDA antiarrhythmic label |
| Regional routes: exactly `infiltration`, `peripheral`, `epidural` | `lidocaineSystem.js:6, 394-449` | route absorption "a teaching-average depot model" (`lidocaine-model.md`): sourced anchors, engineering shape |
| Dose-limit classification (4.5 mg/kg to 300 mg plain, 7 mg/kg to 500 mg with epinephrine); warns, does not prevent | `:406-412` | **sourced** to the label |
| Block as a magnitude 0 to 1: sensory, motor (ceilings 0.15 / 0.90 / 0.75), onset constants 5 / 15 / 10 min | `:457-518` | engineering assumption ("simulator calibration constants, not clinical effect predictions") |
| Epidural sympathectomy = 0.85 x sensory target, lowering SVR by up to 20 % | `:500`, `patientPhysiology.js:404-408` | engineering assumption |
| Block attenuates a surgical-stimulus driver (HR up to +35, SVR x 1.25) | `lidocaineSystem.js:183-187`, `patientPhysiology.js:390-408` | engineering assumption |
| LAST: stages by total plasma level (warning 5, CNS 8, cardiac above 10 mcg/mL), seizure flag, cardiac collapse latch, derived rhythm label | `lidocaineSystem.js:131-181, 552-587` | "LAST staging is concentration-driven and deterministic. Real presentations vary" (`lidocaine-model.md`): engineering thresholds, needs faculty judgement |
| Lipid rescue: 1.5 mL/kg bolus, 0.25 then 0.5 mL/kg/min, 12 mL/kg cap, finite sink | `:328-392, 589-631` | **sourced** to the ASRA checklist |
| High spinal: a scripted fall in SVR and HR with a drive cap, started by an event | `scenarioManager.js:633-636, 697-716` | engineering assumption. It is **not linked to any drug, dose, level or position**; `test/lidocaine-evidence.test.js:45` confirms epidural sympathectomy is derived "without using the high-spinal driver" |
| Console controls for all of the above | classic live sim only (`ui/liveSimModel.js:281-315`, `simRunner.js:1527-1642`) | |
| In the 3D world | IV lidocaine can be pushed from a syringe (`world/js/cases.js:190`). `world/data/regional.js` and `plexus.js` are text and identifiers for the anatomy sequence | |

**Absent**, stated by the repository itself where quoted:

- No spinal or intrathecal route; no baricity, position or dose-to-level relation.
- No sensory level or dermatome: "Route averages do not model ... dermatomal spread" (`lidocaine-model.md`, Simplifications).
- No local anesthetic other than lidocaine. The high-spinal scenario text names hyperbaric bupivacaine (`sim/scenarios/high_spinal_001.json`); the engine has no bupivacaine.
- No test dose, no intravascular injection mechanics, no failed or patchy block, no epinephrine hemodynamic effect.
- No pregnancy physiology: "no test-dose response, no block level and no pregnancy physiology" (`world/js/periop.js:334`).
- No regional or neuraxial case in the 3D building. `canRun` (`periop.js:35`) accepts only anesthetics whose text starts with "General"; patients booked for a spinal or a block keep chart and plan only in the room.
- Incremental epidural dosing gives less block than one bolus, because records compose by the greatest single block (`lidocaineSystem.js:112-125`); recorded in the earlier audit at `~/Developer/overlord-asset-sources/research/engine/engine.md`, item 5.12 (not re-run here).

---

## F. Patients under 20 kg

### F.1 Where the limit is

| Place | File:line | What it does |
|---|---|---|
| Classic console patient form | `ui/liveSimModel.js:245-250` (`CONFIG_RANGES`: weight 20 to 300 kg, height 100 to 230 cm, age 1 to 100), enforced in `parsePatientConfig` `:317-327` | Throws `weightKg must be between 20 and 300` |
| Schedule data | `data/mock-or-day/index.json`: `engineSupported: false` with `engineNote: "weight 17.0 kg is below the engine's validated 20 kg floor"` on p01 (17 kg), p13 (3.9 kg), p37 (11.2 kg) | A flag written into the data. No script that generates it is in the repository |
| Classic workstation | `ui/mockOrDay.js:253-258` (`startGate`), `ui/studentWorkflow.js:315-319` | Reads the flag |
| 3D room | `world/js/cases.js:114` (`if (!entry.engineSupported) throw`), `world/js/periop.js:35` (`canRun`) | Reads the flag. **Does not look at the weight** |
| The engine | `crisis-sim/ui/simRunner.js:235-237` | `loadRubricScenario` accepts weight 0.1 to 500 kg, height 30 to 300 cm, age 0.01 to 130. `applyConfig` accepts anything |

The word "validated" appears only in those data strings. No document, test or note in the repository describes a validation at or above 20 kg. Label: engineering assumption presented as validated; needs faculty judgement.

### F.2 Run at 19.9, 20.0 and 20.1 kg (`probes/out/F_report.md`)

| Weight | Classic form | `SimRunner.applyConfig` | `loadRubricScenario` (the 3D room's call) |
|---|---|---|---|
| 19.9 kg | **refused**: "weightKg must be between 20 and 300" | runs | loads and runs |
| 20.0 kg | accepted | runs | loads and runs |
| 20.1 kg | accepted | runs | loads and runs |

Inside the engine nothing changes at 20 kg; every quantity moves smoothly through it (VO2 119 / 120 / 121 mL/min, tidal volume 139 / 140 / 141 mL, resting PaCO2 32.1 / 32.0 / 31.8). A probe copy of p01 with only the flag flipped to true starts a case at 17 kg, and a copy of p13 starts one at 3.9 kg. The data file was not modified.

### F.3 Adult-only assumptions found

| Assumption | Where | What a small patient gets |
|---|---|---|
| Dead space floor 60 mL | `ventilatorSystem.js:317`, `patientPhysiology.js:485` | Fixed at 60 mL below 27.3 kg: 3.0 mL/kg at 20 kg, 5.4 at 11.2 kg, 15.4 at 3.9 kg (dead space larger than the tidal volume) |
| Oxygen consumption | `patientPhysiology.js:289-292` | 6 mL/kg under 12 years, 3.5 from 12 up: a step at the twelfth birthday |
| CO2 production 2.8 mL/kg at every age | `:294-296` | VO2 6 with VCO2 2.8 gives a ratio of 0.47 for a child |
| FRC = (height x 0.03 - 2.5) L | `:142-149` | Floors at 0.15 L below about 88 cm |
| Tidal volume 7 mL/kg, baseline rate from the chart | `:225-228` | Resting PaCO2 settles at 27 to 32 for 17 to 26 kg; at 11.2 kg resting SpO2 is 83 on room air; at 3.9 kg it is 1 % |
| Lung compliance fixed: Ppeak = PEEP + TV/50, plateau TV/70, pressure-control volume = pressure x 50 | `ventilatorSystem.js:199-200, 220-221, 236` | 500 mL into a 3.9 kg patient reads Ppeak 15. Nothing limits or penalises it |
| Scenario ventilator default 500 mL x 12 for every patient | `sim/scenarios/standard_iv_healthy_001.json` startingSetup | 22 mL/kg for p26; EtCO2 18 after ten minutes |
| Drug distribution volume 0.07 L/kg and one set of adult rate constants for fentanyl, rocuronium, midazolam, succinylcholine, etomidate, ketamine | `drugSystem.js:65-93, 352-365, 437-468` | engineering assumption at every size |
| Propofol: Eleveld 2018 with age, weight and maturation terms | `drugSystem.js:298-350` | The model itself carries age terms; whether its use here is acceptable for children is a reviewer question. Named in the file header, no DOI in the code: **sourced** by name |
| Remifentanil: Minto 1997, fitted-range flag | `drugSystem.js:376-382` | The flag `remifentanilOutsideFittedRange` is true for every patient under 20 years, under 45 kg, over 106 kg, BMI outside 16.1 to 32.7, or lean mass outside 36.5 to 75.6 kg. It is computed, copied to the patient, and **shown nowhere and blocks nothing**. Marsh and Schnider are not in the engine |
| MAC: age correction only above 40 years | `ventilatorSystem.js:180-182` | No increase for children |
| Atropine dose rule | `scenarioManager.js:489-493` | The one place with a paediatric branch (under 12: 0.02 mg/kg, limits 0.1 to 0.5); scenario path only |
| Pressor effect scaled by 70 / weight | `drugSystem.js:74-76` | A fixed adult dose is 3.5 times as strong at 20 kg |
| Fixed thresholds in the room's scoring | `world/js/cases.js:214` (hand ventilation counts only at 4 L/min or more), `:264` (emergence needs rate 8, 5 mL/kg and **MV 4 L/min**) | p26 at rest breathes 157 mL x 24 = 3.76 L/min: she **cannot meet** the emergence item however well the case goes |
| Drug order ranges are absolute, not per kg | `ui/boothOrders.js:15-33` (propofol 10 to 500 mg, fentanyl 10 to 500 mcg, and so on) | The only dose guard in the room; it does not scale with the patient |

### F.4 Is there a guard that keeps unvalidated paediatric cases out of student assignment?

Only the `engineSupported` flag, checked by `test/mock-or-day.test.js:85-92` (every supported entry passes the classic range; every unsupported one has a note) and by `tools/cases_check.mjs:67`. There is **no guard by age and no "validated for" field**. Three patients under 18 are assignable and runnable in the 3D operating room today:

| Patient | Age | Weight | Booked | Runs in the 3D room |
|---|---|---|---|---|
| p26 | 7 y | 22.4 kg | General, nasotracheal intubation | yes |
| p50 | 9 y | 26.0 kg | General | yes |
| p45 | 15 y | 52.0 kg | General, TIVA for neuromonitoring | yes |

They run on the rules in F.3 and are scored against the adult induction rubric.

---

## G. Hands and ultrasound

Read by a second agent and spot-checked here (the hand asset folder, `scan.js` header, `hands.js` header, the clip and model listings, `places.js:68`, `clinical.js:65`, `assets/models/hands/SOURCES.md`). Neither app was run for this section.

### G.1 `world/js/hands.js` (139 lines)

- It is an interaction registry, not a hand: "Nothing here knows any medicine ... this file only finds what you are pointing at, says in words what a click would do, and carries what you hold" (`hands.js:10-11`). One export, `mountHands` (`:19`).
- The "hand" is an empty group fixed to the camera (`:22`). **No hand mesh is drawn anywhere in the world.**
- Kinds: `take`, `place`, `hold` are used; `press` and `turn` are implemented and registered by nothing.
- Input: pointer (mouse and touch), keys `X`, `F`, `[ ] - = +`, wheel. Gamepad sticks move and look only. No XR, no hand tracking, no device orientation.
- What it changes: nothing itself. The things registered on it do, through the case's own calls: the oximeter probe and cuff (`world/js/bedside.js:46-50`, calling `C.act('spo2' | 'nibp')`), and syringe, IV port and plunger (`world/js/kit_drugs.js`, calling `C.push` every 0.25 s at 0.5 mL/s).
- A rigged gloved-hand model exists and is loaded by nothing: `assets/models/hands/hands_gloved.glb` (575 kB, 36 clips, 12 poses, grip anchors). Its `probe_hold` pose is for the oximeter clip. Stated source: MakeHuman base mesh via MPFB 2, "MakeHuman assets CC0", glove and poses authored in the project (`assets/models/hands/SOURCES.md`). It has no entry in `assets/LICENSES.md` or `docs/overlord-world/ASSET-LEDGER.md`.

### G.2 `world/js/scan.js` (239 lines) is not ultrasound

It is the CT airway and neck exhibit: a segmented model, a cut plane sampling real CT voxels, three slice views, a tour, free exploration, and an eight-item unlabeled identification round recorded through `recordAttempt` (`scan.js:145`). There is no probe in it. The cut plane moves the picture on three fixed axes only (`:22, 95, 169`). Data: TotalSegmentator v3.0.0 subject s0527, CC BY 4.0 (`assets/LICENSES.md:10`).

### G.3 Ultrasound

| Thing | What it is | Does probe movement change anything |
|---|---|---|
| `ultrasound/` ("Plexus Studio", 43 MB, 31 MB of it the ONNX runtime) | A standalone page that runs a three-class U-Net in the browser on each frame of a recorded clip, an HDMI capture device, a simulated grabber or noise, and paints a segmentation overlay; reference contours, a self test, a four-model nerve lab on still frames. Opened from the regional bay (`world/js/places.js:68`) and the classic app (`ui/ultrasoundTrainerView.js`) | **No.** Clips play by playhead. The HDMI path sees pixels only, and its own checklist says it "has NOT been executed against physical hardware" (`ultrasound/HARDWARE_CHECKLIST.md:5`) |
| 3D ultrasound unit screen | Canvas noise with fixed text and the footer "PROBE IN AIR · NO PATIENT · NOT A SCAN" (`world/js/clinical.js:65-75`) | No. Only time drives it |
| Probe | No probe model, no probe input, no pose-to-image code anywhere in the repository | |

### G.4 Image and clip assets and their stated licence

| Asset | Count and size | Stated source | Stated licence |
|---|---|---|---|
| `ultrasound/clips/s005, s071, s123, s187, s311.mp4` | 5 clips, 0.1 to 1.2 MB | "five real ultrasound clips" (`ultrasound/README.md:28`); "the real Sonosite dataset" (`js/reference.js:2`); path `brachial_plexus/data/Sonosite` (`tools/build_reference.py:21`). No dataset name, URL or citation | **not stated** |
| `ultrasound/reference/*.json` | 5 files of per-frame contours | derived from the same data | **not stated** |
| `ultrasound/samples/{femoral,median,sciatic,ulnar}/` | 16 frames and 16 masks (24 of the 32 files unused) | "a REAL held-out Nerve-UTP still frame" (`js/nerve_lab.js:6-7`) | **not stated** |
| `ultrasound/models/*.onnx` and gate files | 5 models of 1.6 MB, 4 gate files | training scripts named in the README are not in the repository | **not stated** |
| `ultrasound/vendor/ort*` | ONNX Runtime Web 1.19.2 | file header | MIT (in the header) |
| Ultrasound unit model in `assets/level/clinical.glb` | | "Ultrasound Machine" by Liuuzaki, Sketchfab, via Objaverse | CC BY 4.0 (`assets/LICENSES.md:42`) |

`docs/overlord-world/ASSET-LEDGER.md`, `REFERENCES.md` and `assets/LICENSES.md` have no entry for anything under `ultrasound/`. The README's launch command (`node studio/server.mjs`) points at files that are not in this repository. Tests: no unit test touches `hands.js`, `scan.js` or `ultrasound/`; Playwright scripts under `tools/` (`kit_check.py`, `rooms_check.py`, `scan_check.py`, `clinical_check.py`) exercise them by hand. No unmerged branch holds further hands or ultrasound work.

---

## H. Tests

### H.1 Coverage of A to F

| Area | Test files (all under `crisis-sim/test/`) | What they hold |
|---|---|---|
| A | `sedation-evidence.test.js` | The default engine as found: propofol never stops breathing, oxygen 4 L/min is 100 %, no CO2 response; four expected failures |
| A | `sedation-experimental.test.js` | The experimental layer: unchanged when off, three reproducible cases, apnea times kept; one expected failure |
| A | `evidence.test.js:102-119, 165-460` | Apnea desaturation anchors, reversal, attribution of apnea, airway device transitions |
| A | `neuromuscular.test.js`, `instructor-nmb.test.js` | Rocuronium anchors; central drive independent of block |
| A | `clinical-timing.test.js:45-75` | Apnea after induction desaturates in 6 to 9 min preoxygenated, about a minute on room air |
| A | `remifentanil-pk.test.js` | Kinetics only, including "does not change fentanyl behavior" |
| B | `co2-kinetics.test.js` | Both rules, dead-space basis, resting balance; four expected failures |
| B | `parity.test.js` | Two frozen C# fixtures, legacy rule, bit-exact |
| B | `live-waveform.test.js`, `live-sim-display.test.js` | Trace renderer and display contract |
| D | `clinical-timing.test.js:114-170`, `parity.test.js`, `live-runner.test.js:577-700`, `case-scenarios.test.js`, `booth-instructor.test.js`, `sim-operator.test.js`, `evidence.test.js:131-157` | See the Tests column of D.1 |
| E | `lidocaine-system.test.js`, `lidocaine-evidence.test.js`, `live-runner.test.js:595-605` | Kinetics, regional block, LAST, lipid |
| F | `mock-or-day.test.js:85-92, 200-202`, `live-ui-model.test.js:227` | The flag and the form range |
| C, world layer | none in the suite. `tools/cases_check.mjs` (node, 61 checks per `STATUS.md`) and the Playwright scripts under `tools/` are run by hand and were not run here | |

### H.2 Expected failures (`it.fails`): nine

| File:line | Name |
|---|---|
| `co2-kinetics.test.js:37` | STATES THE CORRECT BEHAVIOUR: some ventilation never raises PaCO2 faster than none |
| `co2-kinetics.test.js:40` | STATES THE CORRECT BEHAVIOUR: no jump in the rate of rise across the 0.3 L/min boundary |
| `co2-kinetics.test.js:124` | STATES THE CORRECT BEHAVIOUR: an untouched awake patient stays within 3 mmHg of baseline for thirty minutes (legacy) |
| `co2-kinetics.test.js:131` | OPEN CALIBRATION QUESTION: under 'stores' the resting inputs still settle about 5 mmHg below baseline |
| `sedation-evidence.test.js:56` | an induction dose of propofol (2.5 mg/kg) stops breathing for a time in most adults |
| `sedation-evidence.test.js:60` | deep propofol sedation narrows the upper airway unless it is supported |
| `sedation-evidence.test.js:64` | oxygen by nasal cannula at 4 L/min gives an inspired fraction well below 100 % |
| `sedation-evidence.test.js:68` | a rising PaCO2 drives the breathing up |
| `sedation-experimental.test.js:135` | matches the verified Nieuwenhuijs propofol-alone resting ventilation change at Ce 1.0 ug/mL |

Skipped, todo or `.only` tests: **none** (grep for `.skip`, `.todo`, `.only`, `xit`, `xdescribe` over `crisis-sim/test`).
Real failures today: two, both in `pwa-contract.test.js` (`:85` area and `:196`), stale service-worker cache strings. Branch `pilot/audit` (`cb0e505`) carries a fix for that file and nothing else in `crisis-sim`.
Retired on purpose: the `rsi_hypotension_001` parity fixture is kept on disk and not asserted (`parity.test.js:15-17`).
A separate experiment config, `vitest.co2-stores.config.js`, forces the prepared CO2 rule on for the whole suite; its own document reports that eight existing tests change.

### H.3 Behaviours with no test at all

- Apnea from opioid or from drug combinations in the default engine, and its dependence on the baseline rate.
- The rate staying at baseline under deep neuromuscular block.
- Fentanyl, midazolam, etomidate and ketamine respiratory terms; naloxone reversing the fentanyl term.
- Remifentanil having no effect (only its kinetics are tested).
- A volatile depressing a breathing patient.
- Partial hypoventilation draining the oxygen store.
- Laryngospasm, hemorrhage and scripted opioid depression state machines; the "Naloxone SLAM" threshold; tension pneumothorax and ventricular fibrillation presets.
- Cooling, stopping the allergen, CPAP with jaw thrust and bleeding control outside the parity driver.
- The state left behind after a crisis resolves or fails.
- Anything about body size beyond two dead-space assertions: resting balance by weight, ventilator defaults against weight, any patient under 45 kg, the paediatric oxygen-consumption step.
- `setSedationModel`, `setSupplementalO2`, `setAirwayManeuver`, `setPatientPosition` on `SimRunner` (the experimental tests build the model directly).
- The capnogram clipping at 50 mmHg; PaCO2 missing from the snapshot.
- The whole `world/js` layer inside the suite.

---

## Assumption register

| Assumption | Where | Label |
|---|---|---|
| Propofol kinetics and BIS: Eleveld 2018 with a propofol-opioid interaction for BIS | `drugSystem.js:5, 298-350`; `patientPhysiology.js:505-522` | **sourced** by name in the file header. `sedationExperimental.js:29` records an owner sign-off of 2026-06-11 and adds "no signed document was found in either repository" |
| Remifentanil kinetics: Minto 1997 | `drugSystem.js:7-11` | **sourced** (full citation in the header). No effect model |
| Rocuronium block: Hill curve fitted to label anchors | `neuromuscularModel.js:5-13` | **sourced** to the label; constants engineering |
| Sugammadex tiers (2, 4, 16 mg/kg), neostigmine ceilings | `drugSystem.js:177-209` | described in `crisis-sim/docs/reversal-airway-model.md`; not re-checked here |
| Fentanyl three-compartment constants; all other drugs one compartment on 0.07 L/kg | `drugSystem.js:65-93, 352-365, 437-468` | engineering assumption (no citation in code) |
| Respiratory depression coefficients (A.2) and the 0.1 floor | `patientPhysiology.js:312-373` | engineering assumption; needs faculty judgement |
| "Not breathing" = rate under 2 /min | `:437` | engineering assumption |
| Tidal volume 7 mL/kg, dead space 2.2 mL/kg (60 mL floor), VCO2 2.8, VO2 3.5 (6 under 12 y), all on total weight | `:225-228, 289-296, 485`; `ventilatorSystem.js:317` | engineering assumption; needs faculty judgement (CO2 review question 4) |
| EtCO2 = PaCO2 - 3 | `ventilatorSystem.js:356` | engineering assumption |
| CO2 store 55.6 mL/mmHg, one compartment, not scaled by size | `ventilatorSystem.js:13-16` | engineering assumption; needs faculty judgement (questions 1 and 2) |
| Apnea rise of 3.6 mmHg/min kept from the legacy rule | same | comparison figure **sourced** to Barash 9th ed. in `co2-kinetics.md` |
| Oxygen store: FRC from height with an obesity factor; blend by 0.045 L/min/kg | `patientPhysiology.js:142-149, 440-453` | apnea times anchored to "Benumof" in `evidence.test.js:102`: **sourced** by name; the formulas engineering |
| SpO2 from PaO2 | `:524-530` | standard equation, named Severinghaus in the code |
| Volatile uptake: partition values, tissue constants, MAC 2.05 / 6.0 / 1.17, -0.6 % per year over 40, fentanyl MAC reduction | `ventilatorSystem.js:123-190` | engineering assumption (anchored in a comment to "published values at 30 min", no citation) |
| Lung compliance 50 mL/cmH2O (plateau 70) at every size | `ventilatorSystem.js:199-200, 220` | engineering assumption |
| Crisis rates, multipliers and failure timers | `scenarioManager.js:686-883` | engineering assumption; MH sign order and treatment **sourced** to the program lecture in `docs/case-clinical-sourcing.md:267-290`; its timing needs faculty judgement |
| Lidocaine kinetics, dose limits, lipid rescue | `lidocaineSystem.js` | **sourced** (`docs/lidocaine-model.md:232-239`); block magnitudes and LAST thresholds engineering |
| Fluid retention fractions | `simRunner.js:33-42` | engineering assumption |
| Experimental sedation layer | `sedationExperimental.js:27-61` | its own table: 3 standard, 1 source, 1 source-range, 1 sign-off, 2 engineering, **21 unsourced**; "No faculty review has been done" |
| The 20 kg, 100 cm, 1 year floor | `ui/liveSimModel.js:246` | engineering assumption described in data as "validated"; needs faculty judgement |
| `stores` as the 3D room's CO2 rule | `world/js/cases.js:119` | needs faculty judgement (stated in `CO2-FACULTY-REVIEW.md`) |

---

## Notes and comments that the code or a run contradicts

| Statement | Where | What is actually the case |
|---|---|---|
| "The engine cannot model spontaneous breathing" | project notes | It models rate, volume, minute and alveolar ventilation, drug depression, apnea, recovery and the gas consequences (A). What it lacks is listed in A.4 |
| "The engine never lets drugs stop breathing (floor 0.1)" | `patientPhysiology.js:371` | With a baseline rate under 20 the floor is under the 2 /min threshold: fentanyl 500 mcg, or propofol 2 mg/kg with fentanyl 250 mcg, reach "not breathing" in the default engine |
| "its propofol never stops breathing ... so the case would stay uneventful whatever you did" | `world/js/periop.js:135, 326` | True of apnea from propofol alone, and of the airway. Not uneventful on room air: propofol 2.5 mg/kg alone takes SpO2 to 54 % while still breathing, and adding fentanyl and midazolam produces apnea. With propofol alone it becomes uneventful as soon as any oxygen flows, because any flow is 100 % |
| Spontaneous rate "stays about 12" in deep paralysis | project notes | It stays at the patient's baseline rate exactly (14 for the default adult); the breathing flag goes false only at capability 0.01 or less |
| "A correction is prepared behind a switch and is not enabled anywhere"; "46 files, 1,203 tests" | `crisis-sim/docs/co2-kinetics.md:3`, section 4 | Enabled in the 3D room since 11 November (`world/js/cases.js:119`); the faculty page has the addendum. The suite is now 50 files, 1,292 tests |
| "47 files, 1,211 tests pass (4 of them are expected failures)"; "Sedation physiology: not modeled" | `docs/overlord-world/STATUS.md:58, 78` (dated 2026-11-13) | 1,290 pass, 2 fail, 9 expected failures. An experimental sedation layer, remifentanil kinetics, an ideal-weight dead-space switch and an engine audit were merged on 2026-11-14 |
| "Reference only; the engine has no remifentanil model" | `sedationExperimental.js:122` | Remifentanil kinetics are in the engine (`drugSystem.js:384-433`). It still has no effect on the patient |
| "No fluid, blood, or source control action exists in the live console" | `ui/simOperator.js:144` | Fluids and blood exist (`simRunner.js:1420`). Bleeding control does not, so the exclusion still holds |
| "see docs/overlord-world/ENGINE-COVERAGE.md" | `world/js/bedside.js:13` | No such file |
| "crisis-sim/docs/spontaneous-ventilation.md" | `test/sedation-evidence.test.js:6` | No such file |
| "with the operation staged (js/theatre.js)" | `world/js/cases.js:148` | No such file; `C.staged` is never set |
| "the engine's validated 20 kg floor" | `data/mock-or-day/index.json` notes | The engine has no floor; no validation record exists in the repository (F.1) |
| Research branches may hold unmerged engine work | brief | `omni/sedation-sources`, `omni/engine-audit`, `omni/deadspace-ibw`, `omni/remifentanil-pk` and `omni/integration` are all ancestors of `overlord/integration`. No local or remote branch has unmerged changes under `crisis-sim/sim` |
| "Hands-on equipment beyond the oximeter probe and the pressure cuff" not built | `STATUS.md:116` | The syringe, IV port and plunger kit is merged (`world/js/kit_drugs.js`) |
| Ultrasound README launch: `node studio/server.mjs` | `ultrasound/README.md:17` | No `studio/` folder in this repository |

A fuller earlier audit sits outside the repository at `~/Developer/overlord-asset-sources/research/engine/engine.md` (2026-11-11, 717 lines, with its own scripts). Its findings agree with this trace where they overlap; items from it that were not re-run here are marked as such.

---

## Addendum, 2026-11-23 (branch `pilot/crisis-mh`): what sections C, D and H say that is no longer true

The trace above is left as it was written. On this branch:

- **C.** Every one of the 28 recorded-only actions, and the recorded-only decisions, now says "recorded, not simulated" in the step list and the debrief, from one table (`world/js/effects.js`). `tools/effects_check.mjs` walks all 52 actions against the engine (7 change it, 17 read it, 28 are recorded). The actions themselves are unchanged: none was wired.
- **D.** Malignant hyperthermia is a playable drill in the 3D operating room (`docs/pilot/CRISIS.md`, `docs/pilot/crisis/malignant-hyperthermia/PACKET.md`). Cooling and stopping an allergen can be reached through `SimRunner`. After "resolved", CO2 production and the heat load return to baseline; after a "FAILURE" the patient is in circulatory arrest on every screen (`crisis-sim/docs/crisis-recovery.md`). The drill uses a timed, dose-dependent MH rule in which 1 mg/kg of dantrolene alone does not reverse the crisis; the classic console keeps the original rule. PaCO2 is now in the snapshot (B.2). CPAP, jaw thrust and bleeding control are still unreachable. Anaphylaxis was not wired: gap list in `CRISIS.md`.
- **H.** The suite is 53 files, 1,351 tests, all passing. New: `crisis-recovery.test.js` (18) and `crisis-drill.test.js` (29), which cover "the state left behind after a crisis resolves or fails" and "cooling ... outside the parity driver" from H.3, and part of "the whole `world/js` layer inside the suite". No expected-failure test was added or removed.

## Addendum, 26 Nov 2026: double dose through `recordDrugAction` (not on the student path)
`ScenarioManager.recordDrugAction(name, mg)` (crisis-sim/sim/scenario/scenarioManager.js:425) gives the ordered bolus and then
calls `recordStudentAction('Give'+name)`, whose `applyActionPhysiology` -> `tryAdministerDrug` gives that drug's default dose as
well (e.g. ephedrine 10 mg ordered -> 20 mg delivered; propofol 190 mg ordered -> 190 mg + 2 mg/kg). Found by the regional worker.
Reach: only the C# port-parity driver (crisis-sim/test/parityDriver.js) and some engine tests call it. The game's rooms and the
classic console give drugs through `SimRunner.giveBolus` (crisis-sim/ui/simRunner.js), which administers exactly the ordered
dose. The frozen parity fixtures encode the doubled behaviour, so it is left unchanged and recorded here; if the scenario path is
ever exposed to learners, record the action without the default dose (e.g. a flag on `recordStudentAction`) and regenerate the
fixtures with the change noted.
