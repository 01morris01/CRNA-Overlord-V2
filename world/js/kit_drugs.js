/** Drugs by hand: the labeled syringes on the worktop, the IV port on the patient, and the plunger.
 *
 *  Reach for a syringe (it is lifted into your hand and the chip says what it holds), carry it to the IV port at the patient's
 *  right antecubital fossa (the chart's 20 g catheter), click the port to connect it (a Luer connection: the syringe seats on the
 *  valve and the tip turns green), then press and hold the plunger. While you hold, the plunger moves at a steady hand speed
 *  and what has left the syringe is handed to the case in small parts through the case's own C.push, so the record holds every
 *  part with its time; let go and nothing more is given. Press again and only the new part is given. Take the syringe off the
 *  port (click it), and X puts it back on the tray; an empty syringe is discarded when it comes off.
 *
 *  The step list's "give" button and typed orders still work: the syringe then shows where the record says it is.
 *  Models: assets/models/airway/syringe_{3,5,10,20}ml.glb, vial_20r.glb and iv_port.glb (sources in assets/models/airway/SOURCES.md).
 *  A syringe of a size with no model (1, 30, 60 mL) is a plain stand-in drawn here, at real sizes, and its tip says "stand-in".
 *
 *  What the syringe shows is the record. The plunger's stopper stands at the printed line for the volume left: the model's own
 *  travel per mL (from its inside diameter) times (drawn volume - given volume), where "given" is exactly what has been
 *  handed to the case (C.push) plus what is pending for the next hand-over (at most FLUSH_S seconds of pushing). read(id)
 *  returns both sides for checks. The label carries the drug's name, its concentration with units and the drawn volume.
 *  The valve of the IV line is one rigid piece on a flexible line: when your hands take it (js/handshow.js) it comes up off
 *  the arm and the line is redrawn to it; otherwise it lies where the model has it.
 *  Drawing up by hand (js/drug_bench.js): empty syringes lie on a bench beside the machine ("blanks": records that are not in the case's
 *  C.syringes yet). The first 0.1 mL drawn from a vial turns a blank into a real record (commit(): the same shape C.draw makes, with the
 *  volume and mg = volume x the formulary's concentration), and from then on the syringe is the same kind of row as one drawn in the
 *  flat Drugs tab: the same take, port and push path above. A syringe nobody has labelled says so (record.unlabelled) and its readout
 *  does not name the drug; the engine still gets what is actually in it.
 *  Not modeled: dead space in the port and line (a flush is not needed for the drug to count), the speed of the push changing the
 *  drug's effect (the engine takes each part as a bolus).
 */
import * as THREE from 'three';
import { DRUG_CLASS, fmtDose } from './cases.js';
import { bodySites } from './body.js';
import { mountHandShow } from './handshow.js';
import { mountBench } from './drug_bench.js';
import { pushSeconds } from './push_time.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ID_MM = { 3: 8.66, 5: 12.07, 10: 14.43, 20: 19.13 };      // inside diameter of common US Luer-lock syringes (BD), mm
const PUSH_HAND_MAX_ML_S = 20;      // a tracked thumb moving the plunger in: the most it is credited with a second (ENGINEERING ASSUMPTION, not a clinical number; 11 Dec 2026)
const PUSH_ML_PER_S = 0.5;                                        // a steady hand push; held to this so a 20 mL propofol syringe takes 40 s
const FLUSH_S = 0.25;                                             // parts reach the case this often while the plunger moves

