// make_old_save.mjs: writes tools/fixtures/world-save-pre-wardrobe.json, a world save produced by the code as it was
// BEFORE the wardrobe and program rules existed, so the migration is tested against what that code really wrote.
//   node tools/make_old_save.mjs [COMMIT]        COMMIT defaults to 39ea409 (overlord/integration before the merge)
// It checks the old world/js/save.js and core/ out of git into a temporary folder, runs them with a stand-in for the
// browser's storage, and plays a returning learner through the old code's own functions: load(), grant(),
// recordAttempt() and save(). Operating-room attempts are pushed in the shape world/js/periop.js finish() writes.
// Times are fixed so the file is the same on every run.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), COMMIT = process.argv[2] || '39ea409', dir = mkdtempSync(join(tmpdir(), 'overlord-old-save-'));
for (const f of ['world/js/save.js', 'core/auth.js', 'core/sync.js']) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), execFileSync('git', ['-C', ROOT, 'show', `${COMMIT}:${f}`])); }
writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
const store = new Map(); globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
const T0 = Date.UTC(2026, 9, 20, 15, 0, 0), DAY = 86400000; let now = T0; const realNow = Date.now; Date.now = () => now;
localStorage.setItem('hemodynamic_overlord_session', JSON.stringify({ userId: 'returning', displayName: 'Returning' }));
const S = await import(pathToFileURL(join(dir, 'world/js/save.js')).href);
if (/wardrobe/.test(execFileSync('git', ['-C', ROOT, 'show', `${COMMIT}:world/js/save.js`]).toString())) throw new Error(`${COMMIT} already has the wardrobe: pick an older commit`);

const s = S.load(); s.visits = 14; s.character = { name: 'Returning', person: 'scrubs', colour: 'teal' }; s.game.filmDone = true; s.game.lessonDone = true; s.game.progress = { sawStudio: true, regionalDone: true, sawPreop: true }; s.game.notes = { 'plexus:musculocutaneous': 'pierces coracobrachialis' };
now = T0 + 1 * DAY; S.grant(s, 'plexus-specimen', 'identified the plexus without labels, 7 of 8');
for (let i = 0; i < 8; i++) S.recordAttempt(s, { objective: 'plexus.identify', outline: 'II.A', item: 'plexus:' + i, evidence: 'identified', correct: i !== 3, confidence: 3, ms: 4200 + i * 100, where: 'gallery' });
now = T0 + 2 * DAY; S.grant(s, 'regional-patch', 'completed the regional series'); S.grant(s, 'case:interscalene-shoulder', 'completed and explained the case');
now = T0 + 3 * DAY; S.grant(s, 'airway-sections', 'identified the airway and neck without labels, 7 of 8');
const attempt = (kind, more = {}) => ({ t: now, kind, co2: 'stores', minutes: 22, induction: kind === 'emergence' ? null : 96, inductionPass: kind === 'emergence' ? null : true, emergence: 94, emergencePass: true, unplanned: false, steps: 'memory', rubricOpened: false, ended: 'handover', lowestSpo2: 97, attempts: 1, room: 'or', decision: null, positions: [], ...more });
const or = (s.game.or = { cases: {}, seq: {}, co2: 'stores', bays: ['p51', 'p52', 'p05', 'p54'], inOR: null });
now = T0 + 5 * DAY; or.cases.p51 = { attempts: [attempt('standard', { steps: 'list', induction: 92 }), attempt('standard', { t: now + 3600000 })] };
now = T0 + 6 * DAY; or.cases.p52 = { attempts: [attempt('rsi')] };
now = T0 + 7 * DAY; or.cases.p54 = { attempts: [attempt('emergence')] };
['p05', 'p08', 'p12', 'p17'].forEach((id, i) => { now = T0 + (9 + i) * DAY; or.cases[id] = { attempts: [attempt(i === 2 ? 'rsi' : 'standard', { steps: 'list' })] };
  S.recordAttempt(s, { objective: 'or.induction', item: id + ':induction', evidence: 'applied', correct: true, picked: '96%', assist: 'labels', ms: 600000, where: 'or' }); });
now = T0 + 12 * DAY + 5000; or.cases.p21 = { attempts: [attempt('standard', { steps: 'list', ended: 'stopped early', induction: null, inductionPass: null, emergence: null, emergencePass: null })] };
S.save(s); Date.now = realNow;
const raw = JSON.parse(localStorage.getItem(S.key()));
const out = join(ROOT, 'tools/fixtures/world-save-pre-wardrobe.json'); mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(raw, null, 1) + '\n'); rmSync(dir, { recursive: true, force: true });
console.log(`wrote ${out} from ${COMMIT}: v${raw.v}, ${raw.game.collection.length} collection items, ${Object.keys(raw.game.or.cases).length} patients with cases, ${raw.learning.attempts.length} answers; wardrobe ${raw.game.wardrobe}, program ${raw.game.program}`);
