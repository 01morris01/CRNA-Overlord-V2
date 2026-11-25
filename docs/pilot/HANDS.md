# Hands on one task (roadmap row S6), 23 Nov 2026

Branch `pilot/regional-neuraxial`. Code: `world/js/handshow.js` (new), hooks in `world/js/kit_drugs.js`, one line in
`world/js/hands.js`. Check: `tools/hands_check.py`. Pictures: `~/Developer/crna-builds/overlord-pilot/regional/hands/`.

## What is built

The learner's own gloved hands are drawn, from the own-eyes camera, on ONE task in a running case: drawing up a syringe,
labeling it, and pushing it at the IV port. The hands are a picture laid over what `kit_drugs.js` already does. They give
nothing and record nothing; every milligram still goes through the case's own `C.push`.

| Stage (`show.state().stage`) | When | Right hand | Left hand |
|---|---|---|---|
| `draw` | "Draw up" pressed in the Drugs tab while standing within 1.7 m of the worktop and turned toward it | on the syringe (`syringe_hold` fingers, thumb on the plunger's press); the plunger comes back to the drawn volume in 1.3 s | holds a vial at the syringe's tip (`laryngoscope_grip`, the model's cylinder grip) |
| `label` | straight after, 0.9 s | keeps the syringe | `pinch` on the barrel; the label appears on the syringe |
| `hold` | the syringe is picked up | on the syringe | not shown |
| `port` | the syringe is on the IV port, within 1.0 m of the eyes, and the pointer (or centre dot) is on it | on the syringe | `pinch` at the port |
| `push` | the plunger is pressed | reported as `syringe_push`; the thumb follows the plunger | `pinch` at the port |
| `none` | anything else | not shown | not shown |

Poses crossfade in 0.28 s; a hand enters from, and leaves to, below the picture. The hands are placed after `hands.js` has
moved what is held (this file wraps `hands.update` at run time), so the hand and the syringe are drawn at the same place in
the same frame.

Reduced motion (the OS setting, or Settings > "Camera glides and moving parts" off): no crossfade, no travel. Poses snap, the
plunger is shown at the drawn volume at once, and while the plunger is pressed the hand stays still. A gap therefore opens
between the thumb and the plunger during a press (7.4 mm after 3 s in the check) and closes when the press ends.

`world.prefs.hands = false` hides the hands (default: shown). It is a preference only: there is no row for it in Settings,
because Settings is drawn in `world/js/places.js`, which this work did not edit. In the console:
`__ov.world.setPref('hands', false)`.

## How to try it

1. `python3 tools/dev_server.py 8243`, open `http://127.0.0.1:8243/world/?go=bay1`, sign in.
2. "Go without a plan, as practice", then "With the step list".
3. Press **Machine** (key 3). Open **Drugs**, choose Propofol, 200 mg, **Draw up**. The hands draw up and label; the syringe
   is then on the tray on the right of the worktop.
4. Aim at the syringe and click: it is in your right hand.
5. Walk to the patient's right arm (within about 1 m of the port). Click the IV port. Aim at the rear of the plunger and
   hold the mouse button (or hold a finger on it).
6. Let go and look away: the hands leave.

On an upright phone or tablet the tray is off the right side of the picture at the Machine stand; drag the picture to turn
toward it.

## Findings about the model (measured here, from the GLB)

- **The model's own syringe poses do not put the thumb on the plunger.** With the syringe at `grip_syringe`, the nearest
  point of the thumb's last segment is 31.7 mm from the syringe's axis in `syringe_hold` and 15.0 mm in `syringe_push`.
- **At `grip_syringe` a filled syringe's plunger runs back under the palm.** The pose solver placed the grip for 4 mL in a
  10 mL syringe (press 38 mm behind the flange). The room's syringes start with the press 72 mm behind the flange.
- The model's `pinch` closes to about 21 mm (2.4 mm clear of a 16.6 mm barrel on each side), and its
  `laryngoscope_grip` closes onto about 19 mm (a 28 mm cylinder is entered by 4 to 6 mm).

## What is derived in `handshow.js` and is NOT the model's authored data

1. **The thumb.** Its three joints are solved once at load for 24 plunger positions (press 10 to 78 mm behind the flange),
   so that the glove's surface meets the rear of the thumb press. Worst miss of the solve: 2.1 mm, at the far end.
2. **Where the barrel sits.** The syringe is held 24 mm lower between the same index and middle fingers (toward their
   tips, across the barrel), the least of the four offsets tried that lets the thumb reach over the whole stroke. The
   fingers themselves are the model's `syringe_hold`. So the syringe is NOT exactly at the model's `grip_syringe` anchor.
3. **The pinch** is closed past the authored pose until the thumb and index pads meet the barrel (factor 1.07) or the port
   (factor 1.21, for an assumed 9.6 mm connector).
4. **The forearm.** The model ends 12.5 cm above the wrist. The wrist is bent (up to 54 degrees) and the bare forearm is
   lengthened so that it runs out of the picture toward a point where a shoulder would be. The hand is not rescaled.
5. **The vial** is a plain stand-in (three cylinders, 19 mm across). There is no vial model in the repo.

## Measurements (`tools/hands_check.py`, 23 Nov 2026, 90 of 90)

Gaps are from the skinned glove vertices to the thing; negative means the glove is inside it. Threshold in the check: 3.5 mm.

| What | Value |
|---|---|
| Syringe barrel in the room (10 mL model) | 16.6 mm across; the pose solver used 16.6 mm. No mismatch for this model |
| Index finger to barrel | -1.85 mm (inside the barrel) |
| Middle finger to barrel | +0.39 mm |
| Thumb to plunger press: drawing up / in hand (20 mL, press 72 mm back) / during a push / after a push | +0.6 to +2.0 / +3.1 / +1.5 / +1.5 mm |
| Thumb travel against plunger travel in a 3 s push | 4.62 mm against 4.63 mm (1.54 mL of 20 mL, 60 mm stroke) |
| Left hand on the vial (thumb / fingers) | -1.15 / +0.52 mm |
| Left hand on the barrel when labeling (thumb / index) | -0.83 / +0.83 mm |
| Left hand at the port (thumb / index), connector radius assumed 4.8 mm | -2.63 / +2.63 mm |
| Added while shown | 4 draw calls, 20,592 triangles (two skinned meshes a hand, `frustumCulled = false`, no shadows cast); the vial adds 4 calls for 1.6 s |
| GLB requests | 1 per page |
| Nearest glove vertex in the picture to the camera | 266 mm (near plane 80 mm) |
| Forearm drawn at the port from 0.68 m | 0.85 m (left), 0.91 m (right) |

Not measured for the 3 mL and 5 mL syringe models (10.6 and 14.0 mm barrels): the finger poses were made for 16.6 mm, so the
fingers will stand 3.0 and 1.3 mm off those barrels.

## Defect D5 ("pressing on the plunger takes the syringe off the port and 0 mg is given")

Present on this branch before the change: with the pointer on the plunger's own place, `hands.hover` was `syr:s1` and a 3 s
press gave 0 mg. Cause: the plunger's pick point (`push:<id>`'s `at`) was fixed where the thumb press is when the syringe
is EMPTY, 1 cm behind the flange, so it lay on the barrel end of a filled syringe and the syringe itself won the pick.
Fix: (1) `kit_drugs.js`: the pick point follows the plunger; (2) `hands.js` `find()`: a thing to press and hold wins over
another thing when the pointer is within its own radius. After: 15.4 mg in a 3 s press, 12 parts, and the syringe, `C.given`
and the engine's drug log agree (checked at desktop, phone and tablet sizes and in both reduced-motion runs).

## Defects visible in the pictures

- At the port the forearms are long straight tubes with no elbow and no sleeve; the bare forearm reads gray-beige.
- At the port the right wrist is bent 54 degrees (the syringe lies along the patient's forearm, across the line of sight).
- In hand (desktop): the back of the hand covers most of the syringe; the lower part of the hand is behind the
  "In your hand" chip.
- Labeling: the two hands overlap in the picture and the left hand's fingers cross in front of the syringe; the label
  appears on the barrel, it is not carried by the fingers.
- Drawing up: the vial is a stand-in; there is no needle; the grip shown is the pushing grip (the thumb rides the plunger
  back, nothing pulls it).
- At the port the left hand lies over the dressing with the index finger extended; its pinch on the connector is against an
  assumed diameter.
- The index finger is 1.9 mm inside the barrel.
- Phone and tablet (upright): the right hand is cut by the right edge of the picture; on the phone it passes behind the
  menu mark at the top right during drawing up.
- A 20 mL dose is shown in the 10 mL syringe model (`kit_drugs.js`, as before), and every syringe model uses a 60 mm
  stroke (the 3 mL and 5 mL models' real strokes are 50.9 and 43.8 mm in `syringes.json`). Not changed here.

## Not built

- Hands on anything else: mask, bag, laryngoscope, knobs, monitors, cuff, probe. Only this one task has hands.
- Hand tracking of any kind. The hands follow the syringe, not the learner's hands.
- A drawing-up animation for a second syringe drawn while the first is still being shown (it appears on the tray), or for
  one drawn away from the worktop, or for drugs given with the step list's "Give" or a typed order.
- Hands at the port from farther than 1.0 m (the push still works to 1.5 m, with no hands).
- A Settings row for the hide-hands preference.
- Correctness of grip, scale and contact as a clinician sees them: this awaits the owner's review on the iPad. The check
  measures distances; it does not judge whether the grip is one a nurse anesthetist would use.
- The offline pose solver (`tools/props/airway/hands_poses.py`) was not changed. The lasting repair for the thumb and the
  grip position is to re-solve `syringe_hold` and `syringe_push` there and rebuild the GLB; the solve in `handshow.js`
  can then be removed.
