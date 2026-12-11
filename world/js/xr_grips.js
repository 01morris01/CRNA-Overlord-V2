/** xr_grips.js: how a tracked hand is DRAWN while it holds an instrument, and when it lets go (8 Dec 2026, branch pilot/x2-grip).
 *  EMULATED ONLY (Meta's IWER hands, tools/xr_grip_check.py). Not seen on a device. No clinical content: every grip below is a hand
 *  posture for a picture, labelled sourced / engineering assumption / needs faculty review.
 *
 *  The idea in four lines (docs/pilot/XR-GRIPS.md has the long version):
 *   1. What the hand DOES (take, hold, release, tracking loss) is read from the TRACKED joints only. Nothing here changes what the game
 *      receives; js/xr_hands.js still feeds the wrist/pinch pose to the airway's own hand input and the instrument still goes where the game puts it.
 *   2. What the hand LOOKS LIKE while it holds is a pose solved here: the tracked hand's own bone lengths and palm are kept (so a small
 *      or a large hand stays small or large), the palm is turned the least needed to lay the grip axis along the instrument, and each digit is bent
 *      in its own flexion plane until its fingertip touches the instrument's surface at the instrument's measured radius. The twist about the
 *      instrument's axis, which a cylinder does not care about, is the tracked wrist's twist.
 *   3. The pose is fixed in the hand's own frame (the grip is a rigid thing relative to the instrument), solved once when the hand takes hold,
 *      so nothing jitters while holding; it is blended in from the tracked fingers over BLEND_S and out again when the hand lets go.
 *   4. Let go = the tracked pinch OR the tracked grasp opens past its release threshold (both must be open): GRASP below.
 *
 *  Plain arrays only (no three.js), so tools/xr_grips.test.mjs can run it in node. Hand-local coordinates are [a, v, f]: a along the
 *  knuckle line from the little finger toward the index finger, v out of the palm toward where the fingers curl, f along the hand toward the
 *  middle finger. They are the same numbers for a left and a right hand (mirror images), so one grip table serves both hands.
 */
export const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
export const DIGITS = ['thumb', ...FINGERS];
const chainNames = (d) => (d === 'thumb' ? ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'] : [`${d}-phalanx-proximal`, `${d}-phalanx-intermediate`, `${d}-phalanx-distal`, `${d}-tip`]);
export const JOINTS = ['wrist', ...['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'], ...FINGERS.flatMap((f) => ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => `${f}-${j}`))];
export const BLEND_S = 0.12;      // default; js/xr_hands.js sets CFG.blend from js/xr_settings.js
export const CFG = { blend: 0.12 };      // seconds from the tracked fingers to the grip pose and back (the owner's "about 120 ms")
/** The grasp measure and its release hysteresis. grasp = mean distance of the four fingertips from the palm centre, divided by the hand's own
 *  wrist-to-middle-knuckle length (so it does not depend on hand size). IWER's emulated hand: open 1.1, claw 0.9, grip 0.67, tripod 0.69, fist 0.22.
 *  ENGINEERING ASSUMPTION, to be tuned on a real device: closed under 0.85, open again over 1.00 (the gap is the hysteresis). */
export const GRASP = { close: 0.85, open: 1.00 };
/** Tracking loss (js/xr_hands.js uses these): a hand that is lost while it holds an instrument leaves it where it is for HOLD_S, drawn translucent;
 *  it re-attaches if it is back within NEAR_M of where it was lost and closed; after HOLD_S the instrument is let go (set down where it is, or kept
 *  seated in the patient). ENGINEERING ASSUMPTIONS. */
export const LOSS = { hold: 1.5, near: 0.25 };

// ---------------------------------------------------------------- vectors
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a); return l < 1e-12 ? [0, 0, 1] : [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], dist = (a, b) => len(sub(a, b));
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x)), rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
const rot = (v, axis, ang) => { const c = Math.cos(ang), s = Math.sin(ang); return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c))); };      // Rodrigues
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function qFromCols(X, Y, Z) { const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2], tr = m00 + m11 + m22; let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s]; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]; }
  const l = Math.hypot(...q); return q.map((v) => v / l); }
function colsFromQ(q) { const [x, y, z, w] = q; return [[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]]; }
function qSlerp(a, b, t) { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = b.map((v) => -v); d = -d; } if (d > 0.9995) { const r = a.map((v, i) => v + (b[i] - v) * t), l = Math.hypot(...r); return r.map((v) => v / l); } const th = Math.acos(d), s = Math.sin(th), k0 = Math.sin((1 - t) * th) / s, k1 = Math.sin(t * th) / s; return a.map((v, i) => v * k0 + b[i] * k1); }

// ---------------------------------------------------------------- the grip table
/** One entry per instrument. `basis` says what stands behind it: 'sourced' (a published description), 'engineering assumption' (a posture chosen so the picture is
 *  plausible), 'needs faculty review' (a clinical hold a nurse anesthetist should confirm). NOTHING here is reviewed by faculty. `wired` says whether xr_hands.js
 *  draws it today (see docs/pilot/XR-GRIPS.md): the rest are data and the solver handles them, but no scene object feeds them yet.
 *  Hand-local numbers: axis = [a, v, f] direction of the instrument's long axis in the hand's frame; palm (power grips) = how far along the palm (fraction of wrist-to-knuckle
 *  length) the axis passes; touch = which digits' tips rest on the surface; curl = [MCP degrees, PIP degrees] a digit prefers when nothing stops it (null = keep the tracked shape).
 *  along = where on the instrument the palm or pinch sits, as metres from its hinge-side/machine-side end ('hinge') or fraction of its gripped length. */
