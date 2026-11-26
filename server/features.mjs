// features.mjs: the three routes the Student Workstation asks for that need something this server may not have, and one
// optional local stand-in for the first of them.
//
//   POST /api/tts            cast voices            never on this server (it has no speech key)
//   POST /api/sim-operator   Booth, the AI reviewer never on this server (it has no model key)
//   POST /api/patient-chat   the AI patient         off by default; optionally a LOCAL model through Ollama
//   GET  /api/features       what is on, so a page can say so and not call what is off
//
// Until 2026-11-23 these three answered 405 with a plain-text body, the pages logged console errors on every question, and
// the interview said nothing about who was answering (docs/pilot/JOURNEY.md D9). Now a route that is off answers 501 with
// JSON that says "not on this server", and a page that has read /api/features does not call it at all.
//
// The local patient (OVERLORD_PATIENT_MODEL=ollama). Off unless that is set. It asks an Ollama server for the patient's
// words and returns them ONLY when they can be tied to the chart the page sent:
//   - the model must return JSON with its answer and the QUOTES it used, copied from the chart facts (one to three)
//   - every quote must be found, word for word, in those facts
//   - every number in the answer must be in a quote or in the question
// Anything else (no quote, a quote that is not in the chart, a number from nowhere, a reply that is not JSON, a model that
// is slow or down) becomes the refusal line or a signal to the page to use its chart-matched answers. So a wrong answer
// from this route is a paraphrase of a real chart line, not an invented fact; it is still a language model, the page labels
// it "AI patient (local model)", and nothing it says is scored. The chart never leaves the two machines: page -> this
// server -> Ollama. Signed-in users only, and rate-limited, because each call costs GPU time.
//
// Zero dependencies. The fetch used to reach Ollama can be passed in, which is how server/features.test.mjs mocks it.

export const REFUSAL = 'I don\'t know. Nobody has told me that, and I don\'t think it is in my chart.';
const MAX_QUESTION = 500, MAX_FACTS = 24000, MAX_REPLY = 600, TIMEOUT_MS = 25000, RATE_WINDOW = 60000, RATE_MAX = 30;

/** What this process was configured with. Nothing here is read from a request. */
export function featuresFromEnv(env = process.env) {
  const on = String(env.OVERLORD_PATIENT_MODEL || '').trim().toLowerCase() === 'ollama';
  return { patientModel: on ? { url: String(env.OVERLORD_OLLAMA_URL || 'http://192.168.1.78:11434').replace(/\/+$/, ''), model: String(env.OVERLORD_OLLAMA_MODEL || 'qwen2.5:7b') } : null };
}

/** A chart object as plain lines of "where: value", which is what the model is shown and what its quote is checked against. */
export function factLines(chart, qa = []) {
  const out = [];
  const walk = (v, path) => {
    if (v === null || v === undefined || v === '') return;
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, typeof x === 'object' && x !== null ? `${path} ${i + 1}` : path)); return; }
    if (typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, path ? `${path} > ${k}` : k); return; }
    out.push(`${path}: ${String(v).replace(/\s+/g, ' ').trim()}`);
  };
  walk(chart, '');
  for (const item of Array.isArray(qa) ? qa : []) if (item && typeof item.response === 'string' && item.response.trim()) out.push(`asked about ${String(item.prompt || '').replace(/\s+/g, ' ').trim()}: ${item.response.replace(/\s+/g, ' ').trim()}`);
  let text = ''; for (const line of out) { if (text.length + line.length + 1 > MAX_FACTS) break; text += line + '\n'; }
  return text;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[‘’]/g, '\'').replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
const numbers = (s) => (String(s || '').match(/\d+(?:[.,]\d+)?/g) || []).map((n) => n.replace(',', '.'));

