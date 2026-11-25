// node --test tools/pilot_exam.test.mjs
// The real files of data/pilot-original/exam/ pass every check, and each rule fails when it is broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, runChecks, RULES } from './pilot_exam_check.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), DIR = join(ROOT, 'data/pilot-original/exam');
const read = (f) => JSON.parse(readFileSync(join(DIR, f), 'utf8'));
const fresh = () => ({ bank: read('items/pilot-set-2.json'), objectives: read('objectives-2.json'), sources: read('sources-2.json') });
const repo = (p) => (existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p), 'utf8') : null);
const errorsOf = (data) => runChecks(data, repo).flatMap((c) => c.errors);
const breaks = (name, change, pattern) => test(name, () => { const d = fresh(); change(d); const e = errorsOf(d); assert.ok(e.some((x) => pattern.test(x)), `expected an error matching ${pattern}, got: ${e.join(' | ') || 'none'}`); });

test('the real files pass every check', () => { const r = check(); assert.deepEqual(r.errors, []); assert.equal(r.failed, 0); assert.equal(r.passed, r.checks.length); assert.ok(r.checks.length >= 15); });
test('the real files: 40 items, 10 per key, at most 7 per objective', () => { const items = fresh().bank.items; assert.equal(items.length, RULES.items);
  for (const k of 'abcd') assert.equal(items.filter((i) => i.key === k).length, RULES.perKey);
  const per = {}; for (const i of items) for (const o of i.objectives) per[o] = (per[o] || 0) + 1; assert.ok(Math.max(...Object.values(per)) <= RULES.maxPerObjective); assert.ok(Object.keys(per).length >= RULES.minObjectives); });

breaks('a missing item fails the count', (d) => d.bank.items.pop(), /39 items, expected 40/);
breaks('a key that is not an option fails', (d) => { d.bank.items[0].key = 'e'; }, /key "e" is not one of the options/);
breaks('an unbalanced key fails', (d) => { const it = d.bank.items.find((i) => i.key === 'a'); it.key = 'b'; }, /key a is the answer 9 times/);
breaks('a third option id out of order fails', (d) => { d.bank.items[3].options[2].id = 'e'; }, /option 2 has id "e"/);
breaks('five options fail', (d) => d.bank.items[1].options.push({ id: 'e', text: 'A fifth option' }), /does not have exactly four options/);
breaks('a version ahead of its changelog fails', (d) => { d.bank.items[2].version = 2; }, /version 2 is not the last changelog version 1/);
breaks('a duplicate stem fails', (d) => { d.bank.items[5].stem = d.bank.items[4].stem; }, /stem used twice/);
breaks('a duplicate id fails', (d) => { d.bank.items[5].id = d.bank.items[4].id; }, /is used twice/);
breaks('an id outside the P2 form fails', (d) => { d.bank.items[0].id = 'DEMO-MON-001'; }, /not of the form P2-<AREA>-NNN/);
breaks('an unknown source fails', (d) => { d.bank.items[0].references[0].source = 'SOME-TEXTBOOK'; }, /source SOME-TEXTBOOK is in neither/);
breaks('an unknown objective fails', (d) => { d.bank.items[0].objectives = ['OBJ-NOWHERE']; }, /objective OBJ-NOWHERE is in neither/);
breaks('an item marked reviewed fails the truth boundary', (d) => { d.bank.items[7].reviewStatus = 'faculty-approved'; d.bank.items[7].reviewer = 'Nobody'; }, /reviewStatus is not draft-unreviewed/);
breaks('an unknown item field fails', (d) => { d.bank.items[0].difficulty = 'hard'; }, /difficulty is not a known field/);
breaks('a missing rationale fails', (d) => { delete d.bank.items[0].rationale; }, /rationale is missing/);
breaks('an anchor that is not in the file fails', (d) => { d.objectives.objectives[0].taughtBy[0].anchor = 'text that is in no file of this repository'; }, /does not contain "text that is in no file/);
breaks('a taughtBy path that does not exist fails', (d) => { d.objectives.objectives[0].taughtBy[0].path = 'world/js/no_such_file.js'; }, /taughtBy path world\/js\/no_such_file.js does not exist/);
breaks('more than seven items on one objective fails', (d) => { for (const i of d.bank.items.slice(0, 8)) i.objectives = ['OBJ-MH']; }, /objective OBJ-MH has \d+ items, at most 7/);
breaks('an "all of the above" option fails', (d) => { d.bank.items[0].options[3].text = 'All of the above'; }, /all\/none of the above/);
breaks('a lower-case negative stem fails', (d) => { d.bank.items[0].stem = 'Which of these monitors is not required during general anesthesia by the standard?'; }, /negative word in lower case/);
breaks('a source with an http url fails', (d) => { d.sources.sources[0].url = 'http://example.org/'; }, /url is not https/);
breaks('naming a certification body fails', (d) => { d.bank.about += ' Like the NCE.'; }, /names a certification body/);