const T2 = { thumb: ['tip'], 'index-finger': ['tip'] }, T3 = { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'] }, T5 = { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'], 'ring-finger': ['tip'], 'pinky-finger': ['tip'] };
const CURL_PINCH = { thumb: null, 'index-finger': null, 'middle-finger': [60, 75], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, CURL_PEN = { thumb: null, 'index-finger': null, 'middle-finger': [50, 60], 'ring-finger': [62, 82], 'pinky-finger': [66, 86] }, CURL_POW = { thumb: [35, 35], 'index-finger': [60, 80], 'middle-finger': [62, 82], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] };
export const GRIPS = {
  scope: { id: 'scope', label: 'Laryngoscope handle', hand: 'left', type: 'power', release: 'either', wired: true, basis: 'engineering assumption / needs faculty review',
    note: 'Left-hand power (hammer) grip on the handle just above the blade hinge: the handle lies across the palm under the knuckles, slanted 22 degrees toward the index finger, four fingers wrap it. The THUMB SIDE of the fist is toward the TOP of the handle (away from the blade and the patient) and the blade leaves the fist at the little-finger side, pointing the way the forearm points (owner, 9 Dec 2026: "the left hand thumb should be facing up and away from the patient"). Both are fixed by the grip (signFixed, twistL), not taken from how the hand happened to arrive: before, the nearer of the two senses was chosen and the twist was the wrist\'s, so a hand could be drawn holding the handle upside down with the blade pointing back at the wrist.',
    axis: [Math.cos(rad(22)), 0, Math.sin(rad(22))], palmAt: 0.80, palmTry: [0.8, 0.72, 0.64, 0.56, 0.48], axisTry: [38, 30, 22, 14, 6], alongHinge: 0.040, touch: { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'], 'ring-finger': ['tip'], 'pinky-finger': ['tip'] },
    curl: { thumb: [35, 35], 'index-finger': [60, 80], 'middle-finger': [62, 82], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, signFixed: true, twistL: [0, 0, 1] },
  tube: { id: 'tube', label: 'Tracheal tube', hand: 'right', type: 'pencil', release: 'either', wired: true, basis: 'engineering assumption / needs faculty review',
    note: 'Right-hand pencil-like hold about a third of the way along from the machine end: the tube lies between the pad of the thumb and the pad of the index finger, the middle finger supports it from below, the ring and little fingers are tucked. The tube end points the way the fingers point.',
    axis: [0.35, 0, 0.94], touch: { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [50, 60], 'ring-finger': [62, 82], 'pinky-finger': [66, 86] }, signFixed: true },
  // ---- held THINGS (pilot/x3-grips2, 9 Dec 2026): every grip below names the SUB-MESH that is the grip body (never the whole bounding box: a probe's box includes its cable), the grip type, the hand(s), and where the grip sits on the body.
  // `things` says which entries of the hands registry (js/hands.js) this grip draws, by the hand's mode: held (taken, rides the hand), pull / hold (a plunger, a button, a bag), turn (a knob), done (a press).
  // `mode`: 'free' = the thing is carried RIGID with the tracked wrist through the grip frame (the thing follows the hand; the drawn wrist IS the tracked wrist); 'fixed' = the thing stays where it is and the hand is drawn ON it only while the tracked wrist is within
  // `fixedReach` of the wrist the grip needs (so the glove does not leave the real hand by more than that); otherwise the tracked hand is drawn as it is and the existing ray and pinch logic act.
  // `body`: meshes (names or patterns, under the thing's own node or under the node named by `node`), shape 'cyl' (radius = the `rq` quantile of the body vertices' distance from its axis inside `band`) or 'box' (the oriented box of the body's vertices: flat faces are exact),
  // axis ('long' | 'thin' | a vector in the node's own frame), `band` = the share of the body's length along the axis where a hand may hold it, `at` = 'nearest' (the point of the band nearest the pinch).
  // Every number is an ENGINEERING ASSUMPTION (a posture chosen so that the picture is plausible); clinical techniques are marked review: true (needs faculty review).
  syringe_barrel: { id: 'syringe_barrel', label: 'Syringe barrel (3, 5, 10, 20 mL; the cuff syringe)', hand: 'either', type: 'tripod', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'free', things: { held: [/^syr:/, 'air:syringe'] },
    note: 'Held by the barrel between the thumb and two fingers (tripod), the tip pointing the way the fingers point; the ring and little fingers are tucked.',
    body: { meshes: ['barrel_1'], shape: 'cyl', axis: [0, 0, 1], band: [0.3, 0.8], rq: 0.5, at: 'nearest' }, axis: [0.25, 0, 0.97], touch: T3, curl: CURL_PEN, signFixed: true },
  syringe_plunger: { id: 'syringe_plunger', axisFromHand: true, label: 'Syringe plunger, pull (draw up)', hand: 'either', type: 'pinch', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'fixed', fixedReach: 0.03, things: { pull: [/^draw:/] },
    note: 'Thumb and index finger pinch the plunger rod just in front of its thumb pad and draw it back; the hand moves with the rod. The other hand may steady the barrel.',
    body: { node: 'plunger', meshes: ['plunger_2'], shape: 'cloud', axis: [0, 0, 1], band: [0.0, 0.12], at: 'nearest' }, axis: [0.1, 0, 0.99], touch: T2, curl: CURL_PINCH, signFixed: true },
  syringe_push: { id: 'syringe_push', axisFromHand: true, label: 'Syringe plunger, push (at the IV port; the cuff syringe)', hand: 'either', type: 'thumbpush', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'fixed', fixedReach: 0.03, things: { hold: [/^push:/, 'air:cuff'] },
    note: 'Thumb tip on the plunger\'s thumb pad, the four fingers curled beside the barrel (kept out of it and of the rod, not required to touch: a small hand cannot reach the barrel from the pad): the thumb stays on the pad as it goes in (re-solved every frame), the rest of the hand stays where it is.',
    body: { root: 'syringe', parts: [{ id: 'barrel', node: null, meshes: ['barrel_1'], shape: 'cyl', band: [0.0, 0.5], rq: 0.4 }, { id: 'pad', node: 'plunger', meshes: ['plunger_2'], cap: 'rear', cloud: 0.014, live: true }, { id: 'rod', node: 'plunger', meshes: ['plunger_2'], shape: 'cyl', band: [0.1, 0.9], rq: 0.5, live: true }], axis: [0, 0, 1], at: 'axis' },
    axis: [0.1, 0, 0.99], touch: { thumb: ['tip'] }, touchPart: { thumb: 'pad' }, live: ['thumb'], curl: { thumb: null, 'index-finger': [55, 70], 'middle-finger': [58, 75], 'ring-finger': [62, 82], 'pinky-finger': [66, 86] }, signFixed: true },
  label: { id: 'label', label: 'Drug label (blank sticker)', hand: 'either', type: 'pinch', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'free', things: { held: [/^lbl:/] },
    note: 'Pinched by its short end between the pad of the thumb and the pad of the index finger, as a sticker is held.',
    body: { meshes: ['label_blank'], shape: 'box', axis: 'long', band: [0.1, 0.45], at: 'nearest' }, axis: [0, 0, 1], touch: T2, curl: CURL_PINCH, signFree: true },
  face_mask: { id: 'face_mask', label: 'Face mask', hand: 'left', type: 'tripod', release: 'either', wired: true, basis: 'needs faculty review', mode: 'free', things: { held: ['air:mask'] }, review: true,
    note: 'Free-held mask: thumb, index and middle finger on the 22 mm connector collar (the C-and-E hold on a face is NOT drawn: it needs a face to hold against).',
    body: { meshes: ['connector'], shape: 'cloud', axis: 'long', band: [0.1, 0.9], at: 'nearest' }, axis: [0.25, 0, 0.97], touch: T3, curl: CURL_PEN, signFree: true },
  circuit_connector: { id: 'circuit_connector', label: 'Breathing circuit Y-piece and elbow', hand: 'either', type: 'tripod', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'free', things: { held: ['air:circuit'] },
    note: 'Held by the Y-piece between the thumb and two fingers (the fork of the Y is not a cylinder: the body is the Y-piece\'s own sampled surface), the ring and little fingers tucked.',
    body: { meshes: ['y_piece'], shape: 'cloud', axis: [1, 0, 0], band: [0.2, 0.8], at: 'nearest' }, axis: [0.25, 0, 0.97], touch: T3, curl: CURL_PEN, signFree: true },
  ecg_clip: { id: 'ecg_clip', label: 'ECG lead clip (RA, LA, RL, LL, V)', hand: 'either', type: 'pinch', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'free', things: { held: [/^ecg:/] },
    note: 'Pinched at the clip body between the pad of the thumb and the pad of the index finger.',
    body: { meshes: [/^lead_[A-Z]+_3$/], shape: 'cloud', unsigned: true, axis: 'long', band: [0.2, 0.8], at: 'nearest' }, axis: [0, 0, 1], touch: T2, curl: CURL_PINCH, signFree: true },
  probe: { id: 'probe', label: 'Oximeter probe', hand: 'either', type: 'tripod', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'free', things: { held: ['spo2probe'] },
    note: 'Held by the clip body (spo2_body_white: NOT the cable, NOT the whole bounding box) between the thumb and two fingers.',
    body: { meshes: ['spo2_body_white'], shape: 'cloud', axis: 'long', band: [0.2, 0.8], at: 'nearest' }, axis: [0.25, 0, 0.97], touch: T3, curl: CURL_PEN, signFree: true },
  bp_cuff: { id: 'bp_cuff', label: 'Blood pressure cuff', hand: 'either', type: 'pinch', release: 'pinch', wired: false, basis: 'engineering assumption', mode: 'none', things: { held: ['nibpcuff'] }, reason: 'the cuff is an open fabric shell 14 cm across: a pinch on a sheet that size put the thumb or index fingertip 6 to 28 mm off its surface, or a finger up to 8 mm inside it, in some of the three hand sizes (xr_grips2_check, 9 Dec); the sampled-surface grip below is kept as data and is NOT drawn: the plain tracked hand carries the cuff',
    note: 'Held by pinching the cuff\'s rim between thumb and fingers (a bundle too wide to wrap).',
    body: { meshes: ['nibp_cuff_fabric'], shape: 'cloud', axis: 'long', at: 'surface' }, axis: [0, 0, 1], touch: T2, curl: CURL_PINCH, signFree: true },
  tape_strip: { id: 'tape_strip', label: 'Eye-tape strip (from the roll, and the strip on a lid)', hand: 'either', type: 'pinch', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'free', things: { held: ['tape:strip', /^tape:peel:/] },
    note: 'Pinched by one end between thumb and index finger.',
    body: { meshes: ['tape_strip', /^tape_peel_/], shape: 'box', axis: 'long', band: [0.05, 0.4], at: 'nearest' }, axis: [0, 0, 1], touch: T2, curl: CURL_PINCH, signFree: true },
  yankauer: { id: 'yankauer', label: 'Yankauer suction handle', hand: 'either', type: 'power', release: 'either', wired: true, basis: 'engineering assumption', mode: 'free', things: { held: ['suction:yankauer'] },
    note: 'The rigid handle in the whole hand, four fingers round it, the thumb along it (the thumb vent is not modelled).',
    body: { meshes: ['yank_handle'], shape: 'cyl', axis: [0, 0, 1], band: [0.25, 0.75], rq: 0.5, at: 'nearest' }, axis: [Math.cos(rad(22)), 0, Math.sin(rad(22))], palmAt: 0.80, palmTry: [0.8, 0.72, 0.64, 0.56, 0.48], axisTry: [22, 14, 6], touch: T5, curl: CURL_POW, signFree: true },
  knob: { id: 'knob', axisFromHand: true, twistFree: true, label: 'Flow knob (O2, air, N2O)', hand: 'either', type: 'rim', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'fixed', fixedReach: 0.03, things: { turn: ['mach:o2', 'mach:air', 'mach:n2o'] },
    note: 'Thumb and index fingertips on opposite sides of the knob\'s rim; the wrist\'s roll about its axis turns it (js/xr_hands.js), and a cylinder is the same under any roll.',
    body: { meshes: [/^knob_o2$|^knob_air$|^anesthesia_machine_8$/], shape: 'cloud', axis: 'long', band: [0.0, 1.0], at: 'nearest' }, axis: [0, 0, 1], touch: T2, curl: CURL_PINCH, signFree: true },
  vaporizer_dial: { id: 'vaporizer_dial', axisFromHand: true, twistFree: true, label: 'Vaporizer dial (sevoflurane, isoflurane)', hand: 'either', type: 'rim', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'fixed', fixedReach: 0.03, things: { turn: ['mach:sevo', 'mach:iso'] },
    note: 'Thumb and index fingertips on opposite sides of the dial\'s rim.',
    body: { meshes: [/^sevo_dial_1$|^anesthesia_machine_6$/], shape: 'cloud', axis: 'thin', band: [0.0, 1.0], at: 'nearest' }, axis: [0, 0, 1], touch: T2, curl: CURL_PINCH, signFree: true },
  apl: { id: 'apl', axisFromHand: true, twistFree: true, label: 'APL (pop-off) valve knob', hand: 'either', type: 'rim', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'fixed', fixedReach: 0.03, things: { turn: ['mach:apl'] },
    note: 'Thumb and index fingertips on opposite sides of the knob\'s rim.',
    body: { meshes: ['apl_knob_1'], shape: 'cloud', axis: 'thin', band: [0.0, 1.0], at: 'nearest' }, axis: [0, 0, 1], touch: T2, curl: CURL_PINCH, signFree: true },
  selector: { id: 'selector', axisFromHand: true, label: 'Bag / vent selector (lever)', hand: 'either', type: 'pinch', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'fixed', fixedReach: 0.03, things: { done: ['mach:bagvent'] },
    note: 'Pinched at the lever, thumb and index finger; the lever switches when the pinch closes.',
    body: { meshes: ['bag_vent_switch'], shape: 'cloud', axis: 'long', band: [0.4, 1.0], at: 'nearest' }, axis: [0, 0, 1], touch: T2, curl: CURL_PINCH, signFree: true },
  flush: { id: 'flush', axisFromHand: true, twistFree: true, label: 'O2 flush button', hand: 'either', type: 'thumbpush', release: 'pinch', wired: true, basis: 'engineering assumption', mode: 'fixed', fixedReach: 0.03, things: { hold: ['mach:flush'] },
    note: 'Thumb tip on the button, held down for as long as the pinch holds; the fingers curl.',
    body: { meshes: ['o2_flush_1'], shape: 'cloud', axis: 'thin', band: [0.0, 1.0], at: 'nearest' }, axis: [0, 0, 1], touch: { thumb: ['tip'] }, curl: { thumb: null, 'index-finger': [60, 80], 'middle-finger': [62, 82], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, signFree: true },
  bag: { id: 'bag', axisFromHand: true, label: 'Reservoir bag (squeeze)', hand: 'either', type: 'pinch', release: 'either', wired: true, basis: 'engineering assumption', mode: 'fixed', fixedReach: 0.03, things: { hold: ['air:bag'] },
    note: 'Squeezed by a pinch on the bag\'s surface (thumb and index finger across its thickness): the game squeezes the bag for as long as the pinch is held.',
    body: { meshes: ['bag'], shape: 'cloud', axis: 'long', at: 'surface' }, axis: [0, 0, 1], touch: T2, curl: CURL_PINCH, signFree: true },
  stylet_pull: { id: 'stylet_pull', label: 'Stylet ring (pull out)', hand: 'either', type: 'pinch', release: 'pinch', wired: false, basis: 'engineering assumption', mode: 'none', things: { done: ['air:stylet'] }, reason: 'a press that plays an animation: the ring leaves the tube at once, so there is no steady body to hold; the plain tracked hand is drawn',
    axis: [0, 0, 1], touch: { thumb: ['tip'], 'index-finger': ['tip'] }, curl: CURL_PINCH, signFixed: true },
  vial: { id: 'vial', label: 'Drug vial', hand: 'either', type: 'power', release: 'either', wired: false, basis: 'engineering assumption', mode: 'none', things: {}, reason: 'a vial is not a thing a hand takes in this game (the syringe docks on a fixed place on the cart): nothing to hold; the plain tracked hand is drawn',
    axis: [Math.cos(rad(22)), 0, Math.sin(rad(22))], palmAt: 0.80, touch: T5, curl: CURL_POW, signFree: true },
  vent_selector: { id: 'vent_selector', label: 'Ventilator mode selector (XR panel)', hand: 'either', type: 'poke', release: 'pinch', wired: false, basis: 'engineering assumption', mode: 'none', things: {}, reason: 'a flat panel in the room pressed with a pointing fingertip or the ray: there is no body to hold; the plain tracked hand is drawn',
    axis: [0, 0, 1], touch: {}, curl: {}, signFree: true },
};


// ---------------------------------------------------------------- which grip draws which thing, and the shape of a body (pure: no three.js)
/** The grip-table entry for a thing of the hands registry (js/hands.js id) held in a hand mode ('held' | 'pull' | 'hold' | 'turn' | 'done'), or null. */
export function gripForThing(id, mode) { for (const g of Object.values(GRIPS)) { const list = g.things && g.things[mode]; if (list && list.some((q) => (q instanceof RegExp ? q.test(id) : q === id))) return g; } return null; }
/** Principal axes of a set of points [x, y, z] (Jacobi on the covariance): [{ val, vec }] largest variance first. */
export function pca3(pts) { const n = pts.length, c = [0, 0, 0]; for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } c[0] /= n; c[1] /= n; c[2] /= n;
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (const p of pts) { const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) A[i][j] += d[i] * d[j] / n; }
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 40; it++) { let p = 0, q = 1, mx = Math.abs(A[0][1]); if (Math.abs(A[0][2]) > mx) { p = 0; q = 2; mx = Math.abs(A[0][2]); } if (Math.abs(A[1][2]) > mx) { p = 1; q = 2; mx = Math.abs(A[1][2]); } if (mx < 1e-20) break;
    const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), co = Math.cos(th), si = Math.sin(th);
    for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = co * a - si * b; A[k][q] = si * a + co * b; } for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = co * a - si * b; A[q][k] = si * a + co * b; }
    for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = co * a - si * b; V[k][q] = si * a + co * b; } }
  return [0, 1, 2].map((i) => ({ val: A[i][i], vec: [V[0][i], V[1][i], V[2][i]] })).sort((x, y) => y.val - x.val); }

