// pilot_content_build.mjs: builds data/pilot-original/index.json (the schedule the app reads) from the pilot charts.
//     node tools/pilot_content_build.mjs [--check]      --check fails when the file on disk is not what the charts produce
// Nothing clinical is decided here. The simulator's starting vital signs are the chart's own pre-op holding row (the last
// vitals row); a chart outside the supported population is listed as chart-only by the app's own population rule.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { assessPopulation } from '../crisis-sim/sim/supportedPopulation.js';
const DIR = new URL('../data/pilot-original/', import.meta.url);
// Patients kept to chart, interview and care plan, with the reason shown on screen. p75: the draft key calls for an anesthetic
// with no volatile agent and no succinylcholine; the operating room's checklists credit maintenance only when a volatile agent is
// turned on, so running the case there would reward the wrong anesthetic for this patient.
export const CHART_ONLY = { p75: 'this patient\'s plan calls for an anesthetic without a volatile agent, which the operating-room checklist in this build cannot credit; chart, interview and care plan only' };
export function buildIndex() {
  const ids = readdirSync(new URL('patients/', DIR)).filter((f) => /^p\d{2}\.json$/.test(f)).map((f) => f.slice(0, -5)).sort();
  const patients = ids.map((id) => { const c = JSON.parse(readFileSync(new URL(`patients/${id}.json`, DIR), 'utf8')), v = c.vitals[c.vitals.length - 1], [sbp, dbp] = String(v[1]).split('/').map(Number);
    const physiology = { weightKg: c.wt_kg, heightCm: c.ht_cm, ageYears: parseFloat(c.age), sex: c.sex === 'F' ? 'Female' : 'Male', baselineHR: v[2], baselineSystolic: sbp, baselineDiastolic: dbp, baselineRR: v[3], baselineSpO2: v[4], baselineTemp: v[5], vitalsSource: `chart vitals row ${v[0]} (${v[7] || 'pre-op holding'})`, bpSource: 'same row' };
    const pop = assessPopulation(physiology);
    return { id, room: c.room, time: c.time, label: c.label, name: c.name, age: c.age, sex: c.sex, procedure: c.case.short || c.case.procedure, anesthesia: c.case.anesthesia_requested, service: c.case.service, engineSupported: pop.assignable && !CHART_ONLY[id], engineNote: !pop.assignable ? pop.note : CHART_ONLY[id] || null, physiology }; });
  return { source: 'CRNA Overlord pilot content set: 16 original fictional adult patients. AI-drafted for this project; draft for faculty review. Built from the charts by tools/pilot_content_build.mjs.', count: patients.length, patients };
}
if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const text = JSON.stringify(buildIndex(), null, 1) + '\n', file = new URL('index.json', DIR);
  if (process.argv.includes('--check')) { let cur = ''; try { cur = readFileSync(file, 'utf8'); } catch (e) { /* missing */ } if (cur !== text) { console.error('data/pilot-original/index.json is not what the charts produce: run node tools/pilot_content_build.mjs'); process.exit(1); } console.log('index.json matches the charts'); }
  else { writeFileSync(file, text); console.log(`wrote index.json: ${JSON.parse(text).count} patients`); }
}
