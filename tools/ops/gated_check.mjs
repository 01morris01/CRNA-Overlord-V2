// gated_check.mjs: against a RUNNING instance, are the gated asset folders closed to a signed-out request and open to a
// signed-in one? (server/gated.mjs; the unit tests are server/gated.test.mjs.)
//     node tools/ops/gated_check.mjs BASE_URL ACCOUNT.json
// ACCOUNT.json: { "username", "password" } of an account that exists on that instance (no account is created here).
// Exit 0 only when every line passes. When the instance reports gatedAssets false it says so and exits 1: the gate is off.
import { readFileSync } from 'node:fs';
const [base, accFile] = process.argv.slice(2);
if (!base || !accFile) { console.error('usage: node tools/ops/gated_check.mjs BASE_URL ACCOUNT.json'); process.exit(2); }
const acc = JSON.parse(readFileSync(accFile, 'utf8')), R = [];
const ok = (name, cond, detail = '') => { R.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : '')); };
const PATHS = ['/assets/characters/scrubs.glb', '/assets/people/patients.json', '/assets/models/patient/patient-supine.glb', '/assets/audio/narration/manifest.json'];
const get = (p, headers = {}) => fetch(base + p, { headers, redirect: 'manual' });

const h = await (await get('/api/sync/health')).json().catch(() => ({}));
ok('the instance reports the gate on', h.gatedAssets === true, JSON.stringify({ instance: h.instance, gatedAssets: h.gatedAssets, commit: h.commit }));
for (const p of PATHS) { const r = await get(p); await r.arrayBuffer(); ok(`signed out: ${p} is 401 or 404`, r.status === 401 || r.status === 404, String(r.status)); }
const li = await fetch(base + '/api/sync/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: acc.username, password: acc.password }) });
const cookie = (li.headers.get('set-cookie') || '').split(';')[0], token = (await li.json().catch(() => ({}))).token;
ok('sign-in sets the session cookie', li.status === 200 && /^ov_session=/.test(cookie), String(li.status));
for (const p of PATHS) { const r = await get(p, { cookie }); await r.arrayBuffer(); ok(`signed in: ${p} is 200, no-store`, r.status === 200 && /no-store/.test(r.headers.get('cache-control') || ''), `${r.status} ${r.headers.get('cache-control')}`); }
for (const p of ['/assets/people/', '/assets/characters/']) { const r = await get(p, { cookie }); ok(`signed in: ${p} is not listed`, r.status === 404, String(r.status)); }
if (token) await fetch(base + '/api/sync/logout', { method: 'POST', headers: { authorization: `Bearer ${token}` } });
console.log(`gated_check: ${R.filter(Boolean).length} of ${R.length} pass`);
process.exit(R.every(Boolean) ? 0 : 1);
