// pilot_exam_check.mjs: the validator for the pilot's second item set of the in-game practice exam
// (data/pilot-original/exam/). No dependencies.
//   node tools/pilot_exam_check.mjs [DIR]      DIR defaults to data/pilot-original/exam
// Prints one line per check, then "N of N"; exits 1 when any check fails.
// It applies the rules of the main bank's schemas (data/exam/schema/ on branch pilot/progression, which is not
// merged here, so the rules are restated below) and the rules of this set: 40 items, keys balanced 10/10/10/10,
// four options a-d, no duplicate stems, at most 7 items per objective, every item AI-drafted and unreviewed.
// It makes no judgment of clinical accuracy. That is faculty review.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Ids that exist in data/exam/ on branch pilot/progression (read 2026-11-23). An item here may cite them.
export const PROGRESSION_OBJECTIVES = ['OBJ-MON', 'OBJ-PREOX', 'OBJ-NMB', 'OBJ-CAP', 'OBJ-AIR', 'OBJ-MACH', 'OBJ-POS', 'OBJ-PLEX'];
export const PROGRESSION_SOURCES = ['ASA-MON-2025', 'DAS-2015', 'TANOUBI-2009', 'ASA-NMB-2023', 'FDA-BRIDION-2026', 'PUMA-2022', 'STATPEARLS-CAPNOGRAPHY', 'KODALI-2013', 'STATPEARLS-MALLAMPATI', 'ASA-DA-2022', 'APSF-PAC-2008', 'ASA-NEUROPATHY-2018', 'STATPEARLS-BP-HN', 'STATPEARLS-BP-UL'];
export const RULES = { items: 40, perKey: 10, maxPerObjective: 7, minObjectives: 5, maxNewObjectives: 6 };

