/** The airway by hand, part 2: the breathing circuit, the laryngoscope, the tracheal tube with its stylet, and the cuff.
 *
 *  Owner, 1 Dec 2026: "I couldn't grab a stylet and intubate"; "There should only be one bag. and then inspiratory and
 *  expiratory limb that hooks up to a mask and then you take it off after intubation to hook to the ETT. I should be able to
 *  inflate the cuff as well on the ETT." And, the same day, of the first version of this file (take the laryngoscope, tap a
 *  ring at the mouth, the blade jumps into place): "I should have this build where I can move the blade and move the ETT not
 *  just press a button and it does it for me. This should be like VR games are but a website and be made to work on the X real
 *  glasses."
 *
 *  THE LARYNGOSCOPE AND THE TUBE ARE MOVED BY HAND. Neither jumps to a pose; each stays where you leave it.
 *    Input. Everything here reads hand targets from js/or_manip.js (read its header: that is where a WebXR hand or controller
 *      plugs in). A tracked hand (a pose) moves the tool by its own movement in three dimensions. A finger or the mouse has no
 *      depth, so its movement is read like this:
 *        tool in the air      the tip follows the finger on a plane through the mouth that faces you (one to one on the glass);
 *                             away from the mouth the tool is drawn a few centimeters above that plane so it clears the face
 *        tool in the mouth    the drag moves it ALONG ITS PATH. If the path lies across your line of sight (from the bedside) the
 *                             drag follows the path as you see it. If you are looking along it (from the head of the bed, where
 *                             the path runs away from you into the mouth) pushing the finger away from you, up the glass, advances
 *                             and pulling it toward you withdraws: the same distance on the glass as the tool would cover there
 *        the lift             press on the laryngoscope's HANDLE and drag along it (up and away): the whole laryngoscope moves
 *                             along its handle's axis and the jaw rises with it. A press anywhere else moves depth, so one finger
 *                             does both, one after the other. A pose does both at once.
 *      A drag does not have to start on the tool: while a tool is in your hand or in the mouth, a press anywhere on the picture
 *      that is not on another thing moves it by the finger's movement from there (so the finger need not cover the mouth).
 *      With both in play the press moves the tube (your right hand); the laryngoscope stays where your left hand holds it, and
 *      a press on the laryngoscope itself still moves the laryngoscope.
 *    The laryngoscope. Its tip comes to the lips by your drag. From the lips inward the tip is held to a path through the mouth:
 *      over the tongue to the vallecula (BLADE_PATH below). Depth is 0 at the lips and 1 at the path's end; lift is 0 to 1.
 *      Let go and it stays in the mouth, in your left hand. Drawn back past the lips it is in the air again.
 *    The tube. Its tip comes to the right side of the mouth by your drag; from there it is held to its own path: in at the right
 *      of the mouth, beside the blade, down the pharynx and through the glottis into the trachea. The tube is one circular arc
 *      (its ISO 5361 radius of curvature), so the path is that same circle and the tube slides along itself: it follows the path
 *      exactly as a rigid thing, without bending. The depth at the teeth is read from the tube's own anchors and shown in cm.
 *
 *  The case's own actions come from the movement (js/cases.js; the step list presses the same ones, and then the thing is shown
 *  where the record says it is, at a nominal place):
 *    the blade's tip reaches the lips            -> 'open' (if not yet done): the mouth opens (the figure's jawOpen morph)
 *    the tip passes the teeth                    -> 'blade' (the engine's intubation attempt and its clock start). If the engine
 *                                                   refuses, the tip stops at the teeth and the reason is said
 *    the tube's cuff passes the glottis point,
 *      with the blade in and some lift           -> 'tube'
 *    the blade drawn back past the lips
 *      once the tube is in                       -> 'bladeout'
 *    stylet out, syringe on the pilot balloon and press and hold, circuit elbow onto the tube -> 'stylet', 'cuff', 'circuit' (as before)
 *  Kept refusals: the mask must be off the face first; the blade cannot come out while the engine's attempt is running; the
 *  circuit does not go on with the stylet in.
 *
 *  WHAT IS NOT SIMULATED, said on screen where it matters. The view through the laryngoscope is not drawn (it waits for
 *  faculty and an anatomical reference, docs/pilot/AIRWAY.md). Whether the tube passes is the engine's own attempt and its own
 *  clock, not your aim: if the engine ends the attempt with the tube in before your hand has passed it, the tube is shown in
 *  place and the screen says the outcome was the engine's. With the blade out the tube does not enter the mouth, and with the
 *  blade in but no lift it stops at the glottis point; either way the screen says "Without a view the tube's path is not
 *  simulated in this build": no esophageal intubation is simulated and nothing is passed. Depth and lift are NOT scored and no threshold here is a clinical rule; what your hands did
 *  is kept in the case (C.airwayKit.record, and a note on the 'blade' and 'tube' records) for a rubric that faculty have yet to
 *  write. The cuff has no pressure or leak in the engine: the volume is recorded and changes nothing. No hand is drawn on the
 *  laryngoscope or the tube (the arms of js/handshow.js have no pose for them).
 *
 *  ENGINEERING ASSUMPTIONS, EVERY ONE NEEDING FACULTY (none is from a measurement of this figure or of a patient):
 *    BLADE_PATH      where the mouth, tongue and vallecula are, as offsets from the figure's one mouth landmark (P.lm.mouth) on a
 *                    GENERATED head lying supine: 17 mm from the lips to the teeth, about 95 mm to the vallecula
 *    the tube's path the 12 mm to the right at the lips; the glottis 130 mm along the path from the teeth; the tube's heading at
 *                    the lips; a path that is one circle of 140 mm radius
 *    LIFT_M          30 mm of travel along the handle for full lift; the jaw opening 70% at the lips and the rest with lift
 *    stops           the tube goes no deeper than 26 cm at the teeth and, once the engine has it in, no shallower than the cuff
 *                    past the glottis point (taking it out is the case's own step). These are stops of the display
 *    "some lift"     any lift above 5% counts as a view for the tube: a switch for the display, not a clinical threshold
 *    nominal places  when a step is pressed on the list: blade at depth 1 with half lift, tube at its 22 cm mark
 *    the cuff        the syringe gives 5 mL a second to at most 10 mL
 *  Another blade is one line in BLADES (the model must have the Macintosh model's node names: blade_tip, hinge, grip); a
 *  straight blade also needs its own path (its tip goes under the epiglottis, not into the vallecula).
 *
 *  The tube with its cuff, pilot balloon and stylet is the project's own Blender model (tools/props/airway/build_ett.py; no
 *  professional open model of a cuffed tube could be downloaded without a sign-in, searched 1 Dec 2026). Made in code here:
 *  the two limbs.
 */
