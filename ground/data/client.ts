import type { FeatureCollection } from 'geojson';
import type { SourceCredit } from '../../shared/SisterDrawerParts';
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
      id: 'glofas',
      name: grt('sourceGlofasName'),
      agency: 'Copernicus / ECMWF (CC BY 4.0)',
      scope: grt('sourceGlofasScope'),
      url: 'https://open-meteo.com/en/docs/flood-api',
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
    const url = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&daily=river_discharge,river_discharge_mean&forecast_days=7`;
    const res = await fetch(url);
    if (!res.ok) return empty;
    const j = await res.json();
    const d = j?.daily;
    const rawDates: string[] = d?.time ?? [];
    const arr: number[] = (d?.river_discharge ?? []).filter(Number.isFinite);
    const means: number[] = (d?.river_discharge_mean ?? []).filter(Number.isFinite);
    if (!arr.length) return empty;
    const currentM3s = arr[0];
    const peak7dM3s = Math.max(...arr);
    const meanM3s = means.length ? means[0] : null;
    const ratio = meanM3s && meanM3s > 0.1 ? peak7dM3s / meanM3s : null;
    return {
      currentM3s,
      peak7dM3s,
      meanM3s,
      ratio,
      status: classifyFloodRatio(ratio),
      dailyDates: rawDates.slice(0, arr.length),
      dailyFlow: arr,
      dailyMean: means,
    };
  } catch {
    return empty;
  }
}
