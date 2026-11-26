/* neuraxialSystem.js: block height over time for an intrathecal (spinal) or epidural dose, and what that height does to the
   circulation and to breathing. Deterministic; it consumes no random numbers, and it changes nothing until a dose is given.

   Levels are an index into the list of spinal segments from S5 upward.
     S5 0 · S1 4 · L5 5 · L1 9 · T12 10 · T10 12 · T6 16 · T4 18 · T1 21 · C8 22 · C5 25 · C3 27 · C1 29
   (the paper codes S5 as 1, so its value is this index plus one)

   WHAT IS SOURCED, AND WHAT IS NOT (docs/neuraxial-model.md carries the full register with links):
     sourced              Peak sensory height of a hyperbaric bupivacaine spinal as a function of dose, sex, height, weight and
                          age: the regression of Huang and Chang, Sci Rep 2021;11:9105, doi:10.1038/s41598-021-88726-2 (CC BY 4.0;
                          401 non-pregnant adults, 0.5% hyperbaric bupivacaine 2.5 to 16 mg at L3-4 or L4-5, cold sensation).
                          Peak "within 15 minutes in most cases", two-dermatome regression at about 2 h and complete motor recovery
                          at about 3.5 h after 12 mg: the FDA label of Marcaine Spinal (DailyMed set id
                          9679cc05-2f8a-4e88-53b5-6e9122c8b8c0). Posture matters for a hyperbaric solution, spread stops about
                          20 to 25 minutes after injection: Hocking and Wildsmith, Br J Anaesth 2004;93:568, doi:10.1093/bja/aeh204.
                          Sympathetic outflow T1 to L2, cardiac accelerator fibers T1 to T4. Epidural lidocaine "2 to 3 mL per
                          dermatome": the FDA label of lidocaine with epinephrine (set id 2f94f711-14c4-48ec-c5a3-c5ec4b8e8729).
     engineering          Every time constant, every posture offset, the sympathetic level two segments above the sensory level,
     assumption           every hemodynamic coefficient, the phrenic thresholds, the epidural spread and density numbers, the
                          lidocaine-to-bupivacaine equivalence, and applying a 0.5% regression to the 0.75% label product. Each
                          one is a named constant in ASSUMPTIONS below and each needs faculty judgement before it is taught as fact.
     not modeled          Pregnancy (the regression excluded it), aortocaval compression, fetal physiology, failed or patchy block,
                          unilateral block, barbotage, needle type, additives, total-spinal loss of consciousness.            */

export const SEGMENTS = ['S5', 'S4', 'S3', 'S2', 'S1', 'L5', 'L4', 'L3', 'L2', 'L1', 'T12', 'T11', 'T10', 'T9', 'T8', 'T7', 'T6', 'T5', 'T4', 'T3', 'T2', 'T1', 'C8', 'C7', 'C6', 'C5', 'C4', 'C3', 'C2', 'C1'];
export const segmentIndex = (name) => { const i = SEGMENTS.indexOf(String(name).toUpperCase()); if (i < 0) throw new RangeError('unknown segment: ' + name); return i; };
/** The dermatome a continuous level has reached: the highest whole segment at or below it. Below S5 there is no block. */
export const segmentName = (level) => (level < 0 ? null : SEGMENTS[Math.max(0, Math.min(SEGMENTS.length - 1, Math.floor(level + 1e-6)))]);

export const POSITIONS = ['supine', 'sitting', 'lateral', 'head_down', 'head_up'];
export const BARICITIES = ['hyperbaric', 'isobaric'];

