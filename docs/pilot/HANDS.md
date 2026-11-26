# Arms on one syringe task (roadmap row S6), rewritten 26 Nov 2026

Branch `pilot/hands`. This replaces the 23 Nov text (hands only, written on `pilot/regional-neuraxial`). The diagnosis of the
old state (54 degree wrist bend, tube forearms, cropping on phones) is in the hands output folder, `DIAGNOSIS.md`; the open
sources read are in `SOURCES.md` there and in `assets/models/hands/SOURCES.md`.

Code: `world/js/handshow.js` (the arms), `world/js/kit_drugs.js` (syringe, vial, label, port, plunger; the dose),
`world/js/hands.js` (picking: unchanged by this branch after the merge, see "Picking" below), one line in
`world/js/institute.js` (`world.fovBias`). Assets: `assets/models/hands/arms_gloved.glb` + `arms.json`,
`assets/models/airway/syringe_20ml.glb`, `vial_20r.glb`, `iv_port.glb` (rebuilt). Build: `tools/props/hands/build_task.sh`.

## What a learner sees

One task in a running case, from their own eyes: draw up a syringe from a vial at the worktop, label it, pick it up, connect it
at the IV port on the patient's right arm, push the plunger. Two arms are drawn from under the scrub sleeve to the gloved
fingertips. They are a picture over what `kit_drugs.js` does: they give nothing and record nothing. Every milligram still goes
through the case's own `C.push`.

| Stage (`show.state().stage`) | When | Right arm | Left arm |
|---|---|---|---|
| `draw` | "Draw up" in the Drugs tab, at the worktop | holds the syringe by the flange, thumb tip under the rim of the thumb press; the plunger comes back at 4 mL/s (engineering assumption) and the vial empties with it | holds the 20R vial stopper-down, docked on the syringe |
| `label` | straight after | keeps the syringe, thumb moved behind the press | brings the label strip, presses it on with the thumb; the strip curves onto the barrel |
| `hold` | the syringe is picked up | holds it alone | not drawn |
| `port` | the syringe is on the IV port, port in reach and in the picture | holds the syringe on the valve | lifts the needle-free valve on its line (the line is redrawn to it) |
| `push` | the plunger is pressed and held | thumb follows the thumb press key by key | keeps the valve |
| `none` | otherwise | not drawn | not drawn |

Syringes of 3, 5, 10 and 20 mL each have their own model, scale and poses. 1, 30 and 60 mL have no model: a stand-in is
drawn and no arms are shown for them.

## How the arm is solved (what replaced the old fixes)

- **The model** is one skinned mesh an arm (MakeHuman CC0 base: upper arm cut 20.5 cm above the elbow, elbow, forearm, wrist,
  hand), at its own size in meters, never stretched. Upper arm 0.242 m, forearm 0.239 m (from the bones).
- **Fingers are not solved in the browser.** `arms.json` holds 17 poses, 381 keys, each solved offline in Blender
  (`tools/props/hands/arm_poses.py`) against the real shapes of the thing held (barrel, flange outline, thumb press, 20R vial
  with adapter, valve, label) so that every named contact is 0.3 mm from the surface and no glove vertex is nearer than
  0.05 mm. Syringe poses have a key every 1.25 mm of plunger travel; the game blends between neighbouring keys.
- **Two-bone arm.** The shoulder is a point under the head that stays with the body (it does not tilt when you look down;
  engineering assumption for a mid-sized adult: 0.185 m to the side, 0.215 m down, 0.07 m back). Each frame the elbow is placed
  so the wrist bone is exactly where the held thing needs it; the forearm takes the turn about its own length (pronation /
  supination over its two bones) and the wrist takes only what is left. The elbow's swing is chosen for the least wrist effort.
- **Where things can turn, they turn for the arm.** A Luer connection, a round vial, the syringe's roll, and the line of the
  syringe in the air are chosen by a small planner so both arms are comfortable and the hands keep 12 mm apart.
