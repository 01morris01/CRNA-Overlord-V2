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

describe('answer keys come through one seam (core/answerKeys.js)', () => {
  const mk = (routes) => { const asked = []; const f = async (u, o = {}) => { const url = String(u); asked.push([url, (o.headers || {}).authorization || null]); const hit = Object.entries(routes).find(([k]) => url.includes(k)); const r = hit ? hit[1] : { status: 404 }; return { ok: r.status === 200, status: r.status, json: async () => r.body }; }; f.asked = asked; return f; };
  const withSession = (token, fn) => { const prev = globalThis.localStorage; globalThis.localStorage = { getItem: (k) => (k === 'hemodynamic_overlord_session' && token ? JSON.stringify({ token }) : null) }; return fn().finally(() => { globalThis.localStorage = prev; }); };
  it('a static key is used as it is, and the released route is not asked', async () => { const { loadAnswerKey } = await import('../../core/answerKeys.js'); const f = mk({ '/answer-keys/p61.json': { status: 200, body: { id: 'p61' } } });
    expect(await loadAnswerKey('p61', 'http://x.test/data/pilot-original/answer-keys/p61.json', { fetchImpl: f })).toEqual({ id: 'p61' }); expect(f.asked).toHaveLength(1); });
  it('when the static file is not served, the released route is asked with the session token; not released yet means no key', async () => { const { loadAnswerKey } = await import('../../core/answerKeys.js');
    await withSession('tok-1', async () => { const f = mk({ '/api/pilot/key?patient=p61': { status: 200, body: { ok: true, key: { id: 'p61', status: 'draft' } } } }); expect(await loadAnswerKey('p61', 'http://x.test/data/pilot-original/answer-keys/p61.json', { fetchImpl: f })).toEqual({ id: 'p61', status: 'draft' }); expect(f.asked[1]).toEqual(['http://x.test/api/pilot/key?patient=p61', 'Bearer tok-1']); });
    await withSession('tok-1', async () => { const f = mk({ '/api/pilot/key': { status: 403, body: { ok: false } } }); expect(await loadAnswerKey('p61', 'http://x.test/data/pilot-original/answer-keys/p61.json', { fetchImpl: f })).toBeNull(); });
    await withSession(null, async () => { const f = mk({}); expect(await loadAnswerKey('p61', 'http://x.test/data/pilot-original/answer-keys/p61.json', { fetchImpl: f })).toBeNull(); expect(f.asked).toHaveLength(1); }); });
  it('every loader of a key goes through the seam: no other file names an answer-keys address', () => { for (const file of ['world/js/cases.js', 'ui/studentWorkflow.js', 'ui/mockOrDay.js', 'world/js/periop.js']) { const src = readFileSync(new URL(file, ROOT), 'utf8'); expect(src.match(/getJson\([^)]*answer-keys|J\(`[^`]*keys/g), file).toBeNull(); } expect(readFileSync(new URL('core/answerKeys.js', ROOT), 'utf8')).toMatch(/SEAM: pilot\/ops2/); });
});
