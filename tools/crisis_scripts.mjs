// crisis_scripts.mjs: scripted runs of the crisis drills, by the same calls the room's buttons make. Shared by the engine
// suite (crisis-sim/test/crisis-drill.test.js), the node check (tools/crisis_check.mjs) and the faculty packet plots.
// A step is [seconds after the learner takes over, what], where what is one of:
//   'act:<id>'   a step-list button          'tell:<sentence>'  the say/type box
//   'drug:<name>:<amount>:<unit>'            draw up and give
//   'vent:<json patch>'                      the Machine tab       'volatile:<agent>:<dial>'
//   'if:<metric><op><value>:<step>'          take the step only if the engine's value meets the condition at that moment
//   'until:<seconds>'                        run on to this time (the run also stops when the drill ends)
// The time may instead be a condition on the engine's snapshot ('temp<38'): the step is taken when it first holds.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
export const nodeFetch = async (u) => { try { const t = readFileSync(fileURLToPath(new URL(u))); return { ok: true, status: 200, json: async () => JSON.parse(t) }; } catch (e) { return { ok: false, status: 404, json: async () => { throw e; } }; } };
if (!globalThis.localStorage) { const store = new Map(); globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }; }
/** Advance the drill by whole seconds, looking at it once a second as the room does every frame. */
export function advance(C, seconds) { for (let i = 0; i < seconds && !C.ended; i++) { C.runner.pause(); C.runner.stepFor(1); C.tick(0.05); } }
export function runScript(C, steps) { const t0 = C.drill.t0, out = [];
  for (const [at, what] of steps) {
    if (typeof at === 'string') { const m = /^(\w+)([<>])([\d.]+)$/.exec(at); for (let i = 0; i < 3600 && !C.ended; i++) { const v = C.runner.snapshot()[m[1]]; if (m[2] === '<' ? v < +m[3] : v > +m[3]) break; advance(C, 1); } }
    else { const wait = Math.round(at - (C.runner.simTime - t0)); if (wait > 0) advance(C, wait); } if (C.ended) break; let w = what; if (w.startsWith('if:')) { const m = /^if:(\w+)([<>])([\d.]+):(.*)$/.exec(w), v = C.runner.snapshot()[m[1]]; if (!(m[2] === '<' ? v < +m[3] : v > +m[3])) continue; w = m[4]; } const [k, ...rest] = w.split(':'), arg = rest.join(':');
    if (k === 'act') out.push(C.act(arg)); else if (k === 'tell') out.push(C.tell(arg));
    else if (k === 'drug') { const [name, amount, unit] = rest, d = C.draw(name, +amount, unit); out.push(d.ok ? C.give(d.syringe.id) : d); }
    else if (k === 'vent') out.push(C.vent(JSON.parse(arg))); else if (k === 'volatile') out.push(C.volatile(rest[0], +rest[1])); else if (k === 'until') { /* the wait above did it */ } else throw new Error('unknown step ' + what);
    C.tick(0.05); }
  return out; }
