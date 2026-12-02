# Sources of the room props (added 2026-12-02)

| File | Made from | Licence | Authored or adapted |
|---|---|---|---|
| `head_support.glb` (+ `head_support.json`) | Authored in Blender by `tools/props/room/build_head_support.py`, compressed by `tools/props/room/finish.sh`: a rounded block of foam with a dish for the back of the head, the rim lower toward the neck, with a small repeating relief picture made in the same script | Project's own | **Authored.** EVERY DIMENSION IS ASSUMED (220 x 250 mm, 50 mm high at the rim, 22 mm at the neck side, dish 170 x 190 mm): chosen to sit under the generated figures' heads, not measured from any maker's product. No sourced model was looked for. Nothing is claimed about head height, neck angle or positioning; in the game (`world/js/or_head.js`) the figure's head is not moved and the dish is pressed down to the head that lies in it. Not reviewed by faculty: see `docs/pilot/faculty/ecg-lead-placement.md`, item 6 |

Frame: origin on the table under the middle of the dish, +Y up, -Z toward the top of the head. Node `head_support`, one mesh `head_support_foam`, material `foam_headrest`.
