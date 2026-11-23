# Is there enough for a Simulation Center? And how scrubs are earned

Written 2026-11-19 from the code on `overlord/integration` (b8f3645), not from the status files. Where a number is
given it was counted by running the code. Nothing here was judged by eye; nothing clinical is asserted beyond what the
repo's own content says.

## Verdict

**Yes, as a small building of four rooms. Not yet as a full skills center.**

The app has one strong thing a sim center needs: a real physiology engine that runs whole anesthetics and scores them
against the program's three rubrics. It has almost nothing a *task-trainer* room needs: outside two sensors and the
syringes, no single skill is done with the hands. A sim center built today would be honest as "the place you run
check-offs and crisis drills before the hospital", and thin as "the place you practice individual skills".

## Inventory: what a learner actually does today

"Reach" is how you get there from the 3D world. "Hands" means you pick up and place a thing; "step" means you press,
type or say a named step and the engine or rubric responds.

| # | Activity | Files | What the learner does | Reach from world | State |
|---|---|---|---|---|---|
| 1 | Whole general anesthetic (standard induction, RSI, emergence) | `world/js/periop.js`, `cases.js`, `crisis-sim/` engine, `data/rubrics/` | Runs the case from first monitor to handover, from memory (typed or spoken) or with the step list. Engine drives the monitor. Debrief against the rubric; pass rule is the rubric's own | Yes: pre-op bay, then OR | **Real.** 41 of 56 patients can run. Most rubric items are "done, not judged" (dose, drug choice and settings are not graded; the code says so) |
| 2 | Monitors on by hand (oximeter, cuff) | `world/js/bedside.js`, `hands.js`, `body.js` | Picks up the probe or cuff and puts it on a ringed site | Yes, inside a case | **Real hands.** Site choice does not change the reading |
| 3 | Drugs by hand | `world/js/kit_drugs.js`, `data/world/formulary.json` | Carries a labeled syringe to the IV port, connects, holds the plunger; each part is recorded with its time | Yes, inside a case | **Real hands.** Syringes arrive already drawn up and labeled: no drawing up, no dilution, no dose math |
| 4 | Laryngoscopy, tube, mask, vent, vaporizer | `world/js/periop.js` (`ACTIONS`) | Step only. "Insert the blade", "Pass the tube" are one press each | Yes, inside a case | **Step, not skill.** The engine decides the attempt; it does not depend on what the learner did |
| 5 | Machine check | `cases.js` action `machine` | One press: "Machine check confirmed" | Yes, inside a case | **Stub as a skill.** No checkout procedure exists anywhere in the repo |
| 6 | Patient positioning | `world/js/positions.js`, `data/world/positions.json` | Nothing: the case's position plan is shown and recorded, and the team turns the patient. One figure (p25) can be posed | Yes, inside a case | **Display, not practice** |
| 7 | Endoscopy: sedation or general? | `world/js/periop.js` | Decides how patient p25 is done, then runs it as an RSI | Yes: bay, then endoscopy suite | **Real, one patient.** The room does not grade the decision |
| 8 | Pre-op: chart, interview, care plan, grade | `student.html`, `ui/studentWorkflow.js`, `ui/carePlanSheet.js`, `data/mock-or-day/` | Reviews a chart, asks the patient questions, fills a two-page plan, gets it graded | Yes: embedded at each bay | **Real.** All 56 answer keys are marked `draft`, "not validated teaching content". The plan is stored outside the world save |
| 9 | Brachial plexus: handle the model, then name it unlabeled | `world/js/learn.js`, `atlas.js`, `world/data/plexus.js` | Turns, peels and isolates the model (6 steps), then an 8-item unlabeled round from a pool of 20 | Yes: gallery | **Real** identification. Anatomy, not a procedure |
| 10 | Regional series (4 levels, identify, case, questions) | `world/js/learn.js`, `world/data/regional.js` | Identifies 5 of 8, chooses and defends an approach in 2 cases, answers 4 of 5 questions | Yes: gallery table and regional bay | **Real reasoning.** Its own disclaimer: it does not show how to perform a block (no needle path, image or dose) |
| 11 | Airway and neck CT exhibit | `world/js/scan.js` | Sections the model against the scan, then finds structures unlabeled | Yes: gallery | **Real** identification. One scan, AI-segmented, not radiologist-checked (stated in the file) |
| 12 | Ultrasound trainer: "call it first" | `ultrasound/js/app.js` | Freezes a recorded clip, clicks where the nerve is or abstains, reveals against ground truth | Opens in a new tab from the regional bay | **Real, narrow.** 5 recorded clips. No probe, no scanning, no needle |
| 13 | Live sim console with 12 injectable complications | `ui/liveSimView.js`, `crisis-sim/ui/simRunner.js` | An instructor (or a learner alone) drives the engine: drugs, airway, vent, and injects any of the engine's 12 complication types (bronchospasm, high spinal, anaphylaxis, MH, hemorrhage, laryngospasm, local anesthetic toxicity, tension pneumothorax, VF and others) | **No.** Classic app only (`index.html`) | **Real engine, flat-screen console.** Not in the 3D world |
| 14 | Scripted crisis scenarios with scoring (high spinal, MH, RSI hypotension) | `crisis-sim/sim/scenarios/*.json` | Would be: manage the crisis, scored on expected and dangerous actions | **No.** Loaded only by tests | **Built, unlinked.** No screen opens them |
| 15 | Carson-Newman teaching cases (2) | `crisis-sim/sim/scenarios/cn_preassessment_*.json`, `ui/liveCaseView.js` | Staged chart, assessment and plan | Classic console only | Real |

