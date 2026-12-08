/** xr_perf.js: draw-cost reductions that apply only while an XR session is running (8 Dec 2026). NOT SEEN ON A DEVICE: chosen from tools/xr_profile.py
 *  numbers measured in the emulator (IWER) on a desktop GPU; docs/pilot/XR-PERFORMANCE.md has each number and what the device log must show.
 *  Nothing here runs on the flat page: createXRPerf is called by js/xr.js and does nothing until sessionStart(); sessionEnd() puts everything back.
 *
 *  1. The pool's planar reflection. The courtyard pool (institute.js, quality 'high' and 'medium') is a three.js Reflector. A Reflector draws the
 *     whole scene again from the mirrored viewpoint every time it is drawn, for each eye. In the operating room it is 25 m away behind the
 *     walls, nothing in the room can see it, and the room's shell is hidden in AR, yet whenever the head faces its direction the combined
 *     view frustum of the two eyes reaches it, so the scene was drawn four more times a frame (measured: JS 47 ms against 13 ms; tools/xr_profile.py).
 *     While a session is running the pool is kept out of the draw unless the room you are in can see the forecourt (js/institute.js SEES).

 *  2. Transmission glass drawn as plain see-through plastic (the 'low' quality's own treatment, js/institute.js clearCost). A transmissive material
 *     makes three draw the whole opaque scene a second time into its own picture for each view; the drug vials' glass, the syringe barrels, the
 *     machine's windows and the masks are transmissive on 'high' and 'medium'. world.setXRCheap(true) applies the 'low' treatment for the session.
 *  3. Static furniture drawn as fewer meshes. The equipment of the room (back table, Mayo stand, cabinets, stools, lights, carts) is hundreds of
 *     small meshes, each its own material copy and its own draw call, drawn twice. Meshes of one piece that have the same material (same colour,
 *     textures, numbers) are copied into one mesh for the session, in the piece's own space, and the originals are not drawn. Nothing moves, nothing
 *     is removed: the copy has the same triangles.
 *  4. Light for things that move, in AR. A see-through or additive display cannot draw black: a dim surface (dark scrubs in the room's low exposure, the shaded side of a figure) is drawn
 *     as almost nothing and the real room shows through it. In AR only, the probes' ambient light on things that move is multiplied by AMB_AR and the exposure by EXP_AR
 *     (js/institute.js xrLift: one uniform and the exposure number, no light added, no extra pass). VR and the flat page are not changed: the building's own light is drawn there.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const AMB_AR = 2.0, EXP_AR = 1.15;      // engineering assumptions, chosen from the before and after pictures (docs/pilot/XR-PERFORMANCE.md); needs the owner's eyes on the device
const FORECOURT_SEES = new Set(['forecourt', 'arrival', 'court', 'gallery']);      // the rooms from which the pool can be in view (institute.js SEES: where 'forecourt' is listed)
const MERGE_PIECES = /^eq_(back_table|mayo_stand|cabinet|control_panel|stool|kick_bucket|surgical_lights|pendant|emergency_cart|supply_cart|suction|iv_pole|op_table|sharps)/;      // fixed furniture: nothing on these is animated or looked up by part (checked 8 Dec 2026: no js/*.js reads their children)
const TEXKEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'lightMap', 'bumpMap', 'envMap'];
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

/** What makes two materials the same for drawing: type, colours, numbers, flags and every texture. */
function signature(mt) {
  const o = [mt.type, mt.color && mt.color.getHex(), mt.emissive && mt.emissive.getHex(), mt.roughness, mt.metalness, mt.opacity, mt.transparent, mt.side, mt.emissiveIntensity, mt.envMapIntensity, mt.normalScale && mt.normalScale.x, mt.alphaTest, mt.depthWrite, mt.flatShading, mt.vertexColors, mt.wireframe, mt.userData && mt.userData.room, mt.userData && mt.userData.envI, mt.transmission, mt.clearcoat];
  for (const k of TEXKEYS) o.push(mt[k] ? mt[k].uuid : null);
  return JSON.stringify(o);
}

/** ?xrperf=off or a list (refl,cheap,merge) picks which of the three are used, for before and after runs of tools/xr_profile.py in one build; no parameter: all. */
const WHICH = (() => { try { const v = new URLSearchParams(location.search).get('xrperf'); if (v == null) return { refl: true, cheap: true, merge: true, light: true }; const l = v.split(','); return { refl: l.includes('refl'), cheap: l.includes('cheap'), merge: l.includes('merge'), light: l.includes('light') }; } catch { return { refl: true, cheap: true, merge: true, light: true }; } })();

