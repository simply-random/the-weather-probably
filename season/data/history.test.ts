import { describe, expect, it } from 'vitest';
import {
  availableYearsForWindow,
  averageGrids,
  buildPlaceYearSeries,
  diffGrids,
  formatHistoryWindowLabel,
  monthsForYearWindow,
  type HistoryManifest,
  type PlaceHistory,
} from './history';

const SAMPLE_MANIFEST: HistoryManifest = {
  format: 1,
  source: 'ERA5',
  baseline: '1991-2020',
  updated: '2026-12-30T00:00:00Z',
  grid: { type: 'll', nx: 360, ny: 181, lon0: 0, lat0: 90, step: 1 },
  startYear: 2020,
  endYear: 2025,
  months: [
    '2020-01', '2020-02', '2020-03', '2020-12',
    '2021-01', '2021-02', '2021-03', '2021-12',
    '2022-01', '2022-02', '2022-03', '2022-12',
    '2023-01', '2023-02', '2023-03', '2023-12',
    '2024-01', '2024-02', '2024-03', '2024-12',
    '2025-01', '2025-02', '2025-03',
  ],
  vars: ['temp', 'precip'],
  scales: { temp: 0.05, precip: 1.0 },
  points: { block: 8, rows: 23, cols: 45 },
  oni: {
    '2020-01': 0.5, '2020-02': 0.5, '2020-03': 0.5,
    '2021-01': -1.0, '2021-02': -0.9, '2021-03': -0.8,
    '2024-01': 1.8, '2024-02': 1.5, '2024-03': 1.1,
  },
};

describe('history helpers', () => {
  it('formats month and 3-month season labels including year wrap', () => {
    expect(formatHistoryWindowLabel(1, 'month')).toBe('Jan');
    expect(formatHistoryWindowLabel(1, 'season')).toBe('Jan–Mar');
    expect(formatHistoryWindowLabel(12, 'season')).toBe('Dec–Feb');
  });

  it('expands year windows across Dec–Feb boundaries', () => {
    expect(monthsForYearWindow(2024, 1, 'month')).toEqual(['2024-01']);
    expect(monthsForYearWindow(2024, 12, 'season')).toEqual(['2024-12', '2025-01', '2025-02']);
  });

  it('filters available years to complete windows only', () => {
    expect(availableYearsForWindow(SAMPLE_MANIFEST, 1, 'season')).toEqual([2020, 2021, 2022, 2023, 2024, 2025]);
    expect(availableYearsForWindow(SAMPLE_MANIFEST, 12, 'season')).toEqual([2020, 2021, 2022, 2023, 2024]);
  });

  it('builds year series with min/max, ENSO phases, and linear trend', () => {
    const history: PlaceHistory = {
      months: SAMPLE_MANIFEST.months,
      temp: SAMPLE_MANIFEST.months.map((ym) => (Number(ym.slice(0, 4)) - 2020) * 0.4),
      precip: SAMPLE_MANIFEST.months.map(() => 10),
    };
    const summary = buildPlaceYearSeries(history, SAMPLE_MANIFEST, 'temp', 1, 'season', 10);
    expect(summary.points).toHaveLength(6);
    expect(summary.min?.year).toBe(2020);
    expect(summary.max?.year).toBe(2025);
    expect(summary.points[0].ensoPhase).toBe('el_nino');
    expect(summary.points[1].ensoPhase).toBe('la_nina');
    expect(summary.points[4].ensoPhase).toBe('el_nino');
    expect(summary.trendPerDecade).toBeCloseTo(4.0, 2);

    const last5 = buildPlaceYearSeries(history, SAMPLE_MANIFEST, 'temp', 1, 'season', 5);
    expect(last5.points.map((p) => p.year)).toEqual([2021, 2022, 2023, 2024, 2025]);
  });

  it('averages and diffs grids while preserving NaN', () => {
    const a = new Float32Array([2, NaN, -4]);
    const b = new Float32Array([4, 6, 2]);
    const avg = averageGrids([a, b]);
    expect(avg?.[0]).toBeCloseTo(3);
    expect(avg?.[1]).toBeCloseTo(6);
    expect(avg?.[2]).toBeCloseTo(-1);

    const diff = diffGrids(a, b);
    expect(diff[0]).toBeCloseTo(-2);
    expect(Number.isNaN(diff[1])).toBe(true);
    expect(diff[2]).toBeCloseTo(-6);
  });
});
