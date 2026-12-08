// pilot_export.mjs: builds the folder the pilot server serves, holding only cleared files.
//     node tools/pilot_export.mjs OUT_DIR [--src REPO_DIR] [--protected DIR] [--no-narration] [--dry]
//     then:  OVERLORD_ROOT=OUT_DIR OVERLORD_PORT=... OVERLORD_DATA=... node server/overlord-server.mjs
// The server sends any file under its root to anyone who asks, so a filter inside the app is not enough: excluded files
// must not be on the pilot server at all. This copies TRACKED files only (git ls-files), default-deny, by the allow list in
// data/world/pilot-export.json; removes anything matching the legacy patterns (tools/pilot_paths.mjs) and, when the private
// list is on this machine, anything on it; writes data/world/pilot.json with contentSet "pilot-original"; and writes
// Narration is exported by default, but only the recordings whose words are, letter for letter, a caption the lessons show
// today (the plexus film's cues and the regional narration lines in world/data/): the manifest in the export is rewritten to
// list exactly those, so a clip can never speak words the caption does not show. --no-narration leaves it all out (the
// lessons then run silent). --with-narration is accepted for older scripts and changes nothing.
// VERSION and PILOT_EXPORT_MANIFEST.json (every file with its SHA-256, and every pending item by name).
// It refuses to write into a folder that is not empty unless that folder holds a manifest from an earlier export.
//
// Two things are NOT put in the served folder (2026-11-24): the faculty answer keys (data/pilot-original/answer-keys/) and
// the full manifest. Anything in the served folder can be fetched by anyone who can reach the server, signed in or not.
// Both go to a second folder beside it, OUT_DIR.protected (or --protected DIR), which the server reads but never serves:
// keys are released one patient at a time through /api/pilot/key after the student's plan is on record (server/pilot.mjs).
// The served folder keeps a short PILOT_EXPORT.json (commit, time, file count, the manifest's SHA-256) that the server
// uses to recognise an export; the server refuses to send that as well.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync, copyFileSync, lstatSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicItem } from '../world/js/exam.js';
import { isLegacyPath, isPending, PENDING, privateDenyList, onPrivateList, uncovered } from './pilot_paths.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
/** The recordings that may be exported: { manifest (rewritten), files, dropped: [{ file, why }] }. */
export function narrationPlan(src) {
  const dir = 'assets/audio/narration/', manifest = JSON.parse(readFileSync(join(src, dir, 'manifest.json'), 'utf8'));
  const captions = new Set(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', "const [p, r] = await Promise.all([import(process.argv[1] + '/world/data/plexus.js'), import(process.argv[1] + '/world/data/regional.js')]); console.log(JSON.stringify([...p.FILM.cues.map((c) => c.say), ...r.NARRATION.map((n) => n.say)]));", 'file://' + src], { encoding: 'utf8' })));
  const keep = [], dropped = [];
  for (const c of manifest.clips || []) { if (!captions.has(c.text)) dropped.push({ file: c.file, why: 'its words are not a caption the lessons show today' }); else if (!existsSync(join(src, dir, c.file))) dropped.push({ file: c.file, why: 'the recording is missing' }); else keep.push(c); }
  return { manifest: { ...manifest, clips: keep }, files: keep.map((c) => dir + c.file), dropped, captions: captions.size };
}
export function planExport({ src = resolve(HERE, '..'), withNarration = true } = {}) {
  const cfg = JSON.parse(readFileSync(join(src, 'data/world/pilot-export.json'), 'utf8')), priv = privateDenyList();
  const gaps = uncovered(priv); if (gaps.length) throw new Error(`the private list names paths the committed patterns do not cover: ${gaps.join(', ')}. Add a pattern to tools/pilot_paths.mjs.`);
  const tracked = execFileSync('git', ['-C', src, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);
  const under = (p, k) => (k.endsWith('/') ? p.startsWith(k) : p === k);
  const narration = withNarration ? narrationPlan(src) : null;
  const files = [], left = { notAllowed: 0, excluded: [], legacy: [], privateOnly: [], narration: 0 }, pending = [];
  for (const p of tracked) {
    if (p.split('/').some((seg) => seg.startsWith('.'))) { left.notAllowed++; continue; }
    if (!cfg.allow.some((k) => under(p, k))) { left.notAllowed++; continue; }
    if (cfg.exclude.some((x) => under(p, x.path))) { left.excluded.push(p); continue; }
    if (isLegacyPath(p)) { left.legacy.push(p); continue; }
    if (p.startsWith('assets/audio/narration/') && (!narration || (p !== 'assets/audio/narration/manifest.json' && !narration.files.includes(p)))) { left.narration++; continue; }
    if (isPending(p)) pending.push(p);
    else if (onPrivateList(priv, p)) { left.privateOnly.push(p); continue; }
    files.push(p);
  }
  return { src, cfg, files, left, pending, narration, privateList: priv ? { used: true, entries: priv.paths.length } : { used: false, entries: 0 } };
}
// The practice exam: the served item files are public copies (stem and options); the full bank goes beside the keys.
const EXAM = 'data/exam/', EXAM_ITEMS = /^data\/exam\/items\/[^/]+\.json$/;
const PROTECTED = [{ from: 'data/pilot-original/answer-keys/', to: 'answer-keys/' }];
// true when `child` is `parent` or lies under it. Compares by path.relative, not by a '/' prefix: on Windows the separator is '\\' and a drive root already ends in one ('C:\\').
const insideOrSame = (parent, child) => { const r = relative(parent, child); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };
export const protectedDirFor = (out, stated) => resolve(stated || `${resolve(out)}.protected`);
export function writeExport(out, opts = {}) {
  const plan = planExport(opts), { src, cfg, files } = plan; out = resolve(out);
  const prot = protectedDirFor(out, opts.protectedDir);
  if (prot === out || prot.startsWith(out + '/') || prot.startsWith(out + '\\')) throw new Error('the protected folder must be outside the served folder');
  if (insideOrSame(out, resolve(src))) throw new Error('the export folder must not be the repository or contain it');
  if (existsSync(out) && readdirSync(out).length) { if (!existsSync(join(out, 'PILOT_EXPORT_MANIFEST.json')) && !existsSync(join(out, 'PILOT_EXPORT.json'))) throw new Error(`${out} is not empty and is not an earlier export`); rmSync(out, { recursive: true, force: true }); }
  if (existsSync(prot) && readdirSync(prot).length) { if (!existsSync(join(prot, 'PILOT_EXPORT_MANIFEST.json'))) throw new Error(`${prot} is not empty and is not the protected folder of an earlier export`); rmSync(prot, { recursive: true, force: true }); }
  mkdirSync(prot, { recursive: true });
  const manifest = {}, held = {};
  for (const p of files) { const from = join(src, p), rule = PROTECTED.find((r) => p.startsWith(r.from));
    if (rule) { const to = join(prot, rule.to + p.slice(rule.from.length)); if (lstatSync(from).isSymbolicLink()) throw new Error(`refusing to export a symbolic link: ${p}`); mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); held[p] = createHash('sha256').update(readFileSync(to)).digest('hex'); continue; }
    const to = join(out, p); if (lstatSync(from).isSymbolicLink()) throw new Error(`refusing to export a symbolic link: ${p}`); mkdirSync(dirname(to), { recursive: true });
    if (p.startsWith(EXAM)) { const keep = join(prot, 'exam', p.slice(EXAM.length)); mkdirSync(dirname(keep), { recursive: true }); copyFileSync(from, keep); held['exam/' + p.slice(EXAM.length)] = createHash('sha256').update(readFileSync(keep)).digest('hex'); }      // the whole bank, with its keys, for the server to score with (server/exam.mjs)
    if (EXAM_ITEMS.test(p)) { const j = JSON.parse(readFileSync(from, 'utf8')); writeFileSync(to, JSON.stringify({ ...j, about: 'Stems and options only. The keys, rationales and references are held by the server and given after a sitting is submitted.', keysHeld: true, items: j.items.map(publicItem) }, null, 1) + '\n'); }
    else if (p === 'assets/audio/narration/manifest.json') writeFileSync(to, JSON.stringify(plan.narration.manifest, null, 1) + '\n'); else copyFileSync(from, to);
    manifest[p] = createHash('sha256').update(readFileSync(to)).digest('hex'); }
  const flags = JSON.parse(readFileSync(join(src, 'data/world/pilot.json'), 'utf8'));      // other flags (allowDemoExam) are carried over as the checkout sets them
  const pilot = JSON.stringify({ ...flags, about: 'Written by tools/pilot_export.mjs. This build loads the independently authored pilot content set only. Other flags are as the source checkout set them.', contentSet: cfg.contentSet }, null, 1) + '\n';
  mkdirSync(join(out, 'data/world'), { recursive: true }); writeFileSync(join(out, 'data/world/pilot.json'), pilot); manifest['data/world/pilot.json'] = createHash('sha256').update(pilot).digest('hex');
  let commit = 'unknown', branch = 'unknown', dirty = true; try { commit = execFileSync('git', ['-C', src, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); branch = execFileSync('git', ['-C', src, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim(); dirty = execFileSync('git', ['-C', src, 'status', '--porcelain'], { encoding: 'utf8' }).trim() !== ''; } catch (e) { /* not a checkout */ }
  writeFileSync(join(out, 'VERSION'), commit + '\n');
  const report = { about: 'Pilot export. Only the files listed here are served.', builtAt: new Date().toISOString(), commit, branch, uncommittedChangesInSource: dirty, contentSet: cfg.contentSet, fileCount: Object.keys(manifest).length,
    leftOut: { notOnAllowList: plan.left.notAllowed, excludedByConfig: plan.left.excluded.length, legacyContent: plan.left.legacy.length, onPrivateListOnly: plan.left.privateOnly.length, narration: plan.left.narration },
    pendingOwnerDecision: Object.entries(PENDING).map(([path, why]) => ({ path, why, exported: plan.pending.filter((p) => (path.endsWith('/') ? p.startsWith(path) : p === path)).length })),
    narration: plan.narration ? { clips: plan.narration.manifest.clips.length, captionsToday: plan.narration.captions, droppedBecauseWordsDiffer: plan.narration.dropped, licenceNote: 'The words are the project\'s own. The audio was made with a stock ElevenLabs voice on the owner\'s account; whether the plan in force covers distribution is the owner\'s check (assets/LICENSES.md).' } : { clips: 0, note: 'left out with --no-narration' },
    privateListChecked: plan.privateList,
    notServed: { about: 'Held beside the served folder and released by the server only (answer keys: /api/pilot/key after a plan is on record).', folder: prot, count: Object.keys(held).length, files: held },
    files: manifest };
  const text = JSON.stringify(report, null, 1) + '\n';
  writeFileSync(join(prot, 'PILOT_EXPORT_MANIFEST.json'), text);
  const brief = { about: 'Pilot export. The full manifest is kept beside this folder and is not served.', builtAt: report.builtAt, commit, branch, contentSet: cfg.contentSet, fileCount: report.fileCount, heldBack: Object.keys(held).length, manifestSha256: createHash('sha256').update(text).digest('hex') };
  writeFileSync(join(out, 'PILOT_EXPORT.json'), JSON.stringify(brief, null, 1) + '\n');
  report.brief = brief; report.protectedDir = prot;
  return { out, report, plan };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), flag = (f) => args.includes(f), val = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined), out = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--src' && args[i - 1] !== '--protected');
  if (!out) { console.error('usage: node tools/pilot_export.mjs OUT_DIR [--src REPO_DIR] [--protected DIR] [--no-narration] [--dry]'); process.exit(2); }
  const opts = { src: val('--src') ? resolve(val('--src')) : undefined, withNarration: !flag('--no-narration'), protectedDir: val('--protected') ? resolve(val('--protected')) : undefined };
  if (flag('--dry')) { const p = planExport(opts); console.log(`would export ${p.files.length} files; legacy left out ${p.left.legacy.length}; pending exported ${p.pending.join(', ') || 'none'}`); process.exit(0); }
  const { report } = writeExport(out, opts);
  console.log(`exported ${report.fileCount} files to ${resolve(out)} (commit ${report.commit.slice(0, 7)}${report.uncommittedChangesInSource ? ', source had uncommitted changes' : ''})`);
  console.log(`left out: ${JSON.stringify(report.leftOut)}; private list ${report.privateListChecked.used ? 'checked (' + report.privateListChecked.entries + ' entries)' : 'NOT on this machine: committed patterns only'}`);
  console.log(`not served: ${report.notServed.count} answer key file(s) and the manifest, in ${report.protectedDir} (manifest sha256 ${report.brief.manifestSha256.slice(0, 16)}...)`);
  for (const p of report.pendingOwnerDecision) console.log(`PENDING ${p.path}: ${p.exported} file(s) exported. ${p.why}`);
}
