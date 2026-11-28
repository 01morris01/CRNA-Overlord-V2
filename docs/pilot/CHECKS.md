# Checks run on 22 Nov 2026 (local time), commit 39ea409, worktree `~/Developer/omni-wt/overlord-next-pilot-journey`

Servers: `python3 tools/dev_server.py 8191` (static, no sync) for the existing checks; `OVERLORD_PORT=8192 OVERLORD_DATA=…/journey/data node server/overlord-server.mjs` (static + accounts + sync) for the new ones.
Browser: Chrome 158 through Playwright 1.65.2 (`uv run --with playwright==1.65.2 …`), headless with the GPU, on the M4 Pro.
Other jobs were using the GPU during every run, so every timing here is indicative only.
Logs: `checks-out/<name>.log`; pictures and videos: `checks-out/<name>/`.

Setup needed before any Playwright check would start: `~/Library/Caches/ms-playwright` did not exist. Installed with
`uv run --with playwright==1.65.2 python3 -m playwright install ffmpeg chromium-headless-shell` (209 MB). Without it every
check exits in 1–4 s with "Executable doesn't exist".

## Existing checks

| Check | Command (from the worktree) | Result | Exit code | Time | Failures and their cause |
|---|---|---|---|---|---|
| Engine suite | `cd crisis-sim && npx vitest run` | 1290 pass, 2 fail | n/a | not re-run (run earlier today) | both in `test/pwa-contract.test.js`: stale service-worker version strings |
| Case layer | `node tools/cases_check.mjs` | 61 of 61 | 0 | 1 s | none |
| Server and world API | `node --test server/world.test.mjs` | 22 of 22 | 0 | 2 s | none |
| Save shape | `node --test tools/save_look.test.mjs` | 16 of 16 | 0 | 0.2 s | none |
| Offline load | `… tools/offline_check.py 8191` | 3 of 3 | 0 | 2 s | none |
| OR case | `… tools/periop_check.py OUT ACC 8191` | 52 of 52 | 0 | 331 s | none |
| Endoscopy case | `… tools/endo_check.py OUT ACC 8191` | 18 of 18 | 0 | 239 s | none |
| Hand-held kit | `… tools/kit_check.py OUT ACC 8191` | **5 of 13** | **0** | 29 s | Two causes. (1) Stale: the check clicks things at their screen position; since the twin-stick change (26ac024) the first click on the picture captures the pointer and picking happens at the centre dot. (2) Real defect: with the one preference that restores the old mode (`scripts/stale_reruns/kit_check_draglook.py`, `mouseLook: false`) it is 9 of 13; the 4 left are all the plunger: pressing on it takes the syringe off the port and 0 mg is given (D5). Reproduced in the default mode as well (`evidence/side/side_checks3-bay1.json`). The script never returns a non-zero exit code |
| Clinical rooms | `… tools/clinical_check.py OUT ACC 8191` | **16 of 18** | **0** | 35 s | Both stale: "every piece is inside the operating room, the regional room or pre-op holding" (the level now has endo 9, labor 6, procedure 7 pieces) and "four stretchers" (now 6 stretchers, 5 curtain sets). The script never returns a non-zero exit code |
| Plexus + regional journey | `… tools/journey_check.py OUT ACC 8191` | 100 of 100 (and 100 of 100 on a second, timestamped run) | 0 | 359 s | none |
| CT exhibit | `… tools/scan_check.py OUT ACC 8191` | 36 of 36 (and 36 of 36 on a second, timestamped run) | 0 | 94 s | none |
| Plexus navigation | `… tools/plexus_nav_check.py OUT ACC 8191` | 75 of 75 | 0 | 66 s | none |
| Sectioned figure labels | `… tools/figure_labels_check.py OUT ACC 8191` | 27 of 28 | 1 | 189 s | one timing threshold: a visibility tick took 7.5 ms at the median against a 5 ms limit (p95 86 ms). GPU was shared; not decided today |
| Phone and tablet sizes (emulated) | `… tools/small_screen_check.py OUT ACC 8191` | 26 of 26 | 0 | 93 s | none (emulation, not a device) |
| Twin-stick controls | `… tools/twin_stick_check.py OUT ACC 8191` | 46 of 46 | 0 | 63 s | none |
| New rooms on foot | `… --with numpy --with scipy --with pillow … tools/rooms_check.py OUT ACC 8191` | **20 ok, 19 FAIL, then a crash** | 1 | 772 s | Stale: `tools/walk_common.py:103,121` and `rooms_check.py:76` steer with ArrowLeft/ArrowRight, which now step sideways. The walker never reaches the rooms, and the run ends in `TimeoutError` waiting for a panel. Re-run with a walker that uses Q and W A S D (`scripts/stale_reruns/`, the check itself unchanged): 44 ok, 9 FAIL: 3 are the "arrows turn you" expectation, 3 are the probe clicked at a screen position (same cause as kit_check), 3 are stalls of the substitute walker on its first leg; it then stops on a click that cannot land while the pointer is captured |
| Movement in the OR | `… tools/movement_check.py OUT ACC 8191` | 55 of 55 | 0 | 149 s | none (it sets `mouseLook: false` and carries its own walker) |
| Frame rate, visible window | `… tools/perf_check.py OUT.json ACC 8191` | ran; no pass/fail | 0 | 268 s | numbers below |