// ---------------------------------------------------------------- the glove's proportions
/** Typical adult hand ratios, used to size the drawn glove from the tracked hand's own length (wrist to middle fingertip). ENGINEERING ASSUMPTION, recalled from the
 *  US Army ANSUR II adult survey (2012, hand length about 17 to 20 cm, hand breadth about 7.7 to 8.9 cm, wrist breadth about 5.2 to 6.0 cm): not re-checked against the tables here.
 *  radius is the finger's bone radius at the knuckle as a fraction of hand length; the drawn radius shrinks 15 percent to the tip. */
export const PROPORTIONS = { wristHalfWidth: 0.150, palmHalfWidth: 0.225, palmHalfThick: 0.075, cuffLen: 0.14, cuffFlare: 1.0, knuckle: { thumb: 0.060, 'index-finger': 0.052, 'middle-finger': 0.054, 'ring-finger': 0.050, 'pinky-finger': 0.043 } };
/** Drawn radius of a joint: the tracked joint's own reported radius (the glove is at the device's true scale; js/xr_hands_check.py asserts it), else a typical-hand fallback from
 *  PROPORTIONS when a device reports none. */
export function drawRadius(name, trackedR, handLen) {
  if (trackedR && trackedR > 0.003) return trackedR; const P = PROPORTIONS; if (name === 'wrist' || /metacarpal$/.test(name)) return (name.startsWith('thumb') ? 0.115 : 0.1) * handLen;
  const d = DIGITS.find((x) => name.startsWith(x)) || 'index-finger', tip = /tip$/.test(name) ? 0.85 : /distal$/.test(name) ? 0.9 : /intermediate$/.test(name) ? 0.95 : 1; return P.knuckle[d] * handLen * tip * 0.55; }

// ---------------------------------------------------------------- the hand's frame and size
/** The tracked hand's own frame from its joints (world arrays). side: 'left' | 'right'. */
export function handFrame(J, side) {
  const w = J.wrist, mcp = FINGERS.map((f) => J[`${f}-phalanx-proximal`]); if (!w || mcp.some((m) => !m)) return null;
  const fwd0 = unit(sub(mcp[1], w)), a0 = sub(mcp[0], mcp[3]), X = unit(sub(a0, mul(fwd0, dot(a0, fwd0))));      // X: across the knuckles, little finger to index finger
  const Yd = side === 'right' ? cross(X, fwd0) : cross(fwd0, X), Y = unit(Yd), sg = side === 'right' ? -1 : 1, Z = cross(X, Y), F = mul(Z, sg);      // Y: out of the palm toward the curl; F: along the hand (== fwd0 made orthogonal)
  return { o: w.slice(), X, Y, Z, F, sg, side, q: qFromCols(X, Y, Z) };
}
export const toLocal = (fr, p) => { const d = sub(p, fr.o); return [dot(d, fr.X), dot(d, fr.Y), dot(d, fr.F)]; };
export const toWorld = (fr, l) => add(fr.o, add(add(mul(fr.X, l[0]), mul(fr.Y, l[1])), mul(fr.F, l[2])));
export const dirWorld = (fr, l) => add(add(mul(fr.X, l[0]), mul(fr.Y, l[1])), mul(fr.F, l[2]));
/** Size measures of a tracked hand. handLen: wrist to middle fingertip; Lp: wrist to the middle knuckle. */
export function handSize(J) { const w = J.wrist, m = J['middle-finger-phalanx-proximal'], t = J['middle-finger-tip']; return { Lp: dist(w, m), handLen: t ? dist(w, t) : dist(w, m) * 1.9, W: dist(J['index-finger-phalanx-proximal'], J['pinky-finger-phalanx-proximal']) }; }
/** The grasp measure (see GRASP). Null when a joint is missing. */
export function graspMeasure(J) { const w = J.wrist, ks = FINGERS.map((f) => J[`${f}-phalanx-proximal`]), tips = FINGERS.map((f) => J[`${f}-tip`]); if (!w || ks.some((k) => !k) || tips.some((t) => !t)) return null;
  const pc = mul(add(w, ks.reduce((s, k) => add(s, k), [0, 0, 0])), 1 / 5), Lp = dist(w, ks[1]); return tips.reduce((s, t) => s + dist(t, pc), 0) / 4 / Lp; }
/** One step of the hysteresis for a tracked hand: was it closed, is it now (by pinch gap or by grasp)? Returns { pinch, grasp } booleans. */
export function stepClosed(prev, pinchD, grasp, PINCH) {
  const pinch = pinchD != null && (prev.pinch ? pinchD < PINCH.open : pinchD < PINCH.close), gr = grasp != null && (prev.grasp ? grasp < GRASP.open : grasp < GRASP.close); return { pinch, grasp: gr }; }

/** The palm's filling (an ellipsoid) in hand-local coordinates: centre and half sizes along a, v, f. Half-thickness 0.55 of the metacarpals' own reported radius. */
function slabLocal(loc, rr, S) { const mcs = FINGERS.map((f) => `${f}-metacarpal`).filter((n) => loc[n]); if (!mcs.length) return null; const mcR = mean(mcs.map((n) => rr(n))); return { c: [0, mean(mcs.map((n) => loc[n][1])), 0.5 * S.Lp], h: [PROPORTIONS.palmHalfWidth * S.handLen, 0.55 * mcR, 0.5 * S.Lp + 0.012] }; }
/** The same ellipsoid for a hand frame, in the room: world centre and half sizes along the frame's X, Y, Z. */
export function palmSlab(J, R, fr) { const S = handSize(J), loc = {}; for (const n of JOINTS) if (J[n]) loc[n] = toLocal(fr, J[n]); const sl = slabLocal(loc, (n) => drawRadius(n, R[n], S.handLen), S); if (!sl) return { center: fr.o, half: [0.04, 0.01, 0.05] }; return { center: toWorld(fr, sl.c), half: sl.h }; }

// ---------------------------------------------------------------- the planar digit solver
/** Positions of a digit's four joints for angles (a1: first bone from e1 toward e2; f2: bend at the second joint; f3 = kappa * f2). */
function chainPos(root, e1, e2, lens, a1, f2, kappa) { const dir = (a) => add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a))), p = [root]; let a = a1, q = root;
  for (let i = 0; i < 3; i++) { if (i === 1) a += f2; if (i === 2) a += f2 * kappa; q = add(q, mul(dir(a), lens[i])); p.push(q); } return p; }
