# The hands-on airway: what exists, per capability

Written 2 Dec 2026 on branch `pilot/p1d-airway`. Four separate questions per row, because they are different things:
is the **asset** built, are there **controls** a learner can use, does it go through the **anatomical interaction**
(`world/js/airway_model.js`), and has it been **verified end to end** (which check, how many assertions). Nothing here is
reviewed by faculty; every number of the model is an assumption (`docs/pilot/faculty/airway-interaction-model.md`).
"Verified" means the automated check passed on an emulated phone (a Chrome window at a phone's size with touch): no real
phone and no headset was used.

Counts are of `tools/or_airway_check.py` unless a row names another check: 189 assertions; 189 of 189 on the pilot export (its case patient, a large female figure) on 2 Dec 2026, and 189 of 189 on the full repository (bay-1 figure), each in one uninterrupted run on the final code..

| Capability | Asset built | Controls | Anatomical interaction | Verified end to end |
|---|---|---|---|---|
| Macintosh blade | Yes: `laryngoscope_mac.glb` (authored, Macintosh 4) | Yes: picked up and dragged to the lips; then BLADE (advance, withdraw, carry across) and LIFT (along the handle; dragged down past nothing it levers) | Yes: tongue only short of the vallecula; seated in the vallecula plus lift raises the epiglottis; past it the epiglottis is pushed down; too deep; levering; scripted failure | `*-mac` runs, both phone sizes: 23 of 23 each (46), plus the `*-states` (17 each), `*-esophageal` (9 each) and `assisted` (7 + 3) runs |
| Miller blade | Yes: `laryngoscope_miller.glb` (authored, Miller 3; several dimensions assumed) | Yes: its own thing on the table, the same controls | Yes: its own line under the epiglottis; capture then lift raises it directly; too deep carries the larynx forward | `*-miller` runs, both phone sizes: 22 of 22 each (44); retry and too-deep in `*-states` |
| Tube | Yes: `ett_75.glb` (authored; outside diameter, length, cuff place assumed). Numerals at its marks are drawn in code: the model has lines only | Yes: TUBE (take, bring to the mouth, advance, withdraw) and AIM (steer the tip); a drag on the picture when no blade is in | Yes: the tip's path decides: between the folds, oesophagus, or blocked by a named structure; then between folds / cuff at folds / tracheal / main bronchus by where tip and cuff are | every state in `tools/airway_model.test.mjs` (14 tests); in the room: tracheal with each blade, blocked by the epiglottis, mainstem and back, cuff at the folds, oesophageal and recovery |
| Stylet | Yes: a node of the tube model | Yes: a tap on its ring (or the row) takes it out; it cannot be put back | Partly: with it the tip goes where it is aimed, without it 40 % as far and carried forward by the tube's own curve (model and unit test); in the room it is only ever taken out after placement | unit test "the stylet changes steerability"; removal in every manual run. Aiming without a stylet is NOT exercised in the room |
| Cuff | Yes: an `inflate` morph on the cuff and the pilot balloon | Yes: syringe onto the pilot balloon, press and hold to inflate; again to let it down | Partly: the cuff's place against the folds is the tube's state; air in the cuff is required before the engine is given the tube, and an inflated cuff is not drawn back through the larynx. No pressure, no leak | inflation in every manual run; let-down in `*-esophageal`; "cuff at the folds" in `*-states` |
| Circuit | Yes: elbow, Y-piece, two limbs | Yes: taken off the mask, put on the tube, and back | No anatomy; it is the last condition before the engine is given the tube | every manual run; taken off again in `*-esophageal` |
| Operator's view | Yes: `larynx_view.glb` (mouth to carina, CC BY-SA 4.0, stylised) hung in the figure's head through a stencil portal at the mouth, lit by the blade's lamp. A figure with no mouth to open (the stand-in mannequin) gets an opening drawn on its face | The picture is taken from the model's eye point (moved beside the flange) while the blade is in and you stand at Head of bed. It is magnified (80 mm at the teeth across the short side), with a labelled "Closer look (magnified)" (43 mm about the tip and the glottis). It changes only on entering the mouth and on that button. The handle above the hinge is a faint outline | Yes: the lining's morphs are the model's outputs; what the eye can see is counted per structure | camera fixed during drags, magnification and closer look, view report before and after lift, registration numbers: in each `*-mac` / `*-miller` run. Looked at on three figures in the repository (bay 1, p12, the mannequin) and on the pilot export's case patient |
| Tube misplacement states | Uses the same assets | The same controls: nothing special is needed to go wrong | Yes: oesophageal, blocked (epiglottis, arytenoid, fold, commissure, piriform recess), cuff at or above the folds, main bronchus | model: all states in the unit tests. No tell: the list ticks the tube on either lumen with the same words; credit settled at the debrief. Room: oesophageal + recovery (`*-esophageal`, 10 each), blocked / mainstem / cuff at folds (`*-states`). Arytenoid, fold, commissure and piriform blocks are verified in the unit tests only |
| Engine attempt lifecycle | Engine: one additive call, `endIntubationAttempt` (`crisis-sim`), node-tested | n/a | Starts when a blade or tube passes the teeth; succeeded only when tracheal + cuff + circuit; failed when nothing is left in the mouth; never on a timer | `tools/airway_engine.test.mjs` (6 tests); in the room: 45 s with no completion, pause, abandon, retry, blade change, scripted failure, two-attempt records |
| Hands on instruments | The gloved arms and solved poses exist (`arms.json`: `laryngoscope_grip`, `ett_pencil`) | n/a | n/a | **Not drawn.** `handshow.js` now accepts a request for a hand on each instrument, but from the operator's eye both solved poses are 37 to 103 degrees outside the wrist limits, so the arms stay hidden and the held state is shown in words ("held" on each control; `heldState: 'held-in-place'`). Verified: the fallback is reported, and `hands_check` (the syringe task) is unchanged |
| XR input | No headset asset | The hand-input interface (`or_manip.js` feed) takes 6-DoF poses; the operator's controls are not shown in XR | Yes, the same model: a tracked hand moves the blade along its line, across and along the handle, and steers the tube by the line it travels | synthetic two-hand run `tracked-hand-and-mouse` (11 of 11); `xr_check` 49 of 49. No headset. Levering from a tracked hand's rotation is not read |

## The grade of the view as rendered (added on `pilot/p1e-grades`, 2 Dec 2026)

| Capability | Built | Shown to the student | Basis | Verified |
|---|---|---|---|---|
| Grade of the laryngeal view (Cormack-Lehane 1, 3, 4 with Yentis-Lee 2a / 2b) | Yes: `gradeFromView` in `world/js/airway_model.js`, a pure function of the identity picture's counts; in `state().view` and in the record ("view as rendered: grade ...; provisional mapping, not faculty-reviewed") | **No.** Not on the screen, not scored, no threshold or alarm | The definitions are cited; the rule from picture to grade is an engineering assumption (six thresholds): `docs/pilot/faculty/laryngoscopy-view-grading.md` | `tools/airway_model.test.mjs` (2 more tests, 16 in all); `tools/lx_grade_check.py`: 36 of 36 (18 per blade) on the bay-1 figure: every grade produced with each blade by the controls, the lift passing 3, 2b, 2a, 1 in order, shallow, not carried across, levered, pushed on, the assistant's pressure, a tube in front, nothing on the screen, the record. Review pictures: `~/Developer/crna-builds/overlord-pilot/review/lx-grades-20261202/`. `tools/or_airway_check.py` on the same code: 189 of 189; node tests: 348 of 348 |

Changed with it in `world/js/or_view.js`, because the grade is read from the identity picture: the picture is 256 px (was 96);
each triangle is one structure (ids were blended across triangles before, and the edge of an arytenoid was counted as folds,
trachea and oesophagus); the reference is taken again when the glottis opens or closes. The counts in older review folders
were made before these changes.

## The tube at the mouth with the blade out, and the eye tape (added on `pilot/p1h-mouth`, 4 Dec 2026)

Owner, on the stills of 2 Dec 2026: "the tube isn't inside the mouth at all" and "the eyes should already be taped except
for before extubation".

**Cause, measured.** The airway model's teeth point is the middle of the opening with the jaw held wide by a blade (37 mm
between the incisors on the bay-1 figure, the `jawOpen` morph at 1.5), 18.5 mm below the upper incisors. With the blade
out the jaw went to 0.5 (about 12 mm between the incisors), which put that point about 6 mm below the lower incisors'
edge, inside the lower lip and chin. And because the model's larynx sits deep and toward the feet in this figure's neck,
its line from the teeth point to the tip leaves the head low over the chin: rays cast along the drawn tube met the skin
before the teeth point at every jaw opening from 0.5 to 1.2 (14 to 20 mm before it at 0.5).

