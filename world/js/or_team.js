// or_team.js: the surgical team in the operating room: a surgeon and a scrub nurse at the table in gowns, gloves, caps and masks, a
// circulating nurse, and the drape they put over the patient. They work over the case's clock (js/cases.js C.surgery, whose table is
// js/or_team_data.js) and they speak through the case's own say path.
//
// WHAT THE FIGURES ARE (assets/people/staff/*.glb, made by tools/people/staff/build_or_team.py): Microsoft Rocketbox bodies (MIT):
// Medical_Male_05 (surgeon), Medical_Male_04 (scrub nurse), Medical_Female_01 (circulating nurse). Rocketbox's own: the bodies, faces, scrubs,
// and on the two men the cap and mask. Added by script, simple: a cloth-draped gown and gloves on the surgeon and the scrub nurse, and a cap
// and a mask on the circulating nurse. The gown is a smooth sheet with the cloth solver's folds, with no seams, ties or cuffs. The gloves
// are the body's own hand faces lifted 1.6 mm. These are STAND-INS.
//
// HOW THEY MOVE: no clips. The files carry a rest pose only; every frame this module resets the bones it drives and poses them from code:
// the spine leans, each arm is solved by two-bone IK to a hand target, and the head turns toward whoever is being spoken to or to the
// field. That is why the motion is a few looped procedural movements (held-up hands, small circles, small tremor), not a performance.
// The team reacts to nothing clinical: its posture follows the phase table and nothing else.
import * as THREE from 'three';
import { SURGERY, PLACES, FIELD, DRAPE, phaseAt } from './or_team_data.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, ease = (dt, k) => 1 - Math.exp(-dt * k);
const NAMES = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L Clavicle', 'L UpperArm', 'L Forearm', 'L Hand', 'R Clavicle', 'R UpperArm', 'R Forearm', 'R Hand'];
const A_ = V(), B_ = V(), C_ = V(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion();

/** Turn `bone` about its own origin so that the line to `child` points at `target` (world). */
function aim(bone, child, target) {
  bone.getWorldPosition(A_); child.getWorldPosition(B_); B_.sub(A_).normalize(); C_.copy(target).sub(A_).normalize();
  Q1.setFromUnitVectors(B_, C_); bone.getWorldQuaternion(Q2).premultiply(Q1); bone.parent.getWorldQuaternion(Q3).invert(); bone.quaternion.copy(Q3.multiply(Q2)); bone.updateMatrixWorld(true);
}
/** Turn `bone` by `angle` about a world axis. */
function spin(bone, axis, angle) { if (!angle) return; Q1.setFromAxisAngle(axis, angle); bone.getWorldQuaternion(Q2).premultiply(Q1); bone.parent.getWorldQuaternion(Q3).invert(); bone.quaternion.copy(Q3.multiply(Q2)); bone.updateMatrixWorld(true); }
const SA = V(), SD = V(), SE = V(), SP = V();
/** Two-bone arm to a target hand position, the elbow pushed toward `pole` (a direction, world). */
function reach(arm, target, pole) {
  const { sh, el, ha, l1, l2 } = arm; sh.getWorldPosition(SA); SD.copy(target).sub(SA); const dist = clamp(SD.length(), 0.12, l1 + l2 - 0.003); SD.normalize();
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  SP.copy(pole).addScaledVector(SD, -pole.dot(SD)); if (SP.lengthSq() < 1e-6) SP.set(0, -1, 0); SP.normalize();
  SE.copy(SA).addScaledVector(SD, a).addScaledVector(SP, h); aim(sh, el, SE); SE.copy(SA).addScaledVector(SD, dist); aim(el, ha, SE);
}

async function loadFigure(world, role) {
  const spec = PLACES[role], gltf = await world.loadModel(`people/staff/${spec.file}.glb`), root = new THREE.Group(), model = gltf.scene; root.add(model);
  const bones = {}, rest = {}; model.traverse((o) => { if (o.isBone) { const n = o.name.replace(/_/g, ' ').replace(/^Bip01 /, ''); bones[n] = o; } });
  for (const n of NAMES) if (!bones[n]) throw new Error('team figure ' + role + ' lacks bone ' + n);
  for (const n of NAMES) rest[n] = bones[n].quaternion.clone();
  model.traverse((o) => { if (!o.isMesh) return; o.frustumCulled = false; for (const m of [].concat(o.material)) { m.metalness = 0; if (m.userData.part === 'hair') o.visible = false; } });      // the circulating nurse's cap covers her hair: its cards would poke through it
  root.updateMatrixWorld(true);
  for (const n of ['Neck', 'Head']) bones[n].userData.fwdLocal = V(0, 0, 1).applyQuaternion(bones[n].getWorldQuaternion(Q1).invert());      // the way the figure faces (+z at rest), in this bone's own frame
  const dist = (a, b) => bones[a].getWorldPosition(A_).distanceTo(bones[b].getWorldPosition(B_));
  const arm = (s) => ({ sh: bones[s + ' UpperArm'], el: bones[s + ' Forearm'], ha: bones[s + ' Hand'], l1: dist(s + ' UpperArm', s + ' Forearm'), l2: dist(s + ' Forearm', s + ' Hand') });
  return { role, root, model, bones, rest, arms: { L: arm('L'), R: arm('R') }, gaze: V(0, 1.5, 1), tgt: { L: V(), R: V() }, lean: 0, back: 0, speakUntil: 0, started: false, pose: 'waiting', phi: Math.random() * 6 };
}

function bodyHeightAt(P, x, z) {      // the patient's own surface (skin, sheet) under a point, from above
  const rc = bodyHeightAt.rc ||= new THREE.Raycaster(); rc.set(V(x, 2.2, z), V(0, -1, 0)); rc.far = 2; return rc.intersectObjects(P._surf, false)[0] || null;
}

export function createTeam({ world }) {
  const T = { figs: [], drape: null, prep: null, on: false, ready: false, phase: 'waiting', speaker: null, table: V(), lines: 0, anaes: V(), t: 0, loading: null, mats: [], fieldW: V() };
  /** Fetch the three figures (fresh scenes each case: world.place makes lit copies of their materials). */
  T.load = () => (T.loading ||= Promise.all(Object.keys(PLACES).map((r) => loadFigure(world, r))).then((f) => { T.pre = f; return f; }).catch((e) => { console.warn('surgical team', e); T.pre = null; return null; }));
  function buildDrape(P, table) {
    const surf = []; P.root.updateMatrixWorld(true); P.root.traverse((o) => { if (o.isMesh && o.visible && !/hair|lash|brow|eye|teeth|tongue/i.test(o.name + ' ' + (o.material.name || '')) && o.parent && ((function v(q) { for (; q && q !== P.root.parent; q = q.parent) if (!q.visible) return false; return true; })(o))) surf.push(o); });
    P._surf = surf; const NX = 32, X0 = -0.62, DX = 1.24 / NX, Z0 = table.z + DRAPE.top, DZ = 0.05, NZ = Math.round((0.98 - DRAPE.top) / DZ), top = table.y + 0.015;
    const H = []; for (let k = 0; k <= NZ; k++) { const row = []; for (let i = 0; i <= NX; i++) { const x = table.x + X0 + i * DX, z = Z0 + k * DZ, h = bodyHeightAt(P, x, z), ax = Math.abs(x - table.x);
        let y = h ? h.point.y + 0.012 : top; if (ax > 0.45) y = Math.min(y, top - (ax - 0.45) * 4); row.push(y); } H.push(row); }
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k <= NZ; k++) for (let i = 1; i < NX; i++) { const a = H[k][i - 1], b = H[k][i], c = H[k][i + 1]; if (Math.abs(a - b) < 0.2 && Math.abs(c - b) < 0.2) H[k][i] = (a + 2 * b + c) / 4; }
    const pos = [], idx = [], wx = DRAPE.window[0], wz = DRAPE.window[1], fz = table.z + FIELD[2];
    for (let k = 0; k <= NZ; k++) for (let i = 0; i <= NX; i++) pos.push(table.x + X0 + i * DX, H[k][i], Z0 + k * DZ);
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) { const cx = table.x + X0 + (i + 0.5) * DX - table.x, cz = Z0 + (k + 0.5) * DZ - fz; if (Math.abs(cx) < wx && Math.abs(cz) < wz) continue; const a = k * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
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
  /** Put the team in the room for a case. `table` is the table-top centre; `P` the patient's figure (already laid on the table). */
  T.begin = async function begin({ table, room, P, C }) {
    T.end(); const figs = T.pre || (await T.load()); if (!figs) return false; T.pre = null; T.loading = null; T.table.copy(table); T.room = room; T.C = C; T.P = P;
    for (const f of figs) { const [dx, , dz] = PLACES[f.role].at; f.root.position.set(table.x + dx, table.y - 0.9, table.z + dz); f.home = f.root.position.clone();
      f.root.rotation.y = Math.atan2(table.x - f.root.position.x, (table.z + FIELD[2] * (f.role === 'circ' ? 0.3 : 1)) - f.root.position.z);
      f.tgt.L.set(0, 0, 0); f.tgt.R.set(0, 0, 0); f.started = false; f.back = 0; f.lean = 0; f.speakUntil = 0;
      f.lit = world.place(f.root, { at: f.root.position.clone().add(V(0, 0.9, 0)), room, envI: 0.45, shadow: false }); f.placed = true; f.root.updateMatrixWorld(true);
      f.blocks = [{ x: 0, z: 0, r: 0.22 }, { x: 0, z: 0, r: 0.2 }]; for (const b of f.blocks) world.actors.push(b); syncBlocks(f); }      /* a person is a pair of circles in the floor map (js/institute.js actors): trunk, and the chest leaning toward the field; engineering assumption, sized to the figure's visible footprint, checked by tools/movement_check.py */
    T.figs = figs; T.fieldW.set(table.x + FIELD[0], table.y - 0.9 + FIELD[1], table.z + FIELD[2]);
    if (P) { const d = buildDrape(P, table); T.drape = d; world.scene.add(d.grp); const mats = [d.drape.material, d.prep.material]; world.patchDynamic(mats, T.drapeLight ||= world.newLight()); world.lightAt(T.drapeLight, table.clone().add(V(0, 0.3, 0.4)), room); for (const m of mats) { m.userData.room = room; m.userData.envI = 0.4; world.dynMats.push(m); } T.mats = mats; }
    T.on = true; T.ready = true; T.lines = C && C.surgery ? C.surgery.lines.length : 0; T.speaker = null; T.phase = 'waiting'; return true;
  };
  /** Put a figure's two floor circles where its body is now: one at the root, one 0.2 m ahead of it (the direction it faces). */
  function syncBlocks(f) { if (!f.blocks) return; const r = f.root, sx = Math.sin(r.rotation.y), cz = Math.cos(r.rotation.y); f.blocks[0].x = r.position.x; f.blocks[0].z = r.position.z; f.blocks[1].x = r.position.x + sx * 0.2; f.blocks[1].z = r.position.z + cz * 0.2; }
  T.end = function end() {
    for (const f of T.figs) { if (f.blocks) { for (const b of f.blocks) { const i = world.actors.indexOf(b); if (i >= 0) world.actors.splice(i, 1); } f.blocks = null; } try { world.unplace(f.root); } catch (e) { /* gone already */ } }
    if (T.drape) { world.scene.remove(T.drape.grp); for (const m of T.mats) { const i = world.dynMats.indexOf(m); if (i >= 0) world.dynMats.splice(i, 1); } T.drape.drape.geometry.dispose(); T.drape.prep.geometry.dispose(); T.drape = null; }
    T.figs = []; T.on = false; T.ready = false; T.C = null; T.P = null;
  };
  /** What each role does in each phase (the table's `pose`, with two roles adjusted: the surgeon stands scrubbed while the nurse preps). */
  const poseOf = (role, ph) => (role === 'circ' ? 'idle' : role === 'surgeon' && ph.id === 'prep' ? 'waiting' : ph.pose);
  const AMP = { field: 0.012, steady: 0.006, prep: 0.0 };
  const gaze = V(), want = V(), lp = V(), up = V(0, 1, 0), axL = V(), pole = V();
  function poseFig(f, dt, t, ph, speaking) {
    const root = f.root, pose = poseOf(f.role, ph), k = ease(dt, 4.5);
    root.updateMatrixWorld(true);
    for (const n of NAMES) f.bones[n].quaternion.copy(f.rest[n]);
    root.updateMatrixWorld(true);
    // ---- spine: lean toward the field, breathe, turn a little
    const leanWant = { waiting: 0.05, prep: 0.4, field: 0.46, steady: 0.38, stepback: -0.02, idle: 0.02 }[pose] ?? 0.1;
    f.lean += (leanWant - f.lean) * k; f.back += ((pose === 'stepback' ? 0.4 : 0) - f.back) * ease(dt, 1.2);
    root.position.copy(f.home).addScaledVector(V(Math.sin(root.rotation.y), 0, Math.cos(root.rotation.y)), -f.back);
    root.updateMatrixWorld(true);
    axL.set(1, 0, 0).transformDirection(root.matrixWorld);      // the figure's left: leaning forward is a turn about it
    const breathe = 0.012 * Math.sin(t * 1.5 + f.phi);
    for (const n of ['Spine', 'Spine1', 'Spine2']) spin(f.bones[n], axL, (f.lean + breathe) / 3);
    spin(f.bones.Spine1, up, 0.03 * Math.sin(t * 0.45 + f.phi));
    // ---- hands
    const R = 0.075, amp = AMP[pose] ?? 0.0, ph0 = f.phi;
    const wait = (s) => lp.set(s * 0.12, 1.3, 0.3);      // held up at the chest, in the figure's own frame (+x is its left)
    const aimHand = (s) => {
      let local;
      if (pose === 'waiting' || pose === 'stepback') local = wait(s).clone();
      else if (pose === 'idle') local = V(s * 0.1, 1.05, 0.2);
      else { local = root.worldToLocal(T.fieldW.clone()); const prepping = pose === 'prep' && s < 0 && f.role === 'scrub';
        if (pose === 'prep' && !prepping) local = wait(s).clone();
        else { local.x += s * R; local.y += 0.05 + (pose === 'steady' ? 0.01 : 0); local.z += (s > 0 ? -0.17 : -0.2);      // the IK's target is the wrist: the fingertips reach 10 cm past it
          if (prepping) { local.x += Math.cos(t * 2.1) * 0.06; local.z += Math.sin(t * 2.1) * 0.07; local.y += 0.015; }
          else { local.x += Math.sin(t * 1.3 + ph0 + s) * amp; local.z += Math.sin(t * 0.9 + ph0 * 2 + s) * amp * 1.4; local.y += Math.sin(t * 2.2 + s) * amp * 0.5; } } }
      return local; };
    for (const s of [1, -1]) { const side = s > 0 ? 'L' : 'R', local = aimHand(s), tw = root.localToWorld(local.clone()); f.tgt[side].lerp(tw, f.started ? k : 1);
      pole.set(s * 0.5, -1, -0.35).transformDirection(root.matrixWorld); reach(f.arms[side], f.tgt[side], pole);
      spin(f.bones[side + ' Hand'], A_.copy(f.tgt[side]).sub(f.arms[side].el.getWorldPosition(B_)).normalize(), s * (pose === 'field' || pose === 'steady' ? -0.2 : 0.55)); }
    f.started = true;
    // ---- head: toward the field while working, toward the anaesthetist while speaking
    if (speaking) gaze.copy(T.anaes); else if (f.role === 'circ') gaze.copy(T.fieldW).add(V(0, 0.2, -0.3)); else gaze.copy(T.fieldW);
    f.gaze.lerp(gaze, ease(dt, speaking ? 7 : 3));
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
  /** Each frame. `ctx`: { C (the case), cam (the camera), live }. */
  T.update = function update(dt, ctx) {
    if (!T.on || !T.figs.length) return; const C = ctx.C, S = C && C.surgery; T.t += Math.min(dt, 0.1); const t = T.t;
    ctx.cam.getWorldPosition(T.anaes); const sT = S && S.on ? S.t : null, ph = sT != null ? phaseAt(sT) : { id: C && C.startedEmergence && !(S && S.on) ? 'closing' : 'waiting', pose: C && C.kind === 'emergence' ? 'steady' : 'waiting' };
    T.phase = ph.id;
    if (S && S.lines.length > T.lines) { const ln = S.lines[S.lines.length - 1]; T.lines = S.lines.length; T.speaker = ln.who; T.speakEnd = t + 1.2 + ln.text.length * 0.07; }
    if (T.speaker && t > T.speakEnd) T.speaker = null;
    const showPrep = SURGERY.findIndex((p) => p.id === ph.id) >= SURGERY.findIndex((p) => p.id === 'prep') || (C && C.kind === 'emergence'), showDrape = SURGERY.findIndex((p) => p.id === ph.id) >= SURGERY.findIndex((p) => p.id === 'drape') && !(ph.id === 'done' && sT > 940) || (C && C.kind === 'emergence');
    if (T.drape) { T.drape.prep.visible = !!showPrep; T.drape.drape.visible = !!showDrape; }
    for (const f of T.figs) { poseFig(f, dt, t, ph, T.speaker === f.role); syncBlocks(f); }
  };
  T.state = function state() {
    const box = (o) => { const b = new THREE.Box3().setFromObject(o, true); return { min: b.min.toArray(), max: b.max.toArray() }; };
    const low = (f) => { const b = new THREE.Box3(); for (const n of ['Pelvis', 'L Thigh', 'R Thigh', 'L Calf', 'R Calf', 'L Foot', 'R Foot']) { f.bones[n].getWorldPosition(A_); b.expandByPoint(A_); } b.expandByScalar(0.13); return { min: b.min.toArray(), max: b.max.toArray() }; };      // hips, legs and feet: what stands on the floor beside the table (the arms reach over it by design)
    return { on: T.on, phase: T.phase, table: T.table.toArray(), speaker: T.speaker, drape: T.drape ? { drape: T.drape.drape.visible, prep: T.drape.prep.visible, box: box(T.drape.drape) } : null, field: T.fieldW.toArray(),
      figs: T.figs.map((f) => ({ role: f.role, at: f.root.position.toArray(), yaw: f.root.rotation.y, box: box(f.root), low: low(f), visible: f.root.visible, hands: { L: f.tgt.L.toArray(), R: f.tgt.R.toArray() }, reach: ['L', 'R'].map((s) => f.arms[s].sh.getWorldPosition(A_).distanceTo(f.tgt[s]) / (f.arms[s].l1 + f.arms[s].l2)) })) };
  };
  return T;
}
