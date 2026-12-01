# Sources of the gloved first-person hands (added 2026-11-13)

Built by `tools/props/airway/build_hands.py` (poses: `hands_poses.py`, solver: `hands_pose.py`; review: `review_hands.py`).

| File | Made from | Licence | Notes |
|---|---|---|---|
| `hands_gloved.glb`, `hands.json` | The MakeHuman base mesh and its default skeleton (the MakeHuman community, http://www.makehumancommunity.org), generated with the MPFB 2 add-on already used for the patients (`tools/people/pp_common.py`) for a mid-proportioned adult | MakeHuman assets CC0 | **Adapted:** hands and forearms cut from the body at 12.5 cm above the wrist, subdivided once and reduced to about 10,300 triangles per hand, rest-pose bones kept from lowerarm02 to the fingertips (21 per hand), weights from MakeHuman. **Authored here:** the nitrile glove (offset surface, rolled cuff bead 6 cm above the wrist, wrinkle and micro-texture normal maps), the forearm cap, 12 poses (36 animation clips), and the grip anchors |

Candidates the owner suggested, checked on 13 November 2026:
- "Free Pack - VR Hands (Rigged)" by PolyOne Studio, Sketchfab b3b8309e59c748e3956531c8f57dd233, licence CC BY 4.0 (read through
  the public API): not in Objaverse 1.0 or TexVerse, so it needs a Sketchfab sign-in to download. Not used.
- "Hands Rigged" by SparrowHawk on BlendSwap (CC0): BlendSwap downloads need an account. Not tried, not used.
- "Rigged Lowpoly Hand" by JanoschR (CC BY): too coarse for close view; not used even as reference.

The poses were solved against stand-ins of the real items (syringe 16.6 mm barrel, the mask as built, the 162 mm bag, the 28 mm
laryngoscope handle, a 32 mm knob, an SpO2 probe, a folded cuff) so fingers rest on surfaces; see `review` sheets.

## The arms (added 24 Nov 2026): `arms_gloved.glb`, `arms.json`

Built by `tools/props/hands/build_arms.py` (rig copy for the solve: `arm_rig.py`; poses: `arm_poses.py`; pictures while
authoring: `arm_review.py`; runtime JSON: `write_json.py`). The earlier `hands_gloved.glb` is kept in the repo but is no longer
loaded by the game.

| File | Made from | Licence | Notes |
|---|---|---|---|
| `arms_gloved.glb` | The same MakeHuman base mesh, default skeleton and skin weights (CC0) as above | MakeHuman assets CC0 | **Adapted:** each arm cut 20.5 cm above the elbow, subdivided once and reduced to about 12,000 triangles, weights limited to four a vertex; bones upperarm01, upperarm02, lowerarm01, lowerarm02, wrist, metacarpal1-4, finger1-1 .. finger5-3. **Authored here:** nitrile glove to 6.2 cm above the wrist with a rolled cuff, scrub sleeve from 10.5 cm above the elbow, skin and glove maps |
| `arms.json` | Solved here | Project's own | 21 poses, 405 keys (the 17 syringe-task poses and 381 keys of 26 Nov, unchanged, and the four airway poses of 1 Dec): for each key every hand bone's local rotation, the held thing's frame in the wrist bone's frame, and the contact distances the solve reached |

How a pose is made. `arm_rig.py` copies the rig into numpy and skins the glove exactly as three.js does (linear blend, four
weights). `arm_poses.py` describes the thing held as shapes at its real size (`tools/props/airway/specs.py`: barrel, finger
flange with its real outline, plunger ribs, thumb press; ISO 8362-1 20R vial with its adapter; the needle-free valve as
`build_iv.py` makes it; the label) and solves the joints and the thing's place in the hand so that each named contact is
0.3 mm from the surface and no vertex of the hand is nearer than 0.05 mm to any shape. `write_json.py` refuses to write a pose
whose key missed. Syringe poses have a key every 1.25 mm of plunger travel, so straight blending between keys stays in
contact; the game does not solve fingers.

Poses: `push_<size>` and `draw_<size>` for 3, 5, 10 and 20 mL (right hand), `label_press_<size>`, `label_carry`, `vial`,
`valve` (left hand), `rest_L`, `rest_R`; and the airway poses `mask_ce`, `laryngoscope_grip` (left hand), `bag_squeeze`,
`ett_pencil` (right hand), below.

Not used for the shippable build: the owner's MetaHuman characters (review folders, licence pending). A REVIEW-ONLY variant of
the arms cut from one of them (`tools/props/hands/build_arms_review.py`, same bones and poses) is written to the git-ignored
`assets/_lookdev/owner_arms_review/` and loaded only with `?arms=review`; it is not committed, not precached and not in the
credits. See docs/pilot/HANDS.md.

Rebuild (26 Nov 2026): a few finger and palm vertices carried weights of the arm bones, so a fingertip drifted up to 0.5 mm
when the elbow moved; `build_arms.py` `limit_weights()` now removes arm-bone weights from finger and palm vertices, and every
pose was solved again (`build_task.sh`, five Blender runs side by side; `merge_poses.py` joins them).

### Airway poses (added 1 Dec 2026): `mask_ce`, `laryngoscope_grip`, `bag_squeeze`, `ett_pencil`

Solved by `tools/props/hands/arm_airway.py` (called from `arm_poses.solve_all`; the items' triangles are read first by
`airway_meshes.py`) with the same solver, the same GAP (0.3 mm) and CLEAR (0.05 mm), and the same refusal in
`write_json.py`; `build_task.sh` runs them as a sixth Blender job. Review pictures of 1 Dec (two views in the item's frame
and four round the hand, per key shown): `~/Developer/crna-builds/overlord-pilot/review/arm-poses-20261201/` (outside the
repo). The pictures draw each item from the same triangles and shapes the solve used. These poses are not reviewed by the
owner yet. What is SOLVED and what is a STAND-IN:

| Pose | Hand | Solved against | Stand-in (not a real model) | Grip frame (the item anchor) | Keys |
|---|---|---|---|---|---|
| `mask_ce` | left | `face_mask_adult.glb` as drawn (its triangles; `airway_meshes.py` reads them through Blender because the file is Draco-compressed) | **The jaw is an engineering stand-in**: a capsule (`JAW` in `arm_airway.py`, radius 10 mm) along the left body of the mandible, placed by hand from the cushion's chin end. It is not measured anatomy and no patient head or face is in the solve: the E fingers rest on the capsule, and nothing keeps them out of a cheek. An ellipsoid under the dome keeps the hand out of the mask's face side | the mask's root (= its `seat` empty) | 1 |
| `laryngoscope_grip` | left | `laryngoscope_mac.glb` as drawn (handle; blade open, with its lamp) | none | the `grip` empty | 1 |
| `bag_squeeze` | right | `reservoir_bag_3l.glb` as drawn at `fill` = 1 plus `squeeze` = the key's weight (the file's own morph targets), so each key is solved on the surface three.js shows for it | none | the `squeeze_center` empty | 21, param = squeeze weight 0, 0.05 .. 1 |
| `ett_pencil` | right | **no tube model yet**: a straight cylinder 10.9 mm across (ASSUMED outside diameter of a 7.5 mm ID cuffed tube; specs.py has no tube) from 30 to 330 mm, a 15 mm connector (cone, flange, stem) from 0 to 30 mm and the stylet's proximal loop (a 20 mm wire ring) behind it | the whole tube | the tube frame: origin on the axis at the connector's machine end, +Z along the tube toward the patient end, the stylet loop in the YZ plane; held at 110 mm (two thirds of the way from the tip) | 1 |

Notes. The C of `mask_ce` is two contacts on the dome's nasal and chin parts round the connector (`c_nasal`, `c_chin`: the
same triangles, selected within 54 mm of the connector's axis; the pads land on the patient's-left half of the dome, not right beside the collar); the E is three contacts on the jaw capsule. The squeeze morph
puts a thumb dent on the bag's +X side opposite the four finger dents on -X; a hand whose fingers are in the finger dents
cannot reach that thumb dent (162 mm across), so the thumb rests on the bag's +X half near the top and the morph's thumb dent
shows where no thumb is. A squeeze morph with the thumb dent nearer the palm would fix that (not changed here). The mesh
files' triangle winding is not consistent (the cushion and bag face inward; the hook ring's prongs, the blade and the lamp
are mixed): `arm_airway.outward()` makes each connected piece consistent before distances are signed.
