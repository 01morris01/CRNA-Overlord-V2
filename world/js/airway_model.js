/** airway_model.js: ONE anatomical state for direct laryngoscopy and tube passage. Pure: no three.js, no DOM, no clock.
 *  Importable in node (tools/airway_model.test.mjs). js/or_tube.js feeds it the real instruments' poses and draws what it says.
 *
 *  FRAME. Everything is in the frame of assets/models/airway/larynx_view.glb (tools/props/airway/build_larynx.py): metres,
 *  origin = the edge of the upper incisors, the patient UPRIGHT: +Y toward the top of the head, +Z toward the patient's
 *  front, +X toward the patient's left. The anatomy is read from that file's own anchors (anatomyFromGltf); anchors a later
 *  build of the asset adds (carina, bronchus_r, bronchus_l, esophagus_axis, uvula) are used when present, and an assumed
 *  place stands in when they are not (A.has says which).
 *
 *  WHAT IS FROM A SOURCE (behaviour only; no number here is from a source):
 *    Cooper, "Airway Management", Anesthesia for Medical Students ch. 2, pp. 49-50: the blade goes in at the right of the
 *      tongue, which is deflected leftward and compressed anteriorly; the Macintosh tip goes into the vallecula and the
 *      laryngoscope is lifted away from the operator in the plane of its handle, which, by pressure on the hyoepiglottic
 *      ligament, elevates the epiglottis; a straight blade goes posterior to the epiglottis and lifts it directly; levering
 *      on the upper incisors worsens the view ("the tip of the blade elevates the laryngeal axis"); external laryngeal
 *      pressure (backward, upward, rightward) may be applied when the view is inadequate; the sniffing position is customary;
 *      a stylet is withdrawn once the tube is a few centimetres beyond the larynx.
 *    Merck Manual Professional, "Tracheal Intubation": the cuff goes 1 to 2 cm past the cords; the depth at the teeth is
 *      usually 21 to 23 cm in adults; a stylet stops 1 to 2 cm short of the tube's tip.
 *  EVERYTHING ELSE IS A PROVISIONAL SIMULATION ASSUMPTION: every region, gain and tolerance is in ASSUME below with a
 *  comment. Nothing here is scored. gradeFromView (at the end) maps a rendered frame's counts to a grade of view: a recorded
 *  observation with a provisional rule, shown to no student.
 *
 *  SIMPLIFICATIONS (also listed for faculty in docs/pilot/faculty/airway-interaction-model.md)
 *    - The blade is known to the model by its TIP, the direction of its handle, the lift along the handle and the lever
 *      angle. Its body touches nothing in this model (the picture draws the real blade, so it still hides what is behind it).
 *    - Contact is a set of REGIONS round the asset's anchors (spheres and slabs), not a collision with the mucosa's surface.
 *    - Tissue does not push back: there is no force, no compliance, no bleeding, no swelling, no secretions, no trauma. The
 *      upper teeth are a recorded contact when the handle is levered, nothing more.
 *    - The epiglottis has ONE degree of freedom (the asset's epiglottis_lift morph, a straight-line blend). The same number
 *      places the leaf that the tube's path is tested against, so what is drawn and what blocks are the same leaf.
 *    - The tongue's displacement is three numbers (held under the blade, swept left, compressed by the lift). They drive the
 *      asset's tongue morphs when the asset has them; they do not change what blocks the tube.
 *    - The tube's tip is a POINT. In the mouth and pharynx it travels a straight line from where the tube crosses the teeth
 *      (at the right of the mouth) toward the place it is aimed at on a surface through the oesophageal inlet and the
 *      glottis; the tube is otherwise the rigid circular arc of its own radius through the teeth point and the tip, so the
 *      depth at the teeth is that arc's length. Once the tip is in a lumen the tube CONFORMS to it: each centimetre through
 *      the teeth is a centimetre along the lumen, and the tube is drawn as one circle of whatever radius gives that length
 *      between the teeth and the tip (it flexes; its real shape in the pharynx is not modelled). The tube's outside diameter is used against the tracheal and bronchial
 *      lumens; at the vocal folds the tip's centre must be inside the opening enlarged by FOLD_GIVE_M (the folds give way).
 *    - Past the folds the tip follows the tracheal axis to the carina and then one main bronchus; past the oesophageal inlet
 *      it follows the oesophageal axis. It cannot leave a lumen it is in except by being drawn back.
 *    - An epiglottis in the way stops a tip that is aimed forward; a tip that is not aimed forward at all slides behind it
 *      into the oesophageal route: an assumed rule standing in for a soft leaf.
 *    - No movement of the patient, no swallowing or laryngospasm, no change of the glottis with depth of relaxation unless
 *      the caller passes glottisOpen.
 */

