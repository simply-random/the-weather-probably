import { describe, expect, it } from 'vitest';
import type { WeatherGrid } from '../../src/weather/types';
import { findClimateAnalog } from './analogs';
import type { BaselineGrids } from './client';
import { climateRampTexels, stripeColor } from './ramps';
import { formatClimateHash, parseClimateHash } from './urlState';

describe('climate urlState', () => {
  it('round-trips coordinates, scenario, decade, and layer', () => {
    const hash = formatClimateHash({
      lat: 40.7128,
      lon: -74.006,
      scenario: 'ssp585',
      decade: 2070,
      layer: 'hot_days',
    });
    expect(hash).toBe('#40.71,-74.01,ssp585,2070,hot_days');
    expect(parseClimateHash(hash)).toEqual({
      lat: 40.71,
      lon: -74.01,
      scenario: 'ssp585',
      decade: 2070,
      layer: 'hot_days',
    });
  });

  it('ignores invalid tokens cleanly', () => {
    expect(parseClimateHash('#999,999,bad,1999,nope')).toEqual({});
  });
});

describe('climate ramps', () => {
  it('builds 256 RGBA texels for every map layer', () => {
    for (const layer of ['temp_anom', 'summer_anom', 'winter_anom', 'precip_pct', 'hot_days', 'frost_days', 'dry_days'] as const) {
      const ramp = climateRampTexels(layer);
      expect(ramp.rgba.length).toBe(256 * 4);
      expect(ramp.max).toBeGreaterThan(ramp.min);
    }
  });

  it('maps cold and hot anomalies to distinct warming stripe colors', () => {
    expect(stripeColor(-0.6)).not.toBe(stripeColor(2.0));
    expect(stripeColor(4.5)).toBe('#4c0519');
  });
});

describe('climate analog city matcher', () => {
  it('finds a warmer southern analog city while excluding the origin', () => {
    const grid: WeatherGrid = { type: 'll', nx: 360, ny: 181, lon0: 0, lat0: 90, step: 1 };
    const n = 360 * 181;
    const temp = new Float32Array(n);
    const summer = new Float32Array(n);
    const winter = new Float32Array(n);
    const precip = new Float32Array(n).fill(1000);
    const hot = new Float32Array(n);
    const frost = new Float32Array(n);
    for (let r = 0; r < 181; r += 1) {
      const lat = 90 - r;
      const baseT = 27 - Math.abs(lat) * 0.5;
      for (let c = 0; c < 360; c += 1) {
        const idx = r * 360 + c;
        temp[idx] = baseT;
        summer[idx] = baseT + 8;
        winter[idx] = baseT - 8;
      }
    }
    const baseline: BaselineGrids = { grid, temp, summer, winter, precip, hot_days: hot, frost_days: frost };
    // New York (40.7°N) warmed by +3°C should match a city around ~34–35°N (e.g. Charlotte / Atlanta / Raleigh)
    const analog = findClimateAnalog(baseline, 40.71, -74.01, 14.6 + 3, -1.4 + 3, 1000);
    expect(analog).not.toBeNull();
    expect(analog!.distanceKm).toBeGreaterThanOrEqual(120);
    expect(analog!.lat).toBeLessThan(40.71);
    expect(analog!.similarityPct).toBeGreaterThan(50);
  });
});
