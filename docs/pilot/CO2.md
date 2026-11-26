# Carbon dioxide in the engine: what is computed, what is shown, what it is not (roadmap S3, V2)

Written 26 Nov 2026 on `pilot/eng2`. This covers exposing and explaining values the engine **already computes**. It changes
no physiology: the CO2 rules, their constants and their limits are as they were. The sedation and spontaneous-breathing layer
is out of scope (docs/pilot/SEDATION-BLOCKER.md). Nothing here is faculty-reviewed.

## 1. Does the engine compute an arterial PaCO2? Yes, as one value for the whole patient

`crisis-sim/sim/ventilatorSystem.js`, `updateCO2` (the CO2 step, around lines 315-361), holds one state variable,
`patient.paCO2`, in **mmHg**, and moves it every step:

| Rule | How `paCO2` moves | Limits |
|---|---|---|
| `stores` (the 3D room sets it: `world/js/cases.js`) | dPaCO2/dt = (VCO2 - VA x PaCO2 / 0.863) / 55.6 mL per mmHg. Steady state: PaCO2 = 0.863 x VCO2 / VA | 10 to 150 |
| `legacy` (engine default) | VA > 0.3 L/min: moves toward 0.863 x VCO2 / VA with a 25 s time constant. Otherwise rises 0.06 x VCO2/200 mmHg per second | 10 to 130, apnea rise to 150 |

VCO2 is in mL/min and VA (alveolar ventilation) in L/min. VA = (tidal volume - dead space) x rate x airway patency, where the
tidal volume is the ventilator's measured volume when ventilated, and when breathing either the patient's own (`stores`) or a
fixed 400 mL (`legacy`). Dead space is max(60 mL, 2.2 mL/kg x total weight). Both are engineering assumptions; ENGINE.md B.1
has file:line for each.

**What the value is.** It is the engine's arterial CO2. It is called `paCO2` in the code, and EtCO2 is derived from it. It is
also the only CO2 value the model has. There is no separate alveolar, mixed-venous or tissue CO2, no blood gas, and no
arterial-alveolar difference. The equation it uses (0.863 x VCO2 / VA) is the alveolar ventilation equation, so the model
treats arterial and alveolar CO2 as the same number. On screen and in the debrief it is labeled "the model's arterial CO2
(PaCO2)", with that explanation. It is never presented as a measured or blood-gas value.

**What it does during circulatory arrest.** The step returns early. `paCO2` stays where it was, and EtCO2 falls toward zero
within about a minute while ventilation continues (`:342`).

## 2. EtCO2 and how it differs

