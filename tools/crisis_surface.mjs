// crisis_surface.mjs: the anaphylaxis rule's response surface, as implemented: what a dose does across dose (10 mcg steps),
// route (IV bolus, IM, infusion), grade, time since onset, repeat interval, body weight, and trigger stopped or continuing.
//     node tools/crisis_surface.mjs [out.json]      (about three minutes)
// It runs the engine directly (SimRunner), nominal patient unless a weight is given. Read by tools/crisis_packet.py.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SimRunner } from '../crisis-sim/ui/simRunner.js';
const OUT = process.argv[2] || fileURLToPath(new URL('../docs/pilot/crisis/anaphylaxis-surface.json', import.meta.url)), r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const step = (r, s) => { r.pause(); r.stepFor(s); };
function patient(kg, grade) { const r = new SimRunner(); r.applyConfig({ weightKg: kg, heightCm: 165, ageYears: 41, sex: 'Female' }); r.pause(); r.v.co2Kinetics = 'stores'; r.preoxygenate(); step(r, 60); r.giveBolus('Propofol', 2 * kg, 'p'); r.giveBolus('Rocuronium', 0.6 * kg, 'r'); step(r, 90); r.attemptIntubation(); step(r, 36);
  r.setVentMode(1); r.setMachine({ setTidalVolume: Math.round(kg * 6.9 / 10) * 10, setRespiratoryRate: 13, setPeep: 5, o2FlowLPerMin: 1, airFlowLPerMin: 1 }); r.setVolatile({ agent: 'Sevoflurane', dialPercent: 2 }); step(r, 300); r.v.co2Kinetics = 'stores'; r.baseMap = r.snapshot().map; r.injectComplication('Anaphylaxis', { profile: { grade } }); return r; }
/** One run: `give(r, t)` is called every second after onset. Returns what happened in the 20 minutes after the first dose. */
function run({ kg = 68, grade = 3, atMin, stop, give }) { const r = patient(kg, grade), t0 = atMin * 60; let sevMin = 1, effectSec = 0, peakSbp = 0, map2 = null, arrest = null, sevAt = null;
  for (let t = 1; t <= t0 + 1200; t++) { step(r, 1); if (t === t0 && stop) r.stopSuspectedAllergen(); give(r, t - t0); r.pause(); const s = r.snapshot(), a = r.crisisState().anaphylaxis; if (t === t0) sevAt = a.severity;
    if (t > t0) { if (t <= t0 + 600) sevMin = Math.min(sevMin, a.severity); if (a.epinephrineEffect > 0.5) effectSec++; peakSbp = Math.max(peakSbp, s.sbp); if (t === t0 + 120) map2 = s.map; if (s.arrest && arrest == null) arrest = t; } }
  const a = r.crisisState().anaphylaxis, s = r.snapshot(); return { sevAtDose: r2(sevAt), sevMin: r2(sevMin), effectSec, peakSbp: Math.round(peakSbp), map2: Math.round(map2), baseMap: Math.round(r.baseMap), outcome: s.arrest ? 'arrest' : a.active && a.severity > 0.1 ? 'still active' : 'controlled', arrestMin: arrest ? r1(arrest / 60) : null, endSev: r2(a.severity) }; }
const res = { generated: new Date().toISOString().slice(0, 10), iv: [], im: [], infusion: [], repeat: [], weight: [] };
const DOSES = [...Array.from({ length: 31 }, (_, i) => i * 10), 400, 500, 1000], iv = (mcg) => (r, t) => { if (t === 0 && mcg > 0) r.giveBolus('Epinephrine', mcg / 1000, 'e'); };
for (const grade of [2, 3]) for (const stop of [true, false]) for (const atMin of [1, 3, 6]) for (const mcg of DOSES) res.iv.push({ grade, stop, atMin, mcg, ...run({ grade, atMin, stop, give: iv(mcg) }) });
for (const stop of [true, false]) for (const atMin of [1, 3, 6]) for (const mcg of [100, 150, 200, 250, 300, 350, 400, 450, 500]) res.im.push({ stop, atMin, mcg, ...run({ atMin, stop, give: (r, t) => { if (t === 0) r.giveEpinephrineIM(mcg / 1000); } }) });
for (const stop of [true, false]) for (let k = 1; k <= 15; k++) { const rate = r2(k * 0.02); res.infusion.push({ stop, rate, ...run({ atMin: 3, stop, give: (r, t) => { if (t === 0) { r.giveBolus('Epinephrine', 0.05, 'e'); r.setEpinephrineInfusion(rate); } } }) }); }
for (const stop of [true, false]) for (const mcg of [50, 100]) for (const gapMin of [1, 2, 3, 5, 10]) res.repeat.push({ stop, mcg, gapMin, ...run({ atMin: 3, stop, give: (r, t) => { if ([0, 1, 2].some((i) => t === i * gapMin * 60)) r.giveBolus('Epinephrine', mcg / 1000, 'e'); } }) });
for (const kg of [50, 60, 68, 80, 90, 110, 130]) for (const mcg of [50, 100]) res.weight.push({ kg, mcg, ...run({ kg, atMin: 3, stop: true, give: iv(mcg) }) });
for (const kg of [50, 68, 90, 110, 130]) res.weight.push({ kg, mcg: 0, ...run({ kg, atMin: 3, stop: false, give: () => {} }) });
// what the surface says about three guarantees a learner might take away
const g3 = (stop, atMin) => res.iv.filter((q) => q.grade === 3 && q.stop === stop && q.atMin === atMin), lowest = (rows) => (rows.find((q) => q.outcome === 'controlled') || {}).mcg ?? null;
res.findings = { lowestControllingDose: [true, false].flatMap((stop) => [1, 3, 6].map((atMin) => ({ stop, atMin, mcg: lowest(g3(stop, atMin)) }))), hundredAlwaysControls: res.iv.filter((q) => q.grade === 3 && q.mcg === 100).every((q) => q.outcome === 'controlled'), effectSecAt100ByWeight: res.weight.filter((q) => q.mcg === 100).map((q) => [q.kg, q.effectSec]), untreatedArrestByWeight: res.weight.filter((q) => q.mcg === 0).map((q) => [q.kg, q.arrestMin]) };
writeFileSync(OUT, JSON.stringify(res)); console.log(JSON.stringify(res.findings)); console.log('wrote ' + OUT);
