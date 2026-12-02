/** Where things go on a patient who is lying down: fingertips, upper arms, electrode sites, the places a stethoscope is put.
 *
 *  A figure made with its own sites (the first patient carries them as landmarks placed on its own skin) is taken at its word.
 *  For every other figure the sites are worked out from the few landmarks it does have (sternal notch, chin, wrists, hands)
 *  and from the patient's charted height, and each one is then dropped onto the figure's own drawn surface with a ray, so that a
 *  probe or an electrode sits on what you see and not in the air above it or inside it. Sides are the patient's own: with the
 *  head toward -z and the face up, the patient's right hand is at -x.
 *
 *  The surface positions (which rib space, which line) follow the ordinary bedside descriptions: five-electrode ECG with the
 *  arm electrodes under the outer clavicles, the leg electrodes on the lower chest wall clear of an abdominal field and the
 *  chest electrode at V5; heart sounds at the second right and second left spaces beside the sternum, the lower left sternal
 *  border and the apex; lung sounds at the second space in the mid-clavicular line and low in the mid-axillary line on each
 *  side. They are estimates on a generated body, set by an AI from those descriptions, and have not been reviewed by faculty.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), DOWN = V(0, -1, 0);
export const SITE_LABEL = {
  fingerL: 'left index finger', fingerR: 'right index finger', antecubitalL: 'left antecubital fossa', antecubitalR: 'right antecubital fossa', armL: 'left upper arm', armR: 'right upper arm', handL: 'back of the left hand', handR: 'back of the right hand',
  ecgRA: 'under the right clavicle', ecgLA: 'under the left clavicle', ecgRL: 'right lower chest wall', ecgLL: 'left lower chest wall', ecgV: 'left chest, V5',
  lungRU: 'right upper chest', lungLU: 'left upper chest', lungRL: 'right lower chest, at the side', lungLL: 'left lower chest, at the side', epigastrium: 'over the stomach', trachea: 'over the windpipe',
  aortic: 'second space, right of the sternum', pulmonic: 'second space, left of the sternum', tricuspid: 'lower left edge of the sternum', mitral: 'the apex of the heart',
  eyeL: 'left eye', eyeR: 'right eye', mouth: 'mouth', chin: 'chin', forehead: 'forehead', wristL: 'left wrist', wristR: 'right wrist',
};

/** Sites for one figure. `P` is what js/periop.js keeps for a patient: { root, lm (landmarks in the figure's own frame), meta? }.
 *  Returns get(id) -> { id, label, local, pos (in the room), normal (in the room), axis? (in the room, for a finger or an arm), exact }. */
