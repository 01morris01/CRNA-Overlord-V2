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
 *  5. Texture memory (about 1 GB estimated on the desktop page, 293 textures). While a session runs: (a) every ordinary image texture larger than TEX_CAP on its long side is redrawn at TEX_CAP and uploaded again
 *     (the original is kept and put back at the end); labels, scales, screens, signs, skin and airway textures, canvas, data and compressed textures are never touched; (b) the GPU copy of every texture that only hidden things use
 *     (the building's 4096 light map and surfaces in AR, other rooms' furniture) is freed: three uploads it again if the thing is shown again.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const AMB_AR = 2.0, EXP_AR = 1.15;      // engineering assumptions, chosen from the before and after pictures (docs/pilot/XR-PERFORMANCE.md); needs the owner's eyes on the device
const TEX_CAP = 1024;      // engineering assumption: an ordinary prop is seen from at least 0.4 m, 1024 px across a 0.5 m part is 2 px per mm
const TEX_KEEP = /ink|label|scale|screen|monitor|clock|panel|sign|skin|teeth|eye|hair|larynx|mucosa|tongue|lip|ett|cuff|glass|face|body|head|arm|hand|gown|text|logo/i;
const FORECOURT_SEES = new Set(['forecourt', 'arrival', 'court', 'gallery']);      // the rooms from which the pool can be in view (institute.js SEES: where 'forecourt' is listed)
const MERGE_PIECES = /^eq_(back_table|mayo_stand|cabinet|control_panel|stool|kick_bucket|surgical_lights|pendant|emergency_cart|supply_cart|suction|iv_pole|op_table|sharps|anesthesia_machine)/;      // fixed furniture: nothing on these is animated or looked up by part (checked 8 Dec 2026: no js/*.js reads their children)
/** On the anaesthesia machine only the parts nothing looks up or moves are merged: not the knobs, dials, bobbins (flowmeter floats), APL and bag/vent controls, flush, bellows, reservoir bag, the machine's own body/metal/buttons/screens meshes (js/or_machine.js and js/clinical.js find them by material name and turn or cut them), nor the attached laryngoscope and syringe. */
const MACHINE_KEEP = /bobbin|knob|dial|apl_|bag_vent|flush|bellows|reservoir|eq_laryngoscope|eq_syringe|sevo/i, MACHINE_MATS = /^(anesthesia_machine_(body|metal|buttons_knobs|bag_and_tube_pump|screens_and_dials)|knob_|dial_|pointer_|apl_|rubber_bag)/;
const TEXKEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'lightMap', 'bumpMap', 'envMap'];
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

/** What makes two materials the same for drawing: type, colours, numbers, flags and every texture. */
function signature(mt) {
  const o = [mt.type, mt.color && mt.color.getHex(), mt.emissive && mt.emissive.getHex(), mt.roughness, mt.metalness, mt.opacity, mt.transparent, mt.side, mt.emissiveIntensity, mt.envMapIntensity, mt.normalScale && mt.normalScale.x, mt.alphaTest, mt.depthWrite, mt.flatShading, mt.vertexColors, mt.wireframe, mt.userData && mt.userData.room, mt.userData && mt.userData.envI, mt.transmission, mt.clearcoat];
  for (const k of TEXKEYS) o.push(mt[k] ? mt[k].uuid : null);
  return JSON.stringify(o);
}

/** ?xrperf=off or a list (refl,cheap,merge) picks which of the three are used, for before and after runs of tools/xr_profile.py in one build; no parameter: all. */
const WHICH = (() => { try { const v = new URLSearchParams(location.search).get('xrperf'); if (v == null) return { refl: true, cheap: true, merge: true, light: true, tex: true }; const l = v.split(','); return { refl: l.includes('refl'), cheap: l.includes('cheap'), merge: l.includes('merge'), light: l.includes('light'), tex: l.includes('tex') }; } catch { return { refl: true, cheap: true, merge: true, light: true, tex: true }; } })();

