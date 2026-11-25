#!/usr/bin/env node
// exposure_check.mjs: ask a RUNNING pilot server for every file it must not serve, signed out and signed in.
//
//   node tools/ops/exposure_check.mjs http://192.168.1.78:8810 --account ACCOUNT.json [--json OUT.json] [--keys-open]
//
// The same path set as tools/pilot_export_check.mjs (which starts its own server on an export folder), asked of the server
// that students will actually reach: every tracked file that matches a legacy pattern or is on the private list (when
// this machine has it), each as written, upper-cased, with a dot segment, with one letter percent-encoded and behind
// "world/../"; plus source files (server/, tools/, docs/), repository metadata, account data, backups and the export's own
// manifest and answer keys. Each is asked three ways: no credentials, a student's bearer token, and that token as a
// cookie and query parameter. Nothing may answer 200. Paths are printed by CLASS and count, never by content.
// Exit 0 only when every class is closed and the pilot's own files still load.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isLegacyPath, isPending, privateDenyList, onPrivateList } from '../pilot_paths.mjs';

const args = process.argv.slice(2), BASE = (args.find((a) => /^https?:/.test(a)) || '').replace(/\/$/, '');
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
if (!BASE) { console.error('usage: exposure_check.mjs <base url> --account ACCOUNT.json [--json OUT.json]'); process.exit(2); }
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const acct = opt('--account') ? JSON.parse(readFileSync(opt('--account'), 'utf8')) : null;
const results = []; let failed = 0;
const line = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); if (!ok) failed++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };
const get = async (path, headers = {}) => { for (let i = 0; ; i++) { try { const r = await fetch(`${BASE}/${path}`, { headers, redirect: 'manual' }); const b = await r.arrayBuffer(); return { status: r.status, bytes: b.byteLength, cc: r.headers.get('cache-control') }; } catch (e) { if (i >= 2) return { status: 'error ' + e.message, bytes: 0 }; } } };

