// cases.js: the day's patients, and the engine that takes one of them through a whole anesthetic.
//
// Nothing clinical is decided here. The patients, charts and answer keys are the app's own mock OR day (data/mock-or-day).
// The physiology, drugs, airway and ventilator are the app's own engine (crisis-sim), driven through the same SimRunner the
// instructor console uses, with the same order vocabulary Booth understands (ui/boothOrders.js). The steps, their wording,
// their points and their pass rule are the program's own rubrics (data/rubrics): standard induction, rapid sequence
// induction, emergence. This module connects what the learner does in the room to those three things and keeps a plain
// record of what was observed. It touches no page and no 3D: it can be run on its own.
//
// Two things a reader should know:
//   * Carbon dioxide. The engine's original rule lets CO2 climb far too fast in a breathing patient (the defect written up in
//     docs/overlord-world/CO2-FACULTY-REVIEW.md). In this room the prepared correction is switched on by default, because a
//     monitor that reads 100 mmHg in a breathing patient teaches something false. The correction has not been reviewed by
//     faculty; the classic simulator is unchanged; `co2: 'legacy'` restores the original rule here.
//   * Scoring. Where a rubric item is one the engine can observe, the engine's own rule scores it. Where the rubric says an
//     instructor observes it, this record marks it from what was done in the room. That is practice evidence, not a grade.
import { SimRunner } from '../../crisis-sim/ui/simRunner.js';
import { attachCo2Record } from './co2_record.js';
import { parseStudentOrders, resolveDose, ORDER_DRUGS, describeOrders } from '../../ui/boothOrders.js';
import { createWaveformRenderer } from '../../ui/liveWaveformRenderer.js';
import { readStudentSession, writeStudentSession } from '../../ui/studentChannel.js';
import { planKey } from '../../core/userScope.js';
import { assessPopulation, applyPopulationRuleToIndex } from '../../crisis-sim/sim/supportedPopulation.js';
import { RECORDED_LABEL } from './effects.js';
import { contentSet } from '../../core/contentSet.js';      // which patients, charts, keys, checklists and scenarios: data/world/pilot.json
import * as pilotKey from '../../core/pilotKey.js';
import { SURGERY, stimulusAt, phaseAt, phaseIndex, GATES, GATE_REPEAT, PAUSE, WAIT_PROMPTS } from './or_team_data.js';      // the surgical team's timeline: ONE table of engineering assumptions that need faculty review

const ROOT = new URL('../../', import.meta.url), memo = new Map();
const J = (p, fetchImpl = globalThis.fetch) => { if (!memo.has(p)) memo.set(p, fetchImpl(new URL(p, ROOT)).then((r) => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); })); return memo.get(p); };
export const loadSchedule = (f) => contentSet(f).then((set) => J(set.index, f)).then((d) => applyPopulationRuleToIndex(d).patients);   // the population rule sits on top of the file's own flags
export const loadChart = (id, f) => contentSet(f).then((set) => J(`${set.patients}/${id}.json`, f));
const keyMemo = new Map();      // a key that has not been released yet (null) is asked for again next time
/** A patient's answer key, or null. In a page it comes through core/pilotKey.js: for the pilot set the server releases it only after this
 *  student's plan or decision for the patient is on record. With a stand-in fetch (Node checks) it is read as a file. */
export const loadKey = async (id, f) => { if (keyMemo.has(id)) return keyMemo.get(id); const set = await contentSet(f), key = f ? await J(`${set.keys}/${id}.json`, f).catch(() => null) : await pilotKey.loadKey('/' + set.keys, id); if (key) keyMemo.set(id, key); return key; };
/** Put a bedside decision on record with the server (where it holds the keys), then fetch the key it releases. */
export const keyAfterDecision = async (id, decision) => { const set = await contentSet(), key = await pilotKey.keyAfterPlan('/' + set.keys, id, decision, 'decision'); if (key) keyMemo.set(id, key); return key; };
/** Where the learner's pre-op work on a patient stands, read from what the Student Workstation itself saved. */
export function planStatus(id, storage = globalThis.localStorage) {
  try { const r = JSON.parse(storage.getItem(planKey(storage, id)) || 'null'); return { started: !!(r && r.values), submitted: !!(r && r.submittedAt), percent: r && r.grade && Number.isFinite(r.grade.percent) ? r.grade.percent : null }; } catch (e) { return { started: false, submitted: false, percent: null }; }
}
/** Point the Student Workstation at a patient, keeping any progress already made with that patient. */
export function pointWorkstationAt(id, storage = globalThis.localStorage) { const s = readStudentSession(storage); if (!s || s.patientId !== id) writeStudentSession(storage, { patientId: id, step: 'chart', reviewed: {}, questions: 0, autoInterview: false, updatedAt: Date.now() }); }

// ---- drugs that can be drawn up: the engine's own list, with the syringe-label color of each class (the standard user-applied
// label colours: induction agents yellow, benzodiazepines orange, opioids blue, relaxants red, their reversal agents the same
// color with white stripes, vasopressors violet, anticholinergics green). Set from the standard by an AI; not faculty-reviewed.
export const DRUG_CLASS = { induction: ['Induction agent', '#f2d021', 0], benzo: ['Benzodiazepine', '#f08a24', 0], opioid: ['Opioid', '#3f8fd6', 0], relaxant: ['Neuromuscular blocker', '#f0483c', 0], reversal: ['Relaxant reversal', '#f0483c', 1], antagonist: ['Opioid antagonist', '#3f8fd6', 1], pressor: ['Vasopressor', '#8a5fbf', 0], anticholinergic: ['Anticholinergic', '#58a856', 0], other: ['Other', '#e8e8e8', 0] };
const CLASS_OF = { Propofol: 'induction', Etomidate: 'induction', Ketamine: 'induction', Midazolam: 'benzo', Fentanyl: 'opioid', Rocuronium: 'relaxant', Vecuronium: 'relaxant', Pancuronium: 'relaxant', Succinylcholine: 'relaxant', Neostigmine: 'reversal', Sugammadex: 'reversal', Naloxone: 'antagonist', Phenylephrine: 'pressor', Ephedrine: 'pressor', Epinephrine: 'pressor', Atropine: 'anticholinergic', Glycopyrrolate: 'anticholinergic', Dantrolene: 'other', Albuterol: 'other' };
export const DRUGS = Object.keys(ORDER_DRUGS).map((name) => ({ name, unit: ORDER_DRUGS[name].unit, cls: CLASS_OF[name] || 'other' }));
const RELAXANTS = ['Rocuronium', 'Vecuronium', 'Pancuronium', 'Succinylcholine'], INDUCTION = ['Propofol', 'Etomidate', 'Ketamine'], REVERSAL = ['Sugammadex', 'Neostigmine'];
// ---- the shelf: every drug that can be on the cart for a case, in one of three standings (data/world/formulary.json):
//   modeled  the engine changes the patient when it is given (the engine's own nineteen, and lidocaine through its own call)
//   recorded  it can be drawn up, given and timed, and the record shows it, but nothing in the simulation changes; the label says so
//   refused   it is on the plan, but a learner would expect to see an effect the engine does not have, so it cannot be given here
// The file can add a concentration, a syringe and a reason. It can never promote a drug: "modeled" is decided here, by whether
// the engine really has a handler for that exact name.
const UNIT_MG = { mg: 1, mcg: 0.001, g: 1000 }, SYRINGES = [1, 3, 5, 10, 20, 30, 60], r3 = (v) => Math.round(v * 1000) / 1000;
export const fmtDose = (mg, unit = 'mg') => (unit === 'mcg' ? `${r3(mg * 1000)} mcg` : unit === 'g' && mg >= 1000 ? `${r3(mg / 1000)} g` : `${r3(mg)} mg`);
export function buildShelf(F) { const out = new Map(); for (const d of DRUGS) out.set(d.name, { name: d.name, engineName: d.name, tier: 'modelled', cls: d.cls, unit: d.unit, mgPerMl: null, syringeMl: null, reason: '', route: 'IV', stock: [] });
  for (const d of (F && F.drugs) || []) { if (!d || !d.name) continue; const base = out.get(d.name) || { name: d.name, engineName: null, cls: 'other', unit: 'mg', stock: [] }, engine = ORDER_DRUGS[d.name] ? d.name : d.name === 'Lidocaine' ? 'Lidocaine' : null;
    out.set(d.name, { ...base, engineName: engine, tier: engine ? 'modelled' : d.tier === 'recorded' ? 'recorded' : 'refused', cls: DRUG_CLASS[d.cls] ? d.cls : base.cls, unit: UNIT_MG[d.unit] ? d.unit : base.unit, mgPerMl: d.syringe && Number.isFinite(+d.syringe.mgPerMl) && +d.syringe.mgPerMl > 0 ? +d.syringe.mgPerMl : null, syringeMl: d.syringe && Number.isFinite(+d.syringe.ml) ? +d.syringe.ml : null, dilution: (d.syringe && d.syringe.dilution) || null, stock: Array.isArray(d.stock) ? d.stock : [], reason: d.reason || '', route: d.route || 'IV' }); }
  return out; }
export const loadFormulary = (f) => J('data/world/formulary.json', f).catch(() => null);

