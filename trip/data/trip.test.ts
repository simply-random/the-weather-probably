import { describe, expect, it } from 'vitest';
import { classifyRoadHazard, evaluateTripCorridor, sampleRouteCoords, type TripCorridor } from './client';

describe('The Trip, Probably helpers', () => {
  it('classifies road weather hazards correctly', () => {
    expect(classifyRoadHazard(0, 10, 18)).toBe('clear');
    expect(classifyRoadHazard(1.2, 60, 30)).toBe('caution');
    expect(classifyRoadHazard(6.0, 90, 75)).toBe('severe');
  });

  it('samples evenly spaced waypoints including start and end', () => {
    const pts: Array<[number, number]> = Array.from({ length: 20 }, (_, i) => [i, i]);
    const sampled = sampleRouteCoords(pts, 6);
    expect(sampled.length).toBe(6);
    expect(sampled[0]).toEqual([0, 0]);
    expect(sampled[5]).toEqual([19, 19]);
  });

  it('evaluates corridor weather at actual arrival UTC timestamp rather than index 0', () => {
    const times = ['2026-12-30T00:00', '2026-12-30T15:00', '2026-12-30T18:00'];
    const corridor: TripCorridor = {
      distanceKm: 300,
      durationHours: 3,
      geometry: [
        [-74, 40.7],
        [-71, 42.3],
      ],
      stops: [
        { lat: 40.7, lon: -74, time: times, tempC: [1, 10, 12], precipProb: [90, 5, 10], precipMm: [5, 0, 0], gustKmh: [70, 15, 20] },
        { lat: 42.3, lon: -71, time: times, tempC: [0, 8, 11], precipProb: [90, 10, 15], precipMm: [5, 0, 0], gustKmh: [70, 15, 20] },
      ],
    };
    const plan = evaluateTripCorridor(corridor, 0, Date.parse('2026-12-30T15:00:00Z'));
    expect(plan.stops[0].tempC).toBe(10);
    expect(plan.stops[1].tempC).toBe(11);
    expect(plan.worstHazard).toBe('clear');
  });
});
