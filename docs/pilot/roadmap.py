# roadmap.py: the one source for docs/pilot/ROADMAP.md and docs/pilot/roadmap.json.   python3 docs/pilot/roadmap.py
# Each row: what is true today (with where the evidence is), what it waits on, the next action, a rough effort range in
# working days, the test that says it is done, and who owns the next move.
# The five states are separate on purpose and are never added into one number:
#   built     no | partly | yes            the code or asset exists and runs on the Mac
#   hardware  none | mac | ipad | phone    where it has actually been run (emulators do not count)
#   visual    n/a | awaiting | approved | rejected     the owner's judgement
#   faculty   n/a | awaiting | approved               independent clinical review
#   blocked   '' or the blocker in a few words
import json, os
R = []
def row(id, area, item, built, hardware, visual, faculty, blocked, evidence, depends, next, effort, accept, owner):
    R.append(dict(id=id, area=area, item=item, built=built, hardware=hardware, visual=visual, faculty=faculty, blocked=blocked,
                  evidence=evidence, depends=depends, next=next, effort=effort, accept=accept, owner=owner))

A = 'Rights and exposure'
row('R1', A, 'Public website serves question banks and answer keys without a login', 'n/a', 'n/a', 'n/a', 'n/a', 'owner decision',
    'crna-overlord-v2.vercel.app (built from main) answered 200 for a question bank and an answer key on 22 Nov. Private report: rights/EXPOSURE.md', '-',
    'Owner takes the Vercel production deployment down (or protects it) today', '0.1', 'The same two URLs answer 401/404 from a network outside the house', 'Owner')
row('R2', A, 'API key committed in public history (scripts/.env.local on main, 4 Apr)', 'n/a', 'n/a', 'n/a', 'n/a', 'owner decision',
    'File name and variable name confirmed; value not read', '-', 'Owner rotates the key at the provider; then the file is removed from tracking', '0.1',
    'Old key rejected by the provider; file absent from the release branch', 'Owner')
row('R3', A, 'Repository is public and holds rubrics, charts and banks under review', 'n/a', 'n/a', 'n/a', 'n/a', 'owner decision',
    '0 forks, 0 stars; 130 clones by 47 cloners in 14 days (includes Vercel and own machines). rights/EXPOSURE.md', 'R1',
    'Make the repository private now; then start a new private repository with clean history (recommended over rewriting). Nothing is done without the owner saying so',
    '0.5-1', 'Anonymous clone refused; new repository contains none of the paths in rights/HISTORY_REMOVE_PATHS.txt', 'Owner decides, Claude executes')
row('R4', A, 'Program rubrics (3) are 93-100% identical to the program\'s PDFs; no permission recorded', 'yes', 'mac', 'n/a', 'awaiting', 'permission',
    'rights/OVERLAP.md; file hashes match the local PDFs', '-', 'Owner asks the program for written permission for this pilot, or the rubrics are replaced by original ones for faculty to review',
    '0.5 to ask; 3-5 to replace', 'A dated written permission on file, or original rubrics with faculty sign-off', 'Owner, faculty')
row('R5', A, 'Mock OR day: patients 1-50 imported from a file titled as the program\'s practice charts; author not recorded', 'yes', 'mac', 'n/a', 'awaiting', 'permission',
    'Chart page byte-identical to a local file made the day before the commit', '-', 'Owner states who wrote the charts; if the program, ask permission with R4; otherwise record authorship',
    '0.5 to ask; 10-15 to replace 50 charts', 'Authorship or permission recorded per patient set', 'Owner')
row('R6', A, 'Question banks: every non-empty bank (86) is out of the pilot until resolved', 'yes', 'mac', 'n/a', 'awaiting', 'rights',
    '7,498 items: 0.53% of 8-word sequences verbatim (same level as independent text); 3 verbatim imports; 161 items with a 12+ word run, mostly in explanations, mostly from lecture slides. rights/SUMMARY.md',
    'R3', 'Do not load any existing bank in the pilot build. Replace with original, objective-mapped items (P3). Owner answers who wrote three local source documents', '-',
    'Pilot export contains none of rights/PILOT_DENY_PATHS.txt; exam_check passes', 'Owner, Claude')
row('R7', A, 'Pilot export: the server sends any file in the checkout by address', 'no', 'none', 'n/a', 'n/a', '',
    'server/overlord-server.mjs serves the whole root; filtering in the app is not enough', 'R4 R5 R6',
    'Build a pilot export step that copies only allowed paths and serve that folder; test every denied path answers 404', '1-2',
    'Automated check requests every denied path against the staging server and gets 404', 'Claude')
row('R8', A, 'CC BY credits shown in the app', 'yes', 'mac', 'n/a', 'n/a', '',
    'pilot/credits 72698da: Credits row in the menu and world/credits.html; credits_check 157 of 157; credits_view_check 12 of 12 with real clicks. Not deployed; classic app has no link yet',
    'integration', 'Merge into the integration branch; add the link to the classic app', '0.2', 'credits_view_check passes against the release candidate', 'Claude')
row('R9', A, 'Ultrasound frames and clips: real dataset scans with no licence recorded', 'yes', 'mac', 'n/a', 'awaiting', 'provenance',
    'ENGINE.md section G; rights/SUMMARY.md', '-', 'Find each dataset and its licence and de-identification statement, or remove the media', '1-2',
    'A source, licence and de-identification line per clip in assets/LICENSES.md and in the credits', 'Claude, owner')
row('R10', A, 'Licensed 3D assets and how the browser receives them (CLO scrubs, any purchased model, MetaHuman)', 'partly', 'mac', 'n/a', 'n/a', 'licence',
    'Licence table read 22 Nov from vendor pages: alt/REPORT.md section 1. CLO: plain GLB not allowed beyond local review. Reallusion CC5: plain GLB not allowed (EULA of 1 Nov 2026). MetaHuman made in UE 5.6+: allowed for characters you create on Epic\'s FAQ reading; unclear for engine-installed grooms, clothing and shared eye/teeth textures',
    'C1', 'Owner asks Epic in writing about engine-installed content exported as GLB. Until answered, MetaHuman files stay out of git and off any server students reach', '0.2 to ask',
    'Written answer on file; every shipped third-party file has a licence row that permits the delivery method used', 'Owner')
