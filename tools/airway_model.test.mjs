// The airway's anatomical state (world/js/airway_model.js), on the real anchors of assets/models/airway/larynx_view.glb and the real
// dimensions of ett_75.glb. Behaviour only: every number the model uses is an assumption (its ASSUME table).
//   node --test tools/airway_model.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lumenLen, bendRadius, anatomyFromGltf, anatomy, bladeStep, tubeFrom, tubeNew, tubeStep, aimPoint, zoneAt, leafHit, chordOf, arcOf, arcThrough, sweepOf, viewReport, ASSUME, assumptions, vec } from '../world/js/airway_model.js';

const glbJson = (f) => { const b = fs.readFileSync(new URL('../assets/models/airway/' + f, import.meta.url)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };
const LJ = glbJson('larynx_view.glb'), A = anatomyFromGltf(LJ), EJ = glbJson('ett_75.glb'), T = tubeFrom(JSON.parse(EJ.nodes.find((n) => n.name === 'ett').extras.ett));
const K = (k) => ASSUME[k][0], H = A.w, lift = (n) => n * K('LIFT_M');
/** A blade whose tip bears at p (with no lift), lifted by n of full lift along the handle. */
const blade = (kind, p, n = 0, more = {}) => bladeStep(A, { blade: kind, tip: vec.add(p, vec.mul(H, lift(n))), handle: H, liftM: lift(n), head: 'sniff', ...more });
const under = (m) => (A.millerSeat ? vec.add(A.millerSeat, vec.mul(A.u, m - 0.008)) : vec.add(vec.add(A.epi0, vec.mul(A.u, m)), vec.mul(A.w, -0.004)));      // where a straight tip holds the epiglottis (m = 0.008: fully), and short of it
const short = vec.lerp(A.mouth, A.macSeat, 0.6), past = vec.add(A.macSeat, vec.mul(A.u, 0.016));
const Lg = arcOf(vec.dist(A.tubeEntry, A.glottis), T.R), CL = A.tracheaLen;      // the length at the teeth when the tip is at the folds; folds to carina
/** Advance a tube in 2 mm steps to L metres at the teeth (or until it stops). */
function pass(aim, L, o = {}) { const s = o.from || tubeNew(); const n = Math.ceil(Math.abs(L - s.L) / 0.002), d = (L - s.L) / n; for (let i = 0; i < n; i++) tubeStep(A, T, s, { dL: d, aim, stylet: o.stylet !== false, epiglottis: o.e ?? 1, glottisOpen: o.open ?? 1 }); return s; }
const GL = [0, vec.dot(vec.sub(A.glottis, A.eso), A.aimFwd) / K('AIM_SPAN_AP_M')];      // the aim that points at the middle of the glottis

test('the anatomy is read from the asset, and what an asset lacks is assumed and said', () => {
  assert.deepEqual(A.incU, [0, 0, 0]); assert.ok(A.has.lift0, 'the lift-0 places of the vallecula and epiglottis tip are in the asset');
  assert.ok(A.has.carina && A.has.bronchi && A.has.esophagus_axis && A.has.tongue && A.has.seats && A.has.vocal_processes, 'this build of the asset has the carina, the bronchi, the oesophageal axis, the tongue morphs, the blades\' seats and the vocal processes: ' + JSON.stringify(A.has));
  assert.ok(A.tracheaLen > 0.09 && A.tracheaLen < 0.12, 'folds to carina from the asset: ' + A.tracheaLen); assert.ok(A.tracheaDir[1] < -0.9, 'the trachea runs toward the feet'); assert.ok(Math.abs(A.foldHalf - 0.0038) < 1e-6);
  assert.ok(A.depth.teeth < A.depth.vallecula && A.depth.vallecula < A.depth.deep, JSON.stringify(A.depth));
  assert.ok(A.bronR[0] < 0 && A.bronL[0] > 0 && vec.dot(A.bronR, A.tracheaDir) > vec.dot(A.bronL, A.tracheaDir), 'the right main bronchus is on the patient\'s right and more in line');
  // an asset with only the first build's anchors: the rest is assumed, and has says so
  const B = anatomy({ incisors_lower: A.incL, vallecula: A.vall1, epiglottis_tip: A.epi1, glottis_center: A.glottis, anterior_commissure: A.ac, posterior_commissure: A.pc, arytenoid_l: A.aryL, arytenoid_r: A.aryR, esophagus_inlet: A.eso, morphs: ['epiglottis_lift'] });
  assert.ok(!B.has.carina && !B.has.bronchi && !B.has.tongue && !B.has.seats && Math.abs(B.tracheaLen - K('TRACHEA_LEN_M')) < 1e-9 && B.millerSeat === null && Math.abs(B.foldHalf - K('FOLD_HALF_WIDTH_M')) < 1e-9);
  const o = bladeStep(B, { blade: 'miller', tip: vec.add(vec.add(B.epi0, vec.mul(B.u, 0.008)), vec.mul(B.w, -0.006)), handle: B.w, liftM: K('LIFT_M'), head: 'sniff' }); assert.equal(o.contact, 'epiglottis_captured', 'with no seat anchor a straight tip captures by passing under the epiglottis tip'); assert.equal(o.morphs.tongue_left, undefined);
  assert.throws(() => anatomy({}), /no anchor/);
});

test('Macintosh: the epiglottis rises only with the tip in the vallecula AND lift', () => {
  const seated0 = blade('mac', A.macSeat, 0), seated = blade('mac', A.macSeat, 1), half = blade('mac', A.macSeat, 0.5);
  assert.equal(seated0.contact, 'vallecula'); assert.equal(seated0.epiglottis, 0, 'seated with no lift: nothing rises');
  assert.equal(seated.contact, 'vallecula'); assert.ok(seated.epiglottis > 0.99); assert.ok(half.epiglottis > 0.45 && half.epiglottis < 0.55);
  assert.equal(seated.morphs.epiglottis_lift, seated.epiglottis); assert.equal(seated.tongue.compress, 1);
  const sh = blade('mac', short, 1); assert.equal(sh.contact, 'tongue'); assert.equal(sh.epiglottis, 0, 'short of the vallecula the lift moves the tongue only'); assert.equal(sh.tongue.compress, 1);
  const pa = blade('mac', past, 1); assert.equal(pa.contact, 'epiglottis_folded'); assert.equal(pa.epiglottis, 0, 'past the vallecula the epiglottis is pushed down, not lifted');
  const side = blade('mac', vec.add(A.macSeat, [-0.012, 0, 0]), 1); assert.notEqual(side.contact, 'vallecula'); assert.equal(side.epiglottis, 0, 'at the vallecula\'s depth but 12 mm to the right: not seated');
  const edge = blade('mac', vec.add(A.macSeat, vec.mul(A.u, -0.006)), 1); assert.equal(edge.contact, 'vallecula'); assert.ok(edge.epiglottis > 0 && edge.epiglottis < 1, 'partly seated: partly lifted');
  assert.equal(blade('mac', vec.lerp(A.mouth, A.macSeat, 0.02), 1).contact, 'none', 'before the teeth the blade touches nothing');
});

test('Miller: the tip must pass under the epiglottis to capture it; lift then raises it directly; too deep holds nothing', () => {
  const cap0 = blade('miller', under(0.008), 0), cap = blade('miller', under(0.008), 1);
  assert.equal(cap0.contact, 'epiglottis_captured'); assert.equal(cap0.epiglottis, 0); assert.ok(cap.epiglottis > 0.99);
  assert.equal(blade('miller', A.macSeat, 1).contact, 'tongue', 'a straight tip in the vallecula, in front of the epiglottis, has not captured it'); assert.equal(blade('miller', A.macSeat, 1).epiglottis, 0);
  assert.equal(blade('miller', under(-0.006), 1).epiglottis, 0, 'short of it: nothing captured');
  const deep = blade('miller', vec.add(A.eso, vec.mul(A.u, 0.004)), 1); assert.equal(deep.contact, 'too_deep'); assert.equal(deep.epiglottis, 0); assert.ok(deep.larynx.anterior >= K('DEEP_LARYNX_GAIN') - 1e-9 && deep.morphs.larynx_posterior < -1, 'the larynx is carried forward');
  assert.equal(blade('mac', vec.add(A.eso, vec.mul(A.u, 0.004)), 1).contact, 'too_deep');
  assert.ok(blade('miller', under(0.002), 1).epiglottis < blade('miller', under(0.008), 1).epiglottis, 'barely under the tip holds less of it');
  const m = blade('mac', A.macSeat, 0.5, { sweep: 1, mouthOpen: 0.7 }).morphs; assert.ok(Math.abs(m.epiglottis_lift_mid - 1) < 1e-6 && m.tongue_compress === 1 && m.tongue_left === 1 && m.mouth_open === 0.7 && m.epiglottis_down === 0, JSON.stringify(m));
  assert.equal(blade('mac', past, 1).morphs.epiglottis_down, 1, 'pushed past the vallecula the asset\'s own "pushed down" shape is used'); assert.equal(blade('miller', under(0.008), 1).morphs.tongue_left, 0);
});

test('levering never improves anything, and records dental contact', () => {
  for (const [kind, p] of [['mac', A.macSeat], ['miller', under(0.008)], ['mac', short], ['mac', past]]) for (const n of [0, 0.3, 0.7, 1]) {
    let last = blade(kind, p, n).epiglottis, lastAnt = 0;
    for (const lv of [0.03, 0.08, 0.12, 0.2, 0.3, 0.5]) { const o = blade(kind, p, n, { lever: lv }); assert.ok(o.epiglottis <= last + 1e-12, `${kind} lift ${n} lever ${lv}`); assert.ok(o.larynx.anterior >= lastAnt - 1e-12); last = o.epiglottis; lastAnt = o.larynx.anterior; assert.equal(o.teeth, lv >= K('LEVER_CONTACT_RAD')); }
    assert.equal(blade(kind, p, n, { lever: 0.3 }).epiglottis, 0, 'fully levered: no elevation at all');
  }
  assert.equal(blade('mac', A.macSeat, 0, { lever: 0.3 }).epiglottis, 0, 'levering without lift lifts nothing');
  assert.equal(blade('mac', vec.lerp(A.mouth, A.macSeat, 0.02), 0, { lever: 0.3 }).teeth, false, 'a blade that is not past the teeth cannot bear on them');
});

test('external pressure, head position, a scripted failure and the tongue sweep', () => {
  assert.equal(blade('mac', A.macSeat, 1, { elm: true }).morphs.larynx_posterior, K('ELM_GAIN')); assert.equal(blade('mac', A.macSeat, 1).morphs.larynx_posterior, 0);
  assert.equal(bladeStep(A, { elm: true }).morphs.larynx_posterior, K('ELM_GAIN'), 'pressure with no blade still moves the larynx');
  assert.ok(Math.abs(blade('mac', A.macSeat, 1, { head: 'neutral' }).epiglottis - K('NEUTRAL_HEAD_CAP')) < 1e-9);
  assert.ok(Math.abs(blade('mac', A.macSeat, 1, { scriptedFail: true }).epiglottis - K('SCRIPTED_FAIL_CAP')) < 1e-9); assert.ok(blade('miller', under(0.008), 1, { scriptedFail: true }).epiglottis <= K('SCRIPTED_FAIL_CAP'));
  assert.equal(sweepOf(-0.012, 0), 1); assert.equal(sweepOf(0, 0), 0, 'straight down the middle sweeps nothing'); assert.ok(sweepOf(-0.012, -0.006) > 0.4 && sweepOf(-0.012, -0.006) < 0.6);
  assert.equal(blade('mac', A.macSeat, 1, { sweep: 0.7 }).tongue.left, 0.7); assert.equal(blade('mac', A.macSeat, 1, { glottisOpen: 0.4 }).morphs.glottis_open, 0.4);
});

test('the tube uses its own dimensions', () => {
  assert.equal(T.od, 0.0102); assert.equal(T.id, 0.0075); assert.equal(T.R, 0.14); assert.equal(T.len, 0.32); assert.ok(Math.abs(T.cuff0 - 0.022) < 1e-9 && Math.abs(T.cuff1 - 0.064) < 1e-9);
  assert.ok(Math.abs(arcOf(chordOf(0.2, T.R), T.R) - 0.2) < 1e-9); assert.ok(chordOf(0.2, T.R) < 0.2);
});

test('lift alone never places the tube: with the best view and no aim it goes backward into the oesophagus', () => {
  const full = blade('mac', A.macSeat, 1); assert.ok(full.epiglottis > 0.99);
  const s = pass([0, 0], 0.24, { e: full.epiglottis }); assert.equal(s.state, 'esophageal'); assert.equal(s.route, 'esophagus');
  const idle = tubeNew(); for (let i = 0; i < 50; i++) tubeStep(A, T, idle, { dL: 0, aim: GL, stylet: true, epiglottis: 1 }); assert.equal(idle.state, 'in_mouth', 'a tube that is not advanced goes nowhere, whatever the lift');
  for (const e of [0, 0.25, 0.5, 0.75, 1]) for (let ax = -1; ax <= 1.001; ax += 0.25) for (let ay = -1; ay <= 1.001; ay += 0.125) { const q = pass([ax, ay], Lg + 0.08, { e }); const z = zoneAt(A, aimPoint(A, [ax, ay], true).X, aimPoint(A, [ax, ay], true).F, 1);
    if (q.state === 'tracheal' || q.state === 'cuff_at_folds' || q.state === 'between_folds') assert.equal(z, 'trachea', `aim ${ax}, ${ay} at elevation ${e}: in the trachea only when aimed between the folds`); }
});

test('every outcome is reachable and told apart', () => {
  const seen = new Set(), put = (s) => { seen.add(s.state); return s; };
  assert.equal(put(pass(GL, 0.08)).state, 'in_mouth');
  const bf = put(pass(GL, Lg + 0.008)); assert.equal(bf.state, 'between_folds'); assert.ok(bf.q > 0 && bf.q < T.cuff0 && bf.cuffBelowFoldsM < 0);
  const cf = put(pass(GL, Lg + 0.04)); assert.equal(cf.state, 'cuff_at_folds'); assert.ok(cf.q >= T.cuff0 && cf.q < T.cuff1);
  const tr = put(pass(GL, Lg + 0.08)); assert.equal(tr.state, 'tracheal'); assert.ok(tr.cuffBelowFoldsM > 0 && tr.tipToCarinaM > 0 && Math.abs(tr.depthCm - (Lg + 0.08) * 100) < 0.01, JSON.stringify(tr));
  const mr = put(pass(GL, Lg + CL + 0.02)); assert.equal(mr.state, 'mainstem_right'); assert.ok(mr.tipToCarinaM < 0);
  const ml = put(pass(GL, Lg + CL + 0.02, { from: pass([0.9, GL[1]], Lg + 0.07) })); assert.equal(ml.state, 'mainstem_right', 'the bronchus is chosen by the aim AT the carina');
  const ml2 = put(pass([0.9, GL[1]], Lg + CL + 0.02, { from: pass(GL, Lg + 0.07) })); assert.equal(ml2.state, 'mainstem_left'); assert.ok(ml2.tip[0] > 0 && mr.tip[0] < 0);
  assert.equal(put(pass([0, 0], 0.2)).state, 'esophageal');
  assert.equal(put(pass(GL, 0.2, { e: 0 })).state, 'blocked:epiglottis'); assert.equal(put(pass([0, 0], 0.2, { e: 0 })).state, 'esophageal', 'under a fallen epiglottis a tube that is not aimed forward slides behind it');
  assert.equal(put(pass([0, 0.2], 0.2)).state, 'blocked:arytenoid'); assert.match(put(pass([0, 0.95], 0.2)).state, /^blocked:(anterior_commissure|epiglottis)$/, 'aimed far forward the tip meets the front of the larynx: the commissure, or the base of the lifted epiglottis in front of it'); assert.equal(zoneAt(A, 0, aimPoint(A, [0, 0.95], true).F, 1), 'anterior_commissure');
  assert.equal(put(pass([0.3, GL[1]], 0.2)).state, 'blocked:vocal_fold'); assert.equal(put(pass([0.5, GL[1]], 0.2)).state, 'blocked:aryepiglottic_fold'); assert.equal(put(pass([0.9, GL[1]], 0.2)).state, 'blocked:piriform_recess');
  for (const st of ['in_mouth', 'blocked:epiglottis', 'between_folds', 'cuff_at_folds', 'tracheal', 'mainstem_right', 'mainstem_left', 'esophageal']) assert.ok(seen.has(st), st);
  assert.ok(put(pass(GL, 0.5)).stop === 'end_of_route', 'the tube stops at the end of what is modelled');
});

test('a blocked tube stays where it met the tissue, and passes when the aim is corrected', () => {
  const s = pass([0, 0.2], 0.2); assert.equal(s.state, 'blocked:arytenoid'); const L0 = s.L; assert.ok(L0 < 0.15, 'it did not advance past the tissue');
  pass([0, 0.2], 0.25, { from: s }); assert.equal(s.L, L0, 'pushing harder does nothing');
  pass(GL, Lg + 0.08, { from: s }); assert.equal(s.state, 'tracheal');
});

test('withdrawal retraces the route: out of the bronchus, back above the folds, and free to be aimed again', () => {
  const s = pass(GL, Lg + CL + 0.02); assert.equal(s.state, 'mainstem_right');
  pass(GL, Lg + 0.08, { from: s }); assert.equal(s.state, 'tracheal'); assert.equal(s.side, null);
  pass(GL, Lg + 0.04, { from: s }); assert.equal(s.state, 'cuff_at_folds'); pass(GL, Lg - 0.04, { from: s }); assert.equal(s.state, 'in_mouth'); assert.equal(s.route, 'pharynx');
  pass([0, 0], 0.2, { from: s }); assert.equal(s.state, 'esophageal', 'aimed backward after withdrawing, it goes backward');
  pass([0, 0], Lg - 0.04, { from: s }); pass(GL, Lg + 0.08, { from: s }); assert.equal(s.state, 'tracheal', 'and recovered');
  tubeStep(A, T, s, { dL: -1, aim: GL, stylet: true, epiglottis: 1 }); assert.equal(s.out, true); assert.equal(s.L, 0);
});

test('the epiglottis that is drawn is the leaf that blocks: the glottis is reachable only above some elevation', () => {
  let first = null; for (let e = 0; e <= 1.0001; e += 0.05) { const s = pass(GL, Lg + 0.08, { e }); if (s.state === 'tracheal' && first == null) first = e; if (first != null) assert.equal(s.state, 'tracheal', 'once open it stays open as the leaf rises: ' + e); else assert.match(s.state, /blocked:epiglottis|esophageal/); }
  assert.ok(first > 0.3 && first <= 1, 'the leaf must rise before the glottis can be reached: first at ' + first);
  assert.ok(leafHit(A, 0, A.tubeEntry, A.glottis) && !leafHit(A, 1, A.tubeEntry, A.glottis));
  assert.ok(pass(GL, Lg + 0.08, { e: K('SCRIPTED_FAIL_CAP') }).state !== 'tracheal', 'a scripted failure (elevation capped) blocks the passage');
});

test('the stylet changes steerability', () => {
  assert.equal(pass(GL, Lg + 0.08, { stylet: true }).state, 'tracheal');
  const noAim = pass([0, 0], 0.2, { stylet: false }); assert.equal(noAim.state, 'blocked:arytenoid', 'with no stylet and no aim the tube\'s own curve carries the tip forward onto the arytenoids');
  assert.equal(pass([0.9, GL[1]], 0.2, { stylet: false }).state.startsWith('blocked:piriform'), false, 'with no stylet the hand cannot put the tip as far to the side');
  const reach = aimPoint(A, [0, 1], false), reachS = aimPoint(A, [0, 1], true); assert.ok(reach.F < reachS.F);
  assert.equal(pass([0, 0.7], Lg + 0.08, { stylet: false }).state, 'tracheal', 'it can still be passed without one');
});

test('the tube as drawn: one circle of its own radius through the teeth point and the tip, and its length is the depth at the teeth', () => {
  const s = pass(GL, Lg + 0.08), c = arcThrough(A, A.tubeEntry, s.tip, s.bendR);
  assert.ok(Math.abs(vec.dist(c.centre, s.tip) - s.bendR) < 1e-9 && Math.abs(vec.dist(c.centre, A.tubeEntry) - s.bendR) < 1e-9); assert.ok(Math.abs(arcOf(c.chord, s.bendR) - s.L) < 1e-5, 'in a lumen the drawn circle holds exactly the length that is through the teeth');
  const f = pass(GL, 0.1), cf = arcThrough(A, A.tubeEntry, f.tip, f.bendR); assert.equal(f.bendR, T.R, 'free in the mouth it is the tube\'s own radius'); assert.ok(Math.abs(arcOf(cf.chord, T.R) - f.L) < 1e-9);
  assert.ok(vec.dot(vec.sub(c.centre, vec.lerp(A.tubeEntry, s.tip, 0.5)), A.w) > 0, 'its centre is toward the patient\'s front');
});

test('8 Dec 2026: in a lumen the drawn circle passes through the gate (the cords), its arc is the depth at the teeth, and the length is continuous and increasing as the tip crosses the folds', () => {
  // the tube conforms to the route: the circle through the teeth point, the gate and the tip. Before this the circle was through the teeth point and the tip only and went several millimetres off the gate.
  for (const q of [0.01, 0.03, 0.06, 0.09, 0.103]) { const s = pass(GL, Lg + q + 0.004); const c = arcThrough(A, A.tubeEntry, s.tip, s.bendR, s.gate.p);
    assert.ok(Math.abs(vec.dist(c.centre, s.gate.p) - s.bendR) < 5e-4, `the gate is on the circle at q = ${q}: ${vec.dist(c.centre, s.gate.p) - s.bendR}`); assert.ok(Math.abs(vec.dist(c.centre, s.tip) - s.bendR) < 1e-6 && Math.abs(vec.dist(c.centre, A.tubeEntry) - s.bendR) < 1e-6); assert.ok(Math.abs(arcOf(c.chord, s.bendR) - s.L) < 1e-5); }
  const s = pass(GL, Lg + 0.001); let prev = -1; for (let q = 0; q <= 0.1; q += 0.002) { const l = lumenLen(A, s, A.tubeEntry, s.L - s.q, q); assert.ok(l > prev - 1e-9, 'increasing'); if (prev >= 0) assert.ok(l - prev < 0.0025, 'no jump of more than the step: ' + (l - prev)); prev = l; }
  const g = pass(GL, 0.5 * Lg), f = pass(GL, Lg + 0.003, { from: g }); assert.ok(Math.abs(f.L - (arcOf(vec.dist(A.tubeEntry, f.gate.p), T.R) + 0.003)) < 0.003, 'the depth at the cords is the free arc to the gate, as before, to a few millimetres');
});

test('8 Dec 2026: the depth at the teeth is measured to wherever the tube crosses the incisors NOW (inp.entry); the same depth from a higher entry puts the tip shallower, and the route is decided from that entry', () => {
  const up = vec.add(A.incU, vec.mul(vec.unit(vec.sub(A.incL, A.incU)), 0.006)); up[0] = -0.008;
  const a = pass(GL, 0.22), b = tubeNew(); for (let i = 0; i < 110; i++) tubeStep(A, T, b, { dL: 0.002, entry: up, aim: GL, stylet: true, epiglottis: 1, glottisOpen: 1 });
  assert.equal(a.state, 'tracheal'); assert.ok(b.q < a.q, `from the higher entry the same ${b.L} m puts the tip ${((a.q - b.q) * 1000).toFixed(1)} mm shallower`); assert.ok(a.q - b.q > 0.004 && a.q - b.q < 0.012);
  const c = tubeNew(); for (let i = 0; i < 110; i++) tubeStep(A, T, c, { dL: 0.002, aim: GL, stylet: true, epiglottis: 1, glottisOpen: 1 }); tubeStep(A, T, c, { dL: 0, entry: up, aim: GL, stylet: true, epiglottis: 1, glottisOpen: 1 }); assert.ok(Math.abs(c.L - 0.22) < 1e-9, 'moving the entry does not change the depth at the teeth'); assert.ok(Math.abs(c.q - b.q) < 1e-6, 'and the tip is where that entry puts it');
  const c0 = arcThrough(A, up, c.tip, c.bendR, c.gate.p); assert.ok(Math.abs(vec.dist(c0.centre, up) - c.bendR) < 1e-6 && Math.abs(arcOf(c0.chord, c.bendR) - c.L) < 1e-5);
});

test('9 Dec 2026: with keepTip a changed entry (the blade out) leaves the tip and the state where they were; only the depth at the teeth follows', () => {
  const up = vec.add(A.incU, vec.mul(vec.unit(vec.sub(A.incL, A.incU)), 0.006)); up[0] = -0.015;
  for (const cm of [0.19, 0.21, 0.22, 0.24]) { const s = pass(GL, cm), tip0 = s.tip.slice(), st0 = s.state; tubeStep(A, T, s, { dL: 0, keepTip: true, entry: up, aim: GL, stylet: true, epiglottis: 0, glottisOpen: 1 });
    assert.ok(vec.dist(s.tip, tip0) < 1e-4, `tip moved ${vec.dist(s.tip, tip0) * 1000} mm at ${cm}`); assert.equal(s.state, st0); assert.ok(Math.abs(s.L - cm) < 0.02 && s.L !== cm, 'the depth at the teeth follows the new entry'); }
});

test('8 Dec 2026: a tube drawn back above the folds with the epiglottis down retraces its way: it is not stopped by the leaf it already passed, and it is stopped by it again when advanced', () => {
  const s = pass(GL, Lg + 0.08, { e: 1 }); assert.equal(s.state, 'tracheal');
  const Ls = []; for (let L = s.L; L > 0.05; L -= 0.004) { tubeStep(A, T, s, { dL: -0.004, aim: GL, stylet: true, epiglottis: 0, glottisOpen: 1 }); Ls.push(s.L); assert.ok(!s.blocked, 'not blocked on the way out at ' + s.L); }
  for (let i = 1; i < Ls.length; i++) assert.ok(Ls[i] < Ls[i - 1] + 1e-9 && Ls[i - 1] - Ls[i] < 0.0041, 'the depth falls by the step: no jump back to the leaf: ' + [Ls[i - 1], Ls[i]]);
  assert.equal(s.route, 'pharynx'); let blocked = null; for (let i = 0; i < 80 && !blocked; i++) { tubeStep(A, T, s, { dL: 0.004, aim: GL, stylet: true, epiglottis: 0, glottisOpen: 1 }); blocked = s.blocked; }
  assert.equal(blocked, 'epiglottis', 'advanced again with the epiglottis down it is stopped by it');
});

test('the view report counts and does not grade', () => {
  const ref = { epiglottis: 400, arytenoids: 120, folds_posterior: 60, folds_anterior: 50, trachea: 90, esophagus: 20 };
  const none = viewReport({ epiglottis: 300 }, ref); assert.equal(none.seen.epiglottis, true); assert.equal(none.foldsSeen, false); assert.equal(none.glottisFraction, 0);
  const some = viewReport({ epiglottis: 200, arytenoids: 80, folds_posterior: 30, folds_anterior: 2, trachea: 20 }, ref); assert.equal(some.seen.arytenoids, true); assert.equal(some.seen.folds_posterior, true); assert.equal(some.seen.folds_anterior, false); assert.ok(some.glottisFraction > 0.2 && some.glottisFraction < 0.3);
  assert.equal(Object.keys(some).some((k) => /grade|cormack/i.test(k)), false);
  const t = assumptions(); assert.ok(Object.values(t).every((q) => typeof q.note === 'string' && /assumed|from the asset|Cooper|Merck/.test(q.note)), 'every number in the table says where it comes from');
});

// ---- the grade of the view as rendered (Cormack-Lehane 1984 with Yentis-Lee 1998's 2a / 2b): from the visible fractions alone
import { gradeFromView, gradeNote, GRADES } from '../world/js/airway_model.js';
test('gradeFromView: each grade from what is visible, and nothing else', () => {
  const ref = { epiglottis: 400, arytenoids: 900, folds_posterior: 60, folds_anterior: 20, trachea: 160, esophagus: 140 }, g = (px) => gradeFromView({ px, reference: ref }).grade;
  assert.equal(g({}), '4'); assert.equal(g({ esophagus: 140 }), '4', 'the oesophagus alone is not the epiglottis');
  assert.equal(g({ epiglottis: 30 }), '4', 'a sliver of epiglottis under the threshold'); assert.equal(g({ epiglottis: 200 }), '3');
  assert.equal(g({ epiglottis: 200, arytenoids: 100 }), '3', 'arytenoids under their threshold'); assert.equal(g({ epiglottis: 200, arytenoids: 300 }), '2b');
  assert.equal(g({ arytenoids: 300 }), '2b', 'arytenoids with no epiglottis in the frame are still 2b'); assert.equal(g({ epiglottis: 200, folds_posterior: 6 }), '2b', 'the very posterior origin of the cords');
  assert.equal(g({ arytenoids: 800, folds_posterior: 20, trachea: 40 }), '2a'); assert.equal(g({ arytenoids: 900, folds_posterior: 39, trachea: 160 }), '2a', 'just under half the cords');
  assert.equal(g({ arytenoids: 900, folds_posterior: 40, trachea: 160 }), '1'); assert.equal(g({ arytenoids: 900, folds_posterior: 60, folds_anterior: 20, trachea: 160 }), '1');
  assert.equal(g({ folds_posterior: 60, folds_anterior: 20, trachea: 5 }), '2a', 'the cords with no opening between them seen are not grade 1');
  assert.deepEqual(GRADES, ['1', '2a', '2b', '3', '4']); assert.match(gradeNote('2b'), /^view as rendered: grade 2b \(Yentis-Lee modification of Cormack-Lehane\); provisional mapping, not faculty-reviewed$/);
});
test('gradeFromView: hiding a structure (a blade, a tube, the tongue in front of it) lowers the grade; it takes only counts, so it cannot know the blade', () => {
  const ref = { epiglottis: 400, arytenoids: 900, folds_posterior: 60, folds_anterior: 20, trachea: 160 }, full = { epiglottis: 150, arytenoids: 900, folds_posterior: 60, folds_anterior: 20, trachea: 160 };
  assert.equal(gradeFromView({ px: full, reference: ref }).grade, '1');
  assert.equal(gradeFromView({ px: { ...full, folds_posterior: 14, folds_anterior: 6, trachea: 30 }, reference: ref }).grade, '2a', 'a tube across most of the glottis');
  assert.equal(gradeFromView({ px: { ...full, folds_posterior: 0, folds_anterior: 0, trachea: 0 }, reference: ref }).grade, '2b');
  assert.equal(gradeFromView({ px: { epiglottis: 150 }, reference: ref }).grade, '3'); assert.equal(gradeFromView({ px: {}, reference: ref }).grade, '4');
  assert.equal(gradeFromView.length, 1); assert.equal(gradeFromView({ fraction: { folds_posterior: 0.9, folds_anterior: 0.8, trachea: 1 } }).grade, '1', 'fractions alone will do');
  const b = gradeFromView({ px: full, reference: ref }).basis; assert.deepEqual(Object.keys(b).sort(), ['anterior', 'arytenoids', 'cords', 'epiglottis', 'opening', 'posterior']);
});
