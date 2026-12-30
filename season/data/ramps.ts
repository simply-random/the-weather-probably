import type { RampTexels } from '../../src/weather/ramps';
import type { SeasonVar } from '../types';

type Stop = [number, string, number]; // [signedProb, hex, alpha 0..1]

/**
 * CPC-style diverging tercile ramps for signed probability in [-100, +100].
 * Between -39 and +39 (Equal chances / near-normal), alpha is 0 so the basemap shows cleanly.
 */
const TEMP_STOPS: Stop[] = [
  [-90, '#1d4ed8', 0.92],
  [-70, '#2563eb', 0.86],
  [-55, '#3b82f6', 0.78],
  [-40, '#93c5fd', 0.62],
  [-38, '#93c5fd', 0.0],
  [38, '#fdba74', 0.0],
  [40, '#fdba74', 0.62],
  [55, '#f97316', 0.78],
  [70, '#dc2626', 0.86],
  [90, '#991b1b', 0.92],
];

const PRECIP_STOPS: Stop[] = [
  [-90, '#78350f', 0.92],
  [-70, '#b45309', 0.86],
  [-55, '#d97706', 0.78],
  [-40, '#fcd34d', 0.62],
  [-38, '#fcd34d', 0.0],
  [38, '#86efac', 0.0],
  [40, '#86efac', 0.62],
  [55, '#22c55e', 0.78],
  [70, '#15803d', 0.86],
  [90, '#14532d', 0.92],
];

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function buildTexels(stops: Stop[], min = -100, max = 100): RampTexels {
  const n = 256;
  const rgba = new Uint8Array(n * 4);

  for (let i = 0; i < n; i += 1) {
    const v = min + (i / (n - 1)) * (max - min);
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    if (v <= stops[0][0]) {
      [r, g, b] = parseHex(stops[0][1]);
      a = stops[0][2];
    } else if (v >= stops[stops.length - 1][0]) {
      [r, g, b] = parseHex(stops[stops.length - 1][1]);
      a = stops[stops.length - 1][2];
    } else {
      for (let s = 0; s < stops.length - 1; s += 1) {
        const [v0, c0, a0] = stops[s];
        const [v1, c1, a1] = stops[s + 1];
        if (v >= v0 && v <= v1) {
          const t = v1 === v0 ? 0 : (v - v0) / (v1 - v0);
          const [r0, g0, b0] = parseHex(c0);
          const [r1, g1, b1] = parseHex(c1);
          r = r0 + (r1 - r0) * t;
          g = g0 + (g1 - g0) * t;
          b = b0 + (b1 - b0) * t;
          a = a0 + (a1 - a0) * t;
          break;
        }
      }
    }
    rgba[i * 4] = Math.round(r);
    rgba[i * 4 + 1] = Math.round(g);
    rgba[i * 4 + 2] = Math.round(b);
    rgba[i * 4 + 3] = Math.round(a * 255);
  }
  return { rgba, min, max };
}

const SST_STOPS: Stop[] = [
  [-3.0, '#1e3a8a', 0.92],
  [-1.5, '#2563eb', 0.85],
  [-0.5, '#93c5fd', 0.65],
  [-0.2, '#93c5fd', 0.0],
  [0.2, '#fdba74', 0.0],
  [0.5, '#fdba74', 0.65],
  [1.5, '#dc2626', 0.85],
  [3.0, '#7f1d1d', 0.92],
];

const SOIL_STOPS: Stop[] = [
  [-80, '#78350f', 0.9],
  [-40, '#d97706', 0.78],
  [-15, '#fcd34d', 0.55],
  [-8, '#fcd34d', 0.0],
  [8, '#86efac', 0.0],
  [15, '#86efac', 0.55],
  [40, '#16a34a', 0.78],
  [80, '#14532d', 0.9],
];

const PAST30_STOPS: Stop[] = [
  [-5.0, '#1e3a8a', 0.92],
  [-2.5, '#2563eb', 0.84],
  [-1.0, '#93c5fd', 0.62],
  [-0.4, '#93c5fd', 0.0],
  [0.4, '#fdba74', 0.0],
  [1.0, '#fdba74', 0.62],
  [2.5, '#dc2626', 0.84],
  [5.0, '#7f1d1d', 0.92],
];

const HIST_PRECIP_STOPS: Stop[] = [
  [-80, '#78350f', 0.92],
  [-45, '#b45309', 0.84],
  [-20, '#fcd34d', 0.6],
  [-8, '#fcd34d', 0.0],
  [8, '#86efac', 0.0],
  [20, '#86efac', 0.6],
  [45, '#16a34a', 0.84],
  [80, '#14532d', 0.92],
];

export type SeasonRampKind = SeasonVar | 'sst' | 'soil' | 'past30' | 'histTemp' | 'histPrecip';

const CACHE: Record<SeasonRampKind, RampTexels> = {
  temp: buildTexels(TEMP_STOPS, -100, 100),
  precip: buildTexels(PRECIP_STOPS, -100, 100),
  sst: buildTexels(SST_STOPS, -3.5, 3.5),
  soil: buildTexels(SOIL_STOPS, -100, 100),
  past30: buildTexels(PAST30_STOPS, -6, 6),
  histTemp: buildTexels(PAST30_STOPS, -6, 6),
  histPrecip: buildTexels(HIST_PRECIP_STOPS, -100, 100),
};

export function seasonRampTexels(kind: SeasonRampKind): RampTexels {
  return CACHE[kind];
}

/** CSS background colour for a period chip on the place card. */
export function chipTint(variable: SeasonVar, pBelow: number, pAbove: number): string | undefined {
  const pNear = 100 - pBelow - pAbove;
  if (pAbove >= 40 && pAbove >= pBelow && pAbove >= pNear) {
    if (variable === 'temp') return pAbove >= 60 ? '#dc2626' : '#f97316';
    return pAbove >= 60 ? '#15803d' : '#22c55e';
  }
  if (pBelow >= 40 && pBelow > pAbove && pBelow >= pNear) {
    if (variable === 'temp') return pBelow >= 60 ? '#1d4ed8' : '#3b82f6';
    return pBelow >= 60 ? '#b45309' : '#d97706';
  }
  return undefined;
}
