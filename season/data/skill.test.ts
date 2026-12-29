import { describe, expect, it } from 'vitest';
import { classifySkill, maskFieldBySkill, seasonOfDate, skillSentence } from './skill';

describe('skill classification and masking', () => {
  it('maps calendar months to meteorological seasons', () => {
    expect(seasonOfDate(new Date('2026-12-29T00:00:00Z'))).toBe('DJF');
    expect(seasonOfDate(new Date('2027-04-15T00:00:00Z'))).toBe('MAM');
    expect(seasonOfDate(new Date('2027-07-10T00:00:00Z'))).toBe('JJA');
    expect(seasonOfDate(new Date('2027-10-01T00:00:00Z'))).toBe('SON');
  });

  it('classifies RPSS tiers and masks <= 0 cells to NaN', () => {
    expect(classifySkill(0.22).tier).toBe('good');
    expect(classifySkill(0.09).tier).toBe('modest');
    expect(classifySkill(0.02).tier).toBe('low');
    expect(classifySkill(-0.04).tier).toBe('none');
    expect(skillSentence(-0.04)).toContain('equal chances');

    const field = new Float32Array([65, -55, 45]);
    const skill = new Float32Array([0.18, 0.0, -0.05]);
    const masked = maskFieldBySkill(field, skill);
    expect(masked[0]).toBe(65);
    expect(Number.isNaN(masked[1])).toBe(true);
    expect(Number.isNaN(masked[2])).toBe(true);
  });
});
