# The laryngoscope in the mouth: head position, blade between the teeth, hand on the handle

9 December 2026. EMULATED and flat-screen results only. Not seen on a headset. Not accepted by the owner. Not reviewed by faculty.
Every number below is an ENGINEERING ASSUMPTION of this build's drawing unless it is marked as measured.

## What the owner reported

- "The hand is backwards and the blade isn't in the mouth."
- "The left hand thumb should be facing up and away from the patient."
- "The blade goes in a scooping pattern on a real person and the left arm is lifting up at around a 1 o'clock position. That differs from a
  video laryngoscopy where the blade isn't lifted."

## What was measured on the build as it was (30eeb4c)

| | Macintosh | Miller |
|---|---|---|
| Handle above the bed, blade seated | 19 degrees | 27 degrees |
| Blade beyond the lower incisors' edge at full lift | 19.2 mm | 20.4 mm |
| Blade beyond the upper incisors' edge with no lift | 30 mm | 17 mm |

Cause, in order:

1. **The patient's head was never positioned.** The case says "Head on the pad, in the sniffing position" and the figure stayed flat. The airway
   asset hangs on the figure's teeth, so with the head flat the line from the teeth to the vallecula dropped about 60 degrees into the bed. A rigid
   blade reaching it has to stand nearly upright in the mouth, which lays its handle almost flat.
2. **The lift was drawn as 30 mm of travel inside a head that stayed still.** Because the blade crosses the line of the incisors at a shallow
   angle, 30 mm along the handle moved the crossing 53 mm toward the chin: through the lower teeth.
3. **Nothing held the drawn blade off the teeth.** It was aimed through a point at the lips and nothing else.
4. **The grip took whichever way round the hand happened to arrive.** The handle could be drawn held upside down with the blade pointing back at
   the wrist.

## What changed

- `world/js/head_tilt.js` (new). The generated patients have no bones, so the head is moved by turning the figure's own vertices cephalad of the
  neck about an axis near the base of the skull and raising them onto a pad; the neck takes it up in proportion. Jaw and eyelid morphs are turned
  with it. The airway asset, and so both instruments, go with the head (`or_view.js headMove`).
- `world/js/or_tube.js`
  - `HEADPOSE`: 15 degrees and a 45 mm pad once "sniffing position" is done; 35 degrees while the laryngoscope is in the hand or the mouth.
  - `scopeGeom`: the blade is turned about its tip so that its tongue side passes 2 mm from the lower incisors. The gap left under the upper
    incisors is what the eye looks through. It is never drawn nearer the upper incisors than 3 mm unless it is rocked back on them.
  - The lift: only part of the hand's 30 mm along the handle moves the blade inside the head (tongue and jaw giving way). The rest lifts the
    head with the blade. Macintosh: 8 mm in the head, 22 mm carrying the head. Miller: 21 mm in the head, 9 mm carrying the head, because its tip
    lies under the epiglottis level with the glottis and the folds are not seen past it until it has risen about 20 mm (measured: grade 2b at 8 and
    16 mm, 2a at 17 mm, 1 at 21 mm). The jaw opens from 37 mm to 47 mm between the incisors over the lift (bay-1 figure).
  - A tracked hand can no longer turn the seated blade through the teeth (`swingScope`).
- `world/js/xr_grips.js`: the laryngoscope grip is fixed both ways. The thumb side of the fist is toward the top of the handle, and the blade
  leaves the fist at the little-finger side pointing the way the forearm points.
- `world/js/periop.js`: a foam block under the head while it is on the pad. A stand-in, not a modelled head rest.

## What is measured now (bay-1 figure, flat page, `tools/lx_blade_teeth_check.py`)

| | Macintosh | Miller |
|---|---|---|
| Handle above the bed a third of the way in (the scoop) | 29 degrees | 36 degrees |
| Handle above the bed at the seat, no lift to full lift | 41 to 43 degrees | 50 to 60 degrees |
| Blade beyond either row of incisors | 0 mm at every depth and lift tested | 0 mm |
| Gap under the upper incisors, no lift to full lift | 13 to 24 mm | 19 to 26 mm |
| Clear of the lower incisors at the seat | 2 mm | 2 mm |
| Head carried with the blade at full lift | 22 mm | 9 mm |

20 of 20 assertions pass.

The teeth measure (`or_tube_probe.js bladeTeeth`) cuts the drawn blade's own triangles with the plane of the incisors' edges. It shares no code
with the solver, which works from an outline of the blade.

## Changed outcome that needs a clinical answer

