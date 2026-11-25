// neuraxial.js: the procedure room (a spinal anesthetic from the first monitor to the debrief), the labor room (a labor
// epidural: placement, test dose, incremental dosing, level check) and the regional bay's stretcher.
//
// The case itself is js/neuraxial_case.js: the app's engine with its neuraxial model, the learner's timeline, and a debrief
// checklist read from that timeline. This file is the hands: a panel beside the stretcher, a figure on it, the room's own
// monitor showing the engine, original drawings to palpate, advance a needle against and test a level on.
//
// What a learner must be able to trust: every number on the monitor comes from the engine; the block's height follows a
// published average plus engineering assumptions that no faculty member has reviewed (the panel says so, and
// crisis-sim/docs/neuraxial-model.md lists each one); the checklist is an AI draft; the figure is a stand-in that is not posed
// sitting; nothing fetal is modeled. None of this is a grade.
import * as THREE from 'three';
import { createNeuraxialCase, STAGE_NAMES, EPIDURAL_DEPTH, CSF_DEPTH } from './neuraxial_case.js';
import { timelineSVG } from './neuraxial_plot.js';
import { SOURCES, PATIENTS, INTERSPACES, LANDMARK_TEXT, STERILE, LAYERS, DOSES, LABEL_DOSING, TEST_POINTS, TEST_NOTE, BROMAGE, TREATMENTS, NOT_MODELED } from '../data/neuraxial.js';
import { recordAttempt } from './save.js';
import { sfx } from './audio.js';
import { contentSet } from '../../core/contentSet.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const src = (...keys) => `<p class="fine nx-src">Source${keys.length > 1 ? 's' : ''}: ${keys.map((k) => `<a href="${SOURCES[k].url}" target="_blank" rel="noopener" title="${esc(SOURCES[k].cite)}">${esc(SOURCES[k].short)}</a>`).join('; ')}.</p>`;
const ROOMS = { procedure: { kinds: ['spinal', 'rising'], small: 'Procedure room', top: 0.74 }, labor: { kinds: ['labor'], small: 'Labor room', top: 0.62 } };
const TITLES = { spinal: ['A spinal anesthetic, start to finish', 'Position, landmarks, sterile set-up, local, needle, dose, then care of the block: level, pressure, recovery. About 15 minutes at the faster clock.'],
  rising: ['Take over a rising block', 'A spinal given four minutes ago is climbing. Find the level, treat what it does, recognize how high it is. About 5 minutes.'],
  labor: ['A labor epidural', 'Placement by loss of resistance, catheter, test dose, incremental dosing, level check. About 12 minutes at the faster clock.'] };

