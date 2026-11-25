// crisis.js: crisis drills. One declarative case file (data/world/crises/*.json) plus this runner make a playable crisis
// in the operating room: a starting state, a trigger, cues, the actions the room offers, an end, and a debrief built from
// what the learner actually did and when, with an assessment checklist whose every criterion cites an open primary source.
//
// What is decided where:
//   * The physiology is the app's engine (crisis-sim), through the same SimRunner calls as every other case in the room.
//     A drill never paints a number on the monitor. A cue is "the engine's value crossed this line", stamped when it does.
//   * The drug cart, the ventilator, the vaporizer and the typed or spoken orders are the room's own (js/cases.js): a drill
//     wraps a case made by createCase, so they behave exactly as they do in any case.
//   * The case file says which actions exist, and for each one whether it is simulated, read from the simulation, or
//     recorded only. Recorded actions say "recorded, not simulated" in the step list and in the debrief (js/effects.js).
//   * The checklist is original, drafted by an AI from the sources it quotes, and is labelled as awaiting faculty review.
//     Time targets are the drill's own assumptions and are labelled as such.
// This module touches no page and no 3D: it runs under node (tools/crisis_check.mjs, crisis-sim/test/crisis-drill.test.js).
import { SimRunner } from '../../crisis-sim/ui/simRunner.js';
import { createCase } from './cases.js';
import { EFFECT_TEXT, RECORDED_LABEL, ACTION_EFFECT } from './effects.js';

const ROOT = new URL('../../', import.meta.url);
const getJson = async (path, fetchImpl = globalThis.fetch) => { const r = await fetchImpl(new URL(path, ROOT)); if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); };
export const loadDrillIndex = (fetchImpl) => getJson('data/world/crises/index.json', fetchImpl);
export async function loadDrill(id, fetchImpl) { const index = await loadDrillIndex(fetchImpl), row = index.drills.find((d) => d.id === id); if (!row) throw new Error('no such drill: ' + id); if (row.status !== 'playable' || !row.file) throw new Error(row.title + ' is not built yet'); return getJson('data/world/crises/' + row.file, fetchImpl); }

export const REVIEW_LABEL = 'AI-drafted, awaiting faculty review';
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
/** Actions of the ordinary case that stay available in a drill: looking at the patient and the monitor. */
export const DRILL_BASE_ACTIONS = ['reassess2', 'agentcheck', 'tof'];
const STATE_KEY = { MalignantHyperthermia: 'mh', Anaphylaxis: 'anaphylaxis' };
const JUDGES = ['action', 'volatileOff', 'machine', 'ventilation', 'drugDose', 'toEffect', 'cooling', 'noTrigger', 'fluid', 'allergen'];
const LABELS = ['sourced', 'engineering assumption', 'needs faculty judgement'];

