# The airway interaction model: every assumption, for faculty review

Status: **provisional, unreviewed by faculty.** Written 2 Dec 2026 with the code (`world/js/airway_model.js`,
`world/js/or_tube.js`, `world/js/or_view.js`). Nothing here is scored and no grade of laryngeal view is shown. (Since `pilot/p1e-grades` the grade the rendered picture maps to is
recorded as an observation: `laryngoscopy-view-grading.md`.)
This note lists what the hands-on laryngoscopy does, what in it comes from a source, and every simplification and number
that does not. Each line marked **assumed** is an engineering choice that needs a faculty decision before it is taught from.

## What comes from a source (behaviour only; no number does)

| Behaviour in the simulation | Source |
|---|---|
| The blade goes in at the right of the tongue; the tongue is deflected leftward and compressed anteriorly | Cooper, "Airway Management", *Anesthesia for Medical Students* ch. 2, p. 49 |
| The Macintosh tip goes into the vallecula; the laryngoscope is lifted away from the operator in the plane of its handle; by pressure on the hyoepiglottic ligament the epiglottis is elevated | Cooper p. 49 |
| A straight blade goes posterior to the epiglottis and lifts it directly | Cooper p. 50 |
| Levering on the upper incisors risks the teeth and worsens the view ("the tip of the blade elevates the laryngeal axis") | Cooper pp. 49-50 |
| External laryngeal pressure (backward, upward, rightward) may be applied when the view is inadequate | Cooper p. 49 |
| The sniffing position is customary | Cooper p. 49 |
| A stylet is withdrawn once the tube is a few centimetres beyond the larynx | Cooper p. 50 |
| The cuff goes 1 to 2 cm past the cords; depth at the teeth is usually 21 to 23 cm in adults; a stylet stops 1 to 2 cm short of the tip | Merck Manual Professional, "Tracheal Intubation" |

The Merck figures are **not used as rules**: the model records the cuff's distance below the folds and the depth at the
teeth and scores neither. With this model's assumed distances a tube at 21 to 23 cm has its cuff about 1 to 3 cm below the
folds, which is the only check made against that source.

## How the interaction works

1. **Blade.** The model is told where the blade's tip really is (from the drawn instrument), the direction of its handle, how
   far it has been lifted along the handle, how far the handle is rocked back, and how far the blade has been carried
   across the mouth since it passed the teeth. It answers with a contact (`none`, `tongue`, `vallecula`,
   `epiglottis_captured`, `epiglottis_folded`, `too_deep`), whether the blade bears on the upper teeth, an epiglottis
   elevation from 0 to 1, a tongue displacement and a larynx displacement.
   - Macintosh: the epiglottis rises only while the tip is in the vallecula region **and** there is lift. Short of it, lift
     moves the tongue only. Past it, the epiglottis is pushed down (`epiglottis_folded`), not lifted.
   - Miller: the tip must pass under the epiglottis tip, behind it, to capture it; lift then raises it directly.
   - Either blade too deep (behind the larynx): nothing is elevated and the lift carries the whole larynx forward.
   - Levering: reduces the elevation to nothing as it increases, carries the larynx forward, and is recorded as dental
     contact. It never improves anything (tested).
2. **Tube.** The tube enters at the right of the mouth. Its tip is a point that travels a straight line from the teeth
   toward the place it is aimed at; the aim is a point on a surface through the oesophageal inlet (no aim) and the
   glottis (about half-way forward). What is there decides what happens: between the folds into the trachea; behind them
   into the oesophagus; or tissue that stops it (epiglottis, arytenoid, vocal fold, aryepiglottic fold, anterior
   commissure, piriform recess). Past the folds the tube's state is read from where its tip and cuff are: `between_folds`,
   `cuff_at_folds`, `tracheal`, `mainstem_right` / `mainstem_left`. **Blade lift places nothing**: it changes only what is in
   the way (the epiglottis) and what can be seen.
