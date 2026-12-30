import type { RampTexels } from '../../src/weather/ramps';
import type { WeatherGrid } from '../../src/weather/types';
import type { SourceCredit } from '../../shared/SisterDrawerParts';

export type SkyLayer = 'aurora' | 'night';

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
}

export interface NoaaScales {
  rScale: string;
  sScale: string;
  gScale: string;
}

export interface SpaceWeatherData {
  auroraGrid: Float32Array;
  auroraTime: string | null;
  kpSeries: KpForecastPoint[];
  currentKp: number;
  maxKp3d: number;
  solarWind: SolarWindSnapshot;
  scales: NoaaScales;
}

export interface PlaceSkyConditions {
  cloudCoverPct: number | null;
  visibilityKm: number | null;
  stargazingScore: number;
  auroraViewingScore: number;
  moonIllumPct: number;
  moonPhaseName: string;
  magLatDeg: number;
  nextShower: { name: string; peak: string; zhr: number; daysAway: number };
}

export const SKY_SOURCES: readonly SourceCredit[] = [
  {
    id: 'swpc',
    name: 'NOAA SWPC',
    agency: 'U.S. Government Public Domain',
    scope: 'OVATION Prime aurora probability, planetary Kp forecast, DSCOVR solar wind, and R/S/G storm scales',
    url: 'https://www.swpc.noaa.gov/',
  },
  {
    id: 'open-meteo',
    name: 'Open-Meteo',
    agency: 'CC BY 4.0',
    scope: 'Live cloud cover and visibility for cloud-adjusted stargazing & aurora viewing scores',
    url: 'https://open-meteo.com/',
  },
];

const METEOR_SHOWERS = [
  { name: 'Quadrantids', month: 1, day: 4, zhr: 80 },
  { name: 'Lyrids', month: 4, day: 22, zhr: 18 },
  { name: 'Eta Aquariids', month: 5, day: 6, zhr: 50 },
  { name: 'Perseids', month: 8, day: 12, zhr: 100 },
  { name: 'Orionids', month: 10, day: 21, zhr: 20 },
  { name: 'Leonids', month: 11, day: 17, zhr: 15 },
  { name: 'Geminids', month: 12, day: 14, zhr: 120 },
  { name: 'Ursids', month: 12, day: 22, zhr: 10 },
];

/** Approximate geomagnetic latitude from geographic coordinates (IGRF dipole pole ~80.7°N, 72.7°W). */
export function magneticLatitude(lat: number, lon: number): number {
  const rad = Math.PI / 180;
  const pLat = 80.7 * rad;
  const pLon = -72.7 * rad;
  const s =
    Math.sin(lat * rad) * Math.sin(pLat) +
    Math.cos(lat * rad) * Math.cos(pLat) * Math.cos((lon - -72.7) * rad);
  void pLon;
  return Math.asin(Math.max(-1, Math.min(1, s))) / rad;
}

/** Synodic moon phase & illumination % for any UTC date. */
export function moonPhaseInfo(now: Date = new Date()): { illumPct: number; name: string } {
  // Known new moon: 2000-01-06T18:14Z
  const synodic = 29.53058867;
  const days = (now.getTime() - Date.UTC(2000, 0, 6, 18, 14, 0)) / 86400000;
  const phase = (((days % synodic) + synodic) % synodic) / synodic; // 0..1
  const illumPct = Math.round(((1 - Math.cos(phase * 2 * Math.PI)) / 2) * 100);
  const names = [
    'New Moon',
    'Waxing Crescent',
    'First Quarter',
    'Waxing Gibbous',
    'Full Moon',
    'Waning Gibbous',
    'Last Quarter',
    'Waning Crescent',
  ];
  const idx = Math.floor(((phase + 1 / 16) % 1) * 8);
  return { illumPct, name: names[idx] ?? 'Moon' };
}

