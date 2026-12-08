# The surgical team: what each person does, phase by phase

> **Status.** Engineering design for the operating-room team in `world/js/or_team.js` / `or_team_data.js` / `cases.js`. Every number, every step of the operation and every duration below is an **engineering assumption and needs faculty review** unless a source is named. Nothing here is accepted by the owner, reviewed by faculty, or tested on a headset: all results are an **emulated** Chrome window and the IWER emulator. Nothing here adds a threshold, alarm or score; the team reacts to the case's *state* (ready said, tube confirmed, pause asked), never to the patient's physiology.

The three figures are Microsoft Rocketbox bodies (MIT) in code-made gowns and gloves; the tools are boxes and cylinders made in code. They are stand-ins. **Walter, the one character that meets the owner's detail bar, remains the visual target for each of the three figures** (see 'Visual pass').

## 1. The case and where the steps come from

The case is a **laparoscopic umbilical hernia repair with mesh** (the bay panel's text for the pilot patient p69, `data/pilot-original/patients/p69.json`: "Laparoscopic umbilical hernia repair with mesh"; chart indication: enlarging 3 cm reducible umbilical hernia).

What the repository holds about laparoscopy is a handful of facts for a *cholecystectomy* case, in `docs/case-clinical-sourcing.md` (sourced there to DOC-A Case 07): pneumoperitoneum is started with CO2 insufflation, standard insufflation pressure 15 mmHg, above 20 mmHg risks haemodynamic compromise; Trendelenburg plus pneumoperitoneum affects cuff pressure and tube depth. **None of that is simulated in this room** (the engine has no pneumoperitoneum term here; the room's team neither starts nor stops it). The repository holds no sequence of surgical steps for a hernia repair. Therefore **the sequence below (umbilical entry, working ports, laparoscope, graspers, mesh, needle driver, closure, dressing) is an engineering assumption laid over the existing 12-phase timeline; it needs faculty review**, and the phase names in the timeline (exposure, dissection, ...) are the original generic ones.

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

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-8 | at the chest, held up (sterile) | at the chest, held up (sterile) | the anaesthesia provider (the camera) | nothing |
| assistant / scrub nurse | 0-8 | at the chest, held up (sterile) | at the tray | the tray | nothing |
| circulating nurse | 0-8 | at the waist (chart) | at the waist (chart) | the anaesthesia provider (the camera) | nothing |

### 2. Surgical time-out (`timeout`, 8 to 45 s)

- **Case state that starts it:** 8 s after `ready`.  
- **Ends it:** 45 s: the gate before prep (needs the tube confirmed).  
- **The anaesthesia provider is expected to be:** Listens to the time-out; the learner's own anaesthesia time-out is a separate recorded action (`timeout`).  
- **Says:** surgeon, 0 s into the phase: "Surgical time-out. Everyone stop, please."; scrub nurse, 14 s into the phase: "Patient, procedure and site read back."; circulating nurse, 26 s into the phase: "Time-out complete."  
- **Events:** (a) none. (b) three lines in the say log. (c) all three stop work, hands at the chest, faces to the anaesthesia provider.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-37 | at the chest, held up (sterile) | at the chest, held up (sterile) | the anaesthesia provider (the camera) | nothing |
| assistant / scrub nurse | 0-37 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgeon | nothing |
| circulating nurse | 0-37 | at the waist (chart) | at the waist (chart) | the anaesthesia provider (the camera) | nothing |

### 3. Skin prep (`prep`, 45 to 130 s)

- **Case state that starts it:** 45 s, and the tube position confirmed (gate `prep`).  
- **Ends it:** 130 s.  
- **The anaesthesia provider is expected to be:** Continues anaesthesia; nothing is asked of them.  
- **Says:** scrub nurse, 0 s into the phase: "Prepping the skin."  
- **Events:** (a) none (stimulus 0). (b) one line. (c) skin-prep patch appears; the sponge stick moves in circles over the field; the patch and drape are visual objects, not a model of the patient.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-85 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| assistant / scrub nurse | 0-6 | at the chest, held up (sterile) | sponge stick (skin prep) at the tray | the tray | sponge stick (skin prep) on the skin at the tray |
| assistant / scrub nurse | 6-85 | at the chest, held up (sterile) | sponge stick (skin prep) at the umbilicus | the surgical field | sponge stick (skin prep) on the skin at the umbilicus |
| circulating nurse | 0-85 | at the waist (chart) | at the waist (chart) | the surgical field | nothing |

### 4. Draping (`drape`, 130 to 200 s)

- **Case state that starts it:** 130 s.  
- **Ends it:** 200 s: the gate before incision (needs the tube confirmed).  
- **The anaesthesia provider is expected to be:** Continues anaesthesia; the drape goes over the patient (head end clear of the airway, leads and arms: checked).  
- **Says:** surgeon, 0 s into the phase: "Draping."  
- **Events:** (a) none. (b) one line. (c) the drape mesh appears 3 s into the phase; both hands move down the drape's side edge and smooth it.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-3 | at the chest, held up (sterile) | at the chest, held up (sterile) | the tray | nothing |
| surgeon | 3-70 | at the drape's right edge | at the drape's right edge | the surgical field | hand on the drape at the drape's right edge; hand on the drape at the drape's right edge |
| assistant / scrub nurse | 0-3 | at the chest, held up (sterile) | at the tray | the tray | nothing |
| assistant / scrub nurse | 3-70 | at the drape's left edge | at the drape's left edge | the surgical field | hand on the drape at the drape's left edge; hand on the drape at the drape's left edge |
| circulating nurse | 0-70 | at the waist (chart) | at the waist (chart) | the surgical field | nothing |

### 5. Incision (`incision`, 200 to 230 s)

- **Case state that starts it:** 200 s and the tube position confirmed (gate `incision`).  
- **Ends it:** 230 s.  
- **The anaesthesia provider is expected to be:** Expected to be maintaining anaesthesia as the first stimulus begins; any adjustment is the learner's own decision and is not judged or prompted here.  
- **Says:** surgeon, 0 s into the phase: "Incision."  
- **Events:** (a) setSurgicalStimulus ramps 0 to 0.5 over 8 s (steps of 0.05). (b) one line; stimulus changes are in the engine's own timeline log. (c) scalpel stroke at the umbilicus, the umbilical port stub appears at 24 s.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-3 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| surgeon | 3-13 | at the umbilicus | scalpel at the umbilicus | the surgical field | hand on the drape near the umbilicus; scalpel on the skin at the umbilicus |
| surgeon | 13-17 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| surgeon | 17-30 | at the umbilicus | trocar at the umbilical port (shaft steep) | the surgical field | hand on the drape near the umbilicus; trocar through the umbilical port |
| assistant / scrub nurse | 0-30 | suction at the skin beside the umbilicus | at the tray | the surgical field | suction on the skin at the skin beside the umbilicus |
| circulating nurse | 0-30 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |

### 6. Exposure (`exposure`, 230 to 330 s)

- **Case state that starts it:** 230 s.  
- **Ends it:** 330 s.  
- **The anaesthesia provider is expected to be:** Maintaining anaesthesia; whatever the learner does about pneumoperitoneum (not simulated in this room) is outside the team's script.  
- **Says:** nothing  
- **Events:** (a) stimulus ramps toward 0.65 over 20 s. (b) none. (c) trocar placed at the right then left working port (ports appear at 14 s and 34 s), then graspers; the scope is held at the umbilical port; the circulating nurse at the equipment.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-18 | at the umbilicus | trocar at the patient's right working port | the surgical field | hand on the drape near the umbilicus; trocar through the patient's right working port |
| surgeon | 18-38 | at the umbilicus | trocar at the patient's left working port | the surgical field | hand on the drape near the umbilicus; trocar through the patient's left working port |
| surgeon | 38-100 | grasper (left port) at the patient's left working port | grasper (right port) at the patient's right working port | the laparoscopy monitor | grasper (left port) through the patient's left working port; grasper (right port) through the patient's right working port |
| assistant / scrub nurse | 0-100 | laparoscope at the umbilical port (shaft steep) | at the tray | the surgical field | laparoscope through the umbilical port |
| circulating nurse | 0-100 | at the equipment tower | at the chest, held up (sterile) | the laparoscopy monitor | nothing |

### 7. Main part: heavier work (`dissection`, 330 to 480 s)

- **Case state that starts it:** 330 s.  
- **Ends it:** 480 s.  
- **The anaesthesia provider is expected to be:** Maintaining anaesthesia through the heavier part.  
- **Says:** scrub nurse, 2 s into the phase: "Retracting."  
- **Events:** (a) stimulus ramps toward 0.8 over 20 s. (b) one line ('Retracting.'). (c) both graspers work at the ports, the gaze on the laparoscopy monitor, small strokes.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-150 | grasper (left port) at the patient's left working port | grasper (right port) at the patient's right working port | the laparoscopy monitor | grasper (left port) through the patient's left working port; grasper (right port) through the patient's right working port |
| assistant / scrub nurse | 0-150 | laparoscope at the umbilical port (shaft steep) | at the tray | the surgical field | laparoscope through the umbilical port |
| circulating nurse | 0-150 | at the chest, held up (sterile) | at the chest, held up (sterile) | the laparoscopy monitor | nothing |

### 8. Main part: lighter work (`quiet`, 480 to 560 s)

- **Case state that starts it:** 480 s.  
- **Ends it:** 560 s.  
- **The anaesthesia provider is expected to be:** Maintaining anaesthesia through the lighter part.  
- **Says:** nothing  
- **Events:** (a) stimulus ramps toward 0.35 over 25 s. (b) none. (c) steadier hands; the scrub nurse takes the rolled mesh.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-80 | grasper (left port) at the patient's left working port | grasper (right port) at the patient's right working port | the laparoscopy monitor | grasper (left port) through the patient's left working port; grasper (right port) through the patient's right working port |
| assistant / scrub nurse | 0-80 | laparoscope at the umbilical port (shaft steep) | rolled mesh at the tray | the surgical field | laparoscope through the umbilical port |
| circulating nurse | 0-80 | at the chest, held up (sterile) | at the chest, held up (sterile) | the laparoscopy monitor | nothing |

### 9. Main part: heavier work again (`resume`, 560 to 720 s)

- **Case state that starts it:** 560 s.  
- **Ends it:** 720 s.  
- **The anaesthesia provider is expected to be:** Maintaining anaesthesia through the heavier part again.  
- **Says:** nothing  
- **Events:** (a) stimulus ramps toward 0.7 over 15 s. (b) none. (c) grasper and needle driver at the ports (the surgeon trades tools at the tray).

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-160 | grasper (left port) at the patient's left working port | needle driver at the patient's right working port | the laparoscopy monitor | grasper (left port) through the patient's left working port; needle driver through the patient's right working port |
| assistant / scrub nurse | 0-160 | laparoscope at the umbilical port (shaft steep) | at the tray | the surgical field | laparoscope through the umbilical port |
| circulating nurse | 0-160 | at the chest, held up (sterile) | at the chest, held up (sterile) | the laparoscopy monitor | nothing |

### 10. Closing (`closing`, 720 to 840 s)

- **Case state that starts it:** 720 s, or the learner's `closing` step (not staged).  
- **Ends it:** 840 s.  
- **The anaesthesia provider is expected to be:** Starts the emergence steps the learner's rubric lists (the `closing` step is the learner's confirmation with the team).  
- **Says:** surgeon, 0 s into the phase: "We are starting to close."  
- **Events:** (a) stimulus ramps toward 0.15 over 20 s (`closing` jumps here if the surgeon has not said it). (b) one line; the `closing` step is recorded. (c) ports are removed at 48 s; the surgeon works at the umbilicus with grasper and needle driver; the scrub nurse takes suction.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-40 | grasper (left port) at the patient's left working port | needle driver at the patient's right working port | the laparoscopy monitor | grasper (left port) through the patient's left working port; needle driver through the patient's right working port |
| surgeon | 40-120 | grasper (left port) at the umbilicus | needle driver at the umbilicus | the surgical field | grasper (left port) through the umbilical port; needle driver through the umbilical port |
| assistant / scrub nurse | 0-40 | laparoscope at the umbilical port (shaft steep) | at the tray | the surgical field | laparoscope through the umbilical port |
| assistant / scrub nurse | 40-120 | suction at the skin beside the umbilicus | at the tray | the surgical field | suction on the skin at the skin beside the umbilicus |
| circulating nurse | 0-60 | at the chest, held up (sterile) | at the chest, held up (sterile) | the laparoscopy monitor | nothing |
| circulating nurse | 60-120 | at the waist (chart) | at the waist (chart) | the tray | nothing |

### 11. Dressing (`dressing`, 840 to 900 s)

- **Case state that starts it:** 840 s.  
- **Ends it:** 900 s.  
- **The anaesthesia provider is expected to be:** Continues emergence steps.  
- **Says:** scrub nurse, 0 s into the phase: "Dressing going on."  
- **Events:** (a) stimulus ramps toward 0.05 over 15 s. (b) one line. (c) the scrub nurse smooths a dressing over the field; the surgeon's hands come up.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-60 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| assistant / scrub nurse | 0-60 | at the umbilicus | dressing at the skin beside the umbilicus | the surgical field | hand on the drape near the umbilicus; dressing on the skin at the skin beside the umbilicus |
| circulating nurse | 0-60 | at the waist (chart) | at the waist (chart) | the surgical field | nothing |

### 12. Done (`done`, 900 to 960 s)

- **Case state that starts it:** 900 s.  
- **Ends it:** The timeline holds its last phase (END_AT 960 s).  
- **The anaesthesia provider is expected to be:** Continues emergence steps.  
- **Says:** surgeon, 0 s into the phase: "We are done. The dressing is on."  
- **Events:** (a) stimulus ramps toward 0 over 30 s. (b) one line. (c) the surgeon and the scrub nurse step back once their hands are empty.

| role | seconds | L hand | R hand | looks at | touches the field |
|---|---|---|---|---|---|
| surgeon | 0-60 | at the chest, held up (sterile) | at the chest, held up (sterile) | the anaesthesia provider (the camera) | nothing |
| assistant / scrub nurse | 0-60 | at the chest, held up (sterile) | at the chest, held up (sterile) | the surgical field | nothing |
| circulating nurse | 0-60 | at the waist (chart) | at the waist (chart) | the anaesthesia provider (the camera) | nothing |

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

Scalpel, trocar, laparoscope, grasper (two), needle driver, suction, sponge stick, rolled mesh, dressing; the tray with its arm and post; three port stubs. Box and 6- to 8-sided cylinder parts merged into one mesh each with vertex colours, one shared material. Triangle and draw-call counts are printed by `or_team_check.py` (`team cost:`) and reported in the evidence folder. **The laparoscopy monitor is taken to be the screen on the room's existing ceiling pendant (`eq_pendant`), straight across the table from the surgeon; whether that pendant shows a screen is unverified.** No image of anatomy is shown anywhere.

## 7. Visual pass: defects carried forward (owner's note of 8 Dec: stiff movement and gown defects)

Walter is the visual target for each of the three staff figures, and none of them meets it. Open:

- **Surgeon:** gown: Taubin and boundary smoothing at load (`smoothGown`) took the lumps off the chest and sleeves (compare `flat-13-close-surgeon.png` with the 8 Dec baseline); still open: a step in the sleeve near the cuff, a ragged hem with the dark-blue patches of the scrubs showing through the lower gown (skin weights, not fixable in code), the green scrub top showing at the nape, no seams, ties or cuffs. Hands are blocky mitts: finger-curl code exists (`curl`) but no curl is visible in the pictures and the joint axis is unverified. Arms move straight with no shoulder shrug or elbow roll. Face, cap and mask are the stock Rocketbox ones.
- **Scrub nurse (assistant):** same gown defects; the two-hand hold on the laparoscope is one posture; hands float 3-5 cm above the drape's edge in `drape` rather than pressing on it; leans from the spine only.
- **Circulating nurse:** scrubs only (no gown); stands and looks, never walks to the equipment she is working at; at the equipment her hand has nothing to touch (no equipment model); her gaze at the pendant is within the neck's range only because her body is turned toward it at the start.
- **All three:** no clips and no motion capture: motion is IK plus easing and small periodic idle motion; legs are solved to planted feet and step only for the step-back at `done`, so nobody walks; the pelvis is not lowered (knees would reach into the table's base), so legs stay nearly straight; eyes are not driven (the head turns, the eyes do not); no blinking; no breathing visible through the gown beyond the spine's small rock.
- **Tools:** boxes and cylinders; shafts read as thin lines from the anaesthesia provider's place; no ratchet, jaws or textures; the tray is a plain slab on a single post.
- **Drape:** appears at 3 s into the phase rather than being laid; no towel clips, no fenestration edge; the port stubs stand on the drape, they do not go through a cut in it.
- **Not shown at all:** the laparoscopy picture (the pendant's screen, if it has one, is not driven), insufflation, the patient's abdomen under the instruments, any blood, smoke or fluid.

## 8. Not verified

Physical device (none yet), owner's visual acceptance (none), faculty review (none). In the emulator only: whether the figures' motion reads as purposeful to a viewer at headset scale; whether the pendant has a visible screen; draw-call and frame-rate cost on the XREAL Aura.
