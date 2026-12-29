import { t, tOptional } from '../i18n';

export type FieldStop = [number, string, number?];
export type CategoryEntry = [number, string, number?];
export type UnitSystem = 'us' | 'metric';

export interface FieldRamp {
  kind: 'temp' | 'speed' | 'category' | 'rate' | 'rain' | 'snow' | 'dbz' | 'percent' | 'flux' | 'pressure' | 'distance' | 'energy' | 'height' | 'period' | 'mass' | 'flashes' | 'hail' | 'index' | 'difference';
  stops: FieldStop[];
  categories?: CategoryEntry[];
}

export interface RampTexels {
  rgba: Uint8Array;
  min: number;
  max: number;
  categorical?: boolean;
}

export interface DisplayUnit {
  unit: string;
  f: (v: number) => number;
  digits: number;
}

const fToC = (f: number) => ((f - 32) * 5) / 9;
const mphToMs = (v: number) => v / 2.236936;

export const RAMPS: Record<string, FieldRamp> = {
  temp2m: {
    kind: 'temp',
    stops: ([
      [-40, '#e4e4e4'], [-20, '#cf6fcf'], [-10, '#a43fb2'], [0, '#6c3ea5'], [10, '#4c5ea9'],
      [20, '#3e74c1'], [30, '#2f9e97'], [40, '#3fa64a'], [50, '#83b43f'], [60, '#bdb440'],
      [70, '#c9923b'], [80, '#c1663f'], [90, '#9e2c4e'], [100, '#6d1f34'], [120, '#3d1414'],
    ] as Array<[number, string]>).map(([f, c]): FieldStop => [fToC(f), c]),
  },
  wind: {
    kind: 'speed',
    stops: ([
      [0, '#6271b7'], [5, '#3d96c8'], [10, '#3dbb8a'], [15, '#7cc63c'], [20, '#d7d13a'],
      [25, '#eea533'], [30, '#ea6b2b'], [40, '#d4293b'], [50, '#a3206e'], [65, '#6a2394'], [85, '#e4e4e4'],
    ] as Array<[number, string]>).map(([v, c]): FieldStop => [mphToMs(v), c]),
  },
  wx: {
    kind: 'category',
    stops: [],
    categories: [
      [70, '#ff3b1f'],
      [63, '#d1235a'],
      [62, '#f26b8f'],
      [61, '#ffb3c7'],
      [53, '#9440c4'],
      [52, '#c47ae0'],
      [51, '#e3b6f2'],
      [43, '#2f6fe0'],
      [42, '#6fb3ff'],
      [41, '#bfe3ff'],
      [33, '#12752a'],
      [32, '#36b34a'],
      [31, '#8fe08a'],
      [22, '#6e5b46'],
      [21, '#9c8a74', 0.75],
      [12, '#a9b1ba', 0.85],
      [11, '#c7cdd3', 0.6],
    ],
  },
  precip: {
    kind: 'rate',
    stops: [
      [0.05, '#9fd3f2', 0], [0.1, '#9fd3f2', 0.55], [0.5, '#5aaee8', 0.75], [1, '#2f80d6', 0.85],
      [2.5, '#2fae4f', 0.9], [5, '#e9d23c', 0.95], [10, '#ef8a2c'], [20, '#d4303a'], [50, '#9b2a8a'],
    ],
  },
  /** Millimetres that fell over a period. */
  rain: {
    kind: 'rain',
    stops: [
      [0.2, '#b5dcf5', 0], [1, '#a3d3f3', 0.6], [5, '#5aaee8', 0.8], [10, '#2f80d6', 0.88], [25, '#2fae4f', 0.92],
      [50, '#e9d23c', 0.95], [75, '#ef8a2c'], [100, '#d4303a'], [200, '#9b2a8a'], [300, '#5b1f7a'],
    ],
  },
  /** Centimetres of snow, fallen or on the ground. */
  snow: {
    kind: 'snow',
    stops: [
      [0.2, '#d6ecff', 0], [1, '#cfe8ff', 0.7], [5, '#9ccbf7', 0.85], [15, '#5d9bea', 0.92], [30, '#3b67cf'],
      [60, '#5a3fb8'], [100, '#8f35a8'], [200, '#c43c8e'], [400, '#f0a3c4'],
    ],
  },
  radar: {
    kind: 'dbz',
    stops: [
      [5, '#04e9e7', 0], [10, '#04e9e7', 0.7], [15, '#019ff4', 0.8], [20, '#02c602', 0.85],
      [30, '#008e00', 0.9], [35, '#f2e600'], [40, '#e5bc00'], [45, '#fd9500'], [50, '#fd0000'],
      [55, '#d40000'], [60, '#bc0000'], [65, '#f800fd'], [72, '#9854c6'],
    ],
  },
  cloud: {
    kind: 'percent',
    stops: [[5, '#f4f6f8', 0], [30, '#e6eaee', 0.35], [60, '#d4d9de', 0.6], [85, '#c3c8cd', 0.78], [100, '#b0b5ba', 0.88]],
  },
  /** Chance of rain or snow. */
  pop: {
    kind: 'percent',
    stops: [
      [5, '#bfe0f5', 0], [15, '#a9d6f3', 0.5], [30, '#6fb5ea', 0.75], [50, '#3f8fdc', 0.85], [70, '#2f63c4', 0.92],
      [85, '#4a3fae'], [100, '#5b2486'],
    ],
  },
  /** The WHO's colours. */
  uv: {
    kind: 'index',
    stops: [
      [0.5, '#5aa64a', 0], [1, '#5aa64a', 0.55], [2.5, '#5aa64a', 0.8], [3, '#f2d235', 0.88], [5.5, '#f0b62f'], [6, '#ee8f2c'],
      [7.5, '#e8702a'], [8, '#d8322f'], [10.5, '#c0243c'], [11, '#8f4fb5'], [16, '#4b2380'],
    ],
  },
  /** Degrees (°C) above or below the usual. */
  anomaly: {
    kind: 'difference',
    stops: [
      [-20, '#3b1f7a'], [-12, '#2a4fb0'], [-6, '#5b9be0'], [-2, '#bcd9f2', 0.75], [0, '#eceff2', 0.45], [2, '#f8d9bd', 0.75],
      [6, '#ec8f55'], [12, '#c22f34'], [20, '#64102f'],
    ],
  },
  /** Kilometres. Coloured only where it is hazy or worse. */
  visibility: {
    kind: 'distance',
    stops: [
      [0, '#6d1f5c'], [0.5, '#b32d56'], [1, '#e0603a'], [2, '#f0a63d'], [5, '#e8dc7a', 0.85], [10, '#b5d8c4', 0.55],
      [16, '#b5d8c4', 0],
    ],
  },
  /** J/kg. */
  cape: {
    kind: 'energy',
    stops: [
      [50, '#8fd19e', 0], [250, '#8fd19e', 0.6], [500, '#4fb36a', 0.8], [1000, '#e9d23c', 0.9], [2000, '#ef8a2c'],
      [3000, '#d4303a'], [4000, '#9b2a8a'], [5500, '#5b1f7a'],
    ],
  },
  /** Flashes per km² in five minutes. The model gives small numbers around every storm that has ice in its cloud. */
  lightning: {
    kind: 'flashes',
    stops: [
      [0.02, '#f7e97a', 0], [0.1, '#f7e97a', 0.6], [0.5, '#f5c93a', 0.85], [1, '#ef9a2c', 0.95], [3, '#dd4a3a'], [6, '#a5308f'],
      [12, '#54278f'],
    ],
  },
  /** Centimetres across. From 2.5 cm (an inch) the US calls it severe. */
  hail: {
    kind: 'hail',
    stops: [
      [0.2, '#a9d8f0', 0], [0.5, '#8fcbe9', 0.75], [1, '#4a94d8', 0.9], [2, '#4f63c4'], [2.5, '#e0a52e'], [4, '#d4303a'],
      [7, '#7a1f6b'],
    ],
  },
  /** Metres. */
  wave: {
    kind: 'height',
    stops: [
      [0, '#2f5fa8'], [0.5, '#3d96c8'], [1, '#3dbb8a'], [2, '#a5c93c'], [3, '#ecd23a'], [4, '#ee9a33'], [6, '#d4293b'],
      [9, '#8f2394'], [14, '#e4e4e4'],
    ],
  },
  /** Seconds. */
  waveperiod: {
    kind: 'period',
    stops: [
      [2, '#54478c'], [5, '#2c699a'], [8, '#16a29a'], [11, '#83c65c'], [14, '#efd43f'], [17, '#ef8a2c'], [22, '#b3264a'],
    ],
  },
  /** Micrograms per cubic metre. Fine particles take on the colours of the US levels. */
  pm25: {
    kind: 'mass',
    stops: [
      [2, '#7cc48a', 0], [9, '#5fb56f', 0.6], [20, '#e3cf45', 0.85], [35, '#ee9a33', 0.92], [55, '#dd3f3a'],
      [125, '#8f3f97'], [225, '#6b1527'],
    ],
  },
  pm10: {
    kind: 'mass',
    stops: [
      [8, '#7cc48a', 0], [30, '#5fb56f', 0.6], [80, '#e3cf45', 0.85], [155, '#ee9a33', 0.92], [255, '#dd3f3a'],
      [355, '#8f3f97'], [425, '#6b1527'],
    ],
  },
  dust: {
    kind: 'mass',
    stops: [
      [8, '#ead9a8', 0], [30, '#e6cd8c', 0.6], [80, '#d9a657', 0.85], [155, '#c27a35', 0.95], [255, '#964f25'], [425, '#54281a'],
    ],
  },
  rh: {
    kind: 'percent',
    stops: [
      [0, '#8a5a2c'], [20, '#c4975a'], [40, '#e6d9b0'], [60, '#a5d6bf'], [80, '#3f9cc2'], [100, '#234f9e'],
    ],
  },
  solar: {
    kind: 'flux',
    stops: [
      [0, '#1c1f3f', 0], [10, '#2b2a5c', 0.6], [150, '#5d3a98'], [300, '#b8456b'],
      [450, '#e8753a'], [650, '#f5b53d'], [850, '#f8e36b'], [1050, '#fffbd0'],
    ],
  },
  pressure: {
    kind: 'pressure',
    stops: [
      [970, '#5b2a86'], [985, '#3f5fc2'], [1000, '#41a8d8'], [1010, '#9bd3a6'],
      [1016, '#eceec0'], [1024, '#f3b55a'], [1032, '#e2643a'], [1045, '#a8243a'],
    ],
  },
};

