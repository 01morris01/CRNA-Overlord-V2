// or_team.js: the surgical team in the operating room: a surgeon and a scrub nurse at the table in gowns, gloves, caps and masks, a
// circulating nurse, and the drape they put over the patient. They work over the case's clock (js/cases.js C.surgery, whose table is
// js/or_team_data.js) and they speak through the case's own say path.
//
// WHAT THE FIGURES ARE (assets/people/staff/*.glb, made by tools/people/staff/build_or_team.py): Microsoft Rocketbox bodies (MIT):
// Medical_Male_05 (surgeon), Medical_Male_04 (scrub nurse), Medical_Female_01 (circulating nurse). Rocketbox's own: the bodies, faces, scrubs,
// and on the two men the cap and mask. Added by script, simple: a cloth-draped gown and gloves on the surgeon and the scrub nurse, and a cap
// and a mask on the circulating nurse. The gown is a smooth sheet with the cloth solver's folds, with no seams, ties or cuffs; this module
// smooths its lumps when it loads (Taubin smoothing, welded normals). The gloves are the body's own hand faces lifted 1.6 mm. These are STAND-INS.
//
// HOW THEY MOVE: no clips. The files carry a rest pose only; every frame this module resets the bones it drives and poses them from code:
// the spine leans, each arm is solved by two-bone IK to a hand target (the middle of the palm), the fingers curl round a tool, the legs are solved
// to planted feet (a foot moves only when it steps), and the head turns toward what the figure looks at. WHAT each figure does in each phase is the
// table SCRIPT in js/or_team_data.js (documented in docs/pilot/SURGICAL-TEAM.md): which tool is in which hand, where the hand goes, where the
// figure looks. The script is a function of the operation's clock (C.surgery.t), so it runs with the case clock at 1x to 8x and stops with it;
// only the SMOOTHING (a few tenths of a second, real time) and the small idle motion use real time, and both stop when the case clock is paused.
// When the team is not working (waiting to be told ready, held at a gate, or held at the learner's request) every figure takes the table's
// HOLD_ACT: hands at the chest, the tools laid back on the tray, an occasional look about.
// The team reacts to nothing clinical: its posture follows the case's STATE (ready said, tube position confirmed, pause asked) and the phase table.
import * as THREE from 'three';
import { SURGERY, PLACES, FIELD, DRAPE, UMB_BELOW_NOTCH, phaseAt, ANCHORS, actAt, HOLD_ACT, PORTS } from './or_team_data.js';
import { bodySites } from './body.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, ease = (dt, k) => 1 - Math.exp(-dt * k);
const BODY = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L Clavicle', 'L UpperArm', 'L Forearm', 'L Hand', 'R Clavicle', 'R UpperArm', 'R Forearm', 'R Hand'];
const LEGS = ['L Thigh', 'L Calf', 'L Foot', 'R Thigh', 'R Calf', 'R Foot'];
const FINGERS = ['L', 'R'].flatMap((s) => [0, 1, 2, 3, 4].flatMap((i) => (i === 0 ? ['Finger0', 'Finger01', 'Finger02'] : [`Finger${i}`, `Finger${i}1`, `Finger${i}2`]).map((n) => s + ' ' + n)));
const NAMES = [...BODY, ...LEGS, ...FINGERS];
const A_ = V(), B_ = V(), C_ = V(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion();

/** Turn `bone` about its own origin so that the line to `child` points at `target` (world). */
function aim(bone, child, target) {
  bone.getWorldPosition(A_); child.getWorldPosition(B_); B_.sub(A_).normalize(); C_.copy(target).sub(A_).normalize();
  Q1.setFromUnitVectors(B_, C_); bone.getWorldQuaternion(Q2).premultiply(Q1); bone.parent.getWorldQuaternion(Q3).invert(); bone.quaternion.copy(Q3.multiply(Q2)); bone.updateMatrixWorld(true);
}
/** Turn `bone` by `angle` about a world axis. */
function spin(bone, axis, angle) { if (!angle) return; Q1.setFromAxisAngle(axis, angle); bone.getWorldQuaternion(Q2).premultiply(Q1); bone.parent.getWorldQuaternion(Q3).invert(); bone.quaternion.copy(Q3.multiply(Q2)); bone.updateMatrixWorld(true); }
const SA = V(), SD = V(), SE = V(), SP = V();
/** Two-bone limb (arm or leg) to a target position of its end joint, the middle joint pushed toward `pole` (a direction, world). */
function reach(arm, target, pole) {
  const { sh, el, ha, l1, l2 } = arm; sh.getWorldPosition(SA); SD.copy(target).sub(SA); const dist = clamp(SD.length(), 0.12, l1 + l2 - 0.003); SD.normalize();
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  SP.copy(pole).addScaledVector(SD, -pole.dot(SD)); if (SP.lengthSq() < 1e-6) SP.set(0, -1, 0); SP.normalize();
  SE.copy(SA).addScaledVector(SD, a).addScaledVector(SP, h); aim(sh, el, SE); SE.copy(SA).addScaledVector(SD, dist); aim(el, ha, SE);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// THE GOWN: the cloth solver left folds and lumps (the owner's note of 8 Dec). At load, the gown's welded vertex graph is smoothed (Taubin, so it does not shrink)
// with its open edges (hem, cuffs, neck) held, and its normals are recomputed over the welded vertices so that no seam shows. Vertex positions move by a few millimetres.
function smoothGown(mesh) {
  const g = mesh.geometry, pos = g.attributes.position; if (!pos || !g.index || g.userData.smoothed) return; g.userData.smoothed = true; const n = pos.count, key = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = Math.round(pos.getX(i) * 4000) + ',' + Math.round(pos.getY(i) * 4000) + ',' + Math.round(pos.getZ(i) * 4000); if (!key.has(k)) key.set(k, i); rep[i] = key.get(k); }
  const idx = g.index.array, nb = new Map(), edge = new Map(); const link = (a, b) => { if (!nb.has(a)) nb.set(a, new Set()); nb.get(a).add(b); };
  for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) { const a = rep[idx[i + e]], b = rep[idx[i + (e + 1) % 3]]; link(a, b); link(b, a); const k = a < b ? a + '_' + b : b + '_' + a; edge.set(k, (edge.get(k) || 0) + 1); }
  const fixed = new Set(); for (const [k, c] of edge) if (c === 1) { const [a, b] = k.split('_').map(Number); fixed.add(a); fixed.add(b); }
  const P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i); }
  const step = (lam) => { const O = Float32Array.from(P); for (const [a, set] of nb) { if (fixed.has(a)) continue; let x = 0, y = 0, z = 0; for (const b of set) { x += O[b * 3]; y += O[b * 3 + 1]; z += O[b * 3 + 2]; } const m = set.size; P[a * 3] += lam * (x / m - O[a * 3]); P[a * 3 + 1] += lam * (y / m - O[a * 3 + 1]); P[a * 3 + 2] += lam * (z / m - O[a * 3 + 2]); } };
  const bnb = new Map(); for (const [k, c] of edge) if (c === 1) { const [x, y] = k.split('_').map(Number); if (!bnb.has(x)) bnb.set(x, new Set()); if (!bnb.has(y)) bnb.set(y, new Set()); bnb.get(x).add(y); bnb.get(y).add(x); }
  const bstep = (lam) => { const O = Float32Array.from(P); for (const [a, set] of bnb) { let x = 0, y = 0, z = 0; for (const b of set) { x += O[b * 3]; y += O[b * 3 + 1]; z += O[b * 3 + 2]; } const m = set.size; P[a * 3] += lam * (x / m - O[a * 3]); P[a * 3 + 1] += lam * (y / m - O[a * 3 + 1]); P[a * 3 + 2] += lam * (z / m - O[a * 3 + 2]); } };      // the open edges (hem, cuffs) are smoothed along themselves only
  for (let it = 0; it < 8; it++) { step(0.5); step(-0.53); }
  for (let it = 0; it < 6; it++) { bstep(0.5); bstep(-0.53); }
  for (let i = 0; i < n; i++) { const r = rep[i]; pos.setXYZ(i, P[r * 3], P[r * 3 + 1], P[r * 3 + 2]); }
  const N = new Float32Array(n * 3), va = V(), vb = V(), vc = V();
  for (let i = 0; i < idx.length; i += 3) { va.set(P[rep[idx[i]] * 3], P[rep[idx[i]] * 3 + 1], P[rep[idx[i]] * 3 + 2]); vb.set(P[rep[idx[i + 1]] * 3], P[rep[idx[i + 1]] * 3 + 1], P[rep[idx[i + 1]] * 3 + 2]); vc.set(P[rep[idx[i + 2]] * 3], P[rep[idx[i + 2]] * 3 + 1], P[rep[idx[i + 2]] * 3 + 2]);
    vb.sub(va); vc.sub(va); vb.cross(vc); for (let e = 0; e < 3; e++) { const r = rep[idx[i + e]]; N[r * 3] += vb.x; N[r * 3 + 1] += vb.y; N[r * 3 + 2] += vb.z; } }
  const nrm = g.attributes.normal; for (let i = 0; i < n; i++) { const r = rep[i]; va.set(N[r * 3], N[r * 3 + 1], N[r * 3 + 2]).normalize(); nrm.setXYZ(i, va.x, va.y, va.z); }
  pos.needsUpdate = nrm.needsUpdate = true; g.computeBoundingSphere();
}


// ---------------------------------------------------------------------------------------------------------------------------------
// HANDS FROM THE RIG (not by trial). At load, in the bind pose, each hand's own geometry gives its frame: DIRECTION d (wrist toward the middle knuckle), PALM NORMAL n
// (the side the four fingers' bind-pose chains bend toward: their segment-to-segment curvature), and the KNUCKLE LINE a = d x n (the axis the fingers curl about). Each finger
// bone's curl axis is its own length direction crossed with that palm normal, expressed in the bone's own local frame; the thumb's is its length direction crossed with the
// direction from its tip to the palm (so it closes toward the palm). The rig has no fingertip bone, so a FINGERTIP is made: the distal bone's point one segment-length (x TIPLEN)
// beyond it along the finger, standing PAD_OFF toward the palm (the pad). Everything is stored in bone-local axes, so it holds for any pose.
const TIPLEN = 0.95, PAD_OFF = 0.006, FW = [[0.55, 0.75, 0.65], [0.85, 1.1, 0.8], [0.85, 1.1, 0.8], [0.85, 1.1, 0.8], [0.85, 1.1, 0.8]];
function rigHand(bones, side) {
  const Hb = bones[side + ' Hand']; Hb.updateWorldMatrix(true, false);
  const hq = Hb.getWorldQuaternion(new THREE.Quaternion()), hqi = hq.clone().invert(), hp = Hb.getWorldPosition(V());
  const loc = (b) => b.getWorldPosition(V()).sub(hp).applyQuaternion(hqi);
  const chains = [0, 1, 2, 3, 4].map((i) => [bones[`${side} Finger${i}`], bones[`${side} Finger${i}1`], bones[`${side} Finger${i}2`]]);
  if (chains.some((c) => c.some((b) => !b))) return null;
  const P = chains.map((c) => c.map(loc)), dL = P[2][0].clone().normalize(), curv = V();
  for (let i = 1; i <= 4; i++) { const a = P[i][1].clone().sub(P[i][0]).normalize(), b = P[i][2].clone().sub(P[i][1]).normalize(); curv.add(b.sub(a)); }
  curv.addScaledVector(dL, -curv.dot(dL)); const nL = curv.normalize(), aL = V().crossVectors(dL, nL).normalize(), nW = nL.clone().applyQuaternion(hq), palmL = P[2][0].clone().multiplyScalar(0.7);      // the palm's working centre: 70% of the way from the wrist to the middle knuckle
  const palmW = palmL.clone().applyQuaternion(hq).add(hp), fingers = chains.map((c, i) => {
    const bq = c.map((b) => b.getWorldQuaternion(new THREE.Quaternion())), bp = c.map((b) => b.getWorldPosition(V()));
    const dirs = [bp[1].clone().sub(bp[0]).normalize(), bp[2].clone().sub(bp[1]).normalize(), bp[2].clone().sub(bp[1]).normalize()], seg = bp[2].distanceTo(bp[1]);
    const tipW = bp[2].clone().addScaledVector(dirs[2], seg * TIPLEN).addScaledVector(nW, i === 0 ? 0 : PAD_OFF);
    const toPalm = palmW.clone().addScaledVector(nW, 0.012).sub(tipW).normalize();
    const axes = dirs.map((d, j) => { const u = i === 0 ? toPalm.clone().addScaledVector(d, -toPalm.dot(d)).normalize() : nW.clone().addScaledVector(d, -nW.dot(d)).normalize(); return V().crossVectors(d, u).normalize().applyQuaternion(bq[j].clone().invert()); });
    return { bones: c, axes, abd: nW.clone().applyQuaternion(bq[0].clone().invert()), rest: c.map((b) => b.quaternion.clone()), tip: tipW.clone().sub(bp[2]).applyQuaternion(bq[2].clone().invert()), w: FW[i], seg };
  });
  return { dL, nL, aL, palmL, fingers, hq: hq.clone(), mcp: P[2][0].length() };
}
const CQ1 = new THREE.Quaternion(), CQ2 = new THREE.Quaternion(), MB1 = new THREE.Matrix4(), MB2 = new THREE.Matrix4(), MQ2 = new THREE.Quaternion();