export function createXRPerf({ world, getRoom = () => (world.P && world.P.room) || null }) {
  let on = false, lastRoom, roomAt = 0, freedFor; const hiddenRefl = [], stats = { reflectorsHidden: 0, hiddenReason: null, cheapMaterials: 0, merged: null, lift: null, texCapped: null, texFreed: null };
  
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
      if (/anesthesia_machine/.test(root.name)) { if (MACHINE_MATS.test(o.material.name || '')) return; for (let a = o; a && a !== root; a = a.parent) if (MACHINE_KEEP.test(a.name || '')) return; }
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

  const capped = new Map(), freed = new Set();      // texture -> its original image; textures whose GPU copy was freed
  const TEXKEYS2 = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'lightMap', 'bumpMap', 'alphaMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap', 'specularColorMap', 'specularIntensityMap'];
  const visible = (o) => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; };
  function eachTex(fn) { world.scene.traverse((o) => { if (!o.isMesh) return; const vis = visible(o); for (const mt of [].concat(o.material)) { if (!mt) continue; for (const k of TEXKEYS2) { const t = mt[k]; if (t && t.isTexture) fn(t, mt, vis); } } }); }
  let capT = 0;
  /** Only textures a visible thing uses are redrawn, 4 every 60 ms (redrawing all of them in one go was a 3.3 s task at entry, measured), the biggest first. */
  function capTextures() {
    const todo = [], done = new Set(); let before = 0, after = 0, n = 0;
    eachTex((t, mt, vis) => { if (!vis || done.has(t)) return; done.add(t); const im = t.image; if (!im || t.isCanvasTexture || t.isDataTexture || t.isCompressedTexture || t.isVideoTexture || t.isCubeTexture || t.isRenderTargetTexture || t.isData3DTexture || capped.has(t)) return;
      const m = Math.max(im.width || 0, im.height || 0); if (m <= TEX_CAP || TEX_KEEP.test((mt.name || '') + ' ' + (t.name || ''))) return; todo.push(t); });
    todo.sort((x, y) => Math.max(y.image.width, y.image.height) - Math.max(x.image.width, x.image.height)); stats.texCapped = { textures: 0, queued: todo.length, pixelsBefore: 0, pixelsAfter: 0 };
    const step = () => { if (!on) return; for (let i = 0; i < 4 && todo.length; i++) { const t = todo.shift(), im = t.image, w = im.width, h = im.height, k = TEX_CAP / Math.max(w, h), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
        try { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, cw, ch); capped.set(t, im); stats.texCapped.pixelsBefore += w * h; stats.texCapped.pixelsAfter += cw * ch; t.dispose(); t.image = c; t.needsUpdate = true; stats.texCapped.textures++; } catch (e) { /* an image the canvas cannot draw: left alone */ } }
      if (todo.length) capT = setTimeout(step, 60); };
    capT = setTimeout(step, 1200);
  }
  function uncapTextures() { for (const [t, im] of capped) { try { t.dispose(); t.image = im; t.needsUpdate = true; } catch (e) { /* gone */ } } capped.clear(); stats.texCapped = null; }
  /** The GPU copy of textures that only hidden things use (the building and other rooms in AR). */
  function freeHidden() {
    const used = new Set(), all = new Set(); eachTex((t, mt, vis) => { all.add(t); if (vis) used.add(t); });
    for (const o of [world.scene.background, world.scene.environment]) if (o) used.add(o);
    let n = 0, px = 0; for (const t of all) if (!used.has(t) && !t.isRenderTargetTexture) { const im = t.image; px += im ? (im.width || 0) * (im.height || 0) : 0; t.dispose(); freed.add(t); n++; }
    stats.texFreed = { textures: n, pixels: px };
  }
  let freeT = 0;
  return {
    sessionStart({ seeThrough = false } = {}) { on = true; if (seeThrough && WHICH.light && world.xrLift) { world.xrLift(AMB_AR, EXP_AR); stats.lift = [AMB_AR, EXP_AR]; } if (WHICH.refl) hideReflectors(); if (WHICH.merge) { try { mergeStatic(); } catch (err) { console.warn('xr perf: merge failed', err); } } if (WHICH.cheap && world.setXRCheap) stats.cheapMaterials = world.setXRCheap(true); if (WHICH.tex) { try { capTextures(); } catch (err) { console.warn('xr perf: textures', err); } freedFor = undefined; } },
    /** Each frame: the pool is judged again when the room you are in changes. Until 11 Dec 2026 it was judged once, when the session began; the launch screen begins the session at the entrance (which sees the pool) and then takes you to the operating room, so the pool's mirror, and with it the whole building a second time, was drawn for the rest of the session (30 of 91 ms a frame in the emulated profile, and every material's program looked up twice a frame). */
    tick() { if (!on) return; const r = getRoom(), now = performance.now(); if (r !== lastRoom) { lastRoom = r; roomAt = now; if (WHICH.refl) { restoreReflectors(); hideReflectors(); } }
      // the GPU copies of textures that only hidden things use are freed once you have been in a room for 4 s, and again for each room you go to. It was done once, 2.5 s after the session began: with the launch screen that is while you are still at the entrance, so the operating room's own textures were freed just before you arrived and had to be sent again while you looked at it ("dark, or nothing there, and then it loads": owner, 11 Dec 2026)
      if (WHICH.tex && freedFor !== r && now - roomAt > 4000) { freedFor = r; try { freeHidden(); } catch (err) { console.warn('xr perf: free', err); } } },
    sessionEnd() { on = false; lastRoom = undefined; clearTimeout(freeT); clearTimeout(capT); uncapTextures(); freed.clear(); stats.texFreed = null; if (world.xrLift) world.xrLift(1, 1); stats.lift = null; restoreReflectors(); unmerge(); if (world.setXRCheap) world.setXRCheap(false); stats.cheapMaterials = 0; },
    state() { return { on, which: WHICH, ...stats }; },
  };
}
