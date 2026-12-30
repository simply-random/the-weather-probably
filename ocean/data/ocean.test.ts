import { describe, expect, it } from 'vitest';
import { compassDir, surfQualityLabel } from './client';

describe('The Ocean, Probably marine helpers', () => {
  it('scores clean groundswell higher than choppy wind swell', () => {
    const clean = surfQualityLabel(1.8, 14);
    const choppy = surfQualityLabel(1.8, 5);
    expect(clean.score).toBeGreaterThan(choppy.score);
  });

  it('formats compass directions accurately', () => {
    expect(compassDir(0)).toBe('N');
    expect(compassDir(90)).toBe('E');
    expect(compassDir(225)).toBe('SW');
  });
});
