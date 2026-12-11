// institute.js: the level you walk through. A contemporary anesthesia simulation institute: forecourt and pool, a low
// arrival, a daylit court, the dark anatomy gallery, a regional practice room, an operating room and a study studio.
//
// How it is lit (see tools/build_institute.py for the other half):
//   the building     baked light (sky, lamps, every bounce) from one lightmap  +  the sun, live, with one shadow map
//   things that move baked light probes (nine terms per color, blended by position)  +  the same live sun  +  gallery spots
//   reflections      one captured cube per room, box-projected so floors reflect the room they are in
// Nothing in here knows about lessons. js/main.js decides what a station opens.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { loadPerson } from './person.js';
import { plateTexture, wordmarkTexture, drawTexture, TOKENS } from './brand.js';
import * as sound from './audio.js';

const LM_RANGE = 6, EXPOSURE = 2.0, SUN_GAIN = 0.6, EXPO = {},      // exposure overrides on top of the level file, for tuning between bakes
  SUN = { x: 9.6, xCourt: 4.95, zSplit: 4.5, zMin: -25.6, zMax: 16.2 },   // where direct sun can reach: the forecourt, the arrival, the court and the gallery's threshold. Elsewhere it is never drawn.
  A = (p) => new URL('../../assets/' + p, import.meta.url).href;
