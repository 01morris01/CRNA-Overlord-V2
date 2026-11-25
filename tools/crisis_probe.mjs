// crisis_probe.mjs: run a drill headless with a named script and print (or save) its series and debrief.
//   node tools/crisis_probe.mjs <drill id> <script> [out.json]
// Scripts are in tools/crisis_scripts.mjs. Used by tools/crisis_packet.py for the faculty packet plots.
import { writeFileSync } from 'node:fs';
import { nodeFetch, runScript, SCRIPTS } from './crisis_scripts.mjs';
const [id = 'malignant-hyperthermia', name = 'untreated', out] = process.argv.slice(2);
const { loadDrill, createDrill } = await import(new URL('../world/js/crisis.js', import.meta.url));
const def = await loadDrill(id, nodeFetch), C = await createDrill(def, { fetchImpl: nodeFetch });
if (!SCRIPTS[id] || !SCRIPTS[id][name]) { console.error('scripts for ' + id + ': ' + Object.keys(SCRIPTS[id] || {}).join(', ')); process.exit(2); }
runScript(C, SCRIPTS[id][name]);
const d = C.drillDebrief();
if (out) { writeFileSync(out, JSON.stringify({ script: name, steps: SCRIPTS[id][name], debrief: d }, null, 1)); console.log('wrote ' + out); }
else { const { series, timeline, checklist, assumptions, notSimulated, teaching, ...rest } = d; console.log(JSON.stringify(rest, null, 1)); for (const q of timeline) console.log(q.at, '|', q.what, '|', q.label); for (const c of checklist) console.log(c.id, c.status, '|', c.detail); for (const q of series.filter((_, i) => i % 12 === 0)) console.log(JSON.stringify(q)); }