/** Is this answer tied to the chart? Returns { ok, why }. Pure: this is the whole guarantee, and it is tested directly. */
export function grounded({ answer, quote, quotes, facts, question }) {
  const a = String(answer || '').trim(), list = [].concat(Array.isArray(quotes) ? quotes : [], quote == null ? [] : [quote]).filter((q) => typeof q === 'string' && norm(q).length >= 6).slice(0, 3), f = norm(facts);
  if (!a) return { ok: false, why: 'no answer' };
  if (!list.length) return { ok: false, why: 'no quote from the chart' };
  if (!list.every((q) => f.includes(norm(q)))) return { ok: false, why: 'the quote is not in the chart' };
  const allowed = new Set([...list.flatMap(numbers), ...numbers(question)]);
  const stray = numbers(a).filter((n) => !allowed.has(n));
  if (stray.length) return { ok: false, why: `a number that is not in the quoted chart line: ${stray.join(', ')}` };
  return { ok: true, why: '' };
}

/** The instructions the local model is given. Written for this route; the facts are whatever chart the page sent. */
export function buildPrompt({ patientName, speaker, facts }) {
  const who = speaker && speaker.role && speaker.role !== 'patient' && speaker.name
    ? `${speaker.name}, the ${speaker.relation || 'family member'} of the patient ${patientName || ''}. You answer about the patient`
    : `the patient${patientName ? ', ' + patientName : ''}`;
  return `You are playing ${who} in a practice interview before an operation. A student nurse anesthetist is asking you questions. This is a teaching exercise with a fictional patient.

Rules you must follow exactly:
1. You know ONLY what is written in THE FACTS below. You know nothing else about this patient.
2. If the answer to the question is not written in THE FACTS, do not guess and do not make anything up. Reply with exactly this as your answer: ${REFUSAL}
3. When the answer is in THE FACTS, say it in one or two short sentences, in plain everyday words, the way a person would say it. Do not add any detail, number, date, drug, illness or symptom that is not in the line you are using.
4. Never give medical advice and never explain anesthesia.
5. Reply with JSON only, in this shape: {"answer": "what you say out loud", "quotes": ["exact words copied from a line of THE FACTS that your answer comes from"]}. Give one quote for each line you used, at most three. Every real answer needs at least one quote. Only the refusal has an empty list.

THE FACTS:
${facts}`;
}

/** One reply from Ollama's chat endpoint, parsed. Throws on a transport problem; returns null when the reply is not usable JSON. */
async function askOllama({ url, model, fetchImpl }, messages) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${url}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ model, messages, stream: false, format: 'json', keep_alive: '30m', options: { temperature: 0.2, num_predict: 220 } }) });      // keep_alive: the first question after the model was unloaded took over 25 s in a live trial; later ones under 1 s
    if (!res.ok) throw new Error(`the model server answered ${res.status}`);
    const j = await res.json(), text = j && j.message && typeof j.message.content === 'string' ? j.message.content : '';
    try { const o = JSON.parse(text); return o && typeof o === 'object' ? o : null; } catch { return null; }
  } finally { clearTimeout(timer); }
}

/**
 * The handler for the feature routes. Returns a function (req, res, path, { who, readBody, send }) -> true when it answered.
 * `who` is the signed-in user or null; the caller (overlord-server.mjs) resolves it from the bearer token.
 */
