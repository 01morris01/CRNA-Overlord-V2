/** handshow.js: the learner's own arms, shown on ONE task: drawing a syringe up from a vial, labeling it, and pushing it at
 *  the IV port, seen from the learner's own eyes in a running case.
 *
 *  What it is. A picture of arms laid over what world/js/kit_drugs.js already does. It gives nothing, records nothing and
 *  decides nothing: the syringe, the port, the plunger and every milligram belong to kit_drugs.js and the case.
 *
 *  The model: assets/models/hands/arms_gloved.glb (sources and licence: assets/models/hands/SOURCES.md): each arm is one skinned
 *  mesh from under the scrub sleeve to the fingertips, on bones upperarm01/02, lowerarm01/02, wrist and the fingers, at its own
 *  size in meters (never rescaled). The poses are in assets/models/hands/arms.json, made by tools/props/hands/arm_poses.py
 *  against the skinned glove and the real sizes of the things held: for each pose key, every hand bone's rotation, where the
 *  thing sits relative to the wrist bone, and the distances the solve reached. Nothing about fingers is solved in the browser.
 *
 *  The arm. The shoulder is a point under the head that stays with the BODY (it does not tilt when you look down). Each
 *  frame a two-bone solve puts the elbow so that the wrist bone is exactly where the held thing needs it; the forearm takes
 *  the turn about its own length (pronation / supination, spread over its two bones) and the wrist takes only what is left.
 *  The elbow's swing round the shoulder-wrist line is chosen for the least wrist effort inside LIMIT. Where a held thing is
 *  free to turn (a Luer connection, a round vial, the syringe's own roll, the line of the syringe when nothing else fixes it)
 *  the turn is chosen the same way, so the instrument follows a comfortable arm and not the other way round.
 *
 *  Joint limits enforced (degrees; sources in the hands SOURCES notes). Hard: wrist flexion 60, extension 52, radial deviation
 *  18, ulnar deviation 27 (one SD inside the goniometer means of Lendner et al. 2019: 74 +- 13, 67 +- 14, 29 +- 11, 39 +- 12);
 *  pronation 75, supination 80 and elbow flexion 140 (inside the CDC reference means for men 20-44: 76.9, 85.0, 144.6).
 *  Comfort (what the choice of turns aims for): flexion / extension within 40 and deviation within 20 (the functional range
 *  of Ryu et al. 1991). When no choice of turns meets the hard limits the hands are not drawn (state().fit.ok is false).
 *
 *  Stages (state().stage):
 *    draw    you drew a syringe up in the Drugs tab at the worktop. The right hand holds the syringe by its flange with the
 *            thumb's tip under the rim of the thumb press; the left holds the vial, stopper down, docked on the syringe; the
 *            plunger comes back at DRAW_ML_S and the vial empties with it.
 *    label   the left hand brings the label and presses it on; the right thumb moves to the rear of the press.
 *    hold    the syringe is in your hand: the right arm alone.
 *    port    the syringe is on the IV port and both are within your reach and in the picture: the left hand lifts the valve
 *            on its line, the right holds the syringe on it.
 *    push    the plunger is being pressed: the thumb follows the thumb press, key by key.
 *    none    no arms in the picture.
 *
 *  Framing. Where the hands work is measured, not fixed: the open picture (what the case panel leaves), less the device's
 *  safe-area insets and the controls on it, is turned into a window at the working depth, and the task is placed and, if need
 *  be, moved back so the hands and the instrument are inside it. Only when an arm's reach cannot fit the task in the window
 *  (an upright phone) is the field of view widened, by world.fovBias, for as long as the hands are shown.
 *
 *  Reduced motion (the OS setting, or Settings > "Camera glides and moving parts" off): no travel and no crossfade. Each
 *  stage is shown whole at once; the plunger is shown at its drawn volume at once; while the plunger is pressed the arm stays
 *  still and is set again when the press ends; the field of view changes in one step.
 *  world.prefs.hands === false hides the arms altogether (default: shown).
 *
 *  Not built: arms on anything else; hand tracking; syringes of 1, 30 and 60 mL (no model and no pose: no arms are drawn for
 *  them); the vial being picked up or put down; the label being peeled; a needle.
 */
import * as THREE from 'three';

export const LIMIT = { flex: 60, ext: 52, radial: 18, ulnar: 27, pron: 75, sup: 80, elbow: 140 };      // degrees, hard
const COMFORT = { flex: 40, ext: 40, dev: 20, twist: 55 };                                               // degrees, aimed for
const BODY = { side: 0.185, down: 0.215, back: 0.07, lean: 0.10 };      // m: the shoulder joint from the eyes in the body's frame (engineering assumption for a mid-sized adult), and how far a shoulder comes forward for a far reach
const FADE = 0.32, DRAW_ML_S = 4, DRAW_MIN_S = 1.0, DRAW_MAX_S = 6.0;      // s: travel between placements and pose crossfade; mL/s the plunger is drawn back (engineering assumption)
const PHASE = { reach: 0.45, hold: 0.25, undock: 0.4, bring: 0.55, wrap: 0.5, press: 0.35, tray: 0.35, calm: 0.9 };      // s
const NEAR_WORKTOP = 1.7, LINGER = 0.6;      // m: how near the worktop a draw is shown; s: the arms stay this long after the port leaves the window
const DEPTH = { min: 0.34, pref: 0.4, max: 0.5 }, FOV_MAX = 18;      // m in front of the eyes where the hands work; degrees the field of view may be widened by
const LIFT = { max: 0.085, up: 0.07 };      // m: how far the valve can be brought on its line, and how far above its resting place it is held
const HAND_BONES = ['metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4', 'finger1-1', 'finger1-2', 'finger1-3', 'finger2-1', 'finger2-2', 'finger2-3', 'finger3-1', 'finger3-2', 'finger3-3', 'finger4-1', 'finger4-2', 'finger4-3', 'finger5-1', 'finger5-2', 'finger5-3'];
const D2R = Math.PI / 180, R2D = 180 / Math.PI;

let ASSET = null;
const calmQ = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), M = () => new THREE.Matrix4();
const t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V(), t6 = V(), t7 = V(), t8 = V(), qa = Q(), qb = Q(), qc = Q(), qd = Q(), ma = M(), mb = M(), mc = M(), ONE = V(1, 1, 1), YUP = V(0, 1, 0);
const ease = (k) => k * k * (3 - 2 * k), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** The rotation that carries the frame (a, b) onto itself as a quaternion: X = a, Y = b made square to a, Z = X x Y. */
function basisQ(a, b, out) { const x = t6.copy(a).normalize(), y = t7.copy(b).addScaledVector(x, -b.dot(x)).normalize(), z = t8.crossVectors(x, y); return out.setFromRotationMatrix(ma.makeBasis(x, y, z)); }
function signedAngle(a, b, axis) { return Math.atan2(t6.crossVectors(a, b).dot(axis), a.dot(b)); }
function frameOf(origin, z, yHint, out) { const zz = t6.copy(z).normalize(), y = t7.copy(yHint).addScaledVector(zz, -yHint.dot(zz)); if (y.lengthSq() < 1e-8) y.set(1, 0, 0).addScaledVector(zz, -zz.x); y.normalize(); const x = t8.crossVectors(y, zz); return out.makeBasis(x, y, zz).setPosition(origin); }

