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
