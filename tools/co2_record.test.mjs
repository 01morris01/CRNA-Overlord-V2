// co2_record.test.mjs: world/js/co2_record.js keeps the model's PaCO2, its EtCO2, and the EtCO2 the monitor SHOWED apart.
//     node --test tools/co2_record.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachCo2Record, co2DebriefHTML } from '../world/js/co2_record.js';

function fakeCase(frames) {
  let i = 0, t = 0;
  const C = { co2: 'stores', tick: () => { const f = frames[Math.min(i++, frames.length - 1)]; t = f.t; return { s: { paco2: f.paco2, etco2: f.paco2 - 3, capnogramPresent: true }, mon: { gas: f.gas } }; }, debrief: () => ({ patient: 'x', lowestSpo2: 97 }) };
  attachCo2Record(C, () => t); return C;
}

test('three values, kept apart: the model PaCO2, the model EtCO2, and what the monitor showed while the gas line sampled', () => {
  const frames = []; for (let s = 0; s <= 300; s++) frames.push({ t: s, paco2: 40 + (s > 100 && s < 200 ? (s - 100) / 5 : s >= 200 ? 20 - (s - 200) / 10 : 0), gas: s >= 60 && s < 150 });
  const C = fakeCase(frames); for (let k = 0; k < frames.length; k++) C.tick(0.016);
  const d = C.debrief();
  assert.equal(d.patient, 'x', 'the debrief keeps what it had');
  const v = d.co2Values;
  assert.deepEqual([v.paco2.start, v.paco2.high, v.paco2.end], [40, 60, 50]);
  assert.equal(v.paco2.highAtS, 200);
  assert.deepEqual([v.etco2Model.start, v.etco2Model.high], [37, 57]);
  assert.equal(v.etco2Shown.start, 37, 'the first value shown is at 60 s, before the rise');
  assert.equal(v.etco2Shown.high, 46.8, 'the highest shown is the last second the line sampled (149 s), not the model peak');
  assert.equal(v.shownSeconds, 90);      // 60 s to 149 s, counted per second sampled
  assert.equal(v.rule, 'stores'); assert.equal(v.unit, 'mmHg');
  assert.ok(v.series.length >= 20 && v.series.every((p) => p.length === 4));
  const html = co2DebriefHTML(v);
  assert.match(html, /model's arterial CO2 \(PaCO2/); assert.match(html, /not a blood gas/); assert.match(html, /minus a fixed 3 mmHg/); assert.match(html, /faculty have not reviewed/);
  assert.match(html, /highest 46\.8/);
});

test('when the monitor never sampled gas, the debrief says so and gives no shown value', () => {
  const frames = Array.from({ length: 50 }, (_, s) => ({ t: s, paco2: 41, gas: false }));
  const C = fakeCase(frames); for (let k = 0; k < 50; k++) C.tick(0.016);
  const v = C.debrief().co2Values;
  assert.equal(v.etco2Shown, null); assert.equal(v.shownSeconds, 0);
  assert.match(co2DebriefHTML(v), /did not show end-tidal CO2/);
  assert.equal(co2DebriefHTML(null), '');
});
