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

---

# Round 2 (branch `pilot/regional2`, 24 to 25 November 2026): the procedures on a posed body

Nothing here has been reviewed by faculty. New sources opened on 24 November 2026: Rajendran 2025 (key sensory points, CC BY
4.0), Plaat 2022 (testing a block), Cantürk 2019 (depth of the epidural space, CC BY 4.0), StatPearls Epidural Anesthesia, and
the full text of Huang and Chang 2021 (population, technique, coding).

## What changed for a student

| Step | Before | Now |
|---|---|---|
| Position | recorded; the figure stayed flat | the body sits on the stretcher or bed edge, or lies on its side; in the care step it lies flat and tilts head-down or head-up with the stretcher |
| Landmarks | a drawing in the panel | markers on the body's back from behind: two crests to palpate (the line is then drawn at L4) and four unnamed spaces to choose from; the drawing remains as a second way |
| Needle | a strip in the panel; layer names appeared as the needle passed | a needle in the picture at the chosen space that moves in with each advance, a depth readout in millimeters, and checkpoints where the layer must be named before the needle can go on (spinal: supraspinous ligament, ligamentum flavum, epidural space; epidural: interspinous ligament, ligamentum flavum). A name is shown only once it has been given; the rest are in the debrief |
| Catheter | one button | threaded by centimeter marks against the needle's 5 cm; the needle cannot come out until the tip is in the space; the mark at the skin and the length in the space are shown and recorded (5 to 6 cm credited, with the source's note that there is no agreed figure) |
| Sensory level | 12 points on a drawing, one side | 24 key sensory points (S1 to C3), both sides, as markers on the body in three views (whole body, chest and abdomen, legs) and as a list in the panel; the answer is the engine's block at that moment; a recorded level counts as tested only when it and a normal point above it were tested on both sides |
| What an attempt holds | the second labor attempt always hid the intrathecal catheter | drawn from a seed kept with the attempt: spinal typical 55% / spreads high 25% / does not develop 20%; epidural catheter epidural 60% / intrathecal 40%; any of them on any attempt. Scored on recognition (aspiration, test dose read from the legs and the heart rate, level found on the body, telling the team) |
| Who is offered a spinal | the room's own two patients | also the day's scheduled patients booked for a spinal (classic set: four offered, the cesarean patient not offered because the study excluded pregnancy); anyone outside the regression's published range is "not offered here" with the reason |

## The body is a stand-in (said on screen)

