# CRNA Overlord: roadmap to production

Written 28 November 2026, after the owner's phone test of release candidate `pilot-rc/20261127-0314` (57f477b). That test was rejected ("bits and pieces with nothing to show"). This page is the single plan from here to a product students use. `ROADMAP.md` (58 rows) stays the detailed tracker; every row there is mapped to a phase below. The private task list (`~/Developer/crna-builds/overlord-pilot/TASKS.md`) holds evidence.

Words used here:
- **Built** means it runs.
- **Shown** means the owner has seen it working on a real device.
- **Accepted** means the owner said so in their own words.
- **Faculty-approved** means independent clinical sign-off.

Nothing is accepted or faculty-approved today.

---

## Where it stands, plainly

**What exists:**
- A single hospital floor: entrance, central court, pre-op holding, one OR, a regional room with one scan, labor, endoscopy, a gallery and a studio.
- A physiology engine that runs whole general anesthetics.
- Hands-on monitors and syringes; an MH drill; spinal and epidural cases; the CT exhibit; a plexus journey; a practice exam.
- Accounts, saves that follow a student between devices, and staging on the 3080.
- 47 automated checks.

**What the phone test showed:**
- The pieces don't add up to an experience.
- **OR:** you can't run the machine, there's no bag-mask, airway kit, drugs, emergency kit or machine check, and placing the monitors moves the student.
- **Pre-op:** the assessment and interview don't work, and nothing is graded.
- **Phone:** the panels overlap and hide the controls, and the OR runs at about 27 fps.
- **Exhibits:** weak, the anatomy labels fly at you and can't be zoomed, and the mirror doesn't work.
- **Regional:** one scan, nothing to practise.
- **Not built at all:** the campus, school, education centre and Sim Center that were agreed on 19 November.

**What can be shown today:** nothing end-to-end at the standard the owner wants. Phases 1 and 2 exist to change that first.

---

## Definition of production

Production means a nurse anesthesia program can put its students on this.