row('R11', A, 'Narration: confirm the ElevenLabs plan covers distributing the audio', 'yes', 'mac', 'n/a', 'n/a', 'owner check', 'assets/LICENSES.md', '-', 'Owner confirms the plan in force', '0.1', 'Plan name and date recorded in LICENSES.md', 'Owner')
row('R12', A, 'Two lesson data files to clear (one plexus lesson line to reword; regional data to accept as original)', 'yes', 'mac', 'n/a', 'awaiting', '',
    'rights/REMEDIATION.md', '-', 'Reword the one line; owner confirms the regional data is their own', '0.2', 'Overlap script reports no 12-word run in either file', 'Claude, owner')

J = 'Student journey defects'
row('J1', J, 'A second open device or tab silently erases recorded work', 'no', 'mac', 'n/a', 'n/a', '',
    'Reproduced four times: the stale copy overwrote the server save; the lost case survived only by accident in conflicts/. JOURNEY.md D1', 'F1',
    'Merge record lists instead of replacing the save; do not mark the save changed for position-only updates; tell the student when their copy was behind', '3-5',
    'Two-device script: both devices\' cases present after any order of saves; a message appears on the stale one', 'Claude')
row('J2', J, 'On a shared computer the next student inherits the previous student\'s care plan, interview and unlocked OR', 'no', 'mac', 'n/a', 'n/a', '',
    'Reproduced with a new account in the same browser. Storage keys carry no user id. JOURNEY.md D2', 'F1', 'Key the pre-op work by user id and clear it on sign-out', '1-2',
    'Second account in the same browser starts with an empty plan and a locked OR', 'Claude')
row('J3', J, 'Care plan, interview and chart ticks do not follow the student to another device', 'no', 'mac', 'n/a', 'n/a', '', 'JOURNEY.md D3', 'J2', 'Sync those keys with the save', '1-2',
    'Plan submitted on device A is present on device B', 'Claude')
row('J4', J, 'Dead ends: 11 patients cannot be run by a student alone and the bay says they can; "INTO THE OR" leads to an instructor wait screen', 'no', 'mac', 'n/a', 'n/a', '',
    'JOURNEY.md D4, D13. 17 further patients run a plainer technique than booked, unsaid', 'F1', 'Hide the workstation\'s own OR step when it is embedded; say at each bay exactly what will run; give the pilot a list of runnable patients', '1-2',
    'A walk of all 56 bays finds no button that leads to a screen the student cannot pass', 'Claude')
row('J5', J, 'Hand-pushed syringe gives 0 mg', 'no', 'mac', 'n/a', 'n/a', '', 'kit_check: 4 real failures; the Drugs tab works. JOURNEY.md D5', 'F1', 'Fix the pick tie-break; repair kit_check so it exits non-zero on failure', '0.5-1',
    'kit_check passes with today\'s controls', 'Claude')
row('J6', J, 'Debrief contradicts itself on every completed case', 'no', 'mac', 'n/a', 'awaiting', '', 'Induction rows are recomputed from the end-of-case state. JOURNEY.md D6', 'F1', 'Freeze the induction sheet when the induction closes', '0.5-1',
    'Debrief totals and the critical-item list agree in periop_check', 'Claude')
row('J7', J, 'A new student is not shown the controls or where pre-op is', 'no', 'mac', 'awaiting', 'n/a', '', 'The only goal line points at the plexus plinth. JOURNEY.md D7', 'F1', 'First-visit card with controls and a "see a patient" route; or a one-page briefing for the pilot', '1-2',
    'A person who has never seen it reaches a pre-op bay unaided (owner observes one)', 'Claude, owner')
row('J8', J, 'Features that need server-side keys are silent failures on the 3080: AI patient interview, the Booth operator, cast voices', 'partly', 'mac', 'n/a', 'n/a', 'owner decision',
    'Three routes answer 405; the student gets a keyword-matched patient and no voice. JOURNEY.md D9', 'D2', 'Owner decides whether the pilot includes them (keys live on the server); either way the pages must say what is on', '0.5 to label; 2-3 to proxy',
    'No console errors on the path; the interview states which kind of patient is answering', 'Owner, Claude')
row('J9', J, 'Pages fetch fonts and two libraries from outside hosts', 'no', 'mac', 'n/a', 'n/a', '', 'student.html and the classic index. Not tested with the internet cut. JOURNEY.md D15', 'F1', 'Vendor them; run offline_check on the workstation page', '0.5',
    'Path completes with outside hosts blocked', 'Claude')
row('J10', J, 'Check scripts that report success while failing', 'no', 'mac', 'n/a', 'n/a', '', 'clinical_check and kit_check exit 0 with failures; rooms_check and the shared walker use retired keys. CHECKS.md', 'F1', 'Fix exit codes; port the walker used by pilot_journey_check', '1',
    'Every check exits non-zero on any failure and passes on the release candidate', 'Claude')

B = 'Foundation'
row('F1', B, 'One integration branch holding the newest work', 'partly', 'mac', 'n/a', 'n/a', '',
    'Mac and 3080 both at 39ea409; GitHub 28 commits behind. Trial merge pilot/integration-trial (audit + credits + earned scrubs + creator-b) is green: 1,292 tests, two textual conflicts',
    'R3', 'Merge in order: pilot/audit, pilot/population-guard, pilot/credits, pilot/progression; creator-b only after the character direction is approved. Re-run all checks after each', '1-2',
    'Engine suite, cases_check, credits checks, periop/rooms/journey checks all pass on the merged commit', 'Claude')
row('F2', B, 'Unpushed work has a second copy', 'partly', 'mac', 'n/a', 'n/a', '',
    'Bundle of all 55 refs made and verified 22 Nov; 3080 mirror lacks opus/lookdev and pilot/*; review assets and build folders exist on the Mac only (no Time Machine)',
    'R3', 'Re-bundle after each milestone; after the owner approves, refresh the 3080 mirror with --all; decide where the large ignored assets are backed up', '0.2 each',
    'git bundle verify passes; mirror lists every branch', 'Claude, owner approval for the 3080')
