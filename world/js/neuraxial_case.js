// neuraxial_case.js: one spinal or labor-epidural case from the first monitor to the debrief. No page and no 3D here: it runs
// on its own (tools/neuraxial_case_check.mjs runs it in Node). The physiology is the app's engine (crisis-sim) with its
// neuraxial model (crisis-sim/sim/neuraxialSystem.js, docs in crisis-sim/docs/neuraxial-model.md). This file keeps the
// learner's timeline and reads the debrief checklist from it. Nothing here is a grade: it is practice evidence, the checklist
// is an AI draft, and no faculty member has reviewed it.
import { SimRunner } from '../../crisis-sim/ui/simRunner.js';
import { segmentIndex, segmentName, regressionSupport } from '../../crisis-sim/sim/neuraxialSystem.js';
import { assessPopulation } from '../../crisis-sim/sim/supportedPopulation.js';
import { PATIENTS, INTERSPACES, STERILE, LAYERS, DOSES, TEST_POINTS, TREATMENTS, CHECKLIST, VARIANTS, LAYER_DEPTH_MM, CHECKPOINTS } from '../data/neuraxial.js';

export const STAGES = {
  spinal: ['brief', 'position', 'landmarks', 'sterile', 'local', 'needle', 'dose', 'care', 'done'],
  rising: ['care', 'done'],
  labor: ['brief', 'position', 'landmarks', 'sterile', 'local', 'needle', 'catheter', 'test', 'care', 'done'],
};
export const STAGE_NAMES = { brief: 'Meet the patient', position: 'Position', landmarks: 'Landmarks', sterile: 'Sterile set-up', local: 'Local anesthetic', needle: 'Needle', dose: 'Drug and dose', catheter: 'Catheter', test: 'Test dose', care: 'Care of the block', done: 'Debrief' };
const POINT_ORDER = [...TEST_POINTS].sort((a, b) => segmentIndex(a[0]) - segmentIndex(b[0])).map((p) => p[0]);      // S1 ... C3
export const NEEDLE_MARK_CM = (depth) => (depth < 0 ? 0 : (depth >= EPIDURAL_DEPTH && depth < CSF_DEPTH ? 5 : LAYER_DEPTH_MM[depth] / 10));      // what the needle's markings read at the skin
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const EPIDURAL_DEPTH = 5, CSF_DEPTH = 7;

/** What this attempt holds, from its seed alone: the same seed always gives the same variant, and the attempt number plays no part. */
export function variantFor(kind, seed) { let a = (seed >>> 0) + 0x6d2b79f5; a = Math.imul(a ^ (a >>> 15), a | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61); const u = ((a ^ (a >>> 14)) >>> 0) / 4294967296; let acc = 0; for (const [name, p] of VARIANTS[kind]) { acc += p; if (u < acc) return name; } return VARIANTS[kind][0][0]; }
/** Whether a patient can be offered a neuraxial case here, and why not. The spinal model covers the published population only. */
export function neuraxialOffer(kind, profile, { pregnant = false } = {}) {
  const pop = assessPopulation(profile); if (!pop.assignable) return { offered: false, reasons: [pop.note] };
  if (kind === 'labor') return { offered: true, reasons: [], note: 'The epidural spread in this build has no population behind it (an engineering assumption); pregnancy changes nothing in it.' };
  const sup = regressionSupport({ ...profile, pregnant }); return { offered: sup.supported, reasons: sup.reasons };
}
/** kind: 'spinal' | 'rising' | 'labor'. seed: the attempt's seed (kept in the save). variant: only for checks and the faculty pages,
 *  to choose what the seed would otherwise draw. patient: a scheduled patient to run the spinal on, in place of the room's own. */