export function createFeatures({ patientModel = null, fetchImpl = globalThis.fetch } = {}) {
  const cfg = patientModel ? { ...patientModel, fetchImpl: patientModel.fetchImpl || fetchImpl } : null, hits = new Map();
  const limited = (userId) => { const now = Date.now(), h = (hits.get(userId) || []).filter((t) => now - t < RATE_WINDOW); if (h.length >= RATE_MAX) { hits.set(userId, h); return true; } h.push(now); hits.set(userId, h); return false; };
  const describe = (who) => ({ ok: true, features: true, tts: false, simOperator: false,
    patientChat: cfg && who ? 'local-model' : false, patientModel: cfg && who ? cfg.model : null,
    note: cfg ? (who ? 'The AI patient is a local language model on this institute\'s server.' : 'The AI patient is a local language model and needs a signed-in account.') : 'No AI patient, no AI reviewer and no cast voices on this server.' });
  const off = (send, res, feature) => send(res, 501, { ok: false, error: 'not on this server', feature, detail: `${feature} needs a service this server does not have. The page uses its built-in fallback.` });

  return async function handle(req, res, path, { who, readBody, send }) {
    if (path === '/api/features') { if (req.method !== 'GET') { send(res, 405, { ok: false, error: 'Method not allowed.' }); return true; } send(res, 200, describe(who)); return true; }
    if (path === '/api/tts') { off(send, res, 'cast voices'); return true; }
    if (path === '/api/sim-operator') { off(send, res, 'the AI reviewer'); return true; }
    if (path !== '/api/patient-chat') return false;
    if (!cfg) { off(send, res, 'the AI patient'); return true; }
    if (req.method !== 'POST') { send(res, 405, { ok: false, error: 'Method not allowed.' }); return true; }
    if (!who) { send(res, 401, { ok: false, error: 'Sign in to talk to the AI patient.' }); return true; }
    if (limited(who.userId)) { send(res, 429, { ok: false, error: 'Too many questions in a minute. Wait a little.' }); return true; }
    let body; try { body = await readBody(req); } catch (e) { send(res, e.code || 400, { ok: false, error: 'Could not read the request.' }); return true; }
    const question = typeof body.question === 'string' ? body.question.trim().slice(0, MAX_QUESTION) : '';
    if (!question) { send(res, 400, { ok: false, error: 'Missing question.' }); return true; }
    const facts = factLines(body.chart, body.qa);
    const label = { source: 'local-model', model: cfg.model, label: 'AI patient (local model)', coversQuestionIds: [] };
    if (!facts.trim()) { send(res, 200, { ok: true, reply: REFUSAL, grounded: false, why: 'no chart was sent', ...label }); return true; }
    // Earlier turns go in as a plain transcript inside the question, not as earlier replies of the model's own: shown its past
    // answers as JSON with no quotes, the model copied the pattern and stopped quoting (seen in a live trial, 2026-11-23).
    const earlier = (Array.isArray(body.history) ? body.history : []).slice(-8).filter((t) => t && typeof t.content === 'string').map((t) => `${t.role === 'patient' ? 'You said' : 'The student asked'}: ${t.content.replace(/\s+/g, ' ').slice(0, 300)}`).join('\n');
    const asked = (earlier ? `Earlier in this interview:\n${earlier}\n\n` : '') + `The student now asks: ${question}`;
    const messages = [{ role: 'system', content: buildPrompt({ patientName: typeof body.patientName === 'string' ? body.patientName.slice(0, 80) : '', speaker: body.speaker, facts }) }, { role: 'user', content: asked }];
    const read = (out) => { const answer = out && typeof out.answer === 'string' ? out.answer.replace(/\s+/g, ' ').trim().slice(0, MAX_REPLY) : ''; return { answer, refused: !!answer && norm(answer) === norm(REFUSAL), g: grounded({ answer, quote: out && out.quote, quotes: out && out.quotes, facts, question }) }; };
    let out, r;
    try {
      out = await askOllama(cfg, messages); r = read(out);
      // One more try when it answered but its quotes do not check out: a small model often has the right line and copies it loosely.
      if (!r.refused && !r.g.ok) { out = await askOllama(cfg, [...messages, { role: 'assistant', content: JSON.stringify(out || {}) }, { role: 'user', content: 'Your quotes must be copied exactly, character for character, from lines of THE FACTS. If no line of THE FACTS answers the question, give the refusal with an empty list. Answer the same question again in the same JSON shape.' }]); r = read(out); }
    } catch (e) { send(res, 200, { ok: false, fallback: true, error: 'The local model did not answer. The page uses its chart-matched answers.', detail: String(e && e.message || e).slice(0, 160) }); return true; }
    const { answer, g } = r;
    if (r.refused) { send(res, 200, { ok: true, reply: REFUSAL, grounded: false, why: 'the model said the chart does not have it', ...label }); return true; }
    const used = out ? [].concat(Array.isArray(out.quotes) ? out.quotes : [], typeof out.quote === 'string' ? [out.quote] : []).filter((q) => typeof q === 'string' && q.trim()).slice(0, 3).map((q) => q.slice(0, 300)) : [];
    send(res, 200, g.ok ? { ok: true, reply: answer, grounded: true, quotes: used, ...label } : { ok: true, reply: REFUSAL, grounded: false, why: g.why, ...label });
    return true;
  };
}
