// offer_report.mjs: the pilot's list of which patients a student alone can run, written from the schedule and world/js/offer.js.
//   node tools/offer_report.mjs [OUT.md]
// The list names patients and booked techniques from the mock charts, which are under rights review, so by default it goes to
// standard output and is NOT written into the repository. Give a path outside the checkout to keep a copy.
import { readFileSync, writeFileSync } from 'node:fs';
import { offerFor } from '../world/js/offer.js';
import { applyPopulationRuleToIndex } from '../crisis-sim/sim/supportedPopulation.js';
const P = applyPopulationRuleToIndex(JSON.parse(readFileSync(new URL('../data/mock-or-day/index.json', import.meta.url), 'utf8'))).patients;
const rows = P.map((p) => ({ p, o: offerFor(p) })), by = (k) => rows.filter((r) => r.o.tag === k), who = (p) => p.label.replace(/^CN Rubric\s*·\s*/, '');
const line = ({ p, o }) => `| ${p.id} | ${who(p)} | ${p.room} ${p.time} | ${p.anesthesia} | ${o.notRun.join('; ') || ''} |`;
const table = (list) => `| Id | Patient | Room, time | Booked | Not run in the room |\n|---|---|---|---|---|\n${list.map(line).join('\n')}\n`;
const md = `# Which patients a student working alone can run (${P.length} on the schedule)

Written by tools/offer_report.mjs from data/mock-or-day/index.json and world/js/offer.js. Fictional patients.

## Whole case runs as booked (${by('case-as-booked').length})
${table(by('case-as-booked'))}
## Whole case runs, as a plainer general anesthetic than booked (${by('case-plainer-than-booked').length})
The bay says so, and names what is not run.
${table(by('case-plainer-than-booked'))}
## Bedside decision; only a conversion to general anesthesia runs (${by('endo-decision').length})
${table(by('endo-decision'))}
## Chart, interview and care plan only: booked for a technique the building does not run (${by('technique-not-run').length})
${table(by('technique-not-run'))}
## Chart, interview and care plan only: under 18 years or under 20 kg (${by('outside-range').length})
${table(by('outside-range'))}`;
if (process.argv[2]) { writeFileSync(process.argv[2], md); console.log(`written: ${process.argv[2]}`); } else console.log(md);
