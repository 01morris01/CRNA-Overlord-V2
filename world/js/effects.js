// effects.js: the one table that says, for every thing a learner can do or decide in a room, whether the simulation is
// affected by it. Three standings:
//   simulated  the engine's state changes because of it (a drug, the ventilator, the blade, the mask)
//   reads      nothing changes, and what is said back is read from the engine at that moment (vital signs, train of four)
//   recorded   nothing changes and nothing is read: the action is written into the record with its time, and that is all
// The step list and every debrief print "recorded, not simulated" from this table, so a learner is never left to assume that
// cricoid pressure, a fixed auscultation sentence or a position plan changed the simulated patient.
// tools/effects_check.mjs walks every action against the real engine and fails if this table disagrees with what the engine does.
// Two actions depend on the room: `ready` and `closing` (and the two asks of the surgeon) reach the engine only through the surgical team's timeline
// (js/cases.js C.surgery). In a STAGED case (C.staged: the operation comes later, js/theatre.js) they reach nothing and are recorded only: effectFor(id, C) says which.
import { SURGERY, PAUSE, stimulusAt } from './or_team_data.js';
const FIRST_STIM_AT = SURGERY.find((q) => q.stim > 0).at;      // the incision: where the team's timeline first hands the engine a stimulus
export const RECORDED_LABEL = 'recorded, not simulated';
export const EFFECT_TEXT = { simulated: 'simulated', reads: 'reads the simulation', recorded: RECORDED_LABEL };
export const ACTION_EFFECT = {
  ppe: 'recorded', timeout: 'recorded', spo2: 'reads', nibp: 'reads', ecg: 'reads', baseline: 'reads',
  machine: 'recorded', suction: 'recorded', airwaykit: 'recorded', iv: 'recorded',
  sniff: 'recorded', preox: 'simulated', eto2: 'reads',
  cricoid: 'recorded', lash: 'reads', mask: 'simulated', apnea: 'reads', reassess1: 'reads', eyes: 'recorded', tof: 'reads', callready: 'recorded',
  open: 'recorded', blade: 'simulated', view: 'recorded', tube: 'recorded', bladeout: 'recorded', stylet: 'recorded', cuff: 'recorded', circuit: 'recorded',
  etco2: 'reads', chest: 'reads', breath: 'reads', epigastric: 'reads', mist: 'reads', uncricoid: 'recorded', secure: 'recorded',
  reassess2: 'reads', agentcheck: 'reads', ready: 'simulated', closing: 'simulated', pausesurg: 'simulated', resumesurg: 'simulated',
  spont: 'reads', untape: 'recorded', suctionop: 'recorded', loosen: 'recorded', reassess3: 'reads', commands: 'reads', cuffdown: 'recorded', extubate: 'simulated',
  o2device: 'simulated', obstruction: 'reads', stable: 'reads', handover: 'recorded',
};
/** What "recorded" means for the few actions where a learner could reasonably expect more. */
export const EFFECT_NOTE = {
  cricoid: 'timed for the rubric; the simulated patient is not affected', uncricoid: 'timed for the rubric; the simulated patient is not affected',
  sniff: 'the figure is posed where it can be; oxygen reserve and the view at laryngoscopy do not change',
  view: 'the same sentence for every patient: the view is not simulated', tube: 'the engine places the tube when its timed attempt ends',
  bladeout: 'refused until the engine has the tube in; nothing else depends on it', stylet: 'refused until the engine has the tube in; nothing else depends on it',
  circuit: 'refused until the engine has the tube in; it switches the gas trace on the monitor and end-tidal CO2 cannot be confirmed without it; the simulated ventilator works either way',
  cuff: 'refused until the engine has the tube in; no leak or aspiration is simulated', cuffdown: 'extubation does not depend on it', secure: 'refused until the engine has the tube in; an unsecured tube does not move in the simulation',
  chest: 'read from the engine: the tube must be in and a breath must be moving gas; the finding is otherwise always the normal one', breath: 'read from the engine: the tube must be in and a breath must be moving gas; the finding is otherwise always the normal one', epigastric: 'read from the engine: the tube must be in and a breath must be moving gas; the finding is otherwise always the normal one', mist: 'read from the engine: the tube must be in and a breath must be moving gas; the finding is otherwise always the normal one',
  timeout: 'allergies and consent are not checked by the simulation', machine: 'no machine fault is simulated', handover: 'ends the case',
  ready: 'engine: through the surgical team only. The team starts its time-out and prep at stimulus 0; the surgical stimulus handed to the engine (setSurgicalStimulus) first rises at the incision, ABOUT ' + FIRST_STIM_AT + ' s of operating time after you say ready, and only once the tube position is confirmed (the team waits for that, it does not refuse you). In a staged case it is recorded, not simulated.',
  closing: 'engine: through the surgical team only. If the team has not announced closing, its timeline jumps to closing and the stimulus handed to the engine ramps toward the closing level (setSurgicalStimulus, 20 s). In a staged case it changes nothing: recorded, not simulated.',
  pausesurg: 'engine only after the incision: the stimulus handed to the engine ramps down to a low level and the team stops at a safe point (engineering assumption, needs faculty review). Before incision, or in a staged case, nothing changes: recorded, not simulated.',
  resumesurg: 'engine only if the team was paused after the incision: the stimulus ramps back to the table\'s level for where the team stopped. Otherwise recorded, not simulated.',
  spo2: 'connects the reading; the site you choose does not change it', nibp: 'connects the reading; the arm you choose does not change it', ecg: 'connects the reading',
};
/** Decisions that are kept in the record and change nothing in the simulation. */
export const DECISIONS = {
  'endo-sedation': { where: 'Pre-op holding, a patient booked for sedation', what: 'Proceed as booked: sedation with propofol', effect: 'recorded', note: 'no case starts: sedation is not simulated' },
  'endo-postpone': { where: 'Pre-op holding, a patient booked for sedation', what: 'Postpone and speak to the endoscopist', effect: 'recorded', note: 'nothing further happens for this patient' },
  'endo-convert': { where: 'Pre-op holding, a patient booked for sedation', what: 'Convert to general anesthesia', effect: 'simulated', note: 'starts a rapid sequence case in the endoscopy suite' },
  'pilot-proceed': { where: 'Pre-op holding, pilot content set', what: 'Proceed today', effect: 'simulated', note: 'the case may then be taken to the operating room; the decision itself is not graded' },
  'pilot-postpone': { where: 'Pre-op holding, pilot content set', what: 'Optimize first and postpone', effect: 'recorded', note: 'no case today; nothing is optimized in the simulation' },
  'pilot-consult': { where: 'Pre-op holding, pilot content set', what: 'Consult before deciding', effect: 'recorded', note: 'the consult and its answer are not simulated' },
  sequence: { where: 'Pre-op holding', what: 'Standard induction or rapid sequence', effect: 'simulated', note: 'selects the scenario and the rubric' },
  unplanned: { where: 'Pre-op holding', what: 'Go without a care plan, as practice', effect: 'recorded', note: 'the case is identical' },
  assist: { where: 'Operating room', what: 'Step list or from memory; opening the rubric', effect: 'recorded', note: 'kept as the assistance level; the simulation is identical' },
  position: { where: 'Operating room', what: 'The position plan (ramped, lateral, semi-upright)', effect: 'recorded', note: 'the figure is posed where it can be; no physiology changes' },
  site: { where: 'Operating room', what: 'Which finger and which arm for the oximeter and the cuff', effect: 'recorded', note: 'a reading does not depend on the site' },
  careplan: { where: 'Student Workstation', what: 'The content of the care plan', effect: 'recorded', note: 'graded by the workstation; in the 3D room only "submitted or not" is read' },
};
/** The standing of an action in THIS case. The table above is the standing when the team is in the room and working. In a staged case `ready`, `closing` and the two asks of the surgeon reach nothing and are
 *  recorded; before the incision, or when the stimulus is already at the pause level, `pausesurg` changes nothing in the engine either, and `resumesurg` changes something only if the team is paused and
 *  the table's level for where it stopped is not the level the engine has been given. */