/** Distance from a point to the instrument (a finite cylinder's axis segment): the surface is this minus its radius. cyl = { p0, d, lo, hi, r } in the same frame. */
export function cylDist(cyl, q) { const t = clamp(dot(sub(q, cyl.p0), cyl.d), cyl.lo, cyl.hi); return dist(q, add(cyl.p0, mul(cyl.d, t))); }
/** Samples of a posed chain that must stay outside the instrument: [point, radius, isTip, index]. */
function samples(p, radii) { const mid = (i) => mul(add(p[i], p[i + 1]), 0.5), rm = (i) => (radii[i] + radii[i + 1]) / 2; return [[mid(0), rm(0), false], [p[1], radii[1], false], [mid(1), rm(1), false], [p[2], radii[2], false], [mid(2), rm(2), false], [p[3], radii[3], true]]; }

// ---- a surface sampled as points with outward normals (a closed solid that is neither a cylinder nor a box: the probe's body): signed gap = distance to the nearest sample, negative when the point is on the inner side of that sample's normal
const CELL = 0.006;
function cloudPart(q, anchorL, axisL, nL, wL) { const n = q.pts.length / 3, pts = new Float64Array(n * 3), nrm = new Float64Array(n * 3), grid = new Map(), key = (i, j, k) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);
  for (let i = 0; i < n; i++) { const pa = q.pts[3 * i], pn = q.pts[3 * i + 1], pw = q.pts[3 * i + 2], na = q.nrm[3 * i], nn = q.nrm[3 * i + 1], nw = q.nrm[3 * i + 2];
    for (let k = 0; k < 3; k++) { pts[3 * i + k] = anchorL[k] + axisL[k] * (pa + (q.shiftA || 0)) + nL[k] * pn + wL[k] * pw; nrm[3 * i + k] = axisL[k] * na + nL[k] * nn + wL[k] * nw; }
    const kk = key(Math.floor(pts[3 * i] / CELL), Math.floor(pts[3 * i + 1] / CELL), Math.floor(pts[3 * i + 2] / CELL)); let b = grid.get(kk); if (!b) grid.set(kk, b = []); b.push(i); }
  let cx = 0, cy = 0, cz = 0; for (let i = 0; i < n; i++) { cx += pts[3 * i]; cy += pts[3 * i + 1]; cz += pts[3 * i + 2]; } const c = [cx / n, cy / n, cz / n]; let rr = 0; for (let i = 0; i < n; i++) rr = Math.max(rr, Math.hypot(pts[3 * i] - c[0], pts[3 * i + 1] - c[1], pts[3 * i + 2] - c[2]));
  return { id: q.id, t: 'cloud', pts, nrm, grid, key, c, rad: rr, unsigned: !!q.unsigned, lo: q.along[0], hi: q.along[1], r: 0.01 }; }
function cloudGap(P, q) { const ci = Math.floor(q[0] / CELL), cj = Math.floor(q[1] / CELL), ck = Math.floor(q[2] / CELL); let best = 1e9, bi = -1;
  for (let r = 0; r <= 4; r++) { for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) for (let k = ck - r; k <= ck + r; k++) { if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(k - ck)) !== r) continue; const b = P.grid.get(P.key(i, j, k)); if (!b) continue;
      for (const m of b) { const d = Math.hypot(q[0] - P.pts[3 * m], q[1] - P.pts[3 * m + 1], q[2] - P.pts[3 * m + 2]); if (d < best) { best = d; bi = m; } } } if (bi >= 0 && best <= r * CELL) break; }
  if (bi < 0) return Math.max(0.02, Math.hypot(q[0] - P.c[0], q[1] - P.c[1], q[2] - P.c[2]) - P.rad);      // far from every sample: a guess that still falls toward the body
  const sg = (q[0] - P.pts[3 * bi]) * P.nrm[3 * bi] + (q[1] - P.pts[3 * bi + 1]) * P.nrm[3 * bi + 1] + (q[2] - P.pts[3 * bi + 2]) * P.nrm[3 * bi + 2]; return P.unsigned ? best + 0.0012 : (sg < 0 && best < 0.02 ? -best : best); }      // a thin or open surface has no inside: the fingertips are kept 1.2 mm off it
/** Signed gap from a point to one PART of a held thing (hand-local arrays): positive outside. A cylinder part { t: 'cyl', p0, d, lo, hi, r } (a capsule round the axis segment) or a box part { t: 'box', c, u: [u0, u1, u2], h: [h0, h1, h2] }
 *  (an oriented box: the flat faces of a thin thing are exact, which a cylinder cannot give). 8 Dec 2026, pilot/x3-grips2. */
export function partGap(P, q) {
  if (P.t === 'cloud') return cloudGap(P, q);
  if (P.t === 'box') { const d = sub(q, P.c), l = [Math.abs(dot(d, P.u[0])) - P.h[0], Math.abs(dot(d, P.u[1])) - P.h[1], Math.abs(dot(d, P.u[2])) - P.h[2]]; const out = Math.hypot(Math.max(l[0], 0), Math.max(l[1], 0), Math.max(l[2], 0)); return out + Math.min(Math.max(l[0], l[1], l[2]), 0); }
  return cylDist(P, q) - P.r; }
const gapAll = (parts, q) => { let g = 1e9; for (const P of parts) { const v = partGap(P, q); if (v < g) g = v; } return g; };
/** Cost of one pose of a digit (mm squared): penetration of any part is heavy, a touching digit's tip is pulled to the surface of the part it touches, the rest pulls toward a preferred curl. */
function cost(parts, own, p, radii, touchTip, prior, a1, f2, pw = 0.0035) {
  let c = 0, tipGap = 0; for (const [q, rr, isTip] of samples(p, radii)) { const gap = (gapAll(parts, q) - rr) * 1000; if (gap < -0.2) c += 25 * (gap + 0.2) * (gap + 0.2); if (isTip) tipGap = (partGap(own, q) - rr) * 1000; }
  if (touchTip) c += 4 * tipGap * tipGap; if (prior) c += pw * (sqr(deg(a1) - prior[0]) + sqr(deg(f2) - prior[1])); return { c, tipGap }; }
const sqr = (x) => x * x;
/** Solve one digit: grid search over the first bend and the second bend, then refine. Returns { a1, f2, joints, tipGapMm, cost }. */
function solveDigit({ root, e1, e2, lens, radii, kappa, ranges, parts, own, touchTip, prior, pw, coarse = false }) {
  let best = null; const tryAt = (a1d, f2d) => { const a1 = rad(a1d), f2 = rad(f2d), p = chainPos(root, e1, e2, lens, a1, f2, kappa), r = cost(parts, own, p, radii, touchTip, prior, a1, f2, pw); if (!best || r.c < best.c) best = { c: r.c, a1: a1d, f2: f2d, tipGap: r.tipGap }; };
  const st = coarse ? 7 : 3; for (let a = ranges.a1[0]; a <= ranges.a1[1]; a += st) for (let f = ranges.f2[0]; f <= ranges.f2[1]; f += st) tryAt(a, f);
  if (!coarse) for (let s = 1.5; s >= 0.2; s /= 2) { const b0 = best; for (let da = -3; da <= 3; da += s) for (let df = -3; df <= 3; df += s) tryAt(clamp(b0.a1 + da, ranges.a1[0], ranges.a1[1]), clamp(b0.f2 + df, ranges.f2[0], ranges.f2[1])); }
  const joints = chainPos(root, e1, e2, lens, rad(best.a1), rad(best.f2), kappa); return { a1: best.a1, f2: best.f2, joints, tipGapMm: best.tipGap, cost: best.c }; }

/** Angles (degrees) of a TRACKED digit in the plane (e1, e2): used as the prior for a digit that keeps its shape. */
function anglesOf(j, e1, e2) { const b = [sub(j[1], j[0]), sub(j[2], j[1]), sub(j[3], j[2])], ang = (v) => Math.atan2(dot(v, e2), dot(v, e1)); const a1 = ang(b[0]); let f2 = ang(b[1]) - a1; while (f2 > Math.PI) f2 -= 2 * Math.PI; while (f2 < -Math.PI) f2 += 2 * Math.PI; return [deg(a1), clamp(deg(f2), 0, 110)]; }


const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
/** How far out of the palm (hand-local v) a grip axis must pass for the palm's spheres (wrist, metacarpals, knuckles) to just touch it and none to enter it. */
function palmClearance(loc, rr, anchor, d, inst, slab) {
  const sph = ['wrist', 'thumb-metacarpal', ...FINGERS.map((f) => `${f}-metacarpal`), ...FINGERS.map((f) => `${f}-phalanx-proximal`)].filter((n) => loc[n]); let v = -1;
  for (const n of sph) { const c = loc[n], R = rr(n), da = c[0] - anchor[0], df = c[2] - anchor[2], t = da * d[0] + df * d[2], per = Math.abs(da * d[2] - df * d[0]), need = inst.r + R; if (t < inst.along[0] - R || t > inst.along[1] + R || per >= need) continue; v = Math.max(v, c[1] + Math.sqrt(need * need - per * per)); }
  if (slab) { const nrm = [-d[2], d[0]]; for (let t = inst.along[0]; t <= inst.along[1]; t += 0.002) for (let w = -inst.r; w <= inst.r + 1e-9; w += inst.r / 3) { const a = anchor[0] + d[0] * t + nrm[0] * w - slab.c[0], f = anchor[2] + d[2] * t + nrm[1] * w - slab.c[2], e = (a / slab.h[0]) ** 2 + (f / slab.h[2]) ** 2; if (e >= 1) continue; v = Math.max(v, slab.c[1] + slab.h[1] * Math.sqrt(1 - e) + Math.sqrt(Math.max(0, inst.r * inst.r - w * w))); } }      // and the palm's filling
  return v < -0.5 ? inst.r + 0.01 : v + 0.0003; }
