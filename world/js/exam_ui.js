// exam_ui.js: the screen for the in-game practice exam. The rules are in exam.js and program.js; this file only shows
// them. Every screen carries the same line: this is an exam of this app's own questions, not a real examination.
//
// The flow: the gate (who may sit, and which form this build offers) -> the rules -> one question at a time, with no
// feedback -> a check before submitting -> the score against the pass mark -> the breakdown by objective -> review with
// rationales and references. The sitting is saved with the account after every answer, so leaving is always safe.
import { loadBank, pickForm, startSitting, sittingProblem, voidSitting, answer, setCursor, submitSitting, reviewOf, recordScored, adoptSitting, practiceOf, unanswered, sittingLength, EXAM_POLICY, DEMO_LABEL } from './exam.js';
import { statusRemote, startRemote, submitRemote, withdrawRemote, reviewRemote, practiceRemote } from './exam_remote.js';      // where the answers are held by the server, it scores the sitting
import { maySit, markSeen, EXAM_NAME, EXAM_DISCLAIMER, UNLOCKS, OWNER_TO_CONFIRM } from './program.js';
import { NCE } from './wardrobe.js';
import { sfx } from './audio.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const dayTime = (t) => (t ? new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const DATA = new URL('../../data/', import.meta.url);
const getJSON = async (url) => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); };
/** The build's pilot flags. On a local development server a git-ignored data/world/pilot.local.json may override them. */
export async function loadFlags() {
  let flags = { allowDemoExam: false }; try { flags = { ...flags, ...(await getJSON(new URL('world/pilot.json', DATA))) }; } catch (e) { /* no flags file: nothing is switched on */ }
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) try { flags = { ...flags, ...(await getJSON(new URL('world/pilot.local.json', DATA))) }; } catch (e) { /* no local override */ }
  return { allowDemoExam: flags.allowDemoExam === true };
}