**Reading and quiz content (not practice):** 7,498 questions in `data/questions/` and `data/recall-questions*.js`
(5,518 single-answer, 546 multi-answer, 547 typed, 887 free-recall; every non-recall item has a rationale), the classic
quiz modes, the plexus film, the block reference cards, and static diagrams. The 33 world items carry NBCRNA outline
codes; the big banks are filed by course and week only.

**Dead or fake:** `legacy/legacy.js` has an "NCE Mode" (170 random legacy questions) that nothing calls. The labor room
and procedure room are rooms with equipment only, and say so at the door. The regional bay's ultrasound unit is a model
with no probe.

## The minimum Simulation Center

| Room | What goes in it | Exists today? |
|---|---|---|
| **High-fidelity sim OR** | The three rubric check-offs (rows 1 to 4) on the four rubric patients p51 to p54, repeatable | Yes: move, don't build |
| **Crisis room** | Rows 13 and 14: the 12 complications and 3 scored crisis scenarios | Engine yes, room no. Needs a 3D front end like the OR's |
| **Skills lab (task trainers)** | Monitors and syringes (rows 2, 3), the ultrasound "call it first" station (row 12) | Three stations only. This is the thin room |
| **Debrief room** | The debrief sheet, the case archive, attempt-beside-attempt comparison (now on the studio desk) | Yes: move |

**Gaps, most important first.**
1. No airway task trainer: mask ventilation, laryngoscopy and intubation are one press each.
2. No machine checkout.
3. No drug preparation: drawing up, dilution, labeling, dose calculation by hand (239 dose questions exist in the week-2 bank; no hands-on).
4. No positioning practice by the learner.
5. No regional or neuraxial procedure of any kind, and no ultrasound scanning.
6. Crisis management cannot be reached from the world.
7. IV access, arterial line, and sedation cases do not exist (the OR runs only general anesthetics with a tube).

Building gaps 1 to 3 would make the skills lab real. Until then the building stands on the sim OR and the crisis room.

## Where each thing goes

**Merriwether University campus (school):** the anatomy gallery (plexus journey, airway CT exhibit, atrium figure), the
regional series, the study studio with the collection, the question banks, the recall cards, and the record sheet. The
NCE is sat here.

**Simulation Center (practice, retakes, prep):** the rubric check-offs on p51 to p54, the crisis room, the skills
stations, the ultrasound trainer, the debrief room, and the two teaching cases. Anything here can be repeated without
consequence.

**Hospital tower (clinicals):** pre-op holding with the day's schedule, the chart, interview and care plan, whole cases
on the other patients (35 general cases run today), the endoscopy suite, recovery, and the labor and procedure rooms
when they have content.

**Should the sim center gate the tower? Yes.** Today nothing is gated: the OR is open from the first minute and
`places.js next()` only suggests an order. The gate proposed below is six tasks. The door should say what is left, not
just be locked.

## Earned scrubs

**What counts as progress today** (all in the world save): `filmDone`, `lessonDone`, four collection items
(`plexus-specimen`, `stimulator-layer`, `airway-sections`, `regional-patch`), a `case:` record for each regional case,
and every OR run under `game.or.cases` with its rubric result, whether it was from memory, and how it ended. **There is
no clinicals gate and no NCE.**

**The rule** (`world/js/wardrobe.js`):

| Tier | Earned by | Unlocks |
|---|---|---|
| Student | starting | street and school clothes |
| Clinical | all six tasks below | the base scrubs in two colors, with the school crest (`school_crest`) as an option |
| Graduate | passing the in-game NCE | every scrubs set, with the crest as an option on each |

The six tasks: (1) plexus specimen, (2) airway section set, (3) regional series patch, (4) standard IV induction
check-off, (5) RSI check-off, (6) emergence check-off. The first three are everything the campus assesses today. The
last three are the program's own three rubrics, passed by the rubric's own rule. A check-off counts only when run from
memory with the rubric closed, because the save already records anything else as "assisted" and never counts it.
A tier once reached is written into the save and kept.

**The NCE, proposed (not built).** 100 questions drawn from the app's own single- and multi-answer banks (6,064
items, each with a rationale), spread across the eight courses, no feedback until the end, pass at 75% (the same
"three in four" the app uses everywhere else), a 20-hour wait before a retake (the app's own "a day later" rule).
To sit it: clinical tier, plus 10 different tower cases taken to handover. It must say on its face that it is not an
NBCRNA exam and predicts nothing, as the world's questions already do. No new questions are written for it.

**Decisions that are the owner's.** All are single constants.
- Whether a check-off must be from memory (`CHECKOFF_UNAIDED`). I could not judge how hard that is to play.
- 10 cases before the exam, 100 questions, 75%: reasoned, not measured.
- The airway task depends on the CT exhibit's files being on the server; without them the gate cannot be passed.
- Existing players: nobody is grandfathered. A save that already meets the rule gets its scrubs on first load.
- The bank cannot cover a whole board outline: regional has 95 questions, pharmacology stops at week 5, and I did not
  check any question's clinical accuracy.

**Needs asset:** all eleven item ids in `wardrobe.js` (three street or school outfits, seven scrubs sets, `school_crest`).
The jogger and jacket sets are placeholders for whatever is sourced.

**A conflict to know about.** Today every character is one of four people in clinical clothing, and
`save.js ensureLook` gives everyone scrubs for free (`FREE_WEAR`). The new rule does not change what anyone looks like
yet: it only decides what is allowed. When student clothes exist, `FREE_WEAR` and the character screen have to follow
`wardrobe.js`. The street-clothed people on the unmerged `opus/cast` branch are the obvious first source.

Hook points are listed in `wardrobe.js` (`HOOKS`); only `save.js load()` is wired.
