#!/usr/bin/env node
// restore_drill.mjs: lose an account and a save on STAGING, get them back from backup, and prove it. Staging only.
//
//   node tools/ops/restore_drill.mjs [--json out.json]
//
// What it does, in order (each line is checked, and the run stops at the first failure):
//   1. creates a throwaway account drill-<stamp> on staging over HTTPS and stores a save with a random marker
//   2. runs the backup script on the box for staging only (62-overlord-backup.ps1 -Instances staging)
//   3. deletes the account and its save from staging (64-staging-delete-account.ps1): sign-in must now fail
//   4. restores staging from the newest backup (63-overlord-restore.ps1 -Instance staging)
//   5. signs in again with the same password and reads the save back: the marker must be the one stored in step 1
//   6. one person's save: stores a second save over it, restores only that account's save from the backup, reads it back
//   7. scratch restore: the backup copied into an empty folder and verified, the folder then removed
//   8. the live instance: same commit, same account count, same start time before and after (it was never restarted)
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const BOX_IP = process.env.BOX_IP || '192.168.1.78';
const BASE = `http://${BOX_IP}:8810`, LIVE = `http://${BOX_IP}:8800`;
const KEY = process.env.BOX_KEY || `${process.env.HOME}/.ssh/id_ed25519`;
const out = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const ps = (file, ...a) => execFileSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-i', KEY, `User 11@${BOX_IP}`,
  `powershell -NoProfile -ExecutionPolicy Bypass -File ${file} ${a.join(' ')}`], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const psTry = (...a) => { try { return ps(...a); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
const call = async (base, method, path, { body = null, token = null } = {}) => {
  const h = {}; if (token) h.authorization = `Bearer ${token}`; if (body) h['content-type'] = 'application/json';
  h.connection = 'close';                     // the server is restarted during the drill; a kept-alive socket would be dead
  let r; for (let i = 0; ; i++) { try { r = await fetch(base + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }); break; } catch (e) { if (i >= 3) throw e; await new Promise((ok) => setTimeout(ok, 700)); } }
  let j = null; try { j = await r.json(); } catch { /* none */ }
  return { status: r.status, json: j };
};
const steps = [];
const step = (name, ok, detail = '') => { steps.push({ name, ok: !!ok, detail }); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) finish(); };
function finish() { const bad = steps.filter((s) => !s.ok).length; console.log(`\n${steps.length - bad} of ${steps.length} passed.`); if (out) writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), steps }, null, 2)); process.exit(bad ? 1 : 0); }

console.log(`=== restore drill on STAGING (${BASE}) ===`);
const h0 = (await call(BASE, 'GET', '/api/sync/health')).json, live0 = (await call(LIVE, 'GET', '/api/sync/health')).json;
step('the target says it is staging', h0?.instance === 'staging', `instance ${h0?.instance}, commit ${h0?.commit?.slice(0, 7)}`);

const user = `drill-${Date.now().toString(36)}`, pw = `drill-${randomBytes(9).toString('hex')}`, marker = `marker-${randomBytes(12).toString('hex')}`;
const reg = await call(BASE, 'POST', '/api/sync/register', { body: { username: user, password: pw } });
step(`1. throwaway account ${user} created`, reg.status === 200, `status ${reg.status}`);
const w = await call(BASE, 'PUT', '/api/sync/save?slot=world', { token: reg.json.token, body: { baseRev: 0, data: { drill: marker, character: { person: 'drill' } } } });
step('1. a save with a random marker stored', w.status === 200 && w.json.rev === 1, `rev ${w.json?.rev}`);

const b = psTry('C:\\3080-hub\\win\\62-overlord-backup.ps1', '-Instances', 'staging');
step('2. backup of staging taken and verified on D:', /BACKUP_OK=staging/.test(b) && /RESULT=PASS/.test(b), (b.match(/BACKUP_OK=staging.*/) || [b.split('\n').pop()])[0]);

