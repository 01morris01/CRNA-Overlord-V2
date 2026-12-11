/** xr_grips_worker.js: the finger solve of js/xr_grips.js run off the drawing thread (11 Dec 2026).
 *  WHY: on the XREAL glasses (physical log KKX-808, staging dec679f) every take of a thing froze the picture for 4 to 8 seconds and every
 *  millimetre of plunger travel for about 0.9 s: solveGrip ran inside the frame. Here it runs in a worker; the hand is drawn as tracked until
 *  the answer arrives. Messages: { op:'solve', id, J, R, side, def, inst } -> { id, sol | null, ms }; { op:'redo', id, digits, defs } -> { id, loc, digits, tipGapsMm, ms }. */
import { solveGrip } from './xr_grips.js';
const sols = new Map();
const lean = (s) => ({ loc: s.loc, axisL: s.axisL, anchorL: s.anchorL, nL: s.nL, twistL: s.twistL, flat: s.flat, exactN: s.exactN, sign: s.sign, tipGapsMm: s.tipGapsMm, size: s.size, T0: s.T0, digits: s.digits, palm: s.palm,
  cyl: s.cyl ? { r: s.cyl.r, lo: s.cyl.lo, hi: s.cyl.hi, t: s.cyl.t, id: s.cyl.id } : null, parts: (s.parts || []).map((p) => ({ id: p.id, t: p.t, r: p.r, lo: p.lo, hi: p.hi })) });
self.onmessage = (ev) => { const m = ev.data, t0 = performance.now();
  try {
    if (m.op === 'solve') { const s = solveGrip(m.J, m.R, m.side, m.def, m.inst); if (s) { sols.set(m.id, s); if (sols.size > 8) sols.delete(sols.keys().next().value); } self.postMessage({ id: m.id, op: 'solve', sol: s ? lean(s) : null, ms: performance.now() - t0 }); }
    else if (m.op === 'redo') { const s = sols.get(m.id); if (!s) { self.postMessage({ id: m.id, op: 'redo', gone: true }); return; } s.redo(m.digits, m.defs); self.postMessage({ id: m.id, op: 'redo', loc: s.loc, digits: s.digits, tipGapsMm: s.tipGapsMm, ms: performance.now() - t0 }); }
    else if (m.op === 'free') sols.delete(m.id);
  } catch (e) { self.postMessage({ id: m.id, op: m.op, error: String(e && e.message || e) }); } };
