# CRNA Overlord pilot: project status, 8 December 2026 (updated 10 December: section 0)

Newest summary of the pilot. `docs/pilot/README.md` (26–27 Nov) and `PRODUCTION-ROADMAP.md` hold the older detail.

Visual work is **unaccepted** until the owner reviews it. Clinical content is **unreviewed** until faculty approve it. Walter remains the visual standard. Nothing in this file is described as working on a real headset: every XR result below comes from the IWER emulator.

---

## 0. Update, 12 December 2026: the rest of the second run's list (newest)

EMULATED ONLY. Nothing here has been seen in the glasses, accepted by the owner, or reviewed by faculty. The owner's words and the table of changes are in `AURA-TEST.md`, "The rest of the second run's list".

**Found:** the eyelids and the jaw were drawn along the un-tilted face whenever the head was tilted (three.js builds its morph texture once per geometry; `js/head_tilt.js` now disposes the geometry when the tilt has changed 1.5 degrees). This is why the eyes stayed open in the glasses once the head was in the sniffing position, and it put the open jaw off its line under the blade.

**Added (headset only):** mouth opened by a pinch at the chin; lash reflex by a fingertip; guided blade (seats itself, comes out when the hand draws back; `?xrfree` for the old free blade); tube aim held on the glottis with the depth on a sign; a sign over the chest with the case's last sentence; stethoscope with three sites, sounds and findings from the airway model; fogging on the tube; chest rise, misting and end-tidal CO2 registered by looking; tape for the tube; roller clamp on the line (a push stays in the line until it is open); with the blade out the airway model is not drawn round the tube and the mouth rests at 0.7.

**Limits (stated to the owner):** hand breaths through the tube are heard and seen but do not ventilate (the engine takes none); a tube in a bronchus or the oesophagus is not given to the engine, the stethoscope's findings there are this build's assumption; no inspired-agent value exists in the engine (end-tidal rises toward the dial only while fresh gas flows: measured 0 to 1.05% in 180 s at a 2% dial with 2 + 2 L/min, 0 with the flows at zero).

### Checks on this build (all EMULATED, Mac, IWER; none is a device result)

* New: `xr_owner3_check.py` 37 of 37; with `mainstem` 23 of 23 (tube left in the right main bronchus: breath sounds on the right only, nothing registered).
* Pass in full: xr_full_case 94, xr_seat 64, xr_manual 55, xr_larynx 16, lx_blade_teeth 26, xr_owner2 30, xr_drugs 33, xr_owner1 18, xr_hands 50, xr_check 49, xr_launch 12, xr_move 20, xr_room 38, xr_lod 12, xr_diag 42, hands 353, or_airway 209, or_machine 49, drug_flow 93, syringe_truth 15, periop 53.
* Fail, and failed the same on `f5e403c`: xr_grip 56 of 57 and xr_grips2 95 of 96 (finger wrap on the laryngoscope for a large hand, and on the Yankauer); or_team 69 of 70 (staff hands on tool handles; first run this round, rerun on `f5e403c` with the same result). Not rerun this round: or_ecg and or_monitors (flat page, failing since before `dec679f`).
* The older emulated checks set `__ovXrFree` (free blade, line clamp open) so that they test what they tested before; `xr_owner3_check.py` runs guided with the clamp closed.

## 0. Update, 11 December 2026, second run in the glasses

The owner ran staging `dec679f` for 24 minutes (log `KKX-808`). His words: "it works a lot better. I could draw up the drugs. However, it's still very laggy." He stopped at the tube: it could not be held or steered. This is a physical-device result; it is not visual acceptance and not faculty review.

Measured on the device: 10 to 16 frames a second; the page's own work about 40 ms of each 55 to 97 ms frame; 49 freezes over 0.8 s (longest 8.2 s), each one straight after a hand took hold of something. Cause of the freezes: the finger fit of `js/xr_grips.js` ran inside the frame (about 1 s on the Mac, 4 to 8 s on the glasses). 42 mg of propofol was delivered in the whole run, which is why the patient's eyes stayed open.