const RAMP_OF: Record<string, string> = {
  temp2m: 'temp2m',
  seatemp: 'temp2m',
  swell: 'wave',
  // Smoke is made of fine particles
  smoke: 'pm25',
  feels: 'temp2m',
  dew2m: 'temp2m',
  wind10m: 'wind',
  wind80m: 'wind',
  wind100m: 'wind',
  gust: 'wind',
  rain3: 'rain',
  rain24: 'rain',
  raintotal: 'rain',
  snow3: 'snow',
  snow24: 'snow',
  snowtotal: 'snow',
  snowdepth: 'snow',
  lowcloud: 'cloud',
  midcloud: 'cloud',
  highcloud: 'cloud',
};

export function rampOf(layer: string): FieldRamp {
  return RAMPS[RAMP_OF[layer] || layer] || RAMPS.temp2m;
}

const hex = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

/** Colour and opacity (0 to 1) the ramp gives a value. */
export function rampColour({ stops }: FieldRamp, v: number): [number, number, number, number] {
  let k = 0;
  while (k < stops.length - 2 && v > stops[k + 1][0]) k += 1;
  const [v0, c0, a0 = 1] = stops[k];
  const [v1, c1, a1 = 1] = stops[k + 1];
  const f = Math.max(0, Math.min(1, (v - v0) / (v1 - v0 || 1)));
  const [low, high] = [hex(c0), hex(c1)];
  const mix = (i: number) => Math.round(low[i] + (high[i] - low[i]) * f);
  return [mix(0), mix(1), mix(2), a0 + (a1 - a0) * f];
}

