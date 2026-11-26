/* CO2 exposure (pilot/eng2, roadmap S3): the engine's own CO2 tension reaches the snapshot unchanged, and the capnogram trace
   can step its scale instead of clipping at 50 mmHg. These test plumbing and display, not physiology: the CO2 rule itself is
   untouched and still awaits faculty (docs/pilot/CO2.md). */
import { describe, expect, it } from 'vitest';
import { SimRunner } from '../ui/simRunner.js';
import { createWaveformRenderer } from '../../ui/liveWaveformRenderer.js';

describe('the snapshot publishes what the CO2 step computes', () => {
  it('paco2 is the patient state value and etco2 is paco2 - 3, under both rules', () => {
    for (const rule of ['legacy', 'stores']) {
      const runner = new SimRunner(); runner.v.co2Kinetics = rule; runner.stepFor(60);
      const s = runner.snapshot();
      expect(s.paco2).toBe(runner.p.paCO2);
      expect(s.etco2).toBeCloseTo(Math.max(0, s.paco2 - 3), 9);
      expect(s.co2Rule).toBe(rule);
      expect(s.va).toBeGreaterThan(0);
      expect(s.deadSpace).toBeGreaterThan(0);
    }
  });
  it('va and deadSpace are the values the step used: at steady state under stores, paco2 = 0.863 x VCO2 / VA', () => {
    const runner = new SimRunner(); runner.v.co2Kinetics = 'stores'; runner.stepFor(120 * 60);
    const s = runner.snapshot();
    expect(s.paco2).toBeCloseTo(0.863 * runner.p.vco2MlMin / s.va, 0);
  });
  it('publishing changes nothing: the same run with and without reading the snapshot ends at the same PaCO2', () => {
    const a = new SimRunner(), b = new SimRunner();
    for (let i = 0; i < 30; i++) { a.stepFor(10); b.stepFor(10); a.snapshot(); }
    expect(a.p.paCO2).toBe(b.p.paCO2);
  });
});

describe('capnogram scale', () => {
  const feed = (r, etco2, s = 3) => { for (let i = 0; i < s * 4; i++) r.advance(0.25, { hr: 70, spo2: 99, rr: 12, etco2, capnogramPresent: true }); return r.snapshot(); };
  it('the default stays the original fixed 0-50 scale (the classic display is unchanged)', () => {
    const r = createWaveformRenderer({ sampleRate: 100, seconds: 6 });
    expect(feed(r, 67).co2ScaleMax).toBe(50);
    expect(Math.max(...r.snapshot().co2)).toBeCloseTo(1, 5);
  });
  it('with steps, 53 and 67 mmHg no longer draw the same flat top: the scale steps to 75', () => {
    const peak = (et) => { const r = createWaveformRenderer({ sampleRate: 100, seconds: 6, co2Scales: [50, 75, 100] }); const s = feed(r, et); return { max: Math.max(...s.co2), scale: s.co2ScaleMax }; };
    const a = peak(53), b = peak(67);
    expect(a.scale).toBe(75); expect(b.scale).toBe(75);
    expect(b.max).toBeGreaterThan(a.max); expect(b.max).toBeLessThan(1);
    expect(peak(38).scale).toBe(50); expect(peak(120).scale).toBe(100);
  });
  it('the scale comes back down only below 90 % of the step under it (no flicker at the boundary)', () => {
    const r = createWaveformRenderer({ sampleRate: 100, seconds: 6, co2Scales: [50, 75, 100] });
    expect(feed(r, 60).co2ScaleMax).toBe(75);
    expect(feed(r, 48).co2ScaleMax).toBe(75);
    expect(feed(r, 44).co2ScaleMax).toBe(50);
  });
});
