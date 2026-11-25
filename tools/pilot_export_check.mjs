// pilot_export_check.mjs: proves an export holds no excluded file and that the server, pointed at it, serves none.
//     node tools/pilot_export_check.mjs OUT_DIR [PORT]          (PORT default 8233)
// 1. On disk: every file in OUT_DIR is in its manifest with the same SHA-256; none matches a legacy pattern; none is on the
//    private list (when this machine has it) other than the pending items, which are printed by name.
// 2. Over HTTP: the real server (server/overlord-server.mjs) is started on OUT_DIR; every excluded path of the source tree
//    is requested (as is, upper-cased, percent-encoded, and with a dot segment) and must answer 404 or 403, never 200;
//    the pilot's own files answer 200; data/world/pilot.json says "pilot-original".
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, mkdtempSync, rmSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isLegacyPath, isPending, privateDenyList, onPrivateList, LEGACY_PATTERNS } from './pilot_paths.mjs';
const HERE = dirname(fileURLToPath(import.meta.url)), SRC = resolve(HERE, '..'), out = existsSync(process.argv[2] || '') ? realpathSync(process.argv[2]) : resolve(process.argv[2] || ''), port = +(process.argv[3] || 8233);
if (!process.argv[2]) { console.error('usage: node tools/pilot_export_check.mjs OUT_DIR [PORT]'); process.exit(2); }
let pass = 0, n = 0; const ok = (name, cond, detail = '') => { n++; if (cond) pass++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + String(detail).slice(0, 300) : '')); };
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [relative(out, p).split('\\').join('/')]; });
const prot = process.env.PILOT_PROTECTED || `${out}.protected`;      // answer keys and the full manifest are beside the served folder, never in it
const priv = privateDenyList(), manifest = JSON.parse(readFileSync(join(prot, 'PILOT_EXPORT_MANIFEST.json'), 'utf8')), onDisk = walk(out).filter((p) => p !== 'PILOT_EXPORT.json' && p !== 'VERSION');
ok('no answer key and no full manifest is inside the served folder', !onDisk.some((p) => /answer-keys\//.test(p) || /PILOT_EXPORT_MANIFEST/i.test(p)) && Object.keys(manifest.notServed.files).length > 0, onDisk.filter((p) => /answer-keys\//.test(p)).slice(0, 4).join(', '));
ok(`the export holds exactly the ${manifest.fileCount} files its manifest lists`, onDisk.length === manifest.fileCount && onDisk.every((p) => manifest.files[p]), onDisk.filter((p) => !manifest.files[p]).slice(0, 5).join(', '));
ok('every file matches its recorded SHA-256', onDisk.every((p) => createHash('sha256').update(readFileSync(join(out, p))).digest('hex') === manifest.files[p]));
{ const bad = onDisk.filter(isLegacyPath); ok(`no file matches a legacy content pattern (${LEGACY_PATTERNS.length} patterns)`, bad.length === 0, bad.slice(0, 8).join(', ')); }
{ const hit = onDisk.filter((p) => onPrivateList(priv, p)), pend = hit.filter(isPending), bad = hit.filter((p) => !isPending(p));
  ok(priv ? `no file is on the private list (${priv.paths.length} entries) other than the named pending items` : 'private list not on this machine: SKIPPED, committed patterns only', priv ? bad.length === 0 : true, bad.slice(0, 8).join(', '));
  console.log(`     pending items present in the export: ${pend.join(', ') || 'none'}`); }
ok('the build is set to the pilot content set', JSON.parse(readFileSync(join(out, 'data/world/pilot.json'), 'utf8')).contentSet === 'pilot-original');
ok('no test, tool, document or dotfile is in the export', !onDisk.some((p) => /(^|\/)(test|tools|docs|analysis|scripts|server|\.[^/]+)\//.test('/' + p) || /\.test\.(m?js)$/.test(p)), onDisk.filter((p) => /\.test\.(m?js)$/.test(p)).slice(0, 5).join(', '));
// Not a failure, but said out loud: exported data files that NAME a legacy content file (and may quote a line of it).
{ const mentions = onDisk.filter((p) => /^data\/.*\.json$/.test(p)).filter((p) => /data\/rubrics\/|data\/mock-or-day\/|data\/questions\//.test(readFileSync(join(out, p), 'utf8')));
  console.log(`NOTE exported data files that name a legacy content file: ${mentions.join(', ') || 'none'}`); }
{ const items = onDisk.filter((p) => /^data\/exam\/items\/[^/]+\.json$/.test(p)), leak = items.filter((p) => /"key"\s*:|"rationale"|"references"|"changelog"/.test(readFileSync(join(out, p), 'utf8')));
  ok(`the ${items.length} practice-exam item files in the served folder carry no key, rationale, reference or changelog`, items.length > 0 && leak.length === 0, leak.join(', ')); }
// ---- over HTTP
const tracked = execFileSync('git', ['-C', SRC, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);
const denied = new Set(tracked.filter((p) => isLegacyPath(p) || (onPrivateList(priv, p) && !isPending(p)) || (p.startsWith('assets/audio/narration/') && !manifest.files[p])));
for (const p of (priv ? priv.paths : [])) if (!isPending(p)) denied.add(p);
for (const p of ['index.html', 'app.js', 'legacyShim.js', 'core/nodeConfig.js', 'docs/pilot/ROADMAP.md', 'tools/pilot_paths.mjs', 'server/overlord-server.mjs', 'data/world/pilot-export.json', 'PILOT_EXPORT.json', 'PILOT_EXPORT_MANIFEST.json', ...Object.keys(manifest.notServed.files), '.git/config', 'crisis-sim/test/rubric-rules.test.js']) denied.add(p);
const data = mkdtempSync(join(tmpdir(), 'pilot-export-check-')), { start } = await import(new URL('../server/overlord-server.mjs', import.meta.url)), log = console.log; console.log = () => {}; const srv = start({ port, data, root: out, cert: undefined, key: undefined }); await new Promise((r) => setTimeout(r, 400)); console.log = log;
const get = async (path) => { try { const r = await fetch(`http://127.0.0.1:${port}/${path}`, { redirect: 'manual' }); await r.arrayBuffer(); return r.status; } catch (e) { return 'error ' + e.message; } };
try {
  const served = []; let asked = 0;
  for (const p of denied) { const enc = p.split('/').map(encodeURIComponent).join('/'), variants = [enc, enc.toUpperCase() === enc ? null : p.toUpperCase().split('/').map(encodeURIComponent).join('/'), enc.replace(/\//, '/./'), enc.replace(/([a-z])/, (m) => '%' + m.charCodeAt(0).toString(16)), 'world/../' + enc].filter(Boolean);
    for (const v of variants) { asked++; const s = await get(v); if (s === 200 || (typeof s === 'string')) served.push(`${v} -> ${s}`); } }
  ok(`${denied.size} excluded paths, ${asked} requests in all: none is served`, served.length === 0, served.slice(0, 6).join('; '));
  const want = ['', 'world/index.html', 'world/js/cases.js', 'core/contentSet.js', 'student.html', 'pilot/chart.html', 'pilot/chart.js', 'data/world/pilot.json', 'data/pilot-original/index.json', 'data/pilot-original/patients/p61.json', 'data/pilot-original/checklists/pilot-standard-iv-induction.json', 'data/pilot-original/checklists/room-map.json', 'data/pilot-original/scenarios/pilot_rapid_sequence_001.json', 'data/pilot-original/figures.json', 'data/world/formulary.json', 'crisis-sim/ui/simRunner.js', 'assets/level/level.json',
    'world/js/neuraxial.js', 'world/js/neuraxial_case.js', 'world/data/neuraxial.js', 'crisis-sim/sim/neuraxialSystem.js', 'world/js/handshow.js', 'assets/models/hands/hands_gloved.glb', 'assets/ultrasound/interscalene/beals-2019-fig2-unlabeled.png', 'assets/ultrasound/interscalene/beals-2019-fig2-labeled.png', 'data/world/pilot-content.json'], got = [];      /* spinal and epidural cases, the hands, the CC BY ultrasound picture */
  for (const p of want) got.push([p, await get(p)]);
  ok(`the pilot's own files are served (${want.length} asked)`, got.every(([, s]) => s === 200), got.filter(([, s]) => s !== 200).map((q) => q.join(' -> ')).join('; '));
  { const sw = await fetch(`http://127.0.0.1:${port}/sw.js`), text = await sw.text(); ok('/sw.js is the worker that removes an older build\'s caches (no offline cache in an export)', sw.status === 200 && /caches\.delete/.test(text) && /unregister/.test(text) && !/APP_SHELL|addEventListener\('fetch'/.test(text)); }
  const cfg = await (await fetch(`http://127.0.0.1:${port}/data/world/pilot.json`)).json(); ok('the served configuration says pilot-original', cfg.contentSet === 'pilot-original');
  const health = await fetch(`http://127.0.0.1:${port}/api/sync/health`).then((r) => r.json()).catch(() => null); console.log('     server health: ' + JSON.stringify(health).slice(0, 200));
} finally { await srv.close(); try { srv.store.close?.(); } catch (e) { /* none */ } rmSync(data, { recursive: true, force: true }); }
console.log(`\n${pass} of ${n} export checks pass`); process.exit(pass === n ? 0 : 1);
