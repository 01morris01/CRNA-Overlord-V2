/** xr_hands.js: your own hands in the operating room in XR (6 Dec 2026). NOT SEEN ON A DEVICE: written against the emulator's
 *  hands (Meta's IWER, tools/xr_hands_check.py). Whether the XREAL AURA's browser gives hand joints at all is not known.
 *
 *  1. DRAWING. A tracked hand (WebXR XRHand, 25 joints) is drawn as a jointed glove: a sphere on each joint at the joint's own radius and a
 *     tube along each bone, at true scale, following the joints every frame. There is no arm: only the hand is tracked, so only the hand is
 *     drawn. With a controller instead, a plain hand stand-in (palm and four fingers and a thumb, boxes) sits at the grip and its fingers curl
 *     with the squeeze and the trigger; it is a stand-in, not a model of the controller's hand.
 *  2. REACHING. A closed hand acts on what its own fingers are at, with js/hands.js doing what a click would do:
 *       take    pinch within a few centimeters: it goes into that hand and follows the hand's pose one to one (not a place in front of the eyes)
 *       place   open the hand within 10 cm of a ringed place that takes it: it goes there. Open anywhere else: it goes back where it lives
 *       press   a pinch on it, or the tip of a pointing finger into it
 *       hold    a pinch held (a plunger, the oxygen flush)
 *       turn    a pinch, then roll the wrist about the knob's axis: one step of the knob for each 20 degrees (clockwise: more)
 *     A pinch is the thumb tip and the index tip together (closes under 25 mm, opens over 45 mm: the gap is the hysteresis, so that tracking
 *     jitter does not drop what is held), a controller's grip is its squeeze. Nothing near enough: nothing happens here and the ray (js/xr.js)
 *     does what it always did, for things out of arm's reach. Two hands are independent; the game holds one thing at a time, so one hand can
 *     hold the probe while the other presses, holds and turns.
 *  3. THE INSTRUMENTS. A pinch at the laryngoscope or the tube is not a take: the hand's 6-degrees-of-freedom pose is fed to the airway's own
 *     hand input (js/or_manip.js input.feed, 'xr-left' / 'xr-right'), which js/or_tube.js reads in mode 'pose': the blade follows the hand in,
 *     lifts with it, and the tube follows the other.
 *  4. HOLDING (8 Dec 2026, js/xr_grips.js, docs/pilot/XR-GRIPS.md). While a hand holds the laryngoscope or the tube it is DRAWN in a grip solved for that instrument (fingertips on the surface at the
 *     instrument's own measured radius, the tracked hand's bone lengths and the wrist's twist kept), blended in over 120 ms. What the hand DOES is still read from the TRACKED joints only: it lets go when the
 *     tracked pinch AND the tracked grasp are both open. A hand lost while it holds an instrument leaves it where it is for 1.5 s, drawn translucent, and takes it up again if it returns closed and near.
 *  All distances here are engineering assumptions (needs a person with real hands to tune), not clinical numbers.
 */
import * as THREE from 'three';
import { GRIPS, HandGrip, instrumentRig, graspMeasure, handFrame, frameFrom, palmSlab, drawRadius, CFG } from './xr_grips.js';      // 8 Dec 2026: how a hand is drawn while it holds an instrument, and the grasp measure that lets go (docs/pilot/XR-GRIPS.md)
import { settings as S } from './xr_settings.js';      // the tunable numbers below live there (8 Dec 2026): defaults are the values that stood here; developer mode can change them

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const PINCH = S.pinch;      // meters between the two fingertips: closes under 25 mm, opens over 45 mm (the gap is the hysteresis, so that tracking jitter does not drop what is held). Defaults and limits: js/xr_settings.js
const REACH = S.reach;      // instrument: until 7 Dec 2026 a pinch within 15 cm of the laryngoscope or the tube with nothing nearer grabbed it (a ray pinch from a hand held near the tray took the tube). 6 cm is an ENGINEERING ASSUMPTION (a hand that means the instrument is within a hand's width of it; needs real hands to tune), not a clinical number
// POKE_LOCK: seconds after a poke before the same hand can poke again: one poke is one press (ENGINEERING ASSUMPTION, 0.25; S.misc.pokeLock)
// DELIBERATE: meters, a pinch this close to a thing's own middle or an instrument's grip is a grab even when the hand's ray is on a panel button (ENGINEERING ASSUMPTION, 0.03; S.misc.deliberate)
const SETTLE = { speed: 0.25, max: 0.5, touch: 0.012, steady: 0.004 };      // a pinch is acted on once the pinch point has stopped moving (m/s) AND the gap between the fingertips has stopped closing (4 mm a frame), or 0.5 s after it closed, or the fingertips touch (12 mm): not at the first frame under 25 mm, when the point is still on its way      // meters from the pinch point; seconds a lost hand keeps what it holds
const ROLL_STEP = () => S.misc.rollStepDeg * Math.PI / 180;      // radians of wrist roll for one step of a knob (20 degrees by default)
const INSTRUMENTS = ['air:scope', 'air:scope:miller', 'air:tube'];
const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
// every bone (parent joint, child joint) of the WebXR hand, and four knuckle links so the palm is not a hole
const BONES = [['wrist', 'thumb-metacarpal'], ['thumb-metacarpal', 'thumb-phalanx-proximal'], ['thumb-phalanx-proximal', 'thumb-phalanx-distal'], ['thumb-phalanx-distal', 'thumb-tip']];
for (const f of FINGERS) { const ch = f === 'pinky-finger' ? ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'] : ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'];
  BONES.push(['wrist', `${f}-${ch[0]}`]); for (let k = 0; k + 1 < ch.length; k++) BONES.push([`${f}-${ch[k]}`, `${f}-${ch[k + 1]}`]); }
for (let k = 0; k + 1 < FINGERS.length; k++) { BONES.push([`${FINGERS[k]}-metacarpal`, `${FINGERS[k + 1]}-metacarpal`]); BONES.push([`${FINGERS[k]}-phalanx-proximal`, `${FINGERS[k + 1]}-phalanx-proximal`]); }
export const JOINT_NAMES = ['wrist', 'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip', ...FINGERS.flatMap((f) => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => `${f}-${j}`))];

