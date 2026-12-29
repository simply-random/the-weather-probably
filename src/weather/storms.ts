import type { Feature, FeatureCollection, Geometry, Point } from 'geojson';

/** Tropical storms and hurricanes with their forecast tracks, from the US National Hurricane Center. */

const SERVICE = 'https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather_summary/MapServer';
const LAYERS = { points: 5, track: 6, cone: 7, warnings: 8, past: 11 };
/** Advisories come every three to six hours. */
const TTL_MS = 15 * 60e3;

/** By the highest wind in knots: tropical depression, tropical storm, hurricane and major hurricane. */
export const STORM_COLOURS = { td: '#4aa3df', ts: '#22a75a', hu: '#f0a020', mh: '#d3263a', other: '#94a3b8' };
export type StormKind = keyof typeof STORM_COLOURS;

/** Colours the Hurricane Center uses for stretches of coast. */
export const COAST_COLOURS = { HWR: '#ff0000', HWA: '#ff7f7f', TWR: '#2f6fe0', TWA: '#f5e000' };
export type CoastKind = keyof typeof COAST_COLOURS;

export interface StormPoint {
  name: string;
  kind: StormKind;
  /** On the Saffir-Simpson scale; 0 below a hurricane. */
  category: number;
  /** Metres per second; NaN when not given. */
  wind: number;
  gust: number;
  pressure: number;
  timeMs: number;
  /** Hours ahead; 0 is where the storm is now. */
  ahead: number;
  colour: string;
  /** Shown in the dot. */
  mark: string;
}

export interface Storms {
  points: FeatureCollection<Point, StormPoint>;
  track: FeatureCollection;
  cone: FeatureCollection;
  warnings: FeatureCollection;
  past: FeatureCollection;
}

const KNOTS = 1.943844;
/** The service marks missing numbers with 9999. */
const known = (v: unknown, max: number) => (typeof v === 'number' && v > 0 && v < max ? v : NaN);

export function stormCategory(knots: number): number {
  return [64, 83, 96, 113, 137].filter((limit) => knots >= limit).length;
}

/** Times come as day and hour in UTC, like 29/0600: the one closest to now. */
export function stormTime(text: string, nowMs: number): number {
  const [, day, hour, minute] = /^(\d{1,2})\/(\d{2})(\d{2})/.exec(text) ?? [];
  if (!day) return NaN;
  const now = new Date(nowMs);
  const times = [-1, 0, 1]
    .map((step) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + step, Number(day), Number(hour), Number(minute))))
    // A 31st in a month without one
    .filter((d) => d.getUTCDate() === Number(day))
    .map(Number);
  return times.reduce((a, b) => (Math.abs(b - nowMs) < Math.abs(a - nowMs) ? b : a), Infinity);
}

export function stormPoint(p: Record<string, unknown>, nowMs: number): StormPoint {
  const knots = known(p.maxwind, 400);
  const type = String(p.stormtype ?? '').toUpperCase();
  const category = stormCategory(knots);
  // Former storms and disturbances aren't tropical storms, however strong
  const kind: StormKind = !/^(TD|TS|HU|MH|STD|STS|SD|SS|TY)$/.test(type)
    ? 'other'
    : category >= 3 ? 'mh' : category ? 'hu' : knots >= 34 ? 'ts' : 'td';
  const ahead = Number(p.tau) || 0;
  return {
    name: String(p.stormname ?? ''),
    kind,
    category,
    wind: knots / KNOTS,
    gust: known(p.gust, 400) / KNOTS,
    pressure: known(p.mslp, 1100),
    timeMs: stormTime(String(p.validtime ?? ''), nowMs),
    ahead,
    colour: STORM_COLOURS[kind],
    mark: kind === 'other' ? '' : category ? String(category) : kind === 'ts' ? 'S' : 'D',
  };
}

async function query(layer: keyof typeof LAYERS, signal?: AbortSignal): Promise<Array<Feature<Geometry, Record<string, unknown>>>> {
  const params = new URLSearchParams({ where: '1=1', outFields: '*', outSR: '4326', geometryPrecision: '3', f: 'geojson' });
  const res = await fetch(`${SERVICE}/${LAYERS[layer]}/query?${params}`, { signal });
  if (!res.ok) throw new Error(`Storm tracks unavailable (${res.status})`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('Storm tracks were malformed');
  return data.features.filter((f: Feature | null) => f?.geometry);
}

let last: { atMs: number; storms: Storms | null } | null = null;

/** Null when there are no storms. Throws when that isn't known. */
export async function fetchStorms(signal?: AbortSignal): Promise<Storms | null> {
  const nowMs = Date.now();
  if (last && nowMs - last.atMs < TTL_MS) return last.storms;
  const found = await query('points', signal);
  let storms: Storms | null = null;
  if (found.length) {
    const collection = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });
    const [track, cone, warnings, past] = await Promise.all(
      (['track', 'cone', 'warnings', 'past'] as const).map(async (id) => collection(await query(id, signal))),
    );
    const points = found
      .map((f) => ({ ...f, properties: stormPoint(f.properties, nowMs) }))
      .filter((f): f is Feature<Point, StormPoint> => f.geometry.type === 'Point')
      // The nearest in time is drawn last, on top
      .sort((a, b) => b.properties.ahead - a.properties.ahead);
    storms = { points: { type: 'FeatureCollection', features: points }, track, cone, warnings, past };
  }
  last = { atMs: nowMs, storms };
  return storms;
}

/** Kinds of storm and of coastal warning now on the map, for the key. */
export function stormKinds(storms: Storms): { kinds: StormKind[]; coasts: CoastKind[] } {
  const kinds = new Set(storms.points.features.map((f) => f.properties.kind));
  const coasts = new Set(storms.warnings.features.map((f) => f.properties?.tcww));
  return {
    kinds: (Object.keys(STORM_COLOURS) as StormKind[]).filter((k) => kinds.has(k)),
    coasts: (Object.keys(COAST_COLOURS) as CoastKind[]).filter((k) => coasts.has(k)),
  };
}

