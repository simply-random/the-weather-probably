import { describe, expect, it } from 'vitest';
import {
  decodeLongrangePointBlock,
  formatAnomaly,
  pickRunForPeriod,
  summarizeTercile,
  type LoadedRun,
  type LongrangeManifest,
} from './client';
import { chipTint, seasonRampTexels } from './ramps';

describe('tercile summaries and formatting', () => {
  it('classifies above, below, near, and equal chances using 40% threshold', () => {
    expect(summarizeTercile({ pBelow: 15, pNear: 23, pAbove: 62, anom: 2.3 })).toEqual({
      category: 'above',
      prob: 60,
      anom: 2.3,
    });
    expect(summarizeTercile({ pBelow: 58, pNear: 25, pAbove: 17, anom: -1.8 })).toEqual({
      category: 'below',
      prob: 60,
      anom: -1.8,
    });
    expect(summarizeTercile({ pBelow: 26, pNear: 46, pAbove: 28, anom: 0.1 })).toEqual({
      category: 'near',
      prob: 45,
      anom: 0.1,
    });
    expect(summarizeTercile({ pBelow: 34, pNear: 33, pAbove: 33, anom: 0.0 })).toEqual({
      category: 'equal',
      prob: 35,
      anom: 0.0,
    });
  });

  it('rounds anomalies cleanly for C, F, and precip %', () => {
    expect(formatAnomaly('temp', 2.2, 'C')).toBe('+2 °C');
    expect(formatAnomaly('temp', 2.2, 'F')).toBe('+4 °F');
    expect(formatAnomaly('temp', -1.6, 'C')).toBe('-2 °C');
    expect(formatAnomaly('precip', 24, 'C')).toBe('+20%');
    expect(formatAnomaly('precip', -36, 'F')).toBe('-40%');
  });

  it('builds diverging ramps that are transparent in Equal Chances band', () => {
    const ramp = seasonRampTexels('temp');
    expect(ramp.min).toBe(-100);
    expect(ramp.max).toBe(100);
    // Center texel (value ~0) should be fully transparent
    const mid = Math.floor(256 / 2);
    expect(ramp.rgba[mid * 4 + 3]).toBe(0);
    // Strong above (+90) and below (-90) should be opaque
    expect(ramp.rgba[10 * 4 + 3]).toBeGreaterThan(200);
    expect(ramp.rgba[245 * 4 + 3]).toBeGreaterThan(200);
    expect(chipTint('temp', 20, 62)).toBe('#dc2626');
    expect(chipTint('precip', 55, 20)).toBe('#d97706');
    expect(chipTint('temp', 34, 34)).toBeUndefined();
  });
});

describe('point block decoding', () => {
  it('decodes delta-encoded 16-bit point blocks across periods and variables', () => {
    const block = 2;
    const size = block + 1;
    const manifest: LongrangeManifest = {
      format: 1,
      model: 'gefs',
      run: '2026122900',
      initTime: '2026-12-29T00:00:00Z',
      members: 124,
      calibration: 'synthetic',
      grid: { type: 'll', nx: 360, ny: 181, lon0: 0, lat0: 90, step: 1 },
      mapScale: 0.1,
      periods: [{ id: 'w34', start: '2027-01-12', end: '2027-01-26' }],
      vars: ['temp', 'precip'],
      points: {
        block,
        rows: 90,
        cols: 180,
        channels: [
          { var: 'temp', kind: 'pBelow', scale: 1 },
          { var: 'temp', kind: 'pAbove', scale: 1 },
          { var: 'temp', kind: 'anom', scale: 0.1 },
          { var: 'precip', kind: 'pBelow', scale: 1 },
          { var: 'precip', kind: 'pAbove', scale: 1 },
          { var: 'precip', kind: 'anom', scale: 1 },
        ],
      },
    };

    // Helper: constant square of value `v` encoded as row-delta uint16
    const constantSquare = (v: number): number[] => {
      const out: number[] = [];
      for (let r = 0; r < size; r += 1) {
        out.push(v & 0xffff);
        for (let c = 1; c < size; c += 1) out.push(0);
      }
      return out;
    };

    const raw = new Uint16Array([
      ...constantSquare(15), // temp pBelow = 15%
      ...constantSquare(60), // temp pAbove = 60%
      ...constantSquare(25), // temp anom = +2.5 C
      ...constantSquare(45), // precip pBelow = 45%
      ...constantSquare(20), // precip pAbove = 20%
      ...constantSquare(-20), // precip anom = -20%
    ]).buffer;

    const decoded = decodeLongrangePointBlock(raw, manifest, 0, 0, 0.5, 0.5);
    expect(decoded.w34.temp).toEqual({ pBelow: 15, pAbove: 60, pNear: 25, anom: 2.5 });
    expect(decoded.w34.precip).toEqual({ pBelow: 45, pAbove: 20, pNear: 35, anom: -20 });
  });
});

describe('multi-source period routing', () => {
  const makeRun = (model: string, ids: string[]): LoadedRun => ({
    baseUrl: '/data',
    manifest: {
      format: 1,
      model,
      run: '2026122900',
      initTime: '2026-12-29T00:00:00Z',
      members: 40,
      calibration: 'test',
      grid: { type: 'll', nx: 360, ny: 181, lon0: 0, lat0: 90, step: 1 },
      mapScale: 0.1,
      periods: ids.map((id) => ({ id, start: '2027-01', end: '2027-01' })),
      vars: ['temp', 'precip'],
      points: { block: 8, rows: 23, cols: 45, channels: [] },
    },
  });

  it('prefers GEFS for weeks, C3S over CFSv2 for months 1-6, and CFSv2 for seasons 5-7', () => {
    const s2s = makeRun('gefs', ['w2', 'w3', 'w4', 'w34', 'w5']);
    const c3s = makeRun('c3s', ['m1', 'm2', 'm3', 's1', 's2', 's3', 's4']);
    const cfs = makeRun('cfs', ['m1', 'm2', 'm3', 's1', 's2', 's3', 's4', 's5', 's6', 's7']);

    expect(pickRunForPeriod('w34', { s2s, c3s, cfs })?.manifest.model).toBe('gefs');
    expect(pickRunForPeriod('s1', { s2s, c3s, cfs })?.manifest.model).toBe('c3s');
    expect(pickRunForPeriod('s6', { s2s, c3s, cfs })?.manifest.model).toBe('cfs');
    // Without C3S, falls back seamlessly to CFSv2
    expect(pickRunForPeriod('s1', { s2s, c3s: null, cfs })?.manifest.model).toBe('cfs');
  });
});
