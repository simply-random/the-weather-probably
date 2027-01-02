import type { SourceCredit } from '../../shared/SisterDrawerParts';
import { decodeField } from '../../src/weather/fieldData';
import type { RampTexels } from '../../src/weather/ramps';
import type { WeatherGrid } from '../../src/weather/types';
import { mnt, type MountainMessageKey } from '../i18n';

export type MountainLayer = 'snowdepth' | 'snowtotal' | 'gust' | 'temp2m';
export type MountainActivity = 'ski' | 'hike';
export type RiskLevel = 'low' | 'moderate' | 'high';
export type PrecipPhase = 'snow' | 'mix' | 'rain';

export function normalizeMountainLayer(raw?: string): MountainLayer | undefined {
  if (raw === 'snowdepth' || raw === 'snow_depth' || raw === 'snow') return 'snowdepth';
  if (raw === 'snowtotal' || raw === 'snowfall' || raw === 'powder') return 'snowtotal';
  if (raw === 'gust' || raw === 'wind' || raw === 'gusts') return 'gust';
  if (raw === 'temp2m' || raw === 'temp') return 'temp2m';
  return undefined;
}

export function normalizeMountainActivity(raw?: string): MountainActivity | undefined {
  if (raw === 'ski') return 'ski';
  if (raw === 'hike') return 'hike';
  return undefined;
}

export interface GfsManifest {
  run: string;
  dir: string;
  steps?: number[];
  hours?: Record<string, number[]> | number[];
  grid: WeatherGrid;
  half?: { grid: WeatherGrid };
  halfGrid?: WeatherGrid;
  layers: Record<string, { scale: number; offset?: number; vector?: boolean }>;
}

export function gfsHours(manifest: GfsManifest | null, layer: MountainLayer): number[] {
  if (!manifest) return [];
  if (Array.isArray(manifest.hours)) return manifest.hours;
  return manifest.hours?.[layer] ?? manifest.steps ?? [];
}

export interface MountainPointData {
  elevationM: number;
  utcOffsetSeconds: number;
  times: string[];
  tempC: number[];
  apparentC: number[];
  precipMm: number[];
  snowfallCm: number[];
  snowDepthM: number[];
  freezingLevelM: number[];
  windKmh: number[];
  gustKmh: number[];
  cloudPct: number[];
  visibilityM: number[];
  uvIndex: number[];
  capeJkg: number[];
  weatherCode: number[];
  dailySunrise: string[];
  dailySunset: string[];
  dailySnowfallCm: number[];
  dailyPrecipMm: number[];
}

export interface ElevationBand {
  id: 'base' | 'mid' | 'summit';
  elevationM: number;
  tempC: number;
  windChillC: number;
  gustKmh: number;
  phase: PrecipPhase;
}

export interface SkiAssessment {
  score: number;
  statusKey: MountainMessageKey;
  snowQualityKey: MountainMessageKey;
  liftRisk: RiskLevel;
  visibilityKey: MountainMessageKey;
}

export interface HikeAssessment {
  score: number;
  statusKey: MountainMessageKey;
  trailConditionKey: MountainMessageKey;
  lightningRisk: RiskLevel;
}

export interface SnowfallSummary {
  snow24hCm: number;
  snow72hCm: number;
  snow7dCm: number;
  recentPrecip24hMm: number;
  minTemp24hC: number;
}

export const GFS_BASE_URL = 'https://theweatherprobably-gfs.pages.dev';

export function getMountainSources(): SourceCredit[] {
  return [
    {
      id: 'noaa-gfs',
      name: mnt('sourceGfsName'),
      agency: mnt('sourceGfsAgency'),
      scope: mnt('sourceGfsScope'),
      url: 'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast',
    },
    {
      id: 'open-meteo',
      name: mnt('sourceOpenMeteoName'),
      agency: mnt('sourceOpenMeteoAgency'),
      scope: mnt('sourceOpenMeteoScope'),
      url: 'https://open-meteo.com/en/docs',
    },
  ];
}

export function windChillC(tempC: number, windKmh: number): number {
  if (!Number.isFinite(tempC) || !Number.isFinite(windKmh)) return tempC;
  if (tempC > 10 || windKmh < 4.8) return tempC;
  const v = Math.pow(windKmh, 0.16);
  return 13.12 + 0.6215 * tempC - 11.37 * v + 0.3965 * tempC * v;
}

export function precipPhaseAt(elevationM: number, freezingLevelM: number): PrecipPhase {
  if (!Number.isFinite(freezingLevelM)) return 'rain';
  if (elevationM >= freezingLevelM - 150) return 'snow';
  if (elevationM >= freezingLevelM - 400) return 'mix';
  return 'rain';
}