1. **Reach.** Students reach it from anywhere over HTTPS on a real domain. This means not depending on the home 3080 being awake, or else hosting that is monitored and backed up.
2. **Devices.** It works on a phone, an iPad and a laptop within the budgets in section 9, measured on real devices.
3. **The core journey works without help.** Arrive on campus, learn in the education centre, practise in the Sim Center, then in the hospital: pre-op assessment, OR case, debrief. Students get a grade they and faculty can see.
4. **Faculty approval.** Every clinical item a student is scored on is approved by faculty, with a version and a sign-off record.
5. **Rights.** Every asset, text and dataset is cleared: licence recorded, or replaced.
6. **Records.** Student records are protected. Roles cover student, faculty and admin. There is privacy handling suitable for education records (needs counsel: FERPA and the program's own policy), plus backups, restore, monitoring and a way to report problems.
7. **The owner accepts the look**, room by room and character by character.

---

## Phase 0: stop the exposure (owner, now)

| Item | Who | Gate |
|---|---|---|
| R1: Vercel site serves banks and answer keys without a login. Turn on protection or delete the project | Owner | Both URLs return 401, 404 or a redirect |
| R2: committed AI Gateway key. Check the key list and usage, and delete old keys | Owner | No key from about 4 April is listed |
| R3: repository public. Make it private; then a new clean repository (recommended) or a history rewrite | Owner decides, Claude executes | Repository private; 3080 pulls with a deploy key |

---

## Phase 1: the clinical core works on a phone (built; waiting for the owner's phone test)

Three workstreams, each on its own branch from `pilot/integration` (99969de). They are not merged until each has before/after evidence.

**Status, 29 Nov:** all three streams are merged into `pilot/integration` and on staging (http://192.168.1.78:8810/world/). Release candidate `pilot-rc/20261129-0003` (commit b6244f8): 50 of 50 checks ok, emulated phones only. The two RCs before it failed on layout clashes between the merged streams (the machine bar against the menu button, the monitor and the fingertip ring); those are fixed in da938f9 and b6244f8. Not yet done: the owner's repeat phone test, any physical-device result, visual acceptance, faculty review of the checkout, grading and checklists. Known defects carried into the test: plain machine model; most airway kit has no 3D model; the in-room monitor is soft; the patient is low detail from the head of the bed; on an upright phone Drugs and Emergency need a sideways swipe of the bar; the engine gives N2O no effect, FiO2 100% at any O2 flow and no mask leak.

| Stream | Branch | Covers (owner's findings) |
|---|---|---|
| Machine and equipment | `pilot/or-machine` | O2, air, N2O and agent controls that work by touch; vaporizer; O2 flush; a machine checkout based on the 2008 ASA pre-anesthesia checkout recommendations (each item labelled sourced, assumption or needs faculty); bag-mask for preoxygenation and manual ventilation; airway cart, drug cart and emergency cart in reach, with phone-sized pickers |
| Monitors and phone layout | `pilot/or-monitors` | Cuff and oximeter placement that never moves the player; sharp, readable vitals and waveforms, plus a full-screen monitor; no overlapping panels; every control at least 44 pt; the step panel visible; panels scroll inside themselves; OR frame rate; door lag; touch movement sensitivity |
| Pre-op redesign | `pilot/preop2` | Chart review, a scripted interview that works with no AI key, and a pre-anesthesia assessment form (ASA class, airway, NPO, risks, plan), saved and graded against the patient's own data, in the world's own visual style |

**Gate:**
- Each stream's checks are added to the release harness.
- A new release candidate passes them.
- The owner repeats the phone test, and the device-test steps "clinical", "heavy", "debrief", "save" and "resume" are answered "worked".
- **Known limit:** sedation with spontaneous breathing (S2) stays blocked by a safeguard. Bag-mask uses only what the engine already models.

### Phase 1b: the owner's retest of 1 December (not accepted)

The owner's words: "monitors aren't easy to read, moving during the sim makes you slide across the room. The menus aren't easy to navigate especially with the drugs, and I couldn't grab a stylet and intubate. Nor could I see an animation to bag mask on the ventilator. not stylet or tube. I couldn't manually grab the face mask, Switching off the and on the vent and see the bevel move. Look at simvanna."

What was found, and the work, in this order:

| # | Finding | Cause found | Work |
|---|---|---|---|
| R2 | Sliding across the room | In a case, a tap that missed a thing walked you up to 4 m; letting go coasted about 0.3 m | **Done (6ae35f4):** no walking on a missed tap in a case (you move with the panel's places, at once); walking stops within a step |
| R7 | No bellows moving when switching BAG/VENT | A bellows model with a volume morph was built on 13 Nov (`assets/models/machine/bellows.glb`) and never loaded | Load it on the workstation; on VENT it falls and rises with each of the engine's own breaths (its breath phase, I:E and measured tidal volume); on BAG it rests up |
| R5, R6 | No bag-mask animation; the face mask cannot be grabbed | The mask on the face is a code-made torus; the professional mask, reservoir bag and circuit models in `assets/models/airway/` (CC BY, Objaverse) were never wired in; bag and mask were buttons only | Take the real mask from the circuit, place it on a ring at the face (one hand on the mask), press and hold the bag to squeeze (how long you hold is the volume, as now); the bag empties and refills, the bellows/bag follow the engine |
| R4 | Cannot grab a stylet or tube and intubate | Intubation is step buttons only; no tube or stylet model | Hands-on sequence with the same grammar as the probe and syringe: stylet into the tube, laryngoscope to the mouth, tube to the mouth, stylet out, cuff, circuit to the tube; each step calls the case's existing actions. The tube with its cuff, pilot balloon and stylet is the project's own Blender model (`tools/props/airway/build_ett.py`, built 1 Dec at the owner's request; unaccepted until reviewed). The view through the laryngoscope stays undrawn until faculty and an anatomical reference approve it (AIRWAY.md) |
| R1 | Monitors not easy to read | The in-room screen is small on a phone; the full-screen view needs a tap that is not obvious | A vitals strip always on screen during a case (HR, SpO2, BP, EtCO2, RR) beside the free picture, plus the full-screen monitor one tap away from it |
| R3 | Menus hard, drugs worst | To be measured: taps and screens from "I want propofol" to "given" | A drug drawer of tiles (class, drug, dose presets) with the fewest taps, measured before and after |

SIMVANA Anesthesia (Quest VR) was studied from public sources only (its controls article, store page, a JNAE methods paper). What it suggests for a phone: one grammar for every object (take, place, squeeze, with how long or how hard you press setting the amount); screens you touch directly; a laser or menu only for menus; fine-motor steps (tape, detaching a syringe, mask off the circuit) as single taps because they were its users' pain points; moving between fixed places rather than walking (its learners reported nausea walking in the OR). Nothing of its art or content is used.

The owner's words on the first pictures of the ECG leads (1 Dec): "it looks like the mask and tubing is going through the patient or under them" and "The ECG leads are not on the patient but on top of the gown."

| Finding | Cause found | Work (branch `pilot/p1c-airfix`) |
|---|---|---|
| Mask and tubing through the patient | The mask waited at the patient's LEFT shoulder, 2.6 cm above the head plate and partly inside the shoulder; the machine is at the patient's right, so both limbs ran from there through the neck. The cuff's hose ran from the patient's left through the head to the monitor | The mask waits on the head plate at the patient's right, beside the crown, the circuit leaving away from the patient. The cuff's hose goes off the far edge and round the head end below the table's top. Measured by `tools/or_ecg_check.py` with `tools/fit_measure.js` |
| ECG leads on the gown | The patient figures have no skin under the gown: `tools/people/make_person.py` removes everything the cloth hides | A second file per adult figure, `assets/people/patients/<id>.chest.glb`, made from the same body by `tools/people/make_chest.py`: the chest's skin, the sheet drawn down to the waist, the gown folded down above it. Shown while the patient is on the table. Electrode sites are looked for on skin only, each pad laid on the plane of the skin under it and riding the breath; the wires are laid over the body, not stretched |

Decisions made in that work that are the owner's to keep or change: women's figures get a towel across the chest (an electrode site it would cover is moved clear of it, `world/js/body.js`); figures under 18 have no uncovered chest and keep the gown; the two lower-chest sites moved from the flank to the front of the lower ribs (still an AI's estimate, not reviewed by faculty). Not done then: the posable figure (p25) has its own gown and blanket and keeps them, so its electrodes are still drawn on cloth; there was no pillow under the head (see the next table).

The owner's instruction of 2 Dec on that work: "For the ECG work, resolve the reported 16 mm floating electrode, floating tube, skin mismatch, stiff towel, and missing head support. Verify electrode contact across the supported bodies and poses. Label estimated placement sites for clinical review."

| Finding | Cause found | Work (branch `pilot/p1d-ecgfit`) |
|---|---|---|
| Electrode rim up to 16 mm off the skin (measured again: up to 29 mm on women's figures) | The towel reached to 2 cm from the trunk's outline, so the chest electrode's place was pushed round onto the flank beside the arm, where the skin does not carry a flat pad; and every pad was a rigid disc on curved skin (3 to 5 mm at the rim even on good places) | The chest electrode is found where the chest wall turns from side to front and, where cloth covers that, moves toward the feet to just under the towel; a place must carry the whole pad on uncovered skin flat to 4 mm; the foam bends to the skin point by point and each point rides its own bit of chest (`world/js/body.js`, `world/js/or_ecg.js`). Measured on every adult figure by `tools/ecg_fit_sweep.py` with `tools/ecg_fit_measure.js` |
| Skin mismatch | One tone for the whole chest left a step along the neck opening and at the elbows; the chest had no relief picture and a different roughness. Separately, the surgical lamp is aimed at the upper chest and bleaches it: NOT changed here (level data), see the lamp test in the review folder | The chest's picture is made as the face's is, corrected point by point along both seams to the finished figure's own picture, with a relief picture and the same roughness (`tools/people/make_chest.py`) |
| Towel a stiff bib | A thin flat band inside the trunk's outline | A terry towel with thickness that lies on the body, bridges, reaches past the outline and hangs at the sides; its two lines follow the body's own marked breasts and the cover is measured for every woman's figure (`pp_cloth.laid_towel`; `towelCover` in each `<id>.chest.json` of the build's work folder) |
| No head support | None was made | A foam head support, the project's own model with assumed dimensions (`tools/props/room/build_head_support.py`), shaped in the game to the head where it lies: the head is not moved (`world/js/or_head.js`) |
| Places not labeled for review | | `docs/pilot/faculty/ecg-lead-placement.md` lists each place's rule as implemented, each marked "AI estimate, not reviewed"; the ringed places say "(estimated place)"; `docs/pilot/faculty/ecg-sites-review.png` |

Still not done: the posable figure (p25) keeps its gown and blanket in the operating room. What it needs: a folded-gown piece and a blanket with a finished upper edge from its own pipeline (`tools/people/hero/p25_08_gown.py`, `p25_09_blankets.py`; under the gown the blanket's edge is ragged), its arms at its sides in the flat pose (the hands rest on the belly where two electrodes go), an RL place among its landmarks (it has RA, LA, LL, V5 only), and `world/js/body.js` reading a skinned figure (it skips one today). The six figures under 18 keep the gown.

**Gate:** as Phase 1, plus the owner's retest of these six points.

### XR track: the operating room on the owner's XREAL AURA glasses (asked 1 Dec; first WebXR mode built 1 Dec, emulated only, not yet on the device)

The AURA runs Android XR with Chrome (reported with WebXR at Google I/O 2026; **to be confirmed on the owner's own unit**: nothing below has been seen on it). Two routes:

| Route | What it is | Cost | Recommendation |
|---|---|---|---|
| A. WebXR in Chrome | The same three.js world opens an immersive session (`renderer.xr`); installed from Chrome as a web app, so it has an icon and opens without the address bar | Small: one code base, the same server, the same checks | **First, and now built as far as an emulator can take it.** The device test says whether it runs at all |
| B. Native Android XR app | A Unity or Jetpack XR rebuild | Large: a second code base; the Unity repo (`crna-sim-unity`) is unfinished | Only if route A fails on the device or the store listing matters |

**What exists (branch `pilot/p1c-xr`).**

- `world/js/xr.js` (`mountXR`, one line in `main.js`). It asks the browser which immersive sessions it offers. Where neither `immersive-ar` nor `immersive-vr` is offered (every phone, tablet and computer the pilot has used so far) nothing is shown and nothing changes. Where one is, there is one **Enter XR** button: a row in the menu and a chip in the case panel. It opens a card: see-through (AR) or closed (VR) when both are offered, AR first; room shown or hidden; your own height or standing height.
- Asked for as optional, each allowed to be refused: `local-floor` (without it: the `local` space, eyes put at standing height), `hand-tracking`, `dom-overlay` (root `#world`).
- You stand where the game had you, at 1:1 scale; your real head looks round and leans. No walking by stick. In a case the five places (Head of bed, Monitor, Machine, Bedside, Door) are discs on the floor and buttons on the panel: point and select to stand there, at once, no glide.
- **AR draws no sky, and by default no walls, floor or ceiling** (the switch is on the card; in VR the room is drawn by default). Chosen because a drawn room on see-through glasses covers the real room, and on additive lenses its dark surfaces would be clear anyway. The patient, table, machine, monitor and equipment of the room you are in are always drawn; other rooms' furniture is not.
- Pointing is the game's own: each controller's or hand's ray is handed to `js/hands.js`, which decides what it is on as it does for a mouse. Select (trigger or pinch) is a click; held, it is a hold (bag, plunger, flush) or, swept sideways, a turn (knobs: one step per 2.6 degrees). What you take rides on that hand. Squeeze, or "Put it back" on the panel, returns it. Reach is measured from your real head, so leaning over the table counts.
- In the room, because a headset does not show the page's panels: the vital signs above the patient monitor and a small copy on the left wrist (low in view when no left hand is tracked), with the vitals strip's own values and gating (a channel is blank until its sensor is on); the case panel 1.2 m from where you stand (patient, clock, last line said, places, what is in your hand, the step list, Leave XR). The step list is read from the page's own panel and a select on a row presses that row's button on the page. Step text is 25.8 mm tall, 1.23 degrees at 1.2 m; the smallest text 0.90 degrees.
- `xr.hand('left' | 'right')` gives other code each hand's ray, grip pose, select state and finger joints in the room's coordinates (for the laryngoscope and tube by hand, later).
- `world/xr-test.html`: the page for the first device test (below). Linked from nowhere; it signs in to nothing and sends nothing.
- Additive changes outside `xr.js`: `hands.js` (`aim`, `pointed`, `rayDown`, `rayUp`, `carry`, `marks`, `tip`; the 2D path untouched), `institute.js` (`xrLoop`: the session's frames drive the building's loop while it runs), `periop.js` (`viewSpot`, `views`, `place`).

**Emulated only.** `tools/xr_check.py` (49 lines, in the release harness) runs all of this against Meta's IWER emulator injected into the test's own browser page (never served to students): a full device (both views, floor, hands), a bare one (VR only, no floor, no hand tracking) and no device at all. It shows the code path is right against a faithful WebXR API. It shows nothing about the AURA. The emulator drew about 40 frames a second in the operating room on this Mac; that number means nothing for the glasses.

**Not in XR in this pass** (each is a flat panel of the page; opened from XR it is closed again and the room's panel says so): the drug drawer and the machine-and-carts sheet (so no drugs can be drawn up or given in XR), the "In reach" row, typing and speech (so a case run from memory), the full-screen monitor, the minus and plus on a knob's tip, "End the case", settings, bringing a patient in from the bay, and every station outside a case. (The clock can be started from the room's panel, with the step list.) When a case ends, the session ends itself so the page can show the debrief. The two-handed syringe task and the bag in the hand are drawn in front of your eyes, as on a screen, not on your hands. The laryngoscope and tube are still ray-and-select, not held in the hand.

**The device test, in order (needs the glasses in hand).**

1. Put the glasses' Chrome on the staging address over HTTPS (WebXR needs a secure address: the tailnet name `https://3080-hub.tail9eadeb.ts.net:8811`, so the puck must be on the tailnet, or a certificate the device trusts on the LAN).
2. Open `/world/xr-test.html`. Read section 1 (secure address, WebXR, which views). If WebXR or both views say No, stop: copy the text and send it.
3. Press each test that is offered (30 seconds each). While it runs: look round, show each hand and pinch, aim at a cube and select with whatever pointer there is. Then **Copy results** and send the text. It carries the frame rate of a nine-cube scene, the features granted, the reference spaces, every hand or controller seen with its profile, and the selects it saw.
4. Only then the game: sign in, bring a patient into the operating room and start the case on the flat page, press **Enter XR**. Say what you see for each of: does it start; are you at the head of the bed at the right height; is the patient the right size; can you read the step panel and the vitals; does pointing at the oximeter probe ring it and name it; does a pinch or trigger pick it up; do the floor discs move you; does Leave XR bring the page back.

**Only the device can answer** (nothing here is assumed): whether Chrome on the AURA has `navigator.xr`; whether it offers `immersive-ar`, `immersive-vr` or both; whether hands reach the web, as tracked hands with a ray or as a pointer that exists only during a pinch (then nothing can be ringed before the select, and holds may start late), or only the puck's pointer; which hand profiles; whether `local-floor` is granted and the floor height is right; the blend mode (additive lenses: black is clear, so dark instruments and dark hair may vanish and the panels' dark glass will not show); the field of view (the case panel is 41 by 29 degrees at 1.2 m and sits 38 degrees to the side: it may need to be smaller or nearer the middle); whether 1.23 degree text is readable through the lenses; the frame rate in the operating room (the room draws the scene a second time per eye for clear plastic at High quality; Low avoids it) and whether the device's GPU needs the lower setting forced in XR; whether the wrist copy of the vitals is comfortable; whether real-size discs on the real floor line up with it; heat and battery over a twenty-minute case.

## Phase 2: one complete slice worth showing

One patient, end to end, polished on the phone. Walk in, then pre-op (chart, interview, graded assessment), then OR (machine check, monitors, preoxygenate with the bag-mask, induce, airway, maintain, emerge), then debrief with a grade, then the grade saved to the record.

- Everything on this path meets the owner's visual bar or is clearly marked as a stand-in.
- Characters on the path are the best available (Walter as the patient).
- The patient renders at high detail in the OR (owner: "the patient isn't high definition").
- **Gate:** the owner records the slice on the phone and accepts it in their own words. **This is the first thing to show anyone.**

## Phase 3: the world (campus, school, education centre, Sim Center, hospital)

The layout agreed on 19 November: the **campus is the school**, the **tower is the hospital**, and a separate **Sim Center** is for preparation and skills. The governing brief is a realistic, photographed-building quality, using professional assets rather than code-generated ones.

| Place | What it must hold | Today |
|---|---|---|
| Campus grounds and arrival | Merriwether University arrival, wayfinding, a map, the crest (C8, awaiting approval) | Not built |
| School of Nurse Anesthesia building | Lecture hall, classrooms, faculty offices, student lounge and lockers (wardrobe and earned scrubs, P4), testing room for the practice exam (P2) | Not built; progression logic only (P1) |
| Education centre | Anatomy exhibits you can walk up to, **zoom into and rotate**, with nerves traced; labels anchored to the structure, fading with distance and never flying at the viewer; the CT exhibit; the plexus journey; pharmacology and physiology exhibits; a working mirror (character view) | Gallery and entrance anatomy exist; owner rejected them (rows 19–21) |
| Sim Center | Task-trainer rooms: airway (mask, LMA, intubation), IV and arterial line, a **regional scanning lab** (Phase 4), machine-checkout station, crisis drill room (MH exists), debrief room | Not built; the 19 Nov analysis says there are enough activities for a four-room building, not yet a full skills centre |
| Hospital tower | Pre-op holding, OR suites, PACU, labor and delivery, endoscopy, block room | Single floor exists; rooms are thin |

**Steps:**
1. Floor plans and a walk-through layout, approved by the owner before any build.
2. Source professional building and interior assets, with licences recorded.
3. Build one building at a time.
4. Run performance budgets per building on the phone.
5. The owner accepts each building.

## Phase 4: regional anesthesia lab

The owner's words: a place where you can fully scan, look at the image and practise regional techniques.

- **Interactive ultrasound (S7).** The probe pose on the body drives the image: a slice of a licensed volume or a validated simulation. Tilt, rotate and slide change the view, and the probe and screen markers agree. Depth, gain and freeze are available. Labels can be switched on and off.
- **Blocks.**
  - Peripheral blocks: interscalene, supraclavicular, femoral, adductor canal and others, each with its own sonoanatomy.
  - Neuraxial: spinal and epidural, with the kit (S4, the faculty packet exists).
- **Needle work.** In-plane and out-of-plane, a visible shaft and tip, spread of the local anaesthetic, and recorded technique.
- **Gate:** faculty check image orientation and every scored step (S7, S4). The owner accepts the room.
- **Dependency:** a licence for the ultrasound data (R9).

## Phase 5: characters

These are C1–C11: every cast member brought to Walter's level, one at a time, beside Walter.
- the second identity (C4, needs the owner's Epic sign-in);
- scrubs fitted to the chosen body (C3, C7);
- the character creator with real independent customisation (C9);
- the approved look rolled out to the player, staff and 56 patients (C10);
- device performance (C11).

The gown and OB patient fixes are tracked under S4. Natasha's skin and hair are the current gap.

## Phase 6: clinical content and faculty review

- A faculty packet for every scored case, with version and sign-off (V1).
- MH scoring (S1); CO2 rule (S3, V2); paediatric lines (S5).
- Engine defects from the trace (S9); "recorded, not simulated" labels (S8).
- A crisis library beyond MH: anaphylaxis, LAST, high spinal, difficult airway, hemorrhage and others, each faculty-approved.
- **Question bank** (P3): original items mapped to objectives, used only once approved.
- **Rubrics:** program rubrics and mock charts need permission or replacement (R4, R5); existing banks stay out (R6).
- **Narration and voice:** the ElevenLabs plan (R11); narration that actually plays on the phone (not heard in the 28 Nov test).
- **AI interview and Booth** (J8): the owner decides whether they're in; the pages must say what is on.
- **Sedation (S2):** blocked by a safeguard. It needs a person or another model, and the boundary is recorded in `SEDATION-BLOCKER.md`.

## Phase 7: platform and operations for production

| Need | Today | To do |
|---|---|---|
| Hosting | Home 3080, LAN and tailnet only; Funnel off (D2) | Decide: managed hosting (recommended for production) or a hardened home box with uptime monitoring. Domain and TLS |
| Accounts | Usernames and passwords issued by script; registration closed | Program roster import or SSO, password reset, roles (student, faculty, admin) |
| Faculty view | None | Cohort dashboard, each student's grades and debriefs, export |
| Privacy | Saves on the box, encrypted off-box backup (D4) | Privacy notice, data retention, education-records handling (needs counsel), deletion on request |
| Rights | Credits shown (R8); licences researched (R10–R12) | Every asset licence recorded; MetaHuman browser delivery answered by Epic (R10) or replaced |
| Reliability | Release harness (47 checks), rollback drill, backups | CI on every commit; error reporting from the browser; uptime alerts; a support address |
| Accessibility | Not audited | WCAG 2.1 AA pass on the 2D pages; captions for narration; control alternatives |
| Repository | Public, history holds a key (R2, R3) | Phase 0, then a clean private repository with the deploy pointed at it (F2, F3) |

## Phase 8: pilot, then launch

1. A **supervised pilot** with a small cohort on the accepted slice and world, with faculty-approved content only. Feedback goes into the tracker.
2. Fix what the pilot finds, then a release candidate on the exact build (D5).
3. **Launch** when every item in the definition of production is met. The owner decides.

---

## 9. Budgets every release is measured against

These are **engineering targets**, to be confirmed by the owner.

| Measure | Phone (reference: owner's iPhone) | iPad | Laptop |
|---|---|---|---|
| Sign-in to first room | ≤ 15 s (28 Nov: 56 s) | ≤ 10 s | ≤ 8 s |
| First download | ≤ 25 MB (28 Nov: 49 MB) | ≤ 40 MB | ≤ 60 MB |
| Sustained frame rate, heaviest room | ≥ 30 fps, p95 ≤ 50 ms (28 Nov OR: 26.7 fps, p95 80 ms) | ≥ 45 fps | ≥ 60 fps |
| Controls | None overlapping, all ≥ 44 pt, inside the safe area (28 Nov: failed) | same | same |
| Text on monitors | Readable without zoom at arm's length; full-screen view available | same | same |

## 10. Decisions only the owner can make

- Phase 0 (R1–R3).
- Hosting choice for production.
- Whether AI interview and Booth are in (J8).
- Crest (C8); CMU clip download; Epic inquiry and sign-in (R10, C4).
- Fab and ElevenLabs confirmations (R10, R11).
- Rubric and chart permission (R4, R5).
- Acceptance of each slice, building and character.

## 11. Order of work

1. **Now:** Phase 0 (owner) and Phase 1 (built and on staging; waiting for the owner's repeat phone test).
2. Phase 2, the slice to show.
3. Phase 3, the world. The layout goes to the owner before any build.
4. Phase 4, the regional lab, alongside Phase 3's Sim Center.
5. Phases 5 and 6 continue alongside, gated by owner and faculty review.
6. Phase 7 starts once hosting is decided. Phase 8 comes last.

## Mapping of ROADMAP.md rows

| Phase | Rows |
|---|---|
| 0 | R1, R2, R3 |
| 1 | J4, J7, J8 (honest labels), S8, D1 |
| 2 | J1–J6, J9, J10, D5 |
| 3 | P1, P2, P4, C8, row 19–21 and 24 findings |
| 4 | S4, S7, R9 |
| 5 | C1–C11 |
| 6 | S1, S2, S3, S5, S9, P3, V1, V2, R4, R5, R6, R11, R12 |
| 7 | R7, R8, R10, F1–F4, D2, D3, D4 |
| Closed | X1 (Roblox, not pursued) |