With the blade drawn through the upper incisors, a blade that was never carried across the tongue hid everything and the picture graded 4. Drawn
between the teeth, a sliver of epiglottis shows beside it and the same pose grades 3. No part of the glottis is seen either way. Which grade is
right for that pose is a question for faculty. Grade 4 is still produced by advancing too far.

## What the full check run then found, and what was done about it (same day)

The first build with these changes (`f00c022`) failed 25 assertions in the wider suite. Each was traced:

| What failed | Cause | What was done |
|---|---|---|
| Flat screen: the magnified picture's eye and camera "moved" | The operator's eye is a place over the head, and the head is now lifted with the blade. The count of what the eye sees went with the head; the on-screen camera did not | The on-screen camera now follows the same eye (`or_tube.js opFollow`), so the picture and the count agree and the cord-view grades are unchanged. Holding the eye still in the room was tried first and dropped: the lift then carried the mouth out of the line of sight and two poses lost their epiglottis view |
| Flat screen: tube "moved" when the blade came out | The check compared room positions; the head settles back when the blade leaves | The check now asks whether the tip moved in the head (0.07 mm) |
| Miller: "the laryngoscope moves along its handle" read 3.5 mm for 28.5 mm of lift | The check measured the far end of the handle. The blade now also turns as the jaw opens, so that end is not a measure of travel | The check measures the blade's tip (28.5 mm in the room) |
| Tracked hand (flat page): hand never reached the lips | The check aimed at where the lips were before the head was positioned | The check reads the lips after the head has settled |
| XR: left wrist drawn 20 mm from the tracked wrist at full lift; 35 of 217 samples held away from the hand | The check's scripted hand held the handle 8 degrees toward the lower incisors. At full lift the mouth as drawn allows about 2 degrees that way (jaw at its limit) | The teeth stay a hard limit. The scripted hand now turns 4 degrees the other way, which the mouth allows. The 8 degree turn is asserted separately as refused: the blade stops at the teeth, the glove stays on the handle, the build reports "the lower teeth stop the blade: the mouth opens no wider", and the drawn hand is then about 13 mm from the tracked hand |
| XR: lift read 0.89 to 0.97 while "held at full lift"; one frame of a 6.7 mm wrist offset as the tube left the mouth | The scripted hand sat exactly at the lift limit with 1 mm and 1 degree of jitter over a 25 cm lever, so the lift wandered below the limit. The single frame is the instant the tube leaves the mouth, before the hold on it starts to let go | The scripted full lift now goes 6 mm past the stop, as a hand does. That one frame is counted with the 120 ms blend it starts |

**What this means on a headset.** With the blade seated, the mouth lets the blade turn with your hand about 5 to 10 degrees toward the upper
teeth and 2 to 6 degrees toward the lower teeth (less as you lift). Hold the handle further off than that and the drawn glove stays on the
handle while your real hand is elsewhere: roughly 3.5 mm apart for every degree refused. Before today the blade followed the hand up to 35
degrees, through the teeth. Rocking the head with the blade instead was tried and removed: turning the head about its own pivot unseats the
blade's tip.

## Not done

- The head pose is a bent surface, not a spine. Whether 15 and 35 degrees and a 45 mm pad are the right numbers needs faculty review.
- The handle stands at 41 to 43 degrees for the Macintosh, not the 60 degrees of "1 o'clock" (the Miller reaches 60 at full lift). The angle follows from where the airway asset puts
  the vallecula relative to the teeth; more head extension raises it.
- Rocking the handle back on the upper teeth is still not read from a tracked hand's rotation.
- Posable (hero) figures are left alone by `head_tilt.js`; they need their own head pose.
- Not seen on the Aura.

---

# 10 December 2026: the face, the window, the fingers, the head that goes with the blade

EMULATED and flat-screen results only. Not seen on a headset. Not accepted by the owner. Not reviewed by faculty. Numbers are engineering
assumptions unless marked measured.

## What the owner reported (on the 9 December build, 4a71a5f)

- "The hands fingers are crossed."
- "The patients face and neck looks abnormal."
- "The blade looks like it goes through the jaw not inside the mouth."
- "It looks like there's reddish/pink teeth showing up."

## What was found, each by looking

Method: the scene cut by the head's mid-plane (every drawn surface, the blade, the teeth, the hidden throat model), renders from six fixed places
round the head at each stage, and a ray cast at each thing in a picture to name the object it belongs to. None of it uses the kit's own probe.

