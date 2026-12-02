/** Head support: a foam block with a dish for the back of the head, under the patient's head on the operating table.
 *
 *  Owner, 2 Dec 2026: "missing head support": the head lay on the bare steel head plate.
 *
 *  The foam is the project's own Blender model (tools/props/room/build_head_support.py, assets/models/room/head_support.glb;
 *  every dimension assumed: 220 x 250 mm, 50 mm high at the rim). THE HEAD IS NOT MOVED FOR IT: the airway work registers
 *  its anatomy to the head where the figure's file has it, lying on the table. The support is shaped to the head instead:
 *  it is put under the middle of the back of the head (found by feeling the head from below), made a little smaller for a
 *  small head (by the distance between the ears), and every point of its top is then pressed down to just under the head,
 *  the neck or the shoulders above it, as foam gives under a weight. Where the head itself lies on the table (its own file
 *  has it there) the foam is drawn 0.3 mm thick, so the head is seen to lie in the dish with foam round it.
 *
 *  Nothing here says anything about head height, neck angle or a position for airway work: those are clinical, and this
 *  is a drawn support under a head that was already lying where it lies. A figure that brings its own pillow (the posable
 *  one) keeps that and gets none from here.
 */
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const EAR_SPAN = 0.168, CLEAR = 0.0015, THIN = 0.0003;      // the ear-to-ear distance the model's size was chosen for (an adult figure of this set); how far under the head a pressed point is held; the least thickness drawn