export function bodySites(P, { heightM = 1.72 } = {}) {
  const root = P.root, L = P.lm || {}, k = heightM / 1.72, cache = new Map(), ray = new THREE.Raycaster(), skin = [];
  root.updateMatrixWorld(true); root.traverse((o) => { if (o.isMesh && !/hair|lash|brow|eye|teeth|tongue/i.test(o.name + ' ' + ((o.material && o.material.name) || ''))) skin.push(o); });
  /** What is drawn now: a figure with its chest uncovered (js/periop.js setBare) hides its gown and its full sheet, and those are then not there to be found. */
  const shown = (o) => { for (let q = o; q && q !== root; q = q.parent) if (!q.visible) return false; return true; }, isSkin = (o) => /^skin/i.test((o.material && o.material.name) || '');
  const drawn = (only) => skin.filter((o) => shown(o) && (!only || isSkin(o)));
  const own = (P.meta && P.meta.sites) || P.sites || null, SN = L.sternalNotch || (L.chin ? L.chin.clone().add(V(0, -0.01, 0.105 * k)) : V(0, 0.17, -0.56 * k));
  const toRoom = (v) => root.localToWorld(v.clone()), dirRoom = (v) => v.clone().transformDirection(root.matrixWorld);
  /** How the surface found moves with a breath: the figure's `breathe` movement at that triangle, in the figure's own frame, with the mesh and the
   *  movement's number so that whoever sits there can follow it ({ mesh, index, delta, at: how far in the breath the figure was when it was found }). */
  function breathAt(h) { const o = h.object, i = o.morphTargetDictionary && o.morphTargetDictionary.breathe, ma = i != null && o.geometry.morphAttributes.position && o.geometry.morphAttributes.position[i], f = h.face; if (!ma || !f) return null;
    const dl = V(), t = V(); for (const k of [f.a, f.b, f.c]) { t.fromBufferAttribute(ma, k); if (!o.geometry.morphTargetsRelative) t.sub(V().fromBufferAttribute(o.geometry.attributes.position, k)); dl.add(t); } dl.multiplyScalar(1 / 3);
    const p0 = root.worldToLocal(h.point.clone()), p1 = root.worldToLocal(h.point.clone().add(dl.applyMatrix4(o.matrixWorld).sub(V().applyMatrix4(o.matrixWorld)))); return { mesh: o, index: i, delta: p1.sub(p0), at: o.morphTargetInfluences[i] || 0 }; }
  /** The first drawn surface met from a point above (or beside) the body, looking along `dir` (both in the figure's own frame). */
  function drop(local, dir = DOWN, back = 0.45, onSkin = false) { const from = toRoom(local.clone().addScaledVector(dir, -back)), d = dirRoom(dir); ray.set(from, d); ray.far = back + 0.5; ray.near = 0;
    const h = ray.intersectObjects(drawn(onSkin), false)[0]; if (!h) return null; const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : d.clone().negate(); if (n.dot(d) > 0) n.negate(); return { pos: h.point.clone(), normal: n, on: h.object.name, breath: breathAt(h) }; }
  /** An electrode is a flat pad about 4 cm across: where one triangle of the figure faces is not where the pad lies. The surface is felt at six points
   *  2 cm round the place found, and the pad is laid on the plane through them, resting on the highest of what is under it. */
  function seat(hit, onSkin, toward, r = 0.018) { const list = drawn(onSkin), at = hit.pos.clone(); let n0 = toward.clone().normalize(), n = null, low = 0;      /* felt first along the way the place was looked for (one triangle's own facing can be far from the surface's), then once more along what was found */
    for (let pass = 0; pass < 2; pass++) { const t1 = new THREE.Vector3().crossVectors(n0, Math.abs(n0.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(n0, t1), ring = [];
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, o = at.clone().addScaledVector(t1, Math.cos(a) * r).addScaledVector(t2, Math.sin(a) * r).addScaledVector(n0, 0.04); ray.set(o, n0.clone().negate()); ray.far = 0.08; ray.near = 0; const h = ray.intersectObjects(list, false)[0];
        ring.push(h && Math.abs(h.point.clone().sub(at).dot(n0)) < (pass ? 0.012 : 0.03) ? h.point.clone() : null); }      /* a point that is not part of this patch of skin (the far side of a fold, the edge of the body) is left out */
      const m = V(); let used = 0; for (let i = 0; i < 8; i++) { const p = ring[i], q = ring[(i + 1) % 8]; if (!p || !q) continue; m.add(new THREE.Vector3().crossVectors(p.clone().sub(at), q.clone().sub(at))); used++; }
      if (used < 5 || m.lengthSq() < 1e-14) break; m.normalize(); if (m.dot(n0) < 0) m.negate(); if (m.dot(n0) < (pass ? 0.8 : 0.45)) break;      /* further than that from the way it was looked for (the side of the chest is found at an angle), or from the first finding: not believed */
      n = m; n0 = m.clone(); low = Math.max(0, ...ring.filter(Boolean).map((p) => p.clone().sub(at).dot(m))); }
    if (!n) return { ...hit, normal: toward.clone().normalize().lerp(hit.normal, 0.5).normalize() }; return { pos: at.addScaledVector(n, Math.min(0.004, low * 0.5)), normal: n, on: hit.on, breath: hit.breath }; }      /* in a hollow the pad rests on its rim: raised a little, never more than 4 mm */
  /** Does any cloth of the figure lie over a pad seated here (its center or its rim, within 5 cm out from the skin, or between the pad and the skin)? */
  function covered(h) { const cloth = skin.filter((o) => shown(o) && !isSkin(o)); if (!cloth.length) return false; const n = h.normal.clone().normalize(), t1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(n, t1);
    for (let i = -1; i < 6; i++) { const a = i / 6 * Math.PI * 2, o = h.pos.clone().addScaledVector(n, -0.01); if (i >= 0) o.addScaledVector(t1, Math.cos(a) * 0.024).addScaledVector(t2, Math.sin(a) * 0.024); ray.set(o, n); ray.near = 0; ray.far = 0.06; if (ray.intersectObjects(cloth, false)[0]) return true; } return false; }
  const shoulder = (s) => V(s * 0.19 * k, SN.y - 0.03, SN.z + 0.035 * k), hand = (s) => (s > 0 ? L.handL : L.handR), wrist = (s) => (s > 0 ? L.wristL : L.wristR);
  const EST = {      // [x, z] on the chest from the sternal notch (meters at 1.72 m, scaled by height), dropped from above unless a direction is given
    ecgRA: [-0.105, 0.045], ecgLA: [0.105, 0.045], ecgV: [0.140, 0.185, V(-0.5, -0.87, 0).normalize()], ecgRL: [-0.100, 0.275], ecgLL: [0.100, 0.275],      /* 1 Dec 2026: the two lower-chest sites were found from the side and lay on the flank, on edge (0.150 out, looked for at 33 degrees from the side); they are now on the front of the lower ribs, found from above. Still an AI's estimate, not reviewed by faculty */
    lungRU: [-0.085, 0.065], lungLU: [0.085, 0.065], lungRL: [-0.30, 0.215, V(1, -0.12, 0).normalize()], lungLL: [0.30, 0.215, V(-1, -0.12, 0).normalize()],
    aortic: [-0.030, 0.070], pulmonic: [0.030, 0.070], tricuspid: [0.025, 0.155], mitral: [0.085, 0.185], epigastrium: [0, 0.255], trachea: [0, -0.030],
  };
  function make(id) {
    if (own && own[id]) { const o = own[id], local = V(...(o.pos || o)), n = o.normal ? V(...o.normal) : V(0, 1, 0), a = o.axis ? V(...o.axis) : null; return { id, label: SITE_LABEL[id] || id, local, pos: toRoom(local), normal: dirRoom(n), axis: a ? dirRoom(a) : null, exact: true }; }
    let local = null, hit = null, axis = null;
    if (EST[id]) { const [x, z, dir] = EST[id], ecg = id.startsWith('ecg'), bare = ecg && !!P.isBare; const at = (dx, dz, d) => { const q = V(SN.x + (x + dx) * k, 0.5, SN.z + (z + dz) * k); if (d) q.y = Math.max(0.06, SN.y - 0.06); return q; };
      local = at(0, 0, dir); hit = drop(local, dir || DOWN, dir ? 0.3 : 0.45, bare);      /* an electrode goes on skin: with the chest uncovered, only skin is looked for */
      if (hit && ecg) { hit = seat(hit, bare, dirRoom(dir || DOWN).negate());
        // ... and on skin that nothing lies over. Where cloth covers the place (a towel across a woman's chest, the folded gown on a short trunk) the place is moved a little at a time,
        // away from the cloth: the upper two toward the head, the lower two toward the feet or the head (whichever is clear first), the chest one round toward the side. An arrangement for the drawn figure, not a clinical rule.
        if (bare && covered(hit)) { const sx = Math.sign(x) || 1, tries = id === 'ecgV' ? [[0.01, 0, V(-sx * 0.7, -0.71, 0)], [0.02, 0, V(-sx * 0.85, -0.53, 0)], [0.03, 0, V(-sx * 0.95, -0.31, 0)], [0.03, 0.02, V(-sx * 0.97, -0.24, 0)]].map(([dx, dz, d]) => [sx * dx, dz, d.normalize()]) : (z < 0.15 ? [-0.01, -0.02, -0.03, -0.04] : [0.012, -0.012, 0.024, -0.024, 0.036, -0.036]).map((dz) => [0, dz, dir]);
          for (const [dx, dz, d] of tries) { const l2 = at(dx, dz, d), h2 = drop(l2, d || DOWN, d ? 0.3 : 0.45, true), h3 = h2 && seat(h2, true, dirRoom(d || DOWN).negate()); if (h3 && !covered(h3)) { hit = h3; local = l2; break; } } } } }
    else if (/^(eye[LR]|mouth|chin|forehead|nose)$/.test(id) && L[id]) { local = L[id].clone(); hit = { pos: toRoom(local), normal: dirRoom(V(0, 1, 0)) }; }
    else if (/^(finger|hand|wrist|arm|antecubital)[LR]$/.test(id)) { const s = id.endsWith('L') ? 1 : -1, h = hand(s), w = wrist(s); if (!h || !w) return null; const along = h.clone().sub(w); along.y = 0; if (along.lengthSq() < 1e-6) along.set(0, 0, 1); along.normalize();
      if (id.startsWith('finger')) { local = h.clone().addScaledVector(along, 0.085 * k); axis = along; } else if (id.startsWith('hand')) { local = h.clone(); axis = along; } else if (id.startsWith('wrist')) { local = w.clone(); axis = along; }
      else if (id.startsWith('antecubital')) { const sh = shoulder(s), el = sh.clone().lerp(w, 0.53); local = el.clone(); axis = w.clone().sub(el).normalize(); }      // the front of the elbow, axis toward the hand
      else { const sh = shoulder(s), el = sh.clone().lerp(w, 0.53); local = sh.clone().lerp(el, 0.55); axis = el.clone().sub(sh).normalize(); }
      hit = drop(V(local.x, 0.5, local.z)) || { pos: toRoom(local), normal: dirRoom(V(0, 1, 0)) }; if (id.startsWith('arm')) { const c = toRoom(local); c.y = hit.pos.y - 0.045 * k; hit = { pos: c, normal: hit.normal }; } }
    if (!hit) return null; return { id, label: SITE_LABEL[id] || id, local: root.worldToLocal(hit.pos.clone()), pos: hit.pos, normal: hit.normal, axis: axis ? dirRoom(axis) : null, exact: false, on: hit.on || null, breath: hit.breath || null };
  }
  return { get(id) { if (!cache.has(id)) cache.set(id, make(id)); const s = cache.get(id); if (s) s.pos = toRoom(s.local); return s; }, ids: () => Object.keys(SITE_LABEL), heightM, exact: !!own, clear: () => cache.clear() };
}
