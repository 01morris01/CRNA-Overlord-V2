# Sources of the monitoring leads (added 2026-12-01)

| File | Made from | Licence | Authored or adapted |
|---|---|---|---|
| `ecg_leads.glb` | Authored in Blender by `tools/props/airway/build_ecg.py` (rebuilt by `tools/props/airway/build_all.sh`): five foam electrodes with snap clips lettered RA, LA, RL, LL, V in the AHA colours (white, black, green, red, brown), the yoke the lead wires join at, and a parking bar for the table's side. The lead wires and the trunk cable are drawn by `world/js/or_ecg.js`, not in the file | Project's own | **Authored.** Every dimension is assumed (typical of disposable foam monitoring electrodes and snap leads, not measured from one maker's product); the parking bar is a fixture made up for this room. No sourced model was looked for. Not reviewed by faculty: the colour convention and the electrode sites (`world/js/body.js`) wait for review, see `docs/pilot/faculty/ecg-lead-placement.md` |

Frame: each `lead_XX` has its origin at the middle of the pad's skin side, +Y out of the skin, the wire leaving along +Z (`wire_XX`). `holder`: origin at the middle of the bar's top; anchors `park_XX`, `yoke_in_XX`, `yoke_trunk`.
