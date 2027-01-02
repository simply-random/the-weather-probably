import type { SourceCredit } from '../../shared/SisterDrawerParts';
import { decodeField, validTime } from '../../src/weather/fieldData';
import { decodeCell, placeCell } from '../../src/weather/place';
import type { RampTexels } from '../../src/weather/ramps';
import type { WeatherGrid, WeatherManifest } from '../../src/weather/types';
import { oct } from '../i18n';

export type OceanLayer = 'wave' | 'swell' | 'waveperiod' | 'seatemp';

export function normalizeOceanLayer(raw?: string): OceanLayer | undefined {
  if (raw === 'wave' || raw === 'wave_height') return 'wave';
  if (raw === 'swell' || raw === 'swell_height') return 'swell';
  if (raw === 'waveperiod' || raw === 'wave_period') return 'waveperiod';
  if (raw === 'seatemp') return 'seatemp';
  return undefined;
}

export interface WaveManifest {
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

export function waveHours(manifest: WaveManifest | null, layer: OceanLayer): number[] {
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

export interface MarinePointData {
  times: string[];
  waveHeightM: number[];
  wavePeriodS: number[];
  waveDirDeg: number[];
  swellHeightM: number[];
  swellPeriodS: number[];
  sstC: number[];
  currentSpeedMs: number[];
  currentDirDeg: number[];
}

export const WAVE_BASE_URL = 'https://theweatherprobably-wave.pages.dev';

export const OCEAN_SOURCES: readonly SourceCredit[] = [
  {
    id: 'gfs-wave',
    name: 'NOAA GFS-Wave 0.25°',
    agency: 'U.S. Government Public Domain',
    scope: 'Global 7-day significant wave height, primary swell, peak period, and sea surface temperature grids',
    url: 'https://polar.ncep.noaa.gov/waves/',
  },
];

export function getOceanSources(): SourceCredit[] {
  return [
    {
      id: 'gfs-wave',
      name: oct('sourceGfsName'),
      agency: oct('sourceGfsAgency'),
      scope: oct('sourceGfsScope'),
      url: 'https://polar.ncep.noaa.gov/waves/',
    },
  ];
}

export function surfQualityLabel(waveM: number, periodS: number): { score: number; label: string } {
  if (!Number.isFinite(waveM) || !Number.isFinite(periodS)) return { score: 0, label: oct('surfFlatInland') };
  const heightScore = waveM < 0.3 ? 15 : waveM <= 2.5 ? 70 + (waveM / 2.5) * 30 : Math.max(30, 100 - (waveM - 2.5) * 18);
  const periodBonus = periodS >= 12 ? 20 : periodS >= 8 ? 10 : -10;
  const score = Math.round(Math.max(0, Math.min(100, heightScore * 0.8 + periodBonus)));
  const label =
    score >= 80
      ? oct('surfCleanGroundswell')
      : score >= 60
        ? oct('surfGood')
        : score >= 35
          ? oct('surfFairChoppy')
          : oct('surfCalmFlat');
  return { score, label };
}

export function compassDir(deg: number | undefined): string {
  if (deg === undefined || !Number.isFinite(deg)) return '—';
  const dirs = ['dirN', 'dirNE', 'dirE', 'dirSE', 'dirS', 'dirSW', 'dirW', 'dirNW'] as const;
  return oct(dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8]);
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

export async function fetchWaveManifest(): Promise<WaveManifest | null> {
  try {
    const latest = await fetch(`${WAVE_BASE_URL}/forecast/wave/latest.json`).then((r) => (r.ok ? r.json() : null));
    const dir: string | undefined = latest?.dir ?? latest?.run;
    if (!dir) return null;
    const manifest = (await fetch(`${WAVE_BASE_URL}/forecast/wave/${dir}/manifest.json`).then((r) =>
      r.ok ? r.json() : null,
    )) as WaveManifest | null;
    if (manifest && !manifest.dir) manifest.dir = dir;
    return manifest;
  } catch {
    return null;
  }
}

export async function fetchWaveField(
  manifest: WaveManifest,
  layer: OceanLayer,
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
    const res = await fetch(`${WAVE_BASE_URL}/forecast/wave/${dir}/${sub}${layer}/${hh}.i16.gz`);
    if (!res.ok) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [values] = decodeField(raw, grid, { scale: spec.scale, offset: spec.offset ?? 0, vector: false });
    return { grid, values };
  } catch {
    return null;
  }
}

let cachedWaveManifest: Promise<WaveManifest | null> | null = null;

export async function fetchMarinePoint(lat: number, lon: number): Promise<MarinePointData | null> {
  try {
    cachedWaveManifest ??= fetchWaveManifest();
    const manifest = await cachedWaveManifest;
    if (!manifest?.points) return null;
    const cell = placeCell(manifest.grid, manifest.points.block, lon, lat);
    if (!cell) return null;
    const dir = manifest.dir || manifest.run;
    const res = await fetch(`${WAVE_BASE_URL}/forecast/wave/${dir}/${cell.path}`);
    if (!res.ok) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const byLayer = decodeCell(raw, manifest as unknown as WeatherManifest, cell);
    const steps = waveHours(manifest, 'wave');
    if (!steps.length) return null;
    const at = (id: string, h: number) => byLayer.get(id)?.get(h)?.[0] ?? NaN;
    return {
      times: steps.map((h) => new Date(validTime(dir, h)).toISOString()),
      waveHeightM: steps.map((h) => at('wave', h)),
      wavePeriodS: steps.map((h) => at('waveperiod', h)),
      waveDirDeg: steps.map((h) => at('wavedir', h)),
      swellHeightM: steps.map((h) => at('swell', h)),
      swellPeriodS: steps.map((h) => at('swellperiod', h)),
      sstC: steps.map((h) => at('seatemp', h)),
      currentSpeedMs: steps.map(() => NaN),
      currentDirDeg: steps.map(() => NaN),
    };
  } catch {
    return null;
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

export const OCEAN_RAMPS: Record<OceanLayer, RampTexels> = {
  wave: buildRamp(
    [
      [0, '#0284c7', 0.12],
      [1, '#0ea5e9', 0.55],
      [2.5, '#14b8a6', 0.72],
      [4.5, '#f59e0b', 0.84],
      [7, '#ef4444', 0.92],
      [10, '#7e22ce', 0.95],
    ],
    0,
    10,
  ),
  swell: buildRamp(
    [
      [0, '#0284c7', 0.12],
      [1, '#38bdf8', 0.55],
      [2.5, '#2dd4bf', 0.74],
      [4.5, '#fb923c', 0.85],
      [8, '#dc2626', 0.94],
    ],
    0,
    8,
  ),
  waveperiod: buildRamp(
    [
      [4, '#1e3a8a', 0.35],
      [8, '#0284c7', 0.62],
      [12, '#10b981', 0.78],
      [16, '#f59e0b', 0.86],
      [20, '#ef4444', 0.92],
    ],
    4,
    20,
  ),
  seatemp: buildRamp(
    [
      [-2, '#1e3a8a', 0.72],
      [6, '#0284c7', 0.72],
      [14, '#14b8a6', 0.74],
      [22, '#f59e0b', 0.78],
      [30, '#dc2626', 0.85],
    ],
    -2,
    30,
  ),
};
