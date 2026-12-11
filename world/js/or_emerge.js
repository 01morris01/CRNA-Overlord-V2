/** or_emerge.js: the eyes and the emergence by hand (8 Dec 2026). EMULATED ONLY (IWER hands, tools/xr_manual_check.py): nothing here has been seen on a headset.
 *
 *  Until today a whole case in XR ran by tracked hands EXCEPT taping the eyes and everything from the surgeon's closing to the tube coming out, which were step buttons
 *  on the case panel. This kit puts the steps that have an object in the room into the hands. Each hand action calls the SAME action function the step button calls
 *  (js/cases.js C.act: `eyes`, `untape`, `suctionop`, `cuffdown`, `extubate`, `o2device`), exactly once, so C.done, the case's record, the engine's log, the XR panel's ticks,
 *  the vitals strip and the debrief are the ones the button writes. Nothing here is a clinical rule, a threshold, a dose, a score or a timer that completes a step.
 *
 *  WHAT IS A HAND ACTION, AND WHAT STAYS A BUTTON  (docs/pilot/XR-MANUAL-ACTIONS.md has the whole table and the reasons)
 *    eyes       take a strip from the roll at the head of the bed (a pinch), open the hand over a closed lid: one strip per lid; the second lid's strip registers `eyes`.
 *    untape     pinch a strip on a lid and pull it away (5 cm); the second strip registers `untape`.
 *    suctionop  take the Yankauer, bring its tip into the mouth and keep it there while the pinch is held (1 s of frame time in the zone; leave and it starts again).
 *    cuffdown   the cuff syringe (js/or_tube.js: onto the pilot balloon, press and hold) already lets the cuff down by hand; this kit registers the step when it is down.
 *    extubate   grip the tube (js/or_tube.js, pose mode) with the cuff DOWN and draw it back along its own route; once it is out past the lips the engine's extubate runs.
 *    o2device   the face mask (js/or_airway.js) put back over the nose and mouth after the tube is out.
 *    agent off, oxygen flow: the dials already are hand things (js/or_machine.js); turning the vaporizer to 0 sets C.agentOffAt, which the rubric reads (`+agentoff`).
 *  Stays a button (no object in the room, or an observation or a spoken line): closing, spont, loosen, reassess3, commands, obstruction, stable, handover, the train of four.
 *
 *  ENGINEERING ASSUMPTIONS (needs faculty review, not clinical content): the strip's size is periop.js's TAPE; a strip counts as on a lid within 3.5 cm of the lid's
 *  middle; a peel counts at 5 cm; the Yankauer's zone is 4 cm round the mouth and its dwell 1.0 s; the roll, the Yankauer and their places on the head plate are made up
 *  here (there is no tape-roll or Yankauer model in the repo: the suction set in the room is one fixed piece). Everything is in XR only: with world.xrOn false nothing here
 *  is drawn or usable, and the flat page behaves as before.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const SET = { placeR: 0.035, armR: 0.04, pullM: 0.05, suctionR: 0.04, suctionDwellS: 1.0 };      // metres, metres, metres, seconds of frame time: ENGINEERING ASSUMPTIONS
const CUFF_UP = 'The cuff has air in it: this build does not draw an inflated cuff back through the larynx. Syringe on the pilot balloon, press and hold, to let it down.';      // the sentence js/or_tube.js already gives for an inflated cuff
const SIDE = ['Left', 'Right'];      // periop.js tapes[0] is put from the figure's landmark eyeL, tapes[1] from eyeR
const HEAD_PLATE = { roll: [0.235, 0.0125, -0.985], yank: [0.2, 0.012, -0.78] };      // metres from the table centre at the table's top, patient's LEFT of the head plate (the mask waits on the right, js/or_airway.js MASK_HOME)

export function mountEmerge({ world, hands, periop }) {
  let ctx = null, C = null, P = null, root = null, M = null, built = false;
  let st = null;      // per case
  const xr = () => !!world.xrOn;
  const T = () => (C ? C.runner.simTime : 0);
  const mats = [];
  const mat = (color, o = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o }); mats.push(m); return m; };
  const tapes = () => (periop && periop.props ? periop.props.tapes : []);
  const tubeKit = () => (periop && periop.kits ? periop.kits.find((k) => k.name === 'orTube') : null);

  // ------------------------------------------------------------------ the made-up things (stand-ins: no model of either is in the repo)
  function build() {
    if (built) return; built = true; root = new THREE.Group(); root.name = 'emerge_kit';
    // 9 Dec 2026 (pilot/x3-grips2): the roll and the Yankauer are made up here (no model of either is in the repo) and now have a recognisable form, each under 1,500 triangles, built in code: the roll a ring of tape round a cardboard core with its free end
    // lifting off the ring; the strip a thin sheet with a darker edge so that it can be seen against a hand; the Yankauer a rigid handle, a curved rigid shaft, a bulb tip with two side holes, a thumb vent and a short stub of tubing. Sizes are ENGINEERING ASSUMPTIONS (a 25 mm wide roll of
    // 60 mm outer diameter; a 20 mm wide Yankauer handle; a 6 cm tubing stub); the Yankauer's tip is where it was (userData.tip), so the suction zone is unchanged.
    const tapeMat = mat(0xf2f1ec, { roughness: 0.7, side: THREE.DoubleSide }), edgeMat = mat(0x2e6f8e, { roughness: 0.6, side: THREE.DoubleSide }), coreMat = mat(0x8a6f4a, { roughness: 0.85 });
    const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
    const roll = new THREE.Group(); roll.name = 'tape_roll';
    const ring = new THREE.Mesh(lathe([[0.0205, -0.0125], [0.030, -0.0125], [0.030, 0.0125], [0.0205, 0.0125], [0.0205, -0.0125]], 32), mat(0xf4efe2, { side: THREE.DoubleSide })); ring.name = 'tape_ring';
    const core = new THREE.Mesh(lathe([[0.0165, -0.0131], [0.0206, -0.0131], [0.0206, 0.0131], [0.0165, 0.0131], [0.0165, -0.0131]], 24), coreMat); core.name = 'tape_core';
    const tab = (() => { const N = 8, pos = [], idx = [], R0 = 0.030, w = 0.0125; for (let i = 0; i <= N; i++) { const t = i / N, ang = -0.25 + t * 0.55, r = R0 + 0.0008 + t * t * 0.012, x = Math.cos(ang) * r, z = Math.sin(ang) * r - 0.0; const y = 0; pos.push(x, y - w, z, x, y + w, z); if (i) { const k = 2 * i; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, tapeMat); m.name = 'tape_tab'; return m; })();
    roll.add(ring, core, tab);
    // the strip taken from the roll: a thin sheet (a 0.6 mm box, 40 by 20 mm) with a 1.5 mm darker edge round it
    const g = new THREE.BoxGeometry(0.04, 0.0006, 0.02); const strip = new THREE.Mesh(g, tapeMat); strip.name = 'tape_strip'; strip.userData.noOcclude = true; roll.add(strip);
    const edges = (parent, m) => { for (const [w, d, x, z] of [[0.04, 0.0015, 0, 0.00925], [0.04, 0.0015, 0, -0.00925], [0.0015, 0.0170, 0.01925, 0], [0.0015, 0.0170, -0.01925, 0]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.0008, d), m); e.position.set(x, 0, z); e.name = 'tape_edge'; e.raycast = () => {}; e.userData.noOcclude = true; parent.add(e); } };
    edges(strip, edgeMat);
    // the Yankauer: handle (origin at its middle, the grip), a curved rigid shaft toward -Z ending in a bulb tip with two side holes, a thumb vent, a barbed connector and a short stub of tubing at the other end
    const yank = new THREE.Group(); yank.name = 'yankauer'; const clear = mat(0xdfeef2, { transparent: true, opacity: 0.85, roughness: 0.25 }), white = mat(0xeeeeee), dark = mat(0x23323a);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.16, 20), clear); handle.rotation.x = Math.PI / 2; handle.name = 'yank_handle'; yank.add(handle);
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 12), white); vent.position.set(0, 0.0105, -0.03); vent.name = 'yank_vent'; yank.add(vent);
    const ventHole = new THREE.Mesh(new THREE.CircleGeometry(0.0028, 10), dark); ventHole.rotation.x = -Math.PI / 2; ventHole.position.set(0, 0.0138, -0.03); yank.add(ventHole);
    const tipCurve = new THREE.CatmullRomCurve3([V(0, 0, -0.078), V(0, 0.001, -0.115), V(0, -0.006, -0.155), V(0, -0.025, -0.182), V(0, -0.04, -0.19)]); const shaft = new THREE.Mesh(new THREE.TubeGeometry(tipCurve, 20, 0.0072, 12), clear); shaft.name = 'yank_shaft'; yank.add(shaft);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 14, 10), clear); bulb.position.set(0, -0.04, -0.19); bulb.name = 'yank_bulb'; yank.add(bulb);
    for (const sx of [-1, 1]) { const hole = new THREE.Mesh(new THREE.CircleGeometry(0.0032, 10), dark); hole.position.set(sx * 0.0104, -0.0405, -0.19); hole.rotation.y = sx * Math.PI / 2; yank.add(hole); }
    const conn = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0088, 0.025, 14), white); conn.rotation.x = Math.PI / 2; conn.position.z = 0.0925; conn.name = 'yank_connector'; yank.add(conn);
    const barb = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0075, 0.012, 14), white); barb.rotation.x = Math.PI / 2; barb.position.z = 0.111; yank.add(barb);
    const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0.115), V(0, -0.001, 0.14), V(0.006, -0.004, 0.168), V(0.015, -0.008, 0.185)]), 14, 0.0075, 10), mat(0xcfdde3)); hose.name = 'yank_tubing'; yank.add(hose);
    const stubEnd = new THREE.Mesh(new THREE.CircleGeometry(0.0075, 10), dark); stubEnd.position.set(0.015, -0.008, 0.185); stubEnd.lookAt(V(0.021, -0.011, 0.2)); yank.add(stubEnd);
    yank.userData.tip = V(0, -0.04, -0.19);
    // the proxy a peel takes hold of: a strip-sized sheet with the same edge, drawn only while it is in the hand
    const pm = mat(0xf2f1ec, { transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }); pm.visible = false; const pe = mat(0x2e6f8e, { transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }); pe.visible = false;
    const peel = [0, 1].map((k) => { const m = new THREE.Mesh(g, pm); m.name = 'tape_peel_' + 'LR'[k]; m.userData.noOcclude = true; m.raycast = () => {}; edges(m, pe); return m; });      /* never hit by a ray or a probe: it is only a handle */
    const peelVis = (v) => { pm.visible = v; pe.visible = v; };
    root.add(roll, yank); M = { roll, strip, yank, peel, peelMat: pm, peelVis };
  }
  const placeKit = (c) => { const Tb = c.TABLE; M.roll.position.set(Tb.x + HEAD_PLATE.roll[0], Tb.y + HEAD_PLATE.roll[1], Tb.z + HEAD_PLATE.roll[2]); M.strip.position.set(0.062, 0.0, 0); M.strip.quaternion.identity(); M.strip.scale.set(1, 1, 1); M.strip.visible = true;
    M.yank.position.set(Tb.x + HEAD_PLATE.yank[0], Tb.y + HEAD_PLATE.yank[1], Tb.z + HEAD_PLATE.yank[2]); M.yank.quaternion.setFromEuler(new THREE.Euler(0, Math.PI, 0)); M.yank.scale.set(1, 1, 1);      /* tip toward the patient's head, handle toward the crown */ };

  /** What is drawn: only in XR. The group itself stays as the world's room logic leaves it (js/institute.js place: visible in its room), so that the count of the room's visible objects is the same in the flat page and in a session (tools/xr_check.py); the things inside are what is shown or not. */
  const show = (on) => { if (M) { M.roll.visible = on; M.yank.visible = on; } };

  // ------------------------------------------------------------------ where the lids and the mouth are (the figure may have been moved: asked every time)
  const lidLocal = (k) => { const f = tapes()[k] && tapes()[k].userData.fit; if (f && f.centre) return V(...f.centre); const lm = P && P.lm && (k ? P.lm.eyeR : P.lm.eyeL); return lm ? lm.clone() : null; };
  const lidWorld = (k) => { const l = lidLocal(k); return l && P ? P.root.localToWorld(l) : null; };
  const mouthWorld = () => (P && P.lm && P.lm.mouth ? P.root.localToWorld(P.lm.mouth.clone()) : null);

  // ------------------------------------------------------------------ the record: what was done by hand, once each; what went wrong and was recovered
  const log = (what, more = {}) => { if (!st) return; st.events.push({ t: +T().toFixed(1), what, ...more }); if (st.events.length > 120) st.events.shift(); };
  const doStep = (id, via, more = {}) => {      // the step's own action, once. Never twice: a step already done is not asked again.
    if (!C || C.done[id]) return { ok: false, say: 'already done', already: true };
    st.acting = id; let r; try { r = C.act(id, { by: 'hand', via }); } finally { st.acting = null; }
    if (r && r.ok && C.done[id]) { st.byHand[id] = { t: +T().toFixed(1), via, ...more }; log('step', { step: id, via, ...more }); if (ctx) ctx.dirty(); } else log('step_refused', { step: id, via, said: r && r.say });
    return r; };

  function guards() {      // a step done by hand is not done again by the step's button: a neutral line, nothing recorded. A step the hand did not do is untouched (no hook beyond this).
    for (const id of ['eyes', 'untape', 'suctionop', 'cuffdown', 'extubate', 'o2device']) {
      C.hooks[id] = (how) => { if (how && how.by === 'hand') return st.acting === id ? null : { ok: false, say: 'Not from here.' };
        if (st && st.byHand[id] && C.done[id]) { log('repeat_ignored', { step: id }); return { ok: false, say: `${C.label(id)}: already done by hand.` }; } return null; }; } }

  // ------------------------------------------------------------------ the things
  function things() {
    const strip = M.strip, rollTh = null; void rollTh;
    // 1. a strip from the roll
    const stripThing = hands.add({ id: 'tape:strip', group: 'case', kind: 'take', obj: strip, pad: 0.03, reach: 1.6, hand: { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 },
      label: () => `Eye tape: a strip from the roll (${st.placed.filter(Boolean).length} of 2 on)`, verb: 'Pick up', holdHint: 'Open your hand over a closed eyelid.',
      when: () => xr() && !!C && !C.done.eyes && !(st.placed[0] && st.placed[1]),
      onTake: () => { log('strip_taken'); return true; },
      onBack: () => { log('strip_dropped', { recovered: 'back on the roll' }); reseat(); } });
    st.things.push('tape:strip');
    for (const k of [0, 1]) {
      hands.add({ id: 'tape@' + 'LR'[k], group: 'case', kind: 'place', pad: 0.03, reach: 1.6, at: () => lidWorld(k), label: () => `${SIDE[k]} eyelid, closed`, verb: 'Put the tape here',
        takes: (h) => h === stripThing, when: () => xr() && !!C && !C.done.eyes && !st.placed[k],
        put: (h) => { const lw = lidWorld(k), sw = h.obj.getWorldPosition(V()); const d = lw ? Math.min(sw.distanceTo(lw), hands.hand.getWorldPosition(V()).distanceTo(lw)) : 9;
          if (d > SET.placeR) { log('strip_off_the_lid', { lid: 'LR'[k], mm: Math.round(d * 1000), recovered: 'back on the roll' }); if (ctx) ctx.say(`The tape is not on the ${SIDE[k].toLowerCase()} lid (${Math.round(d * 100)} cm off): it goes back on the roll.`, false); return false; }
          st.placed[k] = true; log('strip_placed', { lid: 'LR'[k], mm: Math.round(d * 1000) }); reseat(); if (st.placed[0] && st.placed[1]) doStep('eyes', 'two strips on the lids'); else if (ctx) ctx.say(`Tape on the ${SIDE[k].toLowerCase()} lid. One more.`); return true; } });
      st.things.push('tape@' + 'LR'[k]);
      // 2. a strip pinched and pulled off
      const px = M.peel[k]; root.add(px);
      const th = hands.add({ id: 'tape:peel:' + 'LR'[k], group: 'case', kind: 'take', obj: px, pad: 0.03, reach: 1.6, hand: { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 },
        label: () => `Eye tape on the ${SIDE[k].toLowerCase()} lid`, verb: 'Pinch and pull', holdHint: 'Pull it away from the eye.',
        when: () => xr() && !!C && !C.done.untape && stripOn(k) && (!!C.startedEmergence || C.kind === 'emergence'),      /* the tape stays on until emergence: a hand reaching for the mask or the mouth took it off (owner's glasses run, 11 Dec 2026) */
        onTake: () => { st.peeling = k; st.arm[k] = false; M.peelVis(true); log('peel_begun', { lid: 'LR'[k] }); return true; },
        onBack: () => { st.peeling = null; M.peelVis(false); log('peel_let_go', { lid: 'LR'[k], recovered: 'the strip stays on the lid' }); } });
      th.home = { parent: P.root, pos: V(), quat: new THREE.Quaternion(), scale: V(1, 1, 1) }; st.peelTh[k] = th; st.things.push('tape:peel:' + 'LR'[k]);
    }
    // 3. the Yankauer
    const yankTh = hands.add({ id: 'suction:yankauer', group: 'case', kind: 'take', obj: M.yank, pad: 0.04, reach: 1.6, hand: { pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 },
      label: () => 'Yankauer suction', verb: 'Pick up', holdHint: 'Tip into the mouth; keep your fingers closed on it.', get: () => (st.dwell > 0 && !C.done.suctionop ? 'suctioning' : null),
      when: () => xr() && !!C, onTake: () => { st.dwell = 0; log('yankauer_taken'); return true; }, onBack: () => { st.dwell = 0; log('yankauer_put_back'); } });
    st.yankTh = yankTh; st.things.push('suction:yankauer');
  }
  const stripOn = (k) => !!st && !st.removed[k] && !!C && ((!!C.done.eyes && !C.done.untape) || st.placed[k]);
  /** The strip on the roll, ready for the next one (it was in a hand, or was just put on a lid). */
  function reseat() { if (!M) return; M.roll.attach(M.strip); M.strip.position.set(0.062, 0, 0); M.strip.quaternion.identity(); M.strip.scale.set(1, 1, 1); }

  // ------------------------------------------------------------------ the tube: the tube kit (js/or_tube.js) asks this when a hand draws a tube that the engine has back
  const handOut = {
    /** Called by the tube kit's moveTube when the tube the engine has is drawn back past where its cuff rests below the folds. true: let it follow the hand (XR only, cuff down); a sentence: refuse with it; null: the flat game's own answer. */
    withdraw(cuffMl) { if (!xr() || !C || !st) return null; if (cuffMl > 0.2) { if (!st.cuffRefused) { st.cuffRefused = true; log('withdraw_refused_cuff_up', { recovered: 'the tube stays; let the cuff down, then draw it back' }); } return CUFF_UP; } st.cuffRefused = false; if (!st.withdrawing) { st.withdrawing = true; log('withdrawal_begun'); } return true; },
    /** Called by the tube kit's leaveMouth when the tube is out past the lips with the engine still holding it: the case's own Extubate, once. */
    out() { if (!xr() || !C || !st) return false; if (C.done.extubate) return false; const r = doStep('extubate', 'tube drawn out past the lips by hand'); st.withdrawing = false; return !!(r && r.ok && C.done.extubate); },
  };

  // ------------------------------------------------------------------ the kit
  const kit = { name: 'orEmerge',
    handOut, state() { if (!st) return null; return { placed: st.placed.slice(), removed: st.removed.slice(), peeling: st.peeling, dwell: +st.dwell.toFixed(2), byHand: JSON.parse(JSON.stringify(st.byHand)), events: st.events.slice(), strip: M ? { visible: M.strip.visible, parent: M.strip.parent && M.strip.parent.name } : null, kit: M ? { roll: M.roll.position.toArray().map((v) => +v.toFixed(3)), yank: M.yank.position.toArray().map((v) => +v.toFixed(3)), tip: M.yank.localToWorld(M.yank.userData.tip.clone()).toArray().map((v) => +v.toFixed(3)) } : null, lids: [0, 1].map((k) => { const w = lidWorld(k); return w ? w.toArray().map((v) => +v.toFixed(3)) : null; }), mouth: (() => { const w = mouthWorld(); return w ? w.toArray().map((v) => +v.toFixed(3)) : null; })() }; },
    begin(c) { ctx = c; C = c.C; P = c.P; build(); st = { placed: [false, false], removed: [false, false], peeling: null, arm: [false, false], peelTh: [null, null], dwell: 0, byHand: {}, events: [], things: [], yankTh: null, acting: null, cuffRefused: false, withdrawing: false, outAfter: false, lastCuff: null };
      if (!hands || !C || !P) return; if (!root.parent) world.place(root, { at: V(c.TABLE.x, 1.0, c.TABLE.z - 0.8), room: c.room || 'or', envI: 0.5, shadow: false }); placeKit(c); show(xr());
      c.own('tapes'); guards(); things(); const tk = tubeKit(); if (tk) tk.handOut = handOut;
      st.off = hands.on((e) => onHands(e)); },
    end() { if (st) { for (const id of st.things) hands.remove(id); if (st.off) st.off(); } if (C && C.hooks) for (const id of ['eyes', 'untape', 'suctionop', 'cuffdown', 'extubate', 'o2device']) delete C.hooks[id]; const tk = tubeKit(); if (tk && tk.handOut === handOut) tk.handOut = null; for (const t of tapes()) t.visible = false; if (M) show(false); ctx = null; C = null; P = null; st = null; },
    repose() { if (st && st.peelTh) for (const k of [0, 1]) { const th = st.peelTh[k]; if (th && th.home) th.home.parent = P.root; } },
    update(dt) { if (!ctx || !C || !st || !P) return; const on = xr(); show(on); const s = C.runner.snapshot(), held = hands.held;
      // the strips on the lids: periop.js owns them no longer (c.own('tapes')): shown by what is done, or by hand while the second one is still to go. The same for the flat page with nothing placed by hand.
      for (const k of [0, 1]) { const t = tapes()[k]; if (!t) continue; t.visible = stripOn(k) && st.peeling !== k && t.parent === P.root; }
      M.strip.visible = !(st.placed[0] && st.placed[1]) && !C.done.eyes || held === things_th('tape:strip');
      // a peel's proxy rides on its lid until a hand has it
      for (const k of [0, 1]) { const th = st.peelTh[k]; if (!th) continue; const lw = lidWorld(k); if (!lw) continue; const lloc = P.root.worldToLocal(lw.clone()); th.home.parent = P.root; th.home.pos.copy(lloc); th.home.quat.identity();
        if (held !== th) { if (M.peel[k].parent !== P.root) P.root.add(M.peel[k]); M.peel[k].position.copy(lloc); M.peel[k].quaternion.identity(); M.peel[k].visible = stripOn(k); }
        else { const d = hands.hand.getWorldPosition(V()).distanceTo(lw);      // the hand's pinch point, not the strip's drawing (which flies in from where the hand was for its first frames): a pull needs a hand that was ON the strip (SET.armR) and has come away from it
          if (!st.arm[k] && d <= SET.armR) st.arm[k] = true; if (d > SET.armR * 1.5 && !st.arm[k]) st.arm[k] = false;
          if (st.arm[k] && d >= SET.pullM && !st.removed[k]) { st.removed[k] = true; st.peeling = null; M.peelVis(false); log('strip_peeled', { lid: 'LR'[k], mm: Math.round(d * 1000) }); hands.release(); M.peel[k].visible = false; P.root.attach(M.peel[k]);
            if (st.removed[0] && st.removed[1]) doStep('untape', 'two strips pulled off the lids'); else ctx.say(`Tape off the ${SIDE[k].toLowerCase()} lid. One more.`); } } }
      // the Yankauer: the tip in the mouth's zone while the pinch holds it; the time counts only then
      const yk = st.yankTh; if (yk && held === yk) { const mw = mouthWorld(), tip = M.yank.localToWorld(M.yank.userData.tip.clone()); if (mw && tip.distanceTo(mw) <= SET.suctionR && !C.done.suctionop) { st.dwell += dt; if (st.dwell >= SET.suctionDwellS) { log('yankauer_in_mouth', { s: +st.dwell.toFixed(1) }); st.dwell = 0; doStep('suctionop', 'tip held in the mouth while pinched'); } } else st.dwell = 0; } else if (yk) st.dwell = 0;
      // a tube the hand has drawn out and the engine no longer has: the hand that opens lays it back on its tray
      if (st.byHand.extubate && held && held.id === 'air:tube') { const tkq = tubeKit(); if (tkq && !tkq.dragTool('xr-left') && !tkq.dragTool('xr-right') && !tkq.dragTool('xr-' + 'right')) { hands.back(); log('tube_laid_down'); } }
      void s; void dt; },
    record() { if (!st || (!Object.keys(st.byHand).length && !st.events.length)) return null; return { byHand: st.byHand, events: st.events.slice(-60), note: 'hand actions of the eyes and the emergence (js/or_emerge.js): each calls the same case action as the step button; emulated headset only; engineering assumptions, not faculty reviewed' }; },
    debriefHTML() { if (!st || !Object.keys(st.byHand).length) return ''; const rows = Object.entries(st.byHand).sort((a, b) => a[1].t - b[1].t).map(([id, q]) => `<li><b>${Math.floor(q.t / 60)}:${String(Math.floor(q.t % 60)).padStart(2, '0')}</b> ${C.label(id)}: by hand (${q.via})</li>`).join('');
      return `<h3>Done with your hands (headset)</h3><ul class="plain log">${rows}</ul><p class="fine">These steps are in the lists above once each; this only says they were done by hand. Emulated hands, assumptions not reviewed by faculty.</p>`; },
  };
  const things_th = (id) => (hands.things ? hands.things.get(id) : null);

  /** What the game's hands did: a mask put over the face once the tube is out is the step "Face mask oxygen on"; a let-down cuff is the step "Deflate the cuff". */
  function onHands(e) {
    if (!C || !st) return;
    if (e.type === 'place' && e.id === 'air:mask' && e.place === 'air:mask@face' && C.done.extubate && !C.done.o2device && C.runner.snapshot().airwayDevice !== 'intubated') doStep('o2device', 'face mask put back over the nose and mouth');
    if (e.type === 'hold' && e.phase === 'end' && e.id === 'air:cuff') { const ak = C.airwayKit; if (ak && ak.letDown && ak.cuffMl <= 0.2 && !C.done.cuffdown && C.runner.snapshot().airwayDevice === 'intubated') doStep('cuffdown', 'syringe on the pilot balloon, held until the cuff was down', { cuffMl: +ak.cuffMl.toFixed(2) }); }
  }
  return kit;
}
