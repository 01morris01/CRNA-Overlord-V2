# The student path, walked on the live commit (22 November 2026)

Commit `39ea409`, the one the 3080 serves, run on a local copy of the same server with a throwaway account. Real typing,
clicks and keys. Nothing was written to the 3080; 40 of its files were fetched and compared (binaries byte-identical, text
identical apart from line endings). Frame rates and load times are indicative: other jobs were using the GPU.
The script is `tools/pilot_journey_check.py` on `pilot/journey-check` (`6fa5311`). Rooms in detail: `ROOMS.md`. All 56
patients: kept with the private audit files (it repeats chart details that are under rights review). Every check and its result: `CHECKS.md`.

## Step by step

| # | Step | Outcome | What happened |
|---|---|---|---|
| 1 | Open the page | worked | Sign-in card in 0.15 s; it says progress is kept on the server |
| 2 | Create account, character, walk in | worked | 5.2 to 7.3 s to a walkable building over five runs (32.0 MB, localhost) |
| 3 | Find out what to do | misleading | The only goal line points at the plexus plinth and stays in every room until six other activities are done. No controls are shown. Pre-op is found by knowing where it is, or through the menu |
| 4 | Walk to a pre-op bay | worked, needs knowledge | 25 m in 16 s. Q turns left and no key turns right; the mouse turns only after a click captures it. That is written only under Settings |
| 5 | Open the bay | worked | Patient named; "Take to the operating room" is disabled until a plan is in; "Go without a plan, as practice" is offered |
| 6 | Chart | worked | Six tick boxes unlock the next step; nothing checks the chart was opened |
| 7 | Interview | worked, degraded | Answers are keyword-matched from the chart. The server has no patient-chat or speech route (405), so there is no AI patient and no cast voice |
| 8 | Care plan | worked, one stall | Submitting with required items missing changes nothing on screen; the message is far down the sheet |
| 9 | Grade from Booth | worked, misleading | A built-in grade appears; "Booth is reading your plan" never resolves (no operator route on the server) |
| 10 | To the operating room | worked, one trap | The building's button puts the patient on the table. The Workstation's own green "INTO THE OR" leads to "No instructor console yet", which a student alone cannot pass |
| 11 | Run a general anesthetic with the step list | worked | Induction through handover: 28 simulated minutes, under 4 minutes of clock at 8x |
| 12 | Debrief | worked, contradicts itself | Induction 27 of 28 "meets the pass rule", then lists a critical item as not fully performed under "every critical item performed" |
| 13 | Save | worked | Server revision recorded with the case in it |
| 14 | Resume on a second clean device | worked, incomplete | Case, score, character and learning record are there. The care plan, interview and chart ticks are not |
| 15 | Back on the first device after closing it | worked | The second device's change is there |
| 16 | Both devices open at once | **failed** | The device that was not reloaded overwrote the server save the next time it saved anything. The other device's case was gone, with no message |

## The 56 patients

56 of 56 have a record, an answer key, a figure file and a manifest entry, and each figure's sex, age, height and build
equal the record. No orphans.

| | Count on the live commit | After the population guard (`pilot/population-guard`) |
|---|---|---|
| Whole case runs in a 3D room | 42 (41 in the OR; p25 in endoscopy after converting to general anesthesia) | 39 (p26, p45, p50 are under 18 and become chart-and-plan only) |
| Workstation's own OR step only (spinal, neuraxial, MAC, block) | 11; that step needs an instructor console, so a student alone cannot run them | 11 |
| Chart and plan only | 3 (under 20 kg) | 6 |

17 of the 41 OR patients are booked for something the room does not run (LMA, TIVA, nasotracheal or double-lumen tube,
a block, an arterial line, TEE); each runs as a plain induction with an oral tube, and the bay does not say so.
Figure faults seen at the bedside: on five patients the sheet stands as a dome that hides the face; the hero figure p25
lies turned away with an arm behind the back; most adults' right hand overlaps the side rail.

## Narration

15 clips in code, 15 in the manifest, 15 on disk; all decode; durations match. Played in the browser with sound on: 15 of
15 started, with the matching caption; 14 of 15 played to the end (the first regional line is cut 0.4 s short). A local
transcription matched every line; one word in one clip should be checked by ear. Typed orders in the OR have no voice.

## Defects, ranked by harm to a supervised pilot

| # | Defect | Where | Fix |
|---|---|---|---|
| D1 | A second open copy erases recorded work, silently | `core/sync.js`, `world/js/main.js` (every page-hide stamps the stale copy as newest) | Merge record lists instead of replacing; do not mark dirty for position-only changes; tell the student. Until fixed: one device, one tab |
| D2 | On a shared computer the next student inherits the last one's care plan, interview and unlocked OR | storage keys without a user id in `ui/carePlanSheet.js`, `ui/studentWorkflow.js`, `ui/studentChannel.js` | Prefix with the user id; clear on sign-out |
| D3 | Pre-op work does not follow the student to another device | `core/auth.js` | Sync those keys |
| D4 | 11 patients cannot be run alone, and the bay says they can; "INTO THE OR" leads every patient to a waiting screen | `world/js/periop.js`, `ui/studentWorkflow.js` | Hide that step when embedded; reword |
| D5 | The hand-pushed syringe gives 0 mg (the Drugs tab works) | `world/js/hands.js` | Prefer the held thing on a tie |
| D6 | Debrief contradiction on every completed case | `world/js/cases.js` | Freeze the induction sheet when the induction closes |
| D7 | Nothing on arrival points at pre-op or shows the controls | `world/js/places.js` | First-visit card |
| D8 | Required credits not shown | fixed on `pilot/credits` | merge |
| D9 | Three server routes answer 405 and leave console errors | `server/overlord-server.mjs` | Answer plainly that the feature is not on this server |
| D10 | Missing-items message is off-screen on submit | `ui/carePlanSheet.js` | Repeat it in the footer |
| D13 | 17 patients booked for a technique the room does not run, unsaid | `world/js/periop.js` | Say it at the bay |
| D15 | Pages fetch fonts and two libraries from outside hosts | `student.html`, `index.html` | Vendor them |
| D17 | Two checks exit 0 with failures; the shared walker uses retired keys | `tools/` | Fix exit codes; port the new walker |

Not tested: a real phone or tablet, offline use, HTTPS, the instructor console, the camera mirror with a camera, several
students on the server at once.