3. **View.** The picture at "Head of bed" is taken from the larynx model's own eye point. What that eye can see is counted
   in a small picture with each structure in its own colour and everything else (blade, tube, lips, teeth) in black. The
   counts are kept in the kit's state for evidence. From them a grade of the view as rendered is read by a provisional rule and
   recorded (`laryngoscopy-view-grading.md`); it is not shown to the student and not scored.
4. **Engine.** An attempt starts when the blade's tip passes the teeth (or the tube does, with no blade). The engine's 30 s
   automatic completion is not used. The attempt ends as *succeeded* only when the tube is tracheal in the model, its cuff has
   air in it and the circuit is on it; it ends as *failed* when neither blade nor tube is past the teeth and no tube was left
   in the trachea. Until then the engine gives the patient no breath and its clock records the time.

## Simplifications (each is a limit of the model, not a claim about patients)

- The blade is a tip, a handle direction, a lift and a lever angle. Its body touches nothing in the model. The picture draws
  the real blade, so it still hides what is behind it.
- Contact is decided by regions round the larynx model's anchors (spheres and slabs), not by collision with the lining.
- Tissue does not push back: no force, no compliance, no trauma, no bleeding, swelling, secretions or fogging. Dental
  contact is a recorded event, not an injury.
- The epiglottis has one degree of freedom (the larynx model's own lift morph, a straight-line blend). The same number
  places the leaf that the tube's path is tested against, so the leaf that is drawn is the leaf that blocks.
- An epiglottis in the way stops a tube that is aimed forward. A tube that is not aimed forward at all slides behind it
  into the oesophageal route. This rule stands in for a soft leaf and has no source.
- The tube's tip is a point. Its width is used against the tracheal and bronchial lumens only; at the folds the tip's
  centre must lie inside the opening enlarged by 2 mm (the folds give way).
- In the mouth and pharynx the tube is the rigid circle of its own 140 mm radius through the teeth and its tip. In a lumen
  it conforms: each centimetre through the teeth is a centimetre along the lumen, and it is drawn as one circle of
  whatever radius gives that length. Its true shape in the pharynx is not modelled.
- With the stylet in, the tip goes where it is aimed; with it out, the aim has 40 % of the effect and the tube's own curve
  carries the tip forward by a fixed amount.
- At the carina the tip takes the right main bronchus unless it is aimed at least half-way to the patient's left.
- The glottis is as open as the larynx model draws it at full abduction when the engine's train-of-four ratio is 0.7 or
  less, and 60 % of that otherwise. No laryngospasm, coughing or swallowing.
- Head position is passed to the model and recorded, but its effect is switched off (`NEUTRAL_HEAD_CAP` = 1.0): no source
  gives a size for it. Faculty to decide whether an unpositioned head should limit the view, and by how much.
- A scripted failed attempt caps the elevation at 30 %, which hides the folds and blocks the passage to the glottis.
- **The figure's head is not extended.** The mouth-to-larynx model was built with the head turned back 40 degrees; the
  patients lie with the head neutral. The model is hung on the figure by the upper incisors and turned until the line of
  sight from its eye reaches the larynx through the figure's open mouth. Measured on the bay-1 figure: turn 22 degrees,
  upper incisors coincident (0 mm), eye 59 degrees above the table at 0.35 m from the teeth, all 9 sight rays clear. The
  model's own lower-incisor anchor is then 13 mm from the figure's lower incisors (the figure's mouth opens differently),
  so the interaction uses the figure's lower incisors. The airway inside the head therefore does not line up with the
  outside of the neck, and the figure's jaw is opened past its own full morph (to 37 mm between the incisors; the model's
  mouth is set to the same opening) so that a blade fits. The model's own teeth are not drawn; the figure's are.
- With a too-deep blade nothing is elevated and the larynx is carried forward by an extrapolation of the model's 3 mm
  larynx_posterior morph (reversed, up to four times): the model has no shape for this.
- The tongue is drawn pressed forward wherever a blade lies on it and swept left as the Macintosh was carried across; the
  model's own note applies: its full view rests on an uncited 16 to 25 mm of forward tongue-base travel.

## What the engine does and does not simulate

| Where the tube is | What the engine is given | What is said on screen |
|---|---|---|
| Tracheal, cuff up, circuit on | The tube: ventilation and capnography as before | "Circuit connected." |
| Oesophageal | Nothing: the attempt stays open, no breath, no capnogram | Nothing about the place. Chest: "No chest rise." Breath sounds: "No breath sounds over the lungs." |
| Tip past the carina | Nothing | That one-lung ventilation is not simulated, with the depth at the teeth, and to draw the tube back |
| Cuff at or above the folds | Nothing | That ventilation through a tube in that place is not simulated |
| Tracheal with the cuff down | Nothing | That ventilation past an uninflated cuff is not simulated |

Not simulated at all: gastric insufflation, sounds over the stomach, one-lung physiology, cuff pressure and leak,
aspiration, trauma. For the oesophagus nothing is announced because the engine's monitors are truthful there (no
capnogram, falling saturation). For the other three the screen says what is missing, because there the monitors would
mislead (a real patient would show carbon dioxide).

