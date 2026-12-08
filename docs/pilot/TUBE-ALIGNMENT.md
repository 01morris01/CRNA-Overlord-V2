# The tube's tip, cuff and depth mark: where the code puts them, the 28 mm, and what was changed

8 Dec 2026, branch `pilot/x2-tube` (base `5dba55f`). EMULATED browser only: no device, no headset. Nothing here is faculty-reviewed.

Owner's instruction, in his words: "Investigate the tube-tip discrepancy before changing dimensions. Check the mesh origin, scale, transforms, centerline,
visible tip, collision tip, cuff, and anatomical placement calculations. Correct the cause and update any tests that encode the defect. Add tongue contact handling
and verify that the rendered route and placement state agree."

How this was done: `tools/tube_align_probe.py` (with `world/js/or_tube_probe.js`, hung on the kit as `kit.probe`, for checks only) reads the DRAWN meshes and the model's state at
a set of depths and prints every place the code puts a tip, a cuff and a depth mark. It was run on the unchanged code first (the 28 mm reproduced, evidence
`review/x2-20261208/tube/before/`), then the cause was fixed and it was run again (`.../probe/`). This text was written after the fix, from those two runs; no number below
is from memory.

## 1. The asset: `assets/models/airway/ett_75.glb`

| Question | Answer (measured) |
|---|---|
| Units, scale | Metres. No node has a scale. The tube is a Draco-compressed mesh; the root node `ett` carries the JSON `size_id_mm 7.5, od_mm 10.2, length_mm 320, radius_of_curvature_mm 140, bevel_deg 38, cuff {length 42, inflated diameter 27, distal shoulder 22 mm from the tip}, marks_from_tip_mm [160 ... 280 every 20], mouth_anchor_from_tip 220` (read by `tubeFrom`, `airway_model.js`). |
| Origin | The machine (connector) end of the centre line, at (0, 0, 0); the connector body lies behind it (z to -31.5 mm). |
| Centre line | A circular arc of radius 140 mm in the YZ plane from the origin toward +z, bending toward +y, 320.00 mm long: the vertex farthest along the arc is at s = 320.00 mm (long side of the bevel). The bounding box agrees: y max 232.8 mm, z max 145.1 mm (the arc's z extreme, 140 + 5.1). |
| Bevel | The end face is angled; its long point is 3.75 mm to one SIDE of the axis, at s = 320.0 mm. That 3.75 mm is lateral, not along the tube: the tip along the tube is not shortened by the bevel. (Earlier probe rows that printed 3.75 mm "vertex - model" were this lateral offset and are not a disagreement.) |
| Cuff | Mesh span s = 256 to 298 mm from the machine end = 22 to 64 mm from the tip, equal to the file's own dimensions (`TT.cuff0 = 22 mm`, `TT.cuff1 = 64 mm`). |
| Marks | Lines at 160 ... 280 mm from the tip; the numerals are drawn in code at those places (`or_tube.js numerals`). The `mouth` anchor is at 220 mm from the tip, consistent. |
| Shape in the game | One circle of radius 140 mm as built; in the mouth, the part outside the teeth is that same arc and the part inside is a circle of the radius the route needs (`bend.to(Rb, kink)`). |
| Anchor nodes | `tip` sits at s = 314 mm (6 mm short of the centre line's end; it is the node's own placement). Nothing in the game reads it. After a re-bend the node was not where the tube's end is when read by the probe (5 to 118 mm off in the states tried): not chased, because nothing uses it. |

## 2. Every transform from mesh to world, and the constants in it

`tracheal_tube` (the glTF scene) is parented to the patient's root once it is in the mouth (`ctx.P.root.attach(tube)`), scale set to 1 every frame. Its local matrix is
`REGM() * tubeMatrix(tip, L, ...)`:

1. `tubeMatrix` (js/or_tube.js) builds the matrix that carries the model's own arc (radius `bend.radius`, from the machine end) onto the circle `arcThrough` returns through the teeth point E and the tip, with the arc length `L` between them. The mesh's vertices are re-bent on the CPU to the radius in use (`bend.to`), so the drawing, the identity picture and the hands' rays read one shape.
2. `REGM()` = `view.holder.matrix`: the airway asset's frame in the patient's frame, from `or_view.js register()`: the asset's upper incisors are put on the figure's, the asset is turned about the left-right axis (a search) so that its incisor line lies along the figure's, and (for sight) up to a few millimetres and a few degrees more. Scale 1; no offset constant other than those.
3. The patient root's own scale is read by `state().geometry.figureScale` (not 1 for every figure; the asset is not rescaled with it, which is a known limitation of the registration, not of the tube).

## 3. What the code calls "the tip", and what is the cuff

Before the change, in the BLADE-IN state all of these were the same point (probe: drawn centre-line end minus the model's tip = 0.00 mm at every depth 4 to 24 cm; the mesh's farthest vertex along the tube = 0.00 mm). In the BLADE-OUT state they were not.

| Use | Where it is read | Before (blade out) |
|---|---|---|
| (a) drawing | `tubePose` -> `tubeSeat()` (4 Dec, cc5ccc7): a displaced start point and tip | NOT the model's tip |
| (b) collision / route | `airway_model.js tubeStep`: `s.tip` (a point on the line E -> target, then the route down a lumen) | the model's tip |
| (c) the depth-at-teeth number | `s.L`, the arc length from the tip to the teeth point E (`marksAtTeethCm`) | the model's |
| (d) the engine's state | `describe()`: `s.route`, `s.q` (past the gate), `cuffBelowFoldsM = q - cuff1`, `state` | the model's |
| cuff | placement: `q` against `TT.cuff0/cuff1` (22 and 64 mm from the tip); drawing: the mesh's own cuff | the same span, but on a tube whose tip was elsewhere |

## 4. The 28 mm: the cause, with numbers

Probe, unchanged code, blade out, tube seated, Macintosh run (`before/before-mac.log`):

| depth at teeth | state | drawn tip minus model tip |
|---|---|---|
| 4 cm | in_mouth | 11.2 mm |
| 8 cm | in_mouth | 11.1 mm |
| 13 cm | between_folds | 11.7 mm |
| 15 cm | cuff_at_folds | 13.7 mm |
| 17 cm | cuff_at_folds | 16.8 mm |
| 19 cm | cuff_at_folds | 20.9 mm |
| 21 cm | tracheal | 26.1 mm |
| 22 cm | tracheal | 29.2 mm |
| 24 cm | mainstem_right | 33.2 mm |

The cause is `tubeSeat()` in `or_tube.js`, and it is two things in that one function:

* It redrew the tube from a DIFFERENT point from the one the model measures the depth from: the model's teeth point (the middle of the opening a blade holds, 18.4 mm below the upper incisors, 12 mm to the right) against the seat the 4 Dec change drew from (6 mm below the upper incisors, 8 mm to the right). They are 13.1 mm apart; the whole tube moved with the start point. That is the 11 mm at 4 to 8 cm, where the tube is free and the bend is the same.
* It redrew the tube on its own fixed 130 mm bend, while the model, once the tip is in a lumen, makes the tube one circle of whatever radius gives the length (140 mm free, 237 mm at 22 cm: `bendR`). The same length on a tighter circle has a shorter chord: at 22 cm, 195 mm against 212 mm. That is the extra 18 mm at 22 cm and why the error grew with depth.

The note under the 4 Dec change ("the drawn tip stops about 28 mm short of the model's tip, inside the neck") was the 29 mm at 22 cm. Nothing else is off: the mesh length, the cuff span, the marks, the transforms and the blade-in drawing all agree with the model to the precision measured.

Two further defects of the same kind, found by the same probe and not previously listed:

* The drawn circle was through the teeth point and the tip only, so once the tip was down the trachea it cut the corner at the cords: it passed about 5 mm from the gate (the point the model says the tip went through) and, in the diagnostic picture, through the arytenoid / posterior commissure region rather than between the folds. (Computed on the model for the 22 cm state: 5.0 mm.)
* Withdrawal with the blade out: as the tip came back above the folds the epiglottis (fallen, because the blade was out) was tested against the line to the glottis again, and the tip was put back at the leaf at once: the depth reading jumped from 12.6 to 10.5 cm for a 2 mm withdrawal and the state was `blocked:epiglottis`. A tube that has been through the larynx has already passed the leaf.

## 5. The anatomy: is the larynx where it should be? (answer: nothing in this work moved it)

Measured on the asset's anchors (asset frame, head extended 40 degrees; `tools/tube_align_model.mjs`):

| | mm |
|---|---|
| upper incisor edge to the middle of the glottis, straight | 138.1 |
| the model's teeth point to the glottis, straight / as the tube's free arc | 122.1 / 126.3 |
| glottis to carina | 103.1 |
| upper incisor edge to carina, straight | 238.7 |

These distances come from Z-Anatomy's true-scale cartilages and skeleton (`assets/models/airway/SOURCES.md`); the soft tissue between is assumption. Published adult ranges for incisor-to-cords and cords-to-carina were NOT looked up in this work (no source was read; nothing was fetched), so no claim is made that 138 mm and 103 mm lie inside or outside them. The one published figure the repository already cites is Merck Manual Professional, "Tracheal Intubation": 21 to 23 cm at the teeth and the cuff 1 to 2 cm past the cords. In this model at 22 cm the tip is 6.9 mm from the carina and the cuff's upper end is 33 mm below the folds; at 21 cm the tip is 16.9 mm from the carina and the cuff 22.9 mm below. That is nearer the carina than the usual teaching of a tip several centimetres above it. **Needs faculty review**; it is a property of the model's distances, not of the drawing, and no distance was changed.

Because the drawn tube now IS the model's tube, no decision between moving the tube and moving the larynx was needed: the tube was drawn wrong, the larynx was not mispositioned by anything this probe found.

## 6. What was changed

* One definition of the tube (`or_tube.js`, `airway_model.js`):
  * the point where the tube crosses the incisors' plane is `entryNow()`: the model's own teeth point while a blade is in the mouth, and, once the blade is out, a point 6 mm below the upper incisors and 8 mm to the right (the tube lies against the upper teeth), blended with the jaw. The model is stepped from that point with the depth at the teeth unchanged (`tubeStep(..., { entry })`) and the tube is drawn from that same point. `tubeSeat`, `TUBE_SEAT_R_M` and `TUBE_SEAT_TILT_DEG` are gone.
  * in a lumen the tube is the circle through the teeth point, the gate and the tip (`lumenLen`, `arcThrough(..., via)`), so the drawn route passes the folds where the model says it did; its arc is the depth at the teeth; the cuff's place against the folds is the tube's length past the gate measured along that circle (`describe`), which is the number drawn.
  * a tube drawn back above the folds is not stopped by the epiglottis it has already passed (`s.cleared`).
  * the drawn tube is in two parts (`bend.to(Rb, kink)`): the part outside the teeth keeps the shape the tube is made in (radius 140 mm), and from the teeth point (`kink = LEN - L`) it is the conformed circle, continuing it with the same tangent. With one circle for the whole tube (the first version of this fix) the outside of the tube went out of the mouth in a nearly straight line (radius 350 mm at 22 cm), which carried the pilot balloon to the edge of the phone picture and failed the cuff step of `or_airway_check` on the upright phone; the 4 Dec 130 mm bend had hidden that. `onTube`, the numerals, the hands' grip points and the independent ray test in `tools/airway_drive.py` read the two-part shape.
* The mouth (`jawWant`, `SHOW.JAW_TUBE = 1.2`): see section 9.
* The tongue: the figure's own tongue is hidden whenever the airway asset is shown (a blade past the teeth, or a tube seated); the asset's own `tongue_compress` is brought in as the tube goes in. See section 8.
* Checks: `tools/or_airway_check.py` and `tools/mouth_tape_capture.py` assertions that encoded the defect were changed (section 10); `tools/airway_model.test.mjs` has three new tests.

## 7. Before and after (probe, tube seated, blade out; drawn minus model, in mm)

Before is from `before/before-mac.json` (unchanged code); after is `probe/after-mac.json`, `probe/after-miller.json` (the two blades give the same numbers: the tube does not read the blade once it is out).

| depth at teeth | state after | tip before | tip after | mesh end after | cuff from tip after (model 22, 64) | mark at incisors after | cuff below folds, model / drawn |
|---|---|---|---|---|---|---|---|
| 4 cm | in_mouth | 11.17 | 0.00 | 0.00 | 22, 64 | 40.0 | - |
| 8 cm | in_mouth | 11.06 | 0.00 | 0.00 | 22, 64 | 80.0 | - |
| 13 cm | between_folds (blade in) | 11.71 | 0.00 | 0.00 | 22, 64 | 130.0 | -58.4 / -58.3 mm |
| 17 cm | cuff_at_folds | 16.77 | 0.00 | 0.00 | 22, 64 | 170.0 | -17.6 / -17.6 mm (blade in) |
| 22 cm | tracheal | 29.16 | 0.00 | 0.00 | 22, 64 | 220.0 | 33.0 / 33.0 mm (blade in); 22.3 / 22.3 (blade out) |
| 24 cm | mainstem_right | 33.18 | 0.00 | 0.00 | 22, 64 | 240.0 | 53.1 / 53.1 mm (blade in) |

(The state names after the change are at the depths the new numbers give; the full rows, including the cuff below the folds, drawn against model, are in the logs.)

Withdrawal (blade out, 24 to 4 cm in 2 mm steps): before, the depth jumped at the folds and the state became `blocked:epiglottis` (12.6 to 10.5 cm); after, the depth falls by the step at every step and the state goes `mainstem_right, tracheal, cuff_at_folds, between_folds, in_mouth` with no `blocked` (unit test "a tube drawn back above the folds ... retraces its way"; probe rows).

## 8. Tongue

* The figure's own tongue mesh is a separate object from the tongue seen through the mouth (the airway asset's, registered by the teeth). With the blade out and the tube in, the figure's tongue was still drawn and the tube passed through it: the probe measured the shaft's surface up to 8 mm inside it (centre line about 3 mm below its surface). It is now hidden whenever the airway asset is shown, as it already was while a blade held it.
* The asset's own tongue, relaxed (blade out), IS within the tube's radius in places: with the tube seated the probe's smallest distance from the shaft's surface to the tongue's surface is about -4.3 mm (the surface lies up to 4.3 mm inside the tube's radius; found near the teeth, then at the tongue base deeper in). The asset's `tongue_compress` morph (its hollow for a blade) is now brought in as the tube goes in: it clears the tube in the front of the mouth (to +5.8 mm at 6 cm) and does nothing deeper (the same -4.3 to -5 mm at 9 cm and beyond, whatever the two tongue morphs are set to: `PROBE_MORPHSWEEP`).
* What was tried and not kept: pushing the lining's tongue vertices out of the tube's way as soft tissue yields. The tongue is a sheet of triangles up to 30 mm across; moving vertices left triangles across the tube; splitting them to 4 mm, pushing along the lining's normal, and moving whole triangles each failed to converge (the surface stayed 0.5 to 5 mm inside the tube's radius) and the code was removed rather than shipped half-working. A tongue mesh built for a tube (finer, with a groove morph along the right of the middle) is the way to fix this.
* So: the tube no longer passes through a tongue that is DRAWN wrongly (the figure's), and the asset's tongue is only partly displaced. **Still wrong: the relaxed asset tongue is up to about 4.3 mm inside the tube's surface for most of the seated tube's length beyond the first 6 cm.** `kit.probe.tongueClear()` and the tests report it; the or_airway_check assertion does not assert it is positive.

## 9. The mouth

Blade in: opened by the blade (`jawWant`: 1.125 at the lips to 1.5 with the lift, 37 mm between the incisors on the bay-1 figure), unchanged. Tube seated, blade out: the jaw is held at `SHOW.JAW_TUBE = 1.2` (29.6 mm), up from 1.0 (24.7 mm). Measured (`PROBE_JAWSWEEP`): the shaft slopes through the gap at about 45 degrees to the incisors' long axis (the model's larynx lies low in this figure's neck), so at jaw 1.0 rays along the drawn shaft meet the lower incisors 8 mm inside the teeth plane (3 lines of 9); at 1.1 two lines at 10 mm; from 1.15 to 1.5 none. 1.2 is that threshold plus 0.05. "Closed onto the tube" would need a smaller opening than this geometry allows; this is the smallest of the coarse steps (0.1) that clears, with a small margin. The lips do not close round the tube. Engineering assumption; needs faculty review.

## 10. What decides placement, and the assertions

Placement is decided by `airway_model.js tubeStep` and by nothing else: the hand's AIM sets a target on a plane through the oesophageal inlet; the tip travels the tube's free arc from the teeth point toward that target; at the target `zoneAt` says trachea, oesophagus, or the structure that blocks (the epiglottis leaf blocks it first if it lies in the way); then the tip follows that lumen's axis for each centimetre of tube pushed (`s.route`, `s.q`, `s.state`). `or_tube.js` reads that state: `onTubeState` records the route and ticks the case's `tube` step on either lumen with the same words, and the engine is given the tube (`endAttempt('succeeded')`) only when the state is `tracheal` AND the cuff has air AND the circuit is on the tube; the attempt's 30 s timer is replaced by a 24 h one (`configureIntubationAttempts`): no timer completes or fails it. Exception, said in the code and here: a case handed over with a tube in, or a drill whose engine already has one, is drawn at a nominal 22 cm aimed at the glottis (an assumption), not decided by a route.

Where the drawing and this decision could disagree before: the seat (section 4), the corner cut at the cords (section 4), the withdrawal jump (section 4). `tools/airway_drive.py agreement()` now tests, on the drawn mesh with no help from the model: the drawn tip against the model's (2 mm), the mesh's end against the tube's length, the drawn cuff against the file's dimensions, the mark where the drawn tube crosses the incisors against the reported depth, the cuff below the folds (model against drawn), and the zone `zoneAt` returns for the DRAWN centre line's crossing of the folds' level against the model's state (trachea for between_folds / cuff_at_folds / tracheal / mainstem; oesophagus for esophageal), plus the drawn tip below the carina for mainstem. `or_airway_check.py` runs it in the tracheal case (both blades, blade in and blade out), in the oesophageal run (`*-esophageal`, both blades) and in the too-deep run (`*-states`, both blades).

## 11. Blade contacts (probe `PROBE_BLADE`, both blades)

| | Macintosh | Miller |
|---|---|---|
| tip with the blade seated, no lift | 0.58 mm from the asset's vallecula seat (the model's `mac_tip_seat`); contact `vallecula`, seat 1; the epiglottis not raised | 0.56 mm from the asset's `miller_tip_seat`; contact `epiglottis_captured`, seat 1; not raised until lifted |
| tip to the epiglottis tip (fallen) | 16.2 mm: the tip does NOT touch the epiglottis (it is in the vallecula) | 8.8 mm: the tip lies beneath the leaf (12.0 mm deeper than the Macintosh seat) |
| full lift (30 mm along the handle) | contact still `vallecula`, epiglottis 1.0; tip 22.9 mm from the epiglottis tip | contact still `epiglottis_captured`, epiglottis 1.0; tip 23.1 mm from it |
| tongue | compressed to 1.0 and swept left to 0.88 | compressed to 1.0, not swept (Miller: `tongue_left` is 0) |