ACC = `tools/test-account.example.json`. `…` = `uv run --with playwright==1.65.2 python3`.

### perf_check.py (visible Chrome 158, 1440×900, device pixel ratio 2, M4 Pro 24 GB; GPU shared with other jobs)

| Quality | Time to usable | Shipped | Court: median / p95 frame | OR at the anesthesia position: median / p95 / worst | Case running, head of bed: median / p95 |
|---|---|---|---|---|---|
| High | 2.8 s | 39.5 MB | 15.9 / 18.6 ms (1,214 draw calls, 2.27 M triangles) | 16.8 / 26.1 / 51 ms (27 of 299 frames over 25 ms) | 16.6 / 25.4 ms |
| Balanced | 2.5 s | 39.5 MB | 8.3 / 16.8 ms | 8.3 / 16.9 / 18.4 ms | 10.0 / 25.0 ms |
| Lower cost | 14.6 s (this run only; not explained) | 37.8 MB | 8.4 / 17.0 ms | 8.3 / 10.2 / 20.2 ms | 16.7 / 26.5 ms |

## New checks written for this review

| Check | Command | Result | Evidence |
|---|---|---|---|
| Student path, two devices, conflict | `uv run --with playwright==1.65.2 --with numpy --with scipy python3 tools/pilot_journey_check.py OUT tools/test-account.example.json 8192 DATA` (committed on `pilot/journey-check` as 6fa5311) | 27 of 28 steps on each of four full runs; the failing step each time is the conflict finding (D1). About 9 minutes a run | `evidence/journey/` (23 pictures, `journey-device-A.webm`, `debrief.txt`, `pilot-journey-results.json`); `evidence/journey-verify/` is the run of the committed version |
| 56 patients at the bay and in the rooms | `scripts/patients_sweep.py` | 56 figures loaded as the patient's own body; 42 of 42 offered cases started and showed monitor numbers; 0 console errors | `patients.csv`, `evidence/patients/` |
| Every station on foot, narration with sound on | `scripts/rooms_sweep.py` | 16 of 16 stations reached and opened; 15 of 15 clips reached `playing`; 0 console errors | `rooms.md`, `evidence/rooms/` |
| Side paths | `scripts/side_checks.py`, `side_checks2.py`, `side_checks3.py`, `side_checks4.py` | findings in REPORT.md | `evidence/side/` |
| Narration files | ffprobe + whisper.cpp (base.en, run locally) on the 15 clips | 15 of 15 present, non-empty, transcript matches the line | `evidence/narration_transcripts.tsv`, `narration_static.json` |
| 3080 serves the same files | GET of 40 files from `http://192.168.1.78:8800`, md5 against the worktree | the 3 binary files and `level.json` byte-identical; the other 36 identical once carriage returns are removed (the 3080's checkout has CRLF line endings). `/api/sync/health` there reports commit 39ea409. Nothing was written to it | this file |

D numbers refer to the defect table in the report (delivered in the hand-back message; the tool used for this review would not write a file named REPORT.md).

## Operations checks (added 23 Nov 2026 on `pilot/ops`; results from that day against staging on the 3080)

Runbook: `docs/pilot/OPS-RUNBOOK.md`. Staging is `http://192.168.1.78:8810` / `https://3080-hub.tail9eadeb.ts.net:8811`.

| Check | Command | Result on 23 Nov | What would make it fail |
|---|---|---|---|
| Server access, limits, deny list, health, device-test endpoint | `node --test server/ops.test.mjs` | 15 of 15 | a second account reading or writing the first's slot; any account route answering without a token; a denied path served; no lockout; health missing commit, branch, instance or content set |
| Device-test arithmetic | `node --test tools/ops/device_test_core.test.mjs` | 5 of 5 | wrong frame statistics, a missed control overlap, an emulated run not labelled |
| Access isolation on the running server | `node tools/ops/isolation_check.mjs https://3080-hub.tail9eadeb.ts.net:8811 --resolve 192.168.1.78` | 15 of 15 | the same questions as the unit test, asked of staging from the Mac |
| Ports answering from the Mac | `python3 tools/ops/port_scan.py` | 21 open, all in `tools/ops/expected_ports.json` | an open port that is not listed, or an Overlord port whose health names the wrong instance |
| Student account on two devices over the tailnet name | `uv run --with playwright==1.65.2 python3 tools/ops/staging_check.py OUT ACCOUNT.json --resolve 192.168.1.78` | 9 of 9 (emulated devices; LAN path with the tailnet name and certificate, because the Mac is not on the tailnet) | certificate not valid for the name; the second device asked to choose a character again; a visit not reaching the other device |
| Device-test page | `uv run --with playwright==1.65.2 python3 tools/ops/device_test_check.py BASE OUT [--data DIR] [--resolve HOST=IP]` | 29 of 29 on staging, 31 of 31 locally (EMULATED phone and tablet) | no EMULATED label; device, build, load, frame or control-fit data missing; the result not stored |
| Restore drill (staging) | `node tools/ops/restore_drill.mjs` | 12 of 12 | a deleted account or save not coming back identical; the live instance restarting |
| Code rollback drill (staging) | `tools/ops/rollback_drill.sh <older commit>` | 8 of 8 | a rollback accepted without `-AllowRollback`; a save lost across the move |
| Hub verification | `bash ~/Desktop/3080-hub/win/verify.sh` | all pass except the long-standing "tailnet has no other devices" | staging down or behind the newest `pilot-rc/*` tag; last backup failed or older than 26 h; a tag missing from the mirror |
| Release candidate | `python3 tools/ops/release_candidate.py` | see `~/Developer/crna-builds/overlord-pilot/ops/RC-REPORT-latest.md` | it reports; it does not pass or fail a release |

The isolation check, the restore drill and the rollback drill create and remove throwaway accounts on staging and refuse a
server that does not report `instance: staging`.

## Checks on `pilot/journey-fixes` (run 24 Nov 2026, after merging `pilot/integration` at `05f03f5`)

Servers from the worktree: `OVERLORD_PORT=8201` and `8203` (accounts and sync; 8203 started with an empty data folder for the
student-path check), `python3 tools/dev_server.py 8202` (static, started without the speech key), `OVERLORD_PORT=8204` (sync, for
the progression check, with `data/world/pilot.local.json` allowing the demonstration exam for that run only).
`…` = `uv run --with playwright==1.65.2 --with numpy --with scipy --with pillow python3`; ACC = `tools/test-account.example.json`.
Every script below exits non-zero when any of its checks fails. `perf_check.py` reports numbers and has no pass or fail.

| Check | Command | Result | Exit code | Time | Failures |
|---|---|---|---|---|---|
| Case layer | `node tools/cases_check.mjs` | 62 of 62 | 0 | 1 s | none |
| Credits | `node tools/credits_check.mjs` | 157 of 157 | 0 | 0 s | none |
| Server, features, save shape, merge, offer, exam, program, wardrobe | `node --test server/world.test.mjs server/features.test.mjs tools/save_look.test.mjs tools/merge.test.mjs tools/offer.test.mjs tools/exam.test.mjs tools/program.test.mjs tools/wardrobe.test.mjs` | 141 pass, 0 fail | 0 | 4 s | none |
| Recorded-only actions | `node tools/effects_check.mjs` | 13 of 13 | 0 | 8 s | none |
| Exam bank | `node tools/exam_check.mjs` | The bank is sound. | 0 | 0 s | none |
| Offline load: building, workstation, chart, classic app | `… tools/offline_check.py 8202` | 24 of 24 | 0 | 2 s | none |
| Hand-held kit | `… tools/kit_check.py OUT ACC 8202` | 15 of 15 | 0 | 31 s | none |
| Clinical rooms | `… tools/clinical_check.py OUT ACC 8202` | 18 of 18 | 0 | 36 s | none |
| Twin-stick controls | `… tools/twin_stick_check.py OUT ACC 8202` | 46 of 46 | 0 | 64 s | none |
| Phone and tablet sizes (emulated) | `… tools/small_screen_check.py OUT ACC 8202` | 30 of 30 | 0 | 88 s | none |
| CT exhibit | `… tools/scan_check.py OUT ACC 8202` | 36 of 36 | 0 | 78 s | none |
| Plexus navigation | `… tools/plexus_nav_check.py OUT ACC 8202` | 75 of 75 | 0 | 64 s | none |
| Movement in the OR | `… tools/movement_check.py OUT ACC 8202` | 55 of 55 | 0 | 122 s | none |
| OR case | `… tools/periop_check.py OUT ACC 8202` | 53 of 53 | 0 | 317 s | none |
| Endoscopy case | `… tools/endo_check.py OUT ACC 8202` | 18 of 18 | 0 | 237 s | none |
| Sectioned figure labels | `… tools/figure_labels_check.py OUT ACC 8202` | 28 of 28 | 0 | 182 s | none |
| Credits on screen | `… tools/credits_view_check.py OUT ACC 8202` | 12 of 12 | 0 | 6 s | none |
| New rooms on foot | `… tools/rooms_check.py OUT ACC 8202` | 65 of 65 | 0 | 198 s | none |
| Two devices, every save order (new) | `… tools/two_device_check.py OUT ACC 8201` | 30 of 30 | 0 | 184 s | none |
| First visit, D12, D14, D16 (new) | `… tools/first_visit_check.py OUT ACC 8201` | 15 of 15 | 0 | 130 s | none |
| Student path, two devices | `… tools/pilot_journey_check.py OUT ACC 8203 DATA` | 28 of 28 | 0 | 351 s | none |
| Crisis drill | `… tools/crisis_check.py OUT ACC 8202` | 45 of 45 | 0 | 390 s | none |
| School progression | `… tools/progression_check.py OUT 8204` | 105 of 105 (a 48, b 13, c 20, d 24) | 0 | 2560 s | none |
| Frame rate (no pass/fail) | `… tools/perf_check.py OUT.json ACC 8202` | ran; numbers in perf.json | 0 | 222 s | none |
| Engine and app suite | `cd crisis-sim && npx vitest run` | 1378 passed (1378) | 0 | 28 s | none |
| Plexus + regional journey | `… tools/journey_check.py OUT ACC 8202` | 100 of 100 | 0 | 356 s | none |
| All 56 bays (new) | `… tools/bays_check.py OUT ACC 8201` | 626 of 626 | 0 | 248 s | none |


Notes on the table.
- Every row is from the merged branch. The order of running was: everything once (bays 570 of 626 and the plexus journey stopped at its first step), two fixes, then the engine suite, the bays walk and the plexus journey again. The two fixes: a line I had added to Booth's panel said "instructor console", which my own bays check forbids on that screen, so I reworded it; and `journey_check.py` picked a scrub color that `pilot/integration` now locks until it is earned, so the check now picks one that is not locked. Checks that ran before those two edits were not run again; the edits touch one sentence in the workstation and one check script.
- Before the merge, on my branch alone, the same checks had passed, with one change of mine to an old check each time it mattered: `small_screen_check` (the first-visit card covers the upper part of a phone screen until it is closed, so the check now closes it as a student would, and checks that it fits) and `periop_check` (it wrote its test care plan under the old key with no user in it).
- `figure_labels_check` passed 28 of 28 this time; on 22 November it failed one timing threshold on a shared GPU. Nothing in it was changed.
- Frame rate (High quality, visible window not used: this run was headless): court 8.4 ms median, 17.2 ms p95; no pass/fail is defined. Numbers are in `checks/perf.json` and are indicative only.
- `rooms_check` now takes 198 s (it took 772 s and crashed when its walker steered with keys that no longer turn).

What changed in the checks themselves, and why:

| Check | Change |
|---|---|
| `walk_common.py` | The walker turns with Q and R and walks with W (the arrow keys no longer turn). New `Pointer` / `AsyncPointer`: one click captures the mouse, moving it brings a thing under the dot in the middle of the view, a click acts on it. |
| `kit_check.py` | Uses the pointer as it works today; two more checks (the plunger is what a press acts on; the push is under way while held); exits non-zero. 5 of 13 on 22 Nov, 15 of 15 now. |
| `rooms_check.py` | Uses the walker and pointer above; "the arrows turn you" became "Q and R turn you" plus "the arrow keys step sideways and do not turn". |
| `clinical_check.py` | Looks by moving the captured mouse; counts pieces in all six clinical rooms and the stretchers standing in pre-op holding; exits non-zero. |
| `journey_check.py`, `scan_check.py`, `small_screen_check.py` | Exit non-zero on failure. `small_screen_check` closes the first-visit card; `journey_check` picks a scrub color that is not locked. |
| `periop_check.py` | One more check: the debrief does not contradict itself and the induction rows add up to its total. Writes its test plan under the user's own key. |
| `pilot_journey_check.py` | Still 28 steps. The steps that were only reported are now checked: pre-op work on the server and on device B, the missing-items line beside the button, a debrief that does not contradict itself, the stale device told it was behind, and no console error, failed request or outside host on either device. |
| `offline_check.py` | Also the Student Workstation, the chart and the classic app (3 checks became 24). |
| new | `two_device_check.py`, `bays_check.py`, `first_visit_check.py`, `tools/merge.test.mjs`, `tools/offer.test.mjs`, `server/features.test.mjs`, `crisis-sim/test/preop-scope.test.js`, `crisis-sim/test/pilot-journey-fixes.test.js`. |


## Checks on `pilot/hands` (run 26 Nov 2026, after merging `pilot/integration` at `ad8f094`)

Dev server `python3 tools/dev_server.py 8291`, Chrome on an M4 Pro Mac. Phone and tablet sizes are Chrome EMULATION, not devices.

| Check | Command | Result | Exit code |
|---|---|---|---|
| Arms on the syringe task | `uv run --with playwright python3 tools/hands_check.py OUT ACC 8291` | 353 of 353 | 0 |
| Syringe shown vs engine | `… tools/syringe_truth_check.py OUT ACC 8291` | 15 of 15 | 0 |
| Hand-held kit (captured pointer) | `uv run --with playwright --with numpy --with scipy --with pillow python3 tools/kit_check.py OUT ACC 8291` | 15 of 15 | 0 |
| Hand-held kit (Drugs form, free pointer) | `… tools/kit_form_check.py OUT ACC 8291` | 14 of 14 | 0 |
| Phone and tablet sizes (emulated) | `… tools/small_screen_check.py OUT ACC 8291` | 34 of 34 | 0 |
| Pre-op and a whole case | `… tools/periop_check.py OUT ACC 8291` | 53 of 53 | 0 |
| Arms assets | `node tools/arms_assets_check.mjs` | 20 of 20 | 0 |
| Engine | `cd crisis-sim && npx vitest run` | 1,502 of 1,502 | 0 |
| Case layer | `node tools/cases_check.mjs` | 62 of 62 | 0 |
| Credits | `node tools/credits_check.mjs` | 163 of 163 | 0 |

| Check | Change |
|---|---|
| `hands_check.py` | Rewritten for the arms (contact on the real meshes, joint limits, framing in the measured window, the arm leaving the picture). 26 Nov: framing at the end of the draw stroke; labeling read with the arms held still; phone and tablet pushes by touch press-and-hold (no hover first). |
| `syringe_truth_check.py` | New: the volume the syringe model shows against the case record and the engine's drug log at every step; 26 Nov adds the push on an emulated phone by touch. |
| `kit_form_check.py` | pilot/hands' rewrite of `kit_check.py`, renamed at the merge (integration's `kit_check.py` kept as is). |
| `small_screen_check.py` | Arms on the draw at phone and tablet size: inside the window and clear of every touch target; reports the plan. |
| `arms_assets_check.mjs` | New, no browser: every pose the game asks for is in arms.json with its contacts within 1 mm and nothing inside; syringe keys at most 1.3 mm apart over the whole stroke; the model has its bones and meshes; each syringe's travel per mL is its own bore's; vial and port nodes exist. |
| `hands_drive.py` | Shared driver; `hold_down`/`hold_up` use a touch on phone and tablet sizes. |