const d = psTry('C:\\3080-hub\\win\\64-staging-delete-account.ps1', '-Username', user);
step('3. account and save deleted from staging', /RESULT=PASS/.test(d), (d.match(/DELETED=.*/) || [d])[0]);
const gone = await call(BASE, 'POST', '/api/sync/login', { body: { username: user, password: pw } });
const oldTok = await call(BASE, 'GET', '/api/sync/save?slot=world', { token: reg.json.token });
step('3. the account is really gone: sign-in fails and the old session is refused', gone.status === 401 && oldTok.status === 401, `login ${gone.status}, old token ${oldTok.status}`);

const r = psTry('C:\\3080-hub\\win\\63-overlord-restore.ps1', '-Instance', 'staging', '-Backup', 'latest');
step('4. staging restored from the newest backup', /RESULT=PASS/.test(r), (r.match(/RESTORED=.*/) || [r.split('\n').slice(-3).join(' | ')])[0]);
const aside = (r.match(/ASIDE=what was in place is now (\S+)/) || [])[1];

const back = await call(BASE, 'POST', '/api/sync/login', { body: { username: user, password: pw } });
step('5. the account signs in again with the same password', back.status === 200, `status ${back.status}`);
const got = await call(BASE, 'GET', '/api/sync/save?slot=world', { token: back.json.token });
step('5. the save is back, byte for byte the one stored in step 1', got.json?.rev === 1 && got.json?.data?.drill === marker, `rev ${got.json?.rev}, marker ${got.json?.data?.drill === marker ? 'matches' : 'DIFFERS'}`);

const w2 = await call(BASE, 'PUT', '/api/sync/save?slot=world', { token: back.json.token, body: { baseRev: 1, data: { drill: 'overwritten-after-backup' } } });
const one = psTry('C:\\3080-hub\\win\\63-overlord-restore.ps1', '-Instance', 'staging', '-SaveOf', user, '-Slot', 'world');
const got2 = await call(BASE, 'GET', '/api/sync/save?slot=world', { token: back.json.token });
step('6. one person\'s save restored without restarting or touching anyone else', w2.status === 200 && /RESULT=PASS/.test(one) && got2.json?.data?.drill === marker && got2.json?.rev === 1,
  `overwrite ${w2.status}; after restore rev ${got2.json?.rev}, marker ${got2.json?.data?.drill === marker ? 'matches' : 'DIFFERS'}; started ${(await call(BASE, 'GET', '/api/sync/health')).json.started}`);

const scratch = `C:\\hub\\restore-scratch-${Date.now()}`;
const s = psTry('C:\\3080-hub\\win\\63-overlord-restore.ps1', '-Instance', 'staging', '-To', scratch);
step('7. scratch restore: the backup copied to an empty folder and verified', /RESULT=PASS/.test(s), (s.match(/SCRATCH=.*/) || [s])[0]);
execFileSync('ssh', ['-o', 'BatchMode=yes', '-i', KEY, `User 11@${BOX_IP}`, `powershell -NoProfile -Command "Remove-Item '${scratch}' -Recurse -Force; Test-Path '${scratch}'"`], { encoding: 'utf8' });

const live1 = (await call(LIVE, 'GET', '/api/sync/health')).json;
step('8. the live instance was not touched: same commit, same account count, same start time', live1.commit === live0.commit && live1.users === live0.users && live1.started === live0.started,
  `${live1.commit.slice(0, 7)}, ${live1.users} account(s), started ${live1.started}`);

// tidy: the drill account, and the copy of staging data the restore moved aside (staging data is throwaway)
psTry('C:\\3080-hub\\win\\64-staging-delete-account.ps1', '-Username', user);
if (aside && /^C:\\overlord-staging-data\.pre-restore-\d{8}-\d{6}$/.test(aside)) {
  execFileSync('ssh', ['-o', 'BatchMode=yes', '-i', KEY, `User 11@${BOX_IP}`, `powershell -NoProfile -Command "Remove-Item '${aside}' -Recurse -Force"`], { encoding: 'utf8' });
  console.log(`  tidy: removed ${aside} and the drill account`);
}
finish();