export function computeElevationBands(
  baseElevM: number,
  baseTempC: number,
  baseWindKmh: number,
  baseGustKmh: number,
  freezingLevelM: number,
): ElevationBand[] {
  const safeBase = Number.isFinite(baseElevM) ? Math.max(0, baseElevM) : 0;
  const offsets: Array<{ id: ElevationBand['id']; deltaM: number; windFactor: number }> = [
    { id: 'base', deltaM: 0, windFactor: 1.0 },
    { id: 'mid', deltaM: 450, windFactor: 1.22 },
    { id: 'summit', deltaM: 900, windFactor: 1.45 },
  ];
  return offsets.map(({ id, deltaM, windFactor }) => {
    const elevationM = Math.round(safeBase + deltaM);
    const tempC = baseTempC - (deltaM / 1000) * 6.5;
    const wind = Math.max(0, baseWindKmh) * windFactor;
    const gustKmh = Math.max(wind, Math.max(0, baseGustKmh) * windFactor);
    return {
      id,
      elevationM,
      tempC,
      windChillC: windChillC(tempC, wind),
      gustKmh,
      phase: precipPhaseAt(elevationM, freezingLevelM),
    };
  });
}

export function summarizeSnowfall(point: MountainPointData, startIdx: number): SnowfallSummary {
  const safeStart = Math.max(0, Math.min(startIdx, Math.max(0, point.times.length - 1)));
  let snow24hCm = 0;
  let snow72hCm = 0;
  let recentPrecip24hMm = 0;
  let minTemp24hC = Infinity;

  for (let i = safeStart; i < Math.min(point.times.length, safeStart + 72); i += 1) {
    const s = point.snowfallCm[i];
    if (Number.isFinite(s)) {
      snow72hCm += s;
      if (i < safeStart + 24) snow24hCm += s;
    }
  }

  for (let i = Math.max(0, safeStart - 24); i <= safeStart && i < point.times.length; i += 1) {
    const p = point.precipMm[i];
    if (Number.isFinite(p)) recentPrecip24hMm += p;
    const t = point.tempC[i];
    if (Number.isFinite(t) && t < minTemp24hC) minTemp24hC = t;
  }

  const snow7dCm = point.dailySnowfallCm.reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);

  return {
    snow24hCm,
    snow72hCm,
    snow7dCm,
    recentPrecip24hMm,
    minTemp24hC: Number.isFinite(minTemp24hC) ? minTemp24hC : 0,
  };
}

export function assessSkiConditions(input: {
  snow24hCm: number;
  snow72hCm: number;
  snowDepthCm: number;
  tempC: number;
  gustKmh: number;
  cloudPct: number;
  visibilityM: number;
  freezingLevelM: number;
  elevationM: number;
}): SkiAssessment {
  const liftRisk: RiskLevel = input.gustKmh >= 65 ? 'high' : input.gustKmh >= 45 ? 'moderate' : 'low';
  const visibilityKey: MountainMessageKey =
    input.visibilityM < 1200 ? 'visWhiteout' : input.cloudPct >= 80 && input.visibilityM < 6000 ? 'visFlatLight' : 'visClear';

  let snowQualityKey: MountainMessageKey = 'snowQualityBare';
  if (input.snowDepthCm < 5 && input.snow24hCm < 2) {
    snowQualityKey = 'snowQualityBare';
  } else if (input.snow24hCm >= 5 && input.tempC <= -2) {
    snowQualityKey = 'snowQualityDryPowder';
  } else if (input.tempC > 1.5 || input.freezingLevelM > input.elevationM + 400) {
    snowQualityKey = 'snowQualityWetHeavy';
  } else if (input.snow24hCm < 1 && input.tempC <= -1 && input.snowDepthCm >= 10) {
    snowQualityKey = 'snowQualityPacked';
  } else {
    snowQualityKey = 'snowQualityIcyCrust';
  }

  let score = 45;
  if (input.snowDepthCm >= 80) score += 20;
  else if (input.snowDepthCm >= 30) score += 12;
  else if (input.snowDepthCm < 5 && input.snow24hCm < 2) score -= 30;

  if (input.snow24hCm >= 20) score += 30;
  else if (input.snow24hCm >= 8) score += 20;
  else if (input.snow24hCm >= 2) score += 10;
  else if (input.snow72hCm >= 15) score += 10;

  if (input.tempC >= -12 && input.tempC <= -2) score += 10;
  else if (input.tempC > 2) score -= 18;
  else if (input.tempC < -20) score -= 12;

  if (liftRisk === 'high') score -= 32;
  else if (liftRisk === 'moderate') score -= 12;

  if (visibilityKey === 'visWhiteout') score -= 18;
  else if (visibilityKey === 'visFlatLight') score -= 6;

  score = Math.round(Math.max(0, Math.min(100, score)));

  let statusKey: MountainMessageKey = 'skiCrispGroomed';
  if (input.snowDepthCm < 5 && input.snow24hCm < 2) statusKey = 'skiThinCover';
  else if (liftRisk === 'high') statusKey = 'skiWindHold';
  else if (input.snow24hCm >= 15 && input.tempC <= 0) statusKey = 'skiDeepPowder';
  else if (input.snow24hCm >= 5 && input.tempC <= 1) statusKey = 'skiFreshSnow';
  else if (input.tempC > 2) statusKey = 'skiWetSlushy';

  return { score, statusKey, snowQualityKey, liftRisk, visibilityKey };
}