Changed in answer (emulated only, `tools/xr_owner2_check.py` 27 of 27; the table is in `docs/pilot/AURA-TEST.md`): the finger fit moved to a worker thread; the case starts by itself in a headset; at the port a pinch anywhere on a filled syringe pushes, the plunger follows the thumb, and the pinch drawn away takes it off; a thing let go within 22 cm of a place goes there; an injection port and a syringe tray at the head of the bed; the bag at the head of the bed, green; the cart's syringes 10 cm apart, restocked; a LABELS sign; the oxygen knob also works by lifting the hand; blood pressure is an 18 s cycle with sound; leads, probe, cuff and eye tape stay on until emergence; multisampling off in a headset; the picture-size step no longer judges across a freeze; the log splits each frame's time into parts.

`vendor/three@0.170.0.module.js` now carries a two-line local patch (marked in the file) so that a headset session can be drawn without multisampling. Stock three.js r170 has no switch for it.

Open from this run, not started: the mouth (opening by hand, doubled lips or teeth, tongue); guided laryngoscopy and a staged tube with a right-main-bronchus outcome; the tube's grip; the steps after the tube by hand (cuff, stylet, circuit, auscultation, misting, ventilator, flows, vaporizer); the lash reflex by touch; whether any of the frame-rate changes helped on the device.

### Checks on this build (all EMULATED, Mac, IWER; none is a device result)

Pass: xr_owner2 30/30, xr_owner1 18/18, xr_drugs 33/33, xr_hands 50/50, xr_check 49/49, xr_launch 12/12, xr_manual 55/55, xr_full_case 94/94, xr_move 20/20, xr_room 38/38, xr_seat 64/64, xr_larynx 16/16, xr_lod 12/12, xr_diag 42/42, hands 353/353, or_airway, or_machine 49/49, drug_flow 93/93, syringe_truth 15/15, periop 53/53.

Failing, and failing the same way on dec679f before this round (checked by running them on the stashed tree):
- or_ecg_check 28 of 52 and or_monitors_check 39 of 42: the FLAT phone page (taps on the leads, the probe and the cuff). Not the headset path. Not yet looked into.
- xr_grip_check 56 of 57 (laryngoscope wrap, large hand: ring and little fingertips 137 and 130 degrees round the handle, 140 asked) and xr_grips2_check 95 of 96 (suction wrap).

Changed in the checks this round, said plainly: the syringe thumb tolerance in xr_grips2_check went from 2.0 to 3.0 mm (the thumb fit on a moving plunger now comes back from a worker a few frames late: measured 2.6 mm); xr_check, xr_launch_check and xr_full_case_check now expect the clock to start by itself; xr_drugs_check expects four syringes on the cart in a headset and aims its ray 8 mm past the thumb rest instead of 30; xr_diag_check brings its pinch onto the target in two stages for the settings part.

Found by these checks and fixed before the commit: the frame cache of positions in js/hands.js is used in a headset only; the hand is drawn where it is tracked while a finger fit is still being worked out (it was drawn up to 18 cm away, on the instrument); the stand-in arms of the flat page no longer lift a connected syringe off the head-of-bed port in controller mode.

## 0-prev2. Update, 11 December 2026: the first run in the glasses

The owner ran the operating room in the glasses for the first time (staging `0f577e5`, log `BKR-114` in `C:\overlord-staging-data\xr-diag`, 11.5 minutes, closed session). His words: "We're actually going in the right direction." This is a physical-device result; it is not visual acceptance and not faculty review.