export async function mountHeadSupport({ world }) {
  const g = await world.loadModel('models/room/head_support.glb'), root = new THREE.Group(); root.name = 'head_support';
  let foam = null; g.scene.traverse((o) => { if (o.isMesh && !foam) foam = o; }); if (!foam) throw new Error('head support: no mesh');
  foam.geometry = foam.geometry.clone(); foam.name = 'head_support_foam'; foam.castShadow = false; foam.receiveShadow = true; root.add(foam); foam.position.set(0, 0, 0); foam.quaternion.identity(); foam.scale.setScalar(1);
  const base = foam.geometry.attributes.position.array.slice(), n0 = foam.geometry.attributes.normal.array.slice(), count = base.length / 3;
  const isTop = new Uint8Array(count); for (let i = 0; i < count; i++) isTop[i] = n0[i * 3 + 1] > 0.3 && base[i * 3 + 1] > 0.003 ? 1 : 0;
  let inRoom = false, ctx = null, last = null; const ray = new THREE.Raycaster(), UP = V(0, 1, 0);
  function ensure(T, room) { if (!inRoom) { inRoom = true; world.place(root, { at: V(T.x, T.y + 0.1, T.z - 0.75), room, envI: 0.3, shadow: false }); } else world.move(root, { at: V(T.x, T.y + 0.1, T.z - 0.75), room }); }
  /** The head, the neck and the shoulders as they lie now, copied once without the face's movements (a ray against a mesh that can move costs many times more). */
  function still(P, zMax) { const out = [], inv = P.root.matrixWorld.clone().invert(), v = V();
    P.root.traverse((o) => { if (!o.isMesh || !o.geometry.index || o.isSkinnedMesh) return; for (let q = o; q && q !== P.root; q = q.parent) if (!q.visible) return;      /* (the figure's own root is shown and hidden by the building with the room you are in: not asked here) */ const mn = (o.material && o.material.name) || ''; const hair = /hair/i.test(o.name + ' ' + mn); if (!hair && !/^skin/i.test(mn)) return; if (/lash|brow|beard/i.test(o.name + ' ' + mn)) return;
      const pa = o.geometry.attributes.position, ix = o.geometry.index, pos = new Float32Array(pa.count * 3), zs = new Float32Array(pa.count), m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < pa.count; i++) { o.getVertexPosition(i, v); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; zs[i] = v.applyMatrix4(m).z; }
      const keep = []; for (let t = 0; t < ix.count; t += 3) { const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2); if (Math.min(zs[a], zs[b], zs[c]) < zMax) keep.push(a, b, c); } if (!keep.length) return;
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setIndex(keep); const mesh = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); mesh.matrixAutoUpdate = false; mesh.matrixWorld.copy(o.matrixWorld); mesh.userData.hair = hair; out.push(mesh); });
    return out; }
  /** How high above the table the underside of the head (or neck, or shoulder) is over a point of it; null where nothing is over it. Hair that lies on the table (within 12 mm of it) is not the head. */
  function under(list, x, z, Ty) { ray.set(V(x, Ty - 0.02, z), UP); ray.near = 0; ray.far = 0.4; for (const h of ray.intersectObjects(list, false)) { const y = h.point.y - Ty; if (h.object.userData.hair && y < 0.012) continue; return y; } return null; }
  function fit() { const P = ctx.P, T = ctx.TABLE, L = P.lm || {}; P.root.updateMatrixWorld(true);
    let own = false; P.root.traverse((o) => { if (/pillow/i.test(o.name) && o.visible) own = true; }); if (own || P.hero) { foam.visible = false; last = { shown: false, why: 'the figure brings its own pillow' }; return; }
    const W = (v) => P.root.localToWorld(v.clone()), eL = L.earL && W(L.earL), eR = L.earR && W(L.earR), mid = eL && eR ? eL.clone().lerp(eR, 0.5) : W(L.forehead || L.nose || V(0, 0.2, -0.76)), span = eL && eR ? eL.distanceTo(eR) : EAR_SPAN, s = Math.max(0.45, Math.min(1.05, span / EAR_SPAN));
    const SN = L.sternalNotch ? L.sternalNotch.z : -0.5, list = still(P, SN + 0.02), toFeet = V(0, 0, 1).applyQuaternion(P.root.quaternion), across = V(1, 0, 0).applyQuaternion(P.root.quaternion);
    // the middle of where the back of the head is lowest, along the head's own line
    let sum = 0, nn = 0, lowest = 9; const along = []; for (let d = -0.09; d <= 0.07; d += 0.01) { const p = mid.clone().addScaledVector(toFeet, d * s), h = under(list, p.x, p.z, T.y); if (h != null) { along.push([d * s, h]); lowest = Math.min(lowest, h); } }
    for (const [d, h] of along) if (h < lowest + 0.006) { sum += d; nn++; } const c = mid.clone().addScaledVector(toFeet, nn ? sum / nn : 0); c.y = T.y;
    foam.position.copy(c); foam.quaternion.copy(P.root.quaternion); foam.scale.setScalar(s); foam.updateMatrixWorld(true); foam.visible = true;
    const pos = foam.geometry.attributes.position, p = V(); let pressed = 0, most = 0, thin = 0;
    for (let i = 0; i < count; i++) { let y = base[i * 3 + 1]; if (isTop[i]) { p.set(base[i * 3], 0, base[i * 3 + 2]).applyMatrix4(foam.matrixWorld); const h = under(list, p.x, p.z, T.y); if (h != null) { const lim = Math.max(THIN, h - CLEAR) / s; if (lim < y) { most = Math.max(most, (y - lim) * s); y = lim; pressed++; if (lim * s <= THIN + 1e-6) thin++; } } } pos.setY(i, y); }
    pos.needsUpdate = true; foam.geometry.computeVertexNormals(); foam.geometry.computeBoundingBox(); foam.geometry.computeBoundingSphere();
    const bb = new THREE.Box3().setFromObject(foam), rel = (v) => [v.x - T.x, v.y - T.y, v.z - T.z].map((q) => +q.toFixed(3));
    last = { shown: true, scale: +s.toFixed(3), earSpanM: +span.toFixed(3), center: rel(c), box: [rel(bb.min), rel(bb.max)], pressedPoints: pressed, topPoints: isTop.reduce((a, q) => a + q, 0), mostPressedMm: +(most * 1000).toFixed(1), thinPoints: thin, headLowestMm: +(lowest * 1000).toFixed(1), headMoved: { mm: 0, deg: 0 } }; }
  const kit = { name: 'headSupport', get object() { return root; },
    begin(c) { ctx = c; if (!c.P) { foam.visible = false; last = { shown: false, why: 'no figure' }; return; } ensure(c.TABLE, c.room || 'or'); fit(); },
    end() { ctx = null; foam.visible = false; last = null; },
    repose() { if (ctx && ctx.P) fit(); },
    /** For the checks: where it is (meters from the table's center at its top), how far it was pressed, and that the head was not moved. */
    state() { return last; } };
  foam.visible = false; return kit;
}