export async function mountDrugs({ world, hands }) {
  const load = async (p) => { try { return await world.loadModel(p); } catch (e) { return null; } };
  const [g3, g5, g10, g20, gPort, gVial] = await Promise.all(['syringe_3ml', 'syringe_5ml', 'syringe_10ml', 'syringe_20ml', 'iv_port', 'vial_20r'].map((n) => load(`models/airway/${n}.glb`)));
  const MODEL = { 3: g3, 5: g5, 10: g10, 20: g20 }, extras = (g, key) => { try { let o = null; g.scene.traverse((q) => { if (!o && q.userData && q.userData[key]) o = q.userData[key]; }); return o ? (typeof o === 'string' ? JSON.parse(o) : o) : null; } catch { return null; } };
  const VIAL_INFO = gVial ? extras(gVial, 'vial') || {} : null, PORT_INFO = gPort ? extras(gPort, 'iv_port') || {} : {};
  // The simplified copies are made while the page is idle after loading (one part every 200 ms), not in the frames after "Enter XR" (8 Dec 2026): the simplifier module and each part's simplified geometry are ready when a session starts.
  setTimeout(async function preload() { try { if (!SIMP && !simpTried) await loadSimplify(); if (!SIMP) return; const todo = []; for (const m of [g3, g5, g10, g20]) if (m) m.scene.traverse((o) => { if (o.isMesh && o.geometry && trisOf(o.geometry) > LOD_MIN_TRIS) todo.push(o.geometry); }); if (gVial) gVial.scene.traverse((o) => { if (o.isMesh && o.geometry && trisOf(o.geometry) > VIAL_MIN_TRIS) todo.push(o.geometry); });
    const next = () => { const g = todo.shift(); if (!g) return; lodGeometry(g); setTimeout(next, 200); }; next(); } catch (e) { /* the frames after entry will do it */ } }, 6000);
  const show = await mountHandShow({ world, hands }).catch((e) => { console.warn('hands: not shown', e); return null; });      // the picture of your own hands on this one task (js/handshow.js); the kit works the same without it
  let ctx = null, C = null, P = null, bench = null, blanks = [], rg = null, rows = new Map(), port = null, portThing = null, onPort = null, pushing = null, flushT = 0, siteCache = null, line = null;

  // ---------------------------------------------------------------- a syringe you can see: barrel, plunger, tip, label
  function label(s) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d'), col = (DRUG_CLASS[s.cls] || DRUG_CLASS.other || ['', '#ffffff'])[1];
    g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, 512, 160); g.fillStyle = col; g.fillRect(0, 0, 512, 34); if (s.cls === 'relaxant') { g.fillStyle = '#fbfbf7'; g.font = '700 24px sans-serif'; g.fillText('WARNING: PARALYZING AGENT', 14, 26); }
    g.fillStyle = '#111'; g.font = '700 48px sans-serif'; g.fillText(s.drug.toUpperCase(), 14, 88); g.font = '500 30px sans-serif';
    g.fillText(labelText(s).line, 14, 132);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  /** The words on a syringe's label: the drug, and its concentration with units and the drawn volume (or the whole dose when the shelf states no concentration). */
  function labelText(s) { const u = s.unit === 'mcg' ? 'mcg' : s.unit === 'g' ? 'g' : 'mg', per = s.mgPerMl ? (s.unit === 'mcg' ? s.mgPerMl * 1000 : s.unit === 'g' ? s.mgPerMl / 1000 : s.mgPerMl) : null, conc = per != null ? `${+per.toFixed(3)} ${u}/mL` : null, vol = s.volMl ? `${+s.volMl.toFixed(1)} mL` : null;
    return { drug: s.drug, conc, vol, line: `${conc || fmtDose(s.totalMg, s.unit)}  ·  ${vol || ''}` }; }
  function standIn(s) {      // barrel axis +z, tip at +z; plunger slides toward +z as it is pushed
    const size = s.syringeMl || 10, r = (ID_MM[size] || 14.4) / 2000, len = (s.syringeMl || 10) * 1e-6 / (Math.PI * r * r), wall = 0.0009, g = new THREE.Group();
    const clear = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, transmission: 0.9, thickness: 0.002, ior: 1.49, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.45 }), rubber = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.6 });
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(r + wall, r + wall, len, 28, 1, true), clear); barrel.rotation.x = Math.PI / 2; barrel.name = 'barrel';
    const flange = new THREE.Mesh(new THREE.BoxGeometry(r * 4.6, 0.0016, r * 1.9), white); flange.position.z = -len / 2; flange.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.003, 0.011, 16), white); tip.rotation.x = Math.PI / 2; tip.position.z = len / 2 + 0.0055; tip.name = 'tip';
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.008, 20, 1, true), white); collar.rotation.x = Math.PI / 2; collar.position.z = len / 2 + 0.004;
    const plunger = new THREE.Group(); plunger.name = 'plunger'; const stopper = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.006, 24), rubber), rod = new THREE.Mesh(new THREE.BoxGeometry(r * 1.2, r * 1.2, len * 1.02), white), thumb = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.5, 0.0018, 24), white);
    stopper.rotation.x = Math.PI / 2; rod.position.z = -len / 2 - 0.003; thumb.rotation.x = Math.PI / 2; thumb.position.z = -len - 0.006; plunger.add(stopper, rod, thumb);
    const lab = new THREE.Mesh(new THREE.CylinderGeometry(r + wall * 1.6, r + wall * 1.6, len * 0.62, 28, 1, true, -0.2, Math.PI * 1.15), new THREE.MeshStandardMaterial({ map: label(s), roughness: 0.7, side: THREE.DoubleSide })); lab.rotation.x = Math.PI / 2; lab.rotation.y = Math.PI; lab.position.z = -len * 0.05; lab.name = 'label';
    g.add(barrel, flange, tip, collar, plunger, lab); return { g, plunger, len, standIn: true, travel: (ml) => len * (ml / size), perMl: len / size, capacity: size, info: null, z0: len / 2 - 0.003 };
  }
  function fromModel(s) {
    const src = MODEL[s.syringeMl || 10]; if (!src) return null; const g = src.scene.clone(true), plunger = g.getObjectByName('plunger'), tip = g.getObjectByName('tip'), lab = g.getObjectByName('label'); if (!plunger || !tip) return null;
    if (lab && lab.isMesh) { lab.material = lab.material.clone(); lab.material.map = label(s); lab.material.needsUpdate = true; }
    const size = s.syringeMl || 10, info = extras(src, 'syringe') || {}, perMl = info.travel_m_per_mL || 0.06 / size, cap = info.capacity_mL || size, z0 = plunger.position.z;      // the model's own scale: travel per mL from its inside diameter
    return { g, plunger, len: perMl * cap, standIn: false, travel: (ml) => perMl * ml, perMl, capacity: cap, info, z0 };
  }
  // ---------------------------------------------------------------- XR graduations (8 Dec 2026)
  // The syringe models carry a printed scale of their own: a 40-triangle strip on the barrel (material ink_scale_<n>ml) with a 1024-pixel texture of ticks and whole-mL numbers, the digits about 2.4 mm tall.
  // At 0.4 m that is 0.34 degrees: 7 pixels at the working guess of 20 pixels per degree (the XREAL Aura's ~1920 px per eye over a field of view not yet measured: the diagnostics panel's px/deg
  // is the real number). In a session the strip gets a generated texture instead, drawn on the SAME strip with the same zero and full-scale positions (zero at the stopper's front ring, full scale
  // capacity x travel_m_per_mL from the model's own metadata: uniform, nothing invented), at 30 px per mm along the barrel, digits 4.5 mm tall (0.64 degrees, 13 px at 0.4 m; 20 mL: 3.4 mm) and the ticks 0.25 mm.
  // Engineering assumptions (needs faculty review): the tick steps (3 mL: 0.1, 5 and 10 mL: 0.2, 20 mL: 1 mL), numbered each mL (each 2 mL on the 20), the zero at the front ring of the stopper.
  const BIG = new Map(), GRAD_PX_MM = 30;
  function bigScale(size, src) { if (BIG.has(size)) return BIG.get(size);
    let ink = null; src.scene.traverse((q) => { if (!ink && q.isMesh && q.material && /^ink_scale/.test(q.material.name)) ink = q; }); if (!ink) { BIG.set(size, null); return null; }
    const info = extras(src, 'syringe') || {}, perMl = info.travel_m_per_mL || 0.06 / size, cap = info.capacity_mL || size, p = ink.geometry.attributes.position, uv = ink.geometry.attributes.uv; let zTop = -1e9, zEnd = 1e9, x0 = 1e9, x1 = -1e9;
    for (let i = 0; i < p.count; i++) { zTop = Math.max(zTop, p.getZ(i)); zEnd = Math.min(zEnd, p.getZ(i)); x0 = Math.min(x0, p.getX(i)); x1 = Math.max(x1, p.getX(i)); }
    const L = zTop - zEnd, Wm = x1 - x0, W = Math.round(Wm * 1000 * GRAD_PX_MM), H = Math.round(L * 1000 * GRAD_PX_MM), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const minor = size === 3 ? 0.1 : size === 20 ? 1 : 0.2, labelEvery = size === 20 ? 2 : 1, digitMm = Math.min(4.5, 0.75 * labelEvery * perMl * 1000), fontPx = Math.round(digitMm * GRAD_PX_MM / 0.72);
    const yOf = (ml) => ((zTop - (0 - ml * perMl)) / L) * H;      // zero at z = 0 (the stopper's front ring when the plunger is fully in), full scale at -capacity x travel
    g.fillStyle = '#111'; g.textBaseline = 'middle'; g.font = `700 ${fontPx}px Arial, Helvetica, sans-serif`; const n = Math.round(cap / minor);
    for (let k = 0; k <= n; k++) { const ml = k * minor, y = yOf(ml), isLab = Math.abs(ml / labelEvery - Math.round(ml / labelEvery)) < 1e-6, isHalf = size === 3 && Math.abs(ml * 2 - Math.round(ml * 2)) < 1e-6, len = isLab ? 0.55 : isHalf ? 0.45 : 0.3, th = isLab ? 8 : 5;
      g.fillRect(W * 0.04, y - th / 2, W * len, th); if (isLab && ml > 0) g.fillText(String(Math.round(ml)), W * 0.04 + W * 0.55 + 6, y); }
    g.fillRect(W * 0.04, yOf(0) - 4, W * 0.55, 8); g.font = `700 ${Math.round(fontPx * 0.8)}px Arial, sans-serif`; g.fillText('0', W * 0.04 + W * 0.55 + 6, yOf(0) + fontPx * 0.0);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 8; const mat = ink.material.clone(); mat.map = tex; mat.needsUpdate = true;
    const rec = { canvas: c, mat, size, cap, perMl, minor, labelEvery, zTop, zEnd, L, H, yOf, vOf: (ml) => (zTop - (0 - ml * perMl)) / L, digitMm, pxMm: GRAD_PX_MM }; BIG.set(size, rec); return rec; }
  function gradeRow(row) { const xr = !!world.xrOn; if (row.grad === xr) return; row.grad = xr; if (row.v.standIn) return; const src = MODEL[row.v.capacity]; if (!src) return;
    row.g.traverse((o) => { if (!o.isMesh || !o.material || !/^ink_scale/.test((o.userData.inkOrig || o.material).name)) return; if (xr) { const r = bigScale(row.v.capacity, src); if (r) { o.userData.inkOrig = o.userData.inkOrig || o.material; o.material = r.mat; } } else if (o.userData.inkOrig) { o.material = o.userData.inkOrig; } }); }
  /** For checks: where the printed scale puts the stopper's front ring (the model's own zero, moved with the plunger), in mL, read from the strip's own geometry and the drawn layout. */
  function scaleReading(id) { const row = rows.get(id); if (!row || row.v.standIn) return null; const r = BIG.get(row.v.capacity); if (!r) return null;
    const ringZ = row.v.plunger.position.z, ringY = ((r.zTop - ringZ) / r.L) * r.H, W = r.canvas.width, d = r.canvas.getContext('2d').getImageData(Math.round(W * 0.1), 0, 1, r.H).data, ticks = []; let run = null;      // the ring's place on the strip from the strip's own geometry; the ticks read off the drawn pixels
    for (let y = 0; y < r.H; y++) { const on = d[y * 4 + 3] > 128; if (on && !run) run = [y, y]; else if (on) run[1] = y; else if (run) { ticks.push((run[0] + run[1]) / 2); run = null; } } if (run) ticks.push((run[0] + run[1]) / 2);
    let k = 0; for (let i = 0; i < ticks.length; i++) if (Math.abs(ticks[i] - ringY) < Math.abs(ticks[k] - ringY)) k = i;
    return { id, scaleMl: +(k * r.minor).toFixed(3), minorMl: r.minor, labelEvery: r.labelEvery, cap: r.cap, ticks: ticks.length, ringY: +ringY.toFixed(1), digitMm: +r.digitMm.toFixed(2), pxPerMm: r.pxMm, graded: !!row.grad }; }
  // ---------------------------------------------------------------- XR level of detail (7 Dec 2026)
  // Measured at the drug cart in the OR: each syringe model is about 14,000 triangles (the barrel 7,600 with its markings, the plunger 6,400), and 16 lie on the cart: about 225,000 triangles, drawn twice
  // (once for each eye) on a headset that ran a nine-cube scene at 71 frames a second. Only under world.xrOn, a syringe that is not in a hand, not on a vial, not on the port and farther than LOD_NEAR
  // from the eyes is drawn with a simplified copy of its barrel and plunger meshes (three's SimplifyModifier, built once for each model and shared by every syringe of that size, a few percent of the
  // triangles); within LOD_NEAR, or when held, docked, connected, the full model. The flat page never gets this. Nothing on the cart changes: same syringes, same places, same hit tests (the meshes keep their bounds).
  const LOD_NEAR = 0.6, LOD_FAR = 0.75, LOD_MIN_TRIS = 1500, LOD_KEEP = 0.1, LOD_KEEP_SMALL = 0.3, VIAL_MIN_TRIS = 5000;      // meters (ENGINEERING ASSUMPTIONS, as the owner's brief: about arm's reach); only meshes above LOD_MIN_TRIS are simplified (the printed label is 28 triangles); the share of vertices kept (LOD_KEEP for a part over 6,000 triangles: the barrel; LOD_KEEP_SMALL for the plunger and the stopper, which at 10 % came out as loose fragments); a vial: only its glass (VIAL_MIN_TRIS: the cap at 10 % was a jagged, dark scribble at 0.9 m)
  let SIMP = null, simpTried = false, lodOn = true; const lodGeo = new Map();
  const VIAL_LOD = (() => { try { const v = new URLSearchParams(location.search).get('xrperf'); return v == null || v.split(',').includes('vial'); } catch { return true; } })();      // ?xrperf=off or a list without 'vial': for before and after runs (tools/xr_profile.py)
  const vials = new Set();      // the vial groups makeVial has made (a vial is 7 meshes, 13,264 triangles, 7,808 of them the glass; 17 lie on the cart top)
  async function loadSimplify() { if (simpTried) return; simpTried = true; try { const [m, u] = await Promise.all([import('three/addons/modifiers/SimplifyModifier.js'), import('three/addons/utils/BufferGeometryUtils.js')]); SIMP = { mod: new m.SimplifyModifier(), merge: u.mergeVertices }; } catch (e) { console.warn('syringe LOD: no simplifier', e); } }
  const trisOf = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  /** Per vertex, the area-weighted average of the faces that use it, compared with the vertex's stored normal. SimplifyModifier adds the normals of the vertices it collapses, so on a part with sharp
   *  rims (the rubber stopper) a few survivors end up with a normal pointing INTO the part: dark dots on a dark material (found 8 Dec 2026: syringe_10ml 'rubber_stopper' at 10 %: 3 vertices of 187). */
  function faceNormals(geo) { const pos = geo.attributes.position, idx = geo.index, acc = new Float32Array(pos.count * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const n = idx ? idx.count : pos.count; for (let i = 0; i < n; i += 3) { const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2; a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2); b.sub(a); c.sub(a); b.cross(c);
      for (const k of [i0, i1, i2]) { acc[k * 3] += b.x; acc[k * 3 + 1] += b.y; acc[k * 3 + 2] += b.z; } } return acc; }
  function normalAudit(geo) { const nor = geo.attributes.normal; if (!nor) return { verts: geo.attributes.position.count, noNormals: true, bad: 0, weak: 0 }; const acc = faceNormals(geo); let bad = 0, weak = 0;
    for (let v = 0; v < nor.count; v++) { const l = Math.hypot(acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]); if (l < 1e-12) continue; const d = (acc[v * 3] * nor.getX(v) + acc[v * 3 + 1] * nor.getY(v) + acc[v * 3 + 2] * nor.getZ(v)) / l; if (d < 0) bad++; if (d < 0.3) weak++; } return { verts: nor.count, bad, weak }; }
  function repairNormals(geo) { const nor = geo.attributes.normal; if (!nor) { geo.computeVertexNormals(); return -1; } const acc = faceNormals(geo); let fixed = 0;
    for (let v = 0; v < nor.count; v++) { const l = Math.hypot(acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]); if (l < 1e-12) continue; const d = (acc[v * 3] * nor.getX(v) + acc[v * 3 + 1] * nor.getY(v) + acc[v * 3 + 2] * nor.getZ(v)) / l; if (d < 0.3) { nor.setXYZ(v, acc[v * 3] / l, acc[v * 3 + 1] / l, acc[v * 3 + 2] / l); fixed++; } }
    if (fixed) nor.needsUpdate = true; return fixed; }
  let repairOn = true; const lodPairs = [];      // repairOn: for the check, which shows the dots with it off (tools/xr_lod_check.py)
  function lodGeometry(geo) { if (lodGeo.has(geo.uuid)) return lodGeo.get(geo.uuid); let out = null;
    try { const merged = SIMP.merge(geo.clone()), n = merged.attributes.position.count, keep = trisOf(geo) > 6000 ? LOD_KEEP : LOD_KEEP_SMALL; out = SIMP.mod.modify(merged, Math.floor(n * (1 - keep))); const fixed = repairOn ? repairNormals(out) : 0; out.computeBoundingBox(); out.computeBoundingSphere(); if (!(trisOf(out) > 50)) out = null; else lodPairs.push({ hi: merged, lo: out, fixed }); } catch (e) { console.warn('syringe LOD: simplify failed', e); out = null; }
    lodGeo.set(geo.uuid, out); return out; }
  const _w = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
  /** One syringe's level of detail for this frame; returns true when it built a simplified geometry (the caller builds at most one a frame). */
  function lodRow(row, built) { const xr = !!world.xrOn;
    if (!xr || !SIMP || !lodOn) { if (row.lod && row.lod.state === 'lo') setLod(row, false); return false; }
    if (!row.lod) { row.lod = { state: 'hi', parts: [] }; row.g.traverse((o) => { if (o.isMesh && o.geometry && trisOf(o.geometry) > LOD_MIN_TRIS) row.lod.parts.push({ m: o, hi: o.geometry, lo: undefined }); }); }
    const cam = world.camera.getWorldPosition(_w), d = row.g.getWorldPosition(new THREE.Vector3()).distanceTo(cam);
    const use = hands.held === row.thing || !!row.docked || row.connected || (pushing && pushing.row === row) || (show && show.busy(row));
    const wantLo = !use && d > (row.lod.state === 'lo' ? LOD_NEAR : LOD_FAR);
    if (!wantLo) { if (row.lod.state === 'lo') setLod(row, false); return false; }
    let did = false; for (const p of row.lod.parts) if (p.lo === undefined) { const cached = lodGeo.has(p.hi.uuid); if (!cached && (built || did)) return did; p.lo = lodGeometry(p.hi); if (!cached) did = true; }
    if (row.lod.state === 'hi' && row.lod.parts.length && row.lod.parts.every((p) => p.lo)) setLod(row, true); return did; }
  /** A vial's level of detail (8 Dec 2026), the syringes' rule and the same simplified-geometry cache: farther than LOD_FAR from the eyes the glass and cap are drawn simplified; within LOD_NEAR, or with anything in the hand within 0.3 m of it, the full model. The label (40 triangles) and the liquid are never simplified. */
  function lodVial(g, built) { const xr = !!world.xrOn; let L = g.userData.lod;
    if (!xr || !SIMP || !lodOn || !VIAL_LOD) { if (L && L.state === 'lo') setLodParts(L, false); return false; }
    if (!L) { L = g.userData.lod = { state: 'hi', parts: [] }; g.traverse((o) => { if (o.isMesh && o.geometry && trisOf(o.geometry) > VIAL_MIN_TRIS) L.parts.push({ m: o, hi: o.geometry, lo: undefined }); }); }
    const cam = world.camera.getWorldPosition(_w), d = g.getWorldPosition(_v2).distanceTo(cam), hv = hands.held && hands.held.obj ? hands.held.obj.getWorldPosition(_v3).distanceTo(_v2) : 9;
    const wantLo = hv > 0.3 && d > (L.state === 'lo' ? LOD_NEAR : LOD_FAR);
    if (!wantLo) { if (L.state === 'lo') setLodParts(L, false); return false; }
    let did = false; for (const p of L.parts) if (p.lo === undefined) { const cached = lodGeo.has(p.hi.uuid); if (!cached && (built || did)) return did; p.lo = lodGeometry(p.hi); if (!cached) did = true; }
    if (L.state === 'hi' && L.parts.length && L.parts.every((p) => p.lo)) setLodParts(L, true); return did; }
  function setLodParts(L, lo) { for (const p of L.parts) if (p.lo || !lo) p.m.geometry = lo ? p.lo : p.hi; L.state = lo ? 'lo' : 'hi'; }
  function setLod(row, lo) { for (const p of row.lod.parts) if (p.lo || !lo) p.m.geometry = lo ? p.lo : p.hi; row.lod.state = lo ? 'lo' : 'hi'; }
  const lodState = () => { const o = { xr: !!world.xrOn, simplifier: !!SIMP, rows: [], tris: 0 }; for (const [id, row] of rows) { let tr = 0; row.g.traverse((q) => { if (q.isMesh && q.visible) tr += trisOf(q.geometry); }); o.tris += tr; o.rows.push({ id, state: row.lod ? row.lod.state : 'hi', tris: Math.round(tr) }); } return o; };
  function make(s) { const v = fromModel(s) || standIn(s); v.g.name = 'syringe_' + s.id; v.g.userData.sid = s.id; return v; }
  /** The plunger where the record says it is: drawn volume minus what has been given. */
  const volOf = (s) => s.volMl || 10, mgPerMlOf = (s) => s.mgPerMl || s.totalMg / volOf(s);      // a drug with no stated concentration is drawn as 10 mL
  function plungerTo(row) { const s = row.s, left = s.blank || !(s.totalMg > 0) ? 0 : Math.max(0, volOf(s) * (1 - (s.givenMg + (row.pending || 0) + (row.inLine || 0)) / s.totalMg));      /* row.inLine: pushed at the head port with the roller clamp closed: out of the syringe, in the line, not yet given */ row.left = left; const dr = show && show.drawing(row); row.v.plunger.position.z = row.v.z0 - row.v.travel(dr ? dr.mL : left); return left; }
  /** What a syringe shows, read back from the model itself: the volume at the stopper's line, and the label's words. */
  const shownMl = (row) => (row.v.z0 - row.v.plunger.position.z) / row.v.perMl;
  // ---------------------------------------------------------------- what a syringe says about itself (and what it does not)
  const unlabelledOf = (s) => !!s.blank || !!s.unlabelled, mlTxt = (v) => `${(Math.round(v * 10) / 10).toFixed(1)} mL`, mgRound = (v) => Math.round(v * 1e9) / 1e9;
  /** What a hand sees of a syringe's name: a labelled one names its drug; an unlabelled one does not (the room knows what is in it, the student has to). */
  const nameOf = (row) => (unlabelledOf(row.s) ? (row.s.blank ? `Empty ${row.v.capacity} mL syringe` : `Unlabelled ${row.v.capacity} mL syringe`) : row.s.label);
  /** The lines of the readout on or beside a syringe: drug, volume to 0.1 mL, mg (or mcg). An unlabelled syringe shows its volume only. */
  function readoutLines(row) { const s = row.s, size = `${row.v.capacity} mL syringe`;
    if (s.blank) return ['EMPTY', mlTxt(0), size]; if (s.unlabelled) return ['UNLABELLED', mlTxt(row.left), size];
    return [s.drug, mlTxt(row.left), fmtDose(mgRound(row.left * mgPerMlOf(s)), s.unit)]; }
  const readoutText = (row) => readoutLines(row).join('  ·  ');
  function drawReadout(row) { const lines = readoutLines(row), unl = unlabelledOf(row.s), key = lines.join('|') + (unl ? 'u' : row.s.cls); if (row.roKey === key && row.ro) return; row.roKey = key;
    const c = row.roCanvas || (row.roCanvas = document.createElement('canvas')); c.width = 512; c.height = 200; const g = c.getContext('2d'), col = unl ? '#c98a1b' : (DRUG_CLASS[row.s.cls] || DRUG_CLASS.other || ['', '#888'])[1];
    g.clearRect(0, 0, 512, 200); g.fillStyle = 'rgba(10,12,16,0.86)'; g.beginPath(); g.roundRect(0, 0, 512, 200, 22); g.fill(); g.fillStyle = col; g.beginPath(); g.roundRect(0, 0, 512, 22, [22, 22, 0, 0]); g.fill();
    g.fillStyle = '#ffffff'; g.font = '700 58px sans-serif'; g.fillText(lines[0], 22, 84, 468); g.font = '600 62px ui-monospace, Menlo, monospace'; g.fillText(lines[1], 22, 150, 300); g.font = '500 40px sans-serif'; g.fillStyle = '#d6d9de'; g.fillText(lines[2], unl ? 22 : 330, unl ? 190 : 148, unl ? 468 : 170);
    if (!row.ro) { const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; row.ro = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); row.ro.scale.set(0.09, 0.0352, 1); row.ro.renderOrder = 8; row.ro.name = 'readout'; rg.add(row.ro); } else row.ro.material.map.needsUpdate = true; }
  const _p = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
  function placeReadout(row) { const on = (row.bench || world.xrOn) && !(row.s.blank && !row.docked && hands.held !== row.thing && hands.hover !== row.thing); if (!on) { if (row.ro) row.ro.visible = false; return; } drawReadout(row); const cam = world.camera; cam.updateMatrixWorld(); _r.setFromMatrixColumn(cam.matrixWorld, 0).normalize(); _u.setFromMatrixColumn(cam.matrixWorld, 1).normalize();
    row.g.updateWorldMatrix(true, false); _p.set(0, 0, row.v.perMl * row.v.capacity * 0.45).applyMatrix4(row.g.matrixWorld).addScaledVector(_r, -0.075).addScaledVector(_u, 0.03); row.ro.position.copy(_p); row.ro.visible = row.g.visible !== false; }
  /** The barrel's printed label: shown on a labelled syringe only, and rewritten from the record. */
  function refreshLabel(row) { const s = row.s, lab = row.g.getObjectByName('label'); if (!lab) return; const show = !unlabelledOf(s); lab.visible = show; if (show && lab.material) { const old = lab.material.map; lab.material.map = label(s); lab.material.needsUpdate = true; if (old && old.dispose) old.dispose(); } }

  // ---------------------------------------------------------------- the blanks on the bench, and what a hand draws into them
  let blankN = 0;
  /** A new empty syringe of a size the repo has a model for, lying where poseFn() says (a world pose { pos, q }). Not in C.syringes: nothing has been drawn. */
  function newBlank(size, poseFn) { const s = { id: 'sb' + (++blankN), blank: true, drug: '', totalMg: 0, givenMg: 0, volMl: 0, syringeMl: size, label: '', pushes: [], given: false, pose: poseFn }; blanks.push(s); return s; }
  /** Set what the syringe now holds (mL IN the syringe, to 0.1) of one drug. The first 0.1 mL makes the record (the shape C.draw makes, plus byHand/unlabelled); back to nothing
   *  with nothing given makes it a blank again. mg is always mL x the formulary's mg per mL. Returns the row's record. */
  function setContent(row, drugName, inMl) { const s0 = row.s, f = C.shelf.get(drugName), conc = f.mgPerMl, givenMl = s0.blank ? 0 : (s0.givenMg || 0) / conc, total = Math.round((inMl + givenMl) * 1e6) / 1e6, totalMg = mgRound(total * conc);
    if (s0.blank) { if (!(inMl > 0)) return s0; const rec = { id: s0.id, drug: f.name, engineName: f.engineName, tier: f.tier, totalMg, givenMg: 0, label: `Unlabelled ${row.v.capacity} mL syringe`, cls: f.cls, unit: f.unit, given: false, drawnAt: C.runner.simTime, mgPerMl: conc, volMl: total, syringeMl: row.v.capacity, route: f.route || 'IV', pushes: [], unlabelled: true, byHand: true, pose: s0.pose };
      blanks.splice(blanks.indexOf(s0), 1); C.syringes.push(rec); row.s = rec; refreshLabel(row); ctx.dirty(); return rec; }
    if (!(total > 0) && !s0.pushes.length) { const b = { id: s0.id, blank: true, drug: '', totalMg: 0, givenMg: 0, volMl: 0, syringeMl: row.v.capacity, label: '', pushes: [], given: false, pose: s0.pose }; C.syringes.splice(C.syringes.indexOf(s0), 1); blanks.push(b); row.s = b; refreshLabel(row); ctx.dirty(); return b; }
    s0.totalMg = totalMg; s0.volMl = total; if (!s0.unlabelled) { s0.label = `${s0.drug} ${fmtDose(totalMg, s0.unit)}`; refreshLabel(row); } ctx.dirty(); return s0; }
  /** The label is stuck on the barrel: its words come from the drug that was drawn (the vial it came from), nothing else. */
  function applyLabel(row) { const s = row.s; if (s.blank || !s.unlabelled) return false; s.unlabelled = false; s.labelledAt = C.runner.simTime; s.label = `${s.drug} ${fmtDose(s.totalMg, s.unit)}`; refreshLabel(row); ctx.dirty(); return true; }

  // ---------------------------------------------------------------- the vial a syringe is drawn from
  function vialLabel(s) { const c = document.createElement('canvas'); c.width = 384; c.height = 640; const g = c.getContext('2d'), t = labelText(s), col = (DRUG_CLASS[s.cls] || DRUG_CLASS.other || ['', '#ffffff'])[1];
    g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, 384, 640); g.save(); g.translate(384, 0); g.rotate(Math.PI / 2); g.fillStyle = col; g.fillRect(0, 0, 640, 44); g.fillStyle = '#111'; g.font = '700 58px sans-serif'; g.fillText(s.drug, 22, 128, 600);
    g.font = '500 40px sans-serif'; g.fillText(t.conc || '', 22, 196, 600); g.font = '400 28px sans-serif'; g.fillStyle = '#333'; g.fillText('For intravenous use', 22, 250, 600); g.fillText('Training model: not a real product', 22, 292, 600); g.restore();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.flipY = false; return tex; }
  function makeVial(s) { if (!gVial) return null; const g = gVial.scene.clone(true); g.name = 'vial_' + s.id; const lab = g.getObjectByName('label'), liq = g.getObjectByName('liquid'), neck = g.getObjectByName('liquid_neck'), white = /propofol/i.test(s.drug);
    if (lab && lab.isMesh) { lab.material = lab.material.clone(); lab.material.map = vialLabel(s); lab.material.needsUpdate = true; }
    for (const o of [liq, neck]) if (o && o.isMesh) { o.material = o.material.clone(); o.material.color.set(white ? 0xf3f1e8 : 0xe9eef0); if (!white) { o.material.transparent = true; o.material.opacity = 0.35; o.material.depthWrite = false; } }      // propofol is a white emulsion; anything else is shown as a clear solution
    g.userData.liquid = liq; g.userData.neck = neck; g.traverse((o) => { if (o.isMesh) o.castShadow = false; }); vials.add(g); return g; }
  function setVialLeft(vial, frac) { const l = vial.userData.liquid, n = vial.userData.neck; if (l) { l.scale.z = Math.max(0.001, frac); l.visible = frac > 0.004; } if (n) n.visible = frac > 0.004; }

  // ---------------------------------------------------------------- where things are
  function trayPose(i) { const m = ctx.machine; m.updateMatrixWorld(true); const pos = m.localToWorld(V(0.56 + (i % 2) * 0.006, 0.915, 0.115 + i * 0.026)); const q = m.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI)); return { pos, q }; }
  function ivSite() {
    if (siteCache) return siteCache; const ph = ctx.entry && ctx.entry.physiology, sites = bodySites(P, { heightM: ph && ph.heightCm ? ph.heightCm / 100 : 1.72 }); siteCache = sites.get('antecubitalR'); return siteCache;
  }
  function buildPort() {
    const g = new THREE.Group(); g.name = 'iv_port';
    if (gPort) { const m = gPort.scene.clone(true); g.add(m); g.userData.model = true; const valve = m.getObjectByName('valve'), entry = m.getObjectByName('port'), ext = m.getObjectByName('extension'), clamp = m.getObjectByName('clamp'), tp = PORT_INFO.tube_path;
      if (valve && entry && ext && tp && tp.points_m && tp.points_m.length > 8) { valve.add(entry); entry.position.set(0, 0, 0); entry.quaternion.identity();      // the port's frame rides on the valve
        let mat = null; ext.traverse((o) => { if (!mat && o.isMesh) mat = o.material; }); ext.visible = false;      // the line is drawn here instead, so it can follow the valve
        line = makeLine(m, valve, clamp, tp, mat); } }
    else { const clear = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, transmission: 0.85, thickness: 0.002, transparent: true, opacity: 0.6 }), white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.4 }), blue = new THREE.MeshStandardMaterial({ color: 0x2f6fd0, roughness: 0.45 }), film = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, transparent: true, opacity: 0.35, depthWrite: false });
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0045, 0.018, 16), new THREE.MeshStandardMaterial({ color: 0xe96aa0, roughness: 0.4 })); hub.rotation.x = Math.PI / 2;      // a 20 gauge catheter hub is pink (ISO 10555-5 color code, as used in the US)
      const dressing = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.07), film); dressing.rotation.x = -Math.PI / 2; dressing.position.set(0, 0.002, 0.004);
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0.01), V(0.004, 0.004, 0.045), V(0.006, 0.006, 0.09)]), 20, 0.0016, 8), clear);
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.016, 20), white); valve.rotation.x = Math.PI / 2; valve.position.set(0.006, 0.007, 0.098);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.004, 20), blue); cap.rotation.x = Math.PI / 2; cap.position.set(0.006, 0.007, 0.108);
      const entry = new THREE.Object3D(); entry.name = 'port'; entry.position.set(0.006, 0.007, 0.11); entry.rotation.y = Math.PI;      // a syringe enters from +z, pointing back along -z
      g.add(hub, dressing, line, valve, cap, entry); }
    return g;
  }
  /** The IV line as a tube that can be redrawn: fixed at the hub, free at the valve's tail. Points are in the port model's frame. */
  function makeLine(parent, valve, clamp, tp, mat) { const pts = tp.points_m.filter((_, i, a) => i >= 3 && (i % 3 === 0 || i === a.length - 1)).map((p) => V(p[0], p[1], p[2])), N = 56, S = 8, n = pts.length, r = tp.radius_m || 0.00175;
    const geo = new THREE.BufferGeometry(), pos = new Float32Array((N + 1) * S * 3), nor = new Float32Array((N + 1) * S * 3), idx = []; for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const a = i * S + j, b = i * S + (j + 1) % S, c = a + S, d = b + S; idx.push(a, c, b, b, c, d); }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(idx); const mesh = new THREE.Mesh(geo, mat || new THREE.MeshStandardMaterial({ color: 0xe8eef0, roughness: 0.2, transparent: true, opacity: 0.6 })); mesh.name = 'iv_line'; mesh.frustumCulled = false; parent.add(mesh);
    const rest = { pos: valve.position.clone(), quat: valve.quaternion.clone() }, tail0 = V(...(tp.tail_in_valve_m || [0, 0, 0.047])), curve = new THREE.CatmullRomCurve3(pts.map((p) => p.clone()), false, 'centripetal'), a = V(), t = V(), nrm = V(), bin = V(), prevN = V(0, 1, 0), tailW = V(), tailRest = tail0.clone().applyQuaternion(rest.quat).add(rest.pos), ax = V();
    const draw = () => { tailW.copy(tail0).applyQuaternion(valve.quaternion).add(valve.position); const d = a.subVectors(tailW, tailRest); ax.set(0, 0, 1).applyQuaternion(valve.quaternion);
      for (let i = 0; i < n; i++) { const w = Math.max(0, (i / (n - 1) - 0.45) / 0.55); curve.points[i].copy(pts[i]).addScaledVector(d, w * w * (3 - 2 * w)); } curve.points[n - 1].copy(tailW); if (d.lengthSq() > 1e-8) curve.points[n - 2].copy(tailW).addScaledVector(ax, 0.02);      // the line leaves the valve along the valve's own axis
      curve.updateArcLengths(); prevN.set(0, 1, 0);
      for (let i = 0; i <= N; i++) { curve.getPointAt(i / N, a); curve.getTangentAt(i / N, t); nrm.copy(prevN).addScaledVector(t, -prevN.dot(t)); if (nrm.lengthSq() < 1e-8) nrm.set(1, 0, 0).addScaledVector(t, -t.x); nrm.normalize(); bin.crossVectors(t, nrm); prevN.copy(nrm);
        for (let j = 0; j < S; j++) { const th = j / S * Math.PI * 2, cx = Math.cos(th), sx = Math.sin(th), o = (i * S + j) * 3; nor[o] = nrm.x * cx + bin.x * sx; nor[o + 1] = nrm.y * cx + bin.y * sx; nor[o + 2] = nrm.z * cx + bin.z * sx; pos[o] = a.x + nor[o] * r; pos[o + 1] = a.y + nor[o + 1] * r; pos[o + 2] = a.z + nor[o + 2] * r; } }
      geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
      if (clamp) { const u = Math.min(0.97, Math.max(0.03, tp.clamp_at || 0.8)); curve.getPointAt(u, a); curve.getTangentAt(u, t); nrm.set(a.x, a.y + (PORT_INFO.arm_radius_m || 0.045), 0).addScaledVector(t, -nrm.dot(t)).normalize(); bin.crossVectors(nrm, t); clamp.position.copy(a); clamp.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(bin, nrm, t)); } };
    draw(); return { valve, rest, draw, mesh, len: tail0.z, lifted: false }; }
  /** The valve's frame in the room when it lies at rest on the arm; where it is now; and moving it (null: back to rest). */
  function valveRest() { const v = line.valve, par = v.parent; par.updateWorldMatrix(true, false); return new THREE.Matrix4().compose(line.rest.pos, line.rest.quat, V(1, 1, 1)).premultiply(par.matrixWorld); }
  function valveNow() { line.valve.updateWorldMatrix(true, false); return line.valve.matrixWorld; }
  function setValve(m) { if (!line) return; const v = line.valve; if (!m) { v.position.copy(line.rest.pos); v.quaternion.copy(line.rest.quat); line.lifted = false; } else { v.parent.updateWorldMatrix(true, false); const loc = new THREE.Matrix4().copy(v.parent.matrixWorld).invert().multiply(m); loc.decompose(v.position, v.quaternion, V()); line.lifted = true; } v.updateMatrixWorld(true); line.draw(); }
  function portFrame(arm = false) { const e = !arm && world.xrOn && headPort ? headPort : port.getObjectByName('port') || port; e.updateWorldMatrix(true, false); return { pos: e.getWorldPosition(V()), q: e.getWorldQuaternion(new THREE.Quaternion()) }; }

  // ---------------------------------------------------------------- connecting and pushing
  /** Where a syringe sits on the port: its Luer tip in the valve, its axis the valve's. */
  function seatOn(row) { const f = portFrame(), tip = row.g.getObjectByName('tip'), tipZ = tip && !row.v.standIn ? tip.position.z : row.v.len / 2 + 0.012; return { pos: f.pos.clone().add(V(0, 0, -1).applyQuaternion(f.q).multiplyScalar(tipZ - 0.002)), quat: f.q.clone() }; }
  function connect(row) { onPort = row; if (world.xrOn && headG && !row.slot) { const sl = freeSlot(); if (sl) lay(row, sl, false); } if (line && line.lifted) setValve(null); const at = seatOn(row); hands.settle(row.g, world.scene, { pos: at.pos.toArray(), quat: at.quat }, 0.18); row.connected = true; ctx.say(`${row.s.label}: connected to the IV port.`); return true; }
  function reseat(row) { const at = seatOn(row); hands.settle(row.g, world.scene, { pos: at.pos.toArray(), quat: at.quat }, 0.2); }
  function disconnect(row) { if (onPort !== row) return; flush(row); try { C.settle(row.s.id); } catch (e) { /* nothing held */ } onPort = null; row.connected = false; }
  // ---- THE ROLLER CLAMP (11 Dec 2026, owner: "you push the drug and then unroll the clamp, so it flushes the drug into the patient"). In a headset the injection port at the head of the bed is on a long line: what is pushed there
  // stays in the line (the case has not been given it) until the roller clamp below the port is open; opening it flushes everything in the line in, and while it is open a push goes straight in. A pinch or a fingertip on the clamp opens
  // and closes it. The carrier fluid itself is not modelled (no volume is given to the engine); how fast a line flushes is not modelled either: the flush is immediate. ENGINEERING ASSUMPTIONS, not clinical content. Not in the flat page.
  let clampG = null, clampOpen = false, lineHeld = [], lineTold = false;
  const clampOn = () => !!world.xrOn && !!headPort && !!clampG;
  function flushLine() { const h = lineHeld; lineHeld = []; lineTold = false; let n = 0; for (const q of h) { const rw = rows.get(q.sid); if (rw) rw.inLine = 0; const r = C.push(q.sid, q.mg); if (r.ok) n++; else if (r.say) ctx.say(r.say, false); if (!onPort || onPort.s.id !== q.sid) { try { C.settle(q.sid); } catch (e) { /* nothing held */ } } } if (n) ctx.say('Line flushed: what was in the line is in the patient.'); ctx.dirty(); return n; }
  function setClamp(open) { clampOpen = !!open; if (clampG) { const w = clampG.getObjectByName('clamp_wheel'); if (w) w.position.y = clampOpen ? 0.008 : -0.008; } if (clampOpen) { if (!flushLine()) ctx.say('Roller clamp open: the line is running.'); } else ctx.say('Roller clamp closed.'); }
  function flush(row) { const mg = row.pending || 0; if (mg <= 0) return; row.pending = 0;
    if (clampOn() && !clampOpen) { const q = lineHeld.find((x) => x.sid === row.s.id); if (q) q.mg += mg; else lineHeld.push({ sid: row.s.id, mg }); row.inLine = (row.inLine || 0) + mg; if (!lineTold) { lineTold = true; ctx.say('That is in the line, not in the patient yet: open the roller clamp below the port to flush it in.', false); } ctx.dirty(); return; }
    const r = C.push(row.s.id, mg); if (!r.ok && r.say) ctx.say(r.say, false); ctx.dirty(); }
  function startPush() { if (!onPort) return; const s = onPort.s; if (s.given) { ctx.say('The syringe is empty.', false); return; } pushing = { row: onPort, ml: 0, t0: C.runner.simTime, last: performance.now() }; flushT = 0; }
  function stopPush() { if (!pushing) return; const row = pushing.row; flush(row); const ml = pushing.ml; pushing = null; if (ml > 0.005) { const s = row.s, mg = ml * mgPerMlOf(s); ctx.say(`${s.drug}: ${ml.toFixed(1)} mL pushed${mg ? ` (${fmtDose(Math.round(mg * (s.unit === 'mcg' ? 1e4 : 10)) / (s.unit === 'mcg' ? 1e4 : 10), s.unit)})` : ''}; ${row.left.toFixed(1)} mL left in the syringe.`); } }

  // ---------------------------------------------------------------- in a headset: within reach of the head of the bed (11 Dec 2026, the owner's second glasses run)
  // "It's difficult to push things when you're at the head of the bed": the IV port at the elbow is 45 cm down the table and the drug cart 1.2 m behind you. Under world.xrOn only:
  //   - an INJECTION PORT on the IV line, brought up to the head of the bed on a post (the owner's description: long tubing with a port that you push into at the head). The syringe connects here
  //     and the same push path runs. NOT MODELED: the line's dead space, the roller clamp and the flush that carries the drug in; the drug counts as given as it leaves the syringe. NEEDS FACULTY REVIEW.
  //   - a TRAY beside it with six places for syringes. A syringe that has been on the tray or the port lives on the tray from then on (put back, it goes there, not to the cart).
  // Positions are offsets from the patient's mouth in the room (the one operating room; the anesthetist's right is -x). ENGINEERING ASSUMPTIONS.
  const HEAD = { tray: [-0.47, -0.135, -0.53], trayW: 0.46, trayD: 0.2, slots: 6, pitch: 0.07, port: [-0.185, -0.06, -0.37], portDir: [-0.2, 0.3, -0.93] };
  let headG = null, headPort = null, slots = [];
  const signPlate = (lines, w, h) => { const cv = document.createElement('canvas'); cv.width = 768; cv.height = Math.round(768 * h / w); const x = cv.getContext('2d'); x.fillStyle = '#10161c'; x.fillRect(0, 0, cv.width, cv.height); x.textAlign = 'center'; x.fillStyle = '#f4f4f2'; x.font = `600 ${Math.round(cv.height * (lines.length > 1 ? 0.4 : 0.56))}px "Inter Tight", system-ui, sans-serif`; x.fillText(lines[0], 384, cv.height * (lines.length > 1 ? 0.46 : 0.7)); if (lines[1]) { x.fillStyle = '#b9c0c8'; x.font = `500 ${Math.round(cv.height * 0.24)}px "Inter Tight", system-ui, sans-serif`; x.fillText(lines[1], 384, cv.height * 0.84); }
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false, side: THREE.DoubleSide })); };
  function mouthWorld() { const L = P && P.lm; if (!L || !L.mouth) return null; P.root.updateWorldMatrix(true, false); return P.root.localToWorld(L.mouth.clone()); }
  function buildHead() { const F = mouthWorld(); if (!F || headG) return; const g = new THREE.Group(); g.name = 'head_tray'; const steel = new THREE.MeshStandardMaterial({ color: 0xb9c0c6, metalness: 0.7, roughness: 0.35 }), pad = new THREE.MeshStandardMaterial({ color: 0x2f5f8f, roughness: 0.9 }), clear = new THREE.MeshStandardMaterial({ color: 0xe8eef0, roughness: 0.2, transparent: true, opacity: 0.65 }), blue = new THREE.MeshStandardMaterial({ color: 0x3b79c4, roughness: 0.5 });
    const tc = V(F.x + HEAD.tray[0], F.y + HEAD.tray[1], F.z + HEAD.tray[2]), top = tc.y;
    const tray = new THREE.Mesh(new THREE.BoxGeometry(HEAD.trayW, 0.012, HEAD.trayD), steel); tray.position.set(tc.x, top - 0.006, tc.z); const mat = new THREE.Mesh(new THREE.BoxGeometry(HEAD.trayW - 0.02, 0.002, HEAD.trayD - 0.02), pad); mat.position.set(tc.x, top + 0.001, tc.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, top - 0.02, 14), steel); pole.position.set(tc.x, (top - 0.02) / 2 + 0.01, tc.z); const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.02, 24), steel); foot.position.set(tc.x, 0.01, tc.z); g.add(tray, mat, pole, foot);
    // the port on its post
    const pp = V(F.x + HEAD.port[0], F.y + HEAD.port[1], F.z + HEAD.port[2]), back = V(...HEAD.portDir).normalize(), post = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, pp.y - top, 10), steel); post.position.set(pp.x, (pp.y + top) / 2, pp.z); g.add(post);
    headPort = new THREE.Object3D(); headPort.name = 'port_head'; headPort.position.copy(pp); headPort.quaternion.setFromUnitVectors(V(0, 0, -1), back); g.add(headPort);      // a syringe lies back from the port along -z of this frame: toward you and a little up
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 14), clear); hub.quaternion.setFromUnitVectors(V(0, 1, 0), back); hub.position.copy(pp).addScaledVector(back, -0.015); const capR = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.008, 14), blue); capR.quaternion.copy(hub.quaternion); capR.position.copy(pp).addScaledVector(back, -0.002); g.add(hub, capR);
    // the line from the port down the table's side to the cannula at the elbow (drawn only: see the note above)
    const arm = port ? portFrame(true).pos : V(pp.x, top, pp.z + 0.8), clampAt = V(pp.x + 0.11, pp.y - 0.035, pp.z + 0.03), pts = [pp.clone().addScaledVector(back, -0.03), V(pp.x + 0.05, pp.y - 0.05, pp.z + 0.03), clampAt.clone().add(V(0, -0.02, 0)), clampAt.clone().add(V(0, 0.02, 0)), V(pp.x + 0.07, pp.y + 0.02, pp.z + 0.09), V(pp.x + 0.01, top - 0.02, pp.z + 0.14), V(pp.x - 0.04, top - 0.1, pp.z + 0.3), V(arm.x - 0.07, arm.y - 0.1, arm.z - 0.25), V(arm.x - 0.03, arm.y - 0.03, arm.z - 0.06), arm.clone()];
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 48, 0.002, 6), clear); tube.name = 'iv_extension'; g.add(tube);
    { const cp = clampAt; clampG = new THREE.Group(); clampG.name = 'iv_roller_clamp'; clampG.position.copy(cp); const body = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.036, 0.013), new THREE.MeshStandardMaterial({ color: 0xf1f3f4, roughness: 0.5 })), wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.009, 16), blue); wheel.rotation.z = Math.PI / 2; wheel.position.set(0, -0.008, 0.006); wheel.name = 'clamp_wheel'; clampG.add(body, wheel); g.add(clampG);
      const s3 = signPlate(['ROLLER CLAMP', 'pinch to open, then the push flushes in'], 0.2, 0.05); s3.position.set(cp.x, cp.y + 0.05, cp.z + 0.012); s3.rotation.y = Math.PI; g.add(s3); clampOpen = !!globalThis.__ovXrFree;      /* closed until you open it; the emulated checks written before the clamp existed (they set __ovXrFree) run with the line open */ if (clampOpen) wheel.position.y = 0.008; lineHeld = []; lineTold = false;
      hands.add({ id: 'ivclamp', group: 'case', kind: 'press', pad: 0.022, reach: 1.5, at: () => (clampG ? clampG.getWorldPosition(V()) : null), label: () => (clampOpen ? 'Roller clamp: open, the line is running. Pinch to close it.' : 'Roller clamp: closed. Pinch to open it and flush the line.'), verb: () => (clampOpen ? 'Close' : 'Open'), when: () => clampOn(), use: () => { setClamp(!clampOpen); return true; } }); }
    world.place(g, { at: tc.clone(), room: ctx.room, envI: 0.5, shadow: false }); g.position.set(0, 0, 0); g.quaternion.identity(); g.updateMatrixWorld(true);
    const s1 = signPlate(['IV PORT', 'pinch the syringe and push'], 0.17, 0.05); s1.position.set(pp.x, pp.y + 0.1, pp.z + 0.02); s1.rotation.y = Math.PI; g.add(s1); const s2 = signPlate(['SYRINGES'], 0.2, 0.034); s2.position.set(tc.x, top + 0.02, tc.z + HEAD.trayD / 2 + 0.002); s2.rotation.set(-0.5, Math.PI, 0); g.add(s2);
    headG = g; slots = []; const x0 = tc.x - (HEAD.slots - 1) / 2 * HEAD.pitch;
    for (let k = 0; k < HEAD.slots; k++) { const sl = { k, row: null, x: x0 + k * HEAD.pitch, top, z: tc.z }; slots.push(sl);
      hands.add({ id: 'tray@' + k, group: 'case', kind: 'place', pad: 0.03, reach: 1.6, at: () => V(sl.x, sl.top + 0.01, sl.z), label: () => 'Syringe tray', verb: 'Lay the syringe here', takes: (h) => !!h && /^syr:/.test(h.id) && !!rows.get(h.id.slice(4)), when: (h) => !!world.xrOn && (!slotBusy(sl) || (!!h && sl.row === rows.get(h.id.slice(4)))),
        put: (h) => { const row = rows.get(h.id.slice(4)); if (!row) return false; lay(row, sl); return true; } }); } }
  const slotBusy = (sl) => !!sl.row && rows.get(sl.row.s.id) === sl.row && sl.row.slot === sl;
  function slotPose(row, sl) { const src = MODEL[row.v.capacity]; let mid = 0; const r = ({ 3: 0.0053, 5: 0.0066, 10: 0.0085, 20: 0.0105 })[row.v.capacity] || 0.009; if (src && !row.v.standIn) { const bb = (row._bb ||= new THREE.Box3().setFromObject(src.scene)); mid = (bb.min.z + bb.max.z) / 2; } return { pos: V(sl.x, sl.top + r + 0.0035, sl.z - mid), quat: new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI) }; }      /* lying as on the cart: label up, tip toward the patient */
  /** The syringe's place from now on is this slot of the tray: laid there now (move), or only remembered as where "put back" takes it. */
  function lay(row, sl, move = true) { for (const q of slots) if (q.row === row && q !== sl) q.row = null; sl.row = row; row.slot = sl; const at = slotPose(row, sl); if (row.thing) row.thing.home = { parent: world.scene, pos: at.pos.clone(), quat: at.quat.clone(), scale: row.g.scale.clone() }; if (move) hands.settle(row.g, world.scene, { pos: at.pos.toArray(), quat: at.quat }, 0.2); }
  const freeSlot = () => slots.find((q) => !slotBusy(q)) || null;
  function dropHead() { if (clampG) { if (C && lineHeld.length) flushLine(); hands.remove('ivclamp'); clampG = null; } for (let k = 0; k < slots.length; k++) hands.remove('tray@' + k); slots = []; if (headG) { world.unplace(headG); headG = null; } headPort = null; }

  const kit = { name: 'drugs',
    begin(c) { ctx = c; C = c.C; P = c.P; siteCache = null; rows = new Map(); blanks = []; onPort = null; pushing = null; if (!C || !P || !c.machine || !hands) return; c.own('syringes'); rg = new THREE.Group(); rg.name = 'readouts'; world.scene.add(rg); if (bench) bench.begin(c);
      port = buildPort(); world.place(port, { at: P.root.position.clone(), room: c.room, envI: 0.5, shadow: false }); const site = ivSite();
      if (site) { const n = site.normal.clone().normalize(), ax = (site.axis || V(0, 0, 1)).clone().projectOnPlane(n).normalize(), x = V().crossVectors(n, ax).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, n, ax));
        const at = site.pos.clone().addScaledVector(n, 0.003); hands.settle(port, P.root, { pos: P.root.worldToLocal(at).toArray(), quat: P.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q) }, 0); }
      portThing = hands.add({ id: 'ivport', group: 'case', kind: 'place', pad: 0.03, reach: 1.5, pull: 1.8, at: () => portFrame().pos, label: () => (world.xrOn && headPort ? 'Injection port on the IV line' : 'IV port, right antecubital (20 g)'), verb: 'Connect the syringe', takes: (h) => !!h && /^syr:/.test(h.id), when: () => !onPort, put: (h) => connect(rows.get(h.id.slice(4))) });
      if (show) show.begin({ ctx: c, get rows() { return rows; }, get onPort() { return onPort; }, get pushing() { return pushing; }, get port() { return port; }, makeVial: gVial ? makeVial : null, vialInfo: VIAL_INFO, setVialLeft,
        valveRest, valveNow, setValve, reseat, valveObj: () => line && line.valve, get valveLen() { return line ? line.len : 0.047; }, get hasLine() { return !!line; } });
      kit.update(0); },
    end() { dropHead(); if (bench) bench.end(); if (show) show.end(); if (pushing) stopPush(); for (const row of rows.values()) { if (row.thing) hands.remove(row.thing.id); hands.remove('push:' + row.s.id); world.unplace(row.g); if (row.ro) { row.ro.material.map.dispose(); row.ro.material.dispose(); } } rows.clear(); blanks = []; if (rg) { world.scene.remove(rg); rg = null; } if (port) { world.unplace(port); port = null; line = null; } if (portThing) hands.remove('ivport'); ctx = C = P = null; onPort = null; },
    update(dt) { if (!ctx || !C || !ctx.machine) return;
      const want = C.syringes.filter((s) => !s.given || (rows.get(s.id) && rows.get(s.id).connected)).concat(blanks);
      for (const [id, row] of rows) if (!want.includes(row.s)) { if (onPort === row) disconnect(row); if (row.docked && bench) bench.undock(row); hands.remove('syr:' + id); hands.remove('push:' + id); if (bench) bench.rowGone(row); world.unplace(row.g); if (row.ro) { rg.remove(row.ro); row.ro.material.map.dispose(); row.ro.material.dispose(); } rows.delete(id); }
      want.forEach((s, i) => { let row = rows.get(s.id);
        if (!row) { const v = make(s); row = { s, v, g: v.g, i, pending: 0, left: 0, connected: false, docked: null, bench: !!s.pose }; rows.set(s.id, row); const tp = s.pose ? s.pose() : trayPose(i); world.place(v.g, { at: tp.pos, room: ctx.room, envI: 0.5, shadow: false }); v.g.position.copy(tp.pos); v.g.quaternion.copy(tp.q);
          const inPlunger = (o) => { for (let q = o; q; q = q.parent) if (q === v.plunger) return true; return false; }, body = []; v.g.traverse((o) => { if (o.isMesh && !inPlunger(o)) body.push(o); });      // the barrel, label and tip: where a hand takes hold; the plunger is for the thumb
          row.thing = hands.add({ id: 'syr:' + s.id, sid: s.id, group: 'case', kind: 'take', obj: v.g, hit: body, pad: 0.012, reach: s.pose ? 2.2 : 1.5,      /* a syringe lying on the drug cart is reachable from where the cart can be seen (js/drug_bench.js) */ hand: { pos: [-0.02, 0.03, 0.0], rot: [-2.891, -0.469, -2.356] },      /* tip away from you and a little left, the scale toward your left: the turn at which a right hand holding it by the flange has its forearm coming from the lower right */
            when: () => !(show && show.busy(row)), label: () => `${nameOf(row)}${row.v.standIn ? ' (stand-in model)' : ''}`, verb: () => (row.connected ? 'Take it off the port' : row.docked ? 'Take it off the vial' : 'Pick up'), get: () => readoutText(row),
            holdHint: 'Carry it to the IV port and let go there to connect.', onTake: () => { if (row.connected) disconnect(row); if (row.docked && bench) bench.undock(row); const a = world.camera.aspect; row.thing.hand.pos[0] = a < 0.8 ? 0.08 * a - 0.21 : -0.02; },      /* on an upright phone or tablet the place a held thing rides (0.19 m right of the middle) is off the side of the picture: bring the syringe in */ onBack: () => { if (row.s.given) { ctx.say(`Empty ${row.s.drug} syringe discarded.`); } } });
          { v.g.updateMatrixWorld(true); const bb = new THREE.Box3(); v.plunger.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().copy(v.g.matrixWorld).invert().multiply(o.matrixWorld))); } }); row.thumb = V(0, 0, bb.isEmpty() ? -v.len : bb.min.z + 0.002); row.rear0 = bb.isEmpty() ? -v.len : bb.min.z; row.p0 = v.plunger.position.z; }      // the thumb rest: the rear of the plunger, in the syringe's own frame
          row.push = hands.add({ id: 'push:' + s.id, group: 'case', kind: 'hold', obj: v.plunger, at: () => v.g.localToWorld(row.thumb.clone().setZ(row.thumb.z + v.plunger.position.z - row.p0)), pad: 0.014, reach: s.pose ? 2.2 : 1.5, when: () => row.connected && !hands.held,
            label: () => `${nameOf(row)}: plunger`, verb: () => (row.s.given ? 'Empty: take the syringe off the port' : 'Press and hold to push'), get: () => `${row.left.toFixed(1)} of ${volOf(row.s).toFixed(1)} mL left`,
            start: () => startPush(), end: () => stopPush() });
          if (bench) bench.rowAdded(row); if (show && !row.bench) show.drawn(row); }
        row.i = i; });
      if (pushing && dt > 0) { const row = pushing.row, s = row.s; if (row.left <= 1e-4 || s.given) stopPush(); else { const now = performance.now(), rs = pushSeconds(pushing.last, now); pushing.last = now; const more = Math.min(pushing.extra || 0, PUSH_HAND_MAX_ML_S * rs); pushing.extra = 0; const ml = Math.min(row.left, PUSH_ML_PER_S * rs + more); pushing.ml += ml; row.pending += ml * mgPerMlOf(s); plungerTo(row); flushT += rs; if (flushT >= FLUSH_S) { flushT = 0; flush(row); } } }      // a hand pushes in real time, whatever the case clock's speed and whatever the frame rate (push_time.js)
      if (world.xrOn && !SIMP && !simpTried) loadSimplify();
      if (world.xrOn && !headG && port) { try { buildHead(); } catch (e) { console.warn('drugs: head tray', e); } }
      for (const row of rows.values()) gradeRow(row);
      { let built = false; for (const row of rows.values()) if (lodRow(row, built)) built = true; for (const g of vials) if (lodVial(g, built)) built = true; }
      for (const row of rows.values()) { plungerTo(row); placeReadout(row); }
      for (const s of C.syringes) if (s.byHand && s.pushes.length) { const g = C.given.find((q) => q.sid === s.id); if (g && g.unlabelled !== !!s.unlabelled) g.unlabelled = !!s.unlabelled; }      // the given record says whether the syringe was labelled
      if (bench) bench.update(dt); },
    /** For checks: the record of one syringe, and where the kit thinks it is. */
    lod: lodState, scaleReading, lodEnable(v) { lodOn = !!v; }, lodRepair(v) { repairOn = !!v; lodGeo.clear(); lodPairs.length = 0; for (const [, row] of rows) if (row.lod && row.lod.state === 'lo') setLod(row, false); for (const g of vials) if (g.userData.lod && g.userData.lod.state === 'lo') setLodParts(g.userData.lod, false); for (const [, row] of rows) if (row.lod) for (const p of row.lod.parts) p.lo = undefined; for (const g of vials) if (g.userData.lod) for (const p of g.userData.lod.parts) p.lo = undefined; },
    lodAudit() { return lodPairs.map((q) => ({ hiTris: Math.round(trisOf(q.hi)), loTris: Math.round(trisOf(q.lo)), fixed: q.fixed, hi: normalAudit(q.hi), lo: normalAudit(q.lo) })); }, vialLod() { const o = { n: 0, lo: 0, hi: 0, tris: 0 }; for (const g of vials) { if (!g.parent) continue; o.n++; let tr = 0; g.traverse((q) => { if (q.isMesh && q.visible) tr += trisOf(q.geometry); }); o.tris += tr; if (g.userData.lod && g.userData.lod.state === 'lo') o.lo++; else o.hi++; } return o; },      // for checks (tools/xr_lod_check.py measures the triangles with and without)
    state() { return { onPort: onPort && onPort.s.id, pushing: !!pushing, valveLifted: !!(line && line.lifted), rows: [...rows.values()].map((r) => ({ id: r.s.id, drug: r.s.drug, left: +r.left.toFixed(3), givenMg: r.s.givenMg, pushes: r.s.pushes.length, connected: r.connected, standIn: r.v.standIn, sizeMl: r.v.capacity,
      blank: !!r.s.blank, byHand: !!r.s.byHand, unlabelled: unlabelledOf(r.s) && !r.s.blank, volMl: r.s.volMl, totalMg: r.s.totalMg, mgPerMl: r.s.mgPerMl || null, docked: r.docked ? r.docked.drug : null, readout: readoutLines(r) })), bench: bench ? bench.state() : null }; },
    /** For checks: one syringe as it SHOWS (read back from the model: the stopper's place against the model's scale, the label's words) beside what the record holds. */
    read(id) { const r = rows.get(id); if (!r) return null; const s = r.s, t = labelText(s), per = mgPerMlOf(s), shown = shownMl(r), dr = show && show.drawing(r);
      return { id, drug: s.drug, syringeMl: r.v.capacity, model: r.v.standIn ? 'stand-in' : 'syringe_' + r.v.capacity + 'ml', travelMPerMl: r.v.perMl, plungerOffsetM: +(r.v.z0 - r.v.plunger.position.z).toFixed(6), shownMl: +shown.toFixed(6), shownMg: +(shown * per).toFixed(6),
        label: t, labelOn: (() => { const l = r.g.getObjectByName('label'); return !!(l && l.visible); })(), drawing: dr ? dr.phase : null, record: { totalMg: s.totalMg, volMl: volOf(s), mgPerMl: per, givenMg: s.givenMg, pendingMg: r.pending || 0, leftMl: +(volOf(s) * (1 - (s.givenMg + (r.pending || 0)) / s.totalMg)).toFixed(4) } }; },
  };
  kit.show = show;      // for checks
  /** A tracked hand on the plunger of the syringe at the port (js/xr_hands.js): the plunger goes in as far as the hand moves toward the tip, on top of the slow steady push of a plain hold. p: the pinch point in the room; null forgets the last point. */
  const pushMove = (p) => { if (!pushing) return; if (!p) { pushing.p0 = null; pushing.fwd = 0; return; } const row = pushing.row, g = row.v.g; if (!pushing.p0) { pushing.p0 = p.clone(); pushing.fwd = 0; return; } g.updateWorldMatrix(true, false); const ax = V(0, 0, 1).transformDirection(g.matrixWorld), f = p.clone().sub(pushing.p0).dot(ax);
    if (f > pushing.fwd) { pushing.extra = (pushing.extra || 0) + (f - pushing.fwd) / ((g.getWorldScale(V()).z || 1) * row.v.perMl); pushing.fwd = f; } };      /* only the FARTHEST the hand has gone toward the tip counts: tracking noise back and forth does not work the plunger in */
  bench = kit.bench = mountBench({ world, hands, api: { get ctx() { return ctx; }, get C() { return C; }, get rows() { return rows; }, get blanks() { return blanks; }, makeVial: gVial ? makeVial : null, setVialLeft, vialInfo: VIAL_INFO, sizes: [3, 5, 10, 20].filter((n) => MODEL[n]),
    newBlank, span: (size) => { const m = MODEL[size]; if (!m) return [-0.1, 0.012]; const bb = new THREE.Box3().setFromObject(m.scene); return [bb.min.z, bb.max.z]; }, setContent, applyLabel, refreshLabel, labelText, thumbWorld: (row) => row.v.g.localToWorld(row.thumb.clone().setZ(row.thumb.z + row.v.plunger.position.z - row.p0)), unlabelledOf, nameOf, readoutText } });
  if (bench) bench.pushMove = pushMove;
  kit.clamp = () => ({ built: !!clampG, open: clampOpen, inLine: lineHeld.map((q) => ({ ...q })), at: clampG ? clampG.getWorldPosition(V()).toArray().map((v) => +v.toFixed(3)) : null });
  kit.setClamp = (open) => { if (clampG) setClamp(open); };
  kit.head = () => ({ built: !!headG, port: headPort ? headPort.getWorldPosition(V()).toArray().map((v) => +v.toFixed(3)) : null, slots: slots.map((q) => ({ k: q.k, at: [+q.x.toFixed(3), +q.top.toFixed(3), +q.z.toFixed(3)], syringe: slotBusy(q) ? q.row.s.id : null })) });
  return kit;
}