| | PaCO2 (model) | EtCO2 (model) | EtCO2 the learner saw |
|---|---|---|---|
| Source | integrated as above | `paCO2 - 3`, clamped 0 to 150 (`:360`) | the model EtCO2, shown only while the gas line samples (see below) |
| Unit | mmHg | mmHg | mmHg |
| On the monitor | never | number and capnogram | yes |
| In the snapshot (`simRunner.snapshot()`) | `paco2` (new) | `etco2` | (the room's `gas` gate in `world/js/cases.js`) |

- **The gap is a fixed 3 mmHg in this model**, whatever the ventilation, dead space, lung disease or cardiac output. That is an
  engineering assumption (ENGINE.md B.1). How large the gap should be, and what should widen it, is a question for faculty
  (question 1 below). This document makes no clinical claim about the size of the gap in patients.
- **When the monitor shows EtCO2.** The room shows the number and the trace only when a sealed mask (preoxygenation done) or a
  tube with the circuit connected is in place, and the engine reports a capnogram (`world/js/cases.js`, `gas`). The engine's
  own `capnogramPresent` is true for an awake patient with nothing connected. The room hides it.
- **The capnogram's shape** is one fixed shape per breath, scaled to EtCO2. It does not change with airway resistance,
  rebreathing or obstruction (ENGINE.md B.2). This is unchanged.

## 3. What changed on this branch (display and plumbing only)

| Change | Files | Test |
|---|---|---|
| The snapshot publishes `paco2`, `va` (the L/min the CO2 step used), `deadSpace` (the mL it used) and `co2Rule`. The ventilator keeps read-only copies `lastAlveolarVentLMin` and `lastDeadSpaceMl`. The model's arithmetic is not touched. | `crisis-sim/ui/simRunner.js` `snapshot()`, `crisis-sim/sim/ventilatorSystem.js` `updateCO2` (two assignments) | `crisis-sim/test/co2-exposure.test.js`: `paco2` equals the state, `etco2 = paco2 - 3` under both rules, and the steady state equals 0.863 x VCO2 / VA. A run with snapshots read ends at the same PaCO2 as one without. `tools/engine_probes/probe_b_co2.mjs` reproduces its CSVs byte for byte after the change. |
| The capnogram no longer clips at 50 mmHg in the 3D room. The trace's full scale steps 50, 75, 100 mmHg. It comes back down only below 90 % of the step under it, and the monitor labels the scale ("trace 0-75") when it is not 50. The classic display keeps the old fixed 0-50 scale (default). | `ui/liveWaveformRenderer.js` (`co2Scales` option, `co2ScaleMax` in the snapshot), `world/js/cases.js` (passes the steps), `world/js/clinical.js` (label) | `co2-exposure.test.js`: 53 and 67 mmHg no longer draw the same flat top. The default is unchanged. No flicker at the boundary. |
| The debrief has a "Carbon dioxide" section. It gives the EtCO2 the monitor showed (first, lowest, highest with its time, last, and for how long it was shown) or says it was never shown. It gives the model's PaCO2 (start, range, highest with time, end). It explains in plain words how these numbers are made and that faculty have not reviewed the rule. The case record keeps the same values (`co2Values`). | `world/js/co2_record.js` (new: `attachCo2Record`, `co2DebriefHTML`), `world/js/cases.js` `createCase` (one call), `world/js/periop.js` debrief panel and record | `tools/co2_record.test.mjs` (the three values kept apart, the never-shown case, the wording) |

## 4. Plots (reproducible)

`uv run --with matplotlib python3 tools/co2_plots.py` re-runs `tools/engine_probes/probe_b_co2.mjs` against this checkout and
draws the plots into `docs/pilot/co2/`. No drug is given in any run: only ventilator settings and a ventilator-off apnea.

| File | What it shows |
|---|---|
| `co2_case1_70kg.png` | 70 kg adult, awake on room air for 10 min, then tube and ventilator 500 x 12 for 30 min. Under `legacy` the awake patient settles at 49 (the 400 mL assumption). Under `stores` it drifts down to about 38 at 10 min. On the ventilator both settle near 41. |
| `co2_case2_139kg.png` | 139.4 kg adult, then 560 x 12. `legacy` sits at its 130 limit awake. On the ventilator `stores` climbs to about 100 at 30 min, and still rises. With dead space on ideal weight (an existing, unused switch) it climbs to about 68. |
| `co2_case3_70kg_ventilation_changes.png` | 70 kg on the ventilator: under-ventilated 300 x 8, 3 min apnea, back to 500 x 12, then 500 x 24. `legacy` jumps within about two minutes of each change. `stores` moves over tens of minutes, and is still at about 52 after 15 min of normal ventilation following the apnea. |
| `co2_steady_state_by_weight.png` | Steady-state PaCO2 by adult size: awake under each rule, and on a fixed 500 x 12. Production and dead space scale with total weight, and a fixed ventilator setting does not. |

The lower panel of each case plot is the alveolar ventilation as the patient model reports it (the probe's `va` column).
While the patient breathes spontaneously, the `legacy` CO2 step uses a 400 mL tidal volume instead, so the ventilation it
works with is lower than drawn. The plot says so. The new snapshot field `va` gives the step's own value for future probes.

## 5. Questions for faculty (this branch adds none to the model; these decide it)

1. The PaCO2 - EtCO2 gap is fixed at 3 mmHg. Should it vary, and with what (dead space, cardiac output, lung disease)? Which
   source should the value come from?
2. Which rule should the learner meet: `legacy` (fast, the 400 mL awake assumption, limit 130) or `stores` (slow, settles a
   resting adult about 5 mmHg low)? (Also question 3 of `docs/overlord-world/CO2-FACULTY-REVIEW.md`.)
3. Total or ideal body weight for dead space and for CO2 production (case 2, and the bar plot)?
4. Should the debrief show the model's PaCO2 at all, given that no blood gas is drawn in the case? It is shown now, labeled
   as a model value. Removing it is one line in `world/js/co2_record.js`.

## 6. Demonstrated defects listed for faculty, not fixed here

These are physiology choices, not display bugs. They are listed and left unchanged, as the work order says. Each is reproduced
by the plots above and by ENGINE.md B.3-B.4: the resting offset under `stores`; the `legacy` rule's 400 mL awake assumption
(a 139 kg awake adult sits at the 130 limit); total-weight scaling against fixed ventilator settings; and `stores` taking
tens of minutes to return after an apnea.
