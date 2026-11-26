// features.test.mjs: the three feature routes on the game server, and the optional local AI patient with Ollama mocked.
// Run: node --test server/features.test.mjs       Roadmap J8 (docs/pilot/JOURNEY.md D9).
//
// The chart used here is made up for this file. No mock-OR-day chart is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from './overlord-server.mjs';
import { grounded, factLines, buildPrompt, featuresFromEnv, REFUSAL } from './features.mjs';

const CHART = { patient: { name: 'T. Example', age: '44 y' }, allergies: ['Penicillin (hives)'], npo: 'Last solid food at 2100 last night; water at 0500', medications: [{ name: 'Lisinopril 10 mg daily', lastDose: 'yesterday morning' }], history: { anesthesia: 'Nausea after a knee operation in 2019' } };
const QA = [{ id: 'q1', prompt: 'family problems with anesthesia', response: 'None that I know of.' }];

async function withServer(features, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'overlord-features-'));
  const srv = start({ port: 0, httpsPort: 0, data: dir, cert: null, key: null, features });
  await new Promise((r) => srv.servers[0].once('listening', r));
  const base = `http://127.0.0.1:${srv.servers[0].address().port}`;
  const call = async (path, { method = 'GET', token = null, body = null } = {}) => { const r = await fetch(base + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, type: r.headers.get('content-type') || '', json: await r.json().catch(() => null) }; };
  const token = (await call('/api/sync/register', { method: 'POST', body: { username: 'student', password: 'pw-12345' } })).json.token;
  try { await fn({ call, token, base }); } finally { await srv.close(); rmSync(dir, { recursive: true, force: true }); }
}
/** A stand-in for Ollama's /api/chat: answers with whatever the test queued, and records what it was sent. */
function mockOllama(replies) {
  const seen = [];
  const fetchImpl = async (url, opts) => { const body = JSON.parse(opts.body); seen.push({ url, body }); const next = replies.shift(); if (next instanceof Error) throw next; if (next && next.status) return { ok: false, status: next.status, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ message: { role: 'assistant', content: typeof next === 'string' ? next : JSON.stringify(next) } }) }; };
  return { fetchImpl, seen };
}
const local = (m) => ({ patientModel: { url: 'http://ollama.invalid:11434', model: 'qwen2.5:7b', fetchImpl: m.fetchImpl } });
const ask = (call, token, question, extra = {}) => call('/api/patient-chat', { method: 'POST', token, body: { patientName: 'T. Example', chart: CHART, qa: QA, history: [], question, ...extra } });

test('off by default: the environment turns nothing on', () => {
  assert.equal(featuresFromEnv({}).patientModel, null);
  assert.deepEqual(featuresFromEnv({ OVERLORD_PATIENT_MODEL: 'ollama' }).patientModel, { url: 'http://192.168.1.78:11434', model: 'qwen2.5:7b' });
  assert.deepEqual(featuresFromEnv({ OVERLORD_PATIENT_MODEL: 'ollama', OVERLORD_OLLAMA_URL: 'http://127.0.0.1:11434/', OVERLORD_OLLAMA_MODEL: 'x' }).patientModel, { url: 'http://127.0.0.1:11434', model: 'x' });
});

test('with nothing configured the three routes answer JSON 501 "not on this server", and /api/features says all three are off', async () => {
  await withServer(null, async ({ call, token }) => {
    for (const path of ['/api/tts', '/api/patient-chat', '/api/sim-operator']) {
      for (const who of [null, token]) { const r = await call(path, { method: 'POST', token: who, body: { text: 'hello', question: 'hello' } });
        assert.equal(r.status, 501, path); assert.match(r.type, /application\/json/, path); assert.equal(r.json.error, 'not on this server', path); assert.equal(r.json.ok, false, path); }
    }
    const f = await call('/api/features', { token });
    assert.equal(f.status, 200); assert.deepEqual({ tts: f.json.tts, patientChat: f.json.patientChat, simOperator: f.json.simOperator, features: f.json.features }, { tts: false, patientChat: false, simOperator: false, features: true });
  });
});

test('the local patient is offered only to a signed-in user; the other two stay off', async () => {
  const m = mockOllama([]);
  await withServer(local(m), async ({ call, token }) => {
    assert.equal((await call('/api/features')).json.patientChat, false);
    const f = (await call('/api/features', { token })).json; assert.equal(f.patientChat, 'local-model'); assert.equal(f.patientModel, 'qwen2.5:7b'); assert.equal(f.tts, false); assert.equal(f.simOperator, false);
    assert.equal((await ask(call, null, 'Any allergies?')).status, 401);
    assert.equal((await call('/api/tts', { method: 'POST', token, body: { text: 'x' } })).status, 501);
    assert.equal(m.seen.length, 0, 'nothing reached the model');
  });
});

test('an answer tied to a chart line is returned, labelled as the local model', async () => {
  const m = mockOllama([{ answer: 'Yes, penicillin gives me hives.', quote: 'Penicillin (hives)' }]);
  await withServer(local(m), async ({ call, token }) => {
    const r = await ask(call, token, 'Do you have any allergies to medications?');
    assert.equal(r.status, 200); assert.equal(r.json.reply, 'Yes, penicillin gives me hives.'); assert.equal(r.json.grounded, true);
    assert.equal(r.json.source, 'local-model'); assert.equal(r.json.label, 'AI patient (local model)'); assert.equal(r.json.model, 'qwen2.5:7b'); assert.deepEqual(r.json.coversQuestionIds, []);
    const sent = m.seen[0]; assert.equal(sent.url, 'http://ollama.invalid:11434/api/chat'); assert.equal(sent.body.model, 'qwen2.5:7b'); assert.equal(sent.body.stream, false); assert.equal(sent.body.format, 'json');
    const sys = sent.body.messages[0].content; assert.ok(sys.includes('allergies: Penicillin (hives)'), 'the chart facts are in the prompt'); assert.ok(sys.includes(REFUSAL), 'the refusal line is in the prompt'); assert.ok(sys.includes('asked about family problems with anesthesia: None that I know of.'));
    assert.equal(sent.body.messages.at(-1).content, 'The student now asks: Do you have any allergies to medications?');
    assert.equal(sent.body.messages.length, 2, 'the system instructions and one question');
  });
});