import * as THREE from 'three';
import { mountHandInput, arcFrame, pxToLine } from './or_manip.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const BLADES = { mac: { file: 'models/airway/laryngoscope_mac.glb', label: 'Macintosh blade' } };      // a second blade: miller: { file: 'models/airway/laryngoscope_miller.glb', label: 'Miller blade' } (and its own path, see above)
const PORTS = { insp: [-0.2, 0.84, 0.3], exp: [-0.26, 0.84, 0.3] };      // machine-local: where the limbs join the machine (as js/periop.js ran its two limbs)
const HOME = { scope: { pos: [-0.17, 0.02, -0.6], basis: [[0, 1, 0], [0, 0, -1], [-1, 0, 0]] }, tube: { pos: [-0.3, 0.014, -0.42], rot: [0, 0.12, 0] }, syringe: { pos: [0.27, 0.012, -0.46], rot: [0, 0.3, 0] } };      // on the mattress (meters from the table center at the mattress top)
const CUFF_ML_PER_S = 5, CUFF_MAX_ML = 10, LIMB_R = 0.0115;
// ---- engineering assumptions (see the header): meters in the patient's own frame, supine: +Y toward the ceiling (the patient's front), +Z toward the feet
const BLADE_PATH = [[0.004, 0], [-0.010, 0.008], [-0.030, 0.024], [-0.050, 0.044], [-0.070, 0.062]];      // [up, toward the feet] from the mouth landmark: lips, teeth, over the tongue, vallecula
const TEETH_M = 0.017, LIFT_M = 0.03, LIFT_ANY = 0.05, JAW_AT_LIPS = 0.7;
const TUBE_IN = { y: [0, 0.2873, 0.9578], z: [0, -0.9578, 0.2873], up: 0.006 }, TUBE_SIDE_M = 0.012, GLOTTIS_M = 0.13, TUBE_MAX_M = 0.26, TUBE_NOMINAL_M = 0.22;      // the tube's heading at the lips (as it was shown in place before), how far right of the middle it enters, the glottis along the path
const NOMINAL = { depth: 1, lift: 0.5 };
// ---- how a hand takes hold (not anatomy)
const CAPTURE_M = 0.02, REARM_M = 0.035, EXIT_M = 0.012, HOVER_M = 0.045, REACH_M = 1.3, GRAB_M = 0.15, LIFT_GAIN_2D = 0.5, TAP_PX = 8;
const NO_VIEW = 'Without a view the tube\'s path is not simulated in this build.';
const CSS = `#byHand { position: fixed; z-index: 4; left: calc(8px + env(safe-area-inset-left, 0px)); top: calc(58px + var(--sat, 0px)); max-width: min(330px, calc(100vw - 16px)); padding: 5px 9px; border-radius: 10px; background: var(--glass, rgba(12,14,18,.74)); color: var(--ink, #f4f4f2); font: 500 12px/1.3 'Inter Tight', system-ui, sans-serif; pointer-events: none; backdrop-filter: blur(10px); }
#byHand[hidden] { display: none; } #byHand b { font-weight: 650; font-variant-numeric: tabular-nums; } #byHand i { display: block; font-style: normal; color: var(--dim, #b9c0c4); font-size: 10.5px; }`;

/** A laryngoscope from a model file: the object, and in its own frame the blade's tip and the line of the handle. */
async function loadBlade(world, file) { const g = await world.loadModel(file), obj = g.scene; obj.name = 'laryngoscope'; obj.position.set(0, 0, 0); obj.quaternion.identity(); obj.scale.setScalar(1); obj.updateMatrixWorld(true);
  const at = (n, d) => { const o = obj.getObjectByName(n); return o ? obj.worldToLocal(o.getWorldPosition(V())) : d; }, tip = at('blade_tip', V(0, 0.029, 0.144)), grip = at('grip', V(0, 0.062, 0));
  return { obj, tip, chord: Math.atan2(tip.y, tip.z), handle: [grip.clone().multiplyScalar(0.55), grip.clone().multiplyScalar(2.5)] }; }      /* chord: the angle of the hinge-to-tip line from the model's +Z toward +Y; handle: the part of the handle a hand lifts by */