// ---------------------------------------------------------------------------------------------------------------------------------
// MORE ON THE GOWN (9 Dec). The gown is a sheet with an open hem, open cuffs and an open neck, skinned to the same bones as the body. Three things are done to it at load, in the bind pose:
//  1. the HEM is trimmed straight: the cloth solver left a ragged lower edge, so everything below one level (the 80th percentile of the lowest open-edge vertices) is cut off, with the
//     triangles that cross the level clipped exactly (positions, normals and the skin of the vertex that stays are carried to the new vertices);
//  2. the SKIN WEIGHTS over the shoulders and upper arms are smoothed over the cloth's own neighbours (a few passes), so the cloth does not crease or bulge where the arm turns; and
//  3. the body's own triangles under the gown (the scrub top, the trunk and the hips, down to the hem) are not drawn: the lump at the shoulders was the scrubs' sleeve showing through.
// What this does not do: seams, ties, a cuff band or fold detail. The gown stays a smooth sheet with a clean hem.
function gownGraph(g) {
  const pos = g.attributes.position, n = pos.count, key = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) { const k = Math.round(pos.getX(i) * 4000) + ',' + Math.round(pos.getY(i) * 4000) + ',' + Math.round(pos.getZ(i) * 4000); if (!key.has(k)) key.set(k, i); rep[i] = key.get(k); }
  const idx = g.index.array, edge = new Map(); for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) { const a = rep[idx[i + e]], b = rep[idx[i + (e + 1) % 3]], k = a < b ? a + '_' + b : b + '_' + a; edge.set(k, (edge.get(k) || 0) + 1); }
  return { rep, edge, idx };
}
function trimGownHem(mesh) {
  const g = mesh.geometry; if (!g.index || !g.attributes.skinIndex || g.userData.trimmed) return null; g.userData.trimmed = true;
  const pos = g.attributes.position, { rep, edge, idx } = gownGraph(g); let ymin = 1e9; for (let i = 0; i < pos.count; i++) ymin = Math.min(ymin, pos.getY(i));
  const low = []; for (const [k, c] of edge) if (c === 1) { const [a] = k.split('_').map(Number); const y = pos.getY(a); if (y < ymin + 0.14) low.push(y); }
  if (low.length < 8) return null; low.sort((a, b) => a - b); const yh = low[Math.floor(low.length * 0.8)];
  const nor = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, P = Array.from(pos.array), N = Array.from(nor.array), SI = Array.from(si.array), SW = Array.from(sw.array), out = [], cut = new Map();
  const ys = (i) => P[i * 3 + 1] - yh, cutV = (a, b) => { const k = a + '_' + b; if (cut.has(k)) return cut.get(k); const t = ys(a) / (ys(a) - ys(b)), v = P.length / 3; for (let c = 0; c < 3; c++) { P.push(P[a * 3 + c] + (P[b * 3 + c] - P[a * 3 + c]) * t); N.push(N[a * 3 + c] + (N[b * 3 + c] - N[a * 3 + c]) * t); } for (let c = 0; c < 4; c++) { SI.push(SI[a * 4 + c]); SW.push(SW[a * 4 + c]); } cut.set(k, v); return v; };
  for (let i = 0; i < idx.length; i += 3) { const v = [idx[i], idx[i + 1], idx[i + 2]], up = v.map((q) => ys(q) >= 0), k = up.filter(Boolean).length;
    if (k === 3) out.push(...v); else if (k === 1) { const a = up.indexOf(true), b = v[(a + 1) % 3], c = v[(a + 2) % 3]; out.push(v[a], cutV(v[a], b), cutV(v[a], c)); }
    else if (k === 2) { const lo = up.indexOf(false), a = v[(lo + 1) % 3], b = v[(lo + 2) % 3], c = v[lo], p1 = cutV(a, c), p2 = cutV(b, c); out.push(a, b, p2, a, p2, p1); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new si.array.constructor(SI), 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4)); g.setIndex(out); g.computeBoundingSphere();
  return yh;
}
function smoothSkinWeights(mesh, y0, y1, passes) {
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position; if (!si || !g.index || g.userData.skinSmoothed) return; g.userData.skinSmoothed = true;
  const { rep, idx } = gownGraph(g), n = pos.count, nb = new Map(); const link = (a, b) => { if (!nb.has(a)) nb.set(a, new Set()); nb.get(a).add(b); };
  for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) { const a = rep[idx[i + e]], b = rep[idx[i + (e + 1) % 3]]; link(a, b); link(b, a); }
  const W = []; for (let i = 0; i < n; i++) { const m = new Map(); for (let c = 0; c < 4; c++) if (sw.array[i * 4 + c] > 0) m.set(si.array[i * 4 + c], sw.array[i * 4 + c]); W.push(m); }
  for (let it = 0; it < passes; it++) { const O = W.map((m) => new Map(m));
    for (let i = 0; i < n; i++) { if (rep[i] !== i) continue; const y = pos.getY(i); if (y < y0 || y > y1) continue; const set = nb.get(i); if (!set || !set.size) continue; const acc = new Map();
      for (const [b, w] of O[i]) acc.set(b, (acc.get(b) || 0) + w * 0.5); for (const q of set) for (const [b, w] of O[q]) acc.set(b, (acc.get(b) || 0) + w * 0.5 / set.size); W[i] = acc; } }
  for (let i = 0; i < n; i++) { const m = W[rep[i]]; const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), tot = top.reduce((a, q) => a + q[1], 0) || 1; for (let c = 0; c < 4; c++) { si.array[i * 4 + c] = top[c] ? top[c][0] : 0; sw.array[i * 4 + c] = top[c] ? top[c][1] / tot : 0; } }
  si.needsUpdate = sw.needsUpdate = true;
}
/** Drop the body's own triangles that lie under the gown: every vertex mostly on the trunk, shoulder or upper-arm bones, or on the hips and thighs above the hem, and below the collar. */
function hideUnderGown(mesh, yHem, yCollar) {
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position, bones = mesh.skeleton.bones.map((b) => b.name.replace(/_/g, ' ').replace(/^Bip01 /, '')); if (!g.index || g.userData.hidden) return 0; g.userData.hidden = true;
  const TRUNK = /^(Spine\d?|Pelvis|[LR] Clavicle|[LR] UpperArm|[LR] Thigh)$/, dom = (i) => { let b = -1, w = 0; for (let c = 0; c < 4; c++) if (sw.array[i * 4 + c] > w) { w = sw.array[i * 4 + c]; b = si.array[i * 4 + c]; } return bones[b] || ''; };
  const ok = (i) => TRUNK.test(dom(i)) && pos.getY(i) < yCollar && pos.getY(i) > yHem + 0.02, idx = g.index.array, out = []; let hid = 0;
  for (let i = 0; i < idx.length; i += 3) { if (ok(idx[i]) && ok(idx[i + 1]) && ok(idx[i + 2])) { hid++; continue; } out.push(idx[i], idx[i + 1], idx[i + 2]); }
  g.setIndex(out); return hid;
}

async function loadFigure(world, role) {
  const spec = PLACES[role], gltf = await world.loadModel(`people/staff/${spec.file}.glb`), root = new THREE.Group(), model = gltf.scene; root.add(model);
  const bones = {}, rest = {}; model.traverse((o) => { if (o.isBone) { const n = o.name.replace(/_/g, ' ').replace(/^Bip01 /, ''); bones[n] = o; } });
  for (const n of [...BODY, ...LEGS]) if (!bones[n]) throw new Error('team figure ' + role + ' lacks bone ' + n);
  const finger = NAMES.filter((n) => bones[n]); for (const n of finger) rest[n] = bones[n].quaternion.clone();
  let gownInfo = null; model.traverse((o) => { if (!o.isMesh) return; o.frustumCulled = false; if (/gown/i.test(o.name)) { try { const yh = trimGownHem(o); smoothGown(o); smoothSkinWeights(o, 1.25, 1.62, 4); if (yh != null) gownInfo = { yHem: yh }; } catch (e) { console.warn('gown smoothing', e); } } for (const m of [].concat(o.material)) { m.metalness = 0; if (m.userData.part === 'hair') o.visible = false; } });      // the circulating nurse's cap covers her hair: its cards would poke through it
  root.updateMatrixWorld(true);
  if (gownInfo) { const cy = bones['L Clavicle'].getWorldPosition(A_).y - 0.08; model.traverse((o) => { if (o.isSkinnedMesh && o.material && o.material.userData && o.material.userData.part === 'body') { try { hideUnderGown(o, gownInfo.yHem, cy); } catch (e) { console.warn('under-gown', e); } } }); }
  for (const n of ['Neck', 'Head']) bones[n].userData.fwdLocal = V(0, 0, 1).applyQuaternion(bones[n].getWorldQuaternion(Q1).invert());      // the way the figure faces (+z at rest), in this bone's own frame
  const dist = (a, b) => bones[a].getWorldPosition(A_).distanceTo(bones[b].getWorldPosition(B_));
  const arm = (s) => ({ sh: bones[s + ' UpperArm'], el: bones[s + ' Forearm'], ha: bones[s + ' Hand'], l1: dist(s + ' UpperArm', s + ' Forearm'), l2: dist(s + ' Forearm', s + ' Hand') });
  const leg = (s) => ({ sh: bones[s + ' Thigh'], el: bones[s + ' Calf'], ha: bones[s + ' Foot'], l1: dist(s + ' Thigh', s + ' Calf'), l2: dist(s + ' Calf', s + ' Foot') });
  const mkHand = () => ({ want: null, carry: null, tgt: V(), grip: V(), tip: null, chase: 0, set: false, where: 'chest', mode: 'free', amt: [0, 0, 0, 0, 0], qs: null, sig: 0, tilt: null });
  const clavRest = { L: { pos: bones['L Clavicle'].position.clone(), q: rest['L Clavicle'].clone() }, R: { pos: bones['R Clavicle'].position.clone(), q: rest['R Clavicle'].clone() } };
  const rig = { L: rigHand(bones, 'L'), R: rigHand(bones, 'R') }; if (!rig.L || !rig.R) throw new Error('team figure ' + role + ' lacks finger bones');
  return { role, root, model, bones, rest, finger, rig, clavRest, arms: { L: arm('L'), R: arm('R') }, legs: { L: leg('L'), R: leg('R') }, hand: { L: mkHand(), R: mkHand() }, gaze: V(0, 1.5, 1), lean: 0, back: 0, speakUntil: 0, started: false, phi: Math.random() * 6, sway: 0, foot: { L: V(), R: V() }, footLocal: { L: V(), R: V() }, footQ: { L: new THREE.Quaternion(), R: new THREE.Quaternion() }, step: null, lastStep: null, drop: DROP, vel: V(), slide: 0, idleAt: 0, idleLook: 'patient', mode: 'wait' };
}
const DROP = 0.02;      // how far the pelvis is lowered from the rest pose (the legs then bend at the knees toward the table): none, the knees would reach into the table's base

