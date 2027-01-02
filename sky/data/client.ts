import type { SourceCredit } from '../../shared/SisterDrawerParts';
import { locale } from '../../src/i18n';
import { decodeField, nearestHourIndex, sampleField } from '../../src/weather/fieldData';
import { decodePlace, placeCell } from '../../src/weather/place';
import type { RampTexels } from '../../src/weather/ramps';
import type { WeatherGrid, WeatherManifest } from '../../src/weather/types';
import { skt } from '../i18n';

export type SkyLayer = 'aurora' | 'aurora_clear' | 'night';

export const SKY_GRID: WeatherGrid = {
  type: 'll',
  nx: 360,
  ny: 181,
  lon0: 0,
  lat0: 90,
  step: 1,
};

export interface KpForecastPoint {
  timeTag: string;
  kp: number;
  observed: boolean;
}

export interface SolarWindSnapshot {
  speedKms: number | null;
  density: number | null;
  bzNt: number | null;
  btNt: number | null;
  updatedAt: string | null;
  speedSeries: number[];
  bzSeries: number[];
}

export interface NoaaScales {
  rScale: string;
  sScale: string;
  gScale: string;
}

export interface SpaceWeatherData {
  auroraGrid: Float32Array;
  auroraClearGrid: Float32Array;
  hasLiveClouds: boolean;
  auroraTime: string | null;
  kpSeries: KpForecastPoint[];
  currentKp: number;
  maxKp3d: number;
  solarWind: SolarWindSnapshot;
  scales: NoaaScales;
}

export interface HourlySkyPoint {
  hourLabel: string;
  cloudPct: number;
  score: number;
}

export type MoonPhaseKey =
  | 'moonNew'
  | 'moonWaxingCrescent'
  | 'moonFirstQuarter'
  | 'moonWaxingGibbous'
  | 'moonFull'
  | 'moonWaningGibbous'
  | 'moonLastQuarter'
  | 'moonWaningCrescent';

export type ShowerKey =
  | 'showerQuadrantids'
  | 'showerLyrids'
  | 'showerEtaAquariids'
  | 'showerPerseids'
  | 'showerOrionids'
  | 'showerLeonids'
  | 'showerGeminids'
  | 'showerUrsids';

export interface PlaceSkyConditions {
  cloudCoverPct: number | null;
  visibilityKm: number | null;
  stargazingScore: number;
  auroraViewingScore: number;
  moonIllumPct: number;
  moonPhaseKey: MoonPhaseKey;
  moonPhaseName: string;
  magLatDeg: number;
  nextShower: { id: ShowerKey; name: string; peak: string; peakDateMs: number; zhr: number; daysAway: number };
  hourly: HourlySkyPoint[];
}

export function getSkySources(): readonly SourceCredit[] {
  return [
    {
      id: 'swpc',
      name: 'NOAA SWPC',
      agency: skt('sourceAgencyUsGov'),
      scope: skt('sourceScopeSwpc'),
      url: 'https://www.swpc.noaa.gov/',
    },
    {
      id: 'gfs',
      name: skt('sourceNameGfs'),
      agency: skt('sourceAgencyUsGov'),
      scope: skt('sourceScopeGfs'),
      url: 'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast',
    },
  ];
}

export const SKY_SOURCES: readonly SourceCredit[] = getSkySources();

const METEOR_SHOWERS: ReadonlyArray<{ key: ShowerKey; month: number; day: number; zhr: number }> = [
  { key: 'showerQuadrantids', month: 1, day: 4, zhr: 80 },
  { key: 'showerLyrids', month: 4, day: 22, zhr: 18 },
  { key: 'showerEtaAquariids', month: 5, day: 6, zhr: 50 },
  { key: 'showerPerseids', month: 8, day: 12, zhr: 100 },
  { key: 'showerOrionids', month: 10, day: 21, zhr: 20 },
  { key: 'showerLeonids', month: 11, day: 17, zhr: 15 },
  { key: 'showerGeminids', month: 12, day: 14, zhr: 120 },
  { key: 'showerUrsids', month: 12, day: 22, zhr: 10 },
];