export function mountXRHands({ world, hands, root, ctrls, say, input = () => null, airway = () => null, bench = () => null, rayBusy = () => false, onMiss = () => {}, rayOnButton = () => false, diag = null }) {      // diag: the diagnostics (js/xr_diag.js), or null: every call to it is behind `if (diag)`
  const GLOVE = new THREE.MeshStandardMaterial({ color: 0x8fb8cf, roughness: 0.55, metalness: 0, transparent: false });
  const Y = V3(0, 1, 0), a = V3(), b = V3(), c = V3(), d = V3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), s3 = V3();
  const H = ctrls.map((_, i) => ({ i, mode: null, id: null, closed: false, sawEnd: false, thing: null, point: V3(), quat: new THREE.Quaternion(), pinchD: null, lost: 0, tip: V3(), prevTip: V3(), poke: { armed: true, id: null, at: -9 }, roll: null, pend: null, sel: false, steps: 0, anchor: new THREE.Object3D(), drawn: false, feed: false, ok: false, hasJoints: false, last: null, shift: null, gap: 0, tool: null, pull: null, closedAt: V3(), thumb: V3(), grip: V3(), gp: null, rig: null, handId: null, feedOff: V3(), fedPos: V3(), gClosed: false, grasp: null, limbo: null, lastGood: V3(), lastPos: null, lastR: null, fr: null }));
  for (const h of H) { h.anchor.name = 'xr-hand-anchor-' + h.i; root.add(h.anchor); }
  // The honest picture while an instrument is held by pose (6 Dec 2026, ENGINEERING ASSUMPTION, needs people with real hands to judge): the airway moves the laryngoscope and the tube by
  // the hand's DISPLACEMENT and then holds them to the blade's path (js/or_tube.js), so the instrument is not where the tracked hand is. The glove is drawn gripping the instrument
  // where it actually is (the whole glove carried by the difference between the grip point and the hand's pinch point, the tracked wrist orientation kept), and when the real hand is
  // more than GAP_MARK from it a faint dashed line runs from the instrument's grip to the real hand's pinch point so that the constraint can be seen.
  const GAP_MARK = 0.03, GAP_MAX = 0.8;
  const markMat = new THREE.LineDashedMaterial({ color: 0xf0b45a, transparent: true, opacity: 0.5, dashSize: 0.012, gapSize: 0.008, depthTest: false, toneMapped: false, fog: false });
  for (const h of H) { const g = new THREE.BufferGeometry().setFromPoints([V3(), V3(0, 0, 0.01)]); h.mark = new THREE.Line(g, markMat); h.mark.name = 'xr-grip-gap-' + h.i; h.mark.renderOrder = 38; h.mark.frustumCulled = false; h.mark.visible = false; root.add(h.mark); }
  function gripShift(h) {
    h.shift = null; h.gap = 0; h.tool = null; h.mark.visible = false; if (h.mode !== 'feed' || !h.ok) return;
    const k = airway(); if (!k || !k.dragTool) return; const tool = k.dragTool('xr-' + (h.handId || handName(h.i))); if (!tool) return; const g = k.gripOf(tool, h.grip); if (!g) return;
    const sh = V3().copy(g).sub(h.point), L = sh.length(); if (L > GAP_MAX) return; h.tool = tool; h.shift = sh; h.gap = L;
    const Fm = h.fr && gameMouth[h.fr.tool], tgt = Fm && h.held ? V3(...h.held.g) : h.point, Lm = Fm ? (h.fr.clamped && h.held ? g.distanceTo(tgt) : 0) : L;      // seated: the line is drawn only while the drawn instrument is held away from the hand (clamped), from the instrument's grip to where the hand's grip would hold it
    if (Lm > GAP_MARK || (Fm && h.fr.clamped && h.held)) { const pos = h.mark.geometry.attributes.position; pos.setXYZ(0, g.x, g.y, g.z); pos.setXYZ(1, tgt.x, tgt.y, tgt.z); pos.needsUpdate = true; h.mark.geometry.computeBoundingSphere(); h.mark.computeLineDistances(); h.mark.visible = true; } }
  const handName = (i) => { const s = ctrls[i] && ctrls[i].src; return s && s.handedness === 'left' ? 'left' : 'right'; };

  // ------------------------------------------------------------------ the glove (a tracked hand) and the stand-in (a controller)
  const GHOST = new THREE.MeshStandardMaterial({ color: 0x8fb8cf, roughness: 0.55, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false });
  const SPHERE = new THREE.SphereGeometry(1, 16, 12), TUBE = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false), CUFF = new THREE.CylinderGeometry(1, 1, 1, 28, 1, false), BEAD = new THREE.TorusGeometry(1, 0.09, 8, 32);
  function makeGlove(i, name = 'xr-glove-' + i) {
    const g = new THREE.Group(); g.name = name; g.visible = false;
    const joints = new THREE.InstancedMesh(SPHERE, GLOVE, JOINT_NAMES.length), bones = new THREE.InstancedMesh(TUBE, GLOVE, BONES.length);
    joints.frustumCulled = bones.frustumCulled = false; joints.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bones.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.add(joints, bones);
    const palm = new THREE.Mesh(SPHERE, GLOVE), cuff = new THREE.Mesh(CUFF, GLOVE), bead = new THREE.Mesh(BEAD, GLOVE);      // the palm's filling, the glove's cuff and its rolled edge: so the hand ends in a cuff and not in a bare joint
    for (const m of [palm, cuff, bead]) { m.matrixAutoUpdate = false; m.frustumCulled = false; g.add(m); } palm.name = 'palm'; cuff.name = 'cuff'; bead.name = 'bead'; root.add(g); return { g, joints, bones, palm, cuff, bead };
  }
  function makeStandIn(i) {
    const g = new THREE.Group(); g.name = 'xr-standin-' + i; g.visible = false; const mat = GLOVE, box = (w, h, l, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat); m.position.set(x, y, z); return m; };
    g.add(box(0.075, 0.024, 0.085, 0, 0, -0.01));      // the palm: about 75 by 85 mm, 24 mm thick (an engineering size for a plain stand-in)
    const fingers = [], side = i === 1 ? 1 : -1;
    [-0.027, -0.009, 0.009, 0.027].forEach((x, k) => { const f = new THREE.Group(); f.position.set(x, 0.002, -0.052); const len = [0.07, 0.078, 0.072, 0.056][k]; const seg = box(0.015, 0.017, len, 0, 0, -len / 2); f.add(seg); g.add(f); fingers.push(f); });
    const th = new THREE.Group(); th.position.set(side * -0.04, 0, 0.0); th.rotation.y = side * 0.7; th.add(box(0.017, 0.019, 0.055, 0, 0, -0.03)); g.add(th); fingers.push(th);
    return { g, fingers };
  }
  const gloves = [], standIns = [], ghosts = {};
  function ensure(i) { if (!gloves[i]) { gloves[i] = makeGlove(i); const s = makeStandIn(i); standIns[i] = s; ctrls[i].grip.add(s.g); } for (const hd of ['left', 'right']) if (!ghosts[hd]) ghosts[hd] = makeGlove(0, 'xr-glove-lost-' + hd); }
  // test hook (tools/xr_grip_check.py): a synthetic hand size. The tracked joints are scaled about the wrist as a smaller or larger hand's would be, and every measure here (pinch, grasp, reach) reads the scaled joints.
  const TEST = [{ scale: 1 }, { scale: 1 }];
  const jointPos = (c0, name, out) => { const j = c0.hand && c0.hand.joints && c0.hand.joints[name]; if (!j || !j.visible) return null; j.updateWorldMatrix(true, false); out.setFromMatrixPosition(j.matrixWorld);
    const t = TEST[c0.i]; if (t && t.scale !== 1 && name !== 'wrist') { const w = c0.hand.joints.wrist; w.updateWorldMatrix(true, false); const wp = s3.setFromMatrixPosition(w.matrixWorld); out.sub(wp).multiplyScalar(t.scale).add(wp); } return out; };
  const radiusOf = (c0, name) => { const j = c0.hand && c0.hand.joints && c0.hand.joints[name]; const t = TEST[c0.i]; return (j && j.jointRadius ? j.jointRadius : 0.008) * (t ? t.scale : 1); };
  const trackedJoints = (c0) => { const J = {}, Rr = {}; for (const n of JOINT_NAMES) { const p = jointPos(c0, n, V3()); if (p) { J[n] = p.toArray(); Rr[n] = radiusOf(c0, n); } } return { J, R: Rr }; };
  const sideOf = (h) => (h.mode === 'feed' || h.gp ? h.handId : null) || handName(h.i);

  /** Paint a glove (joint spheres, bone tubes, palm filling, cuff) from joint positions (arrays) and radii. pos is the tracked hand, the hand in a grip, or the translucent hand of a lost one. */
  function paint(G, pos, Rr, side, mat) {
    let any = false; const hl = pos['middle-finger-tip'] && pos.wrist ? Math.hypot(pos['middle-finger-tip'][0] - pos.wrist[0], pos['middle-finger-tip'][1] - pos.wrist[1], pos['middle-finger-tip'][2] - pos.wrist[2]) : 0.17;
    for (const m of [G.joints, G.bones, G.palm, G.cuff, G.bead]) m.material = mat;
    JOINT_NAMES.forEach((n, k) => { const p = pos[n]; if (!p) { m4.makeScale(0, 0, 0); G.joints.setMatrixAt(k, m4); return; } any = true; const r = drawRadius(n, Rr[n], hl); m4.compose(a.fromArray(p), q.identity(), s3.set(r, r, r)); G.joints.setMatrixAt(k, m4); });
    BONES.forEach(([p0, p1], k) => { const A = pos[p0], B = pos[p1]; if (!A || !B) { m4.makeScale(0, 0, 0); G.bones.setMatrixAt(k, m4); return; }
      const dv = b.fromArray(B).sub(c.fromArray(A)), ln = dv.length(); if (ln < 1e-4) { m4.makeScale(0, 0, 0); G.bones.setMatrixAt(k, m4); return; } const r = Math.min(drawRadius(p0, Rr[p0], hl), drawRadius(p1, Rr[p1], hl)) * 0.95;
      q.setFromUnitVectors(Y, dv.multiplyScalar(1 / ln)); m4.compose(c.fromArray(A).add(b.fromArray(B)).multiplyScalar(0.5), q, s3.set(r, ln, r)); G.bones.setMatrixAt(k, m4); });
    G.joints.instanceMatrix.needsUpdate = G.bones.instanceMatrix.needsUpdate = true; G.g.visible = any;
    const fr = any ? handFrame(pos, side) : null; for (const m of [G.palm, G.cuff, G.bead]) m.visible = !!fr;
    if (fr) { const pm = palmSlab(pos, Rr, fr), X = V3(...fr.X), Yv = V3(...fr.Y), Zv = V3(...fr.Z);
      m4.makeBasis(X, Yv, Zv); q.setFromRotationMatrix(m4); G.palm.matrix.compose(V3(...pm.center), q, s3.set(pm.half[0], pm.half[1], pm.half[2])); G.palm.matrixWorldNeedsUpdate = true;      // (the half-length along the hand is on Z, whose sign does not matter to an ellipsoid)
      const back = V3(...fr.F).multiplyScalar(-1), rw = Math.max((Rr.wrist || 0.02) * 1.0, 0.12 * hl), cl = 0.14 * hl, w0 = V3(...pos.wrist); q2.setFromUnitVectors(Y, back);
      G.cuff.matrix.compose(c.copy(w0).addScaledVector(back, cl / 2), q2, s3.set(rw, cl, rw)); G.cuff.matrixWorldNeedsUpdate = true;
      q.setFromUnitVectors(V3(0, 0, 1), back); G.bead.matrix.compose(c.copy(w0).addScaledVector(back, cl), q, s3.set(rw, rw, rw)); G.bead.matrixWorldNeedsUpdate = true; }
    return any; }
  function drawGlove(h, c0, dt) {
    const G = gloves[h.i], { J, R } = trackedJoints(c0), side = sideOf(h); h.grasp = graspMeasure(J); let pos = J;
    const sh = h.shift ? h.shift.toArray() : null;
    h.Jt = J; h.held = null; if (h.gp && h.rig) { const res = h.gp.update(dt, J, R, h.rig, h.fr || h.heldGrip ? null : sh, h.fr ? h.fr.c : h.heldGrip ? 0 : null, h.fr ? h.fr.Tover : null); followHand(h, dt, res, c0); if (res) pos = res.pos; else if (sh) pos = shiftAll(J, sh); if (h.gp.done()) { h.gp = null; h.rig = null; h.fr = null; h.heldGrip = false; } }
    else if (sh) pos = shiftAll(J, sh);
    h.lastPos = pos; h.lastR = R; return paint(G, pos, R, side, GLOVE);
  }
  const shiftAll = (J, sh) => { const o = {}; for (const n in J) o[n] = [J[n][0] + sh[0], J[n][1] + sh[1], J[n][2] + sh[2]]; return o; };
  function drawStandIn(h, c0) {
    const S = standIns[h.i], curl = Math.max(c0.squeezing ? 1 : 0, c0.selecting ? 0.55 : 0); S.fingers.forEach((f, k) => { f.rotation.x = k < 4 ? -curl * 1.25 : 0; }); S.g.visible = true;
    if (h.shift) { c0.grip.updateWorldMatrix(true, false); S.g.position.copy(c0.grip.worldToLocal(a.copy(h.point).add(h.shift))).sub(c0.grip.worldToLocal(b.copy(h.point))); } else S.g.position.set(0, 0, 0);      // the stand-in goes to the instrument's grip too (gripShift)
  }

  // ------------------------------------------------------------------ where the hand is
  function read(h, dt) {
    const c0 = ctrls[h.i], src = c0.src, isHand = !!(src && src.hand); h.hasJoints = false; h.ok = false;
    if (!src || !c0.ray.visible) { h.pinchD = null; return; }
    if (isHand) {
      const t = jointPos(c0, 'thumb-tip', a), ix = jointPos(c0, 'index-finger-tip', b);
      if (t && ix) { h.pinchD = t.distanceTo(ix); h.point.copy(t).add(ix).multiplyScalar(0.5); h.tip.copy(ix); h.thumb.copy(t); h.hasJoints = true; h.ok = true; }
      if (c0.grip.visible) { c0.grip.updateWorldMatrix(true, false); c0.grip.matrixWorld.decompose(c, h.quat, s3); }
      else { const j = c0.hand.joints && c0.hand.joints.wrist; if (j && j.visible) { j.updateWorldMatrix(true, false); j.matrixWorld.decompose(c, h.quat, s3); } }
    } else if (c0.grip.visible) {
      c0.grip.updateWorldMatrix(true, false); c0.grip.matrixWorld.decompose(h.point, h.quat, s3); h.point.addScaledVector(d.set(0, 0, -1).applyQuaternion(h.quat), 0.05); h.tip.copy(h.point); h.pinchD = null; h.ok = true;      // a held grip: a point 5 cm in front of the palm, where the closed fingers meet
    }
  }
  /** Closed: a hand by its pinch (25 mm to close, 45 mm to open), a controller by its squeeze. While a hand holds an instrument (mode 'feed') whose grip lets go by pinch OR grasp (js/xr_grips.js GRASP: the fingers curled, as for a handle),
 *  it also counts as closed while the TRACKED grasp is closed, with its own hysteresis; it is open only when both are. Read from the tracked joints, never from the drawn pose. */
  const closedNow = (h) => { const c0 = ctrls[h.i], isHand = !!(c0.src && c0.src.hand); if (!isHand) return !!c0.squeezing;
    const pinch = h.pinchD != null && (h.closed ? h.pinchD < PINCH.open : h.pinchD < PINCH.close);
    if (h.mode === 'feed' && h.gp && h.gp.def.release !== 'pinch') { h.gClosed = h.grasp != null && (h.gClosed ? h.grasp < S.misc.graspOpen : h.grasp < S.misc.graspClose); return pinch || h.gClosed; } h.gClosed = false; return pinch; };

  // ------------------------------------------------------------------ closing: what does this hand take hold of
  /** How far a point is from an instrument's own grip (the handle, the tube's grip: js/or_tube.js gripOf), else from the instrument's middle. An instrument is grabbed only from close to its grip (REACH.instrument): the game's own reach test for a take is a long box around it. */
  const toolOf = (id) => (id === 'air:tube' ? 'tube' : 'scope');
  const instDist = (id, p) => { const k = airway(); const g = k && k.gripOf ? k.gripOf(toolOf(id), d) : null; if (g) return g.distanceTo(p); const w = hands.where(id); return w && w.at ? d.fromArray(w.at).distanceTo(p) : 9; };
  const nearestInstrument = (p) => { let best = null; for (const id of INSTRUMENTS) { const dd = instDist(id, p); if (!best || dd < best.d) best = { id, d: dd }; } return best; };
  function feedPose(type, h) { const inp = input(); if (!inp) return false; const cam = world.camera.getWorldPosition(s3), pos = h.point.clone().sub(h.feedOff), dir = d.copy(pos).sub(cam); if (dir.lengthSq() < 1e-8) dir.set(0, 0, -1); dir.normalize(); const hn = h.handId || handName(h.i); h.fedPos.copy(pos);
    return inp.feed(type, { id: 'xr-' + hn, hand: hn, ray: { origin: cam.toArray(), dir: dir.toArray() }, pose: { pos: pos.toArray(), quat: h.quat.toArray() }, held: h.held || undefined }); }      // held: where the hand's own grip would hold the instrument (followHand), for the airway to map ABSOLUTELY while the instrument is in the mouth (js/or_tube.js seatScope, seatTube; 9 Dec 2026). feedOff: after a tracking loss the hand comes back somewhere else; the instrument carries on from where it was left
  /** Take hold of an instrument by the hand's pose. If the other hand holds it, it is handed over (the pinch has to be on the instrument's own grip, within DELIBERATE): the other hand's hold ends, this hand's begins, and the instrument is not moved. */
  function grabInstrument(h) {
    h.handId = handName(h.i); h.feedOff.set(0, 0, 0); h.held = null; let ok = false; const k = airway();
    if (k && k.gripOf && k.dragTool) { let near = null; for (const tool of ['tube', 'scope']) { const g = k.gripOf(tool, d); if (g) { const dd = g.distanceTo(h.point); if (!near || dd < near.dd) near = { tool, dd }; } }      // the instrument whose own grip this pinch is nearest
      if (near && near.dd < S.misc.deliberate) for (const o of H) { if (o === h || o.mode !== 'feed' || !o.handId || k.dragTool('xr-' + o.handId) !== near.tool) continue;
        dg('transfer', { from: o.handId, to: h.handId, tool: near.tool, gripToPinchMm: +(near.dd * 1000).toFixed(1) }); end(o, 'handed over'); o.closed = true; ok = feedPose('start', h); if (ok) say(`The ${near.tool === 'tube' ? 'tube' : 'laryngoscope'} is in your ${h.handId} hand now.`); break; } }
    if (!ok) ok = feedPose('start', h); if (!ok) return false;
    h.mode = 'feed'; h.closed = true; h.sawEnd = false; h.id = null; h.limbo = null; h.gClosed = false; beginGrip(h); return true; }
  const dg = (n, o, bad = false) => { if (diag) diag.event(n, o, bad); };
  function beginGrip(h) { h.gp = null; h.rig = null; const k = airway(); const tool = k && k.dragTool ? k.dragTool('xr-' + h.handId) : null, def = tool && GRIPS[tool]; if (!def) return;
    let rig = null; try { rig = instrumentRig(world, k, tool, def, () => new THREE.Vector3()); } catch (e) { console.warn('xr grips', e); } if (!rig) return; h.rig = rig; h.gp = new HandGrip(def, h.handId); dg('grip-start', { hand: h.handId, tool, grip: def.id, radiusMm: +(rig.inst.r * 1000).toFixed(2), pinchMm: h.pinchD == null ? null : +(h.pinchD * 1000).toFixed(1), grasp: h.grasp == null ? null : +h.grasp.toFixed(3) }); const ob = rig.obj; if (ob) { ob.updateWorldMatrix(true, false); const M = ob.matrixWorld.clone(), n = rig.now(); h.fr = { tool, obj: ob, w: 0, rel: null, Mstart: M.clone(), Mfree: M.clone(), gl: n ? V3(...n.g).applyMatrix4(M.clone().invert()) : null, ul: n ? V3(...n.u).transformDirection(M.clone().invert()) : null, releasing: false, grown: false, c: 0, Tover: null, fixedClamp: false }; } }
  // ------------------------------------------------------------------ the instrument follows the tracked hand (8 Dec 2026)
  // While a hand holds the laryngoscope or the tube FREE in the air (not seated in the patient) the instrument is POSED FROM THE HAND: the pose that the grip fit gave it (js/xr_grips.js fitFrame: the instrument in the hand's frame) is kept in the hand's frame, so the
  // displayed wrist is the tracked wrist and the instrument goes where the hand goes. The game's own state still decides what it MEANS (js/or_tube.js is given the hand's displacement and decides the mouth, the path, the lift): its pose is read through
  // kit.xrPose and, while the instrument is free, only the DISPLAYED pose is replaced; the displacement fed to the game is corrected each frame (feedOff) so that the game's instrument sits where the hand holds it. Taking it blends the instrument into the hand over BLEND_S from where it lay;
  // when the game constrains it (blade or tube in the mouth) the displayed instrument eases back to the game's pose and the hand stays on it; letting go eases it back the same way.
  const gamePose = { scope: new THREE.Matrix4(), tube: new THREE.Matrix4() }, gameMouth = { scope: false, tube: false }, gm = new THREE.Matrix4(), gp0 = V3(), gq0 = new THREE.Quaternion(), gs0 = V3(), mA = new THREE.Matrix4(), ONE3 = V3(1, 1, 1);
  const frameM = (fr) => new THREE.Matrix4().makeBasis(V3(...fr.X), V3(...fr.Y), V3(...fr.Z)).setPosition(V3(...fr.o));
  function lerpM(A, B, t, out) { A.decompose(gp0, gq0, gs0); const p1 = gp0.clone(), q1 = gq0.clone(); B.decompose(gp0, gq0, gs0); return out.compose(p1.lerp(gp0, t), q1.slerp(gq0, t), ONE3); }
  function xrPoseHook(tool, pos, q, mouth) { const ob = H.find((h) => h.fr && h.fr.tool === tool), par = ob && ob.fr.obj.parent; gameMouth[tool] = mouth; if (!par) { return; } par.updateWorldMatrix(true, false); gamePose[tool].compose(pos, q, ONE3).premultiply(par.matrixWorld);
    const F = ob.fr; if (F.w <= 0) return; lerpM(F.grown ? gamePose[tool] : F.Mstart, F.Mfree, F.w, mA); mA.premultiply(gm.copy(par.matrixWorld).invert()).decompose(pos, q, gs0); }
  /** A held thing that is not an airway instrument (the probe, a syringe's barrel, a vial: the game carries them on the hand's own pose already, so they follow the hand): the hand is drawn on it. Its axis is the longest side of its own bounding box,
   *  its radius a quarter of the other two sides, the grip the table's entry for it (js/xr_grips.js), solved with that real axis and the pinch point. Contact is looser than for the instruments (these are not round). */
  const HELD_GRIPS = false;      // OFF: tried on the oximeter probe 8 Dec 2026, the fingertips were 23 to 62 mm off its surface (its bounding box includes the cable: the axis and radius are wrong). Not wired, not verified.
  function beginHeldGrip(h) { if (!HELD_GRIPS) return; const id = h.thing && h.thing.id, key = !id ? null : id.startsWith('syr:') ? 'syringe_barrel' : id === 'spo2probe' ? 'probe' : /vial/.test(id) ? 'vial' : null, ob = h.thing && h.thing.obj; if (!key || !ob || !h.Jt) return;
    ob.updateWorldMatrix(true, true); const inv = ob.matrixWorld.clone().invert(), box = new THREE.Box3(), cs = []; ob.traverse((m) => { if (!m.isMesh || !m.geometry) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; m.updateWorldMatrix(true, false); const rel = m.matrixWorld.clone().premultiply(inv); for (let i = 0; i < 8; i++) { cs.push(V3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(rel)); } });
    box.setFromPoints(cs); const sz = box.getSize(V3()), k = sz.x >= sz.y && sz.x >= sz.z ? 0 : sz.y >= sz.z ? 1 : 2, ax = [V3(1, 0, 0), V3(0, 1, 0), V3(0, 0, 1)][k], oth = [sz.x, sz.y, sz.z].filter((_, i) => i !== k), r = Math.min(0.02, Math.max(0.004, (oth[0] + oth[1]) / 4)), ctr = box.getCenter(V3());
    const side = h.handId || handName(h.i), T = handFrame(h.Jt, side); if (!T) return; const u = ax.clone().transformDirection(ob.matrixWorld), pw = h.point.clone(), gl0 = ctr.clone(), gW = gl0.clone().applyMatrix4(ob.matrixWorld);
    const tL = (p) => [(p.x - T.o[0]) * T.X[0] + (p.y - T.o[1]) * T.X[1] + (p.z - T.o[2]) * T.X[2], (p.x - T.o[0]) * T.Y[0] + (p.y - T.o[1]) * T.Y[1] + (p.z - T.o[2]) * T.Y[2], (p.x - T.o[0]) * T.F[0] + (p.y - T.o[1]) * T.F[1] + (p.z - T.o[2]) * T.F[2]];
    const t = pw.clone().sub(gW).dot(u), onAxis = gW.clone().addScaledVector(u, t), glNear = onAxis.clone().applyMatrix4(inv), dl = [u.x * T.X[0] + u.y * T.X[1] + u.z * T.X[2], u.x * T.Y[0] + u.y * T.Y[1] + u.z * T.Y[2], u.x * T.F[0] + u.y * T.F[1] + u.z * T.F[2]];
    const def = { ...GRIPS[key], axis: dl, anchorL: tL(onAxis), axisExact: true, signFixed: true }, L = sz.getComponent(k);
    h.rig = { tool: 'held', obj: ob, inst: { r, along: [-L * 0.25, L * 0.25], sign: 1 }, now() { ob.updateWorldMatrix(true, false); return { g: glNear.clone().applyMatrix4(ob.matrixWorld).toArray(), u: ax.clone().transformDirection(ob.matrixWorld).toArray() }; } }; h.gp = new HandGrip(def, side); h.heldGrip = true; }
  let hookedKit = null;
  function followHand(h, dt, res, c0) {      // after the glove was drawn: update the free record, the servo of what the game is fed
    const F = h.fr; if (!F) return; const k = airway(); if (k && k.xrPose && hookedKit !== k) { k.xrPose(xrPoseHook); hookedKit = k; }
    // SEATED (9 Dec 2026). While the instrument is in the mouth the airway maps the tracked hand ABSOLUTELY (js/or_tube.js seatScope, seatTube: it is given `held`, below) and draws the blade turned about its tip / the tube turned at the teeth so that the
    // handle / the shaft outside the lips lies to the tracked hand; the displayed instrument is the game's, the displayed hand is fitted on it (c = 1), and the displayed wrist is wherever that puts it: the tracked wrist, give or take what the
    // anatomy forces. CLAMPED is only a report now: the fitted wrist is more than 20 mm or 15 degrees from the tracked one (12 mm and 12 degrees to be free again); the airway says why (seatReport). It decides nothing.
    const mouth = gameMouth[F.tool], gpq = h.gp, rep = k && k.seatReport && mouth ? k.seatReport(F.tool) : null;
    if (mouth && gpq) { const dev = gpq.wristDevM || 0, sw = gpq.swingDeg || 0; if (!F.clamped && (dev > 0.020 || sw > 15)) F.clamped = true; else if (F.clamped && dev < 0.012 && sw < 12) F.clamped = false; } else F.clamped = false;
    F.c = mouth && !F.releasing ? Math.min(1, (F.c || 0) + dt / S.misc.blend) : Math.max(0, (F.c || 0) - dt / S.misc.blend); const want = !F.releasing && !mouth ? 1 : 0; F.w = want ? Math.min(1, F.w + dt / S.misc.blend) : Math.max(0, F.w - dt / S.misc.blend); if (F.w >= 1) F.grown = true; if (F.releasing && F.w <= 0) { h.fr = null; return; }
    if (!res || !res.fitFrame || !F.gl) return; const T = handFrame(h.Jt || {}, sideOf(h)); if (!T) return; const Tm = frameM(T);
    const wj = c0.hand && c0.hand.joints && c0.hand.joints.wrist; if (!wj) return; wj.updateWorldMatrix(true, false); const Wm = wj.matrixWorld;
    if (!F.rel) { F.rel = Tm.clone().multiply(frameM(res.fitFrame).invert()).multiply(F.obj.matrixWorld.clone()); F.W0inv = Wm.clone().invert(); }      // where the grip fit put the instrument, taken once at the first frame, and then kept rigid with the wrist joint (the knuckle frame moves a few degrees when the fingers flex)
    if (!F.T0m) F.T0m = Tm.clone(); F.Mfree.copy(Wm).multiply(F.W0inv).multiply(F.rel);
    if (F.gl && F.ul && !F.releasing) h.held = { g: F.gl.clone().applyMatrix4(F.Mfree).toArray(), u: F.ul.clone().transformDirection(F.Mfree).toArray(), gl: F.gl.toArray(), ul: F.ul.toArray(), m: F.Mfree.elements.slice() };      // where this hand's grip would hold the instrument now: rigid with the wrist joint
    { const e = mA.copy(Wm).multiply(F.W0inv).multiply(F.T0m).elements; F.Tover = frameFrom([e[12], e[13], e[14]], [e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]], T.sg, T.side); }      // the hand's frame kept rigid with the wrist joint from now on, so that flexing fingers do not turn it
    const D = F.gl.clone().applyMatrix4(F.Mfree), G = F.gl.clone().applyMatrix4(gamePose[F.tool]), ev = D.sub(G); F.err = ev.length(); F.clampedWhy = F.clamped ? (rep && rep.why) || 'the model does not follow the hand there' : null; F.rep = rep;
    if (!F.releasing && !F.fixedClamp && h.mode === 'feed' && F.err < 0.15 && !(mouth && h.held)) { const st = ev.multiplyScalar(0.6), cap = mouth ? 0.008 : 1; if (st.length() > cap) st.multiplyScalar(cap / st.length()); h.feedOff.sub(st); } }      // ABSOLUTE: each frame the game is moved toward the pose the hand's grip implies (in the mouth by at most 8 mm a frame, and not at all when it is 15 cm off), so when that pose is allowed the instrument stays in the hand

  function begin(h, how) {
    const c0 = ctrls[h.i], isHand = !!(c0.src && c0.src.hand);
    if (diag && diag.captures()) return false;      // the calibration task (js/xr_calib.js) reads the hands itself: nothing is taken, pressed or turned meanwhile (a ray select still reaches the panel)
    if (how === 'select' && !isHand) return false;      // a controller's trigger is the ray's; its squeeze is the grip
    if (how === 'squeeze' && isHand) return false;
    if (h.mode) return true; if (!h.ok) read(h, 0); if (!h.ok) return false;
    if (how === 'select') { h.sel = true; if (!h.pend) pend(h, true); return true; }      // the runtime says pinch, before its joints say so: wait a few frames to see where the fingers are (frame); if they never close, it was the ray's
    return start(h, how);
  }
  function pend(h, ev = false) { h.pend = { t: 0, last: h.point.clone(), ev }; }
  /** A closed hand acts on what its fingers are at. With the diagnostics on, every attempt is logged: the pinch gap, the distance from the pinch point to what it took (or, when it took nothing, to the nearest things and what the game said). */
  function nearInfo(P) { const out = [], v = V3(); try { for (const w of hands.list()) { if (!w || !w.at) continue; out.push({ id: w.id, kind: w.kind, usable: !!w.usable, why: w.why || null, mm: +(v.fromArray(w.at).distanceTo(P) * 1000).toFixed(1) }); } } catch { /* a thing mid-removal */ }
    out.sort((u, v2) => u.mm - v2.mm); return out.slice(0, 3); }
  function start(h, how) {
    if (!diag) return start0(h, how);
    const P = h.point.clone(), gap = h.pinchD, said0 = hands.said, nn = nearInfo(P), ins = nearestInstrument(P), g = ctrls[h.i];
    const ok = start0(h, how), mode = h.mode, id = h.id, near = id ? nn.find((q) => q.id === id) : null;
    diag.pinch({ hand: handName(h.i), how, ok, mode: ok ? mode : null, thing: ok ? (id || (mode === 'feed' && ins ? ins.id : null)) : null, gapMm: gap == null ? null : +(gap * 1000).toFixed(1), kind: g && g.src && g.src.hand ? 'hand' : 'controller',
      toTargetMm: ok ? (near ? near.mm : mode === 'feed' && ins ? +(ins.d * 1000).toFixed(1) : null) : null, nearest: nn, nearestInstrument: ins ? { id: ins.id, mm: +(ins.d * 1000).toFixed(1) } : null, said: hands.said !== said0 ? hands.said : null, reach: { take: REACH.take, other: REACH.other, instrument: REACH.instrument }, point: P.toArray().map((q) => +q.toFixed(3)) });
    return ok;
  }
  function start0(h, how) {
    const c0 = ctrls[h.i], isHand = !!(c0.src && c0.src.hand); void how; void isHand;
    const P = h.point, near = hands.near(P, Math.max(REACH.take, REACH.other)).filter((n) => !INSTRUMENTS.includes(n.id) || instDist(n.id, P) <= REACH.instrument), top = near[0];      // an instrument that is not within REACH.instrument of the pinch is not what it is on
    // a docked syringe (drawing up, js/drug_bench.js): WHERE the pinch is decides it. On the plunger's rod or thumb pad: the plunger is pulled by the hand, the volume following how far the
    // hand goes back along the syringe. On the barrel: the syringe is taken off the vial. Not the order in which a ray would meet things.
    { const bk = bench(); const hit = bk && bk.partNear ? (bk.partNear(P) || (h.hasJoints && (bk.partNear(h.closedAt) || bk.partNear(h.tip) || bk.partNear(h.thumb)))) || null : null;      /* the pinch point, then where the fingers last met, then each fingertip: the point is still moving while the fingers close */
      if (hit && hit.part === 'plunger' && !hit.docked) { const r = hands.direct.hold('push:' + hit.sid); if (r) { h.mode = 'hold'; h.id = 'push:' + hit.sid; h.closed = true; h.sawEnd = false; return true; } }      // at the IV port: the plunger is pushed for as long as it is held
      else if (hit && hit.part === 'plunger') { if (bk.pullStart(hit.sid, P) != null) { h.mode = 'pull'; h.pull = hit.sid; h.id = 'draw:' + hit.sid; h.closed = true; h.sawEnd = false; h.last = { type: 'pull', id: h.id }; return true; } }
      else if (hit && hit.part === 'barrel') { const id = 'syr:' + hit.sid; if (hands.direct.act(id) && hands.held && hands.held.id === id) { h.id = id; h.mode = 'held'; h.thing = hands.held; h.closed = true; h.sawEnd = false; hands.carryOn(h.anchor, [0, 0, 0]); anchorTo(h); return true; } } }
    // a pinch whose ray is on a button of the case panel presses the button: it is not a grab of the laryngoscope or the tube, unless the fingers are on an instrument's own grip (within DELIBERATE) or on a thing's middle
    let panelWins = false; if (isHand && how === 'select' && rayOnButton(h.i)) { const k0 = airway(); let dg = 9; if (k0 && k0.gripOf) for (const tool of ['tube', 'scope']) { const g0 = k0.gripOf(tool, d); if (g0) dg = Math.min(dg, g0.distanceTo(P)); } panelWins = !(top && top.dc < S.misc.deliberate) && dg >= S.misc.deliberate; }
    // the laryngoscope and the tube are moved through the airway's own hand input, by the hand's pose (js/or_tube.js, mode 'pose')
    // a pinch within 3.5 cm of an instrument's own grip point (the handle, the tube's grip: where js/or_tube.js says a hand holds it) is a grab of that instrument unless the thing the pinch is nearest is closer still (it wins over an ECG lead lying on the same tray whose middle is further from the pinch than the grip is)
    { const k = airway(); if (k && k.gripOf) for (const tool of ['tube', 'scope']) { const g = k.gripOf(tool, d); const dg = g ? g.distanceTo(P) : 9; if (!panelWins && g && dg < S.misc.gripFeed && (!top || (!INSTRUMENTS.includes(top.id) && dg < top.dc))) { if (grabInstrument(h)) return true; } } }
    const ins = nearestInstrument(P), topIsIns = top && INSTRUMENTS.includes(top.id);
    if (!panelWins && (topIsIns || (!top && ins && ins.d < REACH.instrument))) { if (grabInstrument(h)) return true; if (!topIsIns) return false; }
    if (panelWins && topIsIns) return false;
    if (!top) return false;
    const th = top, kindReach = th.kind === 'take' ? REACH.take : REACH.other; if (th.eff > kindReach) return false;
    const held0 = hands.held; h.id = th.id;
    if (th.kind === 'take') { if (hands.direct.act(th.id) && hands.held && hands.held.id === th.id) { h.mode = 'held'; h.thing = hands.held; h.closed = true; h.sawEnd = false; hands.carryOn(h.anchor, [0, 0, 0]); anchorTo(h); return true; } return false; }
    if (th.kind === 'place') { const ok = hands.direct.act(th.id); if (ok) { h.mode = 'done'; h.closed = true; return true; } return false; }
    if (th.kind === 'press') { hands.direct.act(th.id); h.mode = 'done'; h.closed = true; return true; }
    if (th.kind === 'hold') { const r = hands.direct.hold(th.id); if (r) { h.mode = 'hold'; h.closed = true; return true; } h.mode = 'done'; h.closed = true; return true; }
    if (th.kind === 'turn') { if (!hands.direct.turnOn(th.id)) return false; h.mode = 'turn'; h.closed = true; h.roll = { q0: h.quat.clone(), last: 0, acc: 0 }; h.axis = turnAxis(th.id); return true; }
    void held0; return false;
  }
  /** The knob's axis: the horizontal line from the knob to your head (the knobs of the machine face the person standing at it). */
  function turnAxis(id) { const w = hands.where(id), cam = world.camera.getWorldPosition(V3()); const ax = V3().copy(cam).sub(V3().fromArray(w.at)); ax.y = 0; if (ax.lengthSq() < 1e-6) ax.set(0, 0, 1); return ax.normalize(); }
  function anchorTo(h) { h.anchor.position.copy(h.point); h.anchor.quaternion.copy(h.quat); h.anchor.updateMatrixWorld(true); }

  // ------------------------------------------------------------------ opening
  function end(h, why = 'open') {
    const mode = h.mode, endId = h.id, gapEnd = h.pinchD, pt = h.point.clone(); h.mode = null; h.closed = false; h.sawEnd = false; let outcome = null, placeMm = null, airRelease = false; h.endWhy = why; if (mode === 'held' && h.gp) h.gp.release();
    if (mode === 'feed' && (why === 'open' || why === 'returned open') && h.fr && !gameMouth[h.fr.tool]) { airRelease = true; }
    if (mode === 'feed') { dg('grip-release', { hand: h.handId, why, pinchMm: h.pinchD == null ? null : +(h.pinchD * 1000).toFixed(1), grasp: h.grasp == null ? null : +h.grasp.toFixed(3), graspOpenOver: S.misc.graspOpen, pinchOpenOver: S.pinch.open }); feedPose('end', h); if (h.gp) h.gp.release(); if (h.fr) h.fr.releasing = true; h.gClosed = false; h.limbo = null; hideGhost(h.handId); if (airRelease && hands.held && INSTRUMENTS.includes(hands.held.id)) { hands.back(); say('Put back where it lives.'); outcome = 'put-back'; } }      // let go in the air: it goes back to its place with the game's own short ease (no surface test: a surface to leave it on is not known here)
    else if (mode === 'held') { const th = h.thing; h.thing = null; if (hands.held && th && hands.held === th) { const pl = placeNear(th, h); if (pl.length && hands.direct.act(pl[0].id)) { /* put on the place it was opened over */ outcome = 'placed:' + pl[0].id; placeMm = +(pl[0].dc * 1000).toFixed(1); } else { hands.back(); say('Put back.'); outcome = 'put-back'; } } }
    else if (mode === 'hold') hands.rayUp();
    else if (mode === 'pull') { const bk = bench(); if (bk && h.pull) bk.pullEnd(h.pull); h.pull = null; }
    else if (mode === 'turn') hands.direct.turnOff();
    h.roll = null; h.id = null; void why;
    if (diag && mode) diag.release({ hand: handName(h.i), mode, thing: endId || h.tool || null, why, gapMm: gapEnd == null ? null : +(gapEnd * 1000).toFixed(1), outcome, toPlaceMm: placeMm, steps: mode === 'turn' ? h.steps : null, point: pt.toArray().map((q) => +q.toFixed(3)) });
  }
  /** The ringed places that take what is in the hand, nearest first: judged from where the HAND is (its pinch point), the thing's own middle and its origin, in that order (the point where the fingers last met, the pinch point, the thing's origin, its middle), the first that has a place within reach (a long thing such as a syringe is held at one end: its origin or middle can be 30 cm from the fingers, and the person means the place their hand is over). */
  function placeNear(th, h) { for (const p of [h.closedAt.clone(), h.point.clone(), thingPoint(th, h).clone(), th.obj ? (th.obj.updateWorldMatrix(true, true), new THREE.Box3().setFromObject(th.obj).getCenter(V3())) : h.point.clone()]) { const r = hands.near(p, REACH.place, ['place']); if (r.length) return r; } return []; }
  const thingPoint = (th, h) => { if (th.obj) { th.obj.updateWorldMatrix(true, false); return th.obj.getWorldPosition(c.set(0, 0, 0)); } return h.point; };

  // ------------------------------------------------------------------ every frame
  let clock = 0;      // seconds of frame time, for the poke lock-out
  /** For the log: a pointing fingertip that came within 6 cm of a button and left again without pressing one is a poke that hit nothing (the nearest button and the least distance reached are recorded). */
  function pokeWatch(h, ix, pointing, hit) {
    const nn = pointing ? hands.near(ix, 0.06, ['press']) : [], best = nn.length ? nn.reduce((u, v) => (v.dc < u.dc ? v : u)) : null;
    if (best) { if (!h.pk) h.pk = { id: best.id, dc: best.dc, eff: best.eff, fired: false, lockedLogged: false, t: clock }; else if (best.dc < h.pk.dc) { h.pk.id = best.id; h.pk.dc = best.dc; h.pk.eff = best.eff; } if (hit && h.poke.armed && clock - h.poke.at < S.misc.pokeLock && !h.pk.lockedLogged) { h.pk.lockedLogged = true; diag.poke({ hand: handName(h.i), ok: false, locked: true, thing: hit.id, toTargetMm: +(hit.dc * 1000).toFixed(1), why: 'poke lock-out: this hand pressed a button less than ' + S.misc.pokeLock + ' s ago' }); } }
    else if (h.pk) { const k = h.pk; h.pk = null; if (!k.fired && !k.lockedLogged) diag.poke({ hand: handName(h.i), ok: false, thing: k.id, toTargetMm: +(k.dc * 1000).toFixed(1), edgeMm: +(k.eff * 1000).toFixed(1), why: 'fingertip came within 6 cm of a button and left without touching it (poke reach ' + +(REACH.poke * 1000).toFixed(0) + ' mm)', seconds: +(clock - k.t).toFixed(2) }); }
  }
  function pokeCheck(h, c0) {
    if (!h.hasJoints || h.closed || h.mode) return; const wr = jointPos(c0, 'wrist', a), mid = jointPos(c0, 'middle-finger-tip', b), ix = h.tip; if (!wr || !mid) return;
    const pointing = wr.distanceTo(ix) - wr.distanceTo(mid) > 0.025 && h.pinchD > PINCH.open;      // the index finger out and the others in
    // the fingertip's first contact chooses: of the buttons it is on, the one whose centre is NEAREST the fingertip (neighbours stand 3 cm apart, and the one whose edge is met first is not always the one aimed at); then the hand is locked out for POKE_LOCK so one poke is one press
    const cand = pointing ? hands.near(ix, REACH.poke, ['press']) : [], hit = cand.length ? cand.reduce((u, v) => (v.dc < u.dc ? v : u)) : null;
    if (diag) pokeWatch(h, ix, pointing, hit);
    if (hit && h.poke.armed && clock - h.poke.at >= S.misc.pokeLock) { h.poke.armed = false; h.poke.at = clock; h.poke.id = hit.id; hands.direct.act(hit.id); h.last = { type: 'poke', id: hit.id }; if (diag) { if (h.pk) h.pk.fired = true; diag.poke({ hand: handName(h.i), ok: true, thing: hit.id, toTargetMm: +(hit.dc * 1000).toFixed(1), edgeMm: +(hit.eff * 1000).toFixed(1), said: hands.said || null }); } }
    else if (!hit && !h.poke.armed) { if (!pointing || hands.near(ix, REACH.poke * 2.5, ['press']).length === 0) h.poke.armed = true; }
  }
  // ------------------------------------------------------------------ a hand lost while it holds an instrument (8 Dec 2026; occlusion, one hand behind the other, comes the same way)
  // The instrument stays exactly where the game has it (no feed moves it), the hand is drawn translucent where it was. For S.misc.lossHold seconds the hand may return: if it is back within S.misc.lossNear of where it was lost and CLOSED
  // (tracked pinch or grasp), the hold carries on from where the instrument was left (feedOff keeps it from jumping); if it returns OPEN the instrument is let go like any release. After S.misc.lossHold the instrument is let go:
  // seated in the patient it stays seated; in the air it is put back where it lives (nothing flies off, nothing falls through the floor). Hands are matched by handedness, not by slot.
  function hideGhost(hand) { const G = hand && ghosts[hand]; if (G) { G.g.visible = false; } }
  function enterLimbo(h) { if (h.limbo) return; dg('hold-lost-start', { hand: h.handId, holdS: S.misc.lossHold }); h.limbo = { t: 0, t0: performance.now(), hand: h.handId, point: h.lastGood.clone() }; const G = ghosts[h.handId]; if (G && h.lastPos) { paint(G, h.lastPos, h.lastR || {}, h.handId, GHOST); G.g.visible = true; } if (gloves[h.i]) gloves[h.i].g.visible = false; h.mark.visible = false; }
  function moveHold(from, to) { for (const k of ['mode', 'id', 'closed', 'sawEnd', 'gp', 'rig', 'handId', 'fedPos', 'gClosed', 'thing', 'last', 'fr']) { to[k] = from[k]; } to.fedPos = from.fedPos.clone(); from.mode = null; from.fr = null; from.gp = null; from.rig = null; from.limbo = null; from.closed = false; from.id = null; from.thing = null; }
  function giveUp(h) { dg('hold-lost-outcome', { hand: h.handId, outcome: 'timeout-set-down', seconds: +h.limbo.t.toFixed(2) }, true);
    const k = airway(), hand = h.handId, tool = k && k.dragTool ? k.dragTool('xr-' + hand) : null; end(h, 'lost'); h.limbo = null; h.closed = false; hideGhost(hand);
    const stt = k && k.state ? k.state() : null, where = tool && stt && stt[tool] ? stt[tool].where : null, nm = tool === 'tube' ? 'tube' : 'laryngoscope';
    if (tool && where === 'air' && hands.held && INSTRUMENTS.includes(hands.held.id)) { hands.back(); say(`Your ${hand} hand was lost: the ${nm} went back where it lives.`); }
    else if (tool) say(`Your ${hand} hand was lost: the ${nm} stays where it was.`); }
  function limboStep(h) {
    const L = h.limbo; L.t = (performance.now() - L.t0) / 1000; const j = ctrls.findIndex((q) => q.src && q.src.hand && q.src.handedness === L.hand && q.ray.visible);
    if (j >= 0) { const hj = H[j]; read(hj, 0);
      if (hj.ok) { const tj = trackedJoints(ctrls[j]), gr = graspMeasure(tj.J), closed = (hj.pinchD != null && hj.pinchD < PINCH.open) || (gr != null && gr < S.misc.graspOpen);
        if (!closed) { L.openAt = L.openAt || performance.now(); if (performance.now() - L.openAt > S.misc.returnDebounce * 1000) { dg('hold-lost-outcome', { hand: L.hand, outcome: 'returned-open-released', seconds: +L.t.toFixed(2) }); end(h, 'returned open'); h.limbo = null; h.closed = false; hideGhost(L.hand); } return; }      // a hand that is tracked again is judged on its fingers only after a quarter of a second: its first frames can be wrong
        L.openAt = 0;
        if (hj.point.distanceTo(L.point) < S.misc.lossNear && (hj === h || !hj.mode)) { dg('hold-lost-outcome', { hand: L.hand, outcome: 'reattached', seconds: +L.t.toFixed(2), movedMm: +(hj.point.distanceTo(L.point) * 1000).toFixed(1) }); const fed = h.fedPos.clone(); if (hj !== h) moveHold(h, hj); hj.feedOff.copy(hj.point).sub(fed); hj.limbo = null; h.limbo = null; hj.closed = true; hj.lost = 0; hj.gClosed = true; hideGhost(L.hand); return; } } }
    if (L.t > S.misc.lossHold) giveUp(h); }
  function frame(dt) {
    clock += dt; CFG.blend = S.misc.blend; world.xrTrackedHands = H.some((q) => q.drawn && ctrls[q.i].src && ctrls[q.i].src.hand);
    for (const h of H) if (h.limbo) limboStep(h);
    for (const h of H) { const c0 = ctrls[h.i]; if (h.limbo) continue; if (!c0.src && !gloves[h.i]) continue; ensure(h.i); read(h, dt); gripShift(h); const isHand = !!(c0.src && c0.src.hand), shown = c0.ray.visible && !!c0.src;
      if (!shown || !h.ok) { h.mark.visible = false; gloves[h.i].g.visible = false; standIns[h.i].g.visible = false; h.drawn = false;
        if (h.mode === 'feed' && h.gp) { enterLimbo(h); continue; }
        if (h.mode) { h.lost += dt; if (h.lost > S.reach.grace || !c0.src) { if (diag) diag.event('hand-lost-holding', { hand: handName(h.i), thing: h.id, mode: h.mode, seconds: +h.lost.toFixed(2) }, true); end(h, 'lost'); } } continue; }
      if (h.mode === 'held' && !h.gp && !h.heldTried) { h.heldTried = true; beginHeldGrip(h); } if (h.mode !== 'held') { h.heldTried = false; if (h.heldGrip && h.gp && h.gp.holding) h.gp.release(); }
      h.lost = 0; if (h.ok) h.lastGood.copy(h.point); h.drawn = isHand ? drawGlove(h, c0, dt) : (drawStandIn(h, c0), true); if (isHand) standIns[h.i].g.visible = false; else gloves[h.i].g.visible = false;
      if (diag && diag.captures()) { if (h.mode) end(h, 'calibration'); h.pend = null; h.sel = false; h.closed = closedNow(h); continue; }      // the calibration task reads the hand itself
      // closing and opening: a hand by its pinch, a controller by its squeeze (the runtime's own events call begin() too, in js/xr.js: begin is idempotent)
      const closed = closedNow(h) || (!!h.pend && h.pinchD != null && h.pinchD < PINCH.open);
      if (closed && !h.closed && !h.mode && !h.pend && !rayBusy(h.i)) { if (isHand) pend(h); else if (!begin(h, 'squeeze')) h.closed = true; }
      if (h.pend) { if (!closed) { if (h.pend.ev && h.pend.t < 0.2) h.pend.t += dt; else { const ev = h.pend.ev; h.pend = null; if (ev && h.sel && c0.selecting && !rayBusy(h.i)) onMiss(h.i); h.sel = false; } } else { h.pend.t += dt; const sp = dt > 0 ? h.point.distanceTo(h.pend.last) / dt : 9, dD = Math.abs(h.pinchD - (h.pend.lastD ?? 9)); h.pend.last.copy(h.point); h.pend.lastD = h.pinchD;
        if ((sp < SETTLE.speed && dD < SETTLE.steady) || h.pend.t > SETTLE.max || h.pinchD < SETTLE.touch) { h.pend = null; if (!start(h, 'select')) { h.closed = true; if (h.sel && ctrls[h.i].selecting) onMiss(h.i); } h.sel = false; } } }      /* closed on nothing: the ray's select is this pinch's */
      if (!closed && h.closed) { h.closed = false; if (h.mode) end(h); }
      // while closed
      if (closed && h.pinchD != null && h.pinchD < PINCH.open) h.closedAt.copy(h.point);      // where the fingers last met: opening spreads thumb and finger, which moves the pinch point a few centimetres, so a place is judged from here
      if (h.mode === 'held') { if (!hands.held || hands.held !== h.thing) { h.mode = null; h.thing = null; } else anchorTo(h); }
      else if (h.mode === 'feed') feedPose('move', h);
      else if (h.mode === 'pull') { const bk = bench(); if (bk && h.pull) bk.pullMove(h.pull, h.point); }
      else if (h.mode === 'turn') { q2.copy(h.quat).multiply(q.copy(h.roll.q0).invert()); const ang = 2 * Math.atan2(q2.x * h.axis.x + q2.y * h.axis.y + q2.z * h.axis.z, q2.w); let dA = ang - h.roll.last; while (dA > Math.PI) dA -= 2 * Math.PI; while (dA < -Math.PI) dA += 2 * Math.PI; h.roll.last += dA; h.roll.acc += dA;
        while (Math.abs(h.roll.acc) >= ROLL_STEP()) { const sgn = h.roll.acc > 0 ? 1 : -1; h.roll.acc -= sgn * ROLL_STEP(); h.steps += -sgn; hands.direct.turnBy(h.id, -sgn); if (diag) diag.turnStep({ hand: handName(h.i), id: h.id, steps: -sgn }); } }      // clockwise seen from the front (a negative turn about the axis that points at you) is more
      else if (!h.mode) pokeCheck(h, c0);
      if (h.mode === 'done' && !closed) h.mode = null;
    }
  }

  const api = {
    frame, begin: (i, how) => begin(H[i], how), drawn: (i) => !!H[i].drawn,
    /** For the calibration task (js/xr_calib.js): where each hand's fingertip, thumb tip and pinch point are, the gap between the fingertips (m) and the hand's orientation, live objects (copy what you keep). */
    sample: () => H.map((h) => ({ i: h.i, hand: ctrls[h.i].src ? handName(h.i) : null, ok: h.ok && h.hasJoints, gap: h.pinchD, tip: h.tip, thumb: h.thumb, point: h.point, quat: h.quat })),
    /** The runtime says the select / squeeze is over: true when this hand's grab was ours (it is ended by the hand opening, here). */
    endSelect: (i) => { const h = H[i]; if (!h.mode || !(ctrls[i].src && ctrls[i].src.hand)) return false; return true; },      // swallowed: a hand's own opening, past PINCH.open, ends it, not the runtime's (its pinch release is at its own, narrower, distance)
    endSqueeze: (i) => { const h = H[i]; if (!h.mode) return false; end(h); return true; },
    active: (i) => !!H[i].mode,
    lost: (i) => { const h = H[i]; if (h.mode === 'feed' && h.gp) { enterLimbo(h); h.pend = null; h.sel = false; return; } if (h.mode) end(h, 'lost'); h.closed = false; h.pend = null; h.sel = false; },      // a source that disappears while it holds an instrument is a tracking loss (limbo), not a release
    reset: () => { for (const h of H) { if (h.mode) { try { end(h, 'reset'); } catch (e) { console.warn('xr hands', e); } } h.mode = null; h.closed = false; h.pend = null; h.sel = false; h.limbo = null; h.gp = null; h.rig = null; h.fr = null; } world.xrTrackedHands = false; for (const g of Object.values(ghosts)) g.g.visible = false; for (const h of H) h.mark.visible = false; for (const g of gloves) if (g) g.g.visible = false; for (const s of standIns) if (s) s.g.visible = false; },
    state: () => H.map((h) => ({ hand: ctrls[h.i].src ? handName(h.i) : null, mode: h.mode, thing: h.id, held: h.thing ? h.thing.id : null, closed: h.closed, pend: !!h.pend, sel: h.sel, pinchMm: h.pinchD == null ? null : +(h.pinchD * 1000).toFixed(1), point: h.point.toArray().map((v) => +v.toFixed(4)), joints: h.hasJoints, glove: !!(gloves[h.i] && gloves[h.i].g.visible), standIn: !!(standIns[h.i] && standIns[h.i].g.visible), steps: h.steps, pull: h.pull, tool: h.tool, gripGapM: +h.gap.toFixed(4), gripMark: !!h.mark.visible, gripAt: h.shift ? h.grip.toArray().map((v) => +v.toFixed(4)) : null, last: h.last })),
    /** Test hooks (tools/xr_grip_check.py): a synthetic hand size for a hand slot, and what the grip is doing. */
    testHand: (i, o) => { TEST[i] = { ...TEST[i], ...o }; },
    gripState: (i) => { const h = H[i], gp = h.gp; return { holding: !!h.mode && h.mode === 'feed', handId: h.handId, grip: gp ? gp.def.id : null, w: gp ? +gp.w.toFixed(3) : 0, swingDeg: gp ? +gp.swingDeg.toFixed(1) : null, wristDevMm: gp ? +(gp.wristDevM * 1000).toFixed(1) : null, rigR: h.rig ? +h.rig.inst.r.toFixed(5) : null, solverTipGapsMm: gp && gp.sol ? gp.sol.tipGapsMm : null, sign: gp && gp.sol ? gp.sol.sign : null, grasp: h.grasp == null ? null : +h.grasp.toFixed(3), gClosed: h.gClosed, limbo: h.limbo ? { t: +h.limbo.t.toFixed(2), hand: h.limbo.hand } : null, ghost: h.limbo && ghosts[h.limbo.hand] ? ghosts[h.limbo.hand].g.visible : false, endWhy: h.endWhy || null, clamped: h.fr ? !!h.fr.clamped : null, errMm: h.fr && h.fr.err != null ? +(h.fr.err * 1000).toFixed(1) : null, clampedWhy: h.fr ? h.fr.clampedWhy || null : null, feedOffM: +h.feedOff.length().toFixed(4), anchor: h.rig ? (() => { const n = h.rig.now(); return n ? { g: n.g, u: n.u } : null; })() : null }; },
    /** Test hooks (tools/xr_seat_check.py): where the hand's grip is in the TRACKED WRIST's own frame (point and axis), so that a check can put the wrist where a person's wrist would be for a grip at a given place; the seat report; the tracked wrist's pose. */
    heldInWrist: (i) => { const h = H[i], F = h.fr; if (!F || !F.rel || !F.gl || !F.ul) return null; const Q = F.W0inv.clone().multiply(F.rel); return { g: F.gl.clone().applyMatrix4(Q).toArray(), u: F.ul.clone().transformDirection(Q).toArray() }; },
    heldMat: (i) => { const h = H[i], F = h.fr; if (!F || !F.rel) return null; return F.W0inv.clone().multiply(F.rel).elements.slice(); },      // the instrument's own frame in the tracked wrist's frame (16 numbers, column-major)
    seatInfo: (i) => { const h = H[i], F = h.fr; return F ? { clamped: !!F.clamped, why: F.clampedWhy || null, rep: F.rep || null, errMm: F.err == null ? null : +(F.err * 1000).toFixed(2), mouth: !!gameMouth[F.tool], held: h.held ? { g: h.held.g, u: h.held.u, gl: h.held.gl, ul: h.held.ul } : null, w: +(F.w || 0).toFixed(3), c: +(F.c || 0).toFixed(3) } : null; },
    ghostVisible: (hand) => !!(ghosts[hand] && ghosts[hand].g.visible),
    trackedWristQuat: (i) => { const w = ctrls[i].hand && ctrls[i].hand.joints && ctrls[i].hand.joints.wrist; if (!w) return null; w.updateWorldMatrix(true, false); return new THREE.Quaternion().setFromRotationMatrix(w.matrixWorld).toArray(); },
    drawnPalm: (i) => { const g = gloves[i]; if (!g) return null; const e = g.palm.matrix.elements; return { visible: g.palm.visible, center: [e[12], e[13], e[14]], matrix: e.slice() }; },
    meshes: () => gloves.map((g) => (g ? { visible: g.g.visible, joints: g.joints.count, bones: g.bones.count } : null)),
    /** A joint of a drawn glove, in the room, as the glove draws it (for the emulated check: the drawn joint against the joint the device reported). */
    drawnJoint(i, name) { const g = gloves[i], k = JOINT_NAMES.indexOf(name); if (!g || k < 0) return null; g.joints.getMatrixAt(k, m4); return V3().setFromMatrixPosition(m4).toArray(); },
    drawnJointRadius(i, name) { const g = gloves[i], k = JOINT_NAMES.indexOf(name); if (!g || k < 0) return null; g.joints.getMatrixAt(k, m4); return V3().setFromMatrixScale(m4).x; },
  };
  return api;
}