/** The least gap (m) between the palm's filling (ellipsoid c, h) and a cylinder of radius r about the axis through `anchor` with direction `axis`, within 6 cm of the anchor along it: the same measure tools/xr_grip_check.py takes on the drawn palm. */
export function palmGap(slab, anchor, axis, r) { let best = 1e9; for (let i = 1; i < 14; i++) for (let j = 0; j < 24; j++) { const th = Math.PI * i / 14, ph = 2 * Math.PI * j / 24, q = [slab.c[0] + slab.h[0] * Math.sin(th) * Math.cos(ph), slab.c[1] + slab.h[1] * Math.cos(th), slab.c[2] + slab.h[2] * Math.sin(th) * Math.sin(ph)], rr = sub(q, anchor), t = dot(rr, axis); if (Math.abs(t) > 0.06) continue; best = Math.min(best, len(sub(rr, mul(axis, t))) - r); } return best; }
/** Where the palm touches the grip axis: the direction (square to the axis, unit) from the axis to the nearest point of the palm's filling (an ellipsoid c, h along a, v, f) within 6 cm of the anchor along the axis. The wrap angle of a finger is measured from it. */
export function palmContactDir(slab, anchor, axis) {
  let best = 1e9, dir = [0, -1, 0]; for (let i = 1; i < 14; i++) for (let j = 0; j < 24; j++) { const th = Math.PI * i / 14, ph = 2 * Math.PI * j / 24, q = [slab.c[0] + slab.h[0] * Math.sin(th) * Math.cos(ph), slab.c[1] + slab.h[1] * Math.cos(th), slab.c[2] + slab.h[2] * Math.sin(th) * Math.sin(ph)], r = sub(q, anchor), t = dot(r, axis); if (Math.abs(t) > 0.06) continue;
    const pp = sub(r, mul(axis, t)), l = len(pp); if (l < best) { best = l; dir = mul(pp, 1 / (l || 1)); } } return dir; }
// ---------------------------------------------------------------- the wrap solver (power grips; 9 Dec 2026, pilot/x4-wrap)
/** WHY THE POWER GRIP USED TO LOOK LIKE AN OPEN HAND ON A HANDLE (found 9 Dec 2026, owner rejection "the glove hovers open-fingered over the laryngoscope handle").
 *  solveDigit asked of every digit only that its FINGERTIP touch the surface (cost 4 * tipGap^2) and that nothing be inside it; how the rest of the finger lay was decided by a prior of 0.0035 per degree squared
 *  towards two curl angles, which is a hundred times weaker than a millimetre of tip gap. A tip is on the surface of a cylinder for any of hundreds of shapes, the cheapest of which (for a hand whose knuckles are
 *  a few centimetres from the handle) was a finger laid across the near face of the handle, only the tip touching, and the palm turned away. The check measured the tip only, so it passed.
 *  The wrap solver below asks for what wrapping IS: the middle and the distal phalanx lie ON the surface, the fingertip points back round it past the far side from the palm, the finger is flexed at its three joints by well over
 *  120 degrees in all, and nothing is inside the handle. The finger's flexion plane may swing a little (abduction, within the same limit as before) so that it lies square to the handle. A finger's own proximal phalanx is free (it
 *  leaves the knuckle where the palm lets it). The thumb is not solved here: it keeps the tip-on-surface rule (it closes over the handle from the side, or lies along it: ENGINEERING ASSUMPTION, a thumb along the handle's blade side). */
export const RELAX = { pip: 32, a1: 45, w: 0.05 };      // degrees: the least the pinching index's second joint is bent (see the pointing index, below)
export const WRAP = { flexMin: 135, padMin: 180, gapTarget: 0.4, padW: 1.0, midW: 45, tipW: 60, abd: 9, abdIn: 24 };      /* abd: degrees a wrapped finger may swing sideways from the way it leaves its knuckle. It was 60, and each finger was solved alone: they fanned out along the handle and lay across one another (owner, 10 Dec 2026: "the fingers are crossed"). Now a finger may swing abd degrees away from the middle of the hand and, the index and the little finger only, abdIn degrees toward it (flexed fingers converge): neighbours stay side by side */      // degrees of flexion and of angle round the axis wanted (the checks assert 120 and 150: this is the margin the solver aims at); gapTarget: mm, the bone surface a little inside the handle's
function chainPos3(root, e1, e2, lens, a1, f2, f3) { const dir = (a) => add(mul(e1, Math.cos(a)), mul(e2, Math.sin(a))), p = [root]; let a = a1, q = root; for (let i = 0; i < 3; i++) { if (i === 1) a += f2; if (i === 2) a += f3; q = add(q, mul(dir(a), lens[i])); p.push(q); } return p; }
/** One finger wrapped round the power-grip cylinder. mc: unit direction of the digit's own metacarpal in hand-local; palmDir: unit vector from the grip axis toward the palm, square to the axis. Returns { a1, f2, f3, abd, joints, tipGapMm, cost, flex, pad, gaps }. */
function solveWrapDigit({ root, e1, e2, lens, radii, kappa, lim, limLo = -lim, limHi = lim, parts, own, mc, palmDir, axisD, axisP, coarse = false, gt = WRAP.gapTarget }) {
  const perpOf = (q) => { const r = sub(q, axisP); return sub(r, mul(axisD, dot(r, axisD))); };
  const angRound = (q) => { const v = perpOf(q), l = len(v); if (l < 1e-9) return 0; return deg(Math.acos(clamp(dot(v, palmDir) / l, -1, 1))); };
  const eval1 = (abd, a1, f2, f3) => { const e1r = abd ? unit(rot(e1, e2, rad(abd))) : e1, p = chainPos3(root, e1r, e2, lens, rad(a1), rad(f2), rad(f3)), sm = samples(p, radii); let c = 0; const g = [];
    const boneR = [0, 0, Math.min(radii[1], radii[2]) * 0.95, 0, Math.min(radii[2], radii[3]) * 0.95];      // a bone is drawn as a tube of the smaller of its two joints' radii times 0.95 (js/xr_hands.js paint): that is the radius the surface is judged by
    for (let i = 0; i < sm.length; i++) { const [q, rr0] = sm[i], rr = boneR[i] || rr0, gap = (gapAll(parts, q) - rr) * 1000; g.push(gap); if (gap < -0.2) c += 150 * (gap + 0.2) * (gap + 0.2); if (i === 2 || i === 4) c += WRAP.midW * (gap - gt) * (gap - gt); else if (i === 5) c += WRAP.tipW * (gap - 0.4) * (gap - 0.4); }      // 2: middle phalanx, 4: distal phalanx, 5: the tip: ON the surface
    for (let i = 1; i < sm.length; i++) { const t = dot(sub(sm[i][0], axisP), axisD), ex = Math.max(own.lo - 0.004 - t, t - own.hi - 0.004, 0) * 1000; if (ex > 0) c += 8 * ex * ex; }      // a finger stays on the length of handle that was measured (past its ends is the hinge, the flange, the cap: not a cylinder of that radius)
    const b = [sub(root, mc), sub(p[1], p[0]), sub(p[2], p[1]), sub(p[3], p[2])], ang = (u, v) => deg(Math.acos(clamp(dot(unit(u), unit(v)), -1, 1))), flex = ang(b[0], b[1]) + ang(b[1], b[2]) + ang(b[2], b[3]), pad = angRound(p[3]);
    if (flex < WRAP.flexMin) c += 0.02 * sqr(WRAP.flexMin - flex); if (pad < WRAP.padMin) c += WRAP.padW * sqr(WRAP.padMin - pad);
    c += 0.002 * sqr(f3 - kappa * f2) + 0.01 * abd * abd; const tipGap = (partGap(own, sm[5][0]) - sm[5][1]) * 1000; return { c, g, flex, pad, tipGap, p }; };
  const R = { a1: [-20, 100], f2: [0, 110], f3: [0, 90] }; let best = null; const seeds = [];
  const sg = coarse ? 8 : 6; for (const abd of (coarse ? [limLo, 0, limHi] : [limLo, limLo / 2, 0, limHi / 2, limHi])) for (let a1 = R.a1[0]; a1 <= R.a1[1]; a1 += sg) for (let f2 = R.f2[0]; f2 <= R.f2[1]; f2 += sg) { const f3 = clamp(kappa * f2, R.f3[0], R.f3[1]), r = eval1(abd, a1, f2, f3); seeds.push({ c: r.c, v: [abd, a1, f2, f3] }); }
  seeds.sort((x, y) => x.c - y.c);
  const lo = [limLo, R.a1[0], R.f2[0], R.f3[0]], hi = [limHi, R.a1[1], R.f2[1], R.f3[1]];
  for (const sd of seeds.slice(0, coarse ? 2 : 3)) { let v = sd.v.slice(), cur = eval1(...v).c; for (let st = 4; st >= (coarse ? 0.5 : 0.25); st /= 2) { let moved = true, guard = 0; while (moved && guard++ < 40) { moved = false; for (let k = 0; k < 4; k++) for (const sg of [-1, 1]) { const w = v.slice(); w[k] = clamp(w[k] + sg * st, lo[k], hi[k]); const r = eval1(...w); if (r.c < cur - 1e-9) { cur = r.c; v = w; moved = true; } } } } if (!best || cur < best.c) best = { c: cur, v }; }
  const r = eval1(...best.v); return { a1: best.v[1], f2: best.v[2], f3: best.v[3], abd: best.v[0], joints: r.p, tipGapMm: r.tipGap, cost: r.c, flex: r.flex, pad: r.pad, gaps: r.g }; }

// ---------------------------------------------------------------- solving a grip
/** Solve the grip for ONE tracked hand and ONE instrument, in the hand's own frame.
 *  J: tracked joints (world arrays), R: tracked joint radii (metres) by joint name, side, def: a GRIPS entry,
 *  inst: { r: radius (m), along: [lo, hi] extent of the gripped part along +axis from the anchor (m), sign: +1 | -1 | 0 (0 = free: choose the one nearer the tracked hand), axisWorld: [x,y,z] (for choosing the sign) }.
 *  Returns null when the hand lacks joints, else { loc: joint name -> [a, v, f], axisL, anchorL, sign, tipGapsMm, palm, size, handFrame0, cyl }. */
