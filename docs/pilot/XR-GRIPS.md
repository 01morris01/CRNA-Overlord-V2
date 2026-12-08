# Hands on instruments in XR: grips, release, loss (8 Dec 2026; held THINGS 9 Dec 2026: last section)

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

"Wired" means a scene object feeds the grip today.

| Instrument | Hand | Grip | Release by | Label | Wired |
|---|---|---|---|---|---|
| Laryngoscope handle | left (mirrors to either) | power (hammer) grip, handle across the palm slanted 22 degrees, 4 fingers wrap, thumb on the blade side, palm 40 mm below the hinge end | pinch or grasp | engineering assumption / needs faculty review | yes |
| Tracheal tube | right (mirrors) | pencil-like three-finger hold, thumb pad and index pad on opposite sides, middle finger below, ring and little finger tucked | pinch or grasp | engineering assumption / needs faculty review | yes |
| every other thing a hand can hold, press, turn or pull (syringe barrel and plunger, label, mask, circuit, ECG clip, probe, cuff, tape strip, Yankauer, flow knobs, vaporizer dials, APL, selector, flush, bag) | see "Held THINGS" below | | | | | | one row each, with the body sub-mesh, the contact error and the status |

(9 Dec 2026: the data-only rows that stood here for the syringe, mask, cuff syringe, stylet, circuit connector, vial, dial, clip and probe are replaced by the table in "Held THINGS".)

Nothing is "sourced". No published description of a laryngoscope or tube grip was read for this work; the postures are a plausible shape for a picture. The way the handle is held in particular (which face of the
handle the palm is on, where along it) is not fixed by the code: the palm sits on whichever face the tracked wrist's twist puts it, and the hold is 40 mm from the hinge end.

## The flat page's stand-in arm (`arms.json` poses `ett_pencil`, `ett_hold_left`, `laryngoscope_grip`)

See "Flat-page arm" below: NOT changed in this branch, and why.

## Test hooks

`xrHands.testHand(slot, { scale })` scales the tracked joints about the wrist (a synthetic hand size; every pinch, grasp and reach reads the scaled joints) and `gripState(slot)` / `ghostVisible(hand)`
report what the grip is doing. Both are read-only to the game and are used only by `tools/xr_grip_check.py`. For the held things (9 Dec): `testForceGrips(bool)` draws an entry whether or not it is `wired`, `thingGripState(slot)` reports the thing, grip, grip weight, wrist deviation, fixed gating, measured parts and solve time, and `testMeasure(id, mode, point)` returns the measured body; used only by `tools/xr_grips2_check.py`.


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

## Seated: a tracked hand on an instrument that is in the mouth (9 Dec 2026, branch `pilot/x3-seat`)

EMULATED only (IWER 2.9.2; no device, no owner acceptance, no faculty review). Everything below the heading "What the model allows" is an ENGINEERING ASSUMPTION unless it says it is the model's own.

**The defect.** Held free in the air the instrument is rigid with the tracked wrist (0 mm, 0 degrees). Once the blade or the tube was in the mouth the drawn hand left the tracked wrist (blade 128 mm / 87 degrees, tube 445 mm / 140 degrees in the old
emulated intubation) and every seated sample counted as clamped. The earlier explanation ("the game ignores the hand's rotation") was right about the code and incomplete about the test: that test moved the hand by small RELATIVE nudges from the tray, far from the mouth. On an
optical see-through headset the real hand is at the patient's mouth; a glove drawn 13 to 45 cm away from it is unusable.

### What the model allows (read from `js/or_tube.js`, `js/airway_model.js`, `js/or_lx_ui.js`; none of it is new)

