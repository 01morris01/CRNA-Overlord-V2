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
| `arms.json` | Solved here | Project's own | 17 poses, 381 keys: for each key every hand bone's local rotation, the held thing's frame in the wrist bone's frame, and the contact distances the solve reached |

How a pose is made. `arm_rig.py` copies the rig into numpy and skins the glove exactly as three.js does (linear blend, four
weights). `arm_poses.py` describes the thing held as shapes at its real size (`tools/props/airway/specs.py`: barrel, finger
flange with its real outline, plunger ribs, thumb press; ISO 8362-1 20R vial with its adapter; the needle-free valve as
`build_iv.py` makes it; the label) and solves the joints and the thing's place in the hand so that each named contact is
0.3 mm from the surface and no vertex of the hand is nearer than 0.05 mm to any shape. `write_json.py` refuses to write a pose
whose key missed. Syringe poses have a key every 1.25 mm of plunger travel, so straight blending between keys stays in
contact; the game does not solve fingers.

Poses: `push_<size>` and `draw_<size>` for 3, 5, 10 and 20 mL (right hand), `label_press_<size>`, `label_carry`, `vial`,
`valve` (left hand), `rest_L`, `rest_R`.

Not used for the shippable build: the owner's MetaHuman characters (review folders, licence pending). A REVIEW-ONLY variant of
the arms cut from one of them (`tools/props/hands/build_arms_review.py`, same bones and poses) is written to the git-ignored
`assets/_lookdev/owner_arms_review/` and loaded only with `?arms=review`; it is not committed, not precached and not in the
credits. See docs/pilot/HANDS.md.

Rebuild (26 Nov 2026): a few finger and palm vertices carried weights of the arm bones, so a fingertip drifted up to 0.5 mm
when the elbow moved; `build_arms.py` `limit_weights()` now removes arm-bone weights from finger and palm vertices, and every
pose was solved again (`build_task.sh`, five Blender runs side by side; `merge_poses.py` joins them).