// ---------------------------------------------------------------------------------------------------------------------
// THE ONE TABLE OF ASSUMPTIONS. [value, what it is and where it comes from]. "assumed" = an engineering choice awaiting faculty.
export const ASSUME = {
  // ---- the blade
  LIFT_M: [0.030, 'assumed: travel of the laryngoscope along its handle that counts as full lift (as in the first by-hand build)'],
  TEETH_IN_M: [0.012, 'assumed: the tip is "past the teeth" once it is this far along the mouth axis from the middle of the mouth opening'],
  VALL_SEAT_IN_M: [0.003, 'assumed: within this distance of the vallecula anchor the Macintosh tip is fully seated'],
  VALL_SEAT_OUT_M: [0.009, 'assumed: beyond this distance of the vallecula anchor the Macintosh tip is not seated at all (smooth between)'],
  MILLER_CAPTURE_START_M: [0.000, 'assumed: a straight blade begins to capture the epiglottis when its tip is level with the fallen epiglottis tip'],
  MILLER_CAPTURE_FULL_M: [0.006, 'assumed: ... and holds it fully once the tip is this far past (below) the epiglottis tip'],
  MILLER_POSTERIOR_M: [0.004, 'assumed: to pass UNDER the epiglottis the straight tip must be at least this far behind the mouth-to-vallecula line'],
  CAPTURE_HALF_WIDTH_M: [0.010, 'assumed: half-width of the epiglottis a straight tip can capture'],
  DEEP_BEFORE_ESO_M: [0.003, 'assumed: a tip within this distance (along the mouth axis) of the oesophageal inlet, or past it, is too deep: postcricoid / oesophageal'],
  DEEP_LARYNX_GAIN: [4.0, 'assumed: with a too-deep blade the lift carries the whole larynx forward: this many times the asset\'s 3 mm larynx_posterior morph, reversed (an extrapolation of that morph; the asset has no morph for it)'],
  LEVER_FREE_RAD: [0.05, 'assumed: the handle can rock back this far (about 3 degrees) with no effect'],
  LEVER_CONTACT_RAD: [0.10, 'assumed: rocked back this far (about 6 degrees) the blade bears on the upper incisors: dental contact is recorded'],
  LEVER_FULL_RAD: [0.26, 'assumed: rocked back this far (about 15 degrees) the lift has no effect on the epiglottis at all'],
  LEVER_AXIS_GAIN: [1.5, 'assumed size; direction from Cooper p. 50 ("the tip of the blade elevates the laryngeal axis"): full levering carries the larynx forward this many times the asset\'s 3 mm morph, reversed'],
  ELM_GAIN: [1.0, 'assumed size; direction from Cooper p. 49 (BURP): external laryngeal pressure is the asset\'s larynx_posterior morph at this weight (3 mm back, 3 mm toward the head; the rightward part is not in the asset)'],
  NEUTRAL_HEAD_CAP: [1.0, 'assumed: with the head not in the sniffing position the epiglottis elevates to at most this. SWITCHED OFF at 1.0: Cooper says the position is customary but gives no size for its effect, and at 0.85 it decided by a hair whether an aimed tube passed. The head position is still passed in and recorded; faculty to decide'],
  SCRIPTED_FAIL_CAP: [0.30, 'assumed: in an attempt a scenario or instructor has scripted to fail, the epiglottis elevates to at most this: a poor view and a blocked passage, in place of the engine\'s old 30 s timer'],
  SWEEP_FULL_M: [0.012, 'assumed: carrying the blade this far toward the patient\'s left after it entered sweeps the tongue fully'],
  GLOTTIS_OPEN_RELAXED: [1.0, 'assumed: the glottis_open morph used when the caller does not pass one (folds apart, as the asset draws them at 1)'],
  // ---- the epiglottis as a leaf (for the tube's path)
  EPI_BASE_UP_M: [0.008, 'assumed: the leaf\'s base (petiole) is this far above the anterior commissure'],
  EPI_BASE_FWD_M: [0.0025, 'assumed: ... and this far in front of it'],
  EPI_HALF_WIDTH_M: [0.012, 'assumed: half-width of the leaf'],
  INLET_RADIUS_M: [0.025, 'assumed: the epiglottis stops a tube only where it lies over the laryngeal inlet, within this distance of the middle of the glottis'],
  // ---- the tube and where it is aimed
  TUBE_SIDE_M: [0.012, 'assumed: the tube crosses the teeth this far to the patient\'s right of the middle (as in the first by-hand build)'],
  AIM_SPAN_AP_M: [0.030, 'assumed: full forward aim puts the tip\'s target this far in front of the oesophageal inlet (the glottis is about half way)'],
  AIM_SPAN_LAT_M: [0.020, 'assumed: full sideways aim puts the target this far to one side'],
  NO_STYLET_AUTHORITY: [0.4, 'assumed: with the stylet out the hand\'s aim moves the tip this fraction as far (the tube follows its own curve)'],
  NO_STYLET_ARC_BIAS: [0.2, 'assumed: with the stylet out the tube\'s own curve carries the target this fraction of the forward span forward'],
  FOLD_HALF_WIDTH_M: [0.0038, 'from the asset: the vocal processes are 3.8 mm from the midline at glottis_open = 1 (an assumed abduction, build_larynx.py)'],
  FOLD_GIVE_M: [0.002, 'assumed: the folds give way this much to a tube (the tube is wider than the opening as drawn)'],
  ESO_ZONE_AP_M: [0.003, 'assumed: a target less than this far in front of the oesophageal inlet takes the oesophageal route'],
  ESO_HALF_WIDTH_M: [0.010, 'assumed: half-width of the oesophageal inlet'],
  VESTIBULE_HALF_WIDTH_M: [0.011, 'assumed: beyond this far from the midline a target is in a piriform recess'],
  FOLD_ZONE_HALF_WIDTH_M: [0.008, 'assumed: beside the opening and within this of the midline the tip is on a vocal or vestibular fold; farther out, on an aryepiglottic fold'],
  ESO_IN_M: [0.005, 'assumed: past the inlet by this the tube is called oesophageal'],
  ESO_MAX_M: [0.14, 'assumed: the oesophageal route is followed no farther than this past the inlet'],
  TRACHEA_SNAP_M: [0.015, 'assumed: within this distance below the folds the tip is brought onto the tracheal axis'],
  TRACHEA_LEN_M: [0.120, 'assumed: vocal folds to carina when the asset has no carina anchor (the asset\'s trachea is cut 60 mm below the folds)'],
  BRONCHUS_R_DEG: [25, 'assumed: the right main bronchus leaves the tracheal axis by this angle (more in line than the left; not from either permitted source)'],
  BRONCHUS_L_DEG: [45, 'assumed: the left main bronchus leaves the tracheal axis by this angle'],
  BRONCHUS_LEFT_AIM: [0.5, 'assumed: at the carina the tip takes the left main bronchus only if it is aimed at least this far toward the patient\'s left; otherwise the right'],
  BRONCHUS_MAX_M: [0.030, 'assumed: a main bronchus is followed no farther than this past the carina'],
  TRACHEA_DIAMETER_M: [0.017, 'assumed: tracheal lumen (reported against the tube\'s outside diameter; not used to block)'],
  // ---- the view report (pixel counts from the eye; js/or_view.js)
  SEEN_MIN_PX: [6, 'assumed: a structure with fewer visible pixels than this in a 96 x 96 identity picture is reported as not seen (the picture is 256 x 256 now and the number is scaled by its area: viewReport)'],
  FOLDS_SEEN_FRACTION: [0.25, 'assumed: the vocal folds are reported as seen when a quarter of either half of them (as it shows fully exposed, with nothing in the mouth) is visible; a blade in the mouth hides part of them even in the best view'],
  SEEN_MIN_FRACTION: [0.2, 'assumed: ... and so is one showing less than this fraction of what it shows fully exposed'],
  // ---- the grade of the view as rendered (gradeFromView below): how a picture is turned into the words of the Cormack-Lehane / Yentis-Lee definitions
  GRADE_EPIGLOTTIS: [0.10, 'assumed: the epiglottis counts as visible for the grade when at least this fraction of what it shows in the reference (lifted, nothing in the way) is visible'],
  GRADE_ARYTENOIDS: [0.15, 'assumed: the arytenoids count as visible for the grade when at least this fraction of them (as they show fully exposed from the same eye) is visible'],
  GRADE_ORIGIN: [0.03, 'assumed: any of the vocal folds at all: at least this fraction of the folds\' fully exposed pixels. With less than GRADE_2A_CORDS this is read as "the very posterior origin of the cords" (2b)'],
  GRADE_2A_CORDS: [0.20, 'assumed: "part of the cords visible" (2a) is read as at least this fraction of the folds\' fully exposed pixels visible'],
  GRADE_1_CORDS: [0.50, 'assumed: "most of the glottis visible" (grade 1) is read as at least half of the folds\' fully exposed pixels visible, with the opening between them'],
  GRADE_OPENING: [0.15, 'assumed: ... the opening counts as visible when at least this fraction of the tracheal lumen seen between the folds in the reference is visible'],
};
const K = (k) => ASSUME[k][0];
/** The table as { name: { value, note } } for documents and for state(). */
export const assumptions = () => Object.fromEntries(Object.entries(ASSUME).map(([k, [value, note]]) => [k, { value, note }]));

