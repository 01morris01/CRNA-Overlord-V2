// pilot_exam_merge.mjs: puts the second practice-exam item set into the exam bank the game reads (data/exam/).
//     node tools/pilot_exam_merge.mjs            copy items/pilot-set-2.json, append objectives and sources not yet there
//     node tools/pilot_exam_merge.mjs --check    fail if data/exam/ is not what this would write
// The authoring files stay under data/pilot-original/exam/ (checked by tools/pilot_exam_check.mjs and shown in the faculty
// packet). Nothing in data/exam/ that another file owns is changed: entries are only appended, by id. The one demonstration form (demo-a)
// becomes a pool of every item in the bank from which each sitting draws 24, balanced by objective (world/js/exam.js
// drawItems); its version is raised with a changelog entry, which by the exam's own rule voids a sitting begun on version 1.
import { readFileSync, writeFileSync } from 'node:fs';
const SRC = new URL('../data/pilot-original/exam/', import.meta.url), DST = new URL('../data/exam/', import.meta.url), J = (u) => JSON.parse(readFileSync(u, 'utf8')), out = (v) => JSON.stringify(v, null, 1) + '\n';
export function plan() {
  const bank = J(new URL('items/pilot-set-2.json', SRC)), index = J(new URL('index.json', DST)), objectives = J(new URL('objectives.json', DST)), sources = J(new URL('sources.json', DST));
  if (!index.items.includes('items/pilot-set-2.json')) index.items.push('items/pilot-set-2.json');
  for (const o of J(new URL('objectives-2.json', SRC)).objectives) if (!objectives.objectives.some((q) => q.id === o.id)) objectives.objectives.push(o);
  for (const s of J(new URL('sources-2.json', SRC)).sources) if (!sources.sources.some((q) => q.id === s.id)) sources.sources.push(s);
  const forms = J(new URL('forms.json', DST)), f = forms.forms.find((q) => q.id === 'demo-a'), all = [...new Set([...f.items, ...bank.items.map((q) => q.id)])];
  forms.about = 'Forms are what a learner sits. status demo: may hold unreviewed items, is labeled on screen, and is offered only when data/world/pilot.json allows it. status reviewed: may hold only faculty-approved items. A form with draw holds a pool: each sitting asks draw.count of its items, spread evenly over the learning objectives (world/js/exam.js drawItems); a form without draw asks every item. The pass mark and the wait between sittings are rules (world/js/wardrobe.js NCE), not properties of a form.';
  if (!f.draw || f.items.length !== all.length) { f.items = all; f.draw = { count: 24, balance: 'objective' }; f.about = `A pool of ${all.length} AI-drafted questions on the topics the game teaches. Each sitting asks 24 of them, spread evenly over the learning objectives. Offered only in a build whose pilot flag allows demonstration forms.`;
    if (f.changelog.at(-1).version === f.version && !/pool/.test(f.changelog.at(-1).note)) { f.version += 1; f.changelog.push({ version: f.version, date: '2026-11-24', by: 'AI-drafted', note: `Pool of ${all.length} items (the 24 demonstration items and the 40 of pilot set 2); each sitting draws 24, balanced by objective.` }); } }
  // practice review (docs/pilot/EXAM-POLICY.md): one question per objective is set aside. It is shown with its answer in practice review and is
  // never drawn in a scored sitting. Deterministic: the highest item id of each objective among everything in the bank.
  { const every = [...J(new URL('items/demo-core.json', DST)).items, ...bank.items], byObj = {}; for (const q of every) (byObj[q.objectives[0]] ||= []).push(q.id);
    const practice = Object.keys(byObj).sort().map((o) => byObj[o].sort().at(-1));
    if (JSON.stringify(f.practice || []) !== JSON.stringify(practice)) { f.practice = practice; f.about = `A pool of ${all.length} AI-drafted questions on the topics the game teaches. ${practice.length} of them, one per learning objective, are set aside for practice review and are never asked in a scored sitting; each scored sitting asks 24 of the other ${all.length - practice.length}, spread evenly over the objectives. Offered only in a build whose pilot flag allows demonstration forms.`;
      f.version += 1; f.changelog.push({ version: f.version, date: '2026-11-25', by: 'AI-drafted', note: `${practice.length} items (one per objective) set aside for practice review; scored sittings draw from the other ${all.length - practice.length}.` }); } }
  return { 'items/pilot-set-2.json': out(bank), 'index.json': out(index), 'objectives.json': out(objectives), 'sources.json': out(sources), 'forms.json': out(forms) };
}
if (import.meta.url === new URL(process.argv[1], 'file:').href) { const files = plan(), stale = Object.entries(files).filter(([p, t]) => { try { return readFileSync(new URL(p, DST), 'utf8') !== t; } catch (e) { return true; } }).map(([p]) => p);
  if (process.argv.includes('--check')) { if (stale.length) { console.error('data/exam/ is out of step with data/pilot-original/exam/: ' + stale.join(', ')); process.exit(1); } console.log('data/exam/ carries pilot set 2'); }
  else { for (const [p, t] of Object.entries(files)) writeFileSync(new URL(p, DST), t); console.log(`wrote ${stale.length} file(s): ${stale.join(', ') || 'nothing to change'}`); } }