row('F3', B, 'Deploy cannot roll the box back silently', 'yes', 'mac', 'n/a', 'n/a', '',
    'Deploy script read 22 Nov: descendant guard, mirror-first, live commit must be backed up, post-deploy commit check. Residual: a fresh clone on a rebuilt box would come from GitHub (old)',
    'R3', 'After the repository decision, point the deploy at the new origin and add a Mac-vs-box commit check to verify.sh', '0.5',
    'verify.sh fails when the box is behind the Mac\'s release tag', 'Claude')
row('F4', B, 'Stale tests and stale status document', 'yes', 'mac', 'n/a', 'n/a', '',
    'pilot/audit cb0e505: 1,292 pass (was 1,290 pass, 2 fail). STATUS.md is from 13 Nov and wrong in several places', 'F1', 'Rewrite STATUS.md from this roadmap at the first release candidate', '0.3',
    'STATUS.md test counts equal a fresh run', 'Claude')

C = 'Characters'
row('C1', C, 'Character direction: which system the cast is built on', 'partly', 'mac', 'awaiting', 'n/a', 'owner decision',
    'In the real OR, same cameras: MetaHuman patient (pilot/char-direction 1c1b3f2), Rocketbox player and patient + scan head (pilot/char-alt 212acac), MakeHuman baseline. 41 + 50 stills at 3840x2160, videos. MetaHuman player: see C3',
    'R10', 'Owner judges the review page. Then one more round on the chosen system only', '-', 'Owner states a direction in words', 'Owner')
row('C2', C, 'Patient for close-up face work (MetaHuman "Walter")', 'partly', 'mac', 'awaiting', 'n/a', '',
    'Defects seen in the captures: face and body are two skin tones; dark band at the collarbones; nothing casts a shadow in the OR; eyes unmatched and fixed; arms float 10-13 cm above the pad; thin ragged gown; 84.5 MB download; 1,185 bones',
    'C1', 'Fix tone match, rest the arms and re-drape the gown, contact shadow under figures, reduced skeleton and compressed GLB', '4-8',
    'Matched views re-captured; owner approves; download under an agreed budget', 'Claude, owner')
row('C3', C, 'Player with hair and wearable scrubs', 'partly', 'mac', 'awaiting', 'n/a', '',
    'MetaHuman player build was still running when this was written; Rocketbox player with hair and a recoloured tunic is in the app (soft face texture, painted eyes, flat hair cards)',
    'C1', 'Report from the player build; then hair and scrubs on the chosen system', '5-10', 'Turn, walk, arm-raise, squat and outfit change without visible clipping in the owner\'s review', 'Claude, owner')
row('C4', C, 'A second MetaHuman identity and scalp hair (the export path for a whole cast)', 'no', 'none', 'n/a', 'n/a', 'needs Unreal with a GPU',
    'Only one identity is on disk. This Mac cannot open the Unreal editor (no Xcode); headless export worked for one character', 'C1',
    'Owner approves running Unreal on the 3080 (or does the export by hand); measure minutes per identity', '2-4 after approval', 'Two further identities with hair exported and loaded in the app by script', 'Owner, Claude')
row('C5', C, 'Airway interior for laryngoscopy views', 'no', 'none', 'awaiting', 'awaiting', '',
    'No system supplies a throat: MetaHuman ends at a back wall 8-9 cm behind the lips; Rocketbox has a shallow box; the hero figure\'s arches were authored. Open CC BY larynx/trachea models exist (HuBMAP)',
    'C1', 'Build one anatomically reviewed airway insert (tongue base, epiglottis, cords, trachea) that fits any head; faculty check the anatomy', '6-12',
    'Faculty confirm each visible structure; view from the head of the table shows it on two different heads', 'Claude, faculty')
row('C6', C, 'Staff example showing how the cast varies', 'no', 'none', 'awaiting', 'n/a', '', 'Rocketbox has 8 medical avatars (2 in scrubs); nothing built on the chosen system yet', 'C1 C4', 'One staff figure on the chosen system with a second body and face', '2-4', 'Owner approves', 'Claude, owner')
row('C7', C, 'Scrub top and pants fitted to the chosen body, with tint and size options', 'partly', 'mac', 'rejected', 'n/a', '',
    'Blender-route scrubs (own work) and CLO women\'s set r2 exist on the MakeHuman body; owner called the result terrible on 21 Nov; CLO files cannot ship as plain GLB', 'C1 R10',
    'Refit on the chosen body; choose a garment source whose licence fits browser delivery', '4-8', 'No clipping across idle, walk, arm-raise, squat on three body shapes; owner approves', 'Claude, owner')
row('C8', C, 'Merriwether crest', 'partly', 'none', 'awaiting', 'n/a', 'owner decision',
    'No crest existed on any branch. Original proposal drawn 22 Nov with provenance note; applied nowhere. Look-alike search against real arms not done', '-',
    'Owner approves, asks for changes, or commissions one. Then outline the lettering in an open typeface and embroider it on the scrub top', '0.5-1 after approval',
    'Owner approval recorded; crest file committed with its provenance', 'Owner')
row('C9', C, 'Character creator with real independent customization', 'partly', 'mac', 'rejected', 'n/a', '',
    'Strongest branch is opus/creator-b (side-rails screen, 26 Rocketbox people, locked scrubs section, save-look migration with tests). The screen itself was rejected 19 Nov. Its wardrobe reader is a stub',
    'C1 C7 P1', 'Keep the save and migration code; rebuild the screen on the chosen system after the direction is approved', '8-15', 'Old saved looks load; every control changes one thing; owner approves', 'Claude, owner')