## pilot/eng2, 26 November 2026: the three RC failures, the goal line on touch screens, gated assets

The three checks that failed in RC 20261126-1414, with the cause established by re-running them on this Mac (static dev server
and a local sync server, `node server/overlord-server.mjs`, the same kind the RC uses for the classic set):

| Check | Cause | Evidence | Change | Now |
|---|---|---|---|---|
| Hand-held kit, 5 of 15 | test (race) | The kit adds a drawn syringe on its next frame. The check pressed the worktop key just after `C.draw`, so the row appeared at the worktop and the hands' drawing-up started (handshow.js `drawn`). kit_drugs.js refuses a pick while `show.busy` (by design), and the check clicked 1.5 s later. Reproduced locally: 5 of 15; phase `reach`/`draw` with `usable: false` logged at the click. | Draw at the worktop. A new line asserts the syringe cannot be taken while the hands draw it up. Wait for them, then a new line asserts it can be taken. Nothing removed. | 17 of 17 (sync server and static) |
| Plexus + regional journey | fixture, plus a test race | (1) The island-era save was seeded in localStorage only. With save sync the server's copy wins at load (core/sync.js first-sync rule), so `migratedFrom` was null. (2) In `to_world`, a check of "still on the character screen" taken just after "Walk in" was clicked led to a second click on `#charGo` after the wipe hid it: the 30 s timeout at line 113. This race happens on the static server as well. | The seed and the fresh-start reset are written through `PUT /api/sync/save` too, when a token exists, and two test-setup lines confirm they landed. `to_world` clicks only if the character screen is still up, with no wipe running. | 105 of 105 (sync server) |
| Device-test page (EMULATED) | test, with an application defect behind it | The check's click on the picture landed on `#wGoal`, which took pointer events (log: "wGoal intercepts pointer events"). pilot/ops5 moved the click to an uncovered spot (33 of 33). The defect behind it: on a phone the goal line swallowed look-drags. | Application: `.goal { pointer-events: none }` with the buttons `pointer-events: auto` and a finger-sized padding on coarse pointers (world/world.css). New check `tools/goal_touch_check.py`. | see below |