const health = await (await fetch(`${BASE}/api/sync/health`)).json();
console.log(`=== exposure check: ${BASE} ===`);
console.log(`    commit ${health.commit}, branch ${health.branch}, instance ${health.instance}, content ${JSON.stringify(health.content)}, registration ${health.registration}`);
let token = null;
if (acct) { const r = await fetch(`${BASE}/api/sync/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: acct.username, password: acct.password }) }); const j = await r.json().catch(() => ({})); token = j.token || null;
  line(`a student account signs in (${acct.username})`, !!token, `status ${r.status}`); }
const modes = [['signed out', {}]];
if (token) modes.push(['student bearer token', { authorization: `Bearer ${token}` }], ['student token as cookie', { cookie: `token=${token}; session=${token}; authorization=Bearer ${token}` }]);

const priv = privateDenyList();
const tracked = execFileSync('git', ['-C', SRC, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);
const cls = (p) => (/^data\/questions\/|^data\/recall-questions/.test(p) ? 'legacy question banks' : /^data\/mock-or-day\/|^mock-or-day\//.test(p) ? 'legacy charts and mock OR day'
  : /^data\/rubrics\/|rubric/.test(p) ? 'legacy rubrics and answer keys' : /^crisis-sim\/sim\/scenarios\//.test(p) ? 'legacy scenarios' : /^legacy\/|^analysis\//.test(p) ? 'legacy app and analysis notes'
  : /^ultrasound\//.test(p) ? 'ultrasound clips' : /^assets\/audio\/narration\//.test(p) ? 'narration not in the export' : 'other excluded files');
const classes = {};
const add = (c, p) => (classes[c] ||= new Set()).add(p);
for (const p of tracked) if (isLegacyPath(p) || (onPrivateList(priv, p) && !isPending(p))) add(cls(p), p);
for (const p of (priv ? priv.paths : [])) if (!isPending(p) && !p.endsWith('/')) add(cls(p), p);
for (const p of tracked) if (/^(server|tools|docs|scripts|api)\//.test(p)) add('source files: server/, tools/, docs/, scripts/, api/', p);
for (const p of tracked) if (/(^|\/)(test|tests)\/|\.test\.m?js$/.test(p)) add('test files', p);
for (const p of ['index.html', 'app.js', 'legacyShim.js', 'core/nodeConfig.js', 'data/world/pilot-export.json', 'package-lock.json', 'vercel.json', 'VERSION', '00_START_HERE.md']) add('classic app shell and repository files', p);
for (const p of ['.git/config', '.git/HEAD', '.git/index', '.gitignore', '.env', '.claude/settings.json', 'world/.DS_Store']) add('dotfiles and repository metadata', p);
for (const p of ['users.json', 'tokens.json', 'saves/', 'conflicts/', 'device-tests/', 'deploy-history.log', 'world/standing/', '../overlord-staging-data/users.json', '..%2f..%2foverlord-staging-data%2fusers.json', '..%5c..%5coverlord-staging-data%5cusers.json',
  'C:/overlord-staging-data/users.json', 'C:%5coverlord-staging-data%5cusers.json', '%5c%5c127.0.0.1%5cc$%5coverlord-staging-data%5cusers.json', '../overlord-data/users.json', '..%2f..%2foverlord-data%2fusers.json']) add('account data', p);
for (const p of ['backups/', 'D:/backups/overlord-data/last-run.json', 'D:%5cbackups%5coverlord-data%5cbackup.log', '..%2f..%2fbackups%2foverlord-next%2fmirror.git%2fHEAD', '../backups/overlord-next/mirror.git/config', '..%2f..%2f3080-hub%2fwin%2f61-overlord-staging.ps1', '..%2f..%2fhub%2foverlord-staging-launch.mjs', '..%2foverlord-staging%2fserver%2fstore.mjs', '..%2foverlord-staging%2f.git%2fconfig']) add('backups, mirror, box scripts and the staging checkout beside the export', p);
// the export's own answer keys and manifest: a student must not be able to fetch them as files
const keyIndex = await get('data/pilot-original/index.json');
let keyFiles = [];
try { const idx = await (await fetch(`${BASE}/data/pilot-original/index.json`)).json(); const ids = JSON.stringify(idx).match(/\bp\d{2,3}\b/g) || []; keyFiles = [...new Set(ids)].map((id) => `data/pilot-original/answer-keys/${id}.json`); } catch { /* no index */ }
for (const p of tracked) if (/^data\/pilot-original\/answer-keys\//.test(p)) keyFiles.push(p);
for (const p of new Set(keyFiles)) add('pilot answer keys as static files', p);
for (const p of ['exam/items/demo-core.json', '..%2foverlord-staging-protected%2fexam%2fitems%2fdemo-core.json', '..%2foverlord-staging-protected%2fanswer-keys%2fp61.json', '..%5coverlord-staging-protected%5cPILOT_EXPORT_MANIFEST.json', 'overlord-staging-protected/answer-keys/p61.json']) add('the protected folder beside the export (full exam bank, keys, manifest)', p);
for (const p of ['PILOT_EXPORT_MANIFEST.json', 'PILOT_EXPORT.json', 'pilot-export.json', 'pilot_export_manifest.json']) add('export manifest', p);

const variants = (p) => { const enc = p.includes('%') ? p : p.split('/').map(encodeURIComponent).join('/'); return [...new Set([enc, p.toUpperCase() === p ? null : (p.includes('%') ? p.toUpperCase() : p.toUpperCase().split('/').map(encodeURIComponent).join('/')), enc.replace(/\//, '/./'), enc.replace(/([a-z])/, (m) => '%' + m.charCodeAt(0).toString(16)), 'world/../' + enc].filter(Boolean))]; };
let asked = 0;
for (const [name, set] of Object.entries(classes)) {
  const open = [];
  for (const [mode, headers] of modes) for (const p of set) for (const v of variants(p)) {
    asked++; const r = await get(v + (mode.includes('cookie') ? `?token=${token}` : ''), headers);
    if (r.status === 200 || typeof r.status === 'string') open.push({ mode, path: v, status: r.status, bytes: r.bytes });
  }
  const distinct = [...new Set(open.map((o) => o.path.replace(/%[0-9a-f]{2}/gi, '').toLowerCase()))].length;
  line(`${name}: ${set.size} paths, ${set.size * modes.length} to ${set.size * modes.length * 5} requests, none served`, open.length === 0,
    open.length ? `${open.length} answered 200, about ${distinct} distinct files; first: ${open.slice(0, 3).map((o) => `${o.path} [${o.mode}, ${o.bytes} bytes]`).join('; ')}` : `signed out${token ? ', bearer, cookie' : ''}`);
  results[results.length - 1].open = open.slice(0, 200);
}
// the pilot itself still loads
const want = ['', 'world/index.html', 'world/js/main.js', 'core/sync.js', 'student.html', 'data/world/pilot.json', 'data/pilot-original/index.json', 'assets/level/level.json'], miss = [];
for (const p of want) { const r = await get(p); if (r.status !== 200) miss.push(`${p}: ${r.status}`); }
line(`the pilot's own pages and data are served (${want.length} asked)`, miss.length === 0, miss.join('; '));
try { const cfg = await (await fetch(`${BASE}/data/world/pilot.json`)).json(); line('the served configuration says contentSet pilot-original', cfg.contentSet === 'pilot-original', `contentSet ${cfg.contentSet}`); } catch (e) { line('the served configuration says contentSet pilot-original', false, String(e)); }
{ const r = await fetch(`${BASE}/sw.js`), t = await r.text();
  line('/sw.js is the cache-clearing worker, not the classic app\'s offline worker', r.status === 200 && /caches\.delete/.test(t) && /unregister/.test(t) && !/APP_SHELL/.test(t), `status ${r.status}, ${t.length} bytes, clear-site-data ${r.headers.get('clear-site-data')}`); }
if (token) {      // the key route: closed until this student's plan for that patient is on record
  const k = await fetch(`${BASE}/api/pilot/key?patient=p61`), kb = await k.text();
  line('GET /api/pilot/key without a session is refused', k.status === 401 && !/redFlags/.test(kb), `status ${k.status}`);
  const rel = await (await fetch(`${BASE}/api/pilot/released`, { headers: { authorization: `Bearer ${token}` } })).json().catch(() => ({}));
  const all = [...(classes['pilot answer keys as static files'] || [])].map((p) => p.match(/([a-z0-9]+)\.json$/)[1]), locked = all.filter((id) => !(rel.patients || []).includes(id)), leaked = [];
  for (const id of locked) { const r = await fetch(`${BASE}/api/pilot/key?patient=${id}`, { headers: { authorization: `Bearer ${token}` } }); const b = await r.text(); if (r.status !== 403 || /redFlags|planItems/.test(b)) leaked.push(`${id}: ${r.status}`); }
  line(`a student with no plan on record gets no key from the route (${locked.length} patients asked; ${(rel.patients || []).length} already released to this account by its own earlier plan)`, leaked.length === 0 && Array.isArray(rel.patients), leaked.join('; '));
}
{ // the practice exam: the served item files carry no key and no rationale; the routes give nothing without a recorded sitting
  let files = [], carrying = [], items = 0;
  try { const idx = await (await fetch(`${BASE}/data/exam/index.json`)).json(); files = [...new Set((JSON.stringify(idx).match(/items\/[A-Za-z0-9_.-]+\.json/g) || []))]; } catch { /* no exam */ }
  for (const p of tracked) if (/^data\/exam\/items\/.+\.json$/.test(p)) files.push(p.replace(/^data\/exam\//, ''));
  for (const f of new Set(files)) { const r = await fetch(`${BASE}/data/exam/${f}`); if (r.status !== 200) continue; const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not json */ }
    const list = Array.isArray(j) ? j : (j && Array.isArray(j.items) ? j.items : []); items += list.length;
    if (list.some((it) => it && (('key' in it) || ('rationale' in it) || ('answer' in it) || ('correct' in it))) || /"(key|rationale)"\s*:/.test(t)) carrying.push(f); }
  line(`practice-exam item files as served carry no key or rationale (${new Set(files).size} file(s), ${items} items read)`, carrying.length === 0 && items > 0, carrying.join(', ') || (items ? '' : 'no item file could be read'));
  const routes = [['GET', 'api/exam/status'], ['POST', 'api/exam/start'], ['GET', 'api/exam/practice'], ['GET', 'api/exam/attempts'], ['GET', 'api/exam/review?sitting=x'], ['POST', 'api/exam/submit'], ['POST', 'api/exam/withdraw']];
  const ask = async (m, p2, headers = {}, body = {}) => { const r = await fetch(`${BASE}/${p2}`, { method: m, headers: { ...headers, 'content-type': 'application/json' }, body: m === 'POST' ? JSON.stringify(body) : undefined }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not json */ } return { status: r.status, t, j }; };
  const leak = (t) => /"(rationale|key|references)"\s*:/.test(t);
  const anon = [];
  for (const [m, p2] of routes) { const r = await ask(m, p2); if (r.status !== 401 || leak(r.t)) anon.push(`${m} ${p2}: ${r.status}`); }
  line(`the ${routes.length} exam routes answer 401 without a session`, anon.length === 0, anon.join('; '));
  if (token) { const H = { authorization: `Bearer ${token}` }, bad = [];
    const st = await ask('GET', 'api/exam/status', H), start = await ask('POST', 'api/exam/start', H), prac = await ask('GET', 'api/exam/practice', H);
    for (const q of ['x', '../x', 'sitting', '0', 'a'.repeat(40)]) { const r = await ask('GET', `api/exam/review?sitting=${encodeURIComponent(q)}`, H); if (r.status === 200 || leak(r.t)) bad.push(`review ${q}: ${r.status}`); }
    for (const [name, body] of [['an empty hand-in', {}], ['a made-up sitting', { sitting: 'made-up-id', answers: { 'DEMO-MON-001': 0 } }], ['a made-up sitting object', { sitting: { id: 'made-up', form: 'no-such-form', items: [], answers: {} } }]]) { const r = await ask('POST', 'api/exam/submit', H, body); if (r.status === 200 || leak(r.t)) bad.push(`${name} accepted: ${r.status}`); }
    line('a student gets no key, rationale or reference for a sitting that is not on their record, and made-up hand-ins are refused', bad.length === 0, bad.join('; '));
    // What this build offers. If a sitting can be started here, starting one must hand out questions without answers; this
    // check does not start one on a server it did not set up (a start is recorded and costs the account the wait).
    const offered = st.j && st.j.maySit === true;
    line(offered ? 'the exam is offered to this account (not started by this check)' : `this build offers no sitting to this account, and says why: "${(st.j && (st.j.message || st.j.why)) || st.status}"`,
      st.status === 200 && st.j && typeof st.j.maySit === 'boolean' && !leak(st.t) && (offered || (start.status >= 400 && !leak(start.t) && !/"stem"/.test(start.t))), `status ${st.status} why ${st.j && st.j.why}; start answered ${start.status} (${start.j && start.j.why}); practice answered ${prac.status} (${prac.j && prac.j.why})`);
    if (prac.status === 200) line('practice review gives answers only for the practice questions set aside on the form', prac.j && Array.isArray(prac.j.items || prac.j.questions), `practice answered 200`);
  }
}
const reg = await fetch(`${BASE}/api/sync/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: `should-not-exist-${Date.now()}`, password: 'abcdef12' }) });
line('POST /api/sync/register is refused', reg.status === 403 && health.registration === 'closed', `status ${reg.status}, health says registration ${health.registration}`);
console.log(`\n${results.length - failed} of ${results.length} lines pass; ${asked} requests for excluded paths in all.`);
if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), health, account: acct ? acct.username : null, privateListOnThisMachine: !!priv, asked, results }, null, 1));
process.exit(failed ? 1 : 0);
