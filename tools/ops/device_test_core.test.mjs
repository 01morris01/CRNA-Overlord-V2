// node --test tools/ops/device_test_core.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameStats, worstWindow, controlChecks, intersection, emulation, STEPS, summarize } from '../../world/js/device_test_core.js';

test('frameStats: median, p95, worst, share of slow frames', () => {
  const s = frameStats([...Array(90).fill(16.7), ...Array(10).fill(50.1)]);
  assert.equal(s.frames, 100); assert.equal(s.medianMs, 16.7); assert.equal(s.p95Ms, 50.1); assert.equal(s.worstMs, 50.1);
  assert.equal(s.fps, 59.9); assert.equal(s.over33Pct, 10); assert.equal(s.over50Pct, 10);
  assert.equal(frameStats([]).fps, null); assert.equal(frameStats([NaN, -1, 0]).frames, 0);
});

test('worstWindow finds the slow stretch, not the single hitch', () => {
  const fast = Array(1800).fill(16.7), slow = Array(700).fill(33.3);          // 30 s at 60, then 23 s at 30, then 30 s at 60
  const w = worstWindow([...fast, 400, ...fast, ...slow, ...fast], 20000);
  assert.ok(w.meanFps > 29 && w.meanFps < 31, `sustained ${w.meanFps}`);
  assert.equal(worstWindow(Array(100).fill(16.7), 20000), null, 'a run shorter than the window has no sustained figure');
});

test('controlChecks: overlap, off-screen, safe area, small targets', () => {
  const vp = { w: 390, h: 844 };
  const stick = { id: 'stick', interactive: true, rect: { x: 26, y: 650, w: 118, h: 118 } };
  const look = { id: 'lookstick', interactive: true, rect: { x: 246, y: 650, w: 118, h: 118 } };
  const pad = { id: 'padAct', interactive: true, rect: { x: 298, y: 570, w: 70, h: 70 } };
  assert.equal(controlChecks([stick, look, pad], vp).ok, true);
  const padLow = { ...pad, rect: { x: 298, y: 620, w: 70, h: 70 } };
  const r = controlChecks([stick, look, padLow], vp);
  assert.equal(r.ok, false); assert.deepEqual(r.overlaps.map((o) => [o.a, o.b]), [['lookstick', 'padAct']]); assert.ok(r.overlaps[0].px > 1000);
  assert.equal(controlChecks([{ ...stick, rect: { x: 300, y: 650, w: 118, h: 118 } }], vp).offscreen.length, 1);
  assert.equal(controlChecks([{ ...stick, rect: { x: 26, y: 720, w: 118, h: 118 } }], vp, { safe: { top: 47, right: 0, bottom: 34, left: 0 } }).underInset.length, 1);
  assert.equal(controlChecks([{ id: 'mark', interactive: true, rect: { x: 340, y: 10, w: 30, h: 30 } }], vp).small.length, 1);
  // two captions overlapping is not a control problem; a panel and the button it contains is not an overlap
  assert.equal(controlChecks([{ id: 'toast', interactive: false, rect: { x: 0, y: 0, w: 100, h: 40 } }, { id: 'caption', interactive: false, rect: { x: 50, y: 0, w: 100, h: 40 } }], vp).ok, true);
  assert.equal(controlChecks([{ id: 'panel', interactive: true, contains: 'btn', rect: { x: 0, y: 0, w: 300, h: 300 } }, { id: 'btn', interactive: true, rect: { x: 10, y: 10, w: 60, h: 60 } }], vp).ok, true);
  assert.equal(intersection({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), null);
});

test('emulation is detected and says why; a real phone is not flagged', () => {
  assert.equal(emulation({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) Safari', maxTouchPoints: 5 }).emulated, false);
  assert.equal(emulation({ userAgent: 'Mozilla/5.0 (Macintosh) Chrome/158', maxTouchPoints: 0 }).emulated, false);
  assert.equal(emulation({ webdriver: true }).emulated, true);
  assert.equal(emulation({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1) Safari', maxTouchPoints: 0 }).emulated, true);
  assert.equal(emulation({ userAgent: 'HeadlessChrome/158' }).why.length, 1);
  assert.equal(emulation({ param: '1' }).emulated, true);
});

test('the step list covers the roadmap row D1, and summarize counts honestly', () => {
  for (const id of ['signin', 'movement', 'clinical', 'narration', 'debrief', 'save', 'resume']) assert.ok(STEPS.some((s) => s.id === id), id);
  const steps = STEPS.map((s) => ({ ...s }));
  steps[0].verdict = 'worked'; steps[0].auto = { seen: true };
  steps[1].verdict = 'worked'; steps[1].auto = { seen: false };
  steps[2].verdict = 'failed'; steps[3].verdict = 'not tried';
  const m = summarize(steps);
  assert.equal(m.worked, 2); assert.equal(m.failed, 1); assert.equal(m.notTried, 1); assert.equal(m.unanswered, STEPS.length - 4);
  assert.deepEqual(m.disagreements, ['load'], 'a step the person marked worked but the page never saw is called out');
});