// ---------------------------------------------------------------------------------------------------------------------------------
// TOOLS AND PROPS, made in code (no models: none in the repo, and nothing is downloaded). All of them are simple stand-ins built from boxes and 6- to 8-sided
// cylinders, merged into ONE mesh each with vertex colours, and all share ONE material. Triangles for the whole set: see T.stats(). Each tool's local +Z runs from
// the grip (the origin) to the TIP at z = TL. `pen` is how far the tip stands beyond the point it is aimed at when it goes through a port.
const COL = { steel: [0.72, 0.74, 0.78], dark: [0.16, 0.17, 0.19], blue: [0.12, 0.34, 0.62], gold: [0.78, 0.62, 0.18], white: [0.9, 0.9, 0.88], pink: [0.86, 0.5, 0.3], teal: [0.2, 0.55, 0.5], tube: [0.8, 0.86, 0.84] };      // tube: suction tubing (was the skin-like 'pink', which read as a bare finger sticking out of the glove)
const MQ = new THREE.Quaternion(), ME = new THREE.Euler();
const part = (g, x, y, z, c, rx = 0, ry = 0, rz = 0) => ({ g, c, m: new THREE.Matrix4().compose(V(x, y, z), MQ.setFromEuler(ME.set(rx, ry, rz)), V(1, 1, 1)) });
const cylZ = (r, z0, z1, seg, c) => { const g = new THREE.CylinderGeometry(r, r, z1 - z0, seg, 1); g.rotateX(Math.PI / 2); return part(g, 0, 0, (z0 + z1) / 2, c); };
const cylX = (r, x0, x1, seg, c, y = 0, z = 0) => { const g = new THREE.CylinderGeometry(r, r, x1 - x0, seg, 1); g.rotateZ(Math.PI / 2); return part(g, (x0 + x1) / 2, y, z, c); };
const cylY = (r, y0, y1, seg, c, x = 0, z = 0) => part(new THREE.CylinderGeometry(r, r, y1 - y0, seg, 1), x, (y0 + y1) / 2, z, c);
const boxP = (w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0) => part(new THREE.BoxGeometry(w, h, d), x, y, z, c, rx, ry, rz);
function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const p of parts) { const g = (p.g.index ? p.g.toNonIndexed() : p.g.clone()); g.applyMatrix4(p.m); const P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(...p.c); } g.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere(); return g;
}
export const TOOLS = {      // TL: grip to tip (m); pen: how far past the aimed point the tip stands; tilt: how far from the vertical the shaft leans toward the user (rad); engineering sizes
  scalpel: { hr: 0.007, owner: 'surgeon', TL: 0.15, pen: 0, tilt: 1.0, r: 0.007, reach: 0.4, parts: () => [boxP(0.013, 0.011, 0.2, 0, 0, -0.03, COL.dark), boxP(0.003, 0.012, 0.05, 0, 0, 0.125, COL.steel)] },
  trocar: { hr: 0.011, owner: 'surgeon', TL: 0.38, pen: 0.05, sMin: 0.15, tilt: 1.1, parts: () => [cylZ(0.008, 0.1, 0.38, 8, COL.steel), cylZ(0.018, 0.06, 0.12, 8, COL.blue), cylZ(0.011, -0.07, 0.06, 8, COL.dark), boxP(0.008, 0.024, 0.01, 0, 0.016, 0.09, COL.gold)] },
  scope: { hz: [-0.12, 0.05], hr: 0.017, owner: 'scrub', TL: 0.5, pen: 0.1, tilt: 1.0, sMin: 0.2, parts: () => [cylZ(0.006, 0, 0.5, 6, COL.steel), cylZ(0.017, -0.13, 0.05, 8, COL.dark), boxP(0.007, 0.03, 0.007, 0, 0.02, 0.0, COL.gold), cylZ(0.004, -0.13, -0.01, 6, COL.dark)] },
  grasper: { hr: 0.011, owner: 'surgeon', TL: 0.48, pen: 0.07, sMin: 0.17, tilt: 1.35, parts: () => [cylZ(0.0045, 0.02, 0.48, 6, COL.steel), cylZ(0.011, -0.07, 0.05, 6, COL.blue), boxP(0.008, 0.012, 0.09, 0, -0.04, -0.11, COL.blue, 0.5, 0, 0), boxP(0.004, 0.008, 0.03, 0, 0, 0.465, COL.steel)] },
  grasper2: { hr: 0.011, owner: 'surgeon', TL: 0.48, pen: 0.07, sMin: 0.17, tilt: 1.0, parts: () => [cylZ(0.0045, 0.02, 0.48, 6, COL.steel), cylZ(0.011, -0.07, 0.05, 6, COL.blue), boxP(0.008, 0.012, 0.09, 0, -0.04, -0.11, COL.blue, 0.5, 0, 0), boxP(0.004, 0.008, 0.03, 0, 0, 0.465, COL.steel)] },
  driver: { hr: 0.011, owner: 'surgeon', TL: 0.48, pen: 0.07, sMin: 0.17, tilt: 1.0, parts: () => [cylZ(0.0045, 0.02, 0.48, 6, COL.steel), cylZ(0.011, -0.07, 0.05, 6, COL.gold), boxP(0.008, 0.012, 0.09, 0, -0.04, -0.11, COL.gold, 0.5, 0, 0), boxP(0.004, 0.008, 0.03, 0, 0, 0.465, COL.gold)] },
  suction: { hz: [-0.09, 0.05], hr: 0.015, owner: 'scrub', TL: 0.34, pen: 0, F: 0.41, tilt: 0.8, parts: () => [cylZ(0.006, 0, 0.34, 6, COL.steel), cylZ(0.015, -0.1, 0.05, 8, COL.white), cylZ(0.005, -0.16, -0.1, 6, COL.tube)] },
  prepstick: { hr: 0.004, owner: 'scrub', TL: 0.34, pen: 0, tilt: 0.9, parts: () => [cylZ(0.004, -0.03, 0.295, 6, COL.white), cylZ(0.02, 0.295, 0.34, 8, COL.pink)] },
  mesh: { hr: 0.012, owner: 'scrub', TL: 0.05, pen: 0, tilt: 1.2, parts: () => [cylX(0.012, -0.05, 0.05, 8, COL.white)] },
  dressing: { hr: 0.008, owner: 'scrub', TL: 0.3, pen: 0, tilt: 0.7, parts: () => [cylZ(0.008, -0.02, 0.28, 6, COL.white), boxP(0.09, 0.014, 0.07, 0, 0, 0.3, COL.white), boxP(0.05, 0.016, 0.04, 0, 0, 0.3, COL.pink)] },
};
// The circulating nurse's count sheet on a clipboard and her pen. The board is built as the figure holds it: the grip (origin) is the board's lower edge on the side of the holding hand, +Z up the board's edge, the paper
// extends to -X (toward the middle of her body, for a clipboard in the left hand) and the face of the paper is +Y. 168 triangles for the two. Engineering stand-ins.
const LINES = [0.05, 0.085, 0.12, 0.155, 0.19, 0.225];
TOOLS.clipboard = { owner: 'circ', TL: 0.3, pen: 0, tilt: 0, r: 0.009, faces: true, parts: () => [boxP(0.23, 0.012, 0.31, -0.121, 0, 0.15, [0.5, 0.36, 0.2]), boxP(0.215, 0.003, 0.29, -0.121, 0.0075, 0.15, COL.white), boxP(0.07, 0.016, 0.03, -0.121, 0.004, 0.31, COL.steel), ...LINES.map((z) => boxP(0.17, 0.001, 0.004, -0.121, 0.0095, z, [0.35, 0.4, 0.5])), boxP(0.05, 0.001, 0.02, -0.07, 0.0095, 0.27, [0.55, 0.65, 0.8])] };
TOOLS.pen = { owner: 'circ', TL: 0.13, pen: 0, tilt: 0.6, r: 0.005, parts: () => [cylZ(0.0045, -0.01, 0.11, 6, COL.blue), cylZ(0.0025, 0.11, 0.13, 6, COL.dark), boxP(0.002, 0.003, 0.05, 0.0045, 0, 0.0, COL.steel)] };
const TOOL_IDS = Object.keys(TOOLS);
const TRAY_SIZE = [0.72, 0.36];      // tray top: along x, along z (m)
/** The tray, its arm, its post and its base: ONE static mesh. Positions are world coordinates (the tray's centre `c`, the floor level `fy`, the table's x edge `edgeX`). */
function trayGeometry(c, fy, postZ) {
  const L = postZ - c.z - TRAY_SIZE[1] / 2 + 0.03;
  return merge([boxP(TRAY_SIZE[0], 0.012, TRAY_SIZE[1], c.x, c.y, c.z, COL.teal), boxP(TRAY_SIZE[0] + 0.02, 0.02, 0.012, c.x, c.y - 0.008, c.z - TRAY_SIZE[1] / 2, COL.steel), boxP(TRAY_SIZE[0] + 0.02, 0.02, 0.012, c.x, c.y - 0.008, c.z + TRAY_SIZE[1] / 2, COL.steel),
    boxP(0.025, 0.02, L, c.x, c.y - 0.03, c.z + TRAY_SIZE[1] / 2 - 0.03 + L / 2, COL.steel), cylY(0.02, fy + 0.04, c.y - 0.03, 8, COL.steel, c.x, postZ), boxP(0.34, 0.025, 0.06, c.x, fy + 0.0125, postZ, COL.dark), boxP(0.06, 0.025, 0.34, c.x, fy + 0.0125, postZ, COL.dark)]);
}
const portGeometry = () => merge([cylY(0.007, 0, 0.05, 8, COL.steel), cylY(0.015, 0.03, 0.048, 8, COL.blue), boxP(0.006, 0.014, 0.008, 0.012, 0.04, 0, COL.gold)]);

function bodyHeightAt(P, x, z) {      // the patient's own surface (skin, sheet) under a point, from above
  const rc = bodyHeightAt.rc ||= new THREE.Raycaster(); rc.set(V(x, 2.2, z), V(0, -1, 0)); rc.far = 2; return rc.intersectObjects(P._surf, false)[0] || null;
}