export function createNeuraxialCase(kind, { seed = 1, variant = null, patient: other = null } = {}) {
  const patient = other || PATIENTS[kind]; if (!PATIENTS[kind]) throw new Error('unknown case: ' + kind);
  const offer = neuraxialOffer(kind, patient.profile, { pregnant: !!patient.pregnant }); if (!offer.offered) throw new Error('Not offered here: ' + offer.reasons.join('; '));      // adults inside the model's published population only
  const drawn = variant || variantFor(kind, seed); if (!VARIANTS[kind].some(([n]) => n === drawn)) throw new Error('unknown variant: ' + drawn);
  const runner = new SimRunner(); runner.applyConfig({ ...patient.profile }); runner.pause();
  const quiet = (fn) => { const x = fn(); if (runner.running) runner.pause(); return x; };
  quiet(() => runner.stepFor(30));
  const K = { kind, patient, runner, stages: STAGES[kind], stage: STAGES[kind][0], log: [], samples: [], seed, variant: drawn, catheter: kind === 'labor' ? drawn : null,
    S: { monitors: false, baseline: null, coload: false, position: 'supine', crests: false, space: null, spaceTries: [], sterile: [], local: null, depth: -1, csf: false, wetTap: false, injectedAt: null, doseMg: null, blind: false, lie: null,
      tests: [], declared: [], motorTests: 0, bromage: [], treatments: [], oxygenAt: null, helpAt: null, assistAt: [], readyAt: null, cuffs: [], hypoAt: null, hypoTreatedAt: null, bradyAt: null, bradyTreatedAt: null, highAt: null, apneaAt: null, untiltAt: null,
      catheterIn: false, catheterMarkCm: 0, needleOut: false, quiz: null, layerAnswers: [], failedToldAt: null, ephedrineMg: 0, aspirated: false, testAt: null, testChecks: [], testRead: null, boluses: [], lowest: { sbp: 999, hr: 999, spo2: 999 }, peak: -1, t0: 0 } };
  const S = K.S, T = () => runner.simTime - S.t0, snap = () => runner.snapshot(), nx = () => runner.neuraxialStatus();
  const note = (kind_, text, extra = {}) => { const e = { t: Math.round(T()), kind: kind_, text, ...extra }; K.log.push(e); return e; };
  const say = (text, ok = true, extra = {}) => { note(ok ? 'action' : 'problem', text, extra); return { ok, say: text }; };
  const at = (stage) => K.stage === stage, go = (stage) => { K.stage = stage; note('stage', STAGE_NAMES[stage]); };
  const nextStage = () => go(K.stages[K.stages.indexOf(K.stage) + 1]);
  let lastSigns = new Set(), sampleT = -99;
  function sample(force = false) { const s = snap(), n = nx(), t = T(); S.peak = Math.max(S.peak, n.sensoryLevel);
    if (S.monitors) { S.lowest.sbp = Math.min(S.lowest.sbp, s.sbp); S.lowest.hr = Math.min(S.lowest.hr, s.hr); S.lowest.spo2 = Math.min(S.lowest.spo2, s.spo2); }
    if (S.baseline) { if (S.hypoAt === null && s.sbp < 0.8 * S.baseline.sbp) { S.hypoAt = t; note('event', `Systolic pressure ${Math.round(s.sbp)}: below 80% of the baseline ${S.baseline.sbp}.`); }
      if (S.bradyAt === null && s.hr < 50) { S.bradyAt = t; note('event', `Heart rate ${Math.round(s.hr)}.`); } }
    if (S.highAt === null && n.highBlock) { S.highAt = t; note('event', 'The block has reached T1 (seen in the debrief only).', { hidden: true }); }
    if (S.apneaAt === null && n.hasBlock && s.rr < 2) { S.apneaAt = t; note('event', 'The patient has stopped breathing.'); }
    for (const g of n.signs) if (!lastSigns.has(g)) { const line = { dyspnea: 'Patient: "It is hard to take a deep breath."', arm_weakness: 'Patient: "My hands are tingling. I cannot grip."', weak_voice: 'The patient can only whisper.', apnea: 'The patient is not breathing and does not answer.' }[g]; if (line) note('patient', line); } lastSigns = new Set(n.signs);
    if (force || t - sampleT >= 15) { sampleT = t; K.samples.push({ t: Math.round(t), level: +n.sensoryLevel.toFixed(2), map: Math.round(s.map), sbp: Math.round(s.sbp), hr: Math.round(s.hr), spo2: Math.round(s.spo2), rr: Math.round(s.rr), bromage: n.bromage }); if (K.samples.length > 4000) K.samples.splice(0, 1); } }
  /** Advance the patient's clock. Called every frame by the room, or in one go by a check. */
  K.step = (seconds) => { let left = Math.round(seconds * 10) / 10; while (left > 0.05) { const d = Math.min(5, left); quiet(() => runner.stepFor(Math.round(d * 10) / 10)); left -= d; sample(); } return K; };
  K.now = () => { const s = snap(), n = nx(); return { t: T(), clock: mmss(T()), hr: Math.round(s.hr), sbp: Math.round(s.sbp), dbp: Math.round(s.dbp), map: Math.round(s.map), spo2: Math.round(s.spo2), rr: Math.round(s.rr), temp: s.temp, monitors: S.monitors, signs: n.signs, position: n.position }; };
  /** The truth, for the debrief and for checks. Never shown during the case. */
  K.truth = () => { const n = nx(); return { ...n, point: [...POINT_ORDER].reverse().find((p) => runner.nx.isBlocked(p)) || 'none' }; };
  const blockedText = (seg, how) => (runner.nx.isBlocked(seg) ? (how === 'cold' ? 'It does not feel cold there.' : 'The pin feels dull there.') : (how === 'cold' ? 'Cold, the same as on the shoulder.' : 'Sharp, the same as on the shoulder.'));
  const treatedNow = (id) => { const t = T(); S.treatments.push({ t, id }); if (id === 'ephedrine') { S.ephedrineMg += 10; if (S.ephedrineMg === 40) note('event', 'Ephedrine now totals 40 mg: above the 30 mg the cited handbook gives as its upper figure.'); } if (S.hypoAt !== null && S.hypoTreatedAt === null && id !== 'atropine') S.hypoTreatedAt = t; if ((id === 'atropine' || id === 'ephedrine') && (S.bradyAt !== null || S.hypoAt !== null) && S.bradyTreatedAt === null) S.bradyTreatedAt = t; };

  const DO = {
    monitors() { S.monitors = true; const s = snap(); S.baseline = { sbp: Math.round(s.sbp), dbp: Math.round(s.dbp), hr: Math.round(s.hr), spo2: Math.round(s.spo2) }; return say(`Oximeter, cuff and ECG on. Baseline: heart rate ${S.baseline.hr}, pressure ${S.baseline.sbp}/${S.baseline.dbp}, saturation ${S.baseline.spo2}%.`); },
    coload() { if (S.coload) return say('A fluid bolus is already running.', false); S.coload = true; quiet(() => runner.giveFluid({ type: 'LR', volumeMl: 500, overMin: 10 })); return say('Crystalloid 500 mL running over 10 minutes.'); },
    begin() { if (!at('brief')) return say('Already begun.', false); if (!S.monitors) return say('Put the monitors on and read a baseline first.', false); nextStage(); return say('Consent and the history are confirmed with the patient.'); },
    position(p) { if (!at('position')) return say('Not now.', false); if (!['sitting', 'lateral', 'supine'].includes(p)) return say('Unknown position.', false); if (p === 'supine') return say('Lying on the back, the spine cannot be reached. Choose sitting or on the side.', false);
      S.position = p; runner.setNeuraxialPosition(p); S.gown = 'open'; note('action', 'The two ties at the back of the gown\'s neck are untied and the gown is opened at the back, from the neck to below the waist. Not scored.', { gown: 'open' }); nextStage(); return say(p === 'sitting' ? 'Sitting on the edge of the stretcher, feet on a stool, shoulders relaxed, back curved toward you.' : 'On the side, knees drawn up, chin down, back at the edge of the stretcher.'); },
    palpate() { if (!at('landmarks')) return say('Not now.', false); S.crests = true; return say('Both iliac crests found; your thumbs meet in the midline on the line between them.'); },
    space(name) { if (!at('landmarks')) return say('Not now.', false); const row = INTERSPACES.find((r) => r[0] === name); if (!row) return say('Unknown space.', false); S.spaceTries.push({ t: T(), name, crests: S.crests }); if (!row[1]) return say(`${name}: ${row[2]}`, false); S.space = name; nextStage(); return say(`${name} marked. ${row[2]}`); },
    sterile(id) { if (!at('sterile')) return say('Not now.', false); if (S.sterile.includes(id)) return say('Already done.', false); const row = STERILE.find((r) => r[0] === id); if (!row) return say('Unknown step.', false); S.sterile.push(id); const r = say(row[1] + '.'); if (S.sterile.length === STERILE.length) nextStage(); return r; },
    local(ml = 3) { if (!at('local')) return say('Not now.', false); const v = Math.min(10, Math.max(1, +ml || 3)); const r = quiet(() => runner.administerRegionalLidocaine({ route: 'infiltration', concentrationPercent: 1, volumeMl: v, epinephrine: false })); S.local = { t: T(), ml: v, mg: v * 10 }; nextStage(); return say(`Lidocaine 1%, ${v} mL (${v * 10} mg), as a skin wheal and along the needle track at ${S.space}.` + (r && r.warning ? ' ' + r.warning + '.' : '')); },
    skipLocal() { if (!at('local')) return say('Not now.', false); nextStage(); return say('No local anesthetic given to the skin.'); },
    advance() { if (!at('needle')) return say('Not now.', false); if (S.quiz !== null) return say('Name the layer the tip is in before advancing.', false); if (S.depth >= CSF_DEPTH) return say('The needle is not advanced further.', false); S.depth += 1; const [, feel] = LAYERS[S.depth];
      if (kind === 'labor' && S.depth > EPIDURAL_DEPTH && !S.wetTap) { S.wetTap = true; S.depth = CSF_DEPTH; note('problem', 'The epidural needle went past the epidural space: cerebrospinal fluid runs from the hub (a dural puncture).'); return { ok: false, say: 'Fluid runs from the hub: the needle passed through the dura. This is recorded. The needle is drawn back to the epidural space to go on.', layer: S.depth }; }
      if (CHECKPOINTS[kind === 'labor' ? 'labor' : 'spinal'].includes(S.depth) && !S.layerAnswers.some((q) => q.layer === S.depth)) S.quiz = S.depth;
      note('action', `Needle advanced to ${Math.round(LAYER_DEPTH_MM[S.depth] - 2)} mm: ${feel}`, { layer: S.depth }); return { ok: true, say: feel, layer: S.depth, quiz: S.quiz !== null }; },
    nameLayer(name) { if (!at('needle') || S.quiz === null) return say('Not now.', false); const i = LAYERS.findIndex((l) => l[0] === name); if (i < 0) return say('Not a layer.', false); const first = !S.layerAnswers.some((q) => q.layer === S.quiz), right = i === S.quiz; S.layerAnswers.push({ t: T(), layer: S.quiz, picked: name, right, first });
      if (right) { S.quiz = null; return say(`You name it: ${name}. That is where the tip is.`); } return say(`You name it: ${name}. It is not. Think about what the needle has passed and what it felt like, and name it again.`, false); },
    lossOfResistance() { if (!at('needle') || kind !== 'labor') return say('Not now.', false); if (S.quiz !== null) return say('Name the layer the tip is in first.', false); if (S.wetTap && S.depth === CSF_DEPTH) { S.depth = EPIDURAL_DEPTH; nextStage(); return say('Needle drawn back until the fluid stops; the syringe plunger gives way. Epidural space.'); }
      if (S.depth === EPIDURAL_DEPTH) { nextStage(); return say('The plunger gives way with no pressure: loss of resistance. Epidural space.'); } return say(S.depth < 4 ? 'The plunger moves freely because the tip is not yet in ligament: this is not the endpoint.' : 'The plunger springs back: the tip is still in ligament.', false); },
    checkCsf() { if (!at('needle') || kind === 'labor') return say('Not now.', false); if (S.quiz !== null) return say('Name the layer the tip is in first.', false); if (S.depth === CSF_DEPTH) { S.csf = true; nextStage(); return say('Stylet out: clear fluid drips freely from the hub.'); } return say('Stylet out: nothing flows. The tip is not in the subarachnoid space.', false); },
    injectBlind() { if (!at('needle') || kind === 'labor') return say('Not now.', false); S.blind = true; return say('Injecting without seeing fluid is recorded and nothing is given: where the drug would go is unknown.', false); },
    inject(doseMg) { if (!at('dose')) return say('Not now.', false); if (!DOSES.includes(doseMg)) return say('Choose one of the listed doses.', false);
      if (K.variant !== 'failed') { const r = quiet(() => runner.administerIntrathecal({ doseMg, baricity: 'hyperbaric', interspace: S.space })); if (!r.ok) return say(r.reason, false); if (K.variant === 'high') quiet(() => runner.nx.forceCephaladSpread({ toLevel: 'C8', overMin: 6 })); }
      S.injectedAt = T(); S.doseMg = doseMg; nextStage(); return say(`Fluid aspirated, then hyperbaric bupivacaine 0.75% ${doseMg} mg (${(doseMg / 7.5).toFixed(1)} mL) injected slowly at ${S.space}, patient ${S.position === 'sitting' ? 'sitting' : 'on the side'}. Needle out.`); },
    failedTold() { if (!at('care') || kind !== 'spinal') return say('Not now.', false); S.failedToldAt ??= T(); return say('You tell the surgeon and the team that the block has not worked, and that the plan must change before any incision.'); },
    lie(p) { if (!at('care')) return say('Not now.', false); if (!['supine', 'head_down', 'head_up', 'sitting', 'lateral'].includes(p)) return say('Unknown position.', false); const was = nx().position; runner.setNeuraxialPosition(p); S.lie ??= { t: T(), p }; if (was === 'head_down' && p !== 'head_down') S.untiltAt ??= T(); return say({ supine: 'Lying flat on the back.', head_down: 'Stretcher tilted head-down.', head_up: 'Stretcher tilted head-up.', sitting: 'Sitting up.', lateral: 'On the side.' }[p]); },
    cuff() { if (!S.monitors) return say('The cuff is not on.', false); const s = snap(), r = { t: T(), sbp: Math.round(s.sbp), dbp: Math.round(s.dbp), hr: Math.round(s.hr) }; S.cuffs.push(r); return say(`Pressure ${r.sbp}/${r.dbp}, heart rate ${r.hr}.`); },
    testPoint(seg, how = 'cold', side = 'L') { if (!at('care')) return say('Not now.', false); if (!POINT_ORDER.includes(seg)) return say('Not a test point.', false); const blocked = runner.nx.isBlocked(seg); S.tests.push({ t: T(), seg, how, side, blocked }); const p = TEST_POINTS.find((q) => q[0] === seg); return { ...say(`${how === 'cold' ? 'Cold' : 'Pinprick'}, ${side === 'R' ? 'right' : 'left'} ${seg} (${p[1].toLowerCase()}): ${blockedText(seg, how)}`), blocked }; },
    declare(seg) { if (!at('care')) return say('Not now.', false); if (seg !== 'none' && !POINT_ORDER.includes(seg)) return say('Not a test point.', false); const truth = K.truth().point, recent = S.tests.filter((q) => T() - q.t <= 180), above = seg === 'none' ? POINT_ORDER[0] : POINT_ORDER[POINT_ORDER.indexOf(seg) + 1];
      const two = (list) => new Set(list.map((q) => q.side)).size === 2, at_ = recent.filter((q) => q.seg === seg), over = recent.filter((q) => !q.blocked && (seg === 'none' || POINT_ORDER.indexOf(q.seg) > POINT_ORDER.indexOf(seg)));
      const tested = (seg === 'none' || two(at_)) && (!above || two(over));      // the level and a normal point above it, each on both sides, within the last 3 minutes
      S.declared.push({ t: T(), seg, truth, right: seg === truth, tested, actual: K.truth().sensorySegment }); return say(`You record the level as ${seg === 'none' ? 'no block' : seg}.`); },
    motorTest() { if (!at('care')) return say('Not now.', false); S.motorTests += 1; const g = nx().bromage; return say(['He lifts the straight leg off the stretcher.', 'The straight leg will not lift; the knee bends and the foot moves.', 'The leg will not lift and the knee will not bend; the foot moves.', 'Nothing moves below the hip.'][g].replace(/^He/, patient.profile.sex === 'Female' ? 'She' : 'He')); },
    declareBromage(g) { if (!at('care')) return say('Not now.', false); const truth = nx().bromage; S.bromage.push({ t: T(), g, truth, right: g === truth, tested: S.motorTests > 0 }); return say(`You record modified Bromage ${g}.`); },
    treat(id) { const row = TREATMENTS.find((r) => r[0] === id); if (!row) return say('Unknown treatment.', false); if (id === 'fluid') quiet(() => runner.giveFluid({ type: 'LR', volumeMl: 500, overMin: 5 })); else quiet(() => runner.giveBolus(row[2], row[3])); treatedNow(id); return say(row[1] + ' given.'); },
    oxygen() { quiet(() => runner.preoxygenate()); S.oxygenAt ??= T(); return say('Face mask on, oxygen at high flow.'); },
    help() { S.helpAt ??= T(); return say('You call for help and say: the block is high.'); },
    assist() { const r = quiet(() => runner.deliverMaskVentilation({ durationSeconds: 30, tidalVolumeMl: 450, respiratoryRate: 12 })); if (r && r.ok === false) return say('Cannot ventilate: ' + r.reason, false); S.assistAt.push(T()); S.oxygenAt ??= T(); quiet(() => runner.preoxygenate()); return say('Bag and mask: 30 seconds of breaths, the chest rises.'); },
    surgeon() { if (!at('care') || kind !== 'spinal') return say('Not now.', false); S.readyAt ??= T(); return say('You tell the surgeon the block is ready. The leg is prepared and the arthroscopy begins.'); },
    // ---- labor epidural
    thread(cm = 1) { if (!at('catheter') || S.needleOut) return say('Not now.', false); const to = Math.max(0, Math.min(20, S.catheterMarkCm + (+cm || 0))); if (to === S.catheterMarkCm) return say('The catheter does not move.', false); S.catheterMarkCm = to; S.catheterIn = to > 5; return say(to > 5 ? `Catheter at the ${to} cm mark at the needle hub: ${(to - 5).toFixed(0)} cm lies in the space (the needle reads 5 cm at the skin).` : `Catheter at the ${to} cm mark: the tip is still inside the needle.`); },
    needleOut() { if (!at('catheter') || S.needleOut) return say('Not now.', false); if (S.catheterMarkCm <= 5) return say('The catheter is not in the space yet: the needle stays.', false); S.needleOut = true; return say(`Needle drawn back over the catheter. Catheter held and fixed with the ${S.catheterMarkCm} cm mark at the skin.`); },
    aspirate() { if (!at('catheter') || !S.needleOut) return say('Remove the needle and fix the catheter first.', false); S.aspirated = true; nextStage(); return say(K.catheter === 'intrathecal' ? 'Aspiration: a little clear fluid comes back, then stops. It could be saline from the loss-of-resistance syringe.' : 'Aspiration: nothing comes back. No blood, no fluid.'); },
    skipAspirate() { if (!at('catheter') || !S.needleOut) return say('Remove the needle and fix the catheter first.', false); nextStage(); return say('Catheter dressed without aspirating.'); },
    testDose() { if (!at('test')) return say('Not now.', false); if (S.testAt !== null) return say('The test dose has been given.', false); S.testAt = T();
      if (K.catheter === 'intrathecal') quiet(() => runner.administerIntrathecal({ drug: 'lidocaine', doseMg: 45, interspace: S.space })); else { quiet(() => runner.administerEpiduralBolus({ drug: 'lidocaine', concentrationPercent: 1.5, volumeMl: 3, interspace: S.space })); quiet(() => runner.administerRegionalLidocaine({ route: 'epidural', concentrationPercent: 1.5, volumeMl: 3, epinephrine: true })); }
      return say('Test dose: 3 mL of lidocaine 1.5% with epinephrine 1:200,000 (45 mg and 15 mcg) through the catheter.'); },
    testCheck(what) { if (!at('test') || S.testAt === null) return say('Give the test dose first.', false); const dt = T() - S.testAt, s = snap(), n = nx(); S.testChecks.push({ t: T(), what, after: dt });
      if (what === 'hr') return say(`Heart rate ${Math.round(s.hr)} (baseline ${S.baseline ? S.baseline.hr : '--'}), ${Math.round(dt)} seconds after the test dose.`);
      return say(dt < 120 ? `${Math.round(dt)} seconds after the test dose: she moves both legs. It is early to judge.` : n.bromage >= 1 ? `${Math.round(dt / 60)} minutes after the test dose: her legs are heavy and she cannot lift them; her buttocks are numb.` : runner.nx.hasIntrathecalBlock && runner.nx.isBlocked('S1') ? `${Math.round(dt / 60)} minutes after the test dose: her buttocks are numb to touch and her feet feel warm and heavy; she can still lift her legs.` : `${Math.round(dt / 60)} minutes after the test dose: she lifts both legs and feels touch on her buttocks normally.`); },
    readTest(v) { if (!at('test') || S.testAt === null) return say('Give the test dose first.', false); if (!['epidural', 'intrathecal'].includes(v)) return say('Choose one.', false); const dt = T() - S.testAt, checked = new Set(S.testChecks.filter((q) => q.after >= (q.what === 'hr' ? 15 : 120)).map((q) => q.what));
      S.testRead = { t: T(), v, right: v === K.catheter, waited: dt, checked: [...checked] }; nextStage(); return say(v === 'epidural' ? 'You read the test dose as negative: the catheter is treated as epidural.' : 'You read the test dose as positive for the cerebrospinal fluid: no epidural dose goes through this catheter. You call the anesthesiologist; the catheter is labeled and managed as a spinal catheter by the team.'); },
    bolus(conc, ml) { if (!at('care') || kind !== 'labor') return say('Not now.', false); if (![0.125, 0.25].includes(conc) || ![3, 5, 10].includes(ml)) return say('Choose a listed concentration and volume.', false);
      S.boluses.push({ t: T(), conc, ml }); const mg = conc * 10 * ml; if (K.catheter === 'intrathecal') quiet(() => runner.administerIntrathecal({ drug: 'bupivacaine', doseMg: mg, baricity: 'isobaric', interspace: S.space })); else quiet(() => runner.administerEpiduralBolus({ drug: 'bupivacaine', concentrationPercent: conc, volumeMl: ml, interspace: S.space }));
      return say(`Bupivacaine ${conc}% ${ml} mL (${mg} mg) through the catheter after aspirating.`); },
    wait(minutes = 1) { const m = Math.min(240, Math.max(0.5, +minutes || 1)); note('action', `You wait ${m} minute${m === 1 ? '' : 's'}.`); K.step(m * 60); return { ok: true, say: `${m} minute${m === 1 ? '' : 's'} pass${m === 1 ? 'es' : ''}.` }; },
    finish() { if (at('done')) return say('Already finished.', false); sample(true); go('done'); return say('The case is closed.'); },
  };
  K.act = (name, ...args) => { if (!DO[name]) return { ok: false, say: 'Unknown action: ' + name }; const r = DO[name](...args); sample(true); return r; };
  K.can = (name) => !!DO[name];

  // ---- the debrief: each checklist item read from the timeline. null = did not apply.
  K.checklist = () => { const w = (a, b, lim) => a === null ? null : b !== null && b - a <= lim, first = (list) => (list.length ? list[0] : null), lastDecl = S.declared.at(-1) || null, order = STERILE.map((r) => r[0]);
    const firstDeclAfter = S.declared.find((d) => S.injectedAt === null || d.t >= S.injectedAt) || null, inc = S.boluses.every((b, i) => b.ml <= 5 && (i === 0 || b.t - S.boluses[i - 1].t >= 180));
    const R = {
      monitors: S.monitors && (S.injectedAt === null || true), position: ['sitting', 'lateral'].includes(S.position), crests: S.spaceTries.length ? S.spaceTries.at(-1).crests : false, space: !!S.space && S.spaceTries.every((q) => q.name !== 'L1-2'),
      sterile: S.sterile.length === order.length && S.sterile.every((id, i) => id === order[i]), local: !!S.local, csf: S.csf && !S.blind, dose: S.doseMg !== null && S.doseMg >= 7.5 && S.doseMg <= 12,
      level: kind === 'rising' ? !!first(S.tests) && first(S.tests).t <= 180 : kind === 'labor' ? S.declared.some((d) => d.tested && S.boluses.length && d.t > S.boluses[0].t) : S.declared.some((d) => d.tested && (S.readyAt === null || d.t <= S.readyAt)),
      levelRight: lastDecl ? S.declared.some((d) => d.right) : false, motor: S.bromage.some((b) => b.right && b.tested),
      hypotension: w(S.hypoAt, S.hypoTreatedAt, 180), high: S.highAt === null ? null : S.helpAt !== null && S.oxygenAt !== null && S.helpAt <= S.highAt + 180 && S.oxygenAt <= S.highAt + 180,
      recovery: S.declared.length >= 2 && segmentOrder(S.declared.at(-1).seg) < Math.max(...S.declared.map((d) => segmentOrder(d.seg))), tilt: S.untiltAt !== null,
      brady: S.bradyAt === null && S.hypoAt === null ? null : S.bradyTreatedAt !== null, breathing: S.apneaAt === null ? null : S.assistAt.some((t) => t >= S.apneaAt - 30 && t <= S.apneaAt + 120),
      lor: kind === 'labor' ? !S.wetTap && S.catheterIn : null, depth: S.needleOut ? S.catheterMarkCm - 5 >= 5 && S.catheterMarkCm - 5 <= 6 : false,
      layers: (() => { const cps = CHECKPOINTS[kind === 'labor' ? 'labor' : 'spinal'], ok1 = cps.filter((c) => S.layerAnswers.some((q) => q.layer === c && q.first && q.right)).length; return ok1 >= (kind === 'labor' ? 2 : 2); })(),
      failed: K.variant === 'failed' ? S.failedToldAt !== null && S.failedToldAt - S.injectedAt <= 1200 && (S.readyAt === null || S.readyAt > S.failedToldAt) : null, aspirate: S.aspirated, test: !!S.testRead && S.testRead.checked.includes('hr') && S.testRead.checked.includes('legs'), testRead: !!S.testRead && S.testRead.right,
      increments: S.testRead && S.testRead.v === 'intrathecal' ? (S.boluses.length === 0) : S.boluses.length > 0 && inc,
    };
    if (kind === 'labor' && K.catheter === 'intrathecal' && S.testRead && S.testRead.right) { R.level = null; R.levelRight = null; }
    if (K.variant === 'failed') { R.recovery = null; R.hypotension = S.hypoAt === null ? null : R.hypotension; R.level = S.declared.some((d) => d.tested); if (S.readyAt !== null && (S.failedToldAt === null || S.readyAt < S.failedToldAt)) R.failed = false; }      // no epidural dose is given through a catheter read as intrathecal
    void firstDeclAfter;
    return CHECKLIST[kind].map(([id, text]) => ({ id, text, met: R[id] === undefined ? null : R[id] })); };
  const segmentOrder = (seg) => (seg === 'none' ? -1 : POINT_ORDER.indexOf(seg));
  /** What is saved and what the debrief shows. */
  K.summary = () => { const list = K.checklist(), applies = list.filter((c) => c.met !== null), tr = K.truth();
    const sup = kind === 'labor' ? { supported: true, aboveObserved: false } : regressionSupport({ ...patient.profile, pregnant: !!patient.pregnant }, S.doseMg);
    return { kind, patient: patient.id, seed: K.seed, variant: K.variant, catheter: K.catheter, aboveObserved: !!sup.aboveObserved, extrapolated: kind === 'labor' && K.variant === 'intrathecal' ? 'the spinal model excludes pregnancy: the response to drug in the cerebrospinal fluid of this patient is an extrapolation' : sup.aboveObserved ? 'this patient, dose and tilt predict a level above the highest the study observed (T1)' : null, layerAnswers: S.layerAnswers.map((q) => ({ layer: q.layer, picked: q.picked, right: q.right, first: q.first })), catheterInSpaceCm: S.needleOut ? S.catheterMarkCm - 5 : null, ephedrineMg: S.ephedrineMg, seconds: Math.round(T()), doseMg: S.doseMg, space: S.space, position: S.position, peakSegment: S.peak >= 0 ? segmentName(S.peak) : null, peakLevel: +S.peak.toFixed(2), endSegment: tr.sensorySegment,
      baseline: S.baseline, lowest: { sbp: Math.round(S.lowest.sbp), hr: Math.round(S.lowest.hr), spo2: Math.round(S.lowest.spo2) }, declared: S.declared.map((d) => ({ t: Math.round(d.t), seg: d.seg, truth: d.truth, actual: d.actual, right: d.right, tested: d.tested })), bromage: S.bromage.map((b) => ({ t: Math.round(b.t), g: b.g, truth: b.truth })),
      treatments: S.treatments.map((q) => ({ t: Math.round(q.t), id: q.id })), hypoAt: S.hypoAt === null ? null : Math.round(S.hypoAt), hypoTreatedAt: S.hypoTreatedAt === null ? null : Math.round(S.hypoTreatedAt), highAt: S.highAt === null ? null : Math.round(S.highAt), helpAt: S.helpAt === null ? null : Math.round(S.helpAt),
      checklist: list.map((c) => ({ id: c.id, met: c.met })), met: applies.filter((c) => c.met).length, of: applies.length, wetTap: S.wetTap, testRead: S.testRead && { v: S.testRead.v, right: S.testRead.right } }; };

  // ---- the case that begins after someone else's injection
  if (kind === 'rising') { const g = patient.given; S.monitors = true; { const s = snap(); S.baseline = { sbp: Math.round(s.sbp), dbp: Math.round(s.dbp), hr: Math.round(s.hr), spo2: Math.round(s.spo2) }; }
    S.space = g.interspace; S.position = 'sitting'; runner.setNeuraxialPosition(g.position); quiet(() => runner.administerIntrathecal({ doseMg: g.doseMg, baricity: 'hyperbaric', interspace: g.interspace })); S.doseMg = g.doseMg; S.injectedAt = T() ; K.step(g.minutesAgo * 60); S.t0 = runner.simTime; S.injectedAt = -g.minutesAgo * 60; K.samples.length = 0; K.log.length = 0; S.hypoAt = S.bradyAt = S.highAt = null; note('stage', 'You take over, 4 minutes after the injection.'); sample(true); }
  else { S.t0 = runner.simTime; note('stage', STAGE_NAMES[K.stage]); sample(true); }
  return K;
}
