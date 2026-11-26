/** co2_record.js: the carbon dioxide values of one case, kept for the debrief. It records; it changes nothing in the model.
 *
 *  What the engine computes (crisis-sim/sim/ventilatorSystem.js, the CO2 step; docs/pilot/CO2.md):
 *    paco2   ONE CO2 tension for the whole patient, in mmHg, integrated from production (VCO2) and alveolar ventilation. It is
 *            the engine's arterial value: there is no separate alveolar, venous or tissue value, and no blood gas is drawn.
 *    etco2   the end-tidal value the monitor shows, defined by the model as paco2 - 3 mmHg (a fixed gap, an engineering
 *            assumption), and dropped toward zero when the circulation stops.
 *  What the learner SAW is a third thing: the monitor shows EtCO2 only while the gas line samples a sealed mask or a connected
 *  circuit (js/cases.js `gas`) and the engine says a capnogram is present. The record keeps the three apart.
 */
const SAMPLE_S = 1, SERIES_S = 15, SERIES_MAX = 480;

function band() { return { start: null, low: null, high: null, highAt: null, end: null, n: 0 }; }
function note(b, v, t) {
  if (!Number.isFinite(v)) return;
  if (b.start === null) b.start = v;
  if (b.low === null || v < b.low) b.low = v;
  if (b.high === null || v > b.high) { b.high = v; b.highAt = t; }
  b.end = v; b.n++;
}
const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);
const out = (b) => (b.n ? { start: r1(b.start), low: r1(b.low), high: r1(b.high), highAtS: Math.round(b.highAt), end: r1(b.end) } : null);

/** Keep the values as the case runs. `now()` is the case clock in seconds. Wraps C.tick and C.debrief. */
export function attachCo2Record(C, now) {
  const rec = { paco2: band(), etco2: band(), shown: band(), shownSeconds: 0, series: [], last: -1, lastSeries: -1e9 };
  const tick = C.tick;
  C.tick = (dt) => {
    const r = tick(dt), t = now();
    if (r && r.s && t - rec.last >= SAMPLE_S) {
      const s = r.s, seen = !!(r.mon && r.mon.gas && s.capnogramPresent);
      if (rec.last >= 0 && seen) rec.shownSeconds += t - rec.last;
      rec.last = t; note(rec.paco2, s.paco2, t); note(rec.etco2, s.etco2, t); if (seen) note(rec.shown, s.etco2, t);
      if (t - rec.lastSeries >= SERIES_S && rec.series.length < SERIES_MAX) { rec.lastSeries = t; rec.series.push([Math.round(t), r1(s.paco2), r1(s.etco2), seen ? 1 : 0]); }
    }
    return r;
  };
  C.co2Record = () => summary(rec, C.co2);
  const debrief = C.debrief;
  C.debrief = () => ({ ...debrief(), co2Values: C.co2Record() });
  return C;
}

export function summary(rec, rule) {
  return { rule: rule || null, unit: 'mmHg', paco2: out(rec.paco2), etco2Model: out(rec.etco2), etco2Shown: out(rec.shown), shownSeconds: Math.round(rec.shownSeconds),
    gapRule: 'EtCO2 = PaCO2 - 3 in this model', series: rec.series.slice() };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** The debrief paragraph. Plain words: what was computed, what was shown, and what the numbers are not. */
export function co2DebriefHTML(v) {
  if (!v || !v.paco2) return '';
  const p = v.paco2, e = v.etco2Shown;
  const shown = e ? `The monitor showed end-tidal CO2 for ${mmss(v.shownSeconds)}: first ${e.start}, lowest ${e.low}, highest ${e.high} (at ${mmss(e.highAtS)}), last ${e.end} mmHg.` : 'The monitor did not show end-tidal CO2 in this case (the gas line samples only a sealed mask or a connected circuit).';
  return `<h3>Carbon dioxide</h3><p>${shown} The model's arterial CO2 (PaCO2, computed by the engine and never shown on the monitor) started at ${p.start}, ranged ${p.low} to ${p.high} (highest at ${mmss(p.highAtS)}) and ended at ${p.end} mmHg.</p>`
    + `<p class="fine">How these numbers are made: one CO2 value for the whole patient, from CO2 production and alveolar ventilation (rule: ${esc(v.rule || 'not stated')}); end-tidal is that value minus a fixed 3 mmHg, so the gap between them is always 3 mmHg here. They are model values, not a blood gas, and faculty have not reviewed the CO2 rule (docs/pilot/CO2.md).</p>`;
}
