import { describe, expect, it } from 'vitest';
import { classifyRoadHazard, sampleRouteCoords } from './client';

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
});
