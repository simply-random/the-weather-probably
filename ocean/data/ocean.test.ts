import { describe, expect, it } from 'vitest';
import { compassDir, normalizeOceanLayer, surfQualityLabel, waveHours, type WaveManifest } from './client';

describe('The Ocean, Probably marine helpers', () => {
  it('scores clean groundswell higher than choppy wind swell', () => {
    const clean = surfQualityLabel(1.8, 14);
    const choppy = surfQualityLabel(1.8, 5);
    expect(clean.score).toBeGreaterThan(choppy.score);
  });

  it('formats compass directions accurately', () => {
    expect(compassDir(0)).toBe('N');
    expect(compassDir(90)).toBe('E');
    expect(compassDir(225)).toBe('SW');
  });

  it('normalizes legacy ocean layer ids and reads per-layer manifest hours', () => {
    expect(normalizeOceanLayer('wave_height')).toBe('wave');
    expect(normalizeOceanLayer('swell_height')).toBe('swell');
    expect(normalizeOceanLayer('wave_period')).toBe('waveperiod');
    expect(normalizeOceanLayer('seatemp')).toBe('seatemp');
    const manifest: WaveManifest = {
      run: '2026-12-30T06:00:00Z',
      dir: '2026123006',
      steps: [0, 3, 6],
      hours: { wave: [0, 3, 6, 9], waveperiod: [3, 6] },
      grid: { type: 'll', nx: 1440, ny: 721, lon0: 0, lat0: 90, step: 0.25 },
      layers: { wave: { scale: 0.01 } },
    };
    expect(waveHours(manifest, 'wave')).toEqual([0, 3, 6, 9]);
    expect(waveHours(manifest, 'waveperiod')).toEqual([3, 6]);
  });
});