Only one figure in the build has a skeleton: `assets/people/hero/p25_lod1.glb`, an adult male body made for another fictional
patient. `world/js/neuraxial_pose.js` poses it at run time by turning its joints from the lying pose and uses it in all three
cases, including the labor case. Landmarks, needle and test points are placed on it by rule (shares of the hip-to-C7 line and
the rig's joints), not from measured anatomy.

## Engine

- The regression's own coding is now applied (S5 = 1): every block is one segment lower than in round 1.
- `regressionSupport` and `REGRESSION_POPULATION`: ages 20 to 99, 132 to 186 cm, 36 to 119 kg, body mass index 16.6 to 40, 2.5 to
  16 mg, not pregnant. Inside every range a prediction above T1 (the highest level the study saw) is flagged.
- Ephedrine (round 2, resumed 26 November): the engine added doses in a straight line with no ceiling, so eight 10 mg doses a minute
  apart took a blocked patient's mean pressure to 130. That is an engine defect against the label, which says repeated doses can
  produce tachyphylaxis (Akovaz, ephedrine sulfate injection, section 5.2, DailyMed setid e92f3eda-33eb-4b34-9e8b-db8d32a5dbd9).
  `sim/drugSystem.js` now fades each dose once more than 20 mg were given recently (60-minute half-life, scale 15 mg; the
  amounts are engineering assumptions for faculty). The first 20 mg act as before, so the frozen C# parity fixtures still match.
  Tests: `crisis-sim/test/ephedrine-tachyphylaxis.test.js` (5) and one case check (80 mg now peaks near MAP 111). The case still
  flags a total above 30 mg. Found on the way, not changed: `scenarioManager.recordDrugAction('Ephedrine', 10)` reaches the drug
  system twice (once directly, once through `GiveEphedrine`), 20 mg for one order; the C# fixtures freeze that, so it is a question
  for the lead, not fixed here.

## How to try it

`python3 tools/dev_server.py 8241`, sign in, walk to the procedure room (east of the court, near the entrance) or the labor room
(far west) and press E; or `?go=procedure`, `?go=labor`, `?go=bay`. To choose what an attempt holds, in the console:
`__ov.neuraxial.testSeed(n)` before pressing the start button, or `__ov.neuraxial.start('spinal', { variant: 'failed' })`.

## Checks (25 November 2026)

See the table in the worker's report; commands: `cd crisis-sim && npx vitest run test/neuraxial-system.test.js` (43),
`node tools/neuraxial_case_check.mjs` (51),
`uv run --with playwright==1.65.2 --with numpy --with scipy python3 tools/neuraxial_check.py OUT tools/test-account.example.json 8241 --all`,
the same against a pilot export on the real server, and `tools/neuraxial_capture.py` for the 3840x2160 stills and clips.

## Round 2, resumed 26 November 2026 (Opus worker)

### Ultrasound still (S7): rechecked against the source

- Licence: CC BY 4.0, read in the publisher-supplied article XML (Europe PMC, PMC6638603) and in the PubMed Central open-access
  record (`license_code: CC BY`). The file in the build is byte-identical to the record's figure (md5 4079407b...07dc4, rechecked).
- Attribution: on the panel (source link, licence link, credits), on the unit's 3D screen ("Beals et al., Ultrasound J 2019, Fig. 2
  · CC BY 4.0 · cropped"), in `assets/LICENSES.md` and `data/world/credits.json`, with the change stated (cropped into its panels).
- Orientation and labels: shown as published, not mirrored. The authors' labels (SCM, AS, C5, C6, C7, MS, CA) are burned into
  their lower panel and are the only labels shown. The machine's orientation mark ("m") is at the upper left of the picture; CA lies
  lower left and MS right. The source states no side of the neck, no medial/lateral edge, no probe position, no level and no depth
  unit (ticks 0, 1, 2 have no unit). The screen says so; nothing in the build calls an edge medial or lateral.
- Laterality: unknown from the source. Not claimed.
- What one still supports: (1) naming the structures the authors labelled on one published interscalene picture (sternocleidomastoid,
  anterior and middle scalene, the C5 to C7 roots in the groove, carotid artery); (2) recognising that the roots lie between the two
  scalenes. It does not support: probe placement or orientation by the probe marker, scanning technique, the needle path or the
  spread (the caption asks for these but they are not drawn), side or level, or any skill with a probe. None of these is assessed.
- Interactive imaging (probe pose on the neck drives the image, marker agreement, in-plane and out-of-plane needle, spread) is
  NOT built and stays on the roadmap (row S7) as unfinished.

### Sensory test points

All 24 key sensory points from S1 to C3 are on the body, both sides (Rajendran 2025, CC BY 4.0: the ISNCSCI key points). Every
dermatome from T10 to L3 and from C6 up to C3 has its own point, so a level is read to the segment, which is the resolution of the
engine's level; points finer than one per dermatome would claim a precision the model does not have. Repeat checks over time
(regression three hours on) and the modified Bromage score are tested in both check suites.

### Starting a case on a slow connection (found on staging, fixed)

`start()` in `world/js/neuraxial.js` awaited the posed body (GLB + rig data) before painting the case's panel, so on a slow link the
door panel, with live start buttons, stayed on screen over a case that had begun (the round-1 check then failed reaching for the
level fold in the rising case). The panel is now painted at once, the patient's clock waits for the body, and a later start or
leaving the case wins over a load still in flight. `neuraxial_check.py` holds the body's data back 4 s inside the page and checks it.

### Checks on the merged branch (26 November, after pilot/integration ad8f094)

| Check | Result |
|---|---|
| `cd crisis-sim && npx vitest run` | 1,510 of 1,510 (adds `ephedrine-tachyphylaxis.test.js`, 5) |
| `node tools/cases_check.mjs` | 62 of 62 |
| `node tools/neuraxial_case_check.mjs` | 52 of 52 |
| `neuraxial_check.py ... 8241 --all` (classic set, dev server) | 212 of 212 |
| `neuraxial_check.py ... 8242 --all` (pilot export on the real server) | 209 of 209 |
| `sh tools/pilot_content_checks.sh EXPORT 8243` | all sections pass; export check 12 of 12 |
| `node tools/credits_check.mjs` | 163 of 163 |

---

# Round 3 (branch `pilot/regional3`, 26 November 2026): owner review of the OB patient's arms, the gown, the stretcher and the spinal kit

Nothing here has been reviewed by faculty. Report and stills: `~/Developer/crna-builds/overlord-pilot/regional3/` (REPORT.md).

- **The OB patient is the stand-in p25** (the only posable body: an adult male, made for another fictional patient). The labor room
  and the labor case now say on screen: "Stand-in body: not pregnant, not female." No female body with a skeleton and a licence
  for browser delivery is in the repository (REPORT.md, first section).
- **Arms.** Cause: fixed turns of the upper arms after the trunk was bent left the forearms pointing back into the hips. Now a
  two-joint reach (`reach()` in `neuraxial_pose.js`) puts the forearms on the thighs, hands toward the knees, palms down, keeping
  each joint's own twist; arm/trunk weight blends under 35% are cut at the armpit. Left lateral is rebuilt from lying flat (hips
  and knees drawn up, back curved, chin down), on the mattress and over the stretcher; the lower arm is left along the mattress
  (turning it further forward tore its skin).
