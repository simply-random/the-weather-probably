import { describe, expect, it } from 'vitest';
import { seasonRampTexels } from './ramps';
import { mjoRegionName } from './signals';

describe('climate signals helpers', () => {
  it('maps MJO phases 1–8 to tropical regions', () => {
    expect(mjoRegionName(2)).toBe('Indian Ocean');
    expect(mjoRegionName(5)).toBe('Maritime Continent');
    expect(mjoRegionName(7)).toBe('Western Pacific');
    expect(mjoRegionName(8)).toBe('Western Hemisphere & Africa');
  });

  it('builds SST and soil moisture anomaly ramps', () => {
    const sst = seasonRampTexels('sst');
    const soil = seasonRampTexels('soil');
    expect(sst.min).toBe(-3.5);
    expect(sst.max).toBe(3.5);
    expect(soil.min).toBe(-100);
    expect(soil.max).toBe(100);
  });
});