row('C10', C, 'Roll the approved look out to the player, staff and 56 patients', 'no', 'none', 'n/a', 'n/a', 'waits on C1',
    'Patients are keyed by id (pNN) in the schedule, charts, figures and saves; 56 of 56 records have a figure', 'C1 C2 C4 C5',
    'Scripted build per patient from the chart (age, sex, height, weight, charted features), ids unchanged', '10-20', 'All 56 ids load; case linkage and saved progress unchanged in a before/after save test; owner spot-approves', 'Claude, owner')
row('C11', C, 'Character performance on the real iPad and a phone', 'no', 'none', 'n/a', 'n/a', 'needs the device',
    'Mac only, and noisy: other jobs were running. Download sizes: baseline player 77 MB, Rocketbox player 6 MB, MetaHuman patient 84.5 MB', 'D1', 'Run the lookdev device page on the iPad for each candidate', '0.5 with the device',
    'Sustained frame rate and memory recorded per candidate on the iPad', 'Owner hands, Claude')

D = 'Clinical simulation'
row('S1', D, 'First crisis: malignant hyperthermia', 'partly', 'mac', 'n/a', 'awaiting', '',
    'Engine has 10 injectable crisis types, none wired to a 3D case. MH is the most complete: cues come from the physiology and reach the monitor; sourced teaching notes and a scheduled patient exist. Gaps: cooling unreachable from the room, no MH rubric, timing tuned on the old CO2 rule, state after "resolved" and after "failure" is wrong (ENGINE.md D)',
    'F1', 'Wire onset, cues, deterioration, treatment and recovery into one OR case with a debrief tied to the learner\'s actions; fix the post-crisis states; write tests',
    '6-10', 'Scripted runs: untreated deteriorates, correct treatment recovers, wrong treatment does not; debrief names what the learner did and when; faculty review the case', 'Claude, faculty')
row('S2', D, 'Sedation with spontaneous breathing (endoscopy)', 'partly', 'mac', 'n/a', 'awaiting', '',
    'The note "the engine cannot model spontaneous breathing" was wrong: rate, tidal volume, drug depression, apnea and recovery run. An experimental sedation layer (airway obstruction, oxygen by cannula, CO2 response) is merged but nothing switches it on. In the default engine propofol alone never stops breathing; opioids and combinations do; remifentanil has no effect. 21 parameters of the layer are unsourced. 5 expected-failure tests pin the gaps',
    'F1', 'Add a sedation case kind that turns the layer on; make the endoscopy choice run it; plot drive, rate, PaCO2, EtCO2 and SpO2 on one timeline; list the 21 parameters for faculty with primary sources',
    '6-12', 'Depression, apnea, obstruction and recovery each reproduced on a timeline that shows the engine state and the monitor together; faculty sign the parameter list', 'Claude, faculty')
row('S3', D, 'CO2 correction and what the learner sees', 'partly', 'mac', 'n/a', 'awaiting', '',
    'Path works end to end to the monitor. PaCO2 is not exposed; the debrief holds no CO2 values; the trace clips at 50 mmHg. Under the new rule a resting adult settles 5 mmHg low (41 to 36). A 139 kg patient at 560 x 12 reaches EtCO2 97 at 30 min because dead space and CO2 production scale on total weight; 65 with the unused ideal-weight switch. Worked cases for both rules: tools/engine_probes/co2/',
    '-', 'Expose PaCO2, put values in the debrief, stop the clipping; give faculty the worked examples and plots (V2)', '2-3 plus review',
    'Faculty choose the rule and the weight scaling in writing; tests pin the chosen behaviour', 'Claude, faculty')
row('S4', D, 'Spinal and regional block cases', 'partly', 'mac', 'n/a', 'awaiting', '',
    'Engine: lidocaine by infiltration, peripheral and epidural routes, a 0-1 block magnitude, epidural sympathectomy, toxicity staging, lipid rescue. No spinal route, no block level, no other local anesthetic, no 3D case. "High spinal" is a scripted fall in tone tied to no drug or level',
    'S3', 'New physiology needed: spinal route, dermatomal level, sympathectomy by level. Independent now: landmarks, sensory-level assessment and procedure steps on the existing model', '15-25',
    'One spinal case with level assessment and a hypotension response; faculty review', 'Claude, faculty')
row('S5', D, 'Patients under 20 kg and under 18 years', 'yes', 'mac', 'n/a', 'awaiting', '',
    'pilot/population-guard 4381493: one rule (20 kg and 18 years, inclusive) applied at every loader and at case start; 12 boundary tests at 19.9/20.0/20.1 kg and 17.99/18/18.01 y; 50 of 56 patients remain runnable. Before this, three patients aged 7, 9 and 15 ran on adult-scaled physiology and a data note called 20 kg "validated". 15 adult-only assumptions listed in ENGINE.md F.3',
    'F1', 'Faculty and a pediatric specialist decide whether the lines are right and what evidence would move them. No pediatric case is offered until then', '0.5 to merge; review open-ended',
    'Reviewer decision on file; guard tests pass on the release candidate', 'Faculty, pediatric specialist')
row('S6', D, 'Animated hands on one task', 'no', 'mac', 'awaiting', 'n/a', '',
    'world/js/hands.js is a pick-up and place layer with no visible hand. A rigged gloved-hand model is in the repository and nothing loads it', 'C1',
    'Show the hands drawing up and labelling one syringe from the learner\'s camera; check touch targets are not covered', '5-8',
    'Grip, scale and contact approved by the owner on the iPad; touch controls still pass small_screen_check', 'Claude, owner')