/** Sourced values, each with where it was read. */
export const SOURCED = Object.freeze({
  peakRegression: Object.freeze({ intercept: 7.12, perMg: 0.88, female: 1.59, perCmAbove162: -0.11, perKgAbove68: 0.05, age75to85: 0.95, ageOver85: 2.57, codeOfS5: 1, fittedDoseMg: [2.5, 16], source: 'Huang & Chang 2021, doi:10.1038/s41598-021-88726-2' }),
  minutesToPeakMostCases: 15,                    // Marcaine Spinal label, 12.2
  twoSegmentRegressionMinAt12mg: 120,            // Marcaine Spinal label, 12.2
  motorRecoveryMinAt12mg: 210,                   // Marcaine Spinal label, 12.2
  spreadStopsMin: [20, 25],                      // Hocking & Wildsmith 2004
  sympatheticOutflow: ['L2', 'T1'],              // StatPearls NBK542195
  cardiacAccelerator: ['T4', 'T1'],              // OpenAnesthesia, Spinal Anesthesia in Adults
  epiduralMlPerDermatome: [2, 3],                // lidocaine with epinephrine label, 2.2
});
/** Every number below is an engineering assumption that needs faculty judgement. None is a clinical prediction. */
export const ASSUMPTIONS = Object.freeze({
  onsetTauMin: 4,                // level approaches its target with this time constant (95% in 12 min, inside the label's 15)
  startLevel: 4,                 // a spinal is first felt in the sacral segments (S1)
  fixTauMin: 7,                  // the share of drug still free to move falls as exp(-t/7 min): 5% left at 21 min
  moveTauMin: 3,                 // while drug is free, the target follows the posture with this time constant
  postureOffset: Object.freeze({ supine: 0, lateral: 0, sitting: -6, head_down: 1, head_up: -2 }),   // segments, hyperbaric only
  isobaricOffset: -2,            // plain solution: posture ignored, mean spread set two segments lower
  regressionStartMinAt12mg: 94,  // chosen so that two segments are lost at 120 min after 12 mg (label anchor)
  regressionMinPerSegment: 13,   // and motor recovery lands near the label's 3.5 h
  durationDoseExponent: 1,       // regression times scale with dose / 12 mg, held between 0.5 and 1.5
  sympatheticAboveSensory: 2,    // segments
  motorBelowSensory: 2,          // segments
  bromage: Object.freeze([[10, 3], [8, 2], [6, 1]]),   // motor level (segments) at or above -> modified Bromage grade
  svrFallAtFullBlock: 0.18,      // fraction of resting pressure lost to arterial dilation when T1 to L2 are all blocked
  poolingAtFullBlock: 0.10,      // fraction of blood volume held in dilated veins at full block (fluid can refill it)
  cardiacFallAtFullBlock: 0.20,  // further fall in pressure when T1 to T4 are all blocked
  bradycardiaAtFullBlock: 20,    // beats per minute, scaled by the square of the T1 to T4 fraction
  dyspneaAt: 21,                 // T1: intercostal weakness is felt
  armWeaknessAt: 22,             // C8
  phrenicFrom: 24, phrenicTo: 27, // breathing falls from C6 and stops at C3
  highBlockAt: 21,               // "high" from T1; "total" at C3
  lidocaineMgPerBupivacaineMg: 5, lidocaineDurationFactor: 0.4,
  epidural: Object.freeze({ mlPerSegment: 2, cephaladShare: 0.7, onsetTauMin: 6, plateauMin: 75, regressionMinPerSegment: 12,
    density: Object.freeze({ bupivacaine: [[0.0625, 0.2], [0.125, 0.35], [0.25, 0.55], [0.5, 0.85], [0.75, 1]], lidocaine: [[0.5, 0.3], [1, 0.5], [1.5, 0.8], [2, 1]] }), motorDensityFloor: 0.5 }),
  insertionLevel: Object.freeze({ 'L2-3': 7.5, 'L3-4': 6.5, 'L4-5': 5.5 }),
});

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), clamp01 = (v) => clamp(v, 0, 1);
const need = (cond, msg) => { if (!cond) throw new RangeError(msg); };
function interp(table, x) { if (x <= table[0][0]) return table[0][1]; for (let i = 1; i < table.length; i += 1) if (x <= table[i][0]) { const [x0, y0] = table[i - 1], [x1, y1] = table[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return table[table.length - 1][1]; }

/** The published regression, unchanged, in the paper's own coding: S5 = 1, S1 = 5, L1 = 10, T10 = 13, T7 = 16, T4 = 19, T1 = 22.
 *  Age bands as the paper's table prints them: 76 to 85, and over 85, against 75 or younger. */
export function predictPeakCoded({ doseMg, sex = 'Male', heightCm = 170, weightKg = 70, ageYears = 45 }) {
  const R = SOURCED.peakRegression, female = /^f/i.test(String(sex)) ? 1 : 0, age = ageYears > 85 ? R.ageOver85 : ageYears > 75 ? R.age75to85 : 0;
  return R.intercept + R.perMg * doseMg + R.female * female + R.perCmAbove162 * (heightCm - 162) + R.perKgAbove68 * (weightKg - 68) + age;
}
/** Peak sensory level for a hyperbaric bupivacaine spinal turned supine at once, as an index into SEGMENTS (S5 = 0): the paper's
 *  coded value minus one. (Until 24 November 2026 this module used the coded value as the index, which put every block one
 *  segment too high; found when the paper's coding table was read in full.) */
export function predictPeakLevel(patient) { return predictPeakCoded(patient) - SOURCED.peakRegression.codeOfS5; }
/** The people the regression was fitted on (its Table 1 and its Methods), and whether a patient and a dose lie inside that range.
 *  Outside it the spinal model is not offered: { supported, reasons[] }. Pregnancy was an exclusion of the study. */
export const REGRESSION_POPULATION = Object.freeze({ n: 401, ageYears: [20, 99], heightCm: [132, 186], weightKg: [36, 119], bmi: [16.6, 40], doseMg: [2.5, 16], peakCoded: [5, 22], asa: 'I to III', pregnant: false,
  technique: '0.5% bupivacaine in 8% glucose at L3-4 or L4-5, injected lying on the side at about 0.2 mL/s, turned supine at once, no tilt; level by loss of cold sensation every 5 minutes until unchanged three times', r2: 0.719, validated: false,
  source: 'Huang & Chang, Sci Rep 2021;11:9105, doi:10.1038/s41598-021-88726-2 (CC BY 4.0)' });
export function regressionSupport({ sex, heightCm, weightKg, ageYears, pregnant = false } = {}, doseMg = null) {
  const P = REGRESSION_POPULATION, reasons = [], inside = (v, [lo, hi]) => Number.isFinite(v) && v >= lo && v <= hi;
  if (pregnant) reasons.push('pregnancy: the study behind the spinal model excluded pregnant patients, and spread is different at term');
  if (!Number.isFinite(ageYears) || ageYears < 18) reasons.push('under 18 years: the bupivacaine spinal label is for adults, and this build offers no pediatric cases');
  else if (!inside(ageYears, P.ageYears)) reasons.push(`age ${ageYears}: the model was fitted on ages ${P.ageYears[0]} to ${P.ageYears[1]}`);
  if (!inside(heightCm, P.heightCm)) reasons.push(`height ${heightCm} cm: the model was fitted on ${P.heightCm[0]} to ${P.heightCm[1]} cm`);
  if (!inside(weightKg, P.weightKg)) reasons.push(`weight ${weightKg} kg: the model was fitted on ${P.weightKg[0]} to ${P.weightKg[1]} kg`);
  if (Number.isFinite(heightCm) && Number.isFinite(weightKg)) { const bmi = weightKg / ((heightCm / 100) ** 2); if (bmi < P.bmi[0] || bmi > P.bmi[1]) reasons.push(`body mass index ${bmi.toFixed(1)}: the model was fitted on ${P.bmi[0]} to ${P.bmi[1]}`); }
  if (!/^[mf]/i.test(String(sex || ''))) reasons.push('sex not recorded: the model needs it');
  if (doseMg !== null && !inside(doseMg, P.doseMg)) reasons.push(`dose ${doseMg} mg: the model was fitted on ${P.doseMg[0]} to ${P.doseMg[1]} mg`);
  // inside every single range, a combination can still predict above the highest level the study saw (T1, coded 22): said, not hidden
  const coded = doseMg !== null && reasons.length === 0 ? predictPeakCoded({ doseMg, sex, heightCm, weightKg, ageYears }) : null;
  return { supported: reasons.length === 0, reasons, aboveObserved: coded !== null && coded > REGRESSION_POPULATION.peakCoded[1] };
}

export class NeuraxialSystem {
  constructor() { this.patient = null; this.reset(); }

  reset() {
    this.timeSec = 0; this.position = 'supine'; this._intrathecal = []; this._epidural = null; this._history = []; this._positionHistory = [{ tSec: 0, position: 'supine' }];
    this.sensoryLevel = -1; this.peakLevel = -1; this._forced = null;
    this._write();
  }

  get history() { return this._history.map((h) => ({ ...h })); }
  get positionHistory() { return this._positionHistory.map((h) => ({ ...h })); }
  get hasBlock() { return this._intrathecal.length > 0 || this._epidural !== null; }
  get hasIntrathecalBlock() { return this._intrathecal.length > 0; }

  /** The patient's posture. It moves a hyperbaric spinal only while drug is still free in the CSF. */
  setPosition(position) { need(POSITIONS.includes(position), 'position must be one of ' + POSITIONS.join(', ')); if (position !== this.position) { this.position = position; this._positionHistory.push({ tSec: this.timeSec, position }); } return { ok: true, position }; }

  /** An intrathecal injection. drug: 'bupivacaine' (the modeled spinal drug) or 'lidocaine' (only so that an epidural test dose
   *  given into the CSF does something; an assumption throughout). */
  administerIntrathecal({ drug = 'bupivacaine', doseMg, baricity = 'hyperbaric', interspace = 'L3-4' } = {}) {
    need(drug === 'bupivacaine' || drug === 'lidocaine', 'intrathecal drug must be bupivacaine or lidocaine');
    need(Number.isFinite(doseMg) && doseMg > 0 && doseMg <= 200, 'doseMg must be above 0 and at most 200');
    need(BARICITIES.includes(baricity), 'baricity must be hyperbaric or isobaric'); need(interspace in ASSUMPTIONS.insertionLevel, 'interspace must be L2-3, L3-4 or L4-5');
    const p = this.patient || {}, A = ASSUMPTIONS, eqMg = drug === 'lidocaine' ? doseMg / A.lidocaineMgPerBupivacaineMg : doseMg;
    const prior = this._intrathecal.reduce((s, r) => s + r.equivalentMg, 0), totalEq = prior + eqMg;
    const base = predictPeakLevel({ doseMg: totalEq, sex: p.sex, heightCm: p.heightCm ?? 170, weightKg: p.weightKg ?? 70, ageYears: p.ageYears ?? 45 });
    const [lo, hi] = SOURCED.peakRegression.fittedDoseMg, outside = totalEq < lo || totalEq > hi || drug !== 'bupivacaine' || baricity !== 'hyperbaric';
    const rec = { tSec: this.timeSec, route: 'intrathecal', drug, doseMg, equivalentMg: eqMg, baricity, interspace, positionAtInjection: this.position, supinePeak: base, outsideFittedRange: outside,
      durationFactor: clamp(Math.pow(totalEq / 12, A.durationDoseExponent), 0.5, 1.5) * (drug === 'lidocaine' ? A.lidocaineDurationFactor : 1) };
    const first = this._intrathecal.length === 0; this._intrathecal.push(rec); this._history.push({ ...rec });
    this._sp = { t0: first ? this.timeSec : this._sp.t0, tLast: this.timeSec, base, baricity, target: first ? this._postureTarget(base, baricity) : Math.max(this._sp.target, this._postureTarget(base, baricity)), level: first ? Math.min(A.startLevel, base) : this._sp.level, durationFactor: rec.durationFactor, plateau: null };
    this._forced = null; this._write();
    return { ok: true, ...rec, predictedSupinePeak: segmentName(clamp(base, 0, 29)) };
  }

  /** An epidural bolus through the catheter. Boluses add: the spread follows the total volume given, the density the strongest
   *  concentration given. (The lidocaine system's own epidural route keeps the plasma level; this keeps the level of the block.) */
  administerEpidural({ drug = 'bupivacaine', concentrationPercent, volumeMl, interspace = 'L3-4' } = {}) {
    need(drug === 'bupivacaine' || drug === 'lidocaine', 'epidural drug must be bupivacaine or lidocaine');
    need(Number.isFinite(concentrationPercent) && concentrationPercent > 0 && concentrationPercent <= 2, 'concentrationPercent must be above 0 and at most 2');
    need(Number.isFinite(volumeMl) && volumeMl > 0 && volumeMl <= 40, 'volumeMl must be above 0 and at most 40'); need(interspace in ASSUMPTIONS.insertionLevel, 'interspace must be L2-3, L3-4 or L4-5');
    const E = ASSUMPTIONS.epidural, density = interp(E.density[drug], concentrationPercent), e = this._epidural || { t0: this.timeSec, volumeMl: 0, density: 0, level: -1, insertion: ASSUMPTIONS.insertionLevel[interspace], interspace };
    e.volumeMl += volumeMl; e.density = Math.max(e.density, density); e.tLast = this.timeSec; e.plateau = null;
    e.target = clamp(e.insertion + E.cephaladShare * e.volumeMl / E.mlPerSegment, 0, 29); e.lower = clamp(e.insertion - (1 - E.cephaladShare) * e.volumeMl / E.mlPerSegment, 0, 29);
    if (e.level < 0) e.level = e.insertion; this._epidural = e;
    const rec = { tSec: this.timeSec, route: 'epidural', drug, concentrationPercent, volumeMl, doseMg: concentrationPercent * 10 * volumeMl, totalVolumeMl: e.volumeMl, interspace }; this._history.push(rec); this._write();
    return { ok: true, ...rec, predictedUpperLevel: segmentName(e.target) };
  }

  /** The scenario's "high spinal" event, when a spinal is on record: the block that exists is taken upward, and everything the
   *  learner then sees comes from its height. toLevel is a segment name. */
  forceCephaladSpread({ toLevel = 'C5', overMin = 3 } = {}) { if (!this.hasIntrathecalBlock) return { ok: false, reason: 'no intrathecal dose on record' }; const to = segmentIndex(toLevel) + 0.5; this._forced = { from: this._sp.level, to, t0: this.timeSec, overSec: Math.max(1, overMin * 60), recedeAfterSec: 20 * 60 }; this._history.push({ tSec: this.timeSec, route: 'event', event: 'cephalad_spread', toLevel }); return { ok: true, toLevel }; }

  _postureTarget(base, baricity) { const A = ASSUMPTIONS; return clamp(base + (baricity === 'hyperbaric' ? A.postureOffset[this.position] : A.isobaricOffset), 0, 29); }

  tick(dt) {
    this.timeSec += dt; if (!this.hasBlock) return; const A = ASSUMPTIONS, dtMin = dt / 60;
    if (this._sp) { const s = this._sp, sinceLast = (this.timeSec - s.tLast) / 60, since0 = (this.timeSec - s.t0) / 60;
      const free = Math.exp(-sinceLast / A.fixTauMin);                                       // share of the drug still free to move
      s.target += (this._postureTarget(s.base, s.baricity) - s.target) * free * (1 - Math.exp(-dtMin / A.moveTauMin));
      const start = A.regressionStartMinAt12mg * s.durationFactor;
      if (this._forced) { const F = this._forced, u = (this.timeSec - F.t0); s.level = u <= F.overSec ? F.from + (Math.max(F.to, F.from) - F.from) * (u / F.overSec) : Math.max(F.to, F.from) - Math.max(0, u - F.overSec - F.recedeAfterSec) / 60 / A.regressionMinPerSegment; if (s.level < -1) s.level = -1; }
      else if (sinceLast < start) s.level += (s.target - s.level) * (1 - Math.exp(-dtMin / A.onsetTauMin));
      else { s.plateau ??= s.level; s.level = Math.max(-1, s.plateau - (sinceLast - start) / (A.regressionMinPerSegment * s.durationFactor)); }
      s.sinceMin = since0; }
    if (this._epidural) { const e = this._epidural, E = A.epidural, since = (this.timeSec - e.tLast) / 60;
      if (since < E.plateauMin) e.level += (e.target - e.level) * (1 - Math.exp(-dtMin / E.onsetTauMin));
      else { e.plateau ??= e.level; e.level = Math.max(e.lower - 0.01, e.plateau - (since - E.plateauMin) / E.regressionMinPerSegment); if (e.level <= e.lower) { this._epidural = null; } } }
    this._write();
  }

  /** Everything derived from the two blocks, and the fields the physiology reads. */
  _write() {
    const A = ASSUMPTIONS, s = this._sp && this._intrathecal.length ? this._sp : null, e = this._epidural;
    const spinal = s ? s.level : -1, epi = e ? e.level : -1; this.sensoryLevel = Math.max(spinal, epi); this.peakLevel = Math.max(this.peakLevel, this.sensoryLevel);
    // sympathetic block: the spinal blocks everything below its level fully; the epidural blocks a band, by its density
    const symUpper = (lvl) => lvl + A.sympatheticAboveSensory, L2 = segmentIndex('L2'), T1 = segmentIndex('T1'), T4 = segmentIndex('T4');
    const frac = (upper, lower, a, b) => clamp01((Math.min(upper, b + 1) - Math.max(lower, a)) / (b + 1 - a));                 // share of segments a..b lying inside lower..upper
    const fsS = spinal >= 0 ? frac(symUpper(spinal), 0, L2, T1) : 0, fcS = spinal >= 0 ? frac(symUpper(spinal), 0, T4, T1) : 0;
    const fsE = e ? frac(symUpper(epi), e.lower, L2, T1) * e.density : 0, fcE = e ? frac(symUpper(epi), e.lower, T4, T1) * e.density : 0;
    this.sympatheticFraction = Math.max(fsS, fsE); this.cardiacFraction = Math.max(fcS, fcE);
    const motorDensity = e && (!s || epi > spinal) ? clamp01((e.density - A.epidural.motorDensityFloor) / (1 - A.epidural.motorDensityFloor)) : 1;
    this.motorLevel = this.sensoryLevel >= 0 ? this.sensoryLevel - A.motorBelowSensory : -1;
    const full = (A.bromage.find(([lvl]) => this.motorLevel >= lvl) || [0, 0])[1]; this.bromage = s && spinal >= epi ? full : Math.round(full * motorDensity);
    this.respiratoryFactor = 1 - clamp01((this.sensoryLevel - A.phrenicFrom) / (A.phrenicTo - A.phrenicFrom));
    this.highBlock = this.sensoryLevel >= A.highBlockAt; this.totalBlock = this.sensoryLevel >= A.phrenicTo;
    const p = this.patient; if (!p) return;
    p.neuraxialSympatheticFraction = this.sympatheticFraction; p.neuraxialCardiacFraction = this.cardiacFraction; p.neuraxialRespiratoryFactor = this.respiratoryFactor;
    p.neuraxialSensoryLevel = this.sensoryLevel;
  }

  /** What a hand and a voice would find. Nothing here is random: a level is a level. */
  status() {
    const A = ASSUMPTIONS, L = this.sensoryLevel, signs = [];
    if (L >= A.dyspneaAt) signs.push('dyspnea'); if (L >= A.armWeaknessAt) signs.push('arm_weakness'); if (L >= A.phrenicFrom) signs.push('weak_voice'); if (this.totalBlock) signs.push('apnea');
    return { timeSec: this.timeSec, position: this.position, hasBlock: this.hasBlock, sensoryLevel: L, sensorySegment: L >= 0 ? segmentName(L) : null, peakLevel: this.peakLevel, peakSegment: this.peakLevel >= 0 ? segmentName(this.peakLevel) : null,
      lowerLevel: this._epidural && !(this._sp && this._intrathecal.length && this._sp.level >= this._epidural.level) ? this._epidural.lower : 0,
      motorLevel: this.motorLevel, bromage: this.bromage, sympatheticFraction: this.sympatheticFraction, cardiacFraction: this.cardiacFraction, respiratoryFactor: this.respiratoryFactor, highBlock: this.highBlock, totalBlock: this.totalBlock, signs,
      outsideFittedRange: this._intrathecal.some((r) => r.outsideFittedRange) };
  }

  /** Is this dermatome blocked to cold or pinprick right now? (Sensation is tested at one named segment.) */
  isBlocked(segment) { const i = segmentIndex(segment), st = this.status(); return st.hasBlock && this.sensoryLevel >= 0 && i <= Math.floor(this.sensoryLevel + 1e-6) && i >= Math.ceil(st.lowerLevel - 1e-6); }
}
