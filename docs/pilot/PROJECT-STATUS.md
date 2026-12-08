# CRNA Overlord pilot: project status, 8 December 2026

Newest summary of the pilot. `docs/pilot/README.md` (26–27 Nov) and `PRODUCTION-ROADMAP.md` hold the older detail.

Visual work is **unaccepted** until the owner reviews it. Clinical content is **unreviewed** until faculty approve it. Walter remains the visual standard. Nothing in this file is described as working on a real headset: every XR result below comes from the IWER emulator.

---

## 1. Where everything is

| Thing | Location |
|---|---|
| Repository | GitHub `01morris01/CRNA-Overlord-V2` (public) |
| Pilot branch | `pilot/integration`, HEAD **`6f4f363`** |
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
