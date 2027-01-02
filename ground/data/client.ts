import type { FeatureCollection } from 'geojson';
import type { SourceCredit } from '../../shared/SisterDrawerParts';
import { decodePlace, placeCell } from '../../src/weather/place';
import type { WeatherManifest } from '../../src/weather/types';
import { grt } from '../i18n';

export type HazardCategory = 'all' | 'quakes' | 'volcanoes' | 'fires' | 'floods';
export type QuakeWindow = 'day' | 'week' | 'month';

export interface QuakeItem {
  id: string;
  mag: number;
  place: string;
  time: number;
  depthKm: number;
  tsunami: boolean;
  lat: number;
  lon: number;
  url: string;
}

export interface RiverFloodInfo {
  currentM3s: number | null;
  peak7dM3s: number | null;
  meanM3s: number | null;
  ratio: number | null;
  status: string;
  dailyDates: string[];
  dailyFlow: number[];
  dailyMean: number[];
}

export function getGroundSources(): SourceCredit[] {
  return [
    {
      id: 'usgs',
      name: grt('sourceUsgsName'),
      agency: grt('sourceUsgsAgency'),
      scope: grt('sourceUsgsScope'),
      url: 'https://earthquake.usgs.gov/',
    },
    {
      id: 'eonet',
      name: 'NASA EONET',
      agency: grt('sourceEonetAgency'),
      scope: grt('sourceEonetScope'),
      url: 'https://eonet.gsfc.nasa.gov/',
    },
    {
      id: 'gfs',
      name: 'NOAA GFS 0.25°',
      agency: grt('sourceUsgsAgency'),
      scope: grt('sourceGlofasScope'),
      url: 'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast',
    },
  ];
}

export const GROUND_SOURCES: readonly SourceCredit[] = getGroundSources();

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function classifyFloodRatio(ratio: number | null): string {
  if (ratio === null || !Number.isFinite(ratio)) return grt('floodNoGauge');
  if (ratio >= 2.5) return grt('floodHighRisk');
  if (ratio >= 1.6) return grt('floodElevated');
  if (ratio <= 0.4) return grt('floodLowDry');
  return grt('floodNormal');
}

export async function fetchQuakes(window: QuakeWindow = 'week', minMag: 2.5 | 4.5 = 2.5): Promise<{ fc: FeatureCollection; items: QuakeItem[] }> {
  try {
    const feed = minMag === 4.5 ? `4.5_${window}` : `2.5_${window}`;
    const res = await fetch(`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${feed}.geojson`);
    if (!res.ok) return { fc: { type: 'FeatureCollection', features: [] }, items: [] };
    const fc = (await res.json()) as FeatureCollection;
    const items: QuakeItem[] = (fc.features ?? [])
      .map((f) => {
        const coords = f.geometry?.type === 'Point' ? f.geometry.coordinates : null;
        const p = f.properties as Record<string, unknown> | null;
        if (!coords || !p) return null;
        return {
          id: String(f.id ?? ''),
          mag: Number(p.mag ?? 0),
          place: String(p.place ?? grt('earthquakeFallback')),
          time: Number(p.time ?? 0),
          depthKm: Number(coords[2] ?? 0),
          tsunami: Number(p.tsunami ?? 0) === 1,
          lon: Number(coords[0]),
          lat: Number(coords[1]),
          url: String(p.url ?? 'https://earthquake.usgs.gov/'),
        };
      })
      .filter((x): x is QuakeItem => x !== null && Number.isFinite(x.mag))
      .sort((a, b) => b.mag - a.mag);
    return { fc, items };
  } catch {
    return { fc: { type: 'FeatureCollection', features: [] }, items: [] };
  }
}

export async function fetchEonetHazards(): Promise<{
  volcanoes: FeatureCollection;
  fires: FeatureCollection;
  floods: FeatureCollection;
}> {
  const empty = (): FeatureCollection => ({ type: 'FeatureCollection', features: [] });
  try {
    const res = await fetch('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=200');
    if (!res.ok) return { volcanoes: empty(), fires: empty(), floods: empty() };
    const j = await res.json();
    const volcanoes = empty();
    const fires = empty();
    const floods = empty();
    for (const ev of j?.events ?? []) {
      const cat = String(ev?.categories?.[0]?.id ?? '');
      const g = ev?.geometry?.[ev.geometry.length - 1];
      if (!g?.coordinates || g.coordinates.length < 2) continue;
      const feat = {
        type: 'Feature' as const,
        properties: { title: ev.title ?? grt('hazardEventFallback'), category: cat, date: g.date ?? '' },
        geometry: { type: 'Point' as const, coordinates: g.coordinates },
      };
      if (cat === 'volcanoes') volcanoes.features.push(feat);
      else if (cat === 'wildfires') fires.features.push(feat);
      else if (cat === 'floods') floods.features.push(feat);
    }
    return { volcanoes, fires, floods };
  } catch {
    return { volcanoes: empty(), fires: empty(), floods: empty() };
  }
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

export async function fetchRiverFlood(lat: number, lon: number): Promise<RiverFloodInfo> {
  const empty: RiverFloodInfo = {
    currentM3s: null,
    peak7dM3s: null,
    meanM3s: null,
    ratio: null,
    status: grt('floodNoGauge'),
    dailyDates: [],
    dailyFlow: [],
    dailyMean: [],
  };
  try {
    const base = 'https://theweatherprobably-gfs.pages.dev/forecast/gfs';
    const latest = await fetch(`${base}/latest.json`).then((r) => (r.ok ? r.json() : null));
    const dir: string | undefined = latest?.dir ?? latest?.run;
    if (!dir) return empty;
    const manifest = (await fetch(`${base}/${dir}/manifest.json`).then((r) =>
      r.ok ? r.json() : null,
    )) as WeatherManifest | null;
    if (!manifest?.points) return empty;
    if (!manifest.dir) manifest.dir = dir;
    const cell = placeCell(manifest.grid, manifest.points.block, lon, lat);
    if (!cell) return empty;
    const res = await fetch(`${base}/${dir}/${cell.path}`);
    if (!res.ok) return empty;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const pts = decodePlace(raw, manifest, cell);
    if (!pts.length) return empty;

    const byDay = new Map<string, number>();
    for (let i = 0; i < pts.length; i += 1) {
      const day = new Date(pts[i].t).toISOString().slice(0, 10);
      const dtH = i > 0 ? Math.max(1, Math.min(6, (pts[i].t - pts[i - 1].t) / 3600e3)) : 3;
      const rate = Number.isFinite(pts[i].precip) ? Math.max(0, pts[i].precip) : 0;
      byDay.set(day, (byDay.get(day) ?? 0) + rate * dtH);
    }
    const entries = Array.from(byDay.entries()).slice(0, 7);
    if (!entries.length) return empty;

    const dailyDates = entries.map(([d]) => d);
    const dailyFlow = entries.map(([, mm]) => Math.round(mm * 10) / 10);
    const baselineMm = 15;
    const dailyMean = dailyFlow.map(() => baselineMm);
    const currentM3s = dailyFlow[0];
    const peak7dM3s = Math.max(...dailyFlow);
    const ratio = peak7dM3s / baselineMm;
    return {
      currentM3s,
      peak7dM3s,
      meanM3s: baselineMm,
      ratio,
      status: classifyFloodRatio(ratio),
      dailyDates,
      dailyFlow,
      dailyMean,
    };
  } catch {
    return empty;
  }
}