export function magneticLatitude(lat: number, lon: number): number {
  const rad = Math.PI / 180;
  const pLat = 80.7 * rad;
  const s =
    Math.sin(lat * rad) * Math.sin(pLat) +
    Math.cos(lat * rad) * Math.cos(pLat) * Math.cos((lon - -72.7) * rad);
  return Math.asin(Math.max(-1, Math.min(1, s))) / rad;
}

export function moonPhaseInfo(now: Date = new Date()): { illumPct: number; key: MoonPhaseKey; name: string } {
  const synodic = 29.53058867;
  const days = (now.getTime() - Date.UTC(2000, 0, 6, 18, 14, 0)) / 86400000;
  const phase = (((days % synodic) + synodic) % synodic) / synodic;
  const illumPct = Math.round(((1 - Math.cos(phase * 2 * Math.PI)) / 2) * 100);
  const keys: readonly MoonPhaseKey[] = [
    'moonNew',
    'moonWaxingCrescent',
    'moonFirstQuarter',
    'moonWaxingGibbous',
    'moonFull',
    'moonWaningGibbous',
    'moonLastQuarter',
    'moonWaningCrescent',
  ];
  const idx = Math.floor(((phase + 1 / 16) % 1) * 8);
  const key = keys[idx] ?? 'moonNew';
  return { illumPct, key, name: skt(key) };
}