export function mountExam({ state, persist, world, onClose }) {
  let bank = null, flags = null, offer = null, loading = null, el = null, view = null, last = null, notice = null;
  const sitting = () => (state.game.program && state.game.program.sitting) || null, formOf = (id) => bank.forms.find((f) => f.id === id) || null;
  function load() { return loading ||= (async () => { try { [bank, flags] = await Promise.all([loadBank((f) => getJSON(new URL('exam/' + f, DATA))), loadFlags()]); offer = pickForm(bank, flags); } catch (e) { console.warn('exam bank', e); bank = null; flags = { allowDemoExam: false }; offer = { form: null, why: 'error' }; } return offer; })(); }
  function host() { if (el) return el; el = document.createElement('div'); el.id = 'exam'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', EXAM_NAME); document.body.appendChild(el);
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-x],[data-opt],[data-jump]'); if (!b || b.disabled) return; sfx('tap'); if (b.dataset.opt) return pick(b.dataset.opt); if (b.dataset.jump) return go(+b.dataset.jump); act(b.dataset.x); });
    addEventListener('keydown', (e) => { if (el.hidden) return; e.stopPropagation(); if (view === 'question') { const s = sitting(), it = s && bank.items[s.order[s.cursor]], o = it && it.options.find((q) => q.id === e.key.toLowerCase()); if (o) { e.preventDefault(); pick(o.id); } else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); act(s.cursor === s.order.length - 1 ? 'finish' : 'next'); } else if (e.key === 'ArrowLeft') { e.preventDefault(); act('back'); } } }, true);
    return el; }
  const banner = (form) => `<header><small>${EXAM_NAME}</small>${form && form.status === 'demo' ? `<b class="demo" data-demo>${esc(form.label)}</b>` : form ? `<b>${esc(form.title)}</b>` : ''}</header>`;
  const foot = `<footer class="fine" data-disclaimer>${EXAM_DISCLAIMER}</footer>`;
  function show(name, form, html) { view = name; const h = host(); h.dataset.screen = name; h.hidden = false; h.innerHTML = `<div class="sheet">${banner(form)}<main>${html}</main>${foot}</div>`; h.querySelector('main').scrollTop = 0; world && world.pause(); }
  function close(reopen = true) { if (!el || el.hidden) return; el.hidden = true; el.innerHTML = ''; view = null; persist(); world && document.body.dataset.screen === 'world' && world.resume(); onClose && onClose({ reopen }); }

  // ---- where the server runs the exam (a held bank): what it says comes first
  let srv = null;      // the server's last status for this account
  /** Bring this device in line with the server: take up the sitting it holds open, record a result it already has, drop a sitting it closed. */
  async function reconcile() { srv = null; if (!bank || !bank.keysHeld) return; const st = await statusRemote(); if (!st.ok) { srv = { down: true, message: st.error, why: st.why }; return; } srv = st; const s = sitting();
    if (st.open) { if (s && s.id !== st.open.id) voidSitting(state, 'the server holds a different sitting for this account', Date.now()); adoptSitting(state, bank, st.open); persist(); return; }
    if (!s) return; const rec = (st.attempts || []).find((a) => a.id === s.id);
    if (rec) { const r = await reviewRemote(s.id); const done = r.ok ? recordScored(state, r.score, rec.t) : { ok: false }; if (done.ok) { reviews.set(s.id, r.review); for (const id of done.unlocks) markSeen(state, id, Date.now()); persist(); notice = 'This sitting was already handed in from another tab or device. Its recorded result is in your history.'; return; } }
    const c = (st.closed || []).find((q) => q.id === s.id); voidSitting(state, c ? (c.how === 'withdrawn' ? 'it was withdrawn or left open too long' : (st.openProblem || c.why || 'the question bank changed')) : (st.openProblem || 'the server has no such sitting open for this account'), Date.now()); persist();
    notice = `Your sitting was closed without a score because ${state.game.program.voided.at(-1).why}.`; }
  async function beginHeld() { show('loading', offer && offer.form, '<p>Asking the server for a sitting…</p>'); const r = await startRemote();
    if (!r.ok) { srv = { ...(srv || {}), maySit: false, why: r.why, message: r.error, until: r.until || null, eligibility: r.eligibility || null }; return gate(); }
    const a = adoptSitting(state, bank, r.sitting); persist(); if (!a.ok) { notice = 'The server gave a sitting this device could not open.'; return gate(); } question(); }
  const serverSays = () => { if (!srv || srv.down || srv.maySit !== false || sitting()) return null; const e = srv.eligibility;
    if (srv.why === 'not-eligible') return `<h1>Not open to you yet.</h1><p data-closed="not-eligible" data-by="server">The server judges eligibility from the records in your saved progress: ${e ? `${e.tasksDone} of ${e.tasksOf} tasks before clinicals and ${Math.min(e.cases, e.casesOf)} of ${e.casesOf} cases at handover are on record there.` : esc(srv.message || '')}${e && e.missingTasks && e.missingTasks.length ? ` Still to do: ${e.missingTasks.map(esc).join('; ')}.` : ''} If you have just finished something, wait a moment for it to be saved, then open this again.</p>`;
    if (srv.why === 'wait') return `<h1>Not yet.</h1><p data-closed="wait" data-by="server" data-until="${srv.until || ''}">There are ${NCE.retakeHours} hours between sittings${srv.until ? `. The next one opens <b>${dayTime(srv.until)}</b>` : ''}. A withdrawn sitting counts for the wait as well.</p>`;
    if (srv.why === 'passed') return `<h1>You have passed.</h1><p data-closed="passed" data-by="server">The ${EXAM_NAME.toLowerCase()} is closed to this account.</p>`;
    return `<h1>Nothing to sit right now.</h1><p data-closed="${esc(srv.why || 'refused')}" data-by="server">${esc(srv.message || 'The server did not offer a sitting.')}</p>`; };
  const practiceBtn = () => (offer && offer.form && (offer.form.practice || []).length ? '<button class="btn alt" data-x="practice">Practice review (answers shown, nothing recorded)</button>' : '');

  // ---- the gate and the rules
  function gate() {
    const g = maySit(state, Date.now()), s = sitting(), n = notice; notice = null;
    if (s) { const bad = bank ? sittingProblem(s, bank, flags) : 'the question bank could not be loaded';
      if (bank && bad) { voidSitting(state, bad, Date.now()); persist(); notice = `Your sitting was closed without a score because ${bad}. Nothing was recorded and there is no wait.`; return gate(); }
      if (!bank) return show('closed', null, `<h1>The exam cannot be opened right now.</h1><p>The question bank could not be loaded. Your sitting is saved and nothing is lost.</p><button class="btn alt" data-x="close">Close</button>`);
      const form = formOf(s.form), done = Object.keys(s.answers).length;
      return show('intro', form, `<h1>Your sitting is waiting.</h1><p data-resume>${done} of ${s.order.length} answered. Started ${dayTime(s.startedAt)}. The questions and their order are the same as when you left.</p>${rules(form)}<div class="rowbtns"><button class="btn" data-x="resume">Resume</button><button class="btn alt" data-x="close">Not now</button></div>`); }
    const head = n ? `<p class="warn" data-notice>${esc(n)}</p>` : '';
    { const said = serverSays(); if (said) return show('closed', null, `${head}${said}<div class="rowbtns">${practiceBtn()}<button class="btn alt" data-x="close">Close</button></div>`); }
    if (g.why === 'passed') return show('closed', null, `${head}<h1>You have passed.</h1><p>The ${EXAM_NAME.toLowerCase()} is closed to you now. Your sittings are on the Your program sheet to review.</p><button class="btn alt" data-x="close">Close</button>`);
    if (g.why === 'not-eligible') return show('closed', null, `${head}<h1>Not open to you yet.</h1><p data-closed="not-eligible">The ${EXAM_NAME.toLowerCase()} opens when you are practice-exam eligible. The Your program sheet lists what is left.</p><button class="btn alt" data-x="close">Close</button>`);
    if (g.why === 'wait') return show('closed', null, `${head}<h1>Not yet.</h1><p data-closed="wait" data-until="${g.until}">There are ${NCE.retakeHours} hours between sittings. The next one opens <b>${dayTime(g.until)}</b>.</p><button class="btn alt" data-x="close">Close</button>`);
    if (!offer || !offer.form) return show('closed', null, `${head}<h1>Nothing to sit yet.</h1><p data-closed="noform">${offer && offer.why === 'demo-off' ? 'No faculty-reviewed form exists yet, and demonstration forms are switched off in this build.' : offer && offer.why === 'error' ? 'The question bank could not be loaded.' : 'No faculty-reviewed form exists yet.'} You remain eligible; nothing has been used up.</p><button class="btn alt" data-x="close">Close</button>`);
    const form = offer.form;
    show('intro', form, `${head}<h1>${EXAM_NAME}.</h1>${form.status === 'demo' ? `<p class="warn">${esc(DEMO_LABEL)}. Every question on it was drafted by an AI and is marked draft-unreviewed. Treat the answers as unverified until faculty have reviewed them.</p>` : ''}${rules(form)}<div class="rowbtns"><button class="btn" data-x="begin">Begin the sitting</button>${practiceBtn()}<button class="btn alt" data-x="close">Not now</button></div>`);
  }
  const rules = (form) => `<ul class="plain rules"><li><b>${sittingLength(form)} questions</b>${form.draw ? `, chosen for this sitting from the ${form.items.length} on the form and spread evenly over its topics` : ''}, one at a time. You can go back and change an answer until you submit.</li><li><b>No feedback</b> during the sitting. Answers, rationales and references are shown after you submit.</li>${bank && bank.keysHeld ? '<li data-held><b>Scored by the server.</b> The answers are not on this device: you need to be signed in and connected when you submit, and the score is kept on the server as well as in your save.</li>' : ''}
    <li><b>Pass mark ${NCE.passPercent}%.</b> A question left unanswered counts as wrong, its answer is not shown afterwards, and handing in with any unanswered needs a separate confirmation.</li><li><b>Withdrawing</b> closes the sitting without a score and without showing any answer; the wait still applies. A sitting left open for ${EXAM_POLICY.abandonHours} hours is closed the same way.</li><li><b>${NCE.retakeHours} hours</b> between sittings. A pass closes the exam.</li>
    <li><b>Leaving is safe.</b> The sitting is saved with your account after every answer and resumes where you left it, on this or another device. It is not timed. Once begun it cannot be swapped for a fresh one: it is resumed, submitted or withdrawn.</li>
    <li>If a question or the form is revised while your sitting is open, the sitting is closed without a score, nothing is recorded, and there is no wait.</li></ul><p class="fine">These are rules of this game (${OWNER_TO_CONFIRM}).</p>`;

  // ---- one question at a time
  function question() { const s = sitting(); if (!s) return gate(); const form = formOf(s.form), i = s.cursor, it = bank.items[s.order[i]], picked = s.answers[it.id] ?? null, n = s.order.length, done = Object.keys(s.answers).length;
    show('question', form, `<p class="prog" data-progress="${i + 1}/${n}">Question ${i + 1} of ${n} <span>${done} answered</span></p><div class="bar"><i style="width:${Math.round(100 * (i + 1) / n)}%"></i></div>
      <h2 class="stem" data-item="${esc(it.id)}">${esc(it.stem)}</h2><div class="opts" role="radiogroup">${it.options.map((o) => `<button role="radio" aria-checked="${picked === o.id}" class="opt ${picked === o.id ? 'on' : ''}" data-opt="${o.id}"><i>${o.id.toUpperCase()}</i><span>${esc(o.text)}</span></button>`).join('')}</div>
      <div class="nav"><button class="btn alt" data-x="back" ${i ? '' : 'disabled'}>Back</button>${i < n - 1 ? '<button class="btn" data-x="next">Next</button>' : '<button class="btn" data-x="finish">Check and submit</button>'}</div>
      <p class="fine"><button class="chip quiet" data-x="leave">Leave for now (your sitting is saved)</button> <button class="chip quiet" data-x="withdraw">Withdraw this sitting…</button></p>`); }
  function pick(opt) { const s = sitting(); if (!s || view !== 'question') return; answer(state, s.order[s.cursor], opt, Date.now()); persist(); question(); }
  function go(i) { if (!sitting()) return; setCursor(state, i); persist(); question(); }
  const RULE = `<span class="fine">(${esc(EXAM_POLICY.label)})</span>`;
  function check() { const s = sitting(); if (!s) return gate(); const form = formOf(s.form), left = s.order.map((id, i) => [id, i]).filter(([id]) => !(id in s.answers));
    show('check', form, `<h1>Ready to submit?</h1><p data-answered="${s.order.length - left.length}/${s.order.length}">${s.order.length - left.length} of ${s.order.length} answered.</p>${left.length ? `<p class="warn" data-unanswered="${left.length}">${left.length} unanswered: ${left.map(([, i]) => `<button class="chip" data-jump="${i}">${i + 1}</button>`).join(' ')}. Unanswered questions count as wrong, and their answers are not shown afterwards.</p>` : ''}
      <p>Submitting scores the sitting and records it once. It cannot be changed afterward${left.length ? '' : ', and you will not be asked again'}.</p><div class="rowbtns">${left.length ? '<button class="btn alt" data-x="unfinished">Hand in unfinished…</button>' : '<button class="btn" data-x="submit">Submit for scoring</button>'}<button class="btn${left.length ? '' : ' alt'}" data-x="resume">Go back to the questions</button></div>`); }
  /** Handing in with blanks is a separate, deliberate step. */
  function confirmUnfinished() { const s = sitting(); if (!s) return gate(); const n = unanswered(s).length; if (!n) return check();
    show('confirm-unfinished', formOf(s.form), `<h1>Hand in unfinished?</h1><p class="warn" data-confirm-unfinished="${n}"><b>${n} question${n === 1 ? ' is' : 's are'} unanswered.</b> If you hand in now: each one counts as wrong; you will not be shown the answer or the rationale for any of them, now or later; the sitting is recorded once and the wait before the next one applies. ${RULE}</p>
      <div class="rowbtns"><button class="btn" data-x="resume">Go back and answer them</button><button class="btn alt" data-x="submit-unfinished">Yes, hand in unfinished</button></div>`); }
  /** Withdrawing closes the sitting without a score. */
  function confirmWithdraw() { const s = sitting(); if (!s) return gate();
    show('confirm-withdraw', formOf(s.form), `<h1>Withdraw this sitting?</h1><p class="warn" data-confirm-withdraw>The sitting is closed without a score. No answers are shown for any of its questions. It is not counted as a failed sitting, but the ${NCE.retakeHours}-hour wait before the next sitting applies as if it had been handed in. A sitting left open for ${EXAM_POLICY.abandonHours} hours is closed the same way. ${RULE}</p>
      <div class="rowbtns"><button class="btn" data-x="resume">Keep the sitting</button><button class="btn alt" data-x="withdraw-yes">Yes, withdraw</button></div>`); }
  async function withdraw() { const s = sitting(); if (!s) return gate(); let until = null;
    if (bank && bank.keysHeld) { show('loading', formOf(s.form), '<p>Withdrawing…</p>'); const r = await withdrawRemote(s.id); if (!r.ok && r.why !== 'no-sitting' && r.why !== 'withdrawn') return show('check', formOf(s.form), `<h1>Not withdrawn.</h1><p class="warn">${esc(r.error || 'The server could not be reached.')} Your sitting is as it was.</p><div class="rowbtns"><button class="btn" data-x="resume">Back to the questions</button><button class="btn alt" data-x="close">Close</button></div>`); until = r.until || null; }
    voidSitting(state, 'you withdrew it', Date.now()); persist(); srv = until ? { maySit: false, why: 'wait', until } : null; notice = `Your sitting was withdrawn. Nothing was scored and no answers were shown.${until ? ` The next sitting opens ${dayTime(until)}.` : ''}`; gate(); }
  /** Practice review: answers shown, nothing recorded, questions that a scored sitting never asks. */
  async function practice() { show('loading', null, '<p>Opening practice review…</p>'); let rows = [], form = offer && offer.form;
    if (bank && bank.keysHeld) { const r = await practiceRemote(); rows = r.ok ? r.questions : []; } else if (bank && form) rows = practiceOf(bank, form);
    show('practice', null, `<h1>Practice review.</h1><p class="warn" data-practice="${rows.length}"><b>Not a sitting.</b> Answers are shown, nothing is scored, nothing is recorded, and nothing here counts toward any requirement. These ${rows.length} questions are set aside for practice and are never asked in a scored sitting. ${RULE}</p>
      ${rows.length ? '' : '<p class="warn">The practice questions could not be fetched just now.</p>'}<ol class="rev">${rows.map((q) => `<li data-item="${esc(q.id)}"><p class="stem">${esc(q.stem)}</p><ul class="plain">${q.options.map((o) => `<li class="${o.id === q.key ? 'key' : ''}"><i>${o.id.toUpperCase()}</i> ${esc(o.text)}${o.id === q.key ? ' <em>correct answer</em>' : ''}</li>`).join('')}</ul>
        <p class="why"><b>Why.</b> ${esc(q.rationale)}</p><p class="refs fine">${q.references.map((x) => `${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.citation)}</a>` : esc(x.citation)} <span>${esc(x.locator)}.</span>`).join('<br>')}</p><p class="fine meta">${esc(q.id)} v${q.version} · ${esc(q.reviewStatus)} · ${q.objectives.map((o) => esc(o.title)).join('; ')}</p></li>`).join('')}</ol>
      <div class="rowbtns"><button class="btn alt" data-x="gate">Back</button><button class="btn alt" data-x="close">Close</button></div>`); }

  // ---- the result, the breakdown, the review
  const reviews = new Map();      // attempt id -> the review rows the server returned (held banks only)
  async function submitHeld(unfinished = false) { const s = sitting(); if (!s) return gate(); show('loading', formOf(s.form), '<p data-scoring>Handing in your sitting for scoring…</p>');
    let res = await submitRemote(s, unfinished); if (!res.ok && res.why === 'already-recorded' && res.first) res = { ...res.first, ok: true, first: true };      // handed in already (another tab or device): the first hand-in is the result
    if (!res.ok) { const gone = (why) => { voidSitting(state, why, Date.now()); persist(); srv = null; notice = `Your sitting was closed without a score because ${why}. Nothing was recorded here.`; return gate(); };
      if (res.why === 'void') return gone(res.detail || 'it no longer matches the question bank'); if (res.why === 'withdrawn') return gone('it was withdrawn or left open too long'); if (res.why === 'no-sitting') return gone('the server has no such sitting open for this account');
      if (res.why === 'unfinished') return confirmUnfinished();
      return show('check', formOf(s.form), `<h1>Not scored yet.</h1><p class="warn" data-notscored="${esc(res.why || '')}">${esc(res.error || 'The server could not score the sitting.')} Your sitting is saved with every answer; nothing has been recorded. ${res.why === 'wait' && res.until ? `The server will take a sitting again ${dayTime(res.until)}.` : 'Try again in a moment.'}</p><div class="rowbtns"><button class="btn" data-x="${unfinished ? 'submit-unfinished' : 'submit'}">Try again</button><button class="btn alt" data-x="close">Close</button></div>`); }
    const r = recordScored(state, res.score, Date.now()); persist(); srv = null;
    if (!r.ok) { notice = 'The server scored a different sitting from the one on this device. Nothing was recorded here; open the exam again.'; return gate(); }
    reviews.set(r.attempt.id, res.review); for (const id of r.unlocks) markSeen(state, id, Date.now()); persist(); last = r; sfx(r.pass ? 'reward' : 'wrong'); result(r.attempt, r);
    if (res.first) el.querySelector('main').insertAdjacentHTML('afterbegin', '<p class="warn" data-notice>This sitting had already been handed in from another tab or device. This is that first, recorded result.</p>'); }
  function submit(unfinished = false) { if (bank && bank.keysHeld) return submitHeld(unfinished); const r = submitSitting(state, bank, Date.now(), flags, { unfinished }); persist();
    if (!r.ok && r.why === 'unfinished') return confirmUnfinished();
    if (!r.ok) { notice = r.why === 'void' ? `Your sitting was closed without a score because ${r.detail}. Nothing was recorded and there is no wait.` : 'There was no sitting to submit.'; return gate(); }
    for (const id of r.unlocks) markSeen(state, id, Date.now());      // the result screen is where the learner is told; it is not announced a second time in the building
    persist(); last = r; sfx(r.pass ? 'reward' : 'wrong'); result(r.attempt, r); }
  function result(a, r = null) { const form = bank && formOf(a.form), until = a.t + NCE.retakeHours * 3600000, un = r ? r.unlocks.map((id) => UNLOCKS[id]) : [];
    show('result', form && form.version === a.formVersion ? form : (form || null), `<h1 data-result="${a.pass ? 'pass' : 'fail'}" data-percent="${a.percent}" data-attempt="${esc(a.id || '')}">${a.pass ? 'Passed.' : 'Not passed.'}</h1>
      <p class="score"><b>${a.correct} of ${a.total}</b> correct: <b>${a.percent}%</b>. The pass mark is ${NCE.passPercent}%.</p>
      ${a.pass ? (un.length ? `<p class="unlocked" data-unlocked="${r.unlocks.join(',')}"><b>Unlocked: ${un.map((u) => esc(u.label)).join(', ')}.</b> ${un.map((u) => esc(u.what)).join(' ')} You are a graduate of this game's program.</p>` : '<p>This sitting is on your record.</p>') : `<p data-next="${until}">The next sitting opens <b>${dayTime(until)}</b> (${NCE.retakeHours} hours between sittings). This sitting stays in your history.</p>`}
      <h3>By objective</h3><table class="byobj"><tbody>${(a.byObjective || []).map((o) => `<tr data-obj="${esc(o.id)}"><td>${esc(o.title)}<span>${esc(o.area)}</span></td><td>${o.correct} of ${o.total}</td><td><div class="bar"><i style="width:${Math.round(100 * o.correct / o.total)}%"></i></div></td></tr>`).join('')}</tbody></table>
      ${a.formStatus === 'demo' ? `<p class="warn">${esc(DEMO_LABEL)}. This score is on a demonstration form and is recorded as such.</p>` : ''}
      <div class="rowbtns"><button class="btn" data-x="review">Review answers, rationales and references</button><button class="btn alt" data-x="close">Close</button></div>`); }
  async function review(a) { let rows = [];
    if (bank && bank.keysHeld) { if (!reviews.has(a.id)) { show('loading', null, '<p>Fetching the review…</p>'); const r = await reviewRemote(a.id); if (r.ok) reviews.set(a.id, r.review); } rows = reviews.get(a.id) || []; }
    else rows = bank ? reviewOf(a, bank) : [];
    const form = bank && formOf(a.form);
    show('review', form || null, `<h1>Review.</h1><p>${dayTime(a.t)} · ${a.correct} of ${a.total} (${a.percent}%). ${a.formStatus === 'demo' ? 'These questions are AI-drafted and not yet faculty-reviewed: read each rationale against its reference before relying on it.' : ''}</p>
      ${rows.length ? '' : `<p class="warn">${bank && bank.keysHeld ? 'The review is kept by the server and could not be fetched just now (it is given only for a sitting the server has on record for this account).' : 'The question bank could not be loaded, so the questions cannot be shown.'}</p>`}
      <ol class="rev">${rows.map((q) => q.missing ? `<li><p class="warn">Question ${esc(q.id)} has been withdrawn from the bank since this sitting.</p></li>` : `<li class="${q.ok ? 'ok' : 'no'}" data-item="${esc(q.id)}" data-ok="${q.ok ? 1 : 0}"><p class="stem">${esc(q.stem)}</p>
        ${q.revised ? `<p class="warn">This question has been revised since your sitting (version ${q.satVersion} then, ${q.version} now). It is shown as it is now; your recorded score is unchanged.</p>` : ''}
        <ul class="plain">${q.options.map((o) => `<li class="${!q.withheld && o.id === q.key ? 'key' : ''} ${o.id === q.picked ? 'picked' : ''}"><i>${o.id.toUpperCase()}</i> ${esc(o.text)}${!q.withheld && o.id === q.key ? ' <em>correct answer</em>' : ''}${o.id === q.picked ? ' <em>your answer</em>' : ''}</li>`).join('')}</ul>
        ${q.withheld ? `<p class="warn" data-withheld>You left this one unanswered. It counted as wrong, and its answer and rationale are not shown. ${RULE}</p>` : `${q.picked === null ? '<p class="fine">You left this one unanswered.</p>' : ''}<p class="why"><b>Why.</b> ${esc(q.rationale)}</p>`}
        <p class="refs fine">${(q.references || []).map((x) => `${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.citation)}</a>` : esc(x.citation)} <span>${esc(x.locator)}.</span>`).join('<br>')}</p>
        <p class="fine meta">${esc(q.id)} v${q.version} · ${esc(q.reviewStatus)} · ${q.objectives.map((o) => esc(o.title)).join('; ')}</p></li>`).join('')}</ol>
      <div class="rowbtns"><button class="btn alt" data-x="result">Back to the score</button><button class="btn alt" data-x="close">Close</button></div>`); el.dataset.attempt = a.id || ''; shown = a; }
  let shown = null;
  function act(x) {
    if (x === 'close' || x === 'leave') return close();
    if (x === 'begin') { if (bank && bank.keysHeld) return beginHeld(); const r = startSitting(state, bank, offer.form.id, flags, Date.now()); persist(); if (!r.ok && r.why !== 'in-progress') return gate(); return question(); }
    if (x === 'unfinished') return confirmUnfinished(); if (x === 'submit-unfinished') return submit(true); if (x === 'withdraw') return confirmWithdraw(); if (x === 'withdraw-yes') return withdraw(); if (x === 'practice') return practice(); if (x === 'gate') return gate();
    if (x === 'resume') return question();
    if (x === 'next') return go(sitting().cursor + 1); if (x === 'back') return go(sitting().cursor - 1);
    if (x === 'finish') return check(); if (x === 'submit') return submit();
    if (x === 'review') return review(shown || (last && last.attempt)); if (x === 'result') return result(shown || last.attempt, last && shown && last.attempt.id === shown.id ? last : null);
  }
  return { load, offer: () => offer, isOpen: () => !!el && !el.hidden,
    /** Open the exam: the gate decides what is shown. */
    async open() { show('loading', null, '<p>Opening…</p>'); await load(); shown = null; await reconcile(); gate(); },
    /** Open the review of a recorded sitting (by its place in the history). */
    async review(i) { const a = state.game.nce.attempts[i]; if (!a) return; show('loading', null, '<p>Opening…</p>'); await load(); shown = a; last = last && last.attempt.id === a.id ? last : null; result(a, last); },
    /** The save changed under the page (another device): if the sitting on screen is gone, say so instead of carrying on. */
    refresh() { if (!el || el.hidden || !['question', 'check', 'intro'].includes(view)) return; const s = sitting(); if (s) return view === 'question' ? question() : view === 'check' ? check() : gate();
      const a = state.game.nce.attempts.at(-1); if (a) { notice = null; shown = a; show('result', null, ''); result(a, null); el.querySelector('main').insertAdjacentHTML('afterbegin', '<p class="warn" data-notice>This sitting was submitted on another device. This is its recorded result.</p>'); } else gate(); },
    close };
}
