import { fixed, type MessageKey } from '../i18n';
import { rampColour, rampOf, type FieldRamp } from './ramps';
import {
  KM_PER_MILE,
  M_PER_FOOT,
  convertTemp,
  msToBeaufort,
  signed,
  usesMiles,
  windUnitLabel,
  type PressureUnit,
  type UserSettings,
  type WindUnit,
} from './units';

/** One block of a scale: the map's colour at a value, with the value written on it. */
export interface ScaleCell {
  text: string;
  colour: string;
  ink: string;
}

export interface Scale {
  unit: string;
  /** Low values first. */
  cells: ScaleCell[];
}

const DARK_INK = '#0b1220';
const LIGHT_INK = '#ffffff';

/** Whichever of dark and light text is easier to read on a colour. */
export function inkOn(colour: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(colour.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.19 ? DARK_INK : LIGHT_INK;
}

function cell(colour: string, text: string): ScaleCell {
  return { text, colour, ink: inkOn(colour) };
}

const WIND: Record<WindUnit, { perMs: number; values: number[] }> = {
  mph: { perMs: 2.236936, values: [0, 5, 10, 15, 20, 25, 30, 40, 50, 65, 85] },
  kmh: { perMs: 3.6, values: [0, 10, 20, 30, 40, 50, 65, 80, 100, 135] },
  ms: { perMs: 1, values: [0, 2, 4, 7, 9, 11, 13, 18, 22, 29, 38] },
  kt: { perMs: 1.943844, values: [0, 5, 10, 15, 20, 25, 35, 45, 55, 75] },
  // Beaufort is uneven: these are the lowest speeds (m/s) of each force
  bft: { perMs: 1, values: [0, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7] },
};

const PRESSURE: Record<PressureUnit, { perHpa: number; values: number[]; digits: number }> = {
  hPa: { perHpa: 1, values: [970, 980, 990, 1000, 1005, 1010, 1015, 1020, 1030, 1040], digits: 0 },
  inHg: { perHpa: 0.02953, values: [28.8, 29, 29.2, 29.4, 29.6, 29.8, 30, 30.2, 30.4, 30.6], digits: 1 },
};

/** Round numbers in the user's units, as [value in the ramp's unit, text]. */
function marks(kind: FieldRamp['kind'], s: UserSettings, ramp: string): { unit: string; values: Array<[number, string]> } {
  const plain = (unit: string, values: number[]) => ({
    unit,
    values: values.map((v): [number, string] => [v, String(v)]),
  });
  switch (kind) {
    case 'temp': {
      const shown = s.temp === 'F' ? [-20, 0, 10, 20, 32, 40, 50, 60, 70, 80, 90, 100] : [-30, -20, -10, 0, 5, 10, 15, 20, 25, 30, 35, 40];
      const perDegree = convertTemp(1, s.temp) - convertTemp(0, s.temp);
      return {
        unit: `°${s.temp}`,
        values: shown.map((v) => [(v - convertTemp(0, s.temp)) / perDegree, `${v}°`]),
      };
    }
    case 'speed': {
      const { perMs, values } = WIND[s.wind];
      return {
        unit: windUnitLabel(s.wind),
        values: values.map((v) => [v / perMs, String(s.wind === 'bft' ? msToBeaufort(v) : v)]),
      };
    }
    case 'rate':
      return s.precip === 'in'
        ? { unit: 'in/h', values: [0.01, 0.02, 0.05, 0.1, 0.2, 0.4, 0.8, 2].map((v) => [v * 25.4, fixed(v, v < 1 ? 2 : 0)]) }
        : { unit: 'mm/h', values: [0.1, 0.5, 1, 2.5, 5, 10, 20, 50].map((v) => [v, fixed(v, v % 1 ? 1 : 0)]) };
    case 'rain':
      return s.precip === 'in'
        ? { unit: 'in', values: [0.1, 0.25, 0.5, 1, 2, 3, 5, 8, 12].map((v) => [v * 25.4, fixed(v, v === 0.25 ? 2 : v < 1 ? 1 : 0)]) }
        : plain('mm', [1, 5, 10, 25, 50, 75, 100, 200, 300]);
    case 'snow':
      return s.precip === 'in'
        ? { unit: 'in', values: [1, 3, 6, 12, 18, 24, 36, 72, 144].map((v) => [v * 2.54, String(v)]) }
        : plain('cm', [1, 5, 10, 20, 40, 60, 100, 200, 400]);
    case 'pressure': {
      const { perHpa, values, digits } = PRESSURE[s.pressure];
      return { unit: s.pressure, values: values.map((v) => [v / perHpa, fixed(v, digits)]) };
    }
    case 'dbz':
      return plain('dBZ', [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65]);
    case 'percent':
      return plain('%', ramp === 'pop' ? [20, 30, 40, 50, 60, 70, 80, 90, 100] : [10, 25, 50, 75, 100]);
    case 'index':
      return plain('UV', [1, 3, 6, 8, 11, 14]);
    case 'difference': {
      const f = s.temp === 'F';
      const shown = f ? [-25, -15, -10, -5, 0, 5, 10, 15, 25] : [-15, -10, -6, -3, 0, 3, 6, 10, 15];
      return { unit: `°${s.temp}`, values: shown.map((v) => [f ? v / 1.8 : v, signed(v)]) };
    }
    case 'flux':
      return plain('W/m²', [50, 150, 300, 450, 600, 800, 1000]);
    case 'distance':
      return usesMiles(s)
        ? { unit: 'mi', values: [0.25, 0.5, 1, 2, 3, 5, 7, 10].map((v) => [v * KM_PER_MILE, fixed(v, v === 0.25 ? 2 : v < 1 ? 1 : 0)]) }
        : { unit: 'km', values: [0.5, 1, 2, 3, 5, 8, 10, 15].map((v) => [v, fixed(v, v < 1 ? 1 : 0)]) };
    case 'energy':
      return plain('J/kg', [250, 500, 1000, 1500, 2000, 3000, 4000, 5000]);
    case 'height':
      return s.precip === 'in'
        ? { unit: 'ft', values: [1, 2, 4, 6, 8, 12, 16, 20, 30, 45].map((v) => [v * M_PER_FOOT, String(v)]) }
        : { unit: 'm', values: [0.5, 1, 1.5, 2, 3, 4, 6, 9, 14].map((v) => [v, fixed(v, v % 1 ? 1 : 0)]) };
    case 'period':
      return plain('s', [3, 5, 7, 9, 11, 13, 15, 18, 22]);
    case 'flashes':
      return { unit: '/km²', values: [0.1, 0.5, 1, 3, 6, 12].map((v) => [v, fixed(v, v < 1 ? 1 : 0)]) };
    case 'hail':
      return s.precip === 'in'
        ? { unit: 'in', values: [0.25, 0.5, 0.75, 1, 1.5, 2, 2.75].map((v) => [v * 2.54, fixed(v, v % 0.5 ? 2 : v % 1 ? 1 : 0)]) }
        : { unit: 'cm', values: [0.5, 1, 2, 2.5, 3, 4, 5, 7].map((v) => [v, fixed(v, v % 1 ? 1 : 0)]) };
    case 'mass':
      return plain('µg/m³', ramp === 'pm25' || ramp === 'smoke' ? [5, 9, 20, 35, 55, 125, 225] : [15, 30, 50, 80, 155, 255, 355, 425]);
    default:
      return plain('', []);
  }
}

export function layerScale(layer: string, settings: UserSettings): Scale | null {
  const ramp = rampOf(layer);
  if (!ramp.stops.length) return null;
  const { unit, values } = marks(ramp.kind, settings, layer);
  const colourAt = (v: number) =>
    `#${rampColour(ramp, v).slice(0, 3).map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  return { unit, cells: values.map(([v, text]) => cell(colourAt(v), text)) };
}

/** RainViewer's "Universal Blue" palette every 5 dBZ, from its published colour table, light to heavy. */
const LIVE_RAIN = [
  '#cec087', '#88ddee', '#00a3e0', '#0077aa', '#005588', '#ffee00', '#ffaa00', '#ff4400', '#c10000', '#ffaaff', '#ff77ff',
];
const LIVE_SNOW = ['#c3ffff', '#9fdfff', '#5f9fff', '#3f7fff', '#1f5fff', '#003fff'];

/** Live radar colours, with words at the ends instead of values. */
export function liveRadarScales(light: string, heavy: string): Array<{ label: MessageKey; cells: ScaleCell[] }> {
  const scale = (colours: string[]) =>
    colours.map((c, i) => cell(c, i === 0 ? light : i === colours.length - 1 ? heavy : ''));
  return [
    { label: 'rain', cells: scale(LIVE_RAIN) },
    { label: 'snow', cells: scale(LIVE_SNOW) },
  ];
}

/** Kinds of weather on the Weather layer, each with its codes from light to heavy. */
export const WEATHER_KINDS: Array<{ label: MessageKey; codes: number[] }> = [
  { label: 'rain', codes: [31, 32, 33] },
  { label: 'snow', codes: [41, 42, 43] },
  { label: 'thunderstorms', codes: [70] },
  { label: 'sleet', codes: [51, 52, 53] },
  { label: 'freezingRain', codes: [61, 62, 63] },
  { label: 'fog', codes: [11, 12] },
  { label: 'wx.21', codes: [21, 22] },
];

export function weatherColour(code: number): string {
  return rampOf('wx').categories?.find(([c]) => c === code)?.[1] ?? 'transparent';
}