const DATE = /^\d{4}-\d{2}-\d{2}$/, STATUS = ['draft-unreviewed', 'faculty-approved', 'changes-requested', 'retired'];
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, min = 1) => typeof v === 'string' && v.length >= min;
const keysOf = (o, required, path) => { const e = []; for (const k of required) if (!(k in o)) e.push(`${path}: ${k} is missing`); for (const k of Object.keys(o)) if (!required.includes(k)) e.push(`${path}: ${k} is not a known field`); return e; };
const logProblems = (x, path) => { const e = [];
  if (!Array.isArray(x.changelog) || !x.changelog.length) return [`${path}: changelog is empty`];
  x.changelog.forEach((c, i) => { if (!isObj(c)) { e.push(`${path}: changelog[${i}] is not an object`); return; } e.push(...keysOf(c, ['version', 'date', 'by', 'note'], `${path} changelog[${i}]`));
    if (!Number.isInteger(c.version) || c.version < 1) e.push(`${path}: changelog[${i}].version is not a positive integer`); if (!str(c.date) || !DATE.test(c.date)) e.push(`${path}: changelog[${i}].date is not a date`); if (!str(c.by)) e.push(`${path}: changelog[${i}].by is empty`); if (!str(c.note, 3)) e.push(`${path}: changelog[${i}].note is too short`); });
  const last = x.changelog[x.changelog.length - 1]; if (isObj(last) && last.version !== x.version) e.push(`${path}: version ${x.version} is not the last changelog version ${last.version}`);
  return e; };
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const ITEM_KEYS = ['id', 'version', 'objectives', 'stem', 'options', 'key', 'rationale', 'references', 'author', 'reviewStatus', 'reviewer', 'reviewedAt', 'changelog'];
function itemShape(it, i) { const p = `item ${isObj(it) && it.id ? it.id : '#' + i}`; if (!isObj(it)) return [`${p}: not an object`]; const e = keysOf(it, ITEM_KEYS, p);
  if (!str(it.id) || !/^[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$/.test(it.id)) e.push(`${p}: id does not match the schema pattern`); else { if (!/^P2-[A-Z0-9]+-\d{3}$/.test(it.id)) e.push(`${p}: id is not of the form P2-<AREA>-NNN`); if (/^DEMO-/.test(it.id)) e.push(`${p}: id collides with the DEMO- items`); }
  if (!Number.isInteger(it.version) || it.version < 1) e.push(`${p}: version is not a positive integer`);
  if (!Array.isArray(it.objectives) || !it.objectives.length || !it.objectives.every((o) => str(o))) e.push(`${p}: objectives is empty or not strings`);
  if (!str(it.stem, 20)) e.push(`${p}: stem is shorter than 20 characters`);
  if (!str(it.rationale, 20)) e.push(`${p}: rationale is shorter than 20 characters`);
  if (!Array.isArray(it.options) || it.options.length !== 4) e.push(`${p}: does not have exactly four options`);
  else { it.options.forEach((o, j) => { if (!isObj(o)) { e.push(`${p}: option ${j} is not an object`); return; } e.push(...keysOf(o, ['id', 'text'], `${p} option ${j}`)); if (o.id !== 'abcd'[j]) e.push(`${p}: option ${j} has id "${o.id}", expected "${'abcd'[j]}"`); if (!str(o.text)) e.push(`${p}: option ${'abcd'[j]} has no text`); else if (/\b(all|none) of the above\b/i.test(o.text)) e.push(`${p}: option ${'abcd'[j]} is an all/none of the above option`); });
    const texts = it.options.filter(isObj).map((o) => norm(o.text)); if (new Set(texts).size !== texts.length) e.push(`${p}: two options have the same text`); }
  if (!str(it.key) || !/^[a-e]$/.test(it.key)) e.push(`${p}: key is not a letter a-e`); else if (Array.isArray(it.options) && !it.options.some((o) => isObj(o) && o.id === it.key)) e.push(`${p}: key "${it.key}" is not one of the options`);
  if (!Array.isArray(it.references) || !it.references.length) e.push(`${p}: has no reference`);
  else it.references.forEach((r, j) => { if (!isObj(r)) { e.push(`${p}: reference ${j} is not an object`); return; } e.push(...keysOf(r, ['source', 'locator', 'supports'], `${p} reference ${j}`)); if (!str(r.source)) e.push(`${p}: reference ${j} has no source`); if (!str(r.locator, 3)) e.push(`${p}: reference ${j} has no locator`); if (!str(r.supports, 3)) e.push(`${p}: reference ${j} does not say what it supports`); });
  if (typeof it.author !== 'string') e.push(`${p}: author is not a string`);
  if (!STATUS.includes(it.reviewStatus)) e.push(`${p}: reviewStatus "${it.reviewStatus}" is not a known status`);
  if (it.reviewer !== null && typeof it.reviewer !== 'string') e.push(`${p}: reviewer is neither null nor a string`);
  if (it.reviewedAt !== null && !(typeof it.reviewedAt === 'string' && DATE.test(it.reviewedAt))) e.push(`${p}: reviewedAt is neither null nor a date`);
  // A negatively worded question must carry its negative in capitals. The question is the last sentence of the stem.
  if (typeof it.stem === 'string') { const q = it.stem.split(/(?<=[.:])\s+/).pop(), neg = q.match(/\b(not|except|never|least|incorrect|false)\b/g); if (neg) e.push(`${p}: the question has a negative word in lower case (${[...new Set(neg)].join(', ')})`); }
  e.push(...logProblems(it, p)); return e; }

const OBJ_KEYS = ['id', 'version', 'area', 'title', 'statement', 'taughtBy', 'reviewStatus', 'reviewer', 'reviewedAt', 'changelog'];
function objectiveShape(o, i) { const p = `objective ${isObj(o) && o.id ? o.id : '#' + i}`; if (!isObj(o)) return [`${p}: not an object`]; const e = keysOf(o, OBJ_KEYS, p);
  if (!str(o.id) || !/^OBJ-[A-Z0-9]+(-[A-Z0-9]+)*$/.test(o.id)) e.push(`${p}: id does not match the schema pattern`);
  if (!Number.isInteger(o.version) || o.version < 1) e.push(`${p}: version is not a positive integer`);
  if (!str(o.area, 2)) e.push(`${p}: area is too short`); if (!str(o.title, 3)) e.push(`${p}: title is too short`); if (!str(o.statement, 20)) e.push(`${p}: statement is shorter than 20 characters`);
  if (!Array.isArray(o.taughtBy) || !o.taughtBy.length) e.push(`${p}: taughtBy is empty`);
  else o.taughtBy.forEach((t, j) => { if (!isObj(t)) { e.push(`${p}: taughtBy[${j}] is not an object`); return; } e.push(...keysOf(t, ['kind', 'path', 'anchor', 'what'], `${p} taughtBy[${j}]`)); if (!['case', 'exhibit', 'rubric', 'workstation', 'data'].includes(t.kind)) e.push(`${p}: taughtBy[${j}].kind "${t.kind}" is not known`); if (!str(t.path)) e.push(`${p}: taughtBy[${j}] has no path`); if (!str(t.anchor, 3)) e.push(`${p}: taughtBy[${j}] has no anchor`); if (!str(t.what, 10)) e.push(`${p}: taughtBy[${j}].what is too short`); });
  if (!STATUS.includes(o.reviewStatus)) e.push(`${p}: reviewStatus "${o.reviewStatus}" is not a known status`);
  if (o.reviewer !== null && typeof o.reviewer !== 'string') e.push(`${p}: reviewer is neither null nor a string`);
  if (o.reviewedAt !== null && !(typeof o.reviewedAt === 'string' && DATE.test(o.reviewedAt))) e.push(`${p}: reviewedAt is neither null nor a date`);
  e.push(...logProblems(o, p)); return e; }

const SRC_KEYS = ['id', 'kind', 'citation', 'url', 'doi', 'access', 'checkedOn', 'checkedHow'];
function sourceShape(s, i) { const p = `source ${isObj(s) && s.id ? s.id : '#' + i}`; if (!isObj(s)) return [`${p}: not an object`]; const e = keysOf(s, SRC_KEYS, p);
  if (!str(s.id) || !/^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$/.test(s.id)) e.push(`${p}: id does not match the schema pattern`);
  if (!['guideline', 'guideline-summary', 'fda-label', 'open-access-article', 'open-reference'].includes(s.kind)) e.push(`${p}: kind "${s.kind}" is not known`);
  if (!str(s.citation, 20)) e.push(`${p}: citation is shorter than 20 characters`); if (!str(s.url) || !/^https:\/\//.test(s.url)) e.push(`${p}: url is not https`);
  if (s.doi !== null && !(typeof s.doi === 'string' && /^10\.\d{4,9}\/\S+$/.test(s.doi))) e.push(`${p}: doi is neither null nor a DOI`);
  if (!str(s.access, 4)) e.push(`${p}: access is too short`); if (!str(s.checkedOn) || !DATE.test(s.checkedOn)) e.push(`${p}: checkedOn is not a date`); if (!str(s.checkedHow, 10)) e.push(`${p}: checkedHow is too short`);
  return e; }

/** Every check, in order. data: { bank, objectives, sources } as parsed from the three files. readRepoFile(path)
 *  returns the text of a repository file or null when it does not exist. Returns [{ name, errors }]. */
export function runChecks(data, readRepoFile = () => null) {
  const bank = isObj(data.bank) ? data.bank : {}, items = Array.isArray(bank.items) ? bank.items : [], objectives = isObj(data.objectives) && Array.isArray(data.objectives.objectives) ? data.objectives.objectives : [], sources = isObj(data.sources) && Array.isArray(data.sources.sources) ? data.sources.sources : [];
  const live = items.filter(isObj), objIds = new Set([...PROGRESSION_OBJECTIVES, ...objectives.filter(isObj).map((o) => o.id)]), srcIds = new Set([...PROGRESSION_SOURCES, ...sources.filter(isObj).map((s) => s.id)]);
  const dup = (arr) => arr.filter((x, i) => arr.indexOf(x) !== i);
  const checks = [];
  const add = (name, errors) => checks.push({ name, errors });
  add('bank file: bank name, about text, items list', [...(bank.bank === 'pilot-set-2' ? [] : ['bank is not "pilot-set-2"']), ...(str(bank.about) && /AI-drafted/.test(bank.about) && /draft-unreviewed/.test(bank.about) ? [] : ['about does not say AI-drafted and draft-unreviewed']), ...(Array.isArray(bank.items) ? [] : ['items is not a list'])]);
  add(`item count is ${RULES.items}`, items.length === RULES.items ? [] : [`${items.length} items, expected ${RULES.items}`]);
  add('item shape (required keys, id pattern, four options a-d, key in options, version equals last changelog version)', items.flatMap(itemShape));
  add('item ids are unique', [...new Set(dup(live.map((i) => i.id)))].map((id) => `item id ${id} is used twice`));
  add('no two items share a stem', [...new Set(dup(live.map((i) => norm(i.stem))))].map((s) => `stem used twice: "${s.slice(0, 60)}"`));
  add('truth boundary: every item is AI-drafted, draft-unreviewed, reviewer and reviewedAt null', live.flatMap((i) => [...(i.author === 'AI-drafted' ? [] : [`item ${i.id}: author is not "AI-drafted"`]), ...(i.reviewStatus === 'draft-unreviewed' ? [] : [`item ${i.id}: reviewStatus is not draft-unreviewed`]), ...(i.reviewer === null && i.reviewedAt === null ? [] : [`item ${i.id}: reviewer or reviewedAt is set`])]));
  const perKey = Object.fromEntries(['a', 'b', 'c', 'd'].map((k) => [k, live.filter((i) => i.key === k).length]));
  add(`key balance ${RULES.perKey}/${RULES.perKey}/${RULES.perKey}/${RULES.perKey}`, Object.entries(perKey).filter(([, n]) => n !== RULES.perKey).map(([k, n]) => `key ${k} is the answer ${n} times, expected ${RULES.perKey}`));
  const keySeq = live.map((i) => i.key).join(''), run = keySeq.match(/(.)\1{3,}/), cyc = live.length >= 8 && [1, 2, 3, 4].some((p) => [...keySeq].every((c, i) => i < p || c === keySeq[i - p]));
  add('key positions are not in a pattern', [...(run ? [`the same key ${run[0].length} times in a row`] : []), ...(cyc ? ['the keys repeat in a fixed cycle'] : [])]);
  add('source shape', sources.flatMap(sourceShape));
  add('source ids are unique', [...new Set(dup(sources.filter(isObj).map((s) => s.id)))].map((id) => `source id ${id} is used twice`));
  add('every reference cites a known source', live.flatMap((i) => (Array.isArray(i.references) ? i.references : []).filter((r) => isObj(r) && !srcIds.has(r.source)).map((r) => `item ${i.id}: source ${r.source} is in neither sources-2.json nor the main bank`)));
  add('every source here is cited by an item', sources.filter(isObj).filter((s) => !live.some((i) => (Array.isArray(i.references) ? i.references : []).some((r) => isObj(r) && r.source === s.id))).map((s) => `source ${s.id} is cited by no item`));
  add('objective shape', objectives.flatMap(objectiveShape));
  add(`objective ids are unique, new, and at most ${RULES.maxNewObjectives}`, [...[...new Set(dup(objectives.filter(isObj).map((o) => o.id)))].map((id) => `objective id ${id} is used twice`), ...objectives.filter(isObj).filter((o) => PROGRESSION_OBJECTIVES.includes(o.id)).map((o) => `objective ${o.id} already exists in the main bank`), ...(objectives.length > RULES.maxNewObjectives ? [`${objectives.length} new objectives, at most ${RULES.maxNewObjectives}`] : [])]);
  add('every item objective is known', live.flatMap((i) => (Array.isArray(i.objectives) ? i.objectives : []).filter((o) => !objIds.has(o)).map((o) => `item ${i.id}: objective ${o} is in neither objectives-2.json nor the main bank`)));
  add('every new objective is assessed by an item', objectives.filter(isObj).filter((o) => !live.some((i) => Array.isArray(i.objectives) && i.objectives.includes(o.id))).map((o) => `objective ${o.id}: no item assesses it`));
  const perObj = {}; for (const i of live) for (const o of Array.isArray(i.objectives) ? i.objectives : []) perObj[o] = (perObj[o] || 0) + 1;
  add(`spread: at most ${RULES.maxPerObjective} items per objective, at least ${RULES.minObjectives} objectives`, [...Object.entries(perObj).filter(([, n]) => n > RULES.maxPerObjective).map(([o, n]) => `objective ${o} has ${n} items, at most ${RULES.maxPerObjective}`), ...(Object.keys(perObj).length < RULES.minObjectives ? [`only ${Object.keys(perObj).length} objectives covered`] : [])]);
  add('every taughtBy path exists and contains its anchor', objectives.filter(isObj).flatMap((o) => (Array.isArray(o.taughtBy) ? o.taughtBy : []).filter(isObj).flatMap((t) => { const text = readRepoFile(t.path); return text === null ? [`objective ${o.id}: taughtBy path ${t.path} does not exist`] : text.includes(t.anchor) ? [] : [`objective ${o.id}: ${t.path} does not contain "${t.anchor}"`]; })));
  const all = JSON.stringify(data);
  add('wording: the exam is the in-game practice exam; no certification body is named; excluded question files are not named', [...(/NBCRNA|\bNCE\b|National Certification Exam/i.test(all) ? ['names a certification body or its examination'] : []), ...(/data\/questions\/|recall-questions|data\/recall-/.test(all) ? ['refers to the excluded question files'] : []), ...(/in-game practice exam/.test(String(bank.about)) ? [] : ['about does not call it the in-game practice exam'])]);
  return checks;
}

/** Reads the three files under dir and runs every check. Returns { checks, passed, failed, errors, perObjective }. */
export function check(dir = join(ROOT, 'data/pilot-original/exam'), root = ROOT) {
  const read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  let data; try { data = { bank: read('items/pilot-set-2.json'), objectives: read('objectives-2.json'), sources: read('sources-2.json') }; } catch (err) { const checks = [{ name: 'the three files can be read', errors: [err.message] }]; return { checks, passed: 0, failed: 1, errors: [err.message], perObjective: {} }; }
  const checks = runChecks(data, (p) => { const f = join(root, p); return existsSync(f) ? readFileSync(f, 'utf8') : null; });
  const perObjective = {}; for (const i of data.bank.items || []) for (const o of (i && i.objectives) || []) perObjective[o] = (perObjective[o] || 0) + 1;
  return { checks, passed: checks.filter((c) => !c.errors.length).length, failed: checks.filter((c) => c.errors.length).length, errors: checks.flatMap((c) => c.errors), perObjective };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = check(process.argv[2] ? resolve(process.argv[2]) : undefined);
  for (const c of r.checks) { console.log(`${c.errors.length ? 'FAIL' : 'ok  '} ${c.name}`); for (const e of c.errors) console.log('     ' + e); }
  console.log('items per objective: ' + Object.entries(r.perObjective).map(([o, n]) => `${o} ${n}`).join(', '));
  console.log(`${r.passed} of ${r.checks.length}`);
  process.exit(r.failed ? 1 : 0);
}
