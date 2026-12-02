# Grading the laryngeal view from the rendered frame: definitions, mapping, and what is sourced

Status: **provisional, unreviewed by faculty.** Written 2 Dec 2026 with the code (`world/js/airway_model.js` `gradeFromView`,
`world/js/or_view.js`, `world/js/or_tube.js`) on branch `pilot/p1e-grades`. Evidence:
`~/Developer/crna-builds/overlord-pilot/review/lx-grades-20261202/` (stills, identity pictures, `manifest.json`, two recordings,
`NOTES.md`, a blind set). Everything below was observed on ONE figure (the bay-1 patient) with ONE airway asset
(`assets/models/airway/larynx_view.glb`, stylised) on an emulated phone. None of it is a statement about patients.

The grade is a **recorded observation**. It is not shown to the student during an attempt, nothing is scored from it, and it
sets no threshold and no alarm. Each label below is one of: **sourced** (a permitted source states it), **engineering
assumption** (ours), **needs faculty**.

## 1. The definitions used

| Grade | Definition (paraphrased) | From |
|---|---|---|
| 1 | most of the glottis visible | Cormack and Lehane 1984 |
| 2a | part of the cords visible | Yentis and Lee 1998 (their division of grade 2, "only part of the glottis visible") |
| 2b | only the arytenoids or the very posterior origin of the cords visible | Yentis and Lee 1998 |
| 3 | only the epiglottis visible, no part of the glottis | Cormack and Lehane 1984 |
| 4 | not even the epiglottis visible | Cormack and Lehane 1984 |

- Yentis SM, Lee DJ. Evaluation of an improved scoring system for the grading of direct laryngoscopy. *Anaesthesia*
  1998;53(11):1041-4. doi:10.1046/j.1365-2044.1998.00605.x.
- Cormack RS, Lehane J. Difficult tracheal intubation in obstetrics. *Anaesthesia* 1984;39:1105-11.

**Only the abstract of Yentis and Lee was read.** The table paraphrases it and quotes nothing further; the full paper may
qualify these definitions in ways this note does not know (needs faculty). The 3A / 3B subdivision that Cooper
(*Anesthesia for Medical Students*, ch. 2) also lists is **not used**. The same five definitions are used everywhere: the
code, the record, the captions, the manifest, the check.

## 2. How a frame becomes a grade (ENGINEERING ASSUMPTION, for faculty review)

The definitions are in words, about what an operator sees. The rule that turns a picture into those words is ours.