const draco = new DRACOLoader().setDecoderPath('/vendor/three@0.170.0/libs/draco/gltf/');
export const loader = () => new GLTFLoader().setDRACOLoader(draco);
const SHEEN = { or_floor: 0.4, clinical_floor: 0.7 };      // how much of its room a polished surface mirrors, by material: a sheet floor should carry a soft sheen, not a picture of the ceiling lights
const C = THREE.ShaderChunk, SUN_MASK = `float ovSun = step( abs( vOvPos.x ), vOvPos.z > ${SUN.zSplit.toFixed(2)} ? ${SUN.x.toFixed(2)} : ${SUN.xCourt.toFixed(2)} ) * step( ${SUN.zMin.toFixed(2)}, vOvPos.z );\n`, SUN_USE = ['getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= ovSun;'];
const need = (chunk, a, b) => { if (!chunk.includes(a)) console.warn('institute: shader text changed, patch skipped:', a); return chunk.replace(a, b); };
// ---- the building's materials: lightmap is the only ambient term; no lamps but the sun; reflections fitted to the room
const S_BEGIN = SUN_MASK + need(need(need(C.lights_fragment_begin, '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0'), '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0'), SUN_USE[0], SUN_USE[1]);
const S_MAPS = need(need(C.lights_fragment_maps, 'irradiance += lightMapIrradiance;', 'irradiance = lightMapIrradiance;'), 'iblIrradiance += getIBLIrradiance( geometryNormal );', '');
const S_ENV = need(C.envmap_physical_pars_fragment, 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );', 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );\n\t\t\treflectVec = ovBox( reflectVec );');
const S_PARS = `
varying vec3 vOvPos; uniform vec3 ovBoxMin; uniform vec3 ovBoxMax; uniform vec3 ovProbePos; uniform float ovBoxOn; uniform float ovVary;
vec3 ovBox( vec3 d ) { if ( ovBoxOn < 0.5 ) return d; vec3 a = ( ovBoxMax - vOvPos ) / d, b = ( ovBoxMin - vOvPos ) / d, m = max( a, b ); float t = min( min( m.x, m.y ), m.z ); return normalize( vOvPos + d * t - ovProbePos ); }
float ovHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float ovNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( ovHash( i ), ovHash( i + vec2( 1, 0 ) ), f.x ), mix( ovHash( i + vec2( 0, 1 ) ), ovHash( i + vec2( 1, 1 ) ), f.x ), f.y ); }`;
function patchStatic(m, box) {
  const u = { ovBoxMin: { value: box ? box.min : new THREE.Vector3() }, ovBoxMax: { value: box ? box.max : new THREE.Vector3() }, ovProbePos: { value: box ? box.at : new THREE.Vector3() }, ovBoxOn: { value: box ? 1 : 0 }, ovVary: { value: m.userData.vary || 0 } };
  m.userData.ov = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOvPos;').replace('#include <project_vertex>', '#include <project_vertex>\n\tvOvPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + S_PARS).replace('#include <envmap_physical_pars_fragment>', S_ENV).replace('#include <lights_fragment_begin>', S_BEGIN).replace('#include <lights_fragment_maps>', S_MAPS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb *= 1.0 + ovVary * ( ovNoise( vOvPos.xz * 0.27 + vOvPos.y * 0.41 ) + 0.5 * ovNoise( vOvPos.xz * 1.3 + vOvPos.y * 1.7 ) - 0.75 ) * 1.6;');
  };
  m.customProgramCacheKey = () => 'ovStatic';
}
// ---- things that move: ambient from the blended probes, no sky-as-ambient; lamps and sun as usual
const D_BEGIN = SUN_MASK + need(need(C.lights_fragment_begin, 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = ovProbe( geometryNormal );'), SUN_USE[0], SUN_USE[1]);
const D_MAPS = need(C.lights_fragment_maps, 'iblIrradiance += getIBLIrradiance( geometryNormal );', '');
const D_PARS = `
varying vec3 vOvPos; uniform vec3 ovSH[ 9 ]; uniform float ovAmb;
vec3 ovProbe( vec3 nv ) { vec3 n = inverseTransformDirection( nv, viewMatrix ); float x = n.x, y = n.y, z = n.z;
  vec3 c = ovSH[ 0 ] + ovSH[ 1 ] * x + ovSH[ 2 ] * y + ovSH[ 3 ] * z + ovSH[ 4 ] * x * y + ovSH[ 5 ] * y * z + ovSH[ 6 ] * ( 3.0 * z * z - 1.0 ) + ovSH[ 7 ] * x * z + ovSH[ 8 ] * ( x * x - y * y );
  return max( c, vec3( 0.0 ) ) * PI * ovAmb; }`;
const AMB = { value: 1 };      // the probes' ambient light for things that move, times this: 1 on the flat page; js/xr_perf.js raises it in AR (xrLift)
export function newLight() { return { sh: { value: Array.from({ length: 9 }, () => new THREE.Vector3()) } }; }
export function patchDynamic(mats, light) {
  for (const m of mats) {
    if (!m.isMeshStandardMaterial || m.userData.ovDyn) continue; m.userData.ovDyn = true; const prev = m.onBeforeCompile, key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
    m.onBeforeCompile = (s, r) => { prev && prev(s, r); s.uniforms.ovSH = light.sh; s.uniforms.ovAmb = AMB; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOvPos;').replace('#include <project_vertex>', '#include <project_vertex>\n\tvOvPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + D_PARS).replace('#include <lights_fragment_begin>', D_BEGIN).replace('#include <lights_fragment_maps>', D_MAPS); };
    m.customProgramCacheKey = () => 'ovDyn' + key;
  }
}

export async function createWorld({ host, state, touch = false, els, onStation, onProgress = () => {} }) {
  const t0 = performance.now(), bytes = { n: 0 };
  const prefs = Object.assign({ quality: touch ? 'low' : 'high', fov: 62, sens: 1, mouseLook: !touch, view: 'third', captions: true, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, diag: false }, state.game.prefs || {}); state.game.prefs = prefs;
  let xrCheap = false, xrExposure = 1;      /* set by js/xr_perf.js for the length of an XR session: glass is drawn as plain see-through plastic, as on 'low' */
  const NOCLEAR = new URLSearchParams(location.search).has('noclear'), NOINCR = new URLSearchParams(location.search).has('nowarmincr'), fresh = new Set();      // ?noclear and ?nowarmincr: the old paths, for A/B runs (see clearCost and warm); fresh: placed since the last warm-up
  const Q = () => ({ high: { dpr: 2, shadow: 4096, lm: 'lightmap.jpg', mirror: 1024, aniso: 8 }, medium: { dpr: 1.5, shadow: 2048, lm: 'lightmap.jpg', mirror: 512, aniso: 4 }, low: { dpr: 1, shadow: 1024, lm: 'lightmap-2k.jpg', mirror: 0, aniso: 2 } })[prefs.quality];
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', stencil: true });      /* stencil: the mouth is a portal onto the airway model (js/or_view.js); three.js makes no stencil buffer unless asked */ renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q().dpr));
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = EXPOSURE; renderer.localClippingEnabled = true; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(prefs.fov, 1, 0.08, 400);
  const inset = { l: 0, t: 0, r: 0, b: 0 };      // what a panel covers, in CSS pixels: the camera's center is kept in the middle of what is left
  const size = () => { if (renderer.xr.isPresenting) return;      /* an XR session owns the drawing size (js/xr.js); size() is called again when it ends */ const w = host.clientWidth || 1, h = host.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; if (inset.l || inset.t || inset.r || inset.b) camera.setViewOffset(w, h, (inset.r - inset.l) / 2, (inset.b - inset.t) / 2, w, h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); }; const ro = new ResizeObserver(size); ro.observe(host); size();
  const loadLog = [];      /* per-asset fetch and parse times (ms, page clock), read by tools/xr_profile.py and the diagnostics */
  const get = async (p) => { const t = performance.now(), r = await fetch(A(p)); const b = await r.arrayBuffer(); bytes.n += b.byteLength; loadLog.push({ path: p, fetchMs: Math.round(performance.now() - t), bytes: b.byteLength, at: Math.round(t) }); return b; };
  const parse = (buf) => new Promise((res, rej) => loader().parse(buf, A('level/'), res, rej));

  // ------------------------------------------------------------------ load
  onProgress('Loading the building', 0.05);
  const [levelBuf, archBuf, skyBuf, lmBlob] = await Promise.all([get('level/level.json'), get('level/institute.glb'), get('level/sky.hdr'), get('level/' + Q().lm)]);
  const L = JSON.parse(new TextDecoder().decode(levelBuf)); onProgress('Laying out the rooms', 0.45);
  const lm = await new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(URL.createObjectURL(new Blob([lmBlob], { type: 'image/jpeg' }))).then((bmp) => { const t = new THREE.CanvasTexture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; return t; });
  const skyData = new RGBELoader().setDataType(THREE.FloatType).parse(skyBuf); for (let i = 0, d = skyData.data; i < d.length; i++) if (d[i] > 48) d[i] = 48;      // keep the sun a bright disc, not a spike that speckles every reflection
  const sky = new THREE.DataTexture(skyData.data, skyData.width, skyData.height, THREE.RGBAFormat, THREE.FloatType); sky.mapping = THREE.EquirectangularReflectionMapping; sky.colorSpace = THREE.LinearSRGBColorSpace; sky.minFilter = THREE.LinearFilter; sky.magFilter = THREE.LinearFilter; sky.flipY = true; sky.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer), skyEnv = pmrem.fromEquirectangular(sky).texture;
  scene.background = sky; scene.backgroundIntensity = L.sky; scene.environment = skyEnv; scene.environmentIntensity = L.sky; scene.fog = new THREE.Fog(0xcdd9e6, 70, 260);

  // ------------------------------------------------------------------ rooms
  const rooms = Object.entries(L.rooms).map(([name, r]) => ({ name, ...r, exposure: EXPO[name] ?? r.exposure, cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2, top: r.h || 30 }));
  const order = ['gallery', 'regional', 'preop', 'or', 'endo', 'labor', 'procedure', 'studio', 'arrival', 'court', 'forecourt'].map((n) => rooms.find((r) => r.name === n)).filter(Boolean);      // a level built before a room existed simply lacks it
  const roomAt = (x, y, z, pad = 0.05) => { for (const r of order) if (x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad && y <= r.top + 0.35) return r.name; return 'outside'; };
  const boxes = {}; for (const r of rooms) if (r.h) boxes[r.name] = { min: new THREE.Vector3(r.x0, 0, r.z0), max: new THREE.Vector3(r.x1, r.h, r.z1), at: new THREE.Vector3(r.cx, Math.min(r.h * 0.5, 1.7), r.cz), env: null };
  // ------------------------------------------------------------------ the building, split by room so each part reflects its own room
  const tArch = performance.now(); const arch = await parse(archBuf), statics = [], roomMats = {}; const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vn = new THREE.Vector3();
  arch.scene.updateMatrixWorld(true);
  arch.scene.traverse((o) => {
    if (!o.isMesh) return; const g = o.geometry; g.applyMatrix4(o.matrixWorld); const pos = g.attributes.position, nor = g.attributes.normal, idx = g.index.array, bucket = {};
    for (let i = 0; i < idx.length; i += 3) { va.fromBufferAttribute(pos, idx[i]); vb.fromBufferAttribute(pos, idx[i + 1]); vc.fromBufferAttribute(pos, idx[i + 2]); vn.fromBufferAttribute(nor, idx[i]);
      const k = roomAt((va.x + vb.x + vc.x) / 3 + vn.x * 0.35, (va.y + vb.y + vc.y) / 3 + vn.y * 0.35, (va.z + vb.z + vc.z) / 3 + vn.z * 0.35); (bucket[k] ||= []).push(idx[i], idx[i + 1], idx[i + 2]); }
    const src = o.material; if (src.map) { src.map.anisotropy = Q().aniso; } if (src.roughnessMap && src.userData.rough_mul) src.roughness = src.userData.rough_mul; src.normalScale && src.normalMap && src.normalScale.multiplyScalar(1);
    for (const [k, ids] of Object.entries(bucket)) {
      const geo = new THREE.BufferGeometry(); for (const n of Object.keys(g.attributes)) geo.setAttribute(n, g.attributes[n]); geo.setIndex(ids); const bb = new THREE.Box3(); for (const i of ids) bb.expandByPoint(va.fromBufferAttribute(pos, i)); geo.boundingBox = bb; geo.boundingSphere = bb.getBoundingSphere(new THREE.Sphere());
      const m = src.clone(); m.userData = { ...src.userData, env: SHEEN[src.name] ?? 1 }; m.lightMap = lm; m.lightMapIntensity = LM_RANGE * Math.PI; m.envMapIntensity = 0; m.dithering = true; patchStatic(m, boxes[k]); (roomMats[k] ||= []).push(m);
      const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.room = k; mesh.matrixAutoUpdate = false; scene.add(mesh); statics.push(mesh);
    }
  });
  loadLog.push({ path: '(building: parse and split by room)', parseMs: Math.round(performance.now() - tArch), at: Math.round(tArch) });
  // the ground outside: drawn here so that it takes no room in the lightmap
  const groundLight = newLight(), ground = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.MeshStandardMaterial({ color: 0xb9b4a9, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.302; ground.receiveShadow = true; patchDynamic([ground.material], groundLight); scene.add(ground);

  // ------------------------------------------------------------------ probes for things that move
  const probes = {}; for (const p of L.probes) (probes[p.room] ||= []).push({ p: new THREE.Vector3(...p.p), c: p.c });
  const tmp27 = new Float32Array(27);
  /** Blend the nearest probes of a room at a point into `light`. `rate` < 1 eases toward it (used for the walker). */
  function lightAt(light, pos, room, rate = 1) {
    const list = probes[room] || probes.court; let best = []; for (const pr of list) { const d = pr.p.distanceToSquared(pos); if (best.length < 4 || d < best[best.length - 1][0]) { best.push([d, pr]); best.sort((a, b) => a[0] - b[0]); if (best.length > 4) best.pop(); } }
    tmp27.fill(0); let W = 0; for (const [d, pr] of best) { const w = 1 / (d + 0.08); W += w; for (let i = 0; i < 27; i++) tmp27[i] += pr.c[i] * w; }
    const v = light.sh.value; for (let i = 0; i < 9; i++) { const x = tmp27[i * 3] / W, y = tmp27[i * 3 + 1] / W, z = tmp27[i * 3 + 2] / W; v[i].x += (x - v[i].x) * rate; v[i].y += (y - v[i].y) * rate; v[i].z += (z - v[i].z) * rate; }
  }
  lightAt(groundLight, new THREE.Vector3(0, 1, 9), 'forecourt');
  function litCopy(root, at, room) { const light = newLight(); lightAt(light, at, room); const mats = []; root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); for (const m of [].concat(o.material)) mats.push(m); } }); patchDynamic(mats, light); for (const m of mats) m.userData.room = room; return { light, mats }; }
  const dynMats = [];      // every probe-lit material, so room reflections can be attached once they exist

  // ------------------------------------------------------------------ sun, with one shadow map over the whole level
  const sunDir = new THREE.Vector3(...L.sunDir).normalize(), sun = new THREE.DirectionalLight(new THREE.Color(...L.sunColor), L.sun * Math.PI * SUN_GAIN), mid = new THREE.Vector3(0, 2, (SUN.zMin + SUN.zMax) / 2);
  sun.position.copy(mid).addScaledVector(sunDir, 90); sun.target.position.copy(mid); sun.castShadow = true; sun.shadow.mapSize.set(Q().shadow, Q().shadow); sun.shadow.bias = -0.00025; sun.shadow.normalBias = 0.035; scene.add(sun, sun.target);
  { const view = new THREE.Matrix4().lookAt(sun.position, mid, new THREE.Vector3(0, 1, 0)).setPosition(sun.position).invert(), bb = new THREE.Box3(), p = new THREE.Vector3();
    for (const x of [-SUN.x, SUN.x]) for (const y of [-0.6, 8.2]) for (const z of [SUN.zMin, SUN.zMax]) bb.expandByPoint(p.set(x, y, z).applyMatrix4(view));
    Object.assign(sun.shadow.camera, { left: bb.min.x, right: bb.max.x, bottom: bb.min.y, top: bb.max.y, near: -bb.max.z - 2, far: -bb.min.z + 2 }); sun.shadow.camera.updateProjectionMatrix(); }
  // the gallery's exhibit spots: they light specimens and people; the building already has them baked in
  for (const [i, l] of L.lamps.entries()) { const s = new THREE.SpotLight(new THREE.Color(...l.color), l.power / (4 * Math.PI), 14, THREE.MathUtils.degToRad(l.angle / 2), l.blend, 2); s.position.set(...l.at); s.target.position.set(...l.to);
    if (i === 0 && prefs.quality !== 'low') { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0004; s.shadow.camera.near = 0.4; s.shadow.camera.far = 6; } scene.add(s, s.target); }

  // ------------------------------------------------------------------ glass, water, signs
  const glassMat = { clear: new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, roughness: 0.02, metalness: 0, depthWrite: false, envMapIntensity: 1.2 }), smoked: new THREE.MeshPhysicalMaterial({ color: 0x59636a, transparent: true, opacity: 0.38, roughness: 0.03, depthWrite: false, envMapIntensity: 1.4 }), roof: new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.04, roughness: 0.02, depthWrite: false, envMapIntensity: 0.6 }) };
  for (const g of L.glass) { const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(g[3] - g[0]), Math.abs(g[4] - g[1]), Math.abs(g[5] - g[2])), glassMat[g[6]] || glassMat.clear); m.position.set((g[0] + g[3]) / 2, (g[1] + g[4]) / 2, (g[2] + g[5]) / 2); m.renderOrder = 3; scene.add(m); }
  const water = { mesh: null, time: { value: 0 } };
  { const [x0, z0, x1, z1, y] = L.pool, geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    if (Q().mirror) { water.mesh = new Reflector(geo, { textureWidth: Q().mirror, textureHeight: Q().mirror, clipBias: 0.003, shader: { uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, time: water.time },
      vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv = textureMatrix * vec4( position, 1.0 ); vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float time; varying vec4 vUv; varying vec3 vW;
        void main(){ vec2 p = vW.xz; vec2 n = vec2( sin( p.x * 2.1 + time * 0.7 ) + sin( p.y * 3.3 - time * 0.9 ) + sin( ( p.x + p.y ) * 5.7 + time * 1.3 ) * 0.5, cos( p.y * 2.4 + time * 0.6 ) + cos( p.x * 3.9 + time * 1.1 ) + cos( ( p.x - p.y ) * 6.1 - time * 1.2 ) * 0.5 ) * 0.0035;
          vec3 refl = texture2D( tDiffuse, vUv.xy / vUv.w + n ).rgb; vec3 v = normalize( cameraPosition - vW ); float f = 0.04 + 0.96 * pow( 1.0 - max( v.y, 0.0 ), 5.0 );
          gl_FragColor = vec4( mix( vec3( 0.012, 0.022, 0.026 ), refl, clamp( f * 1.5 + 0.12, 0.0, 1.0 ) ), 1.0 );
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` } }); }
    else water.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x0b1418, roughness: 0.06, metalness: 0, envMapIntensity: 1.6 }));
    water.mesh.rotation.x = -Math.PI / 2; water.mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); scene.add(water.mesh); }
  const signs = {}; const signLight = newLight(); lightAt(signLight, new THREE.Vector3(6, 2, 5), 'forecourt');
  async function addSign(s) {
    const g = new THREE.PlaneGeometry(s.w, s.h); let m;
    if (s.style === 'plate') m = new THREE.MeshBasicMaterial({ map: await plateTexture(s.text, s.w, s.h), transparent: true, toneMapped: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    else if (s.style === 'wordmark') { m = new THREE.MeshStandardMaterial({ alphaMap: await wordmarkTexture(), color: 0xd9ab63, metalness: 1, roughness: 0.32, transparent: true, alphaTest: 0.35, envMapIntensity: 1.1 }); patchDynamic([m], signLight); }
    else m = new THREE.MeshBasicMaterial({ color: 0x0b0d10, toneMapped: true });
    const mesh = new THREE.Mesh(g, m); mesh.position.set(...s.at); mesh.rotation.y = Math.atan2(s.face[0], s.face[1]); mesh.renderOrder = 2; scene.add(mesh); signs[s.style === 'plate' ? 'plate:' + s.text : s.style] = mesh; return mesh;
  }
  await Promise.all(L.signs.map(addSign));
  /** Put a drawing on one of the level's screens (the lightbox, the regional display, the case rail). */
  function setScreen(name, texture, { glow = 1 } = {}) { const m = signs[name]; if (!m) return; if (m.material.map && m.material.map !== texture) m.material.map.dispose(); m.material.dispose(); m.material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: true, color: new THREE.Color(glow, glow, glow), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); }

  // ------------------------------------------------------------------ stations: where something can be opened
  const stations = Object.entries(L.stations).map(([key, s]) => ({ key, ...s, pos: new THREE.Vector3(s.at[0], 0, s.at[1]), room: roomAt(s.at[0], 1, s.at[1]) }));
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xcf9f58, metalness: 1, roughness: 0.36, envMapIntensity: 1 }), pulseMat = new THREE.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  for (const s of stations) { const r = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.325, 72), ringMat); r.rotation.x = -Math.PI / 2; r.position.set(s.pos.x, 0.0045, s.pos.z); r.receiveShadow = true; scene.add(r);
    s.pulse = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.375, 72), pulseMat.clone()); s.pulse.rotation.x = -Math.PI / 2; s.pulse.position.set(s.pos.x, 0.006, s.pos.z); scene.add(s.pulse); }

  // ------------------------------------------------------------------ the walker
  const P = { x: L.spawn.x, z: L.spawn.z, yaw: Math.PI - L.spawn.yaw, speed: 0, room: 'forecourt', vx: 0, vz: 0 };   // yaw: the way the body faces; 0 looks toward +z (south), pi toward the building
  const cam = { yaw: P.yaw, pitch: -0.1, dist: prefs.view === 'first' ? 0 : 3.3, cur: 3.3, glide: null, free: true };
  if (state.game.pos && Number.isFinite(state.game.pos.x)) { P.x = state.game.pos.x; P.z = state.game.pos.z; P.yaw = state.game.pos.yaw || 0; cam.yaw = P.yaw; }
  const walker = { light: newLight(), person: null, shadow: null };
  async function setPerson(look) { const old = walker.person; const p = await loadPerson(look.person, { colour: look.colour, light: (mats) => { patchDynamic(mats, walker.light); for (const m of mats) { m.userData.walker = true; dynMats.push(m); } } });
    if (old) { scene.remove(old.root); old.dispose(); } walker.person = p; scene.add(p.root); p.onStep = () => sound.footstep(rooms.find((r) => r.name === P.room)?.floor || 'stone'); applyEnv(); }
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.34, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, map: drawTexture(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }) }));
  blob.material.alphaMap = blob.material.map; blob.material.map = null; blob.rotation.x = -Math.PI / 2; blob.position.y = 0.007; blob.renderOrder = 1; scene.add(blob);
  // ------------------------------------------------------------------ what you cannot walk through
  // The building's walls are boxes from the level file. Everything that stands in a room (equipment, furniture) is drawn into a fine floor map from its own
  // triangles between knee and shoulder height, so that what stops you is what you can see: no padded box around a turned or hollow thing, and nothing at all
  // for hoses, cables and whatever hangs overhead. People and other moving things are circles.
  const cols = L.colliders.slice(0, L.equipFrom ?? L.colliders.length).filter((c) => c[4] < 1.7 && c[5] > 0.06).concat([[-2.3, 15.3, 2.3, 15.9, 0, 2]]);      // plus the forecourt's open side
  const CELL = 0.04, RADIUS = 0.24, gx0 = L.bounds[0], gz0 = L.bounds[1], gw = Math.ceil((L.bounds[2] - L.bounds[0]) / CELL), gh = Math.ceil((L.bounds[3] - L.bounds[1]) / CELL), occ = new Uint8Array(gw * gh), stamp = new Uint32Array(gw * gh), solids = new Map(), actors = []; let solidId = 0;
  const SOFT = /tube|hose|bag|cable|wire|cord|strap|circuit/i;
  function solid(root, { lo = 0.22, hi = 1.6, skip = SOFT } = {}) {      // the handle of a surgical light at 1.73 m is over your shoulder, not in your way
    unsolid(root); const id = ++solidId, cells = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const mark = (x, z) => { const i = Math.floor((x - gx0) / CELL), k0 = Math.floor((z - gz0) / CELL); if (i < 0 || k0 < 0 || i >= gw || k0 >= gh) return; const k = k0 * gw + i; if (stamp[k] === id) return; stamp[k] = id; if (occ[k] < 255) occ[k]++; cells.push(k); };
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (!o.isMesh || !o.visible || /^screen_/.test(o.name) || (skip && skip.test(o.name + ' ' + ((o.material && o.material.name) || '')))) return; const pos = o.geometry.attributes.position, idx = o.geometry.index ? o.geometry.index.array : null, n = idx ? idx.length : pos.count;
      for (let t = 0; t < n; t += 3) { a.fromBufferAttribute(pos, idx ? idx[t] : t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(pos, idx ? idx[t + 1] : t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(pos, idx ? idx[t + 2] : t + 2).applyMatrix4(o.matrixWorld);
        if (Math.max(a.y, b.y, c.y) < lo || Math.min(a.y, b.y, c.y) > hi) continue; const m = Math.max(Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - a.x, c.z - a.z), Math.hypot(c.x - b.x, c.z - b.z)), q = Math.max(1, Math.ceil(m / (CELL * 0.6)));
        for (let u = 0; u <= q; u++) for (let v = 0; v <= q - u; v++) { const fu = u / q, fv = v / q, fw = 1 - fu - fv, y = a.y * fw + b.y * fu + c.y * fv; if (y >= lo && y <= hi) mark(a.x * fw + b.x * fu + c.x * fv, a.z * fw + b.z * fu + c.z * fv); } } });
    solids.set(root, cells); return cells.length; }
  function unsolid(root) { const cells = solids.get(root); if (!cells) return; for (const k of cells) if (occ[k]) occ[k]--; solids.delete(root); }
  /** One step out of whatever a circle at (x, z) is inside, or null when it stands free. */
  function push(x, z, r) { let px = 0, pz = 0, deep = 0;
    for (const c of cols) { const nx = Math.max(c[0], Math.min(x, c[2])), nz = Math.max(c[1], Math.min(z, c[3])), dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz; if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), pen = r - d; px += dx / d * pen; pz += dz / d * pen; if (pen > deep) deep = pen; } else { const l = x - c[0], rr = c[2] - x, t = z - c[1], bb = c[3] - z, m = Math.min(l, rr, t, bb); if (m === l) px -= l + r; else if (m === rr) px += rr + r; else if (m === t) pz -= t + r; else pz += bb + r; if (m + r > deep) deep = m + r; } }
    const i0 = Math.max(0, Math.floor((x - r - gx0) / CELL)), i1 = Math.min(gw - 1, Math.floor((x + r - gx0) / CELL)), j0 = Math.max(0, Math.floor((z - r - gz0) / CELL)), j1 = Math.min(gh - 1, Math.floor((z + r - gz0) / CELL)), reach = r + CELL * 0.5;
    for (let k = j0; k <= j1; k++) for (let i = i0; i <= i1; i++) { if (!occ[k * gw + i]) continue; const dx = x - (gx0 + (i + 0.5) * CELL), dz = z - (gz0 + (k + 0.5) * CELL), d = Math.hypot(dx, dz), pen = reach - d; if (pen <= 0) continue; if (d > 1e-6) { px += dx / d * pen; pz += dz / d * pen; } if (pen > deep) deep = pen; }
    for (const q of actors) { const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), pen = r + q.r - d; if (pen > 0 && d > 1e-6) { px += dx / d * pen; pz += dz / d * pen; if (pen > deep) deep = pen; } }
    if (!deep) return null; const n = Math.hypot(px, pz), m = Math.min(deep, r); return n > 1e-6 ? [px / n * m, pz / n * m] : [0, 0]; }
  /** Where a step toward (x, z) ends: slid along whatever is in the way, or back where it started if there is no room at all. */
  function collide(x, z, r = RADIUS, fromX = x, fromZ = z) { for (let it = 0; it < 8; it++) { const q = push(x, z, r); if (!q) return [x, z]; if (!q[0] && !q[1]) break; x += q[0] * 1.02; z += q[1] * 1.02; } return push(x, z, r * 0.92) ? [fromX, fromZ] : [x, z]; }
  const free = (x, z, r = RADIUS) => !push(x, z, r);
  /** The free spot nearest to (x, z): the spot itself, or the first clear one on widening rings around it. */
  function nearestFree(x, z, r = RADIUS, reach = 1.6) { if (free(x, z, r)) return [x, z]; for (let d = 0.08; d <= reach; d += 0.08) for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, qx = x + Math.cos(a) * d, qz = z + Math.sin(a) * d; if (free(qx, qz, r)) return [qx, qz]; } return [x, z]; }
  const blocked = (x, y, z, pad = 0.16) => { for (const c of L.colliders) if (x > c[0] - pad && x < c[2] + pad && z > c[1] - pad && z < c[3] + pad && y > c[4] - pad && y < c[5] + pad) return true; return false; };

  // ------------------------------------------------------------------ input
  const keys = new Set(), el = renderer.domElement; let drag = null, moveTo = null, stick = { x: 0, y: 0 }, look = { x: 0, y: 0 }, enabled = true, near = null;
  const onKey = (e) => { const k = (e.key || '').toLowerCase(), down = e.type === 'keydown'; if (e.target.closest && e.target.closest('input, textarea, select')) { if (!down) keys.delete(k); return; }      /* typing is not walking; a key let go while typing is still let go */
    if (['w', 'a', 's', 'd', 'q', 'r', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { down ? keys.add(k) : keys.delete(k); if (down) { moveTo = null; if (!enabled && k !== 'shift' && cam.glide && cam.glide.hold && api.onWalkAway) api.onWalkAway(); } e.preventDefault(); }      /* a movement key while a panel holds the camera means "let me go" */
    if (down && (k === 'e' || k === 'enter') && near && enabled) { e.preventDefault(); use(near); }
    if (down && k === 'v' && enabled) { if (clinical() && prefs.clinicalView !== 'same') { prefs.clinicalView = 'same'; api.setPref('view', 'third'); } else if (clinical() && prefs.view !== 'first') prefs.clinicalView = 'first'; else api.setPref('view', prefs.view === 'first' ? 'third' : 'first'); } };
  addEventListener('keydown', onKey); addEventListener('keyup', onKey); addEventListener('blur', () => keys.clear());
  const lookBy = (dx, dy, k) => { cam.yaw -= dx * k; cam.pitch = THREE.MathUtils.clamp(cam.pitch - dy * k, -1.25, 0.9); };
  let locked = false; document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === el; document.body.classList.toggle('mouselook', locked); if (!locked) keys.clear(); });
  addEventListener('mousemove', (e) => { if (locked && enabled && !(api.grabbing && api.grabbing())) lookBy(e.movementX, e.movementY, 0.0024 * prefs.sens); });      /* while your hand is on a knob or a plunger the mouse belongs to the hand */
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => { if (!enabled) return; if (api.onGrab && api.onGrab(e)) { e.preventDefault(); return; }      /* a press on something you turn or hold (js/hands.js) is not the start of looking round */
    if (prefs.mouseLook && !touch && !locked && e.button === 0 && el.requestPointerLock) { const q = el.requestPointerLock(); if (q && q.catch) q.catch(() => {}); return; } if (locked) { api.onPick && api.onPick(null, e); return; } drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), id: e.pointerId, button: e.button }; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', (e) => { if (!drag || drag.id !== e.pointerId || !enabled) return; lookBy(e.clientX - drag.x, e.clientY - drag.y, 0.0042 * prefs.sens);      /* the same on glass as with a mouse: 0.24 degrees a pixel (it was 1.5 times that on touch, 0.36) */ drag.x = e.clientX; drag.y = e.clientY; });
  el.addEventListener('pointerup', (e) => { if (!drag) return; const fing = e.pointerType === 'touch', still = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < (fing ? 10 : 6) && performance.now() - drag.t < (fing ? 600 : 450), button = drag.button;      /* a fingertip rolls a few pixels and rests longer than a mouse click: a tap is still a tap */ drag = null; if (!still || !enabled || button !== 0) return;
    if (api.onPick && api.onPick(e, e)) return;      /* something in the room took the click (js/hands.js); otherwise a click on the floor walks there */
    if (document.body.dataset.case != null) { const n = performance.now(); if (!(api._caseTapSaid > n - 8000)) { api._caseTapSaid = n; api.toast && api.toast('In a case you move with the places in the panel: Head of bed, Monitor, Machine, Bedside, Door.', 3.2); } return; }      /* owner, 1 Dec: a tap that missed a thing walked you across the room ('you slide across the room'); during a case you stand at fixed places and move between them at once */
    const r = el.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
    const t = -ray.ray.origin.y / ray.ray.direction.y; if (t > 0 && t < 40) { const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t); const s = stations.find((q) => q.pos.distanceTo(p) < 0.9); moveTo = { x: s ? s.pos.x : p.x, z: s ? s.pos.z : p.z, then: s || null, t: 0 }; } });
  el.addEventListener('wheel', (e) => { if (!enabled) return; e.preventDefault(); if (clinical() && prefs.clinicalView !== 'same') { if (e.deltaY > 0) { prefs.clinicalView = 'same'; cam.dist = Math.max(cam.dist, 1.2); prefs.view = 'third'; } return; } cam.dist = THREE.MathUtils.clamp(cam.dist + e.deltaY * 0.003, 0, 4.6); prefs.view = cam.dist < 0.5 ? 'first' : 'third'; }, { passive: false });
  /** In the rooms where you work with your hands (pre-op, the operating room, the block bay and the procedure rooms) you look through your own eyes unless you choose otherwise. */
  const CLINICAL = new Set(['or', 'preop', 'regional', 'endo', 'procedure', 'labor']), clinical = () => CLINICAL.has(P.room), eyes = () => prefs.view === 'first' || (clinical() && prefs.clinicalView !== 'same');
  /** A thumbstick on the glass: the knob follows the finger inside the ring and the pair (x, y) in -1..1 goes to `out`. Each stick keeps its own pointerId, so two thumbs work at once. */
  function thumb(ring, out, down) { if (!ring) return; const k = ring.firstElementChild; let id = null; const R = 34;
    const set = (e) => { const r = ring.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } out.x = x; out.y = y; k.style.transform = `translate(${x * R}px, ${y * R}px)`; };
    ring.addEventListener('pointerdown', (e) => { if (id !== null) return; id = e.pointerId; ring.setPointerCapture(id); down && down(); set(e); e.preventDefault(); }); ring.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
    const end = (e) => { if (e && e.pointerId !== id) return; id = null; out.x = out.y = 0; k.style.transform = ''; }; ring.addEventListener('pointerup', end); ring.addEventListener('pointercancel', end); ring.addEventListener('lostpointercapture', end); }
  thumb(els.stick, stick, () => { moveTo = null; }); thumb(els.look, look);      /* left walks, right looks */
  /** A gamepad (standard mapping: Xbox, PlayStation): the left stick walks and the right stick looks, with a dead zone so a resting thumb does nothing. */
  /** A thumb on the glass: nothing inside the first 12% of the ring (a resting thumb drifts), then a gentle start, so a small push is a
   *  slow step and a full push is the same top speed as before (owner's phone test: "movement is a little too sensitive"). Returns the
   *  factor to multiply the stick's (x, y) by. Numbers in tools/or_monitors_check.py. */
  const THUMB_DEAD = 0.12, thumbCurve = (x, y, p) => { const m = Math.min(1, Math.hypot(x, y)); if (m <= THUMB_DEAD) return 0; return Math.pow((m - THUMB_DEAD) / (1 - THUMB_DEAD), p) / m; };
  const DEAD = 0.15, dead = (v) => Math.abs(v) < DEAD ? 0 : Math.sign(v) * (Math.abs(v) - DEAD) / (1 - DEAD);
  function pad() { const out = { lx: 0, ly: 0, rx: 0, ry: 0 }; const list = (navigator.getGamepads && navigator.getGamepads()) || []; for (const g of list) { if (!g || !g.connected || g.mapping !== 'standard') continue; const a = g.axes; out.lx = dead(a[0] || 0); out.ly = dead(a[1] || 0); out.rx = dead(a[2] || 0); out.ry = dead(a[3] || 0); if (out.lx || out.ly || out.rx || out.ry) break; } return out; }
  if (els.act) els.act.addEventListener('click', () => near && enabled && use(near));
  if (els.prompt) els.prompt.addEventListener('click', () => near && enabled && use(near));

  // ------------------------------------------------------------------ using a station: the camera settles on it, then main.js opens it
  let invited = null, hideWalker = false;
  function use(s) { if (!enabled) return; enabled = false; moveTo = null; keys.clear(); if (document.pointerLockElement) document.exitPointerLock();      /* a panel needs the cursor back */
    els.prompt && els.prompt.classList.remove('on'); sound.sfx('tap');
    const eye = new THREE.Vector3(s.pos.x, 1.52, s.pos.z), look = new THREE.Vector3(...s.look); P.yaw = Math.atan2(look.x - s.pos.x, look.z - s.pos.z);      // a station may name its own viewpoint (`eye`, `fov`): a bedside, not the ring you walked to
    let from = s.eye ? new THREE.Vector3(...s.eye) : eye.clone().lerp(look, 0.12), to = look;
    if (matchMedia('(max-width: 820px)').matches) { const d = from.distanceTo(look) * 1.3; from = look.clone().add(from.sub(look).setLength(d)); to = look.clone(); to.y -= 0.5 * d * Math.tan(THREE.MathUtils.degToRad((s.fov || 46) / 2)); }      // on a narrow screen the panel covers the lower half: stand back a little and aim lower, so the subject sits in the half that is left
    glideTo(from, to, s.fov || 46, prefs.motion ? 0.85 : 0, () => onStation && onStation(s.key, api)); }
  function glideTo(pos, look, fov, seconds, done) { if (seconds <= 0) { camera.position.copy(pos); camera.lookAt(look); camera.fov = fov; camera.updateProjectionMatrix(); cam.glide = { hold: true, look: look.clone() }; done && done(); return; }
    cam.glide = { p0: camera.position.clone(), q0: camera.quaternion.clone(), f0: camera.fov, p1: pos, q1: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, look, camera.up)), f1: fov, t: 0, dur: seconds, done, look: look.clone() }; }

  // ------------------------------------------------------------------ reflections: one cube per room, captured once the scene is whole
  function applyEnv() { for (const m of dynMats) { const b = boxes[m.userData.walker ? P.room : m.userData.room]; m.envMap = b && b.env ? b.env : skyEnv; m.envMapIntensity = m.userData.walker ? 0.35 : (m.userData.envI ?? 0.8); } }
  function captureRooms() {
    for (const q of placed) q.root.visible = true; viewRoom = null;
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), cc = new THREE.CubeCamera(0.05, 120, rt), hide = [walker.person?.root, blob, water.mesh].filter(Boolean); for (const h of hide) h.visible = false;
    for (const [name, b] of Object.entries(boxes)) { cc.position.copy(b.at); cc.update(renderer, scene); b.env && b.env.dispose(); b.env = pmrem.fromCubemap(rt.texture).texture; }
    for (const h of hide) h.visible = true; rt.dispose();
    for (const [name, list] of Object.entries(roomMats)) for (const m of list) { const b = boxes[name]; m.envMap = b ? b.env : skyEnv; m.envMapIntensity = b ? m.userData.env : L.sky; m.needsUpdate = true; }
    for (const k of Object.keys(glassMat)) { glassMat[k].envMap = k === 'roof' ? skyEnv : (boxes.court.env || skyEnv); glassMat[k].needsUpdate = true; } ringMat.envMap = boxes.court.env; ringMat.needsUpdate = true; applyEnv();
  }

  // ------------------------------------------------------------------ things placed in the level
  /** Add a model (already loaded) at a spot, lit by the probes there. Returns { root, light, mats }. */
  const placed = [], SEES = { forecourt: ['forecourt', 'arrival', 'court', 'outside'], arrival: ['forecourt', 'arrival', 'court', 'gallery', 'outside'], court: ['arrival', 'court', 'gallery', 'or', 'regional', 'preop', 'studio', 'endo', 'labor', 'procedure', 'forecourt', 'outside'], gallery: ['gallery', 'court'], or: ['or', 'court'], regional: ['regional', 'court', 'outside'], preop: ['preop', 'court'], studio: ['studio', 'court', 'outside'], endo: ['endo', 'court'], labor: ['labor', 'court', 'outside'], procedure: ['procedure', 'court'], outside: ['forecourt', 'arrival', 'court', 'outside'] };
  let viewRoom = null; const showFor = (r) => { viewRoom = r; courtSeen = true; const ok = SEES[r] || SEES.court; for (const q of placed) q.root.visible = ok.includes(q.room); };      // things in rooms you cannot see from here are not drawn
  // A side room that opens straight onto the court (one wall between them, with its door and any window in it) sees the court
  // only through that wall. When the wall is wholly outside the view, nothing of the court can be on the screen, so the court's
  // things are not drawn either (in the operating room they were up to 130 k triangles of potted plants behind the wall). Lamps
  // stay as they are: the number of lamps shining is part of every lit shader. tools/or_monitors_check.py compares the picture.
  const PORTAL = {}; for (const n of ['or', 'studio', 'procedure', 'preop', 'regional']) { const r = L.rooms[n], c = L.rooms.court; if (!r || !c || !(SEES[n] || []).includes('court')) continue; const x0 = Math.max(r.x0, c.x0) - 0.8, x1 = Math.min(r.x1, c.x1) + 0.8, z0 = Math.max(r.z0, c.z0) - 0.8, z1 = Math.min(r.z1, c.z1) + 0.8; if (x0 < x1 && z0 < z1) PORTAL[n] = new THREE.Box3(new THREE.Vector3(x0, -0.2, z0), new THREE.Vector3(x1, Math.max(r.h || 3, 3) + 0.4, z1)); }
  const NOPORTAL = new URLSearchParams(location.search).has('noportal'); let courtSeen = true; const frus = new THREE.Frustum(), frusM = new THREE.Matrix4();
  function cullCourt() { const pb = !NOPORTAL && PORTAL[viewRoom]; let see = true; if (pb) { camera.updateMatrixWorld(); frus.setFromProjectionMatrix(frusM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); see = frus.intersectsBox(pb); }
    if (see === courtSeen) return; courtSeen = see; for (const q of placed) { if (q.room !== 'court') continue; if (q.lit === undefined) { q.lit = false; q.root.traverse((o) => { if (o.isLight) q.lit = true; }); } if (!q.lit) q.root.visible = see; } }
  function place(root, { at, room = null, envI = 0.8, shadow = true, solid: hard = false }) { const r = room || roomAt(at.x, at.y, at.z), lit = litCopy(root, at, r); clearCost(root); fresh.add(root); if (hard) solid(root); for (const m of lit.mats) { m.userData.envI = envI; dynMats.push(m); } root.traverse((o) => { if (o.isMesh) { o.castShadow = shadow && prefs.quality !== 'low'; } }); scene.add(root); placed.push({ root, room: r, light: lit.light, mats: lit.mats }); shadows.dirty(); warmSoon();      /* lower cost: only the building and you cast sun shadows */ if (viewRoom) root.visible = (SEES[viewRoom] || SEES.court).includes(r); applyEnv(); return { root, ...lit }; }
  async function loadModel(path) { const buf = await get(path), t = performance.now(), g = await parse(buf); const e = loadLog.find((q) => q.path === path && q.parseMs === undefined); if (e) e.parseMs = Math.round(performance.now() - t); clearCost(g.scene); return g; }      /* before it is first drawn, so no shader is made twice */
  /** Carry something already placed to another spot (a patient from a bay to the table): it takes the light and the reflections of where it now is. */
  function move(root, { at, room = null }) { const q = placed.find((p) => p.root === root); if (!q) return false; if (solids.has(root)) solid(root); q.room = room || roomAt(at.x, at.y, at.z); if (q.light) lightAt(q.light, at, q.room); for (const m of q.mats || []) m.userData.room = q.room; shadows.dirty(); if (viewRoom) root.visible = (SEES[viewRoom] || SEES.court).includes(q.room); applyEnv(); return true; }
  /** Take something out of the level for good and free what it held (never a room's shared reflection). */
  function unplace(root) { unsolid(root); const i = placed.findIndex((p) => p.root === root); if (i < 0) return; const q = placed.splice(i, 1)[0], mine = new Set(q.mats || []); scene.remove(root); shadows.dirty(); for (let k = dynMats.length - 1; k >= 0; k--) if (mine.has(dynMats[k])) dynMats.splice(k, 1);
    root.traverse((o) => { if (!o.isMesh) return; o.geometry.dispose(); for (const m of [].concat(o.material)) { for (const [k, v] of Object.entries(m)) if (k !== 'envMap' && v && v.isTexture) v.dispose(); m.dispose(); } }); }
  const propsIn = (async () => {     // furniture arrives after the first frame
    try { const g = await loadModel('level/props.glb'); const kids = [...g.scene.children]; for (const k of kids) { k.updateMatrixWorld(true); const c = new THREE.Box3().setFromObject(k).getCenter(new THREE.Vector3()); place(k, { at: c, envI: 0.6, shadow: Math.abs(c.x) < (c.z > SUN.zSplit ? SUN.x : SUN.xCourt) && c.z > SUN.zMin }); } captureRooms(); } catch (e) { console.warn('props', e); }
  })();

  // ------------------------------------------------------------------ shadows: what stands still is drawn into the shadow maps once
  // The sun's map and the gallery spot's map were redrawn every frame from every caster: the whole building and all its furniture,
  // about 550 draws in the court, for a picture that only changes where something moves. The maps of the casters that stand still
  // are kept, and each frame starts from that copy (color and depth) and draws only what moves (people, the sectioned figure,
  // anything carried) on top, with the same depth test, so the map is the same one a full redraw makes.
  // Each frame every kept caster is checked (matrix, visibility, geometry, material, layers); one that moved is drawn every frame
  // from then on, and any change rebuilds the kept maps. Nothing here changes what the shadows look like.
  const shadows = (() => {
    const gl = renderer.getContext(), sm = renderer.shadowMap, base = sm.render, clearAll = renderer.clear, kept = new Map(), byMap = new Map(), moving = new WeakSet();
    const ver = (m) => [].concat(m).reduce((a, x) => a + x.version + (x.visible ? 0 : 1e6) + x.alphaTest + x.side * 1e3, 0);
    let still = [], sigs = [], dirty = true, swap = false, drawnAt = -1, rebuilds = 0;
    const shown = (o) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };
    const av = (a) => (a ? (a.isInterleavedBufferAttribute ? a.data.version : a.version) : 0), geoV = (g) => av(g.index) + av(g.attributes.position);      /* the building's vertices are interleaved: their version is on the shared buffer */
    const snap = (m) => ({ e: m.matrixWorld.elements.slice(), g: m.geometry, gv: geoV(m.geometry), mt: m.material, mv: ver(m.material), v: shown(m), l: m.layers.mask, fc: m.frustumCulled });
    const changed = (m, s) => { const e = m.matrixWorld.elements; for (let i = 0; i < 16; i++) if (e[i] !== s.e[i]) return 2; if (m.geometry !== s.g || geoV(m.geometry) !== s.gv) return 2;
      if (!m.castShadow || m.material !== s.mt || ver(m.material) !== s.mv || m.layers.mask !== s.l || m.frustumCulled !== s.fc || shown(m) !== s.v) return 1; return 0; };
    const keepable = (o) => { if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || moving.has(o) || (o.morphTargetInfluences && o.morphTargetInfluences.length)) return false;
      for (const m of [].concat(o.material)) if (m.clippingPlanes && m.clippingPlanes.length) return false; for (let q = o; q; q = q.parent) if (q === camera) return false; return true; };
    const blit = (from, to) => { const st = renderer.state, p = renderer.properties; st.buffers.color.setMask(true); st.buffers.depth.setMask(true); st.setScissorTest(false);
      st.bindFramebuffer(gl.READ_FRAMEBUFFER, p.get(from).__webglFramebuffer); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, p.get(to).__webglFramebuffer);
      gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, to.width, to.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); };
    // during the "moving things only" pass, a shadow map about to be cleared is filled from its kept copy instead
    renderer.clear = function (c = true, d = true, s = true) { if (swap) { const rt = renderer.getRenderTarget(), k = rt && byMap.get(rt); if (k) { blit(k, rt); renderer.state.bindFramebuffer(gl.FRAMEBUFFER, renderer.properties.get(rt).__webglFramebuffer); return; } } return clearAll.call(this, c, d, s); };
    const AB = new URLSearchParams(location.search);      // ?nokeep: the old full redraw, for A/B runs (tools/perf_probe.py)
    sm.render = function (lights, sc, cam) {
      if (AB.has('nokeep') || !this.enabled || !lights.length || (this.autoUpdate === false && this.needsUpdate === false) || sc !== scene) return base.call(this, lights, sc, cam);
      for (let i = 0; i < still.length; i++) { const c = changed(still[i], sigs[i]); if (c) { dirty = true; if (c === 2) moving.add(still[i]); } }
      for (const l of lights) { const k = kept.get(l); if (!k || k.src !== l.shadow.map) dirty = true; }
      if (!dirty && drawnAt === frame && this.autoUpdate && running) return;      // a second render in the same frame (the pool's mirror) finds the maps already current
      if (dirty) {
        const off = []; still = []; sc.traverse((o) => { if (!o.isMesh || !o.castShadow) return; if (keepable(o)) still.push(o); else { off.push(o); o.castShadow = false; } });
        try { base.call(this, lights, sc, cam); } finally { for (const o of off) o.castShadow = true; }
        const cur = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(); byMap.clear();      /* a cube camera may be mid-capture: give it back the face it was on */
        for (const l of lights) { const map = l.shadow.map; if (!map) continue; let k = kept.get(l);
          if (!k || k.rt.width !== map.width || k.rt.height !== map.height) { k && k.rt.dispose(); k = { rt: new THREE.WebGLRenderTarget(map.width, map.height, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) }; kept.set(l, k); renderer.setRenderTarget(k.rt); }
          k.src = map; blit(map, k.rt); byMap.set(map, k.rt); }
        renderer.setRenderTarget(cur, face, mip); sigs = still.map(snap); dirty = false; rebuilds++; this.needsUpdate = true;
      }
      for (const o of still) o.castShadow = false; swap = true;
      try { base.call(this, lights, sc, cam); } finally { swap = false; for (const o of still) o.castShadow = true; } drawnAt = frame;
    };
    return { dirty() { dirty = true; }, get kept() { return still.length; }, get rebuilds() { return rebuilds; }, has: (o) => still.includes(o), moved: (o) => moving.has(o) };      // kept and rebuilds: for checks
  })();

  // ------------------------------------------------------------------ warm-up: every shader and texture made before it is first seen
  // Rooms you could not see were never drawn, so their programs were compiled and their textures uploaded in the frame you first
  // looked through the door (a quarter-second stall on the way into the court). They are made while loading instead, and again in
  // the background shortly after something new is placed (a patient brought in, the equipment arriving).
  // ------------------------------------------------------------------ clear plastic on the lower-cost graphics
  // A material with transmission (the IV catheter hub and cannula, the dressing film, the port's valve, the IV line, a syringe
  // barrel) makes three draw the whole opaque scene a second time, into its own multisampled picture, every frame, for a few
  // square centimeters of plastic: in the operating room that was 197 of 410 draw calls a frame (measured 28 Nov 2026, EMULATED
  // phone, 'low'). On 'low' such a part is drawn as ordinary see-through plastic instead (blended, no refraction), and gets its
  // own look back when the quality is raised. Nothing is hidden.
  function clearCost(root = scene) { const low = (prefs.quality === 'low' || xrCheap) && !NOCLEAR; let n = 0;
    root.traverse((o) => { if (!o.isMesh || !o.material) return; for (const m of [].concat(o.material)) { if (!m || !m.isMeshPhysicalMaterial) continue; const u = m.userData;
      if (low && m.transmission > 0) { u.ovClear = { transmission: m.transmission, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite }; m.opacity = Math.min(m.opacity, 0.3 + 0.6 * (1 - m.transmission)); m.transmission = 0; m.transparent = true; m.depthWrite = false; m.needsUpdate = true; n++; }
      else if (!low && u.ovClear) { Object.assign(m, u.ovClear); delete u.ovClear; m.needsUpdate = true; n++; } } });
    return n; }
  const warmed = new WeakSet(); let warmT = 0, warming = null, clearT = 0;
  async function warm(first = false) { const tW = performance.now(); try { return await warm0(first); } finally { loadLog.push({ path: first ? '(first shader compile and texture upload of every room)' : '(later compile)', parseMs: Math.round(performance.now() - tW), at: Math.round(tW) }); } }
  async function warm0(first = false) {
    if (new URLSearchParams(location.search).has('nowarm')) return;      // for A/B runs (tools/perf_probe.py)
    // A room's lamps are hidden with the room's things, and the number of lamps shining is part of every lit shader: compile once for
    // each set of rooms that can be in view, as the walk will show them; where the pool is in view, also as its mirror draws them (into
    // a picture of its own: no tone mapping, linear color, so shaders of their own). Each set is shown only for the synchronous part of
    // the compile and put back before anything is drawn; the waiting for the compiles happens afterwards.
    clearCost(); const was = viewRoom, side = new THREE.WebGLRenderTarget(4, 4), waits = [];
    // three's own compileAsync throws from a timer (and never settles) when a material is disposed while it waits, as when a patient
    // is changed: so compile() here, and wait for the programs with a guard and a time limit of our own
    const ready = (mats) => new Promise((res) => { const t0 = performance.now(); (function check() { for (const m of mats) { const p = renderer.properties.get(m).currentProgram; if (!p || p.isReady()) mats.delete(m); } if (!mats.size || performance.now() - t0 > 6000) res(); else setTimeout(check, 10); })(); });
    const compile = (rt) => { const cur = renderer.getRenderTarget(); renderer.setRenderTarget(rt); try { waits.push(ready(renderer.compile(scene, camera))); } finally { renderer.setRenderTarget(cur); } };
    const restore = () => { if (was) showFor(was); else { viewRoom = null; for (const q of placed) q.root.visible = true; } };
    // After loading, only what was placed since the last warm-up is compiled, and only for the sets of rooms it can be seen from:
    // compiling the whole building for every set again took 430 ms in one frame when a case began (EMULATED phone, CPU 4x slower).
    const news = first ? [] : [...fresh].filter((root) => root.parent && placed.some((q) => q.root === root)); fresh.clear(); let lit = false; for (const root of news) root.traverse((o) => { if (o.isLight) lit = true; });
    const only = !first && news.length && !lit && !NOINCR ? new Set(news.map((root) => placed.find((q) => q.root === root).room)) : null;
    const compileNew = (rt) => { const cur = renderer.getRenderTarget(); renderer.setRenderTarget(rt); try { for (const root of news) waits.push(ready(renderer.compile(root, camera, scene))); } finally { renderer.setRenderTarget(cur); } };
    try { for (const r of Object.keys(SEES)) { if (only && !SEES[r].some((x) => only.has(x))) continue; showFor(r); (only ? compileNew : compile)(null); if (water.mesh.isReflector && SEES[r].includes('forecourt')) (only ? compileNew : compile)(side); } } catch (e) { console.warn('warm-up compile', e); } finally { restore(); }
    await Promise.all(waits);
    // While loading only: one draw of everything, culling off, behind the veil, so every mesh's buffers are on the graphics card and
    // the driver has built its pipeline for each shader as drawn to the screen before the walk starts.
    if (first) { const culled = []; try { viewRoom = null; for (const q of placed) q.root.visible = true; scene.traverse((o) => { if ((o.isMesh || o.isLine || o.isPoints) && o.frustumCulled) { o.frustumCulled = false; culled.push(o); } }); renderer.render(scene, camera); }
      catch (e) { console.warn('warm-up draw', e); } finally { for (const o of culled) o.frustumCulled = true; restore(); } }
    side.dispose();
    const tex = []; scene.traverse((o) => { if (!o.material) return; for (const m of [].concat(o.material)) for (const v of Object.values(m)) if (v && v.isTexture && !v.isRenderTargetTexture && !warmed.has(v) && v.image) { warmed.add(v); tex.push(v); } });
    for (let i = 0; i < tex.length;) { const t0 = performance.now(); while (i < tex.length && performance.now() - t0 < 8) renderer.initTexture(tex[i++]); if (i < tex.length) await new Promise((r) => setTimeout(r, 0)); }      // in short slices, so the page keeps answering
  }
  const warmSoon = () => { if (!warming) return; clearTimeout(warmT); warmT = setTimeout(() => { warming = warming.then(() => warm(false)); }, 600); };

  // ------------------------------------------------------------------ frame
  const clock = new THREE.Clock(); let running = false, xrOn = false, raf = 0, exposure = EXPOSURE, saveT = 0, frame = 0; const times = []; let lastRoom = null, pulseT = 0;
  const head = new THREE.Vector3(), want = new THREE.Vector3(), dir = new THREE.Vector3(), tmpV = new THREE.Vector3();
  function step(dt) {
    // --- move
    let ix = 0, iz = 0; if (enabled && !cam.glide && !xrOn) { if (keys.has('w') || keys.has('arrowup')) iz += 1; if (keys.has('s') || keys.has('arrowdown')) iz -= 1; if (keys.has('a') || keys.has('arrowleft')) ix -= 1; if (keys.has('d') || keys.has('arrowright')) ix += 1; { const k = thumbCurve(stick.x, stick.y, 1.35); ix += stick.x * k; iz -= stick.y * k; }
      const gp = pad(); ix += gp.lx; iz -= gp.ly; if (gp.lx || gp.ly) moveTo = null;
      const turn = (keys.has('q') ? 1 : 0) - (keys.has('r') ? 1 : 0); if (turn) cam.yaw += turn * 2.1 * dt;      /* W/S or up/down walk, A/D or left/right step sideways, the mouse (or the right stick) looks; Q turns left and R turns right */
      const lk = thumbCurve(look.x, look.y, 1), rx = look.x * lk + gp.rx, ry = look.y * lk + gp.ry; if (rx || ry) { const mag = Math.min(1, Math.hypot(rx, ry)), gain = mag * mag / Math.max(mag, 1e-4) * (touch ? 2.0 : 2.4) * prefs.sens * dt; cam.yaw -= rx * gain; cam.pitch = THREE.MathUtils.clamp(cam.pitch - ry * gain * 0.75, -1.25, 0.9); } }      /* a stick is a turning speed, not a position: the further you push, the faster the view goes round */
    let wx = 0, wz = 0, top = keys.has('shift') ? 1.15 : 2.05;
    if (ix || iz) { const m = Math.min(1, Math.hypot(ix, iz)), a = Math.atan2(ix, iz), f = cam.yaw - a; wx = Math.sin(f) * m; wz = Math.cos(f) * m; }
    else if (moveTo && enabled) { const dx = moveTo.x - P.x, dz = moveTo.z - P.z, d = Math.hypot(dx, dz); moveTo.t += dt; if (d < 0.12 || moveTo.t > 14) { const s = moveTo.then; moveTo = null; if (s && d < 0.5) use(s); } else { const m = Math.min(1, d / 0.7 + 0.25); wx = dx / d * m; wz = dz / d * m; } }
    const acc = Math.min(1, dt * (wx || wz ? 7.5 : 16)); P.vx += (wx * top - P.vx) * acc; P.vz += (wz * top - P.vz) * acc;      /* let go and you stop within a step (it coasted about 0.3 m: 'you slide') */
    const ox = P.x, oz = P.z; let [nx, nz] = collide(P.x + P.vx * dt, P.z + P.vz * dt, RADIUS, P.x, P.z); nx = THREE.MathUtils.clamp(nx, L.bounds[0] + 1, L.bounds[2] - 1); nz = THREE.MathUtils.clamp(nz, L.bounds[1] + 1, L.bounds[3] - 1); P.x = nx; P.z = nz;
    P.speed = Math.hypot(P.x - ox, P.z - oz) / Math.max(dt, 1e-4); if (moveTo && P.speed < 0.15 && moveTo.t > 0.6) { moveTo.stuck = (moveTo.stuck || 0) + dt; if (moveTo.stuck > 0.5) moveTo = null; }
    const first = eyes(); if (first && !cam.glide) P.yaw = cam.yaw; else if (P.speed > 0.2) { let d = Math.atan2(P.x - ox, P.z - oz) - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, dt * 10); }      /* through your own eyes the body faces where you look, so stepping back or sideways never turns you round */
    P.room = roomAt(P.x, 1, P.z, 0.25); if (P.room === 'outside') P.room = lastRoom || 'forecourt';
    if (P.room !== lastRoom) { lastRoom = P.room; applyEnv(); sound.room(P.room, rooms.find((r) => r.name === P.room)?.floor); api.onRoom && api.onRoom(P.room); }
    // --- the person
    const pr = walker.person; if (pr) { pr.root.position.set(P.x, 0, P.z); pr.root.rotation.y = P.yaw; pr.update(dt, P.speed); lightAt(walker.light, tmpV.set(P.x, 1.1, P.z), P.room, Math.min(1, dt * 5)); { const c0 = walker.light.sh.value[0]; c0.x = Math.max(c0.x, 0.11); c0.y = Math.max(c0.y, 0.11); c0.z = Math.max(c0.z, 0.115); }   /* your own figure never falls to a silhouette */ pr.root.visible = !hideWalker && !xrOn && (cam.cur > 0.55 || !!cam.glide); }
    blob.position.x = P.x; blob.position.z = P.z; blob.visible = !hideWalker && !xrOn && (!pr || pr.root.visible);
    // --- the camera
    if (xrOn) { const g = cam.glide; if (g && !g.hold) { const d = g.done; g.hold = true; g.done = null; d && d(); } }      /* in an XR session the headset places the camera (js/xr.js): nothing here moves it, and a glide ends at once */
    else if (cam.glide && !cam.glide.hold) { const g = cam.glide; g.t = Math.min(1, g.t + dt / g.dur); const k = g.t * g.t * (3 - 2 * g.t); camera.position.lerpVectors(g.p0, g.p1, k); camera.quaternion.slerpQuaternions(g.q0, g.q1, k); camera.fov = g.f0 + (g.f1 - g.f0) * k; camera.updateProjectionMatrix(); if (g.t >= 1) { const d = g.done; g.hold = true; g.done = null; d && d(); } }
    else if (!cam.glide) {
      const eye = (pr ? pr.height : 1.74) - 0.14; head.set(P.x, eye, P.z); dir.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
      let d = first ? 0 : Math.max(cam.dist, 1.2); if (first) { const lean = THREE.MathUtils.clamp((-cam.pitch - 0.35) / 0.7, 0, 1) * 0.3; head.x += Math.sin(cam.yaw) * lean; head.z += Math.cos(cam.yaw) * lean; head.y -= lean * 0.3; }      /* looking down at something close, you lean over it */
      if (d > 0.5) { const sh = Math.min(0.55, 0.2 * cam.cur); head.x += Math.cos(cam.yaw) * -sh; head.z += Math.sin(cam.yaw) * sh; head.y += 0.02;      /* the walker stands left of center, so the way ahead stays in view */ const room = rooms.find((r) => r.name === P.room), ceil = (room && room.h ? room.h : 30) - 0.25;
        for (let s = 0.3; s <= cam.dist; s += 0.12) { want.copy(head).addScaledVector(dir, -s); if (blocked(want.x, want.y, want.z) || want.y > ceil || want.y < 0.25 || roomAt(want.x, want.y, want.z, 0.1) === 'outside') { d = Math.max(0.3, s - 0.22); break; } } }
      cam.cur += (d - cam.cur) * Math.min(1, dt * (d < cam.cur ? 16 : 5)); camera.position.copy(head).addScaledVector(dir, -cam.cur); camera.lookAt(tmpV.copy(head).addScaledVector(dir, 4));
      { const want = prefs.fov + (api.fovBias || 0); if (Math.abs(camera.fov - want) > 0.01) { camera.fov += (want - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); } }      /* api.fovBias: degrees a task may widen the view by while it is shown (js/handshow.js, upright phones) */
    }
    // --- what can be opened from here
    near = null; if (enabled && !cam.glide) { let best = 2.3; for (const s of stations) { if (s.room !== P.room && !(s.room === 'court' && P.room === 'court')) continue; const d = s.pos.distanceTo(tmpV.set(P.x, 0, P.z)); if (d < best) { best = d; near = s; } } }
    if (els.prompt) { els.prompt.classList.toggle('on', !!near); if (near && els.prompt.dataset.key !== near.key) { els.prompt.dataset.key = near.key; els.prompt.innerHTML = `<kbd>${touch ? 'Tap' : 'E'}</kbd><span>${near.label}</span>`; } }
    pulseT += dt; for (const s of stations) { const on = invited === s.key; s.pulse.material.opacity += ((on ? (prefs.motion ? 0.55 + 0.35 * Math.sin(pulseT * 2.2) : 0.8) : 0) - s.pulse.material.opacity) * Math.min(1, dt * 4); s.pulse.visible = s.pulse.material.opacity > 0.01; if (on && prefs.motion) s.pulse.scale.setScalar(1 + 0.05 * Math.sin(pulseT * 2.2)); }
    // --- exposure follows the room, slowly, the way eyes do
    const er = rooms.find((r) => r.name === (cam.glide ? roomAt(camera.position.x, camera.position.y, camera.position.z, 0.3) : P.room)); exposure += (EXPOSURE * (er ? er.exposure : 1) - exposure) * Math.min(1, dt * 1.6); renderer.toneMappingExposure = exposure * xrExposure;
    { const vr = roomAt(camera.position.x, camera.position.y, camera.position.z, 0.3); if (vr !== viewRoom) showFor(vr); cullCourt(); }
    clearT += dt; if (clearT > 1.5) { clearT = 0; if (clearCost()) warmSoon(); }      /* a part made after loading (a syringe drawn up) is found within a second and a half */
    water.time.value += dt; sound.listen({ x: P.x, z: P.z, room: P.room, pool: L.pool, dt }); api.onFrame && api.onFrame(dt);
    saveT += dt; if (saveT > 4 && enabled) { saveT = 0; state.game.pos = { x: +P.x.toFixed(2), z: +P.z.toFixed(2), yaw: +P.yaw.toFixed(2) }; }
  }
  function loop(time, xrFrame) { if (!running) return; if (!xrOn) raf = requestAnimationFrame(loop); const t = performance.now(), dt = Math.min(clock.getDelta(), 0.05); const pf = xrOn ? api.perfSplit : null; if (xrOn && api.onXRFrame) api.onXRFrame(dt, xrFrame); const t1 = pf ? performance.now() : 0;      /* XR: the session calls this (xrLoop below), and js/xr.js reads the head and the hands before anything moves */ step(dt); const t2 = pf ? performance.now() : 0; if (!api.covered) renderer.render(scene, camera); frame++; if (pf) { const t3 = performance.now(); pf.n++; pf.xr += t1 - t; pf.step += t2 - t1; pf.render += t3 - t2; }      /* where a headset frame's time goes (js/xr_diag.js writes it to the log each second) */      /* covered: a full-screen view is over the room (js/monitor_big.js); the room keeps running but is not drawn */ times.push(performance.now() - t); if (times.length > 240) times.shift();
    if (prefs.diag && els.diag && frame % 20 === 0) { const s = api.stats(); els.diag.textContent = `${s.fps} fps · ${s.cpuMs} ms cpu · ${s.calls} calls · ${(s.tris / 1000).toFixed(0)}k tris · ${renderer.domElement.width}×${renderer.domElement.height}`; } }
  let fpsT = performance.now(), fpsN = 0, fps = 0; const fpsTick = () => { fpsN++; const n = performance.now(); if (n - fpsT > 1000) { fps = Math.round(fpsN * 1000 / (n - fpsT)); fpsN = 0; fpsT = n; } };
  const VIEWS = {    // fixed camera positions for review screenshots: [eye, look, fov]
    arrival: [[1.1, 1.62, 13.4], [-0.3, 2.3, 0], 60], atrium: [[-2.6, 1.62, -4.6], [0.2, 1.5, -9.9], 50], court: [[2.4, 1.62, -2.2], [-1.2, 2.6, -19], 66], gallery: [[0.9, 1.55, -26.3], [-0.2, 1.4, -28.6], 44],
    regional: [[-5.7, 1.6, -17.5], [-9.2, 1.0, -13.4], 60], bay: [[-7.6, 1.6, -15.6], [-9.3, 1.05, -13.0], 48], oranes: [[9.55, 1.55, -18.7], [7.6, 1.08, -17.3], 46], oreast: [[11.2, 1.62, -13.4], [7.6, 1.1, -16.9], 62], preop: [[-5.6, 1.62, -6.1], [-9.6, 1.0, -7.4], 62], preop2: [[-9.9, 1.6, -5.0], [-6.6, 0.9, -8.6], 60], pool: [[-0.8, 1.62, 12.9], [-5.6, 0.0, 8.4], 62], or: [[5.75, 1.62, -13.75], [9.0, 1.05, -16.3], 66], orwork: [[8.55, 1.6, -18.25], [8.75, 0.95, -15.2], 62], studio: [[5.8, 1.6, -3.8], [8.6, 1.25, -8.3], 62], collection: [[7.6, 1.5, -6.6], [7.6, 1.3, -8.4], 50], portal: [[0.3, 1.62, -17.6], [0, 1.6, -26], 55] };
  // hover: a mesh list in api.hoverTargets and a callback api.onHover(intersections) (js/exhibits.js); api.tooltip(text) shows a small label at the pointer
  const tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl); let tipX = 0, tipY = 0, hoverAt = 0; const hoverRay = new THREE.Raycaster();
  const hoverPick = (cx, cy) => { if (!api.hoverTargets || !api.hoverTargets.length) return []; const r = el.getBoundingClientRect(); hoverRay.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1), camera); return hoverRay.intersectObjects(api.hoverTargets, false); };
  el.addEventListener('pointermove', (e) => { tipX = e.clientX; tipY = e.clientY; if (tipEl.classList.contains('on')) { tipEl.style.left = tipX + 'px'; tipEl.style.top = tipY + 'px'; } if (drag || locked || !api.onHover || e.buttons) return; if (hoverAt) return; hoverAt = requestAnimationFrame(() => { hoverAt = 0; if (!drag && !locked && api.onHover) api.onHover(hoverPick(tipX, tipY)); }); });      /* at most once a frame, always with the latest pointer position */
  el.addEventListener('pointerleave', () => { api.tooltip(null); api.onHover && api.onHover([]); });
  const api = {
    renderer, scene, camera, level: L, loadLog, prefs, place, move, unplace, solid, unsolid, free, nearestFree, actors, loadModel, lightAt, newLight, patchDynamic, setScreen, signs, roomAt, stations, P, boxes, dynMats, captureRooms,
    /** For checks: is the court being left undrawn from here, and does drawing it change a single pixel of this view? Draws the
     *  view twice into a picture of its own (as it is, then with the court's things shown) and counts the pixels that differ. */
    courtCull() { const W = renderer.domElement.width, H = renderer.domElement.height, rt = new THREE.WebGLRenderTarget(W, H), a = new Uint8Array(W * H * 4), b = new Uint8Array(W * H * 4), hid = courtSeen ? [] : placed.filter((q) => q.room === 'court' && !q.lit && !q.root.visible), cur = renderer.getRenderTarget();
      try { renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.readRenderTargetPixels(rt, 0, 0, W, H, a); for (const q of hid) q.root.visible = true; renderer.render(scene, camera); renderer.readRenderTargetPixels(rt, 0, 0, W, H, b); }
      finally { for (const q of hid) q.root.visible = false; renderer.setRenderTarget(cur); rt.dispose(); }
      let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 2 || Math.abs(a[i + 1] - b[i + 1]) > 2 || Math.abs(a[i + 2] - b[i + 2]) > 2) n++; return { culled: !courtSeen, hiddenRoots: hid.length, pixels: W * H, differ: n }; },
    perfSplit: { n: 0, xr: 0, step: 0, render: 0, kits: {} },
    covered: false, thumbCurve: (x, y, p = 1.35) => thumbCurve(x, y, p),
    get cam() { return cam; }, get enabled() { return enabled; }, get locked() { return locked; }, get firstPerson() { return eyes(); }, onRoom: null, onFrame: null,
    /** Called when a movement key is pressed while a panel holds the camera (js/places.js closes the panel). */
    onWalkAway: null,
    /** Called with a click on the picture (the pointer event, or null when the mouse is captured and the center of the view is meant). Return true to keep the click. */
    onPick: null,
    /** Meshes the pointer can hover, the callback that gets their hits, and the tooltip itself (text, or null to hide). */
    hoverTargets: null, onHover: null, hoverPick, tooltip(text) { if (text) { tipEl.textContent = text; tipEl.style.left = tipX + 'px'; tipEl.style.top = tipY + 'px'; tipEl.classList.add('on'); } else tipEl.classList.remove('on'); },
    /** Called when a button goes down on the picture; return true to take the press (a knob, a plunger). grabbing() says whether one is still held. */
    onGrab: null, grabbing: null,
    /** Tell the camera what part of the screen a panel covers, so that what you look at sits in the middle of the rest. */
    get insets() { return { ...inset }; },
    inset(l = 0, t = 0, r = 0, b = 0) { if (inset.l === l && inset.t === t && inset.r === r && inset.b === b) return; Object.assign(inset, { l, t, r, b }); size(); },
    /** Stand at the free spot nearest (x, z) and look at a point, through your own eyes, keeping control: a place to work from, not a held camera. */
    standLook(x, z, target, { reach = 1.6 } = {}) { const [fx, fz] = nearestFree(x, z, RADIUS, reach), eyeY = (walker.person ? walker.person.height : 1.74) - 0.14, dx = target[0] - fx, dz = target[2] - fz; P.x = fx; P.z = fz; P.vx = P.vz = 0; cam.glide = null; cam.yaw = P.yaw = Math.atan2(dx, dz); cam.pitch = THREE.MathUtils.clamp(Math.atan2(target[1] - eyeY, Math.max(0.05, Math.hypot(dx, dz) - 0.2)), -1.25, 0.9); lastRoom = null; enabled = true; hideWalker = false; moveTo = null; return [fx, fz]; },
    /** The floor map of solid things and the building's boxes over a rectangle, as a picture (for checks and for looking at what stops you). */
    solidMap(x0, z0, x1, z1, scale = 100) { const c = document.createElement('canvas'), w = c.width = Math.round((x1 - x0) * scale), h = c.height = Math.round((z1 - z0) * scale), g = c.getContext('2d'); g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#b9b2a4'; for (const q of cols) g.fillRect((q[0] - x0) * scale, (q[1] - z0) * scale, (q[2] - q[0]) * scale, (q[3] - q[1]) * scale);
      g.fillStyle = '#1d2a33'; for (let k = Math.max(0, Math.floor((z0 - gz0) / CELL)); k < Math.min(gh, Math.ceil((z1 - gz0) / CELL)); k++) for (let i = Math.max(0, Math.floor((x0 - gx0) / CELL)); i < Math.min(gw, Math.ceil((x1 - gx0) / CELL)); i++) if (occ[k * gw + i]) g.fillRect((gx0 + i * CELL - x0) * scale, (gz0 + k * CELL - z0) * scale, CELL * scale + 0.5, CELL * scale + 0.5);
      g.fillStyle = 'rgba(255,90,60,.28)'; const st = 0.08; for (let z = z0 + st / 2; z < z1; z += st) for (let x = x0 + st / 2; x < x1; x += st) if (push(x, z, RADIUS)) g.fillRect((x - st / 2 - x0) * scale, (z - st / 2 - z0) * scale, st * scale, st * scale);      /* where your center cannot be */
      g.fillStyle = '#ff5a3c'; g.beginPath(); g.arc((P.x - x0) * scale, (P.z - z0) * scale, RADIUS * scale, 0, 7); g.fill(); return c; },
    async start() { await setPerson(state.character || { person: 'tunic', colour: 'ceil' }); captureRooms(); },
    /** Compile every shader and upload every texture in the level now (called while the loading veil is up); later arrivals are warmed in the background. */
    warm() { warming = (warming || Promise.resolve()).then(() => propsIn).then(() => warm(true)); return warming; }, shadows,
    setPerson, invite(key) { invited = key; },
    /** Register something that lights itself (a rigged person): it is shown and hidden with its room and takes that room's reflections. */
    adopt(root, room, mats) { for (const m of mats) { m.userData.room = room; m.userData.envI = 0.35; dynMats.push(m); } placed.push({ root, room }); applyEnv(); warmSoon(); }, addCollider(c) { cols.push(c); L.colliders.push(c); }, get room() { return P.room; }, water,
    /** For js/xr.js only. While an XR session runs, the session's own frame callback drives this loop (a headset stops the page's
     *  requestAnimationFrame), walking input is ignored and the camera is left to the headset. Off: everything as before. */
    xrLoop(on) { on = !!on; if (on === xrOn) return; xrOn = on; if (on) { cancelAnimationFrame(raf); moveTo = null; keys.clear(); renderer.setAnimationLoop(loop); } else { renderer.setAnimationLoop(null); camera.fov = prefs.fov; camera.scale.set(1, 1, 1); size(); if (running) loop(); } },
    get xrOn() { return xrOn; }, onXRFrame: null, arch: { statics, ground, placed }, get eyeHeight() { return (walker.person ? walker.person.height : 1.74) - 0.14; },
    resume() { if (running) return; running = true; clock.getDelta(); const tick = () => { if (!running) return; fpsTick(); requestAnimationFrame(tick); }; tick(); loop(); },
    pause() { running = false; cancelAnimationFrame(raf); sound.quiet(); }, keep() { state.game.pos = { x: +P.x.toFixed(2), z: +P.z.toFixed(2), yaw: +P.yaw.toFixed(2) }; },
    /** Give the walker back control after a station closes. */
    release() { const held = !!cam.glide; cam.glide = null; if (held) { cam.yaw = P.yaw; cam.pitch = -0.1; } enabled = true; hideWalker = false; },      // after a held view the eyes go back to where the body faces; otherwise they stay where you were looking
    hold() { enabled = false; },
    /** Stand at a station without walking there (direct study, returning users). */
    teleport(key, facing = true) { const s = stations.find((q) => q.key === key); if (!s) return; P.x = s.pos.x; P.z = s.pos.z; if (facing) { P.yaw = Math.atan2(s.look[0] - s.pos.x, s.look[2] - s.pos.z); cam.yaw = P.yaw; } P.vx = P.vz = 0; lastRoom = null; },
    open(key) { const s = stations.find((q) => q.key === key); if (s) { api.teleport(key); use(s); } },
    /** Put the walker somewhere and face a point (the operating room's working position). */
    standAt(x, z, lookX, lookZ, pitch = -0.12) { P.x = x; P.z = z; P.vx = P.vz = 0; P.yaw = Math.atan2(lookX - x, lookZ - z); cam.glide = null; cam.yaw = P.yaw; cam.pitch = pitch; lastRoom = null; enabled = true; hideWalker = false; },
    /** Hold the camera on one thing (the patient's face, the monitor) while you work; release() or standAt() gives the walker back. */
    view(eye, look, fov = 50, seconds = 0.5) { enabled = false; hideWalker = true; moveTo = null; keys.clear(); glideTo(new THREE.Vector3(...eye), new THREE.Vector3(...look), fov, prefs.motion ? seconds : 0, null); },
    /** A fixed view for screenshots and deterministic capture; `person` places the walker in shot or hides it. */
    bookmark(name, { person = null } = {}) { const v = VIEWS[name]; if (!v) return false; enabled = false; hideWalker = !person; if (person) { P.x = person[0]; P.z = person[1]; P.yaw = person[2] || 0; }
      camera.position.set(...v[0]); camera.lookAt(new THREE.Vector3(...v[1])); camera.fov = v[2]; camera.updateProjectionMatrix(); cam.glide = { hold: true }; const r = rooms.find((q) => q.name === roomAt(v[0][0], v[0][1], v[0][2], 0.3)); exposure = EXPOSURE * (r ? r.exposure : 1); return true; },
    views: Object.keys(VIEWS),
    /** js/xr_perf.js: for the length of an XR session, transmissive glass is drawn blended (clearCost); put back when it ends. Returns how many materials changed. */
    /** js/xr_perf.js: in AR, where an additive or see-through display cannot draw black, things that move get more ambient light (amb times the probes') and the picture a little more exposure; 1, 1 puts it back. */
    xrLift(amb = 1, exposure = 1) { AMB.value = amb; xrExposure = exposure; },
    setXRCheap(v) { v = !!v; if (v === xrCheap) return 0; xrCheap = v; const n = clearCost(); if (n) warmSoon(); return n; },
    setPref(k, v) { prefs[k] = v; if (k === 'view') cam.dist = v === 'first' ? 0 : 3.3; if (k === 'quality') { clearCost(); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q().dpr)); sun.shadow.mapSize.set(Q().shadow, Q().shadow); sun.shadow.map && sun.shadow.map.dispose(); sun.shadow.map = null; size(); } if (k === 'diag' && els.diag) els.diag.hidden = !v; },
    stats() { const s = [...times].sort((a, b) => a - b), q = (p) => s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : 0; return { fps, cpuMs: q(0.5), cpuP95: q(0.95), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, loadMs: Math.round(api.loadMs), bytes: bytes.n, pixels: [renderer.domElement.width, renderer.domElement.height], quality: prefs.quality }; },
    toast(html, seconds = 5) { if (!els.toast) return; els.toast.innerHTML = html; els.toast.classList.add('on'); clearTimeout(api._tt); api._tt = setTimeout(() => els.toast.classList.remove('on'), seconds * 1000); },
    dispose() { api.pause(); ro.disconnect(); removeEventListener('keydown', onKey); removeEventListener('keyup', onKey); renderer.dispose(); renderer.domElement.remove(); },
  };
  api.loadMs = performance.now() - t0; onProgress('Ready', 1);
  return api;
}