**What is drawn now** (`world/js/or_tube.js` `tubeSeat`, `SHOW.JAW_TUBE`, `SHOW.TUBE_SEAT_*`). All of it is an engineering
assumption that needs faculty review; none of it is clinical content.

- With no blade in the mouth the jaw is held at the figure's own full `jawOpen` (1.0; about 25 mm between the incisors on
  the bay-1 figure). The lips do not close or deform round the tube; the tongue does not move aside.
- The tube is drawn through a point between the teeth (6 mm below the upper incisors' edge, 8 mm to the patient's right
  of the middle) and bent tighter than the model's arc (130 mm radius), so it stands out of the mouth.
- The mark at the teeth is still the model's depth and the drawn tube has that length between teeth point and tip. The
  drawn tip stops about 28 mm short of the model's tip, inside the neck (`state().tube.seat.drawnTipFromModelMm`).
  Route, depth, cuff and carina come from the model and do not read the drawing.
- With a blade in the mouth the tube is drawn on the model's own line as before; the two are blended with the jaw.

**Eye tape** (`world/js/periop.js` `fitTape`, `TAPE`). Two flat opaque rectangles 6 mm above the eye landmarks were
already drawn after the `eyes` step; the stills had no tape because the capture never pressed that step. They are now one
half-clear strip (40 x 20 mm) across each closed lid, each point dropped onto the figure's skin from its own eye
landmark, shown from `eyes` until `untape` (a case handed over asleep has `eyes` marked from the start). Size, direction
and one-strip-per-eye are engineering assumptions that need faculty review. Nothing is scored from the tape and no step
is refused without it.

