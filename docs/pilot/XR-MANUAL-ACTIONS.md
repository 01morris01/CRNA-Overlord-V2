# The eyes and the emergence by hand in XR (8 Dec 2026)

Branch `pilot/x2-manual`. **Emulated only**: every result here is from IWER's hands in `tools/xr_manual_check.py` and `tools/xr_full_case_check.py`. Nothing has been seen on a headset
(physical device: none); the owner has accepted nothing visually (none); faculty have reviewed nothing (none). The clinical content is unreviewed: the steps are the case's own
(`world/js/cases.js` ACTIONS and the emergence rubric, `carson-newman-anesthesia-emergence`), and every distance, radius and dwell below is an **engineering assumption, needs
faculty review**. No clinical rule, threshold, timer that completes a step, dose or score was added.

## The step table

Every step of the case's emerge group, the eye steps, and the handover-phase steps that touch the airway. "By hand" means a tracked-hand gesture on an object in the room calls the
same function the step's button calls (`C.act(id)`), exactly once.

| Step (action id) | Phase | In XR now | The hand action, or why it stays a button |
|---|---|---|---|
| Tape the eyes (`eyes`) | induce | **by hand** | Take a strip from the roll on the head plate (pinch), open the hand over a closed lid (within 3.5 cm of the lid's middle). One strip per lid; the second registers `eyes`. The strip that is drawn on the lid is `periop.js` `fitTape`'s own, fitted to the skin. |
| Agent off (`+agentoff`, `C.agentOffAt`) | emerge | **by hand (existed)** | The vaporizer dial is a hand thing since 28 Nov (`or_machine.js`); turning it to 0 calls `C.volatile(agent, 0)`, which sets `agentOffAt`. Asserted by `xr_manual_check.py` section 6. Not new code. |
| The surgeon is closing (`closing`) | emerge | stays a button | A spoken confirmation with the team (the `closing` line of `cases.js` belongs to the surgical-team work). No object. |
| Check the train of four (`tof`, `+tofchecked`) | induce / emerge | stays a button | No nerve stimulator exists in the room models; a reading is an observation of the engine, not a gesture. |
| Assess spontaneous breathing (`spont`) | emerge | stays a button | An observation (rate and tidal volume read from the engine). |
| Un-tape the eyes (`untape`) | emerge | **by hand** | Pinch the strip on a lid and pull the hand 5 cm away (the pinch must start on the strip: within 4 cm). Each strip comes off; the second registers `untape`. |
| Suction the oropharynx (`suctionop`) | emerge | **by hand** | Take the Yankauer from the head plate, bring its tip within 4 cm of the mouth and keep it there with the pinch closed for 1.0 s of frame time. Leaving the zone or opening the hand starts it again. The dwell only counts while the gesture is held; nothing completes it by itself. |
| Loosen the tube tape (`loosen`) | emerge | stays a button | No tape on the tube exists in the room (the `secure` step has no object either). Adding one was not in the brief. |
| Check the patient is haemodynamically stable (`reassess3`) | emerge | stays a button | A reading of the monitor, said aloud. |
| Ask the patient to open their eyes and squeeze (`commands`) | emerge | stays a button | A spoken command; the engine's reply is the observation. |
| Deflate the cuff (`cuffdown`) | emerge | **by hand** | The cuff syringe (`or_tube.js`, existing): take it, open it over the pilot balloon, press and hold. The let-down was already a hand action; it did not call the step. `or_emerge.js` registers `cuffdown` when the hold ends with the cuff down. |
| Extubate (`extubate`) | emerge | **by hand** | Grip the tube at its grip (pose mode, existing), cuff down, draw it back along its route: the depth at the teeth falls with the hand (the tube's own model), and once it is out past the lips the case's `extubate` runs and the engine extubates. With the cuff up the flat game's own refusal sentence is given. |
| Face mask oxygen on (`o2device`) | handover | **by hand** | The mask (existing thing) opened over the nose and mouth after the tube is out. |
| Check for airway obstruction (`obstruction`) | handover | stays a button | An observation. |
| Confirm stable for transfer (`stable`), Hand over (`handover`) | handover | stay buttons | Spoken. |
| Reversal drugs | (no step) | by syringe, existing | Neostigmine and sugammadex are on the drug cart's shelf (`C.shelf`); they are drawn up and pushed at the IV port with the existing syringe hand actions. The emergence rubric has no step for them, only `+tof90`. Not changed. |

## Added 11 December 2026 (`js/or_steps.js`, `js/or_tube.js` guided, `js/kit_drugs.js` clamp): EMULATED ONLY, not accepted, not faculty-reviewed

| Step (action id) | In XR now | The hand action |
|---|---|---|
| Open the mouth (`open`) | **by hand** | Pinch and hold at the chin (within 4 cm); the jaw opens to 0.85 in 0.35 s and to 1.25 as the pinch is drawn 3.5 cm away. Registered at 0.6. |
| Eyelash reflex (`lash`) | **by hand** | A pointing fingertip or a pinch within 1.8 cm of a lid. The finding is the case's own (engine status). |
| Insert the blade (`blade`) | **by hand, guided** | The blade's tip brought to the lips: it is carried to its seat and lifted at the speeds of "Do it for me". Out: hold the handle, draw back 8 cm. `?xrfree` restores the hand-mapped blade. |
| Pass the tube (`tube`) | **by hand, aim guided** | Depth follows the hand; the aim is held on the glottis while the blade is in. |
| Listen over the stomach (`epigastric`), both lungs (`breath`) | **by hand** | Stethoscope chest piece within 7.5 cm of the site during a breath. Registered only when the engine has the tube and a breath moving (see the three limits in `AURA-TEST.md`). |
| Chest rise (`chest`), misting (`mist`), end-tidal CO2 (`etco2`) | **by looking** | Head within 13 degrees of the target for 1.2 s during a breath. |
| Secure the tube (`secure`) | **by hand** | The tube's tape strip opened within 5 cm of the tube at the lips. |
| Flush the line (no step) | **by hand** | Roller clamp: a pinch or a fingertip toggles it. Closed, a push is held in the line. |

Every number above is an engineering assumption. What the stethoscope hears is decided from the airway model's tube position (`HEARD` in `js/or_steps.js`): needs faculty review.

## What was built

* `world/js/or_emerge.js`, a kit (`orEmerge`): the tape roll and strip, the two lids as places, the pinch-and-pull proxies, the Yankauer, the guard hooks, the record and a
  debrief list. The roll and the Yankauer are **made-up stand-ins** (no model of either exists in the repo; the suction set in the room is one fixed piece). Shown and usable only
  when `world.xrOn`; with it false nothing is drawn or usable and the flat page behaves as before.
* `world/js/or_tube.js`, four small edits (outside the brief's own list, named so the tube helper can merge them; each is one line): `moveTube` asks `kit.handOut.withdraw(cuffMl)` when
  a tube the engine has is drawn back (true: follow the hand, cuff down; a sentence: refuse with it; null: as in the flat game); the circuit rule of the same function is skipped when
  that is true; `leaveMouth` asks `kit.handOut.out()`; and `input.claim` measures a tube in the mouth from where the hand holds it (`gripOf`) as well as from its top end. `kit.handOut`
  answers only in XR (`world.xrOn`), so the flat game is as before.
* `world/js/main.js`, one line: the kit is mounted next to the ECG leads.
* `tools/xr_manual_drive.py` (the tracked-hand sequences), `tools/xr_manual_check.py` (guards), `tools/xr_full_case_check.py` (the continuous run now uses these hands).

## Guards

* A step done by hand is not done again: the step's button then gives the neutral line "already done by hand" and writes nothing (no second time stamp, no `again`).
  A step the hand did not do is untouched (flat behaviour).
* A hand action registers through `C.act` once: the kit refuses a step already in `C.done`.
* Brief pinch on a strip, a short pull (under 5 cm), a pinch that did not start on the strip, a wrist roll, a ray press on an unrelated panel row: nothing is registered.
* The strip must be opened within 3.5 cm of the lid; otherwise it goes back on the roll (a line says so).
* The tube leaves only past the teeth and the lips with the cuff down; a grip lost mid-withdrawal leaves the tube where it is.
* Nothing completes by time: the Yankauer's 1 s counts frame time only while the tip is in the zone and the pinch is closed.

## Recoverable errors (in `xr_full_case_check.py` and `xr_manual_check.py`)

1. **Strip dropped away from the lid** goes back to the roll and can be taken again.
2. **Tube drawn back with the cuff up**: the flat game has a sentence for an inflated cuff ("this build does not draw an inflated cuff back through the larynx"); it is given,
   the tube stays, the refusal is in the kit's record, and letting the cuff down first makes it possible. For an engine-held tube the flat game had no hand withdrawal at all
   (the button was the only way); the sentence is the flat game's own and no new block was invented.
3. **Grip lost mid-withdrawal** (tracking loss): the tube stays at its depth, a re-grab continues.

## Checks (all EMULATED: IWER 2.9.2 hands in a desktop Chrome; no headset)

* `tools/xr_manual_check.py` (guards; two cases, one browser each): **55 of 55** at the last run. Sections: 2 un-tape (brief pinch, short pull, wrist roll, ray press on an unrelated
  row, ray at the strip, then two pulls), 3 suction (tip far, tip in the mouth then opened early, tip held in the mouth, no second registration), 4 cuff (refused with the cuff up,
  syringe on the pilot balloon, let down), 5 extubation (follows the hand, tracking lost 1.8 s, re-grab, out past the lips, tube laid on its tray), 6 mask and dial, 7 eyes (strip
  from the roll, brief pinch, strip let go 5.5 cm off the lid and far from it, retaken, one lid, two lids), 8 the XR panel's ticks, the record and the debrief.
* `tools/xr_full_case_check.py` (one continuous run, the headset session never left): **78 of 78**, every stage ok. Stage 8 tapes the eyes by hand including a dropped strip; stage 14
  does the dial, the un-taping, the suction, a withdrawal refused with the cuff up, the cuff let down, the tube out by hand and the mask by hand; stage 15 reads the debrief.
* The step buttons for the steps that stay buttons are named in the run's FLAT-ONLY list.

## Findings that changed the build

* A pinch of the hand is not where the strip is drawn for the first frames (the game flies the object in from where the hand was). A peel therefore counts from the HAND's pinch
  point and only if the hand started on the strip (4 cm); the first version counted the drawing and completed an un-tape from a brief pinch (caught by the check).
* A tube drawn back out of reach of its own top end could not be gripped again (`or_tube.js` claim measured only to the tube's top end, 15 cm); a tube in the mouth is now claimed
  from where the hand holds it (`gripOf`), which the re-grab after a tracking loss needs.
* The engine's `capnogramPresent` is "minute ventilation above 0.3": it stays true after the tube is out in a patient who is breathing. What ends is the monitor's gas line
  (`mon.gas`, `cases.js` tick: a sealed mask or a connected circuit), so its capnogram trace is no longer drawn. The check asserts the monitor's gas line, the same as for the button.

## What is wrong or not verified

* Nothing here was seen on a headset (physical device: none), accepted by the owner (none) or reviewed by faculty (none).
* The roll and the Yankauer are made-up shapes; their places on the head plate, the 3.5 cm / 4 cm / 5 cm distances, the 1 s dwell and the 14 cm grip are guesses.
* The left and right lid names follow the figure's landmark names; whether they are the patient's own sides was not checked.
* The pictures from the emulated hands show a fixed hand shape (IWER), and the blue gloved arms are the existing `handshow.js` arms; the strip is a 4 x 2 cm sheet (since 9 Dec 2026 with a darker teal edge so that it shows against the glove; the roll has a core and a free end and the Yankauer a curved shaft, a bulb tip with side holes and a short tubing stub, built in code under 1,500 triangles each: `docs/pilot/XR-GRIPS.md`).
* The tube drawn out is laid on its tray when the hand opens; it is not shown going anywhere else. The circuit comes away with the tube: the flat game has no step for taking
  it off the tube and refuses to do it by hand ("not simulated here"), so the withdrawal does not need it off.
* Ray users (no tracked hands) cannot pull a strip or take the tube out; the step buttons still do it.

## Evidence

`~/Developer/crna-builds/overlord-pilot/review/x2-20261208/manual/` (about 32 MB): `xr-full-case-induction-to-debrief-left-eye-4x.mp4` (the continuous run of
`tools/xr_full_case_check.py`, the left eye of the emulated stereo frame, sped up 4 times: the eye tape at about 0:59 to 1:14 with the dropped strip, closing and the emergence at about 2:30 to 3:08, the debrief at the
end; 3.7 MB; the case clock itself ran at 8x for the surgery; it was recorded on the run before the last change, a change of what is drawn when not in a session, not of any
hand action: the second recording stopped at 7 minutes of 12 and was not used), `pictures-manual-check/` (close pictures from the operator's side of each hand action; names say what), `pictures-continuous-run/`,
`xr_manual.json`, `xr_full_case_continuous_run.json` and the logs.
