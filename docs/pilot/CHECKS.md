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