// ---- what can be done in the room. Each action is one thing a hand does; [label, phase]. The rubrics are mapped onto these.
export const ACTIONS = {
  ppe: ['Gloves and eye protection on', 'setup'], timeout: ['Call the anesthesia time-out', 'setup'], spo2: ['Pulse oximeter on', 'setup'], nibp: ['Blood pressure cuff on', 'setup'], ecg: ['ECG leads on', 'setup'], baseline: ['Read the baseline vital signs aloud', 'setup'],
  machine: ['Machine check confirmed', 'setup'], suction: ['Suction on and within reach', 'setup'], airwaykit: ['Airway equipment checked: blade light, tube, stylet, syringe', 'setup'], iv: ['IV access confirmed and running', 'setup'],
  sniff: ['Sniffing position', 'preox'], preox: ['Mask on, 100% oxygen', 'preox'], eto2: ['Call out the end-tidal oxygen', 'preox'],
  cricoid: ['Apply cricoid pressure', 'induce'], lash: ['Check the eyelash reflex', 'induce'], mask: ['Mask-ventilate for 30 seconds', 'induce'], apnea: ['Confirm unconsciousness and apnea', 'induce'], reassess1: ['Re-assess the vital signs', 'induce'], eyes: ['Tape the eyes', 'induce'], tof: ['Check the train of four', 'induce'], callready: ['Call: ready to intubate', 'induce'],
  open: ['Open the mouth', 'airway'], blade: ['Insert the laryngoscope blade', 'airway'], view: ['Name what you see', 'airway'], tube: ['Pass the tube through the cords, watching it pass', 'airway'], bladeout: ['Hold the tube, remove the blade', 'airway'], cuff: ['Inflate the cuff', 'airway'], stylet: ['Hold the tube, remove the stylet', 'airway'], circuit: ['Connect the breathing circuit', 'airway'],
  etco2: ['Confirm continuous end-tidal CO2', 'airway'], chest: ['Watch for symmetric chest rise', 'airway'], breath: ['Listen to both lungs', 'airway'], epigastric: ['Listen over the stomach', 'airway'], mist: ['Note misting in the tube', 'airway'], uncricoid: ['Release cricoid pressure', 'airway'], secure: ['Secure the tube', 'airway'],
  reassess2: ['Re-assess the vital signs', 'maintain'], agentcheck: ['Check the end-tidal agent and adjust', 'maintain'], ready: ['Tell the surgeon you are ready', 'maintain'], closing: ['The surgeon is closing: confirm with the team', 'emerge'],
  pausesurg: ['Ask the surgeon to pause', 'maintain'], resumesurg: ['Tell the surgeon to continue', 'maintain'],
  spont: ['Assess spontaneous breathing', 'emerge'], untape: ['Un-tape the eyes', 'emerge'], suctionop: ['Suction the oropharynx', 'emerge'], loosen: ['Loosen the tube tape', 'emerge'], reassess3: ['Check the patient is hemodynamically stable', 'emerge'], commands: ['Ask the patient to open their eyes and squeeze your hand', 'emerge'], cuffdown: ['Deflate the cuff', 'emerge'], extubate: ['Extubate', 'emerge'],
  o2device: ['Face mask oxygen on', 'handover'], obstruction: ['Check for airway obstruction', 'handover'], stable: ['Confirm the patient is stable for transfer', 'handover'], handover: ['Hand over to the PACU nurse', 'handover'],
};
export const PHASES = [['setup', 'Set up'], ['preox', 'Pre-oxygenate'], ['induce', 'Induce'], ['airway', 'Secure the airway'], ['maintain', 'Maintain'], ['emerge', 'Emerge'], ['handover', 'Hand over']];
// ---- words to actions: what a learner types or says, matched to the one thing a hand does. The first match wins, so the more
// specific phrases come first. Anything with a dose or a machine setting is Booth's to parse (ui/boothOrders.js), not this list.
const SAYS = [
  ['pausesurg', /(ask|tell|have) (the )?(surgeon|surgical team|team) to (pause|stop|hold)|pause (the )?(surgery|operation|case|surgeon)|surgeon,? (please )?(pause|stop|hold)/], ['resumesurg', /(tell|ask) (the )?(surgeon|surgical team|team) to (continue|resume|go on|proceed)|(surgeon,? )?(you may )?(continue|resume) (the )?(surgery|operation|now)|surgeon,? (please )?(continue|resume)/],
  ['untape', /un-?tape|tape (is )?off|remove (the )?(eye )?tape/], ['eyes', /tape (the |their |his |her )?eyes|eyes? (are )?taped|eye tape/], ['loosen', /loosen/], ['secure', /secure (the )?(tube|ett)|tape (the )?(tube|ett)|tube (is )?secured?/],
  ['cuffdown', /deflate/], ['cuff', /inflate|cuff (is )?up/], ['nibp', /blood pressure|\bbp\b|\bcuff\b|\bnibp\b/], ['spo2', /pulse ox|oximeter|sat(uration)? probe|\bspo2\b/], ['ecg', /\be[ck]g\b|\bleads?\b/],
  ['ppe', /glove|\bppe\b|eye protection|goggles/], ['timeout', /time-? ?out/], ['baseline', /baseline/], ['machine', /machine (check|is checked)|check(ed)? (the )?machine/],
  ['suctionop', /suction (the |his |her |their )?(oro|mouth|pharynx|airway)|suction (him|her|them|the patient)/], ['suction', /suction/], ['airwaykit', /airway (equipment|kit|set-?up)|blade light|check(ed)? (the |my )?(tube|blade|laryngoscope|stylet)/], ['iv', /\biv\b.*(patent|running|confirmed|in place|works|access)|iv access|check(ed)? (the )?iv|intravenous access|line (is )?(patent|running)/],
  ['sniff', /sniff/], ['eto2', /end-? ?tidal (o2|oxygen)|\beto2\b|expired oxygen/], ['etco2', /end-? ?tidal (co2|carbon)|\betco2\b|capno|co2 (waveform|trace)/], ['agentcheck', /end-? ?tidal (agent|sevo|des|iso|gas)|\bmac\b/],
  ['lash', /lash/], ['apnea', /apn(e|o)ea|apneic|unconscious|unresponsive|loss of consciousness/], ['callready', /ready to intubate/], ['closing', /clos(ing|ure)/], ['ready', /surgeon|endoscopist|incision|scope (in|can go)|you may (start|begin|cut)/],
  ['bladeout', /(remove|withdraw|take out) (the )?(blade|laryngoscope)|blade (is )?out/], ['blade', /blade|laryngoscop/], ['open', /open (the |his |her |their )?mouth|scissor/], ['commands', /open (your|their|his|her) eyes|squeeze|follow(s|ing)? commands?|wake up/],
  ['view', /\bi see\b|what (i|you) see|view of|grade (1|2|3|4|i+)\b|cords (are )?(in view|visuali[sz]ed|visible)|epiglottis|glottis/], ['stylet', /stylet/], ['tube', /(pass|advance|place|insert) (the )?(tube|ett)|tube (is )?(through|in\b)/], ['circuit', /circuit/],
  ['chest', /chest (rise|rising|is rising|movement)|watch (the )?chest/], ['breath', /breath sounds|listen to (both |the )?lungs?|auscultat|bilateral/], ['epigastric', /stomach|epigastr/], ['mist', /mist|condensation|fog/],
  ['uncricoid', /release (the )?cricoid|cricoid off/], ['cricoid', /cricoid/], ['spont', /spontaneous|breathing on (his|her|their) own/], ['extubate', /extubat|pull (the )?tube|remove (the )?(tube|ett)|tube (is )?out/],
  ['stable', /transfer|transport/], ['reassess', /vital|re-?assess|hemodynamic/], ['obstruction', /obstruct|airway (is )?(open|patent|clear)/], ['handover', /hand-? ?(over|off)|report to|give (a )?report|\bpacu\b/],
  ['tof', /train of four|\btof\b|twitch/], ['mask', /mask ventilat|bag (him|her|them|the patient)|ventilate/], ['oxygen', /face ?mask|oxygen|pre-?ox|denitrogenat|\bo2\b/], ['sniff', /position/],
];
/** The action a sentence names, or null. `extubated` decides what "oxygen on" means: pre-oxygenation before, a face mask after. */
export function matchAction(text, { extubated = false } = {}) { const t = String(text).toLowerCase(); for (const [id, re] of SAYS) if (re.test(t)) return id === 'oxygen' ? (extubated ? 'o2device' : 'preox') : id; return null; }
// rubric item -> the room actions that show it (all = performed, some = partial). Items the engine scores are left to the engine.
const MAP = {
  'carson-newman-standard-iv-induction': { 'standard-1': ['ppe'], 'standard-2': ['timeout'], 'standard-3': ['spo2', 'nibp', 'ecg', 'baseline'], 'standard-4': ['machine', 'suction', 'airwaykit', 'iv', '+drugs'], 'standard-5': ['sniff', 'preox', 'eto2', '+eto2>90'], 'standard-6': ['+induction'], 'standard-8': ['+relaxant', 'reassess1'], 'standard-9': ['apnea', 'eyes', '+tof0'],
    'standard-10': ['open', 'blade', 'view'], 'standard-11': ['tube', 'bladeout', 'cuff', 'stylet', 'circuit'], 'standard-12': ['etco2', 'chest', 'breath', 'epigastric'], 'standard-13': ['+agent', 'secure', '+ventmode', '+ventset'], 'standard-14': ['reassess2', 'ready', '+under3', '+sat:ready'] },
  'carson-newman-rsi-induction': { 'rsi-1': ['ppe'], 'rsi-2': ['timeout'], 'rsi-3': ['spo2', 'nibp', 'ecg'], 'rsi-3a': ['spo2'], 'rsi-3b': ['nibp'], 'rsi-3c': ['ecg'], 'rsi-3d': ['+prn'], 'rsi-4': ['baseline'], 'rsi-5': ['machine', 'suction', 'airwaykit', 'iv', '+drugs'], 'rsi-6': ['sniff'], 'rsi-8': ['eto2', '+eto2>90'], 'rsi-10': ['+induction', '+relaxant'], 'rsi-10b': ['+induction', '+relaxant'], 'rsi-12': ['reassess1'], 'rsi-13': ['apnea'], 'rsi-14': ['eyes'], 'rsi-15': ['callready'], 'rsi-16': ['+spo2on'],
    'rsi-17': ['open'], 'rsi-18': ['blade'], 'rsi-19': ['view'], 'rsi-20': ['tube'], 'rsi-21': ['tube'], 'rsi-22': ['bladeout'], 'rsi-23': ['stylet'], 'rsi-24': ['cuff'], 'rsi-25': ['circuit'], 'rsi-27': ['chest', 'breath', 'epigastric'], 'rsi-27a': ['chest'], 'rsi-27b': ['breath'], 'rsi-27c': ['epigastric'], 'rsi-27d': ['mist'], 'rsi-31': ['secure'], 'rsi-38': ['reassess2'], 'rsi-39': ['agentcheck'], 'rsi-40': ['ready', '+sat:ready'] },
  'carson-newman-anesthesia-emergence': { 'emergence-1': ['closing'], 'emergence-2': ['+agentoff'], 'emergence-3': ['+tofchecked', '+tof90'], 'emergence-4': ['spont', '+spontok'], 'emergence-5': ['untape'], 'emergence-6': ['suctionop', 'loosen', 'reassess3', '+sat:reassess3'], 'emergence-7': ['commands', '+awake', '+tof90', 'extubate'], 'emergence-8': ['o2device', 'obstruction', '+spo2on'], 'emergence-9': ['stable', 'handover', '+sat:stable'] },
};
// Items whose wording asks for a judgment this room cannot make (was it the right drug, the right dose, the right setting?). When the
// hands did the thing the item is marked done so the engine can close its rubric, and the sheet says in these words what was not judged.
// One guard only: saying a patient is ready or stable is not credited unless the oximeter is on and reading 90% or more at that moment,
// the same limit at which this room's monitor alarms.
const CAVEAT = { 'standard-6': 'given: choice, dose and order are not judged here', 'standard-8': 'given: agent and dose are not judged here', 'standard-13': 'set: the settings themselves are not judged here', 'standard-14': 'said: readiness is not judged beyond the saturation',
  'rsi-10': 'given: doses are not judged here', 'rsi-10b': 'drawn up and given: the doses themselves are not judged here', 'rsi-12': 'read: whether anything needed correcting is not judged here', 'rsi-38': 'read: whether anything needed correcting is not judged here', 'rsi-39': 'read: the adjustment itself is not judged here', 'rsi-40': 'said: readiness is not judged beyond the saturation',
  'emergence-6': 'done: stability is not judged beyond the saturation', 'emergence-9': 'said: stability is not judged beyond the saturation' };
