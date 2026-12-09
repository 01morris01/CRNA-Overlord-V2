/** The airway by hand, part 2: the breathing circuit, two laryngoscopes (Macintosh and Miller), the tracheal tube with its
 *  stylet, and the cuff. Laryngoscopy and the passing of the tube are ONE interaction with the airway model.
 *
 *  Owner, 1 Dec 2026: "I should have this build where I can move the blade and move the ETT not just press a button and it
 *  does it for me." And 2 Dec 2026: "finish the interactive laryngoscopy... My priority is a convincing operator's view with
 *  anatomically meaningful blade and tube movement... The laryngeal view must respond to the blade's actual position,
 *  orientation, contact, and tissue displacement... Remove the automatic completion at 30 seconds... Replace the single-point
 *  placement rule with an anatomical tube path... Blade lift alone must not confer successful placement."
 *
 *  THE PARTS
 *    js/airway_model.js   the anatomy's one state, pure: what the blade's tip is in contact with and what that does to the
 *                         epiglottis, the tongue and the larynx; where the tube's tip goes and what state the tube is in.
 *                         EVERY NUMBER IN IT IS AN ASSUMPTION (its ASSUME table; docs/pilot/faculty/airway-interaction-model.md).
 *    js/or_view.js        the larynx model inside the patient's head, seen through the mouth, lit by the blade's lamp; the
 *                         operator's eye; and the count of what that eye can see.
 *    js/or_lx_ui.js       the operator's controls on the picture: BLADE, LIFT, TUBE, AIM, and the assistant's pressure.
 *    this file            the instruments themselves (the real models, moved through the airway model), the hands' input, the
 *                         engine's attempt, the record.
 *
 *  THE LARYNGOSCOPE. Its tip is brought to the lips by your drag (as before). From there its tip is on that blade's own
 *  line through the mouth (bladePath): the Macintosh over the tongue to the vallecula and, if pushed on, over the epiglottis;
 *  the Miller along the back of the tongue to pass under the epiglottis and, if pushed on, behind the larynx. You move it
 *  along that line (BLADE up and down), across the mouth (BLADE sideways: it goes in at the right of the tongue and must be
 *  carried to the middle), along its handle (LIFT), and you can rock the handle back on the upper teeth (LIFT dragged down
 *  past nothing). The model is told where the tip REALLY is and answers with the contact and the anatomy's response; this file
 *  draws that. Nothing rises unless the tip is where that blade lifts from AND there is lift.
 *  THE TUBE. It enters at the right of the mouth. You advance it (TUBE) and steer its tip (AIM); with the stylet in the tip
 *  goes where you aim, with it out the tube follows its own curve. It may be advanced with no view and no lift: it then goes
 *  where its aim and the anatomy take it. The tube is drawn as one circle through the teeth and its tip: its own 140 mm
 *  radius while it is free, flexed once it is in a lumen so that the length between teeth and tip is the length passed (the
 *  model's meshes are re-bent for that). The centimetre numerals on it are drawn in code (the model has lines only).
 *  THE VIEW. With the blade in the mouth and you at "Head of bed", the picture is from the operator's eye (js/or_view.js) and
 *  does not move while you work. Other places to stand (Bedside) show the same instruments from there, for review.
 *
 *  THE ENGINE'S ATTEMPT (crisis-sim). An attempt starts when the blade's tip passes the teeth (or, with no blade, when the tube
 *  does). The engine's own 30 s completion is not used in this room: the attempt is configured long and ended here with the
 *  engine's endIntubationAttempt. While it runs the engine gives no breath and its clock records the time.
 *    succeeded   the tube is tracheal in the model (cuff below the folds, tip above the carina), the cuff has air in it and the
 *                circuit is on the tube. Only then is the engine given a tube.
 *    failed      neither the blade nor the tube is past the teeth any more and no tube was left in the trachea: abandoned, or
 *                the tube was somewhere else and has been taken out. Mask ventilation is possible again.
 *    A tube in the oesophagus, or with its tip past the carina, or with its cuff at or above the folds, or with its cuff
 *    down, is NOT given to the engine: the patient stays apnoeic and no capnogram appears, because the engine has no model of
 *    an oesophageal tube, of one lung, or of a leak. For the oesophagus nothing is said: the monitors are the evidence. For
 *    the others the screen says what is not simulated, because there the monitors would mislead.
 *    A scripted failed attempt (the scenario's failedIntubationAttempts, or the instructor's control) no longer fails on a
 *    timer: the epiglottis will not elevate beyond a low cap, so the view is poor and the passage to the glottis is blocked.
 *  PAUSED: nothing moves and no control answers. LETTING GO: the instrument stays where it is, held by that hand.
 *  HANDS: js/handshow.js is asked for the left hand on the laryngoscope and the right on the tube (its solved poses). From the
 *  operator's eye both poses are far outside the wrist limits (the shoulders it derives are level with the patient's face), so
 *  it draws neither and says so (state().hands: fallback, 'joint limit'). The held state is therefore explicit instead: each
 *  control's caption reads 'held' or 'moving', and state().scope.heldState / tube.heldState is 'held-in-place'.
 *
 *  NOT SIMULATED: force and tissue compliance; trauma; gastric insufflation; one-lung ventilation; cuff pressure or leak;
 *  secretions, blood, fogging; movement of the head by the blade (the figure's head does not extend: js/or_view.js says what
 *  that costs). Nothing is scored here and no grade of view is shown: the grade the rendered picture maps to (js/airway_model.js
 *  gradeFromView, a provisional mapping) is kept in state().view and in the record as an observation only. Everything your hands did is kept in the record
 *  (C.airwayKit.record) for a rubric faculty have yet to write.
 */
import * as THREE from 'three';
import { makeProbe } from './or_tube_probe.js';
import { mountHandInput, pxToLine } from './or_manip.js';
import { ASSUME, assumptions, gradeFromView, gradeNote, GRADE_SOURCE, bladeStep, sweepOf, tubeFrom, tubeNew, tubeStep, aimPoint, leafHit, arcThrough, chordOf, arcOf } from './airway_model.js';
import { mountLarynxView } from './or_view.js';
import { mountLxUI } from './or_lx_ui.js';
import { makeHeadTilt } from './head_tilt.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const K = (k) => ASSUME[k][0];
export const BLADES = { mac: { file: 'models/airway/laryngoscope_mac.glb', label: 'Macintosh blade', id: 'air:scope', home: 'scope' }, miller: { file: 'models/airway/laryngoscope_miller.glb', label: 'Miller blade', id: 'air:scope:miller', home: 'miller' } };
const PORTS = { insp: [-0.2, 0.84, 0.3], exp: [-0.26, 0.84, 0.3] };      // machine-local: where the limbs join the machine (as js/periop.js ran its two limbs)
const HOME = { scope: { pos: [-0.17, 0.02, -0.6], basis: [[0, 1, 0], [0, 0, -1], [-1, 0, 0]] }, miller: { pos: [-0.27, 0.02, -0.5], basis: [[0, 1, 0], [0, 0, -1], [-1, 0, 0]] }, tube: { pos: [-0.3, 0.014, -0.42], rot: [0, 0.12, 0] }, syringe: { pos: [0.27, 0.012, -0.46], rot: [0, 0.3, 0] } };      // on the mattress (meters from the table center at the mattress top)
const CUFF_ML_PER_S = 5, CUFF_MAX_ML = 10, LIMB_R = 0.0115;
// ---- how the instruments are shown and driven (display and input choices, not anatomy: the anatomy's numbers are all in js/airway_model.js ASSUME)
export const SHOW = { JAW_AT_LIPS: 0.75, JAW_MAX: 1.5, LIPS_OUT_M: 0.016, X_ENTRY_M: -0.010, X_MIN_M: -0.016, X_MAX_M: 0.008, BOX_M: 0.08, CLOSE_M: 0.043, LEVER_PULL_M: 0.02, TUBE_NOMINAL_M: 0.22, TUBE_APPROACH_M: 0.14, GLOTTIS_OPEN_UNRELAXED: 0.6, VIEW_EVERY_S: 0.2, TUBE_GRIP_S_M: 0.08, TUBE_HOLD_OUT_M: 0.010, TUBE_TEETH_M: 0.012, CARRY_SCALE_UPRIGHT: 0.55, JAW_TUBE: 1.2, TUBE_SEAT_BELOW_M: 0.006, TUBE_SEAT_SIDE_M: 0.008, TUBE_HAND_S_M: 0.06 };
/*  JAW_MAX: the figures' mouths open about 22 mm between the incisors at their own full jawOpen; a blade's flange does not fit, so the morph is run past 1
    (37 mm on the bay-1 figure). LIPS_OUT_M: the lips lie this far outside the teeth. X_ENTRY_M: the blade goes in this far to the patient's right of the middle
    (Cooper p. 49: "on the right side of the tongue"). BOX_M: what the operator's picture frames at the teeth. LEVER_PULL_M: the LIFT control dragged this far
    below nothing is the full lever angle. TUBE_GRIP_S_M: where the right hand holds the tube, along it from its machine end (the place the hand's pose was
    solved for: tools/props/hands/arm_airway.py, 110 mm from the connector's end). TUBE_HOLD_OUT_M: how far outside the lips the left hand pinches the tube once the
    laryngoscope is laid down (an engineering assumption; needs faculty review).
    THE TUBE AT THE MOUTH ONCE THE LARYNGOSCOPE IS OUT (JAW_TUBE, TUBE_SEAT_*): ENGINEERING ASSUMPTIONS, NOT CLINICAL CONTENT; THEY NEED FACULTY REVIEW.
    What was wrong (8 Dec 2026, docs/pilot/TUBE-ALIGNMENT.md): the 4 Dec seat DREW the tube from a point 6 mm below the upper incisors on a tighter bend (130 mm) than the airway model's own,
    while the model decided the route, the depth and the cuff from its own teeth point on its own bend: the drawn tip stopped up to 33 mm short of the model's tip. Now there is ONE tube geometry:
      - the point where the tube crosses the incisors' plane is entryNow(): the model's own teeth point (the middle of the opening the blade holds) while a blade is in the mouth, and, once the blade is out, a point
        TUBE_SEAT_BELOW_M below the upper incisors' edge and TUBE_SEAT_SIDE_M (8 mm) to the patient's right (the tube lies against the upper teeth, toward the corner of the mouth), blended with the jaw. The airway model is stepped from that point with the TIP HELD (keepTip: the tip and cuff stay where they are in the airway when the blade comes out; the mark at the incisors is then what it truly is from the new entry: about +1 cm), and the tube is drawn from that same point, on that same bend: tip, cuff, marks and route are the model's.
      - the jaw is held at JAW_TUBE (the figure's own jawOpen morph run to 1.2: about 30 mm between the incisors on the bay-1 figure): measured, it is the smallest opening of a coarse sweep (steps of 0.1) at which
        rays cast along the drawn shaft (centre and eight lines at 0.9 of its radius) meet no tooth with the tube at 22 cm; the shaft slopes through the gap at about 45 degrees to the incisors' long axis because the
        model's larynx lies low in this figure's neck (js/or_view.js says why), so a closer bite would put it through the lower incisors. The lips do not close round the tube.
      - the figure's own tongue is hidden whenever the airway model is shown (js/or_view.js show): the tongue seen through the mouth is the airway asset's, registered with the teeth and the larynx.
        GLOTTIS_OPEN_UNRELAXED: the glottis_open morph when the engine's train-of-four ratio is above 0.7 (assumed). */
// ---- how a hand takes hold (not anatomy)
/*  The head for laryngoscopy (js/head_tilt.js). ENGINEERING ASSUMPTIONS, NEED FACULTY REVIEW: no source was read for these numbers. SNIFF_DEG: how far the face is tipped back
    once "sniffing position" is done; SCOPE_DEG: with the laryngoscope in the hand or in the mouth (the head extended further as the mouth is opened); PAD_M: the pad under the head. */
/*  The blade between the teeth (scopeGeom). ENGINEERING ASSUMPTIONS, NEED FACULTY REVIEW. The drawn blade is turned about its tip so that its tongue side passes CLEAR_LOWER_M from the
    lower incisors: it rides on the tongue and the jaw, and the gap left between its back and the upper incisors is what the eye looks through. CLEAR_UPPER_M: it is never drawn nearer the
    upper incisors than this unless it is rocked back on them (the LEVER closes that to nothing). JAW_LIFT: the full lift opens the jaw to this much of the figure's jaw morph (the bay-1
    figure: 37 mm between the incisors at JAW_MAX 1.5, 47 mm at 1.9); JAW_CAP: the most a tracked hand's own tilt of the handle can open it. LIFT_IN_HEAD_M: of the hand's travel along the handle, at most this much moves the blade IN the head (the tongue and jaw
    give way); the rest LIFTS THE HEAD with the blade (js/head_tilt.js shift). It is per blade: the Macintosh's tip is in the vallecula and 8 mm is enough for the picture to open as the model says
    it does; the Miller's tip lies UNDER the epiglottis, level with the glottis, and has to rise about 20 mm in the head before the folds can be seen past it (measured 9 Dec 2026: grade 2b at
    8 and 16 mm, 2a at 17, 1 at 21), so it is given 0.04 (21 mm of the hand's 30) and the solver turns it about its tip to keep it off the teeth. Measured 9 Dec 2026: drawn moving the whole 30 mm in a head that stayed put, the blade crossed the line of the
    incisors 53 mm further toward the chin and was drawn through the lower teeth. TURN_MAX: the most the blade is turned from the line through the lips to clear the teeth. */
export const TEETH = { CLEAR_UPPER_M: 0.003, CLEAR_LOWER_M: 0.002, JAW_LIFT: 1.9, JAW_CAP: 2.1, LIFT_IN_HEAD_M: { mac: 0.008, miller: 0.04 }, TURN_MAX: 30 * Math.PI / 180 };
export const HEADPOSE = { SNIFF_DEG: 15, SCOPE_DEG: 35, PAD_M: 0.045, PER_S: 5 };
const CAPTURE_M = 0.02, REARM_M = 0.035, EXIT_M = 0.012, HOVER_M = 0.045, REACH_M = 1.3, GRAB_M = 0.15, LIFT_GAIN_2D = 0.5, TAP_PX = 8;
const CSS = `#byHand { position: fixed; z-index: 4; left: calc(8px + env(safe-area-inset-left, 0px)); top: calc(58px + var(--sat, 0px)); max-width: min(330px, calc(100vw - 16px)); padding: 5px 9px; border-radius: 10px; background: var(--glass, rgba(12,14,18,.74)); color: var(--ink, #f4f4f2); font: 500 12px/1.3 'Inter Tight', system-ui, sans-serif; pointer-events: none; backdrop-filter: blur(10px); }
#byHand[hidden] { display: none; } #byHand b { font-weight: 650; font-variant-numeric: tabular-nums; } #byHand i { display: block; font-style: normal; color: var(--dim, #b9c0c4); font-size: 10.5px; }
#byHand.op { transform: translateX(-50%); text-align: center; max-width: min(220px, 52vw); font-size: 11px; padding: 3px 8px; }`;

/** The blade's outline seen from the side, in the model's own frame: its two edges (the one toward the upper teeth, the one toward the tongue) as lines from the joint to the tip,
 *  taken from the blade's own vertices in 3 mm steps along the joint-to-tip line. Used to keep the drawn blade between the teeth (scopeGeom). */
function bladeOutline(obj, tip) { const L = Math.hypot(tip.y, tip.z), cy = tip.y / L, cz = tip.z / L, BIN = 0.003, STEP = 0.002, lo = new Map(), hi = new Map(), a = V(), b = V(), v = V();
  const put = (p) => { const al = p.y * cy + p.z * cz, pe = p.y * cz - p.z * cy, k = Math.round(al / BIN); if (!lo.has(k) || pe < lo.get(k)[0]) lo.set(k, [pe, p.y, p.z]); if (!hi.has(k) || pe > hi.get(k)[0]) hi.set(k, [pe, p.y, p.z]); };
  obj.traverse((o) => { if (!o.isMesh) return; let q = o, blade = false; while (q) { if (/^blade/.test(q.name)) blade = true; q = q.parent; } if (!blade) return; const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, at = (k, out) => obj.worldToLocal(o.localToWorld(out.fromBufferAttribute(P, I ? I.getX(k) : k)));
    for (let t = 0; t + 2 < n; t += 3) for (let e = 0; e < 3; e++) { at(t + e, a); at(t + (e + 1) % 3, b); const m = Math.max(1, Math.ceil(Math.hypot(b.y - a.y, b.z - a.z) / STEP)); for (let k = 0; k <= m; k++) put(v.copy(a).lerp(b, k / m)); } });      /* along every edge, not only at the vertices: a straight blade has few vertices along it */
  const line = (m) => [...m.keys()].sort((x, y) => x - y).map((k) => V(0, m.get(k)[1], m.get(k)[2])); return [line(lo), line(hi)]; }
/** A laryngoscope from a model file: the object, and in its own frame the blade's tip, the lamp and the line of the handle. */
async function loadBlade(world, key) { const g = await world.loadModel(BLADES[key].file), obj = g.scene; obj.name = 'laryngoscope'; obj.userData.blade = key; obj.position.set(0, 0, 0); obj.quaternion.identity(); obj.scale.setScalar(1); obj.updateMatrixWorld(true);
  const at = (n, d) => { const o = obj.getObjectByName(n); return o ? obj.worldToLocal(o.getWorldPosition(V())) : d; }, tip = at('blade_tip', V(0, 0.029, 0.144)), grip = at('grip', V(0, 0.062, 0));
  return { key, obj, tip, outline: bladeOutline(obj, tip), lamp: at('lamp', tip.clone().multiplyScalar(0.6)), gripNode: obj.getObjectByName('grip'), chord: Math.atan2(tip.y, tip.z), handle: [grip.clone().multiplyScalar(0.55), grip.clone().multiplyScalar(2.5)] }; }      /* chord: the angle of the hinge-to-tip line from the model's +Z toward +Y; handle: the part of the handle a hand lifts by */