export function nextMeteorShower(
  now: Date = new Date(),
): { id: ShowerKey; name: string; peak: string; peakDateMs: number; zhr: number; daysAway: number } {
  const y = now.getUTCFullYear();
  let best: { id: ShowerKey; name: string; peak: string; peakDateMs: number; zhr: number; daysAway: number } | null = null;
  for (const sh of METEOR_SHOWERS) {
    let dt = Date.UTC(y, sh.month - 1, sh.day);
    if (dt < now.getTime() - 2 * 86400000) dt = Date.UTC(y + 1, sh.month - 1, sh.day);
    const daysAway = Math.max(0, Math.round((dt - now.getTime()) / 86400000));
    const peak = new Date(dt).toLocaleDateString(locale(), { month: 'short', day: 'numeric', timeZone: 'UTC' });
    if (!best || daysAway < best.daysAway) {
      best = { id: sh.key, name: skt(sh.key), peak, peakDateMs: dt, zhr: sh.zhr, daysAway };
    }
  }
  const fallbackDt = Date.UTC(y, 7, 12);
  return (
    best ?? {
      id: 'showerPerseids',
      name: skt('showerPerseids'),
      peak: new Date(fallbackDt).toLocaleDateString(locale(), { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      peakDateMs: fallbackDt,
      zhr: 100,
      daysAway: 0,
    }
  );
}

export function buildNightGrid(now: Date = new Date()): Float32Array {
  const out = new Float32Array(SKY_GRID.nx * SKY_GRID.ny);
  const dayOfYear = Math.floor((now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 0)) / 86400000);
  const decl = (-23.44 * Math.cos((2 * Math.PI * (dayOfYear + 10)) / 365)) * (Math.PI / 180);
  const utcHours = now.getUTCHours() + now.getUTCMinutes() / 60;
  const subSolarLon = (12 - utcHours) * 15;
  const rad = Math.PI / 180;

  for (let r = 0; r < SKY_GRID.ny; r += 1) {
    const lat = (90 - r) * rad;
    const sinLat = Math.sin(lat);
    const cosLat = Math.cos(lat);
    for (let c = 0; c < SKY_GRID.nx; c += 1) {
      const lon = c > 180 ? c - 360 : c;
      const ha = (lon - subSolarLon) * rad;
      const sinEl = sinLat * Math.sin(decl) + cosLat * Math.cos(decl) * Math.cos(ha);
      const elDeg = Math.asin(Math.max(-1, Math.min(1, sinEl))) / rad;
      out[r * SKY_GRID.nx + c] = Math.max(0, Math.min(100, (-elDeg / 18) * 100));
    }
  }
  return out;
}

export function rasterizeOvation(coords: Array<[number, number, number]>): Float32Array {
  const out = new Float32Array(SKY_GRID.nx * SKY_GRID.ny);
  for (const [lonRaw, latRaw, prob] of coords) {
    const c = ((Math.round(lonRaw) % 360) + 360) % 360;
    const r = Math.max(0, Math.min(180, Math.round(90 - latRaw)));
    out[r * SKY_GRID.nx + c] = Math.max(0, Math.min(100, prob));
  }
  return out;
}

export function syntheticAuroraGrid(kp: number): Float32Array {
  const out = new Float32Array(SKY_GRID.nx * SKY_GRID.ny);
  const ovalLat = Math.max(48, 68 - kp * 2.3);
  for (let r = 0; r < SKY_GRID.ny; r += 1) {
    const lat = 90 - r;
    for (let c = 0; c < SKY_GRID.nx; c += 1) {
      const lon = c > 180 ? c - 360 : c;
      const mlat = Math.abs(magneticLatitude(lat, lon));
      const d = mlat - ovalLat;
      const prob = Math.min(95, (25 + kp * 10) * Math.exp(-(d * d) / 28));
      out[r * SKY_GRID.nx + c] = prob < 4 ? 0 : prob;
    }
  }
  return out;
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

/** Fetch live GFS cloud cover grid from theweatherprobably-gfs.pages.dev and mask aurora by clear-sky fraction. */
async function fetchGfsCloudMaskedAurora(aurora: Float32Array): Promise<{ masked: Float32Array; ok: boolean }> {
  try {
    const base = 'https://theweatherprobably-gfs.pages.dev/forecast/gfs';
    const latest = await fetch(`${base}/latest.json`).then((r) => (r.ok ? r.json() : null));
    const dir: string | undefined = latest?.dir ?? latest?.run;
    if (!dir) return { masked: aurora, ok: false };
    const manifest = await fetch(`${base}/${dir}/manifest.json`).then((r) => (r.ok ? r.json() : null));
    const spec = manifest?.layers?.cloud;
    const halfGrid: WeatherGrid | undefined = manifest?.half?.grid ?? manifest?.halfGrid;
    const grid: WeatherGrid | undefined = halfGrid ?? manifest?.grid;
    if (!spec || !grid) return { masked: aurora, ok: false };
    const sub = halfGrid ? 'half/' : '';
    const cloudHours: number[] = Array.isArray(manifest.hours)
      ? manifest.hours
      : manifest.hours?.cloud ?? manifest.steps ?? [0];
    const hour = cloudHours[nearestHourIndex(dir, cloudHours, Date.now())] ?? cloudHours[0] ?? 0;
    const hh = String(hour).padStart(3, '0');
    const res = await fetch(`${base}/${dir}/${sub}cloud/${hh}.i16.gz`);
    if (!res.ok) return { masked: aurora, ok: false };
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [cloud] = decodeField(raw, grid, { scale: spec.scale, offset: spec.offset ?? 0, vector: false });

    const masked = new Float32Array(aurora.length);
    for (let r = 0; r < SKY_GRID.ny; r += 1) {
      const lat = 90 - r;
      for (let c = 0; c < SKY_GRID.nx; c += 1) {
        const idx = r * SKY_GRID.nx + c;
        const a = aurora[idx];
        if (a <= 0) continue;
        const lon = c > 180 ? c - 360 : c;
        const cld = sampleField(cloud, grid, lon, lat);
        const clear = Number.isFinite(cld) ? Math.max(0, Math.min(1, 1 - cld / 100)) : 1;
        masked[idx] = a * clear;
      }
    }
    return { masked, ok: true };
  } catch {
    return { masked: aurora, ok: false };
  }
}

export async function fetchSpaceWeather(): Promise<SpaceWeatherData> {
  const [ovRes, kpRes, plasmaRes, magRes, scalesRes] = await Promise.all([
    fetch('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch('https://services.swpc.noaa.gov/products/solar-wind/plasma-2-hour.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch('https://services.swpc.noaa.gov/products/solar-wind/mag-2-hour.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch('https://services.swpc.noaa.gov/products/noaa-scales.json').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);

  const kpSeries: KpForecastPoint[] = [];
  if (Array.isArray(kpRes) && kpRes.length > 1) {
    for (let i = 1; i < kpRes.length; i += 1) {
      const row = kpRes[i];
      const kp = Number(row?.[1]);
      if (Number.isFinite(kp)) {
        kpSeries.push({ timeTag: String(row[0] ?? ''), kp, observed: String(row[2] ?? '') === 'observed' });
      }
    }
  }

  const recentObs = kpSeries.filter((p) => p.observed);
  const currentKp = recentObs.length ? recentObs[recentObs.length - 1].kp : kpSeries[0]?.kp ?? 2.3;
  const maxKp3d = kpSeries.length ? Math.max(...kpSeries.map((p) => p.kp)) : currentKp;

  const auroraGrid =
    ovRes && Array.isArray(ovRes.coordinates)
      ? rasterizeOvation(ovRes.coordinates as Array<[number, number, number]>)
      : syntheticAuroraGrid(currentKp);

  const { masked: auroraClearGrid, ok: hasLiveClouds } = await fetchGfsCloudMaskedAurora(auroraGrid);

  let speedKms: number | null = null;
  let density: number | null = null;
  let updatedAt: string | null = null;
  const speedSeries: number[] = [];
  if (Array.isArray(plasmaRes) && plasmaRes.length > 1) {
    for (let i = 1; i < plasmaRes.length; i += 1) {
      const sp = Number(plasmaRes[i]?.[2]);
      const den = Number(plasmaRes[i]?.[1]);
      if (Number.isFinite(sp)) {
        speedSeries.push(sp);
        speedKms = Math.round(sp);
        density = Number.isFinite(den) ? Number(den.toFixed(1)) : density;
        updatedAt = String(plasmaRes[i]?.[0] ?? '');
      }
    }
  }

  let bzNt: number | null = null;
  let btNt: number | null = null;
  const bzSeries: number[] = [];
  if (Array.isArray(magRes) && magRes.length > 1) {
    for (let i = 1; i < magRes.length; i += 1) {
      const bz = Number(magRes[i]?.[3]);
      const bt = Number(magRes[i]?.[6]);
      if (Number.isFinite(bz)) {
        bzSeries.push(bz);
        bzNt = Number(bz.toFixed(1));
        btNt = Number.isFinite(bt) ? Number(bt.toFixed(1)) : btNt;
      }
    }
  }

  const curScales = scalesRes?.['0'];
  const scales: NoaaScales = {
    rScale: curScales?.R?.Scale ? `R${curScales.R.Scale}` : 'R0',
    sScale: curScales?.S?.Scale ? `S${curScales.S.Scale}` : 'S0',
    gScale: curScales?.G?.Scale ? `G${curScales.G.Scale}` : 'G0',
  };

  return {
    auroraGrid,
    auroraClearGrid,
    hasLiveClouds,
    auroraTime: ovRes?.['Forecast Time'] ?? null,
    kpSeries: kpSeries.slice(-24),
    currentKp,
    maxKp3d,
    solarWind: {
      speedKms,
      density,
      bzNt,
      btNt,
      updatedAt,
      speedSeries: speedSeries.slice(-30),
      bzSeries: bzSeries.slice(-30),
    },
    scales,
  };
}

export async function fetchPlaceSkyConditions(
  lat: number,
  lon: number,
  auroraProbPct: number,
): Promise<PlaceSkyConditions> {
  const moon = moonPhaseInfo();
  const magLatDeg = Math.round(magneticLatitude(lat, lon) * 10) / 10;
  const nextShower = nextMeteorShower();

  let cloudCoverPct: number | null = null;
  let visibilityKm: number | null = null;
  const hourly: HourlySkyPoint[] = [];
  const moonFactor = 1 - (moon.illumPct / 100) * 0.35;

  try {
    const base = 'https://theweatherprobably-gfs.pages.dev/forecast/gfs';
    const latest = await fetch(`${base}/latest.json`).then((r) => (r.ok ? r.json() : null));
    const dir: string | undefined = latest?.dir ?? latest?.run;
    if (dir) {
      const manifest = (await fetch(`${base}/${dir}/manifest.json`).then((r) =>
        r.ok ? r.json() : null,
      )) as WeatherManifest | null;
      if (manifest?.points) {
        if (!manifest.dir) manifest.dir = dir;
        const cell = placeCell(manifest.grid, manifest.points.block, lon, lat);
        if (cell) {
          const res = await fetch(`${base}/${dir}/${cell.path}`);
          if (res.ok) {
            const raw = await gunzipIfNeeded(await res.arrayBuffer());
            const pts = decodePlace(raw, manifest, cell);
            const nowMs = Date.now();
            let startIdx = 0;
            let bestDiff = Infinity;
            for (let i = 0; i < pts.length; i += 1) {
              const diff = Math.abs(pts[i].t - nowMs);
              if (diff < bestDiff) {
                bestDiff = diff;
                startIdx = i;
              }
            }
            if (Number.isFinite(pts[startIdx]?.cloud)) cloudCoverPct = Math.round(pts[startIdx].cloud);
            const wx = pts[startIdx]?.wx;
            if (wx === 11 || wx === 12) visibilityKm = 2;
            else if (Number.isFinite(cloudCoverPct)) visibilityKm = cloudCoverPct! > 85 ? 10 : 20;
            for (let i = startIdx; i < Math.min(startIdx + 12, pts.length); i += 1) {
              const c = Number.isFinite(pts[i].cloud) ? Math.round(pts[i].cloud) : 50;
              const score = Math.round(((100 - c) / 100) * moonFactor * 100);
              const hourLabel = new Date(pts[i].t).toISOString().slice(11, 16);
              hourly.push({ hourLabel, cloudPct: c, score });
            }
          }
        }
      }
    }
  } catch {
    // ignore network fallback
  }

  const clearFactor = cloudCoverPct !== null ? (100 - cloudCoverPct) / 100 : 0.7;
  const stargazingScore = Math.round(Math.max(0, Math.min(100, clearFactor * moonFactor * 100)));
  const auroraViewingScore = Math.round(Math.max(0, Math.min(100, auroraProbPct * clearFactor)));

  return {
    cloudCoverPct,
    visibilityKm,
    stargazingScore,
    auroraViewingScore,
    moonIllumPct: moon.illumPct,
    moonPhaseKey: moon.key,
    moonPhaseName: moon.name,
    magLatDeg,
    nextShower,
    hourly,
  };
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

const AURORA_RAMP = buildRamp(
  [
    [0, '#22c55e', 0.0],
    [6, '#22c55e', 0.0],
    [15, '#22c55e', 0.55],
    [35, '#10b981', 0.78],
    [60, '#a855f7', 0.88],
    [90, '#ec4899', 0.94],
  ],
  0,
  100,
);

export const SKY_RAMPS: Record<SkyLayer, RampTexels> = {
  aurora: AURORA_RAMP,
  aurora_clear: AURORA_RAMP,
  night: buildRamp(
    [
      [0, '#0f172a', 0.0],
      [15, '#1e293b', 0.25],
      [50, '#0f172a', 0.52],
      [100, '#020617', 0.72],
    ],
    0,
    100,
  ),
};