**What is measured (the "identity picture").** Every 0.2 s while an instrument is in the mouth, a 256 x 256 picture is drawn
from the operator's eye with each structure of the airway lining in its own flat colour and everything else in the room
(blade, tube, lips, teeth, nose, the figure's own tongue) in black. The asset's own tongue and palate are lining with their
own ids, so they hide what is behind them and are counted as no laryngeal structure. Pixels are counted per structure:
epiglottis, arytenoids, posterior half of the vocal folds, anterior half of the vocal folds, tracheal lumen (seen between the
folds), oesophageal inlet. Which vertex is which structure comes from the asset (`_STRUCTURE`), not from this code.

**The reference.** The same picture with the lining alone, the epiglottis fully lifted and nothing in the mouth, at the same
glottic opening. A structure's **visible fraction** is its pixels now over its pixels in the reference (capped at 1).

**The rule** (`gradeFromView`, a pure function of the counts; the blade's position, lift and contact never reach it).
`cords` = (posterior + anterior fold pixels) / the same in the reference. Read top down, the first that holds:

| Grade | Condition | Constant (`ASSUME`) |
|---|---|---|
| 1 | cords >= 0.50 and tracheal lumen >= 0.15 | `GRADE_1_CORDS`, `GRADE_OPENING` |
| 2a | cords >= 0.20 | `GRADE_2A_CORDS` |
| 2b | arytenoids >= 0.15, or cords >= 0.03 | `GRADE_ARYTENOIDS`, `GRADE_ORIGIN` |
| 3 | epiglottis >= 0.10 | `GRADE_EPIGLOTTIS` |
| 4 | none of these | |

**Every one of these six numbers is an engineering assumption.** So are the following, each of which changes which frames
get which grade:

1. **"Most" is read as half** of the folds' fully exposed area with the opening seen. Needs faculty.
2. **"Part of the cords" against "the very posterior origin"** is decided by HOW MUCH of the folds is visible (a fifth), not by
   WHICH part. In this asset from this eye the folds come into view from their posterior ends forward, so a small fraction is
   the posterior origin; with other anatomy that need not hold. Needs faculty.
3. **A structure below its threshold counts as not visible.** In the stills this shows: at 30 % lift with the Macintosh about a
   tenth of the arytenoids are in the frame and the grade is 3, not 2b. An observer may call that sliver arytenoid.
4. **The oesophageal inlet is ignored** by the rule. A frame showing the inlet and the arytenoids from behind (the blade pushed
   on too far) is graded on the arytenoids: 2b.
5. **The eye.** The asset's own eye point, moved 22 mm to the patient's right and a little toward the upper teeth so that the
   line of sight passes beside the blade's flange (a display choice from the earlier build). One eye, no head movement.
6. **Lighting is not considered.** A structure counts if a line of sight reaches it, whether or not the lamp lights it.
7. **Framing is not considered.** The counts are from the identity picture (15 degrees, centred on the glottis), not from the
   screen's pixels. "Closer look (magnified)" is the same eye and the same counts; on a portrait phone the on-screen controls
   cover part of the picture and that is not subtracted.
8. **Small numbers.** Fully exposed, the two halves of the folds are 70 pixels together (54 + 16) at 256 x 256. One grade step
   can rest on a handful of pixels. (At the earlier 96 x 96 they were 36 pixels; that is why the picture was enlarged.)
9. **One id per triangle.** Structure ids are per vertex; each triangle is drawn wholly as one corner's structure. Before this
   change the ids were blended across triangles and the edge of an arytenoid was counted as folds, trachea and oesophagus (about
   a tenth of the anterior folds "seen" in every pose). The earlier build's view report had that error.
10. **The glottis is drawn relaxed.** With the engine's train-of-four ratio above 0.7 the folds are drawn part closed and the
    reference is taken again at that opening. All review pictures were taken relaxed.
11. **What the asset cannot show** (secretions, blood, fogging, a moving head, different anatomy) cannot affect the grade.

## 3. What each demonstrated response does, and what supports it

"Supported by" is strict: a source supports a behaviour only if it states it. Cooper = Cooper, "Airway Management",
*Anesthesia for Medical Students* ch. 2, pp. 49-50, as already cited in `airway-interaction-model.md` (the textbook was not
re-read for this note). Merck = Merck Manual Professional, "Tracheal Intubation". The grades are what the rule in section 2
read from the frames on this figure; the stills are in the review folder under the names in brackets.

| Response | What the game does (this figure, both blades unless said) | Supported by | Provisional? | Needs faculty |
|---|---|---|---|---|
| Shallow insertion [`shallow`] | Blade 0.6 of the way to its seat, carried across: the model's contact is the tongue only. No lift: grade 3 (a little epiglottis). Full lift: still grade 3; more epiglottis in the frame, no glottis | **None.** Cooper says where the tip must go, not what is seen when it is short of it | Yes | Yes: is "epiglottis only" the right picture for a short blade, and at what depth |
| Appropriate engagement, Macintosh [`lift`] | Tip seated in the vallecula: nothing rises without lift (grade 3); with lift the epiglottis elevates and the glottis comes into the frame | **Cooper p. 49** states the mechanism (tip in the vallecula, lift in the plane of the handle, the epiglottis elevated through the hyoepiglottic ligament). **No source** for the resulting grade | Mechanism sourced; every size provisional | Yes |
| Appropriate engagement, Miller [`lift`] | Tip under the epiglottis: the lift raises it directly | **Cooper p. 50** states the mechanism. **No source** for the grade | Mechanism sourced; sizes provisional | Yes |
| Lifting, by amounts [`lift-000` to `lift-100`] | Epiglottis elevation is proportional to lift (seat x lift). On this figure the frame went 3, 2b, 2a, 1 as the lift rose and never went back. Macintosh: 2b from about 0.35 of full lift, 2a from about 0.70, 1 from about 0.85. Miller: 2b from about 0.30, 2a from about 0.60, 1 from about 0.70 | Direction of lift: **Cooper p. 49**. The proportional relation, the 30 mm "full lift" and where each grade begins: **none** | Yes | Yes. The lift values are properties of this asset and eye, not teaching points |
| Excessive advancement [`deep`] | With the lift held, pushed past the seat: the Macintosh folds the epiglottis down, the Miller loses it; from grade 1 to grade 3 within 8 % past the seat. At the end of the blade's line (behind the larynx) the model carries the larynx forward: arytenoids and the oesophageal inlet in the frame, grade 2b. With no lift there: grade 3 | **None** in the permitted sources | Yes | Yes. The 2b at the far end is an artefact candidate: the eye sees the arytenoids from behind and the lining's dark tissue side (see section 5) |
| Dental levering [`lever`] | LIFT dragged down past nothing rocks the handle back on the upper teeth: contact with the teeth is recorded; the lift has no effect on the epiglottis; the larynx is carried forward. The frame stayed grade 3 at every lever angle (the same grade as no lift) | **Cooper pp. 49-50** states that levering on the upper incisors risks the teeth and worsens the view. Sizes (angles, the forward shift): **none** | Direction sourced; sizes provisional | Yes. Note the control only levers from zero lift, so the game shows "levering does not produce the view", not "levering spoils a view already obtained" |
| Inadequate tongue displacement [`tongue`] | Blade advanced to its seat's depth where it went in (10 mm right of the middle) and not carried across: the asset's tongue fills the frame, grade 4. Full lift there: grade 3. Carried half way (5 mm right) with full lift: grade 1; at the middle: grade 1 | **Cooper p. 49** states the blade goes in at the right and the tongue is deflected leftward. What is seen if it is not: **none** | Yes | Yes. In the model the view is lost because the tip is not at its seat and the tongue lies in the line of sight; the tongue does not bulge round the blade, and half the sideways travel was enough here |
| External laryngeal manipulation [`pressure`] | The assistant's button moves the larynx 3 mm back and 3 mm toward the head (no rightward part). At full lift: the frame changed (more epiglottis, less arytenoid) and the grade did not (1 and 1, both blades). At partial lift it went either way: Macintosh 0.78 lift 2a to 1; Miller 0.60 lift 2a to 2b; Miller 0.30 lift 2b to 3; elsewhere unchanged | **Cooper p. 49** states that external laryngeal pressure (backward, upward, rightward) may be applied when the view is inadequate. Its effect on the view: **no source used**, and none assigned | Yes | Yes. **No general improvement is claimed or modelled as a rule**: the effect depends on anatomy and technique. That it made the frame worse at some poses here is a property of this asset and eye and should not be taught from |
| A tube in front of the glottis | The tube hides what is behind it: with the tip between the folds the cords' visible fraction fell from 0.97 to 0.49 (Macintosh, from the check) and the frame was graded on what was left | n/a (how the measurement works) | Engineering | No |

Merck Manual, "Tracheal Intubation": **supports none of the rows above.** The model's uses of it (cuff 1 to 2 cm past the
cords, depth at the teeth, stylet) are about the tube and are in `airway-interaction-model.md`.

## 4. Where the grade goes

- `state().view` of the tube kit: `grade`, `gradeBasis` (the fractions it was read from), `gradeNote`.
- The case record (`C.airwayKit.record.view`, and `viewAsRendered` on each attempt, on the tube's passage and in the
  debrief's data): "view as rendered: grade 2b (Yentis-Lee modification of Cormack-Lehane); provisional mapping, not
  faculty-reviewed", with the changes of grade in order while a blade was past the teeth.
- Nowhere on the screen. `tools/lx_grade_check.py` reads the page's text at every pose for a grade or the name of a grading
  system and finds none. The recordings' captions were added afterwards by ffmpeg in a strip under the picture.

## 5. Known disagreements and oddities (for the independent reading of `blind/`)

- The lining is drawn glassy and translucent and the vocal folds are not drawn as distinct pale bands in every pose. By eye,
  2a against 1 and 2a against 2b are hard to tell in the plain picture; the count decides them.
- Frames graded 3 at low lift show a sliver of arytenoid under the threshold (assumption 3).
- "Shallow, full lift" (graded 3): under the hanging epiglottis there are glints that an observer may take for arytenoids.
- "Pushed to the end of its line, full lift" (graded 2b): the frame shows a dark slab (the lining's tissue side, which the count
  treats as no structure) and two columns (the arytenoids from behind). An observer may call it 3 or 4.
- The epiglottis has a zigzag edge in the asset; the Miller blade almost leaves the frame when levered.

## 6. Questions for faculty

1. Are the thresholds in section 2 defensible, or should "most" and "part" be read differently?
2. Should 2a / 2b be decided by which part of the cords is seen rather than how much?
3. Is a recorded grade wanted at all in the debrief, and if so in whose words?
4. For each row of section 3 marked "none": is the behaviour fit to teach from, to be changed, or to be removed?
5. External laryngeal manipulation: what should the picture do, on what anatomy, and from which source?
