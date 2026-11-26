// effects.js: the one table that says, for every thing a learner can do or decide in a room, whether the simulation is
// affected by it. Three standings:
//   simulated  the engine's state changes because of it (a drug, the ventilator, the blade, the mask)
//   reads      nothing changes, and what is said back is read from the engine at that moment (vital signs, train of four)
//   recorded   nothing changes and nothing is read: the action is written into the record with its time, and that is all
// The step list and every debrief print "recorded, not simulated" from this table, so a learner is never left to assume that
// cricoid pressure, a fixed auscultation sentence or a position plan changed the simulated patient.
// tools/effects_check.mjs walks every action against the real engine and fails if this table disagrees with what the engine does.
export const RECORDED_LABEL = 'recorded, not simulated';
export const EFFECT_TEXT = { simulated: 'simulated', reads: 'reads the simulation', recorded: RECORDED_LABEL };
export const ACTION_EFFECT = {
  ppe: 'recorded', timeout: 'recorded', spo2: 'reads', nibp: 'reads', ecg: 'reads', baseline: 'reads',
  machine: 'recorded', suction: 'recorded', airwaykit: 'recorded', iv: 'recorded',
  sniff: 'recorded', preox: 'simulated', eto2: 'reads',
  cricoid: 'recorded', lash: 'reads', mask: 'simulated', apnea: 'reads', reassess1: 'reads', eyes: 'recorded', tof: 'reads', callready: 'recorded',
  open: 'recorded', blade: 'simulated', view: 'recorded', tube: 'recorded', bladeout: 'recorded', stylet: 'recorded', cuff: 'recorded', circuit: 'recorded',
  etco2: 'reads', chest: 'reads', breath: 'reads', epigastric: 'reads', mist: 'reads', uncricoid: 'recorded', secure: 'recorded',
  reassess2: 'reads', agentcheck: 'reads', ready: 'simulated', closing: 'simulated',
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
export const effectOf = (id) => ACTION_EFFECT[id] || null;
export const isRecorded = (id) => ACTION_EFFECT[id] === 'recorded';
/** The short tag for a step-list button or a debrief line: '' for anything the simulation is involved in. */
export const tagFor = (id) => (ACTION_EFFECT[id] === 'recorded' ? RECORDED_LABEL : '');
/** Every recorded-only action in a case's `done` record, in the order it was done. */
export function recordedDone(done, labelOf = (id) => id) {
  return Object.entries(done || {}).filter(([id]) => ACTION_EFFECT[id] === 'recorded').sort((a, b) => a[1].t - b[1].t).map(([id, d]) => ({ id, t: d.t, label: labelOf(id), note: EFFECT_NOTE[id] || '' }));
}
