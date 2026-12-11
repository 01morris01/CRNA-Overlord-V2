/** The airway by hand, part 1: the face mask on the circuit and the reservoir bag on the machine's bag arm.
 *
 *  Owner, phone retest of 1 Dec 2026: "I couldn't manually grab the face mask", "Nor could I see an animation to bag mask".
 *  Until then the mask on the face was a torus and half a sphere made in js/periop.js, shown only once the case recorded it,
 *  and the bag was a button in the machine sheet (js/or_kit_ui.js). The models below had been built for this on 13 Nov and
 *  never loaded.
 *
 *  The models are the project's own, built in Blender by tools/props/airway/build_mask.py and build_bag.py (not sourced
 *  models: no professional open model of these could be downloaded without a sign-in, see docs/pilot/PRODUCTION-ROADMAP.md
 *  Phase 1b). face_mask_adult.glb: `seat` (origin, the cushion's contact plane, +Z away from the face, +Y toward the nasal
 *  bridge), `port` (the 22 mm connector's mouth). reservoir_bag_3l.glb: `neck` at the origin, the bag hanging along -Y,
 *  morphs `fill` (0 empty, 1 full; volumes in the file) and `squeeze` (a hand's squeeze of 0.7 L).
 *
 *  Same grammar as the oximeter probe (js/bedside.js): take the mask, its place is ringed on the face, put it there. Putting
 *  it on is the machine kit's own maskOn() (js/or_machine.js), the same call the sheet's button makes, so the engine, the
 *  record and the step list follow whichever was used. The bag is pressed and held: the machine kit's squeezeStart/End, as
 *  the sheet's Squeeze button (how long you hold is the volume; a held squeeze is 600 mL a second, an engineering assumption
 *  already stated in data/world/or-kit.json). No physiology is changed here.
 *
 *  What the bag shows (display only): on BAG it empties while you squeeze (by the volume the hold gives, up to the 0.7 L of a
 *  hand's squeeze) and refills when you let go; with the mask on and the patient breathing it falls a little with each of the
 *  engine's breaths. On VENT it is out of the circuit and rests. Engineering assumptions: the resting fill (0.6), the size of
 *  the movement with a spontaneous breath, the refill time (0.8 s).
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const BAG_ON_ARM = [-0.35, 0.97, 0.40];      // machine-local: where the workstation model's own (coarse) bag hung from the bag arm, found from its vertices
// Where the mask waits (meters from the table center at the table's top): on the head plate at the patient's RIGHT, beside the crown, dome up, its length across the table.
// The machine stands at the patient's right, so the circuit leaves the mask away from the patient. Until 1 Dec 2026 it lay at the patient's left shoulder, 2.6 cm above the
// plate and partly inside the shoulder, and the two limbs ran from there through the neck to the machine (owner: "it looks like the mask and tubing is going through the
// patient or under them"). Measured by tools/or_ecg_check.py: no point of the resting mask is under the patient's surface or below the plate.
const MASK_HOME = { pos: [-0.215, 0.0095, -0.905], rot: [-Math.PI / 2, 0, Math.PI / 2] };
const REST_FILL = 0.6, BREATH_FILL = 0.12, SQUEEZE_L = 0.7, REFILL_S = 0.8;

export async function mountAirway({ world, hands, periop, machine }) {
  const [gm, gb] = await Promise.all([world.loadModel('models/airway/face_mask_adult.glb'), world.loadModel('models/airway/reservoir_bag_3l.glb')]);
  const mask = gm.scene, bag = gb.scene; mask.name = 'face_mask'; bag.name = 'reservoir_bag';
  let bagMesh = null; bag.traverse((q) => { if (q.isMesh) { q.castShadow = false; if (q.morphTargetDictionary && q.morphTargetDictionary.fill != null) bagMesh = q; } });
  if (bagMesh) { bagMesh.material = bagMesh.material.clone(); bagMesh.material.color.set(0x2e8f5c); bagMesh.material.roughness = 0.55; bagMesh.material.metalness = 0; }      // a green bag (the owner, 11 Dec 2026: it read as a grey, flat shape in the glasses). A colour only; the model and its two shapes are unchanged
  const port = mask.getObjectByName('port');
  let ctx = null, C = null, inRoom = false, onFace = false, mach = null, stock = null, bagState = { fill: REST_FILL, squeeze: 0, squeezing: null, releasedAt: null, from: 0 }, things = null;
  const M = () => machine && machine.api;

  function ensure() { if (inRoom) return; inRoom = true; const T = world.level.stations.or.table, at = V(T[0], 1.0, T[1] - 0.8); for (const o of [mask]) world.place(o, { at, room: 'or', envI: 0.5, shadow: false }); }
  function home(fast = false) { const T = ctx ? ctx.TABLE : V(world.level.stations.or.table[0], 0.9, world.level.stations.or.table[1]), h = MASK_HOME, pos = [T.x + h.pos[0], T.y + h.pos[1], T.z + h.pos[2]]; onFace = false;
    if (fast) { world.scene.attach(mask); mask.position.set(...pos); mask.rotation.set(...h.rot); mask.scale.setScalar(1); } else hands.settle(mask, world.scene, { pos, rot: h.rot, scale: 1 }, 0.25); }
  /** On the face: the seat between the mouth and the nose, +Z out of the face, +Y toward the nasal bridge (in the patient's own frame, so it follows a change of position). */
  function faceFrame() { const P = ctx.P, L = P.lm, mouth = L.mouth.clone(), nose = L.nose.clone(), at = mouth.clone().lerp(nose, 0.55); at.y += 0.004;
    const zz = V(0, 1, 0), yy = nose.clone().sub(mouth); yy.addScaledVector(zz, -yy.dot(zz)); if (yy.lengthSq() < 1e-8) yy.set(0, 0, -1); yy.normalize(); const xx = new THREE.Vector3().crossVectors(yy, zz).normalize();
    return { pos: at, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, yy, zz)) }; }
  function toFace() { const f = faceFrame(); onFace = true; hands.settle(mask, ctx.P.root, { pos: f.pos.toArray(), quat: f.quat, scale: 1 }, 0.22); }
  const faceAt = () => { if (!ctx || !ctx.P) return null; const f = faceFrame(); return ctx.P.root.localToWorld(f.pos.clone()); };

  /** At the head of the bed with the mask on, the bag is shown in your right hand at the lower right of the open picture: in one-handed mask ventilation
   *  the left hand holds the mask (C-E grip) and the right squeezes the bag. In the
   *  room the bag stays on the machine's bag mount within reach; from the head of the bed on a phone the machine is out of sight, so the
   *  picture brings the bag to you. A display choice, said in docs/pilot/PRODUCTION-ROADMAP.md Phase 1b. */
  const cam = world.camera, tmpV = V(), inHandAt = V();
  function bagInHandPoint(out) { const w = innerWidth || 1, h = innerHeight || 1, ins = world.insets || { l: 0, t: 0, r: 0, b: 0 }, x0 = ins.l || 0, x1 = w - (ins.r || 0), y1 = h - (ins.b || 0);
    const sx = x0 + (x1 - x0) * 0.8, sy = (ins.t || 0) + (y1 - (ins.t || 0)) * 0.66, depth = 0.62;      /* an arm's reach, nearer than anything on the mattress; the neck is here and the bag hangs down and in from it, partly out of the picture as a bag held low is */ out.set(sx / w * 2 - 1, -(sy / h) * 2 + 1, 0.5).applyMatrix4(cam.projectionMatrixInverse); return out.multiplyScalar(-depth / out.z); }
  function bagToHand() { if (bag.parent !== cam) cam.add(bag); bag.rotation.set(0.25, -0.35, 0.55); bag.position.copy(bagInHandPoint(inHandAt)).sub(tmpV.set(0, -0.1911, 0).applyEuler(bag.rotation)); }      /* the middle of the bag (where a hand squeezes it, the model's squeeze_center) at that point of the picture, whatever the picture's shape */
  function bagToArm(m) { if (!m) return; if (bag.parent !== m) { m.add(bag); bag.position.fromArray(BAG_ON_ARM); bag.rotation.set(0, 0, 0); bag.scale.set(1, 1, 1); } if (headAt) { headAt = null; if (hose) hose.visible = false; if (things && things.bag) things.bag.pad = 0; } }
  /** In a headset, with the mask on the face: the bag hangs on a length of hose within reach of your right hand at the head of the bed (11 Dec 2026, the owner's second glasses run: on the machine's arm it was 1.4 m
   *  from the face, and one person cannot hold the mask with the left hand and squeeze a bag that far away with the right). Where: an offset from the mouth in the room, the anesthetist's right being -x. ENGINEERING ASSUMPTION. */
  const BAG_HEAD = [-0.47, 0.1, -0.2]; let hose = null, headAt = null;
  function bagToHead(m, face) { if (!m) return; if (bag.parent !== world.scene || !headAt) { bagToArm(m); m.updateWorldMatrix(true, true); const armW = bag.getWorldPosition(V()); world.scene.attach(bag); headAt = V(face.x + BAG_HEAD[0], face.y + BAG_HEAD[1], face.z + BAG_HEAD[2]); bag.position.copy(headAt);
      if (hose) { hose.geometry.dispose(); world.scene.remove(hose); } const pts = [headAt.clone().add(V(0, 0.01, 0)), headAt.clone().add(V(-0.1, 0.16, -0.05)), armW.clone().add(V(0.35, 0.22, 0.05)), armW.clone().add(V(0.06, 0.08, 0)), armW.clone()];
      hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 40, 0.011, 8), new THREE.MeshStandardMaterial({ color: 0x9fb6bd, roughness: 0.6, transparent: true, opacity: 0.85 })); hose.name = 'bag_hose'; world.scene.add(hose); }
    if (things && things.bag) things.bag.pad = 0.06; }
  function fitBag(m) { if (!m) return; bagToArm(m);
    stock = m.children.find((k) => k.material && k.material.name === 'anesthesia_machine_bag_and_tube_pump') || stock; if (stock) stock.visible = false; }
  function setBag(fill, squeeze) { if (!bagMesh) return; const d = bagMesh.morphTargetDictionary, inf = bagMesh.morphTargetInfluences; inf[d.fill] = Math.max(0, Math.min(1, fill)); inf[d.squeeze] = Math.max(0, Math.min(1, squeeze)); bagState.fill = inf[d.fill]; bagState.squeeze = inf[d.squeeze]; }

  const kit = { name: 'orAirway', get onFace() { return onFace; },
    /** XR only (js/or_tube.js): the mask comes off the face by itself when an instrument goes to the mouth, as if the other hand had lifted it: it is the same call as taking it off by hand (maskOff). True when it was on the face. */
    lift() { if (!onFace) return false; if (M()) M().maskOff(); home(); return true; },
    /** The mask's 22 mm connector in the room: where the circuit's elbow sits, and the way it points. */
    portWorld(out) { mask.updateWorldMatrix(true, true); return (port || mask).getWorldPosition(out); }, portAxis(out) { return out.set(0, 0, 1).applyQuaternion(mask.getWorldQuaternion(new THREE.Quaternion())).normalize(); },
    begin(c) { ctx = c; C = c.C; ensure(); mach = c.machine; fitBag(mach); home(true); setBag(REST_FILL, 0); bagState.squeezing = null; bagState.releasedAt = null; c.own('mask');
      if (!hands || !C || !c.P) return;
      const T = {
        mask: hands.add({ id: 'air:mask', group: 'case', kind: 'take', obj: mask, pad: 0.05, reach: 1.6, hand: { pos: [0, 0, 0.02], rot: [0.2, -0.4, 0.1] },
          label: () => (onFace ? 'Face mask, on the face' : 'Face mask, on the circuit'), verb: () => (onFace ? 'Take it off' : 'Pick up'), holdHint: 'Place it over the nose and mouth.',
          onTake: () => { if (onFace && M()) { M().maskOff(); } onFace = false; }, onBack: () => { onFace = false; } }),
        face: hands.add({ id: 'air:mask@face', group: 'case', kind: 'place', pad: 0.045, reach: 1.6, at: () => faceAt(), label: () => 'Over the nose and mouth', verb: 'Put it here', takes: (h) => h === T.mask, when: () => !!ctx && !!ctx.P,
          put: () => { const ak = C && C.airwayKit; if (ak && ((ak.scope && ak.scope.where === 'mouth') || (ak.tube && ak.tube.where === 'mouth'))) { ctx.say('There is an instrument in the mouth: take it out before the mask goes on.', false); return false; }      /* js/or_tube.js: a blade or a tube in the mouth */
            const r = M() ? M().maskOn() : { ok: false }; if (r && r.ok === false) return false; toFace(); return true; } }),
        bag: hands.add({ id: 'air:bag', group: 'case', kind: 'hold', obj: bag, pad: 0, reach: 1.25,      /* the bag itself, no margin: on its mount it hangs beside the APL valve, and a margin took the valve's drags (or_machine_check, 1 Dec); an arm's reach, no more: with a longer one a tap on the floor from the door, in line with the bag, was taken by the bag and did nothing (or_monitors_check) */ label: () => 'Reservoir bag: press and hold to squeeze', verb: 'Squeeze',
          why: () => { const s = C.runner.snapshot(); return s.ventMode !== 0 ? 'The selector is on VENT: switch it to BAG to squeeze the bag.' : null; },
          start: () => { const r = M() && M().squeezeStart(); if (r && r.ok) bagState.squeezing = { w0: performance.now(), from: bagState.squeeze }; },
          end: () => { if (!bagState.squeezing) return; bagState.squeezing = null; bagState.releasedAt = performance.now(); bagState.from = bagState.squeeze; if (M()) M().squeezeEnd(); } }),
      };
      things = T; kit.things = T; },
    end() { if (bagState.squeezing && M()) M().squeezeEnd(); bagState.squeezing = null; ctx = null; C = null; things = null; kit.things = null; if (inRoom) home(true); setBag(REST_FILL, 0); if (stock) stock.visible = true; },
    update() { if (!ctx || !C) return; const s = C.runner.snapshot(), held = hands && hands.held, A = M(), masked = !!(A && A.masked);
      if (ctx.machine && ctx.machine !== mach) { mach = ctx.machine; fitBag(mach); }
      const face = onFace && ctx.P ? faceAt() : null, atHead = !!face && cam.getWorldPosition(tmpV).distanceTo(face) < 1.05; const hf = world.xrOn && ctx.P ? faceAt() : null; if (hf) { bagToHead(mach, hf); if (hose) hose.visible = true; }      /* in a headset the bag is at the head of the bed for the whole case: it is squeezed through the mask and, later, through the tube */ else if (atHead && !world.xrOn) bagToHand(); else bagToArm(mach);      /* in a headset the bag stays on the machine's bag arm, where your own hand can reach it: a bag fixed in front of your eyes followed you round the room (owner's glasses run, 11 Dec 2026) */
      // the mask where the record says it is: on the face while the case has it on, home otherwise (unless it is in your hand)
      if (!(held && things && held === things.mask)) { const want = masked && s.airwayDevice === 'mask' && !s.intubationInProgress; if (want && !onFace && ctx.P) toFace(); else if (!want && onFace) home(); }
      // the bag
      let squeeze = 0; const now = performance.now();
      if (bagState.squeezing) { const secs = (now - bagState.squeezing.w0) / 1000, ml = secs * (((machine.api.data || {}).bag || {}).squeezeMlPerSecond || 600); squeeze = Math.min(1, ml / (SQUEEZE_L * 1000)); }
      else if (bagState.releasedAt != null) { const k = Math.min(1, (now - bagState.releasedAt) / (REFILL_S * 1000)); squeeze = bagState.from * (1 - k * k * (3 - 2 * k)); if (k >= 1) bagState.releasedAt = null; }
      let fill = REST_FILL; const p = C.runner.p || {};
      if (s.ventMode === 0 && masked && p.isBreathingSpontaneously && typeof p._breathPhase === 'number') { const ph = p._breathPhase, insp = ph < 0.4 ? Math.sin(ph / 0.4 * Math.PI) : 0; fill = REST_FILL - BREATH_FILL * insp; }
      setBag(fill, squeeze); },
    state() { return { bagInHand: bag.parent === cam, onFace, bag: { fill: +bagState.fill.toFixed(3), squeeze: +bagState.squeeze.toFixed(3), squeezing: !!bagState.squeezing }, bagOnMachine: !!mach && bag.parent === mach, bagAtHead: !!headAt, bagAt: bag.getWorldPosition(V()).toArray().map((v) => +v.toFixed(3)), stockHidden: !!stock && !stock.visible, maskAt: mask.getWorldPosition(V()).toArray().map((v) => +v.toFixed(3)) }; },
  };
  return kit;
}
