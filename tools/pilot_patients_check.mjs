#!/usr/bin/env node
// pilot_patients_check.mjs: validate the original pilot charts and answer keys.
//   node tools/pilot_patients_check.mjs            (reads data/pilot-original under the repo root)
// Checks every data/pilot-original/patients/pNN.json and answer-keys/pNN.json against docs/pilot/content/CHART-SHAPE.md
// and the consistency rules of the pilot content brief. Prints "N of N" and exits non-zero on any failure.
// No dependencies. The functions are exported for tools/pilot_patients.test.mjs.
//
// What this does NOT do: it does not judge whether the medicine is right. That is for faculty review.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assessPopulation } from '../crisis-sim/sim/supportedPopulation.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.dirname(HERE);
export const OR_DAY = '10/27/2026';
export const IDS = Array.from({ length: 16 }, (_, i) => `p${61 + i}`);
export const DOMAINS = ['technique', 'airway', 'induction', 'monitoring', 'medications', 'fluids and blood', 'positioning', 'emergence', 'postoperative', 'pain and nausea'];
const STATEMENT = 'Written new for the pilot content set. Not copied or adapted from any existing chart, question bank, rubric or textbook. Fictional patient; any resemblance to a real person is coincidental.';
const REVIEW_NOTE = 'Draft for faculty review. AI-drafted for this project; not validated teaching content.';

// Same pattern as parseChartDateTime in ui/carePlanSheet.js, anchored at the start of the text.
const DT_ANY = /(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{2})(\d{2}))?/;
const DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const DATETIME = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2})(\d{2})$/;

function realDate(mm, dd, yyyy, hh = '00', mi = '00') {
  const [m, d, y, h, n] = [mm, dd, yyyy, hh, mi].map(Number);
  if (m < 1 || m > 12 || d < 1 || h > 23 || n > 59) return null;
  const date = new Date(Date.UTC(y, m - 1, d, h, n));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
}
export function parseDate(text) { const m = DATE.exec(String(text)); return m ? realDate(m[1], m[2], m[3]) : null; }
export function parseDateTime(text) { const m = DATETIME.exec(String(text)); return m ? realDate(m[1], m[2], m[3], m[4], m[5]) : null; }
/** A field that must START with a date-time (preop.arrived, npo_solids, npo_clears). */
export function parseLeadingDateTime(text) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2})(\d{2})(?!\d)/.exec(String(text));
  return m ? realDate(m[1], m[2], m[3], m[4], m[5]) : null;
}

const isStr = (v) => typeof v === 'string';
const nonEmpty = (v) => isStr(v) && v.trim().length > 0;
const words = (text) => String(text).trim().split(/\s+/).filter(Boolean).length;

function tuples(fail, rows, name, length, { min = 0, max = Infinity } = {}) {
  if (!Array.isArray(rows)) { fail(`${name} is not an array`); return []; }
  if (rows.length < min || rows.length > max) fail(`${name} has ${rows.length} rows; expected ${min} to ${max === Infinity ? 'any' : max}`);
  rows.forEach((row, i) => { if (!Array.isArray(row) || row.length !== length) fail(`${name}[${i}] is not a tuple of ${length}`); });
  return rows.filter((row) => Array.isArray(row) && row.length === length);
}

