// effects_check.mjs: does the table in world/js/effects.js tell the truth?
//     node tools/effects_check.mjs
// It walks EVERY action the room offers (js/cases.js ACTIONS) through a whole anesthetic on the real engine. For each action it
// runs the case twice from the same seed up to the point where that action belongs: once doing it, once not. Twenty simulated
// seconds later the two engines are compared number for number. An action the table calls "simulated" must have changed the
// engine; one it calls "recorded" or "reads" must not have. It also checks that every action and every crisis-drill action
// has an entry, that recorded ones carry the words "recorded, not simulated", and that an ordinary case never contains a crisis.
import { nodeFetch } from './crisis_scripts.mjs';
const ROOT = new URL('../', import.meta.url); let pass = 0, n = 0;
const ok = (name, cond, detail = '') => { n++; if (cond) pass++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + String(detail).slice(0, 220) : '')); };
const { loadSchedule, createCase, ACTIONS } = await import(new URL('world/js/cases.js', ROOT));
const { ACTION_EFFECT, EFFECT_TEXT, RECORDED_LABEL, DECISIONS, tagFor, recordedDone, EFFECT_NOTE, effectFor } = await import(new URL('world/js/effects.js', ROOT));
const { loadDrillIndex, loadDrill, createDrill, DRILL_BASE_ACTIONS } = await import(new URL('world/js/crisis.js', ROOT));
const sched = await loadSchedule(nodeFetch), entry = sched.find((p) => p.id === 'p07');

ok('every action the room offers has an entry in the table, and the table has no entry for an action that does not exist', Object.keys(ACTIONS).every((id) => EFFECT_TEXT[ACTION_EFFECT[id]]) && Object.keys(ACTION_EFFECT).every((id) => ACTIONS[id]), Object.keys(ACTIONS).filter((id) => !ACTION_EFFECT[id]).join(' '));
ok('the label is the words "recorded, not simulated", and only recorded actions get it', RECORDED_LABEL === 'recorded, not simulated' && Object.keys(ACTIONS).every((id) => (tagFor(id) === RECORDED_LABEL) === (ACTION_EFFECT[id] === 'recorded')));
ok('every recorded-only decision is in the table with what it does not change', ['endo-sedation', 'endo-postpone', 'unplanned', 'assist', 'position', 'site', 'careplan'].every((k) => DECISIONS[k] && DECISIONS[k].effect === 'recorded' && DECISIONS[k].note));

// one whole anesthetic in which every action has its place. a: an action; d: draw up and give; v: ventilator; vol: vaporizer; w: wait
const VENT = { mode: 1, setTidalVolume: 560, setRespiratoryRate: 12, setPeep: 5, o2FlowLPerMin: 1, airFlowLPerMin: 1 };
const PLAN = ['a:ppe', 'a:timeout', 'a:spo2', 'a:nibp', 'a:ecg', 'a:baseline', 'a:machine', 'a:suction', 'a:airwaykit', 'a:iv', 'a:sniff', 'a:preox', 'w:185', 'a:eto2', 'd:Fentanyl:100:mcg', 'd:Propofol:2:mg/kg', 'w:50', 'a:cricoid', 'a:lash', 'a:mask', 'w:32', 'd:Rocuronium:0.6:mg/kg', 'a:reassess1', 'a:eyes', 'w:120', 'a:apnea', 'a:tof', 'a:callready', 'a:open', 'a:blade', 'w:12', 'a:view', 'a:tube', 'w:22', 'a:bladeout', 'a:stylet', 'a:cuff', 'a:circuit', 'v', 'w:25', 'a:etco2', 'a:chest', 'a:breath', 'a:epigastric', 'a:mist', 'a:uncricoid', 'a:secure', 'vol:2', 'w:60', 'a:reassess2', 'a:agentcheck', 'a:ready', 'w:370', 'a:pausesurg', 'w:20', 'a:resumesurg', 'w:20', 'a:closing', 'vol:0', 'd:Sugammadex:4:mg/kg', 'w:540', 'v0', 'w:120', 'a:spont', 'a:untape', 'a:suctionop', 'a:loosen', 'a:reassess3', 'a:commands', 'a:cuffdown', 'a:extubate', 'w:5', 'a:o2device', 'w:30', 'a:obstruction', 'a:stable', 'a:handover'];
const wait = (C, s) => { C.runner.pause(); C.runner.stepFor(s); C.tick(0.05); };
function step(C, op) { const [k, ...r] = op.split(':');
  if (k === 'a') return C.act(r[0]); if (k === 'w') return wait(C, +r[0]); if (k === 'd') { const d = C.draw(r[0], +r[1], r[2]); return d.ok ? C.give(d.syringe.id) : d; }
  if (k === 'v') return C.vent(VENT); if (k === 'v0') return C.vent({ mode: 0 }); if (k === 'vol') return C.volatile('Sevoflurane', +r[0]); throw new Error(op); }
