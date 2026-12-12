/** or_steps.js: the rest of the case by hand in a headset (11 Dec 2026, after the owner's second run in the glasses on dec679f). EMULATED ONLY (IWER hands,
 *  tools/xr_owner3_check.py): nothing here has been seen on a headset. Not accepted by the owner. Not reviewed by faculty.
 *
 *  The owner: "you can't even open up the mouth with your hands"; "I should be able to use my pointer finger to check the eyelids to see if there's a reflex"; "what if
 *  I don't have that [the step list] in front of me? ... there's no way to advance forward"; "You can manually give breaths while you're listening for gastric sounds ... and
 *  then you listen to the lungs ... left chest around nipple line, and then right ... you should see tube misting, and then you can confirm with end tidal CO2".
 *
 *  WHAT THIS KIT ADDS (XR only: with world.xrOn false nothing here is drawn or usable, and the flat page is as before)
 *    mouth      pinch and hold at the chin: the mouth opens (js/or_tube.js takes kit.handJaw as the least opening); drawing the pinch away opens it wider. Registers `open`.
 *    lash       a pointing fingertip (or a pinch) on a lid: the case's own `lash` finding; a patient who still has the reflex blinks.
 *    said       a small sign over the patient's chest shows the case's last sentence for a few seconds (the same sentences the step list shows), and the tube's depth
 *               at the teeth while a hand moves it. The sign says nothing the list does not.
 *    listen     a stethoscope on the head plate: taken in a hand, its chest piece held on the stomach, the left chest or the right chest while a breath goes in gives
 *               what is heard there. Over the stomach with the engine's tube in and a breath moving registers `epigastric`; both sides of the chest register `breath`.
 *    look       head turned to the chest, to the tube at the mouth, or to the monitor for LOOK.s seconds while a breath moves registers `chest`, `mist`, `etco2`.
 *    mist       a faint fogging on the tube outside the lips with each breath out, when gas is moving through a tube that is in the airway.
 *    secure     a strip of tape from beside the roll, opened over the tube at the lips, registers `secure`.
 *  Each step is the case's own action (js/cases.js C.act), once; a step already done is not done again.
 *
 *  WHAT IS HEARD (HEARD below) IS AN ENGINEERING ASSUMPTION AND NEEDS FACULTY REVIEW. It is decided from where the tube's tip is in this build's airway model
 *  (js/airway_model.js: tracheal, a main bronchus, the oesophagus) and from whether a breath is being given, not from the engine: the engine simulates neither one-lung
 *  ventilation nor gas in the stomach, so with the tip in a bronchus or the oesophagus the monitor shows what the engine shows for "no tube" and only the stethoscope differs.
 *  Sounds are two synthetic noises (js/audio.js), not recordings. The stethoscope, the tape strip and the fogging are stand-ins made in code (no model of either is in the repo).
 *  Every distance and time in SET is an engineering assumption. No dose, threshold, alarm or score is added.
 */
import * as THREE from 'three';
import { sfx } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const SET = { jawBase: 0.85, jawMax: 1.25, jawPullM: 0.035, jawOpenS: 0.35, jawKeepS: 40, jawDone: 0.6, siteR: 0.075, siteUp: 0.09, breathS: 1.6, lookDeg: 13, lookS: 1.2, lookMaxM: 2.6, secureR: 0.05, signS: 6, creditS: 8, creditHandS: 240 };
const HEAD_PLATE = { steth: [0.255, 0.014, -0.63], tape: [0.235, 0.0135, -0.915] };      // metres from the table centre at the table's top (js/or_emerge.js has the roll at 0.235, -0.985 and the Yankauer at 0.2, -0.78)
const SITE = { stomach: 'the stomach', L: 'the left chest', R: 'the right chest' };
/** THE ENGINE DOES NOT TAKE HAND BREATHS THROUGH A TUBE (js/cases.js C.squeeze: "Hand ventilation through a tube is not in this simulation yet"). With the circuit on the tube a squeeze of the bag is still HEARD and SEEN here (the stethoscope,
 *  the fogging), from this build's airway model, so that a tube in the wrong place can be found before the ventilator is on; it moves no gas in the patient's physiology, the chest does not rise and the monitor shows none of it. The steps heard or seen that way are
 *  registered when the engine first has a breath moving (the ventilator), if that is within SET.creditHandS. Said once, in these words: */
