// faculty_packet.mjs: the faculty review packet for the pilot content set, and the record of who signed off what.
//     node tools/faculty_packet.mjs            write docs/pilot/faculty/ (pages, INDEX.md, status.json, blank sign-off files)
//     node tools/faculty_packet.mjs --check    fail if a page is out of date; list approvals that are stale
//     node tools/faculty_packet.mjs --check --strict     also fail when any approval is stale
// One page per item: each checklist, each case (scenario), each patient (chart and draft answer key), each practice-exam
// item. A page carries the item's VERSION, which is the SHA-256 of its content, and its objective, expected responses,
// references and known limitations. Beside it is a sign-off record (docs/pilot/faculty/signoffs/<kind>--<id>.json) that a
// faculty reviewer fills in: reviewer, date, the version reviewed, scope, and "approve" or "changes-requested". This tool
// creates a blank record when none exists and never changes one that does. An approval counts only for the exact version
// it names: when the content changes, the version changes, and the approval is reported as STALE until it is renewed.
// Nothing here says anything is reviewed: the status is whatever the sign-off files say.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const canon = (v) => (Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v ?? null));
export const versionOf = (content) => createHash('sha256').update(canon(content)).digest('hex');
const md = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ');
const ACTION_LABELS = (repo) => { try { const src = readFileSync(join(repo, 'world/js/cases.js'), 'utf8'), out = {}; for (const m of src.matchAll(/(\w+): \['((?:[^'\\]|\\.)*)', '(\w+)'\]/g)) out[m[1]] = m[2].replace(/\\'/g, "'"); return out; } catch (e) { return {}; } };
const FLAG_LABELS = { '+drugs': 'an induction agent and a relaxant drawn up', '+eto2>90': 'end-tidal oxygen called above 90%', '+induction': 'an induction agent given', '+relaxant': 'a relaxant given', '+agent': 'inhaled agent on', '+ventmode': 'a controlled ventilator mode chosen', '+ventset': 'ventilator settings entered', '+under3': 'intubated in fewer than three attempts', '+spo2on': 'pulse oximeter on', '+agentoff': 'inhaled agent off', '+tofchecked': 'train of four checked', '+tof90': 'train-of-four ratio at least 0.9', '+spontok': 'rate, tidal volume and minute ventilation at the engine thresholds', '+awake': 'awake and following commands' };
const DRAFT = 'AI-drafted for this project; awaiting faculty review. Nothing on this page has been validated.';
/** Every reviewable item of the content set under `data` (a folder shaped like data/pilot-original). */
export function collect(data = join(REPO, 'data/pilot-original'), repo = REPO) {
  const J = (p) => JSON.parse(readFileSync(join(data, p), 'utf8')), has = (p) => existsSync(join(data, p)), ls = (p) => (has(p) ? readdirSync(join(data, p)).sort() : []);
  const items = [], labels = ACTION_LABELS(repo), act = (a) => (a.startsWith('+sat:') ? `oximeter reading 90% or more when "${labels[a.slice(5)] || a.slice(5)}" was done` : FLAG_LABELS[a] || labels[a] || a);
  const sources = has('sources.json') ? new Map(J('sources.json').sources.map((s) => [s.id, s])) : new Map();
  const cite = (id, map = sources) => { const s = map.get(id); return s ? `${s.citation} ${s.url}` : `(source ${id} not found in the registry)`; };
  const checklistFor = {};
  for (const f of ls('checklists').filter((f) => f.endsWith('.json') && !f.endsWith('.sources.json') && f !== 'room-map.json')) {
    const r = J('checklists/' + f), c = J(`checklists/${r.id}.sources.json`), by = Object.fromEntries(c.items.map((q) => [q.id, q])); checklistFor[r.id] = { r, c };
    const body = [`**Objective.** ${c.objective}`, '', `**Pass rule in the engine.** ${r.passRule.minimumPercent}% of ${r.computedMaxPoints} points and every critical item fully performed. ${c.passRule.note}`, '', '## Criteria', '',
      ...r.items.flatMap((it) => { const q = by[it.id]; return [`### ${it.displayNumber}. ${it.text}`, '', `- Item id: \`${it.id}\`${it.critical ? ' · **critical**' : ''} · scored by: ${q.scoredBy}`, `- Objective: ${q.objective}`, `- Expected response (what earns full points): ${q.expected.map(act).join('; ')}. Some of these done earns partial credit; none earns zero.`, `- Basis: ${q.basis}`, `- Known limitation: ${q.limitation || 'none recorded'}`, '- References:', ...q.references.map((ref) => `  - ${ref.source}, ${ref.locator}: ${ref.supports} (${(sources.get(ref.source) || {}).url || 'no URL'})`), '']; })];
    items.push({ kind: 'checklist', id: r.id, title: r.title, content: { rubric: r, sources: c }, files: [`checklists/${f}`, `checklists/${r.id}.sources.json`], body });
  }
  for (const f of ls('scenarios').filter((f) => f.endsWith('.json'))) { const s = J('scenarios/' + f), cl = checklistFor[s.rubricId];
    items.push({ kind: 'case', id: s.id, title: s.title, content: s, files: ['scenarios/' + f], body: [`**Objective.** ${(s.learningObjectives || []).join(' ')}`, '', `**What it is.** ${s.description} Scored against the checklist \`${s.rubricId}\` (see its own page).`, '',
      '## Expected responses', '', ...(cl ? cl.r.items.map((it) => `- ${it.displayNumber}. ${it.text}${it.critical ? ' (critical)' : ''}`) : ['- (checklist not found)']), '', '## Teaching points shown in the debrief', '', ...(s.debrief.teachingPoints || []).map((t) => `- ${t}`), '',
      '## Engine thresholds this case sets (engineering assumptions unless a checklist reference says otherwise)', '', ...Object.entries(s.rubricCriteria).map(([k, v]) => `- \`${k}\`: ${JSON.stringify(v)}`), ...(s.administrativeSetup ? [`- starting state: ${JSON.stringify(s.administrativeSetup)}; ${JSON.stringify(s.startingSetup)}`] : [`- starting state: ${JSON.stringify(s.startingSetup)}`]), '',
      '## Known limitations', '', '- No complication is scripted and no intubation attempt is scripted to fail.', '- In the building the patient profile in this file is replaced by the scheduled patient\'s own age, sex, size and chart vital signs; comorbidities do not change the simulated physiology.', '- Whether a drug, dose or setting suited the patient is not judged.', '- The simulator\'s physiology is described, with its known defects, in docs/pilot/ENGINE.md.', '',
      '## References', '', ...(cl ? [...new Set(cl.c.items.flatMap((q) => q.references.map((ref) => ref.source)))].map((id) => `- ${id}: ${cite(id)}`) : [])] }); }
  const psrc = has('patient-sources.json') ? new Map(J('patient-sources.json').sources.map((s) => [s.id, s])) : new Map(), figs = has('figures.json') ? J('figures.json') : null;
  for (const f of ls('patients').filter((f) => f.endsWith('.json'))) { const c = J('patients/' + f), k = has('answer-keys/' + f) ? J('answer-keys/' + f) : null, refs = new Map([...(c.provenance?.sources || []), ...(k?.provenance?.sources || [])].map((s) => [s.id, s]));
    const judgement = k ? [...new Set(JSON.stringify(k).match(/[^.";]*needs faculty judgement[^.";]*/gi) || [])] : [];
    items.push({ kind: 'patient', id: c.id, title: `${c.label}, ${c.age} ${c.sex}: ${c.case.short || c.case.procedure}`, content: { chart: c, key: k }, files: ['patients/' + f, ...(k ? ['answer-keys/' + f] : [])], body: [
      `**Objective.** Read this chart, interview the patient, and write an anesthetic plan that finds the points below. ${k ? k.summary : ''}`, '', `**Patient.** ${c.name} (fictional), ${c.age} ${c.sex}, ${c.ht_cm} cm, ${c.wt_kg} kg, BMI ${c.bmi}. ${c.case.procedure}. Booked: ${c.case.anesthesia_requested}. ${c.room} at ${c.time}.`, '', `The chart as the learner sees it: \`/pilot/chart.html?patient=${c.id}\` in the pilot build.`, '',
      ...(k ? ['## Expected responses (the draft answer key)', '', `- ASA class: ${k.asa.suggested}. ${k.asa.rationale}`, `- Go or delay: ${k.decision.recommendation}. ${k.decision.rationale}`, '', '| Chart finding | Severity | Evidence in the chart | Implication | Action | Words that earn credit |', '|---|---|---|---|---|---|', ...k.redFlags.map((r) => `| ${md(r.finding)} | ${r.severity} | ${md(r.evidence)} | ${md(r.implication)} | ${md(r.action)} | ${md(r.keywords.join(', '))} |`), '', '| Plan element | Domain | Words that earn credit |', '|---|---|---|', ...k.planItems.map((p) => `| ${md(p.item)} | ${md(p.domain)} | ${md(p.keywords.join(', '))} |`), ''] : ['No answer key.', '']),
      '## Known limitations', '', '- The care plan is graded by matching words in the learner\'s free text (ui/carePlanSheet.js); a correct idea in other words can be missed and a keyword can be matched without understanding.', '- The interview answers come from the chart fields; nothing outside the chart can be asked.', `- The body shown in the building is ${figs && figs.map && figs.map[c.id] ? 'a stand-in: the closest existing generated body by measurements, not built for this patient' : 'the plain stand-in figure'}.`, '- In the operating room this patient\'s comorbidities and drug contraindications do not change the simulated physiology or the scoring.', ...judgement.map((j) => `- Needs faculty judgement: ${j.trim()}`), '',
      '## References', '', ...[...refs.values()].map((s) => `- ${s.id}: ${s.citation || (psrc.get(s.id) || {}).citation || ''} ${s.url || (psrc.get(s.id) || {}).url || ''}${s.used_for ? ` (used for: ${s.used_for})` : ''}`)] }); }
  if (has('exam/items')) { const esrc = has('exam/sources-2.json') ? new Map(J('exam/sources-2.json').sources.map((s) => [s.id, s])) : new Map(), obj = has('exam/objectives-2.json') ? new Map(J('exam/objectives-2.json').objectives.map((o) => [o.id, o])) : new Map();
    for (const f of ls('exam/items').filter((f) => f.endsWith('.json'))) for (const it of J('exam/items/' + f).items) items.push({ kind: 'question', id: it.id, title: it.stem.slice(0, 90), content: it, files: ['exam/items/' + f], body: [
      `**Objective.** ${it.objectives.map((o) => (obj.get(o) ? `${o}: ${obj.get(o).statement}` : `${o} (defined with the practice-exam flow on pilot/progression)`)).join(' ')}`, '', `**Item version in the bank.** ${it.version} · review status in the bank: ${it.reviewStatus}`, '', '## Question', '', it.stem, '', ...it.options.map((o) => `- ${o.id}. ${o.text}`), '', '## Expected response', '', `**${it.key}.** ${it.options.find((o) => o.id === it.key).text}`, '', it.rationale, '',
      '## Known limitations', '', '- In-game practice exam item. It is not taken from, modeled on, or predictive of any certification examination.', '- One best answer; partial knowledge is not credited.', '', '## References', '', ...it.references.map((r) => `- ${r.source}, ${r.locator}: ${r.supports} (${(esrc.get(r.source) || {}).url || 'see data/pilot-original/exam/sources-2.json'})`)] }); }
  for (const it of items) it.version = versionOf(it.content);
  return items;
}
const BLANK = (it) => ({ item: it.id, kind: it.kind, reviewer: null, date: null, version: null, scope: '', decision: null, notes: '', help: 'Fill in: reviewer (name and role), date (YYYY-MM-DD), version (copy the full version from the item\'s page), scope (what you reviewed, e.g. "clinical accuracy of the key" or "all"), decision ("approve" or "changes-requested"), notes. An approval counts only for the version it names.' });
/** Where one item stands, from its sign-off record. */
export function standing(it, rec) {
  if (!rec || !rec.decision) return 'unreviewed';
  if (!['approve', 'changes-requested'].includes(rec.decision) || !rec.reviewer || !/^\d{4}-\d{2}-\d{2}$/.test(rec.date || '') || !/^[a-f0-9]{64}$/.test(rec.version || '')) return 'invalid record';
  if (rec.version !== it.version) return rec.decision === 'approve' ? 'STALE approval' : 'changes requested (on an earlier version)';
  return rec.decision === 'approve' ? 'approved' : 'changes requested';
}
const pageOf = (it) => [`# ${it.kind}: ${it.title}`, '', `> ${DRAFT}`, '', `- Item: \`${it.id}\` (${it.kind})`, `- Version (SHA-256 of the content): \`${it.version}\``, `- Content files: ${it.files.map((f) => `\`data/pilot-original/${f}\``).join(', ')}`, `- Sign-off record: \`docs/pilot/faculty/signoffs/${it.kind}--${it.id}.json\``, '', ...it.body, ''].join('\n');
/** Write the packet. Returns { items, status } where status maps "kind--id" to its standing. */
export function build({ data, repo = REPO, out = join(repo, 'docs/pilot/faculty'), write = true } = {}) {
  const items = collect(data, repo), status = {}, pages = {}, stale = [];
  for (const it of items) { const key = `${it.kind}--${it.id}`, sf = join(out, 'signoffs', key + '.json'); let rec = null; if (existsSync(sf)) { try { rec = JSON.parse(readFileSync(sf, 'utf8')); } catch (e) { rec = { decision: 'unreadable' }; } } else if (write) { mkdirSync(dirname(sf), { recursive: true }); writeFileSync(sf, JSON.stringify(BLANK(it), null, 1) + '\n'); }
    status[key] = { kind: it.kind, id: it.id, title: it.title, version: it.version, standing: standing(it, rec), reviewer: rec && rec.reviewer || null, date: rec && rec.date || null, reviewedVersion: rec && rec.version || null, scope: rec && rec.scope || '' };
    if (/STALE|earlier version/.test(status[key].standing)) stale.push(key); pages[`${it.kind}/${it.id}.md`] = pageOf(it); }
  const count = (s) => Object.values(status).filter((q) => q.standing === s).length, kinds = [...new Set(items.map((q) => q.kind))];
  pages['INDEX.md'] = ['# Faculty review packet: pilot content set', '', `> ${DRAFT}`, '', 'One page per item. To sign off an item, open its record under `signoffs/`, fill in reviewer, date, the version shown on the page, scope and decision, and save. Run `node tools/faculty_packet.mjs` to refresh this index. An approval is tied to one version: if the content changes afterwards the approval is listed as STALE until it is renewed.', '',
    `**Standing:** ${items.length} items · approved ${count('approved')} · changes requested ${count('changes requested')} · STALE approvals ${count('STALE approval')} · unreviewed ${count('unreviewed')} · invalid records ${count('invalid record')}`, '',
    ...kinds.flatMap((k) => [`## ${k} (${items.filter((q) => q.kind === k).length})`, '', '| Item | Title | Version | Standing | Reviewer | Date |', '|---|---|---|---|---|---|', ...items.filter((q) => q.kind === k).map((it) => { const s = status[`${k}--${it.id}`]; return `| [${it.id}](${k}/${it.id}.md) | ${md(it.title)} | \`${it.version.slice(0, 12)}\` | ${s.standing} | ${md(s.reviewer || '')} | ${s.date || ''} |`; }), '']), ''].join('\n');
  pages['status.json'] = JSON.stringify({ about: 'Written by tools/faculty_packet.mjs from the sign-off records. Not edited by hand.', items: status }, null, 1) + '\n';
  const outdated = Object.entries(pages).filter(([p, text]) => { try { return readFileSync(join(out, p), 'utf8') !== text; } catch (e) { return true; } }).map(([p]) => p);
  if (write) { for (const k of kinds) { const d = join(out, k); if (existsSync(d)) for (const f of readdirSync(d)) if (!pages[`${k}/${f}`]) rmSync(join(d, f)); } for (const [p, text] of Object.entries(pages)) { mkdirSync(dirname(join(out, p)), { recursive: true }); writeFileSync(join(out, p), text); } }
  return { items, status, stale, outdated, pages };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'), strict = process.argv.includes('--strict'), r = build({ write: !check }), c = (s) => Object.values(r.status).filter((q) => q.standing === s).length;
  console.log(`${r.items.length} items: approved ${c('approved')}, changes requested ${c('changes requested')}, STALE approvals ${c('STALE approval')}, unreviewed ${c('unreviewed')}, invalid records ${c('invalid record')}`);
  for (const k of r.stale) console.log(`STALE ${k}: signed for version ${String(r.status[k].reviewedVersion).slice(0, 12)} by ${r.status[k].reviewer} on ${r.status[k].date}; the content is now ${r.status[k].version.slice(0, 12)}`);
  for (const [k, s] of Object.entries(r.status)) if (s.standing === 'invalid record') console.log(`INVALID ${k}: the sign-off record is incomplete or unreadable`);
  if (check && r.outdated.length) { console.error(`out of date (${r.outdated.length}): ${r.outdated.slice(0, 8).join(', ')}. Run node tools/faculty_packet.mjs`); process.exit(1); }
  if (check) console.log('every page matches the content');
  if (strict && (r.stale.length || c('invalid record'))) process.exit(1);
}
