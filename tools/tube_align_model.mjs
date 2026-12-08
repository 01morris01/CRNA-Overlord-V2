// tube_align_model.mjs: the airway model's own numbers, on the real anchors of assets/models/airway/larynx_view.glb and the real tube dimensions of ett_75.glb,
// with no browser: the distances the model puts between the teeth, the folds and the carina, and the tube's depth at the teeth for each state it decides.
//   node tools/tube_align_model.mjs
// Everything printed is the model's (airway_model.js ASSUME) or the asset's own anchor; published adult ranges are in docs/pilot/TUBE-ALIGNMENT.md, not here.
import fs from 'node:fs';
import { anatomyFromGltf, tubeFrom, tubeNew, tubeStep, arcOf, vec, ASSUME } from '../world/js/airway_model.js';
const glbJson = (f) => { const b = fs.readFileSync(new URL('../assets/models/airway/' + f, import.meta.url)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };
const A = anatomyFromGltf(glbJson('larynx_view.glb')), T = tubeFrom(JSON.parse(glbJson('ett_75.glb').nodes.find((n) => n.name === 'ett').extras.ett));
const mm = (x) => +(x * 1000).toFixed(1), d = (a, b) => vec.dist(a, b);
export const numbers = () => {
  const E = A.tubeEntry, g = A.glottis, c = A.carina;
  return { incisorsOpening_mm: mm(d(A.incU, A.incL)), teethPointBelowUpperEdge_mm: mm(d(A.incU, E)), 'straight: upper incisor edge to cords_mm': mm(d(A.incU, g)), 'straight: teeth point to cords_mm': mm(d(E, g)), 'tube length teeth point to cords (free arc, R=140)_mm': mm(arcOf(d(E, g), T.R)),
    'cords to carina_mm': mm(A.tracheaLen), 'straight: upper incisor edge to carina_mm': mm(d(A.incU, c)), 'tube: cuff span from tip_mm': [mm(T.cuff0), mm(T.cuff1)], 'tube: od_mm': mm(T.od), 'tube: length_mm': mm(T.len), 'tube: marks from tip_mm': T.marks.map(mm) };
};
if (process.argv[1] && process.argv[1].endsWith('tube_align_model.mjs')) {
  console.log(JSON.stringify(numbers(), null, 1));
  const GL = [0, vec.dot(vec.sub(A.glottis, A.eso), A.aimFwd) / ASSUME.AIM_SPAN_AP_M[0]];
  const s = tubeNew(); console.log('depth at teeth (cm) | state | tip->carina | cuff below folds | tip (asset, mm)');
  for (let L = 0.02; L < 0.30; L += 0.02) { while (s.L < L - 1e-9) { tubeStep(A, T, s, { dL: Math.min(0.002, L - s.L), aim: GL, stylet: true, epiglottis: 1, glottisOpen: 1 }); if (s.stop) break; }
    console.log((s.L * 100).toFixed(1).padStart(5), s.state.padEnd(16), String(s.tipToCarinaM == null ? '-' : mm(s.tipToCarinaM)).padStart(6), String(s.cuffBelowFoldsM == null ? '-' : mm(s.cuffBelowFoldsM)).padStart(6), s.tip.map(mm).join(',')); }
}