// ---- original drawings (made for this project; not traced from any atlas)
function backSVG({ crests, picked }) {
  const ys = { L1: 96, L2: 128, L3: 160, L4: 192, L5: 224 }, gaps = { 'L1-2': 112, 'L2-3': 144, 'L3-4': 176, 'L4-5': 208 };
  return `<svg viewBox="0 0 300 300" class="nx-svg" role="group" aria-label="The lower back from behind, an original drawing">
    <path d="M70,10 C60,90 58,150 44,196 C36,226 40,262 52,292 L248,292 C260,262 264,226 256,196 C242,150 240,90 230,10 Z" fill="#c9a78f" stroke="#8d6f5c"/>
    <path d="M46,198 C70,170 108,172 132,196 M254,198 C230,170 192,172 168,196" fill="none" stroke="#7a5b49" stroke-width="${crests ? 3 : 1.2}" stroke-dasharray="${crests ? '' : '3 4'}"/>
    ${Object.entries(ys).map(([n, y]) => `<rect x="141" y="${y - 10}" width="18" height="20" rx="6" fill="#b08f78" stroke="#7a5b49"/><text x="172" y="${y + 4}" font-size="11" fill="#3c2a20">${crests ? n : ''}</text>`).join('')}
    <path d="M138,246 L150,286 L162,246 Z" fill="#b08f78" stroke="#7a5b49"/>
    ${crests ? `<line x1="40" x2="260" y1="192" y2="192" stroke="#1f6fb2" stroke-width="2" stroke-dasharray="6 4"/><text x="42" y="186" font-size="10.5" fill="#12456f">line between the crests</text>` : ''}
    ${Object.entries(gaps).map(([n, y]) => `<g class="nx-hit" data-a="space" data-arg="${n}" role="button" tabindex="0" aria-label="Mark the ${n} space"><circle cx="150" cy="${y}" r="13" fill="${picked === n ? '#1f6fb2' : 'rgba(31,111,178,.14)'}" stroke="#1f6fb2" stroke-width="1.5"/></g>`).join('')}
  </svg>`;
}
function layerSVG(depth, kind) {
  const cols = ['#d9b39b', '#e9d58c', '#bfc7cc', '#aab3b9', '#d8c06a', '#f1ece1', '#8fa3b5', '#bfe3f2'], w = 300 / LAYERS.length, tip = depth < 0 ? 0 : (depth + 0.55) * w;
  return `<svg viewBox="0 0 300 92" class="nx-svg" role="img" aria-label="Needle depth: ${depth < 0 ? 'not yet in the skin' : 'layer ' + (depth + 1) + ' of ' + LAYERS.length}">
    ${LAYERS.map((l, i) => `<rect x="${i * w}" y="18" width="${w}" height="44" fill="${cols[i]}" opacity="${i <= depth ? 1 : 0.28}" stroke="#55606a" stroke-width=".5"/><text x="${i * w + w / 2}" y="78" font-size="8.5" text-anchor="middle" fill="currentColor">${i <= depth ? i + 1 : '?'}</text>`).join('')}
    <line x1="-4" x2="${tip}" y1="40" y2="40" stroke="#20262b" stroke-width="3"/><line x1="-4" x2="${tip}" y1="40" y2="40" stroke="#dfe6ea" stroke-width="1.4"/>
    <text x="0" y="11" font-size="9.5" fill="currentColor">skin</text><text x="300" y="11" font-size="9.5" text-anchor="end" fill="currentColor">${kind === 'labor' ? 'deeper (do not go here)' : 'deeper'}</text></svg>`;
}
function bodySVG(tests) {
  const last = {}; for (const t of tests) last[t.seg] = t;
  return `<svg viewBox="0 0 200 420" class="nx-svg nx-body" role="group" aria-label="The front of the body with test points, an original drawing">
    <g fill="#c9a78f" stroke="#8d6f5c" stroke-width="1"><ellipse cx="100" cy="34" rx="19" ry="23"/><path d="M84,58 L116,58 L140,74 C150,80 154,96 154,112 L166,196 L178,240 L164,244 L146,196 L138,128 L134,214 C136,236 134,252 130,270 L126,330 L122,392 L128,410 L104,410 L104,330 L100,262 L96,330 L96,410 L72,410 L78,392 L74,330 L70,270 C66,252 64,236 66,214 L62,128 L54,196 L36,244 L22,240 L34,196 L46,112 C46,96 50,80 60,74 Z"/></g>
    <circle cx="82" cy="122" r="2" fill="#8d6f5c"/><circle cx="118" cy="122" r="2" fill="#8d6f5c"/><circle cx="100" cy="196" r="2" fill="#8d6f5c"/>
    ${TEST_POINTS.map(([seg, name, x, y]) => { const t = last[seg]; return `<g class="nx-hit" data-a="testPoint" data-arg="${seg}" role="button" tabindex="0" aria-label="Test at the ${esc(name.toLowerCase())}, ${seg}"><circle cx="${x}" cy="${y}" r="10" fill="${t ? (t.blocked ? '#1f6fb2' : '#e9eef0') : 'rgba(255,255,255,.35)'}" stroke="#12456f" stroke-width="1.5"/><text x="${x}" y="${y + 3.5}" font-size="8" text-anchor="middle" fill="${t && t.blocked ? '#fff' : '#12303f'}" pointer-events="none">${seg}</text></g>`; }).join('')}
  </svg>`;
}