- **Hard limits** (degrees): wrist flexion 60, extension 52, radial deviation 18, ulnar 27; pronation 75, supination 80;
  elbow flexion 140. Sources: Lendner et al. 2019 (DOI 10.1177/1558944717730604) and the CDC joint range of motion reference
  values; comfort targets from Ryu et al. 1991 (abstract only). When no plan meets the hard limits the arms are not drawn.

## Framing on every screen

The window the hands must stay in is measured, not fixed: the open picture (what the case panel leaves), less the device's
safe-area insets, less 8 px, less any control lying on it (menu mark, sticks, action pad, goal, the held chip). The task is
placed in that window at 0.40 to 0.50 m and moved back if it does not fit. Only when an arm cannot reach far enough (an upright
phone) is the field of view widened, by up to 18 degrees, for as long as the hands are shown, and given back 4 s after they
leave. 26 Nov: the draw plan now boxes the right hand at both ends of the plunger stroke (it rides back with the plunger), and
it centres the task before asking for a wider view; the limit went from 16 to 18 degrees so the whole stroke fits on a
390 x 844 phone. If the task is still too big at the widest view allowed, the planner tries the other lines for the
syringe (for drawing up only those tipped up 40 degrees or more, under a vial held stopper-down) and keeps the one that fits
best (found with a learner whose eyes are at 1.59 m).

## Picking (merge of 26 Nov)

`pilot/integration` (journey-fixes) changed `hands.js` `find()`: within 6 cm along the line of sight of the nearest surface,
a control you hold (the plunger) wins over a control you turn, and both over the thing they are part of. This branch's older
tie-break (a thing to hold measured from its own pad radius) was dropped; the one rule left passes both `kit_check.py` and
`hands_check.py` (table below).

## Truth: what the syringe shows against what the engine got

`kit_drugs.js` puts the stopper at the model's printed line for (drawn volume - given volume), using the model's own travel
per mL (1 mL / pi r^2 for its inside diameter). "Given" is what has been handed to the case through `C.push` plus what is
waiting for the next hand-over (at most 0.25 s of pushing). `tools/syringe_truth_check.py` reads both sides at every step.

Run 26 Nov 2026 on `2bbe4cb` (`checks_final/syringe_truth_check.log` in the hands output folder). Desktop 1440 x 900, except
the last row: phone 390 x 844, Chrome EMULATION with touch, not a device.

