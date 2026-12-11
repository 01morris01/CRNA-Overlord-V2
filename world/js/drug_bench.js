/** The drug cart's top: vials, empty syringes and blank labels you can handle, so that "draw up my drugs" is done by hand in the room.
 *
 *  What it is. A small cart stands beside the anesthesia machine (laid out when you ask for it from the Drugs sheet, or, in a headset, when you select the
 *  drug drawer of the machine). On its top: one vial for each drug the case's formulary offers with a
 *  concentration (the shelf C.shelf, built from data/world/formulary.json in js/cases.js; the vial's words are the drug's name and its
 *  concentration exactly as that data gives them), two empty syringes of each size the repo has a model for (3, 5, 10, 20 mL) and a
 *  roll of blank labels. Nothing here adds a drug, a concentration or an amount: the student decides every volume.
 *
 *  What a hand does (the things in js/hands.js; this file knows nothing about how a thing is reached: a mouse, a finger, an XR ray, a direct grab):
 *    take an empty syringe;   put it on a vial (the vial is a place that takes a syringe: the tip seats in the vial's access adapter);
 *    press and hold the plunger (or turn the vial: the wheel, a sideways drag, the tip's - and + for 0.1 mL) to draw: the plunger comes
 *    back at DRAW_ML_S while held and stops where you let go; the volume is read to 0.1 mL on the barrel and in the readout beside it
 *    and the vial's liquid goes down by the same amount; take the syringe off the vial; take a blank label and put it on the barrel.
 *    A tracked hand pulls instead: pullBy(id, meters) / pullTo(id, mL) are called by whatever reads the hand (the XR layer); the volume
 *    follows the distance the plunger has been drawn back, the same amounts, the same limits.
 *  Limits are only the physical ones: the syringe's capacity (the model's), and what is left in the vial (the vial model's own fill, 20 mL).
 *  A syringe with something drawn in it holds one drug (the record has one drug to a syringe: not modeled, said when you try another).
 *  From the first 0.1 mL it is a real record in the case's C.syringes (js/kit_drugs.js setContent): the same kind of syringe the flat Drugs tab makes,
 *  with mg = volume x the formulary's mg/mL; take it to the IV port and push as before. An unlabelled syringe (no label placed) is given what is
 *  really in it; the record says unlabelled; its readout names no drug.
 *
 *  Simplified, on purpose (engineering assumptions, none reviewed by faculty): no needle, no air or bubbles, no vial inversion (the vial
 *  stands and the syringe stands on it), no cap, no sterile technique, no filter needle, no dead space, no waste, no vial multi-dose
 *  limits; every vial is the vial model's 20 mL (the model's own fill_mL), not the volume of any real product; the draw rate (1 mL/s held)
 *  and the 0.1 mL step are the author's. The cart, its layout (grouped like the drug drawer: by label class, then name) and the two
 *  syringes of each size are the author's too. Pancuronium and albuterol (no concentration in the data) have no vial here.
 */
import * as THREE from 'three';
import { DRUG_CLASS, fmtDose } from './cases.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DRAW_ML_S = 1.0, STEP_ML = 0.1, SEAT = 0.006;      // mL a second while the plunger is held back; the nudge step; how far the Luer tip is in the vial's adapter (m)
const ORDER = ['induction', 'benzo', 'opioid', 'relaxant', 'reversal', 'antagonist', 'pressor', 'anticholinergic', 'other'];      // the drug drawer's order (js/drug_drawer.js)
const BOARD = { w: 0.50, d: 0.41, cz: -0.015 }, PITCH_X = 0.05, SHELF_Y = 0.20, SHELF_Z = -0.17, LOW_Z = -0.05, LOW_N = 9, SYR_ZC = 0.115, LABEL_X = 0.205;      // two rows of vials: one on the cart top, one on a shelf above and behind it, so that none stands in front of another
const TOP_Y = 0.92, REACH = 2.2;      // the cart's top above the floor (m); things on the cart are reachable from where you stand at the machine
const r1 = (v) => Math.round(v * 10) / 10, r4 = (v) => Math.round(v * 1e4) / 1e4, mlTxt = (v) => `${r1(v).toFixed(1)} mL`;

