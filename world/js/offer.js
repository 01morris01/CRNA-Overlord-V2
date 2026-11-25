// offer.js: for one scheduled patient, exactly what a student working alone can do with them in this building, in words.
//
// Three answers, and every screen that offers a patient uses this one function so they cannot disagree:
//   'case'       the whole anesthetic runs on the simulator, in the operating room. What runs is always the same plain general
//                anesthetic (below); when the schedule booked something this room does not run, that is said, by name.
//   'decision'   booked for sedation in the endoscopy suite: the student decides at the bedside how the case is done; only a
//                conversion to general anesthesia runs.
//   'plan-only'  chart, interview and care plan. No case runs for this patient here, and no button offers one.
//
// Until 2026-11-23 the bay told a student that a patient booked for a spinal, a block or sedation had their case "in the
// Student Workstation's own operating-room step". That step waits for an instructor's console, which a student alone does not
// have, so it was a dead end (docs/pilot/JOURNEY.md D4). And a patient booked for a laryngeal mask, TIVA, a block or an arterial
// line ran as a plain induction with an oral tube without the bay saying so (D13).
//
// This describes what the room runs. It is not clinical guidance, and it does not judge the booked technique.
// Pure: no DOM, no three.js. Checked by tools/offer.test.mjs.

/** What the operating room runs, whatever was booked. One sentence, used wherever a case is offered. */
export const ROOM_RUNS = 'a general anesthetic with an IV induction (standard or rapid sequence), an oral endotracheal tube, controlled ventilation, an inhaled agent, emergence and extubation';

/** Things a schedule line can ask for that the room does not run. Matched on the booked-technique text only. */
const NOT_RUN = [
  [/\bLMA\b|laryngeal mask/i, 'a laryngeal mask airway (the room places an oral endotracheal tube)'],
  [/\bTIVA\b/i, 'total intravenous anesthesia (the room maintains with an inhaled agent)'],
  [/nasotracheal/i, 'nasotracheal intubation (the tube is oral)'],
  [/\bDLT\b|lung isolation|double.lumen/i, 'lung isolation with a double-lumen tube'],
  [/(?<!\b(?:no|not|without) (?:a |an )?)\b(spinal|CSE|epidural|neuraxial)\b/i, 'a spinal or epidural'],      // "no spinal because ..." books no spinal
  [/(?<!\b(?:no|not|without) (?:a |an )?)\b(block|paravertebral|ESP|IVRA)\b/i, 'a nerve or regional block'],
  [/arterial line/i, 'an arterial line'],
  [/\bTEE\b/i, 'transesophageal echocardiography'],
  [/\bMAC\b|sedation/i, 'sedation instead of general anesthesia'],
  [/\bmask\b(?!.*\bLMA\b)/i, 'an inhalational mask induction'],
  [/neuromonitoring|neurophysiology|nerve monitoring|\bEEG\b/i, 'neuromonitoring'],
];

/** The same test the operating room applies before it starts a case (world/js/periop.js canRun). */
export const runsInRoom = (e) => !!e && !!e.engineSupported && /^\W*general/i.test(e.anesthesia || '');
const isEndo = (e) => /^endo/i.test((e && e.room) || '');

/**
 * @param e        one row of the schedule, with the population rule already applied (world/js/cases.js loadSchedule)
 * @param hasEndo  whether this building has its endoscopy suite set up
 * @returns { kind, booked, notRun: string[], asBooked: boolean, line, short, tag }
 *   line   one or two plain sentences for the bay
 *   short  a few words for a list row or a status bar
 *   tag    a stable code for checks and records
 */
export function offerFor(e, { hasEndo = true } = {}) {
  const booked = String((e && e.anesthesia) || '').trim();
  if (!e) return { kind: 'plan-only', booked, notRun: [], asBooked: false, tag: 'none', short: 'no patient', line: '' };
  if (!e.engineSupported) {
    return { kind: 'plan-only', booked, notRun: [], asBooked: false, tag: 'outside-range', short: 'chart and care plan only',
      line: `Chart and care plan only. You can read the chart, interview the patient and write the plan. No case runs for this patient: ${e.engineNote || 'outside the simulator\'s range'}.` };
  }
  if (runsInRoom(e)) {
    const notRun = NOT_RUN.filter(([re]) => re.test(booked)).map(([, what]) => what), program = !!e.cnRubric;
    const asBooked = !notRun.length;
    return { kind: 'case', booked, notRun, asBooked, tag: asBooked ? 'case-as-booked' : 'case-plainer-than-booked', short: asBooked ? 'whole case runs' : 'runs as a plain general anesthetic',
      line: asBooked
        ? `What will run: ${ROOM_RUNS}${program ? ', against the program\'s own rubric for this scenario' : ''}.`
        : `What will run is plainer than what is booked. Booked: ${booked}. The room runs ${ROOM_RUNS}. Not run here: ${notRun.join('; ')}. Your care plan can still plan the booked technique; the case in the room is scored against the general-anesthesia rubric only.` };
  }
  if (isEndo(e) && hasEndo) {
    return { kind: 'decision', booked, notRun: ['sedation with the patient breathing for themselves'], asBooked: false, tag: 'endo-decision', short: 'decide at the bedside; only general anesthesia runs',
      line: `Booked: ${booked}. You decide at the bedside how the case is done. Only a conversion to general anesthesia runs on the simulator; sedation is recorded as your decision and is not run.` };
  }
  return { kind: 'plan-only', booked, notRun: [], asBooked: false, tag: 'technique-not-run', short: 'chart and care plan only',
    line: `Chart and care plan only. You can read the chart, interview the patient and write the plan. Booked: ${booked}. No case runs for this patient: the operating room in this building runs general anesthetics with a tube, and nothing else yet. The classic Student Workstation has an operating-room step of its own, but it waits for an instructor at a second screen, so it is not offered from this bay.` };
}

/** The whole schedule sorted into the three answers, for the pilot's list and for the checks. */
export function sortSchedule(patients, opts) {
  const out = { case: [], decision: [], 'plan-only': [] };
  for (const p of patients) { const o = offerFor(p, opts); out[o.kind].push({ id: p.id, tag: o.tag, booked: o.booked, notRun: o.notRun }); }
  return out;
}
