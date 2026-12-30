import { describe, expect, it } from 'vitest';
import {
  assessRoadHazard,
  bearingDeg,
  buildReturnCorridor,
  classifyRoadHazard,
  computeCrosswindKmh,
  evaluateTripCorridor,
  recommendedStopCount,
  sampleRouteByDistance,
  sampleRouteCoords,
  scanDepartureWindows,
  tripToGeoJson,
  type TripCorridor,
} from './client';

describe('The Trip, Probably helpers', () => {
  it('classifies road weather hazards correctly', () => {
    expect(classifyRoadHazard(0, 10, 18)).toBe('clear');
    expect(classifyRoadHazard(1.2, 60, 30)).toBe('caution');
    expect(classifyRoadHazard(6.0, 90, 75)).toBe('severe');
  });

  it('detects freezing rain, icy roads, dense fog, snow, and crosswind physics', () => {
    const freezing = assessRoadHazard({ tempC: -1, precipMm: 1.0, precipProb: 80, gustKmh: 20, weatherCode: 66 });
    expect(freezing.level).toBe('severe');
    expect(freezing.reasons).toContain('freezing-rain');

    const icy = assessRoadHazard({ tempC: 0, precipMm: 0.8, precipProb: 70, gustKmh: 15 });
    expect(icy.level).toBe('severe');
    expect(icy.reasons).toContain('icy-road');

    const fog = assessRoadHazard({ tempC: 12, precipMm: 0, precipProb: 10, gustKmh: 10, visibilityM: 350 });
    expect(fog.level).toBe('severe');
    expect(fog.reasons).toContain('fog');

    const snow = assessRoadHazard({ tempC: -2, precipMm: 0.5, precipProb: 60, snowfallCm: 0.8, gustKmh: 15 });
    expect(snow.level).toBe('caution');
    expect(snow.reasons).toContain('snow');

    // 55 km/h gust perpendicular to road = severe crosswind; same gust as tailwind = caution/clear
    const xwind = computeCrosswindKmh(55, 90, 0);
    const tailwind = computeCrosswindKmh(55, 0, 0);
    expect(xwind).toBeCloseTo(55, 3);
    expect(tailwind).toBeCloseTo(0, 3);
    expect(assessRoadHazard({ tempC: 15, precipMm: 0, precipProb: 0, gustKmh: 55, crosswindKmh: xwind }).level).toBe('severe');
    expect(assessRoadHazard({ tempC: 15, precipMm: 0, precipProb: 0, gustKmh: 55, crosswindKmh: tailwind }).level).toBe('caution');
  });

  it('samples by physical distance rather than biased polyline vertex density', () => {
    // 10 tightly clustered city vertices near lon=0, then one long straight highway segment to lon=10
    const denseStart: Array<[number, number]> = [
      ...Array.from({ length: 10 }, (_, i): [number, number] => [i * 0.01, 40]),
      [10, 40],
    ];
    const waypoints = sampleRouteByDistance(denseStart, 3);
    expect(waypoints).toHaveLength(3);
    expect(waypoints[0].lon).toBeCloseTo(0, 2);
    // Midpoint should be near lon=5 (halfway in distance), NOT lon=0.05 (halfway in array index)
    expect(waypoints[1].lon).toBeGreaterThan(4.5);
    expect(waypoints[1].lon).toBeLessThan(5.5);
    expect(waypoints[1].distFrac).toBeCloseTo(0.5, 2);
    expect(waypoints[2].lon).toBeCloseTo(10, 2);
  });

  it('samples evenly spaced waypoints including start and end', () => {
    const pts: Array<[number, number]> = Array.from({ length: 20 }, (_, i) => [i, 0]);
    const sampled = sampleRouteCoords(pts, 6);
    expect(sampled.length).toBe(6);
    expect(sampled[0]).toEqual([0, 0]);
    expect(sampled[5]).toEqual([19, 0]);
  });

  it('scales recommended stop count with trip duration', () => {
    expect(recommendedStopCount(0.5)).toBe(4);
    expect(recommendedStopCount(4)).toBe(6);
    expect(recommendedStopCount(15)).toBe(12);
  });

  it('evaluates corridor weather at actual arrival UTC timestamp and scans 48h windows', () => {
    const times = ['2026-12-30T14:00', '2026-12-30T15:00', '2026-12-30T16:00', '2026-12-30T17:00', '2026-12-30T18:00'];
    const corridor: TripCorridor = {
      id: 0,
      label: 'Fastest',
      distanceKm: 300,
      durationHours: 3,
      isFallback: false,
      geometry: [
        [-74, 40.7],
        [-72.5, 41.5],
        [-71, 42.3],
      ],
      stops: [
        {
          lat: 40.7,
          lon: -74,
          coordIndex: 0,
          timeFrac: 0,
          distFrac: 0,
          bearingDeg: 55,
          time: times,
          tempC: [1, 10, 11, 12, 12],
          precipProb: [90, 5, 5, 10, 10],
          precipMm: [5, 0, 0, 0, 0],
          snowfallCm: [0, 0, 0, 0, 0],
          gustKmh: [70, 15, 15, 20, 20],
          windDirDeg: [180, 180, 180, 180, 180],
          visibilityM: [20000, 20000, 20000, 20000, 20000],
          weatherCode: [65, 1, 1, 1, 1],
          isDay: [1, 1, 1, 1, 1],
        },
        {
          lat: 42.3,
          lon: -71,
          coordIndex: 2,
          timeFrac: 1,
          distFrac: 1,
          bearingDeg: 55,
          time: times,
          tempC: [0, 8, 9, 10, 11],
          precipProb: [90, 10, 10, 10, 15],
          precipMm: [5, 0, 0, 0, 0],
          snowfallCm: [0, 0, 0, 0, 0],
          gustKmh: [70, 15, 15, 20, 20],
          windDirDeg: [180, 180, 180, 180, 180],
          visibilityM: [20000, 20000, 20000, 20000, 20000],
          weatherCode: [65, 1, 1, 1, 1],
          isDay: [1, 1, 1, 1, 1],
        },
      ],
    };

    const plan = evaluateTripCorridor(corridor, 0, Date.parse('2026-12-30T15:00:00Z'));
    expect(plan.stops[0].tempC).toBe(10);
    expect(plan.stops[1].tempC).toBe(11);
    expect(plan.worstHazard).toBe('clear');

    // Return corridor reverses stops, geometry, and bearing
    const ret = buildReturnCorridor(corridor);
    expect(ret.stops[0].lat).toBe(42.3);
    expect(ret.stops[0].timeFrac).toBe(0);
    expect(ret.stops[0].bearingDeg).toBe(235);
    expect(ret.geometry[0]).toEqual([-71, 42.3]);

    // Departure window scanner returns requested slot count
    const slots = scanDepartureWindows(corridor, 6, 1, Date.parse('2026-12-30T14:00:00Z'));
    expect(slots).toHaveLength(6);
    expect(slots[0].worstHazard).toBe('severe');
    expect(slots[1].worstHazard).toBe('clear');
    expect(slots[1].score).toBeLessThan(slots[0].score);
  });

  it('builds per-leg colored GeoJSON segments and alternative routes', () => {
    const corridor: TripCorridor = {
      id: 0,
      label: 'Fastest',
      distanceKm: 200,
      durationHours: 2,
      isFallback: false,
      geometry: [
        [-74, 40],
        [-73, 41],
        [-72, 42],
      ],
      stops: [
        {
          lat: 40,
          lon: -74,
          coordIndex: 0,
          timeFrac: 0,
          distFrac: 0,
          bearingDeg: bearingDeg([-74, 40], [-73, 41]),
          time: ['2026-12-30T15:00'],
          tempC: [15],
          precipProb: [5],
          precipMm: [0],
          snowfallCm: [0],
          gustKmh: [10],
          windDirDeg: [0],
          visibilityM: [20000],
          weatherCode: [1],
          isDay: [1],
        },
        {
          lat: 41,
          lon: -73,
          coordIndex: 1,
          timeFrac: 0.5,
          distFrac: 0.5,
          bearingDeg: bearingDeg([-74, 40], [-72, 42]),
          time: ['2026-12-30T16:00'],
          tempC: [15],
          precipProb: [5],
          precipMm: [0],
          snowfallCm: [0],
          gustKmh: [10],
          windDirDeg: [0],
          visibilityM: [20000],
          weatherCode: [1],
          isDay: [1],
        },
        {
          lat: 42,
          lon: -72,
          coordIndex: 2,
          timeFrac: 1,
          distFrac: 1,
          bearingDeg: bearingDeg([-73, 41], [-72, 42]),
          time: ['2026-12-30T17:00'],
          tempC: [15],
          precipProb: [95],
          precipMm: [8],
          snowfallCm: [0],
          gustKmh: [15],
          windDirDeg: [0],
          visibilityM: [20000],
          weatherCode: [65],
          isDay: [1],
        },
      ],
    };

    const plan = evaluateTripCorridor(corridor, 0, Date.parse('2026-12-30T15:00:00Z'));
    const geo = tripToGeoJson(plan);
    const legs = geo.features.filter((f) => f.properties?.kind === 'route');
    expect(legs).toHaveLength(2);
    expect(legs[0].properties?.hazard).toBe('clear');
    expect(legs[1].properties?.hazard).toBe('severe');
  });
});