export function solveGrip(J, R, side, def, inst) {
  const T = handFrame(J, side); if (!T) return null; const S = handSize(J), Lp = S.Lp, rr = (n) => drawRadius(n, R && R[n], S.handLen), P = PROPORTIONS;
  const loc = {}; for (const n of JOINTS) if (J[n]) loc[n] = toLocal(T, J[n]);
  // the grip axis in the hand's frame, and where it passes
  let axisL = unit(def.axis), anchorL, eL = null;
  { const th = loc['thumb-tip'], ix = loc['index-finger-tip']; if (th && ix) { const e0 = sub(th, ix), sep = len(e0); eL = sep < 0.008 ? unit([0.8, 0.45, -0.1]) : unit(e0); } }      // thumb tip to index tip, in the hand's frame: the line of a pinch
  if (def.axisExact) { axisL = unit(def.axis); anchorL = def.anchorL.slice(); }      // a held thing whose real axis and place were measured (js/xr_hands.js beginHeldGrip)
  else if (def.type === 'power') anchorL = [0, 0, def.palmAt * Lp];
  else { const th = loc['thumb-tip'], ix = loc['index-finger-tip']; const e = eL, sep = len(sub(th, ix)); axisL = unit(sub(axisL, mul(e, dot(axisL, e)))); anchorL = mul(add(sep > 0.03 ? add(ix, mul(e, 0.03)) : th, ix), 0.5); }      // between thumb and index fingertip (a grab is made with them together; an open hand is treated as if they were 3 cm apart)
  let sign = inst.sign || 1; if (!inst.sign && inst.axisWorld) { const dw = dirWorld(T, axisL); sign = dot(dw, inst.axisWorld) >= 0 ? 1 : -1; } axisL = mul(axisL, sign);
  const dirLocal = (w) => [dot(w, T.X), dot(w, T.Y), dot(w, T.F)];
  if (def.axisFromHand && inst.axisWorld) { axisL = unit(dirLocal(inst.axisWorld)); sign = 1; }      // a FIXED thing cannot be turned toward the hand: the grip takes the hand as it arrives (the thing's axis seen from the hand), so the hand is not swung to meet it
  // the thin direction of a flat thing (its faces face the thumb and the index finger): the pinch line made square to the axis, or the table's own direction
  let nL = def.axisFromHand && inst.nWorld ? unit(dirLocal(inst.nWorld)) : def.thinL ? unit(def.thinL) : eL ? eL : [0, 1, 0]; nL = unit(sub(nL, mul(axisL, dot(nL, axisL)))); if (len(nL) < 0.5) nL = [0, 1, 0];
  const slab = slabLocal(loc, rr, S); if (def.type === 'power') anchorL[1] = palmClearance(loc, rr, anchorL, axisL, inst, slab);      // the axis lies where the palm's own spheres just touch it
  let wL = cross(axisL, nL);
  // the parts of the held thing: coaxial cylinders and boxes along the one axis through the anchor (a syringe: barrel and thumb pad; a flat strip: one box)
  const buildPartsAt = (defs, aL, xL, nLc, wLc) => defs.map((q) => { const lo = q.along[0], hi = q.along[1]; if (q.shape === 'cloud') return cloudPart(q, aL, xL, nLc, wLc); if (q.shape === 'box') return { id: q.id, t: 'box', c: add(aL, mul(xL, (lo + hi) / 2)), u: [xL, nLc, wLc], h: [(hi - lo) / 2, q.half[0], q.half[1]], lo, hi, r: q.half[0] };
    return { id: q.id, t: 'cyl', p0: aL, d: xL, lo, hi, r: q.r }; });
  const defs0 = inst.parts && inst.parts.length ? inst.parts : [{ id: 'body', shape: 'cyl', r: inst.r, along: inst.along }];
  const nP = [0, 1, 0]; let relaxOn = false;
  /** One digit solved against `parts` (hand-local), aiming at the axis through aL: { result of solveDigit, names } or null. */
  const evalDigit = (d, parts, aL, xL, coarse = false) => {
    if (def.type === 'power' && d === 'thumb') parts = parts.map((q) => (q.t === 'cyl' ? { ...q, r: q.r + 0.0012 } : q));      // the handle is not a perfect cylinder: the thumb is kept 1.2 mm off the measured radius (its tip went 1.6 mm into the mesh at the large hand)
    const byId = Object.fromEntries(parts.map((q) => [q.id, q])), names = chainNames(d); if (names.some((n) => !loc[n])) return null; const lp = names.map((n) => loc[n]), lens = [dist(lp[0], lp[1]), dist(lp[1], lp[2]), dist(lp[2], lp[3])], radii = names.map(rr), root = lp[0];
    const restDir0 = sub(lp[1], lp[0]); let e1 = unit([restDir0[0], 0, restDir0[2]]);      // the digit's own direction in the palm plane
    if (def.type === 'power' && d !== 'thumb' && !def.noWrap && loc[`${d}-metacarpal`]) {      // a finger round a handle: wrapped (solveWrapDigit), not just touched
      const palmDir = slab ? palmContactDir(slab, aL, xL) : [0, -1, 0];
      // sideways: a finger may lean TOWARD the middle of the hand (flexed fingers converge) further than away from it; it may not fan out
      const out_ = def.wrapAbd != null ? def.wrapAbd : WRAP.abd, in_ = d === 'index-finger' || d === 'pinky-finger' ? Math.max(out_, WRAP.abdIn) : out_; let cx = 0, cz = 0, cn = 0; for (const f of FINGERS) { const q = loc[`${f}-phalanx-proximal`]; if (q) { cx += q[0]; cz += q[2]; cn++; } }
      const toC = cn ? [cx / cn - root[0], 0, cz / cn - root[2]] : [0, 0, 0], sgn = len(toC) > 1e-4 && dot(cross(e1, unit(toC)), nP) < 0 ? -1 : 1;      /* which way round nP turns this finger toward the middle of the knuckles */
      // the plane a wrapped finger bends in is its own METACARPAL's (the knuckle seen from the wrist), not the tracked proximal phalanx laid flat: on a curled hand that phalanx points into the palm, what is left of it in the palm's
      // plane is a few millimetres pointing anywhere, and the four fingers were sent off in four directions along the handle
      { const m_ = sub(root, loc[`${d}-metacarpal`]), mp = [m_[0], 0, m_[2]]; if (len(mp) > 0.004) e1 = unit(mp); }
      const s = solveWrapDigit({ root, e1, e2: nP, lens, radii, kappa: 0.7, lim: out_, limLo: sgn > 0 ? -out_ : -in_, limHi: sgn > 0 ? in_ : out_, parts, own: parts[0], mc: loc[`${d}-metacarpal`], palmDir, axisD: xL, axisP: aL, coarse, gt: def.wrapGap != null ? def.wrapGap : WRAP.gapTarget });
      return { names, touch: true, s: { ...s, a1: s.a1, f2: s.f2 } }; }
    const touch = def.touch[d] ? true : false, lim = d === 'thumb' ? 70 : 22, own = (def.touchPart && byId[def.touchPart[d]]) || parts[0];
    if (touch) { const reach = add(root, mul(e1, lens[0] + lens[1] * 0.6)), at = def.touchAt && def.touchAt[d] != null ? def.touchAt[d] : null, tq = at != null ? own.lo + at * (own.hi - own.lo) : dot(sub(reach, aL), xL), q = add(aL, mul(xL, clamp(tq, own.lo, own.hi))), dd = sub(q, root), dp = [dd[0], 0, dd[2]];
      if (len(dp) > 1e-4) { const ang = Math.atan2(dot(cross(e1, unit(dp)), nP), dot(e1, unit(dp))); e1 = unit(rot(e1, nP, clamp(ang, -rad(lim), rad(lim)))); } }
    const e2 = nP; const prior0 = def.curl[d]; const prior = prior0 === undefined ? null : prior0 === null ? anglesOf(lp, e1, e2) : prior0;
    const ranges = d === 'thumb' ? { a1: [-90, 100], f2: [-20, 80] } : { a1: [-20, 100], f2: [0, 115] }, kappa = d === 'thumb' ? 0.9 : 0.7;
    return { names, touch, s: solveDigit({ root, e1, e2, lens, radii, kappa, ranges, parts, own, touchTip: touch, prior: relaxOn && d === 'index-finger' ? [RELAX.a1, RELAX.pip] : prior, pw: relaxOn && d === 'index-finger' ? RELAX.w : undefined, coarse }) }; };
  // A thing with flat sides (a box or a sampled surface) cares which way its faces face and where along itself it is held: try 8 twists about the axis, 3 slides along it and 4 lifts off the palm on a box of the body's size, keep the one whose touching digits cost least
  // (a tripod round a probe cannot be had with the faces turned the wrong way: the index and middle fingers lie side by side across the knuckles), the thing kept off the palm's filling. Then the real part is solved at that twist and slide.
  const flatDefs = defs0.some((q) => q.shape === 'box' || q.shape === 'cloud');
  if (flatDefs && def.search !== false && def.type !== 'power' && !def.axisFromHand) {
    const proxy = defs0.map((q) => (q.shape === 'cloud' ? { id: q.id, shape: 'box', half: q.half, along: q.along } : q)), cands = [];
    for (let ti = 0; ti < 8; ti++) for (const sh of [-0.012, 0, 0.012]) for (const vs of [-0.015, 0, 0.015, 0.03]) { const nLc = unit(rot(nL, axisL, rad(ti * 45))), wLc = cross(axisL, nLc), aLc = add(add(anchorL, mul(axisL, sh)), [0, vs, 0]), pr = buildPartsAt(proxy, aLc, axisL, nLc, wLc); let c = 0;
      for (const d of DIGITS) { if (!def.touch[d]) continue; const r = evalDigit(d, pr, aLc, axisL, true); if (r) c += r.s.cost; }
      if (slab) { let inside = 0; const bx = pr[0]; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const pt = add(add(add(bx.c || aLc, mul(bx.u ? bx.u[0] : axisL, i * (bx.h ? bx.h[0] : 0.01))), mul(nLc, j * (bx.h ? bx.h[1] : 0.01))), mul(wLc, k * (bx.h ? bx.h[2] : 0.01))), e = sqr((pt[0] - slab.c[0]) / slab.h[0]) + sqr((pt[1] - slab.c[1]) / slab.h[1]) + sqr((pt[2] - slab.c[2]) / slab.h[2]); if (e < 1) inside++; } c += inside * 60; }
      cands.push({ c, nLc, wLc, aLc }); }
    cands.sort((x, y) => x.c - y.c); let best = cands[0];
    if (defs0.some((q) => q.shape === 'cloud')) { let bc = 1e18; for (const cd of cands.slice(0, 5)) { const pr = buildPartsAt(defs0, cd.aLc, axisL, cd.nLc, cd.wLc); let c = 0; for (const d of DIGITS) { const r = evalDigit(d, pr, cd.aLc, axisL, true); if (r) c += r.s.cost; } if (c < bc) { bc = c; best = cd; } } }      // the best few on the box are tried on the real surface
    nL = best.nLc; wL = best.wLc; anchorL = best.aLc; }
  // POWER GRIP: where along the palm the handle lies decides whether the four fingers can wrap it (a handle lying close behind the knuckles leaves the fingers too long for it and they overshoot it; one deeper in the palm, they fit): the places
  // the table allows are tried and the one whose four wrapped fingers cost least is kept. The axis direction and the palm clearance are the table's; only the place along the palm moves, and the hold FREE keeps the tracked wrist exactly whatever it is.
  if (def.type === 'power' && !def.noWrap && !def.axisExact) { const sg0 = axisL[0] < 0 ? -1 : 1, cands = [];      // two passes: every place with coarse fingers, then the best three with the finger solve in full
    for (const ad of def.axisTry || [null]) { const xL = ad == null ? axisL : mul(unit([Math.cos(rad(ad)), 0, Math.sin(rad(ad))]), sg0), nX = unit(sub(nL, mul(xL, dot(nL, xL)))), wX = cross(xL, nX);
      for (const pa of def.palmTry || [def.palmAt]) for (const lift of [-0.001, -0.0004, 0.0006]) { const aL = [0, 0, pa * Lp]; aL[1] = palmClearance(loc, rr, aL, xL, inst, slab) + lift; const pr = buildPartsAt(defs0, aL, xL, nX, wX), pg = slab ? palmGap(slab, aL, xL, inst.r) * 1000 : 0;
        const pen = 6 * Math.abs(pa - def.palmAt) + (pg > 0.8 ? 40 * sqr(pg - 0.8) : 0) + Math.abs(lift) * 500 + (ad == null ? 0 : 0.05 * Math.abs(ad - 22));      // lift: at most 2 mm off the palm (the check allows the palm's filling to be up to 3 mm from the handle)
        let c = pen; for (const d of FINGERS) { const r = evalDigit(d, pr, aL, xL, true); if (r) c += r.s.cost; } cands.push({ c, pen, aL, xL, nX, wX, pr }); } }
    cands.sort((u, v) => u.c - v.c); let best = null; for (const cd of cands.slice(0, 3)) { let c = cd.pen; for (const d of FINGERS) { const r = evalDigit(d, cd.pr, cd.aL, cd.xL, false); if (r) c += r.s.cost; } if (!best || c < best.c) best = { c, cd }; }
    anchorL = best.cd.aL; axisL = best.cd.xL; nL = best.cd.nX; wL = best.cd.wX; }
  // THE POINTING INDEX (9 Dec 2026, owner: "the index finger sticks straight out"): the emulator's pinch pose has the index nearly straight beyond its first knuckle, and a pinch on a thing that does not come to the hand (a knob, the bag) is drawn
  // with the finger as the tracked hand has it, so the pinching index pointed at the thing. For the pinch and rim grips the pinch point is slid back toward the wrist (hand-local, 0, 0.8, 1.6 or 2.2 cm, the first that does it) until the solved index has its
  // second joint bent at least RELAX.pip degrees with its tip on the surface; the hand is drawn that much nearer the thing, which the fixed-thing reach (3 cm of wrist) allows for. ENGINEERING ASSUMPTION: 32 degrees is a relaxed pinch's second knuckle.
  relaxOn = (def.type === 'pinch' || def.type === 'rim') && !!def.touch['index-finger'] && !def.noRelax && !def.axisExact;
  if (relaxOn) { let pick = null; for (const dl of [0, 0.008, 0.016, 0.022]) { const aL2 = [anchorL[0], anchorL[1], anchorL[2] - dl], pr = buildPartsAt(defs0, aL2, axisL, nL, wL), r = evalDigit('index-finger', pr, aL2, axisL, true); if (r && r.s.f2 >= RELAX.pip && Math.abs(r.s.tipGapMm) < 0.8) { pick = aL2; break; } } if (pick) anchorL = pick; else relaxOn = false; }      // none curls it with the tip on the surface: the finger is drawn as it was (the bag: a sampled surface the hand cannot be brought nearer to without the index going into it)
  let parts = buildPartsAt(defs0, anchorL, axisL, nL, wL); const cyl = parts[0];
  const twistL = def.twistL ? unit(sub(def.twistL, mul(axisL, dot(def.twistL, axisL)))) : null;      // an instrument that is not a plain cylinder (the laryngoscope: its blade): the hand-local direction its own side direction (rig.now().n) is laid along
  const out = { loc: {}, axisL, anchorL, nL, twistL, flat: parts.some((q) => q.t === 'box' || q.t === 'cloud'), exactN: parts.some((q) => q.t === 'cloud'), sign, tipGapsMm: {}, size: S, cyl, parts, T0: T, digits: {} };
  for (const n of ['wrist', 'thumb-metacarpal', ...FINGERS.map((f) => `${f}-metacarpal`), ...FINGERS.map((f) => `${f}-phalanx-proximal`)]) out.loc[n] = loc[n];      // the palm is rigid; knuckles are the roots of the fingers
  const solveOne = (d) => { const r = evalDigit(d, parts, out.anchorL, axisL); if (!r) return; const { names, s: sd, touch } = r;
    names.forEach((n, k) => { out.loc[n] = sd.joints[k]; }); out.digits[d] = { a1: sd.a1, f2: sd.f2, tipGapMm: sd.tipGapMm, touch }; if (touch) out.tipGapsMm[d] = +sd.tipGapMm.toFixed(2); };
  for (const d of DIGITS) solveOne(d);
  /** Solve some digits again against parts that have moved (a plunger pushed in under a thumb that stays on its pad): the parts' ranges are along the same axis from the same anchor. */
  out.redo = (digits, newDefs) => { parts = buildPartsAt(newDefs, out.anchorL, axisL, nL, wL); out.parts = parts; out.cyl = parts[0]; for (const d of digits) solveOne(d); };
  out.palm = { center: slab.c, half: slab.h };
  return out; }