export const ROOM_DEPENDENT = ['ready', 'closing', 'pausesurg', 'resumesurg'];
export function effectFor(id, C) {
  const base = ACTION_EFFECT[id] || null; if (!C || !ROOM_DEPENDENT.includes(id)) return base; if (C.staged) return 'recorded';
  const S = C.surgery; if (id === 'pausesurg') return S && S.on && !S.paused && S.level > PAUSE.level + 0.02 ? 'simulated' : 'recorded';
  if (id === 'resumesurg') return S && S.on && S.paused && Math.abs(stimulusAt(S.eff) - S.level) > 0.02 ? 'simulated' : 'recorded';
  return base;
}
export const effectOf = (id) => ACTION_EFFECT[id] || null;
export const isRecorded = (id) => ACTION_EFFECT[id] === 'recorded';
/** The short tag for a step-list button or a debrief line: '' for anything the simulation is involved in. */
export const tagFor = (id, C) => (effectFor(id, C) === 'recorded' ? RECORDED_LABEL : '');
/** Every recorded-only action in a case's `done` record, in the order it was done. */
export function recordedDone(done, labelOf = (id) => id) {
  return Object.entries(done || {}).filter(([id, d]) => ACTION_EFFECT[id] === 'recorded' || (d && d.effect === 'recorded')).sort((a, b) => a[1].t - b[1].t).map(([id, d]) => ({ id, t: d.t, label: labelOf(id), note: EFFECT_NOTE[id] || '' }));
}