row('S7', D, 'Ultrasound image for a named view', 'partly', 'mac', 'awaiting', 'awaiting', 'faculty: orientation',
    'One still: Fig. 2 of Beals et al., Ultrasound J 2019;11:15, doi:10.1186/s13089-019-0131-x, CC BY 4.0 (licence read in the article XML; file md5 matches the PMC open-access record, rechecked 26 Nov). Shown unflipped, labelled RECORDED / NOT LIVE, with the authors\' own labels (SCM, AS, C5-C7, MS, CA) on request. The source states no side of the neck, no medial/lateral edge, no level and no depth unit; the screen says so. The clip trainer is off in the pilot set (clip licence not established). Supports only: naming the structures the authors labelled on one interscalene picture. Does NOT support probe placement, orientation by the probe marker, needle path, spread, or any probe skill (docs/pilot/REGIONAL.md)',
    'R9', 'UNFINISHED, interactive imaging: probe pose on the 3D neck drives the image (slice of a licensed volume or a validated simulation); probe marker and screen marker agree; tilt/rotate/slide change the view; needle in plane and out of plane with a visible shaft and tip; local anaesthetic spread; side and level stated; faculty check orientation. Until then nothing about probe handling is assessed', '4-8 for a labelled clip; 20+ for probe-driven',
    'Licence and de-identification on file (done for the still); orientation checked by faculty; label visible on screen; for interactive imaging, probe movement changes the image and a check proves it', 'Claude, faculty')
row('S8', D, 'Choices that are only recorded', 'no', 'mac', 'n/a', 'n/a', '',
    '26 room actions and 6 decisions change the record and not the simulation (ENGINE.md C), including cricoid pressure, auscultation findings and the position plan', 'F1',
    'Label each "recorded, not simulated" in the step list and debrief', '1-2', 'A check walks every action and finds the label wherever the engine is not affected', 'Claude')
row('S9', D, 'Engine defects found in the trace', 'no', 'mac', 'n/a', 'awaiting', '',
    'Breathing rate stays at baseline through full paralysis; drug apnea cannot occur when the baseline rate is 20 or more; remifentanil kinetics are tracked and nothing reads them; emergence scoring uses a fixed 4 L/min; drug order ranges are absolute, not per kg',
    'S2 S3', 'Fix with tests, each change shown to faculty as before/after', '4-8', 'New tests pass; no expected-failure test is left without an owner', 'Claude, faculty')

P = 'School progression'
row('P1', P, 'Stages from Sim Center to clinicals to practice-exam eligibility to graduate', 'partly', 'mac', 'n/a', 'n/a', '',
    'Rules and tests existed on opus/sim-scrubs with no interface. Being built on pilot/progression (running when this was written)', 'F1', 'Review the branch report; merge after checks', '-',
    'New student, older save, fail-and-retry and second-device scenarios all pass by script', 'Claude')
row('P2', P, 'In-game practice exam flow', 'partly', 'mac', 'n/a', 'awaiting', '', 'Same branch. Must say "in-game practice exam" everywhere and never imply an NBCRNA score', 'P1 P3', 'As P1', '-',
    'Rewards unlock once, persist across devices, and match the milestone', 'Claude')
row('P3', P, 'Reviewable bank of original questions mapped to objectives', 'partly', 'mac', 'n/a', 'awaiting', 'faculty review',
    'A demonstration form of AI-drafted, unreviewed items is being written with rationale, references, version and review status. No existing bank may be used (R6)', 'R6',
    'Faculty review the demo items; then expand by objective. A reviewed form may contain only approved items', '10-20 for 100 items plus review',
    'exam_check passes; every item traces to an objective and a reference; reviewer and date recorded', 'Claude, faculty')
row('P4', P, 'Earned scrubs', 'partly', 'mac', 'awaiting', 'n/a', 'no wearable models yet', 'Unlock rules exist; every wardrobe item has no model (C7, C8)', 'P1 C7 C8', 'Show unlocks as earned-but-not-yet-wearable until models are approved', '-',
    'Clinical scrubs appear at the start of clinicals and the full selection after a pass, once each', 'Claude, owner')

V = 'Faculty review'
row('V1', V, 'Review packet: versioned cases, objectives, references, expected responses, limits, sign-off', 'no', 'none', 'n/a', 'awaiting', '',
    'Existing: CO2-FACULTY-REVIEW.md, CONTENT-VERIFICATION.md, 56 answer keys marked as drafts. No reviewer, date or scope is tracked anywhere', 'R4 R5 P3',
    'Generate a packet per case from the repository with a version hash, and a sign-off record (reviewer, date, version, scope)', '3-5', 'A reviewer can approve or request changes on a named version; the record survives a content change', 'Claude, faculty')
row('V2', V, 'CO2 worked examples and plots, old rule against new', 'partly', 'mac', 'n/a', 'awaiting', '', 'Three worked cases as time series for both rules exist (tools/engine_probes/co2/); no plots yet', 'S3', 'Plot them; one page per case with the question for faculty', '1',
    'Faculty decision recorded against the packet version', 'Claude, faculty')

T = 'Devices and pilot access'
row('D1', T, 'Run on the real iPad and a phone', 'no', 'none', 'n/a', 'n/a', 'needs the device', 'Nothing has been run on a phone or tablet. small_screen_check is an emulated viewport on the Mac', 'F1',
    'Owner opens one link on each device and follows the short steps; results are collected automatically', '0.5 with the devices',
    'Sign-in, movement, creator, one clinical interaction, narration, debrief, save and resume each recorded with device, browser and build', 'Owner hands, Claude')
row('D2', T, 'Reach a staging build from outside the house, signed in', 'no', 'none', 'n/a', 'n/a', 'owner decision',
    'Firewall read 22 Nov: LAN and the owner\'s tailnet only; no Tailscale Serve or Funnel. Students cannot reach it', 'R7 R3',
    'Owner chooses: a public HTTPS address in front of the 3080, or a small hosted server. Then verify from a phone on cellular data', '1-3', 'Student account signs in from an outside network; only the game port answers', 'Owner decides, Claude builds')
row('D3', T, 'A student can reach only their own progress', 'partly', 'mac', 'n/a', 'n/a', '', 'Sessions and per-user slots exist with tests; a cross-account attempt test is being added on pilot/progression', 'P1', 'Run the cross-account test against staging', '0.3',
    'Second account\'s token cannot read or write the first account\'s slots', 'Claude')
row('D4', T, 'Backup, restore and rollback of accounts and saves', 'no', 'none', 'n/a', 'n/a', '',
    'No backup job exists for C:\\overlord-data on the 3080 (checked 22 Nov). Code rollback exists', 'D2', 'Nightly copy with retention; a restore drill into a scratch folder; a rollback drill of the code', '1',
    'A deleted test account and save are restored from backup in a drill', 'Claude, owner approval for the 3080')
