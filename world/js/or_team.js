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

async function loadFigure(world, role) {
  const spec = PLACES[role], gltf = await world.loadModel(`people/staff/${spec.file}.glb`), root = new THREE.Group(), model = gltf.scene; root.add(model);
  const bones = {}, rest = {}; model.traverse((o) => { if (o.isBone) { const n = o.name.replace(/_/g, ' ').replace(/^Bip01 /, ''); bones[n] = o; } });
  for (const n of [...BODY, ...LEGS]) if (!bones[n]) throw new Error('team figure ' + role + ' lacks bone ' + n);
  const finger = NAMES.filter((n) => bones[n]); for (const n of finger) rest[n] = bones[n].quaternion.clone();
  model.traverse((o) => { if (!o.isMesh) return; o.frustumCulled = false; if (/gown/i.test(o.name)) { try { smoothGown(o); } catch (e) { console.warn('gown smoothing', e); } } for (const m of [].concat(o.material)) { m.metalness = 0; if (m.userData.part === 'hair') o.visible = false; } });      // the circulating nurse's cap covers her hair: its cards would poke through it
  root.updateMatrixWorld(true);
  for (const n of ['Neck', 'Head']) bones[n].userData.fwdLocal = V(0, 0, 1).applyQuaternion(bones[n].getWorldQuaternion(Q1).invert());      // the way the figure faces (+z at rest), in this bone's own frame
  const dist = (a, b) => bones[a].getWorldPosition(A_).distanceTo(bones[b].getWorldPosition(B_));
  const arm = (s) => ({ sh: bones[s + ' UpperArm'], el: bones[s + ' Forearm'], ha: bones[s + ' Hand'], l1: dist(s + ' UpperArm', s + ' Forearm'), l2: dist(s + ' Forearm', s + ' Hand'), mid: bones[s + ' Finger2'] || null });
  const leg = (s) => ({ sh: bones[s + ' Thigh'], el: bones[s + ' Calf'], ha: bones[s + ' Foot'], l1: dist(s + ' Thigh', s + ' Calf'), l2: dist(s + ' Calf', s + ' Foot') });
  const mkHand = () => ({ want: null, carry: null, tgt: V(), grip: V(), off: V(0, 0, 0.06), tip: null, chase: 0, set: false, where: 'chest' });
  return { role, root, model, bones, rest, finger, arms: { L: arm('L'), R: arm('R') }, legs: { L: leg('L'), R: leg('R') }, hand: { L: mkHand(), R: mkHand() }, gaze: V(0, 1.5, 1), lean: 0, back: 0, speakUntil: 0, started: false, phi: Math.random() * 6, sway: 0, foot: { L: V(), R: V() }, footLocal: { L: V(), R: V() }, footQ: { L: new THREE.Quaternion(), R: new THREE.Quaternion() }, step: null, slide: 0, idleAt: 0, idleLook: 'patient', mode: 'wait' };
}
const CURL = { L: V(0, 0, 1), R: V(0, 0, 1) }, DROP = 0;      // how far the pelvis is lowered from the rest pose (the legs then bend at the knees toward the table): none, the knees would reach into the table's base