const UP = V(0, 1, 0);
export function createTeam({ world }) {
  const T = { figs: [], drape: null, prep: null, on: false, ready: false, phase: 'waiting', mode: 'wait', speaker: null, table: V(), lines: 0, anaes: V(), t: 0, loading: null, mats: [], fieldW: V(), w: {}, tools: {}, ports: {}, props: null, req: [], forced: 0, u: 0, hands: [] };
  /** Fetch the three figures (fresh scenes each case: world.place makes lit copies of their materials). */
  T.load = () => (T.loading ||= Promise.all(Object.keys(PLACES).map((r) => loadFigure(world, r))).then((f) => { T.pre = f; return f; }).catch((e) => { console.warn('surgical team', e); T.pre = null; return null; }));
  function buildDrape(P, table) {
    const surf = []; P.root.updateMatrixWorld(true); P.root.traverse((o) => { if (o.isMesh && o.visible && !/hair|lash|brow|eye|teeth|tongue/i.test(o.name + ' ' + (o.material.name || '')) && o.parent && ((function v(q) { for (; q && q !== P.root.parent; q = q.parent) if (!q.visible) return false; return true; })(o))) surf.push(o); });
    P._surf = surf; const NX = 32, X0 = -0.62, DX = 1.24 / NX, Z0 = T.zTop, DZ = 0.05, NZ = Math.round((table.z + 0.98 - T.zTop) / DZ), top = table.y + 0.015;
    const H = []; for (let k = 0; k <= NZ; k++) { const row = []; for (let i = 0; i <= NX; i++) { const x = table.x + X0 + i * DX, z = Z0 + k * DZ, h = bodyHeightAt(P, x, z), ax = Math.abs(x - table.x);
        let y = h ? h.point.y + 0.012 : top; if (ax > 0.45) y = Math.min(y, top - (ax - 0.45) * 4); row.push(y); } H.push(row); }
    { const D = H.map((row) => row.slice()); for (let k = 0; k <= NZ; k++) for (let i = 0; i <= NX; i++) { let m = D[k][i]; for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) { const kk = k + dk, ii = i + di; if (kk >= 0 && kk <= NZ && ii >= 0 && ii <= NX && Math.abs(D[kk][ii] - D[k][i]) < 0.12) m = Math.max(m, D[kk][ii]); } H[k][i] = m + (Z0 + k * DZ > T.umbZ + 0.12 && Math.abs(table.x + X0 + i * DX - table.x) < 0.4 ? 0.008 : 0); } }      // the cloth never dips below the body (see docs/pilot/SURGICAL-TEAM.md 1b)
    T.hg = { x0: table.x + X0, dx: DX, z0: Z0, dz: DZ, nx: NX, nz: NZ, H };
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k <= NZ; k++) for (let i = 1; i < NX; i++) { const a = H[k][i - 1], b = H[k][i], c = H[k][i + 1]; if (Math.abs(a - b) < 0.2 && Math.abs(c - b) < 0.2) H[k][i] = (a + 2 * b + c) / 4; }
    const pos = [], idx = [], wx = DRAPE.window[0], wz = DRAPE.window[1], fz = T.umbZ;
    for (let k = 0; k <= NZ; k++) for (let i = 0; i <= NX; i++) pos.push(table.x + X0 + i * DX, H[k][i], Z0 + k * DZ);
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) { const cx = table.x + X0 + (i + 0.5) * DX - table.x, cz = Z0 + (k + 0.5) * DZ - fz; if (Math.abs(cx) < wx && Math.abs(cz) < wz) continue;       /* the patient's arms lie at the sides and the cloth lies over them (docs/pilot/SURGICAL-TEAM.md 1b) */ const a = k * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const drape = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x55b59c, roughness: 0.85, side: THREE.DoubleSide })); drape.name = 'surgical_drape'; drape.frustumCulled = false; drape.receiveShadow = false;
    // the skin under the opening, prepped: a thin tan patch laid on the same surface, a little larger than the opening
    const pp = [], pi = [], PX = 10, PZ = 14, mx = wx + 0.05, mz = wz + 0.05;
    for (let k = 0; k <= PZ; k++) for (let i = 0; i <= PX; i++) { const x = table.x + (i / PX * 2 - 1) * mx, z = fz + (k / PZ * 2 - 1) * mz, h = bodyHeightAt(P, x, z); pp.push(x, (h ? h.point.y : top) + 0.004, z); }
    for (let k = 0; k < PZ; k++) for (let i = 0; i < PX; i++) { const a = k * (PX + 1) + i; pi.push(a, a + PX + 1, a + 1, a + 1, a + PX + 1, a + PX + 2); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setIndex(pi); pg.computeVertexNormals();
    const prep = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ color: 0xb4793a, roughness: 0.5, transparent: true, opacity: 0.8, side: THREE.DoubleSide })); prep.name = 'skin_prep'; prep.frustumCulled = false;
    const grp = new THREE.Group(); grp.add(prep, drape); prep.visible = drape.visible = false; return { grp, drape, prep };
  }
  const memo = new Map(), skinAt = (P, x, z, fy, cache = false) => { const key = cache ? Math.round(x * 25) + ',' + Math.round(z * 25) : null; if (key && memo.has(key)) return memo.get(key); const h = P ? bodyHeightAt(P, x, z) : null, y = h ? h.point.y : fy + FIELD[1]; if (key) memo.set(key, y); return y; };
  /** The height of the drape surface at (x, z): the patient's own surface plus the cloth's thickness, or the table top where there is no body (the same rule buildDrape lays the cloth by). */
  const dm = new Map(), drapeY = (x, z) => { x = Math.round(x * 100) / 100; z = Math.round(z * 100) / 100; const key = x + ',' + z; const G = T.hg; if (G && T.surfN > 0) { const fx = (x - G.x0) / G.dx, fz = (z - G.z0) / G.dz; if (fx >= 0 && fx <= G.nx && fz >= 0 && fz <= G.nz) { const i = Math.min(G.nx - 1, Math.floor(fx)), k = Math.min(G.nz - 1, Math.floor(fz)), u = fx - i, v = fz - k, h = G.H; return (h[k][i] * (1 - u) + h[k][i + 1] * u) * (1 - v) + (h[k + 1][i] * (1 - u) + h[k + 1][i + 1] * u) * v; } }      /* inside the grid: the very surface the cloth is drawn on */      /* 1 cm cells: the cloth falls away steeply at the patient's flank */ if (dm.has(key)) return dm.get(key); const h = T.P ? bodyHeightAt(T.P, x, z) : null, ax = Math.abs(x - T.table.x); let y = h ? h.point.y + 0.012 : T.table.y + 0.015; if (ax > 0.45) y = Math.min(y, T.table.y + 0.015 - (ax - 0.45) * 4); dm.set(key, y); return y; };
  T.drapeY = drapeY;
  const slotX = (id) => { if (TOOLS[id].owner === 'circ') return 0; const own = TOOL_IDS.filter((q) => TOOLS[q].owner === TOOLS[id].owner), i = own.indexOf(id); return (TOOLS[id].owner === 'surgeon' ? 0.3 - i * 0.037 : -0.15 - i * 0.037); };
  /** Build the tools, the tray and the ports (one mesh each, one shared material) and the world positions everything is measured from. */
  function buildProps(table, room, P) {
    const fy = table.y - 0.9, W = T.w, at = (a, dy = 0) => V(table.x + a[0], fy + a[1] + dy, table.z + a[2]);
    for (const k of ['umb', 'portL', 'portR']) { const a = ANCHORS[k], x = T.umbX + a[0], z = T.umbZ + a[2]; W[k] = V(x, skinAt(P, x, z, fy) + 0.012, z); }      // on the drape over the skin
    W.tray = at(ANCHORS.tray); W.tray.z += T.fz; W.tray.x = table.x + ANCHORS.tray[0]; W.monitor = at(ANCHORS.monitor); W.tower = at(ANCHORS.tower); W.handoff = V(table.x, W.umb.y + 0.2, table.z + 0.62); W.headP = V(table.x, fy + 1.08, table.z - 0.8); W.floor = fy; W.edge = { L: table.x + 0.45, R: table.x - 0.45 }; W.skin = W.umb.y;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 }), grp = new THREE.Group(); grp.name = 'team_props';
    const mk = (g, name) => { const m = new THREE.Mesh(g, mat); m.name = name; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; grp.add(m); return m; };
    mk(trayGeometry(W.tray, fy, table.z + 1.3), 'team_tray');
    // the back table and the supply pack on it (the circulating nurse opens the pack at prep): a table top on four legs, the pack (a base with three items showing) and its flap, hinged along the near edge
    { const bk = PLACES.circ.back, top = fy + 0.92; W.back = V(table.x + bk[0], fy, T.umbZ + bk[1]); W.pack = V(W.back.x, top + 0.04, W.back.z);
      mk(merge([boxP(0.56, 0.03, 0.46, W.back.x, top - 0.015, W.back.z, COL.steel), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => boxP(0.035, 0.9, 0.035, W.back.x + a * 0.25, fy + 0.45, W.back.z + b * 0.2, COL.steel))]), 'team_backtable'); T.backBlocks = [-0.05, 0.05].map((dx) => ({ x: W.back.x + dx, z: W.back.z, r: 0.23 })); for (const b of T.backBlocks) world.actors.push(b);
      mk(merge([boxP(0.3, 0.06, 0.22, W.pack.x, W.pack.y - 0.01, W.pack.z, [0.85, 0.88, 0.9]), boxP(0.07, 0.025, 0.06, W.pack.x - 0.07, W.pack.y + 0.032, W.pack.z - 0.03, COL.blue), boxP(0.06, 0.02, 0.05, W.pack.x + 0.02, W.pack.y + 0.03, W.pack.z + 0.04, COL.white), boxP(0.05, 0.02, 0.05, W.pack.x + 0.09, W.pack.y + 0.03, W.pack.z - 0.04, COL.pink)]), 'team_pack');
      const fl = merge([boxP(0.3, 0.008, 0.22, 0, 0.004, -0.11, [0.9, 0.92, 0.93])]); T.packFlap = mk(fl, 'team_pack_flap'); T.packFlap.position.set(W.pack.x, W.pack.y + 0.02, W.pack.z + 0.11); }
    // the laparoscopy monitor: a screen on a floor stand at the patient's right and foot-ward, across the table from the surgeon (who stands at the patient's left); a stand-in made in code
    { const mx = W.monitor.x, mz = W.monitor.z, sx = table.x + PLACES.surgeon.at[0] - mx, sz = T.umbZ + PLACES.surgeon.dz - mz, yaw = Math.atan2(sx, sz), nx = Math.sin(yaw), nz = Math.cos(yaw), my = W.monitor.y;
      mk(merge([cylY(0.25, fy, fy + 0.12, 12, COL.dark, mx, mz), cylY(0.025, fy + 0.12, my - 0.2, 8, COL.steel, mx, mz), boxP(0.62, 0.38, 0.04, mx, my, mz, COL.dark, 0, yaw, 0), boxP(0.55, 0.31, 0.01, mx + nx * 0.022, my, mz + nz * 0.022, [0.13, 0.25, 0.3], 0, yaw, 0)]), 'team_monitor'); T.monBlock = { x: mx, z: mz, r: 0.25 }; world.actors.push(T.monBlock); }
    T.tools = {}; for (const id of TOOL_IDS) { const d = TOOLS[id], m = mk(merge(d.parts()), 'team_tool_' + id); T.tools[id] = { id, def: d, mesh: m, holder: null, pos: V(), restGrip: V() }; const t = T.tools[id]; if (d.owner === 'circ') { t.restGrip.copy(W.pack).add(V(-0.1, 0.05, 0.1)); t.pos.copy(t.restGrip); continue; } t.restGrip.set(W.tray.x + slotX(id), W.tray.y + 0.026, W.tray.z - 0.17); t.pos.copy(t.restGrip); }
    T.ports = {}; const pg = portGeometry(); for (const k of ['umb', 'portL', 'portR']) { const m = mk(pg, 'team_port_' + k); m.position.copy(W[k]); m.visible = false; T.ports[k] = m; }
    world.patchDynamic([mat], T.drapeLight ||= world.newLight()); world.lightAt(T.drapeLight, table.clone().add(V(0, 0.3, 0.4)), room); mat.userData.room = room; mat.userData.envI = 0.4; world.dynMats.push(mat); T.propMat = mat;
    world.scene.add(grp); T.props = grp;
  }
  /** Build the drape over the patient's own surface and put it in the scene (lit like the rest). Called at the start of the case and, ONCE more, as soon as the patient's meshes are shown: at the start the
   *  patient is still hidden in the room and the surface (what the cloth lies on, and what a hand rests on) would be empty, which left the cloth flat at the table's height. */
  function mountDrape(P, table, room) {
    if (T.drape) { world.scene.remove(T.drape.grp); for (const m of T.mats) { const i = world.dynMats.indexOf(m); if (i >= 0) world.dynMats.splice(i, 1); } T.drape.drape.geometry.dispose(); T.drape.prep.geometry.dispose(); }
    const d = buildDrape(P, table), vis = T.drape ? T.drape.drape.visible : false, pvis = T.drape ? T.drape.prep.visible : false; T.drape = d; d.drape.visible = vis; d.prep.visible = pvis; world.scene.add(d.grp); const mats = [d.drape.material, d.prep.material]; world.patchDynamic(mats, T.drapeLight ||= world.newLight()); world.lightAt(T.drapeLight, table.clone().add(V(0, 0.3, 0.4)), room);
    for (const m of mats) { m.userData.room = room; m.userData.envI = 0.4; world.dynMats.push(m); } T.mats = mats; T.surfN = P._surf.length; dm.clear(); memo.clear();
  }
  /** Put the team in the room for a case. `table` is the table-top centre; `P` the patient's figure (already laid on the table). */
  T.begin = async function begin({ table, room, P, C }) {
    memo.clear(); dm.clear(); T.end(); const figs = T.pre || (await T.load()); if (!figs) return false; T.pre = null; T.loading = null; T.table.copy(table); T.room = room; T.C = C; T.P = P;
    // the field is THIS patient's umbilicus (sternal notch + UMB_BELOW_NOTCH toward the feet); the drape's head-end edge is just past the lowest ECG lead site
    T.umbZ = table.z + FIELD[2]; T.umbX = table.x; T.zTop = table.z + 0.15; T.landmark = 'fallback (no sternal notch)';
    if (P) { try { P.root.updateMatrixWorld(true); const n = P.lm && P.lm.sternalNotch; if (n) { const v = (n.isVector3 ? n : n.pos || n).clone(); P.root.localToWorld(v); T.notch = v.clone(); T.umbZ = v.z + UMB_BELOW_NOTCH; T.umbX = v.x; T.landmark = 'sternal notch + ' + UMB_BELOW_NOTCH + ' m'; }
      const st = bodySites(P, { heightM: 1.72 }), zs = ['ecgRA', 'ecgLA', 'ecgRL', 'ecgLL', 'ecgV'].map((k) => { const h = st.get(k); return h && h.pos ? h.pos.z : null; }).filter((q) => q != null); T.zTop = zs.length ? Math.max(...zs) + DRAPE.margin : T.umbZ - 0.1; } catch (e) { console.warn('team landmarks', e); } }
    T.fz = T.umbZ - table.z;
    for (const f of figs) { const dx = PLACES[f.role].at[0], dz = T.fz + PLACES[f.role].dz; f.root.position.set(table.x + dx, table.y - 0.9, table.z + dz); f.home = f.root.position.clone();
      const aim = PLACES[f.role].aim || [0, 0]; f.root.rotation.y = Math.atan2(table.x + aim[0] - f.root.position.x, table.z + T.fz + aim[1] - f.root.position.z);
      f.yaw0 = f.root.rotation.y; f.started = false; f.back = 0; f.lean = 0; f.speakUntil = 0; f.step = null; f.slide = 0; f.yawErr = 0; f.walking = false; f.footErr = 0; f.mode = 'wait'; f.sway = 0;
      for (const s of ['L', 'R']) { const h = f.hand[s]; h.carry = null; h.want = null; h.set = false; h.serving = null; h.chase = 0; h.qs = null; h.tilt = null; h.amt.fill(0); }
      f.lit = world.place(f.root, { at: f.root.position.clone().add(V(0, 0.9, 0)), room, envI: 0.45, shadow: false }); f.placed = true; f.root.updateMatrixWorld(true);
      for (const n of NAMES) if (f.bones[n]) f.bones[n].quaternion.copy(f.rest[n]); f.root.updateMatrixWorld(true);
      for (const s of ['L', 'R']) { const fo = f.legs[s].ha; fo.getWorldPosition(f.foot[s]); f.footLocal[s].copy(f.foot[s]); f.root.worldToLocal(f.footLocal[s]); fo.getWorldQuaternion(Q1); f.root.getWorldQuaternion(Q2).invert(); f.footQ[s].copy(Q2.multiply(Q1)); }
      f.blocks = [{ x: 0, z: 0, r: 0.22 }, { x: 0, z: 0, r: 0.2 }]; for (const b of f.blocks) world.actors.push(b); syncBlocks(f); }      /* a person is a pair of circles in the floor map (js/institute.js actors): trunk, and the chest leaning toward the field; engineering assumption, sized to the figure's visible footprint, checked by tools/movement_check.py */
    T.figs = figs; T.fieldW.set(T.umbX, table.y - 0.9 + FIELD[1], T.umbZ); T.hands = figs.flatMap((f) => ['L', 'R'].map((s) => { const h = f.hand[s]; h.fig = f; h.side = s; return h; })); T.req = []; T.forced = 0;
    if (P) mountDrape(P, table, room);
    buildProps(table, room, P);
    { const c = T.figs.find((q) => q.role === 'circ'), cb = T.tools.clipboard; if (c && cb) { cb.holder = c.hand.L; c.hand.L.carry = 'clipboard'; } }      /* the circulating nurse has her count sheet in her left hand from the start */
    // the tray's post is a thing in the floor map too (a circle at the post), so a walker does not step through it
    T.postBlock = { x: table.x, z: table.z + 1.3, r: 0.12 }; world.actors.push(T.postBlock);
    T.rebuilt = false; T.on = true; T.ready = true; T.lines = C && C.surgery ? C.surgery.lines.length : 0; T.speaker = null; T.phase = 'waiting'; T.mode = 'wait'; T.forced = 0; return true;
  };
  /** Put a figure's two floor circles where its body is now: one at the root, one 0.2 m ahead of it (the direction it faces). */
  function syncBlocks(f) { if (!f.blocks) return; const r = f.root, sx = Math.sin(r.rotation.y), cz = Math.cos(r.rotation.y); f.blocks[0].x = r.position.x; f.blocks[0].z = r.position.z; f.blocks[1].x = r.position.x + sx * 0.2; f.blocks[1].z = r.position.z + cz * 0.2; }
  T.end = function end() {
    for (const f of T.figs) { if (f.blocks) { for (const b of f.blocks) { const i = world.actors.indexOf(b); if (i >= 0) world.actors.splice(i, 1); } f.blocks = null; } try { world.unplace(f.root); } catch (e) { /* gone already */ } }
    if (T.postBlock) { const i = world.actors.indexOf(T.postBlock); if (i >= 0) world.actors.splice(i, 1); T.postBlock = null; }
    if (T.backBlocks) { for (const b of T.backBlocks) { const i = world.actors.indexOf(b); if (i >= 0) world.actors.splice(i, 1); } T.backBlocks = null; }
    if (T.monBlock) { const i = world.actors.indexOf(T.monBlock); if (i >= 0) world.actors.splice(i, 1); T.monBlock = null; }
    if (T.drape) { world.scene.remove(T.drape.grp); for (const m of T.mats) { const i = world.dynMats.indexOf(m); if (i >= 0) world.dynMats.splice(i, 1); } T.drape.drape.geometry.dispose(); T.drape.prep.geometry.dispose(); T.drape = null; }
    if (T.props) { world.scene.remove(T.props); T.props.traverse((o) => { if (o.isMesh && o.geometry && o.name !== 'team_port_portL' && o.name !== 'team_port_portR') o.geometry.dispose(); }); const i = world.dynMats.indexOf(T.propMat); if (i >= 0) world.dynMats.splice(i, 1); T.props = null; T.tools = {}; T.ports = {}; }
    T.figs = []; T.hands = []; T.req = []; T.on = false; T.ready = false; T.C = null; T.P = null;
  };

  // ---------------------------------------------------------------- what a hand is asked to do this frame
  let arm0 = null; const lat = V(), tw = V(), toFig = V(), dirU = V(), tipP = V(), pt = V(), goalV = V(), shP = V(), fwd = V();
  const FIELD_ANCH = ['umb', 'umbHigh', 'umbSide', 'portL', 'portR', 'edgeL', 'edgeR', 'handoff'];
  const slotGrip = (id, out) => out.copy(T.tools[id].restGrip);
  /** Offsets the named stroke gives the point being worked at: a small movement, never random; `u` is seconds into the phase, `m` motion time. */
  function stroke(kind, u, m, phi, sd, out) {
    out.set(0, 0, 0); let pen = 0;
    switch (kind) {
      case 'circle': out.set(Math.cos(m * 2.1) * 0.07, 0, Math.sin(m * 2.1) * 0.07); break;      // skin prep: wide circles over the field
      case 'cut': { const k = clamp((u - 3) / 10, 0, 1); out.set((k - 0.5) * 0.034, 0, Math.sin(m * 9) * 0.0015); break; }      // one short pass along the skin, from the learner's left to right
      case 'push': pen = 0.025 * (0.5 + 0.5 * Math.sin(m * 1.1 + phi)); break;      // the trocar goes in and out a little as it is turned
      case 'work': out.set(Math.sin(m * 1.3 + phi + sd) * 0.012, 0, Math.sin(m * 0.9 + phi * 2) * 0.012); pen = 0.008 * Math.sin(m * 1.7 + phi); break;
      case 'steady': out.set(Math.sin(m * 1.1 + phi) * 0.004, 0, Math.sin(m * 0.8 + phi * 2) * 0.004); break;
      case 'stitch': out.set(Math.cos(m * 1.6) * 0.02, 0, Math.sin(m * 1.6) * 0.012); pen = 0.01 * Math.sin(m * 3.2); break;
      case 'smooth': out.set(Math.sin(m * 0.8 + sd) * 0.1, 0, Math.sin(m * 0.5) * 0.04); break;
      case 'write': out.set(Math.sin(m * 2.3) * 0.012, 0, Math.sin(m * 1.7 + phi) * 0.01); break;      // a pen on the count sheet: small strokes
      case 'open': out.set(0, 0.03 + 0.03 * Math.sin(m * 1.2), 0); break;
      default: break;
    } return pen;
  }
  /** The world point an anchor name stands for, written into `out`; `f`/`sd` for the ones that depend on who is working. */
  function anchorPt(name, f, sd, u, out) {
    const W = T.w; root3(f, lat);      // the figure's left in world
    switch (name) {
      case 'umb': case 'umbHigh': return out.copy(W.umb);
      case 'portL': case 'portR': return out.copy(W[name]);
      case 'umbSide': toFig.copy(f.root.position).sub(W.umb); toFig.y = 0; toFig.normalize(); return out.copy(W.umb).addScaledVector(toFig, 0.075);
      default: return out.copy(W.umb);
    }
  }
  const root3 = (f, out) => out.set(1, 0, 0).transformDirection(f.root.matrixWorld);
  /** Decide where the hand's grip goes (hs.goal), which tool it wants and where that tool's tip is aimed (hs.tip); runs for every hand before any figure is posed. */
  function planHand(f, s, act, u, m, speedK) {
    const hs = f.hand[s], sd = s === 'L' ? 1 : -1, [where, tool] = act[s], root = f.root, W = T.w; hs.want = tool; hs.where = where; hs.tip = null; hs.how = 'go'; hs.mode = 'free'; const out = hs.goal ||= V(); if (!hs.carry) hs.tilt = null;
    root3(f, lat);
    // carrying something the act no longer asks for: lay it back on the tray; wanting one that is not in hand: go and take it
    if (hs.carry && hs.carry !== tool) { slotGrip(hs.carry, out); out.y += 0.03; hs.how = 'putdown'; return; }
    if (tool && hs.carry !== tool) { const tl = T.tools[tool]; if (tl.holder && tl.holder !== hs) { out.copy(tl.pos); hs.how = 'chase'; return; } slotGrip(tool, out); out.y += 0.03; hs.how = 'pick'; return; }
    switch (where) {
      case 'chest': hs.mode = 'chest'; out.set(sd * 0.12, 1.3 + Math.sin(m * 0.7 + f.phi + sd) * 0.006, 0.3); root.localToWorld(out); return;
      case 'chart': out.set(sd * 0.1, 1.0 + Math.sin(m * 0.9 + sd) * 0.012, 0.25 + Math.sin(m * 0.6 + f.phi) * 0.015); root.localToWorld(out);
        if (hs.carry === 'clipboard') { root.getWorldQuaternion(Q3); fwd.set(0, 0, 1).applyQuaternion(Q3); fwd.y = 0; fwd.normalize(); out.addScaledVector(fwd, 0.03); hs.tip = (hs.tip || V()).copy(out).addScaledVector(dirU.copy(fwd).multiplyScalar(0.3).addScaledVector(UP, 0.95).normalize(), TOOLS.clipboard.TL); }
        else if (hs.carry === 'pen') { const cb = T.tools.clipboard; stroke(act.stroke, u, m, f.phi, sd, tw); tipP.set(-1, 0, 0).applyQuaternion(cb.mesh.quaternion).multiplyScalar(0.115).add(cb.pos).addScaledVector(cb.dir, 0.12 + tw.z * 2).addScaledVector(goalV.set(0, 1, 0).applyQuaternion(cb.mesh.quaternion), 0.008); tipP.x += tw.x; root.getWorldQuaternion(Q3); fwd.set(0, 0, 1).applyQuaternion(Q3); fwd.y = 0; fwd.normalize();
          dirU.copy(fwd).multiplyScalar(-0.55).addScaledVector(UP, 0.55).addScaledVector(lat, -sd * 0.35).normalize(); hs.tip = (hs.tip || V()).copy(tipP); out.copy(tipP).addScaledVector(dirU, TOOLS.pen.TL); }
        return;
      case 'pack': hs.mode = 'free'; stroke(act.stroke, u, m, f.phi, sd, tw); out.set(W.pack.x + sd * 0.05, W.pack.y + 0.06 + tw.y, W.pack.z - 0.04 - tw.y); return;
      case 'tray': if (tool) { slotGrip(tool, out); out.y += 0.04; hs.arm = f.arms[s]; hs.arm.sh.getWorldPosition(shP); root.getWorldQuaternion(Q3); fwd.set(0, 0, 1).applyQuaternion(Q3); fwd.y = 0; fwd.normalize(); goalV.copy(shP).addScaledVector(fwd, 0.36).addScaledVector(lat, -sd * 0.04); goalV.y -= 0.2; if (hs.carry) out.lerp(goalV, 0.75); return; }      /* a tool held 'at the tray' is carried in front of the body, near the tray */ out.copy(W.tray); out.x += Math.sign(PLACES[f.role].at[0]) * 0.26 + sd * 0.02; out.z += sd * 0.07 + Math.sin(m * 0.8 + f.phi) * 0.03; out.y += 0.08; return;
      case 'handoff': toFig.copy(root.position).sub(W.handoff); toFig.y = 0; toFig.normalize(); out.copy(W.handoff).addScaledVector(toFig, 0.06); return;
      case 'tower': out.copy(W.tower).addScaledVector(lat, sd * 0.03); out.y += Math.sin(m * 1.1 + sd) * 0.01; return;
      case 'edgeL': case 'edgeR': { hs.mode = 'drape'; const k = clamp((u - 3) / 20, 0, 1), zc = T.umbZ + 0.55 - 0.75 * k * k * (3 - 2 * k), x0 = W.edge[where === 'edgeL' ? 'L' : 'R']; out.set(x0 + (where === 'edgeL' ? -1 : 1) * 0.02, 0, zc).addScaledVector(lat, sd * 0.12);
        if (act.stroke === 'smooth' && u > 23) { stroke('smooth', u, m, f.phi, sd, pt); out.x += pt.x * 0.5; out.z += pt.z * 1.5; } out.y = drapeY(out.x, out.z) + 0.005; return; }
      default: break;
    }
    // a point on the field: with a tool, the tool's tip is aimed there; without one, the hand rests beside it on the drape
    anchorPt(where, f, sd, u, pt); const pen0 = hs.carry ? TOOLS[hs.carry].pen : 0, sk = stroke(act.stroke, u, m, f.phi, sd, tw);
    if (act.stroke === 'smooth') { toFig.copy(root.position).sub(pt); toFig.y = 0; toFig.normalize(); const a = tw.x, b = tw.z; tw.copy(lat).multiplyScalar(a * 0.7).addScaledVector(toFig, b * 0.6); }      // smoothing the cloth: along the field's edge, a little toward and away
    if (!hs.carry) { hs.mode = 'drape'; arm0 = f.arms[s]; arm0.sh.getWorldPosition(shP); pt.add(tw); out.copy(pt).addScaledVector(lat, sd * 0.05);      // a hand with no tool rests on the drape: at the field if the arm comfortably reaches it (within about 0.6 m of the shoulder, and never more than 0.33 m from the field), otherwise on the way toward the figure
      const ox = out.x, oz = out.z, dAt = (t) => { const x = ox + (shP.x - ox) * t, z = oz + (shP.z - oz) * t; return V(x, drapeY(x, z), z).distanceTo(shP); }; let t = 0;
      if (dAt(0) > REST_REACH) { let lo = 0, hi = 0.9, bd = dAt(0.9); for (let k = 1; k <= 24; k++) { const tk = k / 24 * 0.9, dk = dAt(tk); if (dk <= REST_REACH) { hi = tk; break; } if (dk < bd) { bd = dk; hi = tk; } lo = tk; } const dl = dAt(lo), dh = dAt(hi); t = dh >= REST_REACH || dl === dh ? hi : lo + (hi - lo) * (dl - REST_REACH) / (dl - dh); t = Math.min(t, 0.32 / (Math.hypot(shP.x - ox, shP.z - oz) || 1)); }      /* the first point along the way where the arm comfortably reaches, found by interpolation so it moves smoothly as the shoulder moves */
      out.x = ox + (shP.x - ox) * t; out.z = oz + (shP.z - oz) * t; out.y = drapeY(out.x, out.z); return; }
    // The grip is placed where a bent arm holds it: from the shoulder, about 0.44 m ahead, 0.12 m below it and a little toward the body's middle (that is an elbow of about 90 to 100
    // degrees with the upper arm hanging 30 to 40 degrees forward). The tool then lies on the line from the port (or the skin point) to that place, which sets how steeply it leans
    // and, for a tool through a port, how deep it goes in (between the tool's own limits). A tool that does not go through a port keeps its length: the hand is TL from the tip.
    const d = TOOLS[hs.carry], arm = f.arms[s]; arm.sh.getWorldPosition(shP); pt.add(tw); root.getWorldQuaternion(Q3); fwd.set(0, 0, 1).applyQuaternion(Q3); fwd.y = 0; fwd.normalize();
    goalV.copy(shP).addScaledVector(fwd, d.F || 0.38).addScaledVector(lat, -sd * (d.I === undefined ? 0.04 : d.I)); goalV.y -= (d.D === undefined ? 0.18 : d.D);
    dirU.copy(goalV).sub(pt); const dist = dirU.length() || 1; dirU.divideScalar(dist); if (dirU.y < 0.25) { dirU.y = 0.25; dirU.normalize(); }
    const sIn = d.pen > 0 ? clamp(dist, d.sMin || d.TL - d.pen - 0.08, d.TL - 0.04) - sk : d.TL, pen = d.TL - sIn;
    hs.tilt = Math.acos(clamp(dirU.y, -1, 1)); tipP.copy(pt).addScaledVector(dirU, -pen); hs.tip = (hs.tip || V()).copy(tipP); out.copy(pt).addScaledVector(dirU, sIn);
  }
  const REST_REACH = 0.5;      // engineering assumption: a hand resting on the cloth is held where the arm keeps a relaxed bend (elbow about 125 degrees), not at the limit of its reach
  const FOLD = V(), LOOKP = V();
  /** Where a named thing to look at is, in the world. */
  function lookPoint(f, name, m) {
    const W = T.w;
    if (name === 'idle') { const seq = { surgeon: ['patient', 'field', 'anaes', 'field'], scrub: ['tray', 'field', 'patient'], circ: ['patient', 'anaes', 'tray', 'monitor'] }[f.role]; name = seq[Math.floor((m + f.phi * 3) / 6.5) % seq.length]; }
    f.lookName = name;
    switch (name) {
      case 'anaes': return T.anaes; case 'tower': return W.tower; case 'pack': return W.pack; case 'monitor': return W.monitor; case 'tray': return W.tray; case 'patient': return W.headP;
      case 'scrub': case 'surgeon': { const o = T.figs.find((q) => q.role === name); return o ? o.bones.Head.getWorldPosition(LOOKP) : T.fieldW; }
      default: return T.fieldW;
    }
  }
  const gaze = V(), want = V(), up = V(0, 1, 0), axL = V(), pole = V(), fwdW = V();
  /** Legs: both feet are planted in the world and the legs are solved to them; a foot moves only when it steps. Standing: a foot steps when it is more than 7 cm from where the body wants it.
   *  Walking (the figure's home is moving or it is turning): steps are quicker (0.32 s), start at 5 cm, ALTERNATE (the foot that stepped last waits for the other: it steps again only
   *  when it lags 1.6 times as far), land a little ahead along the direction of travel, and the hips are lowered 6 cm so the planted leg does not have to stretch (a planted foot must not slide). */
  function legs(f, dtE, sk) {
    const root = f.root; root.updateMatrixWorld(true); root.getWorldQuaternion(Q3); const dr = f.drop;
    for (const s of ['L', 'R']) { const want = root.localToWorld(f.footLocal[s].clone()); want.y += dr; if (!f.step && !f.started) f.foot[s].copy(want); f.want = f.want || {}; f.want[s] = want; }
    if (!f.step) { const trig = f.walking ? 0.05 : 0.07; let pick = null, pe = 0; for (const s of ['L', 'R']) { const w = f.want[s], e = Math.hypot(w.x - f.foot[s].x, w.z - f.foot[s].z), thr = f.walking && s === f.lastStep ? trig * 1.6 : trig; if (e > thr && e > pe) { pick = s; pe = e; } }
      if (pick) f.step = { s: pick, from: f.foot[pick].clone(), t: 0, walk: !!f.walking }; }
    if (f.step) { const st = f.step, s = st.s, to = root.localToWorld(f.footLocal[s].clone()); to.y += dr; if (st.walk && f.vel) to.x += f.vel.x * 0.16, to.z += f.vel.z * 0.16; st.t = Math.min(1, st.t + dtE * sk / (st.walk ? 0.32 : 0.5)); const e = st.t * st.t * (3 - 2 * st.t); f.foot[s].lerpVectors(st.from, to, e); f.foot[s].y += (st.walk ? 0.05 : 0.07) * Math.sin(Math.PI * st.t); if (st.t >= 1) { f.lastStep = s; f.step = null; } }
    fwdW.set(0, 0, 1).applyQuaternion(Q3);
    for (const s of ['L', 'R']) { reach(f.legs[s], f.foot[s], fwdW); const fo = f.legs[s].ha; Q2.copy(Q3).multiply(f.footQ[s]); fo.parent.getWorldQuaternion(Q1).invert(); fo.quaternion.copy(Q1.multiply(Q2)); fo.updateMatrixWorld(true);
      fo.getWorldPosition(A_); const e = A_.distanceTo(f.foot[s]); f.footErr = Math.max(f.footErr || 0, e); }
  }
  /** What the figure does this frame: pose it (bones only; tools are placed afterwards, once every hand has been solved). */
  function poseFig(f, dtE, dts, m, act, hold, ph, speaking, stepBack) {
    const root = f.root, k = ease(dts, 4.5);
    f.mode = hold ? 'hold' : 'work'; f.act = act; root.updateMatrixWorld(true);
    const spots = PLACES[f.role].spots; if (spots) { const sp = spots[act.at || 'A'], tx = T.table.x + sp[0], tz = T.umbZ + sp[1], dx = tx - f.home.x, dz = tz - f.home.z, dd = Math.hypot(dx, dz); f.spot = act.at || 'A'; const hx0 = f.home.x, hz0 = f.home.z; if (dd > 1e-4) { const stp = Math.min(dd, 0.25 * dts); f.home.x += dx / dd * stp; f.home.z += dz / dd * stp; } (f.vel ||= V()).set(dtE > 1e-6 ? (f.home.x - hx0) / dtE : 0, 0, dtE > 1e-6 ? (f.home.z - hz0) / dtE : 0); f.walking = dd > 0.01 || Math.abs(f.yawErr || 0) > 0.05;
      const at = sp.aimAt || (act.at === 'C' ? [T.w.back.x, T.w.back.z] : act.at === 'B' ? [T.table.x + 1.83, T.table.z + 0.37] : [T.table.x + PLACES[f.role].aim[0], T.umbZ + PLACES[f.role].aim[1]]), want = Math.atan2(at[0] - f.home.x, at[1] - f.home.z); let dy = want - f.yaw0; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); f.yawErr = dy; f.yaw0 += clamp(dy, -0.7 * dts, 0.7 * dts); }
    // ---- stance: lean toward the work, breathe, shift weight a little, step back when told (the legs keep the feet planted)
    const w = (a) => FIELD_ANCH.includes(a), working = w(act.L[0]) || w(act.R[0]);
    const toTray = f.hand.L.how !== 'go' || f.hand.R.how !== 'go' || act.L[0] === 'tray' || act.R[0] === 'tray' || act.R[0] === 'pack', restOn = ['L', 'R'].some((q) => FIELD_ANCH.includes(act[q][0]) && !act[q][1]), leanWant = stepBack ? -0.02 : working ? (restOn ? 0.36 : act.look === 'monitor' ? 0.2 : 0.24) : toTray ? 0.26 : 0.05;      // a little lean toward the field: 11 to 14 degrees
    f.lean += (leanWant - f.lean) * k; f.back += ((stepBack ? 0.4 : 0) - f.back) * ease(dts, 0.9);
    f.sway += ((0.012 * Math.sin(m * 0.35 + f.phi)) - f.sway) * ease(dts, 2); root.rotation.y = f.yaw0;
    const fw = V(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)), lf = V(fw.z, 0, -fw.x);
    root.position.copy(f.home).addScaledVector(fw, -f.back).addScaledVector(lf, f.sway); f.drop += ((f.walking ? 0.06 : DROP) - f.drop) * ease(dts, 5); root.position.y = f.home.y - f.drop; root.updateMatrixWorld(true);
    for (const n of NAMES) if (f.bones[n]) f.bones[n].quaternion.copy(f.rest[n]);
    root.updateMatrixWorld(true);
    axL.set(1, 0, 0).transformDirection(root.matrixWorld);      // the figure's left: leaning forward is a turn about it
    const breathe = 0.012 * Math.sin(m * 1.5 + f.phi);
    for (const [n, w] of [['Spine', 0.7], ['Spine1', 0.2], ['Spine2', 0.1]]) spin(f.bones[n], axL, (f.lean + breathe) * w);      // the lean is taken low in the back (the rig's lowest spine bone is 12 cm above the hips)
    spin(f.bones.Spine1, up, 0.03 * Math.sin(m * 0.45 + f.phi));
    legs(f, dtE, dts / Math.max(dtE, 1e-6) || 1);      /* after the lean: in this rig the hips hang from the spine, so leaning moves them, and the feet must be solved to their plants last */
    // ---- head: toward what the act says (the anaesthetist while speaking)
    const lp = speaking ? T.anaes : lookPoint(f, act.look, m); gaze.copy(lp); f.gaze.lerp(gaze, ease(dts, speaking ? 7 : 3));
    const hb = f.bones.Head, nb = f.bones.Neck; hb.getWorldPosition(A_); want.copy(f.gaze).sub(A_);
    const fl = want.clone().applyQuaternion(root.getWorldQuaternion(Q1).invert()), yaw = clamp(Math.atan2(fl.x, fl.z), -1.05, 1.05), pitch = clamp(-Math.atan2(fl.y, Math.hypot(fl.x, fl.z)), -0.5, 0.75);
    root.getWorldQuaternion(Q2); want.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(Q2).add(A_);      // the gaze, limited to what a neck does, as a point
    // the clavicles are the NECK's children in this rig: turning the neck would turn the shoulders with it. They are set back to where the torso (Spine2) holds them, in orientation and in position.
    for (const sd of ['L', 'R']) f.clavRest[sd].held = null; CQ2.copy(f.bones.Spine2.getWorldQuaternion(CQ1)).multiply(f.rest.Neck);      // the neck's world orientation as it would be at rest
    aimLook(nb, want, 0.45); aimLook(hb, want, 0.75); nb.getWorldQuaternion(CQ1).invert(); CQ1.multiply(CQ2);      // CQ1: undoes the neck's own turn
    for (const sd of ['L', 'R']) { const cb = f.bones[sd + ' Clavicle'], cr = f.clavRest[sd]; cb.position.copy(cr.pos).applyQuaternion(CQ1); cb.quaternion.copy(CQ1).multiply(cr.q); cb.updateMatrixWorld(true); }
    // ---- hands: each grip point (the palm's working centre, standing out from the palm by the handle's radius when a tool is held) goes to its goal, eased; the arm follows by two-bone IK
    //      (elbows pointing down and a little out), the wrist is turned so that the knuckle line lies along the handle, and the fingers close until the fingertips touch it
    pole.set(0, -1, 0); for (const s of [1, -1]) { const side = s > 0 ? 'L' : 'R'; pole.set(s * 0.08, -1, -0.12).transformDirection(root.matrixWorld); poseHand(f, side, s, f.hand[side], f.arms[side], f.rig[side], dts, m, working); }
    f.started = true;
    root.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- the hand
  const hE = V(), hW = V(), hF = V(), hD = V(), hN = V(), hA = V(), hG = V(), hT = V(), hP = V(), hNrm = V(), hTA = V(), hTB = V();
  const RELAX = { tool: 0, chest: 0.34, drape: 0.14, free: 0.22 }, TOOL_C = 0.025, FREE_C = 0.016;
  /** Distance from point `p` to the infinite line (a, unit direction u). */
  const lineDist = (p, a, u) => { hP.copy(p).sub(a); return hP.addScaledVector(u, -hP.dot(u)).length(); };
  const HZ = [-0.06, 0.05], hzOf = (t) => t.hz || HZ, segDist = (p, a, u, z) => { hP.copy(p).sub(a); const k = clamp(hP.dot(u), z[0], z[1]); return hP.addScaledVector(u, -k).length(); };      // distance from p to the handle: the axis from z[0] to z[1] (grip-relative) along u
  function applyCurl(rig, i, amt, sw = 0) { const F = rig.fingers[i]; for (let j = 0; j < 3; j++) { Q1.setFromAxisAngle(F.axes[j], amt * F.w[j]); F.bones[j].quaternion.copy(F.rest[j]); if (j === 0 && sw) { Q2.setFromAxisAngle(F.abd, sw); F.bones[0].quaternion.multiply(Q2); } F.bones[j].quaternion.multiply(Q1); } F.bones[0].updateMatrixWorld(true); }      // sw: a swing of the finger's base about the palm normal (spreading or closing the fingers), used to bring a fingertip onto the handle
  // THE THUMB: from the rest pose each frame, its three bones are turned (cyclic coordinate descent, a few passes, each bone limited to about 90 degrees from its rest) until the fingertip
  // stands on the handle's surface on the side OPPOSITE the four fingertips (the mean of their directions from the handle's axis, reversed), at the thumb's own axial place. The old way (curling
  // each thumb bone about an axis toward the handle's line) left the thumb 4 to 5 cm off.
  const TQa = new THREE.Quaternion(), TQb = new THREE.Quaternion(), tA = V(), tB = V(), tC = V(), tT = V(), tM = V(), TLIM = [1.6, 1.5, 1.5];
  function thumbGrip(rig, a, u, z, hr) {
    const F = rig.fingers[0], B = F.bones; tM.set(0, 0, 0);
    for (let i = 1; i <= 4; i++) { const Fi = rig.fingers[i]; Fi.bones[2].localToWorld(tA.copy(Fi.tip)); tB.copy(tA).sub(a); tB.addScaledVector(u, -clamp(tB.dot(u), z[0], z[1])); if (tB.lengthSq() > 1e-10) tM.add(tB.normalize()); }
    B[0].getWorldPosition(tA); tB.copy(tA).sub(a); const k = clamp(tB.dot(u), z[0] + 0.012, z[1] - 0.012);
    tM.addScaledVector(u, -tM.dot(u)); if (tM.lengthSq() < 1e-8) tM.copy(tB).addScaledVector(u, -tB.dot(u)); tM.normalize().negate();
    const dir0 = tM.clone(), best = { err: 1e9, q: [null, null, null] };
    for (const ang of [0, 0.7, -0.7, 1.4, -1.4]) {      // the opposite side first; then turned about the handle's axis up to 80 degrees either way (still at least 90 degrees from the fingers' side): the first that reaches within 3 mm is taken, else the best
      tM.copy(dir0).applyAxisAngle(u, ang); tT.copy(a).addScaledVector(u, k).addScaledVector(tM, hr + 0.002);
      for (let j = 0; j < 3; j++) B[j].quaternion.copy(F.rest[j]); B[0].updateMatrixWorld(true);
      for (let it = 0; it < 10; it++) for (let j = 2; j >= 0; j--) {
        B[j].getWorldPosition(tA); B[2].localToWorld(tC.copy(F.tip)); tB.copy(tC).sub(tA); tC.copy(tT).sub(tA); if (tB.lengthSq() < 1e-10 || tC.lengthSq() < 1e-10) continue;
        TQa.setFromUnitVectors(tB.normalize(), tC.normalize()); TQb.identity().slerp(TQa, 0.8); B[j].getWorldQuaternion(TQa).premultiply(TQb); B[j].parent.getWorldQuaternion(TQb).invert(); B[j].quaternion.copy(TQb.multiply(TQa));
        const an = 2 * Math.acos(clamp(Math.abs(B[j].quaternion.dot(F.rest[j])), 0, 1)); if (an > TLIM[j]) B[j].quaternion.copy(F.rest[j]).slerp(B[j].quaternion, TLIM[j] / an);
        B[j].updateMatrixWorld(true); }
      B[2].localToWorld(tC.copy(F.tip)); const err = tC.distanceTo(tT); if (err < best.err) { best.err = err; for (let j = 0; j < 3; j++) best.q[j] = B[j].quaternion.clone(); } if (err < 0.003) break; }
    for (let j = 0; j < 3; j++) B[j].quaternion.copy(best.q[j]); B[0].updateMatrixWorld(true);
  }
  function poseHand(f, side, sd, hs, arm, rig, dts, m, working) {
    const root = f.root, carrying = !!hs.carry, mode = carrying ? 'tool' : hs.mode;
    if (!hs.set) { hs.tgt.copy(hs.goal); hs.set = true; } else hs.tgt.lerp(hs.goal, ease(dts, 9));
    if (mode === 'drape' && hs.how === 'go') hs.tgt.y = Math.max(drapeY(hs.tgt.x, hs.tgt.z), Math.min(hs.tgt.y, drapeY(hs.tgt.x, hs.tgt.z) + 0.0));      // a hand on the cloth stays on the cloth wherever it is on its way: the height follows the surface under it
    arm.el.getWorldPosition(hE); arm.ha.getWorldPosition(hW); hF.copy(hW).sub(hE); if (hF.lengthSq() < 1e-6) hF.set(0, 0, 1); hF.normalize();
    // 1. the palm frame wanted: d (fingers) and n (palm normal), by what the hand is doing
    root.getWorldQuaternion(Q3); lat.set(1, 0, 0).applyQuaternion(Q3);
    if (mode === 'tool') {
      if (hs.tip) hTA.copy(hs.tip).sub(hs.tgt); else hTA.set(Math.sin(root.rotation.y) * 0.6, -0.8, Math.cos(root.rotation.y) * 0.6); hTA.normalize();      // the tool's axis, grip to tip
      hD.copy(hF).addScaledVector(hTA, -hF.dot(hTA)); if (hD.lengthSq() < 0.04) hD.copy(lat).multiplyScalar(-sd).addScaledVector(hTA, 0); hD.normalize();      // fingers lie along the forearm (a straight wrist), square to the handle
      hN.crossVectors(hTA, hD); const sg = hN.y > 0 ? -1 : 1; if (!hs.sig) hs.sig = sg; else if (sg !== hs.sig && Math.abs(hN.y) > 0.25) hs.sig = sg; hN.multiplyScalar(hs.sig);      // palm toward the handle from above
    } else if (mode === 'drape') {
      const x = hs.tgt.x, z = hs.tgt.z, e = 0.04, gx = (drapeY(x + e, z) - drapeY(x - e, z)) / (2 * e), gz = (drapeY(x, z + e) - drapeY(x, z - e)) / (2 * e); hNrm.set(-gx, 1, -gz).normalize();      // the drape's surface normal here
      hN.copy(hNrm).negate(); arm.sh.getWorldPosition(hW); hD.set(hs.tgt.x - hW.x, 0, hs.tgt.z - hW.z); if (hD.lengthSq() < 1e-4) hD.set(0, 0, 1).applyQuaternion(Q3); hD.addScaledVector(hN, -hD.dot(hN)).normalize();      // fingers point away from the body, along the cloth
    } else if (mode === 'chest') {
      hD.set(0, 0, 1).applyQuaternion(Q3).multiplyScalar(0.55); hD.y = 0.85; hD.normalize(); hN.copy(lat).multiplyScalar(-sd); hN.addScaledVector(hD, -hN.dot(hD)).normalize();      // palms face each other, fingers up and a little forward
    } else { hN.set(0, -1, 0); arm.sh.getWorldPosition(hW); hD.set(hs.tgt.x - hW.x, 0, hs.tgt.z - hW.z); if (hD.lengthSq() < 1e-4) hD.set(0, 0, 1).applyQuaternion(Q3); hD.normalize(); }
    hA.crossVectors(hD, hN).normalize(); hN.crossVectors(hA, hD).normalize();
    MB1.makeBasis(hD, hN, hA); MB2.makeBasis(rig.dL, rig.nL, rig.aL).transpose(); MQ2.setFromRotationMatrix(MB1.multiply(MB2));
    if (!hs.qs) hs.qs = MQ2.clone(); else hs.qs.slerp(MQ2, ease(dts, 10));
    // 2. the wrist goes where it puts the grip point on the goal; the arm is solved to it
    const c = carrying ? 0.014 + Math.max(0.0105, TOOLS[hs.carry].hr || 0.011) : FREE_C;      /* the handle's axis stands out from the palm by the handle's own radius plus 14 mm (the glove and the pad) */ hG.copy(rig.palmL).addScaledVector(rig.nL, c).applyQuaternion(hs.qs);
    hT.copy(hs.tgt).sub(hG); reach(arm, hT, pole);
    // 3. the hand takes the wanted world orientation, and the fingers
    arm.ha.parent.getWorldQuaternion(Q3).invert(); arm.ha.quaternion.copy(Q3.multiply(hs.qs)); arm.ha.updateMatrixWorld(true);
    arm.ha.getWorldPosition(hW); hG.copy(rig.palmL).addScaledVector(rig.nL, c).applyQuaternion(hs.qs).add(hW); hs.grip.copy(hG); if (hs.tip) hTB.copy(hs.tip).sub(hG).normalize(); else hTB.copy(hTA);      // the tool's axis as it will be drawn (grip to tip): the fingers close on THIS, not on the axis the hand was turned to a frame ago

    if (!hs.abd) hs.abd = [0, 0, 0, 0, 0]; if (!hs.stuck) hs.stuck = [0, 0, 0, 0, 0];
    for (let i = carrying ? 1 : 0; i <= 4; i++) { let a = hs.amt[i];
      if (carrying) { const t = TOOLS[hs.carry], z = hzOf(t), want = (t.hr || t.r || 0.011) + 0.002, F = rig.fingers[i], err = (sw) => { applyCurl(rig, i, a, sw); F.bones[2].localToWorld(hT.copy(F.tip)); return segDist(hT, hG, hTB, z) - want; };
        let e = err(hs.abd[i]);
        if (e > 0.0015) { let bs = hs.abd[i], be = e; for (const d of [0.05, -0.05, 0.2, -0.2]) { const sw = clamp(hs.abd[i] + d, -0.6, 0.6), ee = err(sw); if (ee < be - 1e-4) { be = ee; bs = sw; } } hs.abd[i] += clamp(bs - hs.abd[i], -0.1, 0.1); e = be; }      // a fingertip that stays off the handle is steered sideways (up to 0.1 rad a frame toward the best of four trial swings): the curl alone cannot always reach it
        hs.stuck[i] = e > 0.006 ? hs.stuck[i] + 1 : 0; if (hs.stuck[i] > 12) { hs.stuck[i] = 0; let ba = a, bs = hs.abd[i], be = 1e9; for (let sw = -0.6; sw <= 0.601; sw += 0.15) for (let aa = 0; aa <= 2.701; aa += 0.15) { a = aa; const ee = Math.abs(err(sw)); if (ee < be) { be = ee; ba = aa; bs = sw; } } a = ba; hs.abd[i] = bs; e = 0; }      /* a finger that stays off the handle: look through every curl and sideways swing once (171 poses) and take the best */      // a finger that stays off the handle (a curl that ran to its end, or a sideways swing in the wrong place) starts again from a half-closed finger
        a = clamp(a + clamp(e * 60, -1, 1) * 4.5 * Math.min(dts, 0.06), 0, i === 0 ? 4.6 : 2.7); }
      else { a += (RELAX[mode] + (i === 0 ? -0.05 : i * 0.03) - a) * ease(dts, 6); hs.abd[i] *= 1 - ease(dts, 6); }
      hs.amt[i] = a; applyCurl(rig, i, a, carrying ? hs.abd[i] : 0); }
    if (carrying) { hs.amt[0] = 0; thumbGrip(rig, hG, hTB, hzOf(TOOLS[hs.carry]), TOOLS[hs.carry].hr || TOOLS[hs.carry].r || 0.011); }      // the four fingers have closed; the thumb now goes round the handle from the side opposite them
    hs.curl = hs.amt.map((v) => +v.toFixed(2));
  }
  const FWD = V(), HQ = new THREE.Quaternion();
  /** Turn a bone so that the direction it faces (taken from the rest pose, bone.userData.fwdLocal) points `frac` of the way to `point`. */
  function aimLook(bone, point, frac) {
    bone.getWorldPosition(A_); bone.getWorldQuaternion(HQ); FWD.copy(bone.userData.fwdLocal).applyQuaternion(HQ); B_.copy(point).sub(A_).normalize();
    Q1.setFromUnitVectors(FWD, B_); Q2.identity().slerp(Q1, frac); bone.getWorldQuaternion(Q3).premultiply(Q2); bone.parent.getWorldQuaternion(Q1).invert(); bone.quaternion.copy(Q1.multiply(Q3)); bone.updateMatrixWorld(true);
  }
  const ZAX = V(0, 0, 1), TD = V(), V3a = V();
  const near = (h, p, r) => h.grip.distanceTo(p) < r;
  /** Before the figures are posed: who is carrying what. Each person picks a tool up from the tray (a hand's grip, from the last frame, within 7 cm of the tool) and lays it back
   *  there when the act no longer asks for it; each tool has one slot on its owner's half of the tray, so the surgeon does not reach across the table for one. Goals set here replace the act's. */
  function logic() {
    for (const h of T.hands) {
      if (h.carry && h.carry !== h.want) { const tl = T.tools[h.carry]; if (near(h, tl.restGrip, 0.07)) { tl.holder = null; h.carry = null; } }
      else if (!h.carry && h.want) { const tl = T.tools[h.want]; if (!tl.holder && near(h, tl.restGrip, 0.07)) { h.carry = h.want; tl.holder = h; } } }
  }
  /** After every figure is posed: each tool goes where its holder's palm is, aimed at the tip's target, or lies on the tray. */
  function place() {
    for (const id of TOOL_IDS) { const t = T.tools[id], hs = t.holder;
      if (hs) { t.pos.copy(hs.grip); if (hs.tip && hs.carry === id) TD.copy(hs.tip).sub(hs.grip); else TD.set(Math.sin(hs.fig.root.rotation.y) * 0.6, -0.8, Math.cos(hs.fig.root.rotation.y) * 0.6); if (TD.lengthSq() < 1e-6) TD.set(0, -1, 0); TD.normalize(); }
      else { t.pos.copy(t.restGrip); TD.set(0, 0, 1); }
      t.mesh.quaternion.setFromUnitVectors(ZAX, TD);
      if (t.def.faces && hs) { /* a flat thing held up: roll it about its own axis so that its face looks at the holder's head */ const f = hs.fig; f.bones.Head.getWorldPosition(A_); A_.sub(t.pos); A_.addScaledVector(TD, -A_.dot(TD)); if (A_.lengthSq() > 1e-6) { A_.normalize(); B_.set(0, 1, 0).applyQuaternion(t.mesh.quaternion); const ang = Math.atan2(TD.dot(C_.crossVectors(B_, A_)), B_.dot(A_)); Q1.setFromAxisAngle(TD, ang); t.mesh.quaternion.premultiply(Q1); } }
      t.mesh.position.copy(t.pos); t.tip = (t.tip || V()).copy(t.pos).addScaledVector(TD, t.def.TL); t.dir = (t.dir || V()).copy(TD); }
    { /* the pen not in a hand is clipped to the top of the clipboard; where that clip is, is also where a hand goes to take it or put it back */ const pen = T.tools.pen, cb = T.tools.clipboard; if (pen && cb) { V3a.set(-1, 0, 0).applyQuaternion(cb.mesh.quaternion).multiplyScalar(0.13).add(cb.pos).addScaledVector(cb.dir, 0.3); V3a.addScaledVector(A_.set(0, 1, 0).applyQuaternion(cb.mesh.quaternion), 0.015); pen.restGrip.copy(V3a);
      if (!pen.holder) { pen.pos.copy(V3a); TD.set(0, 0, 1).applyQuaternion(cb.mesh.quaternion); pen.mesh.quaternion.setFromUnitVectors(ZAX, B_.set(-1, 0, 0).applyQuaternion(cb.mesh.quaternion)); pen.mesh.position.copy(pen.pos); pen.tip = (pen.tip || V()).copy(pen.pos); pen.dir = (pen.dir || V()).copy(B_); } } }
  }
  /** Each frame. `ctx`: { C (the case), cam (the camera), live }. */
  const EMERGE = { id: 'dressing' };
  T.update = function update(dt, ctx) {
    if (!T.on || !T.figs.length) return; const C = ctx.C, S = C && C.surgery;
    if (T.P && T.drape && T.surfN === 0 && !T.rebuilt) { let n = 0; T.P.root.traverse((o) => { if (o.isMesh && o.visible) n++; }); if (T.P.root.visible && n > 10) { T.rebuilt = true; try { mountDrape(T.P, T.table, T.room); const W = T.w, fy = T.table.y - 0.9; for (const k of ['umb', 'portL', 'portR']) { W[k].y = skinAt(T.P, W[k].x, W[k].z, fy) + 0.012; if (T.ports[k]) T.ports[k].position.copy(W[k]); } W.skin = W.umb.y; } catch (e) { console.warn('drape rebuild', e); } } }
    const frozen = !ctx.live && C && C.runner.simTime > 0.5, dtE = frozen ? 0 : Math.min(dt, 0.1), spd = Math.min((C && C.speed) || 1, 8), sc = Math.min(spd, 3), dts = dtE * Math.min(spd, 4);
    T.frozen = !!frozen; T.t += dtE * sc; const t = T.t; ctx.cam.getWorldPosition(T.anaes);
    const sT = S && S.on ? S.t : null, emerg = C && C.kind === 'emergence' && !(S && S.on), mode = sT != null ? S.mode : emerg ? 'run' : 'wait';
    const ph = sT != null ? phaseAt(sT) : { id: C && C.startedEmergence && !(S && S.on) ? 'closing' : 'waiting', pose: 'waiting' }, scriptPh = sT != null ? ph.id : emerg ? 'dressing' : null, u = sT != null ? sT - ph.at : 1e3;
    T.phase = ph.id; T.mode = mode; T.u = u;
    if (S && S.lines.length > T.lines) { const ln = S.lines[S.lines.length - 1]; T.lines = S.lines.length; T.speaker = ln.who; T.speakEnd = t + 1.2 + ln.text.length * 0.07; }
    if (T.speaker && t > T.speakEnd) T.speaker = null;
    const idx = (id) => SURGERY.findIndex((p) => p.id === id), here = idx(ph.id), showPrep = here >= idx('prep') || emerg, showDrape = (here >= idx('drape') && !(ph.id === 'done' && sT > 940)) || emerg;
    if (T.drape) { T.drape.prep.visible = !!showPrep; T.drape.drape.visible = !!showDrape; const op = ph.id === 'drape' && sT != null ? clamp(0.03 + u / 45, 0, 1) : 1, dmat = T.drape.drape.material; if (dmat.opacity !== op) { dmat.opacity = op; const tr = op < 1; if (dmat.transparent !== tr) { dmat.transparent = tr; dmat.needsUpdate = true; } } }      /* the drape fades in over the first 45 s of its phase while the team's hands lay it */
    const pv = (key) => { const [pid, from] = PORTS[key], k = idx(pid); return sT != null && (here > k || (here === k && u >= from)); }, gone = pv('gone');
    for (const k of ['umb', 'portL', 'portR']) if (T.ports[k]) T.ports[k].visible = pv(k) && !gone;
    if (T.packFlap) { const k = idx('prep'), ang = sT == null ? 0 : here > k ? 2.1 : here === k ? clamp((u - 14) / 40, 0, 1) * 2.1 : 0; T.packFlap.rotation.x = ang; }
    const acts = {}; for (const f of T.figs) { const hold = !scriptPh || mode !== 'run'; acts[f.role] = hold ? HOLD_ACT[f.role] : actAt(scriptPh, f.role, u); }
    for (const f of T.figs) { f.root.updateMatrixWorld(true); for (const s of ['L', 'R']) planHand(f, s, acts[f.role], u, t, dts); }
    logic();
    for (const f of T.figs) { const stepBack = f.role !== 'circ' && scriptPh === 'done' && mode === 'run' && !f.hand.L.carry && !f.hand.R.carry; poseFig(f, dtE, dts, t, acts[f.role], mode !== 'run' || !scriptPh, ph, T.speaker === f.role, stepBack); syncBlocks(f); }
    place();
    // how long a hand takes to arrive after its goal jumps (a new pose: the goal moved more than 6 cm between two frames): seconds on the room's own clock (real seconds at 1x), reported by state().settle
    for (const h of T.hands) { if (!h.goal) continue; if (h.prevGoal && h.prevGoal.distanceTo(h.goal) > 0.06 && !T.frozen) h.moveT0 = t; (h.prevGoal ||= V()).copy(h.goal);
      if (h.moveT0 != null && h.grip.distanceTo(h.goal) < 0.03) { const dtm = t - h.moveT0; T.settle.n++; T.settle.sum += dtm; if (dtm > T.settle.max) T.settle.who = h.fig.role + '.' + h.side + ' ' + T.phase + '@' + Math.round(T.u) + ' s'; T.settle.max = Math.max(T.settle.max, dtm); T.settle.last = dtm; h.moveT0 = null; } }
  };
  T.settle = { n: 0, sum: 0, max: 0, last: 0 };
  T.stats = function stats() {
    const tri = (o) => { let n = 0; o.traverse((q) => { if (q.isMesh && q.geometry) n += (q.geometry.index ? q.geometry.index.count : q.geometry.attributes.position.count) / 3; }); return Math.round(n); }, calls = (o) => { let n = 0; o.traverse((q) => { if (q.isMesh) n++; }); return n; };
    return { props: T.props ? { tris: tri(T.props), calls: calls(T.props) } : null, tools: Object.fromEntries(TOOL_IDS.map((id) => [id, T.tools[id] ? Math.round(T.tools[id].mesh.geometry.attributes.position.count / 3) : 0])), drape: T.drape ? { tris: tri(T.drape.grp), calls: calls(T.drape.grp) } : null, figures: T.figs.map((f) => ({ role: f.role, tris: tri(f.root), calls: calls(f.root) })) };
  };
  T.state = function state() {
    const box = (o) => { const b = new THREE.Box3().setFromObject(o, true); return { min: b.min.toArray(), max: b.max.toArray() }; };
    const low = (f) => { const b = new THREE.Box3(); for (const n of ['Pelvis', 'L Thigh', 'R Thigh', 'L Calf', 'R Calf', 'L Foot', 'R Foot']) { f.bones[n].getWorldPosition(A_); b.expandByPoint(A_); } b.expandByScalar(0.09); return { min: b.min.toArray(), max: b.max.toArray() }; };      // hips, legs and feet: what stands on the floor beside the table (the arms reach over it by design)
    const angTo = (f, p) => { const hb = f.bones.Head; hb.getWorldPosition(A_); hb.getWorldQuaternion(HQ); FWD.copy(hb.userData.fwdLocal).applyQuaternion(HQ); B_.copy(p).sub(A_).normalize(); return Math.acos(clamp(FWD.dot(B_), -1, 1)) * 180 / Math.PI; };
    const lookTarget = (f) => (T.speaker === f.role ? 'anaes' : f.lookName);
    return { on: T.on, phase: T.phase, mode: T.mode, frozen: !!T.frozen, settle: T.settle, u: T.u, table: T.table.toArray(), speaker: T.speaker, forced: T.forced, requests: T.req.map((r) => ({ kind: r.kind, tool: r.tool })), field: T.fieldW.toArray(),
      drape: T.drape ? { drape: T.drape.drape.visible, prep: T.drape.prep.visible, box: box(T.drape.drape) } : null, ports: Object.fromEntries(Object.entries(T.ports).map(([k, m]) => [k, m.visible])), anchors: Object.fromEntries(Object.entries(T.w).filter(([, v]) => v && v.isVector3).map(([k, v]) => [k, v.toArray()])),
      tools: Object.fromEntries(TOOL_IDS.filter((id) => T.tools[id] && TOOLS[id].owner !== 'circ').map((id) => { const t = T.tools[id]; return [id, { holder: t.holder ? t.holder.fig.role + '.' + t.holder.side : null, pos: t.pos.toArray(), tip: t.tip ? t.tip.toArray() : null }]; })),      /* the surgical tools: the circulating nurse's count sheet and pen are listed apart, as `held` */
      held: Object.fromEntries(TOOL_IDS.filter((id) => T.tools[id] && TOOLS[id].owner === 'circ').map((id) => { const t = T.tools[id]; return [id, { holder: t.holder ? t.holder.fig.role + '.' + t.holder.side : null, pos: t.pos.toArray(), tip: t.tip ? t.tip.toArray() : null }]; })), flap: T.packFlap ? T.packFlap.rotation.x : null,
      anaes: T.anaes.toArray(), notch: T.notch ? T.notch.toArray() : null, landmark: T.landmark, drapeOpacity: T.drape ? T.drape.drape.material.opacity : null, figs: T.figs.map((f) => ({ role: f.role, head: f.bones.Head.getWorldPosition(new THREE.Vector3()).toArray(), headFwd: (f.bones.Head.getWorldQuaternion(HQ), FWD.copy(f.bones.Head.userData.fwdLocal).applyQuaternion(HQ)).toArray(), at: f.root.position.toArray(), yaw: f.root.rotation.y, box: box(f.root), low: low(f), joints: Object.fromEntries(['Pelvis', 'L Thigh', 'R Thigh', 'L Calf', 'R Calf', 'L Foot', 'R Foot'].map((n) => [n, f.bones[n].getWorldPosition(new THREE.Vector3()).toArray()])), visible: f.root.visible, walking: !!f.walking, mode: f.mode, act: f.act ? { L: f.act.L, R: f.act.R, look: f.act.look } : null, look: lookTarget(f), gazeErr: Math.round(angTo(f, T.speaker === f.role ? T.anaes : lookPoint(f, f.act ? f.act.look : 'field', T.t)) * 10) / 10, footErr: f.footErr, stepping: !!f.step,
        hands: { L: f.hand.L.tgt.toArray(), R: f.hand.R.tgt.toArray() }, grips: { L: f.hand.L.grip.toArray(), R: f.hand.R.grip.toArray() }, goals: { L: f.hand.L.goal ? f.hand.L.goal.toArray() : null, R: f.hand.R.goal ? f.hand.R.goal.toArray() : null }, tilt: { L: f.hand.L.tilt, R: f.hand.R.tilt }, shoulder: { L: f.arms.L.sh.getWorldPosition(new THREE.Vector3()).toArray(), R: f.arms.R.sh.getWorldPosition(new THREE.Vector3()).toArray() }, elbowP: { L: f.arms.L.el.getWorldPosition(new THREE.Vector3()).toArray(), R: f.arms.R.el.getWorldPosition(new THREE.Vector3()).toArray() }, wrist: { L: f.arms.L.ha.getWorldPosition(new THREE.Vector3()).toArray(), R: f.arms.R.ha.getWorldPosition(new THREE.Vector3()).toArray() }, amt: { L: f.hand.L.amt.map((v) => +v.toFixed(2)), R: f.hand.R.amt.map((v) => +v.toFixed(2)) }, carry: { L: f.hand.L.carry, R: f.hand.R.carry }, want: { L: f.hand.L.want, R: f.hand.R.want }, how: { L: f.hand.L.how, R: f.hand.R.how },
        feet: { L: f.legs.L.ha.getWorldPosition(new THREE.Vector3()).toArray(), R: f.legs.R.ha.getWorldPosition(new THREE.Vector3()).toArray() }, arm: Object.fromEntries(['L', 'R'].map((sd) => { const a = f.arms[sd], P0 = a.sh.getWorldPosition(new THREE.Vector3()), E0 = a.el.getWorldPosition(new THREE.Vector3()), H0 = a.ha.getWorldPosition(new THREE.Vector3()), u1 = P0.clone().sub(E0).normalize(), u2 = H0.clone().sub(E0).normalize(); return [sd, { elbow: Math.round(Math.acos(clamp(u1.dot(u2), -1, 1)) * 1800 / Math.PI) / 10, vert: Math.round(Math.acos(clamp(E0.clone().sub(P0).normalize().y * -1, -1, 1)) * 1800 / Math.PI) / 10 }]; })), reach: ['L', 'R'].map((s) => f.arms[s].sh.getWorldPosition(A_).distanceTo(f.hand[s].tgt) / (f.arms[s].l1 + f.arms[s].l2)) })) };
  };
  /** Fingertip-to-handle: for each hand carrying a tool, the distance (m) from each finger's synthesised FINGERTIP (index 1 to 4: the distal bone's point one segment beyond it, on the pad side; the rig has no tip bone) to the tool's axis; and the thumb's. */
  T.fingerGap = () => Object.fromEntries(T.figs.map((f) => [f.role, Object.fromEntries(['L', 'R'].map((sd) => { const h = f.hand[sd], t = h.carry && T.tools[h.carry]; if (!t) return [sd, null]; const a = t.pos, b = t.tip, ab = b.clone().sub(a), L2 = ab.lengthSq(), d = [], tip = (i) => { const F = f.rig[sd].fingers[i]; F.bones[2].updateWorldMatrix(true, false); return F.bones[2].localToWorld(F.tip.clone()); }, dist = (p) => { const tt = clamp(p.clone().sub(a).dot(ab) / L2, 0, 1); return +p.distanceTo(a.clone().addScaledVector(ab, tt)).toFixed(4); };
    for (const i of [1, 2, 3, 4]) d.push(dist(tip(i))); return [sd, { tool: h.carry, fingers: d, thumb: dist(tip(0)), radius: TOOLS[h.carry].r || 0.011, hr: TOOLS[h.carry].hr || TOOLS[h.carry].r || 0.011, hz: TOOLS[h.carry].hz || [-0.06, 0.05], tips: [0, 1, 2, 3, 4].map((i) => tip(i).toArray()), a: a.toArray(), b: b.toArray(), curl: h.curl }]; }))]));
  T.resetFootErr = () => { for (const f of T.figs) f.footErr = 0; };
  return T;
}
