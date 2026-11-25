# Regional and neuraxial work (roadmap rows S4, S6, S7), branch `pilot/regional-neuraxial`, 23 to 24 November 2026

Nothing here has been reviewed by faculty. Sources were opened on 23 November 2026 and are listed in
`world/data/neuraxial.js` (`SOURCES`) and `crisis-sim/docs/neuraxial-model.md`.

## The four rooms touched, by the three milestones of ROOMS.md

| Room | (a) opens | (b) controls respond | (c) complete assessed activity | What is saved | Placeholder / not built |
|---|---|---|---|---|---|
| Procedure room | yes (`?go=procedure` or on foot) | yes: two cases on the panel; in a case every button, the drawing of the back, the needle strip, the body's test points, the clock speed | **yes, two.** (1) A spinal for a knee arthroscopy: monitors, position, crests and space, sterile order, local, needle through eight named layers to free flow of fluid, dose, then the block's height from the engine, level by cold or pinprick, modified Bromage, cuff, fluids and vasopressors, oxygen, help, recovery, debrief with a timeline plot and a 14-item draft checklist. (2) Taking over a rising block (16 mg, head-down): 7-item checklist | `game.neuraxial.attempts[]` (kind, dose, space, position, peak level, lowest pressure, rate and saturation, each level and Bromage recorded with the model's value, treatments with times, checklist item by item); two rows in `learning.attempts` (`neuraxial.<kind>.checklist`, `neuraxial.sensory-level`); `progress.spinalDone` | The figure lies flat and is not posed sitting; no tilt is drawn; no needle in 3D; layer names appear as the needle passes them (the path is taught, not tested); no variability between patients; central line placement is not built |
| Labor room | yes (`?go=labor`) | yes | **yes.** Labor epidural: monitors, position, landmarks, sterile order, local, loss of resistance at the epidural space (going further is recorded as a dural puncture), catheter, aspiration, test dose read from the legs and the heart rate, 5 mL increments of dilute bupivacaine, level check, treatment of low pressure, debrief with a 14-item draft checklist. The second attempt hides a catheter in the cerebrospinal fluid | as above, `kind: labor`, plus the test-dose reading and `progress.laborEpiduralDone` | No fetal physiology and no pregnancy physiology (said at the door, in the case and in the debrief); no intravascular catheter (the engine's epinephrine does not show it); figure is a borrowed generated body |
| Regional bay | yes (`?go=bay`) | yes: sequence button, label toggle on the picture | **yes, now opened at the stretcher**: the same sequence as before (narration, four levels, identification, a case, questions) opens with the bedside view held beside the model on screens 900 px or wider; on narrower screens the model covers the room | unchanged (`learning.attempts`, `game.cases`, `progress.regionalDone`) | The room is a held picture while the model is open; the unit shows one recorded published still (interscalene view), not a live or simulated image; no probe or needle skill; the recorded-clip trainer is switched off for the pilot (licence of its clips not established) |
| Operating room | unchanged | the learner's gloved hands are drawn while a syringe is drawn up, labeled, held and pushed; the plunger can now be pushed (defect D5 fixed) | unchanged (the general anesthetic) | unchanged | hands on this one task only; see `docs/pilot/HANDS.md` |

## Checks added

| Check | Command | Result on 24 November 2026 |
|---|---|---|
| Neuraxial model | `cd crisis-sim && npx vitest run test/neuraxial-system.test.js` | 40 of 40 (whole suite 1,344 of 1,344) |
| Cases without a browser | `node tools/neuraxial_case_check.mjs` | 35 of 35 |
| Rooms through the UI | `uv run --with playwright==1.65.2 python3 tools/neuraxial_check.py OUT tools/test-account.example.json 8241 --all` | 138 of 138 (46 each at 1440x900, 820x1180 touch, 390x844 touch) |
| Hands | `... tools/hands_check.py OUT tools/test-account.example.json 8243` | 90 of 90 |
| Faculty pages | `node tools/neuraxial_faculty.mjs` | writes `docs/pilot/faculty/neuraxial-model.html`, `neuraxial-cases.html` |

## Ultrasound provenance (S7)

The switch is the content set (`core/contentSet.js`, field `ultrasoundTrainer`: offered in `legacy`, absent in `pilot-original`); `data/world/pilot-content.json` is the provenance record. The five clips are byte-identical to files of the Regional-US/brachial_plexus
dataset, whose README says de-identified and "non-commercial data use agreement"; the agreement text and a licence were not
found, so redistribution is not established and the pilot set does not offer the trainer. Files are kept. The bay shows Fig. 2 of
Beals et al., The Ultrasound Journal 2019;11:15, doi:10.1186/s13089-019-0131-x, CC BY 4.0, cropped into its two panels
(`assets/ultrasound/interscalene/SOURCE.json`, `assets/LICENSES.md`, `data/world/credits.json`).