row('D5', T, 'Release candidate: the whole student journey on the exact build', 'no', 'none', 'n/a', 'n/a', 'waits on the rows above', 'Journey walked on the live commit locally (see JOURNEY.md)', 'F1 R7 D1 D2 D4', 'Tag a candidate; re-run every check and the journey on it; list what is left with owners', '1',
    'Journey script passes on the candidate from an outside network on the iPad', 'Claude, owner')

X = 'Platform'
row('X1', X, 'Roblox', 'n/a', 'n/a', 'n/a', 'n/a', '', 'Closed. Official limits re-read 22 Nov: 20,000 triangles per mesh, avatar body 10,742 in total, no depiction of pharmaceuticals, visible organs only under the 18+ label',
    '-', 'Reopen only if a measured blocker on the web build changes the decision', '-', '-', 'Owner')

# ---- 26 November 2026 update: replaces the named fields of each row; the 22 November text stays in git history ----
U = {
 'R7': dict(built='yes', hardware='mac', blocked='', evidence='Default-deny export (tools/pilot_export.mjs): 1,394 files, 26 held back, manifest sha256 c04d0443... on RC pilot-rc/20261126-1414. Exposure check on staging (RC pilot-rc/20261127-0314): 28/28 lines, 16,788 requests for excluded paths, none served. Access isolation 15/15. Registration closed', next='Keep the exposure check in every release candidate', accept='Met on staging 26 Nov'),
 'C1': dict(evidence='Owner chose MetaHuman realism (23 Nov). The owner\'s own free Fab MetaHumans on the 3080 are the cast: NR (patient) and Natasha (student) run in the real renderer, owner-only cast review on the Mac (:8254). Cast assets stay review-only and git-ignored', blocked='', next='Owner judges round 6 garments and motion; then the wider cast', effort='-', accept='Owner states the direction in words (done: MetaHuman)'),
 'C2': dict(item='Patient (NR, owner MetaHuman)', evidence='Round 6 (pilot/mh-cast): pants rise, waist, scale and attachment refitted; 0 see-through pixels in the arm sweep and upper-body clips; cuffs and neckband fixed. Still visible: overhead side-panel stretch, shoe heel through the floor in kneel/squat. Fab listing for NR not found (owner to check)', next='Owner reviews round 6 sheets and MP4s; fix the side-panel stretch and heel', effort='2-4'),
 'C3': dict(item='Student (Natasha, owner MetaHuman) with scrubs', evidence='Round 6: orange nape fixed at its cause; armpit webbing gone in the arm sweep. Still visible: cuff squares, drawstring chevron; CLO garment on Natasha not attempted. Motion: CMU mocap retargeted to the 64-bone rig (sit, turn, stop); stand-up slide, hands through the hip, no twist joints, static fingers', next='Owner reviews; Mixamo clips need the owner\'s Adobe sign-in or the drafted licence inquiry', effort='3-6'),
 'C4': dict(blocked='owner Epic sign-in', evidence='UE 5.8.4 on the 3080 (D:). Owner MetaHumans exported headless. Mason and the body preset need the owner\'s Epic sign-in in Unreal (OWNER_HANDOFF.md)', next='Owner signs in once per OWNER_HANDOFF.md'),
 'C5': dict(built='partly', hardware='mac', blocked='faculty and anatomical reference', evidence='pilot/airway 043cd23: neck-fitted insert with vocal folds, mucosa, vallecula and a closed mouth-to-pharynx passage; blade verified not inverted. A/B test: no grade 1-2 glottic view is reachable inside cited ranges even with blade-pose freedom, CT vallecula depth and tongue displacement; the best case reaches grade 3 at one point. Face and procedural anatomy are kept as separate acceptance items', next='Faculty and an anatomical reference settle the geometry questions in AIRWAY.md; only then refit', effort='3-6 after the reference'),
 'C7': dict(visual='awaiting', evidence='Garments round 6 on NR and Natasha (see C2, C3). CLO assets stay review-only (licence)', next='Owner reviews round 6'),
 'C8': dict(evidence='Original proposal with provenance (crest/crest_sheet.png, PROVENANCE.md), shown directly on the review page. Applied nowhere until approved'),
 'S1': dict(built='yes', evidence='MH drill on the engine in the OR: seeded bounded variation, outcome/adherence/timing debrief, criticality shown both ways; 61/61 on staging. Source audit of 16 sources (14 full text). docs/pilot/crisis/<id>/PACKET.md', next='Faculty choose the scoring and criticality options in the packet', effort='-'),
 'S2': dict(blocked='safeguard: needs a person or another model', evidence='Blocked exactly as recorded in docs/pilot/SEDATION-BLOCKER.md: an automated safeguard refused the sedation/CO2 work on 13 and 23 Nov. Preserved: ENGINE.md A/B/H, tools/engine_probes/, 5 expected-failure tests, five faculty questions', next='A person (or a different model in a new session) finishes the layer from the preserved material'),
 'S4': dict(built='partly', evidence='Regional round 2 (merged): posed body, 3D needle checkpoints, catheter, 24 bilateral sensory points, seed-drawn complications, ephedrine tachyphylaxis, neuraxial race fixed; 71/71 on staging. Visible defects: single male stand-in body, jagged gown, thighs through the rail, whole-stretcher tilt. docs/pilot/REGIONAL.md', next='Faculty review neuraxial assumptions; replace the stand-in body with the cast', effort='4-8'),
 'S6': dict(built='yes', hardware='mac', evidence='Gloved hands with two-bone IK draw up and push; syringe and engine agree (table in HANDS.md); push by touch on phone and tablet; 353/353 on staging. Owner\'s four defects fixed; minor defects listed', next='Owner judges on the iPad (D1)'),
 'S8': dict(built='partly', evidence='Recorded-only actions labelled in the step list and debrief on integration; ENGINE.md C lists them'),
 'S9': dict(evidence='Added 26 Nov: ScenarioManager.recordDrugAction gives ordered doses twice, but only the parity driver and tests reach it; the game path (SimRunner.giveBolus) gives the exact dose (ENGINE.md addendum)'),
 'P1': dict(built='yes', evidence='Merged. School progression 109/109; journey on the exact RC build; shared-computer sign-out/sign-in with two accounts 21/21', next='-', accept='Met by script on the RC'),
 'P2': dict(built='yes', hardware='mac', evidence='Server-scored exam (server/exam.mjs): server issues the sitting and draws 24 of 64; eligibility recomputed from the stored save; one result per sitting, 409 on a conflicting resubmission; explicit blank/incomplete/abandon/practice policy (docs/pilot/EXAM-POLICY.md). Full sitting on staging by API and by the page: 19/19. Remaining hole: supporting records are only as trustworthy as the client save', next='Faculty review the policy game rules; harden by scoring activity logs on the server', effort='3-5'),
 'P3': dict(evidence='Demonstration form demo-a v3: 64 AI-drafted items (14 held for practice), labelled "questions not yet faculty-reviewed" on screen; no existing bank used'),
 'V1': dict(built='partly', evidence='Faculty packets in docs/pilot/ (crisis PACKETs, REGIONAL, HANDS, EXAM-POLICY, faculty/, SEDATION-BLOCKER)'),
 'D1': dict(built='yes', evidence='Device-test page on staging: 33/33 emulated on the RC build. Two owner accounts issued (passwords in ops/owner-device-test-accounts.txt, mode 600). No real-device run yet', next='Owner opens http://192.168.1.78:8810/world/device-test.html on the iPad and the phone on home Wi-Fi, signs in, answers each step, taps Send results'),
 'D2': dict(built='yes', evidence='Funnel script prepared and refuses today (no -TrustProxy, demo exam on, funnel attribute not granted). Would publish only the export, sign-in/saves, the key route, the exam route and device results. Runbook section 8', next='Owner decision; steps in OPS-RUNBOOK.md section 8. Not enabled'),
 'D3': dict(built='yes', evidence='Access isolation 15/15 and two-device 30/30 on staging; another account reading a review gets 404'),
 'D4': dict(built='yes', hardware='mac', evidence='Nightly box backup plus nightly encrypted (age) pull to the Mac via launchd, 14 sets kept; restore drill byte-identical (272 files) and served on the Mac. The age key has no second copy: owner should store one', next='Owner stores a copy of ~/.config/overlord-backup/age-key.txt'),
}
for r in R:
    if r['id'] in U: r.update(U[r['id']])