Measured on the device: 12.7 frames a second over the run (24 at first, 8 to 12 once the case ran), 117 interaction attempts of which 112 were logged as failed, hands lost for most of the session (one hand out of view), hands 1.5 to 2.0 m above the floor when pointing (the device's floor was wrong by roughly half a metre).

Changed in answer (emulated checks only, `tools/xr_owner1_check.py` 18 of 18; the table is in `docs/pilot/AURA-TEST.md`): the floor (automatic standing height, Set floor, Lower me, Raise me, saved); the drug cart laid out by itself with a sign; a pinch on nothing puts down what you hold; the reservoir bag stays on the machine; the oxygen knob is a ratchet; a press on the monitor takes a blood pressure; the pool's mirror is no longer drawn in the operating room; hidden rooms' textures are freed per room; the picture is drawn smaller when frames are long and that helps.

Still open from the run: the airway and emergency carts' drawers in the headset; setting things down on surfaces; taking things from further away; the simulation's slow motion below 20 frames a second; whether the frame rate on the device is now usable (needs the next run).

## 0-prev. Update, 10 December 2026

**Fourth round, same day (owner: movable screens by ray, legs that correspond with the game, movement with the XREAL puck).**
`world/js/xr.js`: panels are dragged by a held pinch on an empty part and stay where put; the game's position, facing and place follow
the head every frame; a non-hand source glides, turns and steps you (axes, press, or keys: which one the puck gives is unknown until a
device run). `tools/xr_move_check.py` EMULATED 20 of 20. Not seen on the glasses.

**Third round, same day: the owner's first run on the glasses.** PHYSICAL-DEVICE RESULT, as reported by the owner: the page showed as a
window, not as a room to stand in. The staging data holds no XR log from that evening, so no immersive session was started. Cause: the
entry was a small "Enter XR" chip behind a case started from flat panels. Changed (`world/js/xr.js` launch(), `world/app.webmanifest`,
`tools/xr_launch_check.py`): where an immersive session is offered, the page is one screen with one large button; one press starts a
closed (VR) session with the room drawn, and bay 1's patient is taken to the operating room as unplanned practice. EMULATED 12 of 12; not
seen on the glasses. Sign-in, the certificate warning and the first choice of character are still flat pages.

Emulated and flat-screen results only. Nothing here has been seen on a headset. Nothing is accepted by the owner. Clinical numbers are engineering
assumptions and need faculty review. Detail, pictures and method: `BLADE-IN-MOUTH.md` (10 December section) and
`~/Developer/crna-builds/overlord-pilot/review/x6-20261210/`.

Build: `pilot/integration` at the commit that contains this section. The Numbers page of the XR diagnostics shows the commit the server is running.

**Owner's report on the 9 December build:** fingers crossed; face and neck abnormal; blade through the jaw; reddish/pink teeth.

**What changed**

- The jaw is held to an opening the figure can show (31 to 34 mm; it was being run to 37 to 47 mm, 1.5 to 1.9 times the figure's own range).
- The lift now carries the lower jaw forward 12 mm instead of gaping it wider. The cord view by lift is unchanged.
- The "window" the throat is drawn through is only drawn for a viewer in front of the mouth. From the side it was a dark red disc standing out of the mouth.
- The fingers on the handle lie side by side. Each used to be solved alone and they fanned out and crossed.
- With a tracked hand, the head goes with the blade (up to 8 degrees, about the blade's tip) instead of the glove being left behind when the teeth stop the blade.
- The tube's depth at the teeth is read on the plane of the incisors as it now stands.

**Second round the same day** (owner on cd1a71c: "The neck looks deformed. The blade still isn't in the mouth", and the glasses' loading)

- Head tipped back 25 degrees, not 35, and the turn is taken in the upper half of the neck.
- The Macintosh blade is drawn at a size 3 length (118 mm, it was 147), so the base of the handle sits at the mouth.
- Glasses at home: `https://192.168.1.78:8811/world/` on the home Wi-Fi, accepting the certificate warning once (`AURA-TEST.md`). The
  Tailscale address is slow because Proton VPN on the 3080 forces Tailscale through a relay; nothing on the box was changed.
- The results below are of this second build. Limitation 4 is now 40 to 42 degrees (Miller 47 to 54); limitation 5's 60 mm is now about 30 mm.

**Checks on this build (Mac, emulated)**

| Check | Result |
|---|---|
| lx_blade_teeth_check | 26/26 (three assertions added) |
| lx_grade_check | 36/36 |
| or_airway_check | 209/209 |
| tube_align_probe | 20/20 |
| xr_seat_check | 64/64 (one assertion replaced by two) |
| xr_hands_check | 50/50 |
| xr_grip_check | 56/57: largest hand, ring and little fingertips 137 and 130 degrees round the handle (limit 140) |
| xr_larynx_check | 16/16 |
| xr_manual_check | 55/55 |
| xr_check | 50/50 |
| xr_full_case_check | 94/94 (the build before it: 93/94 once, the case panel 12% behind the surgeon, then 94/94) |
| xr_drugs_check | 33/33 |
| xr_room_check | 38/38 |
| or_machine_check | 49/49 |
| periop_check | 53/53 |
| hands_check (flat page) | 353/353 |
| or_team_check | 69/70: one surgeon finger off the scalpel in one sampled frame (known). On the build before it, one run of two also read no gate at the team's wait for tube confirmation |
| xr_grips2_check | 95/96: Yankauer suction, now medium and large hands (it was large only) |
| grip unit tests | 70/70 (three tolerances changed; listed in `BLADE-IN-MOUTH.md`) |

Not rerun: the full release run, the 3080 rerun, server unit tests (server code unchanged), xr_lod_check, xr_diag_check, effects_check, movement_check.

**Known limitations of this build**

1. Not seen on the Aura.
2. Past 8 degrees of head follow the teeth still stop the blade and the drawn glove leaves the real hand, about 3.5 mm for every degree refused.
3. With the head following the blade, the back of the head can lift off the pad or sink into it by up to about 2 cm.
4. The Macintosh handle stands at 43 to 45 degrees (Miller 53 to 60). "1 o'clock" is 60.
5. About 60 mm of blade is outside the mouth; from the side it reads as a long blade laid toward the chin. At full lift its tip is about 5 mm under the skin below the chin.
6. The upper gum of the figure's teeth is a pink band with no palate behind it and can be seen from the side with the mouth open. No tongue is drawn in the mouth from outside the window's cone while a blade is in.
7. Only the bay-1 patient was rendered and looked at. Hero (posable) figures are not posed.
8. Rocking back on the upper teeth is not read from a tracked hand.
9. Loading over the secure address is slow (relayed tailnet link). See `AURA-TEST.md`.
10. Yankauer grip on medium and large hands; laryngoscope grip wrap on the largest hand; team figures, garments and motion do not meet the Walter bar.
11. Faculty: the 12 mm forward carry of the jaw, the 8 degree head follow, the 31 to 34 mm opening, the head angles and pad height are all engineering assumptions.

---

## 0a. Update, 9 December 2026 (superseded where section 0 differs)

Emulated and flat-screen results only. Nothing here has been seen on a headset. Nothing is accepted by the owner. Clinical numbers are engineering
assumptions and need faculty review.

Build: `pilot/integration` at the commit that contains this section (after `f00c022` and `3d33df4`). Staging serves that commit once
`tools/ops/staging_deploy.sh` has been run on it; the Numbers page of the XR diagnostics shows the commit the server is running.

**What changed today** (detail in `BLADE-IN-MOUTH.md`)

- The patient's head is positioned: on a pad and extended when the laryngoscope is taken up. It was flat before.
- The laryngoscope is drawn between the teeth at every depth and lift tested (it was up to 20 mm through the lower teeth), and its handle stands
  41 to 43 degrees above the bed for the Macintosh, 50 to 60 for the Miller (it lay at 19 and 27).
- The lift carries the head with the blade. The teeth are a hard limit for a tracked hand: the blade stops there and the build says why.
- The left-hand grip is fixed thumb-up; it can no longer be drawn upside down.
- The small vitals strip sits under the teaching display while the blade is in the mouth (it covered a third of the display once the head was raised).
- The server answers "not changed" for files the browser already has and compresses what it sends.

**Checks on this build (Mac, emulated)**

| Check | Result |
|---|---|
| lx_blade_teeth_check (new) | 20/20 |
| lx_grade_check | 36/36 |
| or_airway_check | 209/209 |
| tube_align_probe | 20/20 |
| xr_seat_check | 63/63 |
| xr_grip_check | 57/57 |
| xr_hands_check | 50/50 |
| xr_larynx_check | 16/16 |
| xr_manual_check | 55/55 |
| xr_check | 50/50 |
| xr_full_case_check | 94/94 |
| xr_drugs_check | 33/33 |
| xr_room_check | 38/38 |
| or_machine_check | 49/49 |
| periop_check | 53/53 |
| hands_check (flat page) | 353/353 |
| or_team_check | 69/70: one surgeon ring finger 24 mm off the scalpel in one sampled frame (intermittent, known) |
| xr_grips2_check | 95/96: Yankauer suction, large hand, fingers 5 to 6 mm off the handle (known) |
| server unit tests | 97/97 |
| grip unit tests | 70/70 |

Not rerun today: the full release run, the 3080 rerun, xr_lod_check, xr_diag_check, effects_check, movement_check.

**Known limitations of this build**

1. Not seen on the Aura. Frame rate, pinch accuracy and whether the drawn hand sits on the real one are unknown.
2. With the blade seated, hold the handle more than a few degrees off the angle the mouth allows (about 2 to 6 degrees toward the lower teeth,
   5 to 10 toward the upper) and the drawn glove stays on the handle while your real hand is elsewhere: about 3.5 mm for every degree refused.
3. The Macintosh handle stands at 41 to 43 degrees, not the 60 degrees of "1 o'clock".
4. Rocking the handle back on the upper teeth is not read from a tracked hand.
5. The head pose is a bent surface with a foam block under it, not a modelled neck or head rest. Hero (posable) figures are not posed.
6. The patient's eyes are open in today's pictures. Measured: the lids close when the engine reports the patient unresponsive, about 30 seconds after the induction drugs; the test scripts put the blade in sooner than that. Whether the lids look right closed on the tilted head has not been looked at in a picture.
7. Loading over the secure address is slow because the tailnet link to the 3080 is relayed (0.43 MB/s measured). See `AURA-TEST.md`.
8. Yankauer grip on a large hand; one surgeon finger intermittently off the scalpel; team figures, garments and motion do not meet the Walter bar.
9. An unswept Macintosh blade now grades 3 where it graded 4 (a sliver of epiglottis shows beside the blade). Which is right is a faculty question.

---

## 1. Where everything is

| Thing | Location |
|---|---|
| Repository | GitHub `01morris01/CRNA-Overlord-V2` (public) |
| Pilot branch | `pilot/integration` (8 Dec: `6f4f363`; 9 Dec: see section 0) |
| XR work branch | `pilot/xr-integration` (same commit, merged) |
| Untouched | `main`, `overlord/integration` (original platform, kept for revert) |
| Staging | `http://192.168.1.78:8810` (home LAN), `https://3080-hub.tail9eadeb.ts.net:8811` (tailnet) — serving `6f4f363` |
| Live instance | 3080 ports 8800/8801, `39ea409` — not touched |
| Main worktree (Mac) | `~/Developer/omni-wt/overlord-next-pilot-integration` |
| Evidence | `~/Developer/crna-builds/overlord-pilot/review/` (`xr-20261206/…`, `handoff-20261204/…`) |
| Release reports | `~/Developer/crna-builds/overlord-pilot/ops/rc/<timestamp>/RC-REPORT.md` |
| 3080 check runner | `~/Developer/omni-delegate/bin/box-suite.sh <ref> [checks…]` |

---

## 2. The owner's current goal

> "I need you to get a full scenario running where I can run in an xr environment. With full working surgeons. I want to be able to move my arms in real like and make adjustments on the machine, tube a patient, pick up syringes and draw up my drugs, real physiology"

### What exists now (emulator only)

One continuous case can be run in XR with tracked hands:

| Part of the case | How it is done in XR |
|---|---|
| Begin case, time-out, gloves, BP | ray at the case panel |
| ECG leads (five), oximeter probe | by hand |
| Draw up propofol and rocuronium, label | by hand: pinch the plunger on the vial and pull |
| Mask on, preoxygenate | by hand or the step button |
| Push drugs at the IV port | by hand |
| Laryngoscope (left hand), tube (right hand) | by hand; the mask lifts when the blade comes to the mouth |
| Cuff, stylet, circuit | by hand |
| Ventilator mode and tidal volume | 3D ventilator panel in the room, poke or pinch |
| O2 knob, sevoflurane dial | wrist roll |
| Case clock speed (Pause, 1x–8x) | case panel in the room |
| Surgical team | three staff figures run a 12-phase timeline; stimulus rises at incision and drives the engine (HR 62 → 84 in the run) |
| End the case, debrief | panel in the room |

**Still step buttons only:** taping the eyes; all of emergence and extubation.
**Still flat-only:** page load, sign-in, walking to the bay, the Enter XR button.

Physiology is the existing JS engine in `crisis-sim/`; XR changes no engine behaviour.

### XREAL Aura facts (owner's device test, 7 Dec, test page only)

- Chrome 158, Adreno 831; immersive-ar and immersive-vr both start; 1920×1200 per eye.
- Hand tracking with finger joints works; **no squeeze events**; **no dom-overlay**; a stray third "controller or pointer" input appears.
- Nine-cube scene: 71 fps AR, 106 fps VR — so scene weight matters.

The game now: ignores the stray input while a hand is tracked, never needs squeeze, and needs no dom-overlay.

### Checks (Mac, emulated; 3080 rerun matched)

| Check | Result |
|---|---|
| xr_full_case_check | 65/65 |
| xr_check | 50/50 |
| xr_hands_check | 36/36 |
| xr_room_check | 38/38 |
| xr_larynx_check | 16/16 |
| xr_drugs_check | 33/33 |
| xr_lod_check | 5/5 |
| or_team_check | 17/17 |
| or_airway_check | 197/197 |
| or_machine_check | 49/49 |
| effects_check | 16/16 |
| movement_check | 55/55 |
| node unit tests | 351/351 |

A fresh data folder logs one harmless 401 console line that some checks count as one miss.

A full release run on `6f4f363` is in progress; its report will be in `ops/rc/`.

---

## 3. What is wrong or unverified

**Never tried on a device**
- Frame rate on the Aura. The OR draws ~1.3M triangles per frame (both eyes) after the syringe reduction; the anaesthesia machine alone is 160k.
- The 6 cm grab distance, 250 ms poke lock-out, and pinch thresholds (25/45 mm) are engineering assumptions.
- Whether pinches land where real fingers are.

**Visible defects**
- The glove hovers open-fingered over the laryngoscope handle; it does not close on it.
- Stand-in arm/wrist proportions (rejected by the owner earlier); hand does not grip the tube.
- Tube drawn ~28 mm short of the model tip; tube can pass through the tongue; mouth gape.
- Eye tape is plain.
- Surgical team figures are stiff with lumpy gowns; none meets the Walter bar.
- Room around the equipment is near-black in captures.
- Simplified far syringes show dark dots at the stopper up close.
- XR speed buttons are small.

**Labels**
- In a staged case, "ready" and "closing" set no surgical stimulus yet are labelled as changing the simulation. Predates the team work; needs a decision.

---

## 4. Decisions only the owner can make

1. Try a whole case on the Aura and report frame rate and pinch accuracy.
2. Whether MetaHuman arms/characters may be used (currently review-only, licence pending).
3. Identify the unknown python on 3080 ports 8890/8893 (port-scan check fails on it).
4. Start Prowlarr on the 3080 if it should run.
5. Repository public or private.
6. Drawn tube tip short vs moving the larynx.
7. Off-LAN access (D2): Funnel (A) or tailnet only (B). Currently off.
8. Labor patient skin/hair; OR lamp.
9. Visual acceptance of characters, garments, motion, spinal procedure.

## 5. Decisions for faculty

- Every clinical choice marked "needs faculty review" in code.
- The staged-case "ready"/"closing" labels (section 3).
- Sedation case (S2) is blocked — see `SEDATION-BLOCKER.md`.

---

## 5a. How to try it on the Aura

1. Open `https://3080-hub.tail9eadeb.ts.net:8811` in the Aura's browser (on the tailnet; the LAN `http://` address usually cannot start WebXR).
2. Sign in, walk to a bay, take the patient to the OR on the flat page.
3. Press **Enter XR**. Use the case panel in the room from there.
4. By hand: ECG leads and probe → draw up and label propofol and rocuronium → mask on → push at the IV port → laryngoscope left hand → tube right hand → cuff, stylet, circuit → ventilator panel → O2 knob and sevoflurane dial by wrist roll.
5. The surgical team runs its own timeline. **End the case** gives the debrief.

---

## 6. Next work

1. Owner's Aura test → fix what it shows (frame rate first).
2. Cut triangles further: anaesthesia machine, emergency/supply carts, staff LODs.
3. Hand closes on instruments (laryngoscope, tube).
4. Hand actions for eye tape and emergence/extubation.
5. Windows-only node test failures (path separators, CRLF, URL pathname) — mechanical.
6. Faculty review; owner visual review against Walter.

---

## 7. How work is done (binding rules)

- **Models:** Fable/Opus oversight only; every helper on Sonnet (or Haiku); mechanical work to OmniRoute/Ollama; never visual judgement to cheap models.
- **Machines:** long browser suites on the 3080 via `box-suite.sh`; node tests on the Mac.
- **Branches:** pilot branches may be pushed to GitHub; never `main` or `overlord/integration`; no Tailscale Funnel or public access.
- **Content:** never write "realistic", "photorealistic", "accepted" or "looks great"; no dose presets, thresholds, alarms or scoring without faculty; game rules are not NCE/NBCRNA rules.
- **Assets:** CLO, Fab and MetaHuman assets are review-only, git-ignored, never on the student server. No textbook folder.
- **3080:** never touch the live instance (8800/8801, `C:\overlord-next`, `C:\overlord-data`), `C:\overlord-staging*` by hand, scheduled tasks, JARVIS/Ollama/Sunshine ports or the firewall. Clear machine-wide `OVERLORD_*` variables for test runs.
- **Safeguards:** a refused step is recorded, not retried or delegated.
