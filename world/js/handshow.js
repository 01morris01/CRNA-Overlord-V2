/** handshow.js: the learner's own gloved hands, shown on ONE task: drawing up a syringe, labeling it, and pushing it at the
 *  IV port, seen from the learner's own eyes in a running case.
 *
 *  What it is. A picture of hands laid over what world/js/kit_drugs.js already does. It gives nothing, records nothing and
 *  decides nothing: the syringe, the port, the plunger and every milligram belong to kit_drugs.js and the case. This file reads
 *  where the syringe and its plunger are and puts a hand there.
 *
 *  The model is assets/models/hands/hands_gloved.glb (sources and licence: assets/models/hands/SOURCES.md), loaded once, at its
 *  own size in meters (never rescaled). Its own poses are used for the fingers (syringe_hold, pinch, laryngoscope_grip, relaxed)
 *  and its own grip anchors (grip_syringe, grip_laryngoscope) place the hand on the thing held.
 *
 *  Stages (state().stage):
 *    draw    you drew a syringe up in the Drugs tab while standing at the worktop: the right hand holds it, the left holds a
 *            vial at its tip (laryngoscope_grip, the model's cylinder grip), the plunger comes back to the drawn volume. The
 *            vial is a plain stand-in drawn here (no vial model exists in the repo).
 *    label   the left hand comes to the barrel (pinch); the label appears on the syringe.
 *    hold    the syringe is in your hand (hands.held): the right hand alone.
 *    port    the syringe is on the IV port, within an arm's reach (ARM), and you are aiming at it: the right hand on it, the
 *            left at the port (pinch).
 *    push    the plunger is being pressed: the thumb follows the plunger's thumb press. state().pose.R says syringe_push.
 *    none    nothing is held: no hands in the picture.
 *
 *  What is DERIVED HERE and is not the model's authored data (each is measured by tools/hands_check.py):
 *    - The thumb. In the model's syringe_hold the thumb's last segment is 32 mm from the syringe's axis and in syringe_push
 *      15 mm: neither has the thumb on the plunger. The thumb's three joints are solved here, once, for each plunger position.
 *    - Where the barrel sits. At the grip anchor the plunger of a filled syringe runs back under the palm, where no thumb can
 *      follow. The syringe is held lower between the same two fingers (state().thumbSolve.dropMm, toward their tips).
 *    - The pinch is closed past the authored pose until the two pads meet the thing pinched.
 *    - The wrist is bent (at most WRIST_MAX) and the bare forearm is lengthened so that the arm runs out of the picture toward
 *      where a shoulder would be, instead of ending at the model's cut 12.5 cm above the wrist. The hand itself is untouched.
 *
 *  Reduced motion (the OS setting, or Settings > "Camera glides and moving parts" off): no crossfade and no travel. Poses snap,
 *  the plunger is shown at its drawn volume at once, and while the plunger is pressed the hand stays still (the thumb is set on
 *  the plunger when the press begins and again when it ends).
 *  world.prefs.hands === false hides the hands altogether (default: shown).
 *
 *  Not built: hands on anything else (mask, bag, laryngoscope, knobs); hand tracking; a needle or a vial model; the fingers
 *  pulling the plunger back (drawing up is shown with the pushing grip, the thumb riding the plunger back).
 */
import * as THREE from 'three';

const FADE = 0.28;                 // s: crossfade between poses and travel between placements
const WRIST_MAX = 0.95;            // rad: the most the wrist is bent to aim the forearm
const FOREARM = 0.125, CUFF = 0.072;      // m: the model's cut above the wrist; where the bare forearm begins (past the glove's cuff bead)
const SHOULDER = { L: [-0.26, -0.48, 0.16], R: [0.26, -0.48, 0.16] };      // camera frame: where each forearm runs to, out of the picture
const OFF = new THREE.Vector3(0, -0.36, 0.08);      // camera frame: a hand enters from, and leaves to, below the picture
const DRAW = { roll: -1.45, flange: [0.07, -0.13, -0.40], axis: [-0.72, 0.24, -0.65], enterS: 0.3, drawS: 1.3, holdS: 0.3, labelS: 0.9, trayS: 0.3, calmS: 0.9 };
const VIAL = { r: 0.0095, h: 0.046, neckR: 0.006, neckH: 0.006, capR: 0.008, capH: 0.007, gripY: -0.022 };      // a 19 mm vial: what the model's cylinder grip closes onto (measured; a 28 mm one is entered 4 to 6 mm)
const NEAR_WORKTOP = 1.7, LINGER = 0.5, ARM = 1.0;      // m: how near the worktop a draw is shown; s: the hands stay this long after you look away from the port; m: no hands are drawn on a syringe farther from your eyes than an arm reaches
const FINGER_BONES = ['finger2-1', 'finger2-2', 'finger2-3', 'finger3-1', 'finger3-2', 'finger3-3', 'finger4-1', 'finger4-2', 'finger4-3', 'finger5-1', 'finger5-2', 'finger5-3'];

let ASSET = null;                  // one load of the GLB for the life of the page
const calmQ = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), M = () => new THREE.Matrix4();
const v1 = V(), v2 = V(), v3 = V(), v4 = V(), q1 = Q(), q2 = Q(), q3 = Q(), m1 = M(), m2 = M(), m3 = M(), mCamInv = M(), mDraw = M(), ONE = new THREE.Vector3(1, 1, 1), ZP = new THREE.Vector3(0, 0, 1);
const ease = (k) => k * k * (3 - 2 * k);

