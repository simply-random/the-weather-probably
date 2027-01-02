import type { FeatureCollection } from 'geojson';
import type { SourceCredit } from '../../shared/SisterDrawerParts';
import { decodeField, validTime } from '../../src/weather/fieldData';
import { decodeCell, placeCell } from '../../src/weather/place';
import type { RampTexels } from '../../src/weather/ramps';
import type { WeatherGrid, WeatherManifest } from '../../src/weather/types';
import { art } from '../i18n';

export type AirLayer = 'pm25' | 'pm10' | 'dust';

export interface AeroManifest {
  run: string;
  dir: string;
  steps?: number[];
  hours?: Record<string, number[]> | number[];
  grid: WeatherGrid;
  half?: { grid: WeatherGrid };
  halfGrid?: WeatherGrid;
  points?: { block: number; layers: string[] };
  layers: Record<string, { scale: number; offset?: number; vector?: boolean; categorical?: boolean }>;
}

export function aeroHours(manifest: AeroManifest | null, layer: AirLayer): number[] {
  if (!manifest) return [];
  if (Array.isArray(manifest.hours)) return manifest.hours;
  return manifest.hours?.[layer] ?? manifest.steps ?? [];
}

export function nearestIsoIndex(times: readonly string[], targetMs: number): number {
  if (!times.length) return 0;
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < times.length; i += 1) {
    const raw = times[i];
    const ms = Date.parse(raw.endsWith('Z') ? raw : `${raw}Z`);
    if (!Number.isFinite(ms)) continue;
    const diff = Math.abs(ms - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
}

export interface AirPointForecast {
  times: string[];
  usAqi: number[];
  pm25: number[];
  pm10: number[];
  ozone: number[];
  no2: number[];
  uvIndex: number[];
  peakPollen: number;
  pollenSummary: string;
  cleanestWindow: string;
}

export const AERO_BASE_URL = 'https://theweatherprobably-aero.pages.dev';

export function getAirSources(): SourceCredit[] {
  return [
    {
      id: 'gefs-aero',
      name: 'NOAA GEFS-Aerosols 0.25°',
      agency: art('sourceGefsAgency'),
      scope: art('sourceGefsScope'),
      url: 'https://www.emc.ncep.noaa.gov/',
    },
    {
      id: 'eonet',
      name: art('sourceEonetName'),
      agency: 'NASA Earth Observatory',
      scope: art('sourceEonetScope'),
      url: 'https://eonet.gsfc.nasa.gov/',
    },
  ];
}

export const AIR_SOURCES: readonly SourceCredit[] = getAirSources();

export function aqiCategory(aqi: number): { label: string; color: string } {
  if (!Number.isFinite(aqi)) return { label: art('aqiUnknown'), color: '#94a3b8' };
  if (aqi <= 50) return { label: art('aqiGood'), color: '#22c55e' };
  if (aqi <= 100) return { label: art('aqiModerate'), color: '#eab308' };
  if (aqi <= 150) return { label: art('aqiSensitive'), color: '#f97316' };
  if (aqi <= 200) return { label: art('aqiUnhealthy'), color: '#ef4444' };
  if (aqi <= 300) return { label: art('aqiVeryUnhealthy'), color: '#a855f7' };
  return { label: art('aqiHazardous'), color: '#7f1d1d' };
}

export function formatPollenSummary(peakPol: number): string {
  if (!Number.isFinite(peakPol) || peakPol <= 0) return art('pollenNone');
  if (peakPol >= 50) return art('pollenHigh', { value: Math.round(peakPol) });
  if (peakPol >= 15) return art('pollenModerate', { value: Math.round(peakPol) });
  return art('pollenLow', { value: Math.round(peakPol) });
}

export function findCleanestWindow(times: string[], aqi: Array<number | null | undefined>): string {
  const n = Math.min(24, times.length, aqi.length);
  if (n < 3) return '—';
  let bestIdx = -1;
  let bestAvg = Infinity;
  for (let i = 0; i <= n - 3; i += 1) {
    const a = aqi[i];
    const b = aqi[i + 1];
    const c = aqi[i + 2];
    if (typeof a !== 'number' || typeof b !== 'number' || typeof c !== 'number') continue;
    const avg = (a + b + c) / 3;
    if (Number.isFinite(avg) && avg < bestAvg) {
      bestAvg = avg;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return '—';
  const start = times[bestIdx]?.slice(11, 16) ?? '';
  const end = times[bestIdx + 2]?.slice(11, 16) ?? '';
  return start && end ? art('cleanestWindowValue', { start, end, aqi: Math.round(bestAvg) }) : '—';
}

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer();
  }
  return buf;
}

export async function fetchAeroManifest(): Promise<AeroManifest | null> {
  try {
    const latest = await fetch(`${AERO_BASE_URL}/forecast/aero/latest.json`).then((r) => (r.ok ? r.json() : null));
    const dir: string | undefined = latest?.dir ?? latest?.run;
    if (!dir) return null;
    const manifest = (await fetch(`${AERO_BASE_URL}/forecast/aero/${dir}/manifest.json`).then((r) =>
      r.ok ? r.json() : null,
    )) as AeroManifest | null;
    if (manifest && !manifest.dir) manifest.dir = dir;
    return manifest;
  } catch {
    return null;
  }
}

export async function fetchAeroField(
  manifest: AeroManifest,
  layer: AirLayer,
  hour: number,
): Promise<{ grid: WeatherGrid; values: Float32Array } | null> {
  const spec = manifest.layers?.[layer];
  if (!spec) return null;
  const hh = String(hour).padStart(3, '0');
  const halfGrid = manifest.half?.grid ?? manifest.halfGrid;
  const grid = halfGrid ?? manifest.grid;
  const sub = halfGrid ? 'half/' : '';
  const dir = manifest.dir || manifest.run;
  try {
    const res = await fetch(`${AERO_BASE_URL}/forecast/aero/${dir}/${sub}${layer}/${hh}.i16.gz`);
    if (!res.ok) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [values] = decodeField(raw, grid, { scale: spec.scale, offset: spec.offset ?? 0, vector: false });
    return { grid, values };
  } catch {
    return null;
  }
}

function epaSubIndex(c: number, bps: ReadonlyArray<[number, number, number, number]>): number {
  if (!Number.isFinite(c) || c < 0) return NaN;
  for (const [cLo, cHi, iLo, iHi] of bps) {
    if (c <= cHi) return Math.round(((iHi - iLo) / (cHi - cLo)) * (c - cLo) + iLo);
  }
  return 500;
}

const PM25_BPS: ReadonlyArray<[number, number, number, number]> = [
  [0, 9.0, 0, 50],
  [9.1, 35.4, 51, 100],
  [35.5, 55.4, 101, 150],
  [55.5, 125.4, 151, 200],
  [125.5, 225.4, 201, 300],
  [225.5, 325.4, 301, 500],
];

const PM10_BPS: ReadonlyArray<[number, number, number, number]> = [
  [0, 54, 0, 50],
  [55, 154, 51, 100],
  [155, 254, 101, 150],
  [255, 354, 151, 200],
  [355, 424, 201, 300],
  [425, 604, 301, 500],
];

export function usAqiFromPm(pm25: number, pm10: number): number {
  const a = epaSubIndex(pm25, PM25_BPS);
  const b = epaSubIndex(pm10, PM10_BPS);
  if (Number.isFinite(a) && Number.isFinite(b)) return Math.max(a, b);
  return Number.isFinite(a) ? a : b;
}

let cachedAeroManifest: Promise<AeroManifest | null> | null = null;

export async function fetchAirPoint(lat: number, lon: number): Promise<AirPointForecast | null> {
  try {
    cachedAeroManifest ??= fetchAeroManifest();
    const manifest = await cachedAeroManifest;
    if (!manifest?.points) return null;
    const cell = placeCell(manifest.grid, manifest.points.block, lon, lat);
    if (!cell) return null;
    const dir = manifest.dir || manifest.run;
    const res = await fetch(`${AERO_BASE_URL}/forecast/aero/${dir}/${cell.path}`);
    if (!res.ok) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const byLayer = decodeCell(raw, manifest as unknown as WeatherManifest, cell);
    const steps = aeroHours(manifest, 'pm25');
    if (!steps.length) return null;
    const at = (id: string, h: number) => byLayer.get(id)?.get(h)?.[0] ?? NaN;
    const times = steps.map((h) => new Date(validTime(dir, h)).toISOString());
    const pm25 = steps.map((h) => at('pm25', h));
    const pm10 = steps.map((h) => at('pm10', h));
    const usAqi = steps.map((_, i) => usAqiFromPm(pm25[i], pm10[i]));
    return {
      times,
      usAqi,
      pm25,
      pm10,
      ozone: steps.map(() => NaN),
      no2: steps.map(() => NaN),
      uvIndex: steps.map(() => NaN),
      peakPollen: 0,
      pollenSummary: formatPollenSummary(0),
      cleanestWindow: findCleanestWindow(times, usAqi),
    };
  } catch {
    return null;
  }
}

export async function fetchActiveFires(): Promise<FeatureCollection> {
  try {
    const res = await fetch('https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&status=open&limit=150');
    if (!res.ok) return { type: 'FeatureCollection', features: [] };
    const j = await res.json();
    const features = (j?.events ?? [])
      .map((ev: { title?: string; geometry?: Array<{ coordinates?: [number, number]; date?: string }> }) => {
        const g = ev.geometry?.[ev.geometry.length - 1];
        if (!g?.coordinates || g.coordinates.length < 2) return null;
        return {
          type: 'Feature' as const,
          properties: { title: ev.title ?? art('wildfireFallback'), date: g.date ?? '' },
          geometry: { type: 'Point' as const, coordinates: g.coordinates },
        };
      })
      .filter(Boolean);
    return { type: 'FeatureCollection', features };
  } catch {
    return { type: 'FeatureCollection', features: [] };
  }
}

function buildRamp(stops: Array<[number, string, number]>, min: number, max: number): RampTexels {
  const rgba = new Uint8Array(256 * 4);
  const hex = (h: string): [number, number, number] => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
  for (let i = 0; i < 256; i += 1) {
    const v = min + (i / 255) * (max - min);
    let [r, g, b, a] = [0, 0, 0, 0];
    if (v <= stops[0][0]) {
      [r, g, b] = hex(stops[0][1]);
      a = stops[0][2];
    } else if (v >= stops[stops.length - 1][0]) {
      [r, g, b] = hex(stops[stops.length - 1][1]);
      a = stops[stops.length - 1][2];
    } else {
      for (let s = 0; s < stops.length - 1; s += 1) {
        const [v0, c0, a0] = stops[s];
        const [v1, c1, a1] = stops[s + 1];
        if (v >= v0 && v <= v1) {
          const t = (v - v0) / (v1 - v0 || 1);
          const [r0, g0, b0] = hex(c0);
          const [r1, g1, b1] = hex(c1);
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

export const AIR_RAMPS: Record<AirLayer, RampTexels> = {
  pm25: buildRamp(
    [
      [0, '#22c55e', 0.0],
      [8, '#22c55e', 0.22],
      [25, '#eab308', 0.62],
      [55, '#f97316', 0.78],
      [100, '#ef4444', 0.88],
      [180, '#a855f7', 0.94],
    ],
    0,
    180,
  ),
  pm10: buildRamp(
    [
      [0, '#22c55e', 0.0],
      [20, '#22c55e', 0.22],
      [60, '#eab308', 0.62],
      [120, '#f97316', 0.78],
      [250, '#ef4444', 0.9],
    ],
    0,
    250,
  ),
  dust: buildRamp(
    [
      [0, '#fde68a', 0.0],
      [15, '#fde68a', 0.28],
      [60, '#f59e0b', 0.66],
      [150, '#b45309', 0.84],
      [300, '#78350f', 0.92],
    ],
    0,
    300,
  ),
};