/** The layer's map colour for a value, without the map's transparency. */
export function layerColour(layer: string, v: number): string {
  return `rgb(${rampColour(rampOf(layer), v).slice(0, 3).join(' ')})`;
}

/** The layer's map colours from one value to another, as shares (0 to 1) of the way between them. */
export function gradientStops(layer: string, from: number, to: number): Array<[number, string]> {
  const between = rampOf(layer)
    .stops.map(([v]) => (v - from) / (to - from))
    .filter((share) => share > 0 && share < 1)
    .sort((a, b) => a - b);
  return [0, ...between, 1].map((share) => [share, layerColour(layer, from + (to - from) * share)]);
}

export function rampTexels(ramp: FieldRamp): RampTexels {
  if (ramp.categories) {
    const rgba = new Uint8Array(256 * 4);
    for (const [code, colour, alpha = 1] of ramp.categories) {
      rgba.set([...hex(colour), Math.round(255 * alpha)], code * 4);
    }
    return { rgba, min: 0, max: 255, categorical: true };
  }
  const { stops } = ramp;
  const min = stops[0][0];
  const max = stops[stops.length - 1][0];
  const rgba = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i += 1) {
    const v = min + ((max - min) * i) / 255;
    const [r, g, b, a] = rampColour(ramp, v);
    rgba.set([r, g, b, Math.round(255 * a)], i * 4);
  }
  return { rgba, min, max };
}