/** Everything a case file must have before it is offered. Returns a list of problems; empty means it can run. */
export function validateDrill(def) {
  const bad = [], need = (cond, msg) => { if (!cond) bad.push(msg); };
  need(def && def.id && def.title, 'id and title');
  if (!def) return bad;
  need(def.review === REVIEW_LABEL, `review must read "${REVIEW_LABEL}"`);
  need(def.objective && def.objective.length > 40, 'a learning objective');
  const p = def.patient || {};
  need(p.name && p.age >= 18 && p.weightKg >= 20, 'an adult patient inside the supported population');
  need(def.start && Array.isArray(def.start.offstage) && def.start.offstage.length, 'a starting state');
  need(def.trigger && STATE_KEY[def.trigger.complication] && def.trigger.atSeconds >= 0, 'a trigger this runner knows');
  need(Array.isArray(def.cues) && def.cues.length && def.cues.some((c) => c.id === def.firstCue), 'cues, one of them named as the first cue');
  const ids = new Set();
  for (const a of def.actions || []) {
    need(a.id && a.label && a.group, `action ${a.id}: id, label and group`);
    need(EFFECT_TEXT[a.effect], `action ${a.id}: effect must be simulated, reads or recorded`);
    need(!ids.has(a.id) && !ACTION_EFFECT[a.id], `action ${a.id}: the id is already used`);
    need(a.effect !== 'simulated' || a.does || a.goto, `action ${a.id}: marked simulated but does nothing to the engine`);
    need(a.effect !== 'recorded' || !a.does, `action ${a.id}: marked recorded but changes the engine`);
    for (const ph of a.phrases || []) { try { new RegExp(ph, 'i'); } catch (e) { bad.push(`action ${a.id}: phrase ${ph}`); } }
    ids.add(a.id);
  }
  need(ids.size > 0 && [...ids].some((id) => (def.actions.find((a) => a.id === id) || {}).ends), 'an action that ends the drill');
  for (const c of def.checklist || []) {
    need(c.id && c.text && c.judge && JUDGES.includes(c.judge.type), `criterion ${c.id}: text and a known judge`);
    need(Array.isArray(c.sources) && c.sources.length > 0, `criterion ${c.id}: at least one source`);
    for (const [key, quote] of c.sources || []) { const s = (def.sources || {})[key]; need(s && /^https:\/\//.test(s.url) && s.cite && s.accessed, `criterion ${c.id}: source ${key} needs a citation, an https address and an access date`); need(quote && quote.length > 12, `criterion ${c.id}: source ${key} needs the passage it rests on`); }
    if (c.judge && c.judge.type === 'action') need(ids.has(c.judge.action), `criterion ${c.id}: judges an action that does not exist`);
    need(c.observed, `criterion ${c.id}: say how the room observes it`);
  }
  need((def.checklist || []).length >= 5, 'a checklist');
  for (const a of def.assumptions || []) need(a.what && a.label && LABELS.some((l) => a.label.includes(l)), `assumption "${String(a.what).slice(0, 40)}": a label (sourced / engineering assumption / needs faculty judgement)`);
  need((def.assumptions || []).length > 0, 'the list of assumptions');
  need(Array.isArray(def.notSimulated) && def.notSimulated.length > 0, 'the list of what is not simulated');
  return bad;
}

/** The runner in the drill's starting state, reached only through the engine's public calls (the same ones the room's
 *  buttons make), with the clock already at "25 minutes into the operation". Deterministic: same file, same state. */
export function buildStartingRunner(def, { co2 = 'stores' } = {}) {
  const p = def.patient, runner = new SimRunner();
  runner.applyConfig({ weightKg: p.weightKg, heightCm: p.heightCm, ageYears: p.age, sex: p.sex, baselineHR: p.baselineHR, baselineSystolic: p.baselineSystolic, baselineDiastolic: p.baselineDiastolic, baselineSpO2: p.baselineSpO2, baselineRR: p.baselineRR, baselineTemp: p.baselineTemp, baselineEtCO2: p.baselineEtCO2 });
  runner.pause(); runner.v.co2Kinetics = co2 === 'legacy' ? 'legacy' : 'stores';
  for (const st of def.start.offstage) {
    if (st.wait) { runner.pause(); runner.stepFor(st.wait); }
    else if (st.do === 'preoxygenate') { runner.preoxygenate(); runner.pause(); }
    else if (st.do === 'intubate') { const r = runner.attemptIntubation(); runner.pause(); if (r && r.ok === false) throw new Error('off-stage intubation refused: ' + r.reason); }
    else if (st.drug) runner.giveBolus(st.drug, st.mgPerKg != null ? st.mgPerKg * p.weightKg : st.mg, `${st.drug} (before you took over)`);
    else if (st.machine) { const m = { ...st.machine }; if ('mode' in m) { runner.setVentMode(m.mode); delete m.mode; } runner.setMachine(m); }
    else if (st.volatile) runner.setVolatile(st.volatile);
    else if (st.stimulus != null) runner.setSurgicalStimulus(st.stimulus);
    else if (st.fluid) runner.giveFluid(st.fluid);
    else throw new Error('unknown off-stage step: ' + JSON.stringify(st));
    if (runner.v.co2Kinetics !== (co2 === 'legacy' ? 'legacy' : 'stores')) runner.v.co2Kinetics = co2 === 'legacy' ? 'legacy' : 'stores';
  }
  runner.pause();
  if (runner.snapshot().airwayDevice !== 'intubated') throw new Error('the starting state did not reach an intubated patient');
  return runner;
}

/** Start a drill. Returns a case object with the same surface as createCase (act, tell, draw, give, vent, volatile, tick,
 *  debrief ...) plus `drill`: its definition, its live record, and drillDebrief(). */
export async function createDrill(def, { fetchImpl, co2 = 'stores' } = {}) {
  const problems = validateDrill(def); if (problems.length) throw new Error('this drill file is incomplete: ' + problems.join('; '));
  const p = def.patient, runner = buildStartingRunner(def, { co2 });
  const entry = { id: 'drill:' + def.id, label: p.name, name: p.name, age: p.age, sex: p.sex === 'Male' ? 'M' : p.sex === 'Female' ? 'F' : p.sex, procedure: p.procedure, engineSupported: true, anesthesia: 'General', room: 'OR', time: '',
    physiology: { ageYears: p.age, sex: p.sex, weightKg: p.weightKg, heightCm: p.heightCm, baselineHR: p.baselineHR, baselineSystolic: p.baselineSystolic, baselineDiastolic: p.baselineDiastolic, baselineRR: p.baselineRR, baselineSpO2: p.baselineSpO2, baselineTemp: p.baselineTemp, baselineEtCO2: p.baselineEtCO2 } };
  const C = await createCase(entry, { co2, fetchImpl, prepared: { runner, kind: 'crisis', scenario: { patientProfile: { weightKg: p.weightKg }, rubricCriteria: null } } });
  const T = () => runner.simTime, snap = () => runner.snapshot(), t0 = T(), key = STATE_KEY[def.trigger.complication], ACT = Object.fromEntries(def.actions.map((a) => [a.id, a]));
  // everything the handing-over colleague left in place
  Object.assign(C.mon, { spo2: true, nibp: true, ecg: true });
  for (const id of def.start.inPlace || []) C.done[id] = { t: t0, note: 'in place when the case was handed to you', value: null, spo2: null };
  const s0 = snap();
  const D = C.drill = { def, t0, onsetAt: null, base: null, cues: {}, acted: {}, events: [], series: [], outcome: null, endedAt: null, resolvedAt: null, arrestAt: null,
    agentOffAt: null, agentRestartedAt: null, o2HighAt: null, mvRaisedAt: null, mvPeakFactor: 1, coolOnAt: null, coolOnTemp: null, coolOffAt: null, coolOffTemp: null, coolingOn: false, coolLeftOnBelow: null,
    peak: { etco2: s0.etco2, temp: s0.temp, hr: s0.hr, ppeak: s0.ppeak, severity: 0 }, low: { spo2: s0.spo2, map: s0.map }, labs: [], lastSample: -1e9 };
  const event = (id, what, effect, extra = {}) => { D.events.push({ t: T(), id, what, effect, ...extra }); return D.events.at(-1); };
  const say = (text, ok = true) => { C.lastSay = text; C.said.push({ t: T(), text, ok }); if (C.said.length > 200) C.said.shift(); return { ok, say: text }; };
  C.tick(1e-4); C.said.length = 0;      /* the case layer announces the off-stage intubation on its first look; that happened before the learner arrived */
  C.lastSay = def.start.said || 'Handover taken.'; C.said.push({ t: t0, text: C.lastSay, ok: true });
  C.label = (id) => (ACT[id] ? ACT[id].label : id === 'reassess2' ? 'Read the vital signs' : id === 'agentcheck' ? 'Check the end-tidal agent' : id === 'tof' ? 'Check the train of four' : id);
  C.effectOf = (id) => (ACT[id] ? ACT[id].effect : ACTION_EFFECT[id] || null);

  // ---- actions
  const act0 = C.act, vent0 = C.vent, volatile0 = C.volatile, tell0 = C.tell, tick0 = C.tick, debrief0 = C.debrief;
  const end = (outcome) => { if (D.outcome) return; C.settle(); D.outcome = outcome; D.endedAt = T(); C.ended = true; C.endedAt = T(); event('end', { handover: 'Handed over to intensive care', arrest: 'The simulated patient arrested', time: 'The drill reached its time limit', stopped: 'The drill was stopped' }[outcome] || outcome, 'engine'); };
  const labs = () => { const s = snap(), row = { t: T(), paco2: r1(s.paco2), temp: r1(s.temp) }; D.labs.push(row);
    return `Blood gas and laboratory tests sent. From the simulation: PaCO2 ${Math.round(s.paco2)} mmHg, core temperature ${s.temp.toFixed(1)} C. pH, base excess, potassium, lactate and creatine kinase are not simulated, so no values are shown for them.`; };
  C.act = (id, how) => {
    if (C.ended) return { ok: false, say: 'The drill has ended.' };
    if (D.arrestAt != null) return { ok: false, say: def.end.arrestText };
    const a = ACT[id];
    if (!a) { if (id === 'reassess') id = 'reassess2'; if (!DRILL_BASE_ACTIONS.includes(id)) return { ok: false, say: 'That is not part of this drill.' }; const r = act0(id, how); if (r.ok) event(id, C.label(id), ACTION_EFFECT[id] || 'reads', { said: r.say }); return r; }
    let text = a.say || a.label + '.', ok = true;
    if (a.does) {
      if (a.does.volatileOff) { const r = C.volatile(snap().vaporizerAgent || 'Sevoflurane', 0); text = r.say; ok = r.ok; }
      if (a.does.machine) { const r = C.vent(a.does.machine); ok = r.ok || /Nothing on the machine/.test(r.say); if (!r.ok && ok) text = 'Already set: ' + (a.say || a.label); }
      if (a.does.cooling != null) { const r = runner.setActiveCooling(!!a.does.cooling); text = a.does.cooling ? `Active cooling started: cold intravenous saline and ice packs. Core temperature ${r.tempC.toFixed(1)} C.` : `Cooling stopped. Core temperature ${r.tempC.toFixed(1)} C.`; }
      if (a.does.labs) text = labs();
      if (a.does.allergen) { runner.stopSuspectedAllergen(a.does.allergen === true ? 'suspected trigger' : a.does.allergen); }
      if (a.does.fluid) { const r = runner.giveFluid(a.does.fluid); if (r && r.ok === false) { ok = false; text = r.reason; } }
    }
    if (a.effect === 'recorded') text += ` (${RECORDED_LABEL})`;
    const r = say(text, ok); if (!ok) return r;
    if (!D.acted[id]) D.acted[id] = { t: T(), n: 0 }; D.acted[id].n++; D.acted[id].last = T();
    if (!C.done[id]) C.done[id] = { t: T(), note: text, value: null, spo2: null };
    event(id, a.label, a.effect, { said: text });
    if (a.ends) end('handover');
    return { ...r, goto: a.goto || null };
  };
  C.volatile = (agent, dial) => { const r = volatile0(agent, dial); if (r.ok) event('volatile', +dial > 0 ? `${agent} set to ${+dial}%` : `${agent} off`, 'simulated'); return r; };
  C.vent = (patch) => { const before = (C.machineLog || []).length, r = vent0(patch); if (r.ok) { const ch = (C.machineLog || []).slice(before).map((q) => Object.entries(q.set).map(([k, v]) => `${{ setTidalVolume: 'tidal volume', setRespiratoryRate: 'rate', setPeep: 'PEEP', setPressureAbovePeep: 'inspiratory pressure', o2FlowLPerMin: 'oxygen L/min', airFlowLPerMin: 'air L/min', n2oFlowLPerMin: 'nitrous oxide L/min' }[k] || k} ${v}`).join(', ')).join('; '); if (ch || 'mode' in (patch || {})) event('machine', 'Machine: ' + (ch || 'mode changed'), 'simulated'); } return r; };
  const PHRASES = def.actions.flatMap((a) => (a.phrases || []).map((ph) => [a.id, new RegExp(ph, 'i')]));
  C.tell = (text) => { const out = []; let ok = false, did = 0;
    for (const bit of String(text).split(/(?<!\d)[.,]|[.,](?!\d)|;|\bthen\b|\band\b/i).map((q) => q.trim()).filter(Boolean)) {
      const hit = PHRASES.find(([, re]) => re.test(bit)); const r = hit ? C.act(hit[0]) : tell0(bit); out.push(r.say); ok ||= r.ok; did += r.ok ? 1 : 0; }
    const reply = [...new Set(out)].join(' ') || 'Say what you do, or what you want given.'; C.lastSay = reply; return { ok, say: reply, did }; };

  // ---- every frame: the trigger, the cues, what the machine and the cart are really doing, and the end
  const observe = () => { const s = snap(), t = T(), st = runner.crisisState(), me = st[key] || {};
    if (D.onsetAt == null && t - t0 >= def.trigger.atSeconds) {
      D.base = { etco2: s.etco2, hr: s.hr, temp: s.temp, ppeak: s.ppeak, mv: s.mv, map: s.map, sbp: s.sbp, spo2: s.spo2, vco2: s.vco2 };
      runner.injectComplication(def.trigger.complication, def.trigger.profile ? { profile: def.trigger.profile } : {}); D.onsetAt = t; event('onset', 'The crisis begins (not announced in the room)', 'engine'); }
    if (D.onsetAt != null && !D.outcome) {
      for (const c of def.cues) if (D.cues[c.id] == null) { const v = s[c.metric], hit = c.riseBy != null ? v >= D.base[c.metric] + c.riseBy : c.fallBy != null ? v <= D.base[c.metric] - c.fallBy : c.atLeast != null ? v >= c.atLeast : c.atMost != null ? v <= c.atMost : false; if (hit) { D.cues[c.id] = t; event('cue:' + c.id, 'On the monitor: ' + c.label, 'engine', { value: r1(v) }); } }
      if (s.vaporizer <= 0.01) { if (D.agentOffAt == null) D.agentOffAt = t; } else if (D.agentOffAt != null && D.agentRestartedAt == null) D.agentRestartedAt = t;
      if (D.o2HighAt == null && s.o2Flow >= 10 && s.fio2 >= 0.98) D.o2HighAt = t;
      if (D.base.mv > 0) { const f = s.mv / D.base.mv; D.mvPeakFactor = Math.max(D.mvPeakFactor, f); for (const q of (D.mvMarks ||= {}, [1.5, 2])) if (D.mvMarks[q] == null && f >= q) D.mvMarks[q] = t; }
      if (st.cooling && !D.coolingOn) { D.coolingOn = true; D.coolOnAt ??= t; D.coolOnTemp ??= s.temp; } else if (!st.cooling && D.coolingOn) { D.coolingOn = false; D.coolOffAt = t; D.coolOffTemp = s.temp; }
      if (D.coolingOn && D.coolBelow != null && s.temp < D.coolBelow - 0.5 && D.coolLeftOnBelow == null) D.coolLeftOnBelow = t;
      D.peak.etco2 = Math.max(D.peak.etco2, s.etco2); D.peak.temp = Math.max(D.peak.temp, s.temp); D.peak.hr = Math.max(D.peak.hr, s.hr); D.peak.ppeak = Math.max(D.peak.ppeak, s.ppeak); D.peak.severity = Math.max(D.peak.severity, me.severity || 0);
      if (!s.arrest) { D.low.spo2 = Math.min(D.low.spo2, s.spo2); D.low.map = Math.min(D.low.map, s.map); }
      if (D.resolvedAt == null && !me.active && !st.arrested && D.peak.severity >= 0.2) { D.resolvedAt = t; event('resolved', 'The crisis is controlled: the engine reports it resolved', 'engine'); }
      if (s.arrest && D.arrestAt == null) { D.arrestAt = t; say(def.end.arrestText, false); }
      if (D.arrestAt != null) { if (def.end.arrestEnds && t - D.arrestAt >= 12) end('arrest'); }      /* the arrest stays on the monitor for twelve seconds, then the drill ends */
      else if (t - t0 >= def.end.maxSeconds) end('time');
    }
    if (t - D.lastSample >= 5) { D.lastSample = t; D.series.push({ t: r1(t), etco2: r1(s.etco2), paco2: r1(s.paco2), hr: r1(s.hr), sbp: r1(s.sbp), map: r1(s.map), spo2: s.pulseSignal === false ? null : r1(s.spo2), temp: r2(s.temp), ppeak: r1(s.ppeak), mv: r2(s.mv), vco2: r1(s.vco2), severity: r2(me.severity || 0), heat: r2(s.heat), fio2: r2(s.fio2), vapor: r2(s.vaporizer), etAgent: r2(s.etAgent), cooling: st.cooling ? 1 : 0, o2Flow: r1(s.o2Flow) }); if (D.series.length > 2000) D.series.shift(); }
    return s; };
  { const cool = (def.checklist.find((c) => c.judge.type === 'cooling') || {}).judge; D.coolBelow = cool ? cool.stopBelowC : null; }
  C.tick = (dt) => { const r = tick0(dt); observe(); return r; };
  C.stop = () => end('stopped');

  // ---- the debrief: the timeline of what was done and when, and the checklist judged from it
  const firstCueAt = () => D.cues[def.firstCue] ?? null;
  const doses = (drug) => C.given.filter((g) => g.drug === drug && g.t >= t0).map((g) => ({ t: g.t, mg: g.totalMg, perKg: g.totalMg / p.weightKg, label: g.label }));
  const since = (t, from) => (t == null || from == null ? null : Math.round(t - from));
  const span = (sec) => (sec == null ? 'not done' : sec < 0 ? `${mmss(-sec)} before` : mmss(sec));
  const recognitionAt = () => { const ts = (def.recognition || []).map((k) => (k.startsWith('drug:') ? (doses(k.slice(5))[0] || {}).t : k === 'agentoff' ? D.agentOffAt : (D.acted[k] || {}).t)).filter((t) => t != null && D.onsetAt != null && t >= D.onsetAt); return ts.length ? Math.min(...ts) : null; };
  function judge(c) { const j = c.judge, fc = firstCueAt(), target = j.targetKey ? def.targets[j.targetKey] : null, when = (t) => (t == null ? '' : ` at ${mmss(t)}` + (fc != null ? ` (${span(since(t, fc))} after the first monitor cue)` : '')), late = (t) => target != null && fc != null && t != null && t - fc > target;
    const out = (status, detail) => ({ status, detail });
    if (D.onsetAt == null) return out('not reached', 'The drill ended before the crisis began.');
    switch (j.type) {
      case 'action': { const a = D.acted[j.action]; return a ? out('met', `Done${when(a.t)}.`) : out('not met', 'Not done.'); }
      case 'volatileOff': if (D.agentOffAt == null) return out('not met', 'The vaporizer was never turned off.'); return out(late(D.agentOffAt) ? 'met late' : 'met', `Vaporizer off${when(D.agentOffAt)}.` + (late(D.agentOffAt) ? ` Drill target: within ${mmss(target)}.` : ''));
      case 'machine': return D.o2HighAt != null ? out('met', `Oxygen at ${j.o2FlowAtLeast} L/min or more with nothing else flowing${when(D.o2HighAt)}.`) : out('not met', 'Fresh gas never reached 100% oxygen at 10 L/min.');
      case 'ventilation': { const at = (D.mvMarks || {})[j.factorAtLeast]; return at != null ? out('met', `Minute ventilation reached ${j.factorAtLeast} times the starting value${when(at)}; the most it reached was ${D.mvPeakFactor.toFixed(1)} times.`) : out('not met', `Minute ventilation reached at most ${D.mvPeakFactor.toFixed(1)} times the starting value.`); }
      case 'drugDose': { const d = doses(j.drug), first = j.which === 'total' ? (d.length ? { t: d[0].t, mg: d.reduce((a, q) => a + q.mg, 0) } : null) : d[0]; if (!first) return out('not met', `No ${j.drug.toLowerCase()} was given.`);
        const amount = j.unit === 'mcg' ? first.mg * 1000 : first.mg, perKg = first.mg / p.weightKg, shown = j.minMgPerKg != null || j.maxMgPerKg != null ? `${r1(first.mg)} mg (${perKg.toFixed(2)} mg/kg)` : `${r1(amount)} ${j.unit || 'mg'}`;
        const lowKg = j.minMgPerKg != null && perKg < j.minMgPerKg - (j.tolerance || 0), highKg = j.maxMgPerKg != null && perKg > j.maxMgPerKg + (j.tolerance || 0), low = j.min != null && amount < j.min - 1e-9, high = j.max != null && amount > j.max + 1e-9;
        if (lowKg || low) return out('not met', `First dose ${shown}${when(first.t)}: below ${j.minMgPerKg != null ? j.minMgPerKg + ' mg/kg' : j.min + ' ' + (j.unit || 'mg')}.`);
        if (highKg || high) return out('not met', `First dose ${shown}${when(first.t)}: above ${j.maxMgPerKg != null ? j.maxMgPerKg + ' mg/kg' : j.max + ' ' + (j.unit || 'mg')}.`);
        return out(late(first.t) ? 'met late' : 'met', `First dose ${shown}${when(first.t)}.` + (late(first.t) ? ` Drill target: within ${mmss(target)}.` : '')); }
      case 'toEffect': { const d = doses(j.drug), total = d.reduce((a, q) => a + q.mg, 0); if (!d.length) return out('not met', `No ${j.drug.toLowerCase()} was given.`); const sum = `${d.length} dose${d.length === 1 ? '' : 's'}, ${r1(total)} mg in all (${(total / p.weightKg).toFixed(2)} mg/kg)`;
        return D.resolvedAt != null ? out('met', `${sum}; the crisis was controlled${when(D.resolvedAt)}.`) : out('not met', `${sum}; the crisis was still active when the drill ended.`); }
      case 'cooling': { const hot = D.peak.temp >= j.startAboveC; if (!hot && D.coolOnAt == null) return out('not required', `Core temperature peaked at ${D.peak.temp.toFixed(1)} C, below ${j.startAboveC} C, and cooling was not started.`);
        if (hot && D.coolOnAt == null) return out('not met', `Core temperature reached ${D.peak.temp.toFixed(1)} C and cooling was never started.`);
        const leftOn = D.coolLeftOnBelow != null || (D.coolingOn && snap().temp < j.stopBelowC); return leftOn ? out('not met', `Cooling started${when(D.coolOnAt)} at ${D.coolOnTemp.toFixed(1)} C, and was still running with the temperature below ${j.stopBelowC} C.`) : out('met', `Cooling started${when(D.coolOnAt)} at ${D.coolOnTemp.toFixed(1)} C` + (D.coolOffAt != null ? ` and stopped at ${D.coolOffTemp.toFixed(1)} C.` : `; temperature had not yet fallen below ${j.stopBelowC} C when the drill ended.`) + (hot ? '' : ` Temperature peaked at ${D.peak.temp.toFixed(1)} C, so the ${j.startAboveC} C line was not crossed.`)); }
      case 'noTrigger': { const given = (j.drugs || []).filter((d) => doses(d).some((q) => q.t >= D.onsetAt)); if (given.length) return out('not met', `${given.join(', ')} given during the crisis.`); if (D.agentRestartedAt != null) return out('not met', `The volatile agent was turned back on at ${mmss(D.agentRestartedAt)}.`); return out('met', 'No triggering drug was given after onset' + (D.agentOffAt != null ? ', and the vaporizer stayed off once stopped.' : '. (The vaporizer was never stopped: see that item.)')); }
      case 'fluid': { const ml = Math.round((snap().fluids && snap().fluids.totalMl) || 0) - (D.fluidAtOnset || 0); return ml >= j.minMl ? out('met', `${ml} mL of fluid started after onset.`) : out('not met', `${ml} mL of fluid started after onset; ${j.minMl} mL or more was expected.`); }
      case 'allergen': { const a = D.acted[j.action]; return a ? out('met', `Done${when(a.t)}.`) : out('not met', 'Not done.'); }
      default: return out('not judged', 'This room has no way to observe it.');
    }
  }
  C.drillDebrief = () => { const s = snap(), fc = firstCueAt(), rec = recognitionAt(), dz = doses((def.checklist.find((c) => c.judge.type === 'drugDose') || { judge: {} }).judge.drug || ''), dTotal = dz.reduce((a, q) => a + q.mg, 0);
    const checklist = def.checklist.map((c) => ({ id: c.id, text: c.text, critical: !!c.critical, observed: c.observed, note: c.note || '', ...judge(c), sources: c.sources.map(([k, quote]) => ({ key: k, cite: def.sources[k].cite, url: def.sources[k].url, accessed: def.sources[k].accessed, quote })) }));
    const rows = [...D.events.map((e) => ({ t: e.t, what: e.what, effect: e.effect, said: e.said || '' })), ...C.given.filter((g) => g.t >= t0).flatMap((g) => g.pushes.length > 1 ? [{ t: g.t, what: `Drug: ${g.label} (${r1(g.totalMg)} mg, ${(g.totalMg / p.weightKg).toFixed(2)} mg/kg, in ${g.pushes.length} pushes, the last at ${mmss(g.tLast)})`, effect: g.tier === 'recorded' ? 'recorded' : 'simulated' }] : [{ t: g.t, what: `Drug: ${g.label} (${r1(g.totalMg)} mg, ${(g.totalMg / p.weightKg).toFixed(2)} mg/kg)`, effect: g.tier === 'recorded' ? 'recorded' : 'simulated' }])]
      .sort((a, b) => a.t - b.t).map((e) => ({ ...e, at: mmss(e.t), sinceOnset: D.onsetAt == null ? null : Math.round(e.t - D.onsetAt), label: e.effect === 'engine' ? 'from the simulation' : EFFECT_TEXT[e.effect] || e.effect }));
    const crit = checklist.filter((c) => c.critical), met = (c) => c.status === 'met' || c.status === 'met late';
    const outcomeText = { handover: D.resolvedAt != null ? 'Handed over with the crisis controlled.' : 'Handed over with the crisis still active.', arrest: 'The simulated patient arrested.', time: 'The drill reached its time limit' + (D.resolvedAt != null ? ' with the crisis controlled.' : ' with the crisis still active.'), stopped: 'Stopped before the end' + (D.resolvedAt != null ? ', with the crisis controlled.' : '.') }[D.outcome] || 'Still running.';
    return { id: def.id, title: def.title, version: def.version, review: def.review, objective: def.objective, patient: `${p.name}, ${p.age}, ${p.sex.toLowerCase()}, ${p.weightKg} kg`, weightKg: p.weightKg, co2: C.co2,
      outcome: D.outcome, outcomeText, recovered: D.resolvedAt != null && D.outcome !== 'arrest', startedAt: mmss(t0), endedAt: D.endedAt != null ? mmss(D.endedAt) : null, minutes: r1((T() - t0) / 60),
      times: { onsetAt: D.onsetAt, firstCueAt: fc, recognitionAt: rec, agentOffAt: D.agentOffAt, o2HighAt: D.o2HighAt, firstDoseAt: dz.length ? dz[0].t : null, coolOnAt: D.coolOnAt, resolvedAt: D.resolvedAt, arrestAt: D.arrestAt,
        recognitionFromOnsetSec: since(rec, D.onsetAt), recognitionFromFirstCueSec: since(rec, fc), agentOffFromFirstCueSec: since(D.agentOffAt, fc), firstDoseFromFirstCueSec: since(dz.length ? dz[0].t : null, fc), firstDoseFromOnsetSec: since(dz.length ? dz[0].t : null, D.onsetAt), resolvedFromOnsetSec: since(D.resolvedAt, D.onsetAt) },
      dose: { drug: dz.length ? (def.checklist.find((c) => c.judge.type === 'drugDose') || { judge: {} }).judge.drug : null, firstMg: dz.length ? r1(dz[0].mg) : null, firstMgPerKg: dz.length ? r2(dz[0].perKg) : null, totalMg: r1(dTotal), totalMgPerKg: r2(dTotal / p.weightKg), doses: dz.map((q) => ({ at: mmss(q.t), mg: r1(q.mg), mgPerKg: r2(q.perKg) })) },
      peak: { etco2: Math.round(D.peak.etco2), temp: r1(D.peak.temp), hr: Math.round(D.peak.hr), ppeak: Math.round(D.peak.ppeak), mvFactor: r1(D.mvPeakFactor) }, low: { spo2: Math.round(D.low.spo2), map: Math.round(D.low.map) },
      atEnd: { etco2: Math.round(s.etco2), temp: r1(s.temp), hr: Math.round(s.hr), vco2: Math.round(s.vco2), restingVco2: D.base ? Math.round(D.base.vco2) : null, arrest: !!s.arrest },
      baseline: D.base ? { etco2: Math.round(D.base.etco2), hr: Math.round(D.base.hr), temp: r1(D.base.temp), mv: r1(D.base.mv) } : null,
      cues: def.cues.map((c) => ({ id: c.id, label: c.label, at: D.cues[c.id] != null ? mmss(D.cues[c.id]) : null, sinceOnset: since(D.cues[c.id], D.onsetAt) })),
      timeline: rows, checklist, criticalMet: crit.filter(met).length, criticalTotal: crit.length, pass: D.onsetAt != null && crit.every(met), passRule: def.passRule, targets: def.targets,
      recordedOnly: rows.filter((q) => q.effect === 'recorded').map((q) => ({ at: q.at, what: q.what })), labs: D.labs.slice(), notSimulated: def.notSimulated, assumptions: def.assumptions, teaching: def.teaching || null, series: D.series.slice(),
      mmss: { recognition: span(since(rec, fc)), agentOff: span(since(D.agentOffAt, fc)), firstDose: span(since(dz.length ? dz[0].t : null, fc)), resolved: span(since(D.resolvedAt, D.onsetAt)) } }; };
  /** What is kept in the save for one attempt: small, and enough to show progress across attempts. */
  C.drillResult = () => { const d = C.drillDebrief(); return { t: Date.now(), id: d.id, version: d.version, outcome: d.outcome, recovered: d.recovered, minutes: d.minutes, co2: d.co2, pass: d.pass, criticalMet: d.criticalMet, criticalTotal: d.criticalTotal,
    times: { recognition: d.times.recognitionFromFirstCueSec, agentOff: d.times.agentOffFromFirstCueSec, firstDose: d.times.firstDoseFromFirstCueSec, resolved: d.times.resolvedFromOnsetSec }, dose: { firstMgPerKg: d.dose.firstMgPerKg, totalMgPerKg: d.dose.totalMgPerKg },
    peak: d.peak, checklist: Object.fromEntries(d.checklist.map((c) => [c.id, c.status])), review: d.review }; };
  C.debrief = () => ({ ...debrief0(), drill: C.drillDebrief() });
  return C;
}
