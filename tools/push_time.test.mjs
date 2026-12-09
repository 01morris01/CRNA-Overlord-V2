import test from 'node:test'; import assert from 'node:assert/strict';
import { pushSeconds, STALL_S } from '../world/js/push_time.js';
const RATE = 0.5;      // mL per second, the same figure as kit_drugs.js PUSH_ML_PER_S
function delivered(fps, seconds, credit) { let ml = 0, last = 0; const step = 1000 / fps; for (let t = step; t <= seconds * 1000 + 1e-6; t += step) { ml += RATE * credit(last, t); last = t; } return ml; }
test('mL delivered in 4 real seconds is the same at 8, 20, 60 and 90 frames a second', () => {
  const got = [8, 20, 60, 90].map(f => delivered(f, 4, pushSeconds)); for (const g of got) assert.ok(Math.abs(g - 2) / 2 < 0.05, `delivered ${g}`);
});
test('the old frame-time rule (0.05 s clamp) under-delivers at 8 frames a second: the defect this replaces', () => {
  const old = delivered(8, 4, (a, b) => Math.min((b - a) / 1000, 0.05)); assert.ok(old < 2 * 0.5, `old rule delivered ${old}`);
});
test('a stall is bounded: a 30 s gap credits no more than STALL_S', () => { assert.equal(pushSeconds(0, 30000), STALL_S); assert.equal(pushSeconds(5, 5), 0); assert.equal(pushSeconds(10, 0), 0); });
