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

## Second crisis: not built. Gap list

Anaphylaxis is the next most complete in the engine, and it was **not** wired, because a drill on today's rule would teach false things:

| Gap | Evidence | What it needs |
|---|---|---|
| Any epinephrine dose reverses it | `advanceAnaphylaxis`: `resolve = clamp01(Ce / 0.6) x 0.025`; 10 mcg and 100 mcg both resolve it within about a minute | A dose-dependent rule like the MH profile, with grade-appropriate doses. Sources read and ready: Garvey 2019 (doi:10.1016/j.bja.2019.04.044) "initial doses for Grades II (20 μg) and III (50 μg)"; NAP6 (doi:10.1016/j.bja.2018.04.015) |
| It reaches arrest about 3.5 minutes after onset from a normal baseline | ENGINE.md D.1 | A timed onset with a severity grade; faculty to set the clock |
| Fluids do not interact with it except through blood volume; the loss is fixed | `bloodVolumeFraction` floor 0.6 | "an initial crystalloid fluid bolus (rapid administration) of 0.5 L for Grade II and 1 L for Grade III" (Garvey 2019) as a judged step, and a volume response |
| The capnogram and minute ventilation do not change with bronchospasm | ENGINE.md D.1 | Out of scope here |
| No skin signs, no tryptase | not modeled | Recorded-only actions, labelled |
| Stop-the-trigger is now reachable (`stopSuspectedAllergen`) and the post-resolution and arrest states are fixed | this branch | done |

The framework side is ready for it: `drugDose` judges take `min`/`max` in mcg, `fluid` and `allergen` judges exist, and `STATE_KEY` already maps `Anaphylaxis`. The drill list shows anaphylaxis as "Not built yet" with the reason.

Other crises, from ENGINE.md D: bronchospasm (no capnogram or MV change), laryngospasm (rate, MV and capnogram stay normal while obstructed), hemorrhage (cannot be survived through `SimRunner`: no bleeding control), LAST (indistinguishable treated from untreated), tension pneumothorax and VF (static presets, no treatment). Each needs engine work before a drill would be truthful.
