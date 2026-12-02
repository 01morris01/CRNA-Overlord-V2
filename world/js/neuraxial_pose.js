// neuraxial_pose.js: a body that can sit, lie on its side, lie flat and be tilted with the stretcher, for the spinal and epidural
// procedures; the landmarks, needle, catheter and sensory test points that sit on that body; and the camera views for each step.
//
// THE BODY IS A STAND-IN. Only one figure in this build has a skeleton (assets/people/hero/p25_lod1.glb, an adult male body built
// for another fictional patient). It is posed here at run time by turning its bones: the sitting pose was not sculpted or
// corrected by an artist, so skin and gown fold badly at the hips and knees. The panel says this. Every marker is placed from
// that body's bones by rule (schematic), not from measured anatomy: the interspaces are spaced evenly between two joints of
// the rig, and the line between the iliac crests is drawn at L4 by construction (where imaging puts it in most adults).
import * as THREE from 'three';
import { makePoser } from './positions.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), RAD = Math.PI / 180;
/** Sitting, in the figure's own lying frame (head toward -Z, face +Y, left +X): degrees about the left-right axis unless named. */
const SITTING = [['upperleg01.L', -84], ['upperleg01.R', -84], ['lowerleg01.L', 88], ['lowerleg01.R', 88], ['spine05', 10], ['spine04', 12], ['spine03', 10], ['spine02', 8], ['spine01', 6], ['neck01', 14], ['head', 10]];
/** Left lateral, in the same lying frame, from lying flat: hips and knees drawn up, back curved, chin toward the chest (the position the
 *  case describes: "knees drawn up, chin down"). Turned onto the left side afterwards. */
const LATERAL = [['upperleg01.L', -72], ['upperleg01.R', -76], ['lowerleg01.L', 84], ['lowerleg01.R', 84], ['spine05', 8], ['spine04', 10], ['spine03', 10], ['spine02', 8], ['spine01', 6], ['neck01', 18], ['head', 12]];
/** Lying on the side: how far apart the two knee joints end up (meters, about the thickness of this body's thigh above the knee), and the most the upper thigh is turned to get there. Engineering placement. */
const LATERAL_KNEES = { apart: 0.15, maxDeg: 30 };
export { LAYER_DEPTH_MM } from '../data/neuraxial.js';
/** Where the wrists go when sitting: a share of the way from hip joint to knee joint, then up (the thigh's skin is 7.5 cm above that line there, and the hand is 3 cm thick) and out (meters). Engineering placement. */
const ARMS = { sitting: { along: 0.92, up: 0.105, out: 0 } };

/** The figures this file can pose. `standIn`: the one skinned figure the build had until 2 Dec (an adult male body made for another
 *  fictional patient), still used in the procedure room and the regional bay. `labor`: the labor patient herself (tools/people/labor),
 *  a generated MakeHuman body with the same skeleton, so the woman on the bed before the case, sitting for the needle and lying
 *  afterwards is one body. reducedSkin: the two repairs below that the stand-in's reduced skin needs. */
/** The labor patient's joints. ENGINEERING ASSUMPTION, NEEDS FACULTY REVIEW: nothing here is a statement about how a woman at term is
 *  positioned. The shapes were chosen so that a body with a term belly does not pass through itself: sitting, the knees are apart
 *  with the belly between the thighs, the thighs slope a little down toward the knees and the back is curved less than the
 *  stand-in's; on the side, the hips and knees are drawn up less far. A third entry names the axis ('Z': about the trunk's length). */
const SITTING_LABOR = [['upperleg01.L', -76], ['upperleg01.R', -76], ['lowerleg01.L', 82], ['lowerleg01.R', 82], ['upperleg01.L', -17, 'Z'], ['upperleg01.R', 17, 'Z'], ['spine05', 4], ['spine04', 7], ['spine03', 9], ['spine02', 9], ['spine01', 7], ['neck01', 14], ['head', 10]];
const LATERAL_LABOR = [['upperleg01.L', -52], ['upperleg01.R', -58], ['lowerleg01.L', 78], ['lowerleg01.R', 78], ['spine05', 3], ['spine04', 6], ['spine03', 8], ['spine02', 8], ['spine01', 6], ['neck01', 16], ['head', 10]];
export const POSED_FIGURES = {
  standIn: { id: 'p25', file: 'people/hero/p25_lod1.glb', meta: 'people/hero/p25.json', gowns: 'people/hero/r3', reducedSkin: true, sitting: SITTING, lateral: LATERAL, seatHip: 0.17, lateralKnees: LATERAL_KNEES, arms: ARMS.sitting },
  labor: { id: 'dalia', file: 'people/labor/dalia.glb', meta: 'people/labor/dalia.json', gowns: 'people/labor', reducedSkin: false, sitting: SITTING_LABOR, lateral: LATERAL_LABOR, seatHip: 0.105, lyingHip: 0.119, lateralKnees: { apart: 0.13, maxDeg: 30 }, arms: { along: 0.8, up: 0.11, out: 0, onSkin: 0.04 }, lateralHand: true, pillow: true, lateralBack: 0.24 } };      // lateralBack: her back 5 cm inside the learner's edge of the mattress (half its width is 0.29)

/** recline: { deg, hingeZ, lateralZ } when the bed the body lies on has its back section raised (the labor room's): `deg` is the
 *  slope of that section, `hingeZ` where its plane meets the seat's plane (meters toward the feet from the room's table point, so
 *  negative is toward the head), `lateralZ` how far toward the feet the side-lying body is put so the head is off the slope. */
