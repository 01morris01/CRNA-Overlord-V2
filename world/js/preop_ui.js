// preop_ui.js: the pre-op assessment sheet at a bay. One patient, four steps in one place: the chart, the interview, the
// assessment the student fills in, and the graded debrief. It is drawn in the institute's own look (world.css: Inter Tight,
// dark glass, one coral signal colour) and lives in this page, so it scrolls inside itself on a phone; nothing opens a new
// window. Its styles are its own file (world/preop.css), loaded when the sheet first opens, so no shared rule is touched.
//
// The interview needs no AI and no server key: the questions are fixed and each answer is a field of this patient's chart
// (preop_core.js). When the server has an AI patient, the Student Workstation's free conversation is offered as a labelled
// extra; on a server without one (the 3080 today, roadmap J8) the sheet says so before the first question.
//
// What is saved: the draft as you work and every submitted attempt, in the world save (state.game.or.preop), which syncs to
// the server like the rest of the save; the submission is also put on the server's record (/api/pilot/plan), which is what
// releases the draft answer key used for the key-based criteria.
import { questionsFor, answer, airwayExam, allergiesOf, gradeAssessment, missing, FORM, MIN_TEXT, SOURCES, REVIEW_LINE, asaText, parseAsa } from './preop_core.js';
import { contentSet } from '../../core/contentSet.js';
import * as pilotKey from '../../core/pilotKey.js';
import { loadServerFeatures } from '../../ui/serverFeatures.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const S = (v) => (v == null ? '' : String(v).trim());
const rowText = (r) => (Array.isArray(r) ? r.map(S).filter(Boolean).join(' · ') : S(r));
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const TABS = [['chart', 'Chart'], ['interview', 'Interview'], ['assess', 'Assessment'], ['debrief', 'Debrief']];
const KIND = { sourced: 'Sourced', assumption: 'Engineering assumption', faculty: 'Needs faculty' };
let styled = null;
function ensureStyle() { if (styled) return styled; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../preop.css', import.meta.url).href; styled = new Promise((ok) => { l.onload = ok; l.onerror = ok; setTimeout(ok, 1500); }); document.head.appendChild(l); return styled; }

/**
 * mountPreop({ world, state, persist, loadChart, label, onClose, openClassic })
 *   label(id)        the patient's display name
 *   onClose(id)      called when the sheet closes (the bay panel reopens)
 *   openClassic(id)  opens the Student Workstation (offered only when the server has an AI patient)
 * Returns { open(id, bay), status(id), last(id), el, isOpen }.
 */
export function mountPreop({ world, state, persist, loadChart, label = (id) => id, entry = () => null, onClose = () => {}, openClassic = null }) {
  const G = (state.game.or ||= {}), P = (G.preop ||= {});
  const features = loadServerFeatures();
  let cur = null, saveT = 0;
  const rec = (id) => (P[id] ||= { draft: null, attempts: [] });
  const last = (id) => { const a = P[id] && P[id].attempts; return a && a.length ? a[a.length - 1] : null; };
  /** started / submitted / percent, the same shape the bays read from the Student Workstation's plan. */
  const status = (id) => { const l = last(id), d = P[id] && P[id].draft; return { started: !!(l || (d && (d.asked && d.asked.length || Object.values(d.form || {}).some((v) => v)))), submitted: !!l, percent: l ? l.percent : null }; };

  const el = document.createElement('section'); el.className = 'pre'; el.id = 'preop'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'preTitle');
  document.body.appendChild(el);
  el.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });      // typing here is not walking, and E is not "use"; Escape goes on to the handler below
  el.addEventListener('keyup', (e) => e.stopPropagation());
  addEventListener('keydown', (e) => { if (cur && e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); close(); } });      // Escape closes the sheet wherever the focus is (a step change re-draws the sheet and drops focus to the page)

  function draft(id) { const r = rec(id); if (!r.draft) r.draft = { form: { ...FORM }, asked: [], examined: false, seen: [], tab: 'chart', t: Date.now() }; r.draft.form = { ...FORM, ...r.draft.form }; return r.draft; }
  const touch = () => { if (!cur) return; cur.d.t = Date.now(); clearTimeout(saveT); saveT = setTimeout(() => persist(), 700); };

  async function open(id, bay = null) {
    await ensureStyle();
    let chart = null; try { chart = await loadChart(id); } catch (e) { chart = null; }
    const l = last(id); let key = null;
    if (l && l.keyUsed) try { const set = await contentSet(); key = await pilotKey.loadKey('/' + set.keys, id); } catch (e) { key = null; }      // reopened after a submission: the key was released then, so the debrief is graded as it was
    const d = draft(id); cur = { id, bay, chart, d, e: entry(id) || {}, key };
    el.hidden = false; document.body.dataset.preop = id; world.pause(); render(d.tab || 'chart');
  }
  function close() { if (!cur) return; const id = cur.id; clearTimeout(saveT); persist(); cur = null; el.hidden = true; el.innerHTML = ''; delete document.body.dataset.preop; world.resume(); onClose(id); }

  // ---------------------------------------------------------------- the frame: head, steps, body, foot
  function render(tab) {
    const { id, chart, d, e } = cur; d.tab = tab; const name = label(id), att = rec(id).attempts;
    const sub = [chart && chart.age || e.age, chart && chart.sex || e.sex, chart && chart.wt_kg ? chart.wt_kg + ' kg' : '', S(chart && chart.case && chart.case.short) || S(e.procedure), [S(e.room || (chart && chart.room)), S(e.time || (chart && chart.time))].filter(Boolean).join(' at ')].filter(Boolean).join(' · ');
    el.innerHTML = `<header class="pre-head"><div class="pre-who"><small>Pre-op holding${cur.bay ? ' · Bay ' + cur.bay : ''}</small><h2 id="preTitle">${esc(name)}</h2><p>${esc(sub)}</p></div>
        <button class="pre-x" data-pre="close" aria-label="Back to the bay">Back to the bay</button>
      <nav class="pre-steps" role="tablist" aria-label="Steps">${TABS.map(([k, t], i) => `<button role="tab" data-tab="${k}" aria-selected="${k === tab}" class="${k === tab ? 'on' : ''}" ${k === 'debrief' && !att.length ? 'disabled' : ''}><i>${i + 1}</i>${t}${k === 'interview' && d.asked.length ? ` <em>${d.asked.length}</em>` : ''}${k === 'debrief' && att.length ? ` <em>${att[att.length - 1].percent ?? '--'}%</em>` : ''}</button>`).join('')}</nav></header>
      <div class="pre-body" data-view="${tab}" tabindex="-1">${chart ? BODY[tab]() : '<p class="pre-note">This patient\'s chart could not be loaded. Close and try again.</p>'}</div>
      <footer class="pre-foot"><p class="pre-state" aria-live="polite"></p><button class="pre-go" data-pre="next"></button></footer>`;
    el.querySelector('[data-pre=close]').onclick = close;
    el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { if (!b.disabled) { render(b.dataset.tab); touch(); } }));
    (WIRE[tab] || (() => {}))(); foot();
  }
  function foot() {
    const { d } = cur, tab = d.tab, go = el.querySelector('[data-pre=next]'), st = el.querySelector('.pre-state'), att = rec(cur.id).attempts;
    if (tab === 'chart') { const n = el.querySelectorAll('.pre-sec').length; st.textContent = `${d.seen.length} of ${n} chart sections opened.`; go.textContent = 'Next: interview'; go.onclick = () => render('interview'); }
    else if (tab === 'interview') { st.textContent = `${d.asked.length} question${d.asked.length === 1 ? '' : 's'} asked · airway ${d.examined ? 'examined' : 'not examined yet'}.`; go.textContent = 'Next: assessment'; go.onclick = () => render('assess'); }
    else if (tab === 'assess') { const m = missing(d.form); st.innerHTML = m.length ? `<b>Still needed:</b> ${esc(m.join('; '))}.` : 'Ready to submit. You can submit again later; every attempt is kept.'; go.textContent = att.length ? 'Submit again for grading' : 'Submit for grading'; go.disabled = !!m.length; go.onclick = submit; }
    else { st.textContent = REVIEW_LINE; go.textContent = 'Back to the bay'; go.onclick = close; }
    if (tab !== 'assess') go.disabled = false;
  }

  // ---------------------------------------------------------------- 1. the chart
  const field = (k, v) => (S(v) ? `<div class="pre-kv"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>` : '');
  const rows = (arr, empty = 'None recorded.') => (list(arr).length ? `<ul class="pre-list">${list(arr).map((r) => `<li>${esc(rowText(r))}</li>`).join('')}</ul>` : `<p class="pre-none">${esc(empty)}</p>`);
  function sections() {
    const c = cur.chart, k = c.case || {}, h = c.history || {}, so = h.social || {}, al = allergiesOf(c), out = [];
    out.push(['case', 'Case', S(k.short || k.procedure), `<dl>${field('Procedure', k.procedure)}${field('Indication', k.indication)}${field('Anesthesia requested', k.anesthesia_requested)}${field('Position', k.position)}${field('Expected duration', k.duration_min ? k.duration_min + ' min' : '')}${field('Surgeon', k.surgeon)}${field('Surgeon\'s notes', k.surgeon_notes)}${field('Booked as', k.add_on ? 'Add-on' : '')}${field('Blood', k.blood)}${field('After surgery', k.dispo)}${field('Height, weight, BMI', [c.ht_cm && c.ht_cm + ' cm', c.wt_kg && c.wt_kg + ' kg', c.bmi && 'BMI ' + c.bmi].filter(Boolean).join(', '))}${field('Language', c.language + (c.interpreter ? ', interpreter needed' : ''))}${field('Code status', c.code_status)}</dl>`]);
    out.push(['allergies', 'Allergies', al.length ? al.map((a) => a.name).join(', ') : 'None recorded', al.length ? `<ul class="pre-list warn">${al.map((a) => `<li><b>${esc(a.name)}</b>${a.reaction ? ': ' + esc(a.reaction) : ''}${a.severity ? ' · ' + esc(a.severity) : ''}</li>`).join('')}</ul>` : '<p class="pre-none">No allergies recorded.</p>']);
    out.push(['history', 'Problems and history', `${list(c.problems).length} problems`, `<h4>Problem list</h4>${rows(c.problems)}<h4>Medical history</h4>${rows(h.pmh)}<h4>Surgical history</h4>${rows(h.psh)}<h4>Social</h4><dl>${Object.entries(so).map(([a, b]) => field(a.charAt(0).toUpperCase() + a.slice(1), b)).join('')}</dl><h4>Family</h4>${rows(h.family)}${S(h.ob) ? `<h4>Obstetric</h4><p>${esc(h.ob)}</p>` : ''}`]);
    out.push(['meds', 'Home medications', `${list(c.home_meds).length} listed`, list(c.home_meds).length ? `<ul class="pre-list">${list(c.home_meds).map((r) => Array.isArray(r) ? `<li><b>${esc(r[0])}</b> · ${esc(r[1])}${r[2] ? ' · for ' + esc(r[2]) : ''}${r[3] ? `<br><span>Last dose ${esc(r[3])}${r[4] ? ' · ' + esc(r[4]) : ''}</span>` : ''}</li>` : `<li>${esc(rowText(r))}</li>`).join('')}</ul>` : '<p class="pre-none">No home medications.</p>']);
    out.push(['mar', 'Given in hospital', `${list(c.mar).length} entries`, `${rows(c.mar, 'Nothing given yet.')}${list(c.discontinued).length ? `<h4>Discontinued</h4>${rows(c.discontinued)}` : ''}`]);
    const V = list(c.vitals), lastV = V[V.length - 1];
    out.push(['vitals', 'Vital signs', lastV ? `BP ${lastV[1]} · HR ${lastV[2]} · SpO2 ${lastV[4]}%` : 'none', V.length ? `<div class="pre-table" role="table"><div role="row" class="th"><span>When</span><span>BP</span><span>HR</span><span>RR</span><span>SpO2</span><span>Temp</span></div>${V.map((r) => `<div role="row"><span>${esc(r[0])}${r[7] ? '<br><i>' + esc(r[7]) + '</i>' : ''}</span><span>${esc(r[1])}</span><span>${esc(r[2])}</span><span>${esc(r[3])}</span><span>${esc(r[4])}</span><span>${esc(r[5])}</span></div>`).join('')}</div>` : '<p class="pre-none">None recorded.</p>']);
    const L = c.labs || {}, cols = list(L.cols), lc = cols[cols.length - 1], ab = lc ? Object.values(lc.vals || {}).filter((v) => Array.isArray(v) && S(v[1])).length : 0;
    out.push(['labs', 'Laboratory', lc ? `${ab} flagged in the latest set` : 'none', lc ? `<p class="pre-fine">Latest set: ${esc(lc.dt)}${lc.comment ? ' · ' + esc(lc.comment) : ''}${cols.length > 1 ? ` · earlier sets: ${cols.slice(0, -1).map((x) => esc(x.dt)).join(', ')}` : ''}</p><div class="pre-labs">${list(L.rows).filter((r) => lc.vals && lc.vals[r.key]).map((r) => { const v = lc.vals[r.key]; return `<div class="${S(v[1]) ? 'flag' : ''}"><span>${esc(r.name || r.key)}</span><b>${esc(v[0])} ${esc(r.unit || '')}${S(v[1]) ? ' <em>' + esc(v[1]) + '</em>' : ''}</b><i>${esc(r.ref || '')}</i></div>`; }).join('')}</div>${list(L.other).length ? `<h4>Other results</h4>${rows(L.other)}` : ''}` : rows(L.other, 'No laboratory results.')]);
    out.push(['studies', 'Imaging and cardiac studies', `${list(c.imaging).length + list(c.cardiology).length} studies`, `<h4>Imaging</h4>${rows(c.imaging)}<h4>Cardiac</h4>${rows(c.cardiology)}`]);
    out.push(['notes', 'Notes', `${list(c.notes).length} notes`, list(c.notes).length ? list(c.notes).map((n) => Array.isArray(n) ? `<article class="pre-noteitem"><h5>${esc(n[1])}</h5><p class="pre-fine">${esc(n[0])} · ${esc(n[2])}${n[3] ? ', ' + esc(n[3]) : ''}</p><p>${esc(n[4])}</p></article>` : `<p>${esc(rowText(n))}</p>`).join('') + (list(c.encounters).length ? `<h4>Earlier encounters</h4>${rows(c.encounters)}` : '') : rows(c.encounters, 'No notes.')]);
    out.push(['orders', 'Orders, consents, blood bank', '', `<h4>Orders</h4>${rows(c.orders)}<h4>Consents</h4>${rows(c.consents)}<h4>Blood bank</h4><dl>${Object.entries(c.blood_bank || {}).map(([a, b]) => field(a.replace(/_/g, ' '), b)).join('')}</dl>${field('Directives', c.directives)}`]);
    return out;
  }
  const BODY = {}, WIRE = {};
  BODY.chart = () => `<p class="pre-lead">Read the chart as if the case is yours. Open each section; the airway exam and the nurse's account are in the interview.</p>
    <div class="pre-secs">${sections().map(([k, t, gist, html]) => `<details class="pre-sec" data-sec="${k}" ${cur.d.seen.includes(k) ? 'data-seen' : ''}><summary><b>${esc(t)}</b><span>${esc(gist)}</span></summary><div class="pre-in">${html}</div></details>`).join('')}</div>
    <p class="pre-fine">${esc(provenance())}</p>`;
  WIRE.chart = () => el.querySelectorAll('.pre-sec').forEach((s) => s.addEventListener('toggle', () => { if (s.open && !cur.d.seen.includes(s.dataset.sec)) { cur.d.seen.push(s.dataset.sec); s.dataset.seen = ''; touch(); foot(); } }));
  const provenance = () => { const p = cur.chart && cur.chart.provenance; return p ? `Fictional patient. ${S(p.author)}${p.reviewStatus ? ' · ' + S(p.reviewStatus).replace(/-/g, ' ') : ''}. Not for clinical use.` : 'Fictional patient from the mock OR day. Not for clinical use.'; };

  // ---------------------------------------------------------------- 2. the interview
  const turnHTML = (id) => { if (id === '__exam') { const x = airwayExam(cur.chart); return `<li class="pre-turn exam"><b>Airway exam</b>${x ? `<dl>${x.rows.map(([a, b]) => field(a, b)).join('')}</dl><p class="pre-from">From the chart: the airway exam recorded${x.examined ? ' at ' + esc(x.examined) : ''}. This build shows the recorded findings as what you found.</p>` : '<p>No airway exam is recorded in this chart.</p>'}</li>`; }
    const a = answer(cur.chart, id); return a ? `<li class="pre-turn ${a.who}${a.empty ? ' empty' : ''}"><p class="pre-q">${esc(a.ask)}</p><b>${esc(a.speaker)}</b><p>${esc(a.text)}</p><p class="pre-from">From the chart: ${esc(a.from)}</p></li>` : ''; };
  BODY.interview = () => { const qs = questionsFor(cur.chart), d = cur.d, pname = esc(answer(cur.chart, 'allergies').speaker);
    const btn = (q) => `<button class="pre-ask${d.asked.includes(q.id) ? ' done' : ''}" data-q="${q.id}"><span>${esc(q.ask)}</span>${d.asked.includes(q.id) ? '<i>asked</i>' : ''}</button>`;
    return `<p class="pre-ai" data-ai="checking">Checking whether this server has an AI patient.</p>
    <div class="pre-iv"><div class="pre-qs"><h3>Ask ${pname}</h3>${qs.filter((q) => q.who === 'patient').map(btn).join('')}
      <h3>Ask the pre-op nurse</h3>${qs.filter((q) => q.who === 'nurse').map(btn).join('')}
      <h3>Examine</h3><button class="pre-ask${d.examined ? ' done' : ''}" data-q="__exam"><span>Examine the airway: mouth opening, Mallampati, thyromental distance, neck, teeth</span>${d.examined ? '<i>done</i>' : ''}</button></div>
    <div class="pre-log"><h3>What you have heard</h3><ol class="pre-turns" reversed>${[...d.asked].reverse().map(turnHTML).join('') || '<li class="pre-none">Nothing asked yet. Each answer is taken word for word from this patient\'s chart.</li>'}</ol></div></div>`; };
  WIRE.interview = () => {
    features.then((f) => { const x = el.querySelector('.pre-ai'); if (!x || !cur) return; const ai = f.patientChat === 'local-model' || f.patientChat === 'cloud';
      x.dataset.ai = ai ? 'on' : 'off';
      x.innerHTML = ai && openClassic ? `<b>Extra: an AI patient is on this server.</b> The scripted questions below are what is graded. For a free conversation, <button class="pre-link" data-pre="ai">open the AI interview</button> (it is written by a language model shown only this chart, and can phrase things wrongly).`
        : `<b>Scripted interview.</b> Free conversation with an AI patient is off on this server: it needs server-side keys that are not set up (roadmap J8). Each question below is answered word for word from this patient's chart, so nothing is made up; a question the chart cannot answer says so.`;
      const b = x.querySelector('[data-pre=ai]'); if (b) b.onclick = () => { const id = cur.id; close(); openClassic(id); }; });
    el.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => { const q = b.dataset.q, d = cur.d;
      if (q === '__exam') d.examined = true;
      d.asked = d.asked.filter((x) => x !== q).concat(q); touch(); const keep = [...el.querySelectorAll('.pre-body, .pre-qs')].map((x) => x.scrollTop); render('interview'); [...el.querySelectorAll('.pre-body, .pre-qs')].forEach((x, i) => (x.scrollTop = keep[i] || 0));
      const top = el.querySelector('.pre-turns li'); if (top) { top.classList.add('new'); top.scrollIntoView({ block: 'nearest' }); } }));
  };

  // ---------------------------------------------------------------- 3. the assessment
  const seg = (name, opts, val) => `<div class="pre-seg" role="radiogroup" aria-label="${esc(name)}">${opts.map(([v, t]) => `<button type="button" role="radio" aria-checked="${val === v}" class="${val === v ? 'on' : ''}" data-f="${name}" data-v="${esc(v)}">${esc(t)}</button>`).join('')}</div>`;
  BODY.assess = () => { const f = cur.d.form, a = parseAsa(f.asa);
    return `<p class="pre-lead">Write what you found and what you will do. It is graded when you submit, against this patient's chart and the draft answer key; the debrief shows every criterion.</p>
    <form class="pre-form" onsubmit="return false">
      <fieldset><legend>From the chart and the interview</legend>
        <label><span>Allergies and reactions</span><input name="allergies" value="${esc(f.allergies)}" placeholder="e.g. none known, or drug: reaction" autocomplete="off"></label>
        <div class="pre-two"><label><span>Last solid food (date and time)</span><input name="npoSolids" value="${esc(f.npoSolids)}" placeholder="date, 24-hour time" autocomplete="off"></label>
        <label><span>Last clear liquid (date and time)</span><input name="npoClears" value="${esc(f.npoClears)}" placeholder="date, 24-hour time" autocomplete="off"></label></div></fieldset>
      <fieldset><legend>Airway</legend>
        <span class="pre-lab">Mallampati class</span>${seg('mallampati', [['I', 'I'], ['II', 'II'], ['III', 'III'], ['IV', 'IV']], f.mallampati)}
        <span class="pre-lab">Difficult airway anticipated?</span>${seg('anticipated', [['No', 'No'], ['Possible', 'Possible'], ['Yes', 'Yes']], f.anticipated)}
        <label><span>Airway notes (optional)</span><textarea name="airwayNotes" rows="2" placeholder="What makes it easier or harder, and what you will have ready">${esc(f.airwayNotes)}</textarea></label></fieldset>
      <fieldset><legend>ASA physical status</legend>
        ${seg('asa', ['I', 'II', 'III', 'IV', 'V', 'VI'].map((x) => [x, x]), a ? asaText({ n: a.n, e: false }) : '')}
        <button type="button" class="pre-toggle${f.asaE ? ' on' : ''}" data-f="asaE" aria-pressed="${!!f.asaE}">E: emergency</button>
        <p class="pre-fine">ASA Physical Status Classification System: I healthy; II mild systemic disease; III severe systemic disease; IV severe systemic disease that is a constant threat to life; V moribund, not expected to survive without the operation; VI declared brain-dead organ donor. E marks an emergency. (Class names as commonly published; the current statement's text was not re-read for this build: faculty to confirm.)</p></fieldset>
      <fieldset><legend>Risks you found</legend><label><span>What in this patient changes the anesthetic, and why (at least ${MIN_TEXT} characters)</span><textarea name="risks" rows="4" placeholder="One per line: the finding, where you saw it, why it matters">${esc(f.risks)}</textarea></label></fieldset>
      <fieldset><legend>Your plan</legend><label><span>Technique, induction, airway, monitoring, nausea and pain, where they go after (at least ${MIN_TEXT} characters)</span><textarea name="plan" rows="5">${esc(f.plan)}</textarea></label></fieldset>
    </form>`; };
  WIRE.assess = () => {
    const F = cur.d.form;
    el.querySelectorAll('.pre-form input, .pre-form textarea').forEach((x) => (x.oninput = () => { F[x.name] = x.value; touch(); foot(); }));
    el.querySelectorAll('.pre-form [data-f]').forEach((b) => (b.onclick = () => { const k = b.dataset.f;
      if (k === 'asaE') { F.asaE = !F.asaE; b.classList.toggle('on', F.asaE); b.setAttribute('aria-pressed', String(F.asaE)); const a = parseAsa(F.asa); if (a) F.asa = asaText({ n: a.n, e: F.asaE }); }
      else { const v = b.dataset.v; F[k] = k === 'asa' ? asaText({ n: parseAsa(v).n, e: !!F.asaE }) : v; b.parentElement.querySelectorAll('button').forEach((y) => { y.classList.toggle('on', y === b); y.setAttribute('aria-checked', String(y === b)); }); }
      touch(); foot(); }));
  };
  async function submit() {
    const { id, d, chart } = cur; if (missing(d.form).length) return foot();
    const go = el.querySelector('[data-pre=next]'); go.disabled = true; go.textContent = 'Grading…';
    const form = { ...d.form }, payload = { kind: 'preop-assessment', form, asked: [...d.asked], examined: !!d.examined, at: new Date().toISOString() };
    let key = null; try { const set = await contentSet(); key = set.id === 'pilot-original' ? await pilotKey.keyAfterPlan('/' + set.keys, id, payload, 'plan') : await pilotKey.loadKey('/' + set.keys, id); } catch (e) { key = null; }      // pilot set: the server keeps the submission, which releases the key for this student; other sets read the key as a file      // the server keeps the submission; that releases the draft key for this student and patient
    if (!cur || cur.id !== id) return;
    const g = gradeAssessment({ chart, key, form, asked: d.asked, examined: d.examined });
    rec(id).attempts.push({ t: Date.now(), form, asked: [...d.asked], examined: !!d.examined, earned: g.earned, possible: g.possible, percent: g.percent, keyUsed: g.keyUsed,
      criteria: g.criteria.map((c) => ({ id: c.id, graded: c.graded, items: c.items.map((i) => [i.label.slice(0, 120), i.earned, i.points]) })) });
    if (rec(id).attempts.length > 12) rec(id).attempts.shift();
    cur.key = key; cur.grade = g; persist(); render('debrief');
  }

  // ---------------------------------------------------------------- 4. the debrief
  BODY.debrief = () => { const att = rec(cur.id).attempts, l = att[att.length - 1]; if (!l) return '<p class="pre-none">Submit the assessment first.</p>';
    let g = cur.grade && cur.grade.percent === l.percent ? cur.grade : gradeAssessment({ chart: cur.chart, key: cur.key, form: l.form, asked: l.asked, examined: l.examined });
    if (g.percent !== l.percent) g = { ...g, earned: l.earned, possible: l.possible, percent: l.percent, keyUsed: l.keyUsed, stale: true };      // the key could not be fetched again: the recorded score stands, the lines below are what can be shown without it
    const used = [], num = (k) => { if (!used.includes(k)) used.push(k); return used.indexOf(k) + 1; };
    const crit = g.criteria.map((c) => { const e = c.items.reduce((s, i) => s + i.earned, 0), p = c.items.reduce((s, i) => s + i.points, 0);
      return `<article class="pre-crit${c.graded ? '' : ' off'}" data-crit="${c.id}"><header><h4>${esc(c.title)}</h4><b>${c.graded ? `${Math.round(e * 10) / 10} / ${p}` : 'not graded'}</b></header>
        <ul class="pre-basis">${c.basis.map((b) => `<li data-kind="${b.kind}"><i>${KIND[b.kind]}</i>${esc(b.text)}${b.src ? ` <span class="pre-ref">(source ${num(b.src)})</span>` : ''}</li>`).join('')}</ul>
        ${c.graded ? `<ul class="pre-items">${c.items.map((i) => `<li data-found="${i.found}"><i>${i.found === 'found' ? 'Found' : i.found === 'partly' ? 'Partly' : 'Missed'}</i><span>${esc(i.label)}${i.detail ? `<small>${esc(i.detail)}</small>` : ''}</span><b>${i.earned}/${i.points}</b></li>`).join('')}</ul>` : `<p class="pre-none">${esc(c.why)}</p>`}</article>`; }).join('');
    return `<div class="pre-score"><p><b>${g.earned} of ${g.possible} points</b>${g.percent != null ? ` · ${g.percent}%` : ''}</p><p class="pre-fine">${esc(REVIEW_LINE)} Graded against this patient's chart${g.keyUsed ? ' and the draft answer key, which the server released when your assessment went on record (AI-drafted, unreviewed)' : '; the draft answer key was not available, so the criteria that need it are not graded'}. ${g.stale ? ' The draft key could not be fetched again just now, so the criteria that need it show as not graded below; the score above is the one recorded at submission.' : ''} Attempt ${att.length}${att.length > 1 ? `; earlier: ${att.slice(0, -1).map((a) => (a.percent ?? '--') + '%').join(', ')}` : ''}.</p></div>
      ${crit}
      <section class="pre-src"><h3>Sources</h3><ol>${used.map((k) => `<li id="src-${k}">${esc(SOURCES[k].cite)}<small>${esc(SOURCES[k].checked)}</small><a class="pre-srclink" href="${esc(SOURCES[k].url)}" target="_blank" rel="noopener">Open the source</a></li>`).join('')}</ol>
      <p class="pre-fine">Labels: <b>Sourced</b>, the reason for the criterion is in the cited document; <b>Engineering assumption</b>, a rule this build made; <b>Needs faculty</b>, a judgment a faculty reviewer must confirm. Nothing here has been reviewed by faculty.</p></section>`; };
  WIRE.debrief = () => {};

  return { open, close, status, last, el, get isOpen() { return !!cur; }, get current() { return cur && cur.id; } };
}