| Moment | Syringe shows (stopper at the model's own scale) | Case record (`C.given`) | Engine received (runner drug log) | Difference |
|---|---|---|---|---|
| Draw-up, plunger coming back (32 samples) | 0.07 -> 19.48 mL, rising, never past 20 | 0 mg | 0 mg | none given, as it should be |
| Drawn and labeled, propofol 200 mg | 20.0 mL; label "Propofol 10 mg/mL . 20 mL" | 200 mg drawn, 0 given | 0 mg | 0 |
| Partial push, 18 samples while pressed | 19.92 -> 18.59 mL | (follows) | 0 -> 12.99 mg | worst 0.00 mg after counting what is pending (at most 0.118 mL, allowed 0.15 mL = 0.25 s of pushing) |
| Partial push, let go (12 parts) | 18.4916 mL = 20 - 15.0845/10 | 15.0845 mg | 15.0845 mg | 0 |
| Full push (held 37.0 s; 36.98 s expected at 0.5 mL/s) | 0 mL | 200 mg | 200 mg | worst 0.00 mg over 74 samples |
| Second syringe, fentanyl 100 mcg in the 3 mL model, drawn | 2.0 mL; label "50 mcg/mL . 2 mL" | 0 | 0 | 0 |
| Second syringe pushed whole | 0 mL | 0.1 mg (100 mcg) | 0.1 mg; propofol still 200 mg | 1e-12 mg |
| Phone (emulated), 3 s TOUCH press-and-hold, no hover first | 18.5001 mL | 14.999 mg | 14.999 mg | 0; syringe stayed on the port |

## Checks

Run 26 Nov 2026 on `pilot/hands` after merging `pilot/integration` at `ad8f094` (logs: `checks_final/` in the hands output
folder; dev server `python3 tools/dev_server.py 8291`; Chrome on an M4 Pro Mac; phone and tablet sizes are EMULATED).

| Check | Result |
|---|---|
| `tools/hands_check.py` (desktop full, tablet both ways, phone both ways, reduced motion by OS and by preference) | 353 of 353 |
| `tools/syringe_truth_check.py` (now with the phone touch push) | 15 of 15 |
| `tools/kit_check.py` (integration's, captured pointer) | 15 of 15 |
| `tools/kit_form_check.py` (pilot/hands' former kit_check: Drugs form, free pointer) | 14 of 14 |
| `tools/small_screen_check.py` | 34 of 34 |
| `tools/periop_check.py` | 53 of 53 |
| `node tools/arms_assets_check.mjs` | 20 of 20 |
| `cd crisis-sim && npx vitest run` | 1,502 of 1,502 (59 files) |
| `node tools/cases_check.mjs` | 62 of 62 |
| `node tools/credits_check.mjs` | 163 of 163 |

Earlier in the day two `hands_check` labeling lines failed once each (tablet portrait, phone landscape) and passed on two
reruns: a slow frame (a plan is made in one frame, up to 180 ms) carried the 0.35 s press phase past the check's 260 ms wait.
The check now holds the arms still (`show.freeze`) at the moment it reads them. The phone push in the RC run of 24 Nov
(hover null, 0 mg) was the check aiming with `page.mouse.move` in a touch context, where no pointermove is sent; a touch
press sets the pointer itself (`hands.js` `onGrab`). Phone and tablet pushes in the checks are now touch press-and-holds.

## Evidence

Made 26 Nov 2026 on `2bbe4cb` by `tools/hands_evidence.py` from the running game (folder `evidence/` in the hands output
folder, `manifest.json` lists every file with its measured pixel size and the joint angles, contacts and boxes at each still).

- `stills/<device>-<n>-<stage>-3840x2160.png`: 40 stills, every one read back as 3840 x 2160. Stages: 1 vial docked (plunger
  home), 2 drawing up (about 10 mL), 3 drawn full (about 19 mL: the plunger's travel against 1 and 2), 4 label coming,
  5 label pressed, 6 in hand, 7 at the port (connected), 8 pushing. Desktop is the picture itself (1920 x 1080 at pixel
  ratio 2). Tablet 820 x 1180 and 1180 x 820, phone 390 x 844 and 844 x 390 are EMULATED screens placed on a 3840 x 2160
  sheet with a caption saying so and giving the angles and contact distances.
- `closeups/desktop-<n>-<stage>-<what>.png`: 70 pictures of the same instants from a diagnostic camera (not the learner's
  view): fingers on the flange (two sides), thumb on the press (two sides), each wrist, each elbow, and from behind the
  shoulders.
- `video/desktop-syringe-task.mp4` (1920 x 1080, 35.2 s) and `video/phone-portrait-syringe-task.mp4` (780 x 1688, 35.2 s,
  EMULATED phone): the whole task through the real UI; at the end engine = record = 28.76 mg (desktop) and 30.25 mg (phone).
- `before-after/<device>-<stage>.png`: 25 sheets, 3840 x 2160, the 24 Nov baseline (DIAGNOSIS.md) beside today.

The four defects named by the owner, as measured now:

| Defect (24 Nov) | Now |
|---|---|
| Tube-like forearms (a 12.5 cm stub stretched to 0.58-0.95 m) | Forearm 0.239 m and upper arm 0.242 m, never stretched; each arm runs out of the picture under a scrub sleeve (checked at every stage and size) |
| No elbow | Two-bone arm with an elbow; elbow flexion 75 to 97 degrees at the port across all sizes; seen in the `elbowL/R` and `behind` close-ups |
| 54 degree wrist bend at the port | At the port and while pushing the wrists measure at most 23 degrees extension and 12 degrees deviation at every size (manifest) |
| Hands cropped at the screen edge on phone and tablet | Both hands and the instrument are inside the measured window at every stage at all five sizes (`hands_check`), and on the draw at phone and tablet size in `small_screen_check` |

## Defects still visible

Read from the stills and close-ups above (my own reading; visual acceptance is the owner's):

1. At the port, on every size, the left hand holding the valve sits in the brightest part of the room's light and reads
   washed out, nearly white-blue; on the desktop and phone it is at the top-left edge of the picture and covers the valve,
   so the connection itself is not visible.
2. The syringe barrel is very transparent at the port; its scale is hard to read against the patient's arm.
3. Text over the hands: the "The clock is running." toast (first still, all sizes) and "Carry it to the IV port..." (in hand)
   lie over the syringe and hands; at the port the hover tip ("Propofol 200 mg: plunger, Press and hold") and its red ring sit
   on the thumb; on the upright phone the tip runs off the right edge; on the landscape phone it covers part of the
   hands and the "Operating room" chip.
4. Near the hard limits on small screens: phone portrait, vial docked, right wrist extension 52 degrees (the limit is 52);
   tablet portrait, drawn full, left ulnar deviation 26.9 (limit 27) with pronation 70. They pass the check but are at the
   edge of what the solver allows.
5. The bare forearm is one flat skin colour with no detail, and the glove's cuff ends in a hard line on it.
6. Drawing up: the vial docks straight onto the syringe's tip; there is no needle or vial adapter, and the vial does not
   come from or go back to anywhere.
7. Close-ups: the right elbow camera at the port lands inside the bed and drape (the picture shows the drape, not the
   elbow); from behind, each arm ends in an open sleeve with no body (first person draws no body).
8. With a shorter learner (eyes 1.59 m) on an upright phone the draw is only fitted by choosing another line for the syringe
   (26 Nov change); the plan then fills the window to within 1 percent.

## Review-only arms from the owner's MetaHuman (`?arms=review`)

`tools/props/hands/build_arms_review.py` cuts the arms from one of the owner's exported MetaHuman characters, renames its bones
to the shippable names, adds the same glove and sleeve and solves the same 17 poses (`sh tools/props/hands/build_task.sh review
BODY.glb`). Output: `assets/_lookdev/owner_arms_review/arms_review.glb` + `.json`, git-ignored. Open the game with
`?arms=review` (or `world.prefs.armsModel = 'review'`) to see them; if the files are absent the shippable arms are loaded and
the console says so. Not committed, not precached, not in the credits: the licence of the owner's export for browser delivery
is pending.

Built 24 Nov (after the weights fix) and checked 26 Nov: it loads with `?arms=review` (`state().model` is `review`), all
17 poses solve (least clearance 0.035 to 0.30 mm). Pictures (private, not in the repo): `evidence_review_arms/` in the hands
output folder, 8 stills and close-ups at 3840 x 2160 and a desktop video. Defects seen there: a flat dark-teal sheet runs
from the right wrist along the forearm (the sleeve or a skin part is wrongly weighted or not cut), and dark patches show
through the left glove's fingers. Not fixed: the review variant was taken only as far as building and showing it.

## Not built

- Arms on anything else (mask, bag, laryngoscope, knobs, monitors, cuff, probe).
- Hand tracking of any kind: the arms follow the task, not the learner's hands.
- A needle, the vial being picked up or put down, the label being peeled, a flush.
- A Settings row for `world.prefs.hands` (the arms can be hidden from the console only: `__ov.world.setPref('hands', false)`).
- A real phone or tablet run: every phone and tablet result here is Chrome emulation on a Mac.
- A clinician's judgement of the grip. The checks measure distances, angles and boxes; whether this is how a nurse
  anesthetist holds and pushes a syringe is the owner's (and faculty's) call.
