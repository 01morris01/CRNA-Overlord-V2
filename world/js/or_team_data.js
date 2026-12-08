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
export const FIELD = [0, 1.17, 0.45];      // fallback only (when the patient has no sternal-notch landmark): the generic mid-abdomen
/** THE FIELD is the umbilicus of THIS patient: the sternal notch's z (from the figure's own landmark) plus UMB_BELOW_NOTCH metres toward the feet. Engineering assumption (about 0.42 m for an adult; needs faculty/anatomy review). */
export const UMB_BELOW_NOTCH = 0.42;
// `at` x is metres across from the table's centre; `dz` is metres along from the umbilicus (feet-ward positive): the operators stand at the patient's sides at abdomen level, 0.1 to 0.5 m below the umbilicus
export const PLACES = {
  surgeon: { at: [0.63, 0, 0], dz: 0.2, aim: [0, 0.2], face: 'field', file: 'surgeon' },      // the patient's LEFT, at the table's edge (the IV is in the patient's right arm; see the document, section 1b)
  scrub: { at: [-0.64, 0, 0], dz: 0.32, aim: [0, 0.32], face: 'field', file: 'scrub' },      // the patient's RIGHT, below the IV arm, holding the scope across the umbilicus
  circ: { at: [2.05, 0, 0], dz: 1.14, file: 'circulator', aim: [0.95, 0.15], spots: { A: [2.05, 1.14], B: [1.45, 1.14], C: [1.75, 1.29] }, back: [1.75, 1.66] },      // C: at the back table (centre `back`), where the supply pack is opened
};
export const DRAPE = { margin: 0.06, window: [0.10, 0.08] };      // the drape's head-end edge is this far (m) past the lowest ECG lead site toward the feet (an ether-screen edge at the upper chest is conventional: engineering assumption, needs faculty review); the fenestration's half sizes (across, along) centred on the umbilicus


// ---------------------------------------------------------------------------------------------------------------------------------
// STATE COUPLING (engineering assumptions, need faculty review; nothing here is scored, alarmed or compared with what the learner does)
// The timeline above is a clock of the SURGERY, and the clock only runs while the team is working. It stops (it does not end) at a gate when its
// condition is not met, and while the learner has asked the surgeon to pause. Case time, the engine and every learner action carry on.
// `needs`: 'airway' = the engine has the tube in (airwayDevice 'intubated') AND the learner has done at least one tube-position confirmation
// (end-tidal CO2, chest, breath sounds, epigastrium, misting) or secured the tube (js/cases.js C.airwayConfirmed).
export const GATES = [
  { id: 'prep', at: 45, needs: 'airway', who: 'scrub', ask: 'We will wait for the tube position to be confirmed before we prep.' },
  { id: 'incision', at: 200, needs: 'airway', who: 'surgeon', ask: 'Has the tube position been confirmed? We will wait.' },
];
export const GATE_REPEAT = 240;      // case seconds between repeats of the same question while it still stands
// What a pause asked for by the learner does to the stimulus handed to the engine (setSurgicalStimulus, nothing else): it ramps down to PAUSE.level over PAUSE.down
// seconds, and on resume ramps back to whatever the table gives at the clock where the team stopped, over PAUSE.up seconds. Engineering assumption.
export const PAUSE = { level: 0.1, down: 10, up: 15, ask: 'Pausing. Tell me when you want us to continue.', go: 'Continuing.' };
// While the team waits for the learner to say ready (induction not finished or not yet announced) it does not press: a neutral line now and then, never an alarm.
export const WAIT_PROMPTS = { first: 480, every: 360, lines: [
  { who: 'circ', text: 'We are here whenever you are ready.' }, { who: 'surgeon', text: 'Take the time you need.' }, { who: 'scrub', text: 'Nothing is needed from you yet.' }] };
export const IDLE_POSE = 'waiting';

/** Where things are, metres from the table's centre (x across, the patient's left is +x; z along, the head is -z), heights are ABOVE THE PATIENT'S SKIN where noted.
 *  Engineering assumptions for a laparoscopic umbilical hernia repair with a mesh (the case's own bay text); not anatomy teaching. */