export function assessHikeConditions(input: {
  tempC: number;
  precipMm: number;
  gustKmh: number;
  cloudPct: number;
  uvIndex: number;
  capeJkg: number;
  visibilityM: number;
  snowDepthCm: number;
  recentPrecip24hMm: number;
  minTemp24hC: number;
}): HikeAssessment {
  const lightningRisk: RiskLevel =
    input.capeJkg >= 800 || (input.capeJkg >= 350 && input.precipMm >= 1)
      ? 'high'
      : input.capeJkg >= 300
        ? 'moderate'
        : 'low';

  let trailConditionKey: MountainMessageKey = 'trailDryClear';
  if (input.snowDepthCm >= 15) trailConditionKey = 'trailSnowy';
  else if (input.minTemp24hC <= 0 && (input.recentPrecip24hMm >= 2 || input.snowDepthCm >= 2)) trailConditionKey = 'trailIcySpikes';
  else if (input.recentPrecip24hMm >= 10) trailConditionKey = 'trailMuddy';
  else if (input.uvIndex >= 7) trailConditionKey = 'trailHighUv';

  let score = 88;
  if (input.precipMm >= 4) score -= 42;
  else if (input.precipMm >= 1) score -= 24;
  else if (input.precipMm >= 0.2) score -= 10;

  if (input.gustKmh >= 60) score -= 35;
  else if (input.gustKmh >= 40) score -= 18;
  else if (input.gustKmh >= 28) score -= 8;

  if (lightningRisk === 'high') score -= 38;
  else if (lightningRisk === 'moderate') score -= 14;

  if (input.tempC < -5 || input.tempC > 33) score -= 26;
  else if (input.tempC < 2 || input.tempC > 27) score -= 12;

  if (input.visibilityM < 1500) score -= 18;
  if (input.uvIndex >= 9) score -= 6;

  score = Math.round(Math.max(0, Math.min(100, score)));

  let statusKey: MountainMessageKey = 'hikeGood';
  if (lightningRisk === 'high') statusKey = 'hikeStormRisk';
  else if (score >= 80) statusKey = 'hikePrime';
  else if (score >= 60) statusKey = 'hikeGood';
  else if (score >= 40) statusKey = 'hikeBreezyCool';
  else statusKey = 'hikeHarsh';

  return { score, statusKey, trailConditionKey, lightningRisk };
}

export function findBestHikeWindowToday(point: MountainPointData): { label: string; score: number } | null {
  if (!point.times.length) return null;
  const todayPrefix = point.times[0].slice(0, 10);
  const candidates: Array<{ startIdx: number; score: number }> = [];

  for (let i = 0; i + 2 < point.times.length; i += 1) {
    if (!point.times[i].startsWith(todayPrefix)) break;
    const hr = Number(point.times[i].slice(11, 13));
    if (hr < 6 || hr > 17) continue;
    let sum = 0;
    for (let k = 0; k < 3; k += 1) {
      const idx = i + k;
      sum += assessHikeConditions({
        tempC: point.tempC[idx] ?? 12,
        precipMm: point.precipMm[idx] ?? 0,
        gustKmh: point.gustKmh[idx] ?? 10,
        cloudPct: point.cloudPct[idx] ?? 30,
        uvIndex: point.uvIndex[idx] ?? 3,
        capeJkg: point.capeJkg[idx] ?? 0,
        visibilityM: point.visibilityM[idx] ?? 15000,
        snowDepthCm: (point.snowDepthM[idx] ?? 0) * 100,
        recentPrecip24hMm: 0,
        minTemp24hC: point.tempC[idx] ?? 5,
      }).score;
    }
    candidates.push({ startIdx: i, score: Math.round(sum / 3) });
  }

  if (!candidates.length) return null;
  const best = candidates.reduce((a, b) => (b.score > a.score ? b : a), candidates[0]);
  const startHr = point.times[best.startIdx].slice(11, 16);
  const endHr = point.times[Math.min(point.times.length - 1, best.startIdx + 3)].slice(11, 16);
  return { label: `${startHr}–${endHr}`, score: best.score };
}

