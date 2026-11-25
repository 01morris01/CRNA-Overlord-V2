// crisis_ui.js: what a crisis drill puts on the page: the list of drills at the operating room station, the brief, the
// action list beside the table, and the debrief. Words and markup only; the drill itself is js/crisis.js and the room is
// js/periop.js, which calls these and owns every button.
import { EFFECT_TEXT, RECORDED_LABEL } from './effects.js';
import { DRILL_BASE_ACTIONS } from './crisis.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const OUTCOME = { handover: 'handed over', arrest: 'arrest', time: 'time limit', stopped: 'stopped early' };

/** The list of drills. A drill starts only from here, by the learner's own choice. */
export function drillsPanelHTML(index, saved = {}, busy = false) {
  const rows = index.drills.map((d) => { const a = (saved[d.id] && saved[d.id].attempts) || [], last = a.at(-1);
    if (d.status !== 'playable') return `<div class="row off" data-drill-off="${esc(d.id)}"><b>${esc(d.title)}</b><span>${esc(d.blurb)}</span></div>`;
    return `<button class="row go" data-drill="${esc(d.id)}" ${busy ? 'disabled' : ''}><b>${esc(d.title)}</b><span>${busy ? 'A case is already under way.' : esc(d.blurb)}</span></button>
      <p class="fine" data-drill-attempts="${esc(d.id)}">${a.length ? `${a.length} attempt${a.length === 1 ? '' : 's'} kept. Last, ${when(last.t)}: ${esc(OUTCOME[last.outcome] || last.outcome)}${last.recovered ? ', crisis controlled' : ''}; ${last.criticalMet} of ${last.criticalTotal} critical items met${last.times && last.times.firstDose != null ? `; dantrolene ${mmss(last.times.firstDose)} after the first monitor cue` : ''}.` : 'No attempt yet.'}</p>`; }).join('');
  return `<small>Operating room</small><h2>Crisis drills.</h2>
    <p>A drill is a short case in which something goes wrong and what you do, and when, is the point. <b>A drill starts only when you choose it here.</b> The ordinary cases in this room never contain a hidden crisis.</p>
    ${rows}
    <p class="fine">Each drill uses a fictional patient written for it and runs on the same simulator as every case in this room. Its debrief is built from your own timeline, with a checklist whose every item quotes an open source. The checklists and every time target are AI-drafted and awaiting faculty review; a drill result is practice evidence, not a grade. In a drill, some actions are ${RECORDED_LABEL}: each one says so where you press it and again in the debrief.</p>
    <button class="row" data-m="back"><b>Back to the operating room</b><span>Cases with today's patients.</span></button>`;
}

/** Before the clock starts. */
export function drillBriefHTML(C) { const def = C.drill.def, p = def.patient;
  return `<header><small>Crisis drill · ${esc(def.review)}</small><h2>${esc(p.name)}</h2></header><div class="body" data-drill-brief="${esc(def.id)}">
    <p>${p.age}, ${esc(p.sex.toLowerCase())}, ${p.weightKg} kg, ${p.heightCm} cm. ${esc(p.procedure)}. ${esc(p.history)}</p><p>${esc(def.brief)}</p>
    <p class="fine">You chose the drill “${esc(def.title)}”. It will not tell you when anything begins.</p>
    <h3>How do you want to run it?</h3>
    <button class="row go" data-start="list"><b>With the action list</b><span>Everything the room offers is on a button. Recorded as assisted practice.</span></button>
    <button class="row" data-start="memory"><b>From memory</b><span>Say or type each thing you do; draw up and give your own drugs. Recorded as unaided.</span></button>
    <button class="row quiet" data-back>Leave the drill</button>
    <p class="fine">The clock starts when you choose, ${mmss(C.drill.t0)} into the operation. Monitors are connected. Some actions are ${RECORDED_LABEL}; each says so.</p></div>`;
}

