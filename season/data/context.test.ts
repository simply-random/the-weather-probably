import type { FeatureCollection } from 'geojson';
import { describe, expect, it } from 'vitest';
import { compareModels, droughtAtPoint, ensoContextNote, polarVortexContextNote } from './context';
import type { PlacePeriodOutlooks } from './client';

describe('place context helpers', () => {
  it('detects USDM drought category containing a point', () => {
    const usdm: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { DM: 1 },
          geometry: { type: 'Polygon', coordinates: [[[-110, 30], [-100, 30], [-100, 40], [-110, 40], [-110, 30]]] },
        },
        {
          type: 'Feature',
          properties: { DM: 3 },
          geometry: { type: 'Polygon', coordinates: [[[-106, 33], [-103, 33], [-103, 36], [-106, 36], [-106, 33]]] },
        },
      ],
    };
    expect(droughtAtPoint(usdm, -104.5, 34.5)).toBe(3);
    expect(droughtAtPoint(usdm, -108, 32)).toBe(1);
    expect(droughtAtPoint(usdm, -74, 40.7)).toBeNull();
  });

  it('compares C3S and CFSv2 agreement vs split', () => {
    const c3s: PlacePeriodOutlooks = {
      s1: {
        temp: { pBelow: 10, pNear: 20, pAbove: 70, anom: 2.0 },
        precip: { pBelow: 60, pNear: 25, pAbove: 15, anom: -20 },
      },
    };
    const cfs: PlacePeriodOutlooks = {
      s1: {
        temp: { pBelow: 15, pNear: 25, pAbove: 60, anom: 1.5 },
        precip: { pBelow: 15, pNear: 25, pAbove: 60, anom: 25 },
      },
    };
    expect(compareModels('s1', 'temp', c3s, cfs)).toBe('agree');
    expect(compareModels('s1', 'precip', c3s, cfs)).toBe('split');
    expect(compareModels('w34', 'temp', c3s, cfs)).toBeNull();
  });

  it('generates ENSO context only when |SSTA| >= 0.5 C', () => {
    const base = { updated: '', week: '', nino34Sst: 29, oniSeason: 'SON', oniAnom: 1.5, alertStatus: 'El Niño', synopsis: '', source: '' };
    expect(ensoContextNote({ ...base, nino34Ssta: 2.1 }, 40)).toContain('Strong El Niño');
    expect(ensoContextNote({ ...base, nino34Ssta: 0.2 }, 40)).toBeNull();
  });

  it('shows Polar Vortex SSW note only in winter mid/high latitudes when weak or reversed', () => {
    const pv = {
      run: '2026122900',
      initTime: '2026-12-29T00:00:00Z',
      currentU10: -4.2,
      status: 'Major SSW (Reversed)',
      sswChance35d: 85,
      isSummer: false,
      members: 31,
      source: 'GEFS',
      points: [],
    };
    expect(polarVortexContextNote(pv, 45, 1)).toContain('Major SSW underway');
    expect(polarVortexContextNote(pv, 20, 1)).toBeNull(); // tropics
    expect(polarVortexContextNote(pv, 45, 7)).toBeNull(); // summer
    expect(polarVortexContextNote({ ...pv, currentU10: 38, sswChance35d: 5 }, 45, 1)).toBeNull(); // strong vortex
  });
});