- **Gown.** Simulated per pose and state in Blender (`tools/people/hero/r3/`); stitch lines on the shoulder and side seams and
  15 mm in from every edge; two ties at the top of the back: a bow when tied, hanging when open. Tied until positioning; at
  positioning the case's log says the ties are undone and the gown opened (not scored) and the picture changes. The jagged edge
  (p25's back opening cut on a grid of slices) is smoothed.
- **Stretcher.** Head-down and head-up turn the stretcher top only; the base stays on the floor. The side rail under the legs is
  lowered while the patient sits.
- **Spinal kit.** Students' steps and scoring are unchanged. A kit-based draft (15 steps, two kit contents lists, sources, kind of
  each step, proposed scoring, uncertainties) is served only to reviewer accounts named by the operator (`server/review.mjs`,
  `OVERLORD_REVIEWERS` or `<data>/reviewers.json`); faculty packet `docs/pilot/faculty/spinal-kit-sequence.md`
  (`node tools/kit_faculty_packet.mjs`).

| Check | Command | 26 Nov |
|---|---|---|
| Round 3 fixes | `uv run --with playwright==1.65.2 python3 tools/regional3_check.py OUT tools/test-account.example.json PORT` | 39 of 39 (27 Nov, round 3b: 59 of 59) |
| Review gate | `uv run --with playwright==1.65.2 python3 tools/kit_review_gate_check.py OUT PORT` (starts the real server) | 33 of 33 |
| Review unit tests | `node --test server/review.test.mjs` | 3 of 3 |
| Matched stills | `tools/regional3_capture.py OUT ACCOUNT PORT [labor|procedure]` | 13 per room |

# Round 3b (branch `pilot/regional3`, 27 November 2026): the gown remade

Lead's inspection of round 3: tied and open looked the same, the back and buttocks were bare, and the front was shredded.
Report and stills: `~/Developer/crna-builds/overlord-pilot/regional3b/`.

- **Causes.** (1) p25's gown was made for a patient lying on a mattress. Its back-opening edges stop 0.115-0.215 m either side
  of the spine, so the back was open whether or not it was tied. (2) Round 3 moved the cloth onto each pose by binding each point
  to the nearest skin triangle, then smoothing and pushing single points out of the skin. Neighbouring points bound to different
  limbs tore apart, and single points pushed from depth made spikes. (3) The skirt was too short for this body: in sitting the
  belly overhang takes up the front cloth.
- **Body measured** (convex hull of the skin section, arms left out). Chest 1.50 m and waist 1.51 m in every pose. At the hip
  joints: 1.24 m lying, 1.97 m sitting, 1.63 m on the side.
- **Construction.** One front panel and two back panels, which are p25's back panels extended across the spine, the left
  panel under the right. Overlap in the flat pattern is 0.20 m at the shoulder blades and 0.60 m toward the hem. Cap sleeves,
  shoulder and side seams, two neck ties, no waist tie. The hem is lowered 0.22 m. Reference for the open back and the
  twill-tape back ties: Wikipedia, "Hospital gown" (CC BY-SA 4.0). The panel sizes are engineering choices.
- **Simulation.** The body moves from lying flat into the pose over 100 frames, with gravity turning and the mattress coming
  in. While it moves, the skirt is held to the thighs; then the cloth settles. Open: the ties are released and each panel's
  edge band is fully held and drawn round the trunk to 0.15 m from the spine, from the hip joints up to 0.33 m above them,
  fading out by 0.50 m. A partial pin weight is a soft spring and did not move the cloth. Finish: Taubin smoothing, then a lift
  of points the game's own test finds inside the skin.
- **Checks.** `regional3_check.py` now uses 3% for every pose and state, counted separately on the front and the back, and
  requires the tied back to be covered over L2-L5: 59 of 59.

# Round 4 (branch `pilot/p1f-labor`, 2 December 2026): the labor patient's own body