// ---------------------------------------------------------------------------------------------------------------------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, x) => { if (a === b) return x >= b ? 1 : 0; const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const dist = (a, b) => len(sub(a, b)), rotQ = (q, v) => { const [x, y, z, w] = q, t = mul(cross([x, y, z], v), 2); return add(add(v, mul(t, w)), cross([x, y, z], t)); };
export const vec = { add, sub, mul, dot, len, unit, cross, lerp, dist };

/** The anatomy from the asset's own glTF JSON (the parsed JSON chunk of larynx_view.glb): node translations and rotations, and the root's extras. */
export function anatomyFromGltf(json, override = {}) {
  const nodes = Object.fromEntries((json.nodes || []).map((n) => [n.name, n])), root = nodes.larynx_view || {}, ex = root.extras || {};
  const P = (n) => (nodes[n] ? (nodes[n].translation || [0, 0, 0]).slice() : null), Z = (n) => (nodes[n] && nodes[n].rotation ? unit(rotQ(nodes[n].rotation, [0, 0, 1])) : null);
  const morphs = ((json.meshes || []).find((m) => m.name === 'mucosa') || {}).extras; const lift0 = ex.anchors_at_lift_0 || {};
  return anatomy({ incisors_upper: P('incisors_upper') || [0, 0, 0], incisors_lower: P('incisors_lower'), eye: P('eye'), vallecula: P('vallecula'), vallecula_0: lift0.vallecula, epiglottis_tip: P('epiglottis_tip'), epiglottis_tip_0: lift0.epiglottis_tip, mac_tip_seat_0: lift0.mac_tip_seat, miller_tip_seat_0: lift0.miller_tip_seat, vocal_process_l: P('vocal_process_l'), vocal_process_r: P('vocal_process_r'),
    glottis_center: P('glottis_center'), anterior_commissure: P('anterior_commissure'), posterior_commissure: P('posterior_commissure'), arytenoid_l: P('arytenoid_l'), arytenoid_r: P('arytenoid_r'), arytenoid_closed_dx_m: ex.arytenoid_closed_dx_m,
    esophagus_inlet: P('esophagus_inlet'), trachea_axis: P('trachea_axis'), trachea_dir: Z('trachea_axis'), carina: P('carina'), bronchus_r: P('bronchus_r'), bronchus_l: P('bronchus_l'), esophagus_axis: P('esophagus_axis'), esophagus_dir: Z('esophagus_axis'), uvula: P('uvula'),
    morphs: (morphs && morphs.targetNames) || [], ...override });
}