UPDATED = '2026-11-27'

# ---- Owner review, 26 November 2026 (evening): the owner's own words are the evidence; these rows are reopened ----
OWNER_26 = 'Owner review 26 Nov: only the MetaHuman older man (Walter) is at the detail wanted. '
U2 = {
 'C1': dict(visual='rejected (all but Walter)', evidence=OWNER_26 + 'Every other figure (NR, Natasha, the OB patient, the regional stand-in) is below that bar', next='Bring each cast member to Walter\'s level (his Unreal project on the 3080 is the reference), one at a time, with matched stills beside Walter'),
 'C2': dict(visual='rejected', evidence=OWNER_26 + 'Round 6 garments and motion are not accepted', next='Re-review against Walter\'s detail; fix the side-panel stretch and heel'),
 'C3': dict(visual='rejected', evidence=OWNER_26 + 'The student figures\' arms twitch, and the woman\'s scrub top is not correct', next='Find the arm twitch (retarget: twist bones, frame-to-frame joint flips, or the 64-bone rig mapping) and fix it at its cause; rebuild the women\'s scrub top against a real top (V-neck, set-in sleeves, chest pocket, side vents) and show it beside a reference photo'),
 'C7': dict(visual='rejected', evidence=OWNER_26 + 'The woman\'s scrub top is not correct', next='See C3'),
 'S4': dict(visual='rejected', evidence=OWNER_26 + 'The African American OB patient\'s arms are not correct; the spinal gown is not correct: a hospital gown has visible seams and two ties at the top of the back, which are untied for a spinal so the back is open. The owner notes that a spinal comes in a prepared kit and is not sure the steps are correct', next='(1) Rebuild the gown: seams, back opening with two neck ties, tied and untied states, open for the block. (2) Fix the OB patient\'s arms. (3) Rewrite the sterile set-up around opening the spinal kit; the full step list goes to faculty to confirm before students see it (docs/pilot/README.md lists the current steps)', faculty='awaiting: step sequence'),
}
for r in R:
    if r['id'] in U2: r.update(U2[r['id']])