const CONVERT: Record<FieldRamp['kind'], { any?: DisplayUnit; us?: DisplayUnit; metric?: DisplayUnit }> = {
  temp: {
    us: { unit: '°F', f: (c) => (c * 9) / 5 + 32, digits: 0 },
    metric: { unit: '°C', f: (c) => c, digits: 1 },
  },
  speed: {
    us: { unit: 'mph', f: (v) => v * 2.236936, digits: 0 },
    metric: { unit: 'm/s', f: (v) => v, digits: 1 },
  },
  rate: {
    us: { unit: 'in/h', f: (v) => v / 25.4, digits: 2 },
    metric: { unit: 'mm/h', f: (v) => v, digits: 1 },
  },
  rain: {
    us: { unit: 'in', f: (v) => v / 25.4, digits: 2 },
    metric: { unit: 'mm', f: (v) => v, digits: 1 },
  },
  snow: {
    us: { unit: 'in', f: (v) => v / 2.54, digits: 1 },
    metric: { unit: 'cm', f: (v) => v, digits: 0 },
  },
  dbz: { any: { unit: 'dBZ', f: (v) => v, digits: 0 } },
  percent: { any: { unit: '%', f: (v) => v, digits: 0 } },
  flux: { any: { unit: 'W/m²', f: (v) => v, digits: 0 } },
  pressure: { any: { unit: 'hPa', f: (v) => v, digits: 0 } },
  distance: {
    us: { unit: 'mi', f: (v) => v / 1.609344, digits: 1 },
    metric: { unit: 'km', f: (v) => v, digits: 1 },
  },
  energy: { any: { unit: 'J/kg', f: (v) => v, digits: 0 } },
  height: {
    us: { unit: 'ft', f: (v) => v / 0.3048, digits: 0 },
    metric: { unit: 'm', f: (v) => v, digits: 1 },
  },
  period: { any: { unit: 's', f: (v) => v, digits: 0 } },
  mass: { any: { unit: 'µg/m³', f: (v) => v, digits: 0 } },
  flashes: { any: { unit: '/km²', f: (v) => v, digits: 1 } },
  hail: {
    us: { unit: 'in', f: (v) => v / 2.54, digits: 2 },
    metric: { unit: 'cm', f: (v) => v, digits: 1 },
  },
  index: { any: { unit: '', f: (v) => v, digits: 0 } },
  difference: {
    us: { unit: '°F', f: (v) => v * 1.8, digits: 0 },
    metric: { unit: '°C', f: (v) => v, digits: 0 },
  },
  category: { any: { unit: '', f: (v) => v, digits: 0 } },
};

export function displayUnit(layer: string, system: UnitSystem): DisplayUnit {
  const c = CONVERT[rampOf(layer).kind];
  return c.any ?? c[system] ?? c.us!;
}

export function formatValue(layer: string, system: UnitSystem, v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (layer === 'wx') return categoryName(v);
  const u = displayUnit(layer, system);
  return `${u.f(v).toFixed(u.digits)} ${u.unit}`.replace(' °', '°').trim();
}

export function compass(deg: number): string {
  return t('compass').split(' ')[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function categoryName(code: number): string {
  return tOptional(`wx.${Math.round(code)}`) ?? t('clear');
}