/** The anatomy from anchor positions (asset frame, metres). Anything missing that can be assumed is, and A.has says what was really there. */
export function anatomy(a) {
  for (const k of ['incisors_lower', 'vallecula', 'epiglottis_tip', 'glottis_center', 'anterior_commissure', 'posterior_commissure', 'arytenoid_l', 'arytenoid_r', 'esophagus_inlet']) if (!a[k]) throw new Error('airway_model: the asset has no anchor ' + k);
  const A = { incU: a.incisors_upper || [0, 0, 0], incL: a.incisors_lower, eye: a.eye || null, vall1: a.vallecula, vall0: a.vallecula_0 || a.vallecula, epi1: a.epiglottis_tip, epi0: a.epiglottis_tip_0 || a.epiglottis_tip, glottis: a.glottis_center, ac: a.anterior_commissure, pc: a.posterior_commissure,
    aryL: a.arytenoid_l, aryR: a.arytenoid_r, aryClosedDx: a.arytenoid_closed_dx_m || 0, eso: a.esophagus_inlet, morphs: a.morphs || [],
    has: { carina: !!a.carina, bronchi: !!(a.bronchus_r && a.bronchus_l), esophagus_axis: !!(a.esophagus_axis && a.esophagus_dir), uvula: !!a.uvula, lift0: !!a.vallecula_0, tongue: (a.morphs || []).includes('tongue_left') } };
  A.macSeat = a.mac_tip_seat_0 || A.vall0; A.millerSeat = a.miller_tip_seat_0 || null; A.foldHalf = a.vocal_process_l && a.vocal_process_r ? Math.abs(a.vocal_process_l[0] - a.vocal_process_r[0]) / 2 : K('FOLD_HALF_WIDTH_M'); Object.assign(A.has, { seats: !!(a.mac_tip_seat_0 && a.miller_tip_seat_0), vocal_processes: !!(a.vocal_process_l && a.vocal_process_r), epiglottis_mid: A.morphs.includes('epiglottis_lift_mid'), epiglottis_down: A.morphs.includes('epiglottis_down') });      /* a later build of the asset says where each blade's tip seats and where the vocal processes are */
  A.mouth = lerp(A.incU, A.incL, 0.5);                                   // the middle of the mouth opening
  A.u = unit(sub(A.macSeat, A.mouth));                                     // the mouth axis: from the middle of the mouth opening to the vallecula
  A.w = unit(sub([0, 0, 1], mul(A.u, A.u[2])));                           // across it, toward the patient's front (the tongue's side); the upper teeth are on the other side
  A.dAlong = (p) => dot(sub(p, A.mouth), A.u); A.aFront = (p) => dot(sub(p, A.mouth), A.w);
  A.tracheaDir = a.trachea_dir ? unit(a.trachea_dir) : unit(sub(a.trachea_axis || add(A.glottis, [0, -1, -0.22]), A.glottis));
  A.tracheaLen = a.carina ? dot(sub(a.carina, A.glottis), A.tracheaDir) : K('TRACHEA_LEN_M'); A.carina = add(A.glottis, mul(A.tracheaDir, A.tracheaLen));
  const side = (deg, sx) => { const t = deg * Math.PI / 180; return unit(add(mul(A.tracheaDir, Math.cos(t)), [sx * Math.sin(t), 0, 0])); };
  A.bronR = a.bronchus_r ? unit(sub(a.bronchus_r, A.carina)) : side(K('BRONCHUS_R_DEG'), -1); A.bronL = a.bronchus_l ? unit(sub(a.bronchus_l, A.carina)) : side(K('BRONCHUS_L_DEG'), 1);      // the patient's right is -X
  A.esoDir = a.esophagus_dir ? unit(a.esophagus_dir) : A.tracheaDir; A.esoAxisP = a.esophagus_axis || A.eso;
  A.aimFwd = unit(sub(A.glottis, A.eso));                                // on the aim surface: from the oesophageal inlet toward the glottis
  A.epiBase = add(A.ac, [0, K('EPI_BASE_UP_M'), K('EPI_BASE_FWD_M')]);
  A.epiTip = (e) => lerp(A.epi0, A.epi1, clamp(e, 0, 1));                 // the asset's own straight-line blend
  A.tubeEntry = [-K('TUBE_SIDE_M'), A.mouth[1], A.mouth[2]];
  A.depth = { teeth: K('TEETH_IN_M'), vallecula: A.dAlong(A.macSeat), epiglottisTip: A.dAlong(A.epi0), deep: A.dAlong(A.eso) - K('DEEP_BEFORE_ESO_M'), glottis: A.dAlong(A.glottis) };
  return A;
}

// ---------------------------------------------------------------------------------------------------------------------
// THE BLADE
/** One step of the blade's contact and what it does to the anatomy.
 *  inp: { blade: 'mac' | 'miller', tip: [x, y, z] (where the tip really is), handle: [x, y, z] (unit, up the handle), liftM (metres moved along the handle),
 *         lever (radians the handle is rocked back toward the upper teeth), sweep (0..1, how far the tongue has been carried left: see sweepOf), elm (bool),
 *         head: 'sniff' | anything else, glottisOpen (0..1, optional), scriptedFail (bool), jaw (0..1, optional) }
 *  out: { contact, teeth, seat, depthM, lateralM, liftN, leverLoss, epiglottis (0..1), tongue: { left, compress }, larynx: { posterior, anterior }, morphs, pastTeeth } */
export function bladeStep(A, inp) {
  if (!inp || !inp.tip) return { contact: 'none', teeth: false, seat: 0, depthM: 0, lateralM: 0, liftN: 0, leverLoss: 0, epiglottis: 0, tongue: { left: 0, compress: 0 }, larynx: { posterior: inp && inp.elm ? K('ELM_GAIN') : 0, anterior: 0 }, pastTeeth: false,
    morphs: morphsOf(A, 0, inp && inp.elm ? K('ELM_GAIN') : 0, 0, 0, inp || {}) };
  const liftM = Math.max(0, inp.liftM || 0), liftN = clamp(liftM / K('LIFT_M'), 0, 1), lever = Math.max(0, inp.lever || 0), tip0 = sub(inp.tip, mul(inp.handle || A.w, liftM));      // where the tip bears with no lift
  const d = A.dAlong(tip0), a = A.aFront(tip0), x = tip0[0], D = A.depth, pastTeeth = d >= D.teeth, leverLoss = smooth(K('LEVER_FREE_RAD'), K('LEVER_FULL_RAD'), lever), teeth = pastTeeth && lever >= K('LEVER_CONTACT_RAD');
  let contact = 'none', seat = 0, e = 0, ant = 0;
  if (pastTeeth) {
    if (d >= D.deep) contact = 'too_deep';
    else if (inp.blade === 'miller') {
      if (A.millerSeat) { seat = 1 - smooth(K('VALL_SEAT_IN_M'), K('VALL_SEAT_OUT_M'), dist(tip0, A.millerSeat)); contact = seat > 0 ? 'epiglottis_captured' : 'tongue'; }      /* the asset says where a straight tip holds the epiglottis: under its tip */
      else {
      const under = d - D.epiglottisTip, ok = a <= -K('MILLER_POSTERIOR_M') && Math.abs(x) <= K('CAPTURE_HALF_WIDTH_M');
      if (under >= K('MILLER_CAPTURE_START_M') && ok) { contact = 'epiglottis_captured'; seat = smooth(K('MILLER_CAPTURE_START_M'), K('MILLER_CAPTURE_FULL_M'), under); if (seat <= 0) seat = 0.02; }
      else contact = 'tongue'; }
    } else {
      seat = 1 - smooth(K('VALL_SEAT_IN_M'), K('VALL_SEAT_OUT_M'), dist(tip0, A.macSeat));
      contact = seat > 0 ? 'vallecula' : d > D.vallecula ? 'epiglottis_folded' : 'tongue';
    }
    if (contact === 'vallecula' || contact === 'epiglottis_captured') e = seat * liftN * (1 - leverLoss);      // Cooper: lifted in the plane of the handle; levering does not lift
    if (contact === 'too_deep') ant += liftN * K('DEEP_LARYNX_GAIN');      // behind the larynx the blade holds neither the vallecula nor the epiglottis: nothing is elevated (the leaf stays over the inlet) and the whole larynx rides forward on the blade
    ant += leverLoss * K('LEVER_AXIS_GAIN');
  }
  if (inp.head !== 'sniff') e = Math.min(e, K('NEUTRAL_HEAD_CAP')); if (inp.scriptedFail) e = Math.min(e, K('SCRIPTED_FAIL_CAP'));
  const post = inp.elm ? K('ELM_GAIN') : 0, tongue = { left: pastTeeth ? clamp(inp.sweep || 0, 0, 1) : 0, compress: contact === 'none' ? 0 : liftN, held: pastTeeth ? clamp((d - D.teeth) / Math.max(0.01, D.vallecula * 0.5 - D.teeth), 0, 1) : 0 };
  return { contact, teeth, seat: +seat.toFixed(4), depthM: d, lateralM: x, frontM: a, liftN, leverLoss, epiglottis: e, tongue, larynx: { posterior: post, anterior: ant }, pastTeeth, morphs: morphsOf(A, e, post, ant, tongue, { ...inp, pushedDown: contact === 'epiglottis_folded' || (contact === 'too_deep' && inp.blade !== 'miller') }) };
}
function morphsOf(A, e, post, ant, tongue, inp) {
  const m = { epiglottis_lift: e, glottis_open: inp.glottisOpen == null ? K('GLOTTIS_OPEN_RELAXED') : clamp(inp.glottisOpen, 0, 1), larynx_posterior: post - ant };
  if (A.has.epiglottis_mid) m.epiglottis_lift_mid = 4 * e * (1 - e);      /* the asset's corrective for its straight-line blend */
  if (A.has.epiglottis_down) m.epiglottis_down = inp.pushedDown ? 1 : 0;
  if (A.has.tongue) { const held = tongue ? clamp(tongue.held || 0, 0, 1) : 0; m.tongue_compress = held; m.tongue_left = inp.blade === 'miller' ? 0 : held * (tongue ? tongue.left : 0); if (inp.mouthOpen != null) m.mouth_open = clamp(inp.mouthOpen, 0, 1); }      /* the asset's tongue is pressed forward wherever a blade lies on it (its hollow is the blade's place), and swept left as the Macintosh was carried */
  return m;
}
/** How far the tongue has been swept: the blade's travel toward the patient's left (+X) since it passed the teeth, as a fraction of SWEEP_FULL_M.
 *  entryX is where the tip was (X) when it passed the teeth; a blade put straight down the middle has swept nothing. */
