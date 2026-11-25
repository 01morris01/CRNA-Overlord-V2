// pilot-journey-fixes.test.js: the page-side pieces of the 2026-11-23 journey fixes that need no browser.
//   J4  the workstation's last step when it is opened inside the building
//   J7  the first-visit card's wording, for keys and for thumbs
//   J8  pages ask the server once what it has, do not call what is off, and say who answered
// The patient used here is made up for this file; no mock-OR-day chart or program scenario is read.
import { describe, it, expect, vi } from 'vitest';
import { loadServerFeatures, withSession, interviewKind, reviewKind, UNKNOWN } from '../../ui/serverFeatures.js';
import { createPatientInterview } from '../../ui/patientInterview.js';
import { isEmbedded, lastStepFor, STEPS } from '../../ui/studentWorkflow.js';
import { welcomeHTML, KEYS, TOUCH } from '../../world/js/welcome.js';

const store = (session) => ({ getItem: (k) => (k === 'hemodynamic_overlord_session' && session ? JSON.stringify(session) : null) });
const json = (body, ok = true, status = 200) => ({ ok, status, json: async () => body, blob: async () => new Blob([]) });
function fakeEl() { return { children: [], textContent: '', value: '', hidden: false, className: '', disabled: false, dataset: {}, listeners: {}, addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }, removeEventListener() {}, setAttribute() {}, append(...n) { this.children.push(...n); }, replaceChildren() { this.children = []; }, querySelector() { return null; }, querySelectorAll() { return []; } }; }
function fakeRoot() { const ids = ['live-patient-interview', 'patient-interview-transcript', 'patient-interview-input', 'patient-interview-send', 'patient-interview-mic', 'patient-interview-status']; const byId = Object.fromEntries(ids.map((id) => [id, fakeEl()])); return { byId, getElementById: (id) => byId[id] ?? null, createElement: () => fakeEl() }; }
const GROUNDING = { patientName: 'T. Example', voice: 'patient-female', chart: { allergies: ['Penicillin (hives)'] }, qa: [{ id: 'allergy', prompt: 'allergies to medications', response: 'Penicillin gives me hives.' }] };

