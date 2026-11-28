// preop.test.mjs: the pre-op assessment's interview and proposed scoring (world/js/preop_core.js), on every pilot patient.
//   node --test tools/preop.test.mjs
// What is held: every interview answer is the chart's own text or says the chart holds nothing; a form copied from the chart
// earns the chart-based criteria; the key-based criteria are "not graded" without a key and graded with one; every criterion
// carries at least one label and every sourced label names a known source; and two devices' attempts are both kept when
// their saves are merged (core/merge.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { QUESTIONS, questionsFor, answer, airwayExam, gradeAssessment, missing, parseAsa, asaText, timesIn, hasWord, allergiesOf, SOURCES, FORM, REVIEW_LINE } from '../world/js/preop_core.js';
import { mergeSave } from '../core/merge.js';

const DIR = new URL('../data/pilot-original/', import.meta.url);
const ids = readdirSync(new URL('patients/', DIR)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
const chart = (id) => JSON.parse(readFileSync(new URL(`patients/${id}.json`, DIR), 'utf8'));
const key = (id) => JSON.parse(readFileSync(new URL(`answer-keys/${id}.json`, DIR), 'utf8'));
const flat = (v) => (v == null ? '' : typeof v === 'object' ? Object.values(v).map(flat).join('\n') : String(v));      // every text in the chart, unescaped
/** A student who copied the chart faithfully, picked ASA II and wrote nothing the key's keywords would find. */
const copied = (c) => { const p = c.preop || {}, a = p.airway_exam || {}, al = allergiesOf(c);
  return { ...FORM, allergies: al.length ? al.map((x) => x.name).join(', ') : 'None known', npoSolids: timesIn(p.npo_solids).join(' '), npoClears: timesIn(p.npo_clears).join(' '), mallampati: String(a.mallampati || ''), anticipated: String(a.anticipated || '').split(/[ ,;.]/)[0], asa: 'II', risks: 'xxxxxxxxxxxxxxxxxxxxxxxx', plan: 'yyyyyyyyyyyyyyyyyyyyyyyy' }; };

test('there are pilot patients to test', () => assert.ok(ids.length >= 16, ids.join(',')));

test('every interview answer is the chart\'s own text, or says the chart holds nothing', () => {
  for (const id of ids) { const c = chart(id), whole = flat(c);
    for (const q of questionsFor(c)) { const a = answer(c, q.id); assert.ok(a && a.text, `${id} ${q.id}`);
      if (a.empty) { assert.match(a.text, /chart/i, `${id} ${q.id} empty answer must say so`); continue; }
      // each clause of the answer (split on the separators the answer adds) appears in the chart, apart from the joining words
      const parts = a.text.replace(/^(Last food|Last drink|Tobacco|Alcohol|Drugs|IV): /gm, '').split(/(?:\. |; | · |: |, last taken |\. Problems: | \(|\)|, )/).map((s) => s.replace(/^(Last food|Last drink|Tobacco|Alcohol|Drugs|IV|Problems|last taken)\s*/i, '').replace(/[.()]+$/g, '').trim()).filter((s) => s.length > 3);
      const canned = /^(No allergies that I know of|I do not take any medicines at home|No, I have never had an anesthetic|I have never had an anesthetic|I have never had an operation|not recorded|last taken|held this morning as instructed)$/i;
      for (const s of parts) if (!canned.test(s)) assert.ok(whole.toLowerCase().includes(s.toLowerCase()), `${id} ${q.id}: "${s}" is not in the chart`); } }
});

test('the pregnancy question is offered only where the chart says female', () => {
  for (const id of ids) { const c = chart(id), has = questionsFor(c).some((q) => q.id === 'pregnancy'); assert.equal(has, /^f/i.test(c.sex), id); }
});

test('the airway exam shown is the chart\'s recorded exam', () => {
  for (const id of ids) { const c = chart(id), x = airwayExam(c); assert.ok(x, id); for (const [, v] of x.rows) assert.ok(flat(c.preop.airway_exam).includes(v), `${id}: ${v}`); }
});

test('ASA classes parse and print both ways', () => {
  assert.deepEqual(parseAsa('IIIE'), { n: 3, e: true }); assert.deepEqual(parseAsa('3'), { n: 3, e: false }); assert.deepEqual(parseAsa('ASA II'), { n: 2, e: false }); assert.equal(parseAsa('VII'), null); assert.equal(parseAsa(''), null);
  assert.equal(asaText({ n: 4, e: true }), 'IVE');
});

test('keywords count only at the start of a word', () => {
  assert.equal(hasWord('persistent cough', 'rsi'), false); assert.equal(hasWord('plan RSI', 'rsi'), true); assert.equal(hasWord('aspiration', 'aspirat'), true);
});

test('an empty form says what is missing; a filled one says nothing', () => {
  assert.equal(missing(FORM).length, 7); assert.deepEqual(missing(copied(chart(ids[0]))), []);
});

test('a form copied from the chart earns every chart-based point; key criteria are not graded without a key', () => {
  for (const id of ids) { const c = chart(id), g = gradeAssessment({ chart: c, key: null, form: copied(c), asked: QUESTIONS.map((q) => q.id), examined: true }), by = Object.fromEntries(g.criteria.map((x) => [x.id, x]));
    for (const k of ['interview', 'allergies', 'fasting', 'airway']) { const cr = by[k]; assert.ok(cr.graded, `${id} ${k} graded`); for (const it of cr.items) assert.equal(it.found, 'found', `${id} ${k}: ${it.label}`); }
    for (const k of ['asa', 'risks', 'plan']) { assert.equal(by[k].graded, false, `${id} ${k}`); assert.match(by[k].why, /not available/); }
    assert.equal(g.keyUsed, false); assert.equal(g.earned, g.possible); }
});

test('with the key, ASA class, risks and plan are graded, and found and missed are both reported', () => {
  for (const id of ids) { const c = chart(id), k = key(id), g = gradeAssessment({ chart: c, key: k, form: copied(c), asked: [], examined: false }), by = Object.fromEntries(g.criteria.map((x) => [x.id, x]));
    assert.ok(by.asa.graded && by.risks.graded && by.plan.graded, id); assert.equal(by.risks.items.length, k.redFlags.length, id); assert.ok(by.risks.items.every((i) => i.found === 'missed' && /Evidence in the chart/.test(i.detail)), id);
    const ka = parseAsa(k.asa.suggested); assert.equal(by.asa.items[0].earned, ka.n === 2 ? 2 : Math.abs(ka.n - 2) === 1 ? 1 : 0, `${id} ASA ${k.asa.suggested}`);
    assert.equal(by.interview.items.every((i) => i.found === 'missed'), true); assert.ok(g.percent < 100, id); }
  const c = chart('p61'), k = key('p61'), g = gradeAssessment({ chart: c, key: k, form: { ...copied(c), risks: 'Full stomach: aspiration risk, vomited; PONV risk with motion sickness', plan: 'GETA with rapid sequence induction' }, asked: [], examined: true });
  const risks = g.criteria.find((x) => x.id === 'risks'); assert.ok(risks.items.filter((i) => i.found === 'found').length >= 2); assert.ok(risks.items.some((i) => /Matched on/.test(i.detail)));
});

test('every criterion is labelled; sourced labels name a known source; the review line says unreviewed', () => {
  const c = chart('p65'), g = gradeAssessment({ chart: c, key: key('p65'), form: copied(c) }), kinds = new Set();
  for (const cr of g.criteria) { assert.ok(cr.basis.length >= 1, cr.id); for (const b of cr.basis) { kinds.add(b.kind); assert.ok(['sourced', 'assumption', 'faculty'].includes(b.kind)); if (b.kind === 'sourced') assert.ok(SOURCES[b.src], `${cr.id}: ${b.src}`); } }
  assert.deepEqual([...kinds].sort(), ['assumption', 'faculty', 'sourced']); assert.match(REVIEW_LINE, /unreviewed by faculty/);
  for (const s of Object.values(SOURCES)) { assert.match(s.url, /^https:\/\//); assert.ok(s.checked.length > 20); }
});

test('two devices\' attempts on the same patient are both kept when their saves merge', () => {
  const base = { v: 3, game: { or: { preop: { p61: { draft: null, attempts: [] } } } } };
  const a = JSON.parse(JSON.stringify(base)), b = JSON.parse(JSON.stringify(base));
  a.game.or.preop.p61.attempts.push({ t: 1000, percent: 40, form: { asa: 'II' } }); b.game.or.preop.p61.attempts.push({ t: 2000, percent: 70, form: { asa: 'IE' } }); b.game.or.preop.p65 = { draft: null, attempts: [{ t: 3000, percent: 55 }] };
  for (const m of [mergeSave('world', base, a, b), mergeSave('world', base, b, a), mergeSave('world', null, a, b)]) {
    assert.deepEqual(m.game.or.preop.p61.attempts.map((x) => x.t), [1000, 2000]); assert.equal(m.game.or.preop.p65.attempts.length, 1); }
});