export const ANCHORS = {
  umb: [0, 0, 0],                    // FIELD-RELATIVE (x, -, z from the umbilicus): the umbilicus = the middle of the drape's opening
  portL: [0.045, 0, 0.035],          // working ports lateral to the umbilicus, the patient's left and right, one a little below it and one a little above, so that the two handles do not cross
  portR: [-0.04, 0, -0.04],
  tray: [0.0, 1.22, 0.38],           // FIELD-RELATIVE: the instrument tray over the patient's thighs, its post beyond the foot end of the table, x,y,z (y metres above the floor): a prop made in code (js/or_team.js), a simple stand-in
  monitor: [-1.05, 1.6, 0.95],       // the laparoscopy monitor: a screen on a stand at the patient's right and foot-ward (made in code), across the table from the surgeon, who stands on the patient's left
  tower: [1.72, 1.30, 0.75],         // the pendant's controls / insufflator the circulating nurse works at (from spot B beside it, 0.25 m clear of its bounding box); the room's pendant's box spans x 1.31 to 2.35 and z 0.16 to 0.87 from the umbilicus
};

// ---------------------------------------------------------------------------------------------------------------------------------
// WHAT EACH FIGURE DOES. SCRIPT[phase][role] is a list of [until, act]: `until` is seconds into the phase (case clock, the effective one), the first entry whose
// `until` has not passed is the act. act: { L, R, look, say? }. L and R are [where, tool]: where is an ANCHOR name, 'chest' (hands held up, sterile),
// 'chart' (low, writing) or 'tray'/'handoff'/'umb'/'portL'/'portR'/'edgeL'/'edgeR' (the drape's near edge); tool is a TOOLS id or null.
// look: 'anaes' | 'field' | 'monitor' | 'tray' | 'patient'. Each act's `note` is for the document. NONE of this reacts to the patient.
const W = [[1e9, { L: ['chest', null], R: ['chest', null], look: 'anaes' }]];
export const SCRIPT = {
  handover: {
    surgeon: [[1e9, { L: ['chest', null], R: ['chest', null], look: 'anaes' }]],
    scrub: [[1e9, { L: ['chest', null], R: ['chest', null], look: 'tray' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['chart', 'pen'], look: 'anaes', stroke: 'write' }]] },
  timeout: {
    surgeon: [[1e9, { L: ['chest', null], R: ['chest', null], look: 'patient' }]],
    scrub: [[1e9, { L: ['chest', null], R: ['chest', null], look: 'surgeon' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['chart', 'pen'], look: 'anaes', stroke: 'write' }]] },
  prep: {
    surgeon: [[1e9, { L: ['chest', null], R: ['chest', null], look: 'field' }]],
    scrub: [[6, { L: ['chest', null], R: ['tray', 'prepstick'], look: 'tray' }], [1e9, { L: ['chest', null], R: ['umb', 'prepstick'], look: 'field', stroke: 'circle' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['pack', null], look: 'pack', at: 'C', stroke: 'open' }]] },
  drape: {
    surgeon: [[3, { L: ['chest', null], R: ['chest', null], look: 'tray' }], [1e9, { L: ['umb', null], R: ['umbSide', null], look: 'field', stroke: 'smooth' }]],
    scrub: [[3, { L: ['chest', null], R: ['chest', null], look: 'tray' }], [1e9, { L: ['umb', null], R: ['chest', null], look: 'field', stroke: 'smooth' }]],      // her right hand stays up: from her place below the IV arm the far side of the field is out of its reach
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['chart', 'pen'], look: 'field', stroke: 'write' }]] },
  incision: {
    surgeon: [[3, { L: ['chest', null], R: ['chest', null], look: 'field' }], [13, { L: ['umb', null], R: ['umb', 'scalpel'], look: 'field', stroke: 'cut' }], [17, { L: ['chest', null], R: ['chest', null], look: 'field' }], [1e9, { L: ['umb', null], R: ['umbHigh', 'trocar'], look: 'field', stroke: 'push' }]],
    scrub: [[1e9, { L: ['umbSide', 'suction'], R: ['chest', null], look: 'field' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['tower', null], look: 'tower', at: 'B' }]] },
  exposure: {
    surgeon: [[18, { L: ['umb', null], R: ['portR', 'trocar'], look: 'field', stroke: 'push' }], [38, { L: ['umb', null], R: ['portL', 'trocar'], look: 'field', stroke: 'push' }], [1e9, { L: ['portL', 'grasper'], R: ['portR', 'grasper2'], look: 'monitor', stroke: 'work' }]],
    scrub: [[1e9, { L: ['umbHigh', 'scope'], R: ['chest', null], look: 'field' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['tower', null], look: 'tower', at: 'B' }]] },
  dissection: {
    surgeon: [[1e9, { L: ['portL', 'grasper'], R: ['portR', 'grasper2'], look: 'monitor', stroke: 'work' }]],
    scrub: [[1e9, { L: ['umbHigh', 'scope'], R: ['chest', null], look: 'field' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['tower', null], look: 'tower', at: 'B' }]] },
  quiet: {
    surgeon: [[1e9, { L: ['portL', 'grasper'], R: ['portR', 'grasper2'], look: 'monitor', stroke: 'steady' }]],
    scrub: [[1e9, { L: ['umbHigh', 'scope'], R: ['tray', 'mesh'], look: 'field' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['tower', null], look: 'tower', at: 'B' }]] },
  resume: {
    surgeon: [[1e9, { L: ['portL', 'grasper'], R: ['portR', 'driver'], look: 'monitor', stroke: 'work' }]],
    scrub: [[1e9, { L: ['umbHigh', 'scope'], R: ['chest', null], look: 'field' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['tower', null], look: 'tower', at: 'B' }]] },
  closing: {
    surgeon: [[40, { L: ['portL', 'grasper'], R: ['portR', 'driver'], look: 'monitor', stroke: 'steady' }], [1e9, { L: ['umb', 'grasper'], R: ['umb', 'driver'], look: 'field', stroke: 'stitch' }]],
    scrub: [[40, { L: ['umbHigh', 'scope'], R: ['chest', null], look: 'field' }], [1e9, { L: ['umbSide', 'suction'], R: ['chest', null], look: 'field' }]],
    circ: [[60, { L: ['chart', 'clipboard'], R: ['tower', null], look: 'tower', at: 'B' }], [1e9, { L: ['chart', 'clipboard'], R: ['chart', 'pen'], look: 'anaes', stroke: 'write' }]] },
  dressing: {
    surgeon: [[1e9, { L: ['chest', null], R: ['chest', null], look: 'field' }]],
    scrub: [[1e9, { L: ['umb', null], R: ['umbSide', 'dressing'], look: 'field', stroke: 'smooth' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['chart', 'pen'], look: 'anaes', stroke: 'write' }]] },
  done: {
    surgeon: [[1e9, { L: ['chest', null], R: ['chest', null], look: 'anaes' }]],
    scrub: [[1e9, { L: ['chest', null], R: ['chest', null], look: 'field' }]],
    circ: [[1e9, { L: ['chart', 'clipboard'], R: ['chart', 'pen'], look: 'anaes', stroke: 'write' }]] },
};
/** What each role does when the team is NOT working (waiting to be told ready, held at a gate, or held at the learner's request): the safe point. */
export const HOLD_ACT = {
  surgeon: { L: ['chest', null], R: ['chest', null], look: 'idle' },
  scrub: { L: ['chest', null], R: ['chest', null], look: 'idle' },
  circ: { L: ['chart', 'clipboard'], R: ['chart', null], look: 'idle' },
};
/** Which ports show, by phase and seconds into it: [phase, from]. A port is a short cannula standing in the abdomen; the umbilical one first. */
export const PORTS = { umb: ['incision', 24], portR: ['exposure', 14], portL: ['exposure', 34], gone: ['closing', 48] };
export const actAt = (phase, role, u) => { const list = ((SCRIPT[phase] || {})[role]) || W; for (const [until, act] of list) if (u < until) return act; return list[list.length - 1][1]; };