export async function createPosedBody({ world, room, table, top, layer, figure = 'standIn', recline = null }) {
  const FIG = POSED_FIGURES[figure] || POSED_FIGURES.standIn;
  const gltf = await world.loadModel(FIG.file), meta = await fetch(new URL('../../assets/' + FIG.meta, import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const scene = gltf.scene, poser = makePoser(gltf, meta), root = new THREE.Group(), tilt = new THREE.Group(), skins = [], props = [];
  scene.traverse((o) => { if (o.isSkinnedMesh) { o.frustumCulled = false; skins.push(o); } if (/__[a-z_]+\d*$/.test(o.name || '')) props.push(o); if (o.isMesh) { o.material = o.material.clone(); const m = o.material, n = m.name + ' ' + o.name; if (/hair|lash|brow/i.test(n) && m.map) { m.transparent = false; m.alphaTest = Math.max(m.alphaTest, 0.3); m.side = THREE.DoubleSide; m.depthWrite = true; } } });
  // Arm weights on the trunk's skin and trunk weights on the arm's skin are cut where one side is small (under 35%): blended weights
  // round the armpit pulled sheets of flank skin out with the arm once the arms were moved off the sides (owner review 26 Nov).
  for (const sk of skins) { if (!FIG.reducedSkin || !/skin_body/.test(sk.name)) continue; const names = sk.skeleton.bones.map((b) => b.name), si = sk.geometry.attributes.skinIndex, sw = sk.geometry.attributes.skinWeight, isArm = (k) => /upperarm|lowerarm|wrist|finger|metacarpal|shoulder01/.test(names[k]);
    for (let v = 0; v < si.count; v += 1) { let arm = 0; for (let j = 0; j < 4; j += 1) if (isArm(si.getComponent(v, j))) arm += sw.getComponent(v, j); if (arm <= 0 || arm >= 1 || (arm > 0.35 && arm < 0.65)) continue;
      let tot = 0; for (let j = 0; j < 4; j += 1) { if (isArm(si.getComponent(v, j)) === arm <= 0.35) sw.setComponent(v, j, 0); tot += sw.getComponent(v, j); } for (let j = 0; j < 4; j += 1) sw.setComponent(v, j, sw.getComponent(v, j) / tot); } sw.needsUpdate = true; }
  // The reduced skin (p25_lod1) was made with the forearms and hands lying on the flanks, and the reduction joined the two surfaces
  // where they touched: 84 of its 8,202 triangles run straight from forearm or hand skin to trunk or thigh skin. Lying flat they do
  // not show; with the arm anywhere else they are sheets of skin from the flank to the forearm (owner review 1 Dec: the arms and the
  // gown). Here each point is forearm-and-hand or it is not (never both), the triangles that join the two are not drawn, and neither is
  // a scrap of forearm skin left behind on the trunk.
  for (const sk of skins) { if (!FIG.reducedSkin || !/skin_body/.test(sk.name) || sk.geometry.userData.nxForearmFreed) continue; const g = sk.geometry, names = sk.skeleton.bones.map((b) => b.name), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position, n = si.count, ix = Array.from(g.index.array);
    const fore = (k) => /lowerarm|wrist|finger|metacarpal/.test(names[k]), far = (k) => !/arm|shoulder01|clavicle|wrist|finger|metacarpal/.test(names[k]), cls = new Uint8Array(n), hand = new Float32Array(n);      // far: trunk, head and legs
    for (let v = 0; v < n; v += 1) { let f = 0, t = 0; for (let j = 0; j < 4; j += 1) { const k = si.getComponent(v, j), w = sw.getComponent(v, j); if (fore(k)) { f += w; if (!/lowerarm/.test(names[k])) hand[v] += w; } else if (far(k)) t += w; }
      if (f <= 0 || t <= 0) { cls[v] = f > 0.5 ? 1 : 0; continue; } const isFore = f > t; cls[v] = isFore ? 1 : 0; let tot = 0; for (let j = 0; j < 4; j += 1) { const k = si.getComponent(v, j); if (isFore ? far(k) : fore(k)) sw.setComponent(v, j, 0); tot += sw.getComponent(v, j); } for (let j = 0; j < 4; j += 1) sw.setComponent(v, j, sw.getComponent(v, j) / tot); }
    sw.needsUpdate = true;
    const farW = new Float32Array(n); for (let v = 0; v < n; v += 1) for (let j = 0; j < 4; j += 1) if (far(si.getComponent(v, j))) farW[v] += sw.getComponent(v, j);
    let kept = []; for (let t = 0; t < ix.length; t += 3) { const t3 = [ix[t], ix[t + 1], ix[t + 2]]; if (!(t3.some((v) => cls[v]) && t3.some((v) => !cls[v] && farW[v] > 0.5))) kept.push(...t3); }
    // forearm skin not joined (through what is still drawn) to a hand: left on the trunk by the reduction
    const key = new Map(), wid = new Int32Array(n); for (let v = 0; v < n; v += 1) { const q = `${Math.round(pos.getX(v) * 1e4)},${Math.round(pos.getY(v) * 1e4)},${Math.round(pos.getZ(v) * 1e4)}`; if (!key.has(q)) key.set(q, key.size); wid[v] = key.get(q); }
    const par = Int32Array.from({ length: key.size }, (_, i) => i), find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (let t = 0; t < kept.length; t += 3) if (cls[kept[t]] && cls[kept[t + 1]] && cls[kept[t + 2]]) { const r = find(wid[kept[t]]); par[find(wid[kept[t + 1]])] = r; par[find(wid[kept[t + 2]])] = r; }
    const withHand = new Set(); for (let v = 0; v < n; v += 1) if (hand[v] > 0.9) withHand.add(find(wid[v]));
    kept = kept.filter((v, i) => { const t = i - (i % 3); return !(cls[kept[t]] && cls[kept[t + 1]] && cls[kept[t + 2]]) || withHand.has(find(wid[kept[t]])); });
    g.userData.nxForearmFreed = (ix.length - kept.length) / 3; g.setIndex(kept); }
  root.add(scene); tilt.add(root); tilt.position.set(table[0], 0.42, table[1]);      // the pivot of a tilt: under the middle of the mattress
  const bone = (n) => poser.bones.get(n) || scene.getObjectByName(n.replace(/\./g, '')), rest = new Map(); for (const b of poser.bones.values()) rest.set(b, b.quaternion.clone());
  const restAll = () => { for (const [b, q] of rest) b.quaternion.copy(q); };
  /** Turn a bone about an axis given in the figure's lying frame (not the bone's own), on top of its present orientation. */
  function turn(name, axis, deg) { const b = bone(name); if (!b) return; scene.updateMatrixWorld(true); const pq = new THREE.Quaternion(), sq = new THREE.Quaternion(); b.parent.getWorldQuaternion(pq); scene.getWorldQuaternion(sq);
    const local = sq.clone().invert().multiply(pq), q = new THREE.Quaternion().setFromAxisAngle(axis, deg * RAD); b.quaternion.copy(local.clone().invert().multiply(q).multiply(local).multiply(b.quaternion.clone())); }      /* on top of whatever pose the bone is in */
  /** The skinned body's bounding box in world space, from its vertices as posed. */
  function skinBox() { settle(); const box = new THREE.Box3(), p = V(); for (const sk of skins) { if (!/skin_body/.test(sk.name)) continue; const n = sk.geometry.attributes.position.count; for (let i = 0; i < n; i += 3) { sk.getVertexPosition(i, p); box.expandByPoint(p.applyMatrix4(sk.matrixWorld)); } } return box; }
  /** Turn bone `name` (about its own joint) so the joint of `child` moves onto `target` (world space): the shortest turn. */
  function aim(name, child, target) { const b = bone(name), c = bone(child); if (!b || !c) return; tilt.updateMatrixWorld(true); const o = b.getWorldPosition(V()), cur = c.getWorldPosition(V()).sub(o).normalize(), want = target.clone().sub(o).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(cur, want), pq = b.parent.getWorldQuaternion(new THREE.Quaternion()), wq = b.getWorldQuaternion(new THREE.Quaternion()); b.quaternion.copy(pq.invert().multiply(q.multiply(wq))); }
  /** Turn a bone about its own long axis (toward `child`) by `deg`. */
  function twist(name, child, deg) { const b = bone(name), c = bone(child); if (!b || !c) return; tilt.updateMatrixWorld(true); const ax = c.getWorldPosition(V()).sub(b.getWorldPosition(V())).normalize(), q = new THREE.Quaternion().setFromAxisAngle(ax, deg * RAD), pq = b.parent.getWorldQuaternion(new THREE.Quaternion()), wq = b.getWorldQuaternion(new THREE.Quaternion()); b.quaternion.copy(pq.invert().multiply(q.multiply(wq))); }
  /** The palm's outward normal (from the back of the hand), world space. */
  function palm(side) { tilt.updateMatrixWorld(true); const w = bone('wrist.' + side).getWorldPosition(V()), m = bone('finger3-1.' + side).getWorldPosition(V()), i = bone('finger2-1.' + side).getWorldPosition(V()), l = bone('finger5-1.' + side).getWorldPosition(V()), along = m.sub(w).normalize(), acr = i.sub(l).normalize(); return new THREE.Vector3().crossVectors(along, acr).multiplyScalar(side === 'L' ? 1 : -1).normalize(); }
  /** Turn bone `name` about a world axis through its joint by `deg`. */
  function spin(name, axis, deg) { const b = bone(name); if (!b) return; tilt.updateMatrixWorld(true); const q = new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), deg * RAD), pq = b.parent.getWorldQuaternion(new THREE.Quaternion()), wq = b.getWorldQuaternion(new THREE.Quaternion()); b.quaternion.copy(pq.invert().multiply(q.multiply(wq))); }
  /** Two-joint reach, keeping each joint's own twist: (1) the elbow bends about its present hinge to the length needed, (2) the arm
   *  swings at the shoulder to put the wrist on `wrist`, (3) the arm turns about the shoulder-to-wrist line until the elbow points
   *  toward `pole`; then (optional) the forearm turns up to 60 degrees each way so the palm faces `palmDir`. */
  function reach(side, wrist, pole, palmDir = null) { const P = (n) => { tilt.updateMatrixWorld(true); return bone(n + '.' + side).getWorldPosition(V()); };
    let S = P('upperarm01'), E = P('lowerarm01'), W = P('wrist'); const a = S.distanceTo(E), c = W.distanceTo(E), d = Math.min(a + c - 2e-3, Math.max(Math.abs(a - c) + 1e-3, S.distanceTo(wrist)));
    const hinge = new THREE.Vector3().crossVectors(E.clone().sub(S), W.clone().sub(E)).normalize(), now = W.distanceTo(S), ang = (len) => Math.acos(Math.min(1, Math.max(-1, (a * a + c * c - len * len) / (2 * a * c)))) / RAD;
    if (hinge.lengthSq() > 0.5) spin('lowerarm01.' + side, hinge, -(ang(d) - ang(now)));
    aim('upperarm01.' + side, 'wrist.' + side, wrist);
    S = P('upperarm01'); const axis = wrist.clone().sub(S).normalize(), pp = pole.clone().sub(axis.clone().multiplyScalar(pole.dot(axis))).normalize(); let bt = 0, bk = -2;
    for (let deg = -40; deg <= 40; deg += 4) { spin('upperarm01.' + side, axis, deg); const e = P('lowerarm01').sub(S); const k = e.sub(axis.clone().multiplyScalar(e.dot(axis))).normalize().dot(pp); spin('upperarm01.' + side, axis, -deg); if (k > bk) { bk = k; bt = deg; } }
    spin('upperarm01.' + side, axis, bt);
    if (palmDir) { let best = 0, bd = -2; for (let deg = -60; deg <= 60; deg += 10) { twist('lowerarm02.' + side, 'wrist.' + side, deg); const k = palm(side).dot(palmDir); twist('lowerarm02.' + side, 'wrist.' + side, -deg); if (k > bd) { bd = k; best = deg; } } twist('lowerarm02.' + side, 'wrist.' + side, best); } }
  /** Straighten (or bend) the elbow about its own hinge until the hand can reach `wrist`, then swing the upper arm the least it takes to
   *  put it there. Nothing is twisted. The skin was made with the arms as they lie when flat (upper arms forward on the chest wall,
   *  elbows at a right angle), and it holds its shape only near that: the wider turn-and-twist of reach() folded the front of the chest
   *  out with the arm and pinched the forearm flat (owner review 1 Dec). Returns the two angles in degrees. */
  function prop(side, wrist) { const P = (n) => { tilt.updateMatrixWorld(true); return bone(n + '.' + side).getWorldPosition(V()); };
    let S = P('upperarm01'); const E = P('lowerarm01'), W0 = P('wrist'), a = S.distanceTo(E), c = W0.distanceTo(E), d = Math.min(a + c - 2e-3, Math.max(Math.abs(a - c) + 1e-3, S.distanceTo(wrist)));
    const hinge = new THREE.Vector3().crossVectors(E.clone().sub(S), W0.clone().sub(E)).normalize(), ang = (len) => Math.acos(Math.min(1, Math.max(-1, (a * a + c * c - len * len) / (2 * a * c)))) / RAD, elbow = ang(d) - ang(W0.distanceTo(S));
    if (hinge.lengthSq() > 0.5) spin('lowerarm01.' + side, hinge, -elbow);
    S = P('upperarm01'); const now = P('wrist').sub(S), want = wrist.clone().sub(S), swing = now.angleTo(want) / RAD, ax = new THREE.Vector3().crossVectors(now, want); if (ax.lengthSq() > 1e-10) spin('upperarm01.' + side, ax, swing);
    return { elbow, swing }; }
  // a pillow under the head when she lies on her side (this figure's file carries no pillow of its own; without one the head hung in the air a shoulder's width above the mattress). A plain flattened shape, sized to the gap.
  const pillow = FIG.pillow ? new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16), new THREE.MeshStandardMaterial({ color: 0xf2f4f5, roughness: 0.92 })) : null; if (pillow) { pillow.name = 'nx_pillow'; pillow.visible = false; tilt.add(pillow); }
  const api = { root, tilt, poser, mattressTop: top, pose: null, tiltDeg: 0, side: -1, marks: [], needle: null, placed: false, figure: FIG.id, file: FIG.file };
  const mid = V(table[0], top, table[1]);
  function settle() { tilt.updateMatrixWorld(true); for (const s of skins) { s.skeleton.update(); s.computeBoundingBox(); s.computeBoundingSphere(); } }
  /** side: which side of the stretcher the learner stands on (-1 = the low-x side). The patient sits with the back toward it. */
  api.set = (pose, side = api.side) => { api.side = side; restAll(); for (const p of props) p.visible = false; root.position.set(0, 0, 0); root.quaternion.identity(); root.scale.setScalar(1);
    if (pose === 'sitting') { poser.set('flat', 0); for (const p of props) p.visible = false; for (const [n, deg, ax] of FIG.sitting) turn(n, ax === 'Z' ? Z : X, deg);      /* from lying flat with the arms at the sides: hips and knees bent, back curved */
      // lying frame -> upright, facing away from the learner: head up, face toward +x when the learner is on the -x side
      root.quaternion.setFromAxisAngle(Y, (side < 0 ? 90 : -90) * RAD).multiply(new THREE.Quaternion().setFromAxisAngle(X, 90 * RAD));
      tilt.updateMatrixWorld(true); const hip = bone('upperleg01.L').getWorldPosition(V()).add(bone('upperleg01.R').getWorldPosition(V())).multiplyScalar(0.5);
      root.position.add(V(mid.x + side * 0.02 - hip.x, top + FIG.seatHip - hip.y, mid.z - hip.z).applyQuaternion(tilt.getWorldQuaternion(new THREE.Quaternion()).invert()));
      // the hands rest on the thighs just short of the knees, the arms nearly straight, as someone leaning forward props themselves
      // (26 Nov: the arms had been left pointing back into the hips; 1 Dec: the reach that replaced that twisted them, see prop())
      const up = V(0, 1, 0).applyQuaternion(tilt.getWorldQuaternion(new THREE.Quaternion())); api.arms = {};
      for (const sd of ['L', 'R']) { const hp = W('upperleg01.' + sd), kn = W('lowerleg01.' + sd), out = W('upperarm01.' + sd).sub(W('neck01')).projectOnPlane(up).normalize();
        const at = hp.lerp(kn, FIG.arms.along).addScaledVector(out, FIG.arms.out);
        if (FIG.arms.onSkin) { const s = surface(at, up), h = s.clone().sub(at).dot(up); api.arms[sd] = prop(sd, h > 0.02 && h < 0.2 ? s.addScaledVector(up, FIG.arms.onSkin) : at.addScaledVector(up, FIG.arms.up)); }      /* the wrist a hand's thickness above the thigh's own skin there, found by a ray from above (a fixed height put this figure's hands inside her thighs) */
        else api.arms[sd] = prop(sd, at.addScaledVector(up, FIG.arms.up)); } }
    else if (pose === 'lateral') { poser.set('flat', 0); for (const p of props) p.visible = false; for (const [n, deg, ax] of FIG.lateral) turn(n, ax === 'Z' ? Z : X, deg);
      // the upper (right) thigh comes down toward the lower one until the knees are a thigh's thickness apart: turned only about the
      // left-right axis, the upper leg stayed a hip's width above the lower one, held in the air (owner review 1 Dec)
      { const gap = () => { tilt.updateMatrixWorld(true); const ax = W('upperleg01.L').sub(W('upperleg01.R')).normalize(); return Math.abs(W('lowerleg01.L').sub(W('lowerleg01.R')).dot(ax)); }, g0 = gap(); turn('upperleg01.R', Z, 1); const sign = gap() < g0 ? 1 : -1; turn('upperleg01.R', Z, -1);
        let deg = 0; while (deg < FIG.lateralKnees.maxDeg && gap() > FIG.lateralKnees.apart) { turn('upperleg01.R', Z, sign); deg += 1; }
        // ... and that turn lifts the shin with it, so the thigh is turned about its own length until the upper shin lies level with the lower one
        const rise = () => { tilt.updateMatrixWorld(true); const ax = W('upperleg01.L').sub(W('upperleg01.R')).normalize(); return W('foot.R').sub(W('lowerleg01.R')).dot(ax) - W('foot.L').sub(W('lowerleg01.L')).dot(ax); }, r0 = Math.abs(rise()); twist('upperleg01.R', 'lowerleg01.R', 1); const sg = Math.abs(rise()) < r0 ? 1 : -1; twist('upperleg01.R', 'lowerleg01.R', -1);
        let tw = 0, last = r0; while (tw < FIG.lateralKnees.maxDeg) { twist('upperleg01.R', 'lowerleg01.R', sg); const r = Math.abs(rise()); if (r > last) { twist('upperleg01.R', 'lowerleg01.R', -sg); break; } last = r; tw += 1; }
        api.legTurns = { towardLowerLegDeg: deg, aboutThighDeg: tw }; }
      // onto the left side with the back toward the learner: the face turns from +Y to the side away from the learner
      root.quaternion.setFromAxisAngle(Y, side < 0 ? 0 : Math.PI).multiply(new THREE.Quaternion().setFromAxisAngle(Z, -90 * RAD)); root.position.set(0, 0, 0); tilt.updateMatrixWorld(true);
      // on the mattress, the back 22 cm from the learner's edge, the body centred along the stretcher
      const box = skinBox(), tq = tilt.getWorldQuaternion(new THREE.Quaternion()).invert(), back = (side < 0 ? box.min.x : -box.max.x), ctr = (box.min.z + box.max.z) / 2;
      const LB = FIG.lateralBack ?? 0.27;      /* how far the back is from the middle of the mattress, toward the learner */
      root.position.add(V(side < 0 ? mid.x - LB - back : mid.x + LB + back, top + 0.005 - box.min.y, mid.z - ctr).applyQuaternion(tq)); tilt.updateMatrixWorld(true);
      if (side > 0) { const b2 = skinBox(); root.position.add(V(mid.x + LB - b2.max.x, 0, 0).applyQuaternion(tq)); }
      // the labor patient's upper (right) hand rests on her upper hip (left where lying flat leaves it, it hung in the air behind her: her trunk is narrower than the stand-in's, which the note above was written for)
      if (FIG.lateralHand) { tilt.updateMatrixWorld(true); const T = trunk(), up = V(0, 1, 0).applyQuaternion(tilt.getWorldQuaternion(new THREE.Quaternion())); api.arms = { R: prop('R', W('upperleg01.R').addScaledVector(up, 0.12).addScaledVector(T.front, 0.04).addScaledVector(T.up, 0.07)) };
        // ... and her lower (left) hand lies on the mattress in front of her chest (left where lying flat leaves it, the forearm ran out past the mattress edge and through the rail)
        const sh = W('upperarm01.L'), ft = T.front.clone().projectOnPlane(up).normalize(); api.arms.L = prop('L', sh.clone().addScaledVector(ft, 0.16).addScaledVector(T.up.clone().projectOnPlane(up).normalize(), -0.2).setY(top + 0.055));      /* measured from her own shoulder, so the pose does not change with where on the bed she is put (the gown is made for the pose) */
        // that reach can leave the elbow under her, in the mattress: the arm is turned about the line from shoulder to wrist (the wrist stays put) by the least that brings both the elbow and the fingertips onto it
        { const S0 = W('upperarm01.L'), ax = W('wrist.L').sub(S0).normalize(), low = () => { let y = W('lowerarm01.L').y - 0.03; for (const n of ['finger2-3.L', 'finger3-3.L', 'finger4-3.L', 'finger5-3.L', 'finger1-3.L']) y = Math.min(y, W(n).y); return y; };      /* the lowest of the elbow (less its flesh) and the fingertips */
          let best = 0, by = low(); for (let k = 1; k <= 16 && by < top + 0.005; k += 1) for (const deg of [5 * k, -5 * k]) { spin('upperarm01.L', ax, deg); const y = low(); spin('upperarm01.L', ax, -deg); if (y > by + 1e-4) { by = y; best = deg; } } if (best) spin('upperarm01.L', ax, best); api.arms.L.turn = best; api.arms.L.lowest = by - top; } }
      // ... and with the arms where they will stay, she is put on the mattress again: the first placement measured her with the upper arm
      // still pointing back behind her (that hand was the rearmost point, 27 cm behind the hip joints), which left her whole body
      // 15 cm nearer the far edge than meant, knees and lower hand past it
      if (FIG.lateralHand) { const b3 = skinBox(); root.position.add(V(side < 0 ? mid.x - LB - b3.min.x : mid.x + LB - b3.max.x, top + 0.005 - b3.min.y, 0).applyQuaternion(tq)); tilt.updateMatrixWorld(true); }
      if (recline && recline.lateralZ) root.position.add(V(0, 0, recline.lateralZ).applyQuaternion(tq));      /* the head off the raised back section */
      // both arms stay where lying flat leaves them: the upper (right) one then lies along the upper side with its hand on the hip, and the
      // lower (left) one along the mattress in front of the body. Turning either further tore its skin (26 Nov: the left, forward 35 and 70
      // degrees; 1 Dec: the right, reached out in front of the knees, drew the skin of the flank out with it)
    }
    else if (recline) { poser.set('flat', 0); for (const p of props) p.visible = false;
      // lying back on a bed whose back section is raised: the trunk lies on the slope and the legs on the seat, the hips bent by the
      // slope's angle. Until 2 Dec the body was laid flat here whatever the bed's shape: the head and shoulders were inside the raised
      // back section and the legs stuck out past the foot of the seat from the knees down.
      for (const sd of ['L', 'R']) turn('upperleg01.' + sd, X, -recline.deg);
      root.quaternion.setFromAxisAngle(X, recline.deg * RAD); tilt.updateMatrixWorld(true);
      const hip = W('upperleg01.L').add(W('upperleg01.R')).multiplyScalar(0.5), h = FIG.lyingHip ?? 0.12;      /* the back's plane and the seat's plane meet h * tan(deg / 2) toward the head from the hip joints */
      root.position.add(V(mid.x - hip.x, top + h - hip.y, mid.z + recline.hingeZ + h * Math.tan(recline.deg * RAD / 2) - hip.z).applyQuaternion(tilt.getWorldQuaternion(new THREE.Quaternion()).invert()));
      // the hands, which lay on the mattress beside the hips when flat, would now be inside the seat: each is put back on the seat beside its thigh
      api.arms = {}; for (const sd of ['L', 'R']) { const hp = W('upperleg01.' + sd), out = (sd === 'L' ? 1 : -1); api.arms[sd] = prop(sd, V(hp.x + out * 0.15, top + 0.04, hp.z + 0.13)); } }
    else { poser.set('flat', 0); for (const p of props) p.visible = /pillow_head__flat\d*$/.test(p.name); root.position.set(0, top - tilt.position.y, 0); }
    if (pillow) { pillow.visible = pose === 'lateral'; if (pillow.visible) { tilt.updateMatrixWorld(true); const hd = W('head'), T = trunk(), h = Math.min(0.14, Math.max(0.03, hd.y - 0.075 - top)), at = hd.clone().addScaledVector(T.up, 0.05); at.x = Math.min(mid.x + 0.08, Math.max(mid.x - 0.08, at.x)); at.y = top + h / 2 - 0.004; pillow.scale.set(0.21, h / 2, 0.15);      /* 42 cm across the bed, 30 cm along it, kept on the mattress */ pillow.position.copy(tilt.worldToLocal(at)); } }
    api.pose = pose; settle(); if (api.setGown) api.setGown(api.gownState); if (!api.placed) { world.place(tilt, { at: mid.clone().add(V(0, 0.4, 0)), room, envI: 0.45, shadow: false }); api.placed = true; } settle(); return api; };
  /** Tilt the stretcher top and the body together: positive is head-down. The stretcher piece is turned about the same pivot. */
  /** Move the triangles of a stretcher piece that pass `test(centroid in world space)` into their own group in the scene (geometry is
   *  cloned first: other stretchers share it). Returns the group, placed where the triangles were. */
  function splitPiece(piece, test, name) { piece.updateMatrixWorld(true); const grp = new THREE.Group(); grp.name = name; world.scene.add(grp); const c = V(), a = V(), b = V(), d = V();
    piece.traverse((m) => { if (!m.isMesh || m.userData.nxSplitDone?.[name]) return; let g = m.geometry; if (!m.userData.nxOwnGeo) { g = m.geometry = g.clone(); m.userData.nxOwnGeo = true; } const pos = g.attributes.position, idx = g.index ? Array.from(g.index.array) : [...Array(pos.count).keys()], keep = [], move = [];
      for (let t = 0; t < idx.length; t += 3) { a.fromBufferAttribute(pos, idx[t]).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(pos, idx[t + 1]).applyMatrix4(m.matrixWorld); d.fromBufferAttribute(pos, idx[t + 2]).applyMatrix4(m.matrixWorld); c.copy(a).add(b).add(d).multiplyScalar(1 / 3); (test(c) ? move : keep).push(idx[t], idx[t + 1], idx[t + 2]); }
      if (!move.length) return; g.setIndex(keep); const g2 = g.clone(); g2.setIndex(move); const m2 = new THREE.Mesh(g2, m.material); m2.name = m.name + '_' + name; m.matrixWorld.decompose(m2.position, m2.quaternion, m2.scale); m2.castShadow = m.castShadow; m2.receiveShadow = m.receiveShadow; grp.add(m2); (m.userData.nxSplitDone ||= {})[name] = true; });
    return grp; }
  /** Tilt the stretcher top and the body together: positive is head-down. Only the top of the stretcher (everything above the base
   *  column: frame, mattress, rails) turns about the pivot; the base and wheels stay on the floor (owner review 26 Nov: the whole
   *  stretcher used to tilt). */
  api.setTilt = (deg, piece = null) => { api.tiltDeg = deg; tilt.rotation.x = -deg * RAD;
    if (piece) { if (!piece.userData.nxTop) { const cut = api.mattressTop - 0.16; piece.userData.nxTop = splitPiece(piece, (c) => c.y > cut, 'top'); piece.userData.nxTop.userData.home = piece.userData.nxTop.children.map((k) => [k, k.position.clone(), k.quaternion.clone()]); }
      const grp = piece.userData.nxTop, q = new THREE.Quaternion().setFromAxisAngle(X, -deg * RAD); grp.position.copy(tilt.position).sub(V().copy(tilt.position).applyQuaternion(q)); grp.quaternion.copy(q); grp.updateMatrixWorld(true); }
    settle(); };
  /** Lower the side rail the patient's legs hang over when sitting (it is drawn 0.42 m lower, its top below the mattress); raise it otherwise. */
  api.setRail = (piece, lowered) => { if (!piece) return; if (!piece.userData.nxTop) api.setTilt(api.tiltDeg, piece); const top = piece.userData.nxTop;
    if (!top.userData.rail) { top.updateMatrixWorld(true); const half = 0.2, sx = -api.side; top.userData.rail = splitPiece(top, (c) => c.y > api.mattressTop + 0.08 && (c.x - mid.x) * sx > half, 'rail'); top.add(top.userData.rail); top.userData.rail.position.set(0, 0, 0); }
    const r = top.userData.rail; r.position.y = lowered ? -0.42 : 0; r.updateMatrixWorld(true); api.railLowered = !!lowered; };
  api.show = (on) => { tilt.visible = on; };
  // ---- points on the body's surface, found by a ray from outside toward a point inside (so they sit on skin or gown)
  const ray = new THREE.Raycaster();
  function surface(inside, outward) { const from = inside.clone().addScaledVector(outward, 0.6); ray.set(from, outward.clone().negate()); ray.far = 1.2; const hits = ray.intersectObjects(skins, false); return hits.length ? hits[0].point.clone() : inside.clone().addScaledVector(outward, 0.12); }
  const W = (n) => bone(n).getWorldPosition(V());
  /** The lower back: five spinous processes, four interspaces, the two iliac crests, and the outward (posterior) direction. */
  // Where things lie along the trunk, as shares of the straight line from the middle of the two hip joints to the base of the neck
  // (C7). From standing proportions of an adult (hip joint 0.52, iliac crest and L4 0.59, nipple 0.72, C7 0.85 of stature; lumbar
  // interspaces 0.02 of stature apart). These shares are an engineering placement on a stand-in body, not measured anatomy.
  const SHARE = { L5: 0.15, L4: 0.21, L3: 0.27, L2: 0.33, L1: 0.39, T12f: -0.04, T10f: 0.24, T6f: 0.45, T4f: 0.61, T3f: 0.70 };
  function trunk() { settle(); const hipL = W('upperleg01.L'), hipR = W('upperleg01.R'), a = hipL.clone().add(hipR).multiplyScalar(0.5), c7 = W('neck01'), up = c7.clone().sub(a), len = up.length(); up.normalize(); const across = hipL.clone().sub(hipR).normalize(), front = new THREE.Vector3().crossVectors(across, up).normalize();
    const lips = bone('oris05') || bone('jaw'), face = lips.getWorldPosition(V()).sub(W('head')); if (front.dot(face) < 0) front.negate();      /* the lips lie in front of the head joint in every pose */ return { a, up, len, across, front, out: front.clone().negate(), hipL, hipR, at: (k) => a.clone().addScaledVector(up, len * k) }; }
  api.back = () => { const T = trunk(), sp = {}, gaps = {}, deep = (k) => T.at(k).addScaledVector(T.out, 0.02);
    for (const n of ['L5', 'L4', 'L3', 'L2', 'L1']) sp[n] = surface(deep(SHARE[n]), T.out); for (const [n, lo, hi] of [['L4-5', 'L5', 'L4'], ['L3-4', 'L4', 'L3'], ['L2-3', 'L3', 'L2'], ['L1-2', 'L2', 'L1']]) gaps[n] = surface(deep((SHARE[lo] + SHARE[hi]) / 2), T.out);
    const half = T.hipL.distanceTo(T.hipR) / 2, crest = (s) => surface(deep(SHARE.L4).addScaledVector(T.across, s * half * 1.25), T.out.clone().addScaledVector(T.across, s * 0.5).normalize());
    return { sp, gaps, crestL: crest(1), crestR: crest(-1), out: T.out, up: T.up, across: T.across, center: surface(deep(SHARE.L3), T.out) }; };
  /** Sensory test points, both sides, from the rig's joints by rule. key -> { L: Vector3, R: Vector3 } in world space. */
  api.testPoints = (list) => { const T = trunk(), out = {}, up = T.up, acr = T.across, front = T.front, hip = { L: T.hipL, R: T.hipR }, S = { L: 1, R: -1 }, mcl = T.hipL.distanceTo(T.hipR) * 0.55, sh = T.a;
    const H = { T3: SHARE.T3f, T4: SHARE.T4f, T6: SHARE.T6f, T10: SHARE.T10f, T12: SHARE.T12f }; H.T5 = (H.T4 + H.T6) / 2; H.T8 = (H.T6 + H.T10) / 2; H.T7 = (H.T6 + H.T8) / 2; H.T9 = (H.T8 + H.T10) / 2; H.T11 = (H.T10 + H.T12) / 2; for (const k of Object.keys(H)) H[k] *= T.len;
    for (const side of ['L', 'R']) { const s = S[side], P = {}, on = (p, dir) => surface(p, dir), trunkPt = (h) => on(sh.clone().addScaledVector(up, h).addScaledVector(acr, s * mcl).addScaledVector(front, 0.03), front);
      for (const k of ['T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12']) P[k] = trunkPt(H[k]);
      const knee = W('lowerleg01.' + side), ankle = W('foot.' + side), toe = W('toe1-1.' + side), thigh = knee.clone().sub(hip[side]), shin = ankle.clone().sub(knee), med = acr.clone().multiplyScalar(-s);
      const legFront = new THREE.Vector3().crossVectors(thigh.clone().normalize(), acr).multiplyScalar(-1); if (legFront.dot(front) < 0 && api.pose !== 'sitting') legFront.negate();
      const condyle = knee.clone().addScaledVector(thigh.clone().normalize(), -0.03); P.L3 = on(condyle, med.clone().addScaledVector(front, 0.6).normalize()); P.L2 = on(P.T12.clone().lerp(condyle, 0.5).addScaledVector(front, -0.05), front.clone().addScaledVector(med, 0.35).normalize()); P.L1 = on(P.T12.clone().lerp(P.L2, 0.5).addScaledVector(front, -0.05), front);
      P.L4 = on(ankle.clone(), med.clone().addScaledVector(front, 0.3).normalize()); P.L5 = on(ankle.clone().lerp(toe, 0.75), front.clone().addScaledVector(shin.clone().normalize(), -0.6).normalize()); P.S1 = on(ankle.clone().addScaledVector(shin.clone().normalize(), 0.03), med.clone().negate());
      const elbow = W('lowerarm01.' + side), wrist = W('wrist.' + side), shoulder = W('upperarm01.' + side), arm = elbow.clone().sub(shoulder).normalize(), fore = wrist.clone().sub(elbow).normalize(), lat = acr.clone().multiplyScalar(s);
      P.C4 = on(W('clavicle.' + side).lerp(shoulder, 0.9), up.clone().addScaledVector(front, 0.4).normalize()); P.C3 = on(W('clavicle.' + side).lerp(shoulder, 0.45).addScaledVector(up, 0.02), up.clone().addScaledVector(front, 0.7).normalize());
      P.C5 = on(elbow.clone().addScaledVector(arm, -0.03), front.clone().addScaledVector(lat, 0.8).normalize()); P.T1 = on(elbow.clone().addScaledVector(arm, -0.03), front.clone().addScaledVector(lat, -0.8).normalize()); P.T2 = on(shoulder.clone().addScaledVector(arm, 0.07), lat.clone().negate().addScaledVector(front, 0.5).normalize());
      const tip = (n) => { const b = bone(`${n}.${side}`); return b ? b.getWorldPosition(V()) : wrist.clone(); }; P.C6 = on(tip('finger1-2'), front); P.C7 = on(tip('finger3-1'), front); P.C8 = on(tip('finger5-1'), front);
      for (const [k] of list) if (P[k]) (out[k] ||= {})[side] = P[k]; }
    return out; };
  // ---- the needle and the catheter: thin cylinders on the chosen interspace, pushed in along the inward direction
  const steel = new THREE.MeshStandardMaterial({ color: 0xcfd6da, metalness: 0.9, roughness: 0.25 }), hubM = new THREE.MeshStandardMaterial({ color: 0xf2a23a, roughness: 0.5 }), cathM = new THREE.MeshStandardMaterial({ color: 0xf4f0d8, roughness: 0.6 }), markM = new THREE.MeshBasicMaterial({ color: 0x1f6fb2 });
  const needle = new THREE.Group(), shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 0.09, 8), steel), hub = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.003, 0.022, 12), hubM), cath = new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0007, 1, 8), cathM), line = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.27, 8), markM);
  shaft.rotation.x = hub.rotation.x = cath.rotation.x = Math.PI / 2; shaft.position.z = 0.045; hub.position.z = -0.011; needle.add(shaft, hub, cath); needle.visible = false; cath.visible = false; line.visible = false; world.scene.add(needle, line); api.needle = needle;
  /** Put the needle at an interspace with its tip `mm` under the skin. kind: 'spinal' (thin, orange hub) or 'epidural' (thicker, blue hub). */
  api.setNeedle = (gapName, mm, kind = 'spinal') => { if (!gapName) { needle.visible = false; return; } const B = api.back(), p = B.gaps[gapName]; if (!p) return; shaft.scale.set(kind === 'epidural' ? 1.7 : 1, 1, kind === 'epidural' ? 1.7 : 1); hubM.color.set(kind === 'epidural' ? 0x3f8fd6 : 0xf2a23a);
    needle.position.copy(p).addScaledVector(B.out, 0.09 - mm / 1000); needle.lookAt(needle.position.clone().addScaledVector(B.out, -1)); needle.visible = true; api.needleAt = { gapName, mm, kind }; };
  /** The catheter: `outCm` of it showing beyond the hub (or, with the needle gone, lying on the skin from the entry point). */
  api.setCatheter = (gapName, outCm, needleIn = true) => { if (!gapName || outCm <= 0) { cath.visible = false; return; } cath.visible = true; cath.scale.set(1, outCm / 100, 1); cath.position.z = needleIn ? -0.022 - outCm / 200 : 0.09 - outCm / 200; if (!needleIn) { shaft.visible = false; hub.visible = false; needle.visible = true; } else { shaft.visible = hub.visible = true; } };
  api.resetNeedle = () => { needle.visible = false; cath.visible = false; shaft.visible = hub.visible = true; api.needleAt = null; };
  /** The line between the crests, drawn across the back once they have been palpated. */
  api.setCrestLine = (on) => { line.visible = !!on; if (!on) return; const B = api.back(), m = B.crestL.clone().add(B.crestR).multiplyScalar(0.5).addScaledVector(B.out, 0.012); line.position.copy(m); line.quaternion.setFromUnitVectors(Y, B.crestL.clone().sub(B.crestR).normalize()); line.scale.set(0.35, B.crestL.distanceTo(B.crestR) / 0.27, 0.35); };
  // ---- camera views, each framed for the step it serves. `side`: the learner's side of the stretcher.
  api.views = (tall = false) => { const B = api.pose === 'sitting' || api.pose === 'lateral' ? api.back() : null, s = api.side, T = api.pose === 'supine' ? trunk() : null;
    // looking down on the patient: on a wide picture the body runs across it, on a tall one it runs up it (head at the top)
    const down = (c, h, fov) => (tall ? { eye: [c.x, c.y + h, c.z + 0.02 * h + 0.18], look: [c.x, c.y, c.z], fov } : { eye: [c.x + s * 0.12 * h, c.y + h, c.z + 0.03], look: [c.x, c.y, c.z], fov });
    const X_ = T ? { exam: down(T.at(0.1).setY(top + 0.15), tall ? 2.35 : 2.05, tall ? 46 : 50), examTrunk: down(T.at(0.42).setY(top + 0.2), tall ? 1.15 : 1.0, 46), examLegs: down(T.at(-0.75).setY(top + 0.1), tall ? 1.55 : 1.35, 46) } : {};
    return { back: B && { eye: B.center.clone().addScaledVector(B.out, api.pose === 'lateral' ? 1.3 : 0.95).addScaledVector(B.up, 0.12).toArray(), look: B.center.clone().addScaledVector(B.up, 0.06).toArray(), fov: 40 },
      needle: B && { eye: B.center.clone().addScaledVector(B.out, 0.42).addScaledVector(B.across, 0.3).addScaledVector(B.up, 0.1).toArray(), look: B.center.toArray(), fov: 36 },
      whole: { eye: [mid.x + s * 1.9, 1.75, mid.z + 0.9], look: [mid.x, top + 0.35, mid.z], fov: 50 },
      ...X_,
      tilt: { eye: [mid.x + s * 1.75, 1.2, mid.z + 0.15], look: [mid.x, top + 0.12, mid.z + 0.05], fov: 58 } }; };
  // a folded sheet round the hips for the sitting and side-lying poses: the gown is open at the back
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.06, 1, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0xbcd6de, roughness: 0.9, side: THREE.DoubleSide })); wrap.visible = false; world.scene.add(wrap);
  // ---- the gown (owner review 26 Nov: seams, two ties at the top of the back, untied and open for the block). Simulated in Blender for
  // each pose and state by tools/people/hero/r3/gown.py on this body as this file poses it; the file records the joints it was made for,
  // and it is used only when the body's joints are within 1 cm of them (else p25's own skinned gown stays, and api.gownFit says why).
  const GOWNS = { supine: ['tied'], sitting: ['tied', 'open'], lateral: ['tied', 'open'] }, gownCache = new Map(), oldGown = []; let gownShown = null;
  scene.traverse((o) => { if (o.isMesh && /^gown/.test(o.name)) oldGown.push(o); });
  const gownMat = oldGown.length ? oldGown[0].material : null;
  api.gownState = 'tied'; api.gownFit = null;
  function jointsNow() { tilt.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(scene.matrixWorld).invert(), o = {}; for (const n of ['neck01', 'upperarm01.L', 'upperarm01.R', 'lowerarm01.L', 'lowerarm01.R', 'upperleg01.L', 'lowerleg01.R', 'spine03']) { const b = bone(n); if (b) o[n] = b.getWorldPosition(V()).applyMatrix4(inv); } return o; }
  async function gownFile(pose, state) { const key = pose + ':' + state; if (gownCache.has(key)) return gownCache.get(key);
    const p = (async () => { try { const [g, meta] = await Promise.all([world.loadModel(`${FIG.gowns}/gown_${pose}_${state}.glb`), fetch(new URL(`../../assets/${FIG.gowns}/gown_${pose}_${state}.json`, import.meta.url)).then((r) => (r.ok ? r.json() : null))]);
      const grp = new THREE.Group(); grp.name = 'r3gown_' + key; for (const k of [...g.scene.children]) { k.traverse((o) => { if (!o.isMesh) return; o.frustumCulled = false; o.castShadow = false; if (o.name === 'gown' && gownMat) o.material = gownMat; else { o.material = o.material.clone(); o.material.side = THREE.DoubleSide; } }); grp.add(k.clone()); }
      return { grp, meta }; } catch (e) { console.warn('gown', key, e); return null; } })(); gownCache.set(key, p); return p; }
  /** Show the simulated gown for the present pose: 'tied' (the two neck ties tied, back closed at the nape) or 'open' (untied, back open). */
  api.setGown = async (state = api.gownState) => { api.gownState = state; const pose = api.pose === 'supine' ? 'supine' : api.pose, st = (GOWNS[pose] || []).includes(state) ? state : (GOWNS[pose] || [])[0];
    const want = pose + ':' + st, f = st ? await gownFile(pose, st) : null; if (api.pose !== (pose === 'supine' ? api.pose : pose) || api.gownState !== state) return api.gownFit;      /* a later call won */
    if (gownShown) { scene.remove(gownShown); gownShown = null; }
    let ok = false, why = 'no file';
    if (f && f.meta) { const J = jointsNow(); let worst = 0; for (const [n, v] of Object.entries(J)) { const r = f.meta.joints[n]; if (r) worst = Math.max(worst, v.distanceTo(V(...r))); } ok = worst < 0.01; why = ok ? null : `joints ${(worst * 100).toFixed(1)} cm from the pose the gown was made for`; }
    // A figure with no gown of its own in its file (the labor patient) is never shown without one: if the joints do not match, the
    // pose's gown is shown anyway and gownFit.why says by how much it is off; if no gown file could be loaded, a plain sheet is
    // wrapped round the trunk and thighs. (2 Dec: a pose changed after its gown was made, and the body was bare.)
    const bare = !ok && !oldGown.length, loose = bare && !!(f && f.meta);
    if (ok || loose) { gownShown = f.grp; scene.add(gownShown); } for (const o of oldGown) o.visible = !ok; wrap.visible = false;
    if (bare && !loose) { const T = trunk(), half = T.hipL.distanceTo(T.hipR) / 2; wrap.visible = true; wrap.position.copy(T.at(0.35)).addScaledVector(T.front, 0.03); wrap.quaternion.setFromUnitVectors(Y, T.up); wrap.scale.set(half * 3.4, T.len * 1.35, half * 3.4); }
    api.gownFit = { pose, state: st, used: ok || loose, exact: ok, file: f ? `gown_${want.replace(':', '_')}.glb` : null, why, sheet: bare && !loose }; return api.gownFit; };
  api.setWrap = (on) => { if (gownShown) { wrap.visible = false; return; } if (api.gownFit && api.gownFit.sheet) return; wrap.visible = !!on; if (!on) return; const T = trunk(), half = T.hipL.distanceTo(T.hipR) / 2; const k = api.pose === 'lateral' ? 2.5 : 3.1; wrap.position.copy(T.at(api.pose === 'lateral' ? -0.05 : 0)).addScaledVector(T.front, -0.04); wrap.quaternion.setFromUnitVectors(Y, T.up); wrap.scale.set(half * k, T.len * (api.pose === 'lateral' ? 0.2 : 0.26), half * k); };
  /** Small spheres at named points, for checks and for looking at where the rules put things. */
  const dots = new THREE.Group(); world.scene.add(dots); api.debug = (pts) => { dots.clear(); for (const p of pts || []) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3b6b, depthTest: false })); m.position.copy(p); m.renderOrder = 9; dots.add(m); } };
  api.turn = (name, axis, deg) => { turn(name, axis, deg); settle(); }; api.reach = (...a) => { reach(...a); settle(); }; api.spin = (...a) => { spin(...a); settle(); }; api.trunk = trunk; api.palm = palm; api.bone = bone; api.X = X; api.Y = Y; api.Z = Z;      /* for tuning and checks */
  api.update = (dt) => { void dt; };
  api.dispose = () => { if (api.placed) world.unplace(tilt); world.scene.remove(needle, line, wrap, dots); };
  // a figure with no gown of its own: the lying gown is loaded before the body is handed over (it is then on her from the first frame she is shown), and the others are started so a change of pose does not wait for them
  if (!oldGown.length) { await gownFile('supine', 'tied'); for (const [p, sts] of Object.entries(GOWNS)) for (const st of sts) gownFile(p, st); }
  void layer; void Z;
  return api;
}