const HAND_NOTE = 'Hand breaths through the tube are heard and seen here, but this build does not ventilate the patient with them: turn the ventilator on.', ENGINE_SAYS = /^(Hand ventilation through a tube is not in this simulation yet|The mask is not on the patient)/;

export function mountSteps({ world, hands, periop }) {
  let ctx = null, C = null, P = null, root = null, M = null, st = null;
  const xr = () => !!world.xrOn, snap = () => C.runner.snapshot(), T = () => (C ? C.runner.simTime : 0);
  const kitOf = (n) => (periop && periop.kits ? periop.kits.find((k) => k.name === n) : null), tubeKit = () => kitOf('orTube'), airKit = () => kitOf('orAirway');
  const log = (what, more = {}) => { if (!st) return; st.events.push({ t: +T().toFixed(1), what, ...more }); if (st.events.length > 160) st.events.shift(); };
  const doStep = (id, via, sayText = null) => { if (!C || C.done[id]) return null; st.acting = id; st.actSay = sayText; let r; try { r = ctx.act(id); } finally { st.acting = null; st.actSay = null; }
    if (r && r.ok && C.done[id]) { st.byHand[id] = { t: +T().toFixed(1), via }; log('step', { step: id, via }); ctx.dirty(); } else log('step_refused', { step: id, via, said: r && r.say }); return r; };

  /** A step that was heard or seen during a breath is registered when the engine has that breath moving (a squeeze of the bag reaches the engine when the hand lets go, a moment after it is heard): asked for here, tried each frame for SET.creditS. The
   *  engine's own test is the case's (js/cases.js `breathing`): the same fields. */
  const moving = (s) => (s.effectiveMV ?? 0) >= 0.5 || (s.mechanicalMV ?? 0) >= 0.5 || (s.spontaneousMV ?? 0) >= 0.5 || s.ppvActive === true;
  const want = (id, via, sayText = null, long = false) => { if (!st || C.done[id] || st.pending.some((q) => q.id === id)) return; st.pending.push({ id, via: long ? via + ' (a hand breath through the tube: registered when the engine had a breath moving)' : via, sayText, until: performance.now() + (long ? SET.creditHandS : SET.creditS) * 1000 }); };

  // ------------------------------------------------------------------ the made-up things
  function build() { if (root) return; root = new THREE.Group(); root.name = 'steps_kit'; const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o });
    // the stethoscope: a chest piece (its diaphragm down, at the origin), a stem, and a length of tubing lying back from it. A STAND-IN (about 700 triangles).
    const steth = new THREE.Group(); steth.name = 'stethoscope'; const steel = mat(0xb9c0c6, { metalness: 0.85, roughness: 0.3 }), black = mat(0x1d2226, { roughness: 0.7 });
    const piece = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.0235, 0.011, 28), steel); piece.position.y = 0.0055; piece.name = 'steth_piece';
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0235, 0.0022, 8, 28), black); rim.rotation.x = Math.PI / 2; rim.position.y = 0.0015;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.03, 10), steel); stem.rotation.z = Math.PI / 2; stem.position.set(0.03, 0.011, 0);
    const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.043, 0.011, 0), V(0.09, 0.009, 0.004), V(0.15, 0.006, 0.03), V(0.2, 0.005, 0.09), V(0.21, 0.005, 0.17)]), 24, 0.0048, 8), black); hose.name = 'steth_tubing';
    steth.add(piece, rim, stem, hose); steth.userData.bell = V(0, 0, 0);
    // the rings that show where to listen, drawn only while the stethoscope is in a hand
    const ringM = new THREE.MeshBasicMaterial({ color: 0xf0b45a, transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }), rings = {};
    for (const k of Object.keys(SITE)) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0028, 8, 32), ringM.clone()); r.rotation.x = Math.PI / 2; r.name = 'steth_site_' + k; r.renderOrder = 50; r.userData.noOcclude = true; r.raycast = () => {}; r.visible = false; rings[k] = r; }
    // the strip of tape for the tube, and the band it leaves across the tube at the lips
    const tapeM = mat(0xf2f1ec, { roughness: 0.7, side: THREE.DoubleSide }); const strip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.0008, 0.018), tapeM); strip.name = 'tube_tape_strip'; strip.userData.noOcclude = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.0012, 0.016), tapeM); band.name = 'tube_tape_band'; band.visible = false; band.raycast = () => {};
    // the fogging on the tube: a soft white patch that faces the eye
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); mist.scale.set(0.035, 0.035, 1); mist.name = 'tube_mist'; mist.raycast = () => {}; mist.userData.noOcclude = true; mist.visible = false;
    // the sign
    const sc = document.createElement('canvas'); sc.width = 1024; sc.height = 208; const tex = new THREE.CanvasTexture(sc); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44 * 208 / 1024), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false })); sign.name = 'steps_sign'; sign.raycast = () => {}; sign.userData.noOcclude = true; sign.visible = false; sign.renderOrder = 40;
    // the rings, the fogging and the sign are drawn as they are (unlit): they go into the scene itself, not through the room's lighting (js/institute.js place re-makes materials for the room's light)
    const fx = new THREE.Group(); fx.name = 'steps_fx'; fx.add(...Object.values(rings), mist, sign);
    root.add(steth, strip, band); M = { steth, rings, strip, band, mist, sign, sc, tex, fx }; }
  function paintSign(text, ok) { const g = M.sc.getContext('2d'), W = M.sc.width, H = M.sc.height; g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(5,8,11,.9)'; g.beginPath(); g.roundRect ? g.roundRect(4, 4, W - 8, H - 8, 26) : g.rect(4, 4, W - 8, H - 8); g.fill(); g.lineWidth = 5; g.strokeStyle = ok ? 'rgba(255,255,255,.35)' : '#f0b45a'; g.stroke();
    g.fillStyle = '#f4f4f2'; g.textAlign = 'center'; g.textBaseline = 'middle'; let px = 54; const fit = (p) => { g.font = `600 ${p}px "Inter Tight", system-ui, sans-serif`; const words = String(text).split(' '), lines = ['']; for (const w of words) { const t = lines[lines.length - 1] ? lines[lines.length - 1] + ' ' + w : w; if (g.measureText(t).width > W - 70 && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t; } return lines; };
    let lines = fit(px); while (lines.length > 3 && px > 30) { px -= 6; lines = fit(px); } lines = lines.slice(0, 3); const lh = px * 1.18, y0 = H / 2 - (lines.length - 1) * lh / 2; lines.forEach((l, i) => g.fillText(l, W / 2, y0 + i * lh)); M.tex.needsUpdate = true; }
  const tell = (text, ok = true) => { if (!st || !M) return; st.sign = { text, ok, until: performance.now() + SET.signS * 1000 }; paintSign(text, ok); };

  // ------------------------------------------------------------------ where things on the patient are (the figure may have been moved: asked every time)
  const W = (l) => (l && P ? P.root.localToWorld(l.clone()) : null);
  const mouthW = () => W(P && P.lm && P.lm.mouth), chestW = () => W(P && P.lm && P.lm.chest);
  const lidW = (k) => { const tp = periop && periop.props ? periop.props.tapes : [], f = tp[k] && tp[k].userData.fit; if (f && f.centre) return W(V(...f.centre)); return W(P && P.lm && (k ? P.lm.eyeR : P.lm.eyeL)); };
  /** The patient's own directions in the room, from the mouth and the chest: toward the feet, and toward the patient's left. */
  function axes() { const m = mouthW(), c = chestW(); if (!m || !c) return null; const feet = c.clone().sub(m).setY(0).normalize(), left = V(0, 1, 0).cross(feet).normalize(); return { m, c, feet, left }; }
  const chinW = () => { const a = axes(); return a ? a.m.clone().addScaledVector(a.feet, 0.028).add(V(0, -0.004, 0)) : null; };
  function sites() { const a = axes(); if (!a) return null; return { L: a.c.clone().addScaledVector(a.left, 0.095).addScaledVector(a.feet, 0.02), R: a.c.clone().addScaledVector(a.left, -0.095).addScaledVector(a.feet, 0.02), stomach: a.c.clone().addScaledVector(a.feet, 0.21).addScaledVector(a.left, 0.03).add(V(0, -0.015, 0)) }; }
  const sample = () => (world.xrSample ? world.xrSample() : []);

  // ------------------------------------------------------------------ what a stethoscope hears  (ENGINEERING ASSUMPTION, NEEDS FACULTY REVIEW: see the header)
  function tubeNow() { const tk = tubeKit(), s = tk && tk.state ? tk.state() : null, t = s && s.tube; return { inMouth: !!(t && t.where === 'mouth'), state: t ? t.state : null, depthCm: t ? t.depthCm : 0, circuitOn: !!(s && s.circuitAt === 'tube'), cuffMl: s ? s.cuffMl : 0, scopeIn: !!(s && s.scope && s.scope.where === 'mouth') }; }
  function breathNow() { const s = snap(), now = performance.now(), bag = now - st.bagAt < SET.breathS * 1000; if (bag) return 'bag'; if (s.ventMode && s.tv > 50) return 'vent'; if (s.spont && s.spontaneousTV > 60) return 'own'; return null; }
  /** Where gas goes with a breath now: 'both' lungs, 'left' or 'right' only, the 'stomach', or nowhere (null). */
  function gasTo(by) { const s = snap(), t = tubeNow(), ak = airKit();
    if (s.airwayDevice === 'intubated') return 'both';
    if (t.inMouth && t.state && t.state !== 'in_mouth' && t.state !== 'out') { if (by === 'own') return 'both'; if (!t.circuitOn) return null; if (t.state === 'tracheal' || t.state === 'cuff_at_folds' || t.state === 'between_folds') return 'both'; const mm = /^mainstem_(left|right)/.exec(t.state); if (mm) return mm[1]; if (t.state === 'esophageal') return 'stomach'; return null; }
    if (by === 'own') return 'both'; return ak && ak.onFace ? 'both' : null; }
  const HEARD = { stomach: (to) => (to === 'stomach' ? ['Gurgling over the stomach with the breath.', 'gurgle'] : ['Nothing heard over the stomach.', null]),
    L: (to) => (to === 'both' || to === 'left' ? ['Breath sounds on the left.', 'breathsound'] : ['No breath sounds on the left.', null]), R: (to) => (to === 'both' || to === 'right' ? ['Breath sounds on the right.', 'breathsound'] : ['No breath sounds on the right.', null]) };
  function listen(site, by) { const to = gasTo(by), [text, snd] = HEARD[site](to); st.heard[site] = { t: +T().toFixed(1), to, text }; if (snd) sfx(snd); log('heard', { site, by, gasTo: to, text }); tell(text, true); ctx.say(text);
    const eng = snap().airwayDevice === 'intubated';
    const long = by === 'bag' && tubeNow().inMouth; if (long && !st.handTold) { st.handTold = true; ctx.say(HAND_NOTE, false); }
    if (site === 'stomach' && eng && to !== 'stomach') want('epigastric', 'stethoscope on the stomach during a breath', text, long);
    if (eng && st.heard.L && st.heard.R && st.heard.L.to === 'both' && st.heard.R.to === 'both' ) want('breath', 'stethoscope on the left and the right chest during a breath', 'Breath sounds on both sides.', long); }

  // ------------------------------------------------------------------ the things
  function things() { const add = (o) => { st.things.push(o.id); return hands.add(o); };
    add({ id: 'mouth:open', group: 'case', kind: 'hold', pad: 0.04, reach: 1.6, at: () => chinW(), label: () => 'Mouth: pinch and hold at the chin to open it', verb: 'Open the mouth',
      when: () => { if (!xr() || !C || hands.held) return false; const t = tubeNow(), ak = airKit(); return !t.inMouth && !t.scopeIn && !(ak && ak.onFace) && snap().airwayDevice !== 'intubated'; },
      start: () => { const c = chinW(); let best = null; for (const h of sample()) { if (!h.ok || !c) continue; const d = h.point.distanceTo(c); if (!best || d < best.d) best = { d, i: h.i, p0: h.point.clone() }; } st.jaw.hold = { t0: performance.now(), i: best ? best.i : null, p0: best ? best.p0 : null }; log('mouth_pinched'); },
      end: () => { if (!st.jaw.hold) return; st.jaw.hold = null; st.jaw.leftAt = performance.now(); log('mouth_let_go', { jaw: +st.jaw.v.toFixed(2) }); } });
    for (const k of [0, 1]) add({ id: 'lash@' + 'LR'[k], group: 'case', kind: 'press', pad: 0.018, reach: 1.6, at: () => lidW(k), label: () => `${k ? 'Right' : 'Left'} eyelashes: touch to check the reflex`, verb: 'Touch the lashes',
      when: () => xr() && !!C && !hands.held && !(C.done.eyes && !C.done.untape) && !(airKit() && airKit().onFace),
      use: () => { const s = snap(), present = s.status < 2; if (present && periop.blink) periop.blink(); log('lash_touched', { lid: 'LR'[k], present });
        if (!C.done.lash) { const r = doStep('lash', 'a fingertip on the lashes'); if (r && r.say) tell(r.say); } else { const text = present ? 'Eyelash reflex still present.' : 'No eyelash reflex.'; ctx.say(text); tell(text); } return true; } });
    st.stethTh = add({ id: 'steth', group: 'case', kind: 'take', obj: M.steth, pad: 0.035, reach: 1.6, hand: { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 }, label: () => 'Stethoscope', verb: 'Pick up', holdHint: 'Hold it on the stomach, then on each side of the chest, while a breath goes in.', when: () => xr() && !!C,
      onTake: () => { log('steth_taken'); return true; }, onBack: () => { log('steth_back'); } });
    st.tapeTh = add({ id: 'tubetape', group: 'case', kind: 'take', obj: M.strip, pad: 0.03, reach: 1.6, hand: { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 }, label: () => 'Tape for the tube', verb: 'Pick up', holdHint: 'Open your hand over the tube at the lips.',
      when: () => xr() && !!C && !C.done.secure && !st.secured && tubeNow().inMouth && tubeNow().state !== 'in_mouth', onTake: () => { log('tube_tape_taken'); return true; }, onBack: () => { log('tube_tape_back'); } });
    add({ id: 'tubetape@lips', group: 'case', kind: 'place', pad: 0.035, reach: 1.6, at: () => lipsTube(), label: () => 'The tube at the lips', verb: 'Tape the tube here', takes: (h) => h === st.tapeTh, when: () => xr() && !!C && !C.done.secure,
      put: (h) => { const at = lipsTube(), d = at ? Math.min(h.obj.getWorldPosition(V()).distanceTo(at), hands.hand.getWorldPosition(V()).distanceTo(at)) : 9; if (d > SET.secureR) { ctx.say(`The tape is not on the tube (${Math.round(d * 100)} cm off): it goes back beside the roll.`, false); log('tube_tape_missed', { mm: Math.round(d * 1000) }); return false; }
        const r = doStep('secure', 'a strip of tape opened over the tube at the lips'); if (!r || !r.ok) { if (r && r.say) tell(r.say, false); return false; } st.secured = true; tell(r.say); return false; } }); }      /* the strip itself goes back beside the roll (and is hidden: the band on the tube is what is drawn) */
  const lipsTube = () => { const tk = tubeKit(); if (!tk || !tk.gripOf || !tubeNow().inMouth) return null; return tk.gripOf('tube', V()); };

  const kit = { name: 'orSteps',
    state() { if (!st) return null; const sv = sites(); return { jaw: +st.jaw.v.toFixed(3), jawHeld: !!st.jaw.hold, heard: st.heard, byHand: JSON.parse(JSON.stringify(st.byHand)), events: st.events.slice(-80), sign: st.sign ? st.sign.text : null, signShown: !!(M && M.sign.visible), mist: +(M ? M.mist.material.opacity : 0).toFixed(2), secured: st.secured, look: { ...st.look },
      at: { chin: chinW() && chinW().toArray(), lids: [0, 1].map((k) => { const w = lidW(k); return w && w.toArray(); }), sites: sv && Object.fromEntries(Object.entries(sv).map(([k, v]) => [k, v.toArray()])), steth: M ? M.steth.getWorldPosition(V()).toArray() : null, tape: M ? M.strip.getWorldPosition(V()).toArray() : null, lipsTube: lipsTube() && lipsTube().toArray() }, gasTo: { bag: gasTo('bag'), vent: gasTo('vent') }, tube: tubeNow() }; },
    begin(c) { ctx = c; C = c.C; P = c.P; build(); st = { jaw: { v: 0, hold: null, leftAt: 0 }, heard: {}, byHand: {}, events: [], things: [], sign: null, lastSaid: C ? C.said.length : 0, bagAt: -1e9, pending: [], handTold: false, look: { chest: 0, mist: 0, etco2: 0 }, listenKey: '', secured: false, acting: null, actSay: null, tubeLine: '', mistAt: -1e9, off: null };
      if (!hands || !C || !P) return; if (!root.parent) world.place(root, { at: V(c.TABLE.x, 1.0, c.TABLE.z - 0.8), room: c.room || 'or', envI: 0.5, shadow: false });
      if (!M.fx.parent) world.scene.add(M.fx);
      const Tb = c.TABLE; M.steth.position.set(Tb.x + HEAD_PLATE.steth[0], Tb.y + HEAD_PLATE.steth[1] - 0.014, Tb.z + HEAD_PLATE.steth[2]); M.steth.quaternion.identity(); M.steth.scale.set(1, 1, 1); M.strip.position.set(Tb.x + HEAD_PLATE.tape[0], Tb.y + HEAD_PLATE.tape[1], Tb.z + HEAD_PLATE.tape[2]); M.strip.quaternion.identity(); M.strip.scale.set(1, 1, 1); M.band.visible = false;
      things();
      // the words of a step this kit did are what was heard or seen, not the stock sentence; another kit's hook (js/or_tube.js) is asked first
      for (const id of ['epigastric', 'breath', 'chest', 'mist']) { const prev = C.hooks[id]; st['prev_' + id] = prev || null; C.hooks[id] = (how) => { const p = prev ? prev(how) : null; if (p && p.ok === false) return p; return st && st.acting === id && st.actSay ? { say: st.actSay } : p; }; }
      st.off = hands.on((e) => { if (!st) return; if (e.type === 'hold' && e.id === 'air:bag') st.bagAt = performance.now(); }); },
    end() { if (st) { for (const id of st.things) hands.remove(id); if (st.off) st.off(); if (C && C.hooks) for (const id of ['epigastric', 'breath', 'chest', 'mist']) { if (st['prev_' + id]) C.hooks[id] = st['prev_' + id]; else delete C.hooks[id]; } } const tk = tubeKit(); if (tk) tk.handJaw = 0; if (M) { M.sign.visible = false; M.mist.visible = false; M.band.visible = false; for (const r of Object.values(M.rings)) r.visible = false; if (M.fx.parent) M.fx.parent.remove(M.fx); } ctx = null; C = null; P = null; st = null; },
    update(dt, m) { if (!ctx || !C || !st || !P || !M) return; M.fx.visible = world.room === ctx.room; const on = xr() && M.fx.visible, now = performance.now(), s = snap(), tk = tubeKit(), t = tubeNow(), held = hands.held;
      M.steth.visible = on; M.strip.visible = on && (held === st.tapeTh || (!C.done.secure && !st.secured && t.inMouth && t.state !== 'in_mouth'));
      // ---- the mouth
      { const J = st.jaw; let want = 0;
        if (J.hold) { const h = J.hold.i == null ? null : sample().find((q) => q.i === J.hold.i), pull = h && J.hold.p0 ? h.point.distanceTo(J.hold.p0) : 0; want = SET.jawBase * clamp((now - J.hold.t0) / (SET.jawOpenS * 1000), 0, 1) + (SET.jawMax - SET.jawBase) * clamp(pull / SET.jawPullM, 0, 1); want = Math.max(want, J.keep || 0); J.keep = want; }
        else if (J.keep > 0) { const out = s.status >= 2, ak = airKit(); if (!out || now - J.leftAt > SET.jawKeepS * 1000 || (ak && ak.onFace) || t.inMouth || t.scopeIn) J.keep = 0; want = J.keep; }      /* an unresponsive patient's mouth stays as it was opened until an instrument is in it (js/or_tube.js then decides), the mask goes on, or SET.jawKeepS has passed; a responsive patient closes it */
        J.v = want; if (tk) tk.handJaw = on ? want : 0; if (on && want >= SET.jawDone && !C.done.open) { const r = doStep('open', 'a pinch at the chin'); if (r && r.say) tell(r.say); } }
      // ---- the sign: the case's last sentence, and the tube's depth while a hand moves it
      if (on) { if (C.said.length !== st.lastSaid) { st.lastSaid = C.said.length; const q = C.said[C.said.length - 1]; if (q && q.text && !(t.inMouth && t.circuitOn && ENGINE_SAYS.test(q.text))) tell(q.text, q.ok !== false); }      /* the engine's refusal of a hand breath through the tube is not put on the sign over what was just heard: HAND_NOTE has said it once */
        if (t.inMouth && tk && tk.dragTool && (tk.dragTool('xr-right') || tk.dragTool('xr-left')) === 'tube') { const where = t.state === 'between_folds' ? 'tip between the cords' : t.state === 'cuff_at_folds' ? 'cuff at the cords' : t.state === 'tracheal' && t.scopeIn ? 'cuff below the cords' : ''; const line = `Tube: ${Math.round(t.depthCm)} cm at the teeth${where ? ' · ' + where : ''}`; if (line !== st.tubeLine) { st.tubeLine = line; tell(line); } }      /* the depth is the marking at the teeth; what the tip is passing is said only for what the eye can see past the blade (the cords), never for where a tube that went elsewhere has gone */
        const a = axes(), cam = world.camera.getWorldPosition(V()); const show = !!st.sign && now < st.sign.until && !!a; M.sign.visible = show; if (show) { M.sign.position.copy(a.m).addScaledVector(a.feet, 0.3).add(V(0, 0.34, 0)); M.sign.lookAt(cam); } }
      else M.sign.visible = false;
      // ---- listening
      const sv = on && held === st.stethTh ? sites() : null; for (const k of Object.keys(SITE)) { const r = M.rings[k]; r.visible = !!sv; if (sv) { r.position.copy(sv[k]).add(V(0, 0.012, 0)); r.material.opacity = 0.85; } }
      if (sv) { const bell = M.steth.localToWorld(M.steth.userData.bell.clone()), hp = hands.hand.getWorldPosition(V()); let at = null; for (const k of Object.keys(SITE)) { const p = sv[k]; for (const q of [bell, hp]) { if (Math.hypot(q.x - p.x, q.z - p.z) <= SET.siteR && Math.abs(q.y - p.y) <= SET.siteUp) at = k; } }
        if (at) { M.rings[at].material.opacity = 1; const by = breathNow(); if (by) { const key = at + ':' + (by === 'bag' ? Math.round(st.bagAt) : Math.floor(T() / 4)); if (key !== st.listenKey) { st.listenKey = key; listen(at, by); } } else if (st.listenKey !== at + ':quiet') { st.listenKey = at + ':quiet'; tell(`Listening over ${SITE[at]}: no breath is being given.`, false); } } }
      // ---- looking: chest rise, misting, the capnogram
      const by = breathNow(), eng = s.airwayDevice === 'intubated';
      if (on && eng && by && by !== 'own') { const hand = by === 'bag'; const cam = world.camera, eye = cam.getWorldPosition(V()), fwd = cam.getWorldDirection(V()), cosL = Math.cos(SET.lookDeg * Math.PI / 180);
        const tgt = { chest: C.done.chest || hand ? null : chestW(), mist: C.done.mist ? null : lipsTube(), etco2: C.done.etco2 || !C.done.circuit ? null : monitorW() };
        for (const [id, p] of Object.entries(tgt)) { if (!p) continue; const d = p.clone().sub(eye), L = d.length(); if (L < SET.lookMaxM && d.normalize().dot(fwd) >= cosL) { st.look[id] += dt; if (st.look[id] >= SET.lookS) { st.look[id] = 0; want(id, 'looked at during a breath', null, hand); } } else st.look[id] = 0; } }
      if (st.pending.length) { const live = moving(s); st.pending = st.pending.filter((q) => { if (C.done[q.id] || now > q.until) return false; if (!live || (q.id === 'etco2' && !(s.capnogramPresent && s.etco2 > 5))) return true; const r = doStep(q.id, q.via, q.sayText); if (r && r.say && r.ok !== false) tell(r.say); return false; }); }
      // ---- the fogging: with each breath out through a tube that is in the airway
      { const to = by ? gasTo(by) : null, through = t.inMouth && (eng || (t.circuitOn && to && to !== 'stomach') || (by === 'own' && t.state && t.state !== 'in_mouth' && t.state !== 'esophageal')); let k = 0;
        if (on && through) { if (by === 'bag') { const e = (now - st.bagAt) / 1000; k = e > 0.5 && e < SET.breathS + 0.6 ? Math.sin(Math.PI * clamp((e - 0.5) / (SET.breathS + 0.1), 0, 1)) : 0; } else { const ph = m && m.wave ? (s.ventMode ? m.wave.ventPhase : m.wave.respiratoryPhase) : null; k = Number.isFinite(ph) && ph > 1 / 3 ? Math.sin(Math.PI * clamp((ph - 1 / 3) / (2 / 3), 0, 1)) : 0; } }
        const p = k > 0.02 ? lipsTube() : null; M.mist.visible = !!p; if (p) { M.mist.position.copy(p); M.mist.material.opacity = 0.55 * k; } else M.mist.material.opacity = 0; }
      // ---- the tape on the tube
      { const p = st.secured && t.inMouth ? lipsTube() : null, a = p ? axes() : null; M.band.visible = on && !!p && !!a; if (M.band.visible) { M.band.position.copy(p).addScaledVector(a.feet, 0.004).add(V(0, 0.004, 0)); M.band.quaternion.setFromUnitVectors(V(1, 0, 0), a.left); } if (st.secured && !t.inMouth) st.secured = false; } },
    record() { if (!st || (!Object.keys(st.byHand).length && !Object.keys(st.heard).length)) return null; return { byHand: st.byHand, heard: st.heard, events: st.events.slice(-80), note: 'hand actions of js/or_steps.js (mouth, lash reflex, stethoscope, looking, tube tape): each registers the case\'s own action once; what the stethoscope hears is decided from the airway model\'s tube position, an engineering assumption that needs faculty review; emulated headset only' }; },
    debriefHTML() { if (!st || !Object.keys(st.byHand).length) return ''; const rows = Object.entries(st.byHand).sort((a, b) => a[1].t - b[1].t).map(([id, q]) => `<li><b>${Math.floor(q.t / 60)}:${String(Math.floor(q.t % 60)).padStart(2, '0')}</b> ${C.label(id)}: ${q.via}</li>`).join('');
      return `<h3>Done by hand or by looking (headset)</h3><ul class="plain log">${rows}</ul><p class="fine">These steps are in the lists above once each. What the stethoscope hears comes from this build's airway model, an assumption not reviewed by faculty.</p>`; },
  };
  const monitorW = () => { try { const cl = ctx.clinical, mesh = cl && cl.screenIn ? cl.screenIn('monitor', ctx.room) : null; if (!mesh) return null; mesh.updateWorldMatrix(true, false); if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox(); return mesh.localToWorld(mesh.geometry.boundingBox.getCenter(V())); } catch (e) { return null; } };
  return kit;
}