export const sweepOf = (entryX, x) => clamp((x - entryX) / K('SWEEP_FULL_M'), 0, 1);

// ---------------------------------------------------------------------------------------------------------------------
// THE TUBE
/** The tube's own dimensions from the JSON in ett_75.glb's root extras (tools/props/airway/build_ett.py). */
export function tubeFrom(j = {}) {
  const c = j.cuff || {}; return { id: (j.size_id_mm || 7.5) / 1000, od: +((j.od_mm || 10.2) / 1000).toFixed(6), len: (j.length_mm || 320) / 1000, R: (j.radius_of_curvature_mm || 140) / 1000,
    cuff0: (c.distal_shoulder_from_tip_mm ?? 22) / 1000, cuff1: ((c.distal_shoulder_from_tip_mm ?? 22) + (c.length_mm ?? 42)) / 1000, cuffD: (c.inflated_diameter_mm || 27) / 1000, marks: (j.marks_from_tip_mm || [160, 180, 200, 220, 240, 260, 280]).map((m) => m / 1000) };
}
/** The straight-line distance between two points of a circular arc of radius R that are s apart along it, and the reverse. */
export const chordOf = (s, R) => 2 * R * Math.sin(clamp(s / (2 * R), 0, Math.PI / 2)), arcOf = (c, R) => 2 * R * Math.asin(clamp(c / (2 * R), 0, 1));
export const tubeNew = () => ({ cleared: false, L: 0, route: 'pharynx', q: 0, gate: null, blocked: null, deflected: false, side: null, state: 'in_mouth', tip: null, aim: [0, 0], stop: null });