| Check | Command | Before the fix | After |
|---|---|---|---|
| Goal line on touch (EMULATED 390x844 and 820x1180) | `uv run --with playwright python3 tools/goal_touch_check.py OUT PORT` | 8 of 12: a drag starting on the goal text did not turn the view (yaw 3.072 to 3.072), and the text was the hit target | 12 of 12: the drag turns the view (0.86 rad phone, 1.81 rad tablet), the control drag on open picture turns it too, and a tap on "Go there" opens the station it names |
| Gated asset folders (unit) | `node --test server/gated.test.mjs` | new | 6 of 6 |
| Gated asset folders (a running instance) | `node tools/ops/gated_check.mjs BASE ACCOUNT.json` | new | 12 of 12 with the flag on; exits 1 with it off |
| CO2 exposure and capnogram scale | `cd crisis-sim && npx vitest run test/co2-exposure.test.js` | new | 6 of 6 (vitest whole suite 1,516 of 1,516) |
| CO2 debrief record | `node --test tools/co2_record.test.mjs` | new | 2 of 2 |
| Re-runs after these changes (sync server) | kit_check 17/17, journey_check 105/105 (static server too), periop_check 53/53 (the debrief shows the CO2 section), device_test_check 35/35 (EMULATED) | | |

## pilot/preop2, 28 November 2026: the pre-op assessment sheet (owner's phone test, TASKS row 27)

The bay's main button opens `world/js/preop_ui.js` (chart, scripted interview answered from the chart, assessment form, graded
debrief) in the page; the classic Student Workstation stays as the second button. Proposed scoring and its sources:
`docs/pilot/faculty/preop-assessment-scoring.md` (unreviewed by faculty).

| Check | Command | Result |
|---|---|---|
| Pre-op sheet, two patients, EMULATED phone 871x553 and 390x844 (registered in `release_candidate.py`, staging via tunnel) | `uv run --with playwright python3 tools/preop_check.py OUT ACC PORT` | new |
| Interview answers and proposed scoring, every pilot patient (no browser; part of the Node unit tests) | `node --test tools/preop.test.mjs` | new |
| `bays_check.py` | knows the bay's new `preop` button (its list of allowed buttons gained one entry; nothing else changed) | |
