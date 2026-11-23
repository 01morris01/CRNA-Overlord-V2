// supportedPopulation.js: which patients a learner may run on this engine. One rule, read by every screen that offers a case.
//
// STATUS OF THIS RULE: an engineering limit, not a validation. Nothing in this project has validated the engine for any
// population. The limits below say where the engine's own assumptions are known to be adult ones:
//   - every body-size rule is a fixed adult constant or a per-kilogram adult value (dead space floor of 60 mL, lung
//     compliance, one set of distribution volumes and rate constants, absolute drug order ranges, a fixed 4 L/min
//     emergence threshold, the same ventilator default for every patient);
//   - there is one pediatric branch in the whole engine (an atropine dose rule on the scenario path).
// So a patient under 18 years, or under 20 kg, keeps chart, interview and care plan, and is not offered as a live case.
// Whether 18 years and 20 kg are the right lines, and what would have to be shown before either moves, is a question
// for faculty and a pediatric anesthesia specialist (docs/pilot/ROADMAP.md, row "Patients under 20 kg").
//
// The data file data/mock-or-day/index.json also carries engineSupported per patient. This rule is applied on top of
// it wherever the schedule is loaded, so a stale or hand-edited flag cannot put an unsupported patient in a room.

export const SUPPORTED_POPULATION = Object.freeze({
  minWeightKg: 20,       // inclusive: 20.0 kg is inside, 19.9 kg is outside
  minAgeYears: 18,       // inclusive: the 18th birthday is inside
  basis: 'engineering limit; not validated; awaiting faculty and pediatric specialist review',
});

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const kg = (v) => (Math.round(v * 10) / 10).toFixed(1);

/** Is this patient inside the population a learner may run? Pure. `code` is stable for tests and records. */
export function assessPopulation({ weightKg, ageYears } = {}, limits = SUPPORTED_POPULATION) {
  const w = num(weightKg), a = num(ageYears), reasons = [];
  if (w === null || a === null) return { assignable: false, code: 'missing-data', weightInRange: false, adult: false, note: 'weight or age is missing from the record, so the case cannot be offered' };
  const weightInRange = w >= limits.minWeightKg, adult = a >= limits.minAgeYears;
  if (!weightInRange) reasons.push(`weight ${kg(w)} kg is below the engine's ${limits.minWeightKg} kg lower limit`);
  if (!adult) reasons.push(`age ${a < 1 ? 'under 1 year' : Math.floor(a) + ' y'} is under ${limits.minAgeYears}: the engine's physiology is adult-scaled and has not been reviewed for children`);
  const code = !weightInRange ? 'below-weight-limit' : !adult ? 'pediatric-unreviewed' : 'ok';
  return { assignable: weightInRange && adult, code, weightInRange, adult, note: reasons.join('; ') };
}

/** One schedule row with the rule applied on top of its own flag. Never turns an unsupported row into a supported one. */
export function applyPopulationRule(entry, limits = SUPPORTED_POPULATION) {
  if (!entry || typeof entry !== 'object') return entry;
  const a = assessPopulation(entry.physiology || {}, limits);
  if (a.assignable) return { ...entry, population: a.code };
  return { ...entry, engineSupported: false, population: a.code, engineNote: entry.engineSupported === false && entry.engineNote ? entry.engineNote : a.note };
}

/** The whole schedule file (`{ patients: [...] }`) with the rule applied to every row. */
export function applyPopulationRuleToIndex(index, limits = SUPPORTED_POPULATION) {
  if (!index || !Array.isArray(index.patients)) return index;
  return { ...index, patients: index.patients.map((p) => applyPopulationRule(p, limits)) };
}
