/** or_view.js: the airway as the operator sees it. The larynx model (assets/models/airway/larynx_view.glb, CC BY-SA 4.0: see
 *  assets/models/airway/SOURCES.md) hung inside the patient's head, lit by the blade's lamp, and measured from the operator's eye.
 *
 *  REGISTRATION (register(P)). The asset is one rigid thing: mouth, airway and eye. It is hung on the figure by the two things
 *  both have: the upper and the lower incisors.
 *    - The figure's teeth are measured, not assumed: on its `teeth` mesh the vertices that do not move with the jawOpen morph
 *      are the upper teeth, the ones that do are the lower; the upper incisors' edge is the most caudal upper vertex near the
 *      midline, the lower incisors' edge is the lower vertex that meets it with the mouth shut, followed to jawOpen = 1.
 *    - The asset's upper incisors (its origin) are put on the figure's; the asset is turned about the left-right axis so its
 *      line from upper to lower incisors lies along the figure's. What is left over is reported (state().registration):
 *      the difference in the size of the opening, and any extra turn that was needed for the line of sight to clear the
 *      figure's nose and lip (rays are cast from the eye).
 *    - A figure with no teeth mesh gets the asset at an assumed place from its mouth landmark; registration.how says so.
 *  CONSEQUENCE, SAID PLAINLY: the asset was built with the head extended 40 degrees (its stand-in for the sniffing position)
 *  and the figures lie with the head neutral. Matching the MOUTH therefore puts the asset's larynx deeper in the figure's neck
 *  than the figure's own outside anatomy would have it. Nothing of it is seen except through the mouth, so the picture from
 *  the eye is consistent; the outside of the neck does not line up with the airway inside it.
 *
 *  THE PORTAL. The figures' heads open between the lips when the jaw is open, with teeth and a tongue inside, but behind them the
 *  skin mesh closes in a shallow sock: there is no throat. So the mouth is made a portal with the stencil buffer (js/institute.js
 *  asks the renderer for one): a disc just inside the teeth marks the pixels where the inside of the mouth can be seen (the lips,
 *  the teeth, a hand or an instrument in front of it hide it as they would), the depth there is cleared, and the airway model is
 *  drawn only in those pixels. The outside of the head is untouched and the airway cannot be seen from anywhere but through the
 *  mouth. The blade and the tube are drawn after it with the ordinary depth test, so they hide the airway and it hides them.
 *  The figure's own tongue is hidden while a blade is past the teeth (the blade holds it). A dark funnel stands in for the mouth
 *  and pharynx the asset does not have yet (not drawn when the asset has a `uvula` anchor, i.e. its own oral cavity).
 *
 *  LIGHT. The airway is lit by the blade's lamp alone (a term added to its own material: position and direction from the
 *  blade model's `lamp` node), with a little ambient so that it is not black before the blade is in.
 *
 *  THE VIEW REPORT (measure()). A small picture (ID.px square) is drawn from the asset's `eye` anchor with every structure in
 *  its own colour and everything else in the room (blade, tube, lips, teeth, nose) in black, and the pixels are counted.
 *  js/airway_model.js viewReport() turns the counts into what is visible. Which part of the lining is which structure is
 *  decided per vertex from the asset's own anchors and morphs (REGION below: engineering choices for the report only).
 *  js/airway_model.js gradeFromView() maps the same counts to a grade of view (a provisional mapping); nothing is shown to the
 *  student from either.
 */
import * as THREE from 'three';
import { anatomyFromGltf, viewReport, STRUCTURES } from './airway_model.js';
import { createLxScreen, PLACE as XR_SCREEN } from './xr_lx_screen.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const ID = { px: 256, fovDeg: 15, near: 0.05, far: 0.9 };      // the identity picture: size, field of view (covers about 9 cm at the folds: a third of a millimetre to the pixel there), depth range. It was 96 px until the grade of the view was read from it: at 96 the vocal folds fully exposed were 36 pixels in all and one pixel decided between two grades
// Which vertices of the lining count as which structure (asset frame, metres; the lining at rest). Engineering choices for the report.
export const REGION = { epiglottisMoves: 0.0085, foldSlab: 0.0025, foldHalfWidth: 0.006, arytenoidUp: 0.016, arytenoidHalfWidth: 0.012, arytenoidBehind: 0.004, esophagusRadius: 0.008, tracheaRadius: 0.010 };
const REG = { tiltStepDeg: 2, tiltMaxDeg: 50, shiftsM: [0, 0.002, 0.004, 0.006, 0.008], incisorDepth: 0.03, noTeeth: { upper: [0, -0.010, 0.008], lower: [0, -0.016, 0.046] } };      // registration: how the turn is searched; where the incisors are assumed on a figure with no teeth mesh
const PORTAL = { radius: 0.017, halfWidth: 0.016, lipMargin: 0.001, inside: 0.005, backdrop: 0.2, coneDeg: 55 };      // the disc just inside the teeth (m) and the backdrop's radius
export const EYE = { offset: [-0.022, -0.012, -0.016] };      // metres in the asset's frame: toward the patient's right, and down toward the upper teeth's side of the opening (a display choice; the asset's eye is on the midline, where the hinge block stands)
const LIGHT = { ambient: 0.03, lamp: 1.9, cos0: 0.3, cos1: 0.8, fall: 260 };      // display only

/** The tongue is meshed with triangles up to 30 mm across where it is flat, and a groove for a tube has to be cut finer than the tube is wide. So, once at load, the lining's tongue triangles (the asset's _structure id 7) are split until no edge
 *  longer than `target` is left within `near` of the corridor a tube takes through the mouth (`near(x, y, z)` true), and nowhere else (the number of triangles added is reported). A new vertex is the mean of the two it splits: position, normal,
 *  uv and every morph target's offset, so the asset's own morphs act on it as on its neighbours; its class is its parent's. Returns { triangles: [before, after], vertices: [before, after] } or null. */
