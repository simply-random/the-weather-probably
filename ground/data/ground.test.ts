import { describe, expect, it } from 'vitest';
import { classifyFloodRatio, haversineKm } from './client';

describe('The Ground, Probably helpers', () => {
  it('classifies river flood discharge ratios', () => {
    expect(classifyFloodRatio(3.0)).toBe('High flood risk');
    expect(classifyFloodRatio(1.8)).toBe('Elevated flow');
    expect(classifyFloodRatio(1.0)).toBe('Normal flow');
    expect(classifyFloodRatio(0.2)).toBe('Low flow / Dry');
  });

  it('computes accurate great-circle distance', () => {
    const km = haversineKm(37.7749, -122.4194, 34.0522, -118.2437);
    expect(km).toBeGreaterThan(540);
    expect(km).toBeLessThan(575);
  });
});
