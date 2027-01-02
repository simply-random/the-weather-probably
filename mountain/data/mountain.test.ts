import type { FeatureCollection } from 'geojson';
import { describe, expect, it } from 'vitest';
import type { PointForecastHourly } from '../../src/weather/pointForecast';
import {
  assessHikeConditions,
  assessSkiConditions,
  computeElevationBands,
  computeTodayDaylight,
  decodeTerrariumRgb,
  findAvalancheZoneAt,
  findBestHikeWindowToday,
  freezingOffsetM,
  gfsHours,
  normalizeMountainActivity,
  normalizeMountainLayer,
  precipPhaseAtOffset,
  summarizeFromHourly,
  terrariumTileCoords,
  windChillC,
  type GfsManifest,
} from './client';

function makeHourly(overrides?: (i: number) => Partial<PointForecastHourly>): PointForecastHourly[] {
  const baseMs = Date.UTC(2027, 0, 2, 0, 0, 0);
  return Array.from({ length: 48 }, (_, i) => ({
    t: baseMs + i * 3 * 3600e3,
    temp: -5,
    feels: -9,
    dew: -8,
    precip: i < 8 ? 0.5 : 0,
    windSpeed: 5,
    windDir: 270,
    gust: 8,
    pressure: 1012,
    cloud: 35,
    solar: 240,
    wx: i < 8 ? 42 : 1,
    radar: NaN,
    ...(overrides ? overrides(i) : {}),
  }));
}

describe('The Mountain, Probably alpine helpers (GFS-only)', () => {
  it('computes elevation lapse rate, wind exposure, and snow line offset', () => {
    const bands = computeElevationBands(3.25, 20, 30);
    expect(bands).toHaveLength(3);
    expect(bands[0].offsetM).toBe(0);
    expect(bands[1].offsetM).toBe(450);
    expect(bands[2].offsetM).toBe(900);
    expect(bands[2].tempC).toBeLessThan(bands[0].tempC);
    expect(bands[2].gustKmh).toBeGreaterThan(bands[0].gustKmh);
    expect(freezingOffsetM(3.25)).toBe(500);
    expect(bands[0].phase).toBe('rain');
    expect(bands[1].phase).toBe('snow');
    expect(bands[2].phase).toBe('snow');
    expect(precipPhaseAtOffset(200, 500)).toBe('mix');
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
      wx: 42,
    });
    const windHold = assessSkiConditions({
      snow24hCm: 24,
      snow72hCm: 36,
      snowDepthCm: 140,
      tempC: -6,
      gustKmh: 78,
      cloudPct: 95,
      wx: 43,
    });
    expect(powder.statusKey).toBe('skiDeepPowder');
    expect(powder.snowQualityKey).toBe('snowQualityDryPowder');
    expect(windHold.liftRisk).toBe('high');
    expect(windHold.statusKey).toBe('skiWindHold');
    expect(powder.score).toBeGreaterThan(windHold.score);
  });

  it('penalizes thunderstorm wx code in hiking assessment and finds best daytime window', () => {
    const clear = assessHikeConditions({
      tempC: 16,
      precipMm: 0,
      gustKmh: 14,
      cloudPct: 20,
      uvIndex: 4,
      wx: 1,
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
      wx: 70,
      snowDepthCm: 0,
      recentPrecip24hMm: 14,
      minTemp24hC: 8,
    });
    expect(clear.statusKey).toBe('hikePrime');
    expect(storm.lightningRisk).toBe('high');
    expect(storm.statusKey).toBe('hikeStormRisk');
    expect(clear.score).toBeGreaterThan(storm.score);

    const hourly = makeHourly((i) => ({
      temp: 14,
      precip: i >= 6 && i <= 8 ? 5 : 0,
      wx: i >= 6 && i <= 8 ? 70 : 1,
      gust: 4,
    }));
    const win = findBestHikeWindowToday(hourly, 39.6, -106.5, Date.UTC(2027, 0, 2, 12, 0, 0), 0);
    expect(win).not.toBeNull();
    expect(win!.score).toBeGreaterThanOrEqual(80);
  });

  it('computes local daylight, snowfall summary, and normalizes layer/activity params', () => {
    const daylight = computeTodayDaylight(39.6, -106.5, Date.UTC(2027, 0, 2, 18, 0, 0));
    expect(daylight.sunriseMs).not.toBeNull();
    expect(daylight.sunsetMs).not.toBeNull();
    expect(daylight.sunsetMs!).toBeGreaterThan(daylight.sunriseMs!);

    const hourly = makeHourly();
    const summary = summarizeFromHourly(hourly, hourly[0].t);
    expect(summary.snow24hCm).toBeGreaterThan(10);

    expect(normalizeMountainLayer('powder')).toBe('snowtotal');
    expect(normalizeMountainLayer('snow')).toBe('snowdepth');
    expect(normalizeMountainActivity('ski')).toBe('ski');
    expect(normalizeMountainActivity('hike')).toBe('hike');

    const manifest: GfsManifest = {
      model: 'gfs',
      title: 'GFS',
      resolution: '0.25°',
      run: '2027-01-02T06:00:00Z',
      dir: '2027010206',
      steps: [0, 3, 6],
      hours: { snowdepth: [0, 3, 6, 9], gust: [3, 6] },
      grid: { type: 'll', nx: 1440, ny: 721, lon0: 0, lat0: 90, step: 0.25 },
      layers: { snowdepth: { title: 'Snow depth', unit: 'cm', scale: 0.2 } },
    };
    expect(gfsHours(manifest, 'snowdepth')).toEqual([0, 3, 6, 9]);
    expect(gfsHours(manifest, 'gust')).toEqual([3, 6]);
  });

  it('decodes AWS Terrarium RGB elevation and matches USFS avalanche zone polygons', () => {
    expect(decodeTerrariumRgb(128, 0, 0)).toBe(0);
    expect(decodeTerrariumRgb(138, 0, 0)).toBe(2560);
    const tc = terrariumTileCoords(39.6, -106.5, 10);
    expect(tc.z).toBe(10);
    expect(tc.x).toBeGreaterThan(0);
    expect(tc.y).toBeGreaterThan(0);

    const bandsWithElev = computeElevationBands(0, 10, 20, 2400);
    expect(bandsWithElev[0].elevationM).toBe(2400);
    expect(bandsWithElev[2].elevationM).toBe(3300);

    const fc: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            name: 'Vail & Summit County',
            center: 'CAIC',
            danger_level: 3,
            danger: 'considerable',
            color: '#f97316',
            travel_advice: 'Dangerous avalanche conditions.',
            link: 'https://avalanche.state.co.us/',
          },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-107, 39],
                [-105.5, 39],
                [-105.5, 40],
                [-107, 40],
                [-107, 39],
              ],
            ],
          },
        },
      ],
    };
    const hit = findAvalancheZoneAt(fc, 39.6, -106.5);
    expect(hit).not.toBeNull();
    expect(hit!.dangerLevel).toBe(3);
    expect(hit!.center).toBe('CAIC');
    expect(findAvalancheZoneAt(fc, 45.0, -106.5)).toBeNull();
  });
});
