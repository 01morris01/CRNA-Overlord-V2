# The eight locations, on foot (22 Nov 2026, commit 39ea409, local server on 8192)

How this was measured: one account walked from the forecourt to every station with W A S D and Q only
(`scripts/rooms_sweep.py`; route planned on the walking code's floor map, nothing teleported), pressed E, and the panel or
exhibit that opened was read and photographed (`evidence/rooms/`, video `evidence/rooms/rooms-walk.webm`). All 16 stations
were reached: 133 m walked, 78 s of walking, three 1.5 s stalls on door frames (arrival door at x 1.74 z 0.64; endoscopy
approach at x 3.54 z -19.09; labor approach at x -1.46 z -22.28), each cleared by the next attempt. Sound was on and
Chrome's autoplay rule was left at its default. The depth of each activity comes from the existing checks run the same day
(`checks.md`): `journey_check.py` (plexus and regional, 100 of 100), `scan_check.py` (CT exhibit, 36 of 36),
`periop_check.py` (OR case, 52 of 52), `endo_check.py` (endoscopy case, 18 of 18), and from `tools/pilot_journey_check.py`.

Milestones: **(a)** the room opens and can be entered; **(b)** its controls respond; **(c)** there is a complete learning
activity with a beginning, assessed actions, an end state and something saved.

| # | Location | (a) enters | (b) controls respond | (c) complete assessed activity | What is saved | Placeholder / not built |
|---|---|---|---|---|---|---|
| 1 | Anatomy gallery (room) | yes: walked in from the court, 9 m | yes: four stations answer E (plexus plinth, airway mount, stone table, mirror) | none of its own; it holds locations 2 and 3 and the regional series | nothing | the mirror station's camera button opens a separate page (X-Ray Mirror) that is not linked to the record |
| 2 | Plexus journey (gallery plinth) | yes: exhibit on screen 3.4 s after E | yes | **yes**: film (8 spoken cues, 77.8 s measured, one unscored prediction) → hands-on (6 steps, unscored; 36 s when scripted) → challenge (8 unlabeled items from a pool of 20; pass = 6 of 8 unaided; 69 s when scripted) → results. Scripted times are a floor, not a student's time; no person was timed | `game.filmDone`, `game.lessonDone`; per answer in `learning.attempts`: objective, correct, confidence, help used, ms, view; `learning.due` (1, 2 or 6 days); `game.best.plexus`; collection item `plexus-specimen` on a pass | nerve responses in the later "stimulation layer" are limited to those with a checked source |
| 3 | CT airway exhibit (gallery, west) | yes: exhibit on screen 3.7 s after E | yes | **yes**: "From scan to structure" (5 steps, unscored; 10 s when scripted) → "Identify" (8 structures, half on the model and half on bare slices; 6 of 8 unaided earns the set; 29 s when scripted) | tour flag; per answer in `learning.attempts` (outline area I.A.2, help, ms, view); collection item `airway-sections` | the exhibit states its outlines are software segmentation of one scan, AI-reviewed, not checked by a radiologist |
| 4 | Regional bay (room) | yes: 17 m from pre-op | yes: panel, "Run the regional sequence", "Open the recorded-ultrasound trainer" (opens `/ultrasound/index.html` in a new tab; loaded with 0 errors) | **yes, but not in this room**: the button leaves for the plexus model: narration (7 lines, 77 s) → four levels → identify (5 of a pool of 8) → case (2 cases) → questions (4 of a pool of 5). The same series opens from the gallery's stone table. Nothing is done at the stretcher | per answer in `learning.attempts`; `game.cases[id].attempts` (level chosen, grade, reasons, typed sentence); collection `case:<id>`; `progress.regionalDone`; `regional-patch` on a pass | the stretcher is empty; the ultrasound unit's screen is a drawn picture tagged DEMO / "not a scan" (confirmed by `clinical_check.py`); no needle, probe handling or positioning; the linked trainer plays recorded clips with an overlay |
| 5 | Operating room | yes: 13.5 m from the regional bay | yes: station panel lists who is waiting; case panel (steps, drugs, machine, rubric, 5 standing places, clock 1×–8×) | **yes**: a whole general anesthetic with a tube for 41 of the 56 patients (brief → induction rubric → emergence rubric → handover → debrief). Scripted run with the step list: 28 simulated minutes, 3.6–3.9 min of wall clock at 8×; at 1× the same simulated time is 28 minutes of clock | `game.or.cases[id].attempts` (kind, minutes, induction %, emergence %, pass flags, list or memory, rubric opened, planned or unplanned, how it ended, lowest SpO2, intubation attempts, positions); two rows in `learning.attempts` (`or.<rubric>`, "applied", assisted when the list or rubric was used) | no crises; the hand-pushed syringe cannot be pushed (defect D5 in the report); Booth's replies are text only on this server; closing the page mid-case records nothing |
| 6 | Endoscopy suite | yes: 12 m from the OR | yes: station panel; same case panel as the OR | **yes, for one patient (p25) and only as a conversion**: at the bay the student decides sedation / convert / postpone; "convert" runs a rapid-sequence general anesthetic here (`endo_check.py` 18 of 18). "Sedation as booked" is recorded and not run | `game.or.decisions[p25]` (kind, time, whether a plan was in, status); then the same case record as the OR with `room: endo` and the decision attached | sedation is not simulated; with no endoscopy patient in a bay the room's panel has one button ("Take the anesthesia position") |
| 7 | Labor room | yes: 14 m from the endoscopy suite | the panel opens; its only button is "Step back" | **no** | nothing | the panel says so: "Works: the room, its equipment, and the way in and out"; epidural placement is listed under "Not built". The two obstetric patients (p02, p14) are not offered here |
| 8 | Procedure room | yes: 3 m from the court | the panel opens; its only button is "Step back" | **no** | nothing | the panel says so; central line placement is listed under "Not built" |

## Also on the walk

| Place | What happened |
|---|---|
| Sectioned figure (court) | panel with a section-plane slider, body-surface and Names toggles; states that nothing is taught or assessed; credit line for Z-Anatomy / BodyParts3D is in the panel |
| "Choose a session" (court) | lists every activity as a direct button ("No walking is required") |
| Pre-op holding | schedule board (56 rows in the panel and on the wall), four bays; bay 1 names its patient; 15 m from the studio |
| Study studio: collection shelf | panel lists four things to earn, all "Not yet" for a new account; closing text reads "Kept in this browser under your account", which is not true on this server (the save is synced) |
| Study studio: case archive | "Nothing here yet" with one button to the regional case |
| Study studio: wardrobe | opens the character screen (person, colour, name); "Keep this" returns to the building |
| Mirror station (gallery) | panel; "Inspect the model without a camera" opens the plexus model; "Start the camera mirror" opens `/world/mirror/x-ray-mirror.html` (page loaded with 0 errors and no outside hosts; camera not exercised) |

## Frame rate and load (indicative only: headless Chrome on the M4 Pro while other jobs were using the GPU)

| View | Draw calls | Triangles | Frame time median |
|---|---|---|---|
| Court (heaviest) | 1,280–1,328 | 2.08–2.11 million | 16.7 ms |
| Studio from its door | 786 | 1.60 million | 16.7 ms |
| Gallery at the airway mount | 217 | 0.86 million | 16.7 ms |
| Operating room | 449 | 0.37 million | 16.7 ms |
| Other clinical rooms | 89–235 | 0.16–0.46 million | 16.7 ms |

First entry (sign-in button to walkable building, cold browser cache, localhost): 5.2–7.3 s over five runs; 32.0 MB fetched.
`perf_check.py` in a visible window measured 2.5–2.8 s to a usable frame with a signed-in session (and 14.6 s on its one "lower cost" run, not explained).
Second device: 3.0–4.8 s. Opening a full-screen exhibit: 3.4 s (plexus), 3.7 s (CT), 3.8 s (regional series).
The same files on the 3080 over this LAN: `institute.glb` (10.8 MB) arrived in 0.29 s.