test('anything that cannot be tied to the chart becomes the refusal: no quote, a quote that is not in the chart, a number from nowhere, not JSON, the model\'s own refusal', async () => {
  const cases = [
    [{ answer: 'I had my appendix out as a child.', quote: '' }, 'no quote from the chart'],
    [{ answer: 'I am allergic to latex.', quote: 'Latex (rash)' }, 'the quote is not in the chart'],
    [{ answer: 'I take 40 milligrams of lisinopril.', quote: 'Lisinopril 10 mg daily' }, 'a number that is not in the quoted chart line: 40'],
    ['I think I might have diabetes, honestly.', 'no answer'],
    [{ answer: REFUSAL, quote: '' }, 'the model said the chart does not have it'],
  ];
  const m = mockOllama(cases.flatMap(([reply]) => (reply.answer === REFUSAL ? [reply] : [reply, reply])));      // an answer that does not check out is asked for once more, then refused
  await withServer(local(m), async ({ call, token }) => {
    for (const [, why] of cases) { const r = await ask(call, token, 'Tell me about your health.'); assert.equal(r.status, 200); assert.equal(r.json.reply, REFUSAL, why); assert.equal(r.json.grounded, false, why); assert.equal(r.json.why, why); assert.equal(r.json.label, 'AI patient (local model)'); }
    assert.equal(m.seen.length, 9, 'four answers asked for twice, one refusal asked for once');
  });
  // and a second try that does check out is used
  const m2 = mockOllama([{ answer: 'Penicillin, I get hives.', quotes: ['penicillin causes hives'] }, { answer: 'Penicillin, I get hives.', quotes: ['Penicillin (hives)'] }]);
  await withServer(local(m2), async ({ call, token }) => { const r = await ask(call, token, 'Any allergies?'); assert.equal(r.json.grounded, true); assert.equal(r.json.reply, 'Penicillin, I get hives.'); assert.match(m2.seen[1].body.messages.at(-1).content, /copied exactly/); });
});

test('a model that is down or slow does not break the interview: the page is told to use its chart-matched answers', async () => {
  const m = mockOllama([new Error('connect ECONNREFUSED'), { status: 500 }]);
  await withServer(local(m), async ({ call, token }) => {
    for (let i = 0; i < 2; i++) { const r = await ask(call, token, 'Any allergies?'); assert.equal(r.status, 200); assert.equal(r.json.ok, false); assert.equal(r.json.fallback, true); assert.equal(r.json.reply, undefined); }
  });
});

test('questions are limited per user per minute, and an empty question or an empty chart never reaches the model', async () => {
  const m = mockOllama(Array.from({ length: 40 }, () => ({ answer: 'Water at five this morning.', quote: 'water at 0500' })));
  await withServer(local(m), async ({ call, token }) => {
    assert.equal((await ask(call, token, '   ')).status, 400);
    const none = await call('/api/patient-chat', { method: 'POST', token, body: { question: 'Any allergies?', chart: {} } }); assert.equal(none.json.reply, REFUSAL); assert.equal(m.seen.length, 0);
    let ok = 0, limited = 0; for (let i = 0; i < 34; i++) { const r = await ask(call, token, 'When did you last drink?'); if (r.status === 200) ok++; else if (r.status === 429) limited++; }
    assert.equal(ok, 28, '30 a minute, two already used above'); assert.equal(limited, 6);
  });
});

test('the grounding rule itself', () => {
  const facts = factLines(CHART, QA);
  assert.ok(facts.includes('npo: Last solid food at 2100 last night; water at 0500'));
  assert.ok(facts.includes('medications 1 > name: Lisinopril 10 mg daily'));
  assert.equal(grounded({ answer: 'I ate at 2100 and had water at 0500.', quote: 'last solid food at 2100 last night; water at 0500', facts, question: '' }).ok, true, 'case and spacing do not matter');
  assert.equal(grounded({ answer: 'I ate at 2100.', quote: 'Last solid food at 2200', facts, question: '' }).ok, false);
  assert.equal(grounded({ answer: 'About 6 hours ago.', quote: 'Last solid food at 2100 last night', facts, question: 'Was it more than 6 hours ago?' }).ok, true, 'a number the student said may be repeated');
  assert.equal(grounded({ answer: 'About 8 hours ago.', quote: 'Last solid food at 2100 last night', facts, question: 'When?' }).ok, false);
  assert.equal(grounded({ answer: 'Yes.', quote: 'mg', facts, question: '' }).ok, false, 'a quote too short to mean anything');
  assert.equal(grounded({ answer: 'Lisinopril 10 mg every day, and I had water at 0500.', quotes: ['Lisinopril 10 mg daily', 'water at 0500'], facts, question: '' }).ok, true, 'an answer may rest on more than one line');
  assert.equal(grounded({ answer: 'Lisinopril and metformin.', quotes: ['Lisinopril 10 mg daily', 'Metformin 500 mg'], facts, question: '' }).ok, false, 'every quote has to be in the chart');
  assert.ok(buildPrompt({ patientName: 'T. Example', speaker: null, facts }).includes('THE FACTS:\n' + facts));
});
