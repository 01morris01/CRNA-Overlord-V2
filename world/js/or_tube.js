/** The airway by hand, part 2: the breathing circuit, the laryngoscope, the tracheal tube with its stylet, and the cuff.
 *
 *  Owner, 1 Dec 2026: "I couldn't grab a stylet and intubate"; "There should only be one bag. and then inspiratory and
 *  expiratory limb that hooks up to a mask and then you take it off after intubation to hook to the ETT. I should be able to
 *  inflate the cuff as well on the ETT."
 *
 *  One circuit: an inspiratory and an expiratory limb run from the machine to a Y-piece and elbow (assets/models/airway/
 *  circuit_parts.glb, the project's own model with ISO 5356-1 cones). The elbow sits on the mask's connector; after
 *  intubation you take it off the mask and put it on the tube's connector. One bag (js/or_airway.js).
 *
 *  Every step by hand calls the case's own action, the one the step list presses (js/cases.js), so the engine, the record
 *  and the rubric follow whichever was used:
 *    laryngoscope to the mouth   -> 'open' (if not yet done) then 'blade' (the engine's intubation attempt starts)
 *    tube to the mouth           -> 'tube'
 *    laryngoscope out            -> 'bladeout'
 *    stylet out                  -> 'stylet'
 *    syringe on the pilot balloon, press and hold -> 'cuff'
 *    circuit elbow onto the tube -> 'circuit'
 *  If a step is pressed on the list instead, the thing is shown where the record says it is.
 *
 *  What is NOT simulated, and said on screen where it matters: the view through the laryngoscope is not drawn (it waits for
 *  faculty and an anatomical reference, docs/pilot/AIRWAY.md); whether the tube passes is the engine's own attempt, not your
 *  aim; the cuff has no pressure or leak in the engine, so the volume you give is recorded and changes nothing.
 *
 *  The tube with its cuff, pilot balloon and stylet is the project's own Blender model (tools/props/airway/build_ett.py; no
 *  professional open model of a cuffed tube could be downloaded without a sign-in, searched 1 Dec 2026). Made in code here:
 *  the two limbs. Engineering assumptions: the 22 cm depth it is shown at, the syringe giving 5 mL a second to at most
 *  10 mL (the cuff and the pilot balloon swell in step with it).
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PORTS = { insp: [-0.2, 0.84, 0.3], exp: [-0.26, 0.84, 0.3] };      // machine-local: where the limbs join the machine (as js/periop.js ran its two limbs)
const HOME = { scope: { pos: [-0.17, 0.02, -0.6], basis: [[0, 1, 0], [0, 0, -1], [-1, 0, 0]] }, tube: { pos: [-0.3, 0.014, -0.42], rot: [0, 0.12, 0] }, syringe: { pos: [0.27, 0.012, -0.46], rot: [0, 0.3, 0] } };      // on the mattress (meters from the table center at the mattress top)
const CUFF_ML_PER_S = 5, CUFF_MAX_ML = 10;

export async function mountTube({ world, hands, periop, airway }) {
  const [gc, gl, gs, ge, nrm] = await Promise.all([world.loadModel('models/airway/circuit_parts.glb'), world.loadModel('models/airway/laryngoscope_mac.glb'), world.loadModel('models/airway/syringe_10ml.glb'), world.loadModel('models/airway/ett_75.glb'),
    new THREE.TextureLoader().loadAsync(new URL('../../assets/models/airway/corrugated_normal.png', import.meta.url).href).catch(() => null)]);
  const M = { pvc: new THREE.MeshStandardMaterial({ color: 0xe9f1f3, roughness: 0.22, transparent: true, opacity: 0.78 }), conn: new THREE.MeshStandardMaterial({ color: 0xf2f5f6, roughness: 0.4 }), cuff: new THREE.MeshStandardMaterial({ color: 0xdfeef2, roughness: 0.15, transparent: true, opacity: 0.55 }),
    balloon: new THREE.MeshStandardMaterial({ color: 0x8fc7e8, roughness: 0.3, transparent: true, opacity: 0.85 }), line: new THREE.MeshStandardMaterial({ color: 0x2f6fb5, roughness: 0.5 }), steel: new THREE.MeshStandardMaterial({ color: 0xb9c0c4, roughness: 0.3, metalness: 0.85 }), limb: new THREE.MeshStandardMaterial({ color: 0xd3e0e5, roughness: 0.5, transparent: true, opacity: 0.93 }) };
  if (nrm) { nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping; nrm.repeat.set(60, 1); M.limb.normalMap = nrm; M.limb.normalScale = new THREE.Vector2(1.2, 1.2); }
  const tubeMesh = (pts, r, mat, seg = 40) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5), seg, r, 12), mat);

  // ---- the circuit's end: elbow (patient side down, at the origin) and Y-piece; the limbs are rebuilt when an end moves
  const kid = (o, n) => o.children.find((k) => k.name === n || new RegExp('^' + n + '(_\\d+)?$').test(k.name));      /* the loader renames a repeated node name (in, in_1, in_2): look among the part's own children */
  const cEnd = new THREE.Group(); cEnd.name = 'circuit_end'; const elbow = gc.scene.getObjectByName('elbow'), ypiece = gc.scene.getObjectByName('y_piece');
  { cEnd.add(elbow); elbow.position.set(0, 0, 0); elbow.rotation.set(Math.PI, 0, 0); cEnd.updateMatrixWorld(true); elbow.position.sub(kid(elbow, 'in').getWorldPosition(V()));      /* the elbow's patient end at the origin, opening down */
    cEnd.add(ypiece); ypiece.position.set(0, 0, 0); ypiece.rotation.set(Math.PI / 2, 0, -Math.PI / 2); cEnd.updateMatrixWorld(true); ypiece.position.add(kid(elbow, 'out').getWorldPosition(V()).sub(kid(ypiece, 'out').getWorldPosition(V()))); cEnd.updateMatrixWorld(true); }
  const yIn = kid(ypiece, 'in'), yExp = kid(ypiece, 'exp');
  const limbs = [0, 1].map((i) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), M.limb); m.name = i ? 'limb_expiratory' : 'limb_inspiratory'; m.userData.a = V(9, 9, 9); m.userData.b = V(9, 9, 9); return m; });
  function runLimb(mesh, a, b, away) { const u = mesh.userData; if (u.a.distanceToSquared(a) < 4e-6 && u.b.distanceToSquared(b) < 4e-6) return; u.a.copy(a); u.b.copy(b); const mid = a.clone().lerp(b, 0.5); mid.y = Math.max(0.3, Math.min(a.y, b.y) - 0.24 * Math.min(1, a.distanceTo(b)));
    const pts = [a, a.clone().addScaledVector(away, 0.07), a.clone().addScaledVector(away, 0.2).add(V(0, -0.03, 0)), mid, b.clone().add(V(0, -0.09, 0)), b]; mesh.geometry.dispose(); mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4), 64, 0.0115, 12); }

  // ---- the tube, twice: the one you pick up (stylet in), and the same model in place at the mouth
  // assets/models/airway/ett_75.glb, built in Blender by tools/props/airway/build_ett.py (what is from ISO 5361 / 5356-1 and what is assumed is said there).
  const tubeFree = ge.scene; tubeFree.name = 'tracheal_tube'; const tubeIn = tubeFree.clone(true); tubeIn.name = 'tracheal_tube_in_place';
  const partsOf = (g) => { const n = (k) => g.getObjectByName(k), morph = (o) => (o && o.morphTargetDictionary && o.morphTargetDictionary.inflate != null ? o : null); return { top: n('conn'), balloon: n('pilot_balloon'), valve: n('pilot_valve'), stylet: n('stylet'), ring: n('stylet_handle'), mouth: n('mouth'), cuffMesh: morph(n('cuff')), balloonMesh: morph(n('pilot_balloon_mesh')) }; };
  for (const g of [tubeFree, tubeIn]) g.traverse((q) => { if (q.isMesh && q.morphTargetInfluences) q.morphTargetInfluences = q.morphTargetInfluences.slice(); });      /* the two copies inflate separately */
  const freeParts = partsOf(tubeFree); let inParts = partsOf(tubeIn);
  /** In place: the 22 cm mark at the lips, the tube heading back into the mouth and toward the larynx, its concave side toward the patient's front,
   *  so what is outside the mouth rises and leans toward the chin (the model's own curve). The 22 cm depth is the model's mouth anchor, a display
   *  choice (the depth is not a simulated quantity). */
  function buildIn(P) { tubeIn.position.set(0, 0, 0); tubeIn.quaternion.identity(); tubeIn.scale.setScalar(1); tubeIn.updateMatrixWorld(true); const local = new THREE.Matrix4().copy(tubeIn.matrixWorld).invert().multiply(inParts.mouth.matrixWorld);
    const z = V(0, -0.9578, 0.2873), y = V(0, 0.2873, 0.9578), x = new THREE.Vector3().crossVectors(y, z), at = P.lm.mouth.clone().add(V(0, 0.006, 0)), target = new THREE.Matrix4().makeBasis(x, y, z).setPosition(at);
    target.multiply(local.invert()).decompose(tubeIn.position, tubeIn.quaternion, tubeIn.scale); }

  const scope = gl.scene; scope.name = 'laryngoscope'; const syringe = gs.scene; syringe.name = 'cuff_syringe'; const plunger = syringe.getObjectByName('plunger'), SY = (() => { try { return JSON.parse(syringe.getObjectByName('syringe_10ml').userData.syringe); } catch (e) { return { travel_m_per_mL: 0.0060558 }; } })();
  for (const o of [scope, syringe, cEnd, tubeFree, tubeIn]) o.traverse((q) => { if (q.isMesh) q.castShadow = false; });

  let ctx = null, C = null, inRoom = false, T = null, st = null, lastP = null;
  const blank = () => ({ circuitAt: 'mask', scopeIn: false, tubePlaced: false, tubeShown: false, styletIn: true, syringeDocked: false, cuffMl: 0, inflating: null, spin: 0 });
  const tableV = () => (ctx ? ctx.TABLE : V(world.level.stations.or.table[0], 0.9, world.level.stations.or.table[1]));
  function ensure() { if (inRoom) return; inRoom = true; const Tb = world.level.stations.or.table, at = V(Tb[0], 1.0, Tb[1] - 0.8); for (const o of [scope, syringe, cEnd, tubeFree, tubeIn, ...limbs]) world.place(o, { at, room: 'or', envI: 0.5, shadow: false }); }
  /** The tube waits on the patient's upper chest, where it is easy to see and reach from the head of the bed (a display choice). */
  function tubeHome(fast = false) { const P = ctx && ctx.P, c = P && (P.lm.chest || null); if (!c) return home(tubeFree, 'tube', fast); const pos = P.lm.mouth.clone().lerp(c, 0.8); pos.y = c.y + 0.035; pos.x -= 0.06; const rot = [0, 0.5, Math.PI / 2];
    if (fast) { P.root.add(tubeFree); tubeFree.position.copy(pos); tubeFree.rotation.set(...rot); tubeFree.scale.setScalar(1); } else hands.settle(tubeFree, P.root, { pos: pos.toArray(), rot, scale: 1 }, 0.25); }
  function home(obj, key, fast = false) { const Tb = tableV(), h = HOME[key], pos = [Tb.x + h.pos[0], Tb.y + h.pos[1], Tb.z + h.pos[2]], quat = h.basis ? new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(...h.basis[0]), V(...h.basis[1]), V(...h.basis[2]))) : new THREE.Quaternion().setFromEuler(new THREE.Euler(...h.rot)); if (fast) { world.scene.attach(obj); obj.position.set(...pos); obj.quaternion.copy(quat); obj.scale.setScalar(1); } else hands.settle(obj, world.scene, { pos, quat, scale: 1 }, 0.25); }
  const mouthW = () => (ctx && ctx.P ? ctx.P.root.localToWorld(ctx.P.lm.mouth.clone().add(V(0, 0.015, 0))) : null);
  /** The laryngoscope in use: hinge at the mouth, blade (the model's +Z) into the mouth toward the larynx, handle (the model's +Y) up and toward the feet. */
  function scopeToMouth() { const P = ctx.P, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.7, 0, 0)), pos = P.lm.mouth.clone().add(V(0, 0.02, -0.01)); hands.settle(scope, P.root, { pos: pos.toArray(), quat: q, scale: 1 }, 0.25); }
  function setPlunger(ml) { if (plunger) plunger.position.z = -(SY.travel_m_per_mL || 0.006) * ml; }
  function setBalloon(ml) { const k = Math.min(1, ml / CUFF_MAX_ML); for (const p of [inParts, freeParts]) for (const m of [p.cuffMesh, p.balloonMesh]) if (m) m.morphTargetInfluences[m.morphTargetDictionary.inflate] = k; }
  /** Stand the circuit's end on a connector: its own +Y along the connector's axis, turned about that axis so the Y-piece leads toward the machine. */
  const cq = new THREE.Quaternion(), cp = V(), cz = V(), tq = new THREE.Quaternion(), tv = V();
  function seatCircuit(at, axis) { cq.setFromUnitVectors(V(0, 1, 0), axis); const m = ctx.machine; let best = 0, bestD = -9; if (m) { m.getWorldPosition(tv).sub(at).setY(0).normalize(); for (let k = 0; k < 12; k++) { tq.setFromAxisAngle(axis, k * Math.PI / 6).multiply(cq); cz.set(1, 0, 0).applyQuaternion(tq); const d = cz.dot(tv); if (d > bestD) { bestD = d; best = k; } } }
    tq.setFromAxisAngle(axis, best * Math.PI / 6).multiply(cq); if (cEnd.parent !== world.scene) world.scene.attach(cEnd); cEnd.position.copy(at); cEnd.quaternion.copy(tq); cEnd.scale.setScalar(1); }

  const kit = { name: 'orTube',
    begin(c) { ctx = c; C = c.C; ensure(); st = C.airwayKit ||= blank(); Object.assign(st, blank()); lastP = c.P; if (c.P) { c.P.root.add(tubeIn); buildIn(c.P); } tubeIn.visible = false; tubeFree.visible = true; setPlunger(0); setBalloon(0);
      home(scope, 'scope', true); tubeHome(true); home(syringe, 'syringe', true); c.own('tube'); c.own('circuit'); c.own('scope');
      if (!hands || !C || !c.P) return; const snap = () => C.runner.snapshot(), tubed = () => snap().airwayDevice === 'intubated', inProg = () => !!snap().intubationInProgress, act = (id) => c.act(id);
      T = {
        scope: hands.add({ id: 'air:scope', group: 'case', kind: 'take', obj: scope, pad: 0.05, reach: 1.6, hand: { pos: [-0.02, -0.02, 0.02], rot: [0.4, 0.2, 0.2], scale: 0.9 }, label: () => (st.scopeIn ? 'Laryngoscope, in the mouth' : 'Laryngoscope, Macintosh blade'), verb: () => (st.scopeIn ? 'Take it out' : 'Pick up'), holdHint: 'Blade into the mouth.',
          onTake: () => { if (!st.scopeIn) { if (airway.onFace) { c.say('Take the mask off the face first.', false); return false; } return true; } if (inProg()) { c.say('The tube is not through the cords yet: hold the view.', false); return false; } const r = act('bladeout'); st.scopeIn = false; return r.ok !== false; } }),
        scopeAt: hands.add({ id: 'air:scope@mouth', group: 'case', kind: 'place', pad: 0.05, reach: 1.6, at: mouthW, label: () => 'Blade into the mouth', verb: 'Put it here', takes: (h) => h === T.scope, when: () => !airway.onFace && !tubed(),
          put: () => { if (!C.done.open) act('open'); const r = act('blade'); if (!r.ok) return false; st.scopeIn = true; scopeToMouth(); c.say(`${r.say} The view through the laryngoscope is not drawn in this build.`); return true; } }),
        tube: hands.add({ id: 'air:tube', group: 'case', kind: 'take', obj: tubeFree, pad: 0.05, reach: 1.6, hand: { pos: [0, -0.02, -0.06], rot: [0.3, 0.3, -1.2], scale: 0.9 }, label: () => 'Tracheal tube, stylet in', verb: 'Pick up', holdHint: 'Pass it through the mouth.', when: () => !st.tubeShown }),
        tubeAt: hands.add({ id: 'air:tube@mouth', group: 'case', kind: 'place', pad: 0.05, reach: 1.6, at: mouthW, label: () => 'Pass the tube through the cords', verb: 'Put it here', takes: (h) => h === T.tube, when: () => inProg() || tubed(),
          put: () => { const r = act('tube'); st.tubePlaced = true; st.styletIn = true; hands.settle(tubeFree, world.scene, { pos: tubeFree.getWorldPosition(V()).toArray(), scale: 1 }, 0.01); tubeFree.visible = false; return r.ok !== false; } }),
        stylet: hands.add({ id: 'air:stylet', group: 'case', kind: 'press', pad: 0.04, reach: 1.6, at: () => (inParts && tubeIn.visible ? inParts.ring.getWorldPosition(V()) : null), label: () => 'Stylet: hold the tube and take it out', verb: 'Take it out', when: () => tubeIn.visible && st.styletIn && tubed(),
          use: () => { const r = act('stylet'); if (r.ok === false) return false; st.styletIn = false; return true; } }),
        syringe: hands.add({ id: 'air:syringe', group: 'case', kind: 'take', obj: syringe, pad: 0.045, reach: 1.6, hand: { pos: [0, -0.01, 0], rot: [0.2, -0.5, 0.2] }, label: () => '10 mL syringe for the cuff', verb: 'Pick up', holdHint: 'Onto the pilot balloon.', when: () => !st.syringeDocked }),
        syringeAt: hands.add({ id: 'air:syringe@pilot', group: 'case', kind: 'place', pad: 0.04, reach: 1.6, at: () => (inParts && tubeIn.visible ? inParts.valve.getWorldPosition(V()) : null), label: () => 'Onto the pilot balloon\'s valve', verb: 'Put it here', takes: (h) => h === T.syringe, when: () => tubeIn.visible && tubed(),
          put: () => { st.syringeDocked = true; hands.settle(syringe, inParts.valve, { pos: [0, 0, 0.016], rot: [Math.PI, 0, 0], scale: 1 }, 0.2); c.say('Syringe on the pilot balloon: press and hold it to inflate the cuff.'); return true; } }),
        cuff: hands.add({ id: 'air:cuff', group: 'case', kind: 'hold', obj: syringe, pad: 0.05, reach: 1.6, label: () => `Cuff: press and hold to inflate (${st.cuffMl.toFixed(1)} mL in)`, verb: 'Inflate', when: () => st.syringeDocked,
          start: () => { st.inflating = { w0: performance.now(), from: st.cuffMl }; },
          end: () => { if (!st.inflating) return; st.inflating = null; const ml = st.cuffMl; if (ml <= 0.2) return; if (!C.done.cuff) { const r = act('cuff'); if (C.done.cuff) C.done.cuff.note = `${ml.toFixed(1)} mL by hand; recorded, the simulation has no cuff pressure`; if (r.ok === false) return; }
            C.runner.logEvent('Airway', `Cuff inflated with ${ml.toFixed(1)} mL of air`, { room: 'machine' }); c.say(`Cuff inflated with ${ml.toFixed(1)} mL. Recorded: the simulation has no cuff pressure or leak.`); st.syringeDocked = false; setPlunger(0); home(syringe, 'syringe'); } }),
        circuit: hands.add({ id: 'air:circuit', group: 'case', kind: 'take', obj: cEnd, pad: 0.045, reach: 1.6, hand: { pos: [0, 0, 0], rot: [0.3, 0, 0] }, label: () => (st.circuitAt === 'tube' ? 'Breathing circuit, on the tube' : 'Breathing circuit, on the mask'), verb: () => 'Take it off', holdHint: 'Onto the tube or back on the mask.', when: () => st.circuitAt === 'tube' || (tubed() && tubeIn.visible),
          onTake: () => { st.circuitAt = 'hand'; return true; }, onBack: () => { st.circuitAt = 'mask'; } }),
        circuitTube: hands.add({ id: 'air:circuit@tube', group: 'case', kind: 'place', pad: 0.045, reach: 1.6, at: () => (inParts && tubeIn.visible ? inParts.top.getWorldPosition(V()) : null), label: () => 'Onto the tube', verb: 'Put it here', takes: (h) => h === T.circuit, when: () => tubeIn.visible && tubed(),
          put: () => { if (st.styletIn) { c.say('The stylet is still in the tube: take it out first.', false); return false; } const r = C.done.circuit ? { ok: true } : act('circuit'); if (r.ok === false) return false; st.circuitAt = 'tube'; return true; } }),
        circuitMask: hands.add({ id: 'air:circuit@mask', group: 'case', kind: 'place', pad: 0.045, reach: 1.6, at: () => airway.portWorld(V()), label: () => 'Back onto the mask', verb: 'Put it here', takes: (h) => h === T.circuit, when: () => true, put: () => { st.circuitAt = 'mask'; return true; } }),
      };
      kit.things = T; },
    end() { ctx = null; C = null; T = null; kit.things = null; st = null; tubeIn.visible = false; tubeFree.visible = true; if (inRoom) { home(scope, 'scope', true); tubeHome(true); home(syringe, 'syringe', true); } },
    update() { if (!ctx || !C || !st) return; const s = C.runner.snapshot(), d = C.done, held = hands && hands.held, tubed = s.airwayDevice === 'intubated', inProg = !!s.intubationInProgress, P = ctx.P;
      if (P && P !== lastP) { lastP = P; P.root.add(tubeIn); buildIn(P); }
      // the tube: in place once it has been passed during the attempt, or once the engine has it in (a step pressed on the list)
      const show = !!P && (tubed || (st.tubePlaced && inProg)); if (!show && st.tubeShown) { Object.assign(st, { tubePlaced: false, styletIn: true, syringeDocked: false, cuffMl: 0 }); setBalloon(0); setPlunger(0); tubeFree.visible = true; tubeHome(true); home(syringe, 'syringe'); if (st.circuitAt === 'tube') st.circuitAt = 'mask'; }
      if (show && !st.tubeShown && !(held && T && held === T.tube)) { tubeFree.visible = false; }
      st.tubeShown = show; tubeIn.visible = show; if (d.stylet && st.styletIn && tubed) st.styletIn = false; if (inParts.stylet) inParts.stylet.visible = st.styletIn; if (freeParts.stylet) freeParts.stylet.visible = true;
      // the laryngoscope: in the mouth during the attempt and until the blade is taken out
      const wantScope = !!P && (inProg || (tubed && !!d.blade && !d.bladeout && st.scopeIn)); if (!(held && T && held === T.scope)) { if (inProg && !st.scopeIn) { st.scopeIn = true; scopeToMouth(); } else if (!wantScope && st.scopeIn) { st.scopeIn = false; home(scope, 'scope'); } }
      // the cuff
      if (st.inflating) { st.cuffMl = Math.min(CUFF_MAX_ML, st.inflating.from + (performance.now() - st.inflating.w0) / 1000 * CUFF_ML_PER_S); setPlunger(st.cuffMl); } if (d.cuff && st.cuffMl < 0.2 && tubed && !st.inflating) st.cuffMl = 6;      /* pressed on the list: shown inflated */ if (d.cuffdown) st.cuffMl = 0; setBalloon(st.cuffMl);
      // the circuit: on the tube once the case has it connected, on the mask otherwise (unless it is in your hand)
      if (st.circuitAt !== 'hand') { if (d.circuit && tubed && show) st.circuitAt = 'tube'; else if (st.circuitAt === 'tube' && !show) st.circuitAt = 'mask'; }
      if (!(held && T && held === T.circuit)) { if (st.circuitAt === 'hand') st.circuitAt = 'mask'; if (st.circuitAt === 'tube' && inParts) { inParts.top.updateWorldMatrix(true, false); seatCircuit(inParts.top.getWorldPosition(cp), V(0, 1, 0).applyQuaternion(inParts.top.getWorldQuaternion(new THREE.Quaternion())).normalize()); } else { const a = airway.portWorld(cp), ax = airway.portAxis(V()); if (a) seatCircuit(a, ax); } }
      // the two limbs, from the machine to the Y-piece
      const m = ctx.machine; if (m) { m.updateMatrixWorld(true); cEnd.updateMatrixWorld(true); const away = V(1, 0, 0).applyQuaternion(cEnd.getWorldQuaternion(new THREE.Quaternion())); runLimb(limbs[0], yIn.getWorldPosition(V()), m.localToWorld(V(...PORTS.insp)), away); runLimb(limbs[1], yExp.getWorldPosition(V()), m.localToWorld(V(...PORTS.exp)), away); } },
    state() { return st ? { circuitAt: st.circuitAt, scopeIn: st.scopeIn, tubeShown: st.tubeShown, styletIn: st.styletIn, syringeDocked: st.syringeDocked, cuffMl: +st.cuffMl.toFixed(2), limbs: limbs.map((l) => !!(l.geometry.attributes.position && l.geometry.attributes.position.count)), bags: (() => { let n = 0; world.scene.traverse((o) => { if (o.visible && /reservoir_bag$/.test(o.name)) n++; }); return n; })() } : null; },
  };
  return kit;
}