| | degrees of freedom the airway model has | what the flat controls drive | how a 6-DoF hand pose was reduced to them (until 8 Dec) |
|---|---|---|---|
| **Laryngoscope** (`sc` in `or_tube.js`) | `s`: metres along the blade's own path (`bladePath`: lips at 0, the teeth at `teethS`, the vallecula seat at `seatS`, the end at `L`; 0.155 m for the Macintosh); `x`: sweep across the mouth, -16 to +8 mm (+ toward the patient's left); `lift`: 0 to 1, the tip moved `LIFT_M` along the HANDLE axis `h`; `lever`: rock back about the tip (0 to 1.5 x `LEVER_FULL_RAD`, which is levering on the teeth). The handle's angle is NOT free: `psi = chord - atan(path tangent) - lever`, a rotation about the patient's left-right axis only (no yaw, no roll). | BLADE control: `s`, `x`. LIFT control: `lift` (a pull down past zero is `lever`). The pointer on the glass: along the line, along the handle, across. | the hand's DISPLACEMENT each frame was resolved onto the path tangent, the handle axis and the sweep axis (`moveScope(dS, dLiftM, dX)`); its orientation was never read. The drawn blade is the model's pose, so the handle lay where `psi` puts it, whatever the hand's was. |
| **Tracheal tube** (`tb`) | `m.L`: the length from the tip to the teeth point (the depth); `aim` (x, y): where the tip is steered, read while the tip is in the pharynx; the route (`pharynx`, `trachea`, `esophagus`), the state (`in_mouth`, `blocked:*`, `cuff_at_folds`, `tracheal`, `mainstem_right`) and the tip are the MODEL'S, from `tubeStep`. The drawn tube is the model's arc (radius 0.14 m) outside the teeth and a circle through the teeth point, the gate and the tip inside (`bend.to(Rb, kink)`). | TUBE control: `dL`. AIM pad: `aim`. | the displacement projected on the route's direction (`adv = da.dot(tubeDir())`), the aim read from the direction the hand travelled over its first centimetres. |

### What was added

**One mapping, absolute and orientation-aware, behind `held` on the feed.** `js/xr_hands.js followHand` computes, each frame, where the hand's own grip would hold the instrument (`held`: the grip point and axis in the room, the same in the instrument's frame, and the instrument's 4 x 4: the instrument
rigid with the tracked wrist joint, as in free hold) and sends it with the pose (`input.feed(..., { held })`, `js/or_manip.js` passes it through). No `held`, no change: the pointer, the controller ray, the emulated pose feeds of `tools/or_airway_check.py` and every flat path are the code that was there.

* **Instrument free in the air** (`or_tube.js`, the pose branch for `where === 'air'`): the game's tip IS the tip the hand's grip carries (`M * tipLocal`) from the first frame, so that the game's instrument is where the hand holds it (the old servo `feedOff` gave up above 15 cm, and the gap after a take from the tray is 23 cm). It goes onto its line at the lips as before.
* **Blade in the mouth** (`seatScope`): the state `(s, x, lift)` whose blade, with the WHOLE blade turned about its tip to the hand's own orientation (at most 35 degrees: `SEAT.SWING_SCOPE`), puts the handle's grip point nearest the hand's (three Gauss-Newton steps on the three unknowns, the path carried on straight outward from the lips for a tip outside them). It is applied by the model's own
  `moveScope(dS, dLiftM, dX)`, at most 0.6 m/s (4 to 30 mm a frame) so every rule of the model (the teeth, the attempt clock, the contact, the epiglottis) runs on the same steps it always did. The lift is the hand's pull along the handle axis, as before. `scopePose` draws the blade turned about the tip by the same turn: the handle stays in the hand. A hand's roll about the handle moves the blade tip sideways (the tip is 14 cm off the handle's axis): it is read, and what the sweep range cannot take is the clamp.
* **Tube in the mouth** (`seatTube`): the depth is where the hand's grip point is: the hand holds the tube at a fixed length from its machine end (`SHOW.TUBE_HAND_S_M` = 60 mm in the air; where the game's grip was when taken, in the mouth), so the chord from the teeth point to the hand is the chord of the tube's own arc (`arcOf`) and `L = LEN - s_grip - arc`. A hand cannot go past the lips, so with 60 mm the deepest the tube can go is about 24 cm (the model's own `grip` node, 115 mm from the end, reaches 18 cm: a person re-grips; this build does not model that).
  The aim is the line the tube makes at the teeth (the hand's axis mirrored about the chord to the teeth: an arc turns by the same angle either side of its chord), filtered over 0.3 s, read while the tip is in the first 3 cm, then kept. `tubePivot` turns the part of the tube outside the teeth as one piece about the teeth point (the same mesh bend, `bend.to(Rb, kink, pivot)`: vertices, normals, morph deltas, anchors,
  `bend.at`): first the least turn that carries the chord to the grip point onto the chord to the hand, then a roll about that chord that lays the shaft along the hand's axis; at most 45 degrees at the teeth and 90 degrees of roll. The inside of the tube is the model's, untouched. The tube comes out (`leaveMouth`, which asks the case's own Extubate) when the tip the hand implies is outside the lips by more than where it was caught.
* **The drawn hand** (`followHand`): while the instrument is in the mouth the displayed instrument is the game's (with the turn) and the displayed hand is the fit onto it (`c` = 1, 120 ms blend); the displayed wrist is wherever that puts it. CLAMPED is now only a report: the fitted wrist is more than 20 mm or 15 degrees from the tracked wrist (12 mm and 12 degrees to be free again); the airway says why (`kit.seatReport`). The dashed line is drawn only while clamped,
  from the instrument's grip to where the hand's grip would hold it.
* **Smoothing**: the hand's grip point and axis go through a one-pole filter (40 ms) before the solve: the blade tip is 25 cm from the wrist, so 1 degree of tracking noise is 4 mm at the tip. ENGINEERING ASSUMPTION.

### What it does not do, said plainly

* The roll of the hand about the TUBE's axis is read only through the curvature plane (the pivot's roll, up to 90 degrees); the cuff, the pilot balloon and the circuit are drawn with the tube and turn with it.
* `lever` (rocking the blade back on the teeth) is still set only by pulling the hand down past zero lift; a hand pitched back is drawn as a turn of the blade about its tip (up to 35 degrees), not as levering: the model does not see it. NEEDS FACULTY REVIEW.
* No regrip of the tube: see above.
* The blade's lamp is on the drawn blade, so a turned blade turns the lit patch; the larynx picture is computed from the MODEL's blade (`bladeStep`), not from the turned drawing.
## Held THINGS: a grip for each (9 Dec 2026, branch `pilot/x3-grips2`)