describe('J8: what the server has', () => {
  it('asks once with the signed-in token and reads the answer', async () => {
    const fetchImpl = vi.fn(async () => json({ ok: true, features: true, tts: false, simOperator: false, patientChat: 'local-model', patientModel: 'qwen2.5:7b' }));
    const f = await loadServerFeatures({ fetchImpl, storage: store({ userId: 'ana', token: 'tok' }) });
    expect(f).toEqual({ known: true, tts: false, patientChat: 'local-model', simOperator: false, patientModel: 'qwen2.5:7b' });
    expect(fetchImpl).toHaveBeenCalledWith('/api/features', { headers: { authorization: 'Bearer tok' } });
  });
  it('is "unknown" for a server that does not answer the question, so old deployments behave as before', async () => {
    expect(await loadServerFeatures({ fetchImpl: async () => json({}, false, 404), storage: store(null) })).toBe(UNKNOWN);
    expect(await loadServerFeatures({ fetchImpl: async () => { throw new Error('offline'); }, storage: store(null) })).toBe(UNKNOWN);
    expect(await loadServerFeatures({ fetchImpl: async () => json({ hello: 'world' }), storage: store(null) })).toBe(UNKNOWN);
  });
  it('adds the token to this server\'s own routes only', async () => {
    const fetchImpl = vi.fn(async () => json({})), f = withSession(fetchImpl, store({ userId: 'ana', token: 'tok' }));
    await f('/api/patient-chat', { method: 'POST', headers: { 'content-type': 'application/json' } }); await f('/data/x.json');
    expect(fetchImpl.mock.calls[0][1].headers).toEqual({ 'content-type': 'application/json', authorization: 'Bearer tok' });
    expect(fetchImpl.mock.calls[1][1]).toEqual({});
  });
  it('says in words who answers the interview and who graded', () => {
    expect(interviewKind({ known: true, patientChat: 'local-model', tts: false, patientModel: 'qwen2.5:7b' }).text).toMatch(/^AI patient \(local model\)\..*language model running on this institute's own server \(qwen2\.5:7b\).*do not know.*no cast voices/s);
    expect(interviewKind({ known: true, patientChat: false, tts: false }).text).toMatch(/^Chart-matched patient\..*no AI patient on this server/s);
    expect(interviewKind(UNKNOWN).tag).toBe('unknown');
    expect(reviewKind({ simOperator: false }).text).toMatch(/built-in check.*no AI reviewer on this server/);
    expect(reviewKind(UNKNOWN).text).toBe('');
  });

  const speechHost = { speechSynthesis: { cancel() {}, speak() {} }, SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } } };
  it('a server that says it has no AI patient and no voices is never called, and the answer is labelled chart-matched', async () => {
    const root = fakeRoot(), fetchImpl = vi.fn(async () => json({}, false, 501));
    const interview = createPatientInterview({ runner: null, root, fetchImpl, speechHost, features: Promise.resolve({ known: true, tts: false, patientChat: false, simOperator: false }) });
    interview.setGrounding(GROUNDING); await interview.ask('Do you have any allergies to medications?');
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(root.byId['patient-interview-status'].textContent).toBe('Answered by: chart-matched patient (picked from this chart by the words in your question).');
    expect(interview.getTranscript().at(-1).content).toBe('Penicillin gives me hives.');
  });
  it('a local-model answer is used and labelled as one', async () => {
    const root = fakeRoot(), fetchImpl = vi.fn(async (url) => (url === '/api/patient-chat' ? json({ ok: true, reply: 'Yes, penicillin. I get hives.', grounded: true, source: 'local-model', coversQuestionIds: [] }) : json({}, false, 501)));
    const interview = createPatientInterview({ runner: null, root, fetchImpl, speechHost, features: Promise.resolve({ known: true, tts: false, patientChat: 'local-model', simOperator: false }) });
    interview.setGrounding(GROUNDING); await interview.ask('Any allergies?');
    expect(fetchImpl).toHaveBeenCalledTimes(1);      // the patient route; the voice route is known to be off and is not called
    expect(root.byId['patient-interview-status'].textContent).toBe('Answered by: AI patient (local model), from this chart.');
    expect(interview.getTranscript().at(-1).content).toBe('Yes, penicillin. I get hives.');
  });
  it('when the local model does not answer ({ ok: false, fallback: true }) the chart-matched answer is used and labelled', async () => {
    const root = fakeRoot(), fetchImpl = vi.fn(async () => json({ ok: false, fallback: true }));
    const interview = createPatientInterview({ runner: null, root, fetchImpl, speechHost, features: Promise.resolve({ known: true, tts: false, patientChat: 'local-model', simOperator: false }) });
    interview.setGrounding(GROUNDING); await interview.ask('Do you have any allergies to medications?');
    expect(interview.getTranscript().at(-1).content).toBe('Penicillin gives me hives.');
    expect(root.byId['patient-interview-status'].textContent).toMatch(/^Answered by: chart-matched patient/);
  });
  it('with nobody having asked the server, the routes are tried as before', async () => {
    const root = fakeRoot(), fetchImpl = vi.fn(async () => json({}, false, 501));
    const interview = createPatientInterview({ runner: null, root, fetchImpl, speechHost });
    interview.setGrounding(GROUNDING); await interview.ask('Do you have any allergies to medications?');
    expect(fetchImpl.mock.calls.map((c) => c[0])).toEqual(['/api/patient-chat', '/api/tts']);
  });
});

describe('J4: the workstation inside the building', () => {
  it('ends at the grade when it is embedded, and at the operating-room step on its own page', () => {
    expect(lastStepFor(true)).toBe('grade'); expect(lastStepFor(false)).toBe('or'); expect(STEPS.at(-1)).toBe('or');
    const top = {}; top.parent = top;
    expect(isEmbedded(top)).toBe(false); expect(isEmbedded({ parent: {} })).toBe(true);
    expect(isEmbedded({ get parent() { throw new Error('cross-origin'); } })).toBe(true);
  });
});

describe('J7: the first-visit card', () => {
  it('leads with the controls for what the student is holding, keeps the other set one tap away, and offers a patient first', () => {
    const keys = welcomeHTML({ name: 'Ana', touch: false }), thumbs = welcomeHTML({ name: 'Ana', touch: true });
    for (const [k] of KEYS) expect(keys).toContain(`<dt>${k}</dt>`);
    for (const [k] of TOUCH) expect(thumbs).toContain(`<dt>${k}</dt>`);
    expect(keys.indexOf('W A S D')).toBeLessThan(keys.indexOf('<details>')); expect(keys.indexOf('Left thumb')).toBeGreaterThan(keys.indexOf('<details>'));
    expect(thumbs.indexOf('Left thumb')).toBeLessThan(thumbs.indexOf('<details>'));
    expect(keys).toMatch(/Q and R<\/dt><dd>turn left and right without the mouse/); expect(keys).toMatch(/click the picture once/); expect(keys).toMatch(/Esc gives the pointer back/);
    expect(keys.indexOf('data-w="patient"')).toBeLessThan(keys.indexOf('data-w="plinth"'));
    expect(keys).toContain('Welcome, Ana.'); expect(welcomeHTML({ name: '<b>x' })).not.toContain('<b>x');
  });
  it('does not offer a patient when pre-op holding could not be set up', () => {
    expect(welcomeHTML({ hasPatients: false })).not.toContain('data-w="patient"');
  });
});