**No tell in the list, and credit settled at the end.** When the tube passes into either lumen the step list ticks
"Pass the tube..." and the same sentence is said ("The tube is passed beyond the back of the tongue."). Blade out, stylet,
cuff and circuit are ticked as they are done. Nothing differs between a tracheal and an oesophageal tube until the learner
does something that reveals it (no capnogram once connected, no chest rise). When the case is closed, the steps for passing
the tube and for removing the blade are not credited if the tube was never tracheal with its cuff up and the circuit on;
the debrief says so. Faculty should decide whether that is the credit they want.

**The picture is magnified, and says so.** At the head of the bed with the blade in the mouth, the mouth opening (80 mm
across at the teeth) fills the short side of the picture; a labelled "Closer look (magnified)" frames 43 mm about the
blade's tip and the glottis. Both are from the same eye point, by field of view only. The eye is the larynx model's own,
moved 22 mm to the patient's right and a little toward the upper teeth so that the line of sight passes beside the blade's
flange and under its hinge. The laryngoscope's handle above the hinge is drawn as a faint outline: a drawing convention,
not what a handle looks like.

## Every number

All in one table in `world/js/airway_model.js` (`ASSUME`). Lengths in metres, angles in radians unless named.

| Name | Value | What it is and where it comes from |
|---|---|---|
| `LIFT_M` | 0.03 | assumed: travel of the laryngoscope along its handle that counts as full lift (as in the first by-hand build) |
| `TEETH_IN_M` | 0.012 | assumed: the tip is "past the teeth" once it is this far along the mouth axis from the middle of the mouth opening |
| `VALL_SEAT_IN_M` | 0.003 | assumed: within this distance of the vallecula anchor the Macintosh tip is fully seated |
| `VALL_SEAT_OUT_M` | 0.009 | assumed: beyond this distance of the vallecula anchor the Macintosh tip is not seated at all (smooth between) |
| `MILLER_CAPTURE_START_M` | 0 | assumed: a straight blade begins to capture the epiglottis when its tip is level with the fallen epiglottis tip |
| `MILLER_CAPTURE_FULL_M` | 0.006 | assumed: ... and holds it fully once the tip is this far past (below) the epiglottis tip |
| `MILLER_POSTERIOR_M` | 0.004 | assumed: to pass UNDER the epiglottis the straight tip must be at least this far behind the mouth-to-vallecula line |
| `CAPTURE_HALF_WIDTH_M` | 0.01 | assumed: half-width of the epiglottis a straight tip can capture |
| `DEEP_BEFORE_ESO_M` | 0.003 | assumed: a tip within this distance (along the mouth axis) of the oesophageal inlet, or past it, is too deep: postcricoid / oesophageal |
| `DEEP_LARYNX_GAIN` | 4 | assumed: with a too-deep blade the lift carries the whole larynx forward: this many times the asset's 3 mm larynx_posterior morph, reversed (an extrapolation of that morph; the asset has no morph for it) |
| `LEVER_FREE_RAD` | 0.05 | assumed: the handle can rock back this far (about 3 degrees) with no effect |
| `LEVER_CONTACT_RAD` | 0.1 | assumed: rocked back this far (about 6 degrees) the blade bears on the upper incisors: dental contact is recorded |
| `LEVER_FULL_RAD` | 0.26 | assumed: rocked back this far (about 15 degrees) the lift has no effect on the epiglottis at all |
| `LEVER_AXIS_GAIN` | 1.5 | assumed size; direction from Cooper p. 50 ("the tip of the blade elevates the laryngeal axis"): full levering carries the larynx forward this many times the asset's 3 mm morph, reversed |
| `ELM_GAIN` | 1 | assumed size; direction from Cooper p. 49 (BURP): external laryngeal pressure is the asset's larynx_posterior morph at this weight (3 mm back, 3 mm toward the head; the rightward part is not in the asset) |
| `NEUTRAL_HEAD_CAP` | 0.85 | assumed: with the head not in the sniffing position the epiglottis elevates to at most this (Cooper says the position is customary; the size of its effect is not from a source) |
| `SCRIPTED_FAIL_CAP` | 0.3 | assumed: in an attempt a scenario or instructor has scripted to fail, the epiglottis elevates to at most this: a poor view and a blocked passage, in place of the engine's old 30 s timer |
| `SWEEP_FULL_M` | 0.012 | assumed: carrying the blade this far toward the patient's left after it entered sweeps the tongue fully |
| `GLOTTIS_OPEN_RELAXED` | 1 | assumed: the glottis_open morph used when the caller does not pass one (folds apart, as the asset draws them at 1) |
| `EPI_BASE_UP_M` | 0.008 | assumed: the leaf's base (petiole) is this far above the anterior commissure |
| `EPI_BASE_FWD_M` | 0.0025 | assumed: ... and this far in front of it |
| `EPI_HALF_WIDTH_M` | 0.012 | assumed: half-width of the leaf |
| `TUBE_SIDE_M` | 0.012 | assumed: the tube crosses the teeth this far to the patient's right of the middle (as in the first by-hand build) |
| `AIM_SPAN_AP_M` | 0.03 | assumed: full forward aim puts the tip's target this far in front of the oesophageal inlet (the glottis is about half way) |
| `AIM_SPAN_LAT_M` | 0.02 | assumed: full sideways aim puts the target this far to one side |
| `NO_STYLET_AUTHORITY` | 0.4 | assumed: with the stylet out the hand's aim moves the tip this fraction as far (the tube follows its own curve) |
| `NO_STYLET_ARC_BIAS` | 0.2 | assumed: with the stylet out the tube's own curve carries the target this fraction of the forward span forward |
| `FOLD_HALF_WIDTH_M` | 0.0038 | from the asset: the vocal processes are 3.8 mm from the midline at glottis_open = 1 (an assumed abduction, build_larynx.py) |
| `FOLD_GIVE_M` | 0.002 | assumed: the folds give way this much to a tube (the tube is wider than the opening as drawn) |
| `ESO_ZONE_AP_M` | 0.003 | assumed: a target less than this far in front of the oesophageal inlet takes the oesophageal route |
| `ESO_HALF_WIDTH_M` | 0.01 | assumed: half-width of the oesophageal inlet |
| `VESTIBULE_HALF_WIDTH_M` | 0.011 | assumed: beyond this far from the midline a target is in a piriform recess |
| `FOLD_ZONE_HALF_WIDTH_M` | 0.008 | assumed: beside the opening and within this of the midline the tip is on a vocal or vestibular fold; farther out, on an aryepiglottic fold |
| `ESO_IN_M` | 0.005 | assumed: past the inlet by this the tube is called oesophageal |
| `ESO_MAX_M` | 0.14 | assumed: the oesophageal route is followed no farther than this past the inlet |
| `TRACHEA_SNAP_M` | 0.015 | assumed: within this distance below the folds the tip is brought onto the tracheal axis |
| `TRACHEA_LEN_M` | 0.12 | assumed: vocal folds to carina when the asset has no carina anchor (the asset's trachea is cut 60 mm below the folds) |
| `BRONCHUS_R_DEG` | 25 | assumed: the right main bronchus leaves the tracheal axis by this angle (more in line than the left; not from either permitted source) |
| `BRONCHUS_L_DEG` | 45 | assumed: the left main bronchus leaves the tracheal axis by this angle |
| `BRONCHUS_LEFT_AIM` | 0.5 | assumed: at the carina the tip takes the left main bronchus only if it is aimed at least this far toward the patient's left; otherwise the right |
| `BRONCHUS_MAX_M` | 0.03 | assumed: a main bronchus is followed no farther than this past the carina |
| `TRACHEA_DIAMETER_M` | 0.017 | assumed: tracheal lumen (reported against the tube's outside diameter; not used to block) |
| `SEEN_MIN_PX` | 6 | assumed: a structure with fewer visible pixels than this in a 96 x 96 identity picture is reported as not seen (the picture is 256 x 256 now and the number is scaled by its area: viewReport) |
| `FOLDS_SEEN_FRACTION` | 0.25 | assumed: the vocal folds are reported as seen when a quarter of either half of them (as it shows fully exposed, with nothing in the mouth) is visible; a blade in the mouth hides part of them even in the best view |
| `SEEN_MIN_FRACTION` | 0.2 | assumed: ... and so is one showing less than this fraction of what it shows fully exposed |
| `GRADE_EPIGLOTTIS` | 0.1 | assumed: the epiglottis counts as visible for the grade when at least this fraction of what it shows in the reference (lifted, nothing in the way) is visible |
| `GRADE_ARYTENOIDS` | 0.15 | assumed: the arytenoids count as visible for the grade when at least this fraction of them (as they show fully exposed from the same eye) is visible |
| `GRADE_ORIGIN` | 0.03 | assumed: any of the vocal folds at all: at least this fraction of the folds' fully exposed pixels. With less than GRADE_2A_CORDS this is read as "the very posterior origin of the cords" (2b) |
| `GRADE_2A_CORDS` | 0.2 | assumed: "part of the cords visible" (2a) is read as at least this fraction of the folds' fully exposed pixels visible |
| `GRADE_1_CORDS` | 0.5 | assumed: "most of the glottis visible" (grade 1) is read as at least half of the folds' fully exposed pixels visible, with the opening between them |
| `GRADE_OPENING` | 0.15 | assumed: ... the opening counts as visible when at least this fraction of the tracheal lumen seen between the folds in the reference is visible |

Display and input choices that are not anatomy are in `world/js/or_tube.js` (`SHOW`), `world/js/or_view.js` (`REGION`: which
vertices of the lining count as which structure for the view report; `PORTAL`; `LIGHT`) and `world/js/or_lx_ui.js` (`GAIN`).

## Questions for faculty

1. Is "nothing rises unless the tip is seated and there is lift" too strict for the Macintosh? Should a tip slightly short
   of the vallecula give a partial view?
2. Should a tube that is not aimed go to the oesophagus by default, or stop?
3. Should the head-position cap exist, and at what value?
4. Should the oesophageal case stay unannounced, with the unticked step as the only on-screen difference?
5. Which of the recorded quantities (attempt time, depth at the teeth, cuff below the folds, dental contacts, use of
   external pressure, what was in view when the tube passed) belong in a rubric, if any?
