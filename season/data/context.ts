import type { FeatureCollection, Position } from 'geojson';
import { decodeField, sampleField } from '../../src/weather/fieldData';
import type { SeasonVar } from '../types';
import { dataBaseUrl, summarizeTercile, type PlacePeriodOutlooks } from './client';
import type { CpcOutlooksData, EnsoStatusData, PolarVortexData } from './signals';
import { SKILL_GRID } from './skill';

/** Point-in-ring ray casting for [lon, lat] polygons. */
function pointInRing(lon: number, lat: number, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lon: number, lat: number, rings: Position[][]): boolean {
  if (!rings.length || !pointInRing(lon, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i += 1) {
    if (pointInRing(lon, lat, rings[i])) return false; // inside hole
  }
  return true;
}

/** Return the highest USDM drought category (0=D0 .. 4=D4) containing (lon, lat), or null. */
export function droughtAtPoint(usdm: FeatureCollection | null, lon: number, lat: number): number | null {
  if (!usdm || !usdm.features.length) return null;
  let maxDm: number | null = null;
  for (const feat of usdm.features) {
    const dm = typeof feat.properties?.DM === 'number' ? feat.properties.DM : null;
    if (dm === null) continue;
    const g = feat.geometry;
    let hit = false;
    if (g.type === 'Polygon') {
      hit = pointInPolygon(lon, lat, g.coordinates);
    } else if (g.type === 'MultiPolygon') {
      hit = g.coordinates.some((poly) => pointInPolygon(lon, lat, poly));
    }
    if (hit && (maxDm === null || dm > maxDm)) maxDm = dm;
  }
  return maxDm;
}

export const DROUGHT_NAMES = [
  'Abnormally Dry (D0)',
  'Moderate Drought (D1)',
  'Severe Drought (D2)',
  'Extreme Drought (D3)',
  'Exceptional Drought (D4)',
] as const;

/** Compare C3S and CFSv2 on an overlapping period. */
export function compareModels(
  periodId: string,
  variable: SeasonVar,
  c3s: PlacePeriodOutlooks | null,
  cfs: PlacePeriodOutlooks | null,
): 'agree' | 'split' | null {
  const a = c3s?.[periodId]?.[variable];
  const b = cfs?.[periodId]?.[variable];
  if (!a || !b) return null;
  const sa = summarizeTercile(a);
  const sb = summarizeTercile(b);
  if (sa.category === sb.category) return 'agree';
  if ((sa.category === 'near' || sa.category === 'equal') && (sb.category === 'near' || sb.category === 'equal')) {
    return 'agree';
  }
  return 'split';
}

/** Pick the CPC official outlook layer that best matches the active slider period. */
export function pickCpcForPeriod(
  cpc: CpcOutlooksData | null,
  periodId: string,
  variable: SeasonVar,
): FeatureCollection | null {
  if (!cpc) return null;
  const suffix = variable === 'temp' ? 'temp' : 'precip';
  if (periodId === 'w2') {
    const d814 = cpc[`d814_${suffix}`] as FeatureCollection | undefined;
    if (d814?.features?.length) return d814;
    const d610 = cpc[`d610_${suffix}`] as FeatureCollection | undefined;
    if (d610?.features?.length) return d610;
  }
  if (periodId.startsWith('s')) {
    const seas = cpc[`${periodId}_${suffix}`] as FeatureCollection | undefined;
    if (seas?.features?.length) return seas;
  }
  if (periodId.startsWith('m')) {
    const s1 = cpc[`s1_${suffix}`] as FeatureCollection | undefined;
    if (s1?.features?.length) return s1;
  }
  return (cpc[`wk34_${suffix}`] as FeatureCollection | undefined) ?? null;
}

const ensoCompCache = new Map<string, Float32Array | null>();

/** Fetch empirical historical El Niño / La Niña warm-fraction grid (0..100%) for a season. */
export async function fetchEnsoComposite(
  phase: 'el_nino' | 'la_nina',
  season: string,
  signal?: AbortSignal,
): Promise<Float32Array | null> {
  const key = `${phase}_${season}`;
  if (ensoCompCache.has(key)) return ensoCompCache.get(key) ?? null;
  const base = dataBaseUrl('climate');
  try {
    const res = await fetch(`${base}/climate/enso/${key}.i16.gz`, { signal });
    if (!res.ok || (res.headers.get('Content-Type') || '').includes('text/html')) {
      ensoCompCache.set(key, null);
      return null;
    }
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [vals] = decodeField(raw, SKILL_GRID, { scale: 1, offset: 0, vector: false });
    ensoCompCache.set(key, vals);
    return vals;
  } catch {
    return null;
  }
}

/** Short context connecting the current ENSO state to the user's location (empirical when available). */
export function ensoContextNote(
  enso: EnsoStatusData | null,
  lat: number,
  lon?: number,
  composite?: Float32Array | null,
): string | null {
  if (!enso || enso.nino34Ssta === null) return null;
  const ssta = enso.nino34Ssta;
  if (Math.abs(ssta) < 0.5) return null;
  const kind = ssta >= 1.5 ? 'Strong El Niño' : ssta >= 0.5 ? 'El Niño' : ssta <= -1.5 ? 'Strong La Niña' : 'La Niña';
  const sign = ssta >= 0 ? `+${ssta.toFixed(1)}` : ssta.toFixed(1);

  if (composite && lon !== undefined) {
    const warmPct = sampleField(composite, SKILL_GRID, lon, lat);
    if (Number.isFinite(warmPct)) {
      const r = Math.round(warmPct / 5) * 5;
      if (r >= 60) return `${kind} (${sign} °C): historically, ~${r}% of similar seasons here were warmer than usual.`;
      if (r <= 40) return `${kind} (${sign} °C): historically, ~${100 - r}% of similar seasons here were colder than usual.`;
      return `${kind} (${sign} °C): historically mixed here (~${r}% warmer than usual).`;
    }
  }

  if (Math.abs(lat) <= 23.5) {
    return `${kind} (${sign} °C) is active — tropical rainfall and temperatures are strongly linked to ENSO.`;
  }
  return `${kind} (${sign} °C) is active — a major driver of seasonal shifts at this lead.`;
}

/** Winter mid/high-latitude SSW & Polar Vortex note for the Place Card (quiet in summer or strong vortex). */
export function polarVortexContextNote(
  pv: PolarVortexData | null,
  lat: number,
  month: number = new Date().getUTCMonth() + 1,
): string | null {
  if (!pv || pv.isSummer || lat < 35) return null;
  if (month >= 5 && month <= 10) return null;
  if (pv.currentU10 < 0) {
    return `Major SSW underway (10 hPa wind ${pv.currentU10.toFixed(0)} m/s): elevated odds of cold swings and blocking here over the next 2–4 weeks.`;
  }
  if (pv.sswChance35d >= 30 || pv.currentU10 < 10) {
    return `Polar vortex is weakening (35-day SSW chance ${pv.sswChance35d}%): higher odds of late-winter cold swings here in 2–4 weeks.`;
  }
  return null;
}

const normalCache = new Map<number, Float32Array | null>();

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const w = ds.writable.getWriter();
    void w.write(u8);
    void w.close();
    return new Response(ds.readable).arrayBuffer();
  }
  return buf;
}

/** Fetch 1.0° monthly normal 2m temperature (°C) for calendar month 1..12. */
export async function fetchMonthlyNormalTemp(month: number, signal?: AbortSignal): Promise<Float32Array | null> {
  if (normalCache.has(month)) return normalCache.get(month) ?? null;
  const base = dataBaseUrl('climate');
  const mm = String(month).padStart(2, '0');
  try {
    const res = await fetch(`${base}/climate/normals/t2m_m${mm}.i16.gz`, { signal });
    if (!res.ok || (res.headers.get('Content-Type') || '').includes('text/html')) {
      normalCache.set(month, null);
      return null;
    }
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [vals] = decodeField(raw, SKILL_GRID, { scale: 0.1, offset: 0, vector: false });
    normalCache.set(month, vals);
    return vals;
  } catch {
    return null;
  }
}

export function sampleNormalTemp(grid: Float32Array, lon: number, lat: number, unit: 'F' | 'C'): string | null {
  const c = sampleField(grid, SKILL_GRID, lon, lat);
  if (!Number.isFinite(c)) return null;
  const val = unit === 'F' ? Math.round(c * 1.8 + 32) : Math.round(c);
  return `${val} °${unit}`;
}
