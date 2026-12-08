# Hands on instruments in XR: grips, release, loss (8 Dec 2026)

Branch `pilot/x2-grip`. Code: `world/js/xr_grips.js` (the grip table and the solver, no three.js), `world/js/xr_hands.js` (drawing, taking, releasing,
loss, transfer), checks `tools/xr_grips.test.mjs` (node) and `tools/xr_grip_check.py` (browser, EMULATED).

**Four things are kept apart in this file and in every report.** *Emulated result*: IWER (Meta's emulator, version 2.9.2) in Chrome on a Mac; its hand
is a fixed set of named poses carried with the wrist, so there is no tracking noise, no single-joint dropout and no latency. *Physical-device result*:
none. The XREAL Aura's own hand joints, their radii and their dropout behaviour have not been seen by this code. *Owner's visual acceptance*: none.
*Faculty review*: none; every grip below is a hand posture chosen for a picture and is labelled with what stands behind it.

## What the owner saw, and what changed

Before: while an instrument was held, the game put the instrument where its own rules want it (the hover rule lifts a tool taken from the tray to lip
height; the blade seated in the mouth is held to its path) and the glove was drawn at the instrument's grip point but with the emulator's own open
hand, so it floated open-fingered over the handle (`review/xr-20261206/fixes/full-11-blade-in-by-hand-glove-on-the-handle-teaching-display.png`).
Now, while a hand holds the laryngoscope or the tube, the hand is drawn in a grip solved for that instrument: palm, fingers and thumb are on the real
surface, the tracked hand's own bone lengths are kept, and the drawn wrist keeps the tracked wrist's twist.

## How the three layers interact

| Layer | What it is | Who owns it | Used for |
|---|---|---|---|
| **Tracked joints** | the 25 WebXR joints of the hand (positions, joint radii) as the runtime reports them | the device | everything the hand DOES: take (pinch), hold, release (pinch and grasp), loss and return, the feed of the wrist/pinch pose to the airway |
| **Instrument constraint** | where the game puts the laryngoscope or the tube (`js/or_tube.js`): lifted to lip height when taken, held to the blade's path when seated, the tube on its line into the larynx | the airway kit | where the instrument IS; the dashed line from the instrument's grip to the real pinch point shows the offset when the two differ |
| **Displayed hand** | the glove as drawn | `xr_grips.js` | what the person SEES; it never feeds back into any decision above |

The displayed hand is solved once when a hand takes hold and then moves rigidly with the instrument:

1. **Measure the instrument** (`instrumentRig`): the laryngoscope handle is the mesh `handle` of the blade that is nearest the game's grip point; its
   axis and radius are fitted to the mesh's own vertices (13.75 mm radius measured on the Macintosh handle). The tube's axis and radius come from the vertices
   of the mesh `tube` within 2 cm of the place held (5.09 mm measured), re-read every frame, because the tube is bent in place and tighter in the mouth.
2. **Take the tracked hand's size and shape** from its joints at that moment (bone lengths, palm width, joint radii): a small, a medium and a large hand
   give three different grips.
3. **Choose the axis and anchor in the hand's own frame** (`GRIPS`): a power grip lays the handle across the palm under the knuckles, slanted 22 degrees,
   at 0.8 of the wrist-to-knuckle length, at the height where the palm's own spheres (wrist, metacarpals, knuckles) just touch it. A pencil grip puts the tube between the
   thumb tip and index tip as they were when the hand closed, perpendicular to the line joining them, pointing the way the fingers point.
4. **Bend each digit in its own flexion plane** (three bones, the last two coupled) with a grid search then a refinement: cost = penetration (heavy) + the
   fingertip's distance from the surface (for the digits that touch) + a small pull toward a preferred curl. A digit that cannot reach is left where the best
   cost puts it; the check reports that.
5. **Turn the hand the least that lays the grip axis along the instrument's axis** (`fitFrame`, minimal swing) and put the anchor on the instrument's grip
   point. The twist about the axis is the tracked wrist's twist, and a cylinder does not care about twist, so contact is unchanged by it.
6. **Blend** the displayed hand from the tracked fingers to the grip pose over `BLEND_S` = 120 ms (frame / palm origin by lerp, rotation by slerp, each joint
   in hand-local coordinates by lerp), and back again over the same time when the hand lets go.

(SUPERSEDED by "The instrument follows the hand" below for an instrument held free in the air; still true when the game constrains the instrument.) Between the tracked hand and the displayed hand the **wrist** differs by the swing and the game's constraint: with the instrument lifted away from
the tray, or the blade seated, the displayed wrist is tens of centimetres from the tracked one (125 mm and 463 mm in the emulated intubation). That is the
game's rule, not the grip's: the instrument is not where the real hand is, the displayed hand stays on it, and the existing dashed line shows the offset.
In AR (the XREAL Aura is see-through) the real hand will be visible away from the glove; nobody has looked at that.

## The instrument follows the hand (added later on 8 Dec after review)

Owner's requirement: in AR the real hand is visible, so the glove must sit ON it. Now, while the laryngoscope or the tube is held FREE in the air (not seated in the patient), the instrument is POSED FROM THE HAND: the pose the grip fit gives it is kept rigid with the tracked wrist
joint, the displayed wrist is the tracked wrist (measured 0.00 mm and 0.00 degrees), and the fingers blend onto it. Taking it blends the instrument from where it lay into the hand over 120 ms.
How (js/xr_hands.js `followHand`, `xrPoseHook`): the game still decides the instrument's state; `or_tube.js` computes each tool's pose as before and now offers it to a hook (`kit.xrPose`, installed only by xr_hands, so the flat page is unchanged) which replaces the DISPLAYED pose while the
instrument is free. The displacement fed to the game is corrected each frame (`feedOff`, gain 0.6) so that the game's own instrument sits where the hand holds it; without that, the game's mouth-capture test would run on a pose the hand never made.
The old "lift to lip height" (`hover` in or_tube.js) was never the cause: with a pose feed it is off. The 0.2 m gap came from `toAir` re-orienting the tool about its tip; the hook removes it from the picture.
When the game constrains the instrument (blade or tube seated in the mouth) the displayed instrument eases back to the game's pose over 120 ms, the displayed hand stays on it (the old swing-and-anchor fit) and the dashed line shows the offset. Measured through the emulated intubation: scope worst 128 mm and 87 degrees,
tube worst 405 mm and 134 degrees between the displayed and the tracked wrist while seated. That does NOT meet the "within 2 cm unless the game clamps" request: the game's seated blade and tube lie along their paths, and the emulator's hand holds them at an orientation that is nowhere near; the hand is turned to meet the instrument.
Letting go eases the instrument back to the game's pose over 120 ms (its orientation changes: the game's air pose is fixed). Held things that are not airway instruments (probe, syringe barrel, vial) are NOT wired: an attempt on the probe (`HELD_GRIPS` in xr_hands.js, left off) put fingertips 23 to 62 mm off because its bounding box includes the cable.
The glove's cuff is now a short sleeve (0.14 of the hand length, wrist width, no flare).
Edits in `or_tube.js` (another helper's file): `let xrPoseHook = null;` before `scopeGeom`, one call `if (xrPoseHook) xrPoseHook('scope', pos, q, mouth);` at the end of `scopePose`, the same for `tubePose` (`'tube'`), and `xrPose(f) { xrPoseHook = f; },` before `dragTool` in the kit object. `or_manip.js` is untouched.

## Release: tracked data, never the displayed pose

* **Starting** a hold is by PINCH (thumb tip to index tip under 25 mm, within 3.5 cm of the instrument's own grip), as before. A fist cannot take an instrument.
* **Holding** an instrument is by pinch OR grasp. Grasp = mean distance of the four fingertips from the palm centre divided by the hand's own wrist-to-middle-knuckle length
  (so it does not depend on hand size); it counts as closed under **0.85** and as open again over **1.00** (hysteresis). A person holding a handle in a fist does not
  have to keep a pinch; a person holding the tube by a pinch does not have to curl the other fingers.
* **Letting go** needs BOTH open: the pinch over 45 mm (unchanged) AND the grasp over 1.00. The values are ENGINEERING ASSUMPTIONS from IWER's poses (open 1.13, grip 0.67,
  tripod 0.69, fist 0.22; a thumb-index pinch alone leaves the grasp at 1.05) and need a real device.
* The drawn fingers are never read. The check proves it: it records the frame in which the hold ends and finds the drawn fingertips still on the handle in that frame
  (the fade-out follows over 120 ms).
* Instruments whose grip is a pinch only (syringe, dial, clip, probe: table below) release by pinch alone.

## Tracking loss and occlusion

A hand that disappears while it holds the laryngoscope or the tube (the input source is removed, or its joints stop being reported: a hand behind the other hand is the same
thing to the code) goes into a hold state:

* the instrument stays exactly where it is (nothing feeds it); the hand is drawn translucent where it was lost, for up to `LOSS.hold` = **1.5 s** of frame time;
* if the hand comes back within `LOSS.near` = **0.25 m** of where it was lost and CLOSED (pinch or grasp), the hold carries on; the difference between where the hand
  reappears and where it was is carried as an offset so the instrument does not jump;
* if it comes back OPEN, the instrument is let go like any release;
* after 1.5 s the instrument is let go: seated in the patient it stays seated; in the air it is put back where it lives (`hands.back()`, the same call as "Put back");
  a short prompt says so. Nothing flies away and nothing falls: the code never moves an instrument by itself except that one put-back.
* a hand is matched by handedness, not by slot, because a runtime may give a returning hand the other slot.

Not exercised: a hand that returns as the OTHER slot while the other hand is using the first, a hand whose joints vanish while the source stays (the code path is the same, the emulator
cannot produce it), and any real occlusion. The 0.25 m and 1.5 s are assumptions.

## Two hands, transfer

The laryngoscope in one hand and the tube in the other at the same time works as before (each hand has its own feed, its own grip, its own hold state). The game lets either hand take either instrument, so:

* **Second-hand grab of a held instrument = transfer.** If a hand pinches within 3 cm of the grip of an instrument the OTHER hand holds (and that instrument's grip is the
  nearest of the two to the pinch), the other hand's hold ends and this hand's begins; the instrument does not move; a prompt says "The tube is in your left hand now". The hand that gave it up is marked closed so it
  does not take it back while it is still pinching. Nothing is refused.
* A second hand that pinches elsewhere than the instrument's grip does nothing to it.

## Glove proportions

The glove is still drawn from the tracked joints at their reported radii (the existing check asserts that), plus three new parts so that it reads as a hand with a cuff: a **palm
filling** (an ellipsoid between the wrist and the knuckles, half-thickness 0.7 of the metacarpal radius, half-width 0.225 of the hand length), a **cuff** (a short flared tube
from the wrist back along the forearm line, length 0.45 of the hand length, radius 1.12 of the wrist's reported radius at least 0.15 of the hand length), and a **rolled
edge** (a torus on its end). Joint spheres are 16 by 12 and the bone tubes 14-sided. The ratios are ENGINEERING ASSUMPTIONS recalled from the US Army ANSUR II adult survey (2012; hand length
about 17 to 20 cm, hand breadth 7.7 to 8.9 cm, wrist breadth 5.2 to 6.0 cm) and were not re-checked against its tables here. They matter only when a device reports no joint radius.

## The grip table (`GRIPS` in `xr_grips.js`)

"Wired" means a scene object feeds the grip today. The rest are data the solver can take, labelled, but nothing draws them yet.

| Instrument | Hand | Grip | Release by | Label | Wired |
|---|---|---|---|---|---|
| Laryngoscope handle | left (mirrors to either) | power (hammer) grip, handle across the palm slanted 22 degrees, 4 fingers wrap, thumb on the blade side, palm 40 mm below the hinge end | pinch or grasp | engineering assumption / needs faculty review | yes |
| Tracheal tube | right (mirrors) | pencil-like three-finger hold, thumb pad and index pad on opposite sides, middle finger below, ring and little finger tucked | pinch or grasp | engineering assumption / needs faculty review | yes |
| Syringe barrel | either | pencil hold on the barrel | pinch | engineering assumption | no |
| Syringe plunger (pull / push) | either | thumb pad on the press, or thumb and finger on the rod | pinch | engineering assumption | no |
| Face mask | left | C (thumb, index) and E (three fingers) hold | pinch or grasp | needs faculty review | no |
| Cuff syringe | either | as the syringe barrel | pinch | engineering assumption | no |
| Stylet (pull out) | either | pinch on the ring, draw straight back | pinch | engineering assumption | no |
| Circuit connector | either | whole-hand power grip | pinch or grasp | engineering assumption | no |
| Drug vial | either | palm and fingers round the body | pinch or grasp | engineering assumption | no |
| Dial or knob | either | thumb and index fingertips on the rim, the wrist's roll turns it | pinch | engineering assumption | no (js/xr_hands.js turns knobs by roll) |
| ECG lead clip | either | pinch at the jaws | pinch | engineering assumption | no |
| Oximeter probe | either | held by its body between thumb and fingers | pinch | engineering assumption | no |

Nothing is "sourced". No published description of a laryngoscope or tube grip was read for this work; the postures are a plausible shape for a picture. The way the handle is held in particular (which face of the
handle the palm is on, where along it) is not fixed by the code: the palm sits on whichever face the tracked wrist's twist puts it, and the hold is 40 mm from the hinge end.

## The flat page's stand-in arm (`arms.json` poses `ett_pencil`, `ett_hold_left`, `laryngoscope_grip`)

See "Flat-page arm" below: NOT changed in this branch, and why.

## Test hooks

`xrHands.testHand(slot, { scale })` scales the tracked joints about the wrist (a synthetic hand size; every pinch, grasp and reach reads the scaled joints) and `gripState(slot)` / `ghostVisible(hand)`
report what the grip is doing. Both are read-only to the game and are used only by `tools/xr_grip_check.py`.


## Flat-page arm (`arms.json`): not changed

The owner's words about the flat page's stand-in arm: "the wrist looks abnormal size like not a real hand. The hand isn't grabbing the tube". Nothing in this branch changes it. What the repo allows and what it does not:

* `arms.json` holds, per pose, only the rotation of each hand bone, the held thing's frame in the wrist bone, and the contact distances the offline solver reached (for `ett_pencil` 0.30 mm at thumb, index and middle against the
  SOLVER'S stand-in tube, for `ett_hold_left` 0.31 and 0.60 mm, for `laryngoscope_grip` 0.30 mm at all five fingers). They were not re-measured against the game's own `ett_75.glb` and `laryngoscope_mac.glb` here.
* The wrist and forearm width is the skinned MakeHuman mesh in `arms_gloved.glb` (glove, cuff, forearm at their authored size, never scaled at run time: `docs/pilot/HANDS.md`). It cannot be changed from `arms.json`; it needs
  `tools/props/hands/build_arms.py` to be changed and every pose to be solved again (`sh tools/props/hands/build_task.sh`, six Blender runs). Blender is on this Mac; I did not run it, because the owner's complaint is about the
  mesh's proportions and the pose together and a change to the mesh moves every contact of all 21 poses.
* The fingers of a pose are bone rotations of one fixed glove mesh: they can close on a cylinder only as far as the mesh's own finger thickness (a nitrile glove offset) and the solver's contact terms allow. A grip that reads as a fist
  with a tube beside it (`review/arm-poses-20261201/ett_pencil_k00_v0.png`, the 1 Dec picture) is what that solve produced; I did not improve it.

So the flat page's arm is as it was. The XR glove, which has no such asset (it is drawn from the tracked joints), is the part that was fixed.

## Measured (emulated, 8 Dec 2026, `tools/xr_grip_check.py`: 34 of 34, `tools/xr_grips.test.mjs`: 51 of 51)

Everything below is IWER's emulated hand. The distances are from the DRAWN joints (the drawn sphere's centre and radius) to the instrument's OWN triangles in the room (the laryngoscope's handle mesh, the tube's mesh),
by point-to-triangle distance, in the page; no code is shared with the solver. Target: fingertip within 3 mm of the surface and nothing more than 1.5 mm inside it. Hand sizes are synthetic (joints scaled about the wrist:
small 0.85, medium 1.0, large 1.15); orientations are the hand turned in the room before it closes (level, turned 90 degrees about the vertical, pitched 60 degrees, and one rolled over 180 degrees).

**scope** (instrument radius measured 13.75 mm): fingertip gap to the instrument's own mesh, mm (negative = inside), palm spheres' nearest gap, palm filling gap to the axis, deepest joint or bone, swing of the hand and wrist offset

| hand size / orientation | thumb | index | middle | ring | pinky | palm filling | deepest | swing | wrist offset |
|---|---|---|---|---|---|---|---|---|---|
| small/level | -0.16 | -0.09 | -0.09 | -0.12 | -0.15 | +0.31 | -0.16 (thumb-tip) | 91 deg | 129 mm |
| small/turned-90 | -0.13 | -0.05 | -0.05 | -0.09 | -0.11 | +0.31 | -0.13 (thumb-tip) | 29 deg | 232 mm |
| small/pitched-60 | -0.15 | -0.34 | -0.34 | -0.37 | -0.40 | +0.31 | -0.40 (pinky-finger-tip) | 97 deg | 203 mm |
| medium/level | -0.23 | -0.13 | -0.15 | -0.10 | -0.09 | +0.38 | -0.23 (thumb-tip) | 91 deg | 121 mm |
| medium/turned-90 | -0.20 | -0.09 | -0.12 | -0.06 | -0.07 | +0.38 | -0.20 (thumb-tip) | 29 deg | 235 mm |
| medium/pitched-60 | -0.21 | -0.37 | -0.40 | -0.35 | -0.32 | +0.38 | -0.40 (middle-finger-tip) | 97 deg | 204 mm |
| large/level | -0.31 | -0.04 | -0.08 | -0.05 | -0.05 | +0.52 | -0.31 (thumb-tip) | 91 deg | 117 mm |
| large/turned-90 | -0.27 | -0.03 | -0.06 | -0.03 | -0.04 | +0.52 | -0.27 (thumb-tip) | 29 deg | 239 mm |
| large/pitched-60 | -0.33 | -0.27 | -0.32 | -0.27 | -0.26 | +0.52 | -0.33 (thumb-tip) | 97 deg | 206 mm |
| medium/rolled-180 | +0.09 | -0.55 | -0.58 | -0.51 | -0.55 | +0.38 | -0.58 (middle-finger-tip) | 94 deg | 212 mm |

**tube** (instrument radius measured 5.35 mm): fingertip gap to the instrument's own mesh, mm (negative = inside), palm spheres' nearest gap, palm filling gap to the axis, deepest joint or bone, swing of the hand and wrist offset

| hand size / orientation | thumb | index | middle | palm filling | deepest | swing | wrist offset |
|---|---|---|---|---|---|---|---|
| small/level | -0.02 | +0.27 | +0.03 | n/a | -0.02 (thumb-tip) | 80 deg | 356 mm |
| small/turned-90 | -0.04 | +0.42 | -0.01 | n/a | -0.04 (thumb-tip) | 134 deg | 436 mm |
| small/pitched-60 | -0.04 | +0.57 | +0.02 | n/a | -0.04 (thumb-tip) | 132 deg | 445 mm |
| medium/level | +0.03 | +0.27 | +0.26 | n/a | +0.03 (thumb-tip) | 80 deg | 377 mm |
| medium/turned-90 | +0.00 | +0.43 | +0.24 | n/a | +0.00 (thumb-tip) | 134 deg | 468 mm |
| medium/pitched-60 | +0.02 | +0.59 | +0.22 | n/a | +0.02 (thumb-tip) | 132 deg | 480 mm |
| large/level | +0.13 | +0.32 | +0.06 | n/a | +0.06 (middle-finger-tip) | 80 deg | 398 mm |
| large/turned-90 | +0.11 | +0.41 | +0.01 | n/a | +0.01 (middle-finger-tip) | 134 deg | 500 mm |
| large/pitched-60 | +0.13 | +0.57 | +0.01 | n/a | +0.01 (middle-finger-tip) | 132 deg | 515 mm |
| medium/rolled-180 | +0.19 | +0.42 | +0.19 | n/a | +0.19 (thumb-tip) | 26 deg | 254 mm |

Other measured results of the same run:

* **Palm.** The palm's filling touches the handle: its surface is 0.31 to 0.52 mm from the grip axis' surface in all ten scope cases (never inside). The palm's SPHERES (wrist, metacarpals, knuckles) are 7 to 8 mm from it at the nearest of the six measured; the
  knuckle spheres (not in that list) are the ones that touch, at 0.3 mm. In the pencil grip the palm is 50 mm from the tube by design.
* **Mirror.** The scope in the right hand: all five fingertips within 0.25 mm; the tube in the left hand: thumb, index and middle within 0.47 mm.
* **Held by a fist alone.** The emulator's fist has the thumb and index 45.2 mm apart (past the 45 mm release) and a grasp of 0.22: the scope stays held and the five fingertips are within 0.25 mm of the handle.
* **Release.** Fist to open hand (thumb-index 94.2 mm, grasp 1.13): the hold ends; at the end of that same frame the drawn grip is at weight 1.0 and the drawn fingertips are within 0.25 mm of the handle; 120 ms later the drawn hand is the tracked hand.
* **Re-grab.** The same handle taken again: fingertips within 0.3 mm. The tube seated in the trachea (21.7 cm) taken again by the right hand: held, depth unchanged.
* **Wrist movement.** The hand moved 0.117 m: the tracked wrist moved 0.117, the drawn wrist 0.117 and the instrument 0.117; the fingertips stay within 0.25 mm.
* **Tracking loss.** Short (0.4 s and 0.5 s): the instrument moved 0.00 mm while the hand was gone, the hand was drawn translucent, the hold carried on when the hand returned closed and the instrument did not jump. Long (past 1.5 s): in the air the scope went back where it lives and nothing was
  held; the tube seated in the patient stayed seated at 21.7 cm with the blade's lift untouched. Back open: released. Both again taken afterwards.
* **Both hands.** The blade seated in the vallecula and lifted (left) and the tube in the trachea (right): both drawn hands within 3 mm of their instruments, deepest joint inside 1.5 mm; the drawn wrists are about 125 mm (left) and 440 mm (right) from the tracked wrists (the game's constraint, see above), both with the dashed line.
* **Transfer.** The left hand pinching the tube grip the right hand holds takes it (the right hand's hold ends, the tube moves 0.00 mm); the right hand, still closed, does not take it back.

**What the wrist offset means.** In the air, before the blade is in the mouth, the game lifts a tool taken from the tray to the height of the lips (`hover` in `or_tube.js`) while the real hand is still at the tray: the grip gap the existing dashed line shows is 0.23 m for the
laryngoscope and 0.26 m for the tube, and the hand is turned (80 to 134 degrees, minimal swing) to lay its grip axis along the instrument's axis, so the drawn wrist is 0.12 to 0.5 m from the tracked one. That is the old constraint, now with a hand drawn on the instrument at the end of it.
