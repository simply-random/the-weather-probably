import type { RampTexels } from '../../src/weather/ramps';
import type { ClimateMapLayer } from '../types';

type Stop = [number, string, number]; // [value, hex, alpha 0..1]

// Warming anomaly (°C vs 1985-2014): cool blue below 0, yellow -> orange -> crimson -> deep violet
const WARMING_STOPS: Stop[] = [
  [-1.0, '#2563eb', 0.85],
  [0.0, '#fef9c3', 0.08],
  [0.5, '#fde047', 0.58],
  [1.5, '#fb923c', 0.74],
  [2.5, '#ef4444', 0.84],
  [4.0, '#b91c1c', 0.9],
  [6.0, '#7f1d1d', 0.94],
  [8.5, '#4c0519', 0.96],
];

// Precipitation change (% vs 1985-2014): brown drying -> transparent near 0 -> teal/emerald wetting
const PRECIP_STOPS: Stop[] = [
  [-40, '#78350f', 0.92],
  [-25, '#b45309', 0.84],
  [-12, '#f59e0b', 0.68],
  [-4, '#fde68a', 0.0],
  [4, '#99f6e4', 0.0],
  [12, '#2dd4bf', 0.68],
  [25, '#0d9488', 0.84],
  [45, '#115e59', 0.92],
];

// Additional hot days >= 35°C (days/yr)
const HOT_DAYS_STOPS: Stop[] = [
  [0, '#fef3c7', 0.0],
  [4, '#fde047', 0.52],
  [15, '#fb923c', 0.72],
  [35, '#ef4444', 0.84],
  [65, '#991b1b', 0.92],
  [110, '#4c0519', 0.96],
];

// Change in frost nights <= 0°C (mostly negative: fewer freezing nights)
const FROST_DAYS_STOPS: Stop[] = [
  [-90, '#991b1b', 0.92],
  [-55, '#dc2626', 0.85],
  [-25, '#f97316', 0.74],
  [-8, '#fdba74', 0.52],
  [-2, '#fed7aa', 0.0],
  [2, '#93c5fd', 0.0],
  [15, '#2563eb', 0.78],
];

// Change in dry days (days/yr)
const DRY_DAYS_STOPS: Stop[] = [
  [-20, '#0f766e', 0.86],
  [-8, '#5eead4', 0.62],
  [-2, '#99f6e4', 0.0],
  [2, '#fde68a', 0.0],
  [8, '#f59e0b', 0.68],
  [20, '#b45309', 0.84],
  [35, '#78350f', 0.92],
];

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function buildTexels(stops: Stop[], min: number, max: number): RampTexels {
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

const TEXELS: Record<ClimateMapLayer, RampTexels> = {
  temp_anom: buildTexels(WARMING_STOPS, -1, 8.5),
  summer_anom: buildTexels(WARMING_STOPS, -1, 8.5),
  winter_anom: buildTexels(WARMING_STOPS, -1, 8.5),
  precip_pct: buildTexels(PRECIP_STOPS, -40, 45),
  hot_days: buildTexels(HOT_DAYS_STOPS, 0, 110),
  frost_days: buildTexels(FROST_DAYS_STOPS, -90, 15),
  dry_days: buildTexels(DRY_DAYS_STOPS, -20, 35),
};

export function climateRampTexels(layer: ClimateMapLayer): RampTexels {
  return TEXELS[layer];
}

/** Warming stripe color for a single annual anomaly (°C vs 1985-2014). */
export function stripeColor(anomC: number): string {
  const palette: [number, string][] = [
    [-0.75, '#08306b'],
    [-0.55, '#08519c'],
    [-0.35, '#2171b5'],
    [-0.18, '#4292c6'],
    [-0.05, '#9ecae1'],
    [0.05, '#e2e8f0'],
    [0.2, '#fcbba1'],
    [0.45, '#fc9272'],
    [0.75, '#fb6a4a'],
    [1.15, '#ef3b2c'],
    [1.7, '#cb181d'],
    [2.5, '#99000d'],
    [3.5, '#67000d'],
  ];
  for (const [th, col] of palette) {
    if (anomC <= th) return col;
  }
  return '#4c0519';
}
