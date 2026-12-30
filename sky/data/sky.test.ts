import { describe, expect, it } from 'vitest';
import { buildNightGrid, magneticLatitude, moonPhaseInfo, nextMeteorShower, rasterizeOvation } from './client';

describe('The Sky, Probably math & rasterization', () => {
  it('computes magnetic latitude higher in North America than Europe at same lat', () => {
    const na = magneticLatitude(50, -95);
    const eu = magneticLatitude(50, 15);
    expect(na).toBeGreaterThan(eu);
  });

  it('computes valid moon illumination and upcoming meteor shower', () => {
    const m = moonPhaseInfo(new Date('2026-08-12T00:00:00Z'));
    expect(m.illumPct).toBeGreaterThanOrEqual(0);
    expect(m.illumPct).toBeLessThanOrEqual(100);
    const sh = nextMeteorShower(new Date('2026-08-10T00:00:00Z'));
    expect(sh.name).toBe('Perseids');
    expect(sh.daysAway).toBe(2);
  });

  it('rasterizes OVATION coordinates and builds night grid', () => {
    const g = rasterizeOvation([[10, 68, 72]]);
    expect(g[(90 - 68) * 360 + 10]).toBe(72);
    const night = buildNightGrid(new Date('2026-06-21T12:00:00Z'));
    expect(night.length).toBe(360 * 181);
  });
});
