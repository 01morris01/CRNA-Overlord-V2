// exam_trace.mjs: what a correction touches.
//   node tools/exam_trace.mjs <objective-id | item-id | source-id> [DIR]
// Given a learning objective, prints where the game teaches it (cases, exhibits, rubrics), the questions that assess it
// and the forms those questions are in. Given a question, prints its objectives, where those are taught, the other
// questions on the same objectives, the forms it is in and its sources. Given a source, prints the questions citing it.
// So a faculty correction to an objective, a question or a source can be followed to everything it affects.
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBank } from '../world/js/exam.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export async function trace(id, dir = join(ROOT, 'data/exam')) {
  const bank = await loadBank(async (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))), out = [], say = (s = '') => out.push(s);
  const formsOf = (itemId) => bank.forms.filter((f) => f.items.includes(itemId)).map((f) => `${f.id} v${f.version} (${f.status})`);
  const itemsOn = (objId) => bank.raw.items.filter((i) => i.objectives.includes(objId));
  const showObjective = (o) => { say(`OBJECTIVE ${o.id} v${o.version} [${o.reviewStatus}] ${o.title}`); say(`  ${o.statement}`); say('  Taught by:'); for (const t of o.taughtBy) say(`    ${t.kind.padEnd(11)} ${t.path}  ("${t.anchor}")\n                ${t.what}`); };
  const line = (i) => `    ${i.id} v${i.version} [${i.reviewStatus}]  forms: ${formsOf(i.id).join(', ') || 'none'}`;
  const obj = bank.objectives[id], item = bank.items[id], src = bank.sources[id];
  if (obj) { showObjective(obj); const its = itemsOn(obj.id); say(`  Assessed by ${its.length} question${its.length === 1 ? '' : 's'}:`); for (const i of its) say(line(i));
    const forms = [...new Set(its.flatMap((i) => formsOf(i.id)))]; say(`  Forms affected: ${forms.join(', ') || 'none'}`); }
  else if (item) { say(`QUESTION ${item.id} v${item.version} [${item.reviewStatus}] author: ${item.author}${item.reviewer ? ', reviewer: ' + item.reviewer + ' on ' + item.reviewedAt : ''}`); say(`  ${item.stem}`); say(`  Forms: ${formsOf(item.id).join(', ') || 'none'}`);
    say('  Sources:'); for (const r of item.references) say(`    ${r.source}: ${r.locator}\n      ${(bank.sources[r.source] || {}).citation || '(not in sources.json)'}`);
    for (const o of item.objectives) { const ob = bank.objectives[o]; if (!ob) { say(`  OBJECTIVE ${o}: not in objectives.json`); continue; } showObjective(ob); const sib = itemsOn(o).filter((i) => i.id !== item.id); say(`  Other questions on this objective (${sib.length}):`); for (const i of sib) say(line(i)); } }
  else if (src) { say(`SOURCE ${src.id} (${src.kind}), checked ${src.checkedOn}`); say(`  ${src.citation}`); say(`  ${src.url}`); const its = bank.raw.items.filter((i) => i.references.some((r) => r.source === id)); say(`  Cited by ${its.length} question${its.length === 1 ? '' : 's'}:`); for (const i of its) say(line(i) + `  objectives: ${i.objectives.join(', ')}`); }
  else return { found: false, text: `Nothing in the bank has the id "${id}". Objectives: ${Object.keys(bank.objectives).join(', ')}` };
  return { found: true, text: out.join('\n') };
}
if (process.argv[1].endsWith('exam_trace.mjs')) {
  if (!process.argv[2]) { console.log('usage: node tools/exam_trace.mjs <objective-id | item-id | source-id> [DIR]'); process.exit(2); }
  const r = await trace(process.argv[2], process.argv[3] ? resolve(process.argv[3]) : undefined); console.log(r.text); process.exit(r.found ? 0 : 1);
}