/** The action list (list mode). Every button carries whether the simulation is involved; recorded-only ones say so in words. */
export function drillStepsHTML(C) { const def = C.drill.def, D = C.drill;
  const btn = (id, label, fx) => `<button class="do${D.acted[id] ? ' did' : ''}" data-a="${esc(id)}" data-fx="${fx}"><span>${esc(label)}</span>${fx === 'recorded' ? `<i class="fx">${RECORDED_LABEL}</i>` : ''}</button>`;
  const groups = def.groups.map(([k, title]) => { const acts = def.actions.filter((a) => a.group === k), n = acts.filter((a) => D.acted[a.id]).length;
    return `<section class="ph open"><div class="phh"><b>${esc(title)}</b><span>${n} of ${acts.length}</span></div><div class="acts">${acts.map((a) => btn(a.id, a.label, a.effect)).join('')}</div></section>`; }).join('');
  return `<section class="ph open"><div class="phh"><b>Look</b><span></span></div><div class="acts">${DRILL_BASE_ACTIONS.map((id) => btn(id, C.label(id), C.effectOf(id) || 'reads')).join('')}</div></section>${groups}
    <p class="fine">${esc(def.alsoSimulated)}</p>`;
}

const STATUS_CLASS = { met: 'p2', 'met late': 'p1', 'not met': 'p0' };
/** The debrief: outcome, the learner's own times and doses, the checklist with its sources, the timeline, and what was not simulated. */
export function drillDebriefHTML(d, { how = '', attemptNo = null } = {}) {
  const T = d.times, tg = d.targets, row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`, at = (t) => (t == null ? 'not done' : mmss(t)), vs = (sec, target) => (sec == null ? 'not done' : `${mmss(Math.max(0, sec))} after the first monitor cue` + (target ? ` (drill target ${mmss(target)})` : ''));
  const vials = d.teaching && d.teaching.vials && d.dose.firstMg ? ` At ${d.teaching.vials.mgPerVial} mg a vial that is ${Math.ceil(d.dose.totalMg / d.teaching.vials.mgPerVial)} vials for the ${d.dose.totalMg} mg given, each mixed with ${d.teaching.vials.mlPerVial} mL of sterile water; mixing time is not simulated.` : '';
  const facts = d.times.onsetAt == null ? '<p>The drill ended before the crisis began.</p>' : `<dl class="state" data-drill-times>
    ${row('Onset', `The crisis began at ${at(T.onsetAt)} on the case clock. It was not announced.`)}
    ${row('First cue', T.firstCueAt == null ? 'Not reached.' : `${esc(d.cues[0].label)}: at ${at(T.firstCueAt)}, ${mmss(T.firstCueAt - T.onsetAt)} after onset.`)}
    ${row('Recognition', T.recognitionAt == null ? 'No recognizing action was taken (saying it, calling for help, stopping the agent, or giving the drug).' : `First recognizing action at ${at(T.recognitionAt)}: ${vs(T.recognitionFromFirstCueSec, tg.recognitionFromFirstCueSec)}.`)}
    ${row('Agent off', T.agentOffAt == null ? 'The vaporizer was never turned off.' : `At ${at(T.agentOffAt)}: ${vs(T.agentOffFromFirstCueSec, tg.agentOffFromFirstCueSec)}.`)}
    ${d.dose.drug || T.firstDoseAt != null ? row('First dose', T.firstDoseAt == null ? 'None given.' : `${esc(d.dose.drug)} ${d.dose.firstMg} mg (${d.dose.firstMgPerKg.toFixed(2)} mg/kg for ${d.weightKg} kg) at ${at(T.firstDoseAt)}: ${vs(T.firstDoseFromFirstCueSec, tg.dantroleneFromFirstCueSec)}.`) : row('First dose', 'None given.')}
    ${d.dose.doses.length ? row('All doses', `${d.dose.doses.map((q) => `${q.mg} mg (${q.mgPerKg.toFixed(2)} mg/kg) at ${q.at}`).join('; ')}. Total ${d.dose.totalMg} mg, ${d.dose.totalMgPerKg.toFixed(2)} mg/kg.${vials}`) : ''}
    ${row('Controlled', T.resolvedAt == null ? 'The simulation did not report the crisis resolved.' : `At ${at(T.resolvedAt)}, ${mmss(T.resolvedFromOnsetSec)} after onset.`)}
    ${row('Highest', `End-tidal CO2 ${d.peak.etco2} mmHg (started at ${d.baseline.etco2}); temperature ${d.peak.temp.toFixed(1)} C (${d.baseline.temp.toFixed(1)}); heart rate ${d.peak.hr} (${d.baseline.hr}); minute ventilation up to ${d.peak.mvFactor.toFixed(1)} times the start.`)}
    ${row('At the end', d.atEnd.arrest ? 'Circulatory arrest.' : `End-tidal CO2 ${d.atEnd.etco2} mmHg, temperature ${d.atEnd.temp.toFixed(1)} C, heart rate ${d.atEnd.hr}; CO2 production ${d.atEnd.vco2} mL/min (resting ${d.atEnd.restingVco2}).`)}</dl>
    <p class="fine">Time targets are this drill's own assumptions (${esc(tg.label)}). ${esc(tg.about)}</p>`;
  const list = `<ol class="rub" data-drill-checklist>${d.checklist.map((c, i) => `<li class="${STATUS_CLASS[c.status] || 'pn'}" data-crit="${esc(c.id)}" data-status="${esc(c.status)}"><i>${i + 1}</i><div><span>${esc(c.text)}</span><em>${c.critical ? 'Critical · ' : ''}${esc(c.status)} · ${esc(c.detail)} · observed: ${esc(c.observed)}</em>${c.note ? `<em>${esc(c.note)}</em>` : ''}
      <details><summary>Source</summary>${c.sources.map((s) => `<p class="fine">“${esc(s.quote)}” <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.cite)}</a> Read ${esc(s.accessed)}.</p>`).join('')}</details></div></li>`).join('')}</ol>`;
  return `<small>Debrief · Crisis drill${attemptNo ? ` · attempt ${attemptNo}` : ''}</small><h2 data-drill-outcome="${esc(d.outcome || '')}">${esc(d.title)}: ${esc(d.outcomeText)}</h2>
    <p>${esc(d.patient)}. You were in the room for ${d.minutes} simulated minute${d.minutes === 1 ? '' : 's'}. ${esc(how)}</p>
    <h3>What you did and when</h3>${facts}
    <h3>Assessment checklist</h3><p class="fine" data-drill-review><b>${esc(d.review)}.</b> Written by an AI from the sources quoted under each item; no instructor has reviewed the wording, the thresholds or the pass rule.</p>
    <p class="sum"><b>${d.criticalMet} of ${d.criticalTotal}</b> critical items met${d.pass ? '' : ' · the drafted pass rule is not met'}</p>${list}<p class="fine">${esc(d.passRule.text)} (${esc(d.passRule.label)}.) “Met late” means done, after this drill's assumed time target.</p>
    <h3>Timeline</h3><ul class="plain log" data-drill-timeline>${d.timeline.map((q) => `<li data-fx="${esc(q.effect)}"><b>${q.at}</b> ${esc(q.what)} <i class="fx">${esc(q.label)}</i></li>`).join('')}</ul>
    <h3>Recorded, not simulated</h3>${d.recordedOnly.length ? `<p class="fine">These went into the record with their time. Nothing in the simulated patient changed because of them, and the room cannot judge how well they were done.</p><ul class="plain" data-drill-recorded>${d.recordedOnly.map((q) => `<li><b>${q.at}</b> ${esc(q.what)}</li>`).join('')}</ul>` : '<p class="fine">Nothing you did in this run was recorded-only.</p>'}
    <details><summary>What this drill does not simulate</summary><ul class="plain">${d.notSimulated.map((q) => `<li>${esc(q)}</li>`).join('')}</ul></details>
    <details><summary>The model's assumptions, each with its label</summary><ul class="plain">${d.assumptions.map((a) => `<li>${esc(a.what)} <i class="fx">${esc(a.label)}</i>${a.source && a.source !== 'none' ? ` <span class="fine">${esc(a.source)}</span>` : ''}</li>`).join('')}</ul></details>
    ${d.teaching && d.teaching.after ? `<details><summary>After the crisis (not part of the drill)</summary><p class="fine">${esc(d.teaching.after.text)}</p>${d.teaching.after.sources.map(([k, q]) => `<p class="fine">“${esc(q)}”</p>`).join('')}</details>` : ''}
    <p class="fine">What this is: practice evidence from a simulation, not a grade and not a statement about how you would do with a patient. Carbon dioxide used ${d.co2 === 'stores' ? 'the prepared correction, which faculty have not reviewed' : 'the engine\'s original rule'}. ${EFFECT_TEXT.recorded.charAt(0).toUpperCase() + EFFECT_TEXT.recorded.slice(1)} actions are marked on every line.</p>
    <button class="row go" data-m="again"><b>Run this drill again</b><span>A fresh attempt; this one is kept.</span></button>
    <button class="row" data-m="leave"><b>Clear the room</b><span>The room returns to standby.</span></button>`;
}