/** Where the tip is aimed: a point of the surface through the oesophageal inlet (aim 0, 0) and the glottis. aim = [toward the patient's left, forward], each -1..1. */
export function aimPoint(A, aim, stylet) {
  const k = stylet ? 1 : K('NO_STYLET_AUTHORITY'), ax = clamp(aim[0], -1, 1) * k, ay = clamp(aim[1], -1, 1) * k + (stylet ? 0 : K('NO_STYLET_ARC_BIAS'));
  const X = ax * K('AIM_SPAN_LAT_M'), F = ay * K('AIM_SPAN_AP_M'); return { p: add(add(A.eso, mul(A.aimFwd, F)), [X, 0, 0]), X, F, eff: [ax, ay] };
}
/** What lies at a point of the aim surface (X to the patient's left, F in front of the oesophageal inlet): 'trachea', 'esophagus' or the structure that stops the tip. */
export function zoneAt(A, X, F, glottisOpen = 1) {
  const Fpc = dot(sub(A.pc, A.eso), A.aimFwd), Fac = dot(sub(A.ac, A.eso), A.aimFwd), give = K('FOLD_GIVE_M'), ax = Math.abs(X);
  if (ax > K('VESTIBULE_HALF_WIDTH_M')) return 'piriform_recess';
  if (F < K('ESO_ZONE_AP_M')) return ax <= K('ESO_HALF_WIDTH_M') ? 'esophagus' : 'piriform_recess';
  if (F < Fpc - give) return 'arytenoid';
  if (F > Fac + give) return 'anterior_commissure';
  const half = (A.foldHalf * clamp(glottisOpen, 0, 1)) * clamp((Fac - F) / (Fac - Fpc), 0, 1) + give;      // the opening is a triangle: widest between the vocal processes, a point at the anterior commissure
  if (ax <= half) return 'trachea';
  return ax <= K('FOLD_ZONE_HALF_WIDTH_M') ? 'vocal_fold' : 'aryepiglottic_fold';
}
/** Does the straight path P0 -> P1 cross the epiglottis leaf at elevation e? Returns null or { t (0..1 along the path), along (0 at the leaf's base .. 1 at its tip) }. */
export function leafHit(A, e, P0, P1) {
  const B = A.epiBase, a = sub(A.epiTip(e), B), n = unit(cross(a, [1, 0, 0])), den = dot(sub(P1, P0), n); if (Math.abs(den) < 1e-9) return null;
  const t = dot(sub(B, P0), n) / den; if (t <= 0 || t >= 1) return null; const H = lerp(P0, P1, t), along = dot(sub(H, B), a) / dot(a, a);
  const leaf = along < 0 || along > 1 || Math.abs(H[0] - B[0]) > K('EPI_HALF_WIDTH_M') || dist(H, A.glottis) > K('INLET_RADIUS_M') ? null : { t, along };      /* only where the leaf lies over the inlet: lifted against the tongue base it is out of the tube's way */
  return leaf || wallHit(A, P0, P1);
}
/** The front wall of the larynx below the leaf: from the anterior commissure up to the leaf's base. A path that comes at the glottis from in front of it meets it. */
function wallHit(A, P0, P1) { const a = sub(A.epiBase, A.ac), n = unit(cross(a, [1, 0, 0])), den = dot(sub(P1, P0), n); if (Math.abs(den) < 1e-9) return null; const t = dot(sub(A.ac, P0), n) / den; if (t <= 0 || t >= 1) return null; const H = lerp(P0, P1, t), k = dot(sub(H, A.ac), a) / dot(a, a); return k < 0 || k > 1 || Math.abs(H[0]) > K('EPI_HALF_WIDTH_M') ? null : { t, along: 0, wall: true }; }
function routePoint(A, s, q) {      // the tip, q metres past the gate
  const g = s.gate.p;
  if (s.route === 'esophagus') { const k = Math.min(q, 0.01) / 0.01, on = add(A.eso, mul(A.esoDir, q)); return lerp(add(g, mul(A.esoDir, q)), on, k); }      // onto the oesophageal axis over the first centimetre
  const snap = K('TRACHEA_SNAP_M'), on = (x) => add(A.glottis, mul(A.tracheaDir, x));
  if (q <= snap) return lerp(g, on(snap), q / snap);
  if (q <= A.tracheaLen) return on(q);
  return add(A.carina, mul(s.side === 'left' ? A.bronL : A.bronR, q - A.tracheaLen));
}
/** The length of the tube's own centre line from the teeth point E to its tip when the tip is q metres down the lumen: the tube CONFORMS to the route, so its centre line is the
 *  circle through E, the gate G (where the tip entered the lumen) and the tip, and the length is that circle's arc from E to the tip. (It used to be Lg + q, with the drawn tube a
 *  circle through E and the tip only: it passed several millimetres off the gate, through the arytenoids in the picture.) Over the first 20 mm the arc is blended into Lg, the
 *  free arc to the gate, so that the length is continuous as the tip crosses the folds. EVERYTHING that reads "how much tube is out of the teeth" reads this one length. */
export function lumenLen(A, s, E, Lg, q) {
  if (q <= 0) return Lg;      // at the gate itself the circle is not defined by three points: it is the free arc
  const G = s.gate.p, Q = routePoint(A, s, q), a = dist(E, G), b = dist(G, Q), c = dist(E, Q), x2 = len(cross(sub(G, E), sub(Q, E)));
  const via = (Qp) => { const bb = dist(G, Qp), cc = dist(E, Qp), xx = len(cross(sub(G, E), sub(Qp, E))); if (xx < 1e-9) return cc; const rho = a * bb * cc / (2 * xx); return 2 * rho * Math.asin(clamp(cc / (2 * rho), 0, 1)); };
  const eps = 0.001, delta = Lg - via(routePoint(A, s, eps)) - eps, fade = Math.max(0, 1 - q / 0.02);
  return (x2 < 1e-9 ? c : via(Q)) + delta * fade;
}
/** The q at which lumenLen = L (monotone: bisection). */
function solveQ(A, s, E, Lg, L, max) { if (L <= Lg) return 0; if (lumenLen(A, s, E, Lg, max) <= L) return max; let lo = 0, hi = max; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (lumenLen(A, s, E, Lg, m) < L) lo = m; else hi = m; } return (lo + hi) / 2; }
/** One step of the tube. s: the state (tubeNew()); it is changed and returned.
 *  inp: { dL (metres advanced through the teeth; negative withdraws), keepTip (bool: hold the tip's place in a lumen and let the depth at the teeth follow a changed entry), entry ([x, y, z] asset frame: where the tube crosses the plane of the incisors' edges NOW; default A.tubeEntry, the middle of the opening with a blade holding the jaw wide; js/or_tube.js passes the place the tube lies against the upper incisors once the blade is out), aim: [left, forward] each -1..1, stylet (bool), epiglottis (0..1, from bladeStep), glottisOpen (0..1) }
 *  T: tubeFrom(). After the step: s.L (arc length from the tip to the teeth), s.tip, s.route, s.q, s.state, s.blocked, s.out (true when drawn back out past the teeth). */
