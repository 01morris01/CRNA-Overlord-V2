# Pilot content set

Everything under `data/pilot-original/` was written new for the pilot: 16 fictional adult patients with charts and draft
answer keys, three practice checklists, three scenarios, 40 practice-exam items. All of it is **AI-drafted and awaiting
faculty review**; the screens and files say so. Shapes: [CHART-SHAPE.md](CHART-SHAPE.md). Faculty packet: [../faculty/INDEX.md](../faculty/INDEX.md).

## The switch

`data/world/pilot.json` holds `"contentSet": "legacy" | "pilot-original"`, read by `core/contentSet.js`, which every
loader asks for its paths (`world/js/cases.js`, `world/js/periop.js`, `ui/mockOrDay.js` and through it
`ui/studentWorkflow.js`, `ui/modelCarePlan.js`, `ui/liveSimView.js`). The checkout stays on `legacy` so the existing
checks run unchanged. The pilot build is an export:

```sh
node tools/pilot_export.mjs SITE_DIR                 # tracked, allow-listed files only; writes contentSet pilot-original
node tools/pilot_export_check.mjs SITE_DIR 8233      # on disk and over HTTP: no excluded path is served
OVERLORD_ROOT=SITE_DIR OVERLORD_PORT=8231 OVERLORD_DATA=EMPTY_DIR node server/overlord-server.mjs
```

What goes in is set by `data/world/pilot-export.json` (default-deny). What can never go in is set by the path patterns in
`tools/pilot_paths.mjs`; when the private list is on the machine it is read too and must be covered by the patterns.

## Checks

| What | Command |
|---|---|
| Everything without a browser | `sh tools/pilot_content_checks.sh [SITE_DIR] [PORT]` |
| Student path in a browser, with the network proof | `uv run --with playwright==1.65.2 --with numpy --with scipy python3 tools/pilot_content_path_check.py OUT tools/test-account.example.json 8231` |
| Engine rules on the checklists | `cd crisis-sim && npx vitest run test/pilot-checklists.test.js test/content-set.test.js` |

## Changing content

- A chart or key: edit the file, then `node tools/pilot_content_build.mjs` (schedule) and `node tools/pilot_patients_check.mjs`.
- A checklist criterion: edit the table in `tools/pilot_checklists_build.mjs` and run it; it rewrites the checklist, its
  per-item source file (and the digest that ties them), the room map and the scenarios.
- Then `node tools/faculty_packet.mjs`: the changed item gets a new version and any approval of the old one is listed as STALE.
