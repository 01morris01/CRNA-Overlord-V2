// or_team_data.js: the surgical team's day in the operating room, as ONE table, and where the team stands.
//
// ENGINEERING ASSUMPTIONS, NOT CLINICAL CONTENT, NEED FACULTY REVIEW. Every number below (when each phase starts, how long a ramp takes,
// every stimulus level) was chosen by the engineer building this room so that the physiology engine's surgical-stimulus term has something
// plausible to move with. None is sourced. Nothing in this file is scored, alarmed, thresholded or compared with what the learner does,
// and the team reacts to nothing clinical: its lines are the plain announcements of a procedure going on (time-out, prep, drape,
// incision, closing, dressing, done), never a comment on the patient. The procedure itself is not named: the figures work at one
// generic field over the abdomen for every case, which is a stand-in and is not anatomy for any particular operation.
//
// at     seconds of case (simulated) clock after the learner tells the surgeon they are ready (js/cases.js `ready`)
// stim   the level handed to the engine's setSurgicalStimulus (0..1) that the phase ramps toward, `ramp` seconds from where it was
// pose   what the figures do (js/or_team.js): waiting | prep | field | steady | stepback
// lines  who says what, `after` seconds into the phase. who: surgeon | scrub | circ
export const SURGERY = [
  { id: 'handover',    at: 0,   stim: 0,    ramp: 0,  pose: 'waiting',  label: 'Handover to the team', lines: [{ who: 'surgeon', after: 1, text: 'Thank you. We will do the surgical time-out now.' }] },
  { id: 'timeout',     at: 8,   stim: 0,    ramp: 0,  pose: 'waiting',  label: 'Surgical time-out', lines: [{ who: 'surgeon', after: 0, text: 'Surgical time-out. Everyone stop, please.' }, { who: 'scrub', after: 14, text: 'Patient, procedure and site read back.' }, { who: 'circ', after: 26, text: 'Time-out complete.' }] },
  { id: 'prep',        at: 45,  stim: 0,    ramp: 0,  pose: 'prep',     label: 'Skin prep', lines: [{ who: 'scrub', after: 0, text: 'Prepping the skin.' }] },
  { id: 'drape',       at: 130, stim: 0,    ramp: 0,  pose: 'prep',     label: 'Draping', lines: [{ who: 'surgeon', after: 0, text: 'Draping.' }] },
  { id: 'incision',    at: 200, stim: 0.5,  ramp: 8,  pose: 'field',    label: 'Incision', lines: [{ who: 'surgeon', after: 0, text: 'Incision.' }] },
  { id: 'exposure',    at: 230, stim: 0.65, ramp: 20, pose: 'field',    label: 'Exposure' },
  { id: 'dissection',  at: 330, stim: 0.8,  ramp: 20, pose: 'field',    label: 'Main part: heavier work', lines: [{ who: 'scrub', after: 2, text: 'Retracting.' }] },
  { id: 'quiet',       at: 480, stim: 0.35, ramp: 25, pose: 'steady',   label: 'Main part: lighter work' },
  { id: 'resume',      at: 560, stim: 0.7,  ramp: 15, pose: 'field',    label: 'Main part: heavier work again' },
  { id: 'closing',     at: 720, stim: 0.15, ramp: 20, pose: 'steady',   label: 'Closing', lines: [{ who: 'surgeon', after: 0, text: 'We are starting to close.' }] },
  { id: 'dressing',    at: 840, stim: 0.05, ramp: 15, pose: 'steady',   label: 'Dressing', lines: [{ who: 'scrub', after: 0, text: 'Dressing going on.' }] },
  { id: 'done',        at: 900, stim: 0,    ramp: 30, pose: 'stepback', label: 'Done', lines: [{ who: 'surgeon', after: 0, text: 'We are done. The dressing is on.' }] },
];
export const END_AT = 960;      // the timeline holds its last phase; this is only where "done" has had time to settle

/** The stimulus level the table gives at `t` seconds after ready: piecewise linear through the phases' ramps (a phase that starts
 *  before the last ramp has finished ramps on from wherever that had reached). */
export function stimulusAt(t, table = SURGERY) {
  const pts = [[0, 0]];
  const val = (x) => { for (let i = pts.length - 1; i >= 0; i--) if (pts[i][0] <= x) { const a = pts[i], b = pts[i + 1]; return b ? a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0] || 1) : a[1]; } return 0; };
  for (const p of table) { const v0 = val(p.at); while (pts.length && pts.at(-1)[0] >= p.at) pts.pop(); pts.push([p.at, v0]); if (p.ramp > 0) pts.push([p.at + p.ramp, p.stim]); else pts[pts.length - 1][1] = p.stim; }
  if (t <= 0) return 0; return val(t);
}
export const phaseAt = (t, table = SURGERY) => { let k = 0; for (let i = 0; i < table.length; i++) if (t >= table[i].at) k = i; return table[k]; };
export const phaseIndex = (id, table = SURGERY) => table.findIndex((p) => p.id === id);

/** Where each figure stands, metres from the table's centre at floor level: x across (the patient's left is +x, the head is -z), z along.
 *  `face` is the point (relative to the table's centre, y up from the floor) they look at while working. FIELD is the generic field. */
export const FIELD = [0, 1.17, 0.45];      // engineering assumption: mid-abdomen of a patient lying with the head toward -z
export const PLACES = {
  surgeon: { at: [-0.80, 0, 0.45], face: 'field', file: 'surgeon' },
  scrub: { at: [0.82, 0, 0.78], face: 'field', file: 'scrub' },
  circ: { at: [1.75, 0, 1.30], face: 'table', file: 'circulator' },
};
export const DRAPE = { top: 0.15, window: [0.08, 0.15] };      // z (m from the table's centre) of the drape's head-end edge: below the lower-chest lead sites and the arms; the opening's half sizes (across, along), centred on FIELD. Engineering assumptions