// ---------------------------------------------------------------- putting the solved hand on the instrument
/** The hand's frame with the grip laid on the instrument: turned the least that puts the grip axis along the instrument's axis (u), anchored so the axis passes
 *  through the instrument's anchor point (g). Everything not forced keeps the tracked frame's rotation, so the wrist's twist about the axis and its swing are the person's. */
export function fitFrame(T, sol, u, g, n = null) {
  const dT = dirWorld(T, sol.axisL); let X = T.X, Y = T.Y, Z = T.Z, swingDeg = 0;
  const nl = sol.twistL || (sol.flat ? sol.nL : null);
  if (n && nl) {      // a flat thing: the axis AND its thin direction are laid along the held thing's own (the twist is the grip's, not the wrist's: the thing is carried rigid with the wrist afterwards, so nothing the person does is turned)
    const nW0 = dirWorld(T, nl), nW = unit(sub(nW0, mul(dT, dot(nW0, dT)))), A = [dT, nW, cross(dT, nW)], nt0 = unit(sub(n, mul(u, dot(n, u))));
    let best = null; for (const sg of (sol.exactN || sol.twistL ? [1] : [1, -1])) { const nt = mul(nt0, sg), B = [u, nt, cross(u, nt)], Rv = (v) => add(add(mul(B[0], dot(A[0], v)), mul(B[1], dot(A[1], v))), mul(B[2], dot(A[2], v))), tr = dot(B[0], A[0]) + dot(B[1], A[1]) + dot(B[2], A[2]), ang = Math.acos(clamp((tr - 1) / 2, -1, 1)); if (!best || ang < best.ang) best = { ang, Rv }; }
    X = best.Rv(T.X); Y = best.Rv(T.Y); Z = best.Rv(T.Z); swingDeg = deg(best.ang); }
  else { const ax = cross(dT, u), s = len(ax), c = clamp(dot(dT, u), -1, 1);
    if (s > 1e-9) { const k = unit(ax), ang = Math.atan2(s, c); X = rot(X, k, ang); Y = rot(Y, k, ang); Z = rot(Z, k, ang); } else if (c < 0) { X = mul(X, -1); Z = mul(Z, -1); }      // an exactly opposite axis cannot happen with the sign chosen by the tracked hand
    swingDeg = deg(Math.atan2(s, c)); }
  const F = mul(Z, T.sg), fr = { o: [0, 0, 0], X, Y, Z, F, sg: T.sg, side: T.side, q: qFromCols(X, Y, Z) }; fr.o = sub(g, dirWorld(fr, sol.anchorL));
  return { frame: fr, swingDeg }; }
/** A frame from an origin and the three columns of its rotation. */
export function frameFrom(o, X, Y, Z, sg, side) { return { o, X, Y, Z, F: mul(Z, sg), sg, side, q: qFromCols(X, Y, Z) }; }
/** A blend of two frames (rotation by slerp). */
export function blendFrame(A, B, t) { const q = qSlerp(A.q, B.q, t), [X, Y, Z] = colsFromQ(q); return { o: lerp(A.o, B.o, t), X, Y, Z, F: mul(Z, A.sg), sg: A.sg, side: A.side, q }; }

