import { describe, expect, it } from 'vitest';
import { aeroHours, aqiCategory, findCleanestWindow, nearestIsoIndex, type AeroManifest } from './client';

describe('The Air, Probably helpers', () => {
  it('classifies EPA US AQI levels accurately', () => {
    expect(aqiCategory(32).label).toBe('Good');
    expect(aqiCategory(78).label).toBe('Moderate');
    expect(aqiCategory(165).label).toBe('Unhealthy');
    expect(aqiCategory(320).label).toBe('Hazardous');
  });

  it('finds the cleanest 3-hour outdoor window and skips nulls', () => {
    const times = ['2026-07-01T06:00', '2026-07-01T07:00', '2026-07-01T08:00', '2026-07-01T09:00', '2026-07-01T10:00'];
    const aqi = [null, 70, 25, 20, 22];
    expect(findCleanestWindow(times, aqi)).toContain('08:00–10:00');
  });

  it('extracts per-layer hours from object-shaped manifest and matches ISO timestamps', () => {
    const manifest: AeroManifest = {
      run: '2026-12-30T06:00:00Z',
      dir: '2026123006',
      steps: [0, 3, 6],
      hours: { pm25: [0, 3, 6, 9], dust: [3, 6] },
      grid: { type: 'll', nx: 1440, ny: 721, lon0: 0, lat0: 90, step: 0.25 },
      layers: { pm25: { scale: 0.1 } },
    };
    expect(aeroHours(manifest, 'pm25')).toEqual([0, 3, 6, 9]);
    expect(aeroHours(manifest, 'dust')).toEqual([3, 6]);
    expect(
      nearestIsoIndex(['2026-12-30T00:00', '2026-12-30T06:00', '2026-12-30T12:00'], Date.parse('2026-12-30T07:00:00Z')),
    ).toBe(1);
  });
});