export function createXRPerf({ world, getRoom = () => (world.P && world.P.room) || null }) {
  let on = false; const hiddenRefl = [], stats = { reflectorsHidden: 0, hiddenReason: null, cheapMaterials: 0, merged: null, lift: null };
  
  function reflectors() { const out = []; world.scene.traverse((o) => { if (o.isReflector) out.push(o); }); return out; }
  function hideReflectors() {
    const room = getRoom(), sees = room && FORECOURT_SEES.has(room); stats.hiddenReason = sees ? 'the room can see the forecourt: pool kept' : `room "${room}" cannot see the pool`;
    if (sees) return;
    for (const r of reflectors()) if (r.visible) { r.visible = false; hiddenRefl.push(r); }
    stats.reflectorsHidden = hiddenRefl.length;
  }
  function restoreReflectors() { for (const r of hiddenRefl) r.visible = true; hiddenRefl.length = 0; stats.reflectorsHidden = 0; }

  const merges = new Map();      // piece -> { copies: [mesh], originals: [mesh] }, built once and kept for later sessions
  function mergePiece(root) {
    root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert(); const groups = new Map(), originals = [];
    root.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.visible || Array.isArray(o.material) || !o.geometry || !o.geometry.attributes.position || o.userData.xrMerged) return;
      const mt = o.material; if (mt.transparent || mt.transmission > 0 || (mt.morphTargets) || (o.morphTargetInfluences && o.morphTargetInfluences.length)) return;
      _m.multiplyMatrices(_inv, o.matrixWorld); if (_m.determinant() <= 0) return;      // a mirrored part would be drawn inside out
      const key = signature(mt) + '|' + Object.keys(o.geometry.attributes).sort().join() + '|' + !!o.geometry.index + '|' + o.castShadow + o.receiveShadow + '|' + o.renderOrder + '|' + o.layers.mask;
      (groups.get(key) || groups.set(key, []).get(key)).push(o);
    });
    const copies = [];
    for (const list of groups.values()) {
      if (list.length < 2) continue; const geos = [];
      for (const o of list) { const g = o.geometry.clone(); _m.multiplyMatrices(_inv, o.matrixWorld); g.applyMatrix4(_m); geos.push(g); }
      const merged = mergeGeometries(geos, false); for (const g of geos) g.dispose(); if (!merged) continue;
      const first = list[0], mesh = new THREE.Mesh(merged, first.material); mesh.name = 'xrmerged_' + first.name; mesh.userData.xrMerged = true; mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.renderOrder = first.renderOrder; mesh.layers.mask = first.layers.mask;
      merged.computeBoundingSphere(); merged.computeBoundingBox(); mesh.visible = false; root.add(mesh); copies.push(mesh); originals.push(...list);
    }
    return { copies, originals };
  }
  function mergeStatic() {
    let before = 0, after = 0, pieces = 0;
    for (const root of world.scene.children) {
      if (!MERGE_PIECES.test(root.name || '') || !root.visible) continue; let e = merges.get(root);
      if (!e) { try { e = mergePiece(root); } catch (err) { console.warn('xr perf: merge', root.name, err); e = { copies: [], originals: [] }; } merges.set(root, e); }
      if (!e.copies.length) continue; pieces++; before += e.originals.length; after += e.copies.length;
      for (const o of e.originals) o.visible = false; for (const c of e.copies) c.visible = true;
    }
    stats.merged = { pieces, meshesBefore: before, meshesAfter: after };
  }
  function unmerge() { for (const e of merges.values()) { for (const o of e.originals) o.visible = true; for (const c of e.copies) c.visible = false; } stats.merged = null; }

  return {
    sessionStart({ seeThrough = false } = {}) { on = true; if (seeThrough && WHICH.light && world.xrLift) { world.xrLift(AMB_AR, EXP_AR); stats.lift = [AMB_AR, EXP_AR]; } if (WHICH.refl) hideReflectors(); if (WHICH.merge) { try { mergeStatic(); } catch (err) { console.warn('xr perf: merge failed', err); } } if (WHICH.cheap && world.setXRCheap) stats.cheapMaterials = world.setXRCheap(true); },
    sessionEnd() { on = false; if (world.xrLift) world.xrLift(1, 1); stats.lift = null; restoreReflectors(); unmerge(); if (world.setXRCheap) world.setXRCheap(false); stats.cheapMaterials = 0; },
    state() { return { on, which: WHICH, ...stats }; },
  };
}
