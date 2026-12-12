/** head_tilt.js: the patient's head put on a pad and extended for laryngoscopy, on a figure that has no bones to pose (9 Dec 2026).
 *
 *  WHY. The generated patients are one fixed mesh lying with the head flat. The airway asset is hung on the figure's teeth (js/or_view.js register), so with the
 *  head flat the line from the teeth to the vallecula drops about 60 degrees into the bed, the laryngoscope has to stand almost upright in the mouth and its handle
 *  lies about 19 degrees above the bed: not how a laryngoscope is held. The case already says "Head on the pad, in the sniffing position" and the figure did not move.
 *
 *  WHAT. The vertices of the figure's own meshes (skin, teeth, tongue, eyes, hair, the eye tapes) cephalad of the base of the neck are turned about a left-right axis
 *  near the base of the skull and raised onto a pad. The head is turned whole (weight 1); the neck is turned and raised in proportion to how far up it a vertex is
 *  (weight 0 at the sternal notch), so it bends and nothing tears. Morph targets (the jaw, the eyelids) are turned with their vertices, so the jaw still opens along
 *  the face. The head's landmarks (mouth, nose, chin, eyes, ears, forehead) are moved the same way so that what is fitted to the face follows.
 *  set(deg, padM, shift, fwd): `fwd` carries the LOWER JAW forward as one piece (the lower teeth whole, the skin by its share of the figure's own jawOpen morph): a laryngoscope lifts the jaw forward, and the
 *  figure's morph can only swing it open. `shift` carries the head bodily as well (the laryngoscope lifting it, js/or_tube.js); the neck takes it up in proportion, as above.
 *  `matrix` is the head's rigid movement in the figure's frame: js/or_view.js headMove(matrix) carries the airway asset, and so the instruments, with the head.
 *
 *  NOT ANATOMY, NOT CLINICAL CONTENT. This bends a surface; there is no spine in the figure. The angles and the pad height it is asked for are ENGINEERING
 *  ASSUMPTIONS that need faculty review (js/or_tube.js HEADPOSE). A figure with pose bones (assets/people/hero) is left alone: `ok` is false. */
import * as THREE from 'three';

/** rotSpan: the part of the neck, from the chin down, over which the head's TURN dies away (1: the whole neck down to the sternal notch, as it was until 10 Dec 2026; the turn spread over the whole neck swung the middle of the neck up and forward and the neck read as a long thick slab). The pad's lift and the blade's carry still die away over the whole neck. */
export const NECK = { rotSpan: 0.5 };
const SKIP = /^(airway_view|tracheal_tube|laryngoscope|iv_port)/, HEAD_LM = ['mouth', 'nose', 'chin', 'forehead', 'eyeL', 'eyeR', 'earL', 'earR'];
const smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