# ---- 27 November 2026 (early): reconciled with the release candidate of 26 Nov 18:53 (07f8ce5) and tonight's work ----
RC27 = 'RC pilot-rc/20261127-0314 (57f477b): '
U3 = {
 'R1': dict(evidence='Re-checked 26 Nov night: still HTTP 200 without a login for a question bank (51,837 B) and an answer key (6,075 B). A .vercelignore that drops banks, keys, analysis/, docs/, legacy/ and ultrasound is ready on pilot/vercel-lockdown (9444364, on origin/main, not pushed). Private report: rights/SECURITY-2026-11-26.md', next='Owner turns on Vercel Deployment Protection for production or deletes the project; then the two URLs are re-checked'),
 'R2': dict(evidence='Committed once (fc1179b, 4 Apr) and present on origin/main and about 40 branches. The gateway answers 401 to it today, the same as a made-up key: it does not authenticate now, which is not proof it was revoked. Repo side done on pilot/integration (3d0f825): file untracked, .env* ignored, tools/secret_check.mjs and a pre-commit hook (the RC runs it: 2,509 files, none flagged). Value never printed or copied', next='Owner checks the AI Gateway key list and usage and deletes any key from about 4 Apr; history removal goes with R3'),
 'R3': dict(evidence='Still public (last push 18 Nov). History rewrite plan ready: REMEDIATION.md (b) with HISTORY_REMOVE_PATHS.txt (261 paths, includes scripts/.env.local)'),
 'J1': dict(built='yes', evidence=RC27 + 'two devices (pre-op work, character, record) 30/30; student path two devices with a conflict 29/29; tailnet two devices 9/9'),
 'J2': dict(built='yes', evidence=RC27 + 'access isolation (two accounts, signed-out surface, lockout); shared-computer and isolation checks in the two-device run'),
 'J3': dict(built='yes', evidence=RC27 + 'two devices 30/30 includes pre-op work following the student'),
 'J4': dict(built='yes', evidence='d4a983d: no dead ends at the bays. ' + RC27 + 'every scheduled patient at a bay, every button: 208/208 over 16 patients'),
 'J5': dict(built='yes', evidence='d4a983d (plunger wins the click); kit check race fixed on pilot/eng2. ' + RC27 + 'hand-held kit 17/17; hands 353/353'),
 'J6': dict(built='yes', evidence='d4a983d: the induction sheet is frozen when it closes; debrief consistency is checked in periop_check (cecac01). ' + RC27 + 'OR case 53/53'),
 'J7': dict(built='yes', visual='awaiting', evidence='3112186: first-visit card and controls. ' + RC27 + 'first visit 15/15'),
 'J9': dict(built='yes', evidence=RC27 + 'offline load 12/12 (building, workstation, chart and classic app load without internet)'),
 'J10': dict(built='yes', evidence='3112186 (checks exit non-zero); the RC decides by each check\'s own count, not its exit code (bffcc49). Three check faults found on the 26 Nov RCs were fixed at their cause, none by loosening: kit and journey were test races or fixtures, device-test was an app defect (pilot/eng2, merged e6cac31); look-drag check lacked an issued account and the health allowlist lacked the two new gate flags (7f30fa5)'),
 'S3': dict(built='yes', evidence='Exposure only, no physiology changed (pilot/eng2, merged e6cac31): the model already computes PaCO2 (ventilatorSystem.js) and EtCO2 = PaCO2 - 3; both now in the snapshot and the debrief, capnogram scale stops clipping, worked plots by tools/co2_plots.py, faculty questions in docs/pilot/CO2.md sections 5-6', next='Faculty choose the rule and the weight scaling in writing (V2)'),
 'C3': dict(evidence=OWNER_26 + 'Since then (pilot/animation 116e77e, pilot/mh-cast 73ecfbb, both unmerged review branches): arm twitch traced to three causes (hand_clear 12.2 deg, thigh_attach, runtime easing) and fixed at each, check 22/22 from 9/22; women\'s top rebuilt beside a reference photo (Wikimedia Scrubtop.JPG, CC BY-SA 3.0), cuff squares and drawstring fixed. Remaining: centre-front fold, hem flare, overhead stretch; overhead/kneel clips are static (no source take on the Mac)', next='Owner reviews the matched captures beside Walter; then the remaining top defects'),
 'C7': dict(evidence='See C3 (women\'s top draft on pilot/mh-cast 73ecfbb)'),
 'S4': dict(evidence=OWNER_26 + 'Since then (pilot/regional3): OB patient\'s forearms rest on the thighs; lateral pose rebuilt; only the stretcher top tilts and the rail lowers; kit-based draft in docs/pilot/faculty/spinal-kit-sequence.md (15 steps, each sourced and typed) kept behind a server-side reviewer gate (33/33, direct links and edited saves refused). Gown: first rebuild was a regression and was not merged; second rebuild in progress. Body is still a male stand-in, labelled on screen', faculty='awaiting: kit sequence (unreviewed)'),
}
for r in R:
    if r['id'] in U3: r.update(U3[r['id']])

HERE = os.path.dirname(os.path.abspath(__file__))
rooms_path = os.path.join(HERE, 'rooms.json')
ROOMS = json.load(open(rooms_path)) if os.path.exists(rooms_path) else []
json.dump({'updated': UPDATED, 'rows': R, 'rooms': ROOMS}, open(os.path.join(HERE, 'roadmap.json'), 'w'), indent=1, ensure_ascii=False)

def esc(s): return str(s).replace('|', '\\|').replace('\n', ' ')
out = ['# Pilot roadmap', '',
       'Generated from `docs/pilot/roadmap.py` (edit that file, then run it). Updated 27 November 2026 (release candidate pilot-rc/20261127-0314, commit 57f477b, 47/47 checks ok; the owner\'s visual review of 26 November is applied).',
       'Goal: a build that can be handed to a small group of students for a supervised pilot, on the current web platform, with the JavaScript physiology engine kept.',
       '', 'The five states are separate and are never combined: **built** (runs on the Mac), **hardware** (where it has really been run), **visual** (the owner\'s judgement), **faculty** (independent clinical review), **blocked**.',
       'Effort is a rough range in working days and excludes waiting for people. Two acceptance decisions belong to the owner alone: visual quality and readiness for student use.', '']
if ROOMS:
    out += ['## The eight locations', '', 'A room that opens, a control that responds and a complete learning activity are three different milestones.', '',
            '| Location | Opens | Controls respond | Complete activity | What a student can do today | Placeholder or missing |', '|---|---|---|---|---|---|']
    for r in ROOMS: out.append('| ' + ' | '.join(esc(r.get(k, '')) for k in ['name', 'opens', 'responds', 'complete', 'can', 'missing']) + ' |')
    out.append('')
area = None
for r in R:
    if r['area'] != area:
        area = r['area']; out += ['', f'## {area}', '', '| ID | Item | Built | Hardware | Visual | Faculty | Blocked | Evidence today | Depends on | Next action | Effort (days) | Acceptance test | Owner |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|']
    out.append('| ' + ' | '.join(esc(r[k]) for k in ['id', 'item', 'built', 'hardware', 'visual', 'faculty', 'blocked', 'evidence', 'depends', 'next', 'effort', 'accept', 'owner']) + ' |')
open(os.path.join(HERE, 'ROADMAP.md'), 'w').write('\n'.join(out) + '\n')
print(len(R), 'rows;', len(ROOMS), 'rooms')