const SKIP = new Set(['t', 'running', 'lifecycle', 'speed', 'cricoidPressureActive', 'tofCheckCount', 'undoableDoses']);
const print = (C) => { const s = C.runner.snapshot(); return JSON.stringify(Object.entries(s).filter(([k, v]) => !SKIP.has(k) && (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string'))); };
const upTo = async (i) => { const C = await createCase(entry, { sequence: 'standard', fetchImpl: nodeFetch }); for (const op of PLAN.slice(0, i)) step(C, op); return C; };
// "ready" starts the surgical team's timeline (js/cases.js C.surgery): the time-out, prep and draping come first at stimulus 0, so its effect on the engine
// arrives only when the table's first non-zero stimulus has begun to ramp. Wait until then (+30 s), so the label is tested where it is true, not at 20 s.
const { SURGERY } = await import(new URL('world/js/or_team_data.js', ROOT)), firstStim = SURGERY.find((p) => p.stim > 0), READY_WAIT = firstStim.at + firstStim.ramp + 30;
const seen = new Set(), wrong = [], rows = [];
for (let i = 0; i < PLAN.length; i++) { const op = PLAN[i]; if (!op.startsWith('a:')) continue; const id = op.slice(2); if (seen.has(id)) continue; seen.add(id);
  const A = await upTo(i), B = await upTo(i), same0 = print(A) === print(B), r = B.act(id), after = id === 'ready' ? READY_WAIT : 20; wait(A, after); wait(B, after);
  const changed = print(A) !== print(B), says = ACTION_EFFECT[id] === 'simulated'; rows.push({ id, ok: r.ok, changed, table: ACTION_EFFECT[id] });
  if (!same0 || changed !== says || (says && !r.ok)) wrong.push(`${id}: table ${ACTION_EFFECT[id]}, engine ${changed ? 'changed' : 'unchanged'}${r.ok ? '' : ' (refused: ' + r.say + ')'}${same0 ? '' : ' (runs not reproducible)'}`); }
// ---- the staged path and the pre-incision path. The table's `ready`, `closing`, `pausesurg` and `resumesurg` are standings for a team that is in the room and working; effectFor(id, C) is the
// standing in THIS case. For each path the label is compared with what the engine does (twenty seconds later, or after the first stimulus for `ready`): a label that is untrue fails.
{ const iReady = PLAN.indexOf('a:ready'), iClosing = PLAN.indexOf('a:closing'), iPause = PLAN.indexOf('a:pausesurg'), iResume = PLAN.indexOf('a:resumesurg'), bad = [], seen = [];
  const path = async (name, id, i, setup) => { const A = await upTo(i), B = await upTo(i); setup(A); setup(B); const label = effectFor(id, B), r = B.act(id), after = id === 'ready' ? READY_WAIT : 20; wait(A, after); wait(B, after);
    const changed = print(A) !== print(B), says = label === 'simulated'; seen.push(`${name}/${id}=${label}`); if (changed !== says) bad.push(`${name}: ${id} is labelled ${label}, engine ${changed ? 'changed' : 'unchanged'}`);
    if (label === 'recorded' && !r.say.includes(RECORDED_LABEL)) bad.push(`${name}: ${id} is recorded but its answer does not say "${RECORDED_LABEL}": ${r.say.slice(0, 90)}`);
    if (label === 'simulated' && r.say.includes(RECORDED_LABEL)) bad.push(`${name}: ${id} is simulated but its answer says recorded`); };
  const staged = (C) => { C.staged = true; };
  for (const [id, i] of [['ready', iReady], ['closing', iClosing], ['pausesurg', iPause], ['resumesurg', iResume]]) await path('staged', id, i, staged);
  await path('team working', 'ready', iReady, () => {}); await path('team working', 'closing', iClosing, () => {}); await path('team working', 'pausesurg', iPause, () => {}); await path('team working', 'resumesurg', iResume, () => {});
  // before the incision the pause changes nothing in the engine: the label for THAT case must say so
  await path('before the incision', 'pausesurg', iReady + 1, (C) => { C.act('ready'); C.runner.pause(); C.runner.stepFor(60); C.tick(0.05); });
  { const C = await upTo(iReady + 1); C.act('ready'); const noteOk = /staged/.test(EFFECT_NOTE.ready) && /staged/.test(EFFECT_NOTE.closing) && new RegExp(`about ${firstStim.at} s`, 'i').test(EFFECT_NOTE.ready) && /recorded, not simulated/.test(EFFECT_NOTE.pausesurg);
    ok('the label table states the delay (about the incision time, from the data file) and the staged standing in the notes for `ready`, `closing` and the pause', noteOk, EFFECT_NOTE.ready.slice(0, 160)); }
  ok(`staged and pre-incision paths: every label is the truth about the engine (${seen.join(', ')})`, bad.length === 0, bad.join(' | '));
  { const A = await upTo(iReady), B = await upTo(iReady); B.staged = true; B.act('ready'); A.act('ready'); wait(A, READY_WAIT); wait(B, READY_WAIT);
    ok('a staged case: `ready` leaves the surgical timeline off and the engine at stimulus 0, while the same press in a case with the team working has moved it', !B.surgery.on && B.runner.snapshot().surgicalStimulusRaw === 0 && A.runner.snapshot().surgicalStimulusRaw > 0, `${B.runner.snapshot().surgicalStimulusRaw} vs ${A.runner.snapshot().surgicalStimulusRaw}`);
    const rec = recordedDone(B.done, (id) => B.label(id)); ok('a staged case: the debrief list of recorded-only actions includes `ready`', rec.some((q) => q.id === 'ready'), rec.map((q) => q.id).join(' ')); } }
ok('the walk reached every action the room offers', Object.keys(ACTIONS).every((id) => seen.has(id)), Object.keys(ACTIONS).filter((id) => !seen.has(id)).join(' '));
ok(`every one of the ${rows.length} actions is labelled as the engine behaves: "simulated" changed it, "recorded" and "reads" did not`, wrong.length === 0, wrong.join(' | '));
const count = (k) => rows.filter((q) => q.table === k).length; console.log(`     simulated ${count('simulated')}, reads ${count('reads')}, recorded ${count('recorded')}`);
ok('each recorded action went ahead when pressed (it is offered, timed and kept)', rows.filter((q) => q.table === 'recorded').every((q) => q.ok), rows.filter((q) => q.table === 'recorded' && !q.ok).map((q) => q.id).join(' '));
{ const C = await upTo(PLAN.length), rec = recordedDone(C.done, (id) => C.label(id));
  ok('the debrief list of recorded-only actions holds every recorded action that was done, with its time, and none that was simulated', rec.length === count('recorded') && rec.every((q) => ACTION_EFFECT[q.id] === 'recorded' && Number.isFinite(q.t) && q.label), `${rec.length} listed`);
  ok('actions a learner could expect more from carry a plain note of what is not simulated', ['cricoid', 'view', 'breath', 'circuit', 'sniff'].every((id) => EFFECT_NOTE[id]));
  // ---- an ordinary case never contains a crisis
  let peak = 0; const D = await createCase(entry, { sequence: 'standard', fetchImpl: nodeFetch }); for (const op of PLAN) { step(D, op); peak = Math.max(peak, D.runner.activeComplications().length); }
  ok('an ordinary case from first monitor to handover never has a crisis running: none is injected unless a drill is chosen', peak === 0 && !D.drill && !D.runner.crisisState().mh.active && !D.runner.crisisState().arrested); }
{ const src = (await import('node:fs')).readFileSync(new URL('world/js/cases.js', ROOT), 'utf8'), per = (await import('node:fs')).readFileSync(new URL('world/js/periop.js', ROOT), 'utf8');
  ok('the case layer has no call that starts a crisis; the only caller is the drill runner', !/injectComplication/.test(src) && !/injectComplication/.test(per)); }
// ---- crisis drills: every action labelled, recorded ones in words
const index = await loadDrillIndex(nodeFetch);
for (const row of index.drills.filter((d) => d.status === 'playable')) { const def = await loadDrill(row.id, nodeFetch), C = await createDrill(def, { fetchImpl: nodeFetch });
  ok(`drill "${def.title}": every action has a standing, and no id collides with the room's own actions`, def.actions.every((a) => EFFECT_TEXT[a.effect] && !ACTIONS[a.id]) && DRILL_BASE_ACTIONS.every((id) => ACTION_EFFECT[id] === 'reads'));
  for (let i = 0; i < 200; i++) wait(C, 1);
  const said = def.actions.filter((a) => !a.ends).map((a) => [a, C.act(a.id)]);
  ok(`drill "${def.title}": every recorded action says "recorded, not simulated" when pressed, and no other action does`, said.every(([a, r]) => r.say.includes(RECORDED_LABEL) === (a.effect === 'recorded')), said.filter(([a, r]) => r.say.includes(RECORDED_LABEL) !== (a.effect === 'recorded')).map(([a]) => a.id).join(' '));
  const d = C.drillDebrief(), rec = def.actions.filter((a) => a.effect === 'recorded' && !a.ends);
  ok(`drill "${def.title}": the debrief lists each recorded action as recorded and labels every line of the timeline`, rec.every((a) => d.recordedOnly.some((q) => q.what === a.label)) && d.timeline.every((q) => q.label && q.at)); }
console.log(`\n${pass} of ${n} checks pass`); process.exit(pass === n ? 0 : 1);