export function nearestLocalIsoIndex(times: readonly string[], targetMs: number, utcOffsetSeconds: number): number {
  if (!times.length) return 0;
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < times.length; i += 1) {
    const raw = times[i];
    const parsed = Date.parse(raw.endsWith('Z') ? raw : `${raw}Z`);
    if (!Number.isFinite(parsed)) continue;
    const actualMs = raw.endsWith('Z') ? parsed : parsed - utcOffsetSeconds * 1000;
    const diff = Math.abs(actualMs - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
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

export async function fetchGfsManifest(): Promise<GfsManifest | null> {
  try {
    const latest = await fetch(`${GFS_BASE_URL}/forecast/gfs/latest.json`).then((r) => (r.ok ? r.json() : null));
    const dir: string | undefined = latest?.dir ?? latest?.run;
    if (!dir) return null;
    const manifest = (await fetch(`${GFS_BASE_URL}/forecast/gfs/${dir}/manifest.json`).then((r) =>
      r.ok ? r.json() : null,
    )) as GfsManifest | null;
    if (manifest && !manifest.dir) manifest.dir = dir;
    return manifest;
  } catch {
    return null;
  }
}

export async function fetchGfsField(
  manifest: GfsManifest,
  layer: MountainLayer,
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
    const res = await fetch(`${GFS_BASE_URL}/forecast/gfs/${dir}/${sub}${layer}/${hh}.i16.gz`);
    if (!res.ok) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [values] = decodeField(raw, grid, { scale: spec.scale, offset: spec.offset ?? 0, vector: false });
    return { grid, values };
  } catch {
    return null;
  }
}

export async function fetchMountainPoint(lat: number, lon: number): Promise<MountainPointData | null> {
  try {
    const params = new URLSearchParams({
      latitude: lat.toFixed(3),
      longitude: lon.toFixed(3),
      hourly:
        'temperature_2m,apparent_temperature,precipitation,snowfall,snow_depth,freezing_level_height,wind_speed_10m,wind_gusts_10m,cloud_cover,visibility,uv_index,cape,weather_code',
      daily: 'sunrise,sunset,snowfall_sum,precipitation_sum',
      forecast_days: '7',
      timezone: 'auto',
    });
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
    if (!res.ok) return null;
    const j = await res.json();
    const h = j?.hourly;
    const d = j?.daily;
    if (!h?.time?.length) return null;
    return {
      elevationM: typeof j.elevation === 'number' && Number.isFinite(j.elevation) ? j.elevation : 0,
      utcOffsetSeconds: typeof j.utc_offset_seconds === 'number' ? j.utc_offset_seconds : 0,
      times: h.time,
      tempC: h.temperature_2m ?? [],
      apparentC: h.apparent_temperature ?? [],
      precipMm: h.precipitation ?? [],
      snowfallCm: h.snowfall ?? [],
      snowDepthM: h.snow_depth ?? [],
      freezingLevelM: h.freezing_level_height ?? [],
      windKmh: h.wind_speed_10m ?? [],
      gustKmh: h.wind_gusts_10m ?? [],
      cloudPct: h.cloud_cover ?? [],
      visibilityM: h.visibility ?? [],
      uvIndex: h.uv_index ?? [],
      capeJkg: h.cape ?? [],
      weatherCode: h.weather_code ?? [],
      dailySunrise: d?.sunrise ?? [],
      dailySunset: d?.sunset ?? [],
      dailySnowfallCm: d?.snowfall_sum ?? [],
      dailyPrecipMm: d?.precipitation_sum ?? [],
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

export const MOUNTAIN_RAMPS: Record<MountainLayer, RampTexels> = {
  snowdepth: buildRamp(
    [
      [0.5, '#dbeafe', 0.0],
      [5, '#93c5fd', 0.55],
      [25, '#3b82f6', 0.76],
      [75, '#6366f1', 0.86],
      [150, '#9333ea', 0.92],
      [300, '#ec4899', 0.96],
    ],
    0,
    300,
  ),
  snowtotal: buildRamp(
    [
      [0.5, '#e0f2fe', 0.0],
      [2, '#7dd3fc', 0.58],
      [10, '#38bdf8', 0.78],
      [25, '#3b82f6', 0.88],
      [50, '#7c3aed', 0.94],
      [100, '#db2777', 0.96],
    ],
    0,
    100,
  ),
  gust: buildRamp(
    [
      [0, '#38bdf8', 0.12],
      [8, '#10b981', 0.45],
      [15, '#f59e0b', 0.72],
      [22, '#ef4444', 0.86],
      [32, '#9333ea', 0.95],
    ],
    0,
    35,
  ),
  temp2m: buildRamp(
    [
      [-30, '#7e22ce', 0.82],
      [-15, '#3b82f6', 0.76],
      [0, '#06b6d4', 0.68],
      [12, '#10b981', 0.66],
      [24, '#f59e0b', 0.74],
      [35, '#dc2626', 0.84],
    ],
    -30,
    35,
  ),
};
