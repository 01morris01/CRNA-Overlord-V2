// exam_check.mjs: the validator for the in-game practice exam's bank (data/exam/).
//   node tools/exam_check.mjs [DIR]          DIR defaults to data/exam
// Exit code 0 when the bank is sound, 1 when anything is wrong (each problem on its own line).
// It checks, in this order:
//   1. shape: every objective, source, item and form against its JSON schema in <DIR>/schema/ (read from the files)
//   2. rules: world/js/exam.js checkBank() - ids, keys, versions against changelogs, review fields, and the form rules:
//      a "reviewed" form may contain only faculty-approved items; a "demo" form must carry the demonstration label;
//      no form may contain a retired item
//   3. trace: every objective's taughtBy path exists in the repository and still contains its anchor text
//   4. rights: no file under <DIR> names the excluded question files
// It makes no judgment of clinical accuracy. That is faculty review, recorded per item in reviewStatus.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBank, checkBank } from '../world/js/exam.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The subset of JSON Schema the bank's schemas use: type, required, properties, additionalProperties: false, enum,
 *  pattern, minLength, minimum, minItems, maxItems, items. */
export function validate(v, schema, path = '') {
  const e = [], types = Array.isArray(schema.type) ? schema.type : schema.type ? [schema.type] : null;
  const is = (t) => (t === 'null' ? v === null : t === 'array' ? Array.isArray(v) : t === 'integer' ? Number.isInteger(v) : t === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v) : typeof v === t);
  if (types && !types.some(is)) return [`${path || 'value'}: expected ${types.join(' or ')}`];
  if (schema.enum && !schema.enum.includes(v)) e.push(`${path}: "${v}" is not one of ${schema.enum.join(', ')}`);
  if (typeof v === 'string') { if (schema.pattern && !new RegExp(schema.pattern).test(v)) e.push(`${path}: "${v}" does not match ${schema.pattern}`); if (schema.minLength && v.length < schema.minLength) e.push(`${path}: shorter than ${schema.minLength} characters`); }
  if (typeof v === 'number' && schema.minimum !== undefined && v < schema.minimum) e.push(`${path}: below ${schema.minimum}`);
  if (Array.isArray(v)) { if (schema.minItems && v.length < schema.minItems) e.push(`${path}: fewer than ${schema.minItems} entries`); if (schema.maxItems && v.length > schema.maxItems) e.push(`${path}: more than ${schema.maxItems} entries`); if (schema.items) v.forEach((x, i) => e.push(...validate(x, schema.items, `${path}[${i}]`))); }
  if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of schema.required || []) if (!(k in v)) e.push(`${path ? path + '.' : ''}${k}: missing`);
    for (const [k, x] of Object.entries(v)) { const sub = (schema.properties || {})[k]; if (sub) e.push(...validate(x, sub, `${path ? path + '.' : ''}${k}`)); else if (schema.additionalProperties === false) e.push(`${path ? path + '.' : ''}${k}: not a known field`); } }
  return e;
}

export async function checkDir(dir, root = ROOT) {
  const errors = [], read = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8')), schema = (n) => read(`schema/${n}.schema.json`);
  let bank; try { bank = await loadBank(async (f) => read(f)); } catch (err) { return { errors: ['could not read the bank: ' + err.message], bank: null }; }
  for (const [kind, name] of [['objectives', 'objective'], ['sources', 'source'], ['items', 'item'], ['forms', 'form']]) { const s = schema(name); for (const x of bank.raw[kind]) for (const p of validate(x, s)) errors.push(`${name} ${x && x.id}: ${p}`); }
  if (!errors.length) errors.push(...checkBank(bank));
  for (const o of bank.raw.objectives) for (const t of o.taughtBy || []) { const f = join(root, t.path);
    if (!existsSync(f)) errors.push(`objective ${o.id}: taughtBy path ${t.path} does not exist`); else if (!readFileSync(f, 'utf8').includes(t.anchor)) errors.push(`objective ${o.id}: ${t.path} no longer contains "${t.anchor}"`); }
  for (const o of bank.raw.objectives) if (!bank.raw.items.some((it) => it.objectives.includes(o.id) && it.reviewStatus !== 'retired')) errors.push(`objective ${o.id}: no live item assesses it`);
  const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
  for (const f of walk(dir)) if (/data\/questions\/|recall-questions/.test(readFileSync(f, 'utf8').replace(/none is taken or adapted from the question files under data\/questions\/ or the recall files/, ''))) errors.push(`${f}: refers to the excluded question files`);
  return { errors, bank };
}

if (import.meta.url === 'file://' + process.argv[1] || process.argv[1].endsWith('exam_check.mjs')) {
  const dir = resolve(process.argv[2] || join(ROOT, 'data/exam')), { errors, bank } = await checkDir(dir);
  if (bank) { const by = (s) => bank.raw.items.filter((i) => i.reviewStatus === s).length;
    console.log(`${bank.raw.items.length} items (${by('faculty-approved')} faculty-approved, ${by('draft-unreviewed')} draft-unreviewed, ${by('changes-requested')} changes-requested, ${by('retired')} retired), ${bank.raw.objectives.length} objectives, ${bank.raw.sources.length} sources`);
    for (const f of bank.forms) console.log(`form ${f.id} v${f.version}: ${f.status}, ${f.items.length} questions${f.draw ? `, ${f.draw.count} per sitting` : ''}`); }
  for (const e of errors) console.log('FAIL ' + e);
  console.log(errors.length ? `${errors.length} problem${errors.length === 1 ? '' : 's'}` : 'The bank is sound.'); process.exit(errors.length ? 1 : 0);
}
