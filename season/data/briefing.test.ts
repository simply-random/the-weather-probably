import { describe, expect, it } from 'vitest';
import { findAnalogYears } from './analogs';
import { buildRiskTrajectory, buildSeasonalBriefing } from './briefing';
import type { SignalHistoryData } from './signals';

const SAMPLE_HISTORY: SignalHistoryData = {
  updated: '2026-12-30T00:00:00Z',
  startYear: 2015,
  endYear: 2025,
  source: 'NOAA CPC',
  series: {
    oni: {
      '2015-01': 0.5, '2016-01': 2.5, '2018-01': -0.9, '2021-01': -1.0, '2024-01': 1.8, '2025-01': -0.6,
    },
    ao: {
      '2015-01': 1.1, '2016-01': -1.4, '2018-01': -0.3, '2021-01': -2.0, '2024-01': -0.5, '2025-01': 0.2,
    },
  },
};

describe('climate analogs & seasonal briefing', () => {
  it('ranks closest analog years by ONI + teleconnection similarity', () => {
    const analogs = findAnalogYears(
      SAMPLE_HISTORY,
      {
        ensoStatus: {
          updated: '', week: '', nino34Sst: 26, nino34Ssta: -0.9,
          oniSeason: 'DJF', oniAnom: -0.9, alertStatus: 'La Niña', synopsis: '', source: '',
        },
        aoNao: { updated: '', ao: { date: '', val: -0.4 }, nao: null, aoTrack: [], naoTrack: [], source: '' },
        teleconnections: null,
      },
      1,
      'month',
      { maxYears: 3, excludeYear: 2026 },
    );
    expect(analogs).toHaveLength(3);
    expect(analogs[0].year).toBe(2018);
    expect(analogs[0].similarity).toBeGreaterThan(80);
  });

  it('builds plain-language seasonal briefing with model agreement and analogs', () => {
    const text = buildSeasonalBriefing({
      periodLabel: 'Season 1',
      temp: { pBelow: 15, pNear: 25, pAbove: 60, anom: 1.5 },
      precip: { pBelow: 55, pNear: 25, pAbove: 20, anom: -20 },
      tempUnit: 'F',
      modelAgreement: 'agree',
      analogYears: [2018, 2021, 2011],
    });
    expect(text).toContain('Season 1 leans warmer than usual (60%, +3 °F)');
    expect(text).toContain('drier (55%)');
    expect(text).toContain('Major seasonal models agree.');
    expect(text).toContain('2018, 2021, 2011');
  });

  it('flags drought worsening and wet-ground flood risk trajectories', () => {
    const worsen = buildRiskTrajectory({
      droughtLevel: 2,
      soilAnomMm: -35,
      past30TempC: 1.0,
      temp: { pBelow: 20, pNear: 30, pAbove: 50, anom: 1.0 },
      precip: { pBelow: 55, pNear: 25, pAbove: 20, anom: -20 },
    });
    expect(worsen?.kind).toBe('drought-worsen');

    const wet = buildRiskTrajectory({
      droughtLevel: null,
      soilAnomMm: 45,
      past30TempC: 0.2,
      temp: { pBelow: 30, pNear: 40, pAbove: 30, anom: 0 },
      precip: { pBelow: 15, pNear: 25, pAbove: 60, anom: 30 },
    });
    expect(wet?.kind).toBe('wet-flood');
  });
});