Owner, 1 Dec: "The labor patient needs an appropriate pregnant female body, consistent identity before and during the case, and a
fitted gown." Unaccepted, for owner review. Nothing here has been reviewed by faculty. Stills and notes:
`~/Developer/crna-builds/overlord-pilot/review/labor-20261202/`.

- **What was wrong (both content sets: the room's code and data are the same in the export).** One name, three bodies. The case is
  Ms. Dalia Okonjo-Reyes, 29, 165 cm, 78 kg (`world/data/neuraxial.js`). At the door the bed held `people/patients/p02.glb`: the body
  of R. Delgado, a different fictional patient of the classic roster (30 y, 101 kg, light skin, brown hair), under a sheet. When the
  case started that figure was removed and the male stand-in p25 took its place (a heavy 58-year-old man built for Dale Swinford),
  with "Stand-in body: not pregnant, not female" on screen. And the bed in that room has its back section raised 32 degrees, but
  every body was laid flat: head and shoulders inside the raised section, legs past the foot of the seat from the knees down.
- **The figure.** `assets/people/labor/dalia.glb` (1.05 MB): MakeHuman via the same generator as the other patients
  (`tools/people/pp_body.py`), sized to her chart (BMI 28.65 wanted, 28.65 reached), MakeHuman's stock pregnancy shape at 1.55 of
  its full value (the other pregnant figures use 1.0), exported WITH its skeleton, which has the bone names `neuraxial_pose.js`
  turns. Girth at the belly's highest point 1.20 m, belly 0.42 m above the mattress lying flat. `tools/people/labor/build.sh`.
  This Mac CAN build it: the earlier note that figures cannot be built here was about the face-unit pack (blink and jaw shapes),
  which is still missing; this figure stores no face shapes.
- **One body.** `ROOMS.labor.figure = 'labor'`: the door shows that figure lying back on the bed, the case poses the same object
  (`regional3_check.py` checks it is the same object and that no other figure is in the room). If the file cannot be loaded the
  plain bay figure is shown, never another patient's.
- **Poses.** Lying: reclined on the raised back section, hips bent by the slope's angle, legs on the seat, hands on the seat beside
  the thighs. Sitting: knees 17 degrees apart each side with the belly between the thighs, thighs sloping 14 degrees down to the
  knees, back curved 36 degrees in all (the stand-in's 46), each wrist 4 cm above the thigh's own skin (found by a ray). On the
  side: hips 52 and 58 degrees, upper hand on the upper hip, lower hand on the mattress in front of the chest, and a plain pillow
  shape under the head sized to the gap. **All of this is an engineering assumption and needs faculty
  review**: the numbers were chosen so the body does not pass through itself, not from a positioning reference.
- **The gown** (`tools/people/labor/gown.py`, five files, 70 to 78 KB each). Cut from her body lying at rest: 82 slices, each the
  convex outline of the trunk and thighs plus ease, so the belly sets the girth; widened 5 cm more toward the hem; split down the
  back 5 cm to her right of the spine and joined below the small of the back; scooped neck, armholes, short sleeves that follow
  the upper arms. Simulated in Blender on the body as the game poses it (20 + 60 + 40 frames, self-collision on). Open for the
  block it is a CUT SHAPE (a long oval from the nape to 6 cm above the hip joints), not a gown folded aside; on her side the 3.5 cm
  round the opening is held to the skin, because loose it fell across the spine.
- **On screen.** The labor room's three notes now say what the figure is: generated for this patient, not reviewed, not obstetric
  anatomy, positioning an engineering assumption (`LABOR_STAND_IN`, `LABOR_FIGURE`, `LABOR_FIGURE_TAG`).
- **Not done.** No pre-op holding entry, chart page or roster line exists for her in either content set: the labor room's door is
  the first place a student meets her, and writing a chart for her is clinical content. In the classic set the roster has its own
  labor-epidural patient (p14, M. Espinoza, 34 y, 98 kg), who is a different fictional patient and is not the labor room's. No
  fetal monitor belts, IV line or blood-pressure cuff on the body. No face shapes (she cannot blink or open her mouth).

| Check | Command | 2 Dec |
|---|---|---|
| Labor figure and chart agree | `node --test tools/labor_figure.test.mjs` | 3 of 3 |
| Round 3 and 4 fixes | `tools/regional3_check.py OUT ACCOUNT PORT` | see the review folder's NOTES.md |
| Stills | `tools/labor_capture.py OUT ACCOUNT PORT [PREFIX]` | 23 per run |

