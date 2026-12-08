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
export const GRIPS = {
  scope: { id: 'scope', label: 'Laryngoscope handle', hand: 'left', type: 'power', release: 'either', wired: true, basis: 'engineering assumption / needs faculty review',
    note: 'Left-hand power (hammer) grip on the handle just below the blade hinge: the handle lies across the palm under the knuckles, slanted 22 degrees toward the index finger, four fingers wrap it, the thumb rests on the side of the handle toward the blade. Which face the palm is on is the tracked wrist\'s own twist.',
    axis: [Math.cos(rad(22)), 0, Math.sin(rad(22))], palmAt: 0.80, alongHinge: 0.040, touch: { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'], 'ring-finger': ['tip'], 'pinky-finger': ['tip'] },
    curl: { thumb: [35, 35], 'index-finger': [60, 80], 'middle-finger': [62, 82], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, signFree: true },
  tube: { id: 'tube', label: 'Tracheal tube', hand: 'right', type: 'pencil', release: 'either', wired: true, basis: 'engineering assumption / needs faculty review',
    note: 'Right-hand pencil-like hold about a third of the way along from the machine end: the tube lies between the pad of the thumb and the pad of the index finger, the middle finger supports it from below, the ring and little fingers are tucked. The tube end points the way the fingers point.',
    axis: [0.35, 0, 0.94], touch: { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [50, 60], 'ring-finger': [62, 82], 'pinky-finger': [66, 86] }, signFixed: true },
  syringe_barrel: { id: 'syringe_barrel', label: 'Syringe barrel', hand: 'either', type: 'pencil', release: 'pinch', wired: false, basis: 'engineering assumption', note: 'Held by the barrel between thumb and two fingers (the flange against the first finger), as in docs/pilot/HANDS.md.', axis: [0.25, 0, 0.97], touch: { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [50, 60], 'ring-finger': [62, 82], 'pinky-finger': [66, 86] }, signFixed: true },
  syringe_plunger: { id: 'syringe_plunger', label: 'Syringe plunger (pull or push)', hand: 'either', type: 'pinch', release: 'pinch', wired: false, basis: 'engineering assumption', note: 'Thumb pad on the thumb press (push) or thumb and a finger on the rod (pull): a pinch, released by the pinch alone.', axis: [0, 0, 1], touch: { thumb: ['tip'], 'index-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [60, 75], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, signFixed: true },
  face_mask: { id: 'face_mask', label: 'Face mask (C and E hold)', hand: 'left', type: 'cee', release: 'either', wired: false, basis: 'needs faculty review', note: 'Thumb and index finger make a C round the mask collar, the other three fingers lie along the jaw (the E). Defined as data; no mask object feeds it yet.', axis: [1, 0, 0], touch: { thumb: ['tip'], 'index-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [30, 25], 'ring-finger': [30, 25], 'pinky-finger': [30, 25] }, signFree: true },
  cuff_syringe: { id: 'cuff_syringe', label: 'Cuff syringe', hand: 'either', type: 'pencil', release: 'pinch', wired: false, basis: 'engineering assumption', note: 'As the syringe barrel; the plunger is pushed with the thumb.', axis: [0.25, 0, 0.97], touch: { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [50, 60], 'ring-finger': [62, 82], 'pinky-finger': [66, 86] }, signFixed: true },
  stylet_pull: { id: 'stylet_pull', label: 'Stylet (pull out)', hand: 'either', type: 'pinch', release: 'pinch', wired: false, basis: 'engineering assumption', note: 'Pinch on the stylet\'s ring and draw it straight back along the tube.', axis: [0, 0, 1], touch: { thumb: ['tip'], 'index-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [60, 75], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, signFixed: true },
  circuit_connector: { id: 'circuit_connector', label: 'Circuit connector (15 mm)', hand: 'either', type: 'power', release: 'either', wired: false, basis: 'engineering assumption', note: 'Held in the whole hand like a small handle.', axis: [Math.cos(rad(22)), 0, Math.sin(rad(22))], palmAt: 0.80, touch: { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'], 'ring-finger': ['tip'], 'pinky-finger': ['tip'] }, curl: { thumb: [35, 35], 'index-finger': [60, 80], 'middle-finger': [62, 82], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, signFree: true },
  vial: { id: 'vial', label: 'Drug vial', hand: 'either', type: 'power', release: 'either', wired: false, basis: 'engineering assumption', note: 'Held in the palm with the fingers round the body, neck toward the thumb.', axis: [Math.cos(rad(22)), 0, Math.sin(rad(22))], palmAt: 0.80, touch: { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'], 'ring-finger': ['tip'], 'pinky-finger': ['tip'] }, curl: { thumb: [35, 35], 'index-finger': [60, 80], 'middle-finger': [62, 82], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, signFree: true },
  dial: { id: 'dial', label: 'Dial or knob (turn)', hand: 'either', type: 'rim', release: 'pinch', wired: false, basis: 'engineering assumption', note: 'Thumb and index fingertips on the rim; the wrist\'s roll turns it (js/xr_hands.js).', axis: [0, 0, 1], touch: { thumb: ['tip'], 'index-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [60, 75], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, signFixed: true },
  ecg_clip: { id: 'ecg_clip', label: 'ECG lead clip', hand: 'either', type: 'pinch', release: 'pinch', wired: false, basis: 'engineering assumption', note: 'Pinched at the clip\'s jaws.', axis: [0, 0, 1], touch: { thumb: ['tip'], 'index-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [60, 75], 'ring-finger': [64, 84], 'pinky-finger': [66, 86] }, signFixed: true },
  probe: { id: 'probe', label: 'Oximeter probe', hand: 'either', type: 'pencil', release: 'pinch', wired: false, basis: 'engineering assumption', note: 'Held by its body between thumb and fingers.', axis: [0.25, 0, 0.97], touch: { thumb: ['tip'], 'index-finger': ['tip'], 'middle-finger': ['tip'] }, curl: { thumb: null, 'index-finger': null, 'middle-finger': [50, 60], 'ring-finger': [62, 82], 'pinky-finger': [66, 86] }, signFixed: true },
};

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
/** Cost of one pose of a digit (mm squared): penetration is heavy, a touching digit's tip is pulled to the surface, the rest pulls toward a preferred curl. */
function cost(cyl, p, radii, touchTip, prior, a1, f2, ranges) {
  let c = 0, tipGap = 0; for (const [q, rr, isTip] of samples(p, radii)) { const gap = (cylDist(cyl, q) - cyl.r - rr) * 1000; if (gap < -0.2) c += 25 * (gap + 0.2) * (gap + 0.2); if (isTip) tipGap = gap; }
  if (touchTip) c += 4 * tipGap * tipGap; if (prior) c += 0.0035 * (sqr(deg(a1) - prior[0]) + sqr(deg(f2) - prior[1])); return { c, tipGap }; }
const sqr = (x) => x * x;
/** Solve one digit: grid search over the first bend and the second bend, then refine. Returns { a1, f2, joints, tipGapMm, cost }. */
function solveDigit({ root, e1, e2, lens, radii, kappa, ranges, cyl, touchTip, prior }) {
  let best = null; const tryAt = (a1d, f2d) => { const a1 = rad(a1d), f2 = rad(f2d), p = chainPos(root, e1, e2, lens, a1, f2, kappa), r = cost(cyl, p, radii, touchTip, prior, a1, f2, ranges); if (!best || r.c < best.c) best = { c: r.c, a1: a1d, f2: f2d, tipGap: r.tipGap }; };
  for (let a = ranges.a1[0]; a <= ranges.a1[1]; a += 3) for (let f = ranges.f2[0]; f <= ranges.f2[1]; f += 3) tryAt(a, f);
  const c0 = best; for (let s = 1.5; s >= 0.2; s /= 2) { const b0 = best; for (let da = -3; da <= 3; da += s) for (let df = -3; df <= 3; df += s) tryAt(clamp(b0.a1 + da, ranges.a1[0], ranges.a1[1]), clamp(b0.f2 + df, ranges.f2[0], ranges.f2[1])); } void c0;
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
// ---------------------------------------------------------------- solving a grip
/** Solve the grip for ONE tracked hand and ONE instrument, in the hand's own frame.
 *  J: tracked joints (world arrays), R: tracked joint radii (metres) by joint name, side, def: a GRIPS entry,
 *  inst: { r: radius (m), along: [lo, hi] extent of the gripped part along +axis from the anchor (m), sign: +1 | -1 | 0 (0 = free: choose the one nearer the tracked hand), axisWorld: [x,y,z] (for choosing the sign) }.
 *  Returns null when the hand lacks joints, else { loc: joint name -> [a, v, f], axisL, anchorL, sign, tipGapsMm, palm, size, handFrame0, cyl }. */
export function solveGrip(J, R, side, def, inst) {
  const T = handFrame(J, side); if (!T) return null; const S = handSize(J), Lp = S.Lp, rr = (n) => drawRadius(n, R && R[n], S.handLen), P = PROPORTIONS;
  const loc = {}; for (const n of JOINTS) if (J[n]) loc[n] = toLocal(T, J[n]);
  // the grip axis in the hand's frame, and where it passes
  let axisL = unit(def.axis), anchorL;
  if (def.axisExact) { axisL = unit(def.axis); anchorL = def.anchorL.slice(); }      // a held thing whose real axis and place were measured (js/xr_hands.js beginHeldGrip)
  else if (def.type === 'power') anchorL = [0, 0, def.palmAt * Lp];
  else { const th = loc['thumb-tip'], ix = loc['index-finger-tip']; let e = sub(th, ix); const sep = len(e); e = sep < 0.008 ? unit([0.8, 0.45, -0.1]) : unit(e); axisL = unit(sub(axisL, mul(e, dot(axisL, e)))); anchorL = mul(add(sep > 0.03 ? add(ix, mul(e, 0.03)) : th, ix), 0.5); }      // between thumb and index fingertip (a grab is made with them together; an open hand is treated as if they were 3 cm apart)
  let sign = inst.sign || 1; if (!inst.sign && inst.axisWorld) { const dw = dirWorld(T, axisL); sign = dot(dw, inst.axisWorld) >= 0 ? 1 : -1; } axisL = mul(axisL, sign);
  const slab = slabLocal(loc, rr, S); if (def.type === 'power') anchorL[1] = palmClearance(loc, rr, anchorL, axisL, inst, slab);      // the axis lies where the palm's own spheres just touch it
  const cyl = { p0: anchorL, d: axisL, lo: inst.along[0], hi: inst.along[1], r: inst.r };
  const out = { loc: {}, axisL, anchorL, sign, tipGapsMm: {}, size: S, cyl, T0: T, digits: {} };
  for (const n of ['wrist', 'thumb-metacarpal', ...FINGERS.map((f) => `${f}-metacarpal`), ...FINGERS.map((f) => `${f}-phalanx-proximal`)]) out.loc[n] = loc[n];      // the palm is rigid; knuckles are the roots of the fingers
  const nL = [0, 1, 0];
  for (const d of DIGITS) {
    const names = chainNames(d); if (names.some((n) => !loc[n])) continue; const lp = names.map((n) => loc[n]), lens = [dist(lp[0], lp[1]), dist(lp[1], lp[2]), dist(lp[2], lp[3])], radii = names.map(rr), root = lp[0];
    const restDir0 = sub(lp[1], lp[0]); let e1 = unit([restDir0[0], 0, restDir0[2]]);      // the digit's own direction in the palm plane
    const touch = def.touch[d] ? true : false, lim = d === 'thumb' ? 70 : 22;
    if (touch) { const reach = add(root, mul(e1, lens[0] + lens[1] * 0.6)), tq = dot(sub(reach, anchorL), axisL), q = add(anchorL, mul(axisL, clamp(tq, cyl.lo, cyl.hi))), dd = sub(q, root), dp = [dd[0], 0, dd[2]];
      if (len(dp) > 1e-4) { const ang = Math.atan2(dot(cross(e1, unit(dp)), nL), dot(e1, unit(dp))); e1 = unit(rot(e1, nL, clamp(ang, -rad(lim), rad(lim)))); } }
    const e2 = nL; const prior0 = def.curl[d]; const prior = prior0 === undefined ? null : prior0 === null ? anglesOf(lp, e1, e2) : prior0;
    const ranges = d === 'thumb' ? { a1: [-90, 100], f2: [-20, 80] } : { a1: [-20, 100], f2: [0, 115] }, kappa = d === 'thumb' ? 0.9 : 0.7;
    const s = solveDigit({ root, e1, e2, lens, radii, kappa, ranges, cyl, touchTip: touch, prior });
    names.forEach((n, k) => { out.loc[n] = s.joints[k]; }); out.digits[d] = { a1: s.a1, f2: s.f2, tipGapMm: s.tipGapMm, touch }; if (touch) out.tipGapsMm[d] = +s.tipGapMm.toFixed(2); }
  out.palm = { center: slab.c, half: slab.h };
  return out; }

// ---------------------------------------------------------------- putting the solved hand on the instrument
/** The hand's frame with the grip laid on the instrument: turned the least that puts the grip axis along the instrument's axis (u), anchored so the axis passes
 *  through the instrument's anchor point (g). Everything not forced keeps the tracked frame's rotation, so the wrist's twist about the axis and its swing are the person's. */
export function fitFrame(T, sol, u, g) {
  const dT = dirWorld(T, sol.axisL), ax = cross(dT, u), s = len(ax), c = clamp(dot(dT, u), -1, 1); let X = T.X, Y = T.Y, Z = T.Z;
  if (s > 1e-9) { const k = unit(ax), ang = Math.atan2(s, c); X = rot(X, k, ang); Y = rot(Y, k, ang); Z = rot(Z, k, ang); } else if (c < 0) { X = mul(X, -1); Z = mul(Z, -1); }      // an exactly opposite axis cannot happen with the sign chosen by the tracked hand
  const F = mul(Z, T.sg), fr = { o: [0, 0, 0], X, Y, Z, F, sg: T.sg, side: T.side, q: qFromCols(X, Y, Z) }; fr.o = sub(g, dirWorld(fr, sol.anchorL));
  return { frame: fr, swingDeg: deg(Math.atan2(s, c)) }; }
/** A frame from an origin and the three columns of its rotation. */
export function frameFrom(o, X, Y, Z, sg, side) { return { o, X, Y, Z, F: mul(Z, sg), sg, side, q: qFromCols(X, Y, Z) }; }
/** A blend of two frames (rotation by slerp). */
export function blendFrame(A, B, t) { const q = qSlerp(A.q, B.q, t), [X, Y, Z] = colsFromQ(q); return { o: lerp(A.o, B.o, t), X, Y, Z, F: mul(Z, A.sg), sg: A.sg, side: A.side, q }; }

/** The per-hand state while an instrument is held: solve once, then every frame say where each joint is drawn. */
export class HandGrip {
  constructor(def, side) { this.def = def; this.side = side; this.sol = null; this.t = 0; this.holding = true; this.w = 0; this.last = null; this.swingDeg = 0; this.wristDevM = 0; }
  /** J, R: tracked joints and radii now. rig: { now() -> { g, u } , inst } (the instrument's grip frame in the room). shift: the old "carry the glove by this much" vector or null. */
  update(dt, J, R, rig, shift = null, frameW = null, Tover = null) {
    const T = Tover || handFrame(J, this.side); if (!T) return null; const now = rig.now(); if (!now) return null;
    if (!this.sol) { this.sol = solveGrip(J, R, this.side, this.def, { ...rig.inst, axisWorld: now.u, sign: this.def.signFixed ? 1 : 0 }); if (!this.sol) return null; }
    this.t += dt; this.w = this.holding ? smooth(this.t / CFG.blend) : Math.max(0, this.w - dt / CFG.blend);
    const fit = fitFrame(T, this.sol, now.u, now.g); this.swingDeg = fit.swingDeg; const T2 = shift ? { ...T, o: add(T.o, shift) } : T, D = blendFrame(T2, fit.frame, frameW == null ? this.w : frameW);      // frameW: 0 while the instrument is posed from the hand (the displayed wrist IS the tracked wrist), up to 1 when the game holds the instrument elsewhere
    this.wristDevM = dist(fit.frame.o, T.o); const pos = {};
    for (const n of JOINTS) { const lt = J[n] ? toLocal(T, J[n]) : null, lg = this.sol.loc[n] || lt; if (!lt && !lg) continue; pos[n] = toWorld(D, lerp(lt || lg, lg, this.w)); }
    const palmLocal = this.sol.palm; this.last = { pos, frame: D, palm: { c: toWorld(D, palmLocal.center), half: palmLocal.half, frame: D }, w: this.w, fitFrame: fit.frame }; return this.last; }
  release() { this.holding = false; }
  done() { return !this.holding && this.w <= 0; }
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
    return { tool, obj: W, inst, handleLenM: (s1 - s0) * sc, gripAxisS: sg, now() { W.updateWorldMatrix(true, false); const u = unit(applyDir(W.matrixWorld, ax)), c = apply(W.matrixWorld, add(ctr, mul(ax, sAnchor - dot(ctr, ax)))); return { g: c, u }; } }; }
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