export function tubeStep(A, T, s, inp) {
  const E = inp.entry || A.tubeEntry, R = T.R, open = inp.glottisOpen == null ? K('GLOTTIS_OPEN_RELAXED') : inp.glottisOpen, e = inp.epiglottis || 0, auth = inp.stylet ? 1 : K('NO_STYLET_AUTHORITY');
  s.aim = [clamp(inp.aim ? inp.aim[0] : 0, -1, 1), clamp(inp.aim ? inp.aim[1] : 0, -1, 1)]; s.out = false; s.stop = null;
  let L = s.L + (inp.dL || 0); if (L < 0) { s.out = true; L = 0; } L = Math.min(L, T.len - 0.02);
  if (inp.keepTip && s.route !== 'pharynx' && s.gate) L = lumenLen(A, s, E, arcOf(dist(s.gate.p, E), R), s.q);      /* the entry moved (the blade came out) but the tube did not move in the airway: the tip and the cuff stay where they are, and the length at the teeth is whatever it now truly is from the new entry */
  for (let pass = 0; pass < 3; pass++) {
    if (s.route !== 'pharynx') {      // in a lumen: along it, or back out through the gate. Here the tube conforms to the lumen: each metre through the teeth is a metre along it
      const max = s.route === 'esophagus' ? K('ESO_MAX_M') : A.tracheaLen + K('BRONCHUS_MAX_M'), Lg = arcOf(dist(s.gate.p, E), R);
      if (L < Lg - 1e-9) { s.route = 'pharynx'; s.q = 0; s.side = null; s.gate = null; continue; }      // drawn back above the gate: free in the pharynx again
      s.cleared = true;      // a tip that has been down a lumen has passed the epiglottis: drawn back above the gate it retraces its own way (see the pharynx branch)
      let q = solveQ(A, s, E, Lg, L, max); if (q >= max - 1e-9) { q = max; L = lumenLen(A, s, E, Lg, max); s.stop = 'end_of_route'; }
      if (s.route === 'trachea') { const past = q > A.tracheaLen; if (past && !s.side) { s.side = s.aim[0] * auth >= K('BRONCHUS_LEFT_AIM') ? 'left' : 'right'; q = solveQ(A, s, E, Lg, L, max); } if (!past) s.side = null; }      // which bronchus is decided as the tip reaches the carina
      s.q = q; s.Lg = Lg; s.tip = routePoint(A, s, q); s.blocked = null; break;
    }
    let aim = aimPoint(A, s.aim, !!inp.stylet), target = aim.p, hit = leafHit(A, e, E, target), blockAt = Infinity; s.deflected = false;
    if (hit && s.cleared) { if (chordOf(L, R) < Math.max(0, hit.t * dist(E, target) - T.od / 2) - 1e-4) s.cleared = false; else hit = null; }      /* a tube that has been down a lumen and is drawn back has already gone past the epiglottis: it is not stopped by it again on the way out (before this it jumped back to the leaf as the tip came above the folds) */
    if (hit && aim.F < K('ESO_ZONE_AP_M')) { s.deflected = true; target = A.eso; aim = { ...aim, X: 0, F: 0 }; hit = null; }      // not aimed forward at all: it slides behind the leaf
    if (hit) blockAt = Math.max(0, hit.t * dist(E, target) - T.od / 2);
    const D = dist(E, target), dir = unit(sub(target, E)), c = chordOf(L, R), zone = s.deflected ? 'esophagus' : zoneAt(A, aim.X, aim.F, open);
    if (hit && c >= blockAt) { L = Math.min(L, arcOf(blockAt, R)); s.tip = add(E, mul(dir, blockAt)); s.blocked = hit.wall ? 'anterior_commissure' : 'epiglottis'; break; }
    if (c < D) { s.tip = add(E, mul(dir, c)); s.blocked = null; break; }
    if (zone === 'trachea' || zone === 'esophagus') { s.route = zone; s.gate = { p: target, X: aim.X, F: aim.F, deflected: s.deflected, epiglottis: +e.toFixed(3) }; s.q = 0; s.side = null; continue; }      // through: the same length again, now in the lumen
    L = Math.min(L, arcOf(D, R)); s.tip = target; s.blocked = zone; break;
  }
  s.L = L; s.bendR = bendRadius(dist(s.tip, E), L, R); return Object.assign(s, describe(A, T, s, E));
}
/** The radius of the circle on which an arc of length L spans a chord c: the tube as drawn once it conforms to a lumen (its own radius R while it is free). */
export function bendRadius(c, L, R) { if (!(L > 0) || !(c > 0)) return R; if (Math.abs(arcOf(c, R) - L) < 1e-7) return R; if (L <= c * (1 + 1e-7)) return 50; let lo = c / 2, hi = 50; if (L >= lo * Math.PI) return lo; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (arcOf(c, m) > L) lo = m; else hi = m; } return (lo + hi) / 2; }
/** The state from where the tip is. In a lumen the cuff's place against the folds is the tube's own length past the gate measured ALONG THE DRAWN CIRCLE (s.L less the arc of that circle from the teeth point to the gate), so it is the number the drawing shows. */
function describe(A, T, s, E) {
  const o = { depthCm: +(s.L * 100).toFixed(2), cuffBelowFoldsM: null, tipToCarinaM: null, clearanceM: null }; let st = 'in_mouth';
  if (s.blocked) st = 'blocked:' + s.blocked;
  else if (s.route === 'esophagus') st = s.q >= K('ESO_IN_M') ? 'esophageal' : 'in_mouth';
  else if (s.route === 'trachea') { const qa = Math.max(0, s.L - arcOf(dist(E, s.gate.p), s.bendR)); o.cuffBelowFoldsM = +(qa - T.cuff1).toFixed(4); o.tipToCarinaM = +(A.tracheaLen - s.q).toFixed(4); o.clearanceM = +((K('TRACHEA_DIAMETER_M') - T.od) / 2).toFixed(4);
    st = s.q > A.tracheaLen ? 'mainstem_' + (s.side || 'right') : qa >= T.cuff1 ? 'tracheal' : qa >= T.cuff0 ? 'cuff_at_folds' : 'between_folds'; }
  o.state = st; return o;
}
/** The tube as drawn: the circle of radius R through the teeth point E and the tip. Free in the pharynx it is bowed toward the patient's back (its centre toward the front);
 *  once the tip is in a lumen the circle is the one through E, the gate `via` and the tip (the plane and the side it bows to are then the gate's). Returns { centre, normal, chord }; the tube lies on the short arc from E to tip. */
export function arcThrough(A, E, tip, R, via = null) {
  const ch = sub(tip, E), c = len(ch) || 1e-6, m = lerp(E, tip, 0.5), t = unit(ch); let f = null;
  if (via) { const g = sub(via, E), perp = sub(g, mul(t, dot(g, t))); if (len(perp) > 1e-5) f = mul(unit(perp), -1); }
  if (!f) { f = sub(A.w, mul(t, dot(A.w, t))); if (len(f) < 1e-6) f = [0, 0, 1]; f = unit(f); }
  return { centre: add(m, mul(f, Math.sqrt(Math.max(0, R * R - c * c / 4)))), normal: unit(cross(t, f)), chord: c };
}