So the Macintosh raises the epiglottis only by the lift, through the vallecula, indirectly (its tip never touches it); the Miller's tip is under the leaf and raises it directly: the intended contacts. Where they deviate, exactly: the blade is known to the model by its tip point, the direction of its handle and the lift; its body touches nothing (the blade body's distance from the tongue or the epiglottis was NOT measured); the epiglottis has one degree of freedom (a straight-line morph), so the leaf does not bend over the blade; the tongue's response is three numbers (held, swept, compressed) driving the asset's morphs, not a contact with the blade's surface; "seated" is a distance to an anchor (3 mm full, 9 mm none), not a collision; the tube does not read the blade once it is out (the same numbers for both blades in section 7). These are the model's stated simplifications (`airway_model.js` header), unchanged.

## 12. What is still wrong or unverified

* The relaxed asset tongue is partly inside the tube (section 8).
* The mouth gape is the smallest opening that clears the teeth at the coarse step, not a measured bite; the lips do not move.
* With the blade out the state can differ from the blade-in state at the same depth by about a centimetre of tip travel at most (the tube is drawn from the seat, 13 mm from the point it was measured from while the blade held the jaw): at 15 cm the Macintosh run reads `cuff_at_folds` blade in and `between_folds` blade out, and at 19 cm `tracheal` blade in and `cuff_at_folds` blade out (the tip is about 10 mm shallower once the blade is out). The depth at the teeth is unchanged by design (the hand holds the mark).
* The model's tip is 7 mm from the carina at 22 cm (section 5): faculty.
* The `tip` anchor of the GLB is unused and not carried by the re-bend.
* Real device and headset: none. Owner's visual acceptance: none. Faculty review: none.

