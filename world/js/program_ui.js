// program_ui.js: the "Your program" sheet. It draws what program.js status() says and nothing else: the stage, every
// requirement with whether it is done and the record that did it, what unlocks next, the wardrobe (held and locked, with
// the reason), and the in-game practice exam. It also tells the learner, once, when something has been unlocked.
import { status, unseenUnlocks, markSeen, EXAM_NAME, EXAM_DISCLAIMER, OWNER_TO_CONFIRM, CASE_RULE } from './program.js';
import { SCHOOL, NCE } from './wardrobe.js';
import { mountExam } from './exam_ui.js';
import { sittingLength } from './exam.js';
import { sfx } from './audio.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const day = (t) => (t ? new Date(t).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '');
const dayTime = (t) => (t ? new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
/** A record path from the save, in words a learner reads; the path itself stays on the element for anyone checking. */
const where = (e) => { const r = String(e.record || '');
  if (r === 'game.collection') return `your collection (${e.id})`; if (r.startsWith('game.or.cases.') && e.patient) return `your case record, patient ${e.patient}`; if (r === 'game.or.cases') return 'your case record';
  if (r === 'game.nce.attempts') return 'your exam history'; if (r.startsWith('game.program.milestones')) return 'your program record'; if (r === 'createdAt') return 'your account'; return r; };

export function mountProgram({ ui, state, persist, world, showCharacter }) {
  const exam = mountExam({ state, persist, world, onClose: (r) => { announce(); if (r && r.reopen !== false) sheet(lastAt); } });
  let lastAt = false;

  function requirement(r) {
    const e = r.evidence, ev = r.done && e ? `<span class="ev" data-record="${esc(e.record)}">${e.at ? 'Done ' + day(e.at) : 'Done'} · from ${esc(where(e))}${e.note ? ' · ' + esc(e.note) : ''}</span>` : r.done ? '<span class="ev">Done. The stage was reached; the record behind it is no longer in the save.</span>' : '';
    const cases = r.id === 'cases' && e && e.cases ? `<span class="ev">${e.cases.map((c) => `${esc(c.patient)} ${day(c.at)}`).join(' · ')}</span>` : '';
    return `<li class="${r.done ? 'done' : 'todo'}" data-req="${esc(r.id)}" data-done="${r.done ? 1 : 0}"><i aria-hidden="true">${r.done ? '✓' : ''}</i><div><b>${esc(r.label)}</b>${r.need ? ` <em>${r.have} of ${r.need}</em>` : ''}${r.done ? '' : '<span class="ev">Not done yet.</span>'}${ev}${cases}${r.note ? `<span class="ev note">${esc(r.note)}</span>` : ''}</div></li>`;
  }
  function examBlock(st, offer) {
    const x = st.exam, hist = x.attempts.length ? `<ul class="plain hist">${x.attempts.map((a, i) => `<li data-attempt="${esc(a.id || i)}"><b>${dayTime(a.t)}</b> ${a.correct} of ${a.total} (${a.percent}%) · ${a.pass ? 'passed' : 'not passed'}${a.formStatus === 'demo' ? ' · demonstration form' : ''} <button class="chip" data-review="${i}">Review</button></li>`).join('')}</ul>` : '';
    let body;
    if (x.passedAt) body = `<p data-exam="passed">Passed on ${day(x.passedAt)}. The exam is closed to you now; your sittings stay here to review.</p>`;
    else if (!x.eligible) body = `<p data-exam="locked">Opens when you are practice-exam eligible: clinicals begun and ${CASE_RULE.count} whole cases taken to handover.</p>`;
    else if (x.sitting) body = `<p data-exam="resume">A sitting is in progress: ${x.sitting.answered} of ${x.sitting.of} answered, started ${dayTime(x.sitting.startedAt)}. It is saved with your account and can be finished on any device.</p><button class="row go" data-m="exam"><b>Resume the sitting</b><span>Where you left it, with your answers kept.</span></button>`;
    else if (x.maySit.why === 'wait') body = `<p data-exam="wait" data-until="${x.maySit.until}">Your last sitting was ${dayTime(x.last.t)}: ${x.last.percent}%, not passed. The next sitting opens <b>${dayTime(x.maySit.until)}</b> (${x.retakeHours} hours between sittings).</p>`;
    else if (!offer) body = '<p data-exam="loading">Checking which form this build offers…</p>';
    else if (!offer.form) body = `<p data-exam="noform">${offer.why === 'demo-off' ? 'You are eligible, but there is nothing to sit yet: no faculty-reviewed form exists, and demonstration forms are switched off in this build.' : offer.why === 'error' ? 'The question bank could not be loaded, so the exam cannot be sat right now.' : 'You are eligible, but there is nothing to sit yet: no faculty-reviewed form exists.'}</p>`;
    else body = `<p data-exam="open">${sittingLength(offer.form)} questions, one at a time, no feedback until you submit. Pass mark ${x.passPercent}%.${offer.form.status === 'demo' ? ` <b class="demo">${esc(offer.form.label)}.</b> No faculty-reviewed form exists yet; this build offers the demonstration form because its pilot flag is switched on.` : ''}</p><button class="row go" data-m="exam"><b>Open the ${EXAM_NAME.toLowerCase()}</b><span>You will see the rules before anything starts.</span></button>`;
    return `<h3>${EXAM_NAME}</h3>${body}${hist}<p class="fine">${EXAM_DISCLAIMER}</p>`;
  }
  function draw(st, offer) {
    const cur = st.stages[st.stageIndex], w = st.wardrobe;
    const nextLine = st.next ? `Next: <b>${esc(st.next.label)}</b>. ${st.next.left.length ? `Still to do: ${st.next.left.map((r) => esc(r.label) + (r.need ? ` (${r.have} of ${r.need})` : '')).join('; ')}.` : ''} ${st.next.unlocks.length ? `It unlocks: ${st.next.unlocks.map(esc).join('; ')}.` : ''}` : 'There is no further stage.';
    const item = (i) => `<li class="${i.held ? (i.wearable ? 'held' : 'held nomodel') : 'locked'}" data-item="${esc(i.id)}" data-held="${i.held ? 1 : 0}" data-wearable="${i.wearable ? 1 : 0}"><b>${esc(i.label)}</b>${i.worn ? ' <em>wearing</em>' : ''}<span>${esc(i.reason)}</span></li>`;
    const E = ui.panel('program', `<small>${esc(SCHOOL.program)}</small><h2>Your program.</h2>
      <p data-stage="${st.stage}">Your stage: <b>${esc(cur.label)}</b>${cur.at && st.stageIndex ? `, since ${day(cur.at)}` : ''}. ${nextLine}</p>
      <ol class="stages">${st.stages.map((s, i) => `<li class="pstage ${s.current ? 'here' : s.reached ? 'past' : 'ahead'}" data-stage-id="${s.id}" data-reached="${s.reached ? 1 : 0}"><header><span>${i + 1}</span><b>${esc(s.label)}</b><em>${s.current ? 'You are here' + (s.at && i ? ' · since ' + day(s.at) : '') : s.reached ? 'Reached ' + day(s.at) : 'Not yet'}</em></header><p class="fine">${esc(s.blurb)}</p>
        ${i ? `<p class="reqhead">To reach this stage</p><ul class="reqs">${s.requirements.map(requirement).join('')}</ul>` : ''}${s.unlocks.length ? `<p class="unl">${s.unlocks.map((u) => `<span data-unlock="${esc(u.id)}" data-held="${u.held ? 1 : 0}">${u.held ? 'Unlocked ' + day(u.at) : 'Unlocks'}: <b>${esc(u.label)}</b>. ${esc(u.what)}</span>`).join('')}</p>` : ''}</li>`).join('')}</ol>
      <h3>Wardrobe</h3><p>What you hold and what is still locked. Nothing is bought; there is no currency.</p>
      <ul class="ward">${w.held.map(item).join('')}${w.locked.map(item).join('')}</ul>
      <button class="row" data-m="mirror"><b>Go to the mirror</b><span>Choose what you wear, from what you hold and can be shown today.</span></button>
      ${examBlock(st, offer)}
      <p class="fine">Every requirement on this sheet is a rule of this game (${OWNER_TO_CONFIRM}): the six tasks, ${CASE_RULE.count} cases, the ${NCE.passPercent}% pass mark and the ${NCE.retakeHours}-hour wait. None of it is a requirement of the NBCRNA or of any real program. Rooms are not locked by stage in this build: only the exam and the wardrobe are.</p>`);
    ui.wide(true);
    ui.act('[data-m=mirror]', () => { ui.close(); showCharacter(); }); ui.act('[data-m=exam]', () => { ui.close(); exam.open(); });
    E.querySelectorAll('[data-review]').forEach((b) => (b.onclick = () => { sfx('tap'); ui.close(); exam.review(+b.dataset.review); }));
    return E;
  }
  /** Open the sheet. It is drawn at once from the save; the line about which exam form is on offer fills in when the bank has loaded. */
  function sheet(atStation = false) {
    lastAt = atStation; if (!atStation) world.hold(); const st = status(state, Date.now()); draw(st, exam.offer());
    if (!exam.offer()) exam.load().then(() => { if (ui.isOpenKey && ui.isOpenKey('program')) { const y = document.getElementById('wPlace').scrollTop; draw(status(state, Date.now()), exam.offer()); document.getElementById('wPlace').scrollTop = y; } });
  }
  /** Tell the learner about anything unlocked that they have not been told about. Each unlock is announced once, ever. */
  function announce() {
    const u = unseenUnlocks(state)[0]; if (!u || document.body.dataset.screen !== 'world' || exam.isOpen()) return false;
    world.toast(`<b>Unlocked: ${esc(u.label)}.</b> ${esc(u.what)} See Your program in the menu.`, 10); sfx('reward'); markSeen(state, u.id, Date.now()); persist(); return true;
  }
  return { sheet, announce, exam, refresh() { exam.refresh(); if (ui.isOpenKey && ui.isOpenKey('program')) sheet(lastAt); } };
}