export function mountBench({ world, hands, api }) {
  let ctx = null, root = null, opened = false, vials = [], labels = [], ids = [], lastMsg = '';
  const frame = { pos: V(), q: new THREE.Quaternion() }, mats = {};

  const addThing = (t) => { ids.push(t.id); return hands.add({ group: 'case', reach: REACH, ...t }); };
  const say = (text, ok = true) => { try { ctx && ctx.say(text, ok); } catch { /* the case may have ended */ } lastMsg = text; };
  const M = () => mats.m || (mats.m = { steel: new THREE.MeshStandardMaterial({ color: 0xb9c0c8, metalness: 0.55, roughness: 0.42 }), pad: new THREE.MeshStandardMaterial({ color: 0xaab6bf, roughness: 0.75 }), lip: new THREE.MeshStandardMaterial({ color: 0x8e979f, metalness: 0.4, roughness: 0.5 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xfbfbf7, roughness: 0.8 }) });

  // ---------------------------------------------------------------- the cart
  function buildCart() { const g = new THREE.Group(), m = M(), top = new THREE.Mesh(new THREE.BoxGeometry(BOARD.w, 0.016, BOARD.d), m.steel); top.position.set(0, -0.008, BOARD.cz); g.add(top);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(BOARD.w - 0.03, 0.002, BOARD.d - 0.03), m.pad); pad.position.set(0, 0.001, BOARD.cz); g.add(pad);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, TOP_Y - 0.02, 14), m.steel); leg.position.set(sx * (BOARD.w / 2 - 0.03), -0.016 - (TOP_Y - 0.02) / 2, BOARD.cz + sz * (BOARD.d / 2 - 0.03)); g.add(leg); }
    const low = new THREE.Mesh(new THREE.BoxGeometry(BOARD.w - 0.03, 0.01, BOARD.d - 0.03), m.lip); low.position.set(0, -0.62, BOARD.cz); g.add(low);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(BOARD.w, 0.012, 0.11), m.steel); shelf.position.set(0, SHELF_Y - 0.006, SHELF_Z); g.add(shelf); const sp = new THREE.Mesh(new THREE.BoxGeometry(BOARD.w - 0.03, 0.002, 0.09), m.pad); sp.position.set(0, SHELF_Y + 0.001, SHELF_Z); g.add(sp);
    for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, SHELF_Y, 12), m.steel); post.position.set(sx * (BOARD.w / 2 - 0.02), SHELF_Y / 2, SHELF_Z - 0.03); g.add(post); }
    const front = new THREE.Mesh(new THREE.BoxGeometry(BOARD.w, 0.008, 0.006), m.lip); front.position.set(0, 0.002, BOARD.cz + BOARD.d / 2 - 0.003); g.add(front);
    g.name = 'drug_cart'; return g; }
  function addSign(g) { const m = M();
    // a sign, so that the cart can be found in a headset (11 Dec 2026: the owner looked for the drugs in the airway cart and the emergency cart): words only, on a plate above the shelf
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 192; const x = cv.getContext('2d'); x.fillStyle = '#10161c'; x.fillRect(0, 0, 1024, 192); x.fillStyle = '#f4f4f2'; x.font = '600 84px "Inter Tight", system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('DRUGS', 512, 92); x.font = '500 44px "Inter Tight", system-ui, sans-serif'; x.fillStyle = '#b9c0c8'; x.fillText('vials  ·  syringes  ·  labels', 512, 160);
      const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.0825), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false })); sign.name = 'drug_cart_sign'; sign.position.set(0, SHELF_Y + 0.2, SHELF_Z - 0.03); g.add(sign);
      for (const sx of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 8), m.steel); post.position.set(sx * 0.2, SHELF_Y + 0.08, SHELF_Z - 0.032); g.add(post); }
      { const c2 = document.createElement('canvas'); c2.width = 512; c2.height = 160; const y = c2.getContext('2d'); y.fillStyle = '#10161c'; y.fillRect(0, 0, 512, 160); y.textAlign = 'center'; y.fillStyle = '#f4f4f2'; y.font = '600 64px "Inter Tight", system-ui, sans-serif'; y.fillText('LABELS', 256, 70); y.fillStyle = '#b9c0c8'; y.font = '500 34px "Inter Tight", system-ui, sans-serif'; y.fillText('take one, put it on a syringe', 256, 126);
        const t2 = new THREE.CanvasTexture(c2); t2.colorSpace = THREE.SRGBColorSpace; t2.anisotropy = 4; const s2 = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.0406), new THREE.MeshBasicMaterial({ map: t2, toneMapped: false })); s2.name = 'drug_cart_label_sign'; s2.position.set(LABEL_X - 0.015, 0.03, SYR_ZC + 0.075); s2.rotation.x = -0.9; g.add(s2); }      // 11 Dec 2026: "it says unlabeled, and I don't see a place where I can label the drugs"
  }
  const toWorld = (lx, ly, lz) => root.localToWorld(V(lx, ly, lz));
  const quatIn = (basis) => new THREE.Quaternion().setFromRotationMatrix(basis).premultiply(frame.q);
  function placeFrame() { const m = ctx.machine; m.updateMatrixWorld(true); const at = m.localToWorld(V(0.95, 0, 0.75)), stand = m.localToWorld(V(0.02, 0, 1.07));
    // the cart stands to the right of the machine, facing the place you stand at the machine; its top is TOP_Y above the floor the machine stands on
    frame.pos.set(at.x, TOP_Y, at.z); frame.q.setFromAxisAngle(V(0, 1, 0), Math.atan2(stand.x - at.x, stand.z - at.z)); }

  // ---------------------------------------------------------------- poses
  const SYR_X = { 3: [-0.17, -0.14], 5: [-0.105, -0.07], 10: [-0.03, 0.015], 20: [0.07, 0.13] };      // x of each syringe: side by side, none in front of another (a ray or a click meets each one on its own)
  /** A syringe lying on the cart: its axis along the cart's depth, tip toward you, label up; its middle at SYR_ZC whatever its length. */
  function lyingPose(size, copy) { const b = new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, -1, 0), V(0, 0, 1)), r = ({ 3: 0.0053, 5: 0.0066, 10: 0.0085, 20: 0.0105 })[size] || 0.009, [z0, z1] = api.span(size);
    return { pos: toWorld(copy === 'xr' ? SYR_X_XR[size] : SYR_X[size][copy], r + 0.0015, SYR_ZC - (z0 + z1) / 2), q: quatIn(b) }; }
  /* In a headset: ONE syringe of each size, 10 cm apart, and another appears where one was taken (as the labels do). 3 to 4.5 cm apart, a tracked pinch for the 10 mL syringe took its neighbour (owner's glasses run, 11 Dec 2026). */
  const SYR_X_XR = { 3: -0.19, 5: -0.09, 10: 0.01, 20: 0.11 }; let xrLaid = false, stockT = 0;
  function restock(dt) { if (!xrLaid || !opened) return; stockT -= dt; if (stockT > 0) return; stockT = 0.5;
    for (const size of api.sizes) { const home = lyingPose(size, 'xr').pos; let there = false, n = 0; for (const row of api.rows.values()) { if (row.v.capacity !== size || !row.bench) continue; n++; if (row.s.blank && !row.docked && hands.held !== row.thing && row.g.getWorldPosition(V()).distanceTo(home) < 0.03) there = true; } if (!there && n < 8) api.newBlank(size, () => lyingPose(size, 'xr')); } }
  /** A syringe standing on a vial: tip down in the vial's adapter, label toward you. */
  function dockedPose(row, vial) { vial.g.updateWorldMatrix(true, false); const dock = vial.g.getObjectByName('dock'); if (dock) dock.updateWorldMatrix(true, false);
    const D = (dock || vial.g).getWorldPosition(V()), axis = V(0, 0, -1).transformDirection(vial.g.matrixWorld).normalize(), face = V(0, 0, 1).transformDirection(root.matrixWorld), y = face.clone().negate().addScaledVector(axis, face.dot(axis)).normalize(), x = new THREE.Vector3().crossVectors(y, axis).normalize();
    const tip = row.g.getObjectByName('tip'), tipZ = tip && !row.v.standIn ? tip.position.z : row.v.len / 2 + 0.012, q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, axis));
    return { pos: D.clone().addScaledVector(axis, SEAT - tipZ), q }; }

  // ---------------------------------------------------------------- laying it out
  function open(opt = {}) { if (!ctx || !api.ctx || !api.C) return false; if (opened) { if (opt.look) look(); else say('The vials, syringes and labels are on the cart top.'); return true; }
    if (!api.makeVial || !api.vialInfo) { say('The vial model is missing: nothing to lay out.', false); return false; }
    placeFrame(); root = buildCart(); root.position.copy(frame.pos); root.quaternion.copy(frame.q); world.place(root, { at: frame.pos.clone(), room: ctx.room, envI: 0.5, shadow: false }); root.position.copy(frame.pos); root.quaternion.copy(frame.q); root.updateMatrixWorld(true); addSign(root); root.updateMatrixWorld(true);      /* after the cart is placed: the sign keeps its own picture (a placed thing's materials are given the room's light) */
    const C = api.C, fill = +api.vialInfo.fill_mL || 20, rank = (c) => { const i = ORDER.indexOf(c); return i < 0 ? 99 : i; };
    const shelf = [...C.shelf.values()].filter((d) => d.tier !== 'refused' && d.mgPerMl > 0).sort((a, b) => rank(a.cls) - rank(b.cls) || a.name.localeCompare(b.name));
    const spot = (i) => (i < LOW_N ? [-0.2 + i * PITCH_X, 0.0026, LOW_Z] : [-0.175 + (i - LOW_N) * PITCH_X, SHELF_Y + 0.0026, SHELF_Z]);
    shelf.forEach((d, i) => { const g = api.makeVial({ drug: d.name, cls: d.cls, unit: d.unit, mgPerMl: d.mgPerMl }); if (!g) return; const s = spot(i), qv = frame.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2));
      g.quaternion.copy(qv); g.position.copy(toWorld(...s)); world.place(g, { at: g.position.clone(), room: ctx.room, envI: 0.5, shadow: false }); g.position.copy(toWorld(...s)); g.quaternion.copy(qv); g.updateMatrixWorld(true);
      const vial = { drug: d.name, conc: d.mgPerMl, unit: d.unit, cls: d.cls, g, fill, left: fill, docked: null }; vials.push(vial); api.setVialLeft(g, 1); addVialThings(vial); });
    xrLaid = !!world.xrOn; if (xrLaid) { for (const size of api.sizes) api.newBlank(size, () => lyingPose(size, 'xr')); } else for (let copy = 0; copy < 2; copy++) for (const size of api.sizes) api.newBlank(size, () => lyingPose(size, copy));      // they become rows on the next update
    addLabel(0);      // one blank label is out at a time; taking it brings the next off the roll
    opened = true; say(`The drug cart top: ${vials.length} vials (the drugs on this shelf with a concentration), two empty syringes of each size and blank labels.`); if (opt.look) look(); return true; }
  /** On a flat screen: step up to the cart (0.95 m in front of it, toward where you were) and face it, with the cart in the part of the picture the case panel
   *  leaves free (world.insets.r is the panel's width). The turn is found by projecting the cart through a copy of the camera. */
  function look() { if (!world.standLook || !world.P || world.xrOn) return; const cam = world.camera, c = toWorld(0, 0.2, 0.02), away = V(0, 0, 1).applyQuaternion(frame.q), sx = frame.pos.x + away.x * 0.95, sz = frame.pos.z + away.z * 0.95, right = V(1, 0, 0).applyQuaternion(frame.q);
    const r = (world.insets && world.insets.r) || 0, w = innerWidth || 1, want = (w - r) / 2, probe = cam.clone(), eye = cam.position.y; probe.position.set(sx, eye, sz); probe.aspect = cam.aspect; probe.fov = cam.fov; probe.updateProjectionMatrix();
    const xAt = (sh) => { const tgt = c.clone().addScaledVector(right, sh); probe.lookAt(tgt); probe.updateMatrixWorld(true); const q = c.clone().project(probe); return (q.x + 1) / 2 * w; };
    let lo = -0.2, hi = 1.0; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (xAt(mid) > want) lo = mid; else hi = mid; }      // the cart moves left as the aim moves right
    const sh = (lo + hi) / 2, tgt = c.clone().addScaledVector(right, sh); world.standLook(sx, sz, [tgt.x, tgt.y, tgt.z]); }

  // ---------------------------------------------------------------- labels (a roll: another appears where one was taken)
  function addLabel(k) { const g = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.0008, 0.02), M().paper); g.name = 'label_blank'; g.userData.k = k; const pos = () => toWorld(LABEL_X, 0.0008, SYR_ZC);
    g.position.copy(pos()); g.quaternion.copy(frame.q); world.place(g, { at: g.position.clone(), room: ctx.room, envI: 0.5, shadow: false }); g.position.copy(pos()); g.quaternion.copy(frame.q);
    const th = addThing({ id: 'lbl:' + k, kind: 'take', obj: g, pad: 0.012, label: 'Blank label', verb: 'Pick up', get: () => 'sticks on a syringe barrel', holdHint: 'Put it on a syringe that has something drawn up in it.', hand: { pos: [0, 0, 0], rot: [-1.2, 0, 0] } }); labels[k] = { g, th }; }
  function consumeLabel(thing) { const k = +thing.id.slice(4), l = labels[k]; if (!l) return; hands.remove(thing.id); l.g.parent && l.g.parent.remove(l.g); world.unplace(l.g); ids = ids.filter((q) => q !== thing.id); labels[k] = null; addLabel(k); }

  // ---------------------------------------------------------------- the vials
  const concText = (v) => api.labelText({ drug: v.drug, unit: v.unit, mgPerMl: v.conc, volMl: 0 }).conc;
  function addVialThings(v) { const key = v.drug.replace(/\s+/g, '_');
    addThing({ id: 'dock:' + key, kind: 'place', obj: v.g, pad: 0.02, label: `${v.drug} vial, ${concText(v)}`, verb: 'Put the syringe on the vial', takes: (h) => !!h && /^syr:/.test(h.id) && !!api.rows.get(h.id.slice(4)), when: () => !v.docked, put: (h) => dock(api.rows.get(h.id.slice(4)), v) });
    addThing({ id: 'nudge:' + key, kind: 'turn', obj: v.g, pad: 0.012, when: (h) => !h && !!v.docked, label: `${v.drug} vial, ${concText(v)}`, verb: 'Turn: 0.1 mL on the plunger a step', get: () => `${mlTxt(v.docked ? v.docked.left : 0)} in the syringe, ${mlTxt(v.left)} in the vial`, px: 14, set: (steps) => { if (v.docked) setVolume(v.docked, v.docked.left + steps * STEP_ML, 'nudge'); } }); }

  // ---------------------------------------------------------------- docking and drawing
  /** The syringe's tip goes onto the vial: what is in it stays; only one drug to a syringe. */
  function dock(row, vial) { if (!row || !row.v) return false; const s = row.s;
    if (!s.blank && s.drug !== vial.drug) { say('This syringe already has another drug drawn up in it: this simulation keeps one drug to a syringe (not modeled).', false); return false; }
    if (vial.docked) return false; const at = dockedPose(row, vial); row.docked = vial; vial.docked = row; hands.settle(row.g, world.scene, { pos: at.pos.toArray(), quat: at.q }, 0.25);
    say(`${nameOfRow(row)} on the ${vial.drug} vial. Press and hold the plunger to draw up; let go to stop.`); return true; }
  function undock(row) { const vial = row.docked; if (!vial) return; row.docked = null; vial.docked = null; if (row.drawing) endDraw(row); }
  const nameOfRow = (row) => api.nameOf(row);
  /** Set the volume in the syringe to `want` mL (to 0.1), within what is physically possible; returns what it is now. */
  function setVolume(row, want, how = 'draw') { const vial = row.docked; if (!vial) return row.left; const cap = row.v.capacity, cur = row.left; let q = Math.max(0, r1(want)), why = null;
    if (q > cap) { q = cap; why = 'full'; }
    const room = Math.floor((vial.left + 1e-6) * 10) / 10; if (q - cur > room + 1e-9) { q = r1(cur + room); why = 'vial'; }      // only what is physically there: the syringe's capacity, the liquid left in the vial
    const limit = () => { if (why && row.limitSaid !== why) { row.limitSaid = why; say(why === 'vial' ? `The ${vial.drug} vial is empty.` : `The ${cap} mL syringe is full.`, false); } };
    if (Math.abs(q - cur) < 1e-9) { limit(); return cur; }
    row.limitSaid = null; vial.left = r4(Math.min(vial.fill, Math.max(0, vial.left - (q - cur)))); api.setVialLeft(vial.g, vial.left / vial.fill); api.setContent(row, vial.drug, q); row.left = q; limit(); return q; }
  function beginDraw(row) { if (!row.docked) return; row.drawing = { frac: row.left, from: row.left }; row.limitSaid = null; }
  function tick(row, dt) { const d = row.drawing; if (!d || !row.docked) return; d.frac += DRAW_ML_S * dt; const got = setVolume(row, d.frac); if (got < r1(d.frac) - 0.05) d.frac = got; }
  function endDraw(row) { const d = row.drawing; row.drawing = null; if (!d) return; const s = row.s, v = row.left, drawn = v - d.from; if (Math.abs(drawn) < 0.05) return;
    say(`${s.drug || (row.docked && row.docked.drug)}: ${drawn > 0 ? `${mlTxt(drawn)} drawn` : `${mlTxt(-drawn)} pushed back`}; ${mlTxt(v)} in the ${row.v.capacity} mL syringe (${fmtDose(Math.round(v * (s.mgPerMl || 0) * 1e6) / 1e6, s.unit)}).${s.unlabelled ? (world.xrOn ? ' It has no label: the blank labels are at the right end of the cart.' : ' It has no label.') : ''}`); }
  /** A tracked hand pulls the plunger: the volume is the distance the plunger has been drawn back (m) over the syringe's own travel per mL. For the layer that reads the hand. */
  function pullBy(sid, meters) { const row = api.rows.get(sid); if (!row || !row.docked) return null; const got = setVolume(row, meters / row.v.perMl); return got; }
  const pullTo = (sid, mL) => { const row = api.rows.get(sid); return row && row.docked ? setVolume(row, mL) : null; };

  // ---------------------------------------------------------------- for a tracked hand (js/xr_hands.js): which part of a docked syringe a pinch is on, and drawing by pulling
  // The choice of PLUNGER or BARREL is made by where the pinch point is along the syringe, not by the order a ray meets things: behind the barrel's back end (the flange) is the plunger's
  // exposed rod and thumb pad; on the barrel's length is the barrel. Engineering assumption (the 4.5 cm sideways reach, the 4 mm margin at the flange, twice the plunger's travel and 8 cm past the flange).
  const _m4 = new THREE.Matrix4(), _l = V();
  function geoOf(row) { if (row._xrGeo) return row._xrGeo; const g = row.v.g; g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), body = new THREE.Box3(), root = row.v.plunger;
    const inP = (o) => { for (let q = o; q; q = q.parent) if (q === root) return true; return false; };
    g.traverse((o) => { if (!o.isMesh || !o.geometry || inP(o)) return; o.geometry.computeBoundingBox(); body.union(o.geometry.boundingBox.clone().applyMatrix4(_m4.copy(inv).multiply(o.matrixWorld))); });
    return (row._xrGeo = { z0: body.min.z, z1: body.max.z }); }
  /** { part: 'plunger' | 'barrel', sid, docked, r (m from the syringe's axis), z } for the docked (on a vial) or connected (at the IV port) syringe whose axis a point of the room is nearest to, or null when it is on none. */
  function partNear(p, loose = false) { let best = null;
    for (const [sid, row] of api.rows) { if (!(row.docked || row.connected) || !row.v) continue; const g = row.v.g; g.updateMatrixWorld(true); const geo = geoOf(row), sc = g.getWorldScale(V()).z || 1, l = g.worldToLocal(_l.copy(p)), r = Math.hypot(l.x, l.y) * sc, back = row.v.capacity * row.v.perMl * 2 + 0.08;      /* the rod is as long as the travel and the thumb pad sits beyond it */
      if (loose && (!best || r < best.r)) best = { part: null, sid, docked: !!row.docked, r: +r.toFixed(4), z: +l.z.toFixed(4), z0: +geo.z0.toFixed(4), z1: +geo.z1.toFixed(4), back: +back.toFixed(3) };
      if (r > 0.045 || l.z > geo.z1 + 0.02 || l.z < geo.z0 - back) continue; if (!best || r < best.r) best = { part: l.z < geo.z0 + 0.004 ? 'plunger' : 'barrel', sid, docked: !!row.docked, left: row.left || 0, empty: !!row.s.given || !(row.left > 1e-4), r: +r.toFixed(4), z: +l.z.toFixed(4) }; }
    return best; }
  /** The hand has closed on the plunger at p: from now the volume follows how far p has moved back along the syringe's axis (pullMove), from the volume it already holds. */
  function pullStart(sid, p) { const row = api.rows.get(sid); if (!row || !row.docked) return null; const g = row.v.g; g.updateMatrixWorld(true);
    row.xrPull = { p0: p.clone(), ax: V(0, 0, 1).transformDirection(g.matrixWorld), off0: row.left * row.v.perMl, sc: g.getWorldScale(V()).z || 1 }; beginDraw(row); return row.left; }
  function pullMove(sid, p) { const row = api.rows.get(sid), d = row && row.xrPull; if (!d || !row.docked) return null; const back = -(_l.copy(p).sub(d.p0).dot(d.ax)) / d.sc, got = pullBy(sid, d.off0 + back); if (row.drawing) row.drawing.frac = got; return got; }
  function pullEnd(sid) { const row = api.rows.get(sid); if (!row) return; row.xrPull = null; endDraw(row); }

  // ---------------------------------------------------------------- per syringe: the plunger to draw with, the barrel to label
  function rowAdded(row) { const sid = row.s.id, th = addThing({ id: 'draw:' + sid, kind: 'hold', obj: row.v.plunger, at: () => api.thumbWorld(row), pad: 0.02, when: () => !!row.docked && !hands.held, label: () => `${api.nameOf(row)}: plunger`, verb: 'Press and hold to draw up', get: () => api.readoutText(row),
      start: () => beginDraw(row), hold: (dt) => tick(row, dt), end: () => endDraw(row) });
    addThing({ id: 'tag:' + sid, kind: 'place', obj: row.g, pad: 0.015, label: () => api.nameOf(row), verb: 'Stick the label on the barrel', takes: (h) => !!h && /^lbl:/.test(h.id), when: () => !row.s.blank && !!row.s.unlabelled,
      put: (h) => { if (!api.applyLabel(row)) return false; consumeLabel(h); say(`Labeled: ${row.s.label}.`); return true; } }); row.drawThing = th; }
  function rowGone(row) { for (const id of ['draw:' + row.s.id, 'tag:' + row.s.id]) { hands.remove(id); ids = ids.filter((q) => q !== id); } }

  return {
    open, undock, rowAdded, rowGone, pullBy, pullTo, partNear, pullStart, pullMove, pullEnd, get opened() { return opened; },
    begin(c) { ctx = c; opened = false; vials = []; labels = []; ids = []; root = null;
      // the way to the cart top on a flat screen (the Drugs sheet is left as it was): a press on the machine's drawer front just above the drug drawer
      const m = c.machine; if (m) { const at = V(0.4, 0.82, 0.3); addThing({ id: 'cart:bench', kind: 'press', at: () => m.localToWorld(at.clone()), pad: 0.1, reach: 1.8, whileHolding: false, label: 'Drug cart top: vials and syringes', verb: () => (opened ? 'Face the cart' : 'Lay them out on the cart'), use: () => { open({ look: true }); } }); } },
    end() { for (const id of ids) hands.remove(id); ids = []; for (const v of vials) { world.unplace(v.g); } vials = []; for (const l of labels) if (l) { l.g.parent && l.g.parent.remove(l.g); world.unplace(l.g); } labels = []; if (root) { world.unplace(root); root = null; } opened = false; ctx = null; },
    update(dt = 0.016) { restock(dt); },
    /** For checks. */
    state() { return { open: opened, vials: vials.map((v) => ({ drug: v.drug, mgPerMl: v.conc, unit: v.unit, fillMl: v.fill, leftMl: v.left, docked: v.docked ? v.docked.s.id : null, at: v.g.getWorldPosition(V()).toArray().map((x) => +x.toFixed(3)) })), labels: labels.filter(Boolean).length, cart: root ? root.getWorldPosition(V()).toArray().map((x) => +x.toFixed(3)) : null, drawRateMlPerS: DRAW_ML_S, stepMl: STEP_ML, last: lastMsg }; },
  };
}