## 13. Check totals (EMULATED; evidence in `review/x2-20261208/tube/`)

`or_airway_check.py` 209 of 209 (was 197; 12 added or reworded for this change); `mouth_tape_capture.py` 19 of 19; `tube_align_probe.py` 20 of 20 rows agree per blade; `xr_full_case_check.py` 65 of 65; `xr_larynx_check.py` 16 of 16; node unit tests 354 of 354 (3 new in `airway_model.test.mjs`). `left_hold_capture.py` ran (no assertions; the left hand's `ett_hold_left` pose reported shown, ok). Not run: `xr_check.py`.

## 14. 9 Dec 2026 follow-up (coordinator review of 7ce4d03)

**Tongue.** The figure's own tongue mesh is still not drawn while a tube or blade is in the mouth: the tongue the operator sees through the mouth is the airway asset's (the figure's is a second, unregistered copy that the portal hides in any case). That tongue now gives way to the tube. Blender was not used: the asset (Draco, WebP, anchors in the node tree, root extras, `_STRUCTURE` ids) was built by `build_larynx.py` from Z-Anatomy working files, and a round trip through Blender's glTF exporter would put the registered anchors at risk. The same result is made at load and per tube position in `or_view.js` instead: (1) `refineTongue` splits the asset's tongue triangles (id 7) to 3.5 mm within 38 mm of the line teeth-to-glottis, with every morph offset, normal and uv interpolated (6145 to 8429 triangles: 2284 added; deepest push 15.8 mm, 671 vertices moved at 22 cm); (2) `tongueDent` presses the tongue into the tissue along ONE direction (the mean lining normal, reversed) by as much as each vertex needs to leave the tube's radius plus 1 mm, whenever a tube lies in the mouth (weight 1; the hollow is the tube's own diameter). A common direction is what made it work; pushes along each vertex's normal or away from the tube's line did not. The Macintosh's sweep to the left (`tongue_left`) and the Miller's midline press (`tongue_compress`) are the asset's own existing morphs, unchanged. Engineering assumption; needs faculty review.

Minimum clearance of the tube's surface from the asset's tongue, probe (`tools/tube_align_probe.py`, mm; both blades, depths 4 to 24 cm): blade in Macintosh 6.1, Miller 5.0; blade out 4.3 (both). All positive; aim sweep at 6, 9, 11 cm with 8 aims each, blade out: smallest 3.0 mm. `or_airway_check.py` asserts at least 0.5 mm and `penetrates` false, blade in at 21.5 cm and blade out.

**Bite.** Not closed further. Sweeping the jaw with rays along the shaft at 0.9 and at 1.3 of its radius (1.5 mm clear), with the tube against the upper incisors at 0, 8, 15 and 20 mm to the right and 6 or 10 mm below the edge: the shaft crosses the lower incisors at every opening below 27 mm (jaw 1.1) and, at 1.5 mm clearance, below 29.6 mm (jaw 1.2) for the 8 mm seat. A seat 15 mm to the right clears at 1.2 but the shaft then touches the figure's inner cheek (6 to 10 mm inside the teeth). The cause is the slope: the shaft crosses the incisors at about 45 degrees to their long axis because the model's larynx is low in this figure's neck. Left at 29.6 mm (jaw 1.2, seat 8 mm); closing to 1 to 2 mm clear of the tube would need the tube to cross the teeth at a shallower angle, i.e. a different larynx position or head extension, not a jaw setting.

**Blade removal.** The tip and cuff are now held when the blade comes out (`keepTip`): the tube does not move in the airway; the outside re-seats. Probe `PROBE_REMOVE=1`, both blades, 19, 21, 22, 24 cm: the model's tip and the drawn tip move 0.00 mm, the state never changes (tracheal, tracheal, tracheal, mainstem_right), the cuff below the folds changes by at most 0.1 mm, and the mark at the incisors goes up by 1.1 cm (19.0 to 20.1, 21.0 to 22.1, 22.0 to 23.1, 24.0 to 25.1): that is the real difference between the two paths (the tube crosses the incisal plane at the seat, 6 mm below the upper edge and 8 mm to the right, instead of the middle of the opening with a blade holding it open), not a movement of the tube.

**GLB `tip` node.** Moved to the centre line's end at load, so the re-bend carries it with the tip.

**Anatomy against published ranges** (searched 9 Dec 2026; only abstracts or open full texts read):
* Pak HJ, Hong BH, Lee WH. Assessment of airway length of Korean adults and children for otolaryngology and ophthalmic surgery using a fiberoptic bronchoscope. Korean J Anesthesiol 2010;59(4):249-255. doi:10.4097/kjae.2010.59.4.249. Upper incisor to carina: men 27.1 +/- 2.0 cm, women 25.1 +/- 1.5 cm (Korean adults, bronchoscope).
* Turbpaiboon C, et al. Characteristics of lower airway parameters in an adult Asian population related to endotracheal tube design: a cadaveric study. Sci Rep 2024;14:6137. doi:10.1038/s41598-024-56504-5. 80 cadavers, mean age 74: vocal cord to carina 122.1 +/- 9.0 mm (men 124.8 +/- 8.7, women 119.4 +/- 8.6); cricoid outlet to carina 97.9 +/- 8.6 mm.
The model: upper incisor edge to carina 238.7 mm (straight line; the tube's path is longer): 0.8 SD below the Korean women's mean and 1.6 SD below the men's, so inside a plausible adult range for a small adult. Cords to carina 103.1 mm: about 2.1 SD below the cadaver mean for all (1.9 SD below the women's), i.e. at the short end and outside one SD; the populations are Asian and, for the cadavers, elderly, so this is not a verdict on this figure.
**Faculty question:** in this model a tube at 22 cm at the teeth has its tip 7 mm from the carina (21 cm: 17 mm; 23 cm: about -9 mm, i.e. past it, into the right main bronchus). Is a tip within 2 cm of the carina at 21 to 22 cm, the depth Merck quotes as usual, acceptable for the adult this figure represents, or is the model's trachea too short (cords to carina 103 mm against a published mean near 120 mm)? Nothing was changed: no cited basis for a different distance was found for this figure's size and sex.

**Totals, 9 Dec (EMULATED):** `or_airway_check.py` 209 of 209; `mouth_tape_capture.py` 19 of 19; `tube_align_probe.py` 20 of 20 rows per blade and `PROBE_REMOVE` 4 of 4 per blade; `xr_full_case_check.py` 65 of 65; `xr_larynx_check.py` 16 of 16; node tests 359 of 359. Two assertions were changed again: blade out may change the depth reading (by under 1.5 cm) but not the tip or state; the stylet step falls back to the "In reach" row when a press on the picture misses (the tube lies 1 cm farther out on the phone).