const NORMAL = 'vent:{"setRespiratoryRate":13,"setTidalVolume":520}';
const HYPER = 'vent:{"setRespiratoryRate":26,"setTidalVolume":650}';
export const SCRIPTS = {
  'malignant-hyperthermia': {
    // nothing is done: the crisis runs its course
    untreated: [[3000, 'until:3000']],
    // recognized about 2 min after the first monitor cue; everything on the checklist, in order
    treated: [[360, 'act:declare'], [365, 'act:help'], [370, 'act:agentoff'], [376, 'act:o2high'], [385, HYPER], [390, 'drug:Propofol:1:mg/kg'], [395, 'act:surgeon'], [410, 'act:charcoal'], [480, 'drug:Dantrolene:2.5:mg/kg'], [510, 'act:abg'], [540, 'act:hyperk'], [570, 'act:urine'], ['etco2<34', NORMAL], [1500, 'act:handoff']],
    // the same, recognized late: temperature passes 39 C, so cooling is needed and is started and stopped on the lines
    'treated-late': [[840, 'act:declare'], [845, 'act:help'], [850, 'act:agentoff'], [856, 'act:o2high'], [865, HYPER], [870, 'drug:Propofol:1:mg/kg'], [900, 'act:surgeon'], [960, 'drug:Dantrolene:2.5:mg/kg'], [990, 'act:abg'], [1000, 'act:cool'], [1020, 'act:hyperk'], [1040, 'act:urine'], ['etco2<34', NORMAL], ['temp<38', 'act:coolstop'], [2900, 'act:handoff']],
    // supportive care only: agent off, oxygen, hyperventilation, cooling. No dantrolene.
    'no-dantrolene': [[420, 'act:declare'], [425, 'act:help'], [430, 'act:agentoff'], [436, 'act:o2high'], [445, HYPER], [600, 'act:cool'], [3000, 'until:3000']],
    // one dose at the label minimum (1 mg/kg), never repeated
    underdose: [[420, 'act:declare'], [425, 'act:help'], [430, 'act:agentoff'], [436, 'act:o2high'], [445, HYPER], [540, 'drug:Dantrolene:1:mg/kg'], [3000, 'until:3000']],
    // the label minimum repeated every 5 minutes until the patient responds
    'repeat-doses': [[420, 'act:declare'], [425, 'act:help'], [430, 'act:agentoff'], [436, 'act:o2high'], [445, HYPER], [540, 'drug:Dantrolene:1:mg/kg'], [840, 'drug:Dantrolene:1:mg/kg'], [1140, 'drug:Dantrolene:1:mg/kg'], [2400, 'act:handoff']],
    // dantrolene at the full dose with the vaporizer left on
    'agent-left-on': [[420, 'act:declare'], [425, 'act:help'], [436, 'act:o2high'], [445, HYPER], [540, 'drug:Dantrolene:2.5:mg/kg'], [1500, 'until:1500']],
    // hyperventilation alone: the number is chased and the cause is not treated
    'ventilation-only': [[420, HYPER], [3000, 'until:3000']],
  },
};
const EPI = (mcg) => `drug:Epinephrine:${mcg}:mcg`;
SCRIPTS.anaphylaxis = {
  untreated: [[1500, 'until:1500']],
  // recognized within a minute of the first cue: help, trigger stopped, 50 mcg IV, oxygen, a liter of fluid; then, as the consensus says, 200 mcg every two minutes only while the mean pressure is still under 65, and an infusion after the fourth bolus. In the nominal patient the first dose is enough.
  treated: [[150, 'act:declare'], [154, 'act:help'], [158, 'act:stoptrigger'], [165, EPI(50)], [172, 'act:o2high'], [178, 'act:fluid'], [190, 'act:surgeon'], [285, 'if:map<65:' + EPI(200)], [320, 'act:legs'], [405, 'if:map<65:' + EPI(200)], [525, 'if:map<65:' + EPI(200)], [530, 'if:map<65:act:infusion'], [500, 'act:tryptase'], [520, 'act:secondline'], [1200, 'act:handoff']],
  // the United Kingdom algorithm dose, 50 mcg, repeated every two minutes, then an infusion after the fourth bolus
  'rcuk-50': [[150, 'act:declare'], [154, 'act:help'], [158, 'act:stoptrigger'], [165, EPI(50)], [172, 'act:o2high'], [178, 'act:fluid'], [285, EPI(50)], [405, EPI(50)], [525, EPI(50)], [530, 'act:infusion'], [1500, 'act:handoff']],
  // the grade 2 dose in a grade 3 reaction, never escalated
  underdose: [[150, 'act:declare'], [154, 'act:help'], [158, 'act:stoptrigger'], [165, EPI(20)], [178, 'act:fluid'], [1500, 'until:1500']],
  // one adequate bolus, then nothing more
  'one-bolus': [[150, 'act:declare'], [165, EPI(50)], [1500, 'until:1500']],
  // everything except epinephrine
  'no-epinephrine': [[150, 'act:declare'], [154, 'act:help'], [158, 'act:stoptrigger'], [172, 'act:o2high'], [178, 'act:fluid'], [1500, 'until:1500']],
  // intramuscular only
  'im-only': [[150, 'act:declare'], [154, 'act:help'], [158, 'act:stoptrigger'], [165, 'act:epiim'], [178, 'act:fluid'], [1500, 'act:handoff']],
  // the trigger left running: boluses hold it, then an infusion is needed
  'trigger-left-on': [[150, 'act:declare'], [165, EPI(100)], [178, 'act:fluid'], [285, EPI(100)], [405, EPI(100)], [525, EPI(100)], [1500, 'until:1500']],
  'trigger-left-on-infusion': [[150, 'act:declare'], [165, EPI(100)], [178, 'act:fluid'], [285, EPI(100)], [405, EPI(100)], [525, EPI(100)], [530, 'act:infusion'], [1500, 'act:handoff']],
  // the arrest dose given to a patient with a pulse
  overdose: [[150, 'act:declare'], [158, 'act:stoptrigger'], [165, EPI(1000)], [178, 'act:fluid'], [1200, 'act:handoff']],
  // treated late: epinephrine six minutes after the first cue
  'treated-late': [[440, 'act:declare'], [444, 'act:help'], [448, 'act:stoptrigger'], [455, EPI(100)], [462, 'act:o2high'], [468, 'act:fluid'], [575, EPI(100)], [700, 'act:fluid'], [1500, 'act:handoff']],
};
