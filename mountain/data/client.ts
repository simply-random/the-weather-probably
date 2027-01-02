import type { FeatureCollection } from 'geojson';
import type { SourceCredit } from '../../shared/SisterDrawerParts';
import { decodeField, sampleField, validTime } from '../../src/weather/fieldData';
import { decodePlace, placeCell } from '../../src/weather/place';
import type { PointForecastHourly } from '../../src/weather/pointForecast';
import type { RampTexels } from '../../src/weather/ramps';
import { sunAltitude, sunCrossings } from '../../src/weather/sky';
import type { WeatherGrid, WeatherManifest } from '../../src/weather/types';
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

export type GfsManifest = WeatherManifest & {
  halfGrid?: WeatherGrid;
};

export function gfsHours(manifest: GfsManifest | null, layer: MountainLayer): number[] {
  if (!manifest) return [];
  if (Array.isArray(manifest.hours)) return manifest.hours as unknown as number[];
  return manifest.hours?.[layer] ?? manifest.steps ?? [];
}

export interface MountainPointData {
  hourly: PointForecastHourly[];
  elevationM: number | null;
  snowDepthCm: number;
  snow24hCm: number;
  snow72hCm: number;
  snow7dCm: number;
  sunriseMs: number | null;
  sunsetMs: number | null;
}

export interface AvalancheZoneInfo {
  name: string;
  center: string;
  dangerLevel: number;
  dangerLabel: string;
  color: string;
  travelAdvice: string;
  link: string;
}

export interface ElevationBand {
  id: 'base' | 'mid' | 'summit';
  offsetM: number;
  elevationM: number | null;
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
export const TERRARIUM_TILES_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const NAC_MAP_LAYER_URL = 'https://api.avalanche.org/v2/public/products/map-layer';
const LAPSE_C_PER_KM = 6.5;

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
      id: 'aws-terrarium',
      name: mnt('sourceTerrariumName'),
      agency: mnt('sourceTerrariumAgency'),
      scope: mnt('sourceTerrariumScope'),
      url: 'https://registry.opendata.aws/terrain-tiles/',
    },
    {
      id: 'usfs-nac',
      name: mnt('sourceNacName'),
      agency: mnt('sourceNacAgency'),
      scope: mnt('sourceNacScope'),
      url: 'https://avalanche.org/',
    },
  ];
}

