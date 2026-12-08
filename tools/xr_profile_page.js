/* xr_profile_page.js: the page-side half of tools/xr_profile.py. Injected into the game page by the Python tool (the server does not serve tools/).
 * EMULATED headset only (IWER): every number is from this Mac's browser and GPU, never from a device.
 * window.__prof = { groups(), table(), setGroups(names, visible), restore(), frames(n), tex(), mem(), shadow(on), ... }
 * The frame harness wraps world.onXRFrame (frame start) and renderer.render (submit end), then gl.finish() so the GPU's tail is inside the frame:
 *   js    = frame start to the end of the last render call's submit (what the page's JS and the driver's command encoding cost on this CPU)
 *   rend  = time inside renderer.render calls (the draw submit, including three's shadow pass and matrix updates)
 *   tail  = gl.finish() wait after the last render (GPU work not yet done when the CPU finished submitting: > 0 means the GPU is the slower side on this machine)
 *   calls, tris = renderer.info of the biggest render call of the frame (both eyes: three renders each view separately)
 */
(async () => {
  const THREE = await import('three');
  const w = __ov.world, r = w.renderer, gl = r.getContext(), scene = w.scene;
  const tri = (g) => { const n = g.index ? g.index.count : g.attributes.position.count; const dr = g.drawRange; const c = Math.min(n - dr.start, dr.count === Infinity ? n : dr.count); return c / 3; };
  const effVis = (o) => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; };
  const matsOf = (m) => (Array.isArray(m.material) ? m.material : [m.material]);
  const isTrans = (mt) => !!(mt && (mt.transparent || mt.transmission > 0));

  // ---------------------------------------------------------------- which group is a thing in
  function buildMap() {
    const map = new Map(), put = (root, name) => { if (!root) return; root.traverse((o) => { if (!map.has(o)) map.set(o, name); }); };
    const T = __ov.periop.team; if (T && T.figs) for (const f of T.figs) put(f.root, 'staff: ' + f.role);
    if (T && T.drape) put(T.drape.grp, 'drape');
    const a = w.arch; if (a) { for (const o of a.statics) put(o, 'room shell (walls, floor, ceiling)'); put(a.ground, 'room shell (walls, floor, ceiling)'); }
    for (const c of scene.children) {
      if (map.has(c)) continue; const n = c.name || '';
      let g = null;
      if (n === 'xr' || n === 'xr_vent_panel' || /^xr_/.test(n)) g = 'XR panels (case, vitals, vent, diagnostics)';
      else if (n === 'own_arms') g = 'hands (own arms)';
      else if (n === 'eq_anesthesia_machine') g = 'anaesthesia machine';
      else if (n === 'eq_emergency_cart') g = 'cart: emergency';
      else if (n === 'eq_supply_cart') g = 'cart: airway supply';
      else if (n === 'eq_back_table' || n === 'eq_mayo_stand') g = 'cart: back table and Mayo stand';
      else if (n === 'eq_suction') g = 'suction';
      else if (/^vial_/.test(n)) g = 'vials';
      else if (/^syringe_/.test(n) || n === 'label_blank') g = 'syringes';
      else if (n === 'drug_cart') g = 'drug cart top';
      else if (n === 'eq_instruments' || n === 'eq_instruments001') g = 'instruments (tray)';
      else if (n === 'laryngoscope' || n === 'face_mask' || n === 'circuit_end' || n === 'cuff_syringe' || /^limb_/.test(n)) g = 'airway instruments (scope, mask, circuit, cuff syringe)';
      else if (n === 'eq_surgical_lights' || n === 'eq_pendant') g = 'room equipment: lights and pendant';
      else if (/^eq_/.test(n)) g = 'room equipment: table, stools, cabinets, panel, other';
      else if (n === 'spo2_probe' || n === 'nibp_cuff' || n === 'ecg_leads' || n === 'bedside_cables' || n === 'head_support') g = 'monitoring leads, probes, head support';
      else if (c.isLight) g = 'lights';
      if (g) { put(c, g); continue; }
      // the patient: the figure group with the body mesh, near the table
      let hasBody = false, nm = 0; c.traverse((o) => { if (o.isMesh) { nm++; if (o.name === 'body' || o.name === 'eyes') hasBody = true; } });
      if (hasBody && nm > 20) { put(c, 'patient'); continue; }
      put(c, 'other (room dressing, signs, markers, unclassified)');
    }
    // the neighbours' furniture and plants are placed objects of other rooms; label them apart when they are drawn
    if (a && a.placed) for (const q of a.placed) if (q.room !== 'or') { q.root.traverse((o) => { map.set(o, "other rooms' furniture and plants"); }); }
    return map;
  }
  let MAP = null, hidden = [];

  function textureBytes(t) { const im = t.image; if (!im) return 0; const w0 = im.width || im.videoWidth || (im.data && Math.sqrt(im.data.length / 4)) || 0, h0 = im.height || im.videoHeight || w0; const px = w0 * h0; const per = (t.type === 1015 /*FloatType*/) ? 16 : (t.type === 1016 /*HalfFloat*/ ? 8 : 4); const mip = t.generateMipmaps !== false && t.minFilter !== 1003 && t.minFilter !== 1006 ? 4 / 3 : 1; return px * per * mip; }
  const TEXKEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'lightMap', 'alphaMap', 'bumpMap', 'envMap', 'clearcoatMap', 'transmissionMap', 'sheenColorMap', 'specularIntensityMap'];
  function texOf(mt, set) { for (const k of TEXKEYS) { const t = mt[k]; if (t && t.isTexture) set.set(t.uuid, t); } if (mt.uniforms) for (const k in mt.uniforms) { const t = mt.uniforms[k] && mt.uniforms[k].value; if (t && t.isTexture) set.set(t.uuid, t); } }
  function progOf(mt) { try { const p = r.properties.get(mt); return p && p.currentProgram ? p.currentProgram.cacheKey : null; } catch { return null; } }

  const _sph = new THREE.Sphere(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4();
  function frustumFn() { const cam = r.xr.isPresenting ? r.xr.getCamera() : w.camera; cam.updateMatrixWorld(true); _fr.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    return (o) => { if (o.frustumCulled === false || !o.geometry) return true; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (!g.boundingSphere) return true; _sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); return _fr.intersectsSphere(_sph); }; }
  /** One row per group, for the meshes that are on (visible) right now AND inside the view's frustum (what three would draw). */
  function table(all = false) {
    if (!MAP) MAP = buildMap(); const rows = {};
    const Fr = frustumFn();
    scene.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite) || !effVis(o)) return; if (!all && !Fr(o)) return; const gname = MAP.get(o) || 'other (room dressing, signs, markers, unclassified)';
      const R = rows[gname] ||= { group: gname, meshes: 0, materials: new Set(), programs: new Set(), draws: 0, tris: 0, transparent: 0, skinned: 0, bones: new Set(), casters: 0, receivers: 0, tex: new Map(), geo: new Set(), geoBytes: 0, names: {} };
      R.meshes++; const mats = matsOf(o), g = o.geometry; let draws = 1;
      if (Array.isArray(o.material) && g && g.groups.length) draws = g.groups.filter((q) => mats[q.materialIndex]).length || 1;
      if (o.isInstancedMesh) draws = 1;
      R.draws += draws; if (g && g.attributes && g.attributes.position) R.tris += (o.isMesh ? tri(g) : 0) * (o.isInstancedMesh ? o.count : 1);
      let tr = false; for (const mt of mats) { if (!mt) continue; R.materials.add(mt.uuid); texOf(mt, R.tex); const pk = progOf(mt); if (pk) R.programs.add(pk); if (isTrans(mt)) tr = true; }
      if (tr) R.transparent++; if (o.isSkinnedMesh) { R.skinned++; if (o.skeleton) for (const b of o.skeleton.bones) R.bones.add(b.uuid); }
      if (o.castShadow) R.casters++; if (o.receiveShadow) R.receivers++;
      if (g && !R.geo.has(g.uuid)) { R.geo.add(g.uuid); for (const k in g.attributes) R.geoBytes += g.attributes[k].array ? g.attributes[k].array.byteLength : 0; if (g.index) R.geoBytes += g.index.array.byteLength; }
    });
    return Object.values(rows).map((R) => { let tb = 0; for (const t of R.tex.values()) tb += textureBytes(t); return { group: R.group, meshes: R.meshes, materials: R.materials.size, programs: R.programs.size, drawsPerView: R.draws, tris: Math.round(R.tris), transparentMeshes: R.transparent, skinnedMeshes: R.skinned, bones: R.bones.size, casters: R.casters, receivers: R.receivers, textures: R.tex.size, texMB: +(tb / 1048576).toFixed(2), geoMB: +(R.geoBytes / 1048576).toFixed(2) }; }).sort((a, b) => b.tris - a.tris);
  }
  function groupNames() { if (!MAP) MAP = buildMap(); const s = new Set(), Fr = frustumFn(); scene.traverse((o) => { if ((o.isMesh) && effVis(o) && Fr(o)) s.add(MAP.get(o) || 'other (room dressing, signs, markers, unclassified)'); }); return [...s]; }
  function setGroups(names, vis) { if (!MAP) MAP = buildMap(); const set = new Set(names); scene.traverse((o) => { if (!o.isMesh || o.visible === vis) return; const g = MAP.get(o) || 'other (room dressing, signs, markers, unclassified)'; if (set.has(g) && effVis(o)) { hidden.push([o, o.visible]); o.visible = vis; } }); return hidden.length; }
  function restore() { for (const [o, v] of hidden) o.visible = v; const n = hidden.length; hidden = []; return n; }
  function hideWhere(fn) { scene.traverse((o) => { if (o.isMesh && effVis(o) && fn(o)) { hidden.push([o, o.visible]); o.visible = false; } }); return hidden.length; }
  const hideTransparent = () => hideWhere((o) => matsOf(o).some(isTrans));
  const hideSkinned = () => hideWhere((o) => o.isSkinnedMesh);
  const hideCasters = (small) => hideWhere((o) => false);

  // ---------------------------------------------------------------- the frame harness
  let H = null; const PX = new Uint8Array(4);
  function install() {
    if (H) return H; H = { frames: [], cur: null, n: 0, on: false, finish: true, timer: null };
    const proto = r.render.bind(r), origOn = w.onXRFrame;
    r.render = function (...a) {
      const rt0 = r.getRenderTarget(), t1 = performance.now(); proto(...a); const t2 = performance.now();
      if (H.on && H.cur) { (H.cur.list ||= []).push({ pass: (rt0 ? 'target ' + rt0.width + 'x' + rt0.height : r.xr.isPresenting ? 'XR views' : 'canvas') + (a[0] === scene ? '' : ' (scene ' + (a[0] && a[0].type) + ')'), ms: +(t2 - t1).toFixed(2), calls: r.info.render.calls, tris: r.info.render.triangles }); H.cur.rend += t2 - t1; H.cur.renders++; H.cur.endSubmit = t2; const i = r.info.render; H.cur.sumCalls = (H.cur.sumCalls || 0) + i.calls; H.cur.sumTris = (H.cur.sumTris || 0) + i.triangles; if (i.calls >= H.cur.calls) { H.cur.calls = i.calls; H.cur.tris = i.triangles; } }
    };
    wrapFrame();
    return H;
  }
  /** the XR loop's own function is replaced each time a session starts (js/xr.js), so it is wrapped again whenever it is not ours */
  function wrapFrame() { const f0 = w.onXRFrame; if (!f0 || f0.__prof) return; const f = function (...a) {
      if (H.on) { if (H.cur && H.cur.endSubmit) closeFrame(); H.cur = { t0: performance.now(), rend: 0, renders: 0, calls: 0, tris: 0, endSubmit: 0 }; }
      return f0.apply(this, a); }; f.__prof = true; w.onXRFrame = f; }
  function closeFrame() { const c = H.cur; if (!c) return; let tail = 0; if (H.finish) { const t = performance.now(); try { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PX); } catch { gl.finish(); } tail = performance.now() - t; } c.js = c.endSubmit - c.t0; c.tail = tail; c.total = c.js + tail; H.frames.push(c); H.cur = null; }
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const p90 = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.9))] : null; };
  /** n frames (after `warm` thrown away): resolves with medians. */
  async function frames(n = 120, warm = 12, finish = true) {
    install(); wrapFrame(); H.finish = finish; H.frames = []; H.cur = null; H.on = true; const target = n + warm; const t0 = performance.now();
    await new Promise((res) => { const iv = setInterval(() => { if (H.frames.length >= target || performance.now() - t0 > 90000) { clearInterval(iv); res(); } }, 40); });
    H.on = false; const fr = H.frames.slice(warm), f = (k) => fr.map((q) => q[k]);
    const dts = []; for (let i = 1; i < fr.length; i++) dts.push(fr[i].t0 - fr[i - 1].t0);
    return { n: fr.length, jsMs: +med(f('js')).toFixed(2), jsP90: +p90(f('js')).toFixed(2), rendMs: +med(f('rend')).toFixed(2), tailMs: +med(f('tail')).toFixed(2), totalMs: +med(f('total')).toFixed(2), frameMs: dts.length ? +med(dts).toFixed(1) : null, calls: med(f('calls')), tris: med(f('tris')), sumCalls: med(f('sumCalls')), sumTris: med(f('sumTris')), renders: med(f('renders')), passes: (fr[fr.length - 1] || {}).list || [], timedOut: fr.length < n };
  }
  function infoNow() { const i = r.info; return { calls: i.render.calls, triangles: i.render.triangles, programs: i.programs ? i.programs.length : null, geometries: i.memory.geometries, textures: i.memory.textures }; }

  function sceneTotals() {
    const geos = new Set(), mats = new Set(), tex = new Map(); let gb = 0, meshes = 0, vis = 0;
    scene.traverse((o) => { if (!o.isMesh) return; meshes++; if (effVis(o)) vis++; if (o.geometry && !geos.has(o.geometry.uuid)) { geos.add(o.geometry.uuid); const g = o.geometry; for (const k in g.attributes) gb += g.attributes[k].array ? g.attributes[k].array.byteLength : 0; if (g.index) gb += g.index.array.byteLength; } for (const m of matsOf(o)) if (m) { mats.add(m.uuid); texOf(m, tex); } });
    if (scene.environment) tex.set(scene.environment.uuid, scene.environment); let tb = 0, resB = 0, resN = 0; const big = [];
    for (const t of tex.values()) { const b = textureBytes(t); tb += b; try { const pr = r.properties.get(t); if (pr && pr.__webglTexture) { resB += b; resN++; } } catch { /* not readable */ } big.push({ name: t.name || t.uuid.slice(0, 8), w: t.image && (t.image.width || 0), h: t.image && (t.image.height || 0), mb: +(b / 1048576).toFixed(2) }); }
    big.sort((a, b) => b.mb - a.mb);
    const m = performance.memory;
    return { meshesInScene: meshes, meshesVisible: vis, geometries: geos.size, materials: mats.size, textures: tex.size, textureMB: +(tb / 1048576).toFixed(1), residentTextureMB: +(resB / 1048576).toFixed(1), residentTextures: resN, geometryMB: +(gb / 1048576).toFixed(1), jsHeapMB: m ? +(m.usedJSHeapSize / 1048576).toFixed(1) : null, biggestTextures: big.slice(0, 12), info: infoNow(), programNames: (r.info.programs || []).reduce((o, p) => { o[p.name] = (o[p.name] || 0) + 1; return o; }, {}) };
  }
  function lights() { const out = []; scene.traverse((o) => { if (o.isLight) out.push({ type: o.type, castShadow: !!o.castShadow, visible: effVis(o), intensity: +(o.intensity || 0).toFixed(2), map: o.shadow && o.shadow.mapSize ? o.shadow.mapSize.x : null }); }); return out; }
  function renderer() { return { toneMapping: r.toneMapping, exposure: r.toneMappingExposure, shadowMap: { enabled: r.shadowMap.enabled, type: r.shadowMap.type, autoUpdate: r.shadowMap.autoUpdate }, pixelRatio: r.getPixelRatio(), xrFoveation: (() => { try { return r.xr.getFoveation(); } catch { return null; } })(), framebufferScale: (() => { try { return r.xr.getFramebufferScaleFactor ? r.xr.getFramebufferScaleFactor() : null; } catch { return null; } })(), postProcessing: 'none: the scene is rendered straight to the XR framebuffer (no EffectComposer in world/js); tone mapping runs inside each material shader', scene: { background: !!scene.background, environment: !!scene.environment, fog: !!scene.fog } }; }
  function shadow(on) { r.shadowMap.enabled = !!on; scene.traverse((o) => { if (o.material) for (const m of matsOf(o)) m.needsUpdate = true; }); return r.shadowMap.enabled; }
  const shadowAuto = (on) => { r.shadowMap.autoUpdate = !!on; return r.shadowMap.autoUpdate; };
  function luma(canvas) { return null; }
  window.__prof = { table, groupNames, setGroups, restore, hideTransparent, hideSkinned, hideWhere, frames, install, infoNow, sceneTotals, lights, renderer, shadow, shadowAuto, rebuild: () => { MAP = null; return groupNames().length; } };
  return true;
})();
