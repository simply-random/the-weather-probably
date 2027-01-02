import { describe, expect, it } from 'vitest';
import {
  assessHikeConditions,
  assessSkiConditions,
  computeElevationBands,
  findBestHikeWindowToday,
  gfsHours,
  normalizeMountainActivity,
  normalizeMountainLayer,
  precipPhaseAt,
  summarizeSnowfall,
  windChillC,
  type GfsManifest,
  type MountainPointData,
} from './client';

function makePoint(overrides?: Partial<MountainPointData>): MountainPointData {
  const times = Array.from({ length: 48 }, (_, i) => {
    const day = i < 24 ? '2027-01-02' : '2027-01-03';
    return `${day}T${String(i % 24).padStart(2, '0')}:00`;
  });
  return {
    elevationM: 2100,
    utcOffsetSeconds: -25200,
    times,
    tempC: times.map(() => -5),
    apparentC: times.map(() => -9),
    precipMm: times.map(() => 0),
    snowfallCm: times.map((_, i) => (i < 12 ? 1.5 : 0)),
    snowDepthM: times.map(() => 1.2),
    freezingLevelM: times.map(() => 1600),
    windKmh: times.map(() => 18),
    gustKmh: times.map(() => 28),
    cloudPct: times.map(() => 35),
    visibilityM: times.map(() => 18000),
    uvIndex: times.map(() => 4),
    capeJkg: times.map(() => 20),
    weatherCode: times.map(() => 1),
    dailySunrise: ['2027-01-02T07:20', '2027-01-03T07:20'],
    dailySunset: ['2027-01-02T16:50', '2027-01-03T16:50'],
    dailySnowfallCm: [18, 4, 0, 12, 2, 0, 0],
    dailyPrecipMm: [14, 3, 0, 10, 2, 0, 0],
    ...overrides,
  };
}

describe('The Mountain, Probably alpine helpers', () => {
  it('computes elevation lapse rate, wind exposure, and snow line phase', () => {
    const bands = computeElevationBands(1500, 2, 20, 30, 2000);
    expect(bands).toHaveLength(3);
    expect(bands[0].elevationM).toBe(1500);
    expect(bands[1].elevationM).toBe(1950);
    expect(bands[2].elevationM).toBe(2400);
    expect(bands[2].tempC).toBeLessThan(bands[0].tempC);
    expect(bands[2].gustKmh).toBeGreaterThan(bands[0].gustKmh);
    expect(bands[0].phase).toBe('rain');
    expect(bands[1].phase).toBe('snow');
    expect(bands[2].phase).toBe('snow');
    expect(precipPhaseAt(1700, 2000)).toBe('mix');
  });

  it('calculates wind chill only when cold and breezy', () => {
    expect(windChillC(-10, 30)).toBeLessThan(-15);
    expect(windChillC(15, 30)).toBe(15);
    expect(windChillC(-5, 2)).toBe(-5);
  });

  it('scores deep cold powder higher than high-wind hold conditions', () => {
    const powder = assessSkiConditions({
      snow24hCm: 24,
      snow72hCm: 36,
      snowDepthCm: 140,
      tempC: -6,
      gustKmh: 22,
      cloudPct: 40,
      visibilityM: 15000,
      freezingLevelM: 1500,
      elevationM: 2200,
    });
    const windHold = assessSkiConditions({
      snow24hCm: 24,
      snow72hCm: 36,
      snowDepthCm: 140,
      tempC: -6,
      gustKmh: 78,
      cloudPct: 95,
      visibilityM: 800,
      freezingLevelM: 1500,
      elevationM: 2200,
    });
    expect(powder.statusKey).toBe('skiDeepPowder');
    expect(powder.snowQualityKey).toBe('snowQualityDryPowder');
    expect(windHold.liftRisk).toBe('high');
    expect(windHold.statusKey).toBe('skiWindHold');
    expect(powder.score).toBeGreaterThan(windHold.score);
  });

  it('penalizes high CAPE lightning risk in hiking assessment and finds best daytime window', () => {
    const clear = assessHikeConditions({
      tempC: 16,
      precipMm: 0,
      gustKmh: 14,
      cloudPct: 20,
      uvIndex: 4,
      capeJkg: 50,
      visibilityM: 20000,
      snowDepthCm: 0,
      recentPrecip24hMm: 0,
      minTemp24hC: 6,
    });
    const storm = assessHikeConditions({
      tempC: 16,
      precipMm: 3,
      gustKmh: 48,
      cloudPct: 95,
      uvIndex: 2,
      capeJkg: 1100,
      visibilityM: 2000,
      snowDepthCm: 0,
      recentPrecip24hMm: 14,
      minTemp24hC: 8,
    });
    expect(clear.statusKey).toBe('hikePrime');
    expect(storm.lightningRisk).toBe('high');
    expect(storm.statusKey).toBe('hikeStormRisk');
    expect(clear.score).toBeGreaterThan(storm.score);

    const point = makePoint({
      tempC: Array(48).fill(14),
      snowDepthM: Array(48).fill(0),
      precipMm: Array.from({ length: 48 }, (_, i) => (i >= 13 && i <= 18 ? 5 : 0)),
      capeJkg: Array.from({ length: 48 }, (_, i) => (i >= 13 && i <= 18 ? 900 : 20)),
    });
    const win = findBestHikeWindowToday(point);
    expect(win).not.toBeNull();
    expect(win!.score).toBeGreaterThanOrEqual(80);
    expect(win!.label.startsWith('0')).toBe(true);
  });

  it('summarizes snowfall and normalizes layer/activity params', () => {
    const summary = summarizeSnowfall(makePoint(), 0);
    expect(summary.snow24hCm).toBeCloseTo(18);
    expect(summary.snow7dCm).toBeCloseTo(36);
    expect(normalizeMountainLayer('powder')).toBe('snowtotal');
    expect(normalizeMountainLayer('snow')).toBe('snowdepth');
    expect(normalizeMountainActivity('ski')).toBe('ski');
    expect(normalizeMountainActivity('hike')).toBe('hike');

    const manifest: GfsManifest = {
      run: '2027-01-02T06:00:00Z',
      dir: '2027010206',
      steps: [0, 3, 6],
      hours: { snowdepth: [0, 3, 6, 9], gust: [3, 6] },
      grid: { type: 'll', nx: 1440, ny: 721, lon0: 0, lat0: 90, step: 0.25 },
      layers: { snowdepth: { scale: 0.2 } },
    };
    expect(gfsHours(manifest, 'snowdepth')).toEqual([0, 3, 6, 9]);
    expect(gfsHours(manifest, 'gust')).toEqual([3, 6]);
  });
});
