# Scope: what the pilot path uses from the classic app, and what it leaves out

The pilot build is the 3D building (`world/`) plus the Student Workstation (`student.html`), served from an export
(`tools/pilot_export.mjs`). The classic app (`index.html`, `app.js`) is not in the export. This page lists every classic
feature the pilot path touches, what was reconnected to permitted content, and what is a gap. Checked against the export
by `tools/pilot_content_path_check.py` (a file the path asks for and does not get fails that check).

## In the pilot path and working on permitted content

| Piece | Where | State |
|---|---|---|
| Schedule, chart, interview, care plan, grade | `student.html`, `ui/studentWorkflow.js`, `ui/carePlanSheet.js`, `ui/mockOrDay.js`, `ui/patientInterview.js` | In. Reads the pilot set through `core/contentSet.js`; the chart page is `pilot/chart.html` |
| Draft answer keys | `core/pilotKey.js` (ops), used by `world/js/cases.js`, `ui/studentWorkflow.js`, `ui/mockOrDay.js`, `ui/carePlanSheet.js` | In. On the pilot server a key is released only after that student's plan or bedside decision for the patient is on the server's record; the plan is then graded with it |
| Practice-exam answers | `server/exam.mjs`, `world/js/exam_remote.js` | In. The export serves stems and options only; the server scores a submitted sitting and returns the review |
| Model care plan | `ui/modelCarePlan.js` | In, built from the chart and key only. The per-patient anesthetic choices (`ui/modelPlanSpecs.js`) belong to the classic patients and are never requested |
| Bedside decision, OR case, debrief | `world/js/periop.js`, `world/js/cases.js`, `world/js/decision.js` | In, against the pilot checklists |
| Practice exam, program sheet, scrubs | `world/js/exam*.js`, `program*.js`, `data/exam/` | In (demonstration form only when the build's flag allows it) |
| Narration | `assets/audio/narration/` | In by default: recordings whose words are a caption shown today |

## Reconnected in this round

| Was | Now |
|---|---|
| The workstation's last step ("Into the OR") waited for an instructor console and linked to `/live-sim-display.html`, which is not in the export (a dead link) | Under the pilot set the step says the case runs in the building and how to get there; the monitor link is hidden (`ui/studentWorkflow.js` renderOr) |
| The workstation's bar offered "Take to the operating room" straight from the plan | Under the pilot set it returns to the bedside, where the decision is recorded first (`world/js/periop.js`) |
| Three patients whose draft key says "not today" ran like any other | Proceed / postpone / consult at the bedside with the key set beside the decision (`world/js/decision.js`) |
| Tube-position checks and tube handling were fixed sentences | They follow the engine's tube and ventilation state (below) |

## Gaps: classic features the pilot path would use and does not have

| Gap | What the learner sees today | What it needs |
|---|---|---|
| Patient interview by a language model (`/api/patient-chat`) | The interview answers from its built-in script: allergies, fasting, medicines, prior anesthesia, family history, habits, procedure. Other questions get a generic reply. The server answers 405 | A server route on the pilot box (the classic one is a Vercel function in `api/`, not exported). Owner decision: which model, and that chart text is sent to it |
| Booth's written review of the plan and spoken replies (`/api/sim-operator`, `/api/tts`) | The built-in keyword grade and the browser's own voice | Same as above |
| Instructor console and student monitor (`index.html` LIVE SIM, `live-sim-display.html`, `ui/liveSim*.js`) | Not offered. The instructor console refuses classic scenarios under the pilot set | Pilot scenarios in its list and the page added to the export; not needed for the building's own OR |
| Cases the building does not run: spinal, block, sedation, supraglottic airway | None exist in the pilot set (all 16 are general with a tube) | Checklists and patients (see ROSTER.md) |
| Question banks and recall practice (`core/nodeConfig.js`, `data/questions/`) | Not in the build. The in-game practice exam is the only question source | New original banks; the classic loader imports every bank statically and was left alone |
| Regional block trainer and ultrasound trainer (`ui/regionalBlocks*`, `ultrasound/`) | Not in the build; the building's own plexus and regional lessons are | Rights decision on their content |
| Offline use (`sw.js`) | None: the export has no service worker of its own | A worker written for the building |
| Fonts | `student.html` loads three font families from Google Fonts; the building uses vendored fonts | Vendor them (a request leaves the pilot server today) |
| Per-patient figures | Stand-in bodies | The figure builder's missing face-unit pack; superseded by the owner's MetaHuman decision |

## Recorded-only actions: ranked, and what was done

`world/js/effects.js` is the table; `tools/effects_check.mjs` proves it against the engine. Ranked by whether a checklist
item or finishing the case depends on the action.

| Rank | Action | Depends on it | Done this round |
|---|---|---|---|
| 1 | Watch the chest, listen to the lungs, listen over the stomach, misting | Checklist item (clinical confirmation) | Now **reads the simulation**: credited only when the engine has the tube in and a breath (ventilator, bag or the patient's own) is moving gas. The finding itself is always the normal one |
| 2 | Connect the circuit | Checklist item; the capnogram on the room monitor | Refused until the tube is in; end-tidal CO2 cannot be confirmed before it. Still recorded: the simulated ventilator works either way, and the label says so |
| 3 | Remove blade, remove stylet, inflate cuff, secure the tube | Checklist item | Refused until the engine has the tube in. Still recorded: no leak, aspiration or dislodgement exists in the engine, so nothing more would be true |
| 4 | Call out end-tidal oxygen | Checklist item | Already read from the engine |
| 5 | Cricoid pressure on and off | Checklist item (rapid sequence) | Left recorded: the engine has no regurgitation to prevent |
| 6 | Time-out, gloves, machine check, suction, airway kit, IV, sniffing position, tape eyes, say "ready to intubate" | Checklist items | Left recorded: statements by the learner; the engine has no faulty machine, no failed suction, no position effect |
| 7 | Open the mouth, name the view, pass the tube | Checklist item | Left recorded: the engine places the tube when its own timed attempt ends, and the view is not simulated |
| 8 | Un-tape eyes, suction the pharynx, loosen tape, deflate cuff, handover | Emergence checklist items | Left recorded: extubation in the engine does not depend on them |

Not done because it would need new physiology: a cuff leak (lost tidal volume), a bronchial or esophageal tube position
with its findings, aspiration, a machine fault, the effect of position on oxygen reserve.
