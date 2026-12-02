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
 *  The rule for each electrode place as it runs now, in words for faculty: docs/pilot/faculty/ecg-lead-placement.md.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), DOWN = V(0, -1, 0);
const FLAT_MM = 4, PAD_APART = 0.055, WALL_TURN = 40 * Math.PI / 180;      // an electrode's place on uncovered skin: how far the skin under the pad's rim may leave a plane (the foam bends that far), and how far apart two pads' centers are kept (a 38 mm pad and 17 mm of skin between two); how far the chest wall has turned from facing up where the chest electrode is looked for. Set here by an AI for the drawn figure; not reviewed by faculty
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
    const dl = V(), t = V(), bc = h.barycoord ? [h.barycoord.x, h.barycoord.y, h.barycoord.z] : [1 / 3, 1 / 3, 1 / 3]; [f.a, f.b, f.c].forEach((k, n) => { t.fromBufferAttribute(ma, k); if (!o.geometry.morphTargetsRelative) t.sub(V().fromBufferAttribute(o.geometry.attributes.position, k)); dl.addScaledVector(t, bc[n]); });      /* the movement AT the point found, between the triangle's three corners (their plain average was up to a millimeter and a half off on a large chest) */
    const p0 = root.worldToLocal(h.point.clone()), p1 = root.worldToLocal(h.point.clone().add(dl.applyMatrix4(o.matrixWorld).sub(V().applyMatrix4(o.matrixWorld)))); return { mesh: o, index: i, delta: p1.sub(p0), at: o.morphTargetInfluences[i] || 0 }; }
  /** The first drawn surface met from a point above (or beside) the body, looking along `dir` (both in the figure's own frame). */
  function drop(local, dir = DOWN, back = 0.45, onSkin = false, fast = false) { const from = toRoom(local.clone().addScaledVector(dir, -back)), d = dirRoom(dir); ray.set(from, d); ray.far = back + 0.5; ray.near = 0;
    const h = ray.intersectObjects(fast ? patch(true) : drawn(onSkin), false)[0]; if (!h) return null; let n = d.clone().negate(); if (h.face && !fast) { n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.dot(d) > 0) n.negate(); } return { pos: h.point.clone(), normal: n, on: h.object.name, breath: fast ? breathOf(h) : breathAt(h) }; }
  /** The part of the figure an electrode can lie on, as it is drawn at this moment, made once for the many rays an electrode's place needs (a ray
   *  against the whole breathing figure costs milliseconds): the triangles of the trunk between the chin and the hips, with the breath's movement
   *  already in them. `skinOnly` leaves the cloth out. Each copy keeps the mesh it was made from (userData.src) and its triangle numbers. */
  const patches = new Map();
  function patch(skinOnly) { const key = skinOnly ? 's' : 'c'; if (patches.has(key)) return patches.get(key); const out = [], inv = root.matrixWorld.clone().invert(), v = V(), z0 = SN.z - 0.16 * k, z1 = SN.z + 0.62 * k;
    for (const o of skin) { if (!shown(o) || o.isSkinnedMesh || (skinOnly ? !isSkin(o) : isSkin(o))) continue; const g = o.geometry, pa = g.attributes.position, ix = g.index; if (!pa || !ix) continue; const pos = new Float32Array(pa.count * 3), zs = new Float32Array(pa.count), m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < pa.count; i++) { o.getVertexPosition(i, v); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; zs[i] = v.applyMatrix4(m).z; }
      const keep = []; for (let t = 0; t < ix.count; t += 3) { const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2); if (Math.max(zs[a], zs[b], zs[c]) > z0 && Math.min(zs[a], zs[b], zs[c]) < z1) keep.push(a, b, c); } if (!keep.length) continue;
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setIndex(keep); const bmesh = new THREE.Mesh(bg, o.material); bmesh.name = o.name; bmesh.userData.src = o; { const bi = o.morphTargetDictionary && o.morphTargetDictionary.breathe; bmesh.userData.at = bi != null ? o.morphTargetInfluences[bi] || 0 : 0; }      /* how far in the breath the figure was when this copy was made */ bmesh.matrixAutoUpdate = false; bmesh.matrixWorld.copy(o.matrixWorld); out.push(bmesh); }
    patches.set(key, out); return out; }
  const breathOf = (h) => { if (!h) return null; const b = breathAt({ object: h.object.userData.src || h.object, face: h.face, point: h.point, barycoord: h.barycoord }); if (b && h.object.userData.src) b.at = h.object.userData.at; return b; };
  /** The skin under a point of the room, looked for along -n from 2.5 cm above it: { point, breath } or null. For whoever lays something on the skin point by point (the foam of an electrode, js/or_ecg.js). */
  function feel(p, n, reach = 0.025) { ray.set(p.clone().addScaledVector(n, reach), n.clone().negate()); ray.near = 0; ray.far = reach * 2; const h = ray.intersectObjects(patch(true), false)[0]; return h ? { point: h.point, d: reach - h.distance, breath: breathOf(h) } : null; }
  /** An electrode is a foam pad 38 mm across: where one triangle of the figure faces is not where the pad lies. The skin is felt at the middle and at
   *  sixteen points round it (10 mm and 19 mm out), and the pad is laid on the plane that fits them best, its middle on the skin. Returns the place with
   *  `flatMm`: how far the skin under the pad's rim leaves that plane (what the foam has to bend), or null where the skin does not carry a whole pad
   *  (an edge of the body, a fold, the crease beside an arm). */
  function seat(hit, toward) { let n = toward.clone().normalize(), at = hit.pos.clone(), flat = 0;
    for (let pass = 0; pass < 3; pass++) { const t1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(n, t1), pts = [];
      const c = feel(at, n, 0.03); if (!c) return null; at = c.point.clone();
      for (const r of [0.010, 0.019]) for (let i = 0; i < 8; i++) { const a = (i + (r > 0.015 ? 0.5 : 0)) / 8 * Math.PI * 2, f = feel(at.clone().addScaledVector(t1, Math.cos(a) * r).addScaledVector(t2, Math.sin(a) * r), n, pass ? 0.016 : 0.03); if (!f) return null; pts.push([Math.cos(a) * r, Math.sin(a) * r, f.d]); }
      // least squares plane d = a x + b y + c0 through the sixteen (the points are placed evenly, so the sums of x and of y and of x y are zero)
      let sxx = 0, sxd = 0, syd = 0, sd = 0; for (const [x, y, d] of pts) { sxx += x * x; sxd += x * d; syd += y * d; sd += d; } const A = sxd / sxx, B = syd / sxx;      /* the sum of x*x over both rings equals the sum of y*y */
      flat = Math.max(...pts.filter((q) => Math.hypot(q[0], q[1]) > 0.015).map(([x, y, d]) => Math.abs(d - (A * x + B * y))));
      const m = n.clone().addScaledVector(t1, -A).addScaledVector(t2, -B).normalize(); if (m.dot(toward) < 0.3) return null; const turned = m.angleTo(n); n = m; if (turned < 0.02) break; }
    const c = feel(at, n, 0.03); if (!c) return null; return { pos: c.point.clone(), normal: n, on: hit.on, breath: c.breath || hit.breath, flatMm: +(flat * 1000).toFixed(1) }; }
  /** Where the side of the chest turns into its front, at one level (`zl`, the figure's own frame) on one side (`sx`). The skin is felt from above every 5 mm outward
   *  from 4 cm off the midline as far as the edge of the trunk (nothing under the ray, a drop of 3 cm in 5 mm, the skin rising again by 4 mm: the crease beside the arm,
   *  or 20 cm out at 1.72 m: the shoulder joint's distance). From that edge it is followed back toward the midline, and the first place where the skin faces up to
   *  within WALL_TURN (measured over 2 cm) is returned, { x, y, z } on the skin. Coming from the side, the slopes of a breast nearer the midline are not met.
   *  An estimate of the anterior axillary line on a generated body. */
  function wall(zl, sx) { const hAt = (x) => { ray.set(toRoom(V(x * sx, 0.7, zl)), dirRoom(DOWN)); ray.near = 0; ray.far = 1; const h = ray.intersectObjects(patch(true), false)[0]; return h ? root.worldToLocal(h.point.clone()).y : null; };
    const pts = []; let low = 9; for (let x = 0.04; x <= 0.2 * k + 1e-6; x += 0.005) { const y = hAt(x), last = pts[pts.length - 1]; if (y == null || (last && last[1] - y > 0.03) || y > low + 0.004) break; pts.push([x, y]); low = Math.min(low, y); }
    if (pts.length < 9) return null;
    for (let i = pts.length - 1; i >= 4; i--) { const a = pts[i - 4], b = pts[i]; if (Math.atan2(a[1] - b[1], b[0] - a[0]) < WALL_TURN) { const m = pts[i - 1]; return { x: m[0] * sx, y: m[1], z: zl }; } }
    return null; }
  /** A figure still in its gown (no uncovered chest to show): the pad is laid on the plane through eight points of the drawn surface 18 mm round the place found. */
  function seatOld(hit, toward, r = 0.018) { const list = drawn(false), at = hit.pos.clone(); let n0 = toward.clone().normalize(), n = null, low = 0;
    for (let pass = 0; pass < 2; pass++) { const t1 = new THREE.Vector3().crossVectors(n0, Math.abs(n0.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(n0, t1), ring = [];
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, o = at.clone().addScaledVector(t1, Math.cos(a) * r).addScaledVector(t2, Math.sin(a) * r).addScaledVector(n0, 0.04); ray.set(o, n0.clone().negate()); ray.far = 0.08; ray.near = 0; const h = ray.intersectObjects(list, false)[0];
        ring.push(h && Math.abs(h.point.clone().sub(at).dot(n0)) < (pass ? 0.012 : 0.03) ? h.point.clone() : null); }
      const m = V(); let used = 0; for (let i = 0; i < 8; i++) { const p = ring[i], q = ring[(i + 1) % 8]; if (!p || !q) continue; m.add(new THREE.Vector3().crossVectors(p.clone().sub(at), q.clone().sub(at))); used++; }
      if (used < 5 || m.lengthSq() < 1e-14) break; m.normalize(); if (m.dot(n0) < 0) m.negate(); if (m.dot(n0) < (pass ? 0.8 : 0.45)) break;
      n = m; n0 = m.clone(); low = Math.max(0, ...ring.filter(Boolean).map((p) => p.clone().sub(at).dot(m))); }
    if (!n) return { ...hit, normal: toward.clone().normalize().lerp(hit.normal, 0.5).normalize() }; return { pos: at.addScaledVector(n, Math.min(0.004, low * 0.5)), normal: n, on: hit.on, breath: hit.breath }; }
  /** Does any cloth of the figure lie over a pad seated here (its center or its rim, within 5 cm out from the skin, or between the pad and the skin)? */
  function covered(h) { const cloth = patch(false); if (!cloth.length) return false; const n = h.normal.clone().normalize(), t1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(n, t1);
    for (let i = -1; i < 8; i++) { const a = i / 8 * Math.PI * 2, o = h.pos.clone().addScaledVector(n, -0.01); if (i >= 0) o.addScaledVector(t1, Math.cos(a) * 0.024).addScaledVector(t2, Math.sin(a) * 0.024); ray.set(o, n); ray.near = 0; ray.far = 0.06; if (ray.intersectObjects(cloth, false)[0]) return true; } return false; }
  /** Is cloth of the figure over a point just above the skin (looked for from 1 cm under it, 6 cm out along `n`)? For the electrode's clip, which reaches past its pad (js/or_ecg.js). */
  function clothOver(p, n) { const cloth = patch(false); if (!cloth.length) return false; ray.set(p.clone().addScaledVector(n, -0.01), n); ray.near = 0; ray.far = 0.07; return !!ray.intersectObjects(cloth, false)[0]; }
  const shoulder = (s) => V(s * 0.19 * k, SN.y - 0.03, SN.z + 0.035 * k), hand = (s) => (s > 0 ? L.handL : L.handR), wrist = (s) => (s > 0 ? L.wristL : L.wristR);
  const EST = {      // [x, z] on the chest from the sternal notch (meters at 1.72 m, scaled by height), dropped from above unless a direction is given
    ecgRA: [-0.105, 0.045], ecgLA: [0.105, 0.045], ecgV: [0.140, 0.185, V(-0.5, -0.87, 0).normalize()], ecgRL: [-0.100, 0.275], ecgLL: [0.100, 0.275],      /* 1 Dec 2026: the two lower-chest sites were found from the side and lay on the flank, on edge (0.150 out, looked for at 33 degrees from the side); they are now on the front of the lower ribs, found from above. Still an AI's estimate, not reviewed by faculty */
    lungRU: [-0.085, 0.065], lungLU: [0.085, 0.065], lungRL: [-0.30, 0.215, V(1, -0.12, 0).normalize()], lungLL: [0.30, 0.215, V(-1, -0.12, 0).normalize()],
    aortic: [-0.030, 0.070], pulmonic: [0.030, 0.070], tricuspid: [0.025, 0.155], mitral: [0.085, 0.185], epigastrium: [0, 0.255], trachea: [0, -0.030],
  };
  function make(id) {
    if (own && own[id]) { const o = own[id], local = V(...(o.pos || o)), n = o.normal ? V(...o.normal) : V(0, 1, 0), a = o.axis ? V(...o.axis) : null; return { id, label: SITE_LABEL[id] || id, local, pos: toRoom(local), normal: dirRoom(n), axis: a ? dirRoom(a) : null, exact: true }; }
    let local = null, hit = null, axis = null;
    if (EST[id]) { const [x, z, dir] = EST[id], ecg = id.startsWith('ecg'), bare = ecg && !!P.isBare, sx = Math.sign(x) || 1; const at = (dx, dz, d) => { const q = V(SN.x + (x + dx) * k, 0.5, SN.z + (z + dz) * k); if (d) q.y = Math.max(0.06, SN.y - 0.06); return q; };
      local = at(0, 0, dir); hit = drop(local, dir || DOWN, dir ? 0.3 : 0.45, bare);      /* an electrode goes on skin: with the chest uncovered, only skin is looked for */
      if (hit && ecg && !bare) { const h2 = seatOld(hit, dirRoom(dir || DOWN).negate()); hit = h2; }
      else if (ecg && bare) {
        // With the chest uncovered the place is looked for on SKIN, beginning at the estimate and moving a centimeter at a time until three things hold (an arrangement
        // for the drawn figure, not a clinical rule): the skin there carries the whole pad and is flat enough for foam to follow it (FLAT_MM); no cloth lies over it
        // (the towel across a woman's chest, the folded gown on a short trunk); and the left lower one is clear of the chest electrode (PAD_APART between their centers).
        // Which way it moves: the two under the clavicles toward the head first; the two on the lower chest toward the feet (up to 4.8 cm), then the head; the chest one (V) toward the
        // FEET along the same line of the chest wall, so that where a towel covers the breasts it comes to lie just under the towel's lower edge and not round on the flank.
        const steps = id === 'ecgV' ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap((n) => [0, 1, -1, 2].map((m) => [m * 0.01 * sx, n * 0.01]))
          : z < 0.15 ? [0, -1, -2, -3, -4, 1].flatMap((n) => [0, 1, -1].map((m) => [m * 0.01 * sx, n * 0.01])) : [0, 1, 2, 3, 4, -1, -2].flatMap((n) => [0, -1, 1, -2, -3].map((m) => [m * 0.01 * sx, n * 0.012]));
        const other = id === 'ecgLL' ? api.get('ecgV') : null; let toward = dirRoom(dir || DOWN).negate(), best = null, tried = 0;
        for (const [dx, dz] of steps) { let l2 = at(dx, dz, dir), h2 = null;
          if (id === 'ecgV') { const wl = wall(SN.z + (z + dz) * k, sx); if (!wl) { tried++; continue; } const out = V(sx * Math.sin(WALL_TURN), Math.cos(WALL_TURN), 0); l2 = V(wl.x + dx, wl.y, wl.z); toward = dirRoom(out); h2 = drop(l2, out.clone().negate(), 0.12, true, true); }      /* looked for square to the chest wall where it turns to the side, from 12 cm off it */
          else h2 = drop(l2, dir || DOWN, dir ? 0.3 : 0.45, true, true);
          const h3 = h2 && seat(h2, toward); tried++; if (!h3 || covered(h3)) continue; h3.moved = [dx, dz]; const apart = other ? other.pos.distanceTo(h3.pos) : 9;
          if (h3.flatMm <= FLAT_MM && apart >= PAD_APART) { best = h3; local = l2; break; }
          // nowhere yet that is flat and clear of the other pad: the best so far is kept (first the one furthest from the other pad while they would touch, then the flattest)
          const score = Math.min(apart, PAD_APART) * 1000 - Math.max(0, h3.flatMm - FLAT_MM); if (!best || score > best.score) { best = h3; best.score = score; } }
        if (best) { best.tried = tried; hit = best; } else if (hit) { const h2 = seatOld(hit, toward); hit = { ...h2, flatMm: null, moved: null, tried }; } } }
    else if (/^(eye[LR]|mouth|chin|forehead|nose)$/.test(id) && L[id]) { local = L[id].clone(); hit = { pos: toRoom(local), normal: dirRoom(V(0, 1, 0)) }; }
    else if (/^(finger|hand|wrist|arm|antecubital)[LR]$/.test(id)) { const s = id.endsWith('L') ? 1 : -1, h = hand(s), w = wrist(s); if (!h || !w) return null; const along = h.clone().sub(w); along.y = 0; if (along.lengthSq() < 1e-6) along.set(0, 0, 1); along.normalize();
      if (id.startsWith('finger')) { local = h.clone().addScaledVector(along, 0.085 * k); axis = along; } else if (id.startsWith('hand')) { local = h.clone(); axis = along; } else if (id.startsWith('wrist')) { local = w.clone(); axis = along; }
      else if (id.startsWith('antecubital')) { const sh = shoulder(s), el = sh.clone().lerp(w, 0.53); local = el.clone(); axis = w.clone().sub(el).normalize(); }      // the front of the elbow, axis toward the hand
      else { const sh = shoulder(s), el = sh.clone().lerp(w, 0.53); local = sh.clone().lerp(el, 0.55); axis = el.clone().sub(sh).normalize(); }
      hit = drop(V(local.x, 0.5, local.z)) || { pos: toRoom(local), normal: dirRoom(V(0, 1, 0)) }; if (id.startsWith('arm')) { const c = toRoom(local); c.y = hit.pos.y - 0.045 * k; hit = { pos: c, normal: hit.normal }; } }
    if (!hit) return null; return { id, label: SITE_LABEL[id] || id, local: root.worldToLocal(hit.pos.clone()), pos: hit.pos, normal: hit.normal, axis: axis ? dirRoom(axis) : null, exact: false, on: hit.on || null, breath: hit.breath || null, flatMm: hit.flatMm ?? null, moved: hit.moved || null, tried: hit.tried || 0 };
  }
  const api = { get(id) { if (!cache.has(id)) cache.set(id, make(id)); const s = cache.get(id); if (s) s.pos = toRoom(s.local); return s; }, ids: () => Object.keys(SITE_LABEL), heightM, exact: !!own, clear: () => { cache.clear(); patches.clear(); }, feel, clothOver };
  return api;
}
