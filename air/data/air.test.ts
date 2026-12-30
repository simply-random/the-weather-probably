import { describe, expect, it } from 'vitest';
import { aqiCategory, findCleanestWindow } from './client';

describe('The Air, Probably helpers', () => {
  it('classifies EPA US AQI levels accurately', () => {
    expect(aqiCategory(32).label).toBe('Good');
    expect(aqiCategory(78).label).toBe('Moderate');
    expect(aqiCategory(165).label).toBe('Unhealthy');
    expect(aqiCategory(320).label).toBe('Hazardous');
  });

  it('finds the cleanest 3-hour outdoor window', () => {
    const times = ['2026-07-01T06:00', '2026-07-01T07:00', '2026-07-01T08:00', '2026-07-01T09:00', '2026-07-01T10:00'];
    const aqi = [80, 70, 25, 20, 22];
    expect(findCleanestWindow(times, aqi)).toContain('08:00–10:00');
  });
});