/** The per-hand state while an instrument is held: solve once, then every frame say where each joint is drawn. */
export class HandGrip {
  constructor(def, side) { this.def = def; this.side = side; this.sol = null; this.t = 0; this.holding = true; this.final = false; this.w = 0; this.last = null; this.swingDeg = 0; this.wristDevM = 0; }
  /** J, R: tracked joints and radii now. rig: { now() -> { g, u } , inst } (the instrument's grip frame in the room). shift: the old "carry the glove by this much" vector or null. */
  update(dt, J, R, rig, shift = null, frameW = null, Tover = null) {
    const T = Tover || handFrame(J, this.side); if (!T) return null; const now = rig.now(); if (!now) return null;
    if (!this.sol && HandGrip.solver && !this.syncOnly) {      // off the drawing thread (js/xr_grips_worker.js): the hand is drawn as tracked until the answer arrives
      if (!this.pending) { this.pending = true; let p = null; try { p = HandGrip.solver(J, R, this.side, this.def, { ...rig.inst, axisWorld: now.u, nWorld: now.n, sign: this.def.signFixed && !this.def.axisFromHand ? 1 : 0 }); } catch (e) { p = null; }
        if (!p) this.syncOnly = true; else p.then((r) => { if (r && r.sol) { this.sol = r.sol; this.solveMs = r.ms; this.offThread = true; } else this.syncOnly = true; }, () => { this.syncOnly = true; }); }
      if (!this.sol && !this.syncOnly) return null; }
    if (!this.sol) { const t0 = typeof performance !== 'undefined' ? performance.now() : 0; this.sol = solveGrip(J, R, this.side, this.def, { ...rig.inst, axisWorld: now.u, nWorld: now.n, sign: this.def.signFixed && !this.def.axisFromHand ? 1 : 0 }); this.solveMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0; if (!this.sol) return null; }
    if (this.def.live && rig.live && this.sol.redo) { const nd = rig.live(); if (nd) { const sig = nd.reduce((t, q) => t + q.along[0] + q.along[1], 0); if (this.liveSig == null || Math.abs(sig - this.liveSig) > 0.0008) { this.liveSig = sig; this.sol.redo(this.def.live, nd); } } }      // a digit that stays on a part that moves (the thumb on the plunger's pad): solved again when the part has moved by about a millimetre, not every frame (a solve every frame costs the frame time that the case clock runs on)
    this.t += dt; this.w = this.holding ? smooth(this.t / CFG.blend) : Math.max(0, this.w - dt / CFG.blend);
    const fit = fitFrame(T, this.sol, now.u, now.g, this.def.twistFree ? null : now.n); this.swingDeg = fit.swingDeg; const T2 = shift ? { ...T, o: add(T.o, shift) } : T, D = blendFrame(T2, fit.frame, frameW == null ? this.w : frameW);      // frameW: 0 while the instrument is posed from the hand (the displayed wrist IS the tracked wrist), up to 1 when the game holds the instrument elsewhere
    this.wristDevM = dist(fit.frame.o, T.o); const pos = {};
    for (const n of JOINTS) { const lt = J[n] ? toLocal(T, J[n]) : null, lg = this.sol.loc[n] || lt; if (!lt && !lg) continue; pos[n] = toWorld(D, lerp(lt || lg, lg, this.w)); }
    const palmLocal = this.sol.palm; this.last = { pos, frame: D, palm: { c: toWorld(D, palmLocal.center), half: palmLocal.half, frame: D }, w: this.w, fitFrame: fit.frame }; return this.last; }
  release() { this.holding = false; this.final = true; if (this.sol && this.sol.free) this.sol.free(); }
  /** For a hand that is drawn on a FIXED thing only while it is within reach (a knob, a plunger at the port): on = the displayed hand goes to the grip, off = it goes back to the tracked hand; both over CFG.blend and from wherever it is now. */
  setHolding(on) { if (on === this.holding || this.final) return; this.holding = on; if (on) { let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (smooth(m) < this.w) lo = m; else hi = m; } this.t = (lo + hi) / 2 * CFG.blend; } }
  done() { return !!this.final && this.w <= 0; }
}

// ---------------------------------------------------------------- the instruments in the room (reads the scene; does not change it)
const apply = (m, p) => { const e = m.elements; return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]]; };
const applyDir = (m, p) => { const e = m.elements; return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2], e[1] * p[0] + e[5] * p[1] + e[9] * p[2], e[2] * p[0] + e[6] * p[1] + e[10] * p[2]]; };
const colScale = (m) => { const e = m.elements; return Math.hypot(e[0], e[1], e[2]); };
/** Every vertex of every mesh at or under a node (a glTF node with several primitives is a group of meshes), in room coordinates. */
function meshVerts(node) { const o = []; if (!node) return o; node.updateWorldMatrix(true, true); node.traverse((m) => { const a = m.isMesh && m.geometry && m.geometry.attributes && m.geometry.attributes.position; if (!a) return; for (let i = 0; i < a.count; i++) o.push(apply(m.matrixWorld, [a.getX(i), a.getY(i), a.getZ(i)])); }); return o; }
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
/** The place and axis where a hand holds the laryngoscope handle or the tube, and the instrument's radius there measured from its own mesh.
 *  kit: the airway kit (js/or_tube.js): gripOf(tool) is the game's own grip point. Returns { inst, now(), tool } or null. */
export function instrumentRig(world, kit, tool, def, V3) {
  const gripNow = () => { const v = V3(); const r = kit && kit.gripOf ? kit.gripOf(tool, v) : null; return r ? [r.x, r.y, r.z] : null; }, gw = gripNow(); if (!gw) return null;
  if (tool === 'scope') { let best = null; world.scene.traverse((o) => { if (o.userData && o.userData.blade && o.getObjectByName && o.getObjectByName('handle')) { const m = o.getObjectByName('handle'); m.updateWorldMatrix(true, false); const c = apply(m.matrixWorld, [0, 0, 0]); const d = dist(c, gw); if (!best || d < best.d) best = { o, d }; } }); if (!best) return null;
    const W = best.o; W.updateWorldMatrix(true, true); const mesh = W.getObjectByName('handle'), gn = W.getObjectByName('grip'); gn.updateWorldMatrix(true, false); const inv = W.matrixWorld.clone().invert(), tl = (p) => { const e = inv.elements; return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]]; };
    const gl = tl(apply(gn.matrixWorld, [0, 0, 0])), ax = unit(gl), L0 = len(gl) * 0.55, L1 = len(gl) * 2.5, vs = meshVerts(mesh), mm = mesh.matrix ? mesh : null; void mm;
    const wv = vs.map((p) => tl(p)), band = wv.filter((p) => { const s = dot(p, ax); return s > L0 + 0.004 && s < L1 - 0.004; });
    if (band.length < 8) return null; const ctr = mul(band.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / band.length), rs = band.map((p) => { const d = sub(p, ctr), s = dot(d, ax); return len(sub(d, mul(ax, s))); }), r = median(rs) * colScale(W.matrixWorld);
    const sc = colScale(W.matrixWorld), sg = dot(sub(tl(gw), ctr), ax), s0 = L0, s1 = L1, sAnchor = clamp(s0 + (def.alongHinge || 0.04) / sc, s0, s1);
    // (the anchor is alongHinge metres from the hinge end of the handle; extents are along +axis, measured from the anchor)
    const inst = { r, along: [-(sAnchor - s0 - 0.004) * sc, (s1 - sAnchor - 0.004) * sc], sign: 0 };
    const tn = W.getObjectByName('blade_tip'), tipL = tn ? (tn.updateWorldMatrix(true, false), tl(apply(tn.matrixWorld, [0, 0, 0]))) : [0, 0.029, 0.144], bl = unit(sub(tipL, mul(ax, dot(tipL, ax))));      // the way the blade leaves the handle, square to the handle's axis (the model's own frame)
    return { tool, obj: W, inst, handleLenM: (s1 - s0) * sc, gripAxisS: sg, now() { W.updateWorldMatrix(true, false); const u = unit(applyDir(W.matrixWorld, ax)), c = apply(W.matrixWorld, add(ctr, mul(ax, sAnchor - dot(ctr, ax)))); return { g: c, u, n: unit(applyDir(W.matrixWorld, bl)) }; } }; }
  if (tool === 'tube') { const T = world.scene.getObjectByName('tracheal_tube'); if (!T) return null; const node = T.getObjectByName('tube'); if (!node) return null; const R0 = (kit.state && kit.state().tube && kit.state().tube.outerRadiusM) || 0.14;      // the part outside the teeth, where a hand holds the tube, is always the tube's own arc (ETT.R); bendRadiusM is the radius of the part INSIDE the teeth, which differs once the tube is seated (9 Dec 2026: taking a seated tube put the grip 9 mm along the shaft from where the airway holds it)
    T.updateWorldMatrix(true, true); const inv = T.matrixWorld.clone().invert(), tl = (p) => { const e = inv.elements; return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]]; };
    const sOf = (p) => R0 * Math.atan2(p[2], R0 - p[1]), cen = (sv) => [0, R0 * (1 - Math.cos(sv / R0)), R0 * Math.sin(sv / R0)], sg = sOf(tl(gw)), parts = []; let n = 0;
    // The tube is bent in place (js/or_tube.js: the vertices themselves are moved when the bend changes, tighter in the mouth, and the tube is carried by a matrix), so no model of its centre line stays true.
    // What stays true is arc length: the vertices within 2 cm either side of the place that was held, and within 7.5 mm of the centre line, are kept by index, and every frame the centre of those vertices is the place and the
    // line from the centre of the machine-side half to the centre of the patient-side half is the axis.
    node.traverse((m) => { const a = m.isMesh && m.geometry && m.geometry.attributes && m.geometry.attributes.position; if (!a) return; m.updateWorldMatrix(true, false); const idx = [], ss = []; for (let i = 0; i < a.count; i++) { const lp = tl(apply(m.matrixWorld, [a.getX(i), a.getY(i), a.getZ(i)])), sv = sOf(lp); if (Math.abs(sv - sg) < 0.02 && dist(lp, cen(sv)) < 0.0075) { idx.push(i); ss.push(sv); } } if (idx.length) { parts.push({ m, a, idx, ss }); n += idx.length; } });
    if (n < 24) return null;
    const axis = () => { let c = [0, 0, 0], hi = [0, 0, 0], lo = [0, 0, 0], nc = 0, nh = 0, nl = 0; for (const { m, a, idx, ss } of parts) { m.updateWorldMatrix(true, false); for (let k = 0; k < idx.length; k++) { const i = idx[k], q = apply(m.matrixWorld, [a.getX(i), a.getY(i), a.getZ(i)]); c = add(c, q); nc++; if (ss[k] > sg + 0.004) { hi = add(hi, q); nh++; } else if (ss[k] < sg - 0.004) { lo = add(lo, q); nl++; } } } return { g: mul(c, 1 / nc), u: unit(sub(mul(hi, 1 / Math.max(nh, 1)), mul(lo, 1 / Math.max(nl, 1)))) }; };
    const a0 = axis(), rs = []; for (const { m, a, idx } of parts) for (const i of idx) { const q = apply(m.matrixWorld, [a.getX(i), a.getY(i), a.getZ(i)]), d = sub(q, a0.g); rs.push(len(sub(d, mul(a0.u, dot(d, a0.u))))); }
    rs.sort((x, y) => x - y); return { tool, obj: T, inst: { r: rs[Math.floor(rs.length * 0.9)], along: [-0.03, 0.03], sign: 1 }, now: axis }; }      // the 90th percentile of the distances: the tube's outside surface (the mesh also has its inner wall)
  return null; }