export function decodeTerrariumRgb(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

export function terrariumTileCoords(lat: number, lon: number, zoom = 10): { z: number; x: number; y: number; px: number; py: number } {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const n = 1 << zoom;
  const xFloat = ((lon + 180) / 360) * n;
  const latRad = (clampedLat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const x = Math.max(0, Math.min(n - 1, Math.floor(xFloat)));
  const y = Math.max(0, Math.min(n - 1, Math.floor(yFloat)));
  const px = Math.max(0, Math.min(255, Math.floor((xFloat - x) * 256)));
  const py = Math.max(0, Math.min(255, Math.floor((yFloat - y) * 256)));
  return { z: zoom, x, y, px, py };
}

const terrariumTileCache = new Map<string, Promise<Uint8ClampedArray | null>>();

async function loadTerrariumTilePixels(z: number, x: number, y: number): Promise<Uint8ClampedArray | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const key = `${z}/${x}/${y}`;
  const hit = terrariumTileCache.get(key);
  if (hit) return hit;
  const url = TERRARIUM_TILES_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
  const promise = new Promise<Uint8ClampedArray | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(ctx.getImageData(0, 0, 256, 256).data);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  terrariumTileCache.set(key, promise);
  if (terrariumTileCache.size > 24) terrariumTileCache.delete(terrariumTileCache.keys().next().value!);
  return promise;
}

export async function fetchTerrariumElevationM(lat: number, lon: number): Promise<number | null> {
  try {
    const { z, x, y, px, py } = terrariumTileCoords(lat, lon, 10);
    const pixels = await loadTerrariumTilePixels(z, x, y);
    if (!pixels) return null;
    const idx = (py * 256 + px) * 4;
    const elev = decodeTerrariumRgb(pixels[idx], pixels[idx + 1], pixels[idx + 2]);
    return Number.isFinite(elev) ? Math.max(0, Math.round(elev)) : null;
  } catch {
    return null;
  }
}

export function avalancheDangerColor(level: number): string {
  if (level >= 5) return '#111827';
  if (level === 4) return '#ef4444';
  if (level === 3) return '#f97316';
  if (level === 2) return '#eab308';
  if (level === 1) return '#22c55e';
  return '#64748b';
}

function pointInRing(lon: number, lat: number, ring: ReadonlyArray<ReadonlyArray<number>>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lon: number, lat: number, rings: ReadonlyArray<ReadonlyArray<ReadonlyArray<number>>>): boolean {
  if (!rings.length || !pointInRing(lon, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i += 1) {
    if (pointInRing(lon, lat, rings[i])) return false;
  }
  return true;
}

export function findAvalancheZoneAt(fc: FeatureCollection | null, lat: number, lon: number): AvalancheZoneInfo | null {
  if (!fc?.features?.length) return null;
  for (const feat of fc.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    let hit = false;
    if (geom.type === 'Polygon') {
      hit = pointInPolygon(lon, lat, geom.coordinates);
    } else if (geom.type === 'MultiPolygon') {
      hit = geom.coordinates.some((poly) => pointInPolygon(lon, lat, poly));
    }
    if (!hit) continue;
    const p = (feat.properties ?? {}) as Record<string, unknown>;
    const level = typeof p.danger_level === 'number' ? p.danger_level : Number(p.danger_level ?? -1);
    if (!Number.isFinite(level) || level < 1) continue;
    return {
      name: String(p.name ?? 'Avalanche Zone'),
      center: String(p.center ?? 'USFS NAC'),
      dangerLevel: level,
      dangerLabel: String(p.danger ?? level),
      color: typeof p.color === 'string' && p.color.startsWith('#') ? p.color : avalancheDangerColor(level),
      travelAdvice: String(p.travel_advice ?? ''),
      link: typeof p.link === 'string' ? p.link : 'https://avalanche.org/',
    };
  }
  return null;
}

export async function fetchAvalancheZones(): Promise<FeatureCollection> {
  try {
    const res = await fetch(NAC_MAP_LAYER_URL);
    if (!res.ok) return { type: 'FeatureCollection', features: [] };
    const j = (await res.json()) as FeatureCollection;
    return j?.type === 'FeatureCollection' && Array.isArray(j.features) ? j : { type: 'FeatureCollection', features: [] };
  } catch {
    return { type: 'FeatureCollection', features: [] };
  }
}

export function windChillC(tempC: number, windKmh: number): number {
  if (!Number.isFinite(tempC) || !Number.isFinite(windKmh)) return tempC;
  if (tempC > 10 || windKmh < 4.8) return tempC;
  const v = Math.pow(windKmh, 0.16);
  return 13.12 + 0.6215 * tempC - 11.37 * v + 0.3965 * tempC * v;
}

/** Estimated height (m) of the 0 °C freezing level relative to the tapped base elevation. */
export function freezingOffsetM(baseTempC: number): number {
  if (!Number.isFinite(baseTempC)) return 0;
  return Math.round((baseTempC / LAPSE_C_PER_KM) * 1000);
}

export function precipPhaseAtOffset(offsetM: number, freezeAboveBaseM: number): PrecipPhase {
  if (!Number.isFinite(freezeAboveBaseM)) return 'rain';
  if (offsetM >= freezeAboveBaseM - 150) return 'snow';
  if (offsetM >= freezeAboveBaseM - 400) return 'mix';
  return 'rain';
}

export function computeElevationBands(
  baseTempC: number,
  baseWindKmh: number,
  baseGustKmh: number,
  baseElevM: number | null = null,
): ElevationBand[] {
  const freezeM = freezingOffsetM(baseTempC);
  const hasElev = baseElevM !== null && Number.isFinite(baseElevM);
  const offsets: Array<{ id: ElevationBand['id']; offsetM: number; windFactor: number }> = [
    { id: 'base', offsetM: 0, windFactor: 1.0 },
    { id: 'mid', offsetM: 450, windFactor: 1.22 },
    { id: 'summit', offsetM: 900, windFactor: 1.45 },
  ];
  return offsets.map(({ id, offsetM, windFactor }) => {
    const tempC = baseTempC - (offsetM / 1000) * LAPSE_C_PER_KM;
    const wind = Math.max(0, baseWindKmh) * windFactor;
    const gustKmh = Math.max(wind, Math.max(0, baseGustKmh) * windFactor);
    return {
      id,
      offsetM,
      elevationM: hasElev ? Math.round(baseElevM! + offsetM) : null,
      tempC,
      windChillC: windChillC(tempC, wind),
      gustKmh,
      phase: precipPhaseAtOffset(offsetM, freezeM),
    };
  });
}

/** Estimate snow-to-liquid ratio (cm snow per mm liquid equivalent) from surface temperature. */
export function snowLiquidRatio(tempC: number): number {
  if (!Number.isFinite(tempC) || tempC > 1.5) return 0;
  if (tempC > 0) return 0.6;
  if (tempC > -4) return 1.0;
  if (tempC > -10) return 1.4;
  return 1.7;
}

/** Estimate UV index (0–12) from GFS downward shortwave solar radiation (W/m²) and sun altitude. */
export function estimateUvIndex(solarWm2: number, lat: number, lon: number, ms: number): number {
  const alt = sunAltitude(lat, lon, ms);
  if (alt <= 0) return 0;
  if (Number.isFinite(solarWm2) && solarWm2 > 0) {
    return Math.max(0, Math.min(12, solarWm2 * 0.011));
  }
  return Math.max(0, Math.min(11, Math.sin((alt * Math.PI) / 180) * 10));
}

export function summarizeFromHourly(hourly: readonly PointForecastHourly[], targetMs: number): SnowfallSummary {
  if (!hourly.length) {
    return { snow24hCm: 0, snow72hCm: 0, snow7dCm: 0, recentPrecip24hMm: 0, minTemp24hC: 0 };
  }
  let snow24hCm = 0;
  let snow72hCm = 0;
  let snow7dCm = 0;
  let recentPrecip24hMm = 0;
  let minTemp24hC = Infinity;

  for (let i = 0; i < hourly.length; i += 1) {
    const pt = hourly[i];
    const dtH = i > 0 ? Math.max(1, Math.min(6, (pt.t - hourly[i - 1].t) / 3600e3)) : 3;
    const rate = Number.isFinite(pt.precip) ? Math.max(0, pt.precip) : 0;
    const mm = rate * dtH;
    const isSnowWx = pt.wx >= 41 && pt.wx <= 53;
    const slr = isSnowWx ? Math.max(0.8, snowLiquidRatio(pt.temp)) : snowLiquidRatio(pt.temp);
    const snowCm = mm * slr;

    const deltaH = (pt.t - targetMs) / 3600e3;
    if (deltaH >= 0 && deltaH <= 168) {
      snow7dCm += snowCm;
      if (deltaH <= 72) snow72hCm += snowCm;
      if (deltaH <= 24) snow24hCm += snowCm;
    }
    if (deltaH >= -24 && deltaH <= 0) {
      recentPrecip24hMm += mm;
      if (Number.isFinite(pt.temp) && pt.temp < minTemp24hC) minTemp24hC = pt.temp;
    }
  }

  return {
    snow24hCm,
    snow72hCm,
    snow7dCm,
    recentPrecip24hMm,
    minTemp24hC: Number.isFinite(minTemp24hC) ? minTemp24hC : (hourly[0]?.temp ?? 0),
  };
}

export function assessSkiConditions(input: {
  snow24hCm: number;
  snow72hCm: number;
  snowDepthCm: number;
  tempC: number;
  gustKmh: number;
  cloudPct: number;
  wx: number;
}): SkiAssessment {
  const liftRisk: RiskLevel = input.gustKmh >= 65 ? 'high' : input.gustKmh >= 45 ? 'moderate' : 'low';
  const isFogOrHeavySnow = input.wx === 11 || input.wx === 12 || input.wx === 43 || input.wx === 70;
  const visibilityKey: MountainMessageKey = isFogOrHeavySnow
    ? 'visWhiteout'
    : input.cloudPct >= 80
      ? 'visFlatLight'
      : 'visClear';

  let snowQualityKey: MountainMessageKey = 'snowQualityBare';
  if (input.snowDepthCm < 5 && input.snow24hCm < 2) {
    snowQualityKey = 'snowQualityBare';
  } else if (input.snow24hCm >= 5 && input.tempC <= -2) {
    snowQualityKey = 'snowQualityDryPowder';
  } else if (input.tempC > 1.5) {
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
  wx: number;
  snowDepthCm: number;
  recentPrecip24hMm: number;
  minTemp24hC: number;
}): HikeAssessment {
  const lightningRisk: RiskLevel =
    input.wx === 70 ? 'high' : input.precipMm >= 4 && input.tempC >= 12 ? 'moderate' : 'low';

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

  if (input.wx === 11 || input.wx === 12) score -= 16;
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

export function findBestHikeWindowToday(
  hourly: readonly PointForecastHourly[],
  lat: number,
  lon: number,
  nowMs: number,
  snowDepthCm: number,
): { startMs: number; endMs: number; score: number } | null {
  if (!hourly.length) return null;
  const endLimit = nowMs + 24 * 3600e3;
  const candidates: Array<{ startMs: number; endMs: number; score: number }> = [];

  for (let i = 0; i < hourly.length; i += 1) {
    const pt = hourly[i];
    if (pt.t < nowMs - 3600e3 || pt.t > endLimit) continue;
    if (sunAltitude(lat, lon, pt.t + 1.5 * 3600e3) <= 0) continue;
    const gustKmh = (Number.isFinite(pt.gust) ? pt.gust : pt.windSpeed) * 3.6;
    const res = assessHikeConditions({
      tempC: Number.isFinite(pt.temp) ? pt.temp : 10,
      precipMm: Number.isFinite(pt.precip) ? pt.precip : 0,
      gustKmh: Number.isFinite(gustKmh) ? gustKmh : 10,
      cloudPct: Number.isFinite(pt.cloud) ? pt.cloud : 30,
      uvIndex: estimateUvIndex(pt.solar, lat, lon, pt.t),
      wx: Number.isFinite(pt.wx) ? pt.wx : 0,
      snowDepthCm,
      recentPrecip24hMm: 0,
      minTemp24hC: Number.isFinite(pt.temp) ? pt.temp : 5,
    });
    candidates.push({ startMs: pt.t, endMs: pt.t + 3 * 3600e3, score: res.score });
  }

  if (!candidates.length) return null;
  return candidates.reduce((a, b) => (b.score > a.score ? b : a), candidates[0]);
}

export function nearestPointIndex(hourly: readonly PointForecastHourly[], targetMs: number): number {
  if (!hourly.length) return 0;
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < hourly.length; i += 1) {
    const diff = Math.abs(hourly[i].t - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
}

export function computeTodayDaylight(lat: number, lon: number, nowMs: number): { sunriseMs: number | null; sunsetMs: number | null } {
  const start = nowMs - 12 * 3600e3;
  const end = nowMs + 24 * 3600e3;
  const xs = sunCrossings(lat, lon, start, end);
  const up = xs.find((c) => c.up);
  const down = xs.find((c) => !c.up && (!up || c.ms > up.ms));
  return { sunriseMs: up?.ms ?? null, sunsetMs: down?.ms ?? null };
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

function closestStep(steps: readonly number[], target: number): number | null {
  if (!steps.length) return null;
  return steps.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a), steps[0]);
}

export async function fetchMountainPoint(
  manifest: GfsManifest,
  lat: number,
  lon: number,
  forecastHour: number,
): Promise<MountainPointData | null> {
  if (!manifest.points) return null;
  const cell = placeCell(manifest.grid, manifest.points.block, lon, lat);
  if (!cell) return null;

  const dir = manifest.dir || manifest.run;
  try {
    const res = await fetch(`${GFS_BASE_URL}/forecast/gfs/${dir}/${cell.path}`);
    if (!res.ok) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const hourly = decodePlace(raw, manifest, cell);
    const targetMs = validTime(manifest.dir, forecastHour);
    const derived = summarizeFromHourly(hourly, targetMs);

    const depthStep = closestStep(gfsHours(manifest, 'snowdepth'), forecastHour);
    const totalHours = gfsHours(manifest, 'snowtotal');
    const stepNow = closestStep(totalHours, forecastHour);
    const step24 = closestStep(totalHours, forecastHour + 24);
    const step72 = closestStep(totalHours, forecastHour + 72);
    const step168 = closestStep(totalHours, forecastHour + 168);

    const [elevationM, depthField, totalNowField, total24Field, total72Field, total168Field] = await Promise.all([
      fetchTerrariumElevationM(lat, lon),
      depthStep !== null ? fetchGfsField(manifest, 'snowdepth', depthStep) : Promise.resolve(null),
      stepNow !== null ? fetchGfsField(manifest, 'snowtotal', stepNow) : Promise.resolve(null),
      step24 !== null ? fetchGfsField(manifest, 'snowtotal', step24) : Promise.resolve(null),
      step72 !== null ? fetchGfsField(manifest, 'snowtotal', step72) : Promise.resolve(null),
      step168 !== null ? fetchGfsField(manifest, 'snowtotal', step168) : Promise.resolve(null),
    ]);

    const sampleOrNaN = (f: { grid: WeatherGrid; values: Float32Array } | null) =>
      f ? sampleField(f.values, f.grid, lon, lat) : NaN;

    const depthSample = sampleOrNaN(depthField);
    const tNow = sampleOrNaN(totalNowField);
    const t24 = sampleOrNaN(total24Field);
    const t72 = sampleOrNaN(total72Field);
    const t168 = sampleOrNaN(total168Field);

    const snowDepthCm = Number.isFinite(depthSample) ? Math.max(0, depthSample) : 0;
    const snow24hCm = Number.isFinite(t24) && Number.isFinite(tNow) ? Math.max(0, t24 - tNow) : derived.snow24hCm;
    const snow72hCm = Number.isFinite(t72) && Number.isFinite(tNow) ? Math.max(0, t72 - tNow) : derived.snow72hCm;
    const snow7dCm = Number.isFinite(t168) && Number.isFinite(tNow) ? Math.max(0, t168 - tNow) : derived.snow7dCm;

    const { sunriseMs, sunsetMs } = computeTodayDaylight(lat, lon, Date.now());
    return { hourly, elevationM, snowDepthCm, snow24hCm, snow72hCm, snow7dCm, sunriseMs, sunsetMs };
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