function refineTongue(geo, target, near) {
  const own = geo.attributes._structure || geo.attributes._STRUCTURE, ix = geo.index; if (!own || !ix) return null; const P = geo.attributes.position, n0 = P.count, I = Array.from(ix.array), isT = (a) => Math.round(own.getX(a)) === 7, key = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a);
  let tongue = [], rest = []; for (let k = 0; k + 2 < I.length; k += 3) { const a = I[k], b = I[k + 1], c = I[k + 2]; if (isT(a) && isT(b) && isT(c)) tongue.push([a, b, c]); else rest.push(a, b, c); }
  const before = tongue.length, px = [], py = [], pz = []; for (let i = 0; i < n0; i++) { px.push(P.getX(i)); py.push(P.getY(i)); pz.push(P.getZ(i)); }
  const mids = new Map(), pairs = [], len = (a, b) => Math.hypot(px[a] - px[b], py[a] - py[b], pz[a] - pz[b]), want = (a, b) => len(a, b) > target && near((px[a] + px[b]) / 2, (py[a] + py[b]) / 2, (pz[a] + pz[b]) / 2);
  const mid = (a, b) => { const k = key(a, b); let m = mids.get(k); if (m == null) { m = n0 + pairs.length; mids.set(k, m); pairs.push([a, b]); px.push((px[a] + px[b]) / 2); py.push((py[a] + py[b]) / 2); pz.push((pz[a] + pz[b]) / 2); } return m; };
  for (let pass = 0; pass < 7; pass++) { const next = []; let any = false;
    for (const [a, b, c] of tongue) { const s = [want(a, b), want(b, c), want(c, a)], cnt = s[0] + s[1] + s[2]; if (!cnt) { next.push([a, b, c]); continue; } any = true;
      let p = [a, b, c]; const rot = cnt === 1 ? s.indexOf(true) : cnt === 2 ? (!s[0] ? 1 : !s[1] ? 2 : 0) : 0; p = [p[rot], p[(rot + 1) % 3], p[(rot + 2) % 3]];
      if (cnt === 1) { const m = mid(p[0], p[1]); next.push([p[0], m, p[2]], [m, p[1], p[2]]); } else if (cnt === 2) { const m01 = mid(p[0], p[1]), m12 = mid(p[1], p[2]); next.push([m01, p[1], m12], [p[0], m01, m12], [p[0], m12, p[2]]); }
      else { const m01 = mid(p[0], p[1]), m12 = mid(p[1], p[2]), m20 = mid(p[2], p[0]); next.push([p[0], m01, m20], [m01, p[1], m12], [m20, m12, p[2]], [m01, m12, m20]); } }
    tongue = next; if (!any) break; }
  const add = pairs.length; if (!add) return { triangles: [before, before], vertices: [n0, n0] };
  const grow = (att) => { const k = att.itemSize, out = new att.array.constructor((n0 + add) * k); out.set(att.array); const integer = !(att.array instanceof Float32Array) && !att.normalized;
    pairs.forEach(([a, b], j) => { for (let q = 0; q < k; q++) { const va = out[a * k + q], vb = out[b * k + q]; out[(n0 + j) * k + q] = integer ? va : (va + vb) / 2; } }); return new THREE.BufferAttribute(out, k, att.normalized); };      /* the parents of a vertex were made before it */
  for (const name of Object.keys(geo.attributes)) geo.setAttribute(name, grow(geo.attributes[name])); for (const k2 of Object.keys(geo.morphAttributes)) geo.morphAttributes[k2] = geo.morphAttributes[k2].map(grow);
  const out = new Uint32Array(rest.length + tongue.length * 3); out.set(rest); tongue.forEach((t, i) => out.set(t, rest.length + i * 3)); geo.setIndex(new THREE.BufferAttribute(out, 1));
  return { triangles: [before, tongue.length], vertices: [n0, n0 + add] }; }