Owner's instruction: "Implement a separate grip pose for each instrument. Blend the displayed fingers into contact with the handle or tube while preserving tracked wrist movement" and "Make the hands visibly hold the instruments."
The laryngoscope and the tube have had one since `pilot/x2-grip` (above). This section is every OTHER thing a hand can take, press, turn or pull in the full OR case. Code: `world/js/xr_grips.js` (the table `GRIPS`, the solver, `gripForThing`),
`world/js/xr_hands.js` (`beginThingGrip`, `measureThing`, `followThing`, `lateThings`, `gateFixed`), props in `world/js/or_emerge.js`, check `tools/xr_grips2_check.py` (browser, EMULATED), node tests `tools/xr_grips.test.mjs`.

**Everything here is EMULATED** (IWER 2.9.2: a fixed set of named hand poses carried with the wrist, three synthetic hand sizes made by scaling the tracked joints about the wrist). Physical-device result: none. Owner's visual acceptance: none.
Faculty review: none (the grips are postures chosen for a picture; the ones that stand for a clinical technique are marked "needs faculty review").

### What each grip is made of

Every row of the table below has an EXPLICIT definition in `GRIPS` (`xr_grips.js`):

* **the grip body**, a NAMED sub-mesh (or two, for the plunger push), never the whole bounding box. The probe's body is `spo2_body_white`, not its box with the cable; the plunger's is `plunger_2`, the barrel's is `barrel_1`. At the moment the hand takes hold
  the body's triangles are read from the scene and sampled (about 3,000 points over the triangles by area, plus the vertices: a smooth tube has vertices only at its ends), and the body is measured from its OWN geometry: the axis (a given direction, or the principal axis
  of the points), the radius (the 50th to 90th percentile of the points' distance from the axis inside the band the hand may hold it in: `band`, `rq`), or, for a flat or irregular body, its own surface: an oriented box (`shape: 'box'`) or the sampled surface with outward normals
  (`shape: 'cloud'`, signed gap, or two-sided for a thin sheet, `unsigned`);
* **the grip frame on it**: the anchor is the point of the body's axis (inside the band) nearest the pinch, the axis, and for a flat body the thin direction. For a body too big to be held round its axis (the blood pressure cuff, the reservoir bag) the anchor is the
  surface point nearest the pinch (`at: 'surface'`), the thin direction that surface's normal;
* **the grip type** (`type`): pencil / tripod (thumb and two fingers), pinch (thumb and index finger), power (whole hand round a handle), rim (thumb and index fingertips on opposite sides of a knob or dial), thumb-push (thumb on a pad or button);
* **the hand(s)** (`hand`), **the release** (`release`: pinch only, or pinch or grasp, as for the instruments), **the registry ids it draws** (`things`, by hand mode);
* **the basis**, `engineering assumption`, and `needs faculty review` where it stands for a clinical technique (the mask). Nothing is "sourced".

The solver is the one of the instruments (each digit bent in its own flexion plane to put its fingertip on the body's surface, nothing inside it; the tracked hand's bone lengths kept), generalised: coaxial parts (a barrel and a thumb pad), boxes and sampled surfaces besides
cylinders, and, for a flat body, a search before the solve: 8 twists about the axis x 3 slides along it x 4 lifts off the palm, tried on a box of the body's size (coarse digit solves), the best five tried on the real surface, the thing kept off the palm's filling. One solve takes about 40 ms in the
emulator's browser on this Mac (`gripState.solveMs`); on a phone-class device it will be several times that and nobody has measured it.

### Free things and fixed things

* **Free** (taken and carried: syringe by its barrel, label, mask, circuit, ECG clip, probe, cuff, tape strip, Yankauer): the thing is POSED FROM THE HAND, exactly as the instruments are (`followThing`, `lateThings`). The grip fit gives the thing's place in the hand's frame; that is kept
  rigid with the tracked wrist joint, so the displayed wrist IS the tracked wrist (0 mm in the check) and the thing goes where the hand goes. Taking blends the thing from where it lay into the hand over `S.misc.blend` (120 ms) and the fingers from the tracked ones onto the body over the same time.
  The game's own `hands.update` easing of a taken thing runs first and `lateThings` places the thing after it, so the game's rules (what the thing means, where it may be put) are untouched; letting go gives the thing back to the game's own put-back or place.
* **Fixed** (a knob, a dial, the lever, the flush button, the bag on its mount, a plunger of a syringe docked on a vial or connected at the IV port): the thing stays where it is. The grip takes the hand AS IT ARRIVES (`axisFromHand`: the thing's axis seen from the hand is the grip's axis, so the
  hand is not swung to meet it) and the hand is drawn on the thing only while the wrist the grip needs is within **30 mm** of the tracked wrist (`fixedReach`, hysteresis 15 %: `gateFixed`; events `grip-on-thing` / `grip-too-far`); otherwise the tracked hand is drawn as it is and the pinch, the roll
  and the ray act as before. The pull of a plunger follows the plunger (the hand moves with the rod); the push keeps the hand on the barrel and re-solves the thumb every frame against the pad as it goes in (`live`).
* **Two hands on one syringe**: while one hand pulls or pushes the plunger of a docked or connected syringe, the other hand's pinch on the barrel is a STEADY (mode `steady`, no game action: it does not take the syringe off the vial or the port) and is drawn with the barrel grip.

Release is read from the TRACKED fingers only (pinch, or pinch and grasp for the entries whose release is "either"), as for the instruments; tracking loss and transfer reuse the instruments' logic (a lost hand lets go after `S.reach.grace`, 0.3 s, and the game puts the thing back; the
thing stays where it was while the hand is lost; a thing cannot be handed from hand to hand: the game lets a hand take only what is not held). `grip-start` and `grip-release` are logged to the diagnostics (`xr_diag.js`) for these things too, with the thing, the grip, the body, the radius, and on release the reason.