// ---------------------------------------------------------------------------------------------------------------------
// THE VIEW REPORT: what the eye can see, from pixel counts of an identity picture (js/or_view.js renders it; this only counts)
export const STRUCTURES = ['epiglottis', 'arytenoids', 'folds_posterior', 'folds_anterior', 'trachea', 'esophagus'];
/** px: visible pixels of each structure now; ref: the same with everything exposed (epiglottis fully lifted, nothing in the way); side: the picture's side in pixels. No grade is derived here (gradeFromView below). */
export function viewReport(px, ref, side = 96) {
  const out = { px: {}, fraction: {}, seen: {} }, minPx = K('SEEN_MIN_PX') * (side / 96) ** 2;      /* SEEN_MIN_PX is said for a 96 px picture; a larger picture has as many more pixels of everything */
  for (const k of STRUCTURES) { const n = (px && px[k]) || 0, r = (ref && ref[k]) || 0, f = r > 0 ? Math.min(1, n / r) : 0; out.px[k] = n; out.fraction[k] = +f.toFixed(3); out.seen[k] = n >= minPx && (k === 'epiglottis' || r === 0 || f >= K(k.startsWith('folds') ? 'FOLDS_SEEN_FRACTION' : 'SEEN_MIN_FRACTION')); }
  const g = ['folds_posterior', 'folds_anterior', 'trachea'], gs = g.reduce((a, k) => a + out.px[k], 0), gr = g.reduce((a, k) => a + ((ref && ref[k]) || 0), 0);
  out.glottisFraction = gr > 0 ? +Math.min(1, gs / gr).toFixed(3) : 0; out.foldsSeen = out.seen.folds_posterior || out.seen.folds_anterior; return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// THE GRADE OF THE VIEW AS RENDERED
/** The grades used, best to worst. Cormack RS, Lehane J. Anaesthesia 1984;39:1105-11 (grades 1, 3, 4) with grade 2 divided as in
 *  Yentis SM, Lee DJ. Evaluation of an improved scoring system for the grading of direct laryngoscopy. Anaesthesia 1998;53(11):1041-4,
 *  doi:10.1046/j.1365-2044.1998.00605.x (only its abstract was read):
 *    1   most of the glottis visible
 *    2a  part of the cords visible
 *    2b  only the arytenoids or the very posterior origin of the cords visible
 *    3   only the epiglottis visible, no part of the glottis
 *    4   not even the epiglottis visible
 *  3A / 3B are not used. */
export const GRADES = ['1', '2a', '2b', '3', '4'];
export const GRADE_SOURCE = 'Yentis-Lee modification of Cormack-Lehane';
/** The words that go with a grade wherever it is recorded. */
export const gradeNote = (g) => `view as rendered: grade ${g} (${GRADE_SOURCE}); provisional mapping, not faculty-reviewed`;
/** The grade of a rendered frame, from what is VISIBLE in it and nothing else.
 *  v: the counts of the identity picture drawn from the operator's eye (js/or_view.js measure(), or viewReport()): { px: { structure: visible pixels },
 *     reference: { structure: the pixels it shows from the same eye fully exposed } } (or { px, fraction } when the fractions are already made).
 *     A pixel where the blade, the tube, the tongue, the teeth or a lip is in front is not that structure's pixel: js/or_view.js draws those black,
 *     and the tongue and palate of the lining are "other lining". Nothing about the blade (where it is, its lift, its contact) comes in here.
 *  THE RULE IS AN ENGINEERING ASSUMPTION (the definitions are in words, of what an operator sees; the numbers that turn a picture into those words
 *  are ours: ASSUME.GRADE_*). Every quantity is a FRACTION: a structure's visible pixels over the pixels it shows from the same eye fully exposed
 *  (the reference: epiglottis lifted, nothing in the mouth, the same glottic opening), so the rule does not depend on the picture's size.
 *    cords = (folds_posterior + folds_anterior) visible / the same in the reference;  opening = trachea (the lumen seen between the folds)
 *  Read top down, the first that holds:
 *    1   cords >= GRADE_1_CORDS and opening >= GRADE_OPENING
 *    2a  cords >= GRADE_2A_CORDS
 *    2b  arytenoids >= GRADE_ARYTENOIDS, or cords >= GRADE_ORIGIN
 *    3   epiglottis >= GRADE_EPIGLOTTIS
 *    4   none of these
 *  In this asset, from this eye, the folds come into view from their posterior ends forward, so a small fraction of the cords IS their posterior
 *  origin; the rule does not otherwise ask WHICH part of the cords is seen (said in the faculty note).
 *  Returns { grade, basis: { cords, opening, arytenoids, epiglottis, posterior, anterior } } (the fractions the grade was read from). */
export function gradeFromView(v) {
  const px = (v && v.px) || {}, ref = (v && v.reference) || null, fr = (v && v.fraction) || {}, n = (k) => px[k] || 0, r = (k) => (ref && ref[k]) || 0;
  const f = (k) => (ref ? (r(k) > 0 ? Math.min(1, n(k) / r(k)) : 0) : Math.max(0, Math.min(1, fr[k] || 0)));
  const rc = r('folds_posterior') + r('folds_anterior'), cords = ref ? (rc > 0 ? Math.min(1, (n('folds_posterior') + n('folds_anterior')) / rc) : 0) : (f('folds_posterior') + f('folds_anterior')) / 2;      /* without the reference's own counts the two halves are weighed alike */
  let grade = '4';
  if (cords >= K('GRADE_1_CORDS') && f('trachea') >= K('GRADE_OPENING')) grade = '1';
  else if (cords >= K('GRADE_2A_CORDS')) grade = '2a';
  else if (f('arytenoids') >= K('GRADE_ARYTENOIDS') || cords >= K('GRADE_ORIGIN')) grade = '2b';
  else if (f('epiglottis') >= K('GRADE_EPIGLOTTIS')) grade = '3';
  const r3 = (x) => +x.toFixed(3);
  return { grade, basis: { cords: r3(cords), opening: r3(f('trachea')), arytenoids: r3(f('arytenoids')), epiglottis: r3(f('epiglottis')), posterior: r3(f('folds_posterior')), anterior: r3(f('folds_anterior')) } };
}
