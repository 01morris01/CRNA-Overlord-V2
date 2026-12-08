# The surgical team: what each person does, phase by phase

> **Status.** Engineering design for the operating-room team in `world/js/or_team.js` / `or_team_data.js` / `cases.js`. Every number, every step of the operation and every duration below is an **engineering assumption and needs faculty review** unless a source is named. Nothing here is accepted by the owner, reviewed by faculty, or tested on a headset: all results are an **emulated** Chrome window and the IWER emulator. Nothing here adds a threshold, alarm or score; the team reacts to the case's *state* (ready said, tube confirmed, pause asked), never to the patient's physiology.

The three figures are Microsoft Rocketbox bodies (MIT) in code-made gowns and gloves; the tools are boxes and cylinders made in code. They are stand-ins. **Walter, the one character that meets the owner's detail bar, remains the visual target for each of the three figures** (see 'Visual pass').

## 1. The case and where the steps come from

The case is a **laparoscopic umbilical hernia repair with mesh** (the bay panel's text for the pilot patient p69, `data/pilot-original/patients/p69.json`: "Laparoscopic umbilical hernia repair with mesh"; chart indication: enlarging 3 cm reducible umbilical hernia).

What the repository holds about laparoscopy is a handful of facts for a *cholecystectomy* case, in `docs/case-clinical-sourcing.md` (sourced there to DOC-A Case 07): pneumoperitoneum is started with CO2 insufflation, standard insufflation pressure 15 mmHg, above 20 mmHg risks haemodynamic compromise; Trendelenburg plus pneumoperitoneum affects cuff pressure and tube depth. **None of that is simulated in this room** (the engine has no pneumoperitoneum term here; the room's team neither starts nor stops it). The repository holds no sequence of surgical steps for a hernia repair. Therefore **the sequence below (umbilical entry, working ports, laparoscope, graspers, mesh, needle driver, closure, dressing) is an engineering assumption laid over the existing 12-phase timeline; it needs faculty review**, and the phase names in the timeline (exposure, dissection, ...) are the original generic ones.

## 1b. Where the field is and where people stand (11 Dec revision)

- **The field is the umbilicus of the patient on the table**: the figure's own sternal-notch landmark plus 0.42 m toward the feet (`UMB_BELOW_NOTCH`; engineering assumption, needs faculty/anatomy review). The three ports are the umbilical one and two working ports within 6 cm of it (right 5.8 cm, left 5 cm). `or_team_check` computes the umbilicus independently and compares.
- **The drape** now covers the lower torso and the legs, from an edge 6 cm past the lowest ECG lead site, with a fenestration (0.20 m across, 0.16 m along) centred on the umbilicus. The chest, the airway end and the lead sites stay clear (an ether-screen edge at the upper chest is the convention; engineering assumption, needs faculty review). The patient's arms lie at the sides and the cloth drapes over them. The drape fades in over the first 45 s of its phase.
- **People (9 Dec revision):** the **IV is in the patient's right arm** (`kit_drugs.js`: "IV port, right antecubital"), 0.13 m above the umbilicus and 0.25 m to the patient's right, and the student stands there to push drugs. So the **surgeon stands on the patient's LEFT** (the non-IV side) at the table's edge, 0.10 m below the umbilicus, squared to the table, hips 2 cm or more clear of the table's own top (checked against the table's slabs in its own frame: the room yaws the table 7.5 degrees, and the axis-aligned box of it was 12 cm too wide at each side, which is why he used to stand 0.72 m out with straight arms). The **scrub nurse (assistant, holds the scope) stands on the patient's right**, 0.32 m below the umbilicus, below the IV arm. For a laparoscopic umbilical hernia the operator commonly stands opposite the monitor: **engineering assumption, needs faculty review**; the laparoscopy monitor is therefore a screen on a stand at the patient's right and foot-ward (made in code), across from him. The circulating nurse works at three places: the count sheet (A), beside the room's ceiling pendant (B, taken to carry the insufflator, unverified; her head is kept 15 cm or more clear of the pendant's bounding box) and the back table (C), and walks between them with alternating foot steps.
- **The "Bedside" place** (`periop.js` `viewSpot('side')`, the case panel's fourth button, key 4) used to stand 0.82 m to the patient's left at chest level plus 0.25 m, which is now the surgeon's place. It now stands 0.82 m to the patient's **right** (the IV arm's side), 0.1 m below the chest landmark instead of 0.25 m, and still looks at the chest. `movement_check` checks it sees the chest and "the near hand"; the near hand is now the patient's right hand (the IV arm). Reason: from the left, the surgeon's shoulder is between any viewpoint and the patient's left hand.
- **Working ports** are one a little below and one a little above the umbilicus (5.7 cm each) so the two handles, which lean toward the surgeon with their handles splayed, do not cross.
- **Posture:** each hand holding a tool is placed where a bent arm holds it (about 0.38 m ahead of the shoulder, 0.18 m below it, a little toward the middle); the tool then lies on the line from its port (or skin point) to that place, which sets its lean and how deep it is in. The spine leans about 12 degrees (taken low in the back), the clavicles are held to the torso (in this rig they are the neck's children and used to turn with the head), the elbow pole points down and slightly back.
- **Hands:** each hand's frame (fingers, palm normal, knuckle line), every finger's curl axis and a synthesised fingertip come from the rig's bind pose (see `rigHand` in `or_team.js`); fingers close until the fingertips touch the handle. A hand on the drape lies on its surface, the palm along the cloth.
- **Drape:** the cloth now lies on the patient's own surface (before, the patient was still hidden when it was built, so it was flat at the table's height and hands were measured against that).
- **Circulating nurse by phase:** handover, time-out, draping, closing from 60 s, dressing, done: at A with the count sheet (clipboard, left hand) and a pen (right hand) writing; prep: at the back table C opening the supply pack (the flap lifts over 40 s); incision to closing: at B, clipboard in the left hand, right hand on the pendant's controls.

## 2. How the team is driven: state first, clock second

The timeline's own clock (`C.surgery.t`, *operating time*) advances with the case clock, so it follows 1x to 8x speed and stops when the clock is paused. It **also stops** (it is not reset) when the team is *held*:

| Held because | Mode | Team does | Engine |
|---|---|---|---|
| `ready` not yet said (induction not finished, or not announced) | `wait` | waiting stance: hands up at the chest (sterile), tools on the tray, slow look-about; an occasional neutral prompt (first after 480 s of case time, then every 360 s: "We are here whenever you are ready." / "Take the time you need." / "Nothing is needed from you yet.") | no stimulus |
| the next phase needs the tube confirmed and it is not (gates: before prep at 45 s, before incision at 200 s) | `gated` | the same waiting stance; asks once, neutrally ("We will wait for the tube position to be confirmed before we prep." / "Has the tube position been confirmed? We will wait."), repeats only after 240 s | stimulus stays as it was (0 before incision) |
| the learner pressed `Ask the surgeon to pause` | `paused` | goes to the safe point: surgeon says "Pausing. Tell me when you want us to continue."; tools go back on the tray, hands to the chest; the learner's `Tell the surgeon to continue` ends it ("Continuing.") | stimulus ramps down to 0.1 over 10 s, and back to the table's level over 15 s on continue |
| the case clock is paused (the panel's Pause, leaving the room, a stalled frame) | `frozen` | every figure and tool stops exactly where it is, mid-action, and goes on from there | none (the clock is stopped) |

"Tube confirmed" (`C.airwayConfirmed`) means: the engine has the tube in (`airwayDevice === 'intubated'`) **and** the learner has done at least one position check (end-tidal CO2, chest, breath sounds, epigastrium, misting) or secured the tube. It is a condition for the *team's waiting*, never a rule on the learner: every action is still accepted. A `closing` step jumps the timeline to its closing phase regardless (it does not pass through the gates).

### What happens if...

1. **Induction is delayed.** The learner has not pressed `ready`. The timeline is off; the figures stand in the waiting stance (breathing, weight shifts, looking about, the scrub nurse touching her tray); after 480 s of case time one of them says a neutral line, and again every 360 s. No stimulus, no pressure rule, nothing is scored. (a engine: none; b recorded: the line is in the say log; c visual: the stance.)
2. **The airway is unresolved.** If the tube is not confirmed when the clock reaches 45 s (prep) the clock stops at 44.99 s; the scrub nurse says her line once; nothing is prepped or draped, the stimulus stays 0. If it becomes unresolved again before 200 s the clock stops at 199.99 s, with the drape up, the surgeon asks and waits. Confirming the tube lets the clock run on from where it stopped. (a: none while waiting; the ramp begins at incision. b: the question is in the say log. c: the waiting stance.)
3. **The case is paused (clock).** Everything freezes mid-action, including tools in hands; on resume the hands move on from where they were. (a: none. b: none. c: freeze.)
4. **The learner asks for a pause in surgery.** `Ask the surgeon to pause` (a case-panel button in the *Maintain* phase and a typed phrase such as "ask the surgeon to pause") holds the operating clock at its value, the team goes to the safe point, and the engine is handed a stimulus ramping down to 0.1 (`setSurgicalStimulus`, steps of 0.05, the only engine call). `Tell the surgeon to continue` ramps it back to the table's value for the held operating time. Before the incision, or when the operation is staged, it changes nothing in the engine and is recorded. Label: **simulated after incision, engineering assumption, needs faculty review**.

## 3. The timeline (the table the code runs; this table is compared with the data file by `tools/or_team_check.py`)

| # | phase | at (s) | stimulus | ramp (s) | label |
|---|---|---|---|---|---|
| 1 | `handover` | 0 | 0 | 0 | Handover to the team |
| 2 | `timeout` | 8 | 0 | 0 | Surgical time-out |
| 3 | `prep` | 45 | 0 | 0 | Skin prep |
| 4 | `drape` | 130 | 0 | 0 | Draping |
| 5 | `incision` | 200 | 0.5 | 8 | Incision |
| 6 | `exposure` | 230 | 0.65 | 20 | Exposure |
| 7 | `dissection` | 330 | 0.8 | 20 | Main part: heavier work |
| 8 | `quiet` | 480 | 0.35 | 25 | Main part: lighter work |
| 9 | `resume` | 560 | 0.7 | 15 | Main part: heavier work again |
| 10 | `closing` | 720 | 0.15 | 20 | Closing |
| 11 | `dressing` | 840 | 0.05 | 15 | Dressing |
| 12 | `done` | 900 | 0 | 30 | Done |

`at` is operating time after `ready`; `stimulus` is the level handed to `setSurgicalStimulus(0..1)`, reached `ramp` seconds after `at`; the room hands it over in steps of 0.05. All engineering assumptions.

## 4. Phase by phase

Notation: L and R are the figure's own left and right hands. "Touches the field" lists what is in contact with the drape, the skin or a port. Tools are made in code (section 6). Where a phase has several moments, each row is one.

### 1. Handover to the team (`handover`, 0 to 8 s)

- **Case state that starts it:** The learner presses `ready` (the case's `ready` action), the tube position having been confirmed or not (see the gates).  
- **Ends it:** 8 s of operating time.  
- **The anaesthesia provider is expected to be:** Has finished induction and tube position checks, is maintaining anaesthesia, and says `ready` when ready (no scoring change here).  
- **Says:** surgeon, 1 s into the phase: "Thank you. We will do the surgical time-out now."  
- **Events:** (a) none (stimulus 0). (b) `ready` is in the case record; the surgeon's line is in the case's say log. (c) poses only.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-8 | at the chest, held up (sterile) | at the chest, held up (sterile) | the anaesthesia provider (the camera) | nothing |
| assistant / scrub nurse | 0-8 | at the chest, held up (sterile) | at the chest, held up (sterile) | the tray | nothing |
| circulating nurse | 0-8 | count sheet on a clipboard at the waist | pen, writing on the count sheet | the anaesthesia provider (the camera) | clipboard and pen in hand; stands at spot A (at the count sheet) |

### 2. Surgical time-out (`timeout`, 8 to 45 s)

- **Case state that starts it:** 8 s after `ready`.  
- **Ends it:** 45 s: the gate before prep (needs the tube confirmed).  
- **The anaesthesia provider is expected to be:** Listens to the time-out; the learner's own anaesthesia time-out is a separate recorded action (`timeout`).  
- **Says:** surgeon, 0 s into the phase: "Surgical time-out. Everyone stop, please."; scrub nurse, 14 s into the phase: "Patient, procedure and site read back."; circulating nurse, 26 s into the phase: "Time-out complete."  
- **Events:** (a) none. (b) three lines in the say log. (c) all three stop work, hands at the chest, faces to the anaesthesia provider.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-37 | at the chest, held up (sterile) | at the chest, held up (sterile) | the anaesthesia provider (the camera) | nothing |
| assistant / scrub nurse | 0-37 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgeon | nothing |
| circulating nurse | 0-37 | count sheet on a clipboard at the waist | pen, writing on the count sheet | the anaesthesia provider (the camera) | clipboard and pen in hand; stands at spot A (at the count sheet) |

### 3. Skin prep (`prep`, 45 to 130 s)

- **Case state that starts it:** 45 s, and the tube position confirmed (gate `prep`).  
- **Ends it:** 130 s.  
- **The anaesthesia provider is expected to be:** Continues anaesthesia; nothing is asked of them.  
- **Says:** scrub nurse, 0 s into the phase: "Prepping the skin."  
- **Events:** (a) none (stimulus 0). (b) one line. (c) skin-prep patch appears; the sponge stick moves in circles over the field; the patch and drape are visual objects, not a model of the patient.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-85 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| assistant / scrub nurse | 0-6 | at the chest, held up (sterile) | sponge stick (skin prep) at the tray | the tray | sponge stick (skin prep) on the skin at the tray |
| assistant / scrub nurse | 6-85 | at the chest, held up (sterile) | sponge stick (skin prep) at the umbilicus | the surgical field | sponge stick (skin prep) on the skin at the umbilicus |
| circulating nurse | 0-85 | count sheet on a clipboard at the waist | opening the supply pack on the back table | the supply pack | clipboard in hand; stands at spot C (at the back table); the pack's flap lifts over 40 s |

### 4. Draping (`drape`, 130 to 200 s)

- **Case state that starts it:** 130 s.  
- **Ends it:** 200 s: the gate before incision (needs the tube confirmed).  
- **The anaesthesia provider is expected to be:** Continues anaesthesia; the drape goes over the patient (head end clear of the airway, leads and arms: checked).  
- **Says:** surgeon, 0 s into the phase: "Draping."  
- **Events:** (a) none. (b) one line. (c) the drape fades in over the first 45 s of the phase; both operators rest a hand on it beside the field and smooth it.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-3 | at the chest, held up (sterile) | at the chest, held up (sterile) | the tray | nothing |
| surgeon | 3-70 | at the umbilicus | at the skin beside the umbilicus | the surgical field | hand on the drape near the umbilicus; hand on the drape near the skin beside the umbilicus |
| assistant / scrub nurse | 0-3 | at the chest, held up (sterile) | at the chest, held up (sterile) | the tray | nothing |
| assistant / scrub nurse | 3-70 | at the umbilicus | at the chest, held up (sterile) | the surgical field | hand on the drape near the umbilicus |
| circulating nurse | 0-70 | count sheet on a clipboard at the waist | pen, writing on the count sheet | the surgical field | clipboard and pen in hand; stands at spot A (at the count sheet) |

### 5. Incision (`incision`, 200 to 230 s)

- **Case state that starts it:** 200 s and the tube position confirmed (gate `incision`).  
- **Ends it:** 230 s.  
- **The anaesthesia provider is expected to be:** Expected to be maintaining anaesthesia as the first stimulus begins; any adjustment is the learner's own decision and is not judged or prompted here.  
- **Says:** surgeon, 0 s into the phase: "Incision."  
- **Events:** (a) setSurgicalStimulus ramps 0 to 0.5 over 8 s (steps of 0.05). (b) one line; stimulus changes are in the engine's own timeline log. (c) scalpel stroke at the umbilicus, the umbilical port stub appears at 24 s.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-3 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| surgeon | 3-13 | at the umbilicus | scalpel at the umbilicus | the surgical field | hand on the drape near the umbilicus; scalpel on the skin at the umbilicus |
| surgeon | 13-17 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| surgeon | 17-30 | at the umbilicus | trocar at the umbilical port | the surgical field | hand on the drape near the umbilicus; trocar through the umbilical port |
| assistant / scrub nurse | 0-30 | suction at the skin beside the umbilicus | at the chest, held up (sterile) | the surgical field | suction on the skin at the skin beside the umbilicus |
| circulating nurse | 0-30 | count sheet on a clipboard at the waist | at the pendant's controls | the pendant's insufflator display (assumed) | clipboard in hand; stands at spot B (beside the pendant) |

### 6. Exposure (`exposure`, 230 to 330 s)

- **Case state that starts it:** 230 s.  
- **Ends it:** 330 s.  
- **The anaesthesia provider is expected to be:** Maintaining anaesthesia; whatever the learner does about pneumoperitoneum (not simulated in this room) is outside the team's script.  
- **Says:** nothing  
- **Events:** (a) stimulus ramps toward 0.65 over 20 s. (b) none. (c) trocar placed at the right then left working port (ports appear at 14 s and 34 s), then graspers; the scope is held at the umbilical port; the circulating nurse at the equipment.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-18 | at the umbilicus | trocar at the patient's right working port | the surgical field | hand on the drape near the umbilicus; trocar through the patient's right working port |
| surgeon | 18-38 | at the umbilicus | trocar at the patient's left working port | the surgical field | hand on the drape near the umbilicus; trocar through the patient's left working port |
| surgeon | 38-100 | grasper (left port) at the patient's left working port | grasper (right port) at the patient's right working port | the laparoscopy monitor (stand at the patient's right) | grasper (left port) through the patient's left working port; grasper (right port) through the patient's right working port |
| assistant / scrub nurse | 0-100 | laparoscope at the umbilical port | at the chest, held up (sterile) | the surgical field | laparoscope through the umbilical port |
| circulating nurse | 0-100 | count sheet on a clipboard at the waist | at the pendant's controls | the pendant's insufflator display (assumed) | clipboard in hand; stands at spot B (beside the pendant) |

### 7. Main part: heavier work (`dissection`, 330 to 480 s)

- **Case state that starts it:** 330 s.  
- **Ends it:** 480 s.  
- **The anaesthesia provider is expected to be:** Maintaining anaesthesia through the heavier part.  
- **Says:** scrub nurse, 2 s into the phase: "Retracting."  
- **Events:** (a) stimulus ramps toward 0.8 over 20 s. (b) one line ('Retracting.'). (c) both graspers work at the ports, the gaze on the laparoscopy monitor, small strokes.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-150 | grasper (left port) at the patient's left working port | grasper (right port) at the patient's right working port | the laparoscopy monitor (stand at the patient's right) | grasper (left port) through the patient's left working port; grasper (right port) through the patient's right working port |
| assistant / scrub nurse | 0-150 | laparoscope at the umbilical port | at the chest, held up (sterile) | the surgical field | laparoscope through the umbilical port |
| circulating nurse | 0-150 | count sheet on a clipboard at the waist | at the pendant's controls | the pendant's insufflator display (assumed) | clipboard in hand; stands at spot B (beside the pendant) |

### 8. Main part: lighter work (`quiet`, 480 to 560 s)

- **Case state that starts it:** 480 s.  
- **Ends it:** 560 s.  
- **The anaesthesia provider is expected to be:** Maintaining anaesthesia through the lighter part.  
- **Says:** nothing  
- **Events:** (a) stimulus ramps toward 0.35 over 25 s. (b) none. (c) steadier hands; the scrub nurse takes the rolled mesh.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-80 | grasper (left port) at the patient's left working port | grasper (right port) at the patient's right working port | the laparoscopy monitor (stand at the patient's right) | grasper (left port) through the patient's left working port; grasper (right port) through the patient's right working port |
| assistant / scrub nurse | 0-80 | laparoscope at the umbilical port | rolled mesh at the tray | the surgical field | laparoscope through the umbilical port |
| circulating nurse | 0-80 | count sheet on a clipboard at the waist | at the pendant's controls | the pendant's insufflator display (assumed) | clipboard in hand; stands at spot B (beside the pendant) |

### 9. Main part: heavier work again (`resume`, 560 to 720 s)

- **Case state that starts it:** 560 s.  
- **Ends it:** 720 s.  
- **The anaesthesia provider is expected to be:** Maintaining anaesthesia through the heavier part again.  
- **Says:** nothing  
- **Events:** (a) stimulus ramps toward 0.7 over 15 s. (b) none. (c) grasper and needle driver at the ports (the surgeon trades tools at the tray).

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-160 | grasper (left port) at the patient's left working port | needle driver at the patient's right working port | the laparoscopy monitor (stand at the patient's right) | grasper (left port) through the patient's left working port; needle driver through the patient's right working port |
| assistant / scrub nurse | 0-160 | laparoscope at the umbilical port | at the chest, held up (sterile) | the surgical field | laparoscope through the umbilical port |
| circulating nurse | 0-160 | count sheet on a clipboard at the waist | at the pendant's controls | the pendant's insufflator display (assumed) | clipboard in hand; stands at spot B (beside the pendant) |

### 10. Closing (`closing`, 720 to 840 s)

- **Case state that starts it:** 720 s, or the learner's `closing` step (not staged).  
- **Ends it:** 840 s.  
- **The anaesthesia provider is expected to be:** Starts the emergence steps the learner's rubric lists (the `closing` step is the learner's confirmation with the team).  
- **Says:** surgeon, 0 s into the phase: "We are starting to close."  
- **Events:** (a) stimulus ramps toward 0.15 over 20 s (`closing` jumps here if the surgeon has not said it). (b) one line; the `closing` step is recorded. (c) ports are removed at 48 s; the surgeon works at the umbilicus with grasper and needle driver; the scrub nurse takes suction.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-40 | grasper (left port) at the patient's left working port | needle driver at the patient's right working port | the laparoscopy monitor (stand at the patient's right) | grasper (left port) through the patient's left working port; needle driver through the patient's right working port |
| surgeon | 40-120 | grasper (left port) at the umbilicus | needle driver at the umbilicus | the surgical field | grasper (left port) through the umbilical port; needle driver through the umbilical port |
| assistant / scrub nurse | 0-40 | laparoscope at the umbilical port | at the chest, held up (sterile) | the surgical field | laparoscope through the umbilical port |
| assistant / scrub nurse | 40-120 | suction at the skin beside the umbilicus | at the chest, held up (sterile) | the surgical field | suction on the skin at the skin beside the umbilicus |
| circulating nurse | 0-60 | count sheet on a clipboard at the waist | at the pendant's controls | the pendant's insufflator display (assumed) | clipboard in hand; stands at spot B (beside the pendant) |
| circulating nurse | 60-120 | count sheet on a clipboard at the waist | pen, writing on the count sheet | the anaesthesia provider (the camera) | clipboard and pen in hand; stands at spot A (at the count sheet) |

### 11. Dressing (`dressing`, 840 to 900 s)

- **Case state that starts it:** 840 s.  
- **Ends it:** 900 s.  
- **The anaesthesia provider is expected to be:** Continues emergence steps.  
- **Says:** scrub nurse, 0 s into the phase: "Dressing going on."  
- **Events:** (a) stimulus ramps toward 0.05 over 15 s. (b) one line. (c) the scrub nurse smooths a dressing over the field; the surgeon's hands come up.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-60 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| assistant / scrub nurse | 0-60 | at the umbilicus | dressing applicator at the skin beside the umbilicus | the surgical field | hand on the drape near the umbilicus; dressing applicator on the skin at the skin beside the umbilicus |
| circulating nurse | 0-60 | count sheet on a clipboard at the waist | pen, writing on the count sheet | the surgical field | clipboard and pen in hand; stands at spot A (at the count sheet) |

### 12. Done (`done`, 900 to 960 s)

- **Case state that starts it:** 900 s.  
- **Ends it:** The timeline holds its last phase (END_AT 960 s).  
- **The anaesthesia provider is expected to be:** Continues emergence steps.  
- **Says:** surgeon, 0 s into the phase: "We are done. The dressing is on."  
- **Events:** (a) stimulus ramps toward 0 over 30 s. (b) one line. (c) the surgeon and the scrub nurse step back once their hands are empty.

| role | seconds | L hand | R hand | looks at | touches the field / stands |
|---|---|---|---|---|---|
| surgeon | 0-60 | at the chest, held up (sterile) | at the chest, held up (sterile) | the anaesthesia provider (the camera) | nothing |
| assistant / scrub nurse | 0-60 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| circulating nurse | 0-60 | count sheet on a clipboard at the waist | pen, writing on the count sheet | the anaesthesia provider (the camera) | clipboard and pen in hand; stands at spot A (at the count sheet) |


(Each tool is picked from its place on the tray before the row says it is in the hand, and laid back when the next row no longer asks for it; the surgeon's tools are on his half of the tray, the scrub nurse's on hers. A phase boundary therefore shows a short pick-up or put-down, which is not a separate row.)

## 5. What reaches the engine, what is recorded, what is only seen

| Event | Class | Detail |
|---|---|---|
| The timeline's stimulus ramps (incision to done) | **engine** | `runner.setSurgicalStimulus(q)` with q = the table's level rounded to 0.05, only when it changes. Values per phase: section 3. |
| Learner presses `ready` | engine (through the team) / recorded if staged | Starts the timeline. The first stimulus is at the incision, about 200 s of operating time later (the time-out, prep and draping come first at stimulus 0), and only once the tube is confirmed. In a staged case: recorded, nothing reaches the engine. |
| Learner presses `closing` | engine (through the team) / recorded if staged | Timeline jumps to `closing` (stimulus ramps to 0.15 over 20 s). In a staged case: recorded, no stimulus change. |
| Learner asks the surgeon to pause / to continue | **engine after incision** / recorded before or if staged | `setSurgicalStimulus` ramp down to 0.1 over 10 s / back over 15 s. Nothing else. Engineering assumption, needs faculty review. |
| The team waits (no ready, gate, pause) | visual + recorded line | Waiting stance; the neutral lines are in `C.said` / `C.surgery.lines` with kind `prompt` / `ask` / `pause` / `resume`. |
| Every line the team speaks | recorded | Through the case's own `say` path and the voice. |
| Prep patch, drape, port stubs, tools, hand and head poses, step back | visual only | No model of the patient is changed; the patient's skin, abdomen and anatomy are not deformed by any of it. |
| Insufflation, patient positioning (Trendelenburg), mesh, closure of the fascia, blood loss | **not represented** | No engine term, no visual: the team's tool strokes only approach the ports. Listed so that nobody reads more into the animation than it is. |

The label table (`world/js/effects.js`) says the same: `ready`, `closing`, `pausesurg`, `resumesurg` are `simulated` when the team is in the room and `recorded, not simulated` in a staged case (`effectFor(id, C)`); `tools/effects_check.mjs` runs both paths and fails if either label is untrue.

## 6. Tools and props (made in code; no models, no downloads)

Scalpel, trocar, laparoscope, grasper (two), needle driver, suction, sponge stick, rolled mesh, dressing; the tray with its arm and post; three port stubs. Box and 6- to 8-sided cylinder parts merged into one mesh each with vertex colours, one shared material. Triangle and draw-call counts are printed by `or_team_check.py` (`team cost:`) and reported in the evidence folder. Added 9 Dec, also in code: the circulating nurse's count sheet on a clipboard and her pen (168 triangles), a back table with a supply pack and its hinged flap, and a floor stand with the laparoscopy monitor. **The laparoscopy monitor is a stand-in screen at the patient's right and foot-ward, across from the surgeon; its position is an engineering assumption. The pendant is taken to carry the insufflator (unverified).** No image of anatomy is shown anywhere.

## 7. Visual pass: where each figure stands (9 Dec). Walter is the visual target; none of the three meets it, and nothing here is accepted

Measured numbers are in `or_team_check` (run of 9 Dec) and the pictures in the evidence folder.

- **Surgeon:** now at the patient's left, at the table's edge; in the 12 laparoscopic samples his tool-holding elbows are 89 to 118 degrees and his upper arms 30 to 44 degrees from vertical (the posture assertion passes at all 32 hands); fingertips 0 to 0.3 cm from the handle surface. Still wrong: the gown is a smooth sheet (no seams, ties or cuffs) with a rounded bulge at each shoulder and a fold at the chest; the neckline shows a hard-edged piece of scrub top where the under-gown triangles were hidden; the thumb does not reach the handle (4 to 5 cm at full curl: its curl axes are taken from the rig but its opposition is not solved); the fingers other than the nearest touch only some of the time (ring and little fingers 1 to 3 cm off); the free hand rests on the drape with a nearly straight arm (it is out of easy reach at the umbilicus from the table's edge); no clips, no eye or blink motion.
- **Scrub nurse (assistant):** at the patient's right below the IV arm; elbows 80 to 107, upper arms 34 to 36; same gown and finger defects; the scope is held in one posture; her right hand stays at the chest through the draping because the far side of the field is out of her reach.
- **Circulating nurse:** scrubs only, no gown; now holds a count sheet on a clipboard (a flat board with lines, 120 triangles) and a pen, and opens a supply pack on a back table; the clipboard is a box, the pen a cylinder, the pack a box with a hinged flap; her hand at the pendant touches nothing (no controls modelled); she turns, then steps: no walking cycle; no clips; she writes with small strokes, not letters.
- **All three:** motion is IK plus easing and idle motion; eyes are not driven; no blinking; knees bent 2 cm; the head tilt to the monitor is within the neck's range only.
- **Gown (what was done, what remains):** hem trimmed straight, skin weights smoothed over the shoulders and upper arms, the body's own trunk triangles under it not drawn. Remains: the smooth-sheet look, the shoulder bulge, the collar.
- **Tools:** 0.34 to 0.5 m long with handles, a camera head and light post on the scope; boxes and cylinders, no jaws or ratchets; the instruments go in about 0.15 to 0.3 m, so the part above the cloth is short.
- **Drape:** lies on the patient's own surface (it was flat at the table's height before: the patient was not yet shown when it was built), covers the arms; fades in; no towel clips.
- **Not shown at all:** the laparoscopy picture on the monitor, insufflation, the abdomen under the instruments, blood or smoke.

## 7b. Second visual pass on hands, drape and the circulating nurse (engineering; emulated Chrome window only: nothing here is a physical-device result, an owner's visual acceptance or a faculty review)

Found in the last review pictures and what was done, with the assertions in `tools/or_team_check.py` (`motion`) and the pictures from `tools/or_team_closeups.py`:

1. **Hands on tools.** Before: thumbs 38 to 49 mm and ring and little fingers 7 to 34 mm off the handle (the new assertion failed 31 of 31 hands on the unchanged code; `evidence/baseline-motion-unchanged-code.log`). Causes found: (a) the fingers closed on the handle's infinite line while the handle is a short part, and the hand spans about 9 cm along it; (b) the thumb was curled about an axis that carried it away from the handle, so it ran out of range; (c) a fixed 25 mm palm-to-axis distance whatever the handle's radius; (d) a fingertip whose curl plane misses the handle could not reach it. Now: each tool has a handle (`hr` radius, `hz` extent along the axis, the stand-in handles lengthened to 10 to 12 cm), the four fingers close on the handle's segment and are steered sideways a little (up to 0.6 rad at the finger's base) when the curl alone cannot reach, and the thumb is solved by cyclic coordinate descent to the handle's surface on the side opposite the four fingers (up to five approach directions, the best taken). Asserted for every tool-holding hand of the surgeon and the scrub nurse in every sampled phase: the thumb and all four fingertips within 5 mm of the handle surface and none more than 2 mm inside it, thumb opposing the fingers (the thumb's direction from the axis at least 90 degrees from the fingers' mean). The fingertips are the synthesised ones (the rig has no tip bone). Still not modelled: finger pads that deform, the ratchet and finger rings of a real instrument, grip force.
2. **Close-ups.** `tools/or_team_closeups.py OUT ACCOUNT.json PORT [phase ...]` puts the camera 30 cm from each of the surgeon's right hand, his left hand and the scrub nurse's scope hand at the given phase (default `dissection`), from the hand's outer side and from the front and above, 1280 x 720, and asserts the 25 to 35 cm distance.
3. **Drape over the legs.** The cloth was a grid sampled every 3.9 cm across; between two samples on a round leg the cloth lay below the leg, so the legs showed through as two pale lumps with dark feet. Now each cell takes the highest body surface among its 3 x 3 neighbours (and 8 mm more over the legs), and `drapeY` (what a hand rests on) reads the same grid. The opening at the umbilicus, the chest and the airway stay clear (checked by the unchanged fenestration and head-edge assertions).
4. **Circulating nurse and the ceiling pendant.** At spot B her head stood inside the pendant's bounding box (the room's `eq_pendant`: x 1.31 to 2.35 m from the table's centre line, z 0.16 to 0.87 m from the umbilicus, y from 1.10 m). Places are now A (2.05, 1.14) (count sheet), B (1.45, 1.14) (pendant) and C (1.75, 1.29) (back table), metres across from the table's centre and along from the umbilicus, all on the foot side of the pendant so that the path between them never runs under it; each is measured against the box: her head (a 20 cm box, 5 cm below and 25 cm above the head bone) must keep at least 15 cm clear. The pendant's controls (`tower`) moved to its near face. The back table is 0.92 m high (was 0.82) so that the pack is within a bent arm's reach.
5. **Stepping.** The legs now alternate while she moves: a step takes 0.32 s, starts at 5 cm of lag, the foot that stepped last waits for the other, the foot lands a little ahead along the direction of travel, and the hips are lowered 6 cm while walking so the planted leg is not stretched. Asserted: at least 3 steps, none twice in a row by the same foot, and the planted ankle (as drawn) moves no more than 2 cm while planted.
6. **Resting hands.** A hand resting on the cloth is held within 0.5 m of the shoulder (an elbow of about 125 degrees) and the figure leans a little further over it; the back table's height and her place C were changed so the pack hand also has a bend. Asserted: every hand with nothing in it has an elbow of 55 to 135 degrees (was 58 to 167).

Not done (out of scope): gown seams, ties and cuffs (they need a new asset).

## 8. Not verified

Physical device (none yet), owner's visual acceptance (none), faculty review (none). In the emulator only: whether the figures' motion reads as purposeful to a viewer at headset scale; whether the pendant has a visible screen; draw-call and frame-rate cost on the XREAL Aura.
