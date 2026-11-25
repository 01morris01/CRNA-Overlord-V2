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

## What a student can and cannot fetch in the pilot build

- **Answer keys** are not files in the export. The server releases one patient's key to one signed-in student after that
  student's plan or bedside decision for the patient is on its record (`core/pilotKey.js`, `server/pilot.mjs`).
- **Practice-exam answers** are not in the export either: the served item files hold stems and options only. A finished
  sitting is handed to the server, which scores it with the exam's own rules and returns the score and the review
  (`world/js/exam_remote.js`, `server/exam.mjs`). The server keeps its own record of every sitting.
- Both full sets live beside the export in `<export>.protected/`, which the server reads and never serves.
- Known limits: a student who has handed in a plan can pass the key on; a blank exam hand-in shows those 24 answers at the
  cost of a recorded failed sitting and the wait; eligibility for the exam is judged from the save, which the server does
  not check.
