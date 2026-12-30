import { describe, expect, it } from 'vitest';
import { seasonRampTexels } from './ramps';
import { buildSignalYearSeries, mjoRegionName, type SignalHistoryData } from './signals';

describe('climate signals helpers', () => {
  it('maps MJO phases 1–8 to tropical regions', () => {
    expect(mjoRegionName(2)).toBe('Indian Ocean');
    expect(mjoRegionName(5)).toBe('Maritime Continent');
    expect(mjoRegionName(7)).toBe('Western Pacific');
    expect(mjoRegionName(8)).toBe('Western Hemisphere & Africa');
  });

  it('builds SST and soil moisture anomaly ramps', () => {
    const sst = seasonRampTexels('sst');
    const soil = seasonRampTexels('soil');
    expect(sst.min).toBe(-3.5);
    expect(sst.max).toBe(3.5);
    expect(soil.min).toBe(-100);
    expect(soil.max).toBe(100);
  });

  it('aggregates seasonal signal history across year boundaries', () => {
    const data: SignalHistoryData = {
      updated: '2026-12-30T00:00:00Z',
      startYear: 2022,
      endYear: 2025,
      source: 'NOAA CPC',
      series: {
        oni: {
          '2022-12': -0.8, '2023-01': -0.7, '2023-02': -0.4,
          '2023-12': 2.0, '2024-01': 1.8, '2024-02': 1.5,
          '2024-12': -0.5, '2025-01': -0.6, '2025-02': -0.4,
        },
      },
    };
    const pts = buildSignalYearSeries(data, 'oni', 12, 'season', 10);
    expect(pts).toHaveLength(3);
    expect(pts[0].year).toBe(2022);
    expect(pts[0].value).toBeCloseTo((-0.8 - 0.7 - 0.4) / 3, 2);
    expect(pts[1].year).toBe(2023);
    expect(pts[1].value).toBeCloseTo((2.0 + 1.8 + 1.5) / 3, 2);
  });
});