export async function mountTube({ world, hands, periop, airway }) {
  const [gc, blade, gs, ge, nrm] = await Promise.all([world.loadModel('models/airway/circuit_parts.glb'), loadBlade(world, BLADES.mac.file), world.loadModel('models/airway/syringe_10ml.glb'), world.loadModel('models/airway/ett_75.glb'),
    new THREE.TextureLoader().loadAsync(new URL('../../assets/models/airway/corrugated_normal.png', import.meta.url).href).catch(() => null)]);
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
  const ETT = (() => { let j = {}; try { j = JSON.parse(tube.getObjectByName('ett').userData.ett); } catch (e) { /* the numbers below are the model's own, repeated */ } const cuff = j.cuff || {}; return { R: (j.radius_of_curvature_mm || 140) / 1000, LEN: (j.length_mm || 320) / 1000, cuffTop: ((cuff.distal_shoulder_from_tip_mm || 22) + (cuff.length_mm || 42)) / 1000 }; })();
  const PAST_M = GLOTTIS_M + ETT.cuffTop;      // the depth at the teeth at which the whole cuff is past the glottis point
  tube.position.set(0, 0, 0); tube.quaternion.identity(); tube.updateMatrixWorld(true);
  const tipBack = (() => { const p = parts.tip ? tube.worldToLocal(parts.tip.getWorldPosition(V())) : V(0, ETT.R, ETT.R); return ETT.LEN - ETT.R * Math.atan2(p.z, ETT.R - p.y); })();      // the model's tip anchor is this far short of the tube's end (the bevel)
  const scope = blade.obj, syringe = gs.scene; syringe.name = 'cuff_syringe'; const plunger = syringe.getObjectByName('plunger'), SY = (() => { try { return JSON.parse(syringe.getObjectByName('syringe_10ml').userData.syringe); } catch (e) { return { travel_m_per_mL: 0.0060558 }; } })();
  for (const o of [scope, syringe, cEnd, tube]) o.traverse((q) => { if (q.isMesh) q.castShadow = false; });

  let ctx = null, C = null, inRoom = false, T = null, st = null, lastP = null, bp = null, tp = null, prev = { inProg: false, tubed: false, tube: false, bladeout: false }, said = { text: '', at: 0 }, anims = [], readout = '', lastAxis = null, restAim = null;
  const input = mountHandInput({ world }), drags = new Map(), cam = world.camera;
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const chip = document.createElement('div'); chip.id = 'byHand'; chip.hidden = true; chip.setAttribute('aria-live', 'polite'); (document.getElementById('world') || document.body).appendChild(chip);
  const blank = () => ({ circuitAt: 'mask', styletIn: true, syringeDocked: false, cuffMl: 0, inflating: null, jaw: 0,
    scope: { where: 'home', depth: 0, lift: 0, tip: V(), armed: true, out: 0, pose: false }, tube: { where: 'home', depth: 0, tip: V(), armed: true, out: 0, pose: false }, record: { blade: null, tube: null, bladeout: null, maxLift: 0 } });
  const tableV = () => (ctx ? ctx.TABLE : V(world.level.stations.or.table[0], 0.9, world.level.stations.or.table[1]));
  function ensure() { if (inRoom) return; inRoom = true; const Tb = world.level.stations.or.table, at = V(Tb[0], 1.0, Tb[1] - 0.8); for (const o of [scope, syringe, cEnd, tube, ...limbs]) world.place(o, { at, room: 'or', envI: 0.5, shadow: false }); }
  const snap = () => C.runner.snapshot(), tubed = () => !!C && snap().airwayDevice === 'intubated', inProg = () => !!C && !!snap().intubationInProgress;
  const placed = () => !!st && st.tube.where === 'mouth' && st.tube.depth >= PAST_M - 1e-6;
  const hasView = () => !!st && st.scope.where === 'mouth' && st.scope.depth >= bladePath().teeth - 1e-6 && st.scope.lift > LIFT_ANY && inProg();
  function refuse(text) { const now = performance.now(); if (said.text === text && now - said.at < 3000) return; said = { text, at: now }; ctx.say(text, false); }

  // ---- the paths, in the patient's own frame (see the header: engineering assumptions)
  function bladePath() { const m = ctx.P.lm.mouth; if (bp && bp.key.distanceToSquared(m) < 1e-10) return bp; const curve = new THREE.CatmullRomCurve3(BLADE_PATH.map(([y, z]) => V(m.x, m.y + y, m.z + z)), false, 'centripetal'); curve.arcLengthDivisions = 240; const L = curve.getLength(), E = curve.getPointAt(0), d0 = curve.getPointAt(0.03 / L).sub(E).normalize();
    const P = { key: m.clone(), curve, L, E, d0, teeth: TEETH_M / L, at: (s, out = V()) => curve.getPointAt(clamp(s, 0, 1), out), tan: (s, out = V()) => curve.getTangentAt(clamp(s, 0, 1), out) };
    /** The blade's line (hinge to tip) at a depth: through the lips to the tip, easing from the line of approach over the first 3 cm. The angle to turn the model by, about the patient's left-right axis. */
    P.chord = (s, out = V()) => P.at(s, out).sub(E).addScaledVector(d0, Math.max(0, 0.03 - clamp(s, 0, 1) * L)).normalize(); P.turn = (s) => { const c = P.chord(s, s1); return blade.chord - Math.atan2(c.y, c.z); }; bp = P; return bp; }
  function tubePath() { const m = ctx.P.lm.mouth; if (tp && tp.key.distanceToSquared(m) < 1e-10) return tp; const R = ETT.R, F0 = new THREE.Matrix4().makeBasis(V(1, 0, 0), V(...TUBE_IN.y), V(...TUBE_IN.z)).setPosition(m.x, m.y + TUBE_IN.up, m.z), ph = GLOTTIS_M / R;
    const G = V(0, R * (1 - Math.cos(ph)), R * Math.sin(ph)).applyMatrix4(F0), tG = V(0, Math.sin(ph), Math.cos(ph)).transformDirection(F0), psi = Math.asin(TUBE_SIDE_M / (R * (1 - Math.cos(ph))));
    const turn = (a) => new THREE.Matrix4().makeTranslation(G.x, G.y, G.z).multiply(new THREE.Matrix4().makeRotationAxis(tG, a)).multiply(new THREE.Matrix4().makeTranslation(-G.x, -G.y, -G.z)).multiply(F0);      /* turned about the path's own line at the glottis, so the glottis stays in the middle and the lips end moves to one side */
    let F = turn(psi); if (V().setFromMatrixPosition(F).x > m.x) F = turn(-psi);      /* the patient's right is -X */
    tp = { key: m.clone(), F, E: V().setFromMatrixPosition(F), tan: V().setFromMatrixColumn(F, 2).normalize(), G }; return tp; }
  const rootQ = new THREE.Quaternion(), toW = (v) => ctx.P.root.localToWorld(v), toL = (v) => ctx.P.root.worldToLocal(v), dirW = (v) => v.applyQuaternion(ctx.P.root.getWorldQuaternion(rootQ)), dirL = (v) => v.applyQuaternion(ctx.P.root.getWorldQuaternion(rootQ).invert());
  /** A tool in the air is drawn above the plane its tip is moved on, by more the farther it is from the mouth, so that it clears the nose and the brow. */
  const hover = (tip, E, out = V()) => out.copy(tip).setY(Math.max(tip.y, E.y) + HOVER_M * smooth(CAPTURE_M, 0.075, Math.hypot(tip.x - E.x, tip.z - E.z)));
  const X = V(1, 0, 0), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), s1 = V(), s2 = V();
  const handleAxis = (th, out = V()) => out.set(0, Math.cos(th), Math.sin(th));
  /** Where the laryngoscope is, in the patient's frame: turned about the patient's left-right axis so its hinge-to-tip line is the blade's line, its tip on the path (or in the air), moved along its handle by the lift. */
  function scopePose(pos, q) { const sc = st.scope, P = bladePath(), mouth = sc.where === 'mouth', th = P.turn(mouth ? sc.depth : 0), tip = mouth ? P.at(sc.depth) : sc.pose ? sc.tip.clone() : hover(sc.tip, P.E);
    q.setFromAxisAngle(X, th); pos.copy(tip).addScaledVector(handleAxis(th), mouth ? sc.lift * LIFT_M : 0).sub(blade.tip.clone().applyQuaternion(q)); }
  function tubePose(pos, q) { const tb = st.tube, P = tubePath(), mouth = tb.where === 'mouth'; m1.copy(P.F).multiply(m2.copy(arcFrame(ETT.LEN - (mouth ? tb.depth : 0), ETT.R)).invert());
    if (!mouth) { const tip = tb.pose ? tb.tip : hover(tb.tip, P.E); m1.premultiply(m2.makeTranslation(tip.x - P.E.x, tip.y - P.E.y, tip.z - P.E.z)); } m1.decompose(pos, q, s2); }
  /** The tube's depth at the teeth (m), measured on the tube itself: along its arc from its tip anchor to the point of the path at the teeth. */
  function depthOnTube() { if (!st || st.tube.where !== 'mouth' || !parts.tip) return null; const c = toL(parts.tip.getWorldPosition(V())).distanceTo(tubePath().E), back = st.tube.depth < tipBack; return 2 * ETT.R * Math.asin(clamp(c / (2 * ETT.R), 0, 1)) * (back ? -1 : 1) + tipBack; }
  const tipW = (tool) => (tool === 'scope' ? scope.localToWorld(blade.tip.clone()) : parts.tip.getWorldPosition(V()));

  // ---- where things live
  function home(obj, key, fast = false) { const Tb = tableV(), h = HOME[key], pos = [Tb.x + h.pos[0], Tb.y + h.pos[1], Tb.z + h.pos[2]], quat = h.basis ? new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(...h.basis[0]), V(...h.basis[1]), V(...h.basis[2]))) : new THREE.Quaternion().setFromEuler(new THREE.Euler(...h.rot)); if (fast) { world.scene.attach(obj); obj.position.set(...pos); obj.quaternion.copy(quat); obj.scale.setScalar(1); } else hands.settle(obj, world.scene, { pos, quat, scale: 1 }, 0.25); }
  /** The tube waits on the patient's upper chest, where it is easy to see and reach from the head of the bed (a display choice). */
  function tubeHome(fast = false) { const P = ctx && ctx.P, c = P && (P.lm.chest || null); if (!c) return home(tube, 'tube', fast); const pos = P.lm.mouth.clone().lerp(c, 0.8); pos.y = c.y + 0.035; pos.x -= 0.06; const rot = [0, 0.5, Math.PI / 2];
    if (fast) { P.root.add(tube); tube.position.copy(pos); tube.rotation.set(...rot); tube.scale.setScalar(1); if (T && T.tube) T.tube.home = { parent: P.root, pos: pos.clone(), quat: tube.quaternion.clone(), scale: V(1, 1, 1) }; } else hands.settle(tube, P.root, { pos: pos.toArray(), rot, scale: 1 }, 0.25); }
  const stopDrags = (tool) => { for (const [id, d] of drags) if (d.tool === tool) drags.delete(id); };
  function sendHome(tool) { const s = st[tool]; stopDrags(tool); anims = anims.filter((a) => a.tool !== tool); if (T && hands.held === T[tool]) hands.release(); Object.assign(s, { where: 'home', depth: 0, out: 0, armed: true, pose: false }); if (tool === 'scope') { s.lift = 0; home(scope, 'scope'); } else tubeHome(); }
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
    let crown = Math.min(P.lm.eyeL.z, P.lm.eyeR.z) - HEAD.crown, tris = 0; const body = []; P.root.traverse((o) => { if (o.isMesh && o.visible && !o.isSkinnedMesh && o !== scope && !/^(laryngoscope|tracheal_tube)$/.test((o.parent || {}).name || '')) { let own = true; for (let q = o; q && q !== P.root; q = q.parent) if (q === scope || q === tube) own = false; if (own) { body.push(o); tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } } });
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

  // ---- what the movement does: every change of depth or lift, from a finger, a pose or "Do it for me", goes through these
  const note = (id, text) => { if (C.done[id]) C.done[id].note = text; };
  /** The tool's tip has come to its place at the mouth: from here it is on its path. False (and said) when refused. */
  function enterMouth(tool) { const s = st[tool]; if (airway.onFace) { s.armed = false; refuse('Take the mask off the face first.'); return false; }
    if (tool === 'tube' && st.scope.where !== 'mouth' && !tubed()) { s.armed = false; refuse(NO_VIEW); return false; }      /* no blade in the mouth: the tube does not go in, and nothing is made up about where it would go */
    if (tool === 'scope' && !C.done.open) ctx.act('open'); Object.assign(s, { where: 'mouth', depth: 0, out: 0 }); if (tool === 'scope') s.lift = 0; if (T && hands.held === T[tool]) hands.release(); return true; }
  /** Back out past the lips, into the air and into your hand. False (and said) when refused. */
  function leaveMouth(tool) { const s = st[tool], E = tool === 'scope' ? bladePath().E : tubePath().E;
    if (tool === 'scope') { if (inProg()) { refuse('The tube is not through the cords yet: hold the view.'); return false; } if (tubed() && C.done.blade && !C.done.bladeout) { ctx.act('bladeout'); st.record.bladeout = { t: C.runner.simTime, tubeDepthCm: +(st.tube.depth * 100).toFixed(1) }; } s.lift = 0; }
    else if (tubed()) { refuse('The tube is in: taking it out is the case\'s own step (Extubate).'); return false; }
    Object.assign(s, { where: 'air', depth: 0, out: 0, armed: false }); s.tip.copy(E); if (!hands.carry('air:' + tool)) sendHome(tool); return true; }
  function scopeTo(depth, lift) { const sc = st.scope, P = bladePath(); if (lift != null) { sc.lift = clamp(lift, 0, 1); st.record.maxLift = Math.max(st.record.maxLift, +sc.lift.toFixed(3)); } if (depth == null) return;
    let to = clamp(depth, 0, 1); const from = sc.depth;
    if (from < P.teeth && to >= P.teeth && !inProg()) { const r = ctx.act('blade'); if (!r || r.ok === false) to = Math.max(from, P.teeth - 0.01);      /* the engine refuses (not induced, the tube already in): the tip stops at the teeth and the case has said why */
      else { st.record.blade = { t: C.runner.simTime, by: 'hand' }; note('blade', 'by hand'); ctx.say(`${r.say} The view through the laryngoscope is not drawn in this build.`); } }
    sc.depth = to; }
  function tubeTo(depth) { const tb = st.tube, was = tb.depth >= PAST_M, isIn = tubed(), view = hasView(); let x = Math.max(0, depth);
    if (isIn && x < PAST_M) { x = PAST_M; refuse('The tube is in: taking it out is the case\'s own step (Extubate).'); }
    const cap = view || isIn || was ? TUBE_MAX_M : GLOTTIS_M;      /* without a view the tip goes no further than the glottis point: nothing beyond it is simulated */
    if (x > cap) { if (cap === GLOTTIS_M) refuse(st.scope.where === 'mouth' && st.scope.lift > LIFT_ANY && C.done.blade && !inProg() ? 'The engine\'s attempt has ended: take the blade out past the lips and start again.' : NO_VIEW); x = cap; }
    tb.depth = x; if (x >= PAST_M && !was) { let r = null; if (!C.done.tube) r = ctx.act('tube'); st.record.tube = { t: C.runner.simTime, by: 'hand', depthCm: +(x * 100).toFixed(1), bladeDepth: +st.scope.depth.toFixed(3), lift: +st.scope.lift.toFixed(3) };
      note('tube', `by hand: ${(x * 100).toFixed(1)} cm at the teeth, blade lift ${Math.round(st.scope.lift * 100)}% (recorded, not scored)`); prev.tube = !!C.done.tube; if (r && r.ok !== false) ctx.say(`${r.say} The cuff is past the glottis point of this build's path. Whether the tube is in is the engine's own attempt.`); } }
  /** Move a tool along its path by a distance (m; depth) and along the handle (m; lift). Pulling back past the lips takes it out. */
  function moveScope(dDepth, dLift) { const sc = st.scope, P = bladePath(); if (dLift) scopeTo(null, sc.lift + dLift / LIFT_M); if (!dDepth) return; const s = sc.depth + dDepth / P.L;
    if (s < 0) { sc.out += -s * P.L; scopeTo(0, null); if (sc.out > EXIT_M && !leaveMouth('scope')) sc.out = 0; return; } sc.out = 0; scopeTo(s, null); }
  function moveTube(d) { const tb = st.tube, x = tb.depth + d; if (x < 0) { tb.out += -x; tubeTo(0); if (tb.out > EXIT_M && !leaveMouth('tube')) tb.out = 0; return; } tb.out = 0; tubeTo(x); }
  /** In the air: the tip goes where the hand takes it; at its place at the mouth it goes onto its path (true). */
  function moveAir(tool, delta) { const s = st[tool], E = tool === 'scope' ? bladePath().E : tubePath().E; s.tip.add(delta); const off = s.tip.clone().sub(E); if (off.length() > 0.45) s.tip.copy(E).addScaledVector(off.normalize(), 0.45);
    const d = s.tip.distanceTo(E); if (!s.armed && d > REARM_M) s.armed = true; return s.armed && d < CAPTURE_M && enterMouth(tool); }

  // ---- hands: taking hold. A press is asked here first (js/or_manip.js); what is not ours goes on to the hands' own press-and-hold and to looking round
  const near = () => !!ctx && !!ctx.P && cam.getWorldPosition(tv).distanceTo(toW(ctx.P.lm.mouth.clone())) < REACH_M;
  const facing = (E) => ({ p: toW(E.clone()), n: cam.getWorldDirection(V()) });
  const onPlane = (ray, pl) => { const k = ray.dir.dot(pl.n); if (Math.abs(k) < 1e-5) return null; const t = pl.p.clone().sub(ray.origin).dot(pl.n) / k; return t > 0 ? ray.origin.clone().addScaledVector(ray.dir, t) : null; };
  /** Take a tool into the air under a hand: from where it lies or from your hand. With a finger, it keeps its place on the glass and goes to the plane through the mouth. */
  function toAir(tool, t) { const s = st[tool], E = tool === 'scope' ? bladePath().E : tubePath().E; if (s.where === 'mouth' || s.where === 'air') return true; if (!hands.carry('air:' + tool)) return false; const obj = tool === 'scope' ? scope : tube; obj.updateWorldMatrix(true, true); const w = tipW(tool);
    if (t.pose) s.tip.copy(toL(w)); else { const pl = facing(E), q = sp(w), ins = world.insets || {}, pad = 44, x = clamp(q.x, (ins.l || 0) + pad, innerWidth - (ins.r || 0) - pad), y = clamp(q.y, (ins.t || 0) + pad, innerHeight - (ins.b || 0) - pad), hit = q.front ? onPlane(input.rayAt(x, y), pl) : null; s.tip.copy(toL(hit || pl.p)); }      /* where it is on the glass, brought inside the open picture if your hand held it at the edge */
    s.where = 'air'; s.pose = !!t.pose; s.armed = true; ctx.P.root.attach(obj); if (T && hands.said === T[tool].holdHint && world.toast) world.toast('', 0.01); return true; }      /* the hint said when it was picked up lies over the face on an upright phone: it goes as soon as the drag begins (the line at the top of the picture says the same) */
  const sp = (v) => input.screenOf(v), zonePx = (t) => (t.pointerType === 'touch' ? 30 : 18);
  const onHandle = (t) => st.scope.where === 'mouth' && pxToLine(t.screen.x, t.screen.y, blade.handle.map((p) => sp(scope.localToWorld(p.clone())))) < zonePx(t);
  const onScope = (t) => st.scope.where === 'mouth' && pxToLine(t.screen.x, t.screen.y, [sp(scope.localToWorld(blade.tip.clone().multiplyScalar(0.4))), sp(scope.localToWorld(V())), sp(scope.localToWorld(blade.handle[0].clone()))]) < zonePx(t);
  const onTube = (t) => st.tube.where === 'mouth' && pxToLine(t.screen.x, t.screen.y, [0, 0.25, 0.5, 0.75, 1].map((k) => sp(tube.localToWorld(V().setFromMatrixPosition(arcFrame(k * Math.max(0.02, ETT.LEN - st.tube.depth - 0.01), ETT.R)))))) < zonePx(t);
  const busyTool = (tool) => [...drags.values()].some((d) => d.tool === tool);
  input.claim = (t) => { if (!ctx || !C || !st || !T || !ctx.P || !world.enabled || !near()) return false; let d = null;
    if (t.pose) { let best = GRAB_M; for (const tool of ['scope', 'tube']) { if (busyTool(tool)) continue; const s = st[tool], grip = tool === 'scope' ? scope.localToWorld(blade.handle[0].clone().lerp(blade.handle[1], 0.5)) : ((s.where === 'mouth' ? parts.top : parts.grip) || tube).getWorldPosition(V()), dist = grip.distanceTo(t.pose.pos);
        if (dist < best && (s.where !== 'home' || !hands.held)) { best = dist; d = { tool, mode: 'pose' }; } }
      if (!d || (st[d.tool].where === 'home' && T[d.tool].onTake() === false) || !toAir(d.tool, t)) return false; anims = anims.filter((a) => a.tool !== d.tool); drags.set(t.id, d); return true; }
    const pk = hands.peek({ clientX: t.screen.x, clientY: t.screen.y }), h = hands.held, mine = h === T.scope ? 'scope' : h === T.tube ? 'tube' : null;
    if (pk && !h && !pk.far && (pk.id === 'air:scope' || pk.id === 'air:tube')) d = { tool: pk.id.slice(4), mode: 'free', pending: true };      /* a press on a tool where it lies: a tap picks it up, a drag picks it up and moves it */
    else if (pk || (h && !mine)) return false;
    else if (onHandle(t)) d = { tool: 'scope', mode: 'lift' };
    else if (onScope(t)) d = { tool: 'scope', mode: 'depth' };
    else if (onTube(t) || (!mine && st.tube.where === 'mouth' && !tubed())) d = { tool: 'tube', mode: 'depth' };
    else if (mine) d = { tool: mine, mode: 'free' };
    else if (st.scope.where === 'mouth') d = { tool: 'scope', mode: 'depth' };
    if (!d || busyTool(d.tool)) return false; d.moved = 0; if (d.mode === 'free' && !d.pending && !toAir(d.tool, t)) return false; anims = anims.filter((a) => a.tool !== d.tool); drags.set(t.id, d); return true; };
  /** A finger's movement along a line of the room, in meters: as the line is seen if it lies across the line of sight, otherwise away from you is along it. */
  function along(t, pr, atW, axisW, minSeen) { const a = sp(atW), b = sp(atW.clone().addScaledVector(axisW, 0.02)), vx = (b.x - a.x) / 0.02, vy = (b.y - a.y) / 0.02, len = Math.hypot(vx, vy), ppm = input.pxPerMeter(atW), dx = t.screen.x - pr.screen.x, dy = t.screen.y - pr.screen.y, seen = len >= minSeen * ppm;
    lastAxis = { seen, pxPerM: Math.round(seen ? len : ppm) }; return seen ? (dx * vx + dy * vy) / (len * len) : -dy / ppm; }
  input.on((type, t, pr) => { if (type === 'start') return; const d = drags.get(t.id); if (!d || !st || !ctx) { drags.delete(t.id); return; }
    if (type !== 'move') { drags.delete(t.id); if (d.pending && type === 'end') hands.use('air:' + d.tool); return; }      /* a tap on a tool where it lies is the hands' own pick-up */
    const s = st[d.tool];
    if (d.pending) { d.moved += Math.hypot(t.screen.x - pr.screen.x, t.screen.y - pr.screen.y); if (d.moved < TAP_PX) return; d.pending = false; if (T[d.tool].onTake() === false || !toAir(d.tool, t)) { drags.delete(t.id); return; } }
    if (d.mode === 'pose') { const dl = dirL(t.pose.pos.clone().sub(pr.pose.pos)); s.pose = true;
      if (s.where === 'air') moveAir(d.tool, dl);
      else if (s.where !== 'mouth') drags.delete(t.id);
      else if (d.tool === 'tube') moveTube(dl.dot(tubePath().tan));
      else { const P = bladePath(), tn = P.tan(s.depth), ax = handleAxis(P.turn(s.depth)), c = tn.dot(ax), k = 1 - c * c || 1, pt = dl.dot(tn), pa = dl.dot(ax); moveScope((pt - c * pa) / k, (pa - c * pt) / k); }      /* the hand's movement resolved onto the path's line and the handle's line */
      return; }
    s.pose = false;
    if (s.where === 'air') { const pl = facing(d.tool === 'scope' ? bladePath().E : tubePath().E), a = onPlane(pr.ray, pl), b = onPlane(t.ray, pl); if (a && b && moveAir(d.tool, dirL(b.sub(a)))) d.mode = 'depth'; return; }
    if (s.where !== 'mouth') { drags.delete(t.id); return; }
    if (d.tool === 'tube') { const P = tubePath(); moveTube(along(t, pr, toW(P.E.clone()), dirW(P.tan.clone()), 0.5)); if (s.where === 'air') d.mode = 'free'; return; }
    const P = bladePath();
    if (d.mode === 'lift') moveScope(0, along(t, pr, scope.localToWorld(blade.handle[1].clone()), dirW(handleAxis(P.turn(s.depth))), 0.3) * LIFT_GAIN_2D);
    else { moveScope(along(t, pr, toW(P.at(s.depth)), dirW(P.tan(s.depth)), 0.5), 0); if (s.where === 'air') d.mode = 'free'; } });
  { const g0 = world.onGrab, b0 = world.grabbing; world.onGrab = (e) => input.pointerDown(e) || (g0 ? g0(e) : false); world.grabbing = () => input.busy || (b0 ? b0() : false); }

  /** "Do it for me" and the step list: a tool goes along its own path at a steady rate. `quiet` moves it without the case's actions (the list has already pressed them). */
  function glide(tool, to, quiet) { anims = anims.filter((a) => a.tool !== tool); stopDrags(tool); const s = st[tool]; if (s.where !== 'mouth') { if (T && hands.held === T[tool]) hands.release(); Object.assign(s, { where: 'mouth', depth: 0, out: 0, pose: false }); if (tool === 'scope') s.lift = 0; ctx.P.root.attach(tool === 'scope' ? scope : tube); } anims.push({ tool, to, quiet }); }
  function runAnims(dt) { for (let i = anims.length - 1; i >= 0; i--) { const a = anims[i], s = st[a.tool]; if (s.where !== 'mouth') { anims.splice(i, 1); continue; }
      if (a.tool === 'tube') { const nd = s.depth + clamp(a.to.depth - s.depth, -dt * 0.12, dt * 0.12); if (a.quiet) s.depth = nd; else { tubeTo(nd); if (Math.abs(s.depth - nd) > 1e-6) { anims.splice(i, 1); continue; } } if (Math.abs(s.depth - a.to.depth) < 1e-5) anims.splice(i, 1); continue; }
      const P = bladePath(), step = dt * 0.09 / P.L;
      if (a.to.out) { const nl = Math.max(0, s.lift - dt * 1.5); if (a.quiet) s.lift = nl; else scopeTo(null, nl); if (s.depth <= 1e-4) { anims.splice(i, 1); if (leaveMouth('scope') && st.scope.where === 'air') sendHome('scope'); continue; } const nd = Math.max(0, s.depth - step); if (a.quiet) s.depth = nd; else scopeTo(nd, null); continue; }
      const nd = s.depth + clamp(a.to.depth - s.depth, -step, step), nl = s.lift + clamp(a.to.lift - s.lift, -dt * 1.5, dt * 1.5);
      if (a.quiet) { s.depth = nd; s.lift = nl; } else { scopeTo(nd, nl); if (s.depth < nd - 1e-6) { anims.splice(i, 1); continue; } }      /* refused at the teeth: it stops there */
      if (Math.abs(s.depth - a.to.depth) < 1e-4 && Math.abs(s.lift - a.to.lift) < 1e-3) anims.splice(i, 1); } }

  const behind = () => cam.getWorldPosition(V()).addScaledVector(cam.getWorldDirection(tv), -0.3);      // out of the picture and within reach: offered only in the "In reach" row (js/reach_bar.js), never as a ring on the picture
  const kit = { name: 'orTube', input, blades: BLADES,
    begin(c) { ctx = c; C = c.C; ensure(); st = C.airwayKit ||= blank(); Object.assign(st, blank()); lastP = c.P; bp = tp = null; anims = []; drags.clear(); prev = { inProg: false, tubed: false, tube: !!(C && C.done.tube), bladeout: !!(C && C.done.bladeout) }; setPlunger(0); setBalloon(0);
      home(scope, 'scope', true); tubeHome(true); home(syringe, 'syringe', true); c.own('tube'); c.own('circuit'); c.own('scope'); c.own('jaw');
      if (!hands || !C || !c.P) return; const act = (id) => c.act(id);
      T = {
        scope: hands.add({ id: 'air:scope', group: 'case', kind: 'take', obj: scope, pad: 0.05, reach: 1.6, hand: { pos: [-0.02, -0.02, 0.02], rot: [0.4, 0.2, 0.2], scale: 0.9 }, label: () => `Laryngoscope, ${BLADES.mac.label}`, verb: 'Pick up', holdHint: 'Drag it: bring the blade\'s tip to the mouth.', when: () => st.scope.where === 'home',
          onTake: () => { if (airway.onFace) { c.say('Take the mask off the face first.', false); return false; } st.scope.where = 'hand'; return true; }, onBack: () => { stopDrags('scope'); Object.assign(st.scope, { where: 'home', depth: 0, lift: 0, out: 0, armed: true }); } }),
        tube: hands.add({ id: 'air:tube', group: 'case', kind: 'take', obj: tube, pad: 0.05, reach: 1.6, hand: { pos: [0, -0.02, -0.06], rot: [0.3, 0.3, -1.2], scale: 0.9 }, label: () => 'Tracheal tube, stylet in', verb: 'Pick up', holdHint: 'Drag it: bring its tip to the right side of the mouth.', when: () => st.tube.where === 'home',
          onTake: () => { st.tube.where = 'hand'; return true; }, onBack: () => { stopDrags('tube'); Object.assign(st.tube, { where: 'home', depth: 0, out: 0, armed: true }); } }),
        // ---- "Do it for me": the same movements, made for you along the same paths with the same actions and refusals. Offered only in the "In reach" row, labelled; by hand is the default
        scopeAuto: hands.add({ id: 'air:scope@auto', group: 'case', kind: 'place', pad: 0.03, reach: 1.6, at: behind, label: () => 'Do it for me · blade in', verb: 'Do it for me', takes: (h) => h === T.scope, when: () => near() && !tubed(),
          put: () => { if (airway.onFace) { c.say('Take the mask off the face first.', false); return false; } if (!C.done.open) act('open'); glide('scope', NOMINAL, false); return true; } }),
        tubeAuto: hands.add({ id: 'air:tube@auto', group: 'case', kind: 'place', pad: 0.03, reach: 1.6, at: behind, label: () => 'Do it for me · tube in', verb: 'Do it for me', takes: (h) => h === T.tube, when: () => near(),
          put: () => { if (airway.onFace) { c.say('Take the mask off the face first.', false); return false; } if (!hasView() && !tubed()) { refuse(NO_VIEW); return false; } glide('tube', { depth: TUBE_NOMINAL_M }, false); return true; } }),
        scopeOutAuto: hands.add({ id: 'air:scope@out', group: 'case', kind: 'press', pad: 0.03, reach: 1.6, at: behind, label: () => 'Do it for me · blade out', verb: 'Do it for me', when: () => st.scope.where === 'mouth' && tubed() && near() && !anims.length,
          use: () => { if (inProg()) { refuse('The tube is not through the cords yet: hold the view.'); return false; } glide('scope', { out: true }, false); return true; } }),
        stylet: hands.add({ id: 'air:stylet', group: 'case', kind: 'press', pad: 0.04, reach: 1.6, at: () => (placed() ? parts.ring.getWorldPosition(V()) : null), label: () => 'Stylet: hold the tube and take it out', verb: 'Take it out', when: () => placed() && st.styletIn && tubed(),
          use: () => { const r = act('stylet'); if (r.ok === false) return false; st.styletIn = false; return true; } }),
        syringe: hands.add({ id: 'air:syringe', group: 'case', kind: 'take', obj: syringe, pad: 0.045, reach: 1.6, hand: { pos: [0, -0.01, 0], rot: [0.2, -0.5, 0.2] }, label: () => '10 mL syringe for the cuff', verb: 'Pick up', holdHint: 'Onto the pilot balloon.', when: () => !st.syringeDocked }),
        syringeAt: hands.add({ id: 'air:syringe@pilot', group: 'case', kind: 'place', pad: 0.04, reach: 1.6, at: () => (placed() ? parts.valve.getWorldPosition(V()) : null), label: () => 'Onto the pilot balloon\'s valve', verb: 'Put it here', takes: (h) => h === T.syringe, when: () => placed() && tubed(),
          put: () => { st.syringeDocked = true; hands.settle(syringe, parts.valve, { pos: [0, 0, 0.016], rot: [Math.PI, 0, 0], scale: 1 }, 0.2); c.say('Syringe on the pilot balloon: press and hold it to inflate the cuff.'); return true; } }),
        cuff: hands.add({ id: 'air:cuff', group: 'case', kind: 'hold', obj: syringe, pad: 0.05, reach: 1.6, label: () => `Cuff: press and hold to inflate (${st.cuffMl.toFixed(1)} mL in)`, verb: 'Inflate', when: () => st.syringeDocked,
          start: () => { st.inflating = { w0: performance.now(), from: st.cuffMl }; },
          end: () => { if (!st.inflating) return; st.inflating = null; const ml = st.cuffMl; if (ml <= 0.2) return; if (!C.done.cuff) { const r = act('cuff'); if (C.done.cuff) C.done.cuff.note = `${ml.toFixed(1)} mL by hand; recorded, the simulation has no cuff pressure`; if (r.ok === false) return; }
            C.runner.logEvent('Airway', `Cuff inflated with ${ml.toFixed(1)} mL of air`, { room: 'machine' }); c.say(`Cuff inflated with ${ml.toFixed(1)} mL. Recorded: the simulation has no cuff pressure or leak.`); st.syringeDocked = false; setPlunger(0); home(syringe, 'syringe'); } }),
        circuit: hands.add({ id: 'air:circuit', group: 'case', kind: 'take', obj: cEnd, pad: 0.045, reach: 1.6, hand: { pos: [0, 0, 0], rot: [0.3, 0, 0] }, label: () => (st.circuitAt === 'tube' ? 'Breathing circuit, on the tube' : 'Breathing circuit, on the mask'), verb: () => 'Take it off', holdHint: 'Onto the tube or back on the mask.', when: () => st.circuitAt === 'tube' || (tubed() && placed()),
          onTake: () => { st.circuitAt = 'hand'; return true; }, onBack: () => { st.circuitAt = 'mask'; } }),
        circuitTube: hands.add({ id: 'air:circuit@tube', group: 'case', kind: 'place', pad: 0.045, reach: 1.6, at: () => (placed() ? parts.top.getWorldPosition(V()) : null), label: () => 'Onto the tube', verb: 'Put it here', takes: (h) => h === T.circuit, when: () => placed() && tubed(),
          put: () => { if (st.styletIn) { c.say('The stylet is still in the tube: take it out first.', false); return false; } const r = C.done.circuit ? { ok: true } : act('circuit'); if (r.ok === false) return false; st.circuitAt = 'tube'; return true; } }),
        circuitMask: hands.add({ id: 'air:circuit@mask', group: 'case', kind: 'place', pad: 0.045, reach: 1.6, at: () => airway.portWorld(V()), label: () => 'Back onto the mask', verb: 'Put it here', takes: (h) => h === T.circuit, when: () => true, put: () => { st.circuitAt = 'mask'; return true; } }),
      };
      kit.things = T; },
    end() { ctx = null; C = null; T = null; kit.things = null; st = null; anims = []; drags.clear(); chip.hidden = true; readout = ''; if (inRoom) { home(scope, 'scope', true); home(tube, 'tube', true); home(syringe, 'syringe', true); } },
    update(dt = 0.016) { if (!ctx || !C || !st) return; const s = C.runner.snapshot(), d = C.done, held = hands && hands.held, isIn = s.airwayDevice === 'intubated', prog = !!s.intubationInProgress, P = ctx.P, sc = st.scope, tb = st.tube;
      if (P && P !== lastP) { lastP = P; bp = tp = null; if (tb.where === 'home') tubeHome(true); }
      if (P) {
        // a tool your hand holds in the air, when you have stepped away from the table, rides in your hand as anything taken does
        for (const tool of ['scope', 'tube']) { const t = st[tool]; if (t.where === 'air' && !busyTool(tool) && !near() && T && held === T[tool]) { const h = T[tool].hand; t.where = 'hand'; hands.settle(tool === 'scope' ? scope : tube, hands.hand, { pos: h.pos, rot: h.rot, scale: h.scale }, 0.2); } }
        // ---- the record and the picture agree: a step pressed on the list (or the engine's own outcome) puts the thing at a nominal place along its path
        if (prog && !prev.inProg && !(sc.where === 'mouth' && sc.depth >= bladePath().teeth - 1e-6)) { glide('scope', NOMINAL, true); st.record.blade = { t: s.t, by: 'list' }; }
        if (!!d.bladeout && !prev.bladeout && sc.where === 'mouth') sendHome('scope');
        const listTube = !!d.tube && !prev.tube && prog;
        if (((isIn && !prev.tubed) || listTube) && !placed()) { const mine = tb.where !== 'home' && isIn; glide('tube', { depth: TUBE_NOMINAL_M }, true); st.record.tube ||= { t: s.t, by: listTube ? 'list' : 'engine' }; if (mine) ctx.say('The engine\'s attempt has ended with the tube in: it is shown in place at its 22 cm mark. The outcome is the engine\'s, not your hand\'s.'); }
        if (!isIn && !prog && tb.where === 'mouth' && (prev.tubed || prev.inProg) && (placed() || anims.some((a) => a.tool === 'tube' && a.quiet))) { Object.assign(st, { styletIn: true, syringeDocked: false, cuffMl: 0 }); setBalloon(0); setPlunger(0); sendHome('tube'); home(syringe, 'syringe'); if (st.circuitAt === 'tube') st.circuitAt = 'mask'; }      /* the attempt failed, or the tube was taken out: the engine has no tube in, so none is shown in */
        prev = { inProg: prog, tubed: isIn, tube: !!d.tube, bladeout: !!d.bladeout };
        runAnims(dt);
        // ---- draw the two tools where the state says, eased over a few frames
        const k = 1 - Math.exp(-dt * 38);
        for (const [tool, obj, pose] of [['scope', scope, scopePose], ['tube', tube, tubePose]]) { const t = st[tool]; if (t.where !== 'air' && t.where !== 'mouth') continue; if (obj.parent !== P.root) P.root.attach(obj); pose(cp, cq); obj.position.lerp(cp, k); obj.quaternion.slerp(cq, k); obj.scale.setScalar(1); }
        // the jaw: open once the blade's tip has reached the lips (or the engine has laryngoscopy under way), higher with the lift; a little open round a tube
        const open = sc.where === 'mouth' || prog, want = open ? JAW_AT_LIPS + (1 - JAW_AT_LIPS) * (sc.where === 'mouth' ? sc.lift : NOMINAL.lift) : isIn ? 0.4 : 0; st.jaw += (want - st.jaw) * (1 - Math.exp(-dt * 9)); if (P.morph) P.morph('jawThrust', sc.where === 'mouth' ? sc.lift : 0);
      }
      if (d.stylet && st.styletIn && isIn) st.styletIn = false; if (C.kind === 'emergence' && d.circuit && isIn && !d.stylet) st.styletIn = false;      /* a case handed over with the tube in and connected has no stylet in it */ if (parts.stylet) parts.stylet.visible = st.styletIn;
      // the cuff
      if (st.inflating) { st.cuffMl = Math.min(CUFF_MAX_ML, st.inflating.from + (performance.now() - st.inflating.w0) / 1000 * CUFF_ML_PER_S); setPlunger(st.cuffMl); } if (d.cuff && st.cuffMl < 0.2 && isIn && !st.inflating) st.cuffMl = 6;      /* pressed on the list: shown inflated */ if (d.cuffdown) st.cuffMl = 0; setBalloon(st.cuffMl);
      // the circuit: on the tube once the case has it connected, on the mask otherwise (unless it is in your hand)
      const show = placed() && isIn; if (st.circuitAt !== 'hand') { if (d.circuit && show) st.circuitAt = 'tube'; else if (st.circuitAt === 'tube' && !show) st.circuitAt = 'mask'; }
      if (!(held && T && held === T.circuit)) { if (st.circuitAt === 'hand') st.circuitAt = 'mask'; if (st.circuitAt === 'tube') { parts.top.updateWorldMatrix(true, false); seatCircuit(parts.top.getWorldPosition(cp), V(0, 1, 0).applyQuaternion(parts.top.getWorldQuaternion(new THREE.Quaternion())).normalize()); } else { const a = airway.portWorld(cp), ax = airway.portAxis(V()); if (a) seatCircuit(a, ax, restAim); } }
      // the two limbs, from the machine to the Y-piece
      const m = ctx.machine; if (m) { m.updateMatrixWorld(true); cEnd.updateMatrixWorld(true); const away = V(1, 0, 0).applyQuaternion(cEnd.getWorldQuaternion(new THREE.Quaternion())), bIn = m.localToWorld(V(...PORTS.insp)), bExp = m.localToWorld(V(...PORTS.exp));
        if (P && !(held && T && held === T.circuit)) { const w = limbWay(cEnd.getWorldPosition(V()), bIn.clone().lerp(bExp, 0.5), away); restAim = w && w.aim && st.circuitAt === 'mask' && !airway.onFace ? toW(w.aim.clone()) : null; } else restAim = null;      /* lying beside the head, the Y-piece leads the way round the crown, not across the face */
        runLimbs(yIn.getWorldPosition(V()), yExp.getWorldPosition(V()), bIn, bExp, away); }
      // ---- what your hands are doing, in words (and the tube's depth, read from the tube)
      let html = ''; if (P && world.enabled) { const lines = [], notes = [], teeth = bladePath().teeth, dm = depthOnTube();
        if (sc.where === 'hand' || sc.where === 'air') lines.push('<b>Laryngoscope</b>: drag the blade\'s tip to the mouth');
        else if (sc.where === 'mouth' && sc.depth < teeth - 1e-6) lines.push('<b>Blade</b> at the lips · push away from you to advance');
        else if (sc.where === 'mouth') { lines.push(`<b>Blade in</b> · lift <b>${Math.round(sc.lift * 100)}%</b> · drag the handle to lift`); notes.push(prog || isIn ? 'the view is not drawn in this build' : 'the engine has no attempt running'); }
        if (tb.where === 'hand' || tb.where === 'air') lines.push('<b>Tube</b>: drag its tip to the right side of the mouth');
        else if (tb.where === 'mouth' && dm != null) { lines.push(`<b>Tube ${(dm * 100).toFixed(1)} cm</b> at the teeth${placed() ? ' · cuff past the glottis point' : ''}`); notes.push('the glottis point is an engineering assumption'); }
        html = lines.join('<br>') + (notes.length ? `<i>${notes.join(' · ')}</i>` : ''); }
      if (html !== readout) { readout = html; chip.innerHTML = html; chip.hidden = !html; } },
    /** For checks and for a later rubric. scope.held / tube.held: a hand is on it (in the air, or in the mouth). depth 0 at the lips to 1 at the path's end; depthCm is read from the tube's own anchors. */
    state() { if (!st) return null; const sc = st.scope, tb = st.tube, dm = depthOnTube(), r3 = (v) => v.toArray().map((x) => +x.toFixed(4)), live = !!ctx && !!ctx.P;
      return { circuitAt: st.circuitAt, scopeIn: sc.where === 'mouth', tubeShown: placed(), styletIn: st.styletIn, syringeDocked: st.syringeDocked, cuffMl: +st.cuffMl.toFixed(2), limbs: limbs.map((l) => !!(l.geometry.attributes.position && l.geometry.attributes.position.count)), bags: (() => { let n = 0; world.scene.traverse((o) => { if (o.visible && /reservoir_bag$/.test(o.name)) n++; }); return n; })(),
        scope: { held: sc.where !== 'home', where: sc.where, depth: +sc.depth.toFixed(4), lift: +sc.lift.toFixed(4), inMouth: sc.where === 'mouth', aim: live ? r3(toW(sc.where === 'mouth' ? bladePath().at(sc.depth) : sc.tip.clone())) : null, pastTeeth: live && sc.where === 'mouth' && sc.depth >= bladePath().teeth - 1e-6, tipAt: r3(tipW('scope')), at: r3(scope.getWorldPosition(V())) },
        tube: { held: tb.where === 'hand' || tb.where === 'air' || (tb.where === 'mouth' && !tubed()), where: tb.where, depthCm: dm == null ? 0 : +(dm * 100).toFixed(2), depthCmState: +(tb.depth * 100).toFixed(2), pastCords: placed(), inMouth: tb.where === 'mouth', aim: live ? r3(toW(tb.where === 'mouth' ? tubePath().E.clone() : tb.tip.clone())) : null, tipAt: r3(tipW('tube')), at: r3(tube.getWorldPosition(V())) },
        view: live && hasView(), jaw: +st.jaw.toFixed(3), record: st.record, dragging: [...drags.entries()].map(([id, d]) => ({ id, tool: d.tool, mode: d.mode })), axis: lastAxis, readout: chip.hidden ? '' : chip.textContent,
        geometry: live ? { table: (() => { const t = tableTop(); return t.y == null ? null : { top: +toW(V(0, t.y, 0)).y.toFixed(3), left: +(t.x1 - ctx.P.lm.mouth.x).toFixed(2), right: +(ctx.P.lm.mouth.x - t.x0).toFixed(2), beyondMouth: +(ctx.P.lm.mouth.z - t.z0).toFixed(2), crownToEnd: +(t.crown - t.z0).toFixed(3), eyesToCrown: +(Math.min(ctx.P.lm.eyeL.z, ctx.P.lm.eyeR.z) - t.crown).toFixed(3) }; })(), lips: r3(toW(bladePath().E.clone())), tubeLips: r3(toW(tubePath().E.clone())), glottis: r3(toW(tubePath().G.clone())), bladePathM: +bladePath().L.toFixed(4), bladePath2cm: r3(toW(bladePath().at(0.02 / bladePath().L))), teeth: +bladePath().teeth.toFixed(4), pastCm: +(PAST_M * 100).toFixed(1), handle: blade.handle.map((p) => { const q = sp(scope.localToWorld(p.clone())); return [Math.round(q.x), Math.round(q.y)]; }) } : null }; },
  };
  return kit;
}
