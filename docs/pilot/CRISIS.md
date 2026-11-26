# Crisis drills: how they are built, and what the next ones need

Branch `pilot/crisis-mh`, 2026-11-23. Roadmap rows S1 and S8, and the crisis parts of S9.

## The pieces

| Piece | File | What it holds |
|---|---|---|
| Case file | `data/world/crises/<id>.json`, listed in `index.json` | Everything specific to one crisis: objective, fictional patient, starting state, trigger, cues, the actions the room offers (each marked simulated / reads / recorded), end rule, time targets, checklist with quoted sources, assumptions with labels, what is not simulated |
| Runner | `world/js/crisis.js` | `validateDrill`, `buildStartingRunner`, `createDrill`. A drill is an ordinary room case (`createCase` with `prepared`) with a trigger, cue stamps, drill actions, an end, and `drillDebrief()` / `drillResult()` |
| Page | `world/js/crisis_ui.js` | The drill list, brief, action list and debrief markup. `periop.js` owns the buttons |
| One table of effects | `world/js/effects.js` | For every room action and decision: simulated, reads, or recorded. The source of every "recorded, not simulated" on screen |
| Scripted runs | `tools/crisis_scripts.mjs`, `tools/crisis_probe.mjs` | Shared by the tests and the packet plots |
| Faculty packet | `tools/crisis_packet.py` -> `docs/pilot/crisis/<id>/PACKET.md` | Generated; never edited by hand |
| Checks | `crisis-sim/test/crisis-recovery.test.js`, `crisis-sim/test/crisis-drill.test.js`, `tools/effects_check.mjs`, `tools/crisis_check.py` | see `docs/pilot/crisis/README.md` |

## The case file, field by field

- `review` must read exactly "AI-drafted, awaiting faculty review" or the file is refused.
- `patient`: an original adult (18 or older, 20 kg or more). `start.offstage`: steps run on the engine's public calls before the learner arrives (`wait`, `drug`, `do: preoxygenate | intubate`, `machine`, `volatile`, `stimulus`, `fluid`). `start.inPlace`: room actions already done.
- `trigger`: `complication` (today `MalignantHyperthermia` or `Anaphylaxis`), `atSeconds` after takeover, optional `profile` (MH only).
- `cues`: `metric` from the engine snapshot with `riseBy`, `fallBy`, `atLeast` or `atMost`. Stamped when first true; `firstCue` is the one times are measured from.
- `actions`: `effect` plus, for simulated ones, `does` (`volatileOff`, `machine`, `cooling`, `labs`, `allergen`, `fluid`) or `goto` (a tab whose own controls are simulated). A recorded action with a `does` is refused; so is a simulated one with neither.
- `checklist`: each item has `judge` (`action`, `volatileOff`, `machine`, `ventilation`, `drugDose`, `toEffect`, `cooling`, `noTrigger`, `fluid`, `allergen`), `observed`, and `sources`: pairs of a source key and the exact passage. A criterion with no quoted passage, or a source with no https address and access date, is refused.
- `assumptions`: each needs a label containing "sourced", "engineering assumption" or "needs faculty judgement".

A new crisis that the engine already represents truthfully needs: one JSON file, one entry in `index.json`, scripted runs, and tests. No page code.

## Rules a drill keeps