const MORPH_REDO_DEG = 1.5;
export function makeHeadTilt(P) {
  const lm = P && P.lm, api = { ok: false, deg: 0, padM: 0, matrix: new THREE.Matrix4(), set: () => false, restore: () => {} };
  if (!lm || !lm.chin || !lm.sternalNotch || !lm.earL || !lm.earR || (P.poser && P.poser.canPose)) return api;
  // the figure's frame: lying, the head toward -z, the face toward +y (js/periop.js fitProps reads it the same way)
  const z1 = lm.chin.z + 0.004, z0 = lm.sternalNotch.z - 0.012;      // weight 1 cephalad of the chin, 0 from just above the sternal notch
  if (!(z0 > z1)) return api;
  const pivot = lm.earL.clone().add(lm.earR).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.012, 0.018));      // about where the skull sits on the spine: behind and below the ear canals
  const wOf = (z) => 1 - smooth(z1, z0, z), wrOf = (z) => 1 - smooth(z1, z1 + (z0 - z1) * NECK.rotSpan, z), parts = [], lm0 = Object.fromEntries(HEAD_LM.filter((k) => lm[k]).map((k) => [k, lm[k].clone()]));
  P.root.updateWorldMatrix(true, true); const rootInv = new THREE.Matrix4().copy(P.root.matrixWorld).invert(), v = new THREE.Vector3(), d0 = new THREE.Vector3();
  P.root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return; for (let q = o; q && q !== P.root; q = q.parent) if (SKIP.test(q.name || '')) return;
    const g0 = o.geometry, pos0 = g0.attributes.position; if (!pos0) return; const M = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld), n = pos0.count, w = new Float32Array(n), wr = new Float32Array(n); let any = false;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos0, i).applyMatrix4(M); w[i] = wOf(v.z); wr[i] = wrOf(v.z); if (w[i] > 0) any = true; } if (!any) return;
    const g = o.geometry = g0.clone(), keep = (a) => (a ? new Float32Array(a.array) : null), morphs = [];
    for (const key of ['position', 'normal']) for (const a of (g.morphAttributes[key] || [])) morphs.push({ a, src: keep(a), dir: true });
    // how far each vertex goes with the jaw (metres, the figure's frame), read from the figure's own jawOpen morph: for carrying the lower jaw (below)
    let jm = null; const ji = o.morphTargetDictionary ? o.morphTargetDictionary.jawOpen : undefined, ja = ji !== undefined && g.morphAttributes.position ? g.morphAttributes.position[ji] : null;
    if (ja) { jm = new Float32Array(n); const sc3 = new THREE.Vector3().setFromMatrixScale(M).x || 1, rel = !!g.morphTargetsRelative; for (let i = 0; i < n; i++) { v.fromBufferAttribute(ja, i); if (!rel) v.sub(d0.fromBufferAttribute(pos0, i)); jm[i] = v.length() * sc3; } }
    parts.push({ o, g, M, Mi: new THREE.Matrix4().copy(M).invert(), w, wr, jm, jw: null, teeth: /^teeth/i.test(o.name || ''), skin: /^(body|head|hair)/i.test(o.name || ''), pos: keep(g.attributes.position), nor: keep(g.attributes.normal), morphs, rel: !!g.morphTargetsRelative });
  });
  if (!parts.length) return api;
  // THE LOWER JAW AS ONE PIECE. A laryngoscope carries the lower jaw forward; the figure has only a morph that swings it open. The jaw's share of each vertex is read from that morph: the lower teeth
  // (the teeth mesh's vertices the morph moves) go whole; skin and tongue go in proportion to how far the morph moves them against how far it moves the lower teeth, whole from half that distance up.
  { let ref = 0; for (const p of parts) if (p.teeth && p.jm) for (let i = 0; i < p.jm.length; i++) if (p.jm[i] > ref) ref = p.jm[i]; if (!(ref > 0)) for (const p of parts) if (p.jm) for (let i = 0; i < p.jm.length; i++) if (p.jm[i] * 0.75 > ref) ref = p.jm[i] * 0.75;
    if (ref > 1e-5) for (const p of parts) { if (!p.jm) continue; const jw = p.jw = new Float32Array(p.jm.length); let any = false; for (let i = 0; i < jw.length; i++) { jw[i] = p.teeth ? (p.jm[i] > 0.0008 ? 1 : 0) : smooth(0.08, 0.5, p.jm[i] / ref); if (jw[i] > 0) any = true; } if (!any) p.jw = null; }
    api.jawRef = ref; api.jawOk = parts.some((p) => p.jw); }
  const R = new THREE.Matrix4(), T1 = new THREE.Matrix4(), T2 = new THREE.Matrix4(), H = new THREE.Matrix4(), L = new THREE.Matrix4(), L3 = new THREE.Matrix3(), X = new THREE.Vector3(1, 0, 0), d = new THREE.Vector3();
  const sh = new THREE.Vector3(), fw = new THREE.Vector3(), fl = new THREE.Vector3(), rigid = (w, deg, pad, out, wr = w) => out.copy(T2.makeTranslation(pivot.x + sh.x * w, pivot.y + (pad + sh.y) * w, pivot.z + sh.z * w)).multiply(R.makeRotationAxis(X, -deg * wr * Math.PI / 180)).multiply(T1.makeTranslation(-pivot.x, -pivot.y, -pivot.z));      /* extension: the chin up and toward the top of the bed */
  function apply(deg, pad, shift = null, fwd = null) { if (shift) sh.copy(shift); else sh.set(0, 0, 0); if (fwd) fw.copy(fwd); else fw.set(0, 0, 0); let low = null; const jawOn = fw.lengthSq() > 1e-12;
    for (const p of parts) { const { g, M, Mi, w, wr } = p, P3 = g.attributes.position, N3 = g.attributes.normal, jw = jawOn ? p.jw : null; let lastW = -1; if (jw) fl.copy(fw).transformDirection(Mi).multiplyScalar(fw.length() / (new THREE.Vector3().setFromMatrixScale(M).x || 1));
      for (let i = 0; i < w.length; i++) { const wi = w[i];
        if (wi !== lastW) { rigid(wi, deg, pad, H, wr[i]); L.copy(Mi).multiply(H).multiply(M); L3.setFromMatrix4(L); lastW = wi; }
        v.set(p.pos[3 * i], p.pos[3 * i + 1], p.pos[3 * i + 2]); if (jw && jw[i] > 0) v.addScaledVector(fl, jw[i]); if (wi > 0) v.applyMatrix4(L); P3.setXYZ(i, v.x, v.y, v.z);
        if (wi === 1 && p.skin) { d.copy(v).applyMatrix4(M); if (!low || d.y < low.y) low = d.clone(); }
        if (N3 && p.nor) { d.set(p.nor[3 * i], p.nor[3 * i + 1], p.nor[3 * i + 2]); if (wi > 0) d.applyMatrix3(L3).normalize(); N3.setXYZ(i, d.x, d.y, d.z); }
        for (const m of p.morphs) { d.set(m.src[3 * i], m.src[3 * i + 1], m.src[3 * i + 2]); if (wi > 0) { if (p.rel) d.applyMatrix3(L3); else d.applyMatrix4(L); } m.a.setXYZ(i, d.x, d.y, d.z); } }
      P3.needsUpdate = true; if (N3) N3.needsUpdate = true; for (const m of p.morphs) m.a.needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox();
      // THE EYELIDS STAYED OPEN ON A TILTED HEAD (found 11 Dec 2026; the owner, in the glasses: "the eyes remained open"). three.js r170 draws morph targets from a texture it builds ONCE per geometry (WebGLMorphtargets: rebuilt only when
      // the number of targets changes, or when the geometry is disposed); `needsUpdate` on a morph attribute does not reach it. So the turned morphs written above were never drawn: on a head tilted 15 or 25 degrees the lids (and the jaw)
      // still moved along the UN-tilted face, and a lid that slides 25 degrees off its line does not cover the eye. The geometry is disposed (its buffers and its morph texture are made again at the next draw, from the turned arrays)
      // whenever the tilt has changed by MORPH_REDO_DEG since they were last made: a morph drawn at most that far off its line.
      if (p.morphs.length && Math.abs(deg - (p.mDeg || 0)) >= MORPH_REDO_DEG) { p.mDeg = deg; g.dispatchEvent({ type: 'dispose' }); } }
    if (low) { if (api.floorY == null) api.floorY = low.y; api.rest = low; }      // where the back of the head is lowest now (the figure's frame): the pad goes under it; floorY: where it lay before anything was moved (on the mattress)
    rigid(1, deg, pad, api.matrix); for (const k of Object.keys(lm0)) lm[k].copy(lm0[k]).applyMatrix4(api.matrix); api.deg = deg; api.padM = pad;
  }
  api.floorY = null; api.rest = null; apply(0, 0);
  api.ok = true; api.pivot = pivot; api.parts = parts.map((p) => p.o.name);
  /** Put the head at `deg` of extension on a pad `padM` high (0, 0: as the figure was made). Returns whether anything changed. */
  api.set = (deg = 0, padM = 0, shift = null, fwd = null) => { const sx = shift ? shift.x : 0, sy = shift ? shift.y : 0, sz = shift ? shift.z : 0, fx = fwd ? fwd.x : 0, fy = fwd ? fwd.y : 0, fz = fwd ? fwd.z : 0; if (Math.abs(deg - api.deg) < 1e-4 && Math.abs(padM - api.padM) < 1e-5 && Math.abs(sx - sh.x) + Math.abs(sy - sh.y) + Math.abs(sz - sh.z) < 2e-5 && Math.abs(fx - fw.x) + Math.abs(fy - fw.y) + Math.abs(fz - fw.z) < 2e-5) return false; apply(deg, padM, shift, fwd); return true; };
  /** The lower jaw carried bodily by `fwd` (the figure's frame as it was made, metres) before the head is turned: the laryngoscope lifting the jaw forward (js/or_tube.js TEETH.JAW_FWD_M). */
  Object.defineProperty(api, 'jawFwd', { get: () => fw });
  /** The head carried bodily by `shift` (the figure's frame, metres) on top of the pad and the turn: the laryngoscope lifting the head with it. */
  Object.defineProperty(api, 'shift', { get: () => sh });
  api.restore = () => { apply(0, 0); };
  return api;
}