// ---------------------------------------------------------------------------------------------------------------------------------
// TOOLS AND PROPS, made in code (no models: none in the repo, and nothing is downloaded). All of them are simple stand-ins built from boxes and 6- to 8-sided
// cylinders, merged into ONE mesh each with vertex colours, and all share ONE material. Triangles for the whole set: see T.stats(). Each tool's local +Z runs from
// the grip (the origin) to the TIP at z = TL. `pen` is how far the tip stands beyond the point it is aimed at when it goes through a port.
const COL = { steel: [0.72, 0.74, 0.78], dark: [0.16, 0.17, 0.19], blue: [0.12, 0.34, 0.62], gold: [0.78, 0.62, 0.18], white: [0.9, 0.9, 0.88], pink: [0.86, 0.5, 0.3], teal: [0.2, 0.55, 0.5] };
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
  scalpel: { owner: 'surgeon', TL: 0.24, pen: 0, tilt: 1.0, parts: () => [boxP(0.013, 0.011, 0.2, 0, 0, 0.07, COL.dark), boxP(0.003, 0.012, 0.05, 0, 0, 0.215, COL.steel)] },
  trocar: { owner: 'surgeon', TL: 0.3, pen: 0.06, tilt: 1.1, parts: () => [cylZ(0.008, 0.1, 0.3, 8, COL.steel), cylZ(0.018, 0.06, 0.12, 8, COL.blue), cylZ(0.011, -0.04, 0.06, 8, COL.dark), boxP(0.008, 0.024, 0.01, 0, 0.016, 0.09, COL.gold)] },
  scope: { owner: 'scrub', TL: 0.41, pen: 0.07, tilt: 1.0, parts: () => [cylZ(0.006, 0, 0.41, 6, COL.steel), cylZ(0.017, -0.13, 0.01, 8, COL.dark), boxP(0.007, 0.03, 0.007, 0, 0.02, 0.0, COL.gold), cylZ(0.004, -0.13, -0.01, 6, COL.dark)] },
  grasper: { owner: 'surgeon', TL: 0.37, pen: 0.07, tilt: 1.35, parts: () => [cylZ(0.0045, 0.02, 0.37, 6, COL.steel), cylZ(0.011, -0.05, 0.03, 6, COL.blue), boxP(0.008, 0.012, 0.09, 0, -0.04, -0.09, COL.blue, 0.5, 0, 0), boxP(0.004, 0.008, 0.03, 0, 0, 0.355, COL.steel)] },
  grasper2: { owner: 'surgeon', TL: 0.37, pen: 0.07, tilt: 1.0, parts: () => [cylZ(0.0045, 0.02, 0.37, 6, COL.steel), cylZ(0.011, -0.05, 0.03, 6, COL.blue), boxP(0.008, 0.012, 0.09, 0, -0.04, -0.09, COL.blue, 0.5, 0, 0), boxP(0.004, 0.008, 0.03, 0, 0, 0.355, COL.steel)] },
  driver: { owner: 'surgeon', TL: 0.37, pen: 0.07, tilt: 1.0, parts: () => [cylZ(0.0045, 0.02, 0.37, 6, COL.steel), cylZ(0.011, -0.05, 0.03, 6, COL.gold), boxP(0.008, 0.012, 0.09, 0, -0.04, -0.09, COL.gold, 0.5, 0, 0), boxP(0.004, 0.008, 0.03, 0, 0, 0.355, COL.gold)] },
  suction: { owner: 'scrub', TL: 0.3, pen: 0, tilt: 0.8, parts: () => [cylZ(0.006, 0, 0.3, 6, COL.steel), cylZ(0.015, -0.1, 0.04, 8, COL.white), cylZ(0.005, -0.16, -0.1, 6, COL.pink)] },
  prepstick: { owner: 'scrub', TL: 0.245, pen: 0, tilt: 0.9, parts: () => [cylZ(0.004, -0.03, 0.2, 6, COL.white), cylZ(0.02, 0.2, 0.245, 8, COL.pink)] },
  mesh: { owner: 'scrub', TL: 0.05, pen: 0, tilt: 1.2, parts: () => [cylX(0.012, -0.05, 0.05, 8, COL.white)] },
  dressing: { owner: 'scrub', TL: 0.2, pen: 0, tilt: 0.7, parts: () => [cylZ(0.008, -0.02, 0.18, 6, COL.white), boxP(0.09, 0.014, 0.07, 0, 0, 0.2, COL.white), boxP(0.05, 0.016, 0.04, 0, 0, 0.2, COL.pink)] },
};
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
  const T = { curlHold: 1.8, figs: [], drape: null, prep: null, on: false, ready: false, phase: 'waiting', mode: 'wait', speaker: null, table: V(), lines: 0, anaes: V(), t: 0, loading: null, mats: [], fieldW: V(), w: {}, tools: {}, ports: {}, props: null, req: [], forced: 0, u: 0, hands: [] };
  /** Fetch the three figures (fresh scenes each case: world.place makes lit copies of their materials). */
  T.load = () => (T.loading ||= Promise.all(Object.keys(PLACES).map((r) => loadFigure(world, r))).then((f) => { T.pre = f; return f; }).catch((e) => { console.warn('surgical team', e); T.pre = null; return null; }));
  function buildDrape(P, table) {
    const surf = []; P.root.updateMatrixWorld(true); P.root.traverse((o) => { if (o.isMesh && o.visible && !/hair|lash|brow|eye|teeth|tongue/i.test(o.name + ' ' + (o.material.name || '')) && o.parent && ((function v(q) { for (; q && q !== P.root.parent; q = q.parent) if (!q.visible) return false; return true; })(o))) surf.push(o); });
    P._surf = surf; const NX = 32, X0 = -0.62, DX = 1.24 / NX, Z0 = T.zTop, DZ = 0.05, NZ = Math.round((table.z + 0.98 - T.zTop) / DZ), top = table.y + 0.015;
    const H = []; for (let k = 0; k <= NZ; k++) { const row = []; for (let i = 0; i <= NX; i++) { const x = table.x + X0 + i * DX, z = Z0 + k * DZ, h = bodyHeightAt(P, x, z), ax = Math.abs(x - table.x);
        let y = h ? h.point.y + 0.012 : top; if (ax > 0.45) y = Math.min(y, top - (ax - 0.45) * 4); row.push(y); } H.push(row); }
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k <= NZ; k++) for (let i = 1; i < NX; i++) { const a = H[k][i - 1], b = H[k][i], c = H[k][i + 1]; if (Math.abs(a - b) < 0.2 && Math.abs(c - b) < 0.2) H[k][i] = (a + 2 * b + c) / 4; }
    const pos = [], idx = [], wx = DRAPE.window[0], wz = DRAPE.window[1], fz = T.umbZ;
    for (let k = 0; k <= NZ; k++) for (let i = 0; i <= NX; i++) pos.push(table.x + X0 + i * DX, H[k][i], Z0 + k * DZ);
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) { const cx = table.x + X0 + (i + 0.5) * DX - table.x, cz = Z0 + (k + 0.5) * DZ - fz; if (Math.abs(cx) < wx && Math.abs(cz) < wz) continue; { const px = table.x + cx, pz = Z0 + (k + 0.5) * DZ, hh = bodyHeightAt(P, px, pz); if (hh && /^arms?$|hand/i.test(hh.object.name)) continue; }      /* the patient's arms, hands included, stay uncovered */ const a = k * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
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
  const dm = new Map(), drapeY = (x, z) => { const key = Math.round(x * 25) + ',' + Math.round(z * 25); if (dm.has(key)) return dm.get(key); const h = T.P ? bodyHeightAt(T.P, x, z) : null, ax = Math.abs(x - T.table.x); let y = h ? h.point.y + 0.012 : T.table.y + 0.015; if (ax > 0.45) y = Math.min(y, T.table.y + 0.015 - (ax - 0.45) * 4); dm.set(key, y); return y; };
  T.drapeY = drapeY;
  const slotX = (id) => { const own = TOOL_IDS.filter((q) => TOOLS[q].owner === TOOLS[id].owner), i = own.indexOf(id); return (TOOLS[id].owner === 'surgeon' ? -0.3 : 0.15) + i * 0.037; };
  /** Build the tools, the tray and the ports (one mesh each, one shared material) and the world positions everything is measured from. */
  function buildProps(table, room, P) {
    const fy = table.y - 0.9, W = T.w, at = (a, dy = 0) => V(table.x + a[0], fy + a[1] + dy, table.z + a[2]);
    for (const k of ['umb', 'portL', 'portR']) { const a = ANCHORS[k], x = T.umbX + a[0], z = T.umbZ + a[2]; W[k] = V(x, skinAt(P, x, z, fy) + 0.012, z); }      // on the drape over the skin
    W.tray = at(ANCHORS.tray); W.tray.z += T.fz; W.tray.x = table.x + ANCHORS.tray[0]; W.monitor = at(ANCHORS.monitor); W.tower = at(ANCHORS.tower); W.handoff = V(table.x, W.umb.y + 0.2, table.z + 0.62); W.headP = V(table.x, fy + 1.08, table.z - 0.8); W.floor = fy; W.edge = { L: table.x + 0.45, R: table.x - 0.45 }; W.skin = W.umb.y;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 }), grp = new THREE.Group(); grp.name = 'team_props';
    const mk = (g, name) => { const m = new THREE.Mesh(g, mat); m.name = name; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; grp.add(m); return m; };
    mk(trayGeometry(W.tray, fy, table.z + 1.3), 'team_tray');
    T.tools = {}; for (const id of TOOL_IDS) { const d = TOOLS[id], m = mk(merge(d.parts()), 'team_tool_' + id); T.tools[id] = { id, def: d, mesh: m, holder: null, pos: V(), restGrip: V() }; const t = T.tools[id]; t.restGrip.set(W.tray.x + slotX(id), W.tray.y + 0.026, W.tray.z - 0.17); t.pos.copy(t.restGrip); }
    T.ports = {}; const pg = portGeometry(); for (const k of ['umb', 'portL', 'portR']) { const m = mk(pg, 'team_port_' + k); m.position.copy(W[k]); m.visible = false; T.ports[k] = m; }
    world.patchDynamic([mat], T.drapeLight ||= world.newLight()); world.lightAt(T.drapeLight, table.clone().add(V(0, 0.3, 0.4)), room); mat.userData.room = room; mat.userData.envI = 0.4; world.dynMats.push(mat); T.propMat = mat;
    world.scene.add(grp); T.props = grp;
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
      for (const s of ['L', 'R']) { const h = f.hand[s]; h.carry = null; h.want = null; h.set = false; h.serving = null; h.chase = 0; h.off.set(0, 0, 0.06); }
      f.lit = world.place(f.root, { at: f.root.position.clone().add(V(0, 0.9, 0)), room, envI: 0.45, shadow: false }); f.placed = true; f.root.updateMatrixWorld(true);
      for (const n of NAMES) if (f.bones[n]) f.bones[n].quaternion.copy(f.rest[n]); f.root.updateMatrixWorld(true);
      for (const s of ['L', 'R']) { const fo = f.legs[s].ha; fo.getWorldPosition(f.foot[s]); f.footLocal[s].copy(f.foot[s]); f.root.worldToLocal(f.footLocal[s]); fo.getWorldQuaternion(Q1); f.root.getWorldQuaternion(Q2).invert(); f.footQ[s].copy(Q2.multiply(Q1)); }
      f.blocks = [{ x: 0, z: 0, r: 0.22 }, { x: 0, z: 0, r: 0.2 }]; for (const b of f.blocks) world.actors.push(b); syncBlocks(f); }      /* a person is a pair of circles in the floor map (js/institute.js actors): trunk, and the chest leaning toward the field; engineering assumption, sized to the figure's visible footprint, checked by tools/movement_check.py */
    T.figs = figs; T.fieldW.set(T.umbX, table.y - 0.9 + FIELD[1], T.umbZ); T.hands = figs.flatMap((f) => ['L', 'R'].map((s) => { const h = f.hand[s]; h.fig = f; h.side = s; return h; })); T.req = []; T.forced = 0;
    if (P) { const d = buildDrape(P, table); T.drape = d; world.scene.add(d.grp); const mats = [d.drape.material, d.prep.material]; world.patchDynamic(mats, T.drapeLight ||= world.newLight()); world.lightAt(T.drapeLight, table.clone().add(V(0, 0.3, 0.4)), room); for (const m of mats) { m.userData.room = room; m.userData.envI = 0.4; world.dynMats.push(m); } T.mats = mats; }
    buildProps(table, room, P);
    // the tray's post is a thing in the floor map too (a circle at the post), so a walker does not step through it
    T.postBlock = { x: table.x, z: table.z + 1.3, r: 0.12 }; world.actors.push(T.postBlock);
    T.on = true; T.ready = true; T.lines = C && C.surgery ? C.surgery.lines.length : 0; T.speaker = null; T.phase = 'waiting'; T.mode = 'wait'; T.forced = 0; return true;
  };
  /** Put a figure's two floor circles where its body is now: one at the root, one 0.2 m ahead of it (the direction it faces). */
  function syncBlocks(f) { if (!f.blocks) return; const r = f.root, sx = Math.sin(r.rotation.y), cz = Math.cos(r.rotation.y); f.blocks[0].x = r.position.x; f.blocks[0].z = r.position.z; f.blocks[1].x = r.position.x + sx * 0.2; f.blocks[1].z = r.position.z + cz * 0.2; }
  T.end = function end() {
    for (const f of T.figs) { if (f.blocks) { for (const b of f.blocks) { const i = world.actors.indexOf(b); if (i >= 0) world.actors.splice(i, 1); } f.blocks = null; } try { world.unplace(f.root); } catch (e) { /* gone already */ } }
    if (T.postBlock) { const i = world.actors.indexOf(T.postBlock); if (i >= 0) world.actors.splice(i, 1); T.postBlock = null; }
    if (T.drape) { world.scene.remove(T.drape.grp); for (const m of T.mats) { const i = world.dynMats.indexOf(m); if (i >= 0) world.dynMats.splice(i, 1); } T.drape.drape.geometry.dispose(); T.drape.prep.geometry.dispose(); T.drape = null; }
    if (T.props) { world.scene.remove(T.props); T.props.traverse((o) => { if (o.isMesh && o.geometry && o.name !== 'team_port_portL' && o.name !== 'team_port_portR') o.geometry.dispose(); }); const i = world.dynMats.indexOf(T.propMat); if (i >= 0) world.dynMats.splice(i, 1); T.props = null; T.tools = {}; T.ports = {}; }
    T.figs = []; T.hands = []; T.req = []; T.on = false; T.ready = false; T.C = null; T.P = null;
  };

  // ---------------------------------------------------------------- what a hand is asked to do this frame
  const lat = V(), tw = V(), toFig = V(), dirU = V(), tipP = V(), pt = V(), goalV = V();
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
    const hs = f.hand[s], sd = s === 'L' ? 1 : -1, [where, tool] = act[s], root = f.root, W = T.w; hs.want = tool; hs.where = where; hs.tip = null; hs.how = 'go'; const out = hs.goal ||= V();
    root3(f, lat);
    // carrying something the act no longer asks for: lay it back on the tray; wanting one that is not in hand: go and take it
    if (hs.carry && hs.carry !== tool) { slotGrip(hs.carry, out); out.y += 0.03; hs.how = 'putdown'; return; }
    if (tool && hs.carry !== tool) { const tl = T.tools[tool]; if (tl.holder && tl.holder !== hs) { out.copy(tl.pos); hs.how = 'chase'; return; } slotGrip(tool, out); out.y += 0.03; hs.how = 'pick'; return; }
    switch (where) {
      case 'chest': out.set(sd * 0.12, 1.3 + Math.sin(m * 0.7 + f.phi + sd) * 0.006, 0.3); root.localToWorld(out); return;
      case 'chart': out.set(sd * 0.1, 1.0 + Math.sin(m * 0.9 + sd) * 0.012, 0.25 + Math.sin(m * 0.6 + f.phi) * 0.015); root.localToWorld(out); return;
      case 'tray': if (tool) { slotGrip(tool, out); out.y += 0.04; return; } out.copy(W.tray); out.x += (f.role === 'surgeon' ? -0.26 : 0.26) + sd * 0.02; out.z += sd * 0.07 + Math.sin(m * 0.8 + f.phi) * 0.03; out.y += 0.08; return;
      case 'handoff': toFig.copy(root.position).sub(W.handoff); toFig.y = 0; toFig.normalize(); out.copy(W.handoff).addScaledVector(toFig, 0.06); return;
      case 'tower': out.copy(W.tower).addScaledVector(lat, sd * 0.06); out.y += Math.sin(m * 1.1 + sd) * 0.01; return;
      case 'edgeL': case 'edgeR': { const k = clamp((u - 3) / 20, 0, 1), zc = T.umbZ + 0.55 - 0.75 * k * k * (3 - 2 * k), x0 = W.edge[where === 'edgeL' ? 'L' : 'R']; out.set(x0 + (where === 'edgeL' ? -1 : 1) * 0.02, 0, zc).addScaledVector(lat, sd * 0.12);
        if (act.stroke === 'smooth' && u > 23) { stroke('smooth', u, m, f.phi, sd, pt); out.x += pt.x * 0.5; out.z += pt.z * 1.5; } out.y = drapeY(out.x, out.z) + 0.005; return; }
      default: break;
    }
    // a point on the field: with a tool, the tool's tip is aimed there; without one, the hand rests beside it on the drape
    anchorPt(where, f, sd, u, pt); const pen0 = hs.carry ? TOOLS[hs.carry].pen : 0, sk = stroke(act.stroke, u, m, f.phi, sd, tw);
    if (!hs.carry) { out.copy(pt).add(tw).addScaledVector(lat, sd * 0.05); out.y += 0.07; toFig.copy(root.position).sub(pt); toFig.y = 0; toFig.normalize(); out.addScaledVector(toFig, 0.3); out.y = drapeY(out.x, out.z) + 0.0; return; }
    const d = TOOLS[hs.carry], steep = d.tilt, pen = d.pen + sk;
    toFig.copy(root.position).sub(pt); toFig.y = 0; toFig.normalize(); dirU.copy(toFig).multiplyScalar(Math.sin(steep)).addScaledVector(UP, Math.cos(steep));
    pt.add(tw); tipP.copy(pt).addScaledVector(dirU, -pen); hs.tip = (hs.tip || V()).copy(tipP); out.copy(pt).addScaledVector(dirU, d.TL - pen);
  }
  const FOLD = V(), LOOKP = V();
  /** Where a named thing to look at is, in the world. */
  function lookPoint(f, name, m) {
    const W = T.w;
    if (name === 'idle') { const seq = { surgeon: ['patient', 'field', 'anaes', 'field'], scrub: ['tray', 'field', 'patient'], circ: ['patient', 'anaes', 'tray', 'monitor'] }[f.role]; name = seq[Math.floor((m + f.phi * 3) / 6.5) % seq.length]; }
    f.lookName = name;
    switch (name) {
      case 'anaes': return T.anaes; case 'monitor': return W.monitor; case 'tray': return W.tray; case 'patient': return W.headP;
      case 'scrub': case 'surgeon': { const o = T.figs.find((q) => q.role === name); return o ? o.bones.Head.getWorldPosition(LOOKP) : T.fieldW; }
      default: return T.fieldW;
    }
  }
  const gaze = V(), want = V(), up = V(0, 1, 0), axL = V(), pole = V(), fwdW = V();
  function curl(f, s, amt) {
    for (let i = 0; i <= 4; i++) for (const j of ['', '1', '2']) { const b = f.bones[`${s} Finger${i}${j}`]; if (!b) continue; const a = amt * (i === 0 ? 0.35 : j === '' ? 0.9 : j === '1' ? 1.15 : 0.8); Q1.setFromAxisAngle(CURL[s], a); b.quaternion.copy(f.rest[`${s} Finger${i}${j}`]).multiply(Q1); }
  }
  /** Legs: both feet are planted in the world and the legs are solved to them; a foot moves only when it steps (the root has moved more than 11 cm from it). */
  function legs(f, dtE, sk) {
    const root = f.root; root.updateMatrixWorld(true); root.getWorldQuaternion(Q3);
    for (const s of ['L', 'R']) { const want = root.localToWorld(f.footLocal[s].clone()); want.y += DROP;
      if (!f.step && !f.started) f.foot[s].copy(want);
      if (!f.step) { const e = Math.hypot(want.x - f.foot[s].x, want.z - f.foot[s].z); if (e > 0.07 && !(f.step)) f.step = { s, from: f.foot[s].clone(), t: 0 }; } }
    if (f.step) { const st = f.step, s = st.s, to = root.localToWorld(f.footLocal[s].clone()); to.y += DROP; st.t = Math.min(1, st.t + dtE * sk / 0.5); const e = st.t * st.t * (3 - 2 * st.t); f.foot[s].lerpVectors(st.from, to, e); f.foot[s].y += 0.07 * Math.sin(Math.PI * st.t); if (st.t >= 1) f.step = null; }
    fwdW.set(0, 0, 1).applyQuaternion(Q3);
    for (const s of ['L', 'R']) { reach(f.legs[s], f.foot[s], fwdW); const fo = f.legs[s].ha; Q2.copy(Q3).multiply(f.footQ[s]); fo.parent.getWorldQuaternion(Q1).invert(); fo.quaternion.copy(Q1.multiply(Q2)); fo.updateMatrixWorld(true);
      fo.getWorldPosition(A_); const e = A_.distanceTo(f.foot[s]); f.footErr = Math.max(f.footErr || 0, e); }
  }
  /** What the figure does this frame: pose it (bones only; tools are placed afterwards, once every hand has been solved). */
  function poseFig(f, dtE, dts, m, act, hold, ph, speaking, stepBack) {
    const root = f.root, k = ease(dts, 4.5);
    f.mode = hold ? 'hold' : 'work'; f.act = act; root.updateMatrixWorld(true);
    const spots = PLACES[f.role].spots; if (spots) { const sp = spots[act.at || 'A'], tx = T.table.x + sp[0], tz = T.umbZ + sp[1], dx = tx - f.home.x, dz = tz - f.home.z, dd = Math.hypot(dx, dz); f.spot = act.at || 'A'; if (dd > 1e-4) { const stp = Math.min(dd, 0.25 * dts); f.home.x += dx / dd * stp; f.home.z += dz / dd * stp; } f.walking = dd > 0.01 || Math.abs(f.yawErr || 0) > 0.05;
      const at = sp.aimAt || (act.at === 'B' ? [T.table.x + 1.83, T.table.z + 0.37] : [T.table.x + PLACES[f.role].aim[0], T.umbZ + PLACES[f.role].aim[1]]), want = Math.atan2(at[0] - f.home.x, at[1] - f.home.z); let dy = want - f.yaw0; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); f.yawErr = dy; f.yaw0 += clamp(dy, -0.7 * dts, 0.7 * dts); }
    // ---- stance: lean toward the work, breathe, shift weight a little, step back when told (the legs keep the feet planted)
    const w = (a) => FIELD_ANCH.includes(a), working = w(act.L[0]) || w(act.R[0]);
    const toTray = f.hand.L.how !== 'go' || f.hand.R.how !== 'go' || act.L[0] === 'tray' || act.R[0] === 'tray', leanWant = stepBack ? -0.02 : working ? (act.look === 'monitor' ? 0.3 : 0.5) : toTray ? 0.34 : 0.05;
    f.lean += (leanWant - f.lean) * k; f.back += ((stepBack ? 0.4 : 0) - f.back) * ease(dts, 0.9);
    f.sway += ((0.012 * Math.sin(m * 0.35 + f.phi)) - f.sway) * ease(dts, 2); root.rotation.y = f.yaw0;
    const fw = V(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)), lf = V(fw.z, 0, -fw.x);
    root.position.copy(f.home).addScaledVector(fw, -f.back).addScaledVector(lf, f.sway); root.position.y = f.home.y - DROP; root.updateMatrixWorld(true);
    for (const n of NAMES) if (f.bones[n]) f.bones[n].quaternion.copy(f.rest[n]);
    root.updateMatrixWorld(true);
    legs(f, dtE, dts / Math.max(dtE, 1e-6) || 1);
    axL.set(1, 0, 0).transformDirection(root.matrixWorld);      // the figure's left: leaning forward is a turn about it
    const breathe = 0.012 * Math.sin(m * 1.5 + f.phi);
    for (const n of ['Spine', 'Spine1', 'Spine2']) spin(f.bones[n], axL, (f.lean + breathe) / 3);
    spin(f.bones.Spine1, up, 0.03 * Math.sin(m * 0.45 + f.phi));
    // ---- hands: the grip point of each (the middle of the palm) goes to the goal, eased; the arm follows by two-bone IK
    for (const s of [1, -1]) { const side = s > 0 ? 'L' : 'R', hs = f.hand[side], arm = f.arms[side];
      if (!hs.set) { hs.tgt.copy(hs.goal); hs.set = true; } else hs.tgt.lerp(hs.goal, ease(dts, 6));
      A_.copy(hs.tgt).sub(hs.off); pole.set(s * 0.15, -1, 0.1).transformDirection(root.matrixWorld); reach(arm, A_, pole);
      const carrying = !!hs.carry, roll = s * (carrying || working ? -0.2 : 0.55); spin(arm.ha, B_.copy(hs.tgt).sub(arm.el.getWorldPosition(C_)).normalize(), roll);
      if (carrying && hs.tip && arm.mid) { /* close the fist round the handle: turn the hand about the fingers' direction until the knuckle line (the axis the fingers curl about) lies along the tool */
        arm.ha.updateMatrixWorld(true); arm.ha.getWorldPosition(A_); arm.mid.getWorldPosition(B_); const fd = B_.sub(A_).normalize(), ta = C_.copy(hs.tip).sub(hs.tgt).normalize(), zw = V().copy(CURL[side]).applyQuaternion(arm.ha.getWorldQuaternion(Q3));
        const zp = zw.addScaledVector(fd, -zw.dot(fd)).normalize(), ap = ta.addScaledVector(fd, -ta.dot(fd)).normalize(); let ang = Math.atan2(fd.dot(V().crossVectors(zp, ap)), zp.dot(ap)); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI; spin(arm.ha, fd, ang); }
      curl(f, side, carrying ? T.curlHold : 0.25); arm.ha.updateMatrixWorld(true); arm.ha.getWorldPosition(B_); if (arm.mid) { arm.mid.getWorldPosition(C_); hs.grip.copy(B_).lerp(C_, 0.55); } else hs.grip.copy(B_); hs.off.copy(hs.grip).sub(B_); }
    f.started = true;
    // ---- head: toward what the act says (the anaesthetist while speaking)
    const lp = speaking ? T.anaes : lookPoint(f, act.look, m); gaze.copy(lp); f.gaze.lerp(gaze, ease(dts, speaking ? 7 : 3));
    const hb = f.bones.Head, nb = f.bones.Neck; hb.getWorldPosition(A_); want.copy(f.gaze).sub(A_);
    const fl = want.clone().applyQuaternion(root.getWorldQuaternion(Q1).invert()), yaw = clamp(Math.atan2(fl.x, fl.z), -1.05, 1.05), pitch = clamp(-Math.atan2(fl.y, Math.hypot(fl.x, fl.z)), -0.5, 0.75);
    root.getWorldQuaternion(Q2); want.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(Q2).add(A_);      // the gaze, limited to what a neck does, as a point
    aimLook(nb, want, 0.45); aimLook(hb, want, 0.75);
    root.updateMatrixWorld(true);
  }
  const FWD = V(), HQ = new THREE.Quaternion();
  /** Turn a bone so that the direction it faces (taken from the rest pose, bone.userData.fwdLocal) points `frac` of the way to `point`. */
  function aimLook(bone, point, frac) {
    bone.getWorldPosition(A_); bone.getWorldQuaternion(HQ); FWD.copy(bone.userData.fwdLocal).applyQuaternion(HQ); B_.copy(point).sub(A_).normalize();
    Q1.setFromUnitVectors(FWD, B_); Q2.identity().slerp(Q1, frac); bone.getWorldQuaternion(Q3).premultiply(Q2); bone.parent.getWorldQuaternion(Q1).invert(); bone.quaternion.copy(Q1.multiply(Q3)); bone.updateMatrixWorld(true);
  }
  const ZAX = V(0, 0, 1), TD = V();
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
      t.mesh.quaternion.setFromUnitVectors(ZAX, TD); t.mesh.position.copy(t.pos); t.tip = (t.tip || V()).copy(t.pos).addScaledVector(TD, t.def.TL); t.dir = (t.dir || V()).copy(TD); }
  }
  /** Each frame. `ctx`: { C (the case), cam (the camera), live }. */
  const EMERGE = { id: 'dressing' };
  T.update = function update(dt, ctx) {
    if (!T.on || !T.figs.length) return; const C = ctx.C, S = C && C.surgery;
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
    const acts = {}; for (const f of T.figs) { const hold = !scriptPh || mode !== 'run'; acts[f.role] = hold ? HOLD_ACT[f.role] : actAt(scriptPh, f.role, u); }
    for (const f of T.figs) { f.root.updateMatrixWorld(true); for (const s of ['L', 'R']) planHand(f, s, acts[f.role], u, t, dts); }
    logic();
    for (const f of T.figs) { const stepBack = f.role !== 'circ' && scriptPh === 'done' && mode === 'run' && !f.hand.L.carry && !f.hand.R.carry; poseFig(f, dtE, dts, t, acts[f.role], mode !== 'run' || !scriptPh, ph, T.speaker === f.role, stepBack); syncBlocks(f); }
    place();
  };
  T.stats = function stats() {
    const tri = (o) => { let n = 0; o.traverse((q) => { if (q.isMesh && q.geometry) n += (q.geometry.index ? q.geometry.index.count : q.geometry.attributes.position.count) / 3; }); return Math.round(n); }, calls = (o) => { let n = 0; o.traverse((q) => { if (q.isMesh) n++; }); return n; };
    return { props: T.props ? { tris: tri(T.props), calls: calls(T.props) } : null, tools: Object.fromEntries(TOOL_IDS.map((id) => [id, T.tools[id] ? Math.round(T.tools[id].mesh.geometry.attributes.position.count / 3) : 0])), drape: T.drape ? { tris: tri(T.drape.grp), calls: calls(T.drape.grp) } : null, figures: T.figs.map((f) => ({ role: f.role, tris: tri(f.root), calls: calls(f.root) })) };
  };
  T.state = function state() {
    const box = (o) => { const b = new THREE.Box3().setFromObject(o, true); return { min: b.min.toArray(), max: b.max.toArray() }; };
    const low = (f) => { const b = new THREE.Box3(); for (const n of ['Pelvis', 'L Thigh', 'R Thigh', 'L Calf', 'R Calf', 'L Foot', 'R Foot']) { f.bones[n].getWorldPosition(A_); b.expandByPoint(A_); } b.expandByScalar(0.09); return { min: b.min.toArray(), max: b.max.toArray() }; };      // hips, legs and feet: what stands on the floor beside the table (the arms reach over it by design)
    const angTo = (f, p) => { const hb = f.bones.Head; hb.getWorldPosition(A_); hb.getWorldQuaternion(HQ); FWD.copy(hb.userData.fwdLocal).applyQuaternion(HQ); B_.copy(p).sub(A_).normalize(); return Math.acos(clamp(FWD.dot(B_), -1, 1)) * 180 / Math.PI; };
    const lookTarget = (f) => (T.speaker === f.role ? 'anaes' : f.lookName);
    return { on: T.on, phase: T.phase, mode: T.mode, frozen: !!T.frozen, u: T.u, table: T.table.toArray(), speaker: T.speaker, forced: T.forced, requests: T.req.map((r) => ({ kind: r.kind, tool: r.tool })), field: T.fieldW.toArray(),
      drape: T.drape ? { drape: T.drape.drape.visible, prep: T.drape.prep.visible, box: box(T.drape.drape) } : null, ports: Object.fromEntries(Object.entries(T.ports).map(([k, m]) => [k, m.visible])), anchors: Object.fromEntries(Object.entries(T.w).filter(([, v]) => v && v.isVector3).map(([k, v]) => [k, v.toArray()])),
      tools: Object.fromEntries(TOOL_IDS.filter((id) => T.tools[id]).map((id) => { const t = T.tools[id]; return [id, { holder: t.holder ? t.holder.fig.role + '.' + t.holder.side : null, pos: t.pos.toArray(), tip: t.tip ? t.tip.toArray() : null }]; })),
      anaes: T.anaes.toArray(), notch: T.notch ? T.notch.toArray() : null, landmark: T.landmark, drapeOpacity: T.drape ? T.drape.drape.material.opacity : null, figs: T.figs.map((f) => ({ role: f.role, head: f.bones.Head.getWorldPosition(new THREE.Vector3()).toArray(), headFwd: (f.bones.Head.getWorldQuaternion(HQ), FWD.copy(f.bones.Head.userData.fwdLocal).applyQuaternion(HQ)).toArray(), at: f.root.position.toArray(), yaw: f.root.rotation.y, box: box(f.root), low: low(f), visible: f.root.visible, walking: !!f.walking, mode: f.mode, act: f.act ? { L: f.act.L, R: f.act.R, look: f.act.look } : null, look: lookTarget(f), gazeErr: Math.round(angTo(f, T.speaker === f.role ? T.anaes : lookPoint(f, f.act ? f.act.look : 'field', T.t)) * 10) / 10, footErr: f.footErr, stepping: !!f.step,
        hands: { L: f.hand.L.tgt.toArray(), R: f.hand.R.tgt.toArray() }, grips: { L: f.hand.L.grip.toArray(), R: f.hand.R.grip.toArray() }, goals: { L: f.hand.L.goal ? f.hand.L.goal.toArray() : null, R: f.hand.R.goal ? f.hand.R.goal.toArray() : null }, carry: { L: f.hand.L.carry, R: f.hand.R.carry }, want: { L: f.hand.L.want, R: f.hand.R.want }, how: { L: f.hand.L.how, R: f.hand.R.how },
        feet: { L: f.legs.L.ha.getWorldPosition(new THREE.Vector3()).toArray(), R: f.legs.R.ha.getWorldPosition(new THREE.Vector3()).toArray() }, arm: Object.fromEntries(['L', 'R'].map((sd) => { const a = f.arms[sd], P0 = a.sh.getWorldPosition(new THREE.Vector3()), E0 = a.el.getWorldPosition(new THREE.Vector3()), H0 = a.ha.getWorldPosition(new THREE.Vector3()), u1 = P0.clone().sub(E0).normalize(), u2 = H0.clone().sub(E0).normalize(); return [sd, { elbow: Math.round(Math.acos(clamp(u1.dot(u2), -1, 1)) * 1800 / Math.PI) / 10, vert: Math.round(Math.acos(clamp(E0.clone().sub(P0).normalize().y * -1, -1, 1)) * 1800 / Math.PI) / 10 }]; })), reach: ['L', 'R'].map((s) => f.arms[s].sh.getWorldPosition(A_).distanceTo(f.hand[s].tgt) / (f.arms[s].l1 + f.arms[s].l2)) })) };
  };
  /** Fingertip-to-handle: for each hand carrying a tool, the distance (m) from each finger's distal joint (the nearest the rig gives to the fingertip) to the tool's axis, and the palm's. */
  T.fingerGap = () => Object.fromEntries(T.figs.map((f) => [f.role, Object.fromEntries(['L', 'R'].map((sd) => { const h = f.hand[sd], t = h.carry && T.tools[h.carry]; if (!t) return [sd, null]; const a = t.pos, b = t.tip, ab = b.clone().sub(a), L2 = ab.lengthSq(), d = [];
    for (const i of [1, 2, 3, 4]) { const bone = f.bones[`${sd} Finger${i}2`]; if (!bone) continue; const p = bone.getWorldPosition(new THREE.Vector3()), tt = clamp(p.clone().sub(a).dot(ab) / L2, 0, 1); d.push(+p.distanceTo(a.clone().addScaledVector(ab, tt)).toFixed(4)); } return [sd, { tool: h.carry, fingers: d, curl: h.curl }]; }))]));
  T.curlAxis = (sd) => CURL[sd]; T.curlHold = 1.8;
  T.resetFootErr = () => { for (const f of T.figs) f.footErr = 0; };
  return T;
}
