// The content set switch (core/contentSet.js): one config, read by every loader.
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { contentSet, CONTENT_SETS, resetContentSetForTests, abs } from '../../core/contentSet.js';
import { loadRubricScenarioAssets, loadSelectedScenarioAssets } from '../../ui/liveSimView.js';

const ROOT = new URL('../../', import.meta.url);
const fake = (cfg) => { const asked = []; const f = async (u) => { asked.push(String(u)); return cfg === undefined ? { ok: false, status: 404, json: async () => null } : { ok: true, status: 200, json: async () => cfg }; }; f.asked = asked; return f; };
afterEach(() => { delete process.env.OVERLORD_CONTENT_SET; resetContentSetForTests(); });

describe('content set switch', () => {
  it('the checkout is set to legacy, so existing checks run unchanged', async () => { expect(JSON.parse(readFileSync(new URL('data/world/pilot.json', ROOT), 'utf8')).contentSet).toBe('legacy'); expect((await contentSet()).id).toBe('legacy'); });
  it('reads data/world/pilot.json through the fetch it is given', async () => { const f = fake({ contentSet: 'pilot-original' }), s = await contentSet(f); expect(s.id).toBe('pilot-original'); expect(f.asked).toHaveLength(1); expect(f.asked[0]).toMatch(/data\/world\/pilot\.json$/); });
  it('a missing config means legacy; an unknown value is an error, never a silent fallback', async () => { expect((await contentSet(fake(undefined))).id).toBe('legacy'); await expect(contentSet(fake({ contentSet: 'pilot' }))).rejects.toThrow(/unknown contentSet/); await expect(contentSet(fake({}))).rejects.toThrow(/unknown contentSet/); });
  it('OVERLORD_CONTENT_SET overrides the file in Node', async () => { process.env.OVERLORD_CONTENT_SET = 'pilot-original'; expect((await contentSet()).id).toBe('pilot-original'); });
  it('no path of the pilot set points into the legacy set, and every pilot path exists', () => { const p = CONTENT_SETS['pilot-original'], all = [p.index, p.chartViewer, p.roomMap, p.figures, ...Object.values(p.cases).flat()];
    for (const q of [...all, p.patients, p.keys, p.scenarioDir]) expect(q).not.toMatch(/mock-or-day|data\/rubrics|crisis-sim\/sim\/scenarios|modelPlanSpecs/);
    for (const q of all) expect(() => readFileSync(new URL(q, ROOT))).not.toThrow(); expect(p.planSpecs).toBeNull(); expect(abs(p.index)).toBe('/data/pilot-original/index.json'); });
  it('the pilot wording never calls a checklist the program\'s, and says it is AI-drafted and awaiting faculty review', () => { const w = CONTENT_SETS['pilot-original'].words; for (const v of Object.values(w)) expect(v).not.toMatch(/program/i); for (const k of ['rubric', 'rubrics', 'rsi', 'steps', 'note']) expect(w[k]).toMatch(/AI-drafted for this project, awaiting faculty review/); });
  it('the Student Workstation and the model plan follow the switch (pilot: pilot chart page, no per-patient plan specs requested)', async () => { process.env.OVERLORD_CONTENT_SET = 'pilot-original'; const m = await import('../../ui/mockOrDay.js?pilot'); expect(m.MOCK_OR_BASE).toBe('/data/pilot-original'); expect(m.MOCK_OR_EHR).toBe('/pilot/chart.html'); expect(m.CONTENT_NOTE).toMatch(/AI-drafted/);
    const plan = await import('../../ui/modelCarePlan.js?pilot'); expect(typeof plan.completeModelPlan).toBe('function'); });
  it('the instructor console refuses to fetch a classic scenario under the pilot set, before any request', async () => { process.env.OVERLORD_CONTENT_SET = 'pilot-original'; const f = fake({});
    await expect(loadRubricScenarioAssets({}, 'standard_iv_healthy_001', f)).rejects.toThrow(/not part of this build/); await expect(loadSelectedScenarioAssets({}, 'rsi_full_stomach_001', f)).rejects.toThrow(/not part of this build/); expect(f.asked).toHaveLength(0); });
});

describe('answer keys come through core/pilotKey.js, and a plan is graded with the key it releases', () => {
  it('every loader of a key goes through pilotKey: the page never builds an answer-keys file address of its own', () => {
    for (const file of ['world/js/cases.js', 'ui/studentWorkflow.js', 'ui/mockOrDay.js']) { const src = readFileSync(new URL(file, ROOT), 'utf8'); expect(src, file).toMatch(/pilotKey\.loadKey\(/); expect(src.split('\n').filter((l) => /answer-keys\/\$\{id\}\.json/.test(l) && !/REAL_FETCH \?/.test(l)), file).toEqual([]); }
    const periop = readFileSync(new URL('world/js/periop.js', ROOT), 'utf8'); expect(periop).toMatch(/keyAfterDecision\(e\.id, \{ choice: rec\.choice, reasons: rec\.reasons/); expect(periop).not.toMatch(/answer-keys/); });
  it('the care plan sheet asks for the key only after a complete plan, and grades with it', async () => {
    const { createCarePlanController, gradeCarePlan } = await import('../../ui/carePlanSheet.js'), key = JSON.parse(readFileSync(new URL('data/pilot-original/answer-keys/p62.json', ROOT), 'utf8')), patient = JSON.parse(readFileSync(new URL('data/pilot-original/patients/p62.json', ROOT), 'utf8'));
    const src = readFileSync(new URL('ui/carePlanSheet.js', ROOT), 'utf8'), at = (t) => src.indexOf(t); expect(at('if (complete && keyAfterPlan)')).toBeGreaterThan(at('const complete = grade.completeness.length === 0;')); expect(at('const verdict = offlinePlanVerdict(grade')).toBeGreaterThan(at('if (complete && keyAfterPlan)'));
    const values = { asa: '2', decision: 'proceed', technique: 'GA with ETT', airwayPlanA: 'DL', prob1_problem: 'hypertension lisinopril', prob1_implication: 'hypotension', prob1_plan: 'vasopressor' };
    const without = gradeCarePlan(values, null, patient), withKey = gradeCarePlan(values, key, patient); expect(without.redFlags).toEqual([]); expect(withKey.redFlags.length).toBe(key.redFlags.length); expect(withKey.possible).toBeGreaterThan(without.possible); expect(typeof createCarePlanController).toBe('function'); });
});