export async function mountHandShow({ world, hands }) {
  const { camera } = world;
  const variant = (() => { try { const q = new URLSearchParams(location.search).get('arms'); return q === 'review' || world.prefs.armsModel === 'review' ? 'review' : 'cc0'; } catch { return 'cc0'; } })();
  const FILES = { cc0: ['models/hands/arms_gloved.glb', 'models/hands/arms.json'], review: ['_lookdev/owner_arms_review/arms_review.glb', '_lookdev/owner_arms_review/arms_review.json'] };
  async function loadSet(kind) { const [glb, js] = FILES[kind]; const g = world.loadModel(glb), j = fetch(new URL('../../assets/' + js, import.meta.url)).then((r) => { if (!r.ok) throw new Error(js + ' ' + r.status); return r.json(); }); return { gltf: await g, json: await j, kind }; }
  ASSET ||= (variant === 'review' ? loadSet('review').catch((e) => { console.info('arms: the review model is not here; using the shippable one', String(e.message || e)); return loadSet('cc0'); }) : loadSet('cc0'));
  let SET; try { SET = await ASSET; } catch (e) { ASSET = null; console.warn('hands: the model could not be loaded', e); return null; }
  const { gltf, json } = SET;
  const root = new THREE.Group(); root.name = 'own_arms'; const rig = new THREE.Group(); rig.name = 'own_arms_rig'; rig.visible = false; root.add(rig);
  let tris = 0, calls = 0, placed = false, restMaxErr = 0;

  // ------------------------------------------------------------------ one arm
  function makeArm(side) {
    const node = gltf.scene.getObjectByName('arm_' + side); if (!node) throw new Error('hands: no arm_' + side);
    node.position.set(0, 0, 0); node.quaternion.identity(); node.scale.set(1, 1, 1); node.updateMatrix(); node.visible = false; rig.add(node);
    const meshes = [], by = {}; node.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); if (o.isBone) by[o.name.replace(/\.?[LR]$/, '')] = o; });
    for (const m of meshes) { m.frustumCulled = false; m.castShadow = false; tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; calls++; }
    const need = ['upperarm01', 'upperarm02', 'lowerarm01', 'lowerarm02', 'wrist', ...HAND_BONES]; for (const n of need) if (!by[n]) throw new Error('hands: no bone ' + n);
    // the file's rest pose must be the one the poses were solved on
    const rq = (json.rest_local_quat || {})[side] || {}; for (const n of need) { const r = rq[n]; if (!r) continue; const d = Math.abs(by[n].quaternion.dot(qa.set(r[0], r[1], r[2], r[3]))); restMaxErr = Math.max(restMaxErr, 1 - d); }
    node.updateMatrixWorld(true);
    const wq = (b) => b.getWorldQuaternion(new THREE.Quaternion()), wp = (b) => b.getWorldPosition(new THREE.Vector3());
    const U1 = by.upperarm01, U2 = by.upperarm02, F1 = by.lowerarm01, F2 = by.lowerarm02, Wr = by.wrist, S0 = wp(U1), E0 = wp(F1), W0 = wp(Wr), u0 = E0.clone().sub(S0), f0 = W0.clone().sub(E0), L1 = u0.length(), L2 = f0.length(); u0.normalize(); f0.normalize();
    const n0 = new THREE.Vector3().crossVectors(u0, f0).normalize(), A = { side, sigma: side === 'R' ? 1 : -1, node, meshes, by, U1, U2, F1, F2, Wr, S0, E0, W0, u0, f0, n0, L1, L2,
      Q0: { U1: wq(U1), U2: wq(U2), F1: wq(F1), F2: wq(F2), Wr: wq(Wr) }, relU2: U2.quaternion.clone(), handBones: HAND_BONES.map((n) => by[n]), restHand: HAND_BONES.map((n) => by[n].quaternion.clone()),
      cur: HAND_BONES.map((n) => by[n].quaternion.clone()), from: HAND_BONES.map((n) => by[n].quaternion.clone()), poseK: 1, poseKey: '', has: false, sol: null, phi: 25 * D2R, tgtPos: V(), tgtQuat: Q(), k: 1, fromPos: V(), fromQuat: Q(), key: null };
    A.QuInv = basisQ(u0, n0, new THREE.Quaternion()).invert(); A.QfInv = basisQ(f0, n0, new THREE.Quaternion()).invert(); A.Q0WrInv = A.Q0.Wr.clone().invert();
    A.ang0 = rawAngles(A, f0, n0, qa.identity()).ang;      // the forearm's own turn in the rest pose
    // which vertices belong to which bone, for measuring (the bone with the most weight); built once
    const groups = {}; for (const m of meshes) { const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight, bones = m.skeleton.bones; for (let i = 0; i < si.count; i++) { let b = 0, w = -1; for (let k = 0; k < 4; k++) { const x = sw.getComponent(i, k); if (x > w) { w = x; b = si.getComponent(i, k); } } (groups[bones[b].name.replace(/\.?[LR]$/, '')] ||= []).push(m, i); } }
    A.groups = groups; return A;
  }
  /** The wrist's and forearm's angles for a forearm direction f, elbow axis n and hand frame Dh (world quaternion of the hand frame). Radians. */
  function rawAngles(A, f, n, Dh, out = {}) {
    const dh = t1.set(0, 0, -1).applyQuaternion(Dh), yh = t2.set(0, 1, 0).applyQuaternion(Dh), yn = t3.copy(n).multiplyScalar(A.sigma);
    qd.setFromUnitVectors(f, dh); const y1 = t4.copy(yn).applyQuaternion(qd), ang = signedAngle(y1, yh, dh);      // swing the forearm's line onto the hand's, then what is left is the turn about it
    const yt = t4.copy(yn).applyAxisAngle(f, ang), rt = t5.crossVectors(yt, f).multiplyScalar(A.sigma);            // the turned forearm's back-of-hand and thumb-side directions
    out.ang = ang; out.pron = -A.sigma * ang; out.ext = Math.atan2(dh.dot(yt), dh.dot(f)); out.dev = Math.asin(clamp(dh.dot(rt), -1, 1)); return out;
  }
  let ARM; try { ARM = { L: makeArm('L'), R: makeArm('R') }; } catch (e) { console.warn(String(e.message || e)); return null; }

  // ------------------------------------------------------------------ poses from arms.json
  const POSE = {};
  for (const [name, P] of Object.entries(json.poses || {})) { const keys = P.keys.map((k) => { const G = k.grip ? new THREE.Matrix4().set(...k.grip) : new THREE.Matrix4(), gp = V(), gq = Q(); G.decompose(gp, gq, t1);
    return { param: k.param ?? 0, q: HAND_BONES.map((n) => new THREE.Quaternion(...k.q[n])), gp, gq, gaps: k.gaps }; }).sort((a, b) => a.param - b.param); POSE[name] = { side: P.side, thing: P.thing, keys, G: new THREE.Matrix4(), Ginv: new THREE.Matrix4(), q: HAND_BONES.map(() => new THREE.Quaternion()) }; }
  /** A pose at a parameter (the plunger's place): finger rotations into P.q and the thing's frame in the wrist bone's frame into P.G / P.Ginv. */
  function poseAt(name, param = 0) { const P = POSE[name]; if (!P) return null; const ks = P.keys; let i = 0; while (i < ks.length - 2 && ks[i + 1].param < param) i++; const a = ks[i], b = ks[Math.min(ks.length - 1, i + 1)], f = b === a ? 0 : clamp((param - a.param) / (b.param - a.param), 0, 1);
    for (let k = 0; k < P.q.length; k++) P.q[k].copy(a.q[k]).slerp(b.q[k], f); P.G.compose(t1.lerpVectors(a.gp, b.gp, f), qa.copy(a.gq).slerp(b.gq, f), ONE); P.Ginv.copy(P.G).invert(); return P; }
  const sizeKey = (row) => { const ml = row.v.capacity || row.s.syringeMl || 10; return POSE['push_' + ml + 'ml'] && !row.v.standIn ? ml + 'ml' : null; };

  // ------------------------------------------------------------------ the body and the arm solve
  const bodyQ = Q(), bodyRight = V(), bodyFwd = V(), eye = V(), shoulder = { L: V(), R: V() };
  function readBody() { camera.updateMatrixWorld(); camera.getWorldPosition(eye); const f = t1.set(0, 0, -1).transformDirection(camera.matrixWorld); if (Math.hypot(f.x, f.z) < 0.15) f.set(0, 1, 0).transformDirection(camera.matrixWorld).multiplyScalar(f.y < 0 ? 1 : -1); f.y = 0; f.normalize();
    bodyFwd.copy(f); bodyRight.crossVectors(f, YUP).normalize(); bodyQ.setFromRotationMatrix(ma.makeBasis(bodyRight, YUP, t2.copy(f).negate()));
    for (const s of ['L', 'R']) shoulder[s].copy(eye).addScaledVector(bodyRight, (s === 'R' ? 1 : -1) * BODY.side).addScaledVector(YUP, -BODY.down).addScaledVector(bodyFwd, -BODY.back); }
  const sv = V(), sE = V(), sC = V(), e0 = V(), e1 = V(), su = V(), sf = V(), sn = V(), sS = V(), sDh = Q(), ang = {};
  /** Solve one arm for a wrist-bone target (world position and quaternion). Returns a fresh solution object, or fills `out`. */
  function solveArm(A, S, pos, quat, out = {}) {
    sS.copy(S); sv.subVectors(pos, sS); let dist = sv.length(); const reach = A.L1 + A.L2; out.lean = 0;
    if (dist > reach * 0.985) { const lean = Math.min(BODY.lean, dist - reach * 0.985); sS.addScaledVector(sv, lean / dist); sv.subVectors(pos, sS); dist = sv.length(); out.lean = lean; }
    out.reach = dist <= reach * 0.9995; out.reachM = dist; if (!out.reach) dist = reach * 0.9995; const lo = Math.abs(A.L1 - A.L2) + 0.02; if (dist < lo) dist = lo;
    sv.normalize(); const cosA = (A.L1 * A.L1 + dist * dist - A.L2 * A.L2) / (2 * A.L1 * dist), r = A.L1 * Math.sqrt(Math.max(0, 1 - cosA * cosA)); sC.copy(sS).addScaledVector(sv, A.L1 * cosA);
    const wEnd = t8.copy(sS).addScaledVector(sv, dist);      // where the wrist is when the target is out of reach: on the line to it
    e0.set(0, -1, 0).addScaledVector(sv, sv.y); if (e0.lengthSq() < 1e-6) e0.copy(bodyFwd).negate().addScaledVector(sv, bodyFwd.dot(sv)); e0.normalize(); e1.crossVectors(sv, e0).normalize(); if (e1.dot(bodyRight) * A.sigma < 0) e1.negate();
    sDh.copy(quat).multiply(A.Q0WrInv); let best = 1e18; const wx = wEnd.x, wy = wEnd.y, wz = wEnd.z;
    const tryPhi = (phi) => { sE.copy(sC).addScaledVector(e0, r * Math.cos(phi)).addScaledVector(e1, r * Math.sin(phi)); su.subVectors(sE, sS).normalize(); sf.set(wx - sE.x, wy - sE.y, wz - sE.z).normalize(); sn.crossVectors(su, sf); if (sn.lengthSq() < 1e-8) return; sn.normalize();
      rawAngles(A, sf, sn, sDh, ang); const ext = ang.ext * R2D, dev = ang.dev * R2D, pron = ang.pron * R2D, elbow = Math.acos(clamp(su.dot(sf), -1, 1)) * R2D;
      let c = (ext > 0 ? ext / COMFORT.ext : ext / COMFORT.flex) ** 2 + 1.2 * (dev / COMFORT.dev) ** 2 + (Math.max(0, Math.abs(pron) - COMFORT.twist) / 15) ** 2 + 0.25 * ((phi - 25 * D2R) / (60 * D2R)) ** 2 + 0.02 * ((phi - A.phi) / (20 * D2R)) ** 2;
      const over = Math.max(0, ext - LIMIT.ext, -ext - LIMIT.flex, dev - LIMIT.radial, -dev - LIMIT.ulnar, pron - LIMIT.pron, -pron - LIMIT.sup, elbow - LIMIT.elbow); c += over > 0 ? 40 + over * over : 0;
      c += 30 * Math.max(0, sE.y - sS.y + 0.02) ** 2 * 100 + (Math.max(0, 45 - elbow) / 25) ** 2 + (out.lean / 0.04) ** 2;      // the elbow is not carried above the shoulder; an arm held out nearly straight, or a shoulder brought forward, is effort
      if (c < best) { best = c; out.phi = phi; out.ext = ext; out.dev = dev; out.pron = pron; out.elbow = elbow; out.over = over; out.ang = ang.ang; (out.E ||= V()).copy(sE); (out.u ||= V()).copy(su); (out.f ||= V()).copy(sf); (out.n ||= V()).copy(sn); } };
    for (let i = 0; i <= 9; i++) tryPhi((-20 + i * 11) * D2R); const p0 = out.phi; for (const d of [-5, -2.5, 2.5, 5]) tryPhi(p0 + d * D2R);
    (out.S ||= V()).copy(sS); out.cost = best + (out.reach ? 0 : 200); out.ok = out.reach && out.over <= 0.5; return out;
  }
  /** Put an arm's bones where a solution says, with the wrist bone exactly at (pos, quat). */
  function applyArm(A, sol, pos, quat) {
    const Du = basisQ(sol.u, sol.n, qa).multiply(A.QuInv), Df = basisQ(sol.f, sol.n, qb).multiply(A.QfInv); let tau = sol.ang - A.ang0; tau = Math.atan2(Math.sin(tau), Math.cos(tau));
    const wU1 = qc.copy(Du).multiply(A.Q0.U1); A.U1.quaternion.copy(wU1); A.U1.position.copy(sol.S); A.U2.quaternion.copy(A.relU2);
    const wU2 = Du.multiply(A.Q0.U2);                                                    // (Du is spent)
    const wF1 = qc.setFromAxisAngle(sol.f, tau * 0.25).multiply(Df).multiply(A.Q0.F1); A.F1.quaternion.copy(wU2.invert()).multiply(wF1);
    const wF2 = qd.setFromAxisAngle(sol.f, tau).multiply(Df).multiply(A.Q0.F2); A.F2.quaternion.copy(wF1.invert()).multiply(wF2);
    A.Wr.quaternion.copy(wF2.invert()).multiply(quat);
    A.node.updateMatrixWorld(true); A.Wr.getWorldPosition(t1); A.U1.position.add(t1.subVectors(pos, t1)); A.node.updateMatrixWorld(true);      // the forearm's two bones are not quite in one line: put the wrist exactly on its target
  }

  // ------------------------------------------------------------------ the things: syringe, vial, label, valve
  /** What this file needs to know about a syringe row, measured from its model once. */
  function geo(row) { if (row._hs) return row._hs; const g = row.g, fl = g.getObjectByName('flange'), tip = g.getObjectByName('tip'), lab = g.getObjectByName('label'), info = row.v.info || {};
    const flangeZ = fl ? fl.position.z : 0, tipZ = tip ? tip.position.z : 0.012, r = (info.outside_diameter_m || 0.0166) / 2, lc = info.label_center_m || [0, -r - 0.0001, flangeZ + 0.04], ls = info.label_size_m || [0.038, 0.013];
    return (row._hs = { flangeZ, tipZ, r, lab, labelZ: lc[2], labelR: -lc[1], labelL: ls[0], labelH: ls[1], flange: new THREE.Matrix4().makeTranslation(0, 0, flangeZ), flangeInv: new THREE.Matrix4().makeTranslation(0, 0, -flangeZ),
      barrelLabel: new THREE.Matrix4().makeTranslation(0, 0, lc[2]) }); }
  /** Distance from the flange's middle back to the rear face of the thumb press, now (m): the parameter the syringe poses are keyed on. */
  const pressBack = (row) => geo(row).flangeZ - (row.rear0 + row.v.plunger.position.z - row.p0);
  const pressBackAt = (row, ml) => geo(row).flangeZ - (row.rear0 + (row.v.z0 - row.v.travel(ml)) - row.p0);
  function setWorld(obj, m) { if (obj.parent) { obj.parent.updateWorldMatrix(true, false); mb.copy(obj.parent.matrixWorld).invert().multiply(m); } else mb.copy(m); mb.decompose(obj.position, obj.quaternion, t1); obj.updateMatrixWorld(true); }
  // the label while it is being put on: a strip that goes from flat to the barrel's curve (the model's own label is shown once it is on)
  const strip = (() => { const nu = 2, nv = 13, g = new THREE.BufferGeometry(), pos = new Float32Array(nu * nv * 3), uv = new Float32Array(nu * nv * 2), idx = []; for (let j = 0; j < nv - 1; j++) idx.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 1, j * 2 + 3, j * 2 + 2);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { uv[(j * 2 + i) * 2] = i; uv[(j * 2 + i) * 2 + 1] = 1 - j / (nv - 1); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ roughness: 0.75, side: THREE.DoubleSide })); mesh.name = 'label_strip'; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.frustumCulled = false; rig.add(mesh);
    /** Shape it: length L (its X), height H (its Y, the way it wraps), curve k (0 flat .. 1 on a barrel of radius R); its origin is the middle of its outer face. */
    mesh.userData.shape = (L, H, R, k) => { for (let j = 0; j < nv; j++) { const s = (j / (nv - 1) - 0.5) * H; let y = s, z = 0; if (k > 1e-3) { const rr = R / k, th = s / rr; y = rr * Math.sin(th); z = -rr * (1 - Math.cos(th)); } for (let i = 0; i < nu; i++) { const o = (j * 2 + i) * 3; pos[o] = (i - 0.5) * L; pos[o + 1] = y; pos[o + 2] = z; } } g.attributes.position.needsUpdate = true; g.computeVertexNormals(); };
    return mesh; })();

  // ------------------------------------------------------------------ the window the hands must fit in
  const win = { rect: [0, 0, 1, 1], open: [0, 0, 1, 1], view: [1, 1], x0: 0, x1: 0, y0: 0, y1: 0, obstacles: [], safe: [0, 0, 0, 0], fovBias: 0 };
  const probe = (() => { if (typeof document === 'undefined') return null; const e = document.createElement('div'); e.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; document.body.append(e); return e; })();
  /** Measure the open picture: what the case panel leaves, less the safe-area insets, less the controls that lie on it. CSS pixels. */
  function readWindow() { const w = innerWidth, h = innerHeight, ins = world.insets || { l: 0, t: 0, r: 0, b: 0 }; let sa = [0, 0, 0, 0]; if (probe) { const cs = getComputedStyle(probe); sa = [parseFloat(cs.paddingLeft) || 0, parseFloat(cs.paddingTop) || 0, parseFloat(cs.paddingRight) || 0, parseFloat(cs.paddingBottom) || 0]; }
    const open = [ins.l, ins.t, w - ins.r, h - ins.b], r = [Math.max(open[0], sa[0]) + 8, Math.max(open[1], sa[1]) + 8, Math.min(open[2], w - sa[2]) - 8, Math.min(open[3], h - sa[3]) - 8]; win.obstacles = [];
    for (const sel of ['.mark', '#stick', '#lookstick', '#padAct', '#wGoal', '.hheld', '#orKitBar', '#vitalsStrip']) for (const e of document.querySelectorAll(sel)) { if (e.hidden || e.closest('[hidden]')) continue; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue; const b = e.getBoundingClientRect(); if (b.width <= 0 || b.height <= 0) continue;
      const o = [b.left - 6, b.top - 6, b.right + 6, b.bottom + 6]; if (o[2] <= r[0] || o[0] >= r[2] || o[3] <= r[1] || o[1] >= r[3]) continue; win.obstacles.push({ sel, rect: o.map(Math.round) });
      // give up the strip of the window that costs least to clear this control
      const cuts = [[(o[2] - r[0]) * (r[3] - r[1]), 0, o[2]], [(o[3] - r[1]) * (r[2] - r[0]), 1, o[3]], [(r[2] - o[0]) * (r[3] - r[1]), 2, o[0]], [(r[3] - o[1]) * (r[2] - r[0]), 3, o[1]]].sort((a, b2) => a[0] - b2[0]); r[cuts[0][1]] = cuts[0][2]; }
    win.rect = r; win.open = open; win.view = [w, h]; win.safe = sa; return win; }
  /** A point of the picture (CSS px) at a depth in front of the eyes, in the camera's own frame. */
  function viewPoint(px, py, depth, out) { out.set(px / innerWidth * 2 - 1, -(py / innerHeight) * 2 + 1, 0.5).applyMatrix4(camera.projectionMatrixInverse); return out.multiplyScalar(-depth / out.z); }
  function toScreen(p, out) { t8.copy(p).project(camera); out.x = (t8.x + 1) / 2 * innerWidth; out.y = (1 - t8.y) / 2 * innerHeight; out.z = t8.z; return out; }
  const bb = { x0: 0, y0: 0, x1: 0, y1: 0 }, sp = { x: 0, y: 0, z: 0 };
  const growBox = (p, padM) => { toScreen(p, sp); if (sp.z > 1 || sp.z < -1) return; const d = Math.max(0.05, t7.copy(p).applyMatrix4(camera.matrixWorldInverse).z * -1), pad = padM / d * (innerHeight / 2) / Math.tan(camera.fov * D2R / 2); bb.x0 = Math.min(bb.x0, sp.x - pad); bb.x1 = Math.max(bb.x1, sp.x + pad); bb.y0 = Math.min(bb.y0, sp.y - pad); bb.y1 = Math.max(bb.y1, sp.y + pad); };

  // ------------------------------------------------------------------ planning: where the things go so both arms are comfortable
  const DIRS = { draw: [], label: [], hold: [], port: [] };
  { const add = (list, az0, az1, da, el0, el1, de) => { for (let az = az0; az <= az1 + 1e-6; az += da) for (let el = el0; el <= el1 + 1e-6; el += de) list.push([az, el]); };      // degrees in the body's frame: azimuth from straight ahead (+ to the right), elevation above level
    add(DIRS.draw, -75, 45, 15, 10, 85, 15); add(DIRS.label, -90, 20, 16, -25, 50, 15); add(DIRS.hold, -60, 20, 16, -10, 50, 15); add(DIRS.port, -80, 60, 20, -70, 20, 15); }
  const dirWorld = (az, el, out) => out.set(Math.sin(az * D2R) * Math.cos(el * D2R), Math.sin(el * D2R), -Math.cos(az * D2R) * Math.cos(el * D2R)).applyQuaternion(bodyQ);
  const mFar = M(), pFar = V(), qFar = Q();
  const pm = M(), pm2 = M(), pq = Q(), pp = V(), solTmp = { L: {}, R: {} }, mA = M(), mB = M(), HANDS_APART = 0.012;      // m: the least distance between the glove of one hand and the glove of the other (sampled points)
  /** The best turn of a hand about the thing's own Z (n steps) for one arm: fills `keep` with the wrist-bone target and returns the cost. `base`: the thing's frame; `Ginv`: the hand's grip. */
  function bestTurn(A, base, Ginv, n, keep, flipY = false, extra = null) { let best = 1e18; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pm.copy(base).multiply(mb.makeRotationZ(a)); if (flipY) pm.multiply(mb.makeRotationY(Math.PI)); pm2.copy(pm).multiply(Ginv).decompose(pp, pq, t1); const add = extra ? extra(pm, pq) : 0; const s = solveArm(A, shoulder[A.side], pp, pq, solTmp[A.side]); const c = s.cost + add;
      if (c < best) { best = c; keep.turn = a; keep.cost = c; keep.ok = s.ok; keep.thing.copy(pm); } } return best; }
  /** Choose the syringe's line and roll (and the partner's turn) for a stage. anchorZ: the point of the syringe's axis (in its flange frame) that sits at `at`. Returns a plan. */
  function plan(stage, row, at, opt = {}) {
    const G = geo(row), key = sizeKey(row), pR = poseAt((opt.pose || 'push') + '_' + key, opt.param ?? pressBack(row)), GinvR = opt.turned ? new THREE.Matrix4().makeRotationZ(Math.PI).multiply(pR.Ginv) : pR.Ginv.clone(), GinvFar = opt.paramMax != null ? poseAt((opt.pose || 'push') + '_' + key, opt.paramMax).Ginv.clone() : null, farSol = {}, R = ARM.R, L = ARM.L, out = { stage, cost: 1e18, ok: false, syr: M(), partner: M(), R: { thing: M() }, L: { thing: M() }, dir: V(), at: at.clone() };
    const keepR = { thing: M() }, keepL = { thing: M() }, a = V(), base = M(), o = V(), toCam = V();
    for (const [az, el] of (opt.only ? [opt.only] : DIRS[stage])) { dirWorld(az, el, a); const anchorZ = opt.anchorZ ?? 0; o.copy(at).addScaledVector(a, -anchorZ); frameOf(o, a, YUP, base);      // the flange frame with the axis along a
      toCam.subVectors(eye, at).normalize();
      const see = opt.see || {}, axisCost = (see.sideOn || 0) * a.dot(toCam) ** 2 + (see.up || 0) * (1 - a.y);      // seen from the side rather than end-on; tip up for drawing from a vial held stopper-down
      const cR = axisCost + bestTurn(R, base, GinvR, 12, keepR, false, (m, q) => { let c = 0; if (see.face) c += (see.faceW || 0.5) * (1 - t5.set(0, see.face, 0).transformDirection(m).dot(toCam));      // which side of the syringe (+1 its scale, -1 its label) is toward the eyes
        if (see.thumb) c += see.thumb * (1 - t5.set(-1, 0, 0).applyQuaternion(qd.copy(q).multiply(R.Q0WrInv)).dot(toCam));
        if (GinvFar) { mFar.copy(m).multiply(GinvFar).decompose(pFar, qFar, t1); const f = solveArm(R, shoulder.R, pFar, qFar, farSol); c += f.cost + (f.ok ? 0 : 40); }      // the arm must also be in range when the plunger is all the way back: the hand's place on the syringe changes over the stroke
        return c; }); if (cR >= out.cost) continue;      // and the thumb's side of the hand, so the thumb on the plunger is in the picture
      let cL = 0, okL = true;
      if (opt.partner) { const tipAt = t5.set(0, 0, G.tipZ - G.flangeZ).applyMatrix4(keepR.thing); mc.copy(keepR.thing).setPosition(tipAt.addScaledVector(a, -opt.partner.seat)); mc.multiply(opt.partner.local);      // the partner's own frame, on the same line
        cL = bestTurn(L, mc, opt.partner.Ginv, 12, keepL); okL = keepL.ok; }
      else if (opt.labelHand) { mc.copy(keepR.thing).multiply(ma.makeTranslation(0, 0, G.labelZ - G.flangeZ + G.labelL * 0.3)); /* the thumb presses the half of the label nearer the tip, clear of the hand that holds the flange */ const c0 = bestTurn(L, mc, opt.labelHand, 1, keepL), k0 = { thing: keepL.thing.clone(), ok: keepL.ok, cost: keepL.cost, turn: 0 }, c1 = bestTurn(L, mc, opt.labelHand, 1, keepL, true); if (c0 <= c1) { keepL.thing.copy(k0.thing); keepL.ok = k0.ok; keepL.flip = false; cL = c0; } else { keepL.flip = true; cL = c1; } okL = keepL.ok; }
      let c = cR + cL; if (c >= out.cost) continue;
      if (opt.partner || opt.labelHand) { const PL = opt.partner ? opt.partner.pose : opt.labelPose, a1 = handPts(R, pR), b1 = handPts(L, PL); mA.copy(keepR.thing).multiply(GinvR); mB.copy(keepL.thing).multiply(PL.Ginv); let dmin = 1e9; for (let ui = 0; ui < a1.length; ui += 4) { t5.copy(a1[ui]).applyMatrix4(mA); for (let wi = 0; wi < b1.length; wi += 4) { const w = b1[wi]; const dd = t7.copy(w).applyMatrix4(mB).distanceToSquared(t5); if (dd < dmin) dmin = dd; } } const clash = Math.max(0, HANDS_APART - Math.sqrt(dmin)); c += (clash / 0.008) ** 2; out.apartMm = Math.round(Math.sqrt(dmin) * 1000); }      // the two hands keep clear of each other
      out.tried = (out.tried || 0) + 1; if (keepR.ok && okL) out.okDirs = (out.okDirs || 0) + 1;
      if (c < out.cost) { out.cost = c; out.ok = keepR.ok && okL; out.azel = [az, el]; out.costs = { R: +cR.toFixed(2), L: +cL.toFixed(2), axis: +axisCost.toFixed(2), faceDot: +t5.set(0, see.face || 1, 0).transformDirection(keepR.thing).dot(toCam).toFixed(2), axisDot: +a.dot(toCam).toFixed(2) }; out.dir.copy(a); out.R.thing.copy(keepR.thing); out.L.thing.copy(keepL.thing); out.L.flip = !!keepL.flip; } }
    out.syr.copy(out.R.thing).multiply(G.flangeInv); return out;
  }
  /** Fit a camera-relative stage into the window: place the task, measure the box of both hands and the things, move and re-plan. */
  function planInWindow(stage, row, opt) { readWindow(); readBody(); const r = [win.rect[0] + 5, win.rect[1] + 16, win.rect[2] - 5, win.rect[3] - 5]      /* 16 at the top: the planner's box is the sampled glove, and the drawn glove came 8 px above the window under the portrait button row (small_screen_check, staging 1 Dec) */
   , cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, fov0 = camera.fov, base = world.prefs.fov; let p = null; const at = V();
    const setF = (f) => { camera.fov = f; camera.updateProjectionMatrix(); };
    const pass = (far = DEPTH.max, dir = null) => { let depth = Math.min(DEPTH.pref, far), ax = cx, ay = cy, only = dir, fit = null;
      for (let it = 0; it < 6; it++) { viewPoint(ax, ay, depth, at).applyMatrix4(camera.matrixWorld); p = plan(stage, row, at, only ? { ...opt, only } : opt); only = p.azel; fit = boxOfPlan(p, row, opt); const w = fit.x1 - fit.x0, h = fit.y1 - fit.y0, sw = r[2] - r[0], sh = r[3] - r[1], k = Math.max(w / sw, h / sh);
        p.fit = { box: [fit.x0, fit.y0, fit.x1, fit.y1].map(Math.round), window: r.map(Math.round), depth: +depth.toFixed(3), scale: +k.toFixed(3), fovPlanned: +camera.fov.toFixed(2), inside: fit.x0 >= r[0] - 0.5 && fit.x1 <= r[2] + 0.5 && fit.y0 >= r[1] - 0.5 && fit.y1 <= r[3] + 0.5 }; if (p.fit.inside) break;
        const offC = Math.hypot((r[0] + r[2]) / 2 - (fit.x0 + fit.x1) / 2, (r[1] + r[3]) / 2 - (fit.y0 + fit.y1) / 2);
        if (k > 1 && depth < far - 1e-3) depth = Math.min(far, depth * Math.min(k * 1.04, 1.35)); else if (k > 1) { p.fit.needFov = k; if (offC < 3) break; }      // too big at the farthest depth: centre it first, then ask for a wider view
        ax += clamp((r[0] + r[2]) / 2 - (fit.x0 + fit.x1) / 2, -sw, sw); ay += clamp((r[1] + r[3]) / 2 - (fit.y0 + fit.y1) / 2, -sh, sh); }
      for (let it = 0; it < 3 && p.fit.inside && (opt.offX || opt.offY); it++) {      // room to spare: put the task where it is wanted in the window (to one side for a thing that is only carried), still inside it
        const pad = 10, sx = clamp(cx + (opt.offX || 0) * (r[2] - r[0]) - (fit.x0 + fit.x1) / 2, r[0] + pad - fit.x0, r[2] - pad - fit.x1), sy = clamp(cy + (opt.offY || 0) * (r[3] - r[1]) - (fit.y0 + fit.y1) / 2, r[1] + pad - fit.y0, r[3] - pad - fit.y1);
        if (Math.hypot(sx, sy) < 4) break; ax += sx; ay += sy; viewPoint(ax, ay, depth, at).applyMatrix4(camera.matrixWorld); p = plan(stage, row, at, { ...opt, only }); fit = boxOfPlan(p, row, opt);
        p.fit = { box: [fit.x0, fit.y0, fit.x1, fit.y1].map(Math.round), window: r.map(Math.round), depth: +depth.toFixed(3), fovPlanned: +camera.fov.toFixed(2), inside: fit.x0 >= r[0] - 0.5 && fit.x1 <= r[2] + 0.5 && fit.y0 >= r[1] - 0.5 && fit.y1 <= r[3] + 0.5 }; }
      p.depth = depth; };
    const whole = (far) => { setF(base + fovWant); pass(far);      // planned at the field of view the task already has, which the camera may still be gliding to
      if (p.fit.needFov && opt.see && !opt.partner && !opt.labelHand) { const keep = opt.see; opt.see = { ...keep, sideOn: -0.8 }; pass(far); if (p.fit.needFov) { opt.see = keep; pass(far); } }      // a thing only carried may point away from you when the window is too small to show it side-on
      for (let grow = 0; grow < 3 && p.fit.needFov && fovWant < FOV_MAX - 0.05; grow++) { fovWant = clamp(2 * Math.atan(Math.tan(camera.fov * D2R / 2) * p.fit.needFov * 1.04) * R2D - base, 0, FOV_MAX); setF(base + fovWant); pass(far); } };
    const fov1 = fovWant; for (const far of [DEPTH.max, 0.45, DEPTH.pref]) { fovWant = fov1; whole(far); if (p.ok) break; }
    if (p.ok && !p.fit.inside && p.fit.needFov && fovWant >= FOV_MAX - 0.05) {      // still too big at the widest view allowed (an upright phone, a short learner): another line for the task may be narrower on the screen. One plan a line at the same place, then the two best are placed properly
      const far = p.depth, at0 = p.at.clone(), first = p, cands = [];
      for (const d of DIRS[stage]) { if ((first.azel && d[0] === first.azel[0] && d[1] === first.azel[1]) || (stage === 'draw' && d[1] < 40)) continue;      /* drawing up: the syringe stays tipped up under a vial held stopper-down */ const q = plan(stage, row, at0, { ...opt, only: d }); if (!q.ok) continue; const f = boxOfPlan(q, row, opt); cands.push([Math.max((f.x1 - f.x0) / (r[2] - r[0]), (f.y1 - f.y0) / (r[3] - r[1])) + q.cost * 0.002, d]); }
      cands.sort((x, y) => x[0] - y[0]); let best = first;
      for (const [, d] of cands.slice(0, 2)) { pass(far, d); if (p.ok && (p.fit.inside || (p.fit.needFov || p.fit.scale || 9) < (best.fit.needFov || best.fit.scale || 9))) best = p; if (best.fit.inside) break; }
      p = best; }      // moving the task back must not cost the arms their range: if it does, it stays nearer and the view is widened instead
    p.cam = { syr: new THREE.Matrix4().copy(camera.matrixWorldInverse).multiply(p.syr), pitch: camPitch() }; setF(fov0); setFov(); return p; }
  const camPitch = () => Math.asin(clamp(t1.set(0, 0, -1).transformDirection(camera.matrixWorld).y, -1, 1));
  /** The box on the screen of both hands (wrist to fingertips) and the things of a plan, without skinning: joints padded by a finger's half-thickness. */
  function boxOfPlan(p, row, opt) { bb.x0 = bb.y0 = 1e9; bb.x1 = bb.y1 = -1e9; const G = geo(row), key = sizeKey(row);
    const hand = (A, thing, P, turned) => { ma.copy(thing); if (turned) ma.multiply(mb.makeRotationZ(Math.PI)); ma.multiply(P.Ginv); for (const pt of handPts(A, P)) growBox(t5.copy(pt).applyMatrix4(ma), 0.003); };
    hand(ARM.R, p.R.thing, poseAt((opt.pose || 'push') + '_' + key, opt.param ?? pressBack(row)), opt.turned);
    if (opt.paramMax != null) hand(ARM.R, p.R.thing, poseAt((opt.pose || 'push') + '_' + key, opt.paramMax), opt.turned);      // the hand rides back with the plunger: it must stay in the window at the end of the stroke too
    growBox(t5.set(0, 0, G.tipZ).applyMatrix4(p.syr), 0.006); growBox(t5.set(0, 0, G.flangeZ - (opt.paramMax ?? opt.param ?? pressBack(row))).applyMatrix4(p.syr), 0.013); growBox(t5.set(0, 0, G.flangeZ).applyMatrix4(p.syr), 0.02);
    if (opt.partner) { hand(ARM.L, p.L.thing, opt.partner.pose); for (const z of opt.partner.ends) growBox(t5.set(0, 0, z).applyMatrix4(p.L.thing), opt.partner.r); }
    else if (opt.labelHand) hand(ARM.L, p.L.thing, opt.labelPose);
    return { x0: bb.x0, y0: bb.y0, x1: bb.x1, y1: bb.y1 }; }
  /** Points of a posed hand's glove (every 6th skinned vertex from the wrist to the fingertips) in the wrist bone's frame, for the box on the screen and for keeping the two hands apart. Cached per pose and parameter. */
  function handPts(A, P) { const tag = P.keys.length > 1 ? Math.round(P.G.elements[14] * 1e5) : 0; if (P._pts && P._tag === tag && P._side === A.side) return P._pts; const save = A.handBones.map((b) => b.quaternion.clone()); A.handBones.forEach((b, i) => b.quaternion.copy(P.q[i])); A.node.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(A.Wr.matrixWorld).invert(), pts = []; let n = 0; for (const nm of ['wrist', ...HAND_BONES]) { const g = A.groups[nm]; if (!g) continue; for (let j = 0; j < g.length; j += 2) { if (n++ % 6) continue; const m = g[j]; pts.push(m.getVertexPosition(g[j + 1], new THREE.Vector3()).applyMatrix4(m.matrixWorld).applyMatrix4(inv)); } }
    A.handBones.forEach((b, i) => b.quaternion.copy(save[i])); A.node.updateMatrixWorld(true); P._pts = pts; P._tag = tag; P._side = A.side; return pts; }

  // ------------------------------------------------------------------ the case this is shown in
  let idleT = 0, frozen = false; const FOV_HOLD = 4;
  let K = null, prep = null, stage = 'none', portT = 0, cur = null, lastFit = null, engaged = null, fovWant = 0, lastPitch = 0, replanT = 0, calmNow = false;
  const isCalm = () => calmQ.matches || world.prefs.motion === false;
  const thingNow = { syr: M(), has: false, from: M(), k: 1, roll: 0 };      // roll: how far the syringe is turned about its own axis in the right hand's grip (0, or pi while it is labeled: its two wings are alike)      // where the syringe is drawn now (world), travelling between plans
  const vialM = M(), valveM = M(), stripM = M(), fp = V(), fq = Q(), tp = V(), tq = Q();
  function lerpM(out, a, b, k) { a.decompose(fp, fq, t1); b.decompose(tp, tq, t1); return out.compose(fp.lerp(tp, k), fq.slerp(tq, k), ONE); }
  /** Hand the wanted widening to the world (it glides the camera there); with reduced motion the change is one step. `reset`: the task is over. */
  function setFov(reset = false) { if (reset) fovWant = 0; world.fovBias = fovWant; if (isCalm() && Math.abs(camera.fov - (world.prefs.fov + fovWant)) > 0.01 && !(world.cam && world.cam.glide)) { camera.fov = world.prefs.fov + fovWant; camera.updateProjectionMatrix(); } }

  function endPrep(putDown) { if (!prep) return; const row = prep.row, G = geo(row); if (G.lab) G.lab.visible = true; strip.visible = false; if (prep.vial) prep.vial.visible = false; row.v.plunger.position.z = row.v.z0 - row.v.travel(row.left ?? 0) ; if (putDown && prep.home) { row.g.position.copy(prep.home.pos); row.g.quaternion.copy(prep.home.quat); row.g.updateMatrixWorld(true); } prep = null; cur = null; }
  /** The drawing-up and labeling sequence: phases with their own lengths; p.k runs 0..1 inside each. */
  const ORDER = ['reach', 'draw', 'hold', 'undock', 'bring', 'wrap', 'press', 'tray'];
  function phaseLen(p) { return p.phase === 'draw' ? p.drawS : PHASE[p.phase]; }
  function stepPrep(dt, calm) { const p = prep; p.t += dt;
    if (calm) { if (p.phase !== 'calmDraw' && p.phase !== 'calmLabel') { p.phase = 'calmDraw'; p.t = 0; } if (p.phase === 'calmDraw' && p.t >= PHASE.calm) { p.phase = 'calmLabel'; p.t = 0; } else if (p.phase === 'calmLabel' && p.t >= PHASE.calm) { endPrep(true); return; } p.k = 1; return; }
    if (p.phase === 'calmDraw') { p.phase = 'hold'; p.t = 0; } else if (p.phase === 'calmLabel') { p.phase = 'press'; p.t = 0; }
    let len = phaseLen(p); while (p.t >= len) { p.t -= len; const i = ORDER.indexOf(p.phase); if (i === ORDER.length - 1) { endPrep(true); return; } p.phase = ORDER[i + 1]; len = phaseLen(p); if (p.phase === 'tray') { p.from = thingNow.syr.clone(); } }
    p.k = clamp(p.t / len, 0, 1); }
  const drawPhase = (ph) => ph === 'reach' || ph === 'draw' || ph === 'hold' || ph === 'calmDraw';

  // ------------------------------------------------------------------ each frame, after hands.js has moved what is held
  /** Fingers: crossfade to a pose (arrays of quaternions) for an arm. */
  function fingers(A, key, P, calm, dt) { if (key !== A.poseKey) { for (let i = 0; i < A.cur.length; i++) A.from[i].copy(A.cur[i]); A.poseK = calm ? 1 : 0; A.poseKey = key; } A.poseK = Math.min(1, A.poseK + dt / FADE); const e = ease(A.poseK); for (let i = 0; i < A.cur.length; i++) { A.cur[i].copy(A.from[i]).slerp(P.q[i], e); A.handBones[i].quaternion.copy(A.cur[i]); } }
  /** An arm toward a wrist-bone target (world matrix), entering from and leaving to its resting place below the picture. */
  const restM = M();
  function restTarget(A, out) { const s = shoulder[A.side]; t1.copy(s).addScaledVector(YUP, -(A.L1 + A.L2) * 0.82).addScaledVector(bodyFwd, 0.16).addScaledVector(bodyRight, A.sigma * 0.03); qa.setFromRotationMatrix(ma.makeBasis(t2.copy(bodyRight).multiplyScalar(-1), t3.copy(bodyFwd), t4.copy(YUP)));      // hand frame: fingers down (-Z = down), back of the hand forward
    return out.compose(t1, qa.multiply(A.Q0.Wr), ONE); }
  function arm(A, key, target, calm, dt) {
    if (key !== A.key) { if (!key && !A.has) { A.key = null; return; } if (A.has) { A.fromPos.copy(A.tgtPos); A.fromQuat.copy(A.tgtQuat); } else { restTarget(A, restM).decompose(A.fromPos, A.fromQuat, t1); A.tgtPos.copy(A.fromPos); A.tgtQuat.copy(A.fromQuat); for (let i = 0; i < A.cur.length; i++) A.cur[i].copy(POSE['rest_' + A.side] ? POSE['rest_' + A.side].keys[0].q[i] : A.restHand[i]); A.poseKey = ''; }
      A.k = calm ? 1 : 0; A.key = key; if (key) { A.has = true; A.node.visible = true; } }
    if (!A.has) return;
    if (A.key) target.decompose(tp, tq, t1); else restTarget(A, restM).decompose(tp, tq, t1);
    A.k = Math.min(1, A.k + dt / (A.key ? FADE : FADE * 0.9)); const e = ease(A.k);
    if (A.k >= 1) { A.tgtPos.copy(tp); A.tgtQuat.copy(tq); } else { A.tgtPos.lerpVectors(A.fromPos, tp, e); A.tgtQuat.copy(A.fromQuat).slerp(tq, e); }
    if (!A.key && A.k >= 1) { A.has = false; A.node.visible = false; A.sol = null; return; }
    A.sol = solveArm(A, shoulder[A.side], A.tgtPos, A.tgtQuat, A.sol || {}); A.phi = A.sol.phi; if (!A.sol.reach) { t1.copy(A.sol.S).addScaledVector(t2.subVectors(A.tgtPos, A.sol.S).normalize(), (A.L1 + A.L2) * 0.9995); applyArm(A, A.sol, t1, A.tgtQuat); } else applyArm(A, A.sol, A.tgtPos, A.tgtQuat);
  }
  const partnerOf = { vial: null, valve: null };
  function partner(kind) { if (partnerOf[kind]) return partnerOf[kind]; const P = poseAt(kind), o = { pose: P, Ginv: P.Ginv.clone() };
    if (kind === 'vial') { const info = K.vialInfo || {}, dz = (info.dock_m || [0, 0, 0.0438])[2]; o.seat = 0.006; o.local = new THREE.Matrix4().makeRotationX(Math.PI).multiply(new THREE.Matrix4().makeTranslation(0, 0, -dz)); o.ends = [-0.0275, dz]; o.r = 0.016; }      // the vial's own frame from the dock frame: its +Z points back down the syringe
    else { o.seat = 0; o.local = new THREE.Matrix4(); o.ends = [0, K.valveLen || 0.047]; o.r = 0.006; }
    return (partnerOf[kind] = o); }

  // ------------------------------------------------------------------ a thing held for another kit (holdThing): one arm on an instrument, in a pose solved in arms.json
  const HOLD = { L: null, R: null }, HOLD_BAD_S = 0.3, HOLD_RETRY_S = 0.5, hP = V(), hQ = Q(), hM = M();
  /** Draw arm A on its requested thing if the syringe task leaves that arm free and the arm can really reach it. Returns true when it has placed the arm this frame (otherwise the caller eases the arm away). */
  function holdArm(A, free, calm, dt) { const h = HOLD[A.side]; if (!h) return false; const key = 'hold:' + h.spec.pose, no = (reason) => { h.reason = reason; h.fallback = false; h.ok = false; h.angles = null; h.badT = h.okT = 0; return false; };
    if (world.prefs.hands === false) return no('hands are switched off'); if (!world.firstPerson) return no('not first person'); if (!free) return no('the syringe task has this hand');
    if (world.xrTrackedHands) return no('tracked hands are drawn (js/xr_hands.js)');      // XR with tracked hands: the person's own glove is the hand, not this stand-in arm (9 Dec 2026: it was drawn beside the glove while the tube was held in the mouth); the flat page and the controller-ray mode are unchanged
    const P = POSE[h.spec.pose] && POSE[h.spec.pose].side === A.side ? poseAt(h.spec.pose) : null; let tm = null; try { tm = h.spec.matrixWorld(); } catch { tm = null; }
    if (!P || !tm) { h.reason = 'no pose'; h.fallback = true; h.ok = false; h.angles = null; return false; }
    tm.decompose(hP, hQ, t1); hM.compose(hP, hQ, ONE).multiply(P.Ginv).decompose(hP, hQ, t1);      // the wrist bone's target: the thing's frame (its scale left out) times the inverse of the grip
    const s = solveArm(A, shoulder[A.side], hP, hQ, h.sol); h.ok = s.ok; h.angles = { ext: +s.ext.toFixed(1), dev: +s.dev.toFixed(1), pron: +s.pron.toFixed(1), elbow: +s.elbow.toFixed(1) }; h.reachMm = Math.round(s.reachM * 1000); h.overDeg = +s.over.toFixed(1);
    h.badT = s.ok ? 0 : h.badT + dt; h.okT = s.ok ? h.okT + dt : 0;
    if (h.fallback) { if (h.okT >= HOLD_RETRY_S) h.fallback = false; }      // tried again every frame; the arm comes back once the posture has been possible for this long, so it does not flicker at the edge of its range
    else if (!s.ok && (A.key !== key || h.badT > HOLD_BAD_S)) h.fallback = true;      // never begun in an impossible posture; one already drawn is taken away when it has been impossible this long
    if (h.fallback) { if (!s.ok || !h.reason) h.reason = s.reach ? 'joint limit' : 'out of reach'; return false; }      // (while a possible posture is being waited on, the reason stays the one it was taken away for)
    h.reason = ''; hM.compose(hP, hQ, ONE); arm(A, key, hM, calm, dt); fingers(A, key, P, calm, dt); A.poseName = h.spec.pose; return true; }

  function late(dt) {
    if (!K) { if (rig.visible) rig.visible = false; return; }
    if (frozen) dt = 0;
    const calm = isCalm(), on = world.prefs.hands !== false && world.firstPerson && !world.xrTrackedHands,      // XR with tracked hands: the person's own glove (js/xr_hands.js) is the hand; the stand-in arm is not drawn as well (controller-ray mode and the flat page are unchanged)
       R = ARM.R, L = ARM.L, held = hands.held, hr = held && held.sid ? K.rows.get(held.sid) : null; calmNow = calm;
    readBody();
    if (prep && (hr === prep.row || !on || !K.rows.has(prep.row.s.id) || prep.row.connected)) endPrep(hr !== prep.row && !prep.row.connected);
    if (prep) stepPrep(dt, calm);
    let row = null, pushing = false, left = null, rightPose = 'push', want = 'none';
    if (!on) want = 'none';
    else if (prep) { row = prep.row; want = drawPhase(prep.phase) ? 'draw' : prep.phase === 'tray' ? 'tray' : 'label'; }
    else if (hr && sizeKey(hr)) { row = hr; want = 'hold'; }
    else if (K.onPort && sizeKey(K.onPort) && K.hasLine && !world.xrOn) {      /* not in a headset (11 Dec 2026): there the syringe sits on the port at the head of the bed (js/kit_drugs.js buildHead), and these stand-in arms lifted it off toward the valve on the arm */ const o = K.onPort; pushing = !!K.pushing && K.pushing.row === o; const inView = portInView(o); if (pushing || inView) portT = LINGER; else portT -= dt; if (portT > 0) { row = o; want = pushing ? 'push' : 'port'; } }
    if (want !== 'port' && want !== 'push' && engaged) release(calm);
    // ---- plans (made when a stage begins, when the window or the head's pitch changes, or when an arm runs out of range)
    replanT -= dt; const pitch = camPitch(), moved = Math.abs(pitch - lastPitch) > 8 * D2R;
    if (row) { const G = geo(row), key = sizeKey(row);
      if (want === 'draw' || want === 'label' || want === 'hold') { const sig = want + ':' + row.s.id + ':' + innerWidth + 'x' + innerHeight + ':' + JSON.stringify(world.insets || 0);
        const bad = cur && cur.sig === sig && replanT <= 0 && ((R.sol && R.has && R.k >= 1 && !R.sol.ok) || (L.sol && L.has && L.k >= 1 && !L.sol.ok));
        if (!cur || cur.sig !== sig || (moved && replanT <= 0) || bad) { const opt = want === 'draw' ? { pose: 'draw', param: pressBackAt(row, 0), paramMax: pressBackAt(row, prep.vol), partner: partner('vial'), anchorZ: 0.085, see: { face: 1, sideOn: 0.6, up: 1.2, thumb: 0.4 } }
            : want === 'label' ? { pose: 'push', param: pressBackAt(row, prep.vol), labelHand: poseAt('label_press_' + key).Ginv.clone(), labelPose: poseAt('label_press_' + key), anchorZ: 0.03, turned: true, see: { face: -1, faceW: 2, sideOn: 1.5 } }
            : { pose: 'push', anchorZ: 0.02, see: { face: 1, sideOn: 0.3, thumb: 0.3 }, offX: 0.24, offY: 0.3 };
          const p = planInWindow(want, row, opt); p.sig = sig; p.opt = opt; if (!cur || cur.stage !== want || cur.sig.split(':')[1] !== row.s.id) { thingNow.from.copy(thingNow.has ? thingNow.syr : row.g.matrixWorld); thingNow.k = calm ? 1 : 0; }
          else { thingNow.from.copy(thingNow.syr); thingNow.k = calm ? 1 : 0; } cur = p; lastPitch = pitch; replanT = 0.6; lastFit = p.fit; } }
      else if (want === 'port' || want === 'push') { if (!engaged || engaged.row !== row) engage(row, calm); }
    } else if (stage !== 'none' && want === 'none') { idleT = 0; cur = null; }
    if (want === 'none' && fovWant) { idleT += dt; if (idleT > FOV_HOLD) setFov(true); }      // the wider view is kept a moment after the hands leave, so the picture does not zoom in and out between drawing up, picking up and connecting
    stage = want === 'tray' ? 'label' : want;
    // ---- the syringe's place this frame
    if (row && cur && (want === 'draw' || want === 'label' || want === 'hold')) { mc.copy(camera.matrixWorld).multiply(cur.cam.syr);      // the plan rides with the eyes; the arms are solved against the body each frame
      thingNow.k = Math.min(1, thingNow.k + dt / (PHASE.reach)); if (thingNow.k >= 1) thingNow.syr.copy(mc); else lerpM(thingNow.syr, thingNow.from, mc, ease(thingNow.k)); thingNow.has = true; setWorld(row.g, thingNow.syr); }
    else if (want === 'tray' && prep) { ma.compose(prep.home.pos, prep.home.quat, ONE); if (row.g.parent) { row.g.parent.updateWorldMatrix(true, false); ma.premultiply(row.g.parent.matrixWorld); } lerpM(thingNow.syr, prep.from, ma, ease(prep.k)); setWorld(row.g, thingNow.syr); }
    else if (engaged && row === engaged.row) { engaged.k = Math.min(1, engaged.k + dt / FADE); const e = calm ? 1 : ease(engaged.k); lerpM(thingNow.syr, engaged.syrFrom, engaged.plan.syr, e); setWorld(row.g, thingNow.syr); lerpM(valveM, engaged.valveFrom, engaged.plan.L.thing, e); K.setValve(valveM); thingNow.has = true; }
    else thingNow.has = false;
    // ---- the drawing-up and labeling picture
    let leftTarget = null, leftKey = null, leftPose = null;
    if (prep && row) { const p = prep, G = geo(row), key = sizeKey(row), vol = p.vol; let shown = vol;
      if (p.phase === 'reach') shown = 0; else if (p.phase === 'draw') shown = vol * ease(p.k);
      row.v.plunger.position.z = row.v.z0 - row.v.travel(shown); p.shownMl = shown;
      if (drawPhase(p.phase)) { rightPose = 'draw'; const pt = partner('vial');
        if (cur && cur.stage === 'draw') p.vialRel = mb.copy(cur.R.thing).invert().multiply(cur.L.thing).clone();      // the vial's turn the plan chose, relative to the flange frame
        if (p.vialRel) { vialM.copy(thingNow.syr).multiply(G.flange).multiply(p.vialRel); p.vial.visible = true; p.vial.matrix.copy(vialM); p.vial.matrixWorldNeedsUpdate = true; K.setVialLeft(p.vial, Math.max(0, 1 - shown / (K.vialInfo.fill_mL || 20)));
          leftTarget = mb.copy(vialM).multiply(pt.Ginv).clone(); leftKey = 'vial'; leftPose = pt.pose; } }
      else if (p.phase === 'undock') { rightPose = 'draw'; leftKey = null; p.carryVial = true; }      // the left hand takes the vial away with it (placed after the arm is solved, below)
      else if (p.vial) { p.vial.visible = false; p.carryVial = false; }
      if (p.phase === 'bring' || p.phase === 'wrap' || p.phase === 'press' || p.phase === 'calmLabel' || p.phase === 'tray') { rightPose = 'push';
        if (cur && cur.L && cur.stage === 'label') p.labelRel = ma.copy(cur.R.thing).invert().multiply(cur.L.thing).clone();
        const onBarrel = ma.copy(thingNow.syr).multiply(G.barrelLabel).multiply(mb.makeBasis(t1.set(0, 0, 1), t2.set(-1, 0, 0), t3.set(0, -1, 0)).setPosition(0, -G.labelR, 0)).clone();      // the strip's frame when it is on: X along the barrel, Z out of the label
        const carryP = poseAt('label_carry'), pressP = poseAt('label_press_' + key);
        if (p.phase === 'bring') { const k = ease(p.k), off = (1 - k) * 0.07 + 0.012; stripM.copy(onBarrel).multiply(ma.makeTranslation(0, 0, off)); strip.userData.shape(G.labelL, G.labelH, G.labelR, 0); strip.visible = true; strip.material.map = G.lab ? G.lab.material.map : null; if (p.carryTurn == null) { let best = 1e9; for (const turn of [0, Math.PI]) { mb.copy(onBarrel).multiply(ma.makeRotationZ(turn)).multiply(carryP.Ginv).decompose(pp, pq, t1); const c = solveArm(L, shoulder.L, pp, pq, solTmp.L).cost; if (c < best) { best = c; p.carryTurn = turn; } } }      // the label can be held from either long edge: the one that asks less of the wrist
          leftTarget = mb.copy(stripM).multiply(ma.makeRotationZ(p.carryTurn)).multiply(carryP.Ginv).clone(); leftKey = 'label_carry'; leftPose = carryP; if (G.lab) G.lab.visible = false; }
        else if (p.phase === 'wrap') { const k = ease(p.k); stripM.copy(onBarrel).multiply(ma.makeTranslation(0, 0, (1 - k) * 0.012)); strip.userData.shape(G.labelL, G.labelH, G.labelR, k); strip.visible = true; if (G.lab) G.lab.visible = false;
          if (p.labelRel) { leftTarget = mb.copy(thingNow.syr).multiply(G.flange).multiply(p.labelRel).multiply(pressP.Ginv); leftKey = 'label_press'; leftPose = pressP; } }
        else { strip.visible = false; if (G.lab) G.lab.visible = true; if (p.phase !== 'tray' && p.labelRel) { leftTarget = mb.copy(thingNow.syr).multiply(G.flange).multiply(p.labelRel).multiply(pressP.Ginv); leftKey = 'label_press'; leftPose = pressP; } }
        strip.matrix.copy(stripM); strip.matrixWorldNeedsUpdate = true; }
      else { strip.visible = false; if (G.lab && p.phase !== 'calmLabel') G.lab.visible = false; }
    }
    if (engaged && row === engaged.row) { const pt = partner('valve'); leftTarget = mb.copy(valveM).multiply(pt.Ginv); leftKey = 'valve'; leftPose = pt.pose; }
    // ---- right arm: on the syringe, the thumb where the plunger's press is
    if (row && thingNow.has !== false && want !== 'none' && (want !== 'tray' || prep.k < 0.55)) { const G = geo(row), key = sizeKey(row); if (!(calm && pushing)) R.param = pressBack(row);
      const rollTo = cur && cur.opt && cur.opt.turned && want !== 'tray' ? Math.PI : (want === 'tray' ? thingNow.roll : 0); thingNow.roll = calm || !R.has ? rollTo : thingNow.roll + clamp(rollTo - thingNow.roll, -dt * Math.PI / 0.45, dt * Math.PI / 0.45);
      const P = poseAt(rightPose + '_' + key, R.param); mc.copy(thingNow.syr).multiply(G.flange); if (thingNow.roll) mc.multiply(ma.makeRotationZ(thingNow.roll)); mc.multiply(P.Ginv); arm(R, 'syringe', mc, calm, dt); fingers(R, rightPose + key, P, calm, dt); R.poseName = rightPose + '_' + key; holdArm(R, false, calm, dt); }
    else if (holdArm(R, want === 'none', calm, dt)) { /* the right arm is on a thing held for another kit */ }
    else { arm(R, null, null, calm, dt); if (R.has && POSE.rest_R) fingers(R, 'rest', POSE.rest_R, calm, dt); }
    if (leftTarget && leftKey) { holdArm(L, false, calm, dt); arm(L, leftKey, leftTarget, calm, dt); fingers(L, leftKey, leftPose, calm, dt); L.poseName = leftKey; }
    else if (prep && prep.carryVial && L.has) { holdArm(L, false, calm, dt); arm(L, null, null, calm, dt); const pt = partner('vial'); if (L.has) { L.Wr.updateWorldMatrix(true, false); prep.vial.matrix.copy(L.Wr.matrixWorld).multiply(pt.pose.G); prep.vial.matrixWorldNeedsUpdate = true; } else prep.vial.visible = false; }
    else if (holdArm(L, !prep && !engaged, calm, dt)) { /* the left arm is on a thing held for another kit */ }
    else { arm(L, null, null, calm, dt); if (L.has && POSE.rest_L) fingers(L, 'rest', POSE.rest_L, calm, dt); }
    const show = R.has || L.has || strip.visible || (prep && prep.vial && prep.vial.visible); if (rig.visible !== show) rig.visible = show;
  }
  /** Is the syringe on the port inside the picture and within both arms' reach? */
  function portInView(o) { o.g.getWorldPosition(t1); const sR = shoulder.R.distanceTo(t1), sL = shoulder.L.distanceTo(t1); if (sR > ARM.R.L1 + ARM.R.L2 + BODY.lean + 0.06 || sL > ARM.L.L1 + ARM.L.L2 + BODY.lean + 0.10) return false; toScreen(t1, sp); const w = readWindowLight(); return sp.z < 1 && sp.z > -1 && sp.x > w[0] - 40 && sp.x < w[2] + 40 && sp.y > w[1] - 40 && sp.y < w[3] + 40; }
  let winT = 0; function readWindowLight() { const now = performance.now(); if (now - winT > 400) { readWindow(); winT = now; } return win.rect; }
  /** Take the valve and the syringe up from the patient's arm: choose where and how they are held. */
  function engage(row, calm) { readWindow(); const rest = K.valveRest(), G = geo(row), at = V().setFromMatrixPosition(rest), want = viewPoint((win.rect[0] + win.rect[2]) / 2, (win.rect[1] + win.rect[3]) / 2, at.distanceTo(eye), V()).applyMatrix4(camera.matrixWorld);
    const lift = want.sub(at); lift.y = 0; if (lift.length() > LIFT.max * 0.6) lift.setLength(LIFT.max * 0.6); at.add(lift); at.y += LIFT.up;      // toward the middle of the window, and up off the arm, within the line's slack
    const sh = t1.addVectors(shoulder.L, shoulder.R).multiplyScalar(0.5), far = at.distanceTo(sh) - (ARM.R.L1 + ARM.R.L2) * 0.8; if (far > 0) at.addScaledVector(t2.subVectors(sh, at).normalize(), Math.min(far, LIFT.max * 0.4));      // and nearer, if it is a long reach
    const opt = { pose: 'push', partner: partner('valve'), anchorZ: G.tipZ - G.flangeZ, see: { face: 1, sideOn: 0.5, thumb: 0.4 } }, r = [win.rect[0] + 5, win.rect[1] + 5, win.rect[2] - 5, win.rect[3] - 5], fov0 = camera.fov, base = world.prefs.fov, rest0 = V().setFromMatrixPosition(rest), camR = V(), camU = V(); let p = plan('port', row, at, opt), f = null, k = 1;
    const box = () => { f = boxOfPlan(p, row, opt); k = Math.max((f.x1 - f.x0) / (r[2] - r[0]), (f.y1 - f.y0) / (r[3] - r[1])); };
    const centre = () => { for (let it = 0; it < 3; it++) { box(); const dx = (r[0] + r[2]) / 2 - (f.x0 + f.x1) / 2, dy = (r[1] + r[3]) / 2 - (f.y0 + f.y1) / 2; if (Math.hypot(dx, dy) < 8) break; const mPerPx = at.distanceTo(eye) / ((innerHeight / 2) / Math.tan(camera.fov * D2R / 2));      // here the learner chooses where to stand and look; the pair is only brought toward the middle of the window as far as the line's slack allows
        camR.setFromMatrixColumn(camera.matrixWorld, 0); camU.setFromMatrixColumn(camera.matrixWorld, 1); at.addScaledVector(camR, dx * mPerPx).addScaledVector(camU, -dy * mPerPx); const h = t1.subVectors(at, rest0); const up = clamp(h.y, 0.045, 0.11); h.y = 0; if (h.length() > LIFT.max) h.setLength(LIFT.max); at.copy(rest0).add(h); at.y += up; p = plan('port', row, at, { ...opt, only: p.azel }); } box(); };
    camera.fov = base + fovWant; camera.updateProjectionMatrix(); centre();
    for (let grow = 0; grow < 3 && k > 1 && fovWant < FOV_MAX - 0.05; grow++) { fovWant = clamp(2 * Math.atan(Math.tan(camera.fov * D2R / 2) * k * 1.04) * R2D - base, 0, FOV_MAX); camera.fov = base + fovWant; camera.updateProjectionMatrix(); centre(); }
    p.fit = { box: [f.x0, f.y0, f.x1, f.y1].map(Math.round), window: r.map(Math.round), depth: +at.distanceTo(eye).toFixed(3), scale: +k.toFixed(3), fovPlanned: +camera.fov.toFixed(2), liftMm: Math.round(at.distanceTo(rest0) * 1000), inside: f.x0 >= r[0] - 0.5 && f.x1 <= r[2] + 0.5 && f.y0 >= r[1] - 0.5 && f.y1 <= r[3] + 0.5 }; lastFit = p.fit; camera.fov = fov0; camera.updateProjectionMatrix(); setFov(); idleT = 0;
    row.g.updateWorldMatrix(true, false); engaged = { row, plan: p, k: calm ? 1 : 0, syrFrom: row.g.matrixWorld.clone(), valveFrom: K.valveNow().clone() }; cur = null; }
  function release(calm) { const e = engaged; engaged = null; if (!e) return; K.setValve(null); if (K.rows.has(e.row.s.id) && e.row.connected) K.reseat(e.row); }
  { const base = hands.update; hands.update = (dt) => { base(dt); try { late(dt); } catch (e) { if (!late.warned) { late.warned = true; console.warn('hands: the picture of the arms stopped', e); } rig.visible = false; } }; }      // after hands.js has moved what is held: the arm and the syringe are drawn at the same place in the same frame

  // ------------------------------------------------------------------ measuring (for checks; not for use every frame)
  /** Triangles of a set of meshes in a frame (inv: world -> that frame), near a box. */
  function trisOf(objs, inv, box) { const out = []; for (const o of objs) o.traverse((m) => { if (!m.isMesh || !m.visible) return; const g = m.geometry, p = g.attributes.position, ix = g.index, mm = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld), a = V(), b = V(), c = V(), n = ix ? ix.count : p.count;
      for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(mm); b.fromBufferAttribute(p, ix ? ix.getX(i + 1) : i + 1).applyMatrix4(mm); c.fromBufferAttribute(p, ix ? ix.getX(i + 2) : i + 2).applyMatrix4(mm);
        if (Math.max(a.x, b.x, c.x) < box.min.x || Math.min(a.x, b.x, c.x) > box.max.x || Math.max(a.y, b.y, c.y) < box.min.y || Math.min(a.y, b.y, c.y) > box.max.y || Math.max(a.z, b.z, c.z) < box.min.z || Math.min(a.z, b.z, c.z) > box.max.z) continue; out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); } }); return new Float64Array(out); }
  const tri = new THREE.Triangle(), cp = V(), nn = V();
  /** Signed distance (m) from a point to the nearest triangle of T (negative: behind that triangle's face, i.e. inside a closed part). */
  function nearest(T, p, out) { let best = 1e9, sgn = 1; for (let i = 0; i < T.length; i += 9) { tri.a.set(T[i], T[i + 1], T[i + 2]); tri.b.set(T[i + 3], T[i + 4], T[i + 5]); tri.c.set(T[i + 6], T[i + 7], T[i + 8]); tri.closestPointToPoint(p, cp); const d = cp.distanceToSquared(p); if (d < best) { best = d; tri.getNormal(nn); sgn = nn.dot(t8.subVectors(p, cp)) >= -1e-7 ? 1 : -1; if (out) out.copy(cp); } } const dist = Math.sqrt(best); return dist > 0.004 ? dist : dist * sgn; }      // the side of the nearest triangle only tells inside from outside close to the surface
  /** The meshes of a syringe's barrel part (wall, flange, collar, tip, printed scale), with or without its label; never its plunger. */
  function partsOf(row, withLabel) { const out = []; row.g.traverse((o) => { if (!o.isMesh) return; for (let q = o; q && q !== row.g; q = q.parent) if (q === row.v.plunger || (!withLabel && q.name === 'label')) return; out.push(o); }); return out; }
  function eachVert(A, names, inv, fn) { for (const nm of names) { const g = A.groups[nm]; if (!g) continue; for (let j = 0; j < g.length; j += 2) { const m = g[j]; m.getVertexPosition(g[j + 1], t1).applyMatrix4(m.matrixWorld); if (inv) t1.applyMatrix4(inv); fn(t1, nm); } } }
  const FING = (n) => ['finger' + n + '-1', 'finger' + n + '-2', 'finger' + n + '-3'], HANDALL = ['wrist', ...HAND_BONES];
  function gapsTo(A, objs, frameWorld, parts) { const inv = new THREE.Matrix4().copy(frameWorld).invert(), box = new THREE.Box3(); eachVert(A, HANDALL, inv, (p) => box.expandByPoint(p)); box.expandByScalar(0.004); const T = trisOf(objs, inv, box), out = { least: 1e9 }, q = V();
    for (const [label, names, zmin, zmax] of parts) { let best = 1e9; eachVert(A, names, inv, (p) => { const d = nearest(T, p, q); if (q.z >= zmin && q.z <= zmax && d < best) best = d; }); out[label] = best > 1e8 ? null : +(best * 1000).toFixed(3); }
    eachVert(A, HANDALL, inv, (p) => { const d = nearest(T, p, null); if (d < out.least) out.least = d; }); out.least = +(out.least * 1000).toFixed(3); out.triangles = T.length / 9; return out; }
  function screenBox(pts) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0, off = 0; for (const p of pts) { toScreen(p, sp); n++; if (sp.z > 1 || sp.z < -1) { off++; continue; } x0 = Math.min(x0, sp.x); y0 = Math.min(y0, sp.y); x1 = Math.max(x1, sp.x); y1 = Math.max(y1, sp.y); } return n ? { box: [x0, y0, x1, y1].map(Math.round), n, behind: off } : null; }

  // ------------------------------------------------------------------ what kit_drugs.js calls
  const api = {
    /** A case begins. `k` gives the kit's own things as they are now. */
    begin(k) { K = k; prep = null; stage = 'none'; portT = 0; cur = null; engaged = null; partnerOf.vial = partnerOf.valve = null; const at = camera.getWorldPosition(new THREE.Vector3()), room = k.ctx && k.ctx.room;
      if (!placed) { world.place(root, { at, room, envI: 0.5, shadow: false }); placed = true; root.traverse((o) => { if (o.isMesh) { o.castShadow = false; if (o.isSkinnedMesh) o.frustumCulled = false; } }); } else world.move(root, { at, room }); root.position.set(0, 0, 0); root.quaternion.identity(); root.updateMatrixWorld(true); },
    end() { endPrep(false); if (engaged) release(true); HOLD.L = HOLD.R = null; K = null; rig.visible = false; for (const A of [ARM.L, ARM.R]) { A.has = false; A.key = null; A.node.visible = false; } strip.visible = false; stage = 'none'; setFov(true); },
    /** The kit has just put a newly drawn syringe on the tray: show it being drawn up and labeled, if you are standing at the worktop looking toward it. */
    drawn(row) { if (!K || prep || hands.held || world.prefs.hands === false || !world.firstPerson || row.s.givenMg > 0 || row.connected || !sizeKey(row) || !K.makeVial) return false;
      camera.updateMatrixWorld(); const d = t1.copy(row.g.position).distanceTo(camera.getWorldPosition(t2)); t1.project(camera); if (d > NEAR_WORKTOP || Math.abs(t1.x) > 2.6 || Math.abs(t1.y) > 1.6 || t1.z > 1) return false;
      const vol = row.s.volMl || 10, vial = K.makeVial(row.s); if (!vial) return false; vial.matrixAutoUpdate = false; vial.visible = false; rig.add(vial);
      prep = { row, phase: 'reach', t: 0, k: 0, vol, drawS: clamp(vol / DRAW_ML_S, DRAW_MIN_S, DRAW_MAX_S), vial, shownMl: 0, home: { pos: row.g.position.clone(), quat: row.g.quaternion.clone() }, from: M() }; cur = null; thingNow.has = false;
      const G = geo(row); if (G.lab) G.lab.visible = false; row.v.plunger.position.z = row.v.z0; return true; },
    /** Another kit holds a thing in one hand ('L' or 'R'): draw that arm on it while the syringe task has no use for the arm. spec = { pose (a key of arms.json), label, matrixWorld: () => the world matrix of the frame the pose was solved in }, or null to stop. Call it as often as you like. */
    holdThing(side, spec) { if (side !== 'L' && side !== 'R') return false; const h = HOLD[side]; if (!spec || !spec.pose || typeof spec.matrixWorld !== 'function') { HOLD[side] = null; return false; }
      if (h && h.spec.pose === spec.pose) { h.spec = spec; return true; } HOLD[side] = { spec, ok: false, fallback: false, reason: '', angles: null, badT: 0, okT: 0, sol: {} }; return true; },
    /** What holdThing is showing: per side null (nothing asked for) or { pose, label, shown, ok, fallback, reason, angles }. reason: '' | 'the syringe task has this hand' | 'out of reach' | 'joint limit' | 'hands are switched off' | 'not first person' | 'no pose'. */
    heldState() { const one = (s) => { const h = HOLD[s], A = ARM[s]; if (!h) return null; const live = !!K; return { pose: h.spec.pose, label: h.spec.label || '', shown: !!(live && rig.visible && A.has && A.key === 'hold:' + h.spec.pose), ok: live && h.ok, fallback: h.fallback, reason: h.reason, angles: live ? h.angles : null, settled: A.k >= 1 && A.poseK >= 1, reachMm: h.reachMm ?? null, overDeg: h.overDeg ?? null }; }; return { L: one('L'), R: one('R') }; },
    /** For checks: distances (mm; negative = inside) between the glove of the arm that holds a thing for another kit and the meshes under `objs` (objects of the scene), by part of the hand. */
    heldGaps(side, objs) { const A = ARM[side], h = HOLD[side]; if (!h || !A.has || A.key !== 'hold:' + h.spec.pose) return null; rig.updateMatrixWorld(true); for (const o of objs) o.updateWorldMatrix(true, true); A.Wr.updateWorldMatrix(true, false);
      return gapsTo(A, objs, A.Wr.matrixWorld, [['thumb', FING(1), -1, 1], ['index', FING(2), -1, 1], ['middle', FING(3), -1, 1], ['ring', FING(4), -1, 1], ['little', FING(5), -1, 1], ['palm', ['wrist', 'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4'], -1, 1]]); },
    /** For taking pictures: hold the arms' own motion still (the drawing-up and labeling sequence, travel and crossfades). The case and the plunger are not stopped. */
    freeze(v) { frozen = !!v; return frozen; },
    /** Is this syringe being prepared (so it cannot be picked up yet)? */
    busy(row) { return !!prep && prep.row === row; },
    /** What the syringe shows while it is being drawn (mL), or null. */
    drawing(row) { return prep && prep.row === row ? { mL: prep.shownMl, phase: prep.phase } : null; },
    /** For checks: what is shown now. */
    state() { const a = (A) => (A.has && A.sol ? { ext: +A.sol.ext.toFixed(1), dev: +A.sol.dev.toFixed(1), pron: +A.sol.pron.toFixed(1), elbow: +A.sol.elbow.toFixed(1), swing: +(A.sol.phi * R2D).toFixed(1), reach: A.sol.reach, lean: +(A.sol.lean * 1000).toFixed(0), ok: A.sol.ok } : null);
      return { loaded: true, model: SET.kind, stage, phase: prep ? prep.phase : null, shown: { L: rig.visible && ARM.L.has, R: rig.visible && ARM.R.has }, pose: { L: ARM.L.has && ARM.L.key ? ARM.L.poseName : null, R: ARM.R.has && ARM.R.key ? ARM.R.poseName : null },
        settled: { L: !ARM.L.has || (ARM.L.k >= 1 && ARM.L.poseK >= 1), R: !ARM.R.has || (ARM.R.k >= 1 && ARM.R.poseK >= 1 && thingNow.k >= 1 && (!engaged || engaged.k >= 1) && (thingNow.roll < 1e-3 || Math.abs(thingNow.roll - Math.PI) < 1e-3)) }, thumbAtMm: +((ARM.R.param || 0) * 1000).toFixed(2), calm: isCalm(), vial: !!(prep && prep.vial && prep.vial.visible), strip: strip.visible,
        drawnMl: prep ? +prep.shownMl.toFixed(3) : null, plan: cur ? { azel: cur.azel, ok: cur.ok, cost: +cur.cost.toFixed(2), costs: cur.costs, okDirs: cur.okDirs || 0, tried: cur.tried, apartMm: cur.apartMm } : engaged ? { azel: engaged.plan.azel, ok: engaged.plan.ok, cost: +engaged.plan.cost.toFixed(2), costs: engaged.plan.costs, okDirs: engaged.plan.okDirs || 0, tried: engaged.plan.tried, apartMm: engaged.plan.apartMm } : null, arm: { L: a(ARM.L), R: a(ARM.R) }, fit: lastFit, fovBias: +fovWant.toFixed(2), fov: +camera.fov.toFixed(2), engaged: !!engaged, tris, calls, restQuatError: +restMaxErr.toExponential(2), limits: LIMIT, poses: Object.keys(POSE) }; },
    /** For checks: distances between the gloves and the real meshes of what they hold (mm; negative = inside), the joint angles, and where everything is on the screen. */
    measure() { const out = { stage, gapsMm: {}, boxes: {}, window: null, arm: api.state().arm, lengthsM: { upperArm: +ARM.R.L1.toFixed(4), forearm: +ARM.R.L2.toFixed(4) } }, row = prep ? prep.row : (hands.held && hands.held.sid ? K && K.rows.get(hands.held.sid) : K && K.onPort); rig.updateMatrixWorld(true); readWindow(); out.window = { rect: win.rect.map(Math.round), open: win.open.map(Math.round), view: win.view, safeArea: win.safe, obstacles: win.obstacles };
      if (row && ARM.R.has) { const G = geo(row); row.g.updateWorldMatrix(true, true); const fw = new THREE.Matrix4().multiplyMatrices(row.g.matrixWorld, G.flange), barrel = partsOf(row, false), ft = 0.0012, d = pressBack(row), front = ARM.R.poseName && ARM.R.poseName.startsWith('draw');
        const b = gapsTo(ARM.R, barrel, fw, [['indexToFlange', FING(2), -ft, ft * 1.25], ['indexToBarrel', FING(2), ft * 1.25, 1], ['middleToFlange', FING(3), -ft, ft * 1.25], ['middleToBarrel', FING(3), ft * 1.25, 1]]);
        const pl = gapsTo(ARM.R, [row.v.plunger], fw, [['thumbToPress', ['finger1-3'], -d - 0.0005, -d + 0.003], ['thumbOnFace', ['finger1-3'], front ? -d + 0.0017 : -d - 0.0001, front ? -d + 0.0021 : -d + 0.00012]]);      // thumbOnFace: the nearest point is on the press's rear face (pushing) or front face (drawing), not on its rim
        Object.assign(out.gapsMm, { indexToFlange: b.indexToFlange, indexToBarrel: b.indexToBarrel, middleToFlange: b.middleToFlange, middleToBarrel: b.middleToBarrel, thumbToPress: pl.thumbToPress, thumbOnFace: pl.thumbOnFace, rightLeastToBarrel: b.least, rightLeastToPlunger: pl.least });
        out.syringe = { sizeMl: row.v.capacity, flangeToPressMm: +(d * 1000).toFixed(2), shownMl: +((row.v.z0 - row.v.plunger.position.z) / row.v.perMl).toFixed(3) }; }
      if (ARM.L.has && ARM.L.key && row) { const G = geo(row);
        if (ARM.L.key === 'vial' && prep) { const g = gapsTo(ARM.L, [prep.vial], prep.vial.matrixWorld, [['thumb', FING(1), -1, 1], ['index', FING(2), -1, 1], ['middle', FING(3), -1, 1]]); out.gapsMm.leftToVial = g; }
        else if (ARM.L.key === 'valve' && K.valveObj) { const v = K.valveObj(); v.updateWorldMatrix(true, true); out.gapsMm.leftToValve = gapsTo(ARM.L, [v], v.matrixWorld, [['thumb', FING(1), -1, 1], ['index', FING(2), -1, 1]]); }
        else if (ARM.L.key === 'label_press') { const fw = new THREE.Matrix4().multiplyMatrices(row.g.matrixWorld, G.flange), things = partsOf(row, true); out.gapsMm.leftToBarrel = gapsTo(ARM.L, things, fw, [['thumb', FING(1), -1, 1], ['index', FING(2), -1, 1], ['middle', FING(3), -1, 1]]); }
        else if (ARM.L.key === 'label_carry') out.gapsMm.leftToLabel = gapsTo(ARM.L, [strip], strip.matrixWorld, [['thumb', FING(1), -1, 1], ['index', FING(2), -1, 1]]); }
      // on the screen: the hand (wrist to fingertips), the whole arm, the things
      for (const s of ['L', 'R']) { const A = ARM[s]; if (!A.has || !rig.visible) { out.boxes[s] = null; continue; } const hp = [], ap = []; eachVert(A, HANDALL, null, (p) => hp.push(p.clone())); eachVert(A, ['lowerarm01', 'lowerarm02', 'upperarm01', 'upperarm02'], null, (p) => ap.push(p.clone()));
        const e = A.F1.getWorldPosition(new THREE.Vector3()), sh = A.U1.getWorldPosition(new THREE.Vector3()), es = toScreen(e, { x: 0, y: 0, z: 0 }), ss = toScreen(sh, { x: 0, y: 0, z: 0 }), near = Math.min(...hp.map((p) => -t7.copy(p).applyMatrix4(camera.matrixWorldInverse).z));
        // where the arm leaves the picture: the lowest-in-picture forearm or upper-arm vertex that is outside the canvas
        let outside = 0; for (const p of ap) { toScreen(p, sp); if (sp.z > 1 || sp.z < -1 || sp.x < 0 || sp.x > innerWidth || sp.y < 0 || sp.y > innerHeight) outside++; }
        out.boxes[s] = { hand: screenBox(hp).box, arm: screenBox(ap) ? screenBox(ap).box : null, elbow: [Math.round(es.x), Math.round(es.y)], elbowInPicture: es.z < 1 && es.z > -1 && es.x >= 0 && es.x <= innerWidth && es.y >= 0 && es.y <= innerHeight, shoulderEndInPicture: ss.z < 1 && ss.z > -1 && ss.x >= 0 && ss.x <= innerWidth && ss.y >= 0 && ss.y <= innerHeight, armVertsOutsidePct: +(outside / Math.max(1, ap.length) * 100).toFixed(1), nearMm: Math.round(near * 1000) }; }
      if (row) { const G = geo(row), pts = [V(0, 0, G.tipZ), V(G.r, 0, G.flangeZ), V(-G.r, 0, G.flangeZ), V(0, G.r, 0), V(0, -G.r, 0), V(0, 0, row.rear0 + row.v.plunger.position.z - row.p0)].map((p) => p.applyMatrix4(row.g.matrixWorld)); out.boxes.syringe = screenBox(pts).box; }
      if (prep && prep.vial && prep.vial.visible) { const pts = [V(0.015, 0, -0.0275), V(-0.015, 0, -0.0275), V(0, 0.015, 0.02), V(0, -0.015, 0.02), V(0, 0, 0.044)].map((p) => p.applyMatrix4(prep.vial.matrixWorld)); out.boxes.vial = screenBox(pts).box; }
      out.cameraNearMm = Math.round(camera.near * 1000); out.fit = lastFit; out.fov = +camera.fov.toFixed(2); return out; },
    /** For authoring: per bone of the right hand, the nearest point of the syringe's barrel and plunger meshes (flange frame, mm). */
    probe() { const row = prep ? prep.row : (hands.held && hands.held.sid ? K && K.rows.get(hands.held.sid) : K && K.onPort); if (!row) return null; const G = geo(row); row.g.updateWorldMatrix(true, true); const fw = new THREE.Matrix4().multiplyMatrices(row.g.matrixWorld, G.flange), inv = new THREE.Matrix4().copy(fw).invert(), box = new THREE.Box3(); eachVert(ARM.R, HANDALL, inv, (p) => box.expandByPoint(p)); box.expandByScalar(0.004);
      const out = {}, q = V(); for (const [nm, objs] of [['barrel', partsOf(row, false)], ['plunger', [row.v.plunger]]]) { const T = trisOf(objs, inv, box); for (const b of HANDALL) { let best = 1e9, at = null, from = null; eachVert(ARM.R, [b], inv, (p) => { const d = nearest(T, p, q); if (d < best) { best = d; at = q.toArray().map((v) => +(v * 1000).toFixed(2)); from = p.toArray().map((v) => +(v * 1000).toFixed(2)); } }); if (best < 0.002) (out[b] ||= {})[nm] = { mm: +(best * 1000).toFixed(3), at, from }; } }
      out.param = +(pressBack(row) * 1000).toFixed(2); return out; },
    LIMIT, BODY, ARM, POSE, tris, calls,
  };
  api.tris = tris; api.calls = calls; return api;
}
