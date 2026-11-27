// kit_faculty_packet.mjs: writes docs/pilot/faculty/spinal-kit-sequence.md from server/review/spinal-kit-draft.json (one source of
// truth for the review overlay and the packet).   node tools/kit_faculty_packet.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { CHECKLIST, STERILE } from '../world/data/neuraxial.js';
const d = JSON.parse(readFileSync(new URL('../server/review/spinal-kit-draft.json', import.meta.url), 'utf8'));
const cell = (s) => String(s || '').replace(/\|/g, '/').replace(/\n/g, ' ');
const src = (ids) => ids.map((k) => `[${k}](${d.sources[k].url})`).join(', ');
const L = [];
L.push('# Spinal anesthesia: the steps in the game today and a kit-based draft', '');
L.push(`**${d.status}** Every source below was opened on ${d.opened}. Students still do the steps in section 1; nothing they are scored on has changed. The draft can be tried only by reviewer accounts named by the operator (server/review.mjs); a check (tools/kit_review_gate_check.py) shows a student account cannot reach it.`, '');
L.push('Kinds of step used below:', ''); for (const [k, v] of Object.entries(d.categories)) L.push(`- **${k}**: ${v}`); L.push('');
L.push('## 1. What students do today (world/js/neuraxial_case.js, world/data/neuraxial.js)', '');
d.today.forEach(([, t], i) => L.push(`${i + 1}. ${t}`)); L.push('');
L.push(`The sterile set-up is one scored item today: the five steps (${STERILE.map((s) => s[1]).join('; ')}) all done, in that order. The other scored items of the spinal checklist: ${CHECKLIST.spinal.map((c) => c[1]).join('; ')}.`, '');
L.push('## 2. The kit: do not assume one kit is every kit', '');
for (const t of d.trays) { L.push(`**${t.name}** (source: ${src([t.source])})`, ''); for (const [k, v] of t.items) L.push(`- ${k}: ${v}`); L.push(''); }
L.push('One kit lists its drugs and an unnamed prep; the other lists povidone-iodine. Kits are also sold without drugs. The game would need to know which kit your sites use before it shows one to students.', '');
L.push('## 3. The draft, step by step', '');
L.push('| # | Step | Kind | Sources | On screen | Recorded | Proposed scoring | Uncertain |', '|---|---|---|---|---|---|---|---|');
d.steps.forEach((s, i) => L.push(`| ${i + 1} | ${cell(s.text)} | ${s.kinds.join('; ')} | ${src(s.sources)} | ${cell(s.interaction)} | ${cell(s.recorded)} | ${cell(s.scoring)} | ${cell(s.uncertainty) || 'none noted'} |`));
L.push('', 'Steps with no open source for a particular detail say so in the last column. Nothing here is faculty-reviewed or clinically validated, the current sequence included.', '');
L.push('## 4. Where the current steps and the draft differ', '');
L.push('- Today drugs are drawn up last in the sterile set-up, after the drape; the draft draws them up from the opened kit after the drape, and adds opening the kit as its own step.');
L.push('- Today the antiseptic is not named; the draft asks which agent, because the 2% chlorhexidine applicator label excludes lumbar puncture and contact with the meninges, the UK guideline prefers 0.5%, and one kit ships povidone-iodine.');
L.push('- Today there is no introducer, no time-out, no dressing; the draft adds them, unscored until faculty decide.');
L.push('- The order of prep, opening the kit and gloving differs between the two general sources (Udani 2014: prep, open, glove, drape; WFSA 2000: glove, draw up, prep).', '');
L.push('## 5. Questions for faculty', ''); d.questions.forEach((q, i) => L.push(`${i + 1}. ${q}`)); L.push('');
L.push('## 6. Sources', ''); for (const [k, v] of Object.entries(d.sources)) L.push(`- **${k}**: ${v.cite} ${v.url}`); L.push('');
L.push('Not read today: StatPearls Spinal Anesthesia (NBK537299; the page asked for a CAPTCHA, which was not attempted), the Joint Commission Universal Protocol and the WHO checklist (pages did not load). No manufacturer instructions for use describing how a spinal tray\'s wrap is opened were found openly.', '');
mkdirSync(new URL('../docs/pilot/faculty/', import.meta.url), { recursive: true });
writeFileSync(new URL('../docs/pilot/faculty/spinal-kit-sequence.md', import.meta.url), L.join('\n')); console.log('wrote docs/pilot/faculty/spinal-kit-sequence.md', L.length, 'lines');