export async function mountLarynxView({ world }) {
  const g = await world.loadModel('models/airway/larynx_view.glb'), node = g.scene.getObjectByName('larynx_view') || g.scene, mucosa = node.getObjectByName('mucosa'), cap = node.getObjectByName('trachea_cap');
  if (!mucosa || !mucosa.morphTargetDictionary) throw new Error('larynx_view.glb: no mucosa with morph targets');
  // the same reader as the node tests use, fed from the loaded scene
  const json = { nodes: [], meshes: [{ name: 'mucosa', extras: { targetNames: Object.keys(mucosa.morphTargetDictionary) } }] };
  node.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  node.traverse((o) => { if (o === node) { json.nodes.push({ name: 'larynx_view', extras: o.userData }); return; } const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), p = V(), q = new THREE.Quaternion(); m.decompose(p, q, V()); json.nodes.push({ name: o.name, translation: p.toArray(), rotation: q.toArray() }); });
  const A0 = anatomyFromGltf(json), eyeNode = node.getObjectByName('eye'); let A = A0;
  for (const n of ['teeth_upper', 'teeth_lower']) { const t = node.getObjectByName(n); if (t) t.visible = false; }      /* the figure has its own teeth, measured for the registration; the asset's would stand beside them */
  const holder = new THREE.Group(); holder.name = 'airway_view'; holder.add(node); node.position.set(0, 0, 0); node.quaternion.identity(); node.scale.setScalar(1); holder.visible = false; holder.matrixAutoUpdate = true;

  // ---- which vertex is which structure
  const geo = mucosa.geometry; const refined = (() => { const a = A0.glottis, e = [-0.008, -0.006, 0], d = [a[0] - e[0], a[1] - e[1], a[2] - e[2]], dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];      /* the corridor: within 38 mm of the line from the teeth to the glottis (the tube lies near it for the whole oral length) */
    return refineTongue(geo, 0.0035, (x, y, z) => { const t = Math.max(0, Math.min(1, ((x - e[0]) * d[0] + (y - e[1]) * d[1] + (z - e[2]) * d[2]) / dd)); return Math.hypot(x - e[0] - d[0] * t, y - e[1] - d[1] * t, z - e[2] - d[2] * t) < 0.038; }); })(); const pos = geo.attributes.position, mi = mucosa.morphTargetDictionary.epiglottis_lift, md = geo.morphAttributes.position ? geo.morphAttributes.position[mi] : null, rel = geo.morphTargetsRelative !== false;
  const ids = new Uint8Array(pos.count), col = new Float32Array(pos.count * 3), p = V(), d = V(), counts = {};
  const aryY = (A.aryL[1] + A.aryR[1]) / 2, yg = A.glottis[1];
  const own = geo.attributes._structure || geo.attributes._STRUCTURE || null;      /* a later build of the asset says itself which vertex is which structure (its ids 0..6 are the ones used here; tongue and palate count as other lining) */
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); let k = 7; if (own) { const q = Math.round(own.getX(i) * (own.normalized && own.array instanceof Uint8Array ? 1 : 1)); k = q >= 1 && q <= 6 ? q : 7; ids[i] = k; col[i * 3] = k * 32 / 255; col[i * 3 + 1] = q === 7 ? 0.5 : q === 8 ? 1 : 0;      /* green says which other lining it is, for a saved picture only (the asset's tongue 0.5, its palate and uvula 1): the counts do not read it */ col[i * 3 + 2] = k === 7 ? 0.2 : 1; counts[k] = (counts[k] || 0) + 1; continue; } if (md) { d.fromBufferAttribute(md, i); if (!rel) d.sub(p); }
    if (md && d.length() > REGION.epiglottisMoves) k = 1;
    else if (Math.hypot(p.x - A.eso[0], p.y - A.eso[1], p.z - A.eso[2]) < REGION.esophagusRadius && p.z < A.pc[2] - 0.002) k = 6;
    else if (p.y < yg - REGION.foldSlab) { const t = (p.x - A.glottis[0]) * A.tracheaDir[0] + (p.y - A.glottis[1]) * A.tracheaDir[1] + (p.z - A.glottis[2]) * A.tracheaDir[2]; k = Math.hypot(p.x - A.glottis[0] - A.tracheaDir[0] * t, p.y - A.glottis[1] - A.tracheaDir[1] * t, p.z - A.glottis[2] - A.tracheaDir[2] * t) < REGION.tracheaRadius ? 5 : 7; }
    else if (Math.abs(p.y - yg) <= REGION.foldSlab && Math.abs(p.x) <= REGION.foldHalfWidth && p.z >= A.pc[2] - 0.001 && p.z <= A.ac[2] + 0.002) k = p.z > A.glottis[2] ? 4 : 3;
    else if (p.y > yg + 0.002 && p.y < aryY + (REGION.arytenoidUp - (aryY - yg)) && Math.abs(p.x) <= REGION.arytenoidHalfWidth && p.z <= A.pc[2] + REGION.arytenoidBehind && p.z > A.eso[2] - 0.004) k = 2;
    ids[i] = k; col[i * 3] = k * 32 / 255; col[i * 3 + 1] = 0; col[i * 3 + 2] = k === 7 ? 0.2 : 1; counts[k] = (counts[k] || 0) + 1; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // The ids are per vertex and a triangle whose corners are of two structures would be drawn in every id between them (an arytenoid's edge against the
  // pharynx, ids 2 and 7, came out as a fringe of pixels counted as folds, trachea and oesophagus: about a tenth of the anterior folds "seen" in every pose).
  // So the colour is not interpolated: each triangle is wholly the structure of one of its corners (GLSL `flat`).
  const flatIds = (sh) => { const f = (t) => t.replace(/varying (vec[34]) vColor/g, 'flat varying $1 vColor'); sh.vertexShader = sh.vertexShader.replace('#include <color_pars_vertex>', f(THREE.ShaderChunk.color_pars_vertex)); sh.fragmentShader = sh.fragmentShader.replace('#include <color_pars_fragment>', f(THREE.ShaderChunk.color_pars_fragment)); };
  const idMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, fog: false }); idMat.onBeforeCompile = (sh) => { flatIds(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (!gl_FrontFacing) gl_FragColor = vec4(0.878, 0.0, 0.2, 1.0);'); };      /* the lining seen from the tissue side (through its cut top edge) is no structure */
  const black = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false, fog: false, side: THREE.DoubleSide }), capId = new THREE.MeshBasicMaterial({ color: new THREE.Color(5 * 32 / 255, 0, 1), toneMapped: false, fog: false, side: THREE.DoubleSide });
  const rt = new THREE.WebGLRenderTarget(ID.px, ID.px, { depthBuffer: true, stencilBuffer: true }), buf = new Uint8Array(ID.px * ID.px * 4), idCam = new THREE.PerspectiveCamera(ID.fovDeg, 1, ID.near, ID.far);

  // ---- the lining's material: lit by the lamp alone
  const lamp = { pos: V(), dir: V(0, 0, -1), on: 0 }, U = { uLampPos: { value: V() }, uLampDir: { value: V(0, 0, -1) }, uLamp: { value: 0 }, uAmb: { value: LIGHT.ambient } };
  const lit = (m) => { const mat = m.clone(); mat.vertexColors = false; mat.envMapIntensity = 0; mat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uLampPos; uniform vec3 uLampDir; uniform float uLamp; uniform float uAmb;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= uAmb; reflectedLight.directSpecular *= uAmb; reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * uAmb + material.diffuseColor * uAmb * 0.25; reflectedLight.indirectSpecular *= uAmb;
        { vec3 Lv = uLampPos + vViewPosition; float dl = length(Lv); vec3 Ld = Lv / max(dl, 1e-4); float cone = smoothstep(${LIGHT.cos0.toFixed(2)}, ${LIGHT.cos1.toFixed(2)}, dot(-Ld, uLampDir)), att = 1.0 / (1.0 + dl * dl * ${LIGHT.fall.toFixed(1)}), ndl = max(dot(normal, Ld), 0.0);
          vec3 lampC = vec3(1.0, 0.84, 0.66) * uLamp * cone * att; reflectedLight.directDiffuse += lampC * ndl * material.diffuseColor * 0.3183;
          vec3 Hh = normalize(Ld + normalize(vViewPosition)); reflectedLight.directSpecular += lampC * pow(max(dot(normal, Hh), 0.0), 90.0) * 0.07 * step(0.0, ndl); }`).replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (!gl_FrontFacing) gl_FragColor = vec4(0.05, 0.016, 0.016, 1.0);'); };
    mat.customProgramCacheKey = () => 'airway_lamp'; return mat; };
  const mucosaMat = lit(mucosa.material); mucosa.material = mucosaMat; const capMat = cap ? cap.material : null; mucosa.frustumCulled = false; mucosa.castShadow = false; if (cap) cap.castShadow = false;
  const tw = V(), td = V(), nm = new THREE.Matrix3();
  mucosa.onBeforeRender = (r, s, cam) => { U.uLampPos.value.copy(lamp.pos).applyMatrix4(cam.matrixWorldInverse); U.uLampDir.value.copy(lamp.dir).transformDirection(cam.matrixWorldInverse); U.uLamp.value = lamp.on * LIGHT.lamp; };
  // ---- the mouth and pharynx the asset does not have yet: a dark funnel from the teeth to the tongue base
  // ---- the portal. The figures have a closed sock inside the mouth (part of the skin mesh), a few centimetres deep, so the airway cannot simply be put
  // behind the lips. A disc just inside the teeth is drawn after the room, twice, with no colour: first where it is not hidden (by lips, teeth, a hand,
  // anything in front) it marks the stencil; then, where the stencil is marked, it sets the depth to the farthest. After that, and only where the stencil is
  // marked: a dark backdrop, the funnel and the lining. Then (js/or_tube.js gives them ORDER.tools) the blade and the tube, with the ordinary depth test.
  const ORDER = { punch: 50, back: 51, funnel: 52, lining: 53, tools: 54 }, inPortal = (m) => { m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.EqualStencilFunc; m.stencilFail = m.stencilZFail = m.stencilZPass = THREE.KeepStencilOp; return m; };
  const discG = new THREE.CircleGeometry(PORTAL.radius, 28), punch = new THREE.Group(); punch.name = 'mouth_portal'; punch.userData.noOcclude = true;
  const markM = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }); Object.assign(markM, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp, stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp });
  const farM = inPortal(new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.0); gl_FragDepth = 0.9999995; }', colorWrite: false, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide }));
  // THE WINDOW IS ONLY A WINDOW FROM IN FRONT OF THE MOUTH (10 Dec 2026, owner: "reddish ... showing up"). The disc stands across the line into the throat, so it stands up out of the open mouth; seen from the side it
  // was a dark red paddle with the throat drawn in it. It now marks the stencil only for a camera within PORTAL.coneDeg of the line out of the mouth (decided for each camera as it draws: each eye of a headset, the
  // teaching display's own camera). From anywhere else nothing of the asset is drawn and the figure's own mouth is what is seen.
  const camP_ = new THREE.Vector3(); let coneCos = Math.cos(PORTAL.coneDeg * Math.PI / 180); const portalSeen = { last: null, cos: null };
  { const a = new THREE.Mesh(discG, markM), b = new THREE.Mesh(discG, farM); a.renderOrder = ORDER.punch; b.renderOrder = ORDER.punch + 0.5; punch.add(a, b); node.add(punch);
    a.onBeforeRender = (r, sc, camera) => { camP_.setFromMatrixPosition(camera.matrixWorld); punch.worldToLocal(camP_); const l = camP_.length() || 1, c = camP_.z / l, on = c >= coneCos; markM.stencilRef = on ? 1 : 0; portalSeen.last = on; portalSeen.cos = c; }; }
  const back = new THREE.Mesh(new THREE.SphereGeometry(PORTAL.backdrop, 16, 10), inPortal(new THREE.MeshBasicMaterial({ color: 0x120505, side: THREE.BackSide }))); back.name = 'airway_backdrop'; back.renderOrder = ORDER.back; back.userData.noOcclude = true; node.add(back);
  let funnel = null; if (!A0.has.uvula) { funnel = new THREE.Mesh(new THREE.CylinderGeometry(PORTAL.radius + 0.001, 0.034, 1, 20, 1, true), inPortal(new THREE.MeshBasicMaterial({ color: 0x1b0808, side: THREE.BackSide }))); funnel.name = 'pharynx_stand_in'; funnel.renderOrder = ORDER.funnel; funnel.userData.noOcclude = true; node.add(funnel); }
  const idRef = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, fog: false }), capRef = capId.clone(); idRef.onBeforeCompile = (sh) => { flatIds(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  if (!gl_FrontFacing) discard;'); }; idRef.customProgramCacheKey = () => 'airway_id_ref';      /* seen from outside, the asset's own tissue side is not there */
  idMat.customProgramCacheKey = () => 'airway_id';      /* for the reference count: the lining alone, with no portal */
  inPortal(mucosaMat); inPortal(idMat); inPortal(capId); if (capMat) inPortal(capMat); mucosa.renderOrder = ORDER.lining; if (cap) cap.renderOrder = ORDER.lining; for (const o of [...punch.children, back, funnel]) if (o) { o.castShadow = false; o.frustumCulled = false; }
  function placePortal() { const u = V(...A.u), at = V(...A.mouth).addScaledVector(u, PORTAL.inside), open = V(...A.incL).sub(V(...A.incU)), half = open.length() / 2; open.addScaledVector(u, -open.dot(u)).normalize(); const zz = u.clone().negate(), xx = V().crossVectors(open, zz).normalize();
    punch.position.copy(at); punch.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, open, zz)); punch.scale.set(PORTAL.halfWidth / PORTAL.radius, Math.max(0.004, half - PORTAL.lipMargin) / PORTAL.radius, 1); back.position.set(...A.glottis);      /* an ellipse: as tall as the figure's own opening between the incisors (less a margin), as wide as the mouth inside the teeth */
    if (funnel) { const L = A.depth.vallecula - 0.012 - PORTAL.inside; funnel.scale.set(1, L, 1); funnel.position.copy(at).addScaledVector(u, L / 2); funnel.quaternion.setFromUnitVectors(V(0, -1, 0), u); } }
  const setM = (name, w) => { const i = mucosa.morphTargetDictionary[name]; if (i != null) mucosa.morphTargetInfluences[i] = w; };

  // ---- the tongue's groove for a tube (js/or_tube.js update). The lining's tongue (the vertices the asset's own _structure attribute marks 7, split finely along the corridor at load: `refined`) is pressed DOWN, into the tissue, along one
  // direction for the whole hollow (the mean of the lining's normals there, reversed), by as much as it takes for each vertex to leave the tube (radius + `gap`). One common direction keeps the triangles between neighbouring vertices
  // out of the tube too, which a push along each vertex's own normal or straight away from the tube's line did not (tried; see docs/pilot/TUBE-ALIGNMENT.md). The tongue's displacement is `weight` (0..1) of that; the weight is 1 while a
  // tube lies in the mouth. ENGINEERING ASSUMPTION: soft tissue with no stiffness; nothing is felt.
  const tg = (() => { const own = geo.attributes._structure || geo.attributes._STRUCTURE; if (!own) return null; const idx = []; for (let i = 0; i < pos.count; i++) if (Math.round(own.getX(i)) === 7) idx.push(i); const base = new Float32Array(idx.length * 3); idx.forEach((i, j) => { base[j * 3] = pos.getX(i); base[j * 3 + 1] = pos.getY(i); base[j * 3 + 2] = pos.getZ(i); }); return { idx, base, on: false, worst: 0, moved: 0 }; })();
  function tongueRelease() { if (!tg || !tg.on) return; tg.idx.forEach((i, j) => pos.setXYZ(i, tg.base[j * 3], tg.base[j * 3 + 1], tg.base[j * 3 + 2])); pos.needsUpdate = true; tg.on = false; tg.worst = 0; tg.moved = 0; }
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  /** pts: points of the tube's centre line (asset frame, metres, a few millimetres apart); radius: the tube's; weight: 0..1. Returns { worstM, moved }. */
  function tongueDent(pts, radius, weight = 1, gap = 0.0010) {
    if (!tg || !pts || pts.length < 2) return { worstM: 0, moved: 0 }; tongueRelease(); mucosa.updateMatrixWorld(true); const nrm = geo.attributes.normal, v = V(), ab = V(), ap = V(), c = V(), nb = V(), d = V(), w = V(), R = radius + gap, W = R + 0.004; let worst = 0, moved = 0;
    const segs = []; for (let k = 0; k + 1 < pts.length; k++) segs.push([pts[k], pts[k + 1]]); const near = [];
    for (let j = 0; j < tg.idx.length; j++) { const i = tg.idx[j]; mucosa.getVertexPosition(i, v); let bd = 1e9; for (const [a, b] of segs) { ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); ap.set(v.x - a[0], v.y - a[1], v.z - a[2]); const t = clamp01(ap.dot(ab) / (ab.lengthSq() || 1)); c.set(a[0] + ab.x * t, a[1] + ab.y * t, a[2] + ab.z * t); const q = c.distanceToSquared(v); if (q < bd) bd = q; } if (Math.sqrt(bd) < 0.03) near.push(j); }
    if (!near.length) return { worstM: 0, moved: 0 }; d.set(0, 0, 0); for (const j of near) d.add(w.set(nrm.getX(tg.idx[j]), nrm.getY(tg.idx[j]), nrm.getZ(tg.idx[j]))); d.normalize().negate();      /* into the tissue */
    for (const j of near) { const i = tg.idx[j]; mucosa.getVertexPosition(i, v); // the farthest the vertex has to go along d to be outside the capsule of radius W about the line: the largest exit over the segments it enters
      let t = 0; for (const [a, b] of segs) { /* ray v + t d against the infinite cylinder about segment ab, ends capped by spheres: sampled along the segment, which is dense enough at 3 mm */
        ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L2 = ab.lengthSq() || 1; for (let u = 0; u <= 1.0001; u += 0.5) { c.set(a[0] + ab.x * u, a[1] + ab.y * u, a[2] + ab.z * u); w.copy(v).sub(c); const wd = w.dot(d), disc = wd * wd - w.lengthSq() + W * W; if (disc > 0) { const e = -wd + Math.sqrt(disc); if (e > t) t = e; } } }
      t *= weight; if (!(t > 1e-6)) continue; pos.setXYZ(i, tg.base[j * 3] + d.x * t, tg.base[j * 3 + 1] + d.y * t, tg.base[j * 3 + 2] + d.z * t); worst = Math.max(worst, t); moved++; }
    pos.needsUpdate = true; tg.on = true; tg.worst = worst; tg.moved = moved; return { worstM: worst, moved }; }

  // ---- registration
  let reg = null, Pn = null, figTongue = [];
  const R0 = new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, 0, -1), V(0, 1, 0));      // the asset upright -> the patient supine: asset +Y (head) -> -Z, asset +Z (front) -> +Y
  const ang = (v) => Math.atan2(v.y, v.z);
  function register(P, jawAt = 1) { Pn = P; const lm = P.lm, teeth = [], body = []; figTongue = []; P.root.updateWorldMatrix(true, true);
    P.root.traverse((o) => { if (!o.isMesh || !o.visible) return; for (let q = o; q && q !== P.root; q = q.parent) if (q === holder || /^(laryngoscope|tracheal_tube|airway_view)/.test(q.name)) return; if (/^teeth/i.test(o.name)) teeth.push(o); else if (/^tongue/i.test(o.name)) figTongue.push(o); else if (/^(body|head)/i.test(o.name) || o.isSkinnedMesh) body.push(o); });
    const toP = (o, v) => P.root.worldToLocal(v.applyMatrix4(o.matrixWorld)); let Uv = null, Lv = null, how = 'assumed from the mouth landmark (the figure has no teeth mesh)', nU = 0, nL = 0;
    if (teeth.length && P.morph) { const read = () => { const out = []; for (const o of teeth) { const n = o.geometry.attributes.position.count; for (let i = 0; i < n; i++) { const v = o.getVertexPosition(i, V()); out.push(toP(o, v)); } } return out; };
      const saved = teeth.map((o) => (o.morphTargetInfluences ? o.morphTargetInfluences.slice() : null)); P.morph('jawOpen', 0); const p0 = read(); P.morph('jawOpen', jawAt); const p1 = read(); teeth.forEach((o, i) => { if (saved[i]) o.morphTargetInfluences.splice(0, saved[i].length, ...saved[i]); });
      const mid = (v) => Math.abs(v.x - lm.mouth.x) < 0.006 && v.y > lm.mouth.y - REG.incisorDepth, up = [], lo = [];      /* the incisors are just behind the lips; the same mesh has the molars and the gums deeper in */ for (let i = 0; i < p0.length; i++) { if (!mid(p0[i])) continue; const mv = p0[i].distanceTo(p1[i]); if (mv < 0.0005) up.push(i); else if (mv > 0.002) lo.push(i); }
      if (up.length > 3 && lo.length > 3) { const zmax = Math.max(...up.map((i) => p0[i].z)), e = up.filter((i) => p0[i].z > zmax - 0.001); Uv = V(); for (const i of e) Uv.add(p0[i]); Uv.multiplyScalar(1 / e.length); Uv.x = lm.mouth.x;
        const near = lo.slice().sort((a, b) => p0[a].distanceTo(Uv) - p0[b].distanceTo(Uv)).slice(0, 6); Lv = V(); for (const i of near) Lv.add(p1[i]); Lv.multiplyScalar(1 / near.length); Lv.x = lm.mouth.x; nU = up.length; nL = lo.length; how = 'measured on the figure\'s teeth (upper: vertices the jawOpen morph does not move; lower: the ones it does)'; } }
    if (!Uv) { Uv = lm.mouth.clone().add(V(...REG.noTeeth.upper)); Lv = lm.mouth.clone().add(V(...REG.noTeeth.lower)); }
    const vF = Lv.clone().sub(Uv), vA = V(...A0.incL).applyMatrix4(R0), psiMouth = ang(vA) - ang(vF);      // the turn that would lay the asset's incisor line along the figure's
    const openDir = vF.clone().normalize(), place = (ps, sh = 0) => new THREE.Matrix4().makeTranslation(Uv.x + openDir.x * sh, Uv.y + openDir.y * sh, Uv.z + openDir.z * sh).multiply(new THREE.Matrix4().makeRotationX(ps)).multiply(R0);      /* sh: the asset's upper incisors put this far into the opening from the figure's (see below) */
    // The line of sight decides the turn: the smallest turn (the asset laid down as built is 0) at which (a) rays from the eye to the glottis, the vallecula,
    // both commissures pass through the portal with nothing of the figure (nose, lips, chin, teeth) in front of it, jaw open.
    // The arytenoids are not asked for: the line to them grazes the edge of the upper incisors, in the asset as on a patient. The figure's tongue is not
    // counted (a blade holds it). Searched in steps; the first turn that passes plus one step of margin is used. Nothing of the airway is drawn outside the portal.
    // The rays are cast against the triangles of the figure near its mouth only, read once with the jaw open (a figure can be a heavy skinned mesh: the
    // renderer's own ray test on all of it, a thousand times over, stops the page for many seconds).
    const toW = (v) => P.root.localToWorld(v), solid = [...body, ...teeth], soup = []; if (P.morph) P.morph('jawOpen', jawAt); P.root.updateWorldMatrix(true, true);
    { const c = toW(lm.mouth.clone()), near2 = 0.14 * 0.14, va = V(), vb = V(), vc = V(); for (const o of solid) { const g = o.geometry, ix = g.index, n = ix ? ix.count : g.attributes.position.count, pc = g.attributes.position.count, wp = new Float32Array(pc * 3), ok = new Uint8Array(pc), ps = g.attributes.position, mw = o.matrixWorld;
        const inv = new THREE.Matrix4().copy(mw).invert(), cl = c.clone().applyMatrix4(inv), sc = V().setFromMatrixScale(mw).x || 1, r2 = near2 / (sc * sc) * 2.2; for (let i = 0; i < pc; i++) { if ((ps.getX(i) - cl.x) ** 2 + (ps.getY(i) - cl.y) ** 2 + (ps.getZ(i) - cl.z) ** 2 > r2 && !o.isSkinnedMesh) continue; o.getVertexPosition(i, va).applyMatrix4(mw); if (va.distanceToSquared(c) > near2) continue; ok[i] = 1; wp[i * 3] = va.x; wp[i * 3 + 1] = va.y; wp[i * 3 + 2] = va.z; }
        for (let k = 0; k + 2 < n; k += 3) { const a = ix ? ix.getX(k) : k, b = ix ? ix.getX(k + 1) : k + 1, d = ix ? ix.getX(k + 2) : k + 2; if (ok[a] && ok[b] && ok[d]) soup.push(wp[a * 3], wp[a * 3 + 1], wp[a * 3 + 2], wp[b * 3], wp[b * 3 + 1], wp[b * 3 + 2], wp[d * 3], wp[d * 3 + 1], wp[d * 3 + 2]); } } }
    const e1 = V(), e2 = V(), pv = V(), tvv = V(), qv = V(), hitBefore = (o, d, far) => { for (let i = 0; i < soup.length; i += 9) { e1.set(soup[i + 3] - soup[i], soup[i + 4] - soup[i + 1], soup[i + 5] - soup[i + 2]); e2.set(soup[i + 6] - soup[i], soup[i + 7] - soup[i + 1], soup[i + 8] - soup[i + 2]); pv.crossVectors(d, e2); const det = e1.dot(pv); if (det < 1e-12) continue;      /* front faces only, as the skin is drawn */
        tvv.set(o.x - soup[i], o.y - soup[i + 1], o.z - soup[i + 2]); const u = tvv.dot(pv); if (u < 0 || u > det) continue; qv.crossVectors(tvv, e1); const v = d.dot(qv); if (v < 0 || u + v > det) continue; const t = e2.dot(qv) / det; if (t > 1e-4 && t < far) return true; } return false; };
    const targets = [A0.glottis, A0.vall0, A0.pc, A0.ac, A0.aryL, A0.aryR, A0.eso, A0.epi1, A0.vall1];
    const test = (ps, sh) => { const M = place(ps, sh), Mi = new THREE.Matrix4().copy(M).invert(), eye = toW(V(...A0.eye).applyMatrix4(M)), Lf = Lv.clone().applyMatrix4(Mi), mouthA = V(0, Lf.y / 2, Lf.z / 2), uA = V(...A0.vall0).sub(mouthA).normalize(), discA = mouthA.clone().addScaledVector(uA, PORTAL.inside), disc = toW(discA.clone().applyMatrix4(M)), n = toW(discA.clone().add(uA).applyMatrix4(M)).sub(disc).normalize();
      const through = (to) => { const dir = to.clone().sub(eye), dist = dir.length(); dir.normalize(); const k = dir.dot(n); if (Math.abs(k) < 1e-6) return { ok: false }; const t = disc.clone().sub(eye).dot(n) / k, at = eye.clone().addScaledVector(dir, t), inDisc = t > 0 && t < dist && at.distanceTo(disc) <= PORTAL.radius; return { inDisc, hit: hitBefore(eye, dir, inDisc ? t : dist - 0.002) }; };
      let blocked = 0, shows = 0; for (const t of targets) { const q = through(toW(V(...t).applyMatrix4(M))); if (!q.inDisc || q.hit) blocked++; } return [blocked, 0]; };
    // The asset's eye was placed so that the line to the back of the larynx just grazes the edge of the upper incisors; the figure's teeth and upper lip have
    // thickness there. So the asset's upper incisors may also be put a few millimetres into the opening from the figure's (reported as upperIncisorErrorMm).
    // Chosen: the fewest blocked rays; then the smallest shift; then the smallest turn.
    let psi = 0, shift = 0, found = false, least = 99; const tried = {};
    if (A0.eye && soup.length) {
      for (const sh of REG.shiftsM) { const row = tried[(sh * 1000).toFixed(0) + ' mm'] = []; for (let dg = 0; dg <= REG.tiltMaxDeg; dg += REG.tiltStepDeg) { const [bl] = test(dg * Math.PI / 180, sh); row.push(bl); if (bl < least) { least = bl; psi = dg * Math.PI / 180; shift = sh; } } }
      found = least === 0; }
    if (!nU && !found) psi = 22 * Math.PI / 180;      /* nothing to measure: the turn found on the measured figures */
    const M = place(psi, shift), Minv = new THREE.Matrix4().copy(M).invert(), lowerA = V(...A0.incL).applyMatrix4(M), eyeP = A0.eye ? V(...A0.eye).applyMatrix4(M) : null, lowerFigA = Lv.clone().applyMatrix4(Minv);
    A = anatomyFromGltf(json, { incisors_lower: lowerFigA.toArray() }); api.A = A;      // the model's mouth is the FIGURE's mouth: its own lower incisors, in the asset's frame
    holder.matrixAutoUpdate = false; regM.copy(M); holder.matrix.copy(M); holder.matrixWorldNeedsUpdate = true; if (holder.parent !== P.root) P.root.add(holder); holder.updateMatrixWorld(true); placePortal();
    // A figure with no mouth to open (the stand-in mannequin: no teeth, no jaw morph): an opening is DRAWN on its face. The portal's disc is then not hidden by
    // the face, and the asset's own teeth are shown in it. Said in registration.how; nothing about such a figure's face is measured.
    const drawn = !nU; markM.depthTest = !drawn; markM.needsUpdate = true; for (const n of ['teeth_upper', 'teeth_lower']) { const t = node.getObjectByName(n); if (t) { t.visible = drawn; t.renderOrder = ORDER.lining; inPortal(t.material); } } if (drawn) how += '; an opening is drawn on the face';
    reg = { openingDrawn: drawn, how, teethVertices: { upper: nU, lower: nL }, upperIncisors: Uv.toArray().map((v) => +v.toFixed(4)), lowerIncisorsFigure: Lv.toArray().map((v) => +v.toFixed(4)), openingFigureMm: +(vF.length() * 1000).toFixed(1), openingAssetMm: +(vA.length() * 1000).toFixed(1),
      upperIncisorErrorMm: +(shift * 1000).toFixed(1), sightRaysBlocked: least, sightRays: targets.length, lowerIncisorErrorMm: +(lowerA.distanceTo(Lv) * 1000).toFixed(1), lowerIncisorNote: 'the asset\'s own lower-incisor anchor against the figure\'s lower incisors; the interaction model uses the figure\'s',
      tiltDeg: +(psi * 180 / Math.PI).toFixed(1), tiltToMatchIncisorLineDeg: +(psiMouth * 180 / Math.PI).toFixed(1), sightClear: found, sightRaysBlockedByShiftAndTurnOf2Deg: tried, eyeElevationDeg: eyeP ? +(Math.atan2(eyeP.y - Uv.y, -(eyeP.z - Uv.z)) * 180 / Math.PI).toFixed(1) : null, eyeFromTeethM: eyeP ? +eyeP.distanceTo(Uv).toFixed(3) : null, trianglesTested: soup.length / 9 };
    return reg; }

  const xs = { scr: null, cam: new THREE.PerspectiveCamera(15, 1, 0.02, 3), ghost: new THREE.MeshBasicMaterial({ color: 0xdfe8ee, transparent: true, opacity: 0.13, depthWrite: false }), sig: '', at: 0, passes: 0, shown: 0, ms: 0, msSum: 0, err: null };
  const regM = new THREE.Matrix4();      // the registration as register() found it (the head as the figure was made)
  const api = { name: 'larynxView', A, A0, holder, tools: [], mucosa, counts,
    /** The head has been moved rigidly (js/head_tilt.js `matrix`, in the figure's frame) since register(): the asset goes with it. register() must be run with the head as the figure was made. */
    get regMatrix() { return regM; },
    headMove(H) { if (!reg) return; holder.matrix.copy(H).multiply(regM); holder.matrixWorldNeedsUpdate = true; holder.updateMatrixWorld(true); },
    /** Whether the last camera that drew the window was in front of the mouth (within PORTAL.coneDeg of the line out of it), and the cosine of its angle from that line. */ get portalSeen() { return { ...portalSeen, coneDeg: PORTAL.coneDeg }; },
    register, get registration() { return reg; }, tongueDent, tongueRelease, refined, get tongueDented() { return tg ? { on: tg.on, worstMm: +(tg.worst * 1000).toFixed(2), moved: tg.moved } : null; }, 
    /** The figure's own tongue meshes (for the tube's clearance probe, js/or_tube.js kit.probe). */ get figureTongue() { return figTongue; },
    /** Asset frame <-> the room. */
    toAsset(vWorld, out = V()) { holder.updateWorldMatrix(true, false); return out.copy(vWorld).applyMatrix4(tmpM.copy(holder.matrixWorld).invert()); }, toWorld(a, out = V()) { holder.updateWorldMatrix(true, false); return (Array.isArray(a) ? out.set(a[0], a[1], a[2]) : out.copy(a)).applyMatrix4(holder.matrixWorld); },
    dirToAsset(dWorld, out = V()) { holder.updateWorldMatrix(true, false); return out.copy(dWorld).transformDirection(tmpM.copy(holder.matrixWorld).invert()); }, dirToWorld(a, out = V()) { holder.updateWorldMatrix(true, false); return (Array.isArray(a) ? out.set(a[0], a[1], a[2]) : out.copy(a)).transformDirection(holder.matrixWorld); },
    get matrixWorld() { holder.updateWorldMatrix(true, false); return holder.matrixWorld; },
    /** Show the airway (a blade or a tube is in the mouth), and hide the figure's own tongue while a blade holds it or a tube is seated (`bladePast` is true for either): the tongue drawn is then the asset's. */
    show(on, bladePast = false, hideTongue = false) { holder.visible = !!on && !!reg; if (!on && xs.scr && xs.scr.group.visible) { xs.scr.group.visible = false; xs.sig = ''; } for (const t of figTongue) t.visible = !((on && bladePast) || hideTongue); },
    ORDER,
    morphs(m) { for (const k of Object.keys(mucosa.morphTargetDictionary)) if (m[k] != null) setM(k, m[k]); },
    /** The lamp: where it is and where it points, in the room. */
    lamp(posW, dirW, on) { lamp.pos.copy(posW); lamp.dir.copy(dirW).normalize(); lamp.on = on ? 1 : 0; },
    /** The operator's eye and what it looks at, in the room; and the field of view that puts `boxM` metres at the teeth across `sidePx` of a picture `canvasH` px high. */
    /** The eye is the asset's own, moved a little (EYE.offset, in the asset's frame) so that the line of sight passes to the right of the blade's flange and under its hinge, as one sights along a blade with the tongue swept left. `at`: what it looks at (asset frame; default between the mouth and the glottis). */
    eye(at = null) { if (!reg) return null; const e = api.toWorld(V(...A0.eye).add(V(...EYE.offset))), to = api.toWorld(at ? V(...at) : V(...A.mouth).lerp(V(...A.glottis), 0.35)), f = to.clone().sub(e).normalize(), dist = e.distanceTo(api.toWorld(A.mouth)); return { pos: e, look: to, dir: f, toTeethM: dist }; },
    fovFor(boxM, sidePx, canvasH) { const e = api.eye(), focal = sidePx / (2 * Math.tan(Math.atan((boxM / 2) / e.toTeethM))); return 2 * Math.atan(canvasH / (2 * focal)) * 180 / Math.PI; },
    /** Count what the eye can see. `reference`: the lining alone, epiglottis fully lifted (what each structure shows when nothing is in the way). */
    measure({ reference = false } = {}) { if (!reg) return null; const gi = mucosa.morphTargetDictionary.glottis_open, gk = gi == null ? 1 : +mucosa.morphTargetInfluences[gi].toFixed(2); if (!reference && (!api.reference || api.referenceGlottis !== gk)) api.measure({ reference: true });      /* the reference first, so that the picture left in the buffer is always the one the returned counts were made from; and again whenever the glottis has opened or closed (the folds apart show less of themselves and more of the trachea: a reference made at one opening is not the full exposure of another) */ const r = world.renderer, scene = world.scene, was = { rt: r.getRenderTarget(), ov: scene.overrideMaterial, bg: scene.background, xr: r.xr.enabled, sh: r.shadowMap.autoUpdate, col: r.getClearColor(new THREE.Color()), a: r.getClearAlpha(), ac: r.autoClear, vis: holder.visible, tv: figTongue.map((t) => t.visible) };
      const infl = mucosa.morphTargetInfluences.slice(), hidden = [], swapped = [], extras = [punch, back, funnel].filter(Boolean), hide = (o) => { if (o.visible) { o.visible = false; hidden.push(o); } };
      try { { const ev = api.eye(A.glottis); idCam.position.copy(ev.pos); idCam.up.copy(V(0, 0, 1).transformDirection(holder.matrixWorld)); idCam.lookAt(ev.look); idCam.updateMatrixWorld(true); }      /* the same eye as the picture's */
        r.xr.enabled = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.autoClear = true; r.clear(true, true, true); holder.visible = true;
        if (reference) { setM('epiglottis_lift', 1); setM('larynx_posterior', 0); setM('epiglottis_lift_mid', 0); setM('epiglottis_down', 0); setM('tongue_compress', 1); setM('tongue_left', 1); setM('mouth_open', 1); }
        else {      // 1: the room in black, without the airway and without the instruments. 2: the portal. 3: the instruments in black (they may be behind the sock, inside the mouth)
          scene.traverse((o) => { if (o.userData.noOcclude || o.name === 'own_arms' || o.name === 'hand') hide(o); }); for (const t of api.tools) hide(t); hide(mucosa); if (cap) hide(cap);
          scene.background = null; scene.overrideMaterial = black; r.render(scene, idCam); scene.overrideMaterial = was.ov; r.autoClear = false;
          punch.visible = true; r.render(punch, idCam); punch.visible = false;
          for (const t of api.tools) { if (!hidden.includes(t)) continue; t.visible = true; t.traverse((m) => { if (m.isMesh && m.userData.ghost) hide(m); else if (m.isMesh) { swapped.push([m, m.material]); m.material = black; } });      /* a part drawn as a faint outline (the handle above the hinge) hides nothing */ r.render(t, idCam); t.visible = false; }
          mucosa.visible = true; if (cap) cap.visible = true; }
        for (const o of extras) o.visible = false; mucosa.material = reference ? idRef : idMat; if (cap) cap.material = reference ? capRef : capId; r.autoClear = false; r.render(holder, idCam);
        r.readRenderTargetPixels(rt, 0, 0, ID.px, ID.px, buf);
      } finally { for (const [m, mat] of swapped) m.material = mat; mucosa.material = mucosaMat; if (cap) cap.material = capMat; for (const o of hidden) o.visible = true; for (const o of extras) o.visible = true; mucosa.visible = true; if (cap) cap.visible = true; mucosa.morphTargetInfluences.splice(0, infl.length, ...infl);
        scene.overrideMaterial = was.ov; scene.background = was.bg; r.setRenderTarget(was.rt); r.setClearColor(was.col, was.a); r.autoClear = was.ac; r.xr.enabled = was.xr; r.shadowMap.autoUpdate = was.sh; holder.visible = was.vis; figTongue.forEach((t, i) => { t.visible = was.tv[i]; }); }
      const px = Object.fromEntries(STRUCTURES.map((k) => [k, 0])); let other = 0, blocked = 0;
      for (let i = 0; i < buf.length; i += 4) { if (buf[i + 3] < 128) continue; const k = Math.round(buf[i] / 32); if (buf[i + 2] < 20 && k === 0) { blocked++; continue; } if (k >= 1 && k <= 6) px[STRUCTURES[k - 1]]++; else other++; }
      if (reference) { api.reference = px; api.referenceGlottis = gk; return px; }
      return { ...viewReport(px, api.reference, ID.px), side: ID.px, otherLiningPx: other, occluderPx: blocked, reference: api.reference }; },
    /** XR ONLY (js/or_tube.js calls it each frame; see js/xr_lx_screen.js): the shaded picture of the airway, the one the flat page makes of the whole window, drawn from
     *  the same eye through the same portal into the teaching display's own target; the display is shown while `on` and not otherwise, and the extra pass is drawn only while it is shown
     *  and only when `sig` (the caller's signature of everything that moves the picture: blade, tube, lift, morphs, jaw) has changed, with a refresh every half second.
     *  `place` = { chest, feet, head } (room, metres), read when the display comes on. Returns whether it drew this call. Nothing here changes what the engine or the grade read. */
    xrScreen(on, { sig = '', boxM = 0.08, place = null } = {}) {
      if (!on || !reg) { if (xs.scr && xs.scr.group.visible) { xs.scr.group.visible = false; xs.sig = ''; } return false; }
      if (!xs.scr) { try { xs.scr = createLxScreen({ world }); } catch (e) { if (!xs.err) { xs.err = String(e); console.warn('lx screen', e); } return false; } }
      const S = xs.scr; if (!S.group.visible) { if (place) S.place(place.chest, place.feet, place.head); S.group.visible = true; xs.sig = ''; xs.shown++; }
      const now = performance.now(); if (sig === xs.sig && now - xs.at < 500) return false;
      const e = api.eye(), cam = xs.cam, r = world.renderer, scene = world.scene;
      cam.fov = 2 * Math.atan(boxM / 2 / e.toTeethM) * 180 / Math.PI; cam.aspect = 1; cam.near = 0.02; cam.far = 3; cam.updateProjectionMatrix(); cam.position.copy(e.pos); cam.up.set(0, 1, 0); cam.lookAt(e.look); cam.updateMatrixWorld(true);
      const was = { rt: r.getRenderTarget(), xr: r.xr.enabled, sh: r.shadowMap.autoUpdate, ac: r.autoClear }, hidden = [], swapped = [], t0 = performance.now(); S.group.visible = false;
      try { scene.traverse((o) => { if ((o.name === 'own_arms' || o.name === 'hand') && o.visible) { o.visible = false; hidden.push(o); } });
        for (const t of api.tools) t.traverse((m) => { if (!m.isMesh) return; for (let q = m; q && q !== t; q = q.parent) if (q.name === 'handle') { swapped.push([m, m.material]); m.material = xs.ghost; return; } });      /* the blade's handle is between the eye and the mouth: drawn as the flat page draws it, a faint outline */
        r.xr.enabled = false; r.shadowMap.autoUpdate = false; r.autoClear = true; r.setRenderTarget(S.rt); r.clear(true, true, true); r.render(scene, cam); xs.passes++; xs.sig = sig; xs.at = now;
      } catch (err) { if (!xs.err) { xs.err = String(err); console.warn('lx screen pass', err); } }
      finally { for (const [m, mat] of swapped) m.material = mat; for (const o of hidden) o.visible = true; r.setRenderTarget(was.rt); r.xr.enabled = was.xr; r.shadowMap.autoUpdate = was.sh; r.autoClear = was.ac; S.group.visible = true; xs.ms = performance.now() - t0; xs.msSum += xs.ms; }
      return true; },
    /** For checks: what the display holds. `pixels` reads the target back (slow: checks only) and gives the share of non-black pixels, the mean, and a coarse grid to compare two pictures by. */
    xrScreenState({ pixels = false } = {}) { const S = xs.scr, o = { exists: !!S, shown: !!(S && S.group.visible), passes: xs.passes, shows: xs.shown, lastMs: +xs.ms.toFixed(2), meanMs: xs.passes ? +(xs.msSum / xs.passes).toFixed(2) : 0, px: XR_SCREEN.px, widthM: XR_SCREEN.widthM, error: xs.err };
      if (S) { S.group.updateMatrixWorld(true); o.at = S.group.getWorldPosition(V()).toArray().map((v) => +v.toFixed(3)); o.front = V(0, 0, 1).transformDirection(S.group.matrixWorld).toArray().map((v) => +v.toFixed(3)); }
      if (pixels && S) { const n = XR_SCREEN.px, r = world.renderer; let data = null, kind = ''; for (const [K, k] of [[Uint16Array, 'half'], [Float32Array, 'float']]) { try { const b = new K(n * n * 4); r.readRenderTargetPixels(S.rt, 0, 0, n, n, b); data = b; kind = k; break; } catch { /* the other buffer type */ } }
        if (data) { const h2f = (h) => { const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 0 ? s * 5.960464477539063e-8 * f : e === 31 ? 0 : s * Math.pow(2, e - 15) * (1 + f / 1024); }, g = 16, cell = n / g, grid = new Array(g * g).fill(0); let lit = 0, sum = 0;
          for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, l = kind === 'half' ? (h2f(data[i]) + h2f(data[i + 1]) + h2f(data[i + 2])) / 3 : (data[i] + data[i + 1] + data[i + 2]) / 3; sum += l; if (l > 0.004) lit++; grid[Math.floor(y / cell) * g + Math.floor(x / cell)] += l / (cell * cell); }
          Object.assign(o, { readAs: kind, litShare: +(lit / (n * n)).toFixed(4), mean: +(sum / (n * n)).toFixed(5), grid: grid.map((v) => +v.toFixed(4)) }); } else o.readError = 'the target could not be read back in this browser'; }
      return o; },
    /** For checks: the identity picture as it was last drawn (ID.px square, RGBA rows bottom-up). */
    lastPicture() { return { px: ID.px, data: Array.from(buf) }; },
    state() { return { registration: reg, anchorsPresent: A.has, morphs: Object.fromEntries(Object.entries(mucosa.morphTargetDictionary).map(([k, i]) => [k, +mucosa.morphTargetInfluences[i].toFixed(3)])), shown: holder.visible, lamp: lamp.on, structureVertices: Object.fromEntries(STRUCTURES.map((k, i) => [k, counts[i + 1] || 0])), structureIdsFrom: own ? 'the asset (_STRUCTURE)' : 'regions round the anchors (js/or_view.js REGION)', funnel: !!funnel, tongueHidden: figTongue.some((t) => !t.visible), xrScreen: api.xrScreenState() }; },
  };
  const tmpM = new THREE.Matrix4();
  return api;
}