// Which scenario and which rubric or checklist each kind of case runs against comes from the content set (core/contentSet.js). The pilot set's
// own map from checklist item to room action (data/pilot-original/checklists/room-map.json) is merged into MAP and CAVEAT when a case starts.
const OWN = { standard_iv_healthy_001: 'standard', rsi_full_stomach_001: 'rsi', rsi_failed_first_attempt_001: 'rsi', emergence_residual_block_001: 'emergence' };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Start a case for one scheduled patient. sequence: 'standard' or 'rsi' (the learner's plan); a patient who carries one of
 *  the program's own scored scenarios always runs that scenario unchanged. */
/** Who leads the procedure and what "starting" and "finishing" mean in each room. The rubric items are the program's own and stay
 *  worded as the program wrote them for the operating room; the room's words are used where the case speaks or lists a step. */
export const TEAMS = {
  surgery: { lead: 'surgeon', Lead: 'Surgeon', start: 'Incision.', staged: 'The team can position and prepare.', closing: 'Closure confirmed with the surgical team: dressings in a few minutes.', readyLabel: 'Tell the surgeon you are ready', closingLabel: 'The surgeon is closing: confirm with the team' },
  endoscopy: { lead: 'endoscopist', Lead: 'Endoscopist', start: 'The endoscopist passes the scope.', staged: 'The endoscopy team can position the patient and prepare the scope.', closing: 'The endoscopist is withdrawing the scope: the procedure is nearly over.', readyLabel: 'Tell the endoscopist you are ready', closingLabel: 'The endoscopist is withdrawing the scope: confirm with the team' } };
/*  `prepared` is for crisis drills (js/crisis.js): they bring their own runner, already in its starting state, and no rubric. */
export async function createCase(entry, { sequence = 'standard', co2 = 'stores', fetchImpl, team = 'surgery', prepared = null } = {}) {
  const TEAM = TEAMS[team] || TEAMS.surgery;
  if (!entry.engineSupported) throw new Error(entry.engineNote || 'outside the engine range');
  { const pop = assessPopulation(entry.physiology || {}); if (!pop.assignable) throw new Error(pop.note); }      // checked again here: a row that did not come through loadSchedule, or a stale flag, must not start a case
  const own = !prepared && entry.cnRubric && entry.cnRubric.kind === 'rubric' ? entry.cnRubric.scenarioId : null, kind = prepared ? prepared.kind : own ? OWN[own] : sequence;
  const set = await contentSet(fetchImpl), SCENARIO = set.cases; if (set.roomMap) { const rm = await J(set.roomMap, fetchImpl); Object.assign(MAP, rm.map); Object.assign(CAVEAT, rm.caveat); }
  const [scenarioBase, rubric, emergenceRubric, formulary] = prepared ? [prepared.scenario, null, null, await loadFormulary(fetchImpl)] : await Promise.all([J(own ? `${set.scenarioDir}/${own}.json` : SCENARIO[kind][0], fetchImpl), J(SCENARIO[kind][1], fetchImpl), J(SCENARIO.emergence[1], fetchImpl), loadFormulary(fetchImpl)]);
  const ph = entry.physiology, scenario = own || prepared ? scenarioBase : { ...scenarioBase, patientProfile: { ...scenarioBase.patientProfile, ageYears: ph.ageYears, sex: ph.sex, weightKg: ph.weightKg, heightCm: ph.heightCm, baselineHR: ph.baselineHR, baselineSystolic: ph.baselineSystolic, baselineDiastolic: ph.baselineDiastolic, baselineRR: ph.baselineRR, baselineSpO2: ph.baselineSpO2, baselineTemp: ph.baselineTemp, ...(ph.baselineEtCO2 == null ? {} : { baselineEtCO2: ph.baselineEtCO2 }) } };      // a chart with no end-tidal CO2 leaves the engine's own default in place
  const runner = prepared ? prepared.runner : new SimRunner(), loaded = prepared ? { ok: true } : runner.loadRubricScenario({ scenario, rubric }); if (!loaded || loaded.ok === false) throw new Error('the engine refused this scenario: ' + (loaded && loaded.reason));
  runner.v.co2Kinetics = co2 === 'legacy' ? 'legacy' : 'stores';
  const weightKg = scenario.patientProfile.weightKg || runner.config.weightKg, wave = createWaveformRenderer({ sampleRate: 100, seconds: 6, co2Scales: [50, 75, 100] });      // capnogram scale steps so a high EtCO2 is not drawn flat at the top (js/clinical.js labels the scale)
  const C = { team: TEAM, label: (id) => { const stg = C.staged ? ` (${RECORDED_LABEL}: the operation is staged)` : ''; return id === 'ready' ? TEAM.readyLabel + stg : id === 'closing' ? TEAM.closingLabel + stg : id === 'pausesurg' ? `Ask the ${TEAM.lead} to pause` + stg : id === 'resumesurg' ? `Tell the ${TEAM.lead} to continue` + stg : ACTIONS[id] ? ACTIONS[id][0] : id; }, entry, kind, own, runner, rubric, emergenceRubric, weightKg, co2: runner.v.co2Kinetics, shelf: buildShelf(formulary), done: {}, said: [], syringes: [], given: [], apl: 30, hand: { squeezes: [], episode: null, last: null }, consent: { needed: false, signed: true }, staged: false, tubeDepthCm: null, mon: { spo2: false, nibp: false, ecg: false }, nibp: null, nibpAt: -1e9, startedEmergence: kind === 'emergence', induction: null, ended: false, speed: 1, preoxAt: null, eto2Called: null, tofChecks: [], lastSay: '' };
  const snap = () => runner.snapshot(), T = () => runner.simTime, sat = () => (C.mon.spo2 ? Math.round(snap().spo2) : null), mark = (id, note = '', value = null) => { if (!C.done[id]) C.done[id] = { t: T(), note, value, spo2: sat() }; else if (note) Object.assign(C.done[id], { note, value, again: T(), spo2: sat() }); return C.done[id]; };
  const say = (text, ok = true) => { C.lastSay = text; C.said.push({ t: T(), text, ok }); if (C.said.length > 200) C.said.shift(); return { ok, say: text }; };
  /** The surgical team's timeline (js/or_team_data.js, an engineering table awaiting faculty review): started by `ready` (or by `closing` in a case
   *  handed over at the end of surgery), it ramps the engine's surgical stimulus through the table and has the team say each phase's short line. Nothing here is
   *  scored and nothing reacts to the patient. Only the operating room's surgical team has it; the endoscopy suite keeps its single constant. */
  if (TEAM === TEAMS.surgery && !prepared) { const WHO = { surgeon: 'Surgeon', scrub: 'Scrub nurse', circ: 'Circulating nurse' };
    /* STATE COUPLING (engineering assumption, needs faculty review; nothing here is scored or refuses a learner action). S.eff is the timeline's own clock, seconds of the
       operation: it advances with the case clock (so with the 1x to 8x speed and it stops with the pause) EXCEPT while the team is held: at a gate whose condition
       is not met (js/or_team_data.js GATES: the tube position must be confirmed before prep and before incision), or while the learner has asked the surgeon to pause. */
    const S = C.surgery = { on: false, t0: 0, eff: 0, last: null, mode: 'idle', gate: null, passed: new Set(), asked: {}, paused: false, pz: null, phase: null, level: 0, sent: null, spoken: new Set(), lines: [], table: SURGERY, nextPrompt: WAIT_PROMPTS.first, nPrompts: 0,
      get t() { return S.on ? S.eff : null },
      said(who, text, kind) { S.lines.push({ t: T(), who, text, phase: S.phase || 'waiting', kind }); say(`${WHO[who]}: "${text}"`); },
      start(offset = 0) { if (S.on) return false; S.on = true; S.eff = offset; S.last = T(); S.mode = 'run'; S.step(); return true; },
      jumpTo(id) { const k = phaseIndex(id); if (k < 0) return false; const at = SURGERY[k].at; if (!S.on) { S.on = true; S.last = T(); S.eff = at; } else if (S.eff < at) S.eff = at; S.gate = null; GATES.forEach((g) => { if (g.at <= at) S.passed.add(g.id); }); S.paused = false; S.pz = null; SURGERY.forEach((p, i) => (p.lines || []).forEach((_, j) => { if (i <= k) S.spoken.add(i + ':' + j); })); S.step(); return true; },      /* what the learner has just done (the closing step) is not announced again */
      /** The learner asks the surgeon to pause: the team goes to a safe point (js/or_team.js) and the stimulus handed to the engine ramps down (setSurgicalStimulus, nothing else). */
      pause() { if (!S.on) return false; if (S.paused) return 'already'; S.paused = true; S.pz = { from: S.level, at: T(), resumeAt: null, resumeFrom: 0 }; S.mode = 'paused'; S.said('surgeon', PAUSE.ask, 'pause'); return true; },
      resume() { if (!S.paused) return false; S.paused = false; S.pz.resumeAt = T(); S.pz.resumeFrom = S.level; S.mode = S.gate ? 'gated' : 'run'; S.said('surgeon', PAUSE.go, 'resume'); return true; },
      gateOk(g) { return g.needs === 'airway' ? C.airwayConfirmed() : true; },
      step() { const now = T(), dt = S.last == null ? 0 : Math.max(0, now - S.last); S.last = now;
        if (!S.on) { if (kind !== 'emergence' && !C.staged && now >= S.nextPrompt) { const q = WAIT_PROMPTS.lines[S.nPrompts % WAIT_PROMPTS.lines.length]; S.nPrompts++; S.nextPrompt = now + WAIT_PROMPTS.every; S.said(q.who, q.text, 'prompt'); } return; }
        if (!S.paused) { let eff = S.eff + dt, blocked = null; const g = GATES.find((q) => !S.passed.has(q.id) && S.eff < q.at && eff >= q.at);
          if (g) { if (S.gateOk(g)) S.passed.add(g.id); else { blocked = g; eff = Math.max(S.eff, g.at - 0.01); } }
          S.eff = eff; S.mode = blocked ? 'gated' : 'run'; S.gate = blocked ? blocked.id : null;
          if (blocked && (S.asked[blocked.id] == null || now - S.asked[blocked.id] >= GATE_REPEAT)) { S.asked[blocked.id] = now; S.said(blocked.who, blocked.ask, 'ask'); } }
        const t = S.eff, ph = phaseAt(t); S.phase = ph.id;
        SURGERY.forEach((p, i) => (p.lines || []).forEach((ln, j) => { const key = i + ':' + j; if (!S.spoken.has(key) && t >= p.at + ln.after) { S.spoken.add(key); S.said(ln.who, ln.text, 'phase'); } }));
        let lvl = stimulusAt(t); const z = S.pz;
        if (z) { if (S.paused) lvl = z.from + (Math.min(z.from, PAUSE.level) - z.from) * Math.min(1, (now - z.at) / PAUSE.down); else if (z.resumeAt != null) { const w = Math.min(1, (now - z.resumeAt) / PAUSE.up); lvl = z.resumeFrom + (lvl - z.resumeFrom) * w; if (w >= 1) S.pz = null; } }
        S.level = lvl; const q = Math.round(S.level * 20) / 20;      /* the engine logs every change it is given, so the ramp is handed over in steps of 0.05 */
        if (S.sent !== q) { try { runner.setSurgicalStimulus(q); S.sent = q; } catch (e) { /* stimulus is optional */ } } } };
  }
  /** The tube is confirmed for the team's purposes: the engine has it in the trachea AND the learner has done at least one position check or secured it. A gate for the team's waiting, never a rule for the learner. */
  C.airwayConfirmed = () => snap().airwayDevice === 'intubated' && ['etco2', 'chest', 'breath', 'epigastric', 'mist', 'secure'].some((id) => C.done[id]);
  if (kind === 'emergence') { Object.assign(C.mon, { spo2: true, nibp: true, ecg: true }); for (const id of ['ppe', 'timeout', 'spo2', 'nibp', 'ecg', 'baseline', 'tube', 'cuff', 'circuit', 'secure', 'eyes']) mark(id, 'in place when the case was handed to you'); }
  const cuff = () => { const s = snap(); C.nibp = { sbp: Math.round(s.sbp), dbp: Math.round(s.dbp), map: Math.round(s.map), t: T() }; C.nibpAt = T(); return C.nibp; };
  /** A blood pressure taken now, when asked (the monitor's own start key; in a headset a press on the monitor: js/xr.js). Null when the cuff is not on. The reading is immediate: a real cuff's half minute is not modeled. */
  C.cuffNow = () => (C.mon.nibp ? cuff() : null);
  const vitals = (s = snap()) => `HR ${Math.round(s.hr)}, SpO2 ${Math.round(s.spo2)}%, BP ${C.nibp ? C.nibp.sbp + '/' + C.nibp.dbp : 'not yet measured'}` + (s.capnogramPresent ? `, EtCO2 ${Math.round(s.etco2)}` : '');
  const intubated = () => snap().airwayDevice === 'intubated', drugGiven = (names) => C.given.filter((g) => names.includes(g.drug));
  // Tube position checks read the engine at that moment: is the tube in, and is any breath (ventilator, bag or the patient's own) moving gas?
  // With the tube in and nothing moving there is no finding to report, so the check is not credited. The finding itself is always the normal
  // one: a bronchial or esophageal position is not simulated beyond the engine's own failed attempt.
  const breathing = () => { const s = snap(); return (s.effectiveMV ?? 0) >= 0.5 || (s.mechanicalMV ?? 0) >= 0.5 || (s.spontaneousMV ?? 0) >= 0.5 || s.ppvActive === true; };
  // In a room where the tube is passed by hand (js/or_tube.js) the engine is given the tube only once it is in the trachea with its cuff up and the circuit
  // on, so the steps that come before that (blade out, stylet out, cuff, circuit) are possible as soon as the tube is down a lumen: the room says so in
  // C.airwayKit.tubeIn. It does not say WHICH lumen: these steps can be done on a tube that is in the wrong place.
  const tubeDown = () => intubated() || !!(C.airwayKit && C.airwayKit.manual && C.airwayKit.tubeIn);
  const notIn = () => say(snap().intubationInProgress ? 'The tube is not through the cords yet.' : 'No tube in place.', false);
  const finding = (found, nothing) => (!intubated() ? notIn() : breathing() ? say(found) : say(`The tube is in, but no breath is being delivered: ${nothing}. Ventilate and check again.`, false));
  // ---- what each action does. Engine calls are the same ones the instructor console makes.
  const DO = {
    ppe: () => say('Gloves and eye protection on.'), timeout: () => (C.consent.needed && !C.consent.signed ? say(`Time-out: ${entry.name}, ${entry.age} ${entry.sex}. ${entry.procedure}. Stop: the anesthesia consent is not signed. It has to be obtained before anything else is done.`, false) : say(`Time-out: ${entry.name}, ${entry.age} ${entry.sex}. ${entry.procedure}. Allergies and consent checked against the chart.`)),
    spo2: () => { C.mon.spo2 = true; return say('Pulse oximeter on: waveform present.'); }, ecg: () => { C.mon.ecg = true; return say('ECG leads on: rhythm showing.'); }, nibp: () => { C.mon.nibp = true; const n = cuff(); return say(`Cuff on and cycling: ${n.sbp}/${n.dbp} (${n.map}).`); },
    baseline: () => (C.mon.spo2 && C.mon.nibp && C.mon.ecg ? say('Baseline: ' + vitals() + '.') : say('Not all three monitors are on yet.', false)),
    machine: () => say('Machine check confirmed: circuit holds pressure, vaporizers filled, backup oxygen available.'), suction: () => say('Suction on, tip within reach.'), airwaykit: () => say('Blade light works. Tube, stylet and syringe ready.'), iv: () => say('IV patent and running.'),
    sniff: () => say('Head on the pad, in the sniffing position.'), preox: () => { runner.preoxygenate(); C.maskLifted = false; C.preoxAt ??= T(); return say('Mask on with a good seal. 100% oxygen at 10 L/min.'); },
    eto2: () => { const v = Math.round(snap().eto2); C.eto2Called = v; return say(`End-tidal oxygen ${v}%.` + (v > 90 ? '' : ' Not yet above 90.'), true); },
    cricoid: () => { runner.applyCricoidPressure(); return say('Cricoid pressure on.'); }, uncricoid: () => { runner.releaseCricoidPressure(); return say('Cricoid pressure released.'); },
    lash: () => say(snap().status >= 2 ? 'No eyelash reflex.' : 'Eyelash reflex still present.'),
    mask: () => { const s = snap(), r = runner.deliverMaskVentilation({ durationSeconds: 30, tidalVolumeMl: s.ventSetTV || 500, respiratoryRate: s.ventSetRR || 12, cricoidPressure: s.cricoidPressureActive === true }); return r && r.ok === false ? say('Cannot mask-ventilate: ' + r.reason + '.', false) : say('Mask ventilation: chest rising, 30 seconds.'); },
    apnea: () => { const s = snap(), out = s.status >= 2, ap = !s.spont || s.spontaneousMV < 0.5; return say(`${out ? 'Unresponsive' : 'Still responsive'}; ${ap ? 'apneic' : 'still breathing'}.`, out && ap); },
    reassess1: () => { if (C.mon.nibp) cuff(); return say('Vital signs: ' + vitals() + '.'); }, reassess2: () => { if (C.mon.nibp) cuff(); return say('Vital signs: ' + vitals() + '.'); }, reassess3: () => { if (C.mon.nibp) cuff(); return say('Vital signs: ' + vitals() + '.'); },
    eyes: () => say('Eyes taped closed.'), tof: () => { const r = runner.checkTrainOfFour(); C.tofChecks.push({ t: T(), count: r.count, ratio: r.ratio }); return say(`Train of four: ${r.count} of 4` + (r.count === 4 ? `, ratio ${r.ratio.toFixed(2)}` : '') + '.'); }, callready: () => say('Ready to intubate.'),
    open: () => say('Mouth open, scissor technique.'),
    blade: () => { const s = snap(); if (s.airwayDevice === 'intubated') return say('The tube is already in.', false); if (s.intubationInProgress) return say('Laryngoscopy is under way.'); const r = runner.intubate(); return r && r.ok === false ? say('Cannot start laryngoscopy: ' + r.reason + '.', false) : say(`Blade in, attempt ${r.attemptNumber}. The clock is running: no breath is given until the tube is in.`); },
    view: () => say('Pharynx, epiglottis, glottis, vocal cords.'), tube: () => say('Tube advancing through the cords under vision.'), bladeout: () => (tubeDown() ? say('Blade out, tube held.') : notIn()), stylet: () => (tubeDown() ? say('Stylet out, tube held in your left hand.') : notIn()), cuff: () => (tubeDown() ? say('Cuff inflated.') : notIn()), circuit: () => (tubeDown() ? say('Circuit connected.') : notIn()),
    etco2: () => { if (intubated() && !C.done.circuit) return say('The capnograph samples from the breathing circuit, and the circuit is not connected to the tube.', false); runner.confirmEtco2(); const s = snap(); return say(s.capnogramPresent && s.etco2 > 5 ? `Continuous end-tidal CO2, ${Math.round(s.etco2)} mmHg.` : 'No end-tidal CO2 waveform yet: ventilate and look again.', s.capnogramPresent && s.etco2 > 5); },
    chest: () => finding('Chest rises on both sides with each breath.', 'no chest movement to watch'), breath: () => finding('Breath sounds on both sides.', 'nothing to hear over the lungs'), epigastric: () => finding('Nothing heard over the stomach.', 'nothing to listen for yet'), mist: () => finding('Misting in the tube with each breath.', 'no misting to see'),
    secure: () => (intubated() ? say('Tube secured at the lip.') : notIn()), agentcheck: () => { const s = snap(); return say(`End-tidal ${s.vaporizerAgent || 'agent'} ${s.etAgent.toFixed(1)}%, ${s.mac.toFixed(1)} MAC.`); },
    ready: () => { C.readyAt = T(); mark('ready', `${TEAM.Lead} told: ready.`); if (kind !== 'emergence') C.finalize(); if (C.staged) { C.done.ready.effect = 'recorded'; return say(`${TEAM.Lead} told: ready. ${TEAM.staged} (${RECORDED_LABEL}: the operation is staged, so this does not start the surgical stimulus.)`); }      /* with the operation staged (js/theatre.js) the incision comes later, after the surgical time-out; nothing reaches the engine */
      if (C.surgery) { C.surgery.start(); const f = SURGERY.find((p) => p.stim > 0); return say(`${TEAM.Lead} told: ready. The team starts with the surgical time-out. Surgical stimulus begins at the incision, about ${f.at} s of operating time later, and only once the tube position is confirmed (the team waits for that).`); }      /* the surgical team's timeline (js/or_team_data.js) now carries the stimulus: no constant */
      try { runner.setSurgicalStimulus(0.5); } catch (e) { /* stimulus is optional */ } return say(`${TEAM.Lead} told: ready. ${TEAM.start}`); },
    closing: () => { C.startedEmergence = true; C.closingAt = T(); if (C.staged) { mark('closing', ''); C.done.closing.effect = 'recorded'; return say(`${TEAM.closing} (${RECORDED_LABEL}: the operation is staged, so this changes no stimulus.)`); } if (C.surgery) C.surgery.jumpTo('closing'); else { try { runner.setSurgicalStimulus(0.1); } catch (e) { /* optional */ } } return say(TEAM.closing + (C.surgery ? ' The surgical stimulus falls toward the closing level.' : '')); },      /* with the surgical team in the room the learner's step is still recorded, and the timeline goes to its closing phase if the surgeon has not announced it yet */
    pausesurg: () => { const S = C.surgery; if (!S) return say(`There is no surgical team in this room to ask: the ${TEAM.lead} works alone here (${RECORDED_LABEL}).`); if (C.staged || !S.on) return say(`${TEAM.Lead} asked to pause. Nothing is under way: the team keeps waiting for you (${RECORDED_LABEL}).`); const low = S.level <= PAUSE.level + 0.02, r = S.pause(); return r === 'already' ? say('The team is already paused.') : say(`${TEAM.Lead} asked to pause: the team goes to a safe point` + (low ? ` (${RECORDED_LABEL}: the surgical stimulus is already at or below the pause level, so nothing is handed to the engine). ` : ' and the surgical stimulus handed to the engine ramps down. ') + 'Say continue when you want the team to go on.'); },
    resumesurg: () => { const S = C.surgery; if (!S || C.staged || !S.on || !S.paused) return say(`The team is not paused: nothing to continue (${RECORDED_LABEL}).`); const same = Math.abs(stimulusAt(S.eff) - S.level) <= 0.02; S.resume(); return say(`${TEAM.Lead} told to continue: the team goes on from where it stopped` + (same ? ` (${RECORDED_LABEL}: the stimulus is already the table's level, so nothing is handed to the engine).` : ' and the stimulus handed to the engine ramps back to the table\'s level.')); },
    spont: () => { runner.assessSpontaneousVentilation(); const s = snap(); return say(`Spontaneous rate ${Math.round(s.spontaneousRR)}, tidal volume ${Math.round(s.spontaneousTV)} mL (${(s.spontaneousTV / weightKg).toFixed(1)} mL/kg).`); },
    untape: () => say('Eye tape off.'), suctionop: () => say('Oropharynx suctioned.'), loosen: () => say('Tube tape loosened.'),
    commands: () => { const s = snap(), awake = s.status === 0; C.awakeAt = awake ? T() : C.awakeAt; return say(awake ? 'Opens eyes and squeezes your hand.' : 'No response to command.', awake); }, cuffdown: () => say('Cuff deflated.'),
    extubate: () => { const s = snap(); if (s.airwayDevice !== 'intubated') return say('There is no tube to remove.', false); C.atExtubation = { t: T(), tofRatio: s.tofRatio, awake: s.status === 0, rr: s.spontaneousRR, tv: s.spontaneousTV, mv: s.spontaneousMV, mac: s.mac, checkedTof: C.tofChecks.length > 0 }; const r = runner.extubate(); return r && r.ok === false ? say('Cannot extubate: ' + r.reason + '.', false) : say('Tube out.'); },
    o2device: () => { const sn = snap(); if (sn.airwayDevice === 'extubated') { try { runner.setAirwayDevice('mask'); } catch (e) { /* the engine keeps its own guard */ } }      /* while the engine calls the patient 'extubated' it holds inspired oxygen at 21% whatever is flowing; with a mask on, the flow counts (and reads as 100%: it has no open oxygen devices) */
      runner.setMachine({ o2FlowLPerMin: 6, airFlowLPerMin: 0, n2oFlowLPerMin: 0 }); return say('Face mask oxygen on.'); }, obstruction: () => { const s = snap(); return say(s.spont && s.spontaneousMV > 3 ? 'Airway open: air moving, no obstruction.' : 'Breathing is shallow: support the airway.', s.spont && s.spontaneousMV > 3); },
    stable: () => { if (C.mon.nibp) cuff(); return say('Before transfer: ' + vitals() + '.'); }, handover: () => { C.settle(); mark('handover', 'Handover given.'); if (kind === 'emergence') C.finalize(); C.ended = true; C.endedAt = T(); return say('Handover given to the PACU nurse.'); },
  };
  /** Do one thing. A kit in the room (the hands-on equipment) may hang a hook on an action: called first, it can refuse the action
   *  with a sentence (the tube cannot be passed with no blade in the mouth), or let it go ahead and say what really happened in
   *  place of the stock sentence (which finger, which depth). A hook never does the engine's work and never marks anything itself. */
  C.hooks = {};
  C.act = (id, how = {}) => { if (C.ended && id !== 'handover') return { ok: false, say: 'The case has been handed over.' }; if (id === 'reassess') id = C.startedEmergence ? 'reassess3' : intubated() ? 'reassess2' : 'reassess1'; const fn = DO[id]; if (!fn) return { ok: false, say: 'Not something that can be done here.' };
    let pre = null; if (C.hooks[id]) { try { pre = C.hooks[id](how) || null; } catch (e) { pre = null; } } if (pre && pre.ok === false) return say(pre.say || 'That cannot be done yet.', false);
    const r = fn(); if (r.ok && pre && pre.say) { r.say = pre.say; C.lastSay = pre.say; if (C.said.length) C.said[C.said.length - 1].text = pre.say; } if (r.ok) mark(id, r.say); return r; };
  /** Draw a dose into a labeled syringe. A modeled drug goes through the engine's own plausibility range (a dose far outside it
   *  is refused); a recorded-only drug is taken at the amount asked; a drug the engine cannot show the effect of is refused, with the reason. */
  C.draw = (drug, amount, unit, label = null) => { const f = C.shelf.get(drug); if (!f) return say(`${drug} is not on this cart.`, false);
    if (f.tier === 'refused') return say(`${drug} cannot be given in this room: ${f.reason || 'the simulation has no model of its effect, so giving it would show you nothing true'}.`, false);
    let totalMg, text; if (f.tier === 'modelled' && ORDER_DRUGS[f.engineName]) { const r = resolveDose(f.engineName, { amount: +amount, unit }, weightKg); if (!r.ok) return say(r.reason || 'That dose cannot be drawn up.', false); totalMg = r.totalMg; text = r.label; }
    else { const a = +amount, u = UNIT_MG[String(unit).replace('/kg', '')]; if (!Number.isFinite(a) || a <= 0 || !u) return say('Say how much, in mg, mcg or g.', false); totalMg = a * u * (/\/kg$/.test(unit) ? weightKg : 1); if (f.engineName === 'Lidocaine' && totalMg / weightKg > 3) return say('That is more lidocaine than this cart will draw up for an intravenous dose.', false); text = `${drug} ${fmtDose(totalMg, f.unit)}`; }
    const volMl = f.mgPerMl ? totalMg / f.mgPerMl : null, size = volMl == null ? null : SYRINGES.find((q) => q >= volMl - 1e-9) ?? null; if (volMl != null && size == null) return say(`${fmtDose(totalMg, f.unit)} of ${drug} at ${f.mgPerMl} mg/mL is ${r3(volMl)} mL: more than one syringe holds.`, false);
    const s = { id: 's' + (C.syringes.length + 1), drug, engineName: f.engineName, tier: f.tier, totalMg, givenMg: 0, label: label || text, cls: f.cls, unit: f.unit, given: false, drawnAt: T(), mgPerMl: f.mgPerMl, volMl, syringeMl: size, route: f.route || 'IV', pushes: [] }; C.syringes.push(s);
    say(`Drawn up and labeled: ${s.label}${volMl != null ? ` (${r3(volMl)} mL at ${f.mgPerMl} mg/mL)` : ''}.${f.tier === 'recorded' ? ' It will be recorded when given; this simulation does not model its effect.' : ''}`); return { ok: true, say: C.lastSay, syringe: s }; };
  /** Push part of a syringe: `mg` more of what is in it. For seventeen of the engine's nineteen drugs the engine is given exactly
   *  that amount at once: their kinetics add, so a syringe pushed in parts is the same drug as one push, a little later. The two
   *  reversal drugs are different: the engine sizes sugammadex and neostigmine by the dose of ONE call and does not add calls
   *  together (four quarter-doses of sugammadex reverse nothing while the log shows the full dose). So for those two the parts
   *  are held here and reach the engine as one dose when the push is over: the syringe is empty, it comes off the port
   *  (C.settle), or the plunger has not moved for four simulated seconds. A reversal dose that the learner really does split with
   *  a longer pause is two smaller doses to the engine, and the debrief says so. The record keeps every push and its time. */
  const WHOLE = new Set(['Sugammadex', 'Neostigmine']);
  const flush = (sy) => { if (!sy.heldMg) return null; const mg = sy.heldMg; sy.heldMg = 0; const r = runner.giveBolus(sy.engineName, mg, `${sy.label} · ${fmtDose(mg, sy.unit)} ${sy.route}`), g = C.given.find((q) => q.sid === sy.id); if (g) { (g.doses ||= []).push({ t: T(), mg }); if (r && r.doseId) g.doseIds.push(r.doseId); } return r; };
  /** The push is over (the syringe has come off the port, or the case is ending): anything held goes to the engine now. */
  C.settle = (sid = null) => { for (const sy of C.syringes) if ((!sid || sy.id === sid) && sy.heldMg) flush(sy); };
  C.push = (sid, mg) => { const s = C.syringes.find((q) => q.id === sid); if (!s || s.given) return { ok: false, say: 'That syringe is empty.' }; const left = s.totalMg - s.givenMg; mg = Math.min(left, +mg); if (!Number.isFinite(mg) || mg <= 0) return { ok: false, say: '' };
    if (left - mg < s.totalMg * 1e-6) mg = left; let doseId = null;
    if (s.tier === 'modelled' && WHOLE.has(s.engineName)) { s.heldMg = (s.heldMg || 0) + mg; s.heldAt = T(); }
    else if (s.tier === 'modelled' && ORDER_DRUGS[s.engineName]) { const r = runner.giveBolus(s.engineName, mg, `${s.label} · ${fmtDose(mg, s.unit)} ${s.route}`); doseId = (r && r.doseId) || null; }
    else if (s.tier === 'modelled' && s.engineName === 'Lidocaine') runner.giveLidocaineBolus({ doseMgPerKg: mg / weightKg });
    else if (s.tier === 'recorded') runner.logEvent('Drug, recorded only', `${s.label} · ${fmtDose(mg, s.unit)} ${s.route} · no modeled effect`, { room: 'drug_recorded', drug: s.drug, doseMg: mg });
    else return { ok: false, say: `${s.drug} cannot be given in this room.` };
    s.givenMg += mg; s.pushes.push({ t: T(), mg }); if (s.totalMg - s.givenMg <= s.totalMg * 1e-9) { s.given = true; s.givenAt = T(); s.givenMg = s.totalMg; }
    let g = C.given.find((q) => q.sid === sid); if (!g) { g = { sid, drug: s.drug, totalMg: 0, t: T(), label: s.label, unit: s.unit, route: s.route, mgPerMl: s.mgPerMl, tier: s.tier, pushes: [], doseIds: [] }; C.given.push(g); }
    g.totalMg += mg; g.tLast = T(); g.pushes.push({ t: T(), mg }); if (doseId) { g.doseIds.push(doseId); g.doseId = doseId; } if (s.heldMg && s.given) flush(s); return { ok: true, say: '', mg, left: s.totalMg - s.givenMg, done: s.given, held: s.heldMg || 0 }; };
  C.give = (sid) => { const s = C.syringes.find((q) => q.id === sid && !q.given); if (!s) return say('That syringe is not on the cart.', false); const r = C.push(sid, s.totalMg - s.givenMg); return r.ok ? say(`${s.label} given.${s.tier === 'recorded' ? ' Recorded; not modeled.' : ''}`) : say(r.say || 'Nothing was given.', false); };
  /** The ventilator and the gas, as the machine's own controls. */
  const VENT = { setTidalVolume: [50, 1500], setRespiratoryRate: [4, 40], setPeep: [0, 20], setPressureAbovePeep: [5, 40], o2FlowLPerMin: [0, 15], airFlowLPerMin: [0, 15], n2oFlowLPerMin: [0, 10] };
  /** The machine's own controls. Only the settings this machine really has, each held to the range its control can reach: the engine
   *  itself accepts any key and any number. Pressure support is not offered: in the engine it ignores the patient's own effort. */
  C.vent = (patch) => { const m = {}, refused = []; for (const [k, v] of Object.entries(patch || {})) { if (k === 'mode') continue; const lim = VENT[k]; if (!lim) { refused.push(k); continue; } const n = +v; if (!Number.isFinite(n)) { refused.push(k); continue; } m[k] = Math.min(lim[1], Math.max(lim[0], n)); }
    if ('mode' in (patch || {})) { const md = +patch.mode; if (md !== 0 && md !== 1 && md !== 2) return say(md === 3 ? 'Pressure support is not available on this machine: in the simulation it does not follow the patient\'s own breathing.' : 'That is not a mode this ventilator has.', false); runner.setVentMode(md); C.modeSetAt = T(); }
    if (Object.keys(m).length) { const was = snap(), OLD = { setTidalVolume: was.ventSetTV, setRespiratoryRate: was.ventSetRR, setPeep: was.ventSetPeep, setPressureAbovePeep: was.ventSetPressure, o2FlowLPerMin: was.o2Flow, airFlowLPerMin: was.airFlow, n2oFlowLPerMin: was.n2oFlow }, NAME = { setTidalVolume: ['tidal volume', 'mL'], setRespiratoryRate: ['rate', '/min'], setPeep: ['PEEP', 'cmH2O'], setPressureAbovePeep: ['inspiratory pressure', 'cmH2O'], o2FlowLPerMin: ['oxygen', 'L/min'], airFlowLPerMin: ['air', 'L/min'], n2oFlowLPerMin: ['nitrous oxide', 'L/min'] };
      runner.setMachine(m); const changed = Object.entries(m).filter(([k, v]) => !(Math.abs((+OLD[k] || 0) - v) < 1e-9)); if (changed.length) { runner.logEvent('Machine', changed.map(([k, v]) => `${NAME[k][0]} ${r3(+OLD[k] || 0)} to ${r3(v)} ${NAME[k][1]}`).join('; '), { room: 'machine' }); (C.machineLog ||= []).push({ t: T(), set: Object.fromEntries(changed) }); } }
    if (!('mode' in (patch || {})) && !Object.keys(m).length) return say('Nothing on the machine was changed.', false); C.ventTouched = T(); return say('Ventilator set.'); };
  C.volatile = (agent, dialPercent) => { dialPercent = +dialPercent; if (!['Sevoflurane', 'Desflurane', 'Isoflurane'].includes(agent) || !Number.isFinite(dialPercent)) return say('Choose an agent and a dial setting.', false); dialPercent = Math.min({ Sevoflurane: 8, Desflurane: 18, Isoflurane: 5 }[agent], Math.max(0, dialPercent)); const r = runner.setVolatile({ agent, dialPercent }); if (r && r.ok === false) return say(r.reason, false); if (dialPercent === 0) C.agentOffAt = T(); else C.agentOnAt ??= T(); return say(dialPercent ? `${agent} ${dialPercent}%.` : `${agent} off.`); };
  // ---- the bag in your hand, and the valve beside it. The engine has no hand ventilation: it has a timed episode of "this volume at
  // this rate" through a mask with a perfect seal, and it never reads the valve. So this part is worked out here, from two things the
  // engine does hold (its lung compliance of 50 mL per cmH2O and its airway resistance factor) and from what the valve is: a spring
  // that lets gas out of the circuit above the pressure it is set to. A squeeze can therefore put into the patient no more than the
  // valve's pressure will hold; the rest goes to the scavenger. What reaches the patient is then handed to the engine as an
  // episode at the rate and volume your hand is actually giving, renewed when either changes and stopped when you stop.
  // Not modeled: mask leak, the bag emptying when fresh gas is low, and hand ventilation through a tube (the engine refuses it).
  const COMPLIANCE = 50, clampApl = (v) => Math.min(70, Math.max(1, +v || 0)), MIN_MV = (scenario.rubricCriteria && +scenario.rubricCriteria.minimumPpvMinuteVentilation) || 4;      // the least minute ventilation the scenario itself counts as ventilating
  C.setApl = (cmH2O) => { C.apl = clampApl(cmH2O); return { ok: true, say: `Valve set to ${Math.round(C.apl)} cmH2O.`, apl: C.apl }; };
  const endEpisode = (why = 'stopped') => { if (C.hand.episode) { try { runner.stopMaskVentilation(why); } catch (e) { /* already over */ } C.hand.episode = null; } };
  /** One squeeze of the bag: `ml` is how much of the bag your hand emptied. Returns what the patient got and the pressure it made. */
  C.squeeze = (ml) => { const sn = snap(), H = C.hand; ml = Math.min(1600, Math.max(0, +ml || 0));
    if (sn.airwayDevice === 'intubated') return { ok: false, say: 'Hand ventilation through a tube is not in this simulation yet: switch to the ventilator.', delivered: 0, peak: 0 };
    if (sn.airwayDevice !== 'mask' || !(C.done.preox || C.maskOn)) return { ok: false, say: 'The mask is not on the patient.', delivered: 0, peak: 0 };
    if (sn.intubationInProgress) return { ok: false, say: 'The blade is in: no breath can be given.', delivered: 0, peak: 0 };
    const res = Math.max(1, +sn.airwayRes || 1), hold = C.apl * COMPLIANCE / res, delivered = Math.min(ml, hold), peak = Math.min(C.apl, ml / COMPLIANCE * res), t = T();
    H.squeezes.push({ t, ml, delivered, peak }); if (H.squeezes.length > 12) H.squeezes.shift(); H.last = { t, ml, delivered, peak, vented: ml - delivered };
    const recent = H.squeezes.filter((q) => t - q.t <= 24).slice(-4); if (recent.length >= 2) { const span = recent.at(-1).t - recent[0].t, rate = Math.min(40, Math.max(4, 60 * (recent.length - 1) / Math.max(span, 0.5))), tv = recent.reduce((a, q) => a + q.delivered, 0) / recent.length;
      const e = H.episode; if (tv >= 20 && (!e || Math.abs(e.rate - rate) / e.rate > 0.2 || Math.abs(e.tv - tv) / Math.max(e.tv, 1) > 0.2)) { endEpisode('hand_changed'); const r = runner.deliverMaskVentilation({ durationSeconds: 300, tidalVolumeMl: Math.round(tv), respiratoryRate: Math.round(rate * 10) / 10, cricoidPressure: sn.cricoidPressureActive === true });
        if (r && r.ok !== false) { H.episode = { rate, tv, since: t }; const mv = tv * rate / 1000, enough = mv >= MIN_MV, note = `Mask ventilation by hand: about ${Math.round(rate)} a minute, ${Math.round(tv)} mL each (${mv.toFixed(1)} L/min)${enough ? '' : ': too little to ventilate this patient'}.`; if (enough) mark('mask', note, mv); say(note, enough); } }
      else if (tv < 20) endEpisode('nothing_delivered'); }
    return { ok: true, say: delivered < ml * 0.5 ? 'Most of that breath left through the valve.' : '', delivered, peak, vented: ml - delivered }; };

  /** A sentence to Booth, in the words the classic app already understands. */
  C.order = (text) => { const p = parseStudentOrders(text, { weightKg, pendingDrug: C.pendingDrug || null }), out = []; C.pendingDrug = p.needsDose || null;
    for (const o of p.orders) { if (o.kind === 'drug') { const d = C.draw(o.drug, o.totalMg, 'mg', o.label); out.push(d.ok ? C.give(d.syringe.id).say : d.say); } else if (o.kind === 'preoxygenate') out.push(C.act('preox').say); else if (o.kind === 'mask_ppv') out.push(C.act('mask').say); else if (o.kind === 'intubate') out.push(C.act('blade').say); else if (o.kind === 'extubate') out.push(C.act('extubate').say); else if (o.kind === 'cricoid_on') out.push(C.act('cricoid').say); else if (o.kind === 'cricoid_off') out.push(C.act('uncricoid').say); else if (o.kind === 'tof') out.push(C.act('tof').say); else if (o.kind === 'vent_on') out.push(C.vent({ mode: 1 }).say); else if (o.kind === 'volatile') out.push(C.volatile(o.agent, o.dial).say); else if (o.kind === 'fluid_bolus') { const r = runner.giveFluid({ type: o.type, volumeMl: o.volumeMl, overMin: o.overMin }); out.push(r && r.ok === false ? r.reason : o.label + ' running.'); } else if (o.kind === 'fluid_rate') { runner.setFluidRate({ type: o.type, mlPerHr: o.mlPerHr }); out.push(o.label + '.'); } else if (o.kind === 'fluid_stop') { runner.stopFluid(); out.push('Fluids stopped.'); } else if (o.kind === 'start') { runner.start(); out.push('Clock running.'); } }
    const reply = out.length ? out.join(' ') : p.needsDose ? `How much ${p.needsDose.toLowerCase()}?` : p.problems.length ? p.problems[0] : p.isQuestion ? 'That is yours to decide. Tell me what you want done.' : 'Say what you want done: a drug with a dose, or an action.'; C.lastSay = reply; return { ok: out.length > 0, say: reply, did: describeOrders(p.orders) };
  };
  /** Anything the learner says or types, several things at once if they like. A phrase that names a drug or carries a number is
   *  an order and goes to Booth's parser (ui/boothOrders.js); otherwise it is matched to the step it names, and only then offered
   *  to Booth. Things are done in the order they were said. */
  const drugish = (t) => /\d/.test(t) || /\b(roc|sux|neo|sevo|des|iso|versed|epi|narcan|fluid|bolus|saline|ringer)/i.test(t) || DRUGS.some((d) => t.toLowerCase().includes(d.name.toLowerCase().slice(0, 5)));
  C.tell = (text) => { const out = []; let ok = false, did = 0;
    for (const bit of String(text).split(/(?<!\d)[.,]|[.,](?!\d)|;|\bthen\b|\band\b/i).map((q) => q.trim()).filter(Boolean)) { let r = null;      /* a point or comma between digits belongs to a number (1.5 mg/kg), not to the sentence */
      if (C.pendingDrug || drugish(bit)) { r = C.order(bit); if (r.ok || C.pendingDrug) { out.push(r.say); ok ||= r.ok; did += r.ok ? 1 : 0; continue; } }
      const id = matchAction(bit, { extubated: snap().airwayDevice === 'extubated' }); if (id) { const a = C.act(id); out.push(a.say); ok ||= a.ok; did++; continue; }
      r ||= C.order(bit); out.push(r.say); ok ||= r.ok; did += r.ok ? 1 : 0; }
    const reply = [...new Set(out)].join(' ') || 'Say what you do, or what you want given.'; C.lastSay = reply; return { ok, say: reply, did }; };
  C.setSpeed = (n) => { C.speed = n; runner.speed = n; }; C.start = () => { if (!runner.running) runner.start(); }; C.pause = () => runner.pause();
  /** Call once a frame with real seconds: cycles the cuff, notes events, feeds the trace renderer. Returns what the monitors show. */
  let wasIntubating = false, lastOutcomeCount = 0;
  /* What a monitor prints. The engine adds a small random wobble to SpO2 and heart rate on every step (patientPhysiology.js), so a value
     sitting near a half flips between two whole numbers several times a second when it is rounded each frame (owner, 1 Dec 2026: "the numbers
     for the O2 seem to twitch"). A monitor averages over a few seconds: here a 3-second running average (simulated time), and the printed whole
     number moves only once that average is more than `band` away from it. Display only: the engine, the record and the debrief keep the raw
     values. The 3 s and the bands are engineering choices, not a clinical specification. */
  const stead = {}, steady = (k, v, band) => { if (!Number.isFinite(v)) { delete stead[k]; return v; } const now = T(), q = stead[k] || (stead[k] = { avg: v, out: Math.round(v), t: now }); q.avg += (v - q.avg) * (1 - Math.exp(-Math.max(0, now - q.t) / 3)); q.t = now; if (Math.abs(q.avg - q.out) > band) q.out = Math.round(q.avg); return q.out; };
  C.tick = (dt) => { const s = snap();
    if (runner.v.co2Kinetics !== C.co2) runner.v.co2Kinetics = C.co2;      /* the engine forgets this choice on any reset or reload of its ventilator; the room does not */
    for (const sy of C.syringes) if (sy.heldMg && T() - sy.heldAt > 4) flush(sy);
    if (C.hand.episode) { const q = C.hand.squeezes.at(-1), gap = 60 / C.hand.episode.rate; if (!q || T() - q.t > Math.max(6, gap * 2.2) || s.airwayDevice !== 'mask') endEpisode('hand_stopped'); }      /* a bag nobody is squeezing ventilates nobody */
    if (C.mon.nibp && T() - C.nibpAt > 150) cuff();
    if (s.intubationInProgress) wasIntubating = true;
    if ((wasIntubating && !s.intubationInProgress) || s.intubationAttemptCount > lastOutcomeCount && !s.intubationInProgress) { wasIntubating = false; lastOutcomeCount = s.intubationAttemptCount; C.lastAttempt = { n: s.intubationAttemptCount, outcome: s.lastIntubationOutcome, t: T() }; { const kit = C.airwayKit && C.airwayKit.endSay !== undefined ? C.airwayKit.endSay : undefined; if (kit !== undefined) { delete C.airwayKit.endSay; if (kit) say(kit, s.lastIntubationOutcome === 'succeeded'); }      /* the room ended the attempt itself and has its own sentence, or none (the monitors are the evidence) */
        else say(s.lastIntubationOutcome === 'succeeded' ? 'The tube is through the cords.' : 'No view of the cords: the attempt has failed. Oxygenate before you try again.', s.lastIntubationOutcome === 'succeeded'); } C.onAttempt && C.onAttempt(C.lastAttempt); }
    const shown = { ...s, hr: (C.mon.ecg || C.mon.spo2) && !s.arrest ? steady('hr', s.hr, 1.2) : NaN, spo2: C.mon.spo2 && s.pulseSignal !== false ? steady('spo2', s.spo2, 0.6) : NaN }; C.disp = { hr: shown.hr, spo2: shown.spo2 };      /* a monitor shows only what has been connected */
    const gas = (s.airwayDevice === 'mask' && !!C.done.preox) || (s.airwayDevice === 'intubated' && (!!C.done.circuit || kind === 'emergence'));      /* the gas line samples a sealed mask or a connected circuit, nothing else */
    wave.advance(dt, gas ? shown : { ...shown, capnogramPresent: false }); return { s, shown, wave: wave.snapshot(), mon: { ...C.mon, gas }, nibp: C.nibp, t: T(), clock: mmss(T()) };
  };
  // ---- the record against the rubrics
  const flag = (f, s) => { const g = C.given; if (f.startsWith('+sat:')) { const d = C.done[f.slice(5)]; return !!d && d.spo2 != null && d.spo2 >= 90; } switch (f) {
    case '+drugs': return C.syringes.some((q) => INDUCTION.includes(q.drug)) && C.syringes.some((q) => RELAXANTS.includes(q.drug)); case '+eto2>90': return (C.eto2Called ?? 0) > 90; case '+induction': return g.some((q) => INDUCTION.includes(q.drug)); case '+relaxant': return g.some((q) => RELAXANTS.includes(q.drug));
    case '+tof0': return C.tofChecks.some((q) => q.count === 0 && (!C.done.blade || q.t <= C.done.blade.t)); case '+agent': return C.agentOnAt != null; case '+ventmode': return C.modeSetAt != null && (s.ventMode === 1 || s.ventMode === 2); case '+ventset': return C.ventTouched != null; case '+under3': return s.intubationAttemptCount < 3 && s.airwayDevice !== 'mask';
    case '+prn': return true; case '+spo2on': return C.mon.spo2; case '+agentoff': return C.agentOffAt != null && (!C.atExtubation || C.agentOffAt <= C.atExtubation.t); case '+tofchecked': return C.tofChecks.some((q) => C.startedEmergence && q.t >= (C.closingAt ?? 0)) || (kind === 'emergence' && C.tofChecks.length > 0);
    case '+tof90': return C.atExtubation ? C.atExtubation.tofRatio >= 0.9 : s.tofRatio >= 0.9; case '+spontok': { const a = C.atExtubation || { rr: s.spontaneousRR, tv: s.spontaneousTV, mv: s.spontaneousMV }; return a.rr >= 8 && a.tv / weightKg >= 5 && a.mv >= 4; } case '+awake': return !!(C.atExtubation && C.atExtubation.awake);
    default: return false; } };
  // Where the tube is passed by hand (js/or_tube.js) the list ticks "tube passed" and "blade out" whatever lumen the tube went down, so that the list is no tell.
  // The credit is settled when the case is closed, from the airway model's record: a tube that was never tracheal with its cuff up and the circuit on earns neither.
  const uncredited = (n) => (n === 'tube' || n === 'bladeout') && C.settled && !!C.airwayKit && C.airwayKit.manual && C.airwayKit.tubeCredit === 'not_tracheal';
  const observe = (rub, itemId) => { const need = (MAP[rub.id] || {})[itemId]; if (!need) return null; const s = snap(), hit = need.map((n) => (n[0] === '+' ? flag(n, s) : !!C.done[n] && !uncredited(n))), n = hit.filter(Boolean).length; return { need, hit, points: n === need.length ? 2 : n > 0 ? 1 : 0, missing: need.filter((_, i) => !hit[i]).map((q) => (q.startsWith('+sat:') ? 'the oximeter on and reading 90% or more when you said so' : q[0] === '+' ? { '+drugs': 'induction drugs drawn up', '+eto2>90': 'end-tidal oxygen above 90%', '+induction': 'an induction agent given', '+relaxant': 'a relaxant given', '+tof0': 'train of four 0 of 4 before laryngoscopy', '+agent': 'inhaled agent on', '+ventmode': 'a ventilator mode chosen', '+ventset': 'ventilator settings entered', '+under3': 'intubated in fewer than three attempts', '+spo2on': 'pulse oximeter on', '+agentoff': 'inhaled agent off', '+tofchecked': 'train of four checked', '+tof90': 'train of four ratio at least 0.9', '+spontok': 'rate, tidal volume and minute ventilation adequate', '+awake': 'awake and following commands' }[q] : ACTIONS[q][0])) }; };
  /** Close the engine's own rubric: the items it says an instructor observes are entered from the room record, then the engine
   *  applies its rules and its pass rule. Called when the induction is complete (or, for the emergence scenario, at handover). */
  C.finalize = () => { if (C.final) return C.final; C.settled = true; const live = runner.getRubricStatus();
    for (const it of live.items) { if (it.scoringSource !== 'INSTRUCTOR_OBSERVED') continue; const o = observe(rubric, it.id), points = o ? o.points : 0; try { runner.setInstructorScore({ itemId: it.id, points, note: o ? (o.missing.length ? 'Seen in the room, except: ' + o.missing.join('; ') : 'Seen in the room') : 'Not something the room can observe' }); } catch (e) { /* the engine keeps its own guard */ } }
    const r = runner.finalizeRubric(); C.final = r && r.ok !== false ? runner.getRubricStatus() : null; C.finalError = r && r.ok === false ? r.reason : null;
    // The sheet is kept as it stood at this moment. Its rows are read from the room as it is NOW, and the room goes on changing:
    // at emergence the ventilator goes back to the bag and the agent comes off, so rows that were performed at induction used to
    // be re-read as "partly performed" in the debrief, under a total that said the induction passed (docs/pilot/JOURNEY.md D6).
    if (C.final) { C.closedAt = T(); C.closedSheet = JSON.parse(JSON.stringify(buildSheet(kind === 'emergence' ? 'emergence' : 'induction'))); }
    return C.final; };
  /** Every rubric item with its current standing: engine-scored where the engine can, room-observed where it cannot. */
  C.sheet = (which = 'induction') => { const closes = kind === 'emergence' ? 'emergence' : 'induction'; return which === closes && C.closedSheet ? JSON.parse(JSON.stringify(C.closedSheet)) : buildSheet(which); };
  const buildSheet = (which = 'induction') => { const useEngine = (which === 'induction' && kind !== 'emergence') || (which === 'emergence' && kind === 'emergence'), rub = which === 'induction' ? (kind === 'emergence' ? null : rubric) : emergenceRubric; if (!rub) return null;
    const live = useEngine ? (C.final || runner.getRubricStatus()) : null, items = rub.items.map((it) => { const e = live && live.items.find((q) => q.id === it.id), o = observe(rub, it.id), engine = it.scoringSource === 'ENGINE_OBSERVABLE' && e && e.points !== null;
      return { id: it.id, n: it.displayNumber, text: it.text, critical: !!it.critical, by: engine ? 'engine' : it.scoringSource === 'ENGINE_OBSERVABLE' ? 'engine' : o ? 'room' : 'unobserved', pending: it.scoringSource === 'ENGINE_OBSERVABLE' && useEngine && !(e && e.points !== null), points: engine ? e.points : it.scoringSource === 'ENGINE_OBSERVABLE' && useEngine ? null : o ? o.points : e && e.points !== null ? e.points : null, missing: o && !engine ? o.missing : [], evidence: engine && e.evidence ? e.evidence : null, caveat: !engine && o ? CAVEAT[it.id] || null : null }; });
    const fin = useEngine && C.final, scored = items.filter((q) => q.points !== null), raw = fin ? C.final.rawPoints : scored.reduce((a, q) => a + q.points, 0), max = fin ? C.final.maxPoints : items.length * 2, pct = fin ? C.final.percentage : max ? raw / max * 100 : 0, critMissed = items.filter((q) => q.critical && q.points !== 2 && !q.pending).map((q) => q.n);
    return { id: rub.id, title: rub.title, items, raw, max, percent: Math.round(pct * 10) / 10, criticalsMissed: critMissed, passRule: rub.passRule, final: !!fin || !useEngine, pass: fin ? C.final.outcome === 'PASS' : pct >= (rub.passRule?.minimumPercent ?? 85) && (!rub.passRule?.requireEveryCriticalPerformed || critMissed.length === 0), scoredBy: useEngine ? 'engine rules where the engine can observe, the room record elsewhere' : 'the room record, using the engine\'s own emergence thresholds' }; };
  /** What the debrief shows. */
  C.debrief = () => { C.settled = true; const s = snap(); return { airway: C.airwayKit && C.airwayKit.manual ? { tubeCredit: C.airwayKit.tubeCredit || null, attempts: C.airwayKit.record ? C.airwayKit.record.attempts : [], viewAsRendered: C.airwayKit.record && C.airwayKit.record.view ? { text: C.airwayKit.record.view.text, what: C.airwayKit.record.view.what, changes: C.airwayKit.record.view.changes } : null /* a recorded observation: no panel shows it and nothing is scored from it */, note: C.airwayKit.tubeCredit === 'not_tracheal' ? 'A tube was passed but was never in the trachea with its cuff up and the circuit on: the steps for passing it and for removing the blade are not credited.' : '' } : null, patient: entry.label, kind, co2: C.co2, minutes: Math.round(T() / 60), induction: C.sheet('induction'), emergence: C.startedEmergence || C.atExtubation ? C.sheet('emergence') : null, drugs: C.given.map((g) => { const s = C.syringes.find((q) => q.id === g.sid), part = s && !s.given; return { at: mmss(g.t), label: g.label + (part ? ` (${fmtDose(g.totalMg, g.unit)} of it given)` : '') + ` · ${g.route || 'IV'}` + (g.mgPerMl ? ` · ${r3(g.totalMg / g.mgPerMl)} mL at ${g.mgPerMl} mg/mL` : '') + (g.pushes && g.pushes.length > 1 ? ` · in ${g.pushes.length} pushes, the last at ${mmss(g.tLast)}` : '') + (g.doses && g.doses.length > 1 ? ` · reached the patient as ${g.doses.length} separate doses (${g.doses.map((q) => fmtDose(q.mg, g.unit)).join(', ')}), which the simulation does not add together` : '') + (g.tier === 'recorded' ? ' · recorded only, not modelled' : ''), perKg: +(g.totalMg / weightKg).toFixed(3), mg: g.totalMg, tier: g.tier || 'modelled' }; }), sites: C.kit && C.kit.sites ? { ...C.kit.sites } : null, attempts: s.intubationAttemptCount, extubation: C.atExtubation || null, log: runner.log.slice(-400).map((e) => ({ at: mmss(e.tSec ?? e.t ?? 0), kind: e.kind, detail: e.detail })), said: C.said.slice(), lowestSpo2: C.lowSpo2 ?? Math.round(s.spo2) }; };
  const origTick = C.tick; C.tick = (dt) => { if (C.surgery) C.surgery.step(); const r = origTick(dt); if (C.mon.spo2 && T() > 5) C.lowSpo2 = Math.min(C.lowSpo2 ?? 100, Math.round(r.s.spo2)); return r; };
  attachCo2Record(C, T);      // CO2 values for the debrief (js/co2_record.js)
  C.dispose = () => { try { runner.pause(); } catch (e) { /* already stopped */ } };
  return C;
}