| Reported | What it was | Measured |
|---|---|---|
| Face and neck abnormal | The figure's jaw is one morph that opens 25 mm between the incisors at its full value. To make room for the blade it was run to 1.5 times that when seated and 1.9 at full lift | Rendered at 1.0, 1.25, 1.5, 1.9: a person up to about 1.25; at 1.5 the chin runs into the neck; at 1.9 (47 mm) the lower teeth stand apart from the face and the corners of the mouth tear |
| Blade through the jaw | Same cause. At 1.9 the chin was pushed down into the blade's path and the skin under it folded through itself, and the lift carried the throat model up to the skin of the neck | In the mid-plane the blade ran through the chin, and its tip was 1 mm under the neck skin at full lift (26 mm with no lift) |
| Reddish disc | The throat is drawn through a "window": a disc that marks where the model may be drawn. The disc stands across the line into the throat, so it stands up out of the open mouth. From the side it was a dark red paddle with the throat drawn in it | Object `mouth_portal`, 35 mm tall, 17 mm of it above the face |
| Pink "teeth" | Two things. The window above; and the upper gum of the figure's own teeth mesh, a pink band with no palate behind it, seen through a mouth that gaped | Object `teeth`, vertices the jaw does not move |
| Fingers crossed | Each finger was solved alone and allowed to swing 60 degrees sideways to find the handle, and the plane each bent in was taken from the tracked finger's first bone laid flat on the palm, which on a curled hand is a few millimetres pointing anywhere | Fingertips along the handle, index to little finger, medium hand: 56, 59, 36, -8 mm (index and middle crossed) |

## What changed

- **The jaw is held to what the figure can show** (`or_tube.js` `SHOW.JAW_SEAT` 1.25, `TEETH.JAW_LIFT` 1.3: 31 to 34 mm between the incisors; it
  was 37 to 47). The throat model stays registered where it was (`JAW_MAX`).
- **The room for the view comes from the lift carrying the lower jaw forward**, 12 mm at full lift (`TEETH.JAW_FWD_M`), not from a wider gape.
  `head_tilt.js` moves the lower teeth as one piece and the skin by its share of the figure's own jaw morph. The solver's line of the incisors
  (`incLine`) runs from the upper edge to where the lower edge then is, so the blade is still solved between the teeth.
  With the jaw held and no forward carry the lift never gave better than grade 2b; with it the cord-view sequence is as it was (36 of 36).
  Only 12 mm was tried.
- **The window is a window only from in front of the mouth** (`or_view.js`, `PORTAL.coneDeg` 55): decided for each camera as it draws, each eye
  of a headset included. From anywhere else the figure's own mouth is what is seen. The page's own eye is 4 degrees off the window's axis.
- **Fingers**: each bends in its own metacarpal's plane; it may swing 9 degrees away from the middle of the hand and no more (`WRAP.abd`); the
  handle may lie up to 38 degrees across the palm. Fingertips along the handle are now 25, -12, -35, -40 mm on the medium hand: in order, side by side.
- **The head goes with the blade** (`or_tube.js` `headSet`, `TEETH.FOLLOW_MAX` 8 degrees). Holding the jaw to a believable opening leaves a
  tracked hand less turn before a tooth is in the way: measured at full lift, 7.0 degrees toward the upper teeth and 1.2 toward the lower
  (9.9 and 2.1 on the 9 December build). A real head does not stay still there: the blade carries it. What the teeth refuse of the hand's turn is now given to the head, turned about the blade's tip so the tip stays seated and the
  teeth go with the blade. Past 8 degrees the turn is refused as before and the build says why.
  Measured (emulated hand, full lift): a hand turned 8 degrees toward the lower teeth takes the head 7.4 degrees and the drawn glove is 0.0 mm
  from the tracked hand (13 mm on the 9 December build); turned 22 degrees, the head takes 8 and 12.6 are refused.

- **The tube's depth at the teeth** is read where the tube's own line into the mouth meets the plane of the incisors' edges as it now stands
  (`entryNow`). With the lower jaw carried forward that plane has turned; left alone, the mark at the teeth read 7.5 mm more than the depth the
  build reported (found by `tube_align_probe.py` and `or_airway_check.py`). The tube's line into the mouth is unchanged.

## Is the blade in the mouth now: what was measured

- Mid-plane, full lift: the blade passes 2 mm from the lower incisors' edge, under the lower lip and chin, and its tip is 5 mm under the skin
  below the chin (26 mm with no lift).
