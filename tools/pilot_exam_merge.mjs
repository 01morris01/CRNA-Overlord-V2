// pilot_exam_merge.mjs: puts the second practice-exam item set into the exam bank the game reads (data/exam/).
//     node tools/pilot_exam_merge.mjs            copy items/pilot-set-2.json, append objectives and sources not yet there
//     node tools/pilot_exam_merge.mjs --check    fail if data/exam/ is not what this would write
// NOT RUN on this branch: with the 40 items in the bank, 3 of 19 tests in tools/exam.test.mjs fail, because they expect the one
// demonstration form to hold the whole bank (24 items). The exam flow's owner decides how the set goes in; this does the copying.
// The authoring files stay under data/pilot-original/exam/ (checked by tools/pilot_exam_check.mjs and shown in the faculty
// packet). Nothing in data/exam/ that another file owns is changed: entries are only appended, by id. No form is added: the items are in the
// bank, unreviewed, and reach a learner only when someone puts them in a form (data/exam/forms.json), which is the exam
// flow owner's decision (its tests fix the number of forms).
import { readFileSync, writeFileSync } from 'node:fs';
const SRC = new URL('../data/pilot-original/exam/', import.meta.url), DST = new URL('../data/exam/', import.meta.url), J = (u) => JSON.parse(readFileSync(u, 'utf8')), out = (v) => JSON.stringify(v, null, 1) + '\n';
export function plan() {
  const bank = J(new URL('items/pilot-set-2.json', SRC)), index = J(new URL('index.json', DST)), objectives = J(new URL('objectives.json', DST)), sources = J(new URL('sources.json', DST));
  if (!index.items.includes('items/pilot-set-2.json')) index.items.push('items/pilot-set-2.json');
  for (const o of J(new URL('objectives-2.json', SRC)).objectives) if (!objectives.objectives.some((q) => q.id === o.id)) objectives.objectives.push(o);
  for (const s of J(new URL('sources-2.json', SRC)).sources) if (!sources.sources.some((q) => q.id === s.id)) sources.sources.push(s);
  return { 'items/pilot-set-2.json': out(bank), 'index.json': out(index), 'objectives.json': out(objectives), 'sources.json': out(sources) };
}
if (import.meta.url === new URL(process.argv[1], 'file:').href) { const files = plan(), stale = Object.entries(files).filter(([p, t]) => { try { return readFileSync(new URL(p, DST), 'utf8') !== t; } catch (e) { return true; } }).map(([p]) => p);
  if (process.argv.includes('--check')) { if (stale.length) { console.error('data/exam/ is out of step with data/pilot-original/exam/: ' + stale.join(', ')); process.exit(1); } console.log('data/exam/ carries pilot set 2'); }
  else { for (const [p, t] of Object.entries(files)) writeFileSync(new URL(p, DST), t); console.log(`wrote ${stale.length} file(s): ${stale.join(', ') || 'nothing to change'}`); } }