### The table (every thing a hand can take, press, turn or hold in the full OR case)

Registry ids come from `__ov.hands.things` at run time in the OR case (the drug cart opened: syringes `syr:*`, `draw:*`, `push:*`, labels `lbl:*`, vials `dock:*`/`nudge:*`). **Contact error** = the worst over every run of the check (3 hand sizes; the syringe barrel also on all four syringe sizes, 3, 5, 10 and 20 mL):
the distance from a drawn fingertip to the body's own triangles, the deepest finger joint or bone inside the body (negative = inside), and the displayed wrist against the tracked wrist (free: must be 0, fixed: under 30 mm). Everything EMULATED.

| Thing | Grip type | Hand | Mode | Grip body (sub-mesh) | Basis | Contact error (emulated) | Status |
|---|---|---|---|---|---|---|---|
| Syringe barrel (3, 5, 10, 20 mL; the cuff syringe) | tripod | either | free | `barrel_1` | engineering assumption | tip 1.2 mm, deepest -1.2 mm, wrist offset 0.00 mm (free) | drawn |
| Syringe plunger, pull (draw up) | pinch | either | fixed | `plunger_2` | engineering assumption | tip 1.4 mm, deepest -1.4 mm, wrist offset 0.2 mm (fixed) | drawn |
| Syringe plunger, push (at the IV port; the cuff syringe) | thumbpush | either | fixed | `barrel:barrel_1 + pad:plunger_2 + rod:plunger_2` | engineering assumption | tip 1.6 mm, deepest -1.6 mm, wrist offset 0.2 mm (fixed) | drawn |
| Drug label (blank sticker) | pinch | either | free | `label_blank` | engineering assumption | tip 0.2 mm, deepest +0.0 mm, wrist offset 0.00 mm (free) | drawn |
| Face mask | tripod | left | free | `connector` | needs faculty review | tip 0.2 mm, deepest -0.2 mm, wrist offset 0.00 mm (free) | drawn |
| Breathing circuit Y-piece and elbow | tripod | either | free | `y_piece` | engineering assumption | tip 1.0 mm, deepest -1.0 mm, wrist offset 0.00 mm (free) | drawn |
| ECG lead clip (RA, LA, RL, LL, V) | pinch | either | free | `/^lead_[A-Z]+_3$/` | engineering assumption | tip 1.7 mm, deepest -1.7 mm, wrist offset 0.00 mm (free) | drawn |
| Oximeter probe | tripod | either | free | `spo2_body_white` | engineering assumption | tip 0.6 mm, deepest -0.5 mm, wrist offset 0.00 mm (free) | drawn |
| Blood pressure cuff | pinch | either | none | `nibp_cuff_fabric` | engineering assumption | - | plain tracked hand: the cuff is an open fabric shell 14 cm across: a pinch on a sheet that size put the thumb or index fingertip 6 to 28 mm off its surface, or a finger up to 8 mm inside it, in some of the three hand sizes (xr_grips2_check, 9 Dec); the sampled-surface grip below is kept as data and is NOT drawn: the plain tracked hand carries the cuff |
| Eye-tape strip (from the roll, and the strip on a lid) | pinch | either | free | `tape_strip /^tape_peel_/` | engineering assumption | tip 0.3 mm, deepest -0.0 mm, wrist offset 0.00 mm (free) | drawn |
| Yankauer suction handle | power | either | free | `yank_handle` | engineering assumption | tip 0.7 mm, deepest -0.4 mm, wrist offset 0.00 mm (free) | drawn |
| Flow knob (O2, air, N2O) | rim | either | fixed | `/^knob_o2$|^knob_air$|^anesthesia_machine_8$/` | engineering assumption | tip 0.6 mm, deepest -0.6 mm, wrist offset 0.3 mm (fixed) | drawn |
| Vaporizer dial (sevoflurane, isoflurane) | rim | either | fixed | `/^sevo_dial_1$|^anesthesia_machine_6$/` | engineering assumption | tip 0.5 mm, deepest -0.5 mm, wrist offset 0.2 mm (fixed) | drawn |
| APL (pop-off) valve knob | rim | either | fixed | `apl_knob_1` | engineering assumption | tip 0.2 mm, deepest -0.3 mm, wrist offset 0.2 mm (fixed) | drawn |
| Bag / vent selector (lever) | pinch | either | fixed | `bag_vent_switch` | engineering assumption | tip 0.1 mm, deepest -0.1 mm, wrist offset 17.2 mm (fixed) | drawn |
| O2 flush button | thumbpush | either | fixed | `o2_flush_1` | engineering assumption | tip 0.2 mm, deepest -0.2 mm, wrist offset 5.3 mm (fixed) | drawn |
| Reservoir bag (squeeze) | pinch | either | fixed | `bag` | engineering assumption | tip 1.8 mm, deepest -1.8 mm, wrist offset 2.7 mm (fixed) | drawn |
| Stylet ring (pull out) | pinch | either | none | `None` | engineering assumption | - | plain tracked hand: a press that plays an animation: the ring leaves the tube at once, so there is no steady body to hold; the plain tracked hand is drawn |
| Drug vial | power | either | none | `None` | engineering assumption | - | plain tracked hand: a vial is not a thing a hand takes in this game (the syringe docks on a fixed place on the cart): nothing to hold; the plain tracked hand is drawn |
| Ventilator mode selector (XR panel) | poke | either | none | `None` | engineering assumption | - | plain tracked hand: a flat panel in the room pressed with a pointing fingertip or the ray: there is no body to hold; the plain tracked hand is drawn |