export function nextMeteorShower(now: Date = new Date()): { name: string; peak: string; zhr: number; daysAway: number } {
  const y = now.getUTCFullYear();
  let best: { name: string; peak: string; zhr: number; daysAway: number } | null = null;
  for (const sh of METEOR_SHOWERS) {
    let dt = Date.UTC(y, sh.month - 1, sh.day);
    if (dt < now.getTime() - 2 * 86400000) {
      dt = Date.UTC(y + 1, sh.month - 1, sh.day);
    }
    const daysAway = Math.max(0, Math.round((dt - now.getTime()) / 86400000));
    const peak = new Date(dt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    if (!best || daysAway < best.daysAway) {
      best = { name: sh.name, peak, zhr: sh.zhr, daysAway };
    }
  }
  return best ?? { name: 'Perseids', peak: 'Aug 12', zhr: 100, daysAway: 0 };
}

/** Build a synthetic night/darkness overlay grid (solar elevation < 0° = night). */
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
      // Darkness index 0 (day) -> 100 (astronomical night <= -18°)
      const darkness = Math.max(0, Math.min(100, (-elDeg / 18) * 100));
      out[r * SKY_GRID.nx + c] = darkness;
    }
  }
  return out;
}

/** Rasterize NOAA SWPC OVATION JSON coordinates into a 360x181 Float32Array. */
export function rasterizeOvation(coords: Array<[number, number, number]>): Float32Array {
  const out = new Float32Array(SKY_GRID.nx * SKY_GRID.ny);
  for (const [lonRaw, latRaw, prob] of coords) {
    const c = ((Math.round(lonRaw) % 360) + 360) % 360;
    const r = Math.max(0, Math.min(180, Math.round(90 - latRaw)));
    out[r * SKY_GRID.nx + c] = Math.max(0, Math.min(100, prob));
  }
  return out;
}

/** Build fallback aurora oval grid from Kp when OVATION endpoint is unreachable. */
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

  let speedKms: number | null = null;
  let density: number | null = null;
  let updatedAt: string | null = null;
  if (Array.isArray(plasmaRes) && plasmaRes.length > 1) {
    for (let i = plasmaRes.length - 1; i >= 1; i -= 1) {
      const sp = Number(plasmaRes[i]?.[2]);
      const den = Number(plasmaRes[i]?.[1]);
      if (Number.isFinite(sp)) {
        speedKms = Math.round(sp);
        density = Number.isFinite(den) ? Number(den.toFixed(1)) : null;
        updatedAt = String(plasmaRes[i]?.[0] ?? '');
        break;
      }
    }
  }

  let bzNt: number | null = null;
  let btNt: number | null = null;
  if (Array.isArray(magRes) && magRes.length > 1) {
    for (let i = magRes.length - 1; i >= 1; i -= 1) {
      const bz = Number(magRes[i]?.[3]);
      const bt = Number(magRes[i]?.[6]);
      if (Number.isFinite(bz)) {
        bzNt = Number(bz.toFixed(1));
        btNt = Number.isFinite(bt) ? Number(bt.toFixed(1)) : null;
        break;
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
    auroraTime: ovRes?.['Forecast Time'] ?? null,
    kpSeries: kpSeries.slice(-24),
    currentKp,
    maxKp3d,
    solarWind: { speedKms, density, bzNt, btNt, updatedAt },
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
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=cloud_cover,visibility`;
    const res = await fetch(url);
    if (res.ok) {
      const j = await res.json();
      if (Number.isFinite(j?.current?.cloud_cover)) cloudCoverPct = Math.round(j.current.cloud_cover);
      if (Number.isFinite(j?.current?.visibility)) visibilityKm = Math.round(j.current.visibility / 1000);
    }
  } catch {
    // ignore network fallback
  }

  const clearFactor = cloudCoverPct !== null ? (100 - cloudCoverPct) / 100 : 0.7;
  const moonFactor = 1 - (moon.illumPct / 100) * 0.35;
  const stargazingScore = Math.round(Math.max(0, Math.min(100, clearFactor * moonFactor * 100)));
  const auroraViewingScore = Math.round(Math.max(0, Math.min(100, auroraProbPct * clearFactor)));

  return {
    cloudCoverPct,
    visibilityKm,
    stargazingScore,
    auroraViewingScore,
    moonIllumPct: moon.illumPct,
    moonPhaseName: moon.name,
    magLatDeg,
    nextShower,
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

export const SKY_RAMPS: Record<SkyLayer, RampTexels> = {
  aurora: buildRamp(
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
  ),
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