export async function mountTube({ world, hands, periop, airway }) {
  const [gc, mac, miller, gs, ge, nrm, view] = await Promise.all([world.loadModel('models/airway/circuit_parts.glb'), loadBlade(world, 'mac'), loadBlade(world, 'miller'), world.loadModel('models/airway/syringe_10ml.glb'), world.loadModel('models/airway/ett_75.glb'),
    new THREE.TextureLoader().loadAsync(new URL('../../assets/models/airway/corrugated_normal.png', import.meta.url).href).catch(() => null), mountLarynxView({ world })]);
  const blades = { mac, miller };
  const M = { limb: new THREE.MeshStandardMaterial({ name: 'circuit_limb_hose', color: 0xd3e0e5, roughness: 0.5, transparent: true, opacity: 0.93 }) };
  if (nrm) { nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping; nrm.repeat.set(60, 1); M.limb.normalMap = nrm; M.limb.normalScale = new THREE.Vector2(1.2, 1.2); }

  // ---- the circuit's end: elbow (patient side down, at the origin) and Y-piece; the limbs are rebuilt when an end moves
  const kid = (o, n) => o.children.find((k) => k.name === n || new RegExp('^' + n + '(_\\d+)?$').test(k.name));      /* the loader renames a repeated node name (in, in_1, in_2): look among the part's own children */
  const cEnd = new THREE.Group(); cEnd.name = 'circuit_end'; const elbow = gc.scene.getObjectByName('elbow'), ypiece = gc.scene.getObjectByName('y_piece');
  { cEnd.add(elbow); elbow.position.set(0, 0, 0); elbow.rotation.set(Math.PI, 0, 0); cEnd.updateMatrixWorld(true); elbow.position.sub(kid(elbow, 'in').getWorldPosition(V()));      /* the elbow's patient end at the origin, opening down */
    cEnd.add(ypiece); ypiece.position.set(0, 0, 0); ypiece.rotation.set(Math.PI / 2, 0, -Math.PI / 2); cEnd.updateMatrixWorld(true); ypiece.position.add(kid(elbow, 'out').getWorldPosition(V()).sub(kid(ypiece, 'out').getWorldPosition(V()))); cEnd.updateMatrixWorld(true); }
  const yIn = kid(ypiece, 'in'), yExp = kid(ypiece, 'exp');
  const limbs = [0, 1].map((i) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), M.limb); m.name = i ? 'limb_expiratory' : 'limb_inspiratory'; m.userData.a = V(9, 9, 9); m.userData.b = V(9, 9, 9); m.userData.k = ''; return m; });
  /** One limb through a list of points of the room (the first at the Y-piece, the last at the machine). */
  function runLimb(mesh, pts) { const u = mesh.userData, a = pts[0], b = pts[pts.length - 1], key = pts.length + ':' + pts[Math.min(3, pts.length - 1)].toArray().map((v) => v.toFixed(3)).join(','); if (u.a.distanceToSquared(a) < 4e-6 && u.b.distanceToSquared(b) < 4e-6 && u.k === key) return; u.a.copy(a); u.b.copy(b); u.k = key;
    mesh.geometry.dispose(); mesh.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 96, LIMB_R, 12); }

  // ---- the tube: assets/models/airway/ett_75.glb, built in Blender by tools/props/airway/build_ett.py (what is from ISO 5361 / 5356-1 and what is assumed is said there)
  const tube = ge.scene; tube.name = 'tracheal_tube';
  const parts = (() => { const n = (k) => tube.getObjectByName(k), morph = (o) => (o && o.morphTargetDictionary && o.morphTargetDictionary.inflate != null ? o : null); return { top: n('conn'), balloon: n('pilot_balloon'), valve: n('pilot_valve'), stylet: n('stylet'), ring: n('stylet_handle'), mouth: n('mouth'), tip: n('tip'), grip: n('grip'), cuffMesh: morph(n('cuff')), balloonMesh: morph(n('pilot_balloon_mesh')) }; })();
  /* The tube's hand grip node (js/or_tube.js, XR hands): the model's own `grip` node is 115 mm from the machine end. With the grip fixed on the tube, a hand reaches 22 cm of tube past the teeth only if it holds it at about 60 mm from that end (32 cm tube; the hand stops at the lips), so the node is put there (SHOW.TUBE_HAND_S_M, 9 Dec 2026: an engineering assumption; a person re-grips, this build does not model that). Nothing else reads it but the grab tests. */
  if (parts.grip) { const R0 = 0.14, th = SHOW.TUBE_HAND_S_M / R0; tube.updateWorldMatrix(true, true); const w = tube.localToWorld(V(0, R0 * (1 - Math.cos(th)), R0 * Math.sin(th))); if (parts.grip.parent) parts.grip.parent.updateWorldMatrix(true, false), parts.grip.position.copy(parts.grip.parent.worldToLocal(w)); }
  const TT = (() => { let j = {}; try { j = JSON.parse(tube.getObjectByName('ett').userData.ett); } catch (e) { /* tubeFrom has the model's own numbers as defaults */ } return tubeFrom(j); })(), ETT = { R: TT.R, LEN: TT.len };
  tube.position.set(0, 0, 0); tube.quaternion.identity(); tube.updateMatrixWorld(true);
  const syringe = gs.scene; syringe.name = 'cuff_syringe'; const plunger = syringe.getObjectByName('plunger'), SY = (() => { try { return JSON.parse(syringe.getObjectByName('syringe_10ml').userData.syringe); } catch (e) { return { travel_m_per_mL: 0.0060558 }; } })();
  for (const o of [mac.obj, miller.obj, syringe, cEnd, tube]) o.traverse((q) => { if (q.isMesh) { q.castShadow = false; } });
  for (const o of [mac.obj, miller.obj, tube]) o.traverse((q) => { if (q.isMesh) q.renderOrder = view.ORDER.tools; }); view.tools.push(mac.obj, miller.obj, tube);      /* drawn after the mouth's portal (js/or_view.js), so that what is inside the mouth is seen */
  for (const o of [mac.obj, miller.obj, tube]) o.traverse((q) => { if (!q.isMesh) return; for (const m of Array.isArray(q.material) ? q.material : [q.material]) { if (/steel_blade|light_guide/.test(m.name)) { m.envMapIntensity = 0.3; m.roughness = Math.max(m.roughness, 0.42); } if (/ett_pvc|ett_cuff/.test(m.name)) { m.envMapIntensity = 0.2; m.color.multiplyScalar(m.name === 'ett_cuff' ? 0.7 : 0.82); if (m.name === 'ett_pvc' && m.transparent) m.opacity = Math.max(m.opacity, 0.85); if (m.name === 'ett_cuff' && m.transparent) m.opacity = Math.min(m.opacity, 0.32); } } });      /* in the mouth the polished blade mirrored the room as a white patch, and the tube's tip was a white smear: less mirror, more of the tube's own colour */
  // The handle above the hinge stands between the eye and the mouth. In the operator's view it is drawn as a faint outline (a drawing convention, said in the review notes): it hides nothing.
  const ghostM = new THREE.MeshBasicMaterial({ color: 0xdfe8ee, transparent: true, opacity: 0.13, depthWrite: false }), handles = [mac.obj, miller.obj].flatMap((o) => { const out = []; const h = o.getObjectByName('handle'); if (h) h.traverse((q) => { if (q.isMesh) out.push({ q, m: q.material }); }); return out; });
  const ghost = (on) => { for (const h of handles) { h.q.material = on ? ghostM : h.m; h.q.userData.ghost = !!on; } };
  let scope = mac.obj;      // the laryngoscope in use (the other lies where it lives)

  // ---- the tube flexes: every mesh of the model is one circular arc of radius R in its YZ plane from the machine end at the origin (centre (0, R, 0)).
  // rebend(Rb) moves every vertex to the same place along and around an arc of radius Rb (the straight parts behind the origin are untouched), and the
  // model's anchors with them. The cuff's inflate morph is turned the same way. Done on the vertices themselves so that everything that reads the tube
  // (the picture, the identity picture of js/or_view.js, the hands' rays) reads the same shape.
  { const tn = tube.getObjectByName('tip'); if (tn) { const th = ETT.LEN / ETT.R; tn.position.set(0, ETT.R * (1 - Math.cos(th)), ETT.R * Math.sin(th)); tn.quaternion.setFromAxisAngle(V(1, 0, 0), -th - Math.PI / 2); tn.updateMatrix(); } }      /* the file's own `tip` node sits 6 mm short of the centre line's end: put it at the end so that the re-bend carries it with the tip (nothing reads it, but nothing can read a stale tip) */
  const bend = (() => { const R = ETT.R, items = [], anchors = []; let cur = R, kink = 0, piv = null, baked = { R, K: 0, piv: null };      /* piv (9 Dec 2026, XR only): the part outside the teeth turned as one piece about the teeth point by piv.q (K: that point, in the model's own frame), so that the proximal end stays in the tracked hand. null in the flat game: nothing below changes */
    tube.traverse((o) => { if (o === tube) return; const idt = o.parent === tube ? o.matrix.equals(new THREE.Matrix4()) : false;
      if (o.isMesh) { const g = o.geometry, p = g.attributes.position; if (!p || !(o.parent === tube ? idt : o.parent.matrix.equals(new THREE.Matrix4()) && o.matrix.equals(new THREE.Matrix4()))) return; items.push({ g, p0: p.array.slice(), n0: g.attributes.normal ? g.attributes.normal.array.slice() : null, m0: (g.morphAttributes.position || []).map((a) => a.array.slice()) }); }
      else if (o.parent === tube && !o.children.some((c) => c.isMesh)) anchors.push({ o, p0: o.position.clone(), q0: o.quaternion.clone() }); });
    /* The tube is the model's own arc (radius R, from the machine end) up to `kink` metres, where it crosses the teeth, and from there a circle of radius Rb that continues it with the same tangent and the same side to bow to (the part outside the mouth keeps the shape the tube is made in; the part inside conforms to the airway). kink = 0 is one arc of radius Rb, as before. */
    const geom = (Rb, sK) => { const thk = sK / R, sn = Math.sin(thk), cs = Math.cos(thk); return { Cy: R * (1 - cs), Cz: R * sn, Ty: sn, Tz: cs, Ny: cs, Nz: -sn, Rb, sK }; };
    const map = (y, z, G, out) => { if (z <= 0) { out.y = y; out.z = z; out.d = 0; out.out = true; return out; } const th = Math.atan2(z, R - y), rho = R - Math.hypot(z, R - y), s = th * R; if (s <= G.sK) { out.y = y; out.z = z; out.d = 0; out.out = true; return out; } out.out = false;
      const ph = (s - G.sK) / G.Rb, sp = Math.sin(ph), cp = Math.cos(ph), a = G.Rb * sp, b = G.Rb * (1 - cp); out.y = G.Cy + a * G.Ty + b * G.Ny + rho * (cp * G.Ny - sp * G.Ty); out.z = G.Cz + a * G.Tz + b * G.Nz + rho * (cp * G.Nz - sp * G.Tz); out.d = (s - G.sK) * (1 / G.Rb - 1 / R); return out; }, o = { y: 0, z: 0, d: 0, out: false };
    const pvq = new THREE.Quaternion(), pvv = V(), pvK = V(), pvSame = (a, b) => (!a && !b) || (!!a && !!b && Math.abs(a.q.x * b.q.x + a.q.y * b.q.y + a.q.z * b.q.z + a.q.w * b.q.w) > 1 - 1e-8 && a.K.distanceToSquared(b.K) < 1e-10);
    const pvRot = (arr, i, qq) => { pvv.set(arr[i], arr[i + 1], arr[i + 2]).applyQuaternion(qq); arr[i] = pvv.x; arr[i + 1] = pvv.y; arr[i + 2] = pvv.z; };      /* a direction (a normal, a morph delta) turned by the pivot */
    const turn = (arr, i, d, src) => { const c = Math.cos(d), s = Math.sin(d), y = src[i + 1], z = src[i + 2]; arr[i] = src[i]; arr[i + 1] = y * c + z * s; arr[i + 2] = -y * s + z * c; };      /* the tube's tangent turns by -d about X (the arc opens toward +Y) */
    return { get radius() { return cur; }, get kink() { return kink; }, get pivoted() { return !!piv; },
      /** The shape (radius, kink) that at() reports from now on, without moving the mesh: the pivot is computed from it and then to() bakes both (js/or_tube.js tubePose). */
      peek(Rb, sK = 0) { cur = clamp(Rb, 0.06, 50); kink = Math.max(0, sK); },
      /** A point of the centre line s metres from the machine end, its tangent and its inward normal (the way it bends), in the model's own frame, at the present shape. */
      at(s, p = V(), T = V(), N = V()) { if (s <= kink || cur === R) { const th = s / R, sn = Math.sin(th), cs = Math.cos(th); p.set(0, R * (1 - cs), R * sn); T.set(0, sn, cs); N.set(0, cs, -sn); if (piv && s <= kink) { p.sub(piv.K).applyQuaternion(piv.q).add(piv.K); T.applyQuaternion(piv.q); N.applyQuaternion(piv.q); } return { p, T, N }; } const G = geom(cur, kink), ph = (s - kink) / cur, sp = Math.sin(ph), cp = Math.cos(ph);
        p.set(0, G.Cy + cur * sp * G.Ty + cur * (1 - cp) * G.Ny, G.Cz + cur * sp * G.Tz + cur * (1 - cp) * G.Nz); T.set(0, cp * G.Ty + sp * G.Ny, cp * G.Tz + sp * G.Nz); N.set(0, cp * G.Ny - sp * G.Ty, cp * G.Nz - sp * G.Tz); return { p, T, N }; },
      /** The centre of the circle the tube lies on beyond the teeth, in the model's own frame. */
      centre(out = V()) { const G = geom(cur, kink); return out.set(0, G.Cy + cur * G.Ny, G.Cz + cur * G.Nz); },
      /** The distance along the centre line of the point of the centre line nearest a point (y, z) of the model's own frame (for reading the mesh). */
      sOf(y, z) { if (z <= 0) return z; const sn = Math.atan2(z, R - y) * R; if (cur === R || sn <= kink) return sn; const G = geom(cur, kink), cy = G.Cy + cur * G.Ny, cz = G.Cz + cur * G.Nz, uy = y - cy, uz = z - cz; return kink + cur * Math.atan2(uy * G.Ty + uz * G.Tz, -(uy * G.Ny + uz * G.Nz)); },
      to(Rb, sK = 0, pv = null) { Rb = clamp(Rb, 0.06, 50); sK = Math.max(0, sK); if (Math.abs(1 / Rb - 1 / baked.R) < 2e-3 && Math.abs(sK - baked.K) < 4e-4 && pvSame(pv, baked.piv)) return false; cur = Rb; kink = sK; baked = { R: Rb, K: sK, piv: pv ? { q: pv.q.clone(), K: pv.K.clone() } : null }; piv = baked.piv; const G = geom(Rb, sK); if (piv) { pvq.copy(piv.q); pvK.copy(piv.K); }
        for (const it of items) { const a = it.g.attributes.position.array, n = it.g.attributes.normal ? it.g.attributes.normal.array : null; for (let i = 0; i < a.length; i += 3) { map(it.p0[i + 1], it.p0[i + 2], G, o); a[i] = it.p0[i]; a[i + 1] = o.y; a[i + 2] = o.z; if (n) turn(n, i, -o.d, it.n0); it.m0.forEach((m0, k) => turn(it.g.morphAttributes.position[k].array, i, -o.d, m0));
            if (piv && o.out) { pvv.set(a[i], a[i + 1], a[i + 2]).sub(pvK).applyQuaternion(pvq).add(pvK); a[i] = pvv.x; a[i + 1] = pvv.y; a[i + 2] = pvv.z; if (n) pvRot(n, i, pvq); it.m0.forEach((m0, k) => pvRot(it.g.morphAttributes.position[k].array, i, pvq)); } }
          it.g.attributes.position.needsUpdate = true; if (n) it.g.attributes.normal.needsUpdate = true; (it.g.morphAttributes.position || []).forEach((m) => { m.needsUpdate = true; }); it.g.computeBoundingSphere(); it.g.computeBoundingBox(); }
        for (const an of anchors) { map(an.p0.y, an.p0.z, G, o); an.o.position.set(an.p0.x, o.y, o.z); an.o.quaternion.copy(an.q0).premultiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), o.d)); if (piv && o.out) { an.o.position.sub(pvK).applyQuaternion(pvq).add(pvK); an.o.quaternion.premultiply(pvq); } } tube.updateMatrixWorld(true); return true; } }; })();
  /** A point of the tube's centre line s metres from its machine end, in the model's own frame, at its present bend. */
  const onTube = (s, out = V()) => bend.at(s, out).p;
  // ---- the numerals the model does not have (assets flagged: "depth lines without numerals"): the centimetres from the tip, drawn at each of the model's own marks, three round the tube
  const numerals = (() => { const grp = new THREE.Group(); grp.name = 'tube_numerals'; const list = [];
    for (const m of TT.marks) { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 40; const g = cv.getContext('2d'); g.fillStyle = '#10161c'; g.font = '700 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(Math.round(m * 100)), 32, 22);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      for (const a of [0, 2.1, -2.1]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.0078, 0.0049), mat); q.renderOrder = view.ORDER.tools + 1; q.userData.noOcclude = true; grp.add(q); list.push({ q, s: ETT.LEN - m + 0.0052, a }); } }
    tube.add(grp); const f = new THREE.Matrix4(), r = TT.od / 2 + 0.0002, nP = V(), nT = V(), nN = V(), X1 = V(1, 0, 0);
    return { place() { for (const { q, s, a } of list) { { const g = bend.at(s, nP, nT, nN); f.makeBasis(X1, nN, nT).setPosition(g.p); } const c = Math.cos(a), sn = Math.sin(a), out = V(sn, c, 0).transformDirection(f), along = V(0, 0, 1).transformDirection(f); q.position.setFromMatrixPosition(f).addScaledVector(out, r); q.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, V().crossVectors(out, along), out)); } } }; })(); numerals.place();

  let ctx = null, C = null, inRoom = false, T = null, st = null, lastP = null, A = view.A, paths = {}, prev = { inProg: false, tubed: false, tube: false, bladeout: false, blade: false, circuit: false, stylet: false, cuff: false }, said = { text: '', at: 0 }, anims = [], readout = '', lastAxis = null, restAim = null;
  let pendingTube = false, last = bladeStep(A, {}), op = null, live = true, selfAct = false, viewT = 0, report = null, armShow = null;
  const input = mountHandInput({ world }), drags = new Map(), cam = world.camera, ui = mountLxUI({ host: document.getElementById('world') || document.body, world });
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const chip = document.createElement('div'); chip.id = 'byHand'; chip.hidden = true; chip.setAttribute('aria-live', 'polite'); (document.getElementById('world') || document.body).appendChild(chip);
  const blank = () => ({ manual: true, circuitAt: 'mask', styletIn: true, syringeDocked: false, cuffMl: 0, inflating: null, jaw: 0, elm: false, zoom: false, tubeIn: false, tubeCredit: null, disclosed: '',
    scope: { blade: 'mac', where: 'home', s: 0, x: SHOW.X_ENTRY_M, lift: 0, lever: 0, entryX: null, tip: V(), armed: true, out: 0, pose: false }, tube: { where: 'home', m: tubeNew(), aim: [0, 0], approach: SHOW.TUBE_APPROACH_M, tip: V(), armed: true, out: 0, pose: false },
    record: { blade: null, tube: null, bladeout: null, view: null, maxLift: 0, maxLeverRad: 0, dentalContacts: 0, elmUsed: false, attempts: [], events: [] } });
  const tableV = () => (ctx ? ctx.TABLE : V(world.level.stations.or.table[0], 0.9, world.level.stations.or.table[1]));
  function ensure() { if (inRoom) return; inRoom = true; const Tb = world.level.stations.or.table, at = V(Tb[0], 1.0, Tb[1] - 0.8); for (const o of [mac.obj, miller.obj, syringe, cEnd, tube, ...limbs]) world.place(o, { at, room: 'or', envI: 0.5, shadow: false }); }
  const snap = () => C.runner.snapshot(), tubed = () => !!C && snap().airwayDevice === 'intubated', inProg = () => !!C && !!snap().intubationInProgress, B = () => blades[st.scope.blade];
  const inLumen = () => !!st && st.tube.where === 'mouth' && st.tube.m.route !== 'pharynx', placed = inLumen;
  function refuse(text) { const now = performance.now(); if (said.text === text && now - said.at < 3000) return; said = { text, at: now }; ctx.say(text, false); }
  const note = (id, text) => { if (C.done[id]) C.done[id].note = text; }, log = (what, more = {}) => { st.record.events.push({ t: +C.runner.simTime.toFixed(1), what, ...more }); if (st.record.events.length > 400) st.record.events.shift(); };

  // ---- the two blades' lines through the mouth, in the airway model's frame (the anatomy is the asset's; the mouth is the figure's)
  function bladePath(kind) { if (paths[kind]) return paths[kind]; const a = (p) => V(...p), u = a(A.u), w = a(A.w), m = a(A.mouth), lips = m.clone().addScaledVector(u, -SHOW.LIPS_OUT_M), deep = m.clone().addScaledVector(u, A.depth.deep + 0.008).addScaledVector(w, A.aFront(A.eso));
    const seat = kind === 'miller' ? (A.millerSeat ? a(A.millerSeat) : a(A.epi0).addScaledVector(u, K('MILLER_CAPTURE_FULL_M') + 0.002).addScaledVector(w, -K('MILLER_POSTERIOR_M') - 0.001 - Math.max(0, A.aFront(A.epi0)))) : a(A.macSeat);      /* where this blade's tip lifts from: the asset's own seat anchors when it has them */
    const pts = kind === 'miller' ? [lips, m, m.clone().lerp(seat, 0.5).addScaledVector(w, 0.002), seat.clone().addScaledVector(u, -0.014).addScaledVector(w, -0.002), seat, deep]
      : [lips, m, m.clone().lerp(seat, 0.5).addScaledVector(w, 0.006), seat, seat.clone().addScaledVector(u, 0.010).addScaledVector(w, -0.006), deep];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); curve.arcLengthDivisions = 400; const L = curve.getLength(), at = (s, out = V()) => curve.getPointAt(clamp(s / L, 0, 1), out), tan = (s, out = V()) => curve.getTangentAt(clamp(s / L, 0, 1), out);
    let seatS = 0, best = 1e9, teethS = L; for (let i = 0; i <= 800; i++) { const s = L * i / 800, p = at(s, s1), d = p.distanceTo(seat); if (d < best) { best = d; seatS = s; } if (teethS === L && A.dAlong(p.toArray()) >= K('TEETH_IN_M')) teethS = s; }
    const atX = (s, out = V()) => (s < 0 ? at(0, out).addScaledVector(tan(0, V()), s) : at(s, out));      /* the path carried on straight outward from the lips, for the XR hand's solve only (a tip outside the lips): for s >= 0 it is at() */
    return (paths[kind] = { kind, curve, L, at, atX, tan, lips, seat, seatS, teethS, u, w }); }
  const rootQ = new THREE.Quaternion(), toW = (v) => ctx.P.root.localToWorld(v), toL = (v) => ctx.P.root.worldToLocal(v), dirW = (v) => v.applyQuaternion(ctx.P.root.getWorldQuaternion(rootQ)), dirL = (v) => v.applyQuaternion(ctx.P.root.getWorldQuaternion(rootQ).invert());
  const hover = (tip, E, out = V()) => out.copy(tip).setY(Math.max(tip.y, E.y) + HOVER_M * smooth(CAPTURE_M, 0.075, Math.hypot(tip.x - E.x, tip.z - E.z)));
  const X = V(1, 0, 0), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), s1 = V(), s2 = V(), q1 = new THREE.Quaternion();
  const REGM = () => view.holder.matrix;      // the airway model's frame in the patient's frame (js/or_view.js register)
  const aToL = (v) => v.applyMatrix4(REGM()), lToA = (v) => v.applyMatrix4(m2.copy(REGM()).invert()), aDirToL = (v) => v.transformDirection(REGM()), lDirToA = (v) => v.transformDirection(m2.copy(REGM()).invert());
  let xrPoseHook = null;      // js/xr_hands.js (8 Dec 2026): called with each tool's pose as the game has it, may replace it (in the patient's frame) while a tracked hand holds the tool free in the air

  // ---- XR, a tracked hand holds an instrument that is IN THE MOUTH (9 Dec 2026; docs/pilot/XR-GRIPS.md, "Seated"). EMULATED ONLY: nothing here has been seen on a headset.
  // Before: the hand's DISPLACEMENT was resolved onto the blade's line / the tube's line and the instrument's orientation came from the airway path alone, so the drawn hand left the tracked wrist (up to
  // 128 mm / 87 degrees for the blade, 445 mm / 140 degrees for the tube). Now, when the feed carries `held` (js/xr_hands.js: where the hand's own grip would hold the instrument), the hand is mapped ABSOLUTELY:
  //   blade: the state (path position s, sweep x, lift) whose blade tip, with the handle turned about the tip toward the hand's handle direction, puts the handle's grip point nearest the hand's (seatScope);
  //   tube: the depth at which the hand's grip point is where the tube's grip point would be (seatTube), the tube outside the teeth turned about the teeth point to lie to the hand (tubePivot).
  // Everything that decides what the anatomy does (the path, the teeth, the epiglottis, the route, the cords, the cuff) is still moveScope / moveTube / the airway model: this only chooses their inputs. All limits are
  // ENGINEERING ASSUMPTIONS and need faculty review: the handle may swing 35 degrees about the blade tip, the tube may be turned 45 degrees at the teeth, a step is at most 0.6 m/s (4 to 30 mm a frame).
  const SEAT = { SWING_SCOPE: 35 * Math.PI / 180, KINK_TUBE: 45 * Math.PI / 180, ROLL_TUBE: 90 * Math.PI / 180, STEP_PER_S: 0.6, STEP_MIN_M: 0.004, STEP_MAX_M: 0.03, TAU_S: 0.04, TAU_AIM_S: 0.3, FRESH_MS: 250, OFF_WHY_M: 0.012, EXIT_M: CAPTURE_M + 0.008, EXIT_DEEP_M: 0.010, EXIT_DEEP_TUBE_M: 0.010 };      /* EXIT_*: how far outside the lips the hand's tip has to be before the instrument comes out. Just caught (within CAPTURE_M of the lips) it has to be beyond where it was caught and a little more; an instrument that has been in comes out at 1 cm */
  const sv = V(), qs = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const holdFresh = (o) => !!o.hold && performance.now() - o.hold.t < SEAT.FRESH_MS;
  /** The least turn that carries unit vector a onto b, at most `max` radians of it. */
  function swingQ(a, b, max, out) { out.setFromUnitVectors(a, b); const ang = 2 * Math.acos(clamp(out.w, -1, 1)); if (ang > max) out.copy(qa.identity().slerp(out, max / ang)); return out; }
  const solve3 = (A, b) => { const m = new THREE.Matrix3().set(A[0][0], A[0][1], A[0][2], A[1][0], A[1][1], A[1][2], A[2][0], A[2][1], A[2][2]); if (Math.abs(m.determinant()) < 1e-30) return null; m.invert(); const e = m.elements;
    return [e[0] * b[0] + e[3] * b[1] + e[6] * b[2], e[1] * b[0] + e[4] * b[1] + e[7] * b[2], e[2] * b[0] + e[5] * b[1] + e[8] * b[2]]; };
  const tubeGripS = () => { const tb = st.tube; if (tb.where === 'mouth') return clamp(ETT.LEN - tb.m.L - SHOW.LIPS_OUT_M - SHOW.TUBE_HOLD_OUT_M, 0.03, 0.14); return SHOW.TUBE_HAND_S_M; };      /* the place on the tube the hand holds it: where the game's grip point was when the hand took it, kept as the tube slides */
  const dtOf = (d) => { const now = performance.now(), dt = clamp((now - (d.tAbs || now - 16)) / 1000, 0.004, 0.12); d.tAbs = now; return { now, dt, cap: clamp(SEAT.STEP_PER_S * dt, SEAT.STEP_MIN_M, SEAT.STEP_MAX_M) }; };
  /** The hand's grip point and axis, smoothed a little (a one-pole filter, TAU_S = 40 ms: ENGINEERING ASSUMPTION): tracked joints carry a few millimetres and degrees of noise, and the tip of a blade is 25 cm from the wrist. */
  const smoothHeld = (d, g, u, dt, q = null) => { const k = 1 - Math.exp(-dt / SEAT.TAU_S); if (!d.sm) d.sm = { g: g.clone(), u: u.clone(), q: q ? q.clone() : null }; else { d.sm.g.lerp(g, k); d.sm.u.lerp(u, k).normalize(); if (q && d.sm.q) d.sm.q.slerp(q, k); } return d.sm; };
  /** The hand's whole orientation of the instrument (a rotation, in the airway model's frame) from the matrix the hand implies (room frame). */
  const heldQ = (t) => { const M = new THREE.Matrix4().fromArray(t.held.m).premultiply(ctx.P.root.matrixWorld.clone().invert()).premultiply(m2.copy(REGM()).invert()), q = new THREE.Quaternion(); M.decompose(sv, q, s2); return q; };
  /** The turn from the model's own orientation q to the hand's qh, at most `max` radians of it (the blade cannot be swung further than the mouth allows). */
  function turnTo(q, qh, max, out) { out.copy(qh).multiply(qa.copy(q).invert()); if (out.w < 0) out.set(-out.x, -out.y, -out.z, -out.w); const ang = 2 * Math.acos(clamp(out.w, -1, 1)); if (ang > max) out.copy(qb.identity().slerp(out, max / ang)); return out; }
  /** The laryngoscope in the mouth, a hand on the handle. */
  function seatScope(d, t, sc) { const P = bladePath(sc.blade), b = B(), { now, dt, cap } = dtOf(d), sm = smoothHeld(d, lToA(toL(t.held.g.clone())), lDirToA(dirL(t.held.u.clone())).normalize(), dt, heldQ(t)), hg = sm.g, hu = sm.u, qh = sm.q, gl = t.held.gl, ul = t.held.ul, arm = gl.clone().sub(b.tip);
    const ev = (p, out) => { const g = scopeGeom(sc, { s: p[0], x: p[1], lift: p[2] }), Qs = swingScope(g, qh, qs); return out.copy(arm).applyQuaternion(g.q).applyQuaternion(Qs).add(g.tip).addScaledVector(g.h, g.carry - carried); };      /* the head goes with the lift (TEETH.LIFT_IN_HEAD_M): the asset's frame is where the head is NOW, so the part of this state's lift that would carry the head further is added here */
    const lo = [-0.05, SHOW.X_MIN_M, 0], hi = [P.L, SHOW.X_MAX_M, 1], eps = [0.001, 0.001, 0.03], p = [sc.s, sc.x, sc.lift], a0 = V(), a1 = V(), r = V();
    for (let it = 0; it < 4; it++) { ev(p, a0); r.copy(hg).sub(a0); if (r.length() < 1e-4) break; const J = [];
      for (let k = 0; k < 3; k++) { const q2 = p.slice(); q2[k] += eps[k]; ev(q2, a1); J.push(a1.clone().sub(a0).divideScalar(eps[k])); }
      const A = [0, 1, 2].map((i) => [0, 1, 2].map((j) => J[i].dot(J[j]) + (i === j ? 1e-7 : 0))), dp = solve3(A, [0, 1, 2].map((i) => J[i].dot(r))); if (!dp) break; for (let k = 0; k < 3; k++) p[k] = clamp(p[k] + dp[k], lo[k], hi[k]); }
    if (sc.s > P.teethS) d.deep = true;
    const sT = p[0]; p[0] = Math.max(0, sT); sc.out = Math.max(0, -sT);      // a tip outside the lips: the blade is held at the lips (the line carried on outward is for the solve only); it comes out once the hand's tip is past where it was caught (CAPTURE_M) and a little more
    if (sc.out > (d.deep ? SEAT.EXIT_DEEP_M : SEAT.EXIT_M)) { sc.s = 0; sc.hold = null; sc.rep = null; leaveMouth('scope'); return; }
    const dS = p[0] - sc.s, dX = p[1] - sc.x, dLM = (p[2] - sc.lift) * K('LIFT_M'), len = Math.abs(dS) + Math.abs(dX) + Math.abs(dLM), f = len > cap ? cap / len : 1, s0 = sc.s;
    sc.pose = true; anims = anims.filter((a) => a.tool !== 'scope'); moveScope(dS * f, dLM * f, dX * f);
    if (sc.where !== 'mouth') { sc.hold = null; sc.rep = null; return; }
    sc.hold = { qh: qh.clone(), t: now };
    ev([sc.s, sc.x, sc.lift], a0); const off = a0.distanceTo(hg), axAng = 2 * Math.acos(clamp(Math.abs(qh.dot(scopeGeom(sc).q)), 0, 1)), why = [];
    if (off > SEAT.OFF_WHY_M || axAng > SEAT.SWING_SCOPE) { if (axAng > SEAT.SWING_SCOPE) why.push('the blade cannot be turned further about its tip (the mouth)');
      if (p[0] >= P.L - 1e-3) why.push('the blade tip is at the end of its path'); if (p[1] <= SHOW.X_MIN_M + 1e-4 || p[1] >= SHOW.X_MAX_M - 1e-4) why.push('the blade cannot go further across the mouth'); if (p[2] <= 1e-3) why.push('the blade cannot be lowered below the tongue'); if (p[2] >= 1 - 1e-3) why.push('full lift: the handle cannot be raised further');
      if (Math.abs(sc.s - (s0 + dS * f)) > 1.5e-3) why.push('the blade is held at the teeth'); if (!why.length && f < 1) why.push('moving faster than the step limit'); if (!why.length) why.push('the blade state the hand implies is not one the model has'); }
    sc.rep = { offM: off, angDeg: Math.max(0, axAng - SEAT.SWING_SCOPE) * 180 / Math.PI, swingDeg: Math.min(axAng, SEAT.SWING_SCOPE) * 180 / Math.PI, why: why.length ? why.join('; ') : null }; }
  /** The tube in the mouth, a hand on the shaft outside the lips. */
  function seatTube(d, t, tb) { const m = tb.m, { now, dt, cap } = dtOf(d), sm = smoothHeld(d, lToA(toL(t.held.g.clone())), lDirToA(dirL(t.held.u.clone())).normalize(), dt), hg = sm.g.clone(), hu = sm.u.clone(), E = entryNow(), R = ETT.R; if (d.sg == null) d.sg = tubeGripS();
    const want = ETT.LEN - d.sg - arcOf(hg.distanceTo(E), R);      // the depth at which the tube's grip point lies where the hand's is (the chord from the teeth point to the hand is the chord of the tube's own arc)
    if (m.route === 'pharynx' && m.L < 0.03 && hg.distanceTo(E) < 0.35) { const c = E.clone().sub(hg).normalize(), tE = c.clone().multiplyScalar(2 * c.dot(hu)).sub(hu).normalize(), eso = V(...A.eso), fw = V(...A.aimFwd), n = V(1, 0, 0).cross(fw), k = tE.dot(n);      /* the way the tube points at the teeth: the hand's axis mirrored about the chord (a circular arc turns by the same angle either side of its chord). Read while the tip is in the first 3 cm, then kept (as the displacement version did) */
      if (Math.abs(k) > 1e-4) { const P = E.clone().addScaledVector(tE, eso.clone().sub(E).dot(n) / k).sub(eso), ax = P.x / K('AIM_SPAN_LAT_M'), ay = P.dot(fw) / K('AIM_SPAN_AP_M'), ka = 1 - Math.exp(-dt / SEAT.TAU_AIM_S); d.aim = d.aim ? [d.aim[0] + (ax - d.aim[0]) * ka, d.aim[1] + (ay - d.aim[1]) * ka] : [ax, ay]; setAim(d.aim[0], d.aim[1]); } }      /* a longer filter for the aim: the line from the teeth to the aim surface is 10 to 15 cm long and the hand's axis is read over a 25 cm lever */
    tb.pose = true; anims = anims.filter((a) => a.tool !== 'tube'); tb.out = Math.max(0, -want);      // as the blade: a hand past the lips holds the tube at the lips; it comes out (the case's own Extubate, if the engine has it: js/or_emerge.js) once the tip the hand implies is outside the lips by more than the place it was caught (CAPTURE_M) and a little more
    { let outside = false; if (t.held.m) { const th = ETT.LEN / R, tipH = lToA(toL(V(0, R * (1 - Math.cos(th)), R * Math.sin(th)).applyMatrix4(new THREE.Matrix4().fromArray(t.held.m)))), lipsA = V(...A.tubeEntry).addScaledVector(V(...A.u), -SHOW.LIPS_OUT_M), dv = tipH.sub(lipsA); if (m.L > 0.04) d.deep = true; outside = dv.dot(V(...A.u)) < 0 && dv.length() > (d.deep ? SEAT.EXIT_DEEP_TUBE_M : CAPTURE_M + 0.04); }
      if (outside && want < 0) { if (leaveMouth('tube')) { tb.hold = null; tb.rep = null; return; } tb.out = 0; } }
    moveTube(clamp(Math.max(0, want) - m.L, -cap, cap));
    if (tb.where !== 'mouth') { tb.hold = null; tb.rep = null; return; }
    tb.hold = { g: hg, u: hu, sg: d.sg, t: now, want }; const res = m.L - want; let why = null;
    if (Math.abs(res) > SEAT.OFF_WHY_M) why = (performance.now() - said.at < 700 ? said.text : null) || (m.stop ? 'the tube goes no farther in this build\'s model' : m.blocked ? 'the tube meets resistance (' + m.state + ')' : Math.abs(res) > cap * 2 ? 'moving faster than the step limit' : 'the model holds the tube at ' + (m.L * 100).toFixed(1) + ' cm (' + m.state + ')');
    tb.rep = { resM: res, why }; }
  /** The part of the tube outside the teeth, turned as one piece about the teeth point so that the hand's grip point is on it and its axis there lies along the hand's: first the least turn that carries the chord to the grip point onto the chord to the hand, then a roll about that chord. */
  function tubePivot(M, hd, kk) { const tb = st.tube, R = ETT.R, sg = hd.sg; tb.piv = null; if (!(sg < kk - 0.004)) return null;
    const th0 = sg / R, thK = kk / R, Cg = V(0, R * (1 - Math.cos(th0)), R * Math.sin(th0)), Tg = V(0, Math.sin(th0), Math.cos(th0)), Kp = V(0, R * (1 - Math.cos(thK)), R * Math.sin(thK));
    const Mi = new THREE.Matrix4().copy(M).invert(), gL = hd.g.clone().applyMatrix4(Mi), uL = hd.u.clone().transformDirection(Mi), v = Cg.clone().sub(Kp), w = gL.clone().sub(Kp), lv = v.length(), lw = w.length(); if (lv < 1e-4 || lw < 1e-4) return null;
    const c = w.clone().divideScalar(lw), Q = new THREE.Quaternion().setFromUnitVectors(v.clone().divideScalar(lv), c), t1 = Tg.clone().applyQuaternion(Q), t1p = t1.clone().addScaledVector(c, -t1.dot(c)), dp = uL.clone().addScaledVector(c, -uL.dot(c)); let roll = 0;
    if (t1p.length() > 1e-3 && dp.length() > 1e-3) roll = clamp(Math.atan2(c.dot(V().crossVectors(t1p, dp)), t1p.dot(dp)), -SEAT.ROLL_TUBE, SEAT.ROLL_TUBE);
    Q.premultiply(qb.setFromAxisAngle(c, roll)); if (Q.w < 0) Q.set(-Q.x, -Q.y, -Q.z, -Q.w); const want = 2 * Math.acos(clamp(Q.w, -1, 1)); if (want > SEAT.KINK_TUBE) Q.copy(qa.identity().slerp(Q, SEAT.KINK_TUBE / want));
    const gP = Kp.clone().add(v.clone().applyQuaternion(Q)), tP = Tg.clone().applyQuaternion(Q); tb.piv = { kinkDeg: Math.min(want, SEAT.KINK_TUBE) * 180 / Math.PI, wantDeg: want * 180 / Math.PI, posM: gP.distanceTo(gL), angDeg: tP.angleTo(uL) * 180 / Math.PI, rollDeg: roll * 180 / Math.PI };
    return { q: Q, K: Kp }; }
  /** The laryngoscope in the airway model's frame: where its tip bears with no lift (tip0), where its tip is, the handle's axis, and the model's own place and turn. */
  /** Where the blade's two edges cross the line of the incisors (the plane through the upper incisors' edge, the left-right axis and the jaw's line of opening): metres from the upper incisors toward the lower, the edge nearest the upper teeth and the edge nearest the lower. null: the blade is not between the teeth. */
  const tn_ = V(), td_ = V(), tp_ = V();
  function teethSpan(b, pos, q) { const U = V(...A.incU); td_.set(...A.incL).sub(U).normalize(); tn_.crossVectors(X, td_).normalize(); let lo = 1e9, hi = -1e9;
    for (const line of b.outline) { let ps = 0, pt = 0; for (let i = 0; i < line.length; i++) { tp_.copy(line[i]).applyQuaternion(q).add(pos).sub(U); const sd = tp_.dot(tn_), t = tp_.dot(td_); if (i && sd * ps < 0) { const tt = pt + (t - pt) * (ps / (ps - sd)); if (tt < lo) lo = tt; if (tt > hi) hi = tt; } ps = sd; pt = t; } }
    return hi < lo ? null : { back: lo, front: hi }; }
  const inHead = (travel, blade) => { const k = TEETH.LIFT_IN_HEAD_M[blade] || TEETH.LIFT_IN_HEAD_M.mac; return k * (1 - Math.exp(-travel / k)); };      // the blade's own travel in the head for this much travel of the hand along the handle
  /** The laryngoscope in the airway model's frame: where its tip bears with no lift (tip0), where its tip is drawn (tip), where the model is told it is (tipModel: the whole of the hand's lift), the handle's axis,
   *  how far the head is carried with it (carry), and the model's own place and turn. The blade is turned about its tip to pass CLEAR_UPPER_M from the upper incisors (see TEETH). */
  function scopeGeom(sc = st.scope, over = {}) { const P = bladePath(sc.blade), b = blades[sc.blade], s = over.s ?? sc.s, x = over.x ?? sc.x, lift = over.lift ?? sc.lift, lever = over.lever ?? sc.lever, travel = lift * K('LIFT_M'), rel = inHead(travel, sc.blade);
    const tip0 = P.atX(s).add(V(x, 0, 0)), c = tip0.clone().sub(P.lips).sub(V(x * 0.6, 0, 0)).addScaledVector(P.u, Math.max(0, 0.03 - s)).normalize(), psi0 = b.chord - Math.atan2(c.y, c.z), q = new THREE.Quaternion(), h = V(), tip = V(), pos = V();
    const place = (ps) => { q.setFromAxisAngle(X, ps); h.set(0, 1, 0).applyQuaternion(q); tip.copy(tip0).addScaledVector(h, rel); pos.copy(b.tip).applyQuaternion(q).negate().add(tip); return teethSpan(b, pos, q); };
    // The blade rides on the tongue side: its tongue-side edge CLEAR_LOWER_M from the lower incisors with the jaw as far open as this depth and lift have it (jawFor), which leaves the gap between
    // its back and the upper incisors that the eye looks through. Never nearer the upper incisors than CLEAR_UPPER_M, unless it is rocked back on them (the LEVER closes that to nothing).
    const per = V(...A.incL).sub(V(...A.incU)).length() / SHOW.JAW_MAX, open = per * jawFor(sc.blade, s, lift), rock = clamp(lever / K('LEVER_CONTACT_RAD'), 0, 1);
    const solve = (key, want) => { for (let it = 0; it < 6 && sp && Math.abs(sp[key] - want) > 2e-4; it++) { const s1 = place(psi + 0.01); if (!s1) break; const k = (s1[key] - sp[key]) / 0.01; if (Math.abs(k) < 0.01) break; psi = clamp(psi + clamp((want - sp[key]) / k, -0.15, 0.15), psi0 - TEETH.TURN_MAX, psi0 + TEETH.TURN_MAX); sp = place(psi); } };
    let psi = psi0, sp = place(psi); if (sp) { solve('front', open - TEETH.CLEAR_LOWER_M); if (sp && sp.back < TEETH.CLEAR_UPPER_M) solve('back', TEETH.CLEAR_UPPER_M); if (sp && rock > 0) solve('back', sp.back * (1 - rock)); }
    if (!sp) sp = place(psi);
    let kTurn = 0; if (sp) { const s1 = place(psi + 0.01); if (s1) kTurn = (s1.back - sp.back) / 0.01; } sp = place(psi);      // kTurn: how fast the blade's edges move along the incisors' line as it is turned about its tip (metres a radian): for swingScope
    return { P, tip0, tip, tipModel: tip0.clone().addScaledVector(h, travel), carry: travel - rel, h, psi, q, pos, span: sp, kTurn }; }
  /** XR: the blade turned about its tip toward the tracked hand's own orientation (qh), as far as the mouth allows: SEAT.SWING_SCOPE in all, and in the plane of the teeth no further than the upper incisors
   *  one way and the lower incisors with the jaw fully open (TEETH.JAW_CAP) the other. Returns the turn, and in `fr` (if given) how far the blade's tongue side then is along the incisors' line. */
  const qx_ = new THREE.Quaternion();
  function swingScope(g, qh, out, fr = null) { turnTo(g.q, qh, SEAT.SWING_SCOPE, out); const sp = g.span, k = g.kTurn; if (fr) fr.front = sp ? sp.front : null; if (!sp || Math.abs(k) < 0.01) return out;
    let th = 2 * Math.atan2(out.x, out.w); if (th > Math.PI) th -= 2 * Math.PI; if (th < -Math.PI) th += 2 * Math.PI; const per = V(...A.incL).sub(V(...A.incU)).length() / SHOW.JAW_MAX, a = -Math.max(0, sp.back) / k, b = Math.max(0, TEETH.JAW_CAP * per - TEETH.CLEAR_LOWER_M - sp.front) / k, c = clamp(th, Math.min(a, b), Math.max(a, b));
    if (c !== th) out.premultiply(qx_.setFromAxisAngle(X, c - th)); if (fr) fr.front = sp.front + k * c; return out; }
  /** Where the laryngoscope is to be drawn, in the patient's frame. */
  function scopePose(pos, q) { const sc = st.scope, mouth = sc.where === 'mouth', g = scopeGeom(sc, mouth ? {} : { s: 0, x: SHOW.X_ENTRY_M, lift: 0, lever: 0 });
    if (mouth && holdFresh(sc)) { const Qs = swingScope(g, sc.hold.qh, qs); g.pos.sub(g.tip).applyQuaternion(Qs).add(g.tip); g.q.premultiply(Qs); }      /* XR, a tracked hand holds the blade: the blade turns about its tip to the hand's own orientation, as far as the mouth allows (seatScope) */
    m1.compose(g.pos, g.q, s2.set(1, 1, 1)).premultiply(REGM());
    if (!mouth) { const E = lipsL('scope'), tip = sc.pose ? sc.tip : hover(sc.tip, E); m1.premultiply(m2.makeTranslation(tip.x - E.x, tip.y - E.y, tip.z - E.z)); } m1.decompose(pos, q, s2); if (xrPoseHook) xrPoseHook('scope', pos, q, mouth); }
  /** The lips' point for a tool, in the patient's frame: where its tip is caught and goes onto its line. */
  const lipsL = (tool) => (tool === 'scope' ? aToL(bladePath(st.scope.blade).lips.clone().add(V(SHOW.X_ENTRY_M, 0, 0))) : aToL(V(...A.tubeEntry).addScaledVector(V(...A.u), -SHOW.LIPS_OUT_M)));
  /** The tube in the airway model's frame: the model's matrix that puts its tip at `tip` and the point L back along it at the teeth point, on the circle arcThrough gives. */
  const fm = new THREE.Matrix4(), fw = new THREE.Matrix4(), e1 = V(), e2 = V(), e3 = V();
  function tubeMatrix(tipA, L, out, E = entryNow()) { const Rb = bend.radius, Lr = Math.max(L, 0.03), ch = chordOf(Lr, Rb); let dir = tipA.clone().sub(E); if (dir.length() < 0.004 || L < 0.03) dir = V(...aimPoint(A, st.tube.aim, st.styletIn).p).sub(E); dir.normalize();
    const Ew = tipA.clone().addScaledVector(dir, -ch), mm_ = st.tube.m, c = arcThrough(A, Ew.toArray(), tipA.toArray(), Rb, mm_.route !== 'pharynx' && mm_.gate ? mm_.gate.p : null), a = onTube(ETT.LEN - Lr, V()), b = onTube(ETT.LEN, V()), cm = bend.centre(V());
    const frame = (o, p, cc, M) => { e1.copy(p).sub(o).normalize(); e2.copy(cc).sub(o); e2.addScaledVector(e1, -e2.dot(e1)).normalize(); e3.crossVectors(e1, e2); return M.makeBasis(e1, e2, e3).setPosition(o); };
    frame(a, b, cm, fm); frame(Ew, tipA, V(...c.centre), fw); return out.copy(fw).multiply(fm.invert()); }
  function tubePose(pos, q) { const tb = st.tube, mouth = tb.where === 'mouth';
    if (mouth) { const m = tb.m, E = entryNow(), Rb = m.bendR || ETT.R, kk = ETT.LEN - Math.max(m.L, 0.03), hd = holdFresh(tb) ? tb.hold : null;
      if (hd) bend.peek(Rb, kk); else if (bend.to(Rb, kk)) numerals.place();
      tubeMatrix(V(...(m.tip || A.tubeEntry)), m.L, m1, E);
      if (hd) { const pv = tubePivot(m1, hd, kk); if (bend.to(Rb, kk, pv)) numerals.place(); } else tb.piv = null;      /* XR, a tracked hand holds the tube: the part outside the teeth turns about the teeth point to lie to the hand (tubePivot) */
      m1.premultiply(REGM()); }      /* ONE definition: the airway model's own tip, length and bend, from its own teeth point. Nothing here moves the tube or shortens it (the 4 Dec seat did, by up to 33 mm: docs/pilot/TUBE-ALIGNMENT.md) */
    else { bend.to(ETT.R) && numerals.place(); const E = V(...A.tubeEntry), t0 = E.clone().addScaledVector(V(...A.u), -SHOW.LIPS_OUT_M); tubeMatrix(t0, 0, m1).premultiply(REGM()); const El = lipsL('tube'), tip = tb.pose ? tb.tip : hover(tb.tip, El); m1.premultiply(m2.makeTranslation(tip.x - El.x, tip.y - El.y, tip.z - El.z)); }
    m1.decompose(pos, q, s2); if (xrPoseHook) xrPoseHook('tube', pos, q, mouth); }
  const tipW = (tool) => (tool === 'scope' ? scope.localToWorld(B().tip.clone()) : tube.localToWorld(onTube(ETT.LEN)));

  // ---- where things live
  function home(obj, key, fast = false) { const Tb = tableV(), h = HOME[key], pos = [Tb.x + h.pos[0], Tb.y + h.pos[1], Tb.z + h.pos[2]], quat = h.basis ? new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(...h.basis[0]), V(...h.basis[1]), V(...h.basis[2]))) : new THREE.Quaternion().setFromEuler(new THREE.Euler(...h.rot)); if (fast) { world.scene.attach(obj); obj.position.set(...pos); obj.quaternion.copy(quat); obj.scale.setScalar(1); } else hands.settle(obj, world.scene, { pos, quat, scale: 1 }, 0.25); }
  /** The tube waits on the patient's upper chest, where it is easy to see and reach from the head of the bed (a display choice). It lies ON what is there: the
   *  height is measured on the figure as it is drawn now (a ray cast down on its visible meshes), not taken from the chest landmark, which is on the gown
   *  (with the chest bared for the monitors the tube used to float about 6 cm above the skin). */
  const rcH = new THREE.Raycaster();
  function tubeHome(fast = false) { const P = ctx && ctx.P, c = P && (P.lm.chest || null); if (!c) return home(tube, 'tube', fast); bend.to(ETT.R) && numerals.place(); const pos = P.lm.mouth.clone().lerp(c, 0.8); pos.x -= 0.06;
    const meshes = []; P.root.traverse((o) => { if (o.isMesh && o.visible && !isTool(o)) meshes.push(o); }); let top = null;
    for (const [dx, dz] of [[0, 0], [0.05, 0.03], [0.02, 0.09], [0.06, 0.12], [-0.03, 0.05]]) { rcH.set(toW(V(pos.x + dx, c.y + 0.4, pos.z + dz)), dirW(V(0, -1, 0))); rcH.far = 0.8; const h = rcH.intersectObjects(meshes, false)[0]; if (h) top = Math.max(top ?? -9, toL(h.point.clone()).y); }
    pos.y = (top ?? c.y) + TT.od / 2 + 0.003; const rot = [0, 0.5, Math.PI / 2];
    // ... and then lowered onto it: with the tube where it will lie, rays are cast down under points along the tube itself (every 2 cm of it that is over the
    // figure), on everything drawn there (skin, gown, towel), and the tube comes down until the nearest of them is a millimetre under it.
    { const probe = new THREE.Object3D(); P.root.add(probe); probe.position.copy(pos); probe.rotation.set(...rot); probe.updateWorldMatrix(true, false); let gap = null;
      for (let sx = 0.0; sx <= ETT.LEN + 1e-6; sx += 0.02) { const w = probe.localToWorld(onTube(sx, V())); rcH.set(w.clone().add(dirW(V(0, 0.3, 0))), dirW(V(0, -1, 0))); rcH.far = 0.7; const h = rcH.intersectObjects(meshes, false)[0]; if (h) { const g = w.distanceTo(h.point) * Math.sign(toL(w.clone()).y - toL(h.point.clone()).y) - TT.od / 2; gap = gap == null ? g : Math.min(gap, g); } }
      P.root.remove(probe); if (gap != null && gap < 0.12) pos.y -= gap - 0.001; }
    if (fast) { P.root.add(tube); tube.position.copy(pos); tube.rotation.set(...rot); tube.scale.setScalar(1); if (T && T.tube) T.tube.home = { parent: P.root, pos: pos.clone(), quat: tube.quaternion.clone(), scale: V(1, 1, 1) }; } else hands.settle(tube, P.root, { pos: pos.toArray(), rot, scale: 1 }, 0.25); }
  const isTool = (o) => { for (let q = o; q; q = q.parent) if (q === mac.obj || q === miller.obj || q === tube || q === view.holder || q === syringe || q === cEnd) return true; return false; };
  const stopDrags = (tool) => { for (const [id, d] of drags) if (d.tool === tool) drags.delete(id); };
  const thingOf = (tool) => (!T ? null : tool === 'scope' ? T[st.scope.blade === 'miller' ? 'miller' : 'scope'] : T.tube);
  function sendHome(tool) { const s = st[tool]; stopDrags(tool); anims = anims.filter((a) => a.tool !== tool); if (T && hands.held === thingOf(tool)) hands.release(); Object.assign(s, { where: 'home', out: 0, armed: true, pose: false, hold: null, rep: null });
    if (tool === 'scope') { Object.assign(s, { s: 0, lift: 0, lever: 0, x: SHOW.X_ENTRY_M, entryX: null }); home(scope, B().key === 'miller' ? 'miller' : 'scope'); } else { s.m = tubeNew(); s.aim = [0, 0]; s.approach = SHOW.TUBE_APPROACH_M; Object.assign(st, { styletIn: true, syringeDocked: false, cuffMl: 0, tubeIn: false }); setBalloon(0); setPlunger(0); tubeHome(); } }
  function setPlunger(ml) { if (plunger) plunger.position.z = -(SY.travel_m_per_mL || 0.006) * ml; }
  function setBalloon(ml) { const k = Math.min(1, ml / CUFF_MAX_ML); for (const m of [parts.cuffMesh, parts.balloonMesh]) if (m) m.morphTargetInfluences[m.morphTargetDictionary.inflate] = k; }
  /** Stand the circuit's end on a connector: its own +Y along the connector's axis, turned about that axis so the Y-piece leads toward the machine. */
  const cq = new THREE.Quaternion(), cp = V(), cz = V(), tq = new THREE.Quaternion(), tv = V();
  function seatCircuit(at, axis, aim = null) { cq.setFromUnitVectors(V(0, 1, 0), axis); const m = ctx.machine; let best = 0, bestD = -9; if (m) { (aim ? tv.copy(aim) : m.getWorldPosition(tv)).sub(at).setY(0).normalize(); for (let k = 0; k < 12; k++) { tq.setFromAxisAngle(axis, k * Math.PI / 6).multiply(cq); cz.set(1, 0, 0).applyQuaternion(tq); const d = cz.dot(tv); if (d > bestD) { bestD = d; best = k; } } }
    tq.setFromAxisAngle(axis, best * Math.PI / 6).multiply(cq); if (cEnd.parent !== world.scene) world.scene.attach(cEnd); cEnd.position.copy(at); cEnd.quaternion.copy(tq); cEnd.scale.setScalar(1); }

  // ---- the limbs' way from the Y-piece to the machine. Owner, 1 Dec 2026: "the mask and tubing look like they go through or under the patient
  // when at rest". Measured then (rays cast down through the limbs' own center lines): from the mask's rest beside the head both limbs ran
  // straight to the machine on the other side, 3 to 7 cm inside the head and neck and then 3 to 11 cm inside the edge of the table top.
  // Now: a limb lies ON the table top while it is over the table, goes round the crown of the head (never across the patient) when the head is
  // between the Y-piece and the machine, leaves over the table's edge, and only then hangs down to the machine. The table top's height and
  // edges are measured on the table's own model (rays cast down on it, once per patient); the head's size is taken from the figure's landmarks
  // (HEAD below: a display allowance, checked by tools/or_airway_check.py with rays through the finished limbs).
  const HEAD = { half: 0.105, crown: 0.125, beside: 0.03 }, rcD = new THREE.Raycaster(); let top = null;
  function tableTop() { const P = ctx.P; if (top && top.P === P && top.key.distanceToSquared(P.lm.mouth) < 4e-4) return top;      /* measured again only when the head has moved 2 cm (a change of position), not on every frame of the move */ const tbl = world.scene.getObjectByName('eq_op_table'), meshes = []; if (tbl) tbl.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const m = P.lm.mouth, cast = (x, z) => { rcD.set(toW(V(x, 1.5, z)), V(0, -1, 0)); rcD.far = 3; const h = rcD.intersectObjects(meshes, false)[0]; return h ? toL(h.point.clone()).y : null; };
    let y = null; for (const dx of [0.2, -0.2, 0.15, -0.15]) { y = cast(m.x + dx, m.z); if (y != null) break; } if (y == null) { top = { P, key: m.clone(), y: null }; return top; }
    const edge = (fx, fz) => { let k = 0, on = 0; for (; k < 70 && k - on < 4; k++) { const h = cast(m.x + fx * (k + 1) * 0.02, m.z + fz * (k + 1) * 0.02); if (h != null && h > y - 0.05) on = k + 1; } return on * 0.02; };      /* how far the top goes on, in 2 cm steps, to the patient's left, right, and beyond the head (a gap of under 8 cm between two sections of the top is not its edge) */
    // the crown of the head, measured on the figure when it is light enough to cast rays on (rays down along the middle line, beyond the eyes, in 1 cm steps); otherwise the landmark estimate
    let crown = Math.min(P.lm.eyeL.z, P.lm.eyeR.z) - HEAD.crown, tris = 0; const body = []; P.root.traverse((o) => { if (o.isMesh && o.visible && !o.isSkinnedMesh && !isTool(o)) { body.push(o); tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
    if (body.length && tris < 200000) { const z = Math.min(P.lm.eyeL.z, P.lm.eyeR.z); let last = null; for (let k = 4; k < 30; k++) { rcD.set(toW(V(m.x, 1.5, z - k * 0.01)), V(0, -1, 0)); if (rcD.intersectObjects(body, false).some((h) => toL(h.point.clone()).y > y + 0.03)) last = k; else if (last != null && k - last > 2) break; } if (last != null) crown = z - (last + 1) * 0.01; }
    top = { P, key: m.clone(), y, x1: m.x + edge(1, 0), x0: m.x - edge(-1, 0), z0: m.z - edge(0, -1), crown }; return top; }
  /** The way for both limbs, in the patient's frame: [points], and which of them lie on the table (those are kept side by side, not one on the other). */
  function limbWay(aW, bW, awayW) { const P = ctx.P, T0 = P ? tableTop() : null; if (!T0 || T0.y == null) return null; const A = toL(aW.clone()), B = toL(bW.clone()), aw = dirL(awayW.clone()), L = P.lm, mid = L.mouth.x, yT = T0.y + LIMB_R + 0.008, crown = T0.crown - 0.012;
    const on = (p) => p.x > T0.x0 && p.x < T0.x1 && p.z > T0.z0, way = [{ p: A }, { p: A.clone().addScaledVector(aw, 0.07) }], low = A.y < L.nose.y - 0.02;
    let across = false; if (low) for (let k = 0; k <= 24; k++) { const q = A.clone().lerp(B, k / 24); if (!on(q)) break; if (Math.abs(q.x - mid) < HEAD.half && q.z > crown) { across = true; break; } }
    if (across) { const side = A.x >= mid ? 1 : -1, ms = B.x >= mid ? 1 : -1, room = crown - T0.z0, fits = room > 2 * LIMB_R + 0.005, zc = fits ? crown - room / 2 : T0.z0 - 0.1, yc = fits ? yT : yT - 0.02, xs = mid + side * (HEAD.half + HEAD.beside);      /* the two limbs lie side by side on the table beyond the crown (with under 5 cm there the outer one rests on the table's end); with no room for even one they hang round the end of the table, where you stand */
      if (A.z > zc + 0.12) way.push({ p: V(xs, yT, (way[1].p.z + zc) / 2) }); way.push({ p: V(xs, yc, zc) });
      if (ms !== side) { way.push({ p: V(mid, yc, zc) }, { p: V(mid - side * (HEAD.half + HEAD.beside), yc, zc) }); const xe = ms < 0 ? T0.x0 + 0.05 : T0.x1 - 0.05; if (fits && Math.abs(xe - mid) > HEAD.half + HEAD.beside + 0.06) way.push({ p: V(xe, yc, zc) }); } }      /* and on along the end of the table to its edge on the machine's side, clear of where you stand */
    const last = way[way.length - 1].p; if (on(last)) { const d = B.clone().sub(last).setY(0), len = d.length(); d.normalize(); let t = 0; while (t < len && on(last.clone().addScaledVector(d, t))) t += 0.01;      /* where the straight way to the machine leaves the table top */
      if (t > 0.09) way.push({ p: last.clone().addScaledVector(d, t - 0.05).setY(yT) }); way.push({ p: last.clone().addScaledVector(d, t + 0.03).setY(yT - 0.004) }); way.push({ p: last.clone().addScaledVector(d, t + 0.1).setY(yT - 0.07) }); }
    const out = way[way.length - 1].p, hang = out.clone().lerp(B, 0.5); hang.y = Math.max(0.3 - P.root.position.y, Math.min(out.y, B.y) - 0.24 * Math.min(1, out.distanceTo(B))); way.push({ p: hang }, { p: B.clone().add(V(0, -0.09, 0)) }, { p: B }); return { way, aim: across ? way[2].p : null }; }
  /** Both limbs: along the way, each to its own side of it where they lie on the table. */
  function runLimbs(aIn, aExp, bIn, bExp, away) { const w = limbWay(aIn.clone().lerp(aExp, 0.5), bIn.clone().lerp(bExp, 0.5), away); if (!w) { for (const [m, a, b] of [[limbs[0], aIn, bIn], [limbs[1], aExp, bExp]]) { const mid = a.clone().lerp(b, 0.5); mid.y = Math.max(0.3, Math.min(a.y, b.y) - 0.24 * Math.min(1, a.distanceTo(b))); runLimb(m, [a, a.clone().addScaledVector(away, 0.07), a.clone().addScaledVector(away, 0.2).add(V(0, -0.03, 0)), mid, b.clone().add(V(0, -0.09, 0)), b]); } return; }
    const W = w.way, n = W.length, half = aIn.clone().sub(aExp).multiplyScalar(0.5), halfB = bIn.clone().sub(bExp).multiplyScalar(0.5);
    [[limbs[0], 1], [limbs[1], -1]].forEach(([mesh, sg]) => { const pts = W.map((q, i) => { const p = toW(q.p.clone()); if (i < 2) return p.addScaledVector(half, sg); if (i >= n - 2) return p.addScaledVector(halfB, sg);
        const t = W[Math.min(n - 1, i + 1)].p.clone().sub(W[i - 1].p).setY(0).normalize(), side = dirW(V(-t.z, 0, t.x)), k = Math.sign(side.dot(half)) || 1; return p.addScaledVector(side, sg * k * (LIMB_R + 0.003)); }); runLimb(mesh, pts); }); }

  // ---- the anatomy answers: the blade's real pose into the model, the model's morphs onto the lining, the lamp, the count of what the eye sees
  function evalBlade() { const sc = st.scope, inMouth = sc.where === 'mouth', s = C ? snap() : {}, base = { elm: st.elm, head: C && C.done.sniff ? 'sniff' : 'neutral', glottisOpen: s.tofRatio != null && s.tofRatio > 0.7 ? SHOW.GLOTTIS_OPEN_UNRELAXED : K('GLOTTIS_OPEN_RELAXED'), mouthOpen: view.registration ? (view.registration.openingFigureMm * clamp(st.jaw / SHOW.JAW_MAX, 0, 1) - 20) / 25 : 0, scriptedFail: !!(C && C.runner.intubationAttemptStatus && inProg() && C.runner.intubationAttemptStatus().scriptedFailure) };
    if (inMouth) { const g = scopeGeom(sc); last = bladeStep(A, { ...base, blade: sc.blade, tip: g.tipModel.toArray(), handle: g.h.toArray(), liftM: sc.lift * K('LIFT_M'), lever: sc.lever, sweep: sc.entryX == null ? 0 : sweepOf(sc.entryX, sc.x) }); } else last = bladeStep(A, base);
    /* THE TONGUE AND THE TUBE. With no blade in the mouth the tongue is pressed by the tube lying on it: the asset's own tongue_compress morph (its hollow along the right of the middle, where a blade or a tube lies) is brought in as the
       tube goes in, 0 at the lips to 1 once 7 cm of it is inside the teeth. ENGINEERING ASSUMPTION (the asset has no tongue shape for a tube): the morph is a blade's hollow, so it makes room for a tube only in the front of the mouth
       (measured: tools/tube_align_probe.py PROBE_MORPHSWEEP; deeper than about 9 cm the relaxed tongue base is still within the tube's radius: reported, not hidden: docs/pilot/TUBE-ALIGNMENT.md). */
    if (!inMouth && st.tube.where === 'mouth' && A.has.tongue && last.morphs) { const y = smooth(0.012, 0.07, st.tube.m.L); last.morphs.tongue_compress = Math.max(last.morphs.tongue_compress || 0, y); last.tongue = { ...last.tongue, tube: +y.toFixed(3) }; }
    last.glottisOpen = base.glottisOpen; last.head = base.head; last.scriptedFail = base.scriptedFail; return last; }
  /** What state().view says: the counts, and the grade of the view AS RENDERED (js/airway_model.js gradeFromView: from these counts alone, a provisional mapping). Shown to no one in the game and scored nowhere. */
  const viewOut = (r) => ({ seen: r.seen, fraction: r.fraction, px: r.px, foldsSeen: r.foldsSeen, glottisFraction: r.glottisFraction, reference: r.reference, ...gradeOut(r) });
  const gradeOut = (r) => { const g = gradeFromView(r); return { grade: g.grade, gradeBasis: g.basis, gradeNote: gradeNote(g.grade) }; };
  /** The view as rendered goes into the record as an OBSERVATION: which grade the picture maps to (provisional), and when that changed, while a blade is past
   *  the teeth. It is shown nowhere in the game, nothing is scored from it and nothing warns on it. Changes within a second of each other are kept as one. */
  function noteView() { if (!report || !st || !C || st.scope.where !== 'mouth' || !last.pastTeeth) return; const g = gradeFromView(report).grade, rv = st.record.view ||= { what: 'the grade the rendered picture maps to, from the structures visible in it (' + GRADE_SOURCE + '); an engineering mapping, provisional, not faculty-reviewed; not shown during the attempt and not scored', grade: null, text: '', changes: [] };
    if (rv.grade === g) return; const t = +C.runner.simTime.toFixed(1), prevC = rv.changes.at(-1), n = snap().intubationAttemptCount; rv.grade = g; rv.text = gradeNote(g);
    if (prevC && prevC.attempt === n && t - prevC.t < 1) Object.assign(prevC, { t, grade: g }); else { rv.changes.push({ t, grade: g, blade: st.scope.blade, attempt: n }); if (rv.changes.length > 80) rv.changes.shift(); } }
  const viewOfAttempt = (n) => { const rv = st.record.view, own = rv ? rv.changes.filter((c) => c.attempt === n) : []; return own.length ? { atEnd: gradeNote(own.at(-1).grade), gradesInOrder: own.map((c) => c.grade) } : null; };
  /** What holds the jaw, and so how far it is open: a blade in the mouth (opened by the blade, wider with the lift), else a tube seated between the teeth (SHOW.JAW_TUBE), else shut. */
  // ---- the head (js/head_tilt.js): on the pad once the sniffing position is done, extended while the laryngoscope is in the hand or the mouth. The airway asset is hung on the teeth, so it goes with the head.
  let tilt = null, tiltP = null, refitT = 0, carried = 0; const carryV = V();      // carried: how far the head is carried along the handle by the lift now (metres)
  const headWant = () => (!st || !C || !tilt || !tilt.ok ? 0 : st.scope.where !== 'home' || (st.tube.where !== 'home' && !C.done.circuit && !tubed()) ? HEADPOSE.SCOPE_DEG : C.done.sniff ? HEADPOSE.SNIFF_DEG : 0),      /* extended from the moment the laryngoscope is picked up until the tube that follows it is on the circuit: the head is not let go while the tube is being passed */ padFor = (deg) => HEADPOSE.PAD_M * clamp(deg / HEADPOSE.SNIFF_DEG, 0, 1);
  function headSet(deg) { if (!tilt || !tilt.ok) return false; let c = 0; carryV.set(0, 0, 0);
    if (st && st.scope.where === 'mouth' && A) { const g = scopeGeom(); c = g.carry; carryV.copy(g.h).transformDirection(view.regMatrix).multiplyScalar(c); { const e = tilt.matrix.elements, x = carryV.x, y = carryV.y, z = carryV.z; carryV.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z); } }      /* the handle's axis in the figure's frame, the head turned as it is */
    if (!tilt.set(deg, padFor(deg), carryV)) return false; carried = c; view.headMove(tilt.matrix); return true; }
  /** The asset registered on the figure's teeth. It is measured with the head as the figure was made, then carried to where the head is now. */
  function registerOn(P) { if (tiltP !== P) { if (tilt) tilt.restore(); tilt = makeHeadTilt(P); tiltP = P; P.headTilt = tilt; } const deg = tilt.deg; if (tilt.ok) tilt.set(0, 0); carried = 0; view.register(P, SHOW.JAW_MAX); A = view.A; if (tilt.ok && deg) headSet(deg); }
  /** How far open the jaw is drawn for a blade this deep and lifted this much (the figure's jawOpen morph; JAW_MAX is the opening the asset is registered on, JAW_LIFT what the full lift opens it to). */
  function jawFor(blade, s, lift) { return SHOW.JAW_MAX * (SHOW.JAW_AT_LIPS + (1 - SHOW.JAW_AT_LIPS) * Math.max(lift, smooth(0, bladePath(blade).teethS + 0.02, s))) + (TEETH.JAW_LIFT - SHOW.JAW_MAX) * lift; }
  const jawWant = () => { const sc = st.scope, tb = st.tube; if (sc.where !== 'mouth') return tb.where === 'mouth' ? SHOW.JAW_TUBE : 0; const base = jawFor(sc.blade, sc.s, sc.lift);
    const g = scopeGeom(), fr = { front: g.span ? g.span.front : null }, per = V(...A.incL).sub(V(...A.incU)).length() / SHOW.JAW_MAX; if (holdFresh(sc)) swingScope(g, sc.hold.qh, qs, fr); return fr.front != null && per > 1e-5 ? clamp((fr.front + TEETH.CLEAR_LOWER_M) / per, base, TEETH.JAW_CAP) : base; };      /* the blade opens the jaw as far as it needs (TEETH) */
  /** Where the tube crosses the plane of the incisors' edges: ONE point for the model's route, the drawing, the depth mark and the hands. With a blade in the mouth it is the middle of the opening
   *  the blade holds (the airway model's own teeth point, A.tubeEntry, as built); once the blade is out the tube lies against the upper incisors (SHOW.TUBE_SEAT_BELOW_M, TUBE_SEAT_SIDE_M: engineering assumptions,
   *  needing faculty review) and the jaw closes toward it (SHOW.JAW_TUBE). The two are blended with the jaw so that nothing jumps. The depth at the teeth is the tube's length from its tip to THIS point. */
  const entryNow = () => { const E0 = V(...A.tubeEntry), k = st.tube.where === 'mouth' && st.scope.where !== 'mouth' ? 1 - smooth(SHOW.JAW_TUBE, SHOW.JAW_MAX, st.jaw) : 0; if (k <= 0) return E0;
    const U = V(...A.incU), open = V(...A.incL).sub(U).normalize(), Es = U.addScaledVector(open, SHOW.TUBE_SEAT_BELOW_M); Es.x = -SHOW.TUBE_SEAT_SIDE_M; return E0.lerp(Es, k); };
  /** The drawn tube's centre line from the teeth point to the tip, in the asset frame (the circle of arcThrough, the same one tubeMatrix draws), every 5 mm. */
  function centreOf(E, m) { const Rb = m.bendR || ETT.R, Ev = V(...E), tip = V(...m.tip), c = arcThrough(A, E, m.tip, Rb, m.route !== 'pharynx' && m.gate ? m.gate.p : null), cen = V(...c.centre), n = V(...c.normal), r0 = Ev.clone().sub(cen), pts = [], N = Math.max(2, Math.ceil(m.L / 0.005)), th = m.L / Rb;
    for (const sg of [1, -1]) { const q = r0.clone().applyAxisAngle(n, sg * th).add(cen); if (q.distanceTo(tip) < 0.003 || sg === -1) { for (let i = 0; i <= N; i++) pts.push(r0.clone().applyAxisAngle(n, sg * th * i / N).add(cen).toArray()); break; } } return pts; }
  let lastEntry = null, holdM = false, tongueSig = '';
  const tubeArgs = (dL, keepTip = false) => ({ dL, keepTip, entry: entryNow().toArray(), aim: st.tube.aim, stylet: st.styletIn, epiglottis: last.epiglottis, glottisOpen: last.glottisOpen });

  // ---- the engine's attempt
  function startAttempt(by) { if (tubed()) { refuse('The tube is already in.'); return false; } if (inProg()) return true; let ok = false, r = null;
    if (by === 'blade') { r = ctx.act('blade'); ok = !!r && r.ok !== false && inProg(); if (ok) { st.record.blade = { t: C.runner.simTime, by: 'hand', blade: st.scope.blade }; note('blade', `by hand, ${BLADES[st.scope.blade].label}`); } }
    else { r = C.runner.intubate(); ok = !!r && r.ok !== false; if (ok) ctx.say('The tube is in the mouth with no laryngoscope. The clock is running: no breath is given while it is there.'); else refuse('Cannot pass a tube now' + (r && r.reason ? ': ' + r.reason : '') + '.'); }
    if (ok) { const n = snap().intubationAttemptCount; st.record.attempts.push({ n, startedAt: +C.runner.simTime.toFixed(1), by, blade: by === 'blade' ? st.scope.blade : null, outcome: 'in_progress' }); log('attempt_started', { n, by }); st.disclosed = ''; } return ok; }
  function endAttempt(outcome, reason, sayText) { const a = st.record.attempts.at(-1); st.endSay = sayText == null ? '' : sayText; const r = C.runner.endIntubationAttempt({ outcome, reason }); if (!r || r.ok === false) { delete st.endSay; return r; }
    if (r.outcome !== outcome) st.endSay = 'The attempt has failed.'; if (a) Object.assign(a, { outcome: r.outcome, reason, endedAt: +C.runner.simTime.toFixed(1), seconds: +(+r.durationSec).toFixed(1), viewAsRendered: viewOfAttempt(a.n) }); log('attempt_ended', { outcome: r.outcome, reason, seconds: +(+r.durationSec).toFixed(1) }); return r; }

  // ---- what the movement does: every change, from a control, a finger on the picture, a tracked hand or "Do it for me", goes through these
  /** In XR (hands full of the instrument) a mask on the face is lifted off for it, the same call as taking it off by hand; on the flat page the mask is refused with its reason, as before. */
  const liftMask = () => { if (!world.xrOn || !airway.lift) return false; const r = airway.lift(); if (r) ctx.say('Mask lifted off the face for the instrument.'); return r; };
  /** The tool's tip has come to its place at the mouth: from here it is on its line. False (and said) when refused. */
  function enterMouth(tool) { const s = st[tool]; if (airway.onFace && !liftMask()) { s.armed = false; refuse('Take the mask off the face first.'); return false; }
    if (tool === 'scope' && !C.done.open) ctx.act('open'); Object.assign(s, { where: 'mouth', out: 0, hold: null, rep: null }); if (tool === 'scope') Object.assign(s, { s: 0, lift: 0, lever: 0, x: SHOW.X_ENTRY_M, entryX: null }); else { s.m = tubeNew(); tubeStep(A, TT, s.m, tubeArgs(0)); }
    if (T && hands.held === thingOf(tool)) hands.release(); log(tool + '_at_the_lips'); return true; }
  /** Back out past the lips, into the air and into your hand. False (and said) when refused. */
  function leaveMouth(tool) { const s = st[tool], E = lipsL(tool);
    if (tool === 'scope') { if ((inLumen() || tubed()) && C.done.blade && !C.done.bladeout) { selfAct = true; try { ctx.act('bladeout'); } finally { selfAct = false; } st.record.bladeout = { t: C.runner.simTime, tubeDepthCm: +(st.tube.m.L * 100).toFixed(1) }; } Object.assign(s, { lift: 0, lever: 0, s: 0, entryX: null }); log('blade_out'); }
    else { if (tubed() && !(kit.handOut && kit.handOut.out())) { refuse('The tube is in: taking it out is the case\'s own step (Extubate).'); return false; } s.m = tubeNew();      /* js/or_emerge.js: drawn out past the lips by hand with the cuff down (XR): the case's Extubate has just run */ st.tubeIn = false; log('tube_out'); }
    Object.assign(s, { where: 'air', out: 0, armed: false, hold: null, rep: null }); s.tip.copy(E); if (!hands.carry(thingOf(tool).id)) sendHome(tool); evalBlade(); return true; }
  /** The lift control: up lifts along the handle; down, past nothing, rocks the handle back on the upper teeth. dM: metres of hand along the handle. */
  function liftBy(dM) { const sc = st.scope, full = K('LEVER_FULL_RAD') * 1.5, perM = K('LEVER_FULL_RAD') / SHOW.LEVER_PULL_M;
    if (dM > 0) { const un = Math.min(sc.lever, dM * perM); sc.lever -= un; dM -= un / perM; sc.lift = clamp(sc.lift + dM / K('LIFT_M'), 0, 1); } else { const dn = Math.min(sc.lift * K('LIFT_M'), -dM); sc.lift = clamp(sc.lift - dn / K('LIFT_M'), 0, 1); sc.lever = clamp(sc.lever + (-dM - dn) * perM, 0, full); }
    st.record.maxLift = Math.max(st.record.maxLift, +sc.lift.toFixed(3)); st.record.maxLeverRad = Math.max(st.record.maxLeverRad, +sc.lever.toFixed(3)); }
  /** Move the laryngoscope: along its line (m), along its handle (m), across the mouth (m, + toward the patient's left), and/or rock it (radians). Drawn back past the lips it comes out. */
  function moveScope(dS = 0, dLiftM = 0, dX = 0, dLever = 0) { const sc = st.scope, P = bladePath(sc.blade), before = last; if (sc.where !== 'mouth') return;
    if (dLiftM) liftBy(dLiftM); if (dLever) sc.lever = clamp(sc.lever + dLever, 0, K('LEVER_FULL_RAD') * 1.5); if (dX) sc.x = clamp(sc.x + dX, SHOW.X_MIN_M, SHOW.X_MAX_M);
    if (dS) { let s = sc.s + dS; if (s < 0) { sc.out += -s; s = 0; if (sc.out > EXIT_M) { sc.s = 0; leaveMouth('scope'); return; } } else sc.out = 0; s = Math.min(s, P.L);
      if (sc.s < P.teethS && s >= P.teethS) { if (!startAttempt('blade')) s = Math.max(sc.s, P.teethS - 0.001); else { sc.entryX = sc.x; ctx.say(`${C.lastSay} Look into the mouth: the picture is from where you stand.`); } }      /* refused (not induced, the tube already in): the tip stops at the teeth and the case has said why */
      if (s < P.teethS) sc.entryX = null; sc.s = s; }
    evalBlade(); if (last.contact !== before.contact) log('blade_contact', { contact: last.contact, blade: sc.blade }); if (last.teeth && !before.teeth) { st.record.dentalContacts++; log('dental_contact'); refuse('The blade is bearing on the upper teeth.'); }
    if (st.tube.where === 'mouth' && st.tube.m.route === 'pharynx') { const b0 = st.tube.m.state; tubeStep(A, TT, st.tube.m, tubeArgs(0)); if (st.tube.m.state !== b0) onTubeState(b0); } }      /* a tube waiting in the pharynx meets what the blade has just moved */
  /** Advance (or withdraw) the tube by a length through the teeth. */
  function moveTube(d) { const tb = st.tube, m = tb.m; if (tb.where !== 'mouth' || !d) return; const before = m.state, L0 = m.L, Lg = m.route !== 'pharynx' && m.Lg != null ? m.Lg : m.L - m.q;      /* the depth at which the tip is at the gate: below it the model lets the tube out of the lumen (the free arc from the teeth point to the gate) */
    if (m.L + d < 0) { tb.out += -(m.L + d); if (tb.out > EXIT_M) { if (leaveMouth('tube')) return; tb.out = 0; } } else tb.out = 0;
    const ho = d < 0 && tubed() && kit.handOut ? kit.handOut.withdraw(st.cuffMl) : null;      /* js/or_emerge.js (XR only): true with the cuff down: the case's Extubate by hand, the tube follows the hand out; a sentence: the cuff is up; null: as in the flat game */
    if (tubed() && m.route === 'trachea') { const lo = m.L - (m.cuffBelowFoldsM == null ? 0 : m.cuffBelowFoldsM) + 0.002, hi = m.L + ((m.tipToCarinaM == null ? 0.05 : m.tipToCarinaM) - 0.002);      /* the cuff stays below the folds and the tip above the carina: both read from the model's own numbers (cuff below the folds, tip to the carina), which are the ones drawn */ if (m.L + d < lo) { if (ho !== true) { d = lo - m.L; refuse(ho || 'The tube is in: taking it out is the case\'s own step (Extubate).'); } } else if (m.L + d > hi) { d = hi - m.L; refuse('The tip is at the carina of this build\'s model: with the circuit on, the tube goes no deeper here.'); } }
    if (m.route !== 'pharynx' && d < 0 && m.L + d < Lg && ho !== true) { if (st.circuitAt === 'tube') { refuse('Take the circuit off the tube before you draw it back.'); return; } if (st.cuffMl > 0.2) { refuse('The cuff has air in it: this build does not draw an inflated cuff back through the larynx. Syringe on the pilot balloon, press and hold, to let it down.'); d = Lg - m.L; } }
    if (L0 < SHOW.TUBE_TEETH_M && L0 + d >= SHOW.TUBE_TEETH_M && !inProg() && !tubed() && !startAttempt('tube')) d = SHOW.TUBE_TEETH_M - 0.001 - L0;
    tubeStep(A, TT, m, tubeArgs(d)); st.tubeIn = m.route !== 'pharynx'; if (m.state !== before) onTubeState(before); else if (m.blocked && d > 1e-5 && m.L <= L0 + 1e-6) refuse('The tube meets resistance and will not advance.'); if (m.stop && d > 0) refuse('The tube goes no farther in this build\'s model.'); }
  function onTubeState(before) { const m = st.tube.m, now = m.state, seen = !!(report && report.foldsSeen); log('tube_state', { from: before, to: now, depthCm: m.depthCm, aim: st.tube.aim.map((v) => +v.toFixed(2)), stylet: st.styletIn, epiglottis: +last.epiglottis.toFixed(2), foldsSeen: seen, blade: st.scope.where === 'mouth' ? st.scope.blade : null });
    if (now.startsWith('blocked:')) refuse('The tube meets resistance and will not advance.');
    if (m.route !== 'pharynx' && /^(in_mouth|blocked)/.test(before)) { st.record.tube = { t: C.runner.simTime, by: 'hand', route: m.route, seen, viewAsRendered: report && st.scope.where === 'mouth' ? gradeNote(gradeFromView(report).grade) : null, blade: st.scope.where === 'mouth' ? st.scope.blade : null, lift: +st.scope.lift.toFixed(2), epiglottis: +last.epiglottis.toFixed(2), aim: st.tube.aim.slice() }; if (st.tubeCredit !== 'tracheal') st.tubeCredit = 'not_tracheal';      /* until the engine is given it */
      // the list ticks "tube passed" whichever lumen it went down, with the same words: the list and the voice are no tell. Where it went is in the record, and credit is settled at the debrief (js/cases.js)
      if (!C.done.tube) { selfAct = true; try { const r = ctx.act('tube'); if (r && r.ok !== false) { ctx.say('The tube is passed beyond the back of the tongue.'); note('tube', 'by hand (where it went is in the record; credit is settled at the debrief)'); } } finally { selfAct = false; } prev.tube = !!C.done.tube; } }
    st.record.tubeNow = { state: now, depthCm: m.depthCm, cuffBelowFoldsCm: m.cuffBelowFoldsM == null ? null : +(m.cuffBelowFoldsM * 100).toFixed(1), tipToCarinaCm: m.tipToCarinaM == null ? null : +(m.tipToCarinaM * 100).toFixed(1) }; }
  function setAim(x, y) { const tb = st.tube; tb.aim = [clamp(x, -1, 1), clamp(y, -1, 1)]; if (tb.where === 'mouth') { const b0 = tb.m.state; tubeStep(A, TT, tb.m, tubeArgs(0)); if (tb.m.state !== b0) onTubeState(b0); } }
  /** In the air: the tip goes where the hand takes it; at its place at the mouth it goes onto its line (true). */
  function moveAir(tool, delta) { const s = st[tool], E = lipsL(tool); s.tip.add(delta); const off = s.tip.clone().sub(E); if (off.length() > 0.45) s.tip.copy(E).addScaledVector(off.normalize(), 0.45);
    const d = s.tip.distanceTo(E); if (!s.armed && d > REARM_M) s.armed = true; return s.armed && d < CAPTURE_M && enterMouth(tool); }

  // ---- hands: taking hold. A press is asked here first (js/or_manip.js); what is not ours goes on to the hands' own press-and-hold and to looking round
  const near = () => !!ctx && !!ctx.P && cam.getWorldPosition(tv).distanceTo(toW(ctx.P.lm.mouth.clone())) < REACH_M;
  const facing = (E) => ({ p: toW(E.clone()), n: cam.getWorldDirection(V()) });
  const onPlane = (ray, pl) => { const k = ray.dir.dot(pl.n); if (Math.abs(k) < 1e-5) return null; const t = pl.p.clone().sub(ray.origin).dot(pl.n) / k; return t > 0 ? ray.origin.clone().addScaledVector(ray.dir, t) : null; };
  /** Take a tool into the air under a hand: from where it lies or from your hand. With a finger, it keeps its place on the glass and goes to the plane through the mouth. */
  function toAir(tool, t) { const s = st[tool], E = lipsL(tool), th = thingOf(tool); if (s.where === 'mouth' || s.where === 'air') return true; if (!hands.carry(th.id)) return false; const obj = tool === 'scope' ? scope : tube; obj.updateWorldMatrix(true, true); const w = tipW(tool);
    if (t.pose) s.tip.copy(toL(w)); else { const pl = facing(E), q = sp(w), ins = world.insets || {}, pad = 44, x = clamp(q.x, (ins.l || 0) + pad, innerWidth - (ins.r || 0) - pad), y = clamp(q.y, (ins.t || 0) + pad, innerHeight - (ins.b || 0) - pad), hit = q.front ? onPlane(input.rayAt(x, y), pl) : null; s.tip.copy(toL(hit || pl.p)); }      /* where it is on the glass, brought inside the open picture if your hand held it at the edge */
    s.where = 'air'; s.pose = !!t.pose; s.armed = true; ctx.P.root.attach(obj); if (T && hands.said === th.holdHint && world.toast) world.toast('', 0.01); return true; }
  const sp = (v) => input.screenOf(v), zonePx = (t) => (t.pointerType === 'touch' ? 30 : 18);
  const onHandle = (t) => st.scope.where === 'mouth' && pxToLine(t.screen.x, t.screen.y, B().handle.map((p) => sp(scope.localToWorld(p.clone())))) < zonePx(t);
  const onScope = (t) => st.scope.where === 'mouth' && pxToLine(t.screen.x, t.screen.y, [sp(scope.localToWorld(B().tip.clone().multiplyScalar(0.4))), sp(scope.localToWorld(V())), sp(scope.localToWorld(B().handle[0].clone()))]) < zonePx(t);
  const onTubeLine = (t) => st.tube.where === 'mouth' && pxToLine(t.screen.x, t.screen.y, [0, 0.25, 0.5, 0.75, 1].map((k) => sp(tube.localToWorld(onTube(k * Math.max(0.02, ETT.LEN - st.tube.m.L - 0.01)))))) < zonePx(t);
  const busyTool = (tool) => [...drags.values()].some((d) => d.tool === tool) || ui.active().some((p) => (tool === 'scope' ? p === 'blade' || p === 'lift' : p === 'tube' || p === 'aim'));
  const mineOf = (h) => (!h || !T ? null : h === T.scope || h === T.miller ? 'scope' : h === T.tube ? 'tube' : null);
  input.claim = (t) => { if (!ctx || !C || !st || !T || !ctx.P || !live || (!world.enabled && !t.pose) || !near()) return false; let d = null;
    if (t.pose) { let best = GRAB_M; for (const tool of ['scope', 'tube']) { if (busyTool(tool)) continue; const s = st[tool], cands = tool === 'scope' ? (s.where === 'home' ? ['mac', 'miller'] : [s.blade]) : [null];
        for (const bk of cands) { const b = bk && blades[bk], grip = tool === 'scope' ? b.obj.localToWorld(b.handle[0].clone().lerp(b.handle[1], 0.5)) : ((s.where === 'mouth' ? parts.top : parts.grip) || tube).getWorldPosition(V()), dist = Math.min(grip.distanceTo(t.pose.pos), tool === 'tube' && s.where === 'mouth' ? kit.gripOf('tube', V()).distanceTo(t.pose.pos) : 9);      /* a tube in the mouth is held where the hand holds it (gripOf: up to 14 cm from its top end), not only near its top end: drawn back far enough, the tube was out of reach of its own grip (8 Dec 2026, js/or_emerge.js) */
          if (dist < best && (s.where !== 'home' || !hands.held)) { best = dist; d = { tool, mode: 'pose', blade: bk }; } } }
      if (!d) return false; const th = d.tool === 'scope' && st.scope.where === 'home' ? T[d.blade === 'miller' ? 'miller' : 'scope'] : thingOf(d.tool); if ((st[d.tool].where === 'home' && th.onTake() === false) || !toAir(d.tool, t)) return false; anims = anims.filter((a) => a.tool !== d.tool); if (d.tool === 'tube') d.sg = tubeGripS(); drags.set(t.id, d); return true; }
    const pk = hands.peek({ clientX: t.screen.x, clientY: t.screen.y }), h = hands.held, mine = mineOf(h);
    if (pk && !h && !pk.far && (pk.id === 'air:scope' || pk.id === 'air:scope:miller' || pk.id === 'air:tube')) d = { tool: pk.id === 'air:tube' ? 'tube' : 'scope', mode: 'free', pending: true, id: pk.id };      /* a press on a tool where it lies: a tap picks it up, a drag picks it up and moves it */
    else if (pk || (h && !mine)) return false;
    else if (onHandle(t)) d = { tool: 'scope', mode: 'lift' };
    else if (onScope(t)) d = { tool: 'scope', mode: 'depth' };
    else if (onTubeLine(t) || (!mine && st.tube.where === 'mouth' && !tubed() && st.scope.where !== 'mouth')) d = { tool: 'tube', mode: 'depth' };
    else if (mine) d = { tool: mine, mode: 'free' };
    else if (st.tube.where === 'mouth' && !tubed()) d = { tool: 'tube', mode: 'depth' };
    else if (st.scope.where === 'mouth') d = { tool: 'scope', mode: 'depth' };
    if (!d || busyTool(d.tool)) return false; d.moved = 0; if (d.mode === 'free' && !d.pending && !toAir(d.tool, t)) return false; anims = anims.filter((a) => a.tool !== d.tool); drags.set(t.id, d); return true; };
  /** A finger's movement along a line of the room, in meters: as the line is seen if it lies across the line of sight, otherwise away from you is along it. */
  function along(t, pr, atW, axisW, minSeen) { const a = sp(atW), b = sp(atW.clone().addScaledVector(axisW, 0.02)), vx = (b.x - a.x) / 0.02, vy = (b.y - a.y) / 0.02, len = Math.hypot(vx, vy), ppm = input.pxPerMeter(atW), dx = t.screen.x - pr.screen.x, dy = t.screen.y - pr.screen.y, seen = len >= minSeen * ppm;
    lastAxis = { seen, pxPerM: Math.round(seen ? len : ppm) }; return seen ? (dx * vx + dy * vy) / (len * len) : -dy / ppm; }
  /** The tube's line of travel now, in the airway model's frame. */
  const tubeDir = () => { const m = st.tube.m, E = entryNow(); if (m.route === 'esophagus') return V(...A.esoDir); if (m.route === 'trachea') return V(...A.tracheaDir); return V(...aimPoint(A, st.tube.aim, st.styletIn).p).sub(E).normalize(); };
  input.on((type, t, pr) => { if (type === 'start') return; const d = drags.get(t.id); if (!d || !st || !ctx) { drags.delete(t.id); return; }
    if (type !== 'move') { drags.delete(t.id); if (st[d.tool]) st[d.tool].hold = null; if (d.pending && type === 'end') hands.use(d.id); return; }      /* a tap on a tool where it lies is the hands' own pick-up */
    if (!live) return; const s = st[d.tool];
    if (d.pending) { d.moved += Math.hypot(t.screen.x - pr.screen.x, t.screen.y - pr.screen.y); if (d.moved < TAP_PX) return; d.pending = false; if (T[d.id === 'air:scope:miller' ? 'miller' : d.id === 'air:tube' ? 'tube' : 'scope'].onTake() === false || !toAir(d.tool, t)) { drags.delete(t.id); return; } }
    if (d.mode === 'pose' && t.held && t.held.m && s.where === 'air') { const M = new THREE.Matrix4().fromArray(t.held.m); s.pose = true; s.tip.copy(toL((d.tool === 'scope' ? B().tip.clone() : onTube(ETT.LEN, V())).applyMatrix4(M))); moveAir(d.tool, V()); return; }      /* XR, a tracked hand, the instrument free in the air: its tip is where the hand's own grip carries it (absolute, so that the game's instrument is where the hand holds it from the first frame); it goes onto its line at the lips as before */
    if (d.mode === 'pose' && t.held && s.where === 'mouth') { if (d.tool === 'scope') seatScope(d, t, s); else seatTube(d, t, s); return; }      /* XR, a tracked hand with the instrument in the mouth: absolute (seatScope, seatTube) */
    if (d.mode === 'pose') { const dl = dirL(t.pose.pos.clone().sub(pr.pose.pos)); s.pose = true;
      if (s.where === 'air') moveAir(d.tool, dl);
      else if (s.where !== 'mouth') drags.delete(t.id);
      else { const da = lDirToA(dl.clone().normalize()).multiplyScalar(dl.length());
        if (d.tool === 'tube') { const dir = tubeDir(), adv = da.dot(dir), E = entryNow();
          if (st.tube.m.route === 'pharynx') { d.from = d.from || { hand: lToA(toL(pr.pose.pos.clone())), L: st.tube.m.L }; const hv = lToA(toL(t.pose.pos.clone())).sub(d.from.hand);      /* the tip goes where the hand goes: the line the hand has travelled since the tube entered, carried on to the surface the tip is aimed on */
            if (hv.length() > 0.015 && hv.length() < 0.06 && d.from.L < 0.03) { hv.normalize();      /* read over the first centimetres of the hand's travel in the mouth, then kept: a hand that later turns to follow the trachea does not re-aim a tip that has not reached the larynx */ const eso = V(...A.eso), fw = V(...A.aimFwd), n = V(1, 0, 0).cross(fw), k = hv.dot(n); if (Math.abs(k) > 1e-4) { const P = E.clone().addScaledVector(hv, eso.clone().sub(E).dot(n) / k).sub(eso); setAim(P.x / K('AIM_SPAN_LAT_M'), P.dot(fw) / K('AIM_SPAN_AP_M')); } } }
          moveTube(adv); }
        else { const g = scopeGeom(), tn = g.P.tan(s.s), c = tn.dot(g.h), k = 1 - c * c || 1, pt = da.dot(tn), pa = da.dot(g.h); moveScope((pt - c * pa) / k, Math.max(-s.lift * K('LIFT_M'), (pa - c * pt) / k), da.x); } }      /* the hand's movement resolved onto the blade's line, the handle's line and across the mouth. A hand moved down the handle lowers the lift to nothing and no further: levering is a ROTATION of the hand, which this build does not read from a pose yet */
      return; }
    s.pose = false;
    if (s.where === 'air') { const pl = facing(lipsL(d.tool)), a = onPlane(pr.ray, pl), b = onPlane(t.ray, pl); if (a && b && moveAir(d.tool, dirL(b.sub(a)))) d.mode = 'depth'; return; }
    if (s.where !== 'mouth') { drags.delete(t.id); return; }
    if (d.tool === 'tube') { moveTube(along(t, pr, view.toWorld(st.tube.m.tip || A.tubeEntry), view.dirToWorld(tubeDir()), 0.5)); if (s.where === 'air') d.mode = 'free'; return; }
    const g = scopeGeom();
    if (d.mode === 'lift') moveScope(0, along(t, pr, scope.localToWorld(B().handle[1].clone()), view.dirToWorld(g.h.clone()), 0.3) * LIFT_GAIN_2D);
    else { moveScope(along(t, pr, view.toWorld(g.tip0.clone()), view.dirToWorld(g.P.tan(s.s)), 0.5), 0); if (s.where === 'air') d.mode = 'free'; } });
  { const g0 = world.onGrab, b0 = world.grabbing; world.onGrab = (e) => input.pointerDown(e) || (g0 ? g0(e) : false); world.grabbing = () => input.busy || (b0 ? b0() : false); }

  // ---- the operator's controls (js/or_lx_ui.js): each reports a movement; the same functions as every other hand
  ui.on.blade = (dS, dX) => { if (live && st && st.scope.where === 'mouth') { anims = anims.filter((a) => a.tool !== 'scope'); moveScope(dS, 0, dX); } };
  ui.on.lift = (dM) => { if (live && st && st.scope.where === 'mouth') { anims = anims.filter((a) => a.tool !== 'scope'); moveScope(0, dM); } };
  ui.on.tube = (dM) => { if (!live || !st) return; const tb = st.tube; anims = anims.filter((a) => a.tool !== 'tube');
    if (tb.where === 'mouth') { moveTube(dM); return; }
    if (tb.where === 'home' || tb.where === 'hand') { if (dM <= 0) return; if (hands.held && hands.held !== T.tube) { refuse('Your hand is full: put that down first.'); return; } if (!hands.carry('air:tube')) return; tb.where = 'air'; tb.pose = true; tb.armed = true; tb.approach = SHOW.TUBE_APPROACH_M; ctx.P.root.attach(tube); log('tube_taken', { by: 'the TUBE control' }); }
    if (tb.where === 'air') { tb.pose = true; tb.approach = clamp(tb.approach - dM, 0, SHOW.TUBE_APPROACH_M + 0.02); const E = lipsL('tube'); tb.tip.copy(E).add(aDirToL(V(...A.u).negate().add(V(-0.25, 0, 0)).normalize()).multiplyScalar(tb.approach)); if (tb.approach <= 0 && !enterMouth('tube')) tb.approach = 0.02; } };      /* in the operator's view the tube comes to the mouth along the way the right hand brings it: from the right and from outside */
  ui.on.aim = (x, y) => { if (live && st) setAim(x, y); };
  ui.on.elm = () => { if (!live || !st) return; st.elm = !st.elm; st.record.elmUsed = st.record.elmUsed || st.elm; log('external_laryngeal_pressure', { on: st.elm, by: 'assistant (assisted action)' }); ctx.say(st.elm ? 'An assistant presses on the larynx from outside (assisted).' : 'The assistant lets go of the larynx.'); evalBlade(); };
  ui.on.end = (pad) => { if (st) log('let_go', { control: pad }); };

  /** "Do it for me" and the step list: the same movements made for you at a steady rate, through the same functions (so the same model, the same refusals). */
  function assist(tool, to) { anims = anims.filter((a) => a.tool !== tool); stopDrags(tool); const s = st[tool];
    if (s.where !== 'mouth' && !to.out) { if (airway.onFace && !liftMask()) { refuse('Take the mask off the face first.'); return false; } if (T && hands.held === thingOf(tool)) hands.release(); ctx.P.root.attach(tool === 'scope' ? scope : tube); s.pose = false; s.tip.copy(lipsL(tool)); if (!enterMouth(tool)) return false; }
    anims.push({ tool, to }); log('assisted', { tool, to: to.out ? 'out' : 'in' }); return true; }
  const glottisAim = () => [0, clamp(V(...A.glottis).sub(V(...A.eso)).dot(V(...A.aimFwd)) / K('AIM_SPAN_AP_M'), -1, 1)];
  function runAnims(dt) { for (let i = anims.length - 1; i >= 0; i--) { const a = anims[i], s = st[a.tool]; if (s.where !== 'mouth') { anims.splice(i, 1); if (a.to.out && s.where === 'air') sendHome(a.tool); continue; }
      if (a.tool === 'tube') { const L0 = s.m.L; if (a.to.aim) setAim(...a.to.aim); moveTube(clamp(a.to.L - s.m.L, -dt * 0.09, dt * 0.09)); if (s.where !== 'mouth' || Math.abs(s.m.L - a.to.L) < 1e-4 || Math.abs(s.m.L - L0) < 1e-7) anims.splice(i, 1); continue; }
      const P = bladePath(s.blade);
      if (a.to.out) { if (s.lift > 0 || s.lever > 0) { moveScope(0, -dt * 0.045); s.lever = Math.max(0, s.lever - dt); continue; } const s0 = s.s; moveScope(-dt * 0.08); if (s.where !== 'mouth') { anims.splice(i, 1); if (st.scope.where === 'air') sendHome('scope'); } else if (s0 <= 1e-5) moveScope(-EXIT_M); continue; }
      const s0 = s.s, tx = 0; if (Math.abs(s.s - P.seatS) > 1e-4 || Math.abs(s.x - tx) > 1e-4) { moveScope(clamp(P.seatS - s.s, -dt * 0.07, dt * 0.07), 0, s.s >= P.teethS ? clamp(tx - s.x, -dt * 0.012, dt * 0.012) : 0); if (Math.abs(s.s - s0) < 1e-7 && s.s < P.teethS) anims.splice(i, 1); continue; }      /* refused at the teeth: it stops there */
      if (s.lift < (a.to.lift ?? 1) - 1e-3) { moveScope(0, dt * 0.03); continue; } anims.splice(i, 1); } }

  // ---- the operator's view: where the picture is taken from while the blade is in the mouth and you stand at the head
  function openRect() { const ins = world.insets || { l: 0, t: 0, r: 0, b: 0 }, x0 = ins.l || 0, x1 = innerWidth - (ins.r || 0), yA = ins.t || 0, yB = innerHeight - (ins.b || 0), xs = [x0 + (x1 - x0) * 0.2, (x0 + x1) / 2, x0 + (x1 - x0) * 0.8]; let best = [yA, yA], run = null;
    const free = (y) => xs.every((x) => { const e = document.elementFromPoint(x, y); return !e || e.tagName === 'CANVAS' || !!e.closest('#lxUI, #byHand'); });
    for (let y = yA + 2; y <= yB; y += 4) { if (free(y) && y < yB - 2) { run = run || [y, y]; run[1] = y; } else { if (run && run[1] - run[0] > best[1] - best[0]) best = run; run = null; } } if (run && run[1] - run[0] > best[1] - best[0]) best = run;
    const ys = [best[0] + (best[1] - best[0]) * 0.2, (best[0] + best[1]) / 2, best[0] + (best[1] - best[0]) * 0.8], freeX = (x) => ys.every((y) => { const e = document.elementFromPoint(x, y); return !e || e.tagName === 'CANVAS' || !!e.closest('#lxUI, #byHand'); }); let bx = [x0, x0], rx = null;      /* and across: a column of readings can stand beside the picture (js/vitals_strip.js on a phone held sideways) */
    for (let x = x0 + 2; x <= x1; x += 4) { if (freeX(x) && x < x1 - 2) { rx = rx || [x, x]; rx[1] = x; } else { if (rx && rx[1] - rx[0] > bx[1] - bx[0]) bx = rx; rx = null; } } if (rx && rx[1] - rx[0] > bx[1] - bx[0]) bx = rx;
    return { x0: bx[0], x1: bx[1] + 2, y0: best[0], y1: best[1] + 4 }; }
  function opView(on) { if (!on) { if (op) { op = null; ui.show(false); chip.classList.remove('op'); chip.style.top = chip.style.left = ''; ghost(false); world.release(); if (ctx && ctx.P && periop && periop.place === 'patient') { const f = toW(ctx.P.lm.nose.clone()); world.standLook(ctx.TABLE.x, ctx.TABLE.z - 1.26, [f.x, f.y, f.z]); } } return; }
    if (!view.registration) return; const r = openRect(), sig = [innerWidth, innerHeight, r.x0, r.x1, r.y0, r.y1, st.zoom ? 1 : 0].join(','); if (op && op.sig === sig) return;
    // The picture changes at two moments only: when the blade comes to the mouth, and when "Closer look" is pressed (and if the window itself changes). Never during a drag.
    // It is magnified by the field of view from the same eye: the mouth opening (SHOW.BOX_M across at the teeth) fills the short side of the open picture; the closer look frames
    // SHOW.CLOSE_M about the middle between the blade's tip and the glottis as they are when it is pressed.
    const g = scopeGeom(), at = st.zoom ? g.tip0.clone().lerp(V(...A.glottis), 0.5).toArray() : null, e = view.eye(at), side = Math.max(160, Math.min(r.x1 - r.x0, r.y1 - r.y0)), box = st.zoom ? SHOW.CLOSE_M : SHOW.BOX_M;
    const focal = side / (2 * Math.tan(Math.atan((box / 2) / (st.zoom ? e.pos.distanceTo(e.look) : e.toTeethM)))), fov = clamp(2 * Math.atan(innerHeight / (2 * focal)) * 180 / Math.PI, 4, 70), first = !op; op = { sig, fov, rect: r, eye: e.pos.toArray(), look: e.look.toArray(), at: performance.now(), boxM: box, magnified: true };
    world.view(op.eye, op.look, fov, first ? 0.55 : 0.3); ghost(true); ui.layout(r); ui.show(true); chip.classList.add('op'); chip.style.top = (r.y0 + 4) + 'px'; chip.style.left = Math.round((r.x0 + r.x1) / 2) + 'px'; }
  ui.on.zoom = () => { if (!st || !op || ui.active().length) return; st.zoom = !st.zoom; log('closer_look', { on: st.zoom }); opView(true); };

  const behind = () => cam.getWorldPosition(V()).addScaledVector(cam.getWorldDirection(tv), -0.3);      // out of the picture and within reach: offered only in the "In reach" row (js/reach_bar.js), never as a ring on the picture
  const kit = { name: 'orTube', input, ui, view, blades: BLADES,
    /** For the XR hands (js/xr_hands.js): the tool a given hand source ('xr-left', 'xr-right') has taken hold of through input.feed ('scope' | 'tube' | null), and the place on that
     *  tool where a hand would hold it NOW, in the room (the laryngoscope's handle, the tube at the grip in the air or just outside the lips once it is in the mouth: the same points the
     *  claim above and the hand poses of js/handshow.js use). The instrument is moved by the hand's displacement and then held to the blade's path, so this is where the instrument IS, not where the hand is. */
    xrPose(f) { xrPoseHook = f; },
    /** For the XR hands and the checks (9 Dec 2026): how far the drawn instrument is from where the tracked hand's own grip would hold it, and why not nearer. offM: metres between the grip points; angDeg: degrees of the handle's (the tube's) axis the drawing could not follow;
     *  swingDeg (scope) / kinkDeg (tube): the turn the drawing made; why: what the model, or the limit, did. null when the tool is not in the mouth with a tracked hand on it. */
    seatReport(tool) { if (!st) return null; const s = st[tool]; if (!s || s.where !== 'mouth' || !holdFresh(s) || !s.rep) return null;
      if (tool === 'scope') return { ...s.rep };
      const pv = s.piv; return { offM: Math.max(Math.abs(s.rep.resM), pv ? pv.posM : 0), angDeg: pv ? pv.angDeg : 0, kinkDeg: pv ? pv.kinkDeg : 0, rollDeg: pv ? pv.rollDeg : 0, why: s.rep.why || (pv && pv.wantDeg > pv.kinkDeg + 0.5 ? 'the tube cannot be turned further at the teeth' : null), depthWantCm: s.hold ? +(s.hold.want * 100).toFixed(2) : null }; },
    /** FOR CHECKS ONLY (tools/xr_seat_check.py): where a tracked hand would be holding the instrument at a state the model could be in, in the room, with no turn of the drawing. Nothing moves. */
    seatAt: {
      sg() { return tubeGripS(); },
      scope(sv_, xv, lv, gl, ul) { if (!st || !ctx || !ctx.P) return null; const g = scopeGeom(st.scope, { s: sv_, x: xv, lift: lv }), more = g.h.clone().multiplyScalar(g.carry - carried), gA = V(...gl).applyQuaternion(g.q).add(g.pos).add(more), uA = V(...ul).applyQuaternion(g.q), tipA = g.tip.clone().add(more), hA = g.h.clone(); g.pos.add(more);
        const wp = (v) => toW(aToL(v.clone())), wd = (v) => dirW(aDirToL(v.clone())).normalize(); ctx.P.root.updateWorldMatrix(true, false); return { g: wp(gA).toArray(), u: wd(uA).toArray(), tip: wp(tipA).toArray(), h: wd(hA).toArray(), s: sv_, L: bladePath(st.scope.blade).L, M: new THREE.Matrix4().compose(g.pos, g.q, V(1, 1, 1)).premultiply(REGM()).premultiply(ctx.P.root.matrixWorld).elements.slice() }; },
      tube(Lt, sg) { const tb = st.tube; if (!st || !ctx || !ctx.P || tb.where !== 'mouth') return null; const m = tb.m, R = ETT.R, kk = ETT.LEN - Math.max(m.L, 0.03), Mx = tubeMatrix(V(...(m.tip || A.tubeEntry)), m.L, new THREE.Matrix4(), entryNow()), sT = sg + (Lt - m.L), th = sT / R;
        const pA = V(0, R * (1 - Math.cos(th)), R * Math.sin(th)).applyMatrix4(Mx), uA = V(0, Math.sin(th), Math.cos(th)).transformDirection(Mx), eA = entryNow(); const wp = (v) => toW(aToL(v.clone())), wd = (v) => dirW(aDirToL(v.clone())).normalize();
        const dg = [...drags.values()].find((d) => d.tool === 'tube' && d.mode === 'pose'); return { g: wp(pA).toArray(), u: wd(uA).toArray(), E: wp(eA).toArray(), grip: dg && dg.sg != null ? dg.sg : tubeGripS() }; } },
    dragTool(id) { const d = drags.get(id); return d && d.mode === 'pose' ? d.tool : null; },
    gripOf(tool, out = V()) { if (!st || !ctx) return null;
      if (tool === 'scope') { const b = blades[st.scope.blade]; if (!b) return null; b.obj.updateWorldMatrix(true, false); return b.obj.localToWorld(out.copy(b.handle[0]).lerp(b.handle[1], 0.5)); }
      if (tool === 'tube') { tube.updateWorldMatrix(true, false); if (st.tube.where === 'mouth') return tube.localToWorld(onTube(clamp(ETT.LEN - st.tube.m.L - SHOW.LIPS_OUT_M - SHOW.TUBE_HOLD_OUT_M, 0.03, 0.14), out)); return (parts.grip || tube).getWorldPosition(out); }
      return null; },
    begin(c) { ctx = c; C = c.C; ghost(false); ensure(); st = C.airwayKit ||= blank(); Object.assign(st, blank()); lastP = null; paths = {}; anims = []; drags.clear(); op = null; report = null; live = true; prev = { inProg: false, tubed: false, tube: !!(C && C.done.tube), bladeout: !!(C && C.done.bladeout), blade: !!(C && C.done.blade), circuit: !!(C && C.done.circuit), stylet: !!(C && C.done.stylet), cuff: !!(C && C.done.cuff) }; setPlunger(0); setBalloon(0); scope = mac.obj;
      home(mac.obj, 'scope', true); home(miller.obj, 'miller', true); home(syringe, 'syringe', true); c.own('tube'); c.own('circuit'); c.own('scope'); c.own('jaw');
      if (!hands || !C || !c.P) { home(tube, 'tube', true); return; } const act = (id) => c.act(id);
      registerOn(c.P); lastP = c.P; tubeHome(true); evalBlade();
      // the engine's attempt is ended here, by what the hands do, and not by its 30 s timer (see the header). The scenario's own scripted failures are kept.
      try { const s0 = C.runner.intubationAttemptStatus(); C.runner.configureIntubationAttempts({ failedIntubationAttempts: s0.failedIntubationAttempts, attemptDurationSeconds: 86400 }); } catch (e) { console.warn('airway: the engine has no operator-ended attempt', e); st.manual = false; }
      // ---- the case's own actions, when the step list or a spoken word asks for them: the same movements, made for you (labelled as such in what is said)
      C.hooks.tube = () => { if (selfAct) return null; if (inLumen()) return { say: 'The tube is already passed.' }; if (tubed()) return null; if (!inProg()) return { ok: false, say: 'There is no laryngoscopy under way: the blade goes in first.' };
        if (st.scope.where === 'mouth' && !anims.some((a) => a.tool === 'scope') && leafHit(A, last.epiglottis, A.tubeEntry, aimPoint(A, glottisAim(), true).p)) return { ok: false, say: 'The epiglottis is in the way of the glottis: the tube is not passed for you. Improve the view, or pass it yourself.' };      /* decided by the airway model (is the way to the glottis clear?), not by the picture */
        pendingTube = true; return { ok: false, say: 'Passing the tube for you (assisted): watch it go.' }; };
      C.hooks.bladeout = () => { if (selfAct) return null; if (st.scope.where !== 'mouth') return tubed() || inLumen() ? null : { ok: false, say: 'The blade is not in the mouth.' }; assist('scope', { out: true }); return { ok: false, say: inLumen() || tubed() ? 'Taking the blade out for you (assisted), tube held.' : 'Taking the blade out for you (assisted). No tube has been passed.' }; };
      const noBreath = { chest: 'No chest rise.', breath: 'No breath sounds over the lungs.', mist: 'No misting in the tube.', epigastric: 'Nothing to report over the stomach: this build does not simulate sounds there.' };
      for (const id of Object.keys(noBreath)) C.hooks[id] = () => (!tubed() && inLumen() ? { ok: false, say: noBreath[id] } : null);
      T = {};
      for (const bk of ['mac', 'miller']) { const b = blades[bk], key = bk === 'miller' ? 'miller' : 'scope';
        T[key] = hands.add({ id: BLADES[bk].id, group: 'case', kind: 'take', obj: b.obj, pad: 0.02, reach: 1.6, hand: { side: 'L', pos: [0.02, -0.02, 0.02], rot: [0.4, -0.2, -0.2], scale: 0.9 }, label: () => `Laryngoscope, ${BLADES[bk].label}`, verb: 'Pick up', holdHint: 'Drag it: bring the blade\'s tip to the mouth.', when: () => !(st.scope.blade === bk && st.scope.where !== 'home'),
          onTake: () => { if (st.scope.where !== 'home' && st.scope.blade !== bk) { c.say(`Your left hand has the ${BLADES[st.scope.blade].label}: put it back first.`, false); return false; } if (airway.onFace && !world.xrOn) { c.say('Take the mask off the face first.', false); return false; } if (st.scope.blade !== bk) { st.scope.blade = bk; scope = b.obj; log('blade_chosen', { blade: bk }); } st.scope.where = 'hand'; return true; },
          onBack: () => { stopDrags('scope'); Object.assign(st.scope, { where: 'home', s: 0, lift: 0, lever: 0, out: 0, armed: true, entryX: null }); } }); }
      Object.assign(T, {
        tube: hands.add({ id: 'air:tube', group: 'case', kind: 'take', obj: tube, pad: 0.05, reach: 1.6, hand: { pos: [0, -0.02, -0.06], rot: [0.3, 0.3, -1.2], scale: 0.9 }, label: () => 'Tracheal tube, stylet in', verb: 'Pick up', holdHint: 'Drag it: bring its tip to the right side of the mouth.', when: () => st.tube.where === 'home',
          onTake: () => { st.tube.where = 'hand'; return true; }, onBack: () => { stopDrags('tube'); Object.assign(st.tube, { where: 'home', out: 0, armed: true, m: tubeNew(), aim: [0, 0] }); Object.assign(st, { styletIn: true, cuffMl: 0, tubeIn: false }); setBalloon(0); } }),
        // ---- "Do it for me": the same movements, made for you through the same model with the same refusals. Offered only in the "In reach" row, labelled; by hand is the default
        scopeAuto: hands.add({ id: 'air:scope@auto', group: 'case', kind: 'place', pad: 0.03, reach: 1.6, at: behind, label: () => 'Do it for me · blade in', verb: 'Do it for me', takes: (h) => h === T.scope || h === T.miller, when: () => near() && !tubed(),
          put: () => { if (airway.onFace && !liftMask()) { c.say('Take the mask off the face first.', false); return false; } return assist('scope', { lift: 1 }); } }),
        tubeAuto: hands.add({ id: 'air:tube@auto', group: 'case', kind: 'place', pad: 0.03, reach: 1.6, at: behind, label: () => 'Do it for me · tube in', verb: 'Do it for me', takes: (h) => h === T.tube, when: () => near(),
          put: () => { if (airway.onFace && !liftMask()) { c.say('Take the mask off the face first.', false); return false; } return assist('tube', { L: SHOW.TUBE_NOMINAL_M, aim: glottisAim() }); } }),
        scopeOutAuto: hands.add({ id: 'air:scope@out', group: 'case', kind: 'press', pad: 0.03, reach: 1.6, at: behind, label: () => 'Do it for me · blade out', verb: 'Do it for me', when: () => st.scope.where === 'mouth' && near() && !anims.length, use: () => assist('scope', { out: true }) }),
        stylet: hands.add({ id: 'air:stylet', group: 'case', kind: 'press', pad: 0.04, reach: 1.6, at: () => (inLumen() ? parts.ring.getWorldPosition(V()) : null), label: () => 'Stylet: hold the tube and take it out', verb: 'Take it out', when: () => inLumen() && st.styletIn,
          use: () => { const r = act('stylet'); if (r.ok === false) return false; st.styletIn = false; log('stylet_out', { depthCm: st.tube.m.depthCm }); return true; } }),
        syringe: hands.add({ id: 'air:syringe', group: 'case', kind: 'take', obj: syringe, pad: 0.045, reach: 1.6, hand: { pos: [0, -0.01, 0], rot: [0.2, -0.5, 0.2] }, label: () => '10 mL syringe for the cuff', verb: 'Pick up', holdHint: 'Onto the pilot balloon.', when: () => !st.syringeDocked }),
        syringeAt: hands.add({ id: 'air:syringe@pilot', group: 'case', kind: 'place', pad: 0.04, reach: 1.6, at: () => (inLumen() ? parts.valve.getWorldPosition(V()) : null), label: () => 'Onto the pilot balloon\'s valve', verb: 'Put it here', takes: (h) => h === T.syringe, when: () => inLumen(),
          put: () => { st.syringeDocked = true; st.letDown = st.cuffMl > 0.2; hands.settle(syringe, parts.valve, { pos: [0, 0, 0.016], rot: [Math.PI, 0, 0], scale: 1 }, 0.2); c.say(st.letDown ? 'Syringe on the pilot balloon: press and hold it to let the cuff down.' : 'Syringe on the pilot balloon: press and hold it to inflate the cuff.'); return true; } }),
        cuff: hands.add({ id: 'air:cuff', group: 'case', kind: 'hold', obj: syringe, pad: 0.05, reach: 1.6, label: () => (st.letDown ? `Cuff: press and hold to let it down (${st.cuffMl.toFixed(1)} mL in)` : `Cuff: press and hold to inflate (${st.cuffMl.toFixed(1)} mL in)`), verb: () => (st.letDown ? 'Let down' : 'Inflate'), when: () => st.syringeDocked,
          start: () => { st.inflating = { w0: performance.now(), from: st.cuffMl, down: !!st.letDown }; },
          end: () => { if (!st.inflating) return; const down = st.inflating.down; st.inflating = null; const ml = st.cuffMl; if (!down && ml <= 0.2) return; if (down) { if (ml > 0.2) return; C.runner.logEvent('Airway', 'Cuff let down', { room: 'machine' }); log('cuff_down'); c.say('Cuff let down.'); }
            else { if (!C.done.cuff) { const r = act('cuff'); if (C.done.cuff) C.done.cuff.note = `${ml.toFixed(1)} mL by hand; recorded, the simulation has no cuff pressure`; if (r.ok === false) return; }
              C.runner.logEvent('Airway', `Cuff inflated with ${ml.toFixed(1)} mL of air`, { room: 'machine' }); log('cuff_up', { mL: +ml.toFixed(1) }); c.say(`Cuff inflated with ${ml.toFixed(1)} mL. Recorded: the simulation has no cuff pressure or leak.`); }
            st.syringeDocked = false; setPlunger(0); home(syringe, 'syringe'); } }),
        circuit: hands.add({ id: 'air:circuit', group: 'case', kind: 'take', obj: cEnd, pad: 0.045, reach: 1.6, hand: { pos: [0, 0, 0], rot: [0.3, 0, 0] }, label: () => (st.circuitAt === 'tube' ? 'Breathing circuit, on the tube' : 'Breathing circuit, on the mask'), verb: () => 'Take it off', holdHint: 'Onto the tube or back on the mask.', when: () => st.circuitAt === 'tube' || inLumen() || tubed(),
          onTake: () => { if (st.circuitAt === 'tube' && tubed()) { c.say('The circuit is ventilating through the tube: taking it off is not simulated here.', false); return false; } if (st.circuitAt === 'tube') log('circuit_off_the_tube'); st.circuitAt = 'hand'; return true; }, onBack: () => { st.circuitAt = 'mask'; } }),
        circuitTube: hands.add({ id: 'air:circuit@tube', group: 'case', kind: 'place', pad: 0.045, reach: 1.6, at: () => (inLumen() ? parts.top.getWorldPosition(V()) : null), label: () => 'Onto the tube', verb: 'Put it here', takes: (h) => h === T.circuit, when: () => inLumen(),
          put: () => { if (st.styletIn) { c.say('The stylet is still in the tube: take it out first.', false); return false; } const r = C.done.circuit ? { ok: true } : act('circuit'); if (r.ok === false) return false; if (C.done.circuit && r.ok === true && !r.say) c.say('Circuit connected.'); st.circuitAt = 'tube'; log('circuit_on_the_tube', { tube: st.tube.m.state }); return true; } }),
        circuitMask: hands.add({ id: 'air:circuit@mask', group: 'case', kind: 'place', pad: 0.045, reach: 1.6, at: () => airway.portWorld(V()), label: () => 'Back onto the mask', verb: 'Put it here', takes: (h) => h === T.circuit, when: () => true, put: () => { st.circuitAt = 'mask'; return true; } }),
      });
      kit.things = T;
      if (tubed()) { st.tube.where = 'mouth'; ctx.P.root.attach(tube); const m = st.tube.m = tubeNew(); st.tube.aim = glottisAim(); for (let i = 0; i < 220 && m.L < SHOW.TUBE_NOMINAL_M - 1e-4; i++) tubeStep(A, TT, m, { dL: 0.001, aim: st.tube.aim, stylet: true, epiglottis: 1, glottisOpen: 1 }); Object.assign(st, { tubeIn: true, styletIn: false, cuffMl: 6, circuitAt: 'tube' }); st.record.tube = { t: C.runner.simTime, by: 'handed over with the tube in' }; } },
    end() { if (tilt && tilt.ok && tilt.deg) { tilt.restore(); view.headMove(tilt.matrix); if (ctx && ctx.refit) ctx.refit(); } opView(false); view.show(false); ui.show(false); if (armShow) { armShow.holdThing('L', null); armShow.holdThing('R', null); } if (C) for (const id of ['tube', 'bladeout', 'chest', 'breath', 'mist', 'epigastric']) delete C.hooks[id]; ctx = null; C = null; T = null; kit.things = null; st = null; anims = []; drags.clear(); chip.hidden = true; readout = ''; if (inRoom) { home(mac.obj, 'scope', true); home(miller.obj, 'miller', true); bend.to(ETT.R) && numerals.place(); home(tube, 'tube', true); home(syringe, 'syringe', true); } },
    repose() { if (ctx && ctx.P && st) { registerOn(ctx.P); paths = {}; evalBlade(); if (st.tube.where === 'home') tubeHome(true); if (op) { op.sig = ''; } } },
    update(dt = 0.016, m = null, isLive = true) { if (!ctx || !C || !st) return; live = !!isLive; ui.enabled = live; const s = C.runner.snapshot(), d = C.done, held = hands && hands.held, isIn = s.airwayDevice === 'intubated', prog = !!s.intubationInProgress, P = ctx.P, sc = st.scope, tb = st.tube;
      if (P && P !== lastP) { lastP = P; registerOn(P); paths = {}; if (tb.where === 'home') tubeHome(true); }
      if (P) {
        // a tool your hand holds in the air, when you have stepped away from the table, rides in your hand as anything taken does; so does the laryngoscope once it
        // has been drawn out past a tube that is down a lumen (it is carried low at the left, clear of the mouth and the tube, until it is laid down: Put it back)
        for (const tool of ['scope', 'tube']) { const t = st[tool], th = thingOf(tool); if (t.where === 'air' && !busyTool(tool) && (!near() || (tool === 'scope' && !t.pose && tb.where === 'mouth' && (inLumen() || tubed()))) && T && held === th) { const h = th.hand; t.where = 'hand'; hands.settle(tool === 'scope' ? scope : tube, hands.hand, { pos: h.pos, rot: h.rot, scale: tool === 'scope' && innerWidth < innerHeight ? SHOW.CARRY_SCALE_UPRIGHT : h.scale }, 0.2); }      /* on an upright phone the carried laryngoscope is drawn smaller, so it stays at the lower left, clear of the face and the tube */ }
        // ---- the step list (or a spoken word) asked for a step: the same movement, made for you
        if (prog && !prev.inProg && !(sc.where === 'mouth' && last.pastTeeth) && tb.where !== 'mouth' && live) { if (sc.where === 'home' || sc.where === 'hand' || sc.where === 'air') { st.record.blade = { t: s.t, by: 'the step list (assisted)', blade: sc.blade }; note('blade', 'made for you from the step list (assisted)'); assist('scope', { lift: 1 }); } }
        if (pendingTube && live && !anims.some((a) => a.tool === 'scope')) { pendingTube = false; if (tb.where !== 'mouth' || tb.m.route === 'pharynx') assist('tube', { L: SHOW.TUBE_NOMINAL_M, aim: glottisAim() }); }
        if (live) runAnims(dt);
        // list presses for the stylet, the cuff and the circuit (the case allows them once a tube is down a lumen)
        if (d.stylet && !prev.stylet && st.styletIn && inLumen()) st.styletIn = false; if (d.cuff && !prev.cuff && st.cuffMl < 0.2 && inLumen() && !st.inflating) st.cuffMl = 6; if (d.cuffdown) st.cuffMl = 0; if (d.circuit && !prev.circuit && inLumen() && !st.styletIn && st.circuitAt !== 'hand') st.circuitAt = 'tube';
        // ---- the engine's attempt follows the hands
        evalBlade(); if (tb.where === 'mouth') { const E = entryNow(); if (!lastEntry || E.distanceToSquared(lastEntry) > 1e-10) { lastEntry = E.clone(); const b0 = tb.m.state; tubeStep(A, TT, tb.m, tubeArgs(0, true)); if (tb.m.state !== b0) onTubeState(b0); } } else lastEntry = null;      /* the tube's crossing of the incisal plane follows the jaw (entryNow): the model is stepped again from the new point, with the depth at the teeth unchanged, so that what is drawn and what is decided stay one thing */
        const bladePast = sc.where === 'mouth' && last.pastTeeth, tubePast = tb.where === 'mouth' && tb.m.L >= SHOW.TUBE_TEETH_M, assisting = anims.some((a) => !a.to.out);
        if (st.manual && prog && !isIn && live) { const cuffUp = st.cuffMl > 0.2 && !st.inflating, on = st.circuitAt === 'tube', ts = tb.where === 'mouth' ? tb.m.state : 'out';
          if (ts === 'tracheal' && cuffUp && on) { const r = endAttempt('succeeded', `tracheal: cuff ${(tb.m.cuffBelowFoldsM * 100).toFixed(1)} cm below the folds, ${tb.m.depthCm.toFixed(1)} cm at the teeth; cuff inflated; circuit connected`, null); if (r && r.outcome === 'succeeded') { st.tubeCredit = 'tracheal'; st.record.tube = { ...(st.record.tube || {}), depthCm: tb.m.depthCm, cuffBelowFoldsCm: +(tb.m.cuffBelowFoldsM * 100).toFixed(1), tipToCarinaCm: +(tb.m.tipToCarinaM * 100).toFixed(1) };  } }
          else if (!bladePast && !tubePast && !assisting) { const hadTube = st.record.events.some((e) => e.what === 'tube_state' && e.t >= (st.record.attempts.at(-1) || {}).startedAt); endAttempt('failed', hadTube ? 'the tube was withdrawn; nothing left in the trachea' : 'abandoned: the blade was withdrawn with no tube passed', 'Nothing is in the mouth and no tube is in the trachea: the attempt has failed. Ventilate by mask before you try again.'); }
          else if (on) { const why = ts === 'tracheal' && !cuffUp ? 'The cuff has no air in it: this build does not simulate ventilation past an uninflated cuff, so the engine is not given the tube until the cuff is up.' : /^mainstem/.test(ts) ? `The tube is ${tb.m.depthCm.toFixed(1)} cm at the teeth and its tip is past the carina of this build's model. One-lung ventilation is not simulated: the engine is not given the tube there. Draw it back.` : ts === 'cuff_at_folds' || ts === 'between_folds' ? 'The cuff is not below the vocal folds. Ventilation through a tube in that place is not simulated: the engine is not given the tube there.' : '';
            if (why && st.disclosed !== ts + cuffUp) { st.disclosed = ts + cuffUp; ctx.say(why, false); log('not_simulated', { tube: ts, cuffUp }); } } }
        if (isIn && !prev.tubed && !inLumen()) { tb.where = 'mouth'; ctx.P.root.attach(tube); const mm = tb.m = tubeNew(); tb.aim = glottisAim(); for (let i = 0; i < 220 && mm.L < SHOW.TUBE_NOMINAL_M - 1e-4; i++) tubeStep(A, TT, mm, { dL: 0.001, aim: tb.aim, stylet: true, epiglottis: 1, glottisOpen: 1 }); st.tubeIn = true; st.record.tube ||= { t: s.t, by: 'engine' }; ctx.say('The engine has a tube in (not by your hands): it is shown in place.'); }      /* the engine was given a tube by something other than this room (a drill's own start) */
        if (!isIn && prev.tubed && tb.where === 'mouth') { sendHome('tube'); home(syringe, 'syringe'); if (st.circuitAt === 'tube') st.circuitAt = 'mask'; log('extubated'); }      /* the case's own Extubate: the engine has no tube in, so none is shown in */
        st.tubeIn = inLumen(); prev = { inProg: prog, tubed: isIn, tube: !!d.tube, bladeout: !!d.bladeout, blade: !!d.blade, circuit: !!d.circuit, stylet: !!d.stylet, cuff: !!d.cuff };
        // ---- draw the two tools where the state says, eased over a few frames
        const k = 1 - Math.exp(-dt * 38);
        for (const [tool, obj, pose] of [['scope', scope, scopePose], ['tube', tube, tubePose]]) { const t = st[tool]; if (t.where !== 'air' && t.where !== 'mouth') continue; if (obj.parent !== P.root) P.root.attach(obj); pose(cp, cq); const ke = holdFresh(t) ? 1 : k; obj.position.lerp(cp, ke); obj.quaternion.slerp(cq, ke); obj.scale.setScalar(1); }      /* a tool held by a tracked hand in the mouth is drawn where the hand puts it, not eased behind it */
        // the jaw: open once the blade's tip has reached the lips, wider with the lift; held open round a tube (SHOW.JAW_TUBE: an engineering assumption, see there)
        if (tilt && tilt.ok) { const hw = headWant(), dh = hw - tilt.deg, turning = Math.abs(dh) > 1e-3, done = Math.abs(dh) < 0.08; if (headSet(!turning || done ? hw : tilt.deg + dh * (1 - Math.exp(-dt * HEADPOSE.PER_S)))) { refitT -= dt; if ((turning && done) || refitT <= 0) { refitT = 0.12; if (ctx.refit) ctx.refit(); } } }      /* also when only the lift has changed: the head is carried with the blade */
        const want = jawWant(); st.jaw += (want - st.jaw) * (1 - Math.exp(-dt * 9)); if (P.morph) P.morph('jawThrust', sc.where === 'mouth' ? sc.lift : 0);
        // ---- the airway model in the head: shown while an instrument is in the mouth; its morphs; the blade's lamp; what the eye can see
        { // the tongue gives way to the tube lying in the mouth (js/or_view.js tongueDent): the centre line is the drawn tube's own circle, re-made only when something that shapes it has changed
          if (tb.where === 'mouth' && tb.m.tip) { const mm = tb.m, E = entryNow(), sig = [mm.L.toFixed(4), mm.bendR && mm.bendR.toFixed(4), E.x.toFixed(4), E.y.toFixed(4), mm.tip.map((x) => x.toFixed(4)).join(','), (last.morphs && last.morphs.tongue_compress || 0).toFixed(2), (last.morphs && last.morphs.tongue_left || 0).toFixed(2)].join('|');
            if (sig !== tongueSig) { tongueSig = sig; view.tongueDent(centreOf(E.toArray(), mm), TT.od / 2, 1); } } else if (tongueSig) { tongueSig = ''; view.tongueRelease(); } }
                const anyIn = sc.where === 'mouth' || tb.where === 'mouth'; view.show(anyIn, bladePast || tb.where === 'mouth'); if (!holdM) view.morphs(last.morphs);      /* the figure's own tongue is hidden while the airway asset's is the one drawn: a blade past the teeth holds it, and so does a tube seated in the mouth (it passed through the figure's tongue: 8 mm of the shaft, measured) */
        if (sc.where === 'mouth') { const b = B(); scope.updateWorldMatrix(true, false); view.lamp(scope.localToWorld(b.lamp.clone()), scope.localToWorld(b.tip.clone()).sub(scope.localToWorld(b.lamp.clone())), true); } else view.lamp(cam.getWorldPosition(tv), cam.getWorldDirection(V()), false);
        viewT += dt; if (anyIn && viewT >= SHOW.VIEW_EVERY_S) { viewT = 0; try { report = view.measure(); noteView(); } catch (e) { report = null; if (!kit.viewErr) { kit.viewErr = String(e); console.warn('airway view', e); } } } else if (!anyIn) report = null;
        // ---- your hands on the instruments (js/handshow.js: the gloved arms, with the poses solved for the laryngoscope's handle and for the tube): the left on the
        // laryngoscope while it is out of its place, the right on the tube while it is yours to move. Where the arms cannot be drawn, handshow says so
        // (state().hands) and the controls' captions ("held") and the readout carry the held state.
        if (armShow === null) { const dk = periop && periop.kits.find((q) => q.name === 'drugs'); armShow = (dk && dk.show && dk.show.holdThing) ? dk.show : false; }
        if (armShow) { const L = sc.where === 'mouth' || sc.where === 'air', leftOnTube = sc.where === 'home' && tb.where === 'mouth' && inLumen(), R = !leftOnTube && (tb.where === 'air' || (tb.where === 'mouth' && (!isIn || sc.where === 'hand')));      /* the right hand keeps the tube until the laryngoscope has been LAID DOWN (while it is carried the left hand is not free); from then, with the tube down a lumen, the LEFT hand holds the tube at the mouth and the right is free for the syringe, the stylet and the circuit (the owner's direction, 2 Dec 2026; needs faculty review) */
          const tubeGripAt = (sg) => { tube.updateWorldMatrix(true, false); const gp = bend.at(sg, V(), V(), V()), at = gp.p, tn = gp.T, xx = V(1, 0, 0), yy = V().crossVectors(tn, xx); return new THREE.Matrix4().makeBasis(xx, yy, tn).setPosition(at.addScaledVector(tn, -0.110)).premultiply(tube.matrixWorld); }, tubeGrip = () => tubeGripAt(SHOW.TUBE_GRIP_S_M),
            tubeHold = () => tubeGripAt(clamp(ETT.LEN - tb.m.L - SHOW.LIPS_OUT_M - SHOW.TUBE_HOLD_OUT_M, 0.03, 0.14));      /* the left hand's pinch: just outside the lips, wherever the tube's depth has put them along it (the hand's pose has its pinch 110 mm along the solve's straight tube, as the right hand's: arm_airway.py HOLD['z']) */
          armShow.holdThing('L', L ? { pose: 'laryngoscope_grip', label: BLADES[sc.blade].label, matrixWorld: () => { const gnode = B().gripNode; gnode.updateWorldMatrix(true, false); return gnode.matrixWorld; } } : leftOnTube ? { pose: 'ett_hold_left', label: 'Tracheal tube, held at the mouth', matrixWorld: tubeHold } : null);
          armShow.holdThing('R', R ? { pose: 'ett_pencil', label: 'Tracheal tube', matrixWorld: tubeGrip } : null); }
        // ---- the operator's view and controls
        const wantOp = sc.where === 'mouth' && periop && periop.place === 'patient' && !world.xrOn && !!view.registration && world.room === ctx.room; if (wantOp) opView(true); else if (op) opView(false);
        // XR: no operator's view takes over the headset; while the blade is in the mouth the same picture is drawn on a small teaching display in the room (js/xr_lx_screen.js, js/or_view.js xrScreen). Off, with no extra pass, whenever the blade is not in the mouth.
        { const xrScr = sc.where === 'mouth' && world.xrOn && !!view.registration && world.room === ctx.room, rd = (v) => v.toArray().map((x) => Math.round(x * 4000)).join(',');
          if (xrScr) { const P0 = ctx.P, mw = toW(P0.lm.mouth.clone()), ch = toW((P0.lm.chest || P0.lm.nose).clone()), feet = ch.clone().sub(mw).setY(0).normalize(), hd = world.camera.getWorldPosition(new THREE.Vector3()); if (hd.distanceTo(mw) > 1.5) hd.copy(mw).addScaledVector(feet, -0.3).setY(mw.y + 0.45);
            view.xrScreen(true, { boxM: SHOW.BOX_M * 0.75, place: { chest: ch, feet, head: hd }, sig: [rd(scope.position), rd(scope.quaternion), tb.where, tb.where === 'mouth' ? tb.m.L.toFixed(4) : '', rd(tube.position), rd(tube.quaternion), st.jaw.toFixed(3), Object.values(last.morphs || {}).map((x) => (+x).toFixed(3)).join(',')].join('|') }); } else view.xrScreen(false); }
        if (op) { const Pp = bladePath(sc.blade), dep = tb.where === 'mouth' ? `${tb.m.depthCm.toFixed(1)} cm` : tb.where === 'air' ? 'in your hand' : 'drag up: take it';
          ui.set({ bladeShown: true, liftShown: true, tubeShown: !isIn || tb.where === 'mouth', aimShown: tb.where === 'mouth' && tb.m.route === 'pharynx', elmShown: true, zoom: st.zoom, paused: !live, depth: sc.s / Pp.seatS / 1.35, sweep: sc.x / 0.016, lift: sc.lift, lever: sc.lever / K('LEVER_FULL_RAD'), bladeCaption: ui.active().includes('blade') ? 'moving' : 'held', liftCaption: sc.lever > K('LEVER_FREE_RAD') ? 'rocked back' : `${Math.round(sc.lift * 30)} mm` + (ui.active().includes('lift') ? '' : ' · held'), tubeFrac: tb.where === 'mouth' ? tb.m.L / 0.28 : 0, tubeCaption: dep, aim: tb.aim, aimCaption: st.styletIn ? 'stylet in' : 'no stylet', elm: st.elm });
        }
      }
      if (C.kind === 'emergence' && d.circuit && isIn && !d.stylet) st.styletIn = false;      /* a case handed over with the tube in and connected has no stylet in it */ if (parts.stylet) parts.stylet.visible = st.styletIn;
      // the cuff: the syringe puts air in, or lets it out
      if (st.inflating) { const dv = (performance.now() - st.inflating.w0) / 1000 * CUFF_ML_PER_S; st.cuffMl = st.inflating.down ? Math.max(0, st.inflating.from - dv) : Math.min(CUFF_MAX_ML, st.inflating.from + dv); setPlunger(st.inflating.down ? st.inflating.from - st.cuffMl : st.cuffMl); } setBalloon(st.cuffMl);
      // the circuit: on the tube while it is there, on the mask otherwise (unless it is in your hand)
      if (st.circuitAt === 'tube' && !inLumen()) st.circuitAt = 'mask';
      if (!(held && T && held === T.circuit)) { if (st.circuitAt === 'hand') st.circuitAt = 'mask'; if (st.circuitAt === 'tube') { parts.top.updateWorldMatrix(true, false); seatCircuit(parts.top.getWorldPosition(cp), V(0, 1, 0).applyQuaternion(parts.top.getWorldQuaternion(new THREE.Quaternion())).normalize()); } else { const a = airway.portWorld(cp), ax = airway.portAxis(V()); if (a) seatCircuit(a, ax, restAim); } }
      // the two limbs, from the machine to the Y-piece
      const mch = ctx.machine; if (mch) { mch.updateMatrixWorld(true); cEnd.updateMatrixWorld(true); const away = V(1, 0, 0).applyQuaternion(cEnd.getWorldQuaternion(new THREE.Quaternion())), bIn = mch.localToWorld(V(...PORTS.insp)), bExp = mch.localToWorld(V(...PORTS.exp));
        if (P && !(held && T && held === T.circuit)) { const w = limbWay(cEnd.getWorldPosition(V()), bIn.clone().lerp(bExp, 0.5), away); restAim = w && w.aim && st.circuitAt === 'mask' && !airway.onFace ? toW(w.aim.clone()) : null; } else restAim = null;      /* lying beside the head, the Y-piece leads the way round the crown, not across the face */
        runLimbs(yIn.getWorldPosition(V()), yExp.getWorldPosition(V()), bIn, bExp, away); }
      // ---- what your hands are doing, in words. What the tube is IN is not said: the picture, the numerals at the teeth and the monitors are the evidence
      let html = ''; if (P && (world.enabled || op)) { const lines = [], notes = [], label = BLADES[sc.blade].label.replace(' blade', '');
        if (sc.where === 'hand' || sc.where === 'air') lines.push(`<b>${label} laryngoscope</b>: drag the blade's tip to the mouth`);
        else if (sc.where === 'mouth' && !last.pastTeeth) lines.push(`<b>${label} blade</b> at the lips · ${op ? 'BLADE: drag up to advance' : 'push away from you to advance'}`);
        else if (sc.where === 'mouth') { lines.push(`<b>${label} blade in</b> · lift <b>${Math.round(sc.lift * 30)} mm</b>${sc.lever > K('LEVER_CONTACT_RAD') ? ' · <b>on the upper teeth</b>' : ''}`); if (prog) notes.push(`attempt ${s.intubationAttemptCount}: ${ctx.mmss ? ctx.mmss(C.runner.intubationAttemptStatus().elapsedSec) : Math.round(C.runner.intubationAttemptStatus().elapsedSec) + ' s'}`); if (!live) notes.push('paused'); if (op) notes.push(st.zoom ? 'closer look · magnified' : 'magnified'); }
        if (tb.where === 'hand' || tb.where === 'air') lines.push('<b>Tube</b>: bring its tip to the right side of the mouth');
        else if (tb.where === 'mouth') { const leftHolds = inLumen() && sc.where === 'home'; lines.push(`<b>Tube ${tb.m.depthCm.toFixed(1)} cm</b> at the teeth${tb.m.blocked ? ' · resistance' : ''}${leftHolds ? ' · held in your left hand' : ''}`); if (!isIn && prog && sc.where !== 'mouth') notes.push(`attempt ${s.intubationAttemptCount} still running`);
          if (leftHolds && !isIn) notes.push(st.cuffMl < 0.2 ? 'next: inflate the cuff' : st.styletIn ? 'next: take the stylet out' : st.circuitAt !== 'tube' ? 'next: connect the circuit' : 'circuit on'); }      /* the order shown (cuff, stylet, circuit) is the owner's direction of 2 Dec 2026; it is a prompt, not a rule: nothing is refused or scored for another order, except that the circuit does not go on over a stylet */
        html = lines.join('<br>') + (notes.length ? `<i>${notes.join(' · ')}</i>` : ''); }
      if (html !== readout) { readout = html; chip.innerHTML = html; chip.hidden = !html; } },
    /** For checks, for evidence and for a later rubric. Nothing here is shown to the student as a judgment. */
    state() { if (!st) return null; const sc = st.scope, tb = st.tube, r3 = (v) => v.toArray().map((x) => +x.toFixed(4)), liveP = !!ctx && !!ctx.P, P = liveP ? bladePath(sc.blade) : null, g = liveP ? scopeGeom() : null, m = tb.m, at = (a) => r3(view.toWorld(a));
      return { circuitAt: st.circuitAt, scopeIn: sc.where === 'mouth', tubeShown: inLumen(), styletIn: st.styletIn, syringeDocked: st.syringeDocked, cuffMl: +st.cuffMl.toFixed(2), elm: st.elm, paused: !live, limbs: limbs.map((l) => !!(l.geometry.attributes.position && l.geometry.attributes.position.count)), bags: (() => { let n = 0; world.scene.traverse((o) => { if (o.visible && /reservoir_bag$/.test(o.name)) n++; }); return n; })(),
        scope: { blade: sc.blade, held: sc.where !== 'home', heldState: sc.where === 'mouth' ? (busyTool('scope') ? 'moving' : 'held-in-place') : sc.where, where: sc.where, depth: P ? +(sc.s / P.seatS).toFixed(4) : 0, depthM: +sc.s.toFixed(4), x: +sc.x.toFixed(4), lift: +sc.lift.toFixed(4), lever: +sc.lever.toFixed(4), inMouth: sc.where === 'mouth', aim: liveP ? r3(toW(sc.where === 'mouth' ? aToL(g.tip0.clone()) : sc.tip.clone())) : null, pastTeeth: sc.where === 'mouth' && !!last.pastTeeth, tipAt: r3(tipW('scope')), at: r3(scope.getWorldPosition(V())), seatM: P ? +P.seatS.toFixed(4) : null, teethM: P ? +P.teethS.toFixed(4) : null, pathM: P ? +P.L.toFixed(4) : null },
        millerAt: r3(miller.obj.getWorldPosition(V())), macAt: r3(mac.obj.getWorldPosition(V())),
        blade: { contact: last.contact, teeth: last.teeth, seat: last.seat, epiglottis: +last.epiglottis.toFixed(4), tongue: last.tongue, larynx: last.larynx, liftN: last.liftN, leverLoss: +(+last.leverLoss).toFixed(3), morphs: last.morphs, head: last.head, glottisOpen: last.glottisOpen, scriptedFail: last.scriptedFail },
        tube: { held: tb.where === 'hand' || tb.where === 'air' || (tb.where === 'mouth' && !tubed()), heldState: tb.where === 'mouth' ? (busyTool('tube') ? 'moving' : 'held-in-place') : tb.where, where: tb.where, state: tb.where === 'mouth' ? m.state : 'out', route: m.route, blocked: m.blocked, deflected: m.deflected, depthCm: tb.where === 'mouth' ? m.depthCm : 0, depthCmState: tb.where === 'mouth' ? m.depthCm : 0, pastCords: tb.where === 'mouth' && m.route === 'trachea', inMouth: tb.where === 'mouth', aimPad: tb.aim.map((v) => +v.toFixed(3)), cuffBelowFoldsCm: m.cuffBelowFoldsM == null ? null : +(m.cuffBelowFoldsM * 100).toFixed(2), tipToCarinaCm: m.tipToCarinaM == null ? null : +(m.tipToCarinaM * 100).toFixed(2), bendRadiusM: +bend.radius.toFixed(4), outerRadiusM: ETT.R, kinkM: +bend.kink.toFixed(4),
          aim: liveP ? r3(tb.where === 'mouth' ? view.toWorld(entryNow()) : toW(tb.tip.clone())) : null, tipAt: r3(tipW('tube')), tipModel: m.tip && liveP ? at(m.tip) : null, at: r3(tube.getWorldPosition(V())), od_mm: TT.od * 1000, len_mm: +(ETT.LEN * 1000).toFixed(1), cuffFromTip_mm: [TT.cuff0 * 1000, TT.cuff1 * 1000], marksAtTeethCm: tb.where === 'mouth' ? +(m.L * 100).toFixed(1) : null,
          drawn: tb.where === 'mouth' && liveP ? { tipToModelTipMm: +(tipW('tube').distanceTo(view.toWorld(m.tip || A.tubeEntry)) * 1000).toFixed(2), note: 'the drawn tube is the model\'s own (js/or_tube.js tubePose): the distance is the drawing against the model, 0 by construction; tools/tube_align_probe.py measures it from the mesh' } : null },
        view: report ? viewOut(report) : null, operator: op ? { zoom: st.zoom, boxM: op.boxM, fov: +op.fov.toFixed(2), rect: op.rect, eye: op.eye.map((v) => +v.toFixed(4)), camera: r3(cam.getWorldPosition(V())), cameraQuat: cam.getWorldQuaternion(new THREE.Quaternion()).toArray().map((v) => +v.toFixed(5)), controls: ui.rects() } : null,
        head: tilt && tilt.ok && ctx && ctx.P ? (() => { const Mw = ctx.P.root.matrixWorld, W = new THREE.Matrix4().copy(Mw).multiply(new THREE.Matrix4().copy(tilt.matrix).invert()).multiply(new THREE.Matrix4().copy(Mw).invert()); return { deg: +tilt.deg.toFixed(3), wantDeg: headWant(), settled: Math.abs(headWant() - tilt.deg) < 1e-3, padMm: +(tilt.padM * 1000).toFixed(1), carriedMm: +(carried * 1000).toFixed(2), toRest: W.elements.slice() }; })() : null,      /* toRest: the room-to-room matrix that takes a point drawn on the head now to where it was with the head as the figure was made (for checks that ask whether something moved IN the head) */
        registration: view.registration, larynx: view.state(), hands: armShow && armShow.heldState ? armShow.heldState() : null, attempt: C && C.runner.intubationAttemptStatus ? C.runner.intubationAttemptStatus() : null, manual: st.manual,
        jaw: +st.jaw.toFixed(3), record: st.record, dragging: [...drags.entries()].map(([id, d]) => ({ id, tool: d.tool, mode: d.mode })).concat(ui.active().map((p) => ({ id: 'control', tool: p === 'blade' || p === 'lift' ? 'scope' : 'tube', mode: p }))), axis: lastAxis, readout: chip.hidden ? '' : chip.textContent, assisted: anims.map((a) => a.tool),
        geometry: liveP ? { table: (() => { const t = tableTop(); return t.y == null ? null : { top: +toW(V(0, t.y, 0)).y.toFixed(3), left: +(t.x1 - ctx.P.lm.mouth.x).toFixed(2), right: +(ctx.P.lm.mouth.x - t.x0).toFixed(2), beyondMouth: +(ctx.P.lm.mouth.z - t.z0).toFixed(2), crownToEnd: +(t.crown - t.z0).toFixed(3), eyesToCrown: +(Math.min(ctx.P.lm.eyeL.z, ctx.P.lm.eyeR.z) - t.crown).toFixed(3) }; })(),
          figureScale: +ctx.P.root.getWorldScale(V()).x.toFixed(4), lips: r3(toW(lipsL('scope'))), tubeLips: r3(toW(lipsL('tube'))), glottis: at(A.glottis), vallecula: at(A.macSeat), seat: at(bladePath(sc.blade).seat.toArray()), epiglottisTip: at(A.epiTip(last.epiglottis)), carina: at(A.carina), esophagus: at(A.eso), teethPoint: at(A.tubeEntry), bladePath2cm: at(P.at(0.02).add(V(sc.x, 0, 0)).toArray()), handle: B().handle.map((p) => { const q = sp(scope.localToWorld(p.clone())); return [Math.round(q.x), Math.round(q.y)]; }), glottisAim: glottisAim().map((v) => +v.toFixed(3)) } : null }; },
    assumptions,
    /** For review captures and checks only (nothing in the game calls it): count what the eye can see NOW and return the counts with the identity picture
     *  they were counted from (js/or_view.js: px square, RGBA, rows bottom-up; red = structure id x 32, black = something in the way). `reference`: the lining
     *  alone with the epiglottis fully lifted and nothing in the mouth, which is what each structure's fraction is taken against. */
    viewNow({ reference = false } = {}) { if (!st || !view.registration) return null; if (reference) { const px = view.measure({ reference: true }); return { reference: px, picture: view.lastPicture() }; }
      const r = view.measure(); return r ? { view: viewOut(r), otherLiningPx: r.otherLiningPx, occluderPx: r.occluderPx, picture: view.lastPicture() } : null; },
  };
  /** For checks and evidence only (tools/tube_align_probe.py, tools/tube_diag_view.py; js/or_tube_probe.js). Nothing in the game calls it. */
  kit.probe = { ...makeProbe({ view, tube, bend, onTube, TT, ETT, JAW_MAX: SHOW.JAW_MAX, st: () => st, A: () => A, ctx: () => ctx, scope: () => scope, last: () => last, cp, cq, tubePose, scopePose, scopeGeom: () => scopeGeom(), jawWant, headNow: () => { if (headSet(headWant()) && ctx && ctx.refit) ctx.refit(); return tilt ? tilt.deg : 0; }, entryNow: () => entryNow().toArray(), bladeTipLocal: () => B().tip.clone(), holdMorphs: (on) => { holdM = !!on; }, dentNow: () => { const m = st.tube.m; tongueSig = ''; return m.tip ? view.tongueDent(centreOf(entryNow().toArray(), m), TT.od / 2, 1) : null; },  centreOf: () => { const m = st.tube.m; return m.tip ? centreOf(entryNow().toArray(), m) : []; }, refresh: () => { if (st && st.tube.where === 'mouth') { lastEntry = entryNow().clone(); tubeStep(A, TT, st.tube.m, tubeArgs(0, true)); } } }),
    moveTube: (d) => moveTube(d), setAim: (x, y) => setAim(x, y), moveScope: (dS = 0, dLiftM = 0, dX = 0, dLever = 0) => moveScope(dS, dLiftM, dX, dLever) };
  return kit;
}