Not in the table because they are the same grip on the same body, not measured one by one: the ECG leads LA, RL and LL (the check runs RA with the right hand and V with the left; every lead is the same model), the second eye-tape strip, and the peel handles `tape:peel:L` / `tape:peel:R`
(the same strip geometry, offered only at the emergence stage of the case), the Miller blade (the laryngoscope entry of `x2`), the cuff syringe on the pilot balloon (`air:syringe` held is measured with the barrel entry; `air:cuff` pushed shares the push entry and was not pushed separately), and the stylet (no grip).
`mach:open` (the machine's drawer front) and the monitors and cart fronts are presses on big furniture, not things held.


### How a person does each one in the headset (all EMULATED)

* **Take** a free thing: close the thumb and index finger on it (within the usual take reach, `S.reach.take`). Within about 0.12 s of the fingers having closed the glove goes onto the body named in the table and the thing is in the hand, following it; open the hand to let go (over a ringed place it goes there, anywhere else it goes back where it lives, the game's own rule).
* **Draw up**: take an empty syringe, open the hand over a vial's ring (it docks), close on the thumb pad behind the barrel and draw the hand straight back along the syringe: the plunger follows the hand and the volume with it. The other hand's pinch on the barrel steadies it (it is not taken off the vial). **Push**: at the IV port close on the thumb pad and hold: the plunger goes in as long as the pinch holds (the game's rule, unchanged).
* **Turn** a flow knob, vaporizer dial or the APL valve: pinch its rim and roll the wrist (20 degrees a step, unchanged). **Press** the bag/vent lever or the O2 flush button: pinch it. **Squeeze** the bag: pinch it.

### What the check measures, and what it does not

`tools/xr_grips2_check.py` (`--pictures`, `--video`, `--force`, `--only=KEY`): for every row of the table, for each thing it draws, for the small, medium and large synthetic hand: the hand takes (or presses, turns, pulls) the thing with a pinch, then the DRAWN glove is measured against the TRIANGLES of the grip
body's own sub-mesh (point-to-triangle distance, in the page, no code shared with the solver): every contact fingertip within 5 mm (2 mm for the syringe barrel and plunger), no joint or bone more than 2 mm inside any part of the body, the displayed wrist against the tracked wrist (0 for free holds, under 30 mm for fixed
things), release from the tracked fingers, re-grab. Also: the plunger moving with the hand and the thumb staying on the pad as it goes in; both hands on one syringe; a fixed thing taken with the hand off to the side (the plain tracked hand where the grip would need the wrist more than 30 mm away); a short and a long tracking loss while a thing is held;
the table's wired flags; the diagnostics events; the two props' triangle counts. It does NOT measure: any real hand (IWER's hand is a fixed set of poses: no jitter, no dropout, no noise), any device, whether the picture looks like a hand holding the thing (that is the pictures, looked at by the author and by nobody else), time on a phone-class CPU.

### Limits of the table, said plainly

* The grip is a posture CHOSEN for a picture. Which fingers touch, where along the body, which face the thumb is on: engineering assumptions. The mask and the way a student actually holds a syringe or a lead are techniques that need faculty review; the C-and-E mask hold on a face is NOT drawn (it needs a face to hold against).
* A thing is held by its named body only. The rest of the thing (the cable of the probe, the tubing of the Yankauer, the hose of the circuit) is not part of the contact and can pass through the hand.
* The glove has no skin: a joint sphere on a surface is a point contact; a finger lying along a body touches it along a line the check samples at the joints and the bone midpoints only.
* The three hand sizes are the tracked joints scaled about the wrist, not three people's hands.
* A thing that is carried leaves where it lay and arrives in the hand over 120 ms; for a big thing (the cuff, the bag) that is a visible swing.
* Thing grips are drawn for tracked HANDS only. A controller still gets the plain stand-in hand.
### Measured (emulated, 9 Dec 2026, `tools/xr_grips2_check.py`: 95 of 95; `tools/xr_grips.test.mjs`: 56 of 56; `tools/xr_grip_check.py` (the instruments): 39 of 42, the same three scope assertions failing at the base commit 09e91d2 (worst fingertip 3.6 mm on the small hand's little finger against the 3.0 mm target))

Every row above passes its own contact, penetration, wrist, release and re-grab assertions in all three synthetic hand sizes; the plunger's pull keeps the thumb and finger on the rod as it moves (the volume rises with the hand), the thumb stays on the pad as the plunger goes in at the port,
and (a lesson, 9 Dec) the thumb's re-solve while the plunger goes in is done only when the pad has moved by about a millimetre: solving it every frame cost frame time, the case clock runs on frame time, and `xr_full_case_check` went to 77 of 78 (the induction agent's effect on the bispectral index fell short of its threshold); with the throttle it is 78 of 78. A second hand's pinch on the barrel while the first pulls is a steady (no game action) with its own contact. A knob taken with the hand off to the side where the grip would need the wrist further than 30 mm gets the plain tracked hand (the check reads grip weight 0 and drawn wrist = tracked wrist). A short tracking loss (0.12 s) is carried through, a long one lets go and the game puts the probe back.
The evidence: `review/x3-20261209/grips2/` (25 picture pairs, one from behind and above the hand and one from beside it, cropped to the hand at the page's resolution; `xr_grips2_check.json`, `free.json`, `fixed.json`, `plunger.json`, `table.json`; a recording `grips2-hands-at-work-EMULATED.mp4`).

**What still looks wrong, said plainly** (judged by one person looking at the pictures; nobody else has):

* In the pictures from behind the hand, the glove covers a small thing (the label, the clip, the probe): the contact can only be judged from the side pictures, where fingertips are on the body.
* A digit the table does not ask to touch (the middle, ring and little fingers of a pinch; the fingers of the bag and the plunger push) is left near the tracked shape and only kept out of the body: in the APL and bag pictures the index finger stands out straight, like pointing, beside a thumb that pinches.
* The glove, the clear syringe barrel, the white label and the pale clip are all pale blue-white: little contrast, hard to read at 0.3 m.
* The blood pressure cuff has no grip (above): the plain tracked hand carries it.
* The hand blends onto the thing over 120 ms from the tracked fingers; for a thing that lay 20 cm from the hand (the cuff, the bag) the thing swings into the hand.
* The recording shows approach and release with open hands (the emulator's hand is a fixed set of poses) and the thing is hidden by the hand in places.

**Not verified**: any device (the XREAL Aura's hand joints, radii, noise, loss); any real hand; whether a student sees these as how a syringe, a lead or a mask is held (the table is engineering assumptions, the mask is marked needs faculty review); the time of a solve on a phone-class CPU (about 40 ms here, but the check never measured it on anything else); the peels
`tape:peel:*` and the leads LA, RL, LL individually; the stylet (no grip).


## Wrapping, not touching: the power grip and the pointing index (9 Dec 2026, branch `pilot/x4-wrap`)

**What the owner rejected.** "The glove hovers open-fingered over the laryngoscope handle" (`review/x3-20261209/seat/tracheal-07-...close.png`): four straight fingers across the near face of the handle like a fan, the palm open and turned away, the thumb not round it.
EMULATED pictures only; nothing here is seen on a device.

**Cause.** `solveDigit` asked of every digit only that its FINGERTIP lie on the handle's surface (4 x gap squared) and that nothing be inside it; how the rest of the finger lay was left to a prior of 0.0035 per degree squared toward two curl angles, a hundred times weaker than a millimetre of tip gap.
A tip touches a cylinder from hundreds of finger shapes, and the cheapest for a hand whose knuckles are a few centimetres from the handle was a straight finger across the near face. The three checks (`xr_grip_check`, `xr_seat_check`, `xr_grips2_check`) measured the tip only, so they passed it.
Measured on the unchanged code (full `xr_grip_check`, 50 of 57): the middle phalanx of the index, middle and ring fingers was 4.6 to 11.0 mm OFF the handle (limit 4), in all 10 contact cases and in the seated hand; the three old failures (scope fingertip gap 3.6 mm, pinky tip 3.6 mm inside, solver against mesh) were the same fault at the hand sizes and turns where the tip had to take the least wrap.

**What changed (`world/js/xr_grips.js`).**
* `solveWrapDigit` (power grips only, the four fingers): the cost asks for the middle and the distal phalanx ON the surface (bone radius = 0.95 of the smaller joint radius, as drawn), the tip on it, total flexion of the three joints at least 135 degrees, the tip at least 180 degrees round the axis from the palm contact (a hinge: 150 is asserted), nothing inside it. The flexion plane may swing (abduction up to 60 degrees: ENGINEERING ASSUMPTION, a diagonal crossing of the handle, wider than a relaxed hand; it is what let the large hand pass, and it is why the seated close-up still shows the fingers as parallel bars crossing the handle on a diagonal) and the third joint is free of the 0.7 coupling (a weak pull toward it). The proximal phalanx is free.
* The place of the handle in the palm is searched (`palmTry`: 0.8 to 0.48 of the wrist-to-knuckle length; `axisTry`: 22, 14, 6 degrees of slant; a lift of 0 or 2 mm), two passes (coarse for all, full for the best three), the handle kept as near the palm's filling as the knuckles allow (the check allows 3 mm). The grip axis and anchor are still what the fit lays on the instrument, so a FREE hold keeps the drawn wrist on the tracked wrist exactly as before (0.00 mm); the cost is about 110 ms once, when the hand takes hold.
* The thumb is unchanged: tip on the surface, and in the solved poses it lies along the handle toward its far end (ENGINEERING ASSUMPTION: "along", not "closing over from the other side").
* The pointing index: for pinch and rim grips (knob, APL, bag, strip) the pinch point is slid back toward the wrist (0.8, 1.6 or 2.2 cm, hand-local; the first that does it; kept under the 30 mm fixed reach) until the index's second joint is bent at least 32 degrees with its tip on the surface, and the index prefers a relaxed curl (`RELAX`). The drawn hand is that much nearer the thing (inside the 30 mm fixed-thing reach).
* The Yankauer uses the same power grip (`palmTry`, `axisTry` on its table entry). The tube stays a pencil grip (thumb, index, middle on it, the others tucked): it is a pinch, not a wrap.

**The checks (`tools/xr_wrap_measure.py`, used by all three).** For each of the four fingers: the middle and the distal phalanx within -2 to +4 mm of the thing's real triangles; the sum of the three joint angles at least 120 degrees; the fingertip at least 150 degrees round the thing's axis from the palm contact (the nearest point of the drawn palm's filling); the thumb tip within 5 mm of the surface or of the index finger. Asserted for the scope free (3 hand sizes x orientations, mirror, fist-hold), the scope seated (at the blade lift and with the tube at depth) and the Yankauer (3 sizes). Existing assertions were not changed.

**Limits, said plainly.** The measures take a bone's midpoint, not its whole length. The solved hand is the pose of one instant (fingers do not move while holding). The skinning is spheres and tubes, so a fully curled finger shows its tube ends and joints as bumps. The abduction up to 60 degrees is an assumption. Nothing is seen on a device and no faculty has reviewed any clinical hold.

**Measured (emulated, 9 Dec 2026).** `xr_grips.test.mjs` 70 of 70; `xr_seat_check` 62 of 62; `xr_hands_check` 50 of 50; `xr_full_case_check` 94 of 94; `xr_manual_check` 55 of 55; node tests 429 of 429. `xr_grips2_check` 95 of 96: the Yankauer WRAP assertion fails for the LARGE hand only (index, middle, ring and little fingers' middle phalanges 4.4 to 6.0 mm off a handle of about 10.5 mm radius, middle fingertip 149 degrees: the finger is longer than the thin handle can take). `xr_grip_check` 56 of 57 in each of two full runs; the one failure moved between runs (long tracking loss with the tube seated; re-grab of the seated tube), both in the seated-tube section that this change does not touch (the right hand's pencil grip is unchanged): treated as timing-dependent, not understood.
The bag's index still points straight in `bag-side.png`: that hand is drawn as the emulator's tracked pinch pose (the fixed-thing reach is not met, or the sampled bag surface does not let the hand come nearer without the index going into it: a try with a softer rule put the index 2.1 mm into the bag and was taken out).