- From eight cameras outside the head (both sides, above, from the feet, low from the right, under the chin, three-quarter) a ray was cast to
  each of about 1000 points of the drawn blade lying more than 12 mm beyond the lower teeth. Seen: none from six of them; from the three-quarter
  camera, which looks into the open mouth, points up to 24 mm beyond the teeth (inside the mouth); from under the chin, one point at full lift.
- About 60 mm of blade is outside the mouth between the lips and the handle. From the side it reads as a long blade laid toward the chin.

## Tolerances that were changed, and why

| Where | Was | Is | Why |
|---|---|---|---|
| Fingertip round the handle from the palm (`xr_wrap_measure.py`) | at least 150 degrees | at least 140 | Fingers no longer swing sideways to gain wrap. Measured now: 142 to 180 |
| Middle phalanx off the handle | at most 4.0 mm | 4.6 mm | Largest hand only: 4.5 mm. Medium and small under 4 |
| Fingertip off the handle (unit test) | under 1.0 mm | under 1.8 mm | Largest hand's little finger at the hinge end: 1.5 to 1.7 mm. Medium and small under 1 |
| Gap under the upper incisors at the seat (`lx_blade_teeth_check.py`) | at least 8 mm at every lift | at least 3 mm at every lift, at least 8 at full lift | The mouth is 31 mm open, not 37; measured 5.1, 9.5, 13.8 mm at no, half and full lift |

## Still wrong or not done

- The upper gum of the figure's teeth is a band with no palate behind it. With the mouth open it can still be seen from the side.
- From outside the window's cone the mouth is the figure's own: no tongue is drawn while a blade is in (the model's tongue is only in the window).
- With the head following the blade the back of the head can lift off the pad or sink into it by up to about 2 cm. The pad does not give.
- The handle stands 43 to 45 degrees above the bed for the Macintosh (53 to 60 for the Miller). "1 o'clock" is 60.
- At full lift the blade's tip is about 5 mm under the skin below the chin; a hand that swings it further could bring it to the surface.
- The Yankauer grip now misses its wrap measure on the medium hand as well as the large (fingers 5 mm off the handle, fingertips 127 to 133
  degrees round): its fingers no longer fan out either, and its handle is thinner. The laryngoscope grip misses on the largest hand only (ring and little fingertips 137 and 130 degrees round, limit 140).
- Only the bay-1 figure was looked at. The other patients share the code and have not been rendered.
- Rocking back on the upper teeth is still not read from a tracked hand.
- Not seen on the Aura.

## 10 December, second round: the neck, the blade's length, the glasses

Owner, on cd1a71c: "The neck looks deformed. The blade still isn't in the mouth." Emulated and flat-screen only; not accepted; not faculty-reviewed.

| Reported | What it was (wide renders from the side, three-quarter and above) | What changed |
|---|---|---|
| Neck deformed | The head was tipped back 35 degrees and the turn was spread over the whole neck down to the sternal notch. The chin-to-chest distance nearly doubled and the middle of the neck swung up into a thick slab | `HEADPOSE.SCOPE_DEG` 25 (it was 35). `head_tilt.js NECK.rotSpan` 0.5: the turn dies away over the upper half of the neck; the pad's lift and the blade's carry still die away over the whole neck. Four combinations were rendered side by side (35/0.5, 25/0.5, 25/1.0, 28/0.35) and 25/0.5 chosen by eye |
| Blade not in the mouth | The Macintosh model is 147 mm from hinge to tip. On this figure the vallecula is about 90 mm past the lower teeth, so about 60 mm of blade stood outside the mouth and the handle hung above the face | The Macintosh blade is drawn at 0.8 (118 mm): `or_tube.js BLADE_SCALE`. The base of the handle now sits at the mouth. The Miller is unchanged |

Measured after: handle 40 to 42 degrees above the bed for the Macintosh (it was 43 to 45 at 35 degrees of extension), 47 to 54 for the Miller;
gap under the upper incisors 7.3, 11.3, 15.4 mm at no, half and full lift (the smaller blade leaves more room); cord view by lift unchanged (36 of 36).

Tried and dropped: a second "window" lying in the mouth's own opening for viewers at the side. It read as a flat dark disc in the mouth.

The driver for the flat-page checks (`airway_drive.py`) now puts a finger on the visible part of a thing whose middle is just under the
panel's edge (the circuit on the mask in landscape was 18 px under it after the head angle changed); it asks the page whether a tap there is on
that thing before tapping.

Still wrong: the blade is sized to this figure, not chosen by a clinician; the handle is further from "1 o'clock" (60 degrees) than before;
the neck is a bent surface with no spine; only the bay-1 patient was looked at.