Verified by `tools/mouth_tape_capture.py` (pictures and 19 checks) and one added check per by-hand run in
`tools/or_airway_check.py`; rays are cast along the drawn tube with no code shared with the drawing
(`tools/airway_drive.py` `TUBE_THROUGH`). The bay-1 figure was driven on both phone shapes; the figures of bays 2 and 3 once each on the phone on its side
(8 of 8 each); bay 4 for the tape on a handed-over case. The seat's numbers are constants, not measured per figure.

## 8 Dec 2026: the tube's drawing and the model are one thing again (branch `pilot/x2-tube`)

The 4 Dec section above is SUPERSEDED where it says "the drawn tube has that length between teeth point and tip. The drawn tip stops about 28 mm short of the model's tip" and
"the tube is drawn through a point between the teeth ... bent tighter than the model's arc (130 mm radius)": that drawing was the cause of the 28 mm. Now the tube crosses the
incisors' plane at ONE point (`entryNow` in `world/js/or_tube.js`: the model's teeth point with a blade in; against the upper incisors, blended with the jaw, once it is out),
the model is stepped from that point and the tube is drawn from it on the model's own bend, through the gate (the cords) once it is in a lumen. The cause, the numbers, the
tongue, the jaw, what decides placement, the blade contacts and what is still wrong are in `docs/pilot/TUBE-ALIGNMENT.md`. Emulated only; nothing reviewed by faculty.

## What is not done

- No hand is drawn on either instrument (see the row above). A body model that leans over the patient, or poses solved
  for a forearm arriving from below, would be needed.
- The asset's own teeth, palate fit and lower jaw do not match the figure's (13 mm at the lower incisors on the bay-1
  figure); the figure's head is not extended.
- Stylet-out steering, and four of the six blocking structures, are verified in the model's unit tests but not driven in
  the room.
- Only the bay-1 figure was driven. Registration is measured per figure at run time and reported in the kit's state, but
  no other figure was looked at.
- Not run on a real phone or a headset.