function checkProvenance(fail, prov, sourceIds, where) {
  if (!prov || typeof prov !== 'object') { fail(`${where}: provenance block is missing`); return; }
  if (prov.author !== 'AI-drafted for this project') fail(`${where}: provenance.author must be "AI-drafted for this project"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(prov.date))) fail(`${where}: provenance.date is not YYYY-MM-DD`);
  if (prov.statement !== STATEMENT) fail(`${where}: provenance.statement is not the agreed statement`);
  if (prov.reviewStatus !== 'draft-unreviewed') fail(`${where}: provenance.reviewStatus must be draft-unreviewed`);
  if (!Array.isArray(prov.sources)) { fail(`${where}: provenance.sources is not an array`); return; }
  for (const s of prov.sources) {
    if (!s || !nonEmpty(s.id) || !nonEmpty(s.citation) || !nonEmpty(s.url) || !nonEmpty(s.used_for)) fail(`${where}: a provenance source lacks id, citation, url or used_for`);
    else if (!sourceIds.has(s.id)) fail(`${where}: provenance source "${s.id}" is not in patient-sources.json`);
  }
}

/** Every failure for one chart, as strings. Empty array means the chart passes. */
export function checkChart(p, sourceIds = new Set()) {
  const out = [];
  const id = p && p.id;
  const fail = (msg) => out.push(`${id || '?'} chart: ${msg}`);
  if (!p || typeof p !== 'object') return ['chart: not an object'];

  // identity
  if (!/^p\d{2}$/.test(String(p.id))) fail('id does not match /^p\\d{2}$/');
  if (!/^OR \d+$/.test(String(p.room))) fail('room is not "OR <n>"');
  if (!/^([01]\d|2[0-3])[0-5]\d$/.test(String(p.time))) fail('time is not HHMM');
  for (const k of ['name', 'label', 'mrn', 'dob', 'age', 'sex', 'language', 'code_status', 'pcp', 'insurance', 'emergency_contact', 'directives']) if (!nonEmpty(p[k])) fail(`${k} is missing`);
  for (const k of ['preferred_name', 'isolation']) if (!isStr(p[k])) fail(`${k} must be a string`);
  if (typeof p.interpreter !== 'boolean') fail('interpreter must be boolean');
  if (!/^PX-\d{6}$/.test(String(p.mrn))) fail('mrn is not PX-000000 style');
  if (!/^[A-Z][A-Za-z'-]+ [A-Z]\.$/.test(String(p.label))) fail('label is not "First L."');
  if (!['F', 'M'].includes(p.sex)) fail('sex must be F or M');
  const dob = parseDate(p.dob);
  if (!dob) fail('dob is not MM/DD/YYYY');
  const ageMatch = /^(\d+) y$/.exec(String(p.age));
  const age = ageMatch ? Number(ageMatch[1]) : null;
  if (age === null) fail('age is not "<n> y"');
  if (dob && age !== null) {
    const day = new Date(Date.UTC(2026, 9, 27));
    let years = day.getUTCFullYear() - dob.getUTCFullYear();
    if (day.getUTCMonth() < dob.getUTCMonth() || (day.getUTCMonth() === dob.getUTCMonth() && day.getUTCDate() < dob.getUTCDate())) years -= 1;
    if (years !== age) fail(`age ${age} does not match dob ${p.dob} on ${OR_DAY} (${years})`);
  }

  // body size and population
  if (!Number.isInteger(p.ht_cm)) fail('ht_cm is not an integer');
  if (typeof p.wt_kg !== 'number') fail('wt_kg is not a number');
  if (!/^\d+\.\d$/.test(String(p.bmi)) || !isStr(p.bmi)) fail('bmi is not a string with one decimal');
  if (Number.isInteger(p.ht_cm) && typeof p.wt_kg === 'number') {
    const bmi = p.wt_kg / ((p.ht_cm / 100) ** 2);
    if (!(Math.abs(bmi - Number(p.bmi)) <= 0.1)) fail(`bmi ${p.bmi} does not equal wt/ht^2 (${bmi.toFixed(2)})`);
    if (p.ht_cm < 140 || p.ht_cm > 210) fail('ht_cm outside 140 to 210');
  }
  const pop = assessPopulation({ weightKg: p.wt_kg, ageYears: age });
  if (!pop.assignable) fail(`outside the supported population: ${pop.note || pop.code}`);
  if (age !== null && (age < 19 || age > 84)) fail(`age ${age} outside the pilot range 19 to 84`);
  if (typeof p.wt_kg === 'number' && (p.wt_kg < 45 || p.wt_kg > 160)) fail(`weight ${p.wt_kg} kg outside the pilot range 45 to 160`);

  // allergies
  for (const row of tuples(fail, p.allergies, 'allergies', 3)) if (!row.every(nonEmpty)) fail('an allergy lacks allergen, reaction or severity');

  // case
  const c = p.case || {};
  for (const k of ['procedure', 'short', 'laterality', 'service', 'surgeon', 'assistant', 'indication', 'anesthesia_requested', 'position', 'dispo', 'blood', 'equipment', 'implants', 'surgeon_notes', 'scheduled_on']) if (!nonEmpty(c[k])) fail(`case.${k} is missing`);
  if (!Number.isInteger(c.duration_min) || c.duration_min <= 0) fail('case.duration_min is not a positive integer');
  if (typeof c.add_on !== 'boolean') fail('case.add_on must be boolean');
  if (!/^General/.test(String(c.anesthesia_requested))) fail('case.anesthesia_requested must start with "General"');
  if (!/endotracheal/i.test(String(c.anesthesia_requested))) fail('case.anesthesia_requested does not name an endotracheal tube');
  if (!parseDate(c.scheduled_on)) fail('case.scheduled_on is not MM/DD/YYYY');

  // history and lists
  tuples(fail, p.problems, 'problems', 3, { min: 1 });
  const h = p.history || {};
  if (!Array.isArray(h.pmh) || !h.pmh.every(nonEmpty)) fail('history.pmh must be an array of strings');
  tuples(fail, h.psh, 'history.psh', 3);
  if (!Array.isArray(h.family) || !h.family.every(nonEmpty)) fail('history.family must be an array of strings');
  for (const k of ['tobacco', 'alcohol', 'drugs', 'occupation', 'living', 'other']) if (!nonEmpty(h.social && h.social[k])) fail(`history.social.${k} is missing`);
  tuples(fail, h.immunizations, 'history.immunizations', 2);
  if (!(h.ob === null || nonEmpty(h.ob))) fail('history.ob must be a string or null');
  if (p.sex === 'M' && h.ob !== null) fail('history.ob must be null for a male patient');
  for (const row of tuples(fail, p.home_meds, 'home_meds', 5)) {
    if (!nonEmpty(row[0]) || !nonEmpty(row[1]) || !nonEmpty(row[2])) fail(`home med "${row[0]}" lacks name, sig or indication`);
    if (!parseDateTime(row[3])) fail(`home med "${row[0]}" last dose "${row[3]}" is not MM/DD/YYYY HHMM`);
  }
  for (const row of tuples(fail, p.mar, 'mar', 4, { min: 1 })) if (!parseDateTime(row[1])) fail(`mar "${row[0]}" date-time "${row[1]}" is not MM/DD/YYYY HHMM`);
  tuples(fail, p.discontinued, 'discontinued', 3);

  // labs
  const labs = p.labs || {};
  const rows = Array.isArray(labs.rows) ? labs.rows : [];
  const cols = Array.isArray(labs.cols) ? labs.cols : [];
  if (!Array.isArray(labs.rows) || !Array.isArray(labs.cols) || !Array.isArray(labs.other)) fail('labs must have rows, cols and other arrays');
  if (cols.length < 1 || cols.length > 3) fail(`labs.cols has ${cols.length} columns; expected 1 to 3`);
  const rowByKey = new Map();
  for (const r of rows) {
    if (!r || !nonEmpty(r.group) || !nonEmpty(r.key) || !nonEmpty(r.name) || !isStr(r.unit) || !nonEmpty(r.ref)) fail(`lab row ${JSON.stringify(r && r.key)} lacks group, key, name, unit or ref`);
    else rowByKey.set(r.key, r);
  }
  let prev = null;
  for (const col of cols) {
    const dt = parseDateTime(col && col.dt);
    if (!dt) { fail(`lab column date-time "${col && col.dt}" is not MM/DD/YYYY HHMM`); continue; }
    if (prev && dt >= prev) fail('lab columns are not newest first');
    prev = dt;
    if (!isStr(col.comment)) fail('lab column comment must be a string');
    const vals = col.vals || {};
    for (const [k, v] of Object.entries(vals)) {
      if (!Array.isArray(v) || v.length !== 2 || !isStr(v[0]) || !['H', 'L', ''].includes(v[1])) { fail(`lab ${k} on ${col.dt} is not [value string, flag]`); continue; }
      const row = rowByKey.get(k);
      if (!row) { fail(`lab key ${k} on ${col.dt} has no row`); continue; }
      const range = /^(-?\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(row.ref);
      const value = Number(v[0]);
      if (range && Number.isFinite(value)) {
        const want = value < Number(range[1]) ? 'L' : value > Number(range[2]) ? 'H' : '';
        if (want !== v[1]) fail(`lab ${k} ${v[0]} on ${col.dt} is flagged "${v[1]}" but ref ${row.ref} says "${want}"`);
      }
    }
    if (vals.Hgb && vals.Hct) {
      const ratio = Number(vals.Hct[0]) / Number(vals.Hgb[0]);
      if (!(Math.abs(ratio - 3) <= 0.45)) fail(`Hct ${vals.Hct[0]} is not about 3 x Hgb ${vals.Hgb[0]} on ${col.dt} (ratio ${ratio.toFixed(2)})`);
    }
  }
  tuples(fail, labs.other, 'labs.other', 4);

  // studies, encounters, notes
  for (const name of ['imaging', 'cardiology']) for (const row of tuples(fail, p[name], name, 3)) if (!DT_ANY.test(String(row[0]))) fail(`${name} date "${row[0]}" has no date`);
  for (const row of tuples(fail, p.encounters, 'encounters', 4, { min: 1 })) if (!parseDate(row[0])) fail(`encounter date "${row[0]}" is not MM/DD/YYYY`);
  let lastNote = null;
  for (const row of tuples(fail, p.notes, 'notes', 5, { min: 2, max: 4 })) {
    const dt = parseDateTime(row[0]);
    if (!dt) fail(`note date-time "${row[0]}" is not MM/DD/YYYY HHMM`);
    if (dt && lastNote && dt < lastNote) fail('notes are not oldest first');
    lastNote = dt || lastNote;
    const n = words(row[4]);
    if (n < 40 || n > 150) fail(`note "${row[1]}" has ${n} words; expected 40 to 150`);
    if (!nonEmpty(row[1]) || !nonEmpty(row[2]) || !nonEmpty(row[3])) fail('a note lacks title, author or role');
  }

  // vitals
  const vit = tuples(fail, p.vitals, 'vitals', 8, { min: 2, max: 4 });
  let prevV = null;
  for (const row of vit) {
    const dt = parseDateTime(row[0]);
    if (!dt) fail(`vitals date-time "${row[0]}" is not MM/DD/YYYY HHMM`);
    if (dt && prevV && dt <= prevV) fail('vitals are not oldest first');
    prevV = dt || prevV;
    if (!/^\d{2,3}\/\d{2,3}$/.test(String(row[1]))) fail(`vitals blood pressure "${row[1]}" is not SBP/DBP`);
    if (![row[2], row[3], row[4], row[5]].every((v) => typeof v === 'number')) fail(`vitals row ${row[0]} has a non-numeric HR, RR, SpO2 or temperature`);
    if (!(row[6] === null || (Number.isInteger(row[6]) && row[6] >= 0 && row[6] <= 10))) fail(`vitals pain "${row[6]}" is not 0 to 10 or null`);
  }
  const last = vit[vit.length - 1];
  if (last) {
    if (!String(last[0]).startsWith(`${OR_DAY} `)) fail(`last vitals row is dated ${last[0]}, not ${OR_DAY}`);
    const [sbp, dbp] = String(last[1]).split('/').map(Number);
    const inside = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
    if (!inside(last[2], 50, 110)) fail(`pre-op HR ${last[2]} outside 50 to 110`);
    if (!inside(sbp, 95, 175)) fail(`pre-op SBP ${sbp} outside 95 to 175`);
    if (!(dbp < sbp)) fail('pre-op DBP is not below SBP');
    if (!inside(last[3], 10, 22)) fail(`pre-op RR ${last[3]} outside 10 to 22`);
    if (!inside(last[4], 90, 100)) fail(`pre-op SpO2 ${last[4]} outside 90 to 100`);
    if (!inside(last[5], 36.0, 37.6)) fail(`pre-op temperature ${last[5]} outside 36.0 to 37.6 C`);
  }

  // orders, blood bank, consents, anesthesia history
  for (const row of tuples(fail, p.orders, 'orders', 4, { min: 1 })) if (!parseDateTime(row[1])) fail(`order "${row[0]}" date-time "${row[1]}" is not MM/DD/YYYY HHMM`);
  const bb = p.blood_bank || {};
  for (const k of ['abo_rh', 'antibody_screen', 'units', 'notes']) if (!nonEmpty(bb[k])) fail(`blood_bank.${k} is missing`);
  if (!(bb.specimen_expires === '' || parseDate(bb.specimen_expires))) fail('blood_bank.specimen_expires is not MM/DD/YYYY or empty');
  const consents = tuples(fail, p.consents, 'consents', 3, { min: 2 });
  if (!consents.some((row) => /anesthesia/i.test(row[0]))) fail('no anesthesia consent row');
  tuples(fail, p.anesthesia_history, 'anesthesia_history', 4);

  // pre-op
  const pre = p.preop || {};
  const arrived = parseLeadingDateTime(pre.arrived);
  const solids = parseLeadingDateTime(pre.npo_solids);
  const clears = parseLeadingDateTime(pre.npo_clears);
  if (!arrived) fail('preop.arrived does not start with MM/DD/YYYY HHMM');
  if (!solids) fail('preop.npo_solids does not start with MM/DD/YYYY HHMM');
  if (!clears) fail('preop.npo_clears does not start with MM/DD/YYYY HHMM');
  const start = /^(\d{2})(\d{2})$/.exec(String(p.time));
  if (start && solids && clears) {
    const surgery = new Date(Date.UTC(2026, 9, 27, Number(start[1]), Number(start[2])));
    if (!(solids < surgery) || !(clears < surgery)) fail('last food or drink is not before the scheduled start');
    if (solids > clears) fail('last solids are later than last clears');
  }
  tuples(fail, pre.checklist, 'preop.checklist', 2, { min: 4 });
  for (const k of ['nursing_note', 'iv', 'glucose']) if (!nonEmpty(pre[k])) fail(`preop.${k} is missing`);
  const ax = pre.airway_exam || {};
  for (const k of ['mallampati', 'tmd', 'mouth_opening', 'neck', 'dentition', 'other', 'anticipated', 'examined']) if (!nonEmpty(ax[k])) fail(`preop.airway_exam.${k} is missing`);
  if (!['I', 'II', 'III', 'IV'].includes(ax.mallampati)) fail('airway_exam.mallampati is not I to IV');
  if (!['No', 'Possible', 'Yes'].includes(ax.anticipated)) fail('airway_exam.anticipated is not No, Possible or Yes');
  if (!parseDateTime(ax.examined)) fail('airway_exam.examined is not MM/DD/YYYY HHMM');

  // spelling and stated race
  const text = JSON.stringify(p);
  const uk = /\b(anaesthe\w*|haemo\w*|colour\w*|oesophag\w*|litre\w*|paediatric\w*|oedema|theatre)\b/i.exec(text);
  if (uk) fail(`non-US spelling "${uk[1]}"`);

  checkProvenance(fail, p.provenance, sourceIds, 'chart');
  return out;
}

/** Every failure for one answer key. `chart` is optional and is used only for the id. */
export function checkKey(k, sourceIds = new Set(), chart = null) {
  const out = [];
  const id = k && k.id;
  const fail = (msg) => out.push(`${id || '?'} key: ${msg}`);
  if (!k || typeof k !== 'object') return ['key: not an object'];
  if (!/^p\d{2}$/.test(String(k.id))) fail('id does not match /^p\\d{2}$/');
  if (chart && chart.id !== k.id) fail(`id ${k.id} does not match chart ${chart.id}`);
  if (k.status !== 'draft') fail('status must be "draft"');
  if (k.reviewNote !== REVIEW_NOTE) fail('reviewNote is not the agreed sentence');
  if (!nonEmpty(k.summary)) fail('summary is missing');
  if (!/^(I|II|III|IV|V)E?$/.test(String(k.asa && k.asa.suggested))) fail('asa.suggested is not a roman numeral with optional E');
  if (!nonEmpty(k.asa && k.asa.rationale)) fail('asa.rationale is missing');
  const rec = String((k.decision && k.decision.recommendation) || '');
  if (!/^(proceed$|proceed with \S|delay \S)/.test(rec)) fail(`decision.recommendation "${rec.slice(0, 40)}" does not start "proceed", "proceed with ..." or "delay ..."`);
  if (!nonEmpty(k.decision && k.decision.rationale)) fail('decision.rationale is missing');
  const lower = (list, where) => {
    if (!Array.isArray(list) || list.length < 3 || list.length > 8) { fail(`${where}: keywords must be 3 to 8 strings`); return; }
    for (const w of list) if (!nonEmpty(w) || w !== w.toLowerCase() || w !== w.trim()) fail(`${where}: keyword ${JSON.stringify(w)} is not a lowercase trimmed string`);
  };
  const flags = Array.isArray(k.redFlags) ? k.redFlags : [];
  if (flags.length < 3 || flags.length > 7) fail(`redFlags has ${flags.length}; expected 3 to 7`);
  const seen = new Set();
  for (const f of flags) {
    if (!f || !nonEmpty(f.id) || seen.has(f.id)) fail(`a red flag has a missing or repeated id (${f && f.id})`);
    seen.add(f && f.id);
    if (!['critical', 'major', 'minor'].includes(f && f.severity)) fail(`red flag ${f && f.id}: severity is not critical, major or minor`);
    for (const key of ['finding', 'evidence', 'implication', 'action']) if (!nonEmpty(f && f[key])) fail(`red flag ${f && f.id}: ${key} is missing`);
    lower(f && f.keywords, `red flag ${f && f.id}`);
  }
  const items = Array.isArray(k.planItems) ? k.planItems : [];
  if (items.length < 5 || items.length > 9) fail(`planItems has ${items.length}; expected 5 to 9`);
  for (const item of items) {
    if (!DOMAINS.includes(item && item.domain)) fail(`plan item domain "${item && item.domain}" is not in the list`);
    if (!nonEmpty(item && item.item)) fail('a plan item has no text');
    lower(item && item.keywords, `plan item "${item && item.domain}"`);
  }
  if (!Array.isArray(k.boothComplications) || k.boothComplications.length !== 0) fail('boothComplications must be []');
  checkProvenance(fail, k.provenance, sourceIds, 'key');
  return out;
}

export function checkRegistry(registry) {
  const out = [];
  const list = registry && Array.isArray(registry.sources) ? registry.sources : null;
  if (!list) return ['patient-sources.json: no sources array'];
  const ids = new Set();
  for (const s of list) {
    const where = `patient-sources.json ${s && s.id}`;
    if (!s || !nonEmpty(s.id) || ids.has(s.id)) out.push(`${where}: missing or repeated id`);
    ids.add(s && s.id);
    for (const k of ['kind', 'citation', 'url', 'access', 'checkedOn', 'checkedHow']) if (!nonEmpty(s && s[k])) out.push(`${where}: ${k} is missing`);
    if (!isStr(s && s.doi)) out.push(`${where}: doi must be a string (empty when none)`);
    if (!/^https:\/\//.test(String(s && s.url))) out.push(`${where}: url is not https`);
    if (!Array.isArray(s && s.factsUsed) || s.factsUsed.length === 0 || !s.factsUsed.every(nonEmpty)) out.push(`${where}: factsUsed is empty`);
  }
  return out;
}

/** Rules that hold across the set. */
export function checkSet(charts, keys, registry) {
  const out = [];
  const names = new Map();
  const bodies = new Map();
  const mrns = new Map();
  for (const p of charts) {
    const n = String(p.name).toLowerCase();
    if (names.has(n)) out.push(`set: ${p.id} and ${names.get(n)} share the name ${p.name}`);
    names.set(n, p.id);
    const b = `${p.age}|${p.sex}|${p.ht_cm}|${p.wt_kg}`;
    if (bodies.has(b)) out.push(`set: ${p.id} and ${bodies.get(b)} share age, sex, height and weight`);
    bodies.set(b, p.id);
    if (mrns.has(p.mrn)) out.push(`set: ${p.id} and ${mrns.get(p.mrn)} share an MRN`);
    mrns.set(p.mrn, p.id);
  }
  const slots = new Map();
  for (const p of charts) {
    const s = `${p.room} ${p.time}`;
    if (slots.has(s)) out.push(`set: ${p.id} and ${slots.get(s)} are both booked in ${s}`);
    slots.set(s, p.id);
  }
  const count = (fn) => charts.filter(fn).length;
  const need = (n, min, what) => { if (n < min) out.push(`set: only ${n} ${what}; at least ${min} wanted`); };
  need(count((p) => Number(p.bmi) >= 40), 2, 'patients with BMI 40 or more');
  need(count((p) => Number(p.bmi) < 21), 2, 'patients with BMI under 21');
  need(count((p) => p.sex === 'F'), 6, 'female patients');
  need(count((p) => p.sex === 'M'), 6, 'male patients');
  need(count((p) => ['Yes', 'Possible'].includes(p.preop && p.preop.airway_exam && p.preop.airway_exam.anticipated)), 4, 'patients with an anticipated difficult airway finding');
  const unsigned = count((p) => (p.consents || []).some((row) => /anesthesia/i.test(row[0]) && /^not signed/i.test(row[1])));
  if (unsigned !== 2) out.push(`set: ${unsigned} patients have the anesthesia consent not signed; exactly 2 wanted`);
  for (const grade of ['I', 'II', 'III', 'IV']) need(count((p) => p.preop && p.preop.airway_exam && p.preop.airway_exam.mallampati === grade), 1, `patients with Mallampati ${grade}`);
  // every registry source is used somewhere
  const used = new Set();
  for (const doc of [...charts, ...keys]) for (const s of (doc.provenance && doc.provenance.sources) || []) used.add(s.id);
  for (const s of (registry && registry.sources) || []) if (!used.has(s.id)) out.push(`set: source ${s.id} is in the registry but no chart or key cites it`);
  return out;
}

export function loadAll(root = REPO) {
  const dir = path.join(root, 'data', 'pilot-original');
  const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const registry = read(path.join(dir, 'patient-sources.json'));
  const charts = []; const keys = []; const missing = [];
  for (const id of IDS) {
    for (const [kind, list] of [['patients', charts], ['answer-keys', keys]]) {
      const file = path.join(dir, kind, `${id}.json`);
      if (!fs.existsSync(file)) missing.push(`${kind}/${id}.json is missing`);
      else {
        try { const doc = read(file); if (doc.id !== id) missing.push(`${kind}/${id}.json has id ${doc.id}`); list.push(doc); }
        catch (e) { missing.push(`${kind}/${id}.json is not valid JSON: ${e.message}`); }
      }
    }
  }
  return { registry, charts, keys, missing };
}

/** Run everything. Returns { units: [{name, failures}], passed, total }. One unit per file plus the registry and the set. */
export function runAll(root = REPO) {
  const { registry, charts, keys, missing } = loadAll(root);
  const sourceIds = new Set((registry.sources || []).map((s) => s.id));
  const units = [];
  units.push({ name: 'files present', failures: missing });
  units.push({ name: 'patient-sources.json', failures: checkRegistry(registry) });
  for (const p of charts) units.push({ name: `patients/${p.id}.json`, failures: checkChart(p, sourceIds) });
  for (const k of keys) units.push({ name: `answer-keys/${k.id}.json`, failures: checkKey(k, sourceIds, charts.find((p) => p.id === k.id) || null) });
  units.push({ name: 'set rules', failures: checkSet(charts, keys, registry) });
  return { units, passed: units.filter((u) => u.failures.length === 0).length, total: units.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = runAll(process.argv[2] ? path.resolve(process.argv[2]) : REPO);
  for (const u of result.units) for (const f of u.failures) console.log(`FAIL ${u.name}: ${f}`);
  console.log(`${result.passed} of ${result.total}`);
  process.exit(result.passed === result.total ? 0 : 1);
}