export async function mountNeuraxial({ world, state, persist, ui, clinical, periop = null, enterHall = null, wipe = null }) {
  const ST = Object.fromEntries(world.stations.map((s) => [s.key, s])), G = (state.game.neuraxial ||= {}); G.attempts ||= [];
  const api = { open: {}, case: null, room: null, speed: 1, figure: {} };
  let K = null, room = null, how = 'cold', lastSay = null, paintT = 0, sheet = null, spot = null;
  const busyElsewhere = () => !!(periop && periop.case);

  // ---- a figure on the stretcher or the bed: the shared stand-in, lying flat. Loaded once per room, shown while a case is open.
  const FIGURES = { spinal: 'people/patients/p39.glb', rising: 'people/patients/p38.glb', labor: 'people/patients/p14.glb', bay: 'models/patient/patient-supine.glb' };      // generated bodies from the app's own patient set (MakeHuman, CC0), borrowed as stand-ins
  async function figure(key, kind = null) { const st = ST[key], file = FIGURES[kind] || FIGURES.bay; if (!st || !st.table) return null; const had = api.figure[key]; if (had && had.file === file) return had; if (had) { world.unplace(had.root); delete api.figure[key]; }
    try { let g; try { g = await world.loadModel(file); } catch (e) { g = await world.loadModel(FIGURES.bay); } const root = new THREE.Group(); root.add(g.scene); g.scene.traverse((o) => { if (!o.isMesh) return; o.material = o.material.clone(); const m = o.material, n = m.name + ' ' + o.name; if (/hair|lash|brow/i.test(n) && m.map) { m.transparent = false; m.alphaTest = Math.max(m.alphaTest, 0.4); m.side = THREE.DoubleSide; m.depthWrite = true; } if (/drape|sheet/i.test(n)) m.side = THREE.DoubleSide; });
      const at = new THREE.Vector3(st.table[0], ROOMS[key] ? ROOMS[key].top : 0.74, st.table[1]); root.position.copy(at); root.rotation.y = key === 'regional' ? Math.PI : st.turn || 0;      /* the bay's stretcher has its head to the south wall */ world.place(root, { at: at.clone().add(new THREE.Vector3(0, 0.3, 0)), room: key, envI: 0.4, shadow: false }); root.updateMatrixWorld(true); return (api.figure[key] = { root, at, file }); } catch (e) { console.warn('neuraxial figure', key, e); return null; } }
  function nearestSpot(key) { const cl = clinical(), st = ST[key]; if (!cl || !cl.spots || !st) return null; let best = null, d = 4.5; for (const sp of Object.values(cl.spots)) { const q = Math.hypot(sp.at.x - st.table[0], sp.at.z - st.table[1]); if (q < d) { d = q; best = sp; } } return best; }
  const stand = (key) => { const st = ST[key]; if (st && st.table) world.standLook(st.table[0] - 1.0, st.table[1] - 0.2, [st.table[0], 0.95, st.table[1]]); };

  // ---- the panel
  const vitals = () => { const v = K.now(); return K.S.monitors ? `<div class="nx-vitals" id="nxVitals"><span><i>HR</i><b id="nxHr">${v.hr}</b></span><span><i>BP</i><b id="nxBp">${v.sbp}/${v.dbp}</b></span><span><i>SpO₂</i><b id="nxSp">${v.spo2}</b></span><span><i>RR</i><b id="nxRr">${v.rr}</b></span><span><i>Clock</i><b id="nxClock">${v.clock}</b></span></div>` : `<div class="nx-vitals off" id="nxVitals"><span>No monitor is on the patient yet.</span><span><i>Clock</i><b id="nxClock">${v.clock}</b></span></div>`; };
  const said = () => { const rows = K.log.filter((e) => !e.hidden && e.kind !== 'stage').slice(-3); return `<div class="nx-said" id="nxSaid" aria-live="polite">${rows.map((e) => `<p class="${e.kind}">${esc(e.text)}</p>`).join('')}</div>`; };
  const btn = (a, b, s = '', { arg = '', go = false, off = false } = {}) => `<button class="row ${go ? 'go' : ''}" data-a="${a}" ${arg !== '' ? `data-arg="${esc(arg)}"` : ''} ${off ? 'disabled' : ''}><b>${b}</b>${s ? `<span>${s}</span>` : ''}</button>`;
  const steps = () => `<ol class="nx-steps">${K.stages.map((s) => `<li class="${s === K.stage ? 'on' : K.stages.indexOf(s) < K.stages.indexOf(K.stage) ? 'done' : ''}">${STAGE_NAMES[s]}</li>`).join('')}</ol>`;
  const speedSeg = () => `<div class="seg nx-speed" role="group" aria-label="Clock speed">${[[1, 'Real time'], [10, '10×'], [60, '60×']].map(([v, n]) => `<button data-speed="${v}" class="${api.speed === v ? 'on' : ''}">${n}</button>`).join('')}</div>`;

  function stageHTML() { const S = K.S, labor = K.kind === 'labor', P = K.patient;
    switch (K.stage) {
      case 'brief': return `<p>${esc(P.brief)}</p>${btn('monitors', 'Put on the oximeter, cuff and ECG', 'And read the baseline aloud.', { off: S.monitors })}${btn('coload', 'Start a 500 mL crystalloid bolus', 'Optional. Recorded; not judged.', { off: S.coload })}${btn('begin', 'Confirm consent and begin', 'Position comes next.', { go: S.monitors })}${labor ? `<p class="fine"><b>${NOT_MODELED.labor}</b></p>` : ''}`;
      case 'position': return `<p>How will ${esc(P.name)} be positioned for the needle?</p>${btn('position', 'Sitting', 'On the edge of the ' + (labor ? 'bed' : 'stretcher') + ', feet supported, back curved.', { arg: 'sitting' })}${btn('position', 'On the side', 'Knees drawn up, chin down.', { arg: 'lateral' })}${btn('position', 'Lying on the back', '', { arg: 'supine' })}<p class="fine">For a hyperbaric spinal the position during and just after injection changes how far the drug spreads. The figure on the stretcher stays flat: it cannot be posed sitting yet.</p>${src('label', 'hocking')}`;
      case 'landmarks': return `<p>Find the space. Palpate first, then tap a space on the drawing.</p>${backSVG({ crests: S.crests, picked: S.space })}${btn('palpate', 'Palpate both iliac crests', 'Thumbs meet in the midline.', { off: S.crests })}${S.crests ? `<p class="fine">${LANDMARK_TEXT}</p>` : ''}<p class="fine">${INTERSPACES.map((r) => r[0]).join(', ')} can be marked. The drawing is original and schematic.</p>${src('chak', 'spinalSP')}`;
      case 'sterile': return `<p>Do the sterile set-up in the order you would at the bedside. Each tap is recorded with its order.</p>${[...STERILE].sort((a, b) => a[1].localeCompare(b[1])).map(([id, text]) => btn('sterile', text, '', { arg: id, off: S.sterile.includes(id) })).join('')}<p class="fine">The order this is checked against is an AI draft for faculty to correct; no infection-control guideline was opened for it.</p>`;
      case 'local': return `<p>Skin and track at ${esc(S.space)}.</p>${btn('local', 'Infiltrate lidocaine 1%, 3 mL', '30 mg, plain. The engine adds it to the patient\'s lidocaine level.', { arg: '3', go: true })}${btn('local', 'Infiltrate lidocaine 1%, 5 mL', '50 mg, plain.', { arg: '5' })}${btn('skipLocal', 'Go straight to the ' + (labor ? 'epidural' : 'spinal') + ' needle', 'No local anesthetic.')}<p class="fine">Label limit for plain lidocaine: 4.5 mg/kg, not over 300 mg.</p>${src('lido')}`;
      case 'needle': return `<p>${labor ? 'Epidural needle with a loss-of-resistance syringe, in the midline.' : 'Spinal needle through an introducer, in the midline.'} Advance one layer at a time and decide when you are there.</p>${layerSVG(S.depth, K.kind)}<ol class="nx-layers">${LAYERS.slice(0, S.depth + 1).map((l, i) => `<li><b>${i + 1}. ${esc(l[0])}</b> ${esc(l[1])}</li>`).join('')}</ol>
        ${btn('advance', 'Advance the needle', S.depth < 0 ? 'Through the skin.' : 'One layer further.', { off: S.depth >= CSF_DEPTH, go: S.depth < (labor ? EPIDURAL_DEPTH : CSF_DEPTH) })}${labor ? btn('lossOfResistance', 'Test for loss of resistance', 'Press the plunger.') : btn('checkCsf', 'Take the stylet out and look for fluid', 'The endpoint is free flow of cerebrospinal fluid.') + btn('injectBlind', 'Inject now', 'Without looking for fluid.')}
        <p class="fine">The layers and their order are from the cited source. Their names appear as you pass them, so this step teaches the path; it does not test recall of it. What a needle feels like cannot be simulated on a screen.</p>${src('spinalSP')}`;
      case 'dose': return `<p>Bupivacaine 0.75% in dextrose 8.25% (hyperbaric), 7.5 mg per mL. Choose the dose for a ${esc(P.procedure.toLowerCase())}.</p><div class="nx-grid">${DOSES.map((d) => `<button class="chip" data-a="inject" data-arg="${d}">${d} mg<br><small>${(d / 7.5).toFixed(1)} mL</small></button>`).join('')}</div><p class="fine">${LABEL_DOSING}</p>${src('label')}<p class="fine">In this model the peak level comes from a published regression on dose, sex, height, weight and age; its time course and the effect of position are engineering assumptions.</p>${src('huang')}`;
      case 'catheter': return `<p>The needle is in the epidural space.</p>${btn('thread', 'Thread the catheter and remove the needle', '4 to 5 cm in the space.', { off: S.catheterIn, go: !S.catheterIn })}${btn('aspirate', 'Aspirate the catheter', 'Look for blood or fluid.', { off: !S.catheterIn, go: S.catheterIn })}${btn('skipAspirate', 'Secure it and move on', 'Without aspirating.', { off: !S.catheterIn })}`;
      case 'test': return `<p>Before any dose of local anesthetic: where is the catheter?</p>${btn('testDose', 'Give the test dose', 'Lidocaine 1.5% with epinephrine 1:200,000, 3 mL.', { off: S.testAt !== null, go: S.testAt === null })}${btn('testCheck', 'Watch the heart rate', 'The label: a rise of 20 or more within 45 seconds suggests a vein.', { arg: 'hr', off: S.testAt === null })}${btn('testCheck', 'Ask her to lift her legs; test her buttocks', 'The label: signs of spinal block within a few minutes suggest the cerebrospinal fluid.', { arg: 'legs', off: S.testAt === null })}${btn('wait', 'Wait one minute', '', { arg: '1' })}
        <h3>Your reading</h3>${btn('readTest', 'Negative: treat the catheter as epidural', '', { arg: 'epidural', off: S.testAt === null })}${btn('readTest', 'Positive: the catheter is in the cerebrospinal fluid', '', { arg: 'intrathecal', off: S.testAt === null })}<p class="fine">An intravascular catheter is not offered here: this engine's epinephrine does not reproduce the heart-rate rise the label describes, so the heart rate you see after the test dose cannot show one.</p>${src('lido')}`;
      case 'care': return careHTML();
      default: return ''; } }
  function careHTML() { const S = K.S, labor = K.kind === 'labor', v = K.now(), last = S.declared.at(-1), pos = v.position;
    return `${speedSeg()}
      <details class="nx-fold" ${S.tests.length || K.kind === 'rising' ? 'open' : ''}><summary>Check the level</summary><div class="seg" role="group" aria-label="What you test with"><button data-how="cold" class="${how === 'cold' ? 'on' : ''}">Cold</button><button data-how="pin" class="${how === 'pin' ? 'on' : ''}">Pinprick</button></div>${bodySVG(S.tests)}
        <label class="nx-label" for="nxDeclare">Record the highest blocked point</label><div class="nx-line"><select id="nxDeclare"><option value="none">No block</option>${[...TEST_POINTS].reverse().map(([seg, name]) => `<option value="${seg}" ${last && last.seg === seg ? 'selected' : ''}>${seg} · ${esc(name)}</option>`).join('')}</select><button class="chip" data-a="declare">Record</button></div><p class="fine">Blue: felt blocked. White: felt normal. ${TEST_NOTE}</p>${src('derm')}</details>
      <details class="nx-fold"><summary>Check the legs</summary>${btn('motorTest', 'Ask the patient to lift the straight leg, bend the knee, move the foot', '')}<div class="nx-grid four">${BROMAGE.map(([g, t]) => `<button class="chip" data-a="declareBromage" data-arg="${g}" title="${esc(t)}">Bromage ${g}</button>`).join('')}</div><p class="fine">${BROMAGE.map(([g, t]) => `${g}: ${t}`).join('. ')}.</p>${src('bromage')}</details>
      <details class="nx-fold" open><summary>Act</summary>${btn('cuff', 'Cycle the cuff', 'Read the pressure aloud.')}${labor && S.testRead && S.testRead.v === 'epidural' ? `<div class="nx-grid">${[[0.125, 5], [0.125, 10], [0.25, 5], [0.25, 10]].map(([c, ml]) => `<button class="chip" data-a="bolus" data-arg="${c},${ml}">Bupivacaine ${c}%<br><small>${ml} mL</small></button>`).join('')}</div>` : ''}
        <div class="nx-grid">${TREATMENTS.map(([id, name, , , why]) => `<button class="chip" data-a="treat" data-arg="${id}" title="${esc(why)}">${esc(name)}</button>`).join('')}</div>
        <div class="nx-grid">${[['supine', 'Flat'], ['head_down', 'Head-down'], ['head_up', 'Head-up'], ['sitting', 'Sitting']].map(([p, n]) => `<button class="chip ${pos === p ? 'on' : ''}" data-a="lie" data-arg="${p}">${n}</button>`).join('')}</div>
        ${btn('oxygen', 'Oxygen by face mask', '')}${btn('help', 'Call for help: the block is high', '')}${btn('assist', 'Assist breathing with bag and mask', '30 seconds.')}${K.kind === 'spinal' ? btn('surgeon', 'Tell the surgeon the block is ready', S.readyAt !== null ? 'Told.' : 'After you have checked it.', { off: S.readyAt !== null }) : ''}
        ${btn('wait', 'Let 1 minute pass', '', { arg: '1' })}${btn('wait', 'Let 5 minutes pass', '', { arg: '5' })}${K.kind === 'spinal' ? btn('wait', 'Let 60 minutes pass', 'To see the block regress.', { arg: '60' }) : ''}</details>
      ${btn('finish', 'End the case and see the debrief', 'Your timeline, the model\'s level, and the checklist.', { go: true })}<p class="fine">${labor ? NOT_MODELED.labor : NOT_MODELED.spinal}</p>${src('qrh', 'ferre')}`; }

  function paint() { if (!K) return; if (K.stage === 'done') return debrief(); const [title] = TITLES[K.kind], foldOpen = {}; document.querySelectorAll('#wPlace .nx-fold').forEach((d, i) => { foldOpen[i] = d.open; });
    const E = ui.panel(room, `<small>${ROOMS[room].small} · ${esc(K.patient.name)}, ${esc(K.patient.age)} · fictional</small><h2>${esc(STAGE_NAMES[K.stage])}.</h2>${steps()}${vitals()}${said()}${stageHTML()}`, onClose); E.classList.add('nx'); E.dataset.nxStage = K.stage; E.dataset.nxKind = K.kind;
    E.querySelectorAll('.nx-fold').forEach((d, i) => { if (i in foldOpen) d.open = foldOpen[i]; }); bind(E); }
  function bind(E) {
    const fire = (el) => { const a = el.dataset.a; let arg = el.dataset.arg; if (!a) return; sfx('tap'); let r;
      if (a === 'declare') r = K.act('declare', E.querySelector('#nxDeclare').value); else if (a === 'testPoint') r = K.act('testPoint', arg, how); else if (a === 'inject') r = K.act('inject', +arg); else if (a === 'declareBromage') r = K.act(a, +arg); else if (a === 'bolus') { const [c, ml] = arg.split(',').map(Number); r = K.act('bolus', c, ml); } else if (a === 'wait') r = K.act('wait', +arg); else r = arg === undefined ? K.act(a) : K.act(a, arg);
      lastSay = r; if (a === 'lie' || a === 'position') pose(); paint(); };
    E.querySelectorAll('[data-a]').forEach((el) => { el.onclick = () => fire(el); if (el.tagName !== 'BUTTON') el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(el); } }; });
    E.querySelectorAll('[data-how]').forEach((b) => (b.onclick = () => { how = b.dataset.how; paint(); })); E.querySelectorAll('[data-speed]').forEach((b) => (b.onclick = () => { api.speed = +b.dataset.speed; paint(); })); }
  function onClose() { document.getElementById('wPlace').classList.remove('nx'); ui.wide(false); if (K && K.stage !== 'done') world.toast('The case is paused. Open the station again to go on.', 4); }
  function pose() { /* the stand-in figure cannot sit; the head of the bed is not drawn tilting. Said on the panel. */ }

  // ---- the debrief: the learner's own timeline, the model's level, the checklist
  function debrief() { const s = sheet ||= save_(), list = K.checklist(), tl = timelineSVG(K.samples, K.log, { baseline: K.S.baseline }), decl = s.declared;
    const E = ui.panel(room, `<small>${ROOMS[room].small} · debrief · practice evidence, not a grade</small><h2>${esc(TITLES[K.kind][0])}.</h2>
      <p>${s.met} of ${s.of} checklist items that applied. ${s.peakSegment ? `The block peaked at <b>${s.peakSegment}</b> in the model${s.doseMg ? ` after ${s.doseMg} mg` : ''}.` : 'No block was produced.'} Lowest systolic pressure ${s.lowest.sbp}${s.baseline ? ` (baseline ${s.baseline.sbp})` : ''}, lowest heart rate ${s.lowest.hr}, lowest saturation ${s.lowest.spo2}%.</p>
      <div class="nx-plot" id="nxPlot">${tl ? tl.svg : ''}</div><ol class="nx-acts">${tl ? tl.acts.map((e) => `<li class="${e.kind}"><em>${Math.floor(e.t / 60)}:${String(Math.abs(e.t) % 60).padStart(2, '0')}</em> ${esc(e.text)}</li>`).join('') : ''}</ol>
      <h3>Your level checks against the model</h3>${decl.length ? `<table class="nx-table"><tr><th>Time</th><th>You recorded</th><th>Model, at a test point</th><th>Model, exact</th></tr>${decl.map((d) => `<tr class="${d.right ? 'ok' : 'bad'}"><td>${Math.floor(d.t / 60)}:${String(d.t % 60).padStart(2, '0')}</td><td>${d.seg}${d.tested ? '' : ' (not tested around it)'}</td><td>${d.truth}</td><td>${d.actual || 'none'}</td></tr>`).join('')}</table>` : '<p class="fine">No level was recorded.</p>'}
      <h3>Checklist</h3><ul class="nx-check" id="nxCheck">${list.map((c) => `<li class="${c.met === null ? 'na' : c.met ? 'ok' : 'bad'}" data-id="${c.id}"><b>${c.met === null ? 'Did not apply' : c.met ? 'Met' : 'Not met'}</b> ${esc(c.text)}</li>`).join('')}</ul>
      <p class="fine">The checklist is an original AI draft read from your timeline by rule. No faculty member has reviewed it or the model behind the numbers: the block's peak follows a published average for dose, sex, height, weight and age, and its timing, the effect of position, and the size of the fall in pressure and heart rate are engineering assumptions. ${K.kind === 'labor' ? NOT_MODELED.labor : NOT_MODELED.spinal}</p>${src('huang', 'label', 'hocking', 'qrh')}
      ${btn('again', 'Run it again', 'A new attempt is kept beside this one.', { go: true })}`, () => { document.getElementById('wPlace').classList.remove('nx'); ui.wide(false); endCase(); });
    E.classList.add('nx'); E.dataset.nxStage = 'done'; ui.wide(true); E.querySelector('[data-a=again]').onclick = () => { const k = K.kind; endCase(); start(k); }; }
  function save_() { const s = K.summary(); G.attempts.push({ t: Date.now(), ...s }); if (G.attempts.length > 30) G.attempts.splice(0, G.attempts.length - 30);
    recordAttempt(state, { objective: `neuraxial.${K.kind}.checklist`, item: K.patient.id, evidence: 'applied', correct: s.met === s.of, picked: `${s.met}/${s.of}`, where: room });
    if (s.declared.length) recordAttempt(state, { objective: 'neuraxial.sensory-level', item: K.patient.id + ':level', evidence: 'applied', correct: s.declared.some((d) => d.right && d.tested), picked: s.declared.map((d) => d.seg).join(','), where: room });
    (state.game.progress ||= {})[K.kind === 'labor' ? 'laborEpiduralDone' : 'spinalDone'] = true; persist(); return s; }
  function endCase() { if (spot) spot.set(null); spot = null; K = null; api.case = null; api.room = null; sheet = null; api.speed = 1; }

  async function start(kind) { if (busyElsewhere()) return world.toast('A case is under way in another room. Finish it first.', 5);
    const laborDone = G.attempts.filter((a) => a.kind === 'labor').length; K = api.case = createNeuraxialCase(kind, { catheter: laborDone % 2 === 1 ? 'intrathecal' : 'epidural' }); api.room = room; sheet = null; api.speed = 1; how = 'cold';
    await figure(room, kind); spot = nearestSpot(room); stand(room); paint(); }

  function roomPanel(key) { room = key; if (K && api.room === key) return paint(); const R = ROOMS[key], mine = G.attempts.filter((a) => R.kinds.includes(a.kind)), last = mine.at(-1);
    const E = ui.panel(key, `<small>${R.small}</small><h2>${key === 'labor' ? 'A labor room.' : 'A procedure room.'}</h2><p>${key === 'labor' ? 'A bed against an oak head wall, a monitor, supplies. Today: a fictional adult in labor who has asked for an epidural.' : 'A stretcher with space to stand at its head, a monitor and supplies. Today: fictional adults for knee surgery under spinal anesthesia.'}</p>
      ${ui.state3([['works', key === 'labor' ? 'A labor epidural as a guided procedure and a case: position, landmarks, sterile set-up, local, loss of resistance, catheter, test dose, incremental dosing, level check, treatment of low pressure, and a debrief from your own timeline. Saved.' : 'A spinal anesthetic as a whole case, and a second case in which you take over a rising block: landmarks, sterile set-up, local, the needle through its layers, drug and dose, then the block\'s height, the pressure and heart rate it causes, level and motor checks on the body, treatment, recovery, and a debrief from your own timeline. Saved.'],
        ['approx', 'The block follows a published average for dose, sex, height, weight and age. How fast it rises and wears off, what position does, and how far the pressure and heart rate fall are engineering assumptions. The checklist is an AI draft. None of it has been reviewed by faculty.'],
        ['not', key === 'labor' ? NOT_MODELED.labor + ' Central line placement, which this room was first planned for, is not built.' : NOT_MODELED.spinal + ' Central line placement is not built.']])}
      ${R.kinds.map((k, i) => btn('start', TITLES[k][0], TITLES[k][1], { arg: k, go: i === 0, off: busyElsewhere() })).join('')}
      ${last ? `<p class="fine">Your last attempt: ${last.met} of ${last.of} checklist items${last.peakSegment ? `, block to ${last.peakSegment}` : ''} (${new Date(last.t).toLocaleDateString()}). ${mine.length} kept.</p>` : ''}
      ${key === 'labor' ? '<p class="fine nx-fetal"><b>No fetal physiology is modeled.</b> The patient is an adult; nothing on any screen in this room is a fetal value.</p>' : ''}`);
    E.querySelectorAll('[data-a=start]').forEach((b) => (b.onclick = () => { sfx('tap'); start(b.dataset.arg); })); figure(key, R.kinds[0]); }
  for (const key of Object.keys(ROOMS)) if (ST[key]) api.open[key] = () => roomPanel(key);

  // ---- the regional bay: the sequence opens at the stretcher, and the unit shows one recorded, licensed picture
  // data/world/pilot-content.json says which ultrasound content may be shown in the pilot and why (provenance, roadmap row S7).
  let CONTENT = null, US = null, bayInset = false, clockAcc = 0; const ROOT = new URL('../../', import.meta.url);
  try { CONTENT = await fetch(new URL('data/world/pilot-content.json', ROOT)).then((r) => (r.ok ? r.json() : null)); } catch (e) { CONTENT = null; }
  let SET = null; try { SET = await contentSet(); } catch (e) { SET = null; }      // the one content switch (core/contentSet.js): the pilot set has no clip trainer
  const IS = CONTENT && CONTENT.interscalene ? CONTENT.interscalene : null, trainer = !!(SET && SET.ultrasoundTrainer);
  if (IS) { try { US = await fetch(new URL(IS.source, ROOT)).then((r) => (r.ok ? r.json() : null)); } catch (e) { US = null; }
    const img = new Image(); img.onload = () => { const cl = clinical(); if (cl) cl.recorded = { img, view: 'INTERSCALENE VIEW', credit: 'Beals et al., Ultrasound J 2019, Fig. 2 · CC BY 4.0 · cropped' }; }; img.src = new URL(IS.image, ROOT).href; }
  api.content = { trainer, interscalene: !!IS };
  if (ST.regional) api.open.regional = () => { const P = (state.game.progress ||= {}); let labeled = false; figure('regional');
    const pic = () => (IS ? `<figure style="margin:0"><img class="nx-us" id="nxUs" alt="Recorded ultrasound picture of the side of the neck: the interscalene view" src="${new URL(labeled ? IS.imageLabeled : IS.image, ROOT).href}"><figcaption class="fine" id="nxUsCap"><b>${esc(IS.onScreenLabel)}</b><br>A published still picture of a healthy volunteer${labeled ? ', with the authors\' own labels: SCM sternocleidomastoid, AS anterior scalene, MS middle scalene, C5 to C7 roots, CA carotid artery' : ''}. The source does not state which side is medial or the depth unit; orientation has not been checked by faculty. Moving a probe changes nothing, and no probe handling is assessed. <a href="https://doi.org/10.1186/s13089-019-0131-x" target="_blank" rel="noopener">Source</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · <a href="credits.html" target="_blank" rel="noopener">Credits</a></figcaption></figure><button class="row" data-m="lab"><b>${labeled ? 'Hide the authors\' labels' : 'Show the authors\' labels'}</b><span>Labels are the paper\'s own, burned into its figure.</span></button>` : '');
    const draw = () => { const E = ui.panel('regional', `<small>Regional practice</small><h2>A block bay.</h2><p>A curtained bay: stretcher, ultrasound unit, monitor, supplies. A stand-in figure lies on the stretcher. The reasoning work for this room opens here, at the stretcher, with the anatomical model beside the bed.</p>
        ${ui.state3([['works', 'The regional sequence, opened at this stretcher: a narrated explanation, the four levels, unlabeled identification, a case, and practice questions. Recorded.' + (IS ? ' The unit and this panel show one recorded ultrasound picture of the interscalene view from an open-access paper.' : '')], ['approx', 'The picture is a single published still of a volunteer, labeled by its authors. The model beside the bed is the gallery\'s plexus model; the room is held still while it is open.'], ['not', 'A live or simulated ultrasound image, needle practice, probe handling and patient positioning. No needle or probe skill is recorded here.' + (trainer ? '' : ' The recorded-clip trainer is not in this build: the licence of its clips could not be established.')]])}
        <button class="row go" data-m="seq"><b>Run the regional sequence at the stretcher</b><span>The model opens beside the bed. Recorded.</span></button>${pic()}${trainer ? '<button class="row" data-m="us"><b>Open the recorded-ultrasound trainer</b><span>Recorded clips, in a new tab.</span></button>' : ''}
        <p class="fine">Equipment models, each CC BY 4.0 and changed for this room: ultrasound unit by Liuuzaki; stretcher by meeww; curtains and vital signs monitor by Ethan Cragun; supply cart by NicolasVB; IV pole by Mouch; suction set by Dwayne.Barnett. <a href="../assets/LICENSES.md" target="_blank" rel="noopener">Full credits</a>.</p>`); E.classList.remove('nx');
      const on = (sel, fn) => { const b = E.querySelector(sel); if (b) b.onclick = () => { sfx('tap'); fn(); }; };
      on('[data-m=lab]', () => { labeled = !labeled; draw(); }); on('[data-m=us]', () => window.open(new URL(SET.ultrasoundTrainer, ROOT).href, '_blank', 'noopener'));
      on('[data-m=seq]', () => { const st = ST.regional, mode = P.regionalDone ? 'r-case' : 'r-intro'; ui.close(); persist(); { const eye = new THREE.Vector3(st.at[0], 1.6, st.at[1]), dir = new THREE.Vector3(...st.look).sub(eye), right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), a = innerWidth >= 900 ? 0.4 : 0; world.view(eye.toArray(), eye.clone().add(dir.clone().multiplyScalar(Math.cos(a))).add(right.multiplyScalar(dir.length() * Math.sin(a))).toArray(), 50, 0); } setTimeout(() => wipe(() => enterHall(mode, 'regional')), 250); }); };      /* the bedside view, framed in the part of the screen the model will not cover */
    draw(); };

  // ---- every frame: the patient's clock runs only while this room's panel is open on a case
  api.update = (dt) => { if (bayInset && !document.body.dataset.bay) { bayInset = false; world.inset(0, 0, 0, 0); }
    if (!K || K.stage === 'done') return; const E = document.getElementById('wPlace'); if (E.hidden || !E.querySelector('#nxClock')) return;
    const n0 = K.log.length; clockAcc += Math.min(dt, 0.25) * api.speed; if (clockAcc >= 0.1) { const d = Math.floor(clockAcc * 10) / 10; clockAcc -= d; K.step(d); } paintT += dt; const v = K.now();
    if (spot) spot.set(K.S.monitors ? { hr: v.hr, sbp: v.sbp, dbp: v.dbp, spo2: v.spo2, temp: v.temp, rr: v.rr, live: true, when: `${K.patient.name} · ${v.clock}` } : null);
    if (paintT > 0.4) { paintT = 0; const set = (id, t) => { const e = document.getElementById(id); if (e && e.textContent !== String(t)) e.textContent = t; }; set('nxClock', v.clock); if (K.S.monitors) { set('nxHr', v.hr); set('nxBp', `${v.sbp}/${v.dbp}`); set('nxSp', v.spo2); set('nxRr', v.rr); const box = document.getElementById('nxVitals'); if (box && K.S.baseline) box.classList.toggle('low', v.sbp < 0.8 * K.S.baseline.sbp || v.hr < 50 || v.spo2 < 90); } }
    if (K.log.length !== n0) { const box = document.getElementById('nxSaid'); if (box) box.innerHTML = K.log.filter((e) => !e.hidden && e.kind !== 'stage').slice(-3).map((e) => `<p class="${e.kind}">${esc(e.text)}</p>`).join(''); } };
  return api;
}