- A drill starts only from "Crisis drills" (operating room station, or the menu's study list). `cases.js` and `periop.js` contain no call that starts a crisis (`tools/effects_check.mjs` asserts it and walks an ordinary case to confirm).
- Nothing is announced when the crisis begins. Cues are engine values, never painted numbers.
- A bedside finding the engine does not have (rigidity) is not offered at all, rather than scripted.
- Every attempt is kept in the save under `game.or.drills[id].attempts` (20 kept): outcome, times from the first cue, dose, peaks, each checklist result, whether the action list was shown.

## Round 2 (2026-11-24, branch `pilot/crisis2`)

### What a case file now also carries

- `families`: the bodies of guidance the drill cites, each with its source keys. **An item may be `critical` only if it quotes every family**; the file is refused otherwise.
- `protocol`: which family the drill teaches, why, the sentence shown on the briefing screen, and `status: "awaiting faculty decision"`.
- `scoring`: `status: "awaiting faculty decision"`, the option in force, and every option with what it does, for and against. There is no pass rule and no pass mark.
- `targets.kind: "drill convention"`: time figures are conventions of the drill. A step done later than its convention is still met; the debrief says it was later than the convention, and that the convention is not a clinical standard.
- `judge.type: "regimen"`: a first dose is matched to the cited regimen it fits (by dose, unit and route), and the debrief names that source, says whether it is the taught protocol, or says the dose is outside every cited source. A regimen may require continuation (`continued`), as the FDA dantrolene labels do.
- New judges: `drugAfter`, `infusion`, `maxDose`. New action effects: `does.epiIM`, `does.epiInfusion`. `keyTimes` lists the per-drill rows of the debrief's time table.
- `disagreements` and `questions`: printed in the faculty packet.

### Two reports, never combined

`drillDebrief()` returns `clinicalOutcome` (what happened to the simulated patient: controlled, still active, arrest) and `adherence` (items met, critical items met, the regimen matched, which steps were later than the convention). Neither is computed from the other and there is no `pass`. The debrief page prints them under separate headings and says so. A drill attempt is kept under `game.or.drills` only: it is not written to the learning record, the stage record or the practice exam.

### The second drill: perioperative anaphylaxis

Built: `data/world/crises/anaphylaxis.json`, on the timed, dose- and route-dependent rule (`crisis-sim/docs/crisis-recovery.md`, round 2). Packet: `docs/pilot/crisis/anaphylaxis/PACKET.md`. Tests: `crisis-anaphylaxis.test.js` (16) and the anaphylaxis block of `crisis-drill.test.js` (12). It ships as a drill awaiting faculty review and is connected to nothing else.

Still not true to life, and said on screen: no skin signs; the capnogram does not change; over-treatment shows as pressure and heart rate only; no second-line drugs; no resuscitation.

### Sensitivity

`node tools/crisis_sensitivity.mjs` runs both drills over grids of patient weight and age, starting ventilation, time of recognition, dose, timing, repeats, route, trigger on or off, fluids, hyperventilation and cooling, writes `docs/pilot/crisis/sensitivity.json`, and checks 24 directions (a later, smaller or less complete treatment must never do better). The packets print the tables, plots, and which assumption drives each block.

## Round 3 (2026-11-25, branch `pilot/crisis3`)

- **Source audit.** Every source carries `audit`: title, issuing body, version or date, formulation, population, route, the scenario it addresses, how it was read (full text or abstract only), and the passages relied on (each under 25 words, with section). A regimen is accepted only if its source was read in full, the passage is recorded, and its difference from the other sources was classified (`reconciliation`); `validateDrill` refuses the file otherwise. A regimen can be listed as `accepted: false` with the reason, so a learner who gives it is told what it is and why it is not accepted here.
- **Reported-only items** (`reportOnly`): items that read the model's outcome are shown and never counted.
- **Criticality** (`criticality`): two options, one in force, both counted in the debrief, marked as awaiting a faculty decision. `families.scope` records what each source covers and omits.
- **Per-attempt variation** (`variability`, `variationFor(def, seed)`): bounded factors on named profile numbers, drawn from a seed saved with the attempt. Seed null is the nominal patient, used by tests, packets and grids.
- **Unresolved assumptions** (`unresolved`): shown on the brief and beside the clinical outcome; `tools/crisis_sensitivity.mjs` writes, for each, what the learner sees and which items or conventions flip.
- **Debrief**: three sections (clinical outcome, protocol adherence, exercise timing), each opening with one sentence.
- **Response surface**: `node tools/crisis_surface.mjs` -> `docs/pilot/crisis/anaphylaxis-surface.json`, plotted in the anaphylaxis packet with a smooth-or-thresholded table per axis and a list of false guarantees looked for.

## Round 1 note, kept for the record: why anaphylaxis was not wired on 2026-11-23

On 2026-11-23 anaphylaxis was not wired, because a drill on the original rule would teach false things. The first three rows were fixed in round 2 behind a profile; the original rule remains in the classic console.

| Gap | Evidence | What it needs |
|---|---|---|
| Any epinephrine dose reverses it | `advanceAnaphylaxis`: `resolve = clamp01(Ce / 0.6) x 0.025`; 10 mcg and 100 mcg both resolve it within about a minute | A dose-dependent rule like the MH profile, with grade-appropriate doses. Sources read and ready: Garvey 2019 (doi:10.1016/j.bja.2019.04.044) "initial doses for Grades II (20 μg) and III (50 μg)"; NAP6 (doi:10.1016/j.bja.2018.04.015) |
| It reaches arrest about 3.5 minutes after onset from a normal baseline | ENGINE.md D.1 | A timed onset with a severity grade; faculty to set the clock |
| Fluids do not interact with it except through blood volume; the loss is fixed | `bloodVolumeFraction` floor 0.6 | "an initial crystalloid fluid bolus (rapid administration) of 0.5 L for Grade II and 1 L for Grade III" (Garvey 2019) as a judged step, and a volume response |
| The capnogram and minute ventilation do not change with bronchospasm | ENGINE.md D.1 | Out of scope here |
| No skin signs, no tryptase | not modeled | Recorded-only actions, labelled |
| Stop-the-trigger is now reachable (`stopSuspectedAllergen`) and the post-resolution and arrest states are fixed | this branch | done |


Other crises, from ENGINE.md D: bronchospasm (no capnogram or MV change), laryngospasm (rate, MV and capnogram stay normal while obstructed), hemorrhage (cannot be survived through `SimRunner`: no bleeding control), LAST (indistinguishable treated from untreated), tension pneumothorax and VF (static presets, no treatment). Each needs engine work before a drill would be truthful.