export async function mountHandShow({ world, hands }) {
  const { camera } = world;
  ASSET ||= world.loadModel('models/hands/hands_gloved.glb');
  let gltf; try { gltf = await ASSET; } catch (e) { ASSET = null; console.warn('hands: the model could not be loaded', e); return null; }
  const root = new THREE.Group(); root.name = 'own_hands'; const rig = new THREE.Group(); rig.name = 'own_hands_rig'; rig.visible = false; root.add(rig);
  let tris = 0, calls = 0, placed = false;

  // ------------------------------------------------------------------ one hand: bones, poses, grips, the forearm that lengthens
  function makeHand(side) {
    const node = gltf.scene.getObjectByName('hand_' + side); if (!node) throw new Error('hands: no hand_' + side);
    node.position.set(0, 0, 0); node.updateMatrix(); node.matrixAutoUpdate = false; node.visible = false; rig.add(node);
    const meshes = [], byName = {}; node.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); if (o.isBone) byName[o.name] = o; });
    const B = (n) => byName[n + side] || byName[n + '.' + side], lower = B('lowerarm02'), wrist = B('wrist'), old = meshes[0].skeleton;
    // the bare forearm lengthens: one more bone below lowerarm02, and the vertices past the cuff follow it in proportion
    const ext = new THREE.Bone(); ext.name = 'forearm_ext' + side; lower.add(ext);
    const bones = [...old.bones, ext], inv = [...old.boneInverses.map((b) => b.clone()), old.boneInverses[old.bones.indexOf(lower)].clone()], skel = new THREE.Skeleton(bones, inv), xi = bones.length - 1;
    let zCut = 0; for (const m of meshes) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) zCut = Math.max(zCut, p.getZ(i)); }
    for (const m of meshes) { const g = m.geometry, p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z <= CUFF) continue; const w = Math.min(1, (z - CUFF) / (zCut - CUFF)); let lo = 0, sum = 0; const ws = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)];
        for (let k = 0; k < 4; k++) { sum += ws[k]; if (ws[k] < ws[lo]) lo = k; } sum -= ws[lo]; ws[lo] = 0; for (let k = 0; k < 4; k++) ws[k] = sum > 0 ? ws[k] / sum * (1 - w) : 0; ws[lo] = w;
        sw.setXYZW(i, ws[0], ws[1], ws[2], ws[3]); si.setComponent(i, lo, xi); }
      sw.needsUpdate = true; si.needsUpdate = true; m.bind(skel, m.bindMatrix); m.frustumCulled = false; m.castShadow = false;
      tris += (g.index ? g.index.count : p.count) / 3; calls++; }
    // poses: the first key of each of the model's clips, per bone (the wrist and the forearm are left to the aim below)
    const list = old.bones.filter((b) => b !== lower && b !== wrist), n = list.length, at = new Map(list.map((b, i) => [b.name, i]));
    const rest = new Float32Array(n * 4); list.forEach((b, i) => b.quaternion.toArray(rest, i * 4));
    const pose = (name, key = 0) => { const clip = gltf.animations.find((c) => c.name === name + '.' + side); if (!clip) return null; const out = rest.slice();
      for (const t of clip.tracks) { if (!t.name.endsWith('.quaternion')) continue; const i = at.get(t.name.slice(0, -11)); if (i == null) continue; const k = Math.min(key, t.times.length - 1); for (let c = 0; c < 4; c++) out[i * 4 + c] = t.values[k * 4 + c]; } return out; };
    const poses = {}; for (const name of ['open', 'relaxed', 'pinch', 'syringe_hold', 'syringe_push', 'laryngoscope_grip']) { poses[name] = pose(name); if (!poses[name]) throw new Error('hands: no pose ' + name); }
    const grip = {}; for (const g of ['syringe', 'pinch', 'laryngoscope']) { const o = node.getObjectByName('grip_' + g + side) || node.getObjectByName('grip_' + g + '.' + side); if (!o) throw new Error('hands: no grip_' + g); o.updateMatrix(); grip[g] = o.matrix.clone(); grip[g + 'Inv'] = o.matrix.clone().invert(); }
    // which vertices belong to which bone (the bone with the most weight), for measuring and for fitting; built once
    const groups = {}; for (const m of meshes) { const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight; for (let i = 0; i < si.count; i++) { let b = 0, w = -1; for (let k = 0; k < 4; k++) { const x = sw.getComponent(i, k); if (x > w) { w = x; b = si.getComponent(i, k); } } const name = bones[b].name.replace(/\.?[LR]$/, ''); (groups[name] ||= []).push(m, i); } }
    const lowerQ = lower.quaternion.clone(), lowerQInv = lowerQ.clone().invert();
    return { side, node, meshes, list, n, rest, poses, grip, groups, lower, wrist, ext, wristRest: wrist.quaternion.clone(), lowerQ, lowerQInv, extDir: new THREE.Vector3(0, 0, 1).applyQuaternion(lowerQInv),
      shoulder: new THREE.Vector3(...SHOULDER[side]), cur: poses.relaxed.slice(), from: poses.relaxed.slice(), tgt: poses.syringe_hold.slice(), key: null, k: 1, pos: V(), quat: Q(), fromPos: V(), fromQuat: Q(), has: false, t: 0, cutEnd: V() };
  }
  let HAND; try { HAND = { L: makeHand('L'), R: makeHand('R') }; } catch (e) { console.warn(String(e.message || e)); return null; }

  /** Set a hand's finger bones from a pose array (a hold/push pair with its parameter, or one pose). */
  function writePose(h, arr) { for (let i = 0; i < h.n; i++) h.list[i].quaternion.fromArray(arr, i * 4); }
  function mixPose(out, a, b, t) { const n = out.length / 4; for (let i = 0; i < n; i++) { q1.fromArray(a, i * 4); q2.fromArray(b, i * 4); if (t !== 0) q1.slerp(q2, t); q1.toArray(out, i * 4); } return out; }
  /** A vertex of a hand, in the frame `inv` maps the world into (mount-time fitting and the check's measurements; not per frame). */
  function eachVert(h, names, inv, fn) { for (const nm of names) { const g = h.groups[nm]; if (!g) continue; for (let j = 0; j < g.length; j += 2) { const m = g[j]; m.getVertexPosition(g[j + 1], v1).applyMatrix4(m.matrixWorld); if (inv) v1.applyMatrix4(inv); fn(v1, nm); } } }
  function bare(h) { h.node.matrix.identity(); h.wrist.quaternion.copy(h.wristRest); h.ext.position.set(0, 0, 0); h.node.updateMatrixWorld(true); }      // the hand at the origin with a straight wrist: the frame its grips are given in

  // ------------------------------------------------------------------ fitted once, from the model itself
  // 1. the thumb against the plunger. Measured here from the model: in its own syringe_hold the nearest point of the thumb's last
  //    segment is 32 mm from the syringe's axis, and in syringe_push 15 mm, so neither puts the thumb on the plunger; and with the
  //    barrel at the grip anchor the plunger of a filled syringe runs back under the palm where a thumb cannot follow it. So:
  //    (a) the syringe is held lower between the same two fingers (DROP: toward their tips, across the barrel, the fingers unchanged),
  //    (b) the thumb's three joints are solved here so its pad sits on the rear of the thumb press, for each plunger position.
  const THUMB = (() => { const h = HAND.R, at = (n) => h.list.findIndex((b) => b.name === n + 'R' || b.name === n + '.R'), I = [at('finger1-1'), at('finger1-2'), at('finger1-3')], b = I.map((i) => h.list[i]), ref = I.map((i) => new THREE.Quaternion().fromArray(h.poses.syringe_push, i * 4));
    // the pad: the point of the last segment that faces the index finger when the model pinches
    writePose(h, h.poses.pinch); bare(h); const ct = V(), ci = V(); let nt = 0, ni = 0; eachVert(h, ['finger1-3', 'finger2-3'], null, (p, nm) => { if (nm === 'finger1-3') { ct.add(p); nt++; } else { ci.add(p); ni++; } }); ct.divideScalar(nt); ci.divideScalar(ni);
    const b3inv = b[2].matrixWorld.clone().invert(), nLocal = ci.clone().sub(ct).transformDirection(b3inv); nLocal.y = 0; nLocal.normalize();
    let ylen = 0; eachVert(h, ['finger1-3'], b3inv, (p) => { ylen = Math.max(ylen, p.y); }); const pad = V(); let bestDot = -1e9; eachVert(h, ['finger1-3'], b3inv, (p) => { if (p.y < ylen * 0.45 || p.y > ylen * 0.8) return; const d = p.dot(nLocal) - 2 * Math.abs(p.x * nLocal.z - p.z * nLocal.x); if (d > bestDot) { bestDot = d; pad.copy(p); } });
    // which way each hinge flexes: the turn about the bone's own Z that carries the tip toward the pad's side
    const flexSign = [0, 0, 0]; writePose(h, h.poses.syringe_push); bare(h);
    const P = [0, 0, 0, 0, 0], qv = Q(), rv = V(), padW = V(), nW = V(), tgt = V(), zW = V(), LIM1 = 1.15, HMIN = -0.3, HMAX = 1.25;
    const apply = () => { const a = Math.hypot(P[0], P[1], P[2]); if (a > 1e-9) qv.setFromAxisAngle(rv.set(P[0] / a, P[1] / a, P[2] / a), a); else qv.identity(); b[0].quaternion.copy(ref[0]).multiply(qv); b[1].quaternion.copy(ref[1]).multiply(qv.setFromAxisAngle(ZP, P[3] * flexSign[1])); b[2].quaternion.copy(ref[2]).multiply(qv.setFromAxisAngle(ZP, P[4] * flexSign[2])); b[0].updateMatrixWorld(true); padW.copy(pad).applyMatrix4(b[2].matrixWorld); nW.copy(nLocal).transformDirection(b[2].matrixWorld); };
    for (const k of [1, 2]) { flexSign[k] = 1; P.fill(0); apply(); const base = padW.clone(), n0 = nW.clone(); P[k + 2] = 0.2; apply(); flexSign[k] = padW.sub(base).dot(n0) > 0 ? 1 : -1; } P.fill(0);
    const cost = () => { apply(); const a = Math.hypot(P[0], P[1], P[2]); let c = padW.distanceToSquared(tgt) * 1e6 + 80 * (1 - nW.dot(zW)); if (a > LIM1) c += 400 * (a - LIM1) ** 2; for (const k of [3, 4]) { if (P[k] < HMIN) c += 400 * (HMIN - P[k]) ** 2; if (P[k] > HMAX) c += 400 * (P[k] - HMAX) ** 2; } return c; };
    const solve = (G, d) => { tgt.set(0, 0, -d).applyMatrix4(G); zW.set(0, 0, 1).transformDirection(G); const step = [0.25, 0.25, 0.25, 0.25, 0.25]; let c = cost(), sweeps = 0;
      while (sweeps++ < 90 && step[0] > 0.0015) { let better = false; for (let k = 0; k < 5; k++) for (const sg of [-1, 1]) { const old = P[k]; P[k] = old + sg * step[k]; const t = cost(); if (t < c - 1e-9) { c = t; better = true; } else P[k] = old; } if (!better) for (let k = 0; k < 5; k++) step[k] /= 2; }
      apply(); return Math.sqrt(padW.distanceToSquared(tgt)) * 1000; };
    // how far to lower the syringe between the fingers: the least that lets the pad reach the press over the whole stroke
    const D0 = 0.010, D1 = 0.078, N = 24, ds = Array.from({ length: N }, (_, i) => D0 + (D1 - D0) * i / (N - 1)), mid = ds.findIndex((d) => d >= 0.018); let out = null;
    const pass = (drop, fine) => { const G = h.grip.syringe.clone().multiply(new THREE.Matrix4().makeTranslation(0, -drop, 0)), Ginv = G.clone().invert(), qs = new Float32Array(N * 12), miss = new Float32Array(N); let worst = 0;
      const run = (i) => { let off = 0, m = 0; for (let it = 0; it < (fine ? 3 : 1); it++) { m = solve(G, ds[i] + off); if (!fine) break; let pen = -1; eachVert(h, ['finger1-3', 'finger1-2'], Ginv, (p) => { if (Math.hypot(p.x, p.y) < 0.0085) pen = Math.max(pen, p.z + ds[i]); }); if (Math.abs(pen) < 2e-4 || pen < -0.5) break; off += pen; }      // the glove's surface, not only the pad's middle, is brought to the press
        miss[i] = m; worst = Math.max(worst, m); for (let k = 0; k < 3; k++) b[k].quaternion.toArray(qs, i * 12 + k * 4); };
      P.fill(0); run(mid); const keep = P.slice(); for (let i = mid + 1; i < N; i++) run(i); for (let k = 0; k < 5; k++) P[k] = keep[k]; for (let i = mid - 1; i >= 0; i--) run(i);
      return { drop, G, Ginv, ds, qs, miss, worstMm: +worst.toFixed(2), I }; };
    for (const drop of [0, 0.008, 0.016, 0.024]) { const cand = pass(drop, false); if (!out || cand.worstMm < out.worstMm - 0.05) out = cand; if (cand.worstMm < 0.6) break; }
    out = pass(out.drop, true);
    writePose(h, h.poses.relaxed); return out; })();
  /** Write the solved thumb for a plunger whose press is `d` behind the flange into a pose array (the other fingers are left as they are). */
  function thumbInto(arr, d) { const { ds, qs, I } = THUMB, n = ds.length, x = Math.min(n - 1, Math.max(0, (d - ds[0]) / (ds[n - 1] - ds[0]) * (n - 1))), i = Math.min(n - 2, Math.floor(x)), f = x - i; for (let k = 0; k < 3; k++) { q1.fromArray(qs, i * 12 + k * 4); q2.fromArray(qs, (i + 1) * 12 + k * 4); q1.slerp(q2, f); q1.toArray(arr, I[k] * 4); } }

  // 2. the pinch: where the thumb's and the index finger's pads are, and the pose closed onto a cylinder of a given radius
  const PINCH = new Map();
  function pinchFor(radius) { const key = Math.round(radius * 1e4); if (PINCH.has(key)) return PINCH.get(key); const h = HAND.L, tmp = h.poses.pinch.slice(), a = V(), b = V(), c = V(), mid = V(), z = V(), y = V(), frame = M(), inv = M();
    const fit = (e) => { writePose(h, mixPose(tmp, h.poses.open, h.poses.pinch, e)); bare(h); let na = 0, nb = 0; a.set(0, 0, 0); b.set(0, 0, 0); eachVert(h, ['finger1-3', 'finger2-3'], null, (p, nm) => { if (nm === 'finger1-3') { a.add(p); na++; } else { b.add(p); nb++; } }); a.divideScalar(na); b.divideScalar(nb);
      mid.addVectors(a, b).multiplyScalar(0.5); c.subVectors(a, b).normalize(); z.set(0, 0, 1).addScaledVector(c, -c.z).normalize(); y.crossVectors(z, c).normalize(); frame.makeBasis(c, y, z).setPosition(mid); inv.copy(frame).invert();      // x: index pad -> thumb pad; z: back toward the wrist; y: along the thing pinched
      let gt = 1e9, gi = 1e9; eachVert(h, ['finger1-3', 'finger2-3'], inv, (p, nm) => { const g = Math.hypot(p.x, p.z) - radius; if (nm === 'finger1-3') gt = Math.min(gt, g); else gi = Math.min(gi, g); }); return Math.min(gt, gi) + Math.max(gt, gi); };      // the two gaps added: zero when the opening equals the diameter
    let lo = 0.6, hi = 1.9, g = fit(1); if (g > 0) { for (let i = 0; i < 18; i++) { const e = (lo + hi) / 2; if (fit(e) > 0) lo = e; else hi = e; } } else { hi = 1; for (let i = 0; i < 18; i++) { const e = (lo + hi) / 2; if (fit(e) > 0) lo = e; else hi = e; } }
    const e = (lo + hi) / 2; fit(e); const out = { e, pose: tmp.slice(), frame: frame.clone(), inv: inv.clone(), authoredGapMm: +(g * 500).toFixed(2) }; writePose(h, h.poses.relaxed); PINCH.set(key, out); return out; }

  // ------------------------------------------------------------------ the vial (stand-in) for drawing up
  const vial = (() => { const g = new THREE.Group(); g.name = 'vial_standin'; const glass = new THREE.MeshPhysicalMaterial({ color: 0xf4f6f4, roughness: 0.12, transmission: 0.6, thickness: 0.003, transparent: true, opacity: 0.6 }), metal = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 0.9, roughness: 0.35 }), fluid = new THREE.MeshStandardMaterial({ color: 0xf2f0e6, roughness: 0.4 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(VIAL.r, VIAL.r, VIAL.h, 28), glass), drug = new THREE.Mesh(new THREE.CylinderGeometry(VIAL.r - 0.0014, VIAL.r - 0.0014, VIAL.h * 0.62, 24), fluid), neck = new THREE.Mesh(new THREE.CylinderGeometry(VIAL.neckR, VIAL.neckR, VIAL.neckH, 20), glass), cap = new THREE.Mesh(new THREE.CylinderGeometry(VIAL.capR, VIAL.capR, VIAL.capH, 24), metal);
    drug.position.y = -VIAL.h * 0.17; neck.position.y = -VIAL.h / 2 - VIAL.neckH / 2; cap.position.y = -VIAL.h / 2 - VIAL.neckH - VIAL.capH / 2; g.add(body, drug, neck, cap); g.matrixAutoUpdate = false; g.visible = false; rig.add(g); return g; })();      // +Y: the base; the stopper is at the -Y end
  const VIAL_END = VIAL.h / 2 + VIAL.neckH + VIAL.capH;

  // ------------------------------------------------------------------ the syringe as the kit made it
  /** What this file needs to know about a syringe row: the flange, the barrel's radius, the label, the tip. Measured from the meshes. */
  function geo(row) { if (row._hs) return row._hs; const g = row.g, fl = g.getObjectByName('flange'), tip = g.getObjectByName('tip'), barrel = g.getObjectByName('barrel'), lab = g.getObjectByName('label');
    g.updateWorldMatrix(true, true); const inv = g.matrixWorld.clone().invert(), flangeZ = fl && !fl.isMesh ? fl.position.z : -row.v.len / 2; let tipZ = 0.012, r = 0.0083;
    if (tip) { const bb = new THREE.Box3(); if (tip.isMesh) { tip.geometry.computeBoundingBox(); bb.copy(tip.geometry.boundingBox).applyMatrix4(m1.multiplyMatrices(inv, tip.matrixWorld)); tipZ = bb.max.z; } else tipZ = tip.position.z; }
    if (barrel && barrel.isMesh) { const p = barrel.geometry.attributes.position, mm = m1.multiplyMatrices(inv, barrel.matrixWorld); let best = 0; for (let i = 0; i < p.count; i++) { v1.fromBufferAttribute(p, i).applyMatrix4(mm); if (v1.z > flangeZ + 0.014 && v1.z < flangeZ + 0.05) best = Math.max(best, Math.hypot(v1.x, v1.y)); } if (best > 0.002) r = best; }
    const labelZ = flangeZ + 0.043;      // the middle of the label on the barrel (10 mL: label_center_m z = -0.0303, flange -0.0736)
    return (row._hs = { flangeZ, tipZ, r, lab, labelZ, flange: new THREE.Matrix4().makeTranslation(0, 0, flangeZ) }); }
  /** Distance from the finger flange back to the rear face of the plunger's thumb press, now (m). */
  const pressBack = (row) => geo(row).flangeZ - (row.thumb.z - 0.002 + row.v.plunger.position.z - (row.p0 || 0));

  // ------------------------------------------------------------------ the case this is shown in
  let K = null, prep = null, stage = 'none', portT = 0, portFit = null, lastCalm = false;
  const drawCam = { S: M(), V: M(), HL: M(), HLabel: M(), ready: false, r: 0 };      // the drawing-up layout, in the camera's frame
  /** The best turn of a hand about one axis of the thing it holds, so that its forearm points toward its shoulder. `make(phi, out)` writes the hand's frame (camera frame). */
  function bestTurn(h, make, out) { let best = -2; for (let i = 0; i < 36; i++) { make(i / 36 * Math.PI * 2, m3); v1.setFromMatrixPosition(m3); v2.copy(h.shoulder).sub(v1).normalize(); v3.set(0, 0, 1).transformDirection(m3); const d = v2.dot(v3); if (d > best) { best = d; out.copy(m3); } } return out; }
  function layoutDraw(row) { const G = geo(row), a = v4.set(...DRAW.axis).normalize().clone(), y = new THREE.Vector3(0, 0, -1).addScaledVector(a, a.z).normalize(), x = new THREE.Vector3().crossVectors(y, a).normalize(), R = HAND.R, L = HAND.L;      // the syringe's +Y away from you: its label side faces you
    const base = new THREE.Matrix4().makeBasis(x, y, a).setPosition(new THREE.Vector3(...DRAW.flange).addScaledVector(a, -G.flangeZ)), turn = new THREE.Matrix4();
        drawCam.S.copy(base).multiply(turn.makeRotationZ(DRAW.roll));
    // the vial on the same line, its stopper at the tip
    const vy = a.clone(), vx = new THREE.Vector3().crossVectors(vy, new THREE.Vector3(0, 0, 1)).normalize(), vz = new THREE.Vector3().crossVectors(vx, vy), tipC = new THREE.Vector3(0, 0, G.tipZ).applyMatrix4(drawCam.S);
    drawCam.V.makeBasis(vx, vy, vz).setPosition(tipC.addScaledVector(a, VIAL_END + 0.0005));
    const anchor = new THREE.Matrix4().makeTranslation(0, -VIAL.gripY, 0);      // the grip's origin on the vial's axis
    bestTurn(L, (phi, out) => { out.copy(drawCam.V).multiply(anchor).multiply(turn.makeRotationY(phi)).multiply(L.grip.laryngoscopeInv); }, drawCam.HL);
    // the label: the left hand pinches the barrel across its middle, from the side that brings its forearm toward its shoulder
    const P = pinchFor(G.r), onAxis = new THREE.Matrix4().makeTranslation(0, 0, G.labelZ), lay = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));      // pinch frame: y along the barrel
    bestTurn(L, (phi, out) => { out.copy(drawCam.S).multiply(onAxis).multiply(turn.makeRotationZ(phi)).multiply(lay).multiply(P.inv); }, m2); drawCam.HLabel.copy(m1.copy(drawCam.S).invert()).multiply(m2);      // kept in the syringe's frame
    drawCam.ready = true; drawCam.r = G.r; }
  function fitPort(row) { const e = K.port && (K.port.getObjectByName('port') || K.port); if (!e) return null; e.updateWorldMatrix(true, false); const P = pinchFor(0.0048), turn = new THREE.Matrix4(), lay = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)), on = new THREE.Matrix4().makeTranslation(0, 0, 0.012), out = new THREE.Matrix4(), pc = new THREE.Matrix4().multiplyMatrices(mCamInv, e.matrixWorld);
    bestTurn(HAND.L, (phi, o) => { o.copy(pc).multiply(on).multiply(turn.makeRotationZ(phi)).multiply(lay).multiply(P.inv); }, out); return { e, local: new THREE.Matrix4().copy(pc).invert().multiply(out), pose: P.pose }; }

  const isCalm = () => calmQ.matches || world.prefs.motion === false;
  function endPrep(putDown) { if (!prep) return; const row = prep.row, G = geo(row); if (G.lab) G.lab.visible = true; vial.visible = false; if (putDown) { row.g.position.copy(prep.home.pos); row.g.quaternion.copy(prep.home.quat); } prep = null; }
  function stepPrep(dt, calm) { const p = prep, row = p.row, G = geo(row); p.t += dt;
    if (p.phase === 'draw') { const T0 = calm ? 0 : DRAW.enterS, T1 = calm ? DRAW.calmS : DRAW.enterS + DRAW.drawS, k = calm ? 1 : Math.min(1, Math.max(0, (p.t - T0) / (T1 - T0))); p.k = ease(k); if (p.t >= T1 + (calm ? 0 : DRAW.holdS)) { p.phase = 'label'; p.t = 0; p.k = 1; } }
    else if (p.phase === 'label') { if (G.lab) G.lab.visible = calm || p.t >= FADE * 0.85; if (p.t >= (calm ? DRAW.calmS : DRAW.labelS)) { p.phase = 'tray'; p.t = 0; p.from.pos.copy(row.g.position); p.from.quat.copy(row.g.quaternion); } }
    if (p.phase === 'tray') { const k = calm ? 1 : Math.min(1, p.t / DRAW.trayS), e = ease(k); row.g.position.lerpVectors(p.from.pos, p.home.pos, e); row.g.quaternion.slerpQuaternions(p.from.quat, p.home.quat, e); if (k >= 1) { endPrep(true); return; } }
    else { m1.multiplyMatrices(mDraw, drawCam.S); if (row.g.parent && row.g.parent !== world.scene) m1.premultiply(m2.copy(row.g.parent.matrixWorld).invert()); m1.decompose(row.g.position, row.g.quaternion, v1); row.g.updateMatrixWorld(true);
      if (p.phase === 'draw') row.v.plunger.position.z = row.v.z0 + (row.v.plunger.position.z - row.v.z0) * p.k;      // the kit has just set the plunger to the drawn volume; show it part-way there
      vial.visible = p.phase === 'draw'; if (vial.visible) vial.matrix.multiplyMatrices(mDraw, drawCam.V); } }

  // ------------------------------------------------------------------ each frame, after hands.js has moved what is held
  function setHand(h, key, target, poseArr, calm, dt) {      // target: the hand's frame in the world (wrist at its origin), or null to leave
    if (key !== h.key) { if (!key && !h.has) { h.key = null; return; }
      h.from.set(h.cur); if (h.has) { h.fromPos.copy(h.pos); h.fromQuat.copy(h.quat); } h.k = calm ? 1 : 0; h.key = key; h.entering = !h.has; if (key) { h.has = true; h.node.visible = true; } }
    if (!h.has) return;
    if (h.key) { m1.multiplyMatrices(mCamInv, target).decompose(v1, q1, v2); if (h.entering) { h.fromPos.copy(v1).add(OFF); h.fromQuat.copy(q1); h.from.set(h.poses.relaxed); h.entering = false; } }
    else { v1.copy(h.fromPos).add(OFF); q1.copy(h.fromQuat); poseArr = h.poses.relaxed; }
    h.k = Math.min(1, h.k + dt / FADE); const e = h.k >= 1 ? 1 : ease(h.k);
    for (let i = 0; i < h.n; i++) { q2.fromArray(h.from, i * 4); q3.fromArray(poseArr, i * 4); if (e > 0) q2.slerp(q3, e); q2.toArray(h.cur, i * 4); h.list[i].quaternion.copy(q2); }
    h.pos.lerpVectors(h.fromPos, v1, e); h.quat.slerpQuaternions(h.fromQuat, q1, e);
    if (!h.key && h.k >= 1) { h.has = false; h.node.visible = false; return; }
    // the hand's frame in the world, then the wrist bent so the forearm runs toward the shoulder, and the forearm lengthened to reach it
    m1.compose(h.pos, h.quat, ONE).premultiply(camera.matrixWorld); v1.setFromMatrixPosition(m1); v2.copy(h.shoulder).applyMatrix4(camera.matrixWorld).sub(v1); const len = v2.length();
    q1.setFromRotationMatrix(m1); v2.normalize().applyQuaternion(q2.copy(q1).invert());      // the wanted forearm direction, in the hand's frame
    let ang = Math.acos(Math.min(1, Math.max(-1, v2.z))); v3.crossVectors(ZP, v2); if (v3.lengthSq() < 1e-10) { v3.set(1, 0, 0); ang = 0; } else v3.normalize(); ang = Math.min(ang, WRIST_MAX);
    q2.setFromAxisAngle(v3, ang); h.node.matrix.copy(m1).multiply(m2.makeRotationFromQuaternion(q2)); h.node.matrixWorldNeedsUpdate = true;
    q3.copy(q2).invert(); h.wrist.quaternion.copy(h.lowerQInv).multiply(q3).multiply(h.lowerQ).multiply(h.wristRest);
    h.ext.position.copy(h.extDir).multiplyScalar(Math.max(0, Math.min(1.4, len) - FOREARM)); h.bend = ang;
  }
  function late(dt) {
    if (!K) { if (rig.visible) rig.visible = false; return; }
    const calm = isCalm(), on = world.prefs.hands !== false && world.firstPerson, R = HAND.R, L = HAND.L, held = hands.held, hr = held && held.sid ? K.rows.get(held.sid) : null;
    camera.updateMatrixWorld(); mCamInv.copy(camera.matrixWorld).invert();
    if (prep && (hr === prep.row || !on || !K.rows.has(prep.row.s.id) || prep.row.connected)) endPrep(hr !== prep.row && !prep.row.connected);
    if (prep) { const ins = world.insets || { r: 0, b: 0 }, w = innerWidth || 1, h = innerHeight || 1; mDraw.makeTranslation(-(ins.r / w) * 0.45 - (camera.aspect < 0.8 ? 0.05 : 0), (ins.b / h) * 0.3, 0).premultiply(camera.matrixWorld); stepPrep(dt, calm); }      // the same shift hands.js gives what you hold: out from under a panel, and inward on a narrow screen
    let row = null, pushing = false, left = null;
    if (!on) stage = 'none';
    else if (prep && prep.phase !== 'tray') { row = prep.row; left = prep.phase === 'draw' ? 'vial' : 'label'; stage = prep.phase; }
    else if (hr) { row = hr; stage = 'hold'; }
    else if (K.onPort) { const o = K.onPort, hov = hands.hover; pushing = !!K.pushing && K.pushing.row === o; const near = o.g.getWorldPosition(v1).distanceTo(camera.getWorldPosition(v2)) <= ARM; if (near && (pushing || (hov && (hov === o.thing || hov === o.push)))) portT = LINGER; else portT = near ? portT - dt : 0;
      if (portT > 0) { row = o; left = 'port'; stage = pushing ? 'push' : 'port'; } else stage = 'none'; }
    else stage = 'none';
    if (stage !== 'port' && stage !== 'push') portFit = null;
    // right hand: on the syringe, the thumb where the plunger's press is
    if (row) { const G = geo(row); row.g.updateWorldMatrix(true, false); m3.multiplyMatrices(row.g.matrixWorld, G.flange).multiply(THUMB.Ginv);
      if (!(calm && pushing)) { R.t = pressBack(row); thumbInto(R.tgt, R.t); }      // reduced motion: the thumb is set when the press begins and ends, and is still between
      setHand(R, pushing ? 'syringe_push' : 'syringe_hold', m3, R.tgt, calm, dt); }
    else setHand(R, null, null, null, calm, dt);
    // left hand: the vial, the label, or the port
    if (left === 'vial') { m3.multiplyMatrices(mDraw, drawCam.HL); setHand(L, 'laryngoscope_grip', m3, L.poses.laryngoscope_grip, calm, dt); }
    else if (left === 'label') { m3.multiplyMatrices(row.g.matrixWorld, drawCam.HLabel); setHand(L, 'pinch', m3, pinchFor(drawCam.r).pose, calm, dt); }
    else if (left === 'port' && (portFit ||= fitPort(row))) { portFit.e.updateWorldMatrix(true, false); m3.multiplyMatrices(portFit.e.matrixWorld, portFit.local); setHand(L, 'pinch', m3, portFit.pose, calm, dt); }
    else setHand(L, null, null, null, calm, dt);
    lastCalm = calm; const show = R.has || L.has || vial.visible; if (rig.visible !== show) rig.visible = show;
  }
  { const base = hands.update; hands.update = (dt) => { base(dt); try { late(dt); } catch (e) { if (!late.warned) { late.warned = true; console.warn('hands: the picture of the hands stopped', e); } rig.visible = false; } }; }      // runs after hands.js has moved what is held, so the hand and the syringe are drawn at the same place in the same frame

  // ------------------------------------------------------------------ what kit_drugs.js calls
  const api = {
    /** A case begins. `k` gives the kit's own things as they are now: rows, onPort, pushing, port, ctx. */
    begin(k) { K = k; prep = null; stage = 'none'; portT = 0; portFit = null; const at = camera.getWorldPosition(new THREE.Vector3()), room = k.ctx && k.ctx.room;
      if (!placed) { world.place(root, { at, room, envI: 0.5, shadow: false }); placed = true; root.traverse((o) => { if (o.isMesh) { o.castShadow = false; if (o.isSkinnedMesh) o.frustumCulled = false; } }); } else world.move(root, { at, room }); },
    end() { endPrep(false); K = null; rig.visible = false; for (const h of [HAND.L, HAND.R]) { h.has = false; h.key = null; h.node.visible = false; } vial.visible = false; stage = 'none'; },
    /** The kit has just put a newly drawn syringe on the tray: show it being drawn up and labeled, if you are standing at the worktop looking at it. */
    drawn(row) { if (!K || prep || hands.held || world.prefs.hands === false || !world.firstPerson || row.s.givenMg > 0 || row.connected) return false;
      camera.updateMatrixWorld(); const d = v1.copy(row.g.position).distanceTo(camera.getWorldPosition(v2)); v1.project(camera); if (d > NEAR_WORKTOP || Math.abs(v1.x) > 2.6 || Math.abs(v1.y) > 1.6 || v1.z > 1) return false;      // near the worktop and turned toward it (on a narrow screen the tray itself is off the side of the picture at the Machine stand)
      layoutDraw(row); prep = { row, phase: 'draw', t: 0, k: 0, home: { pos: row.g.position.clone(), quat: row.g.quaternion.clone() }, from: { pos: V(), quat: Q() } }; const G = geo(row); if (G.lab) G.lab.visible = false; return true; },
    /** The turn of a syringe about its own axis on the port that puts the back of the hand up and a little toward you (a Luer connection turns freely). */
    portQuat(q) { const a = v1.set(0, 0, 1).applyQuaternion(q), up = v2.set(0.35, 1, 0).applyQuaternion(camera.getWorldQuaternion(q1)).addScaledVector(a, -v2.dot(a)); if (up.lengthSq() < 1e-6) return q.clone(); up.normalize(); const y = v3.set(0, 1, 0).applyQuaternion(q); return new THREE.Quaternion().setFromAxisAngle(a, Math.atan2(v4.crossVectors(y, up).dot(a), y.dot(up))).multiply(q); },
    /** For checks: what is shown now. */
    state() { return { loaded: true, stage, shown: { L: rig.visible && HAND.L.has, R: rig.visible && HAND.R.has }, pose: { L: HAND.L.has ? HAND.L.key : null, R: HAND.R.has ? HAND.R.key : null }, fade: { L: +HAND.L.k.toFixed(3), R: +HAND.R.k.toFixed(3) }, thumbAtMm: +(HAND.R.t * 1000).toFixed(2), calm: isCalm(), prep: prep ? prep.phase : null, vial: vial.visible, tris, calls, thumbSolve: { dropMm: THUMB.drop * 1000, worstMissMm: THUMB.worstMm, fromMm: THUMB.ds[0] * 1000, toMm: THUMB.ds[THUMB.ds.length - 1] * 1000 } }; },
    /** For checks: distances between the gloves and what they hold (mm; negative = the glove is inside the thing), and where the hands are on the screen. Not for use every frame. */
    measure() { const out = { stage, gapsMm: {}, boxes: {}, cut: {}, nearMm: {}, wristBendDeg: {} }, row = prep ? prep.row : (hands.held && hands.held.sid ? K && K.rows.get(hands.held.sid) : K && K.onPort), w = innerWidth, h = innerHeight; rig.updateMatrixWorld(true);
      if (row && HAND.R.has) { const G = geo(row), inv = new THREE.Matrix4().copy(row.g.matrixWorld).invert(), back = G.flangeZ - pressBack(row); let gi = 1e9, gm = 1e9, gt = 1e9, lat = 0;
        eachVert(HAND.R, ['finger2-2', 'finger2-3', 'finger3-2', 'finger3-3', 'finger2-1', 'finger3-1'], inv, (p, nm) => { if (p.z < G.flangeZ + 0.002 || p.z > G.flangeZ + 0.06) return; const g = Math.hypot(p.x, p.y) - G.r; if (nm[6] === '2') gi = Math.min(gi, g); else gm = Math.min(gm, g); });
        eachVert(HAND.R, ['finger1-3'], inv, (p) => { const r = Math.hypot(p.x, p.y); if (r < 0.008 && back - p.z < gt) { gt = back - p.z; lat = r; } });
        Object.assign(out.gapsMm, { indexToBarrel: +(gi * 1000).toFixed(2), middleToBarrel: +(gm * 1000).toFixed(2), thumbToPlunger: +(gt * 1000).toFixed(2), thumbOffAxis: +(lat * 1000).toFixed(2) }); out.syringe = { barrelOdMm: +(G.r * 2000).toFixed(2), flangeToPressMm: +(pressBack(row) * 1000).toFixed(2), poseBarrelOdMm: 16.6 }; }
      if (HAND.L.has && HAND.L.key) { let frameInv = null, r = 0, name = '';
        if (stage === 'draw') { frameInv = new THREE.Matrix4().copy(vial.matrix).invert().premultiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)); r = VIAL.r; name = 'leftToVial'; }      // cylinder axis -> z
        else if (stage === 'label' && row) { frameInv = new THREE.Matrix4().copy(row.g.matrixWorld).invert(); r = geo(row).r; name = 'leftToBarrel'; }
        else if (portFit) { frameInv = new THREE.Matrix4().copy(portFit.e.matrixWorld).invert(); r = 0.0048; name = 'leftToPort'; }
        if (frameInv) { let gt = 1e9, gf = 1e9; eachVert(HAND.L, ['finger1-3', 'finger1-2'], frameInv, (p) => { gt = Math.min(gt, Math.hypot(p.x, p.y) - r); }); eachVert(HAND.L, name === 'leftToVial' ? FINGER_BONES : ['finger2-3', 'finger2-2'], frameInv, (p) => { gf = Math.min(gf, Math.hypot(p.x, p.y) - r); }); out.gapsMm[name] = { thumb: +(gt * 1000).toFixed(2), fingers: +(gf * 1000).toFixed(2) }; } }
      for (const s of ['L', 'R']) { const H = HAND[s]; if (!H.has || !rig.visible) { out.boxes[s] = null; continue; } let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, near = 1e9, n = 0; const all = Object.keys(H.groups);
        eachVert(H, all, null, (p) => { v2.copy(p).applyMatrix4(mCamInv); const depth = -v2.z; v2.copy(p).project(camera); if (v2.z > 1 || v2.z < -1 || Math.abs(v2.x) > 1 || Math.abs(v2.y) > 1) return; n++; near = Math.min(near, depth); const x = (v2.x + 1) / 2 * w, y = (1 - v2.y) / 2 * h; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
        out.boxes[s] = n ? [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)] : null; out.nearMm[s] = n ? Math.round(near * 1000) : null; out.wristBendDeg[s] = +(H.bend * 180 / Math.PI).toFixed(1);
        v2.set(0, 0, FOREARM + H.ext.position.length()).applyMatrix4(H.node.matrixWorld).project(camera); out.cut[s] = { inFrame: v2.z < 1 && v2.z > -1 && Math.abs(v2.x) < 1 && Math.abs(v2.y) < 1, forearmM: +(FOREARM + H.ext.position.length()).toFixed(3) }; }
      out.cameraNearMm = Math.round(camera.near * 1000); return out; },
    DRAW, SHOULDER, fits: { get thumb() { return THUMB; }, pinch: (r) => { const p = pinchFor(r); return { e: +p.e.toFixed(3), authoredGapMm: p.authoredGapMm }; } }, HAND, tris, calls,
  };
  api.tris = tris; api.calls = calls; return api;
}
