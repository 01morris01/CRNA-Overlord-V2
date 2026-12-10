/** or_tube_probe.js: FOR CHECKS AND EVIDENCE ONLY. Nothing in the game calls it (js/or_tube.js hangs it on the kit as kit.probe; tools/tube_align_probe.py and
 *  tools/tube_diag_view.py read it). It moves the tube by the same function the controls call, settles the drawing where the state says (no easing), and reports,
 *  in the airway asset's frame and in millimetres, every place the code puts a point it calls "the tip", the cuff, the teeth mark, so that the drawn tube, the route
 *  the model decided on and the state the engine is given can be compared number to number. It also reports the clearance between the drawn tube and each tongue
 *  (the asset's own, seen through the mouth, and the figure's) and cuts the drawn meshes by a plane for the diagnostic side view.
 *
 *  Nothing here is clinical content or an anatomical assumption of its own: it measures what the game has drawn and what the model has decided. */
import * as THREE from 'three';
import { zoneAt, vec } from './airway_model.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mm = (v) => [+(v.x * 1000).toFixed(2), +(v.y * 1000).toFixed(2), +(v.z * 1000).toFixed(2)];
const mmA = (a) => (a ? a.map((x) => +(x * 1000).toFixed(2)) : null);

/** env: { view, tube, bend, onTube, TT, ETT, st(), A(), ctx(), tubePose, scopePose, jawWant, cp, cq, moveTube, setAim, evalBlade, scope, last() } */
export function makeProbe(env) {
  const { view, tube, bend, onTube, TT, ETT } = env;
  const toA = (w, out = V()) => view.toAsset(w, out);

  /** Draw exactly where the state says, with no easing (a measurement must not depend on frame time). */
  function settle() {
    const ctx = env.ctx(), st = env.st(); if (!ctx || !ctx.P || !st) return false; const P = ctx.P, sc = st.scope, tb = st.tube;
    if (env.headNow) env.headNow(); st.jaw = env.jawWant(); if (st.tube.where === 'mouth') { env.refresh(); env.dentNow(); } if (P.morph) P.morph('jawOpen', st.jaw); P.root.updateWorldMatrix(true, true);
    if (sc.where === 'mouth') { env.scopePose(env.cp, env.cq); env.scope().position.copy(env.cp); env.scope().quaternion.copy(env.cq); }
    if (tb.where === 'mouth') { env.tubePose(env.cp, env.cq); tube.position.copy(env.cp); tube.quaternion.copy(env.cq); tube.scale.setScalar(1); }
    view.morphs(env.last().morphs); P.root.updateWorldMatrix(true, true); tube.updateMatrixWorld(true); return true;
  }
  /** A point of the DRAWN tube's centre line, s metres from its machine end (the model's own frame, at the present bend), in the asset frame. */
  const centre = (s) => toA(tube.localToWorld(onTube(s, V())));
  const axisAt = (s) => { const a = centre(s - 0.0005), b = centre(s + 0.0005); return b.sub(a).normalize(); };
  const meshes = (re) => { const out = []; tube.traverse((o) => { if (o.isMesh && re.test(o.name) && o.parent && !/numerals/.test(o.parent.name)) out.push(o); }); return out; };
  /** The extent along the tube (s, in the bent frame) of the vertices of a mesh; `from`: only vertices with s above this. */
  function sSpan(mesh, from = -9) {
    const p = mesh.geometry.attributes.position, v = V(); let lo = 9, hi = -9, vHi = null, vLo = null; const keep = [];
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (mesh.morphTargetInfluences && mesh.morphTargetInfluences.some((k) => k)) mesh.getVertexPosition(i, v); const s = bend.sOf(v.y, v.z); if (s < from) continue; keep.push([s, v.x, v.y, v.z]); if (s > hi) { hi = s; vHi = v.clone(); } if (s < lo) { lo = s; vLo = v.clone(); } }
    return { lo, hi, vHi, vLo, keep };
  }
  // ---- the teeth: where the figure's incisors are NOW (asset frame): the upper edge is fixed, the lower follows the jaw morph (linear in it, as js/or_tube.js evalBlade reads it)
  function teethNow() {
    const A = env.A(), st = env.st(), U = V(...A.incU), L0 = V(...A.incL), k = Math.max(0, st.jaw / env.JAW_MAX), L = U.clone().lerp(L0, k); return { U, L, d: L.clone().sub(U) };
  }
  /** Where the drawn tube's centre line crosses the plane through the two incisors' edges (the plane stands across the sagittal plane): the s of the crossing, and where between the edges (0 = upper, 1 = lower). */
  function teethCross(sFrom = 0.0, sTo = ETT.LEN) {
    const { U, L, d } = teethNow(), n = V().crossVectors(V(1, 0, 0), d).normalize(); let prev = null, cross = null;
    for (let s = sTo; s >= sFrom; s -= 0.0005) { const g = centre(s).sub(U).dot(n); if (prev && prev.g > 0 && g <= 0) { const k = prev.g / (prev.g - g), ss = prev.s + (s - prev.s) * k, P = centre(ss); cross = { s: ss, p: P, t: P.clone().sub(U).dot(d) / d.lengthSq(), sideX: P.x }; break; } prev = { s, g }; }
    return cross;
  }
  /** Everything one row of the table needs. */
  function frame() {
    settle(); const A = env.A(), st = env.st(), tb = st.tube, m = tb.m, R = bend.radius, LEN = ETT.LEN; tube.updateMatrixWorld(true);
    const tipC = centre(LEN), tub = meshes(/^tube/)[0], cuff = meshes(/^cuff$/)[0], marks = meshes(/^marks/);
    const end = tub ? sSpan(tub, LEN - 0.03) : null, cuffS = cuff ? sSpan(cuff) : null;
    const wv = (mesh, v) => toA(mesh.localToWorld(v.clone())); const tipNode = tube.getObjectByName('tip'), cuffNode = tube.getObjectByName('cuff_center');
    const cross = teethCross(); const { U, L, d } = teethNow(); const tipVertex = end && end.vHi ? wv(tub, end.vHi) : null; const endRing = end ? end.keep.filter((k) => k[0] > LEN - 0.012).map((k) => k[0]) : [];
    const E = V(...(env.entryNow ? env.entryNow() : A.tubeEntry));
    const centreline = []; for (let s = Math.max(0, LEN - Math.max(m.L, 0.04) - 0.09); s <= LEN + 1e-9; s += 0.004) centreline.push(mmA(centre(s).toArray()));
    const gate = m.gate ? m.gate.p : null;
    const cm = env.centreOf(); let cdev = null; if (cm.length) { cdev = 0; const dr = []; for (let s = LEN - m.L; s <= LEN + 1e-9; s += 0.002) dr.push(centre(s)); for (const p of cm) { let b = 1e9; for (const q of dr) b = Math.min(b, q.distanceTo(V(...p))); cdev = Math.max(cdev, b); } cdev = +(cdev * 1000).toFixed(2); }
    // WHERE THE DRAWN TUBE ACTUALLY WENT, read from the mesh and run through the model's own zone test (zoneAt) with no help from the model's route:
    // the drawn centre line's crossing of the plane through the oesophageal inlet that holds the aim directions, and the drawn tip against the tracheal axis.
    const Fcl = (P) => vec.dot(vec.sub(P.toArray(), A.eso), A.aimFwd);
    const nAim = V(...vec.cross(A.aimFwd, [1, 0, 0])).normalize(); let pre = null, hit = null, sHit = null;
    for (let s = Math.max(0, LEN - Math.max(m.L, 0.04) - 0.09); s <= LEN + 1e-9; s += 0.0005) { const P = centre(s), g = P.clone().sub(V(...A.eso)).dot(nAim); if (pre && pre.g * g <= 0) { const k = pre.g / (pre.g - g || 1e-12), Q = pre.P.clone().lerp(P, k); hit = Q; sHit = pre.s + (s - pre.s) * k; break; } pre = { P, g, s }; }
    const open = env.last().glottisOpen == null ? 1 : env.last().glottisOpen;
    const drawnRoute = hit ? { crossX_mm: +(hit.x * 1000).toFixed(2), crossF_mm: +(Fcl(hit) * 1000).toFixed(2), zone: zoneAt(A, hit.x, Fcl(hit), open), crossAt: mmA(hit.toArray()) } : { zone: null };
    const tipRel = tipC.clone().sub(V(...A.glottis)), tdir = V(...A.tracheaDir), axial = tipRel.dot(tdir), lat = tipRel.clone().addScaledVector(tdir, -axial).length();
    drawnRoute.cuffBelowFoldsDrawn_mm = hit ? +(((LEN - sHit) - TT.cuff1) * 1000).toFixed(1) : null;      // how far below the aim plane (where the drawn centre line crosses the folds' level) the cuff's upper end lies, along the drawn tube
    drawnRoute.tipAxialFromCords_mm = +(axial * 1000).toFixed(1); drawnRoute.tipFromTrachealAxis_mm = +(lat * 1000).toFixed(1);
    { let worst = 0; for (let s = LEN - Math.min(m.q || 0, 0.12); s <= LEN + 1e-9; s += 0.004) { const r = centre(s).sub(V(...A.glottis)), a = r.dot(tdir); if (a < 0.005) continue; worst = Math.max(worst, r.addScaledVector(tdir, -a).length()); } drawnRoute.worstFromTrachealAxisBelowCords_mm = +(worst * 1000).toFixed(1); }
    let blade = null; if (st.scope.where === 'mouth') { const L = env.last(), sc = env.scope(); sc.updateWorldMatrix(true, false); const bt = toA(sc.localToWorld(env.bladeTipLocal())), dd = (p) => (p ? +(bt.distanceTo(V(...p)) * 1000).toFixed(2) : null);
      blade = { kind: st.scope.blade, contact: L.contact, seat: L.seat, epiglottis: +L.epiglottis.toFixed(3), lift: +st.scope.lift.toFixed(3), tipDrawn: mmA(bt.toArray()), toMacSeat_mm: dd(A.macSeat), toMillerSeat_mm: dd(A.millerSeat), toVallecula0_mm: dd(A.vall0), toEpiglottisTipNow_mm: dd(A.epiTip(L.epiglottis)), alongMouthAxis_mm: +(A.dAlong(bt.toArray()) * 1000).toFixed(1), tongue: L.tongue, morphs: L.morphs }; }
    return {
      bladeInfo: blade,
      jaw: +st.jaw.toFixed(3), blade: st.scope.where === 'mouth' ? st.scope.blade : null, bendR_mm: +(R * 1000).toFixed(1),
      model: { L_mm: +(m.L * 1000).toFixed(1), q_mm: +(m.q * 1000).toFixed(1), route: m.route, state: m.state, blocked: m.blocked, depthCm: m.depthCm, tip: mmA(m.tip), entry: mmA(E.toArray()), gate: mmA(gate), cuffBelowFolds_mm: m.cuffBelowFoldsM == null ? null : +(m.cuffBelowFoldsM * 1000).toFixed(1), tipToCarina_mm: m.tipToCarinaM == null ? null : +(m.tipToCarinaM * 1000).toFixed(1), bendRadius_mm: m.bendR ? +(m.bendR * 1000).toFixed(1) : null },
      drawn: { tipCentre: mmA(tipC.toArray()), tipVertexMax: tipVertex && mmA(tipVertex.toArray()), endFace_s_mm: endRing.length ? [+(Math.min(...endRing) * 1000).toFixed(2), +(Math.max(...endRing) * 1000).toFixed(2)] : null, visibleTipAxial_mm: end ? +((end.hi - LEN) * 1000).toFixed(3) : null, tipNode: tipNode ? mmA(toA(tipNode.getWorldPosition(V())).toArray()) : null,
        cuff_s_mm: cuffS ? [+(cuffS.lo * 1000).toFixed(1), +(cuffS.hi * 1000).toFixed(1)] : null, cuffFromTip_mm: cuffS ? [+((LEN - cuffS.hi) * 1000).toFixed(1), +((LEN - cuffS.lo) * 1000).toFixed(1)] : null, cuffNode: cuffNode ? mmA(toA(cuffNode.getWorldPosition(V())).toArray()) : null,
        teethCross: cross ? { depth_mm: +((LEN - cross.s) * 1000).toFixed(1), betweenEdges: +cross.t.toFixed(3), x_mm: +(cross.sideX * 1000).toFixed(1), at: mmA(cross.p.toArray()) } : null,
        tipToModelTip_mm: m.tip ? +(tipC.distanceTo(V(...m.tip)) * 1000).toFixed(2) : null, vertexTipToModelTip_mm: m.tip && tipVertex ? +(tipVertex.distanceTo(V(...m.tip)) * 1000).toFixed(2) : null,
        cuffDistalAtModel: null },
      teeth: { upper: mmA(U.toArray()), lower: mmA(L.toArray()), opening_mm: +(d.length() * 1000).toFixed(1) }, centreline,
      drawnRoute, centreModelVsDrawn_mm: cdev,
      anatomy: { epiTip: mmA(A.epiTip(env.last().epiglottis)), vallecula: mmA(A.macSeat), glottis: mmA(A.glottis), carina: mmA(A.carina), eso: mmA(A.eso), incU: mmA(A.incU), incL: mmA(A.incL), mouth: mmA(A.mouth), tracheaLen_mm: +(A.tracheaLen * 1000).toFixed(1) },
    };
  }

  // ---- triangles of the two tongues and of anything else, in the asset frame
  const inv = new THREE.Matrix4();
  function trisOf(mesh, keep = null) {
    const g = mesh.geometry, ix = g.index, pc = g.attributes.position.count, n = ix ? ix.count : pc, out = []; mesh.updateWorldMatrix(true, false); inv.copy(view.holder.matrixWorld).invert(); const m4 = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld), cache = new Map(), v = V();
    const at = (i) => { let c = cache.get(i); if (!c) { mesh.getVertexPosition(i, v); c = v.clone().applyMatrix4(mesh.isSkinnedMesh ? inv.clone().multiply(new THREE.Matrix4()) : m4); if (mesh.isSkinnedMesh) { mesh.getVertexPosition(i, v); c = v.clone().applyMatrix4(mesh.matrixWorld).applyMatrix4(inv); } cache.set(i, c); } return c; };
    for (let k = 0; k + 2 < n; k += 3) { const a = ix ? ix.getX(k) : k, b = ix ? ix.getX(k + 1) : k + 1, c = ix ? ix.getX(k + 2) : k + 2; if (keep && !keep(a, b, c)) continue; out.push([at(a), at(b), at(c)]); }
    return out;
  }
  function nearestOnTri(p, a, b, c, out) {      // Ericson, Real-Time Collision Detection: the closest point of triangle abc to p
    const ab = b.clone().sub(a), ac = c.clone().sub(a), ap = p.clone().sub(a), d1 = ab.dot(ap), d2 = ac.dot(ap); if (d1 <= 0 && d2 <= 0) return out.copy(a);
    const bp = p.clone().sub(b), d3 = ab.dot(bp), d4 = ac.dot(bp); if (d3 >= 0 && d4 <= d3) return out.copy(b); const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return out.copy(a).addScaledVector(ab, d1 / (d1 - d3));
    const cp = p.clone().sub(c), d5 = ab.dot(cp), d6 = ac.dot(cp); if (d6 >= 0 && d5 <= d6) return out.copy(c); const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return out.copy(a).addScaledVector(ac, d2 / (d2 - d6));
    const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return out.copy(b).addScaledVector(c.clone().sub(b), (d4 - d3) / ((d4 - d3) + (d5 - d6)));
    const den = 1 / (va + vb + vc); return out.copy(a).addScaledVector(ab, vb * den).addScaledVector(ac, vc * den);
  }
  /** Which tongues exist as triangles right now. The asset's tongue is the lining vertices its own `_structure` attribute marks 7. */
  function tongues() {
    const out = { key: view.registration, asset: [], figure: [] }, g = view.mucosa.geometry, own = g.attributes._structure || g.attributes._STRUCTURE;
    if (own) out.asset = trisOf(view.mucosa, (a, b, c) => own.getX(a) === 7 && own.getX(b) === 7 && own.getX(c) === 7);
    for (const t of view.figureTongue) out.figure.push(...trisOf(t)); return out;
  }
  /** Clearance of the drawn tube's surface from a set of triangles: for every 2 mm of the tube from `s0` to `s1` (s from the machine end), the distance from the centre line to the nearest triangle less the
   *  tube's radius. Negative = the surface lies within the tube's radius of the centre line: the shaft touches or passes through it (a sheet that the shaft crosses must come within the radius at the crossing,
   *  so no sign of the sheet's side is needed). Returns the smallest, where it is, and how many samples were within `reach` of the sheet. */
  function clearance(tris, s0, s1, { reach = 0.03 } = {}) {
    if (!tris.length) return null; const r = TT.od / 2, q = V(), best = V(); let min = { c: 1e9 }, near = 0, n = 0;
    for (let s = s0; s <= s1; s += 0.002) { const p = centre(s); let bd = 1e9; for (let i = 0; i < tris.length; i++) { const t = tris[i]; nearestOnTri(p, t[0], t[1], t[2], q); const d = q.distanceToSquared(p); if (d < bd) { bd = d; best.copy(q); } }
      const d = Math.sqrt(bd); n++; if (d > reach) continue; near++; if (d - r < min.c) min = { c: d - r, s, at: mmA(p.toArray()), nearest: mmA(best.toArray()) }; }
    return { min_mm: min.c > 1e8 ? null : +(min.c * 1000).toFixed(2), s_from_tip_mm: min.s == null ? null : +((ETT.LEN - min.s) * 1000).toFixed(1), at: min.at, nearest: min.nearest, samplesNear: near, samples: n };
  }
  function tongueClear() {
    settle(); const st = env.st(), m = st.tube.m, t = tongues(), s1 = ETT.LEN, tc = teethCross(), s0 = Math.max(0, tc ? tc.s - 0.004 : ETT.LEN - m.L - 0.004);
    // the figure's own tongue is a closed solid hidden by the game while a blade or a tube is in the mouth; it is reported (figureVisible says whether it is drawn) but the tongue seen through the mouth is the asset's
    const asset = clearance(t.asset, s0, s1); return { asset, penetrates: !!asset && asset.min_mm != null && asset.min_mm < 0.5, figure: clearance(t.figure, s0, s1), assetTris: t.asset.length, figureTris: t.figure.length, figureVisible: view.figureTongue.some((o) => o.visible), dented: view.tongueDented, refined: view.refined };
  }

  // ---- the diagnostic section: every drawn surface cut by the plane x = x0 (asset frame), as segments [y1, z1, y2, z2] in mm
  function slice(tris, x0) {
    const out = []; for (const [a, b, c] of tris) { const pts = []; for (const [p, q] of [[a, b], [b, c], [c, a]]) { const da = p.x - x0, db = q.x - x0; if ((da < 0) !== (db < 0) || da === 0) { const k = da / (da - db || 1e-12); pts.push([p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k]); } } if (pts.length >= 2) out.push([+(pts[0][0] * 1000).toFixed(1), +(pts[0][1] * 1000).toFixed(1), +(pts[1][0] * 1000).toFixed(1), +(pts[1][1] * 1000).toFixed(1)]); }
    return out;
  }
  function section(x0) {
    settle(); const ctx = env.ctx(), P = ctx.P, near = V(...env.A().mouth), nearW = view.toWorld(near), res = {}; const own = view.mucosa.geometry.attributes._structure || view.mucosa.geometry.attributes._STRUCTURE;
    res.lining = slice(trisOf(view.mucosa, own ? (a, b, c) => own.getX(a) !== 7 && own.getX(a) !== 8 : null), x0); res.tongueAsset = slice(tongues().asset, x0);
    if (own) res.palate = slice(trisOf(view.mucosa, (a, b, c) => own.getX(a) === 8 && own.getX(b) === 8), x0);
    res.tongueFigure = slice(tongues().figure, x0);
    const solid = []; P.root.traverse((o) => { if (!o.isMesh || !o.visible) return; for (let q = o; q && q !== P.root; q = q.parent) if (/^(laryngoscope|tracheal_tube|airway_view)/.test(q.name)) return; if (/^teeth/i.test(o.name)) res.__t = (res.__t || []).concat(o); else if (/^(body|head)/i.test(o.name) || o.isSkinnedMesh) solid.push(o); });
    const win = 0.22; res.skin = []; for (const o of solid) { const keep = null; const g = o.geometry, ix = g.index, pc = g.attributes.position.count, v = V(), ok = new Uint8Array(pc); o.updateWorldMatrix(true, false); inv.copy(view.holder.matrixWorld).invert();
      const pa = new Array(pc); for (let i = 0; i < pc; i++) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); if (v.distanceTo(nearW) < win) { ok[i] = 1; pa[i] = v.clone().applyMatrix4(inv); } }
      const tr = []; const n = ix ? ix.count : pc; for (let k = 0; k + 2 < n; k += 3) { const a = ix ? ix.getX(k) : k, b = ix ? ix.getX(k + 1) : k + 1, c = ix ? ix.getX(k + 2) : k + 2; if (ok[a] && ok[b] && ok[c]) tr.push([pa[a], pa[b], pa[c]]); } res.skin.push(...slice(tr, x0)); }
    res.teeth = []; for (const o of res.__t || []) res.teeth.push(...slice(trisOf(o), x0)); delete res.__t;
    // the tube: its drawn triangles cut by the plane through its centre line (a plane x = x0 would miss it when it lies to one side), as the outline
    const tub = meshes(/^tube/)[0]; res.tube = tub ? slice(trisOf(tub), x0) : []; res.cuff = []; const cf = meshes(/^cuff$/)[0]; if (cf) res.cuff = slice(trisOf(cf), x0);
    return res;
  }
  /** For debugging the tongue's response: the nearest tongue VERTEX to the drawn centre line, and the longest edge among the tongue's triangles (mm). */
  function tongueVertexMin() { settle(); const g = view.mucosa.geometry, own = g.attributes._structure, v = V(); const cl = []; const st = env.st(), m = st.tube.m; for (let s = ETT.LEN - m.L; s <= ETT.LEN; s += 0.002) cl.push(centre(s)); let best = 1e9, at = null;
    for (let i = 0; i < own.count; i++) { if (Math.round(own.getX(i)) !== 7) continue; view.mucosa.getVertexPosition(i, v); for (const c of cl) { const d = c.distanceTo(v); if (d < best) { best = d; at = mmA(v.toArray()); } } }
    const tr = tongues().asset; let edge = 0; for (const [a, b, c] of tr) edge = Math.max(edge, a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)); return { nearestVertexCentre_mm: +(best * 1000).toFixed(2), at, longestEdge_mm: +(edge * 1000).toFixed(1) }; }
  function vertexInfo() { settle(); const g = view.mucosa.geometry, own = g.attributes._structure, v = V(), st = env.st(), m = st.tube.m, cl = []; for (let s = ETT.LEN - m.L; s <= ETT.LEN; s += 0.002) cl.push(centre(s)); let best = 1e9, bi = -1;
    for (let i = 0; i < own.count; i++) { if (Math.round(own.getX(i)) !== 7) continue; view.mucosa.getVertexPosition(i, v); for (const c of cl) { const d = c.distanceTo(v); if (d < best) { best = d; bi = i; } } }
    const ix = g.index, tris = []; for (let k = 0; k + 2 < ix.count; k += 3) { const a = ix.getX(k), b = ix.getX(k + 1), c = ix.getX(k + 2); if (a === bi || b === bi || c === bi) tris.push([a, b, c].map((q) => own.getX(q))); } return { bi, d_mm: +(best * 1000).toFixed(2), tris, indexed: !!ix }; }
  /** The asset tongue's clearance from the drawn tube with its two morphs set to each (compress, left): for choosing how the tongue yields to a tube. */
  function morphSweep(list) { settle(); const out = []; env.holdMorphs(true); for (const [c, l] of list) { view.morphs({ tongue_compress: c, tongue_left: l }); const t = tongues(), tc = teethCross(), st = env.st(), m = st.tube.m, s0 = Math.max(0, tc ? tc.s - 0.004 : ETT.LEN - m.L - 0.004); out.push({ compress: c, left: l, asset: clearance(t.asset, s0, ETT.LEN) }); } env.holdMorphs(false); return out; }
  /** Where the DRAWN laryngoscope blade passes the incisors: every blade vertex within 2 mm of the plane through the two incisor edges, as a fraction between the edges (0 = the upper edge, 1 = the lower edge as the jaw
   *  stands now). A blade that is in the mouth lies wholly between 0 and 1; a value above 1 is blade drawn through the lower teeth or chin, below 0 through the upper teeth. Also the opening between the edges (mm). */
  function bladeTeeth() {
    settle(); const { U, L, d } = teethNow(), n = V().crossVectors(V(1, 0, 0), d).normalize(), sc = env.scope(), a = V(), b = V(), p = V(); let lo = 1e9, hi = -1e9, cnt = 0; if (!sc) return null; sc.updateMatrixWorld(true);
    // every edge of every triangle of the blade that crosses the incisors' plane: the crossing point exactly (not the nearest vertices: a straight blade has few)
    sc.traverse((o) => { if (!o.isMesh || !o.visible) return; let q = o, blade = false; while (q && q !== sc.parent) { if (/^blade/.test(q.name)) blade = true; q = q.parent; } if (!blade) return; const P = o.geometry.attributes.position, I = o.geometry.index, m = I ? I.count : P.count, at = (k, out) => toA(o.localToWorld(out.fromBufferAttribute(P, I ? I.getX(k) : k)), out).sub(U);
      for (let t = 0; t + 2 < m; t += 3) for (let e = 0; e < 3; e++) { at(t + e, a); at(t + (e + 1) % 3, b); const sa = a.dot(n), sb = b.dot(n); if (sa * sb >= 0) continue; p.copy(a).lerp(b, sa / (sa - sb)); const tt = p.dot(d) / d.lengthSq(); lo = Math.min(lo, tt); hi = Math.max(hi, tt); cnt++; } });
    return { opening_mm: +(d.length() * 1000).toFixed(1), n: cnt, tMin: cnt ? +lo.toFixed(3) : null, tMax: cnt ? +hi.toFixed(3) : null, belowLower_mm: cnt ? +(Math.max(0, hi - 1) * d.length() * 1000).toFixed(1) : null, aboveUpper_mm: cnt ? +(Math.max(0, -lo) * d.length() * 1000).toFixed(1) : null, clearUpper_mm: cnt ? +(lo * d.length() * 1000).toFixed(1) : null, clearLower_mm: cnt ? +((1 - hi) * d.length() * 1000).toFixed(1) : null };
  }
  /** The blade in the mouth's mid-plane, for a side drawing: the incisor edges, the blade's line, its tip, hinge and handle, and the blade's own outline near the mid-line (asset frame, mm, [y, z]); `axes`: the room's up and the direction to the patient's feet in the same frame. */
  function sagittal() {
    if (!settle()) return null; const A = env.A(), st = env.st(), { U, L } = teethNow(), sc = env.scope(), g = env.scopeGeom(), yz = (v) => [+(v.y * 1000).toFixed(1), +(v.z * 1000).toFixed(1)], v = V(), prof = [], hand = [];
    sc.updateMatrixWorld(true); sc.traverse((o) => { if (!o.isMesh || !o.visible) return; let a = o, blade = false; while (a && a !== sc.parent) { if (/^blade/.test(a.name)) blade = true; a = a.parent; } const P = o.geometry.attributes.position, step = Math.max(1, Math.floor(P.count / 1500)); for (let i = 0; i < P.count; i += step) { toA(o.localToWorld(v.fromBufferAttribute(P, i)), v); (blade ? prof : hand).push(yz(v)); } });
    const path = []; for (let i = 0; i <= 40; i++) path.push(yz(g.P.at(g.P.L * i / 40)));
    const dirA = (w) => { const o = toA(V(0, 0, 0)), e = toA(w.clone()); return yz(e.sub(o)); };
    return { blade: st.scope.blade, s: st.scope.s, lift: st.scope.lift, lever: st.scope.lever, jaw: st.jaw, U: yz(U), L: yz(L), lips: yz(g.P.lips), seat: yz(g.P.seat), glottis: yz(V(...A.glottis)), tip0: yz(g.tip0), tip: yz(g.tip), hinge: yz(g.pos), h: [+g.h.y.toFixed(4), +g.h.z.toFixed(4)], path, prof, hand, up: dirA(V(0, 0.001, 0)), feet: dirA(V(0, 0, 0.001)), seatS: g.P.seatS, teethS: g.P.teethS };
  }
  return { swingLim: () => env.swingLim(), morphSweep, settle, frame, tongueClear, section, bladeTeeth, sagittal, figure: () => (env.ctx() ? env.ctx().P : null), teethCross: () => { settle(); const c = teethCross(); return c && { depth_mm: +((ETT.LEN - c.s) * 1000).toFixed(2), t: c.t }; } };
}
