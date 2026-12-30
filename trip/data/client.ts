import type { FeatureCollection } from 'geojson';
import type { SourceCredit } from '../../shared/SisterDrawerParts';

export interface RouteStop {
  index: number;
  lat: number;
  lon: number;
  etaHours: number;
  etaIso: string;
  tempC: number | null;
  precipProb: number | null;
  precipMm: number | null;
  gustKmh: number | null;
  hazard: 'clear' | 'caution' | 'severe';
}

export interface TripPlan {
  distanceKm: number;
  durationHours: number;
  geometry: Array<[number, number]>;
  stops: RouteStop[];
  worstHazard: 'clear' | 'caution' | 'severe';
}

export const TRIP_SOURCES: readonly SourceCredit[] = [
  {
    id: 'osrm',
    name: 'OSRM Public Router',
    agency: 'OpenStreetMap (ODbL)',
    scope: 'Driving route geometry and travel duration',
    url: 'https://project-osrm.org/',
  },
  {
    id: 'open-meteo',
    name: 'Open-Meteo Forecast',
    agency: 'CC BY 4.0 (NOAA / ECMWF / DWD)',
    scope: 'Time-shifted hourly temperature, precipitation, and wind gusts along the route',
    url: 'https://open-meteo.com/',
  },
];

export function classifyRoadHazard(precipMm: number | null, precipProb: number | null, gustKmh: number | null): 'clear' | 'caution' | 'severe' {
  if ((precipMm ?? 0) >= 4 || (gustKmh ?? 0) >= 65) return 'severe';
  if ((precipMm ?? 0) >= 0.4 || (precipProb ?? 0) >= 50 || (gustKmh ?? 0) >= 42) return 'caution';
  return 'clear';
}

export function sampleRouteCoords(coords: Array<[number, number]>, count = 6): Array<[number, number]> {
  if (coords.length <= count) return coords;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < count; i += 1) {
    const idx = Math.round((i / (count - 1)) * (coords.length - 1));
    out.push(coords[idx]);
  }
  return out;
}

export interface StopForecast {
  lat: number;
  lon: number;
  time: string[];
  tempC: Array<number | null>;
  precipProb: Array<number | null>;
  precipMm: Array<number | null>;
  gustKmh: Array<number | null>;
}

export interface TripCorridor {
  distanceKm: number;
  durationHours: number;
  geometry: Array<[number, number]>;
  stops: StopForecast[];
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

export async function fetchTripCorridor(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
): Promise<TripCorridor> {
  let coords: Array<[number, number]> = [
    [from.lon, from.lat],
    [to.lon, to.lat],
  ];
  let distanceKm = 0;
  let durationHours = 1;

  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lon.toFixed(4)},${from.lat.toFixed(4)};${to.lon.toFixed(4)},${to.lat.toFixed(4)}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (res.ok) {
      const j = await res.json();
      const route = j?.routes?.[0];
      if (route?.geometry?.coordinates?.length >= 2) {
        coords = route.geometry.coordinates;
        distanceKm = (route.distance ?? 0) / 1000;
        durationHours = Math.max(0.25, (route.duration ?? 3600) / 3600);
      }
    }
  } catch {
    // fallback to straight line
  }

  if (distanceKm <= 0) {
    const R = 6371;
    const dLat = ((to.lat - from.lat) * Math.PI) / 180;
    const dLon = ((to.lon - from.lon) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((from.lat * Math.PI) / 180) * Math.cos((to.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    distanceKm = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    durationHours = Math.max(0.5, distanceKm / 85);
  }

  const sampled = sampleRouteCoords(coords, 6);
  const stops: StopForecast[] = await Promise.all(
    sampled.map(async ([lon, lat]) => {
      try {
        const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=temperature_2m,precipitation_probability,precipitation,wind_gusts_10m&forecast_days=7`;
        const wRes = await fetch(wUrl);
        if (wRes.ok) {
          const wj = await wRes.json();
          const h = wj?.hourly;
          return {
            lat,
            lon,
            time: Array.isArray(h?.time) ? h.time : [],
            tempC: Array.isArray(h?.temperature_2m) ? h.temperature_2m : [],
            precipProb: Array.isArray(h?.precipitation_probability) ? h.precipitation_probability : [],
            precipMm: Array.isArray(h?.precipitation) ? h.precipitation : [],
            gustKmh: Array.isArray(h?.wind_gusts_10m) ? h.wind_gusts_10m : [],
          };
        }
      } catch {
        // ignore single stop failure
      }
      return { lat, lon, time: [], tempC: [], precipProb: [], precipMm: [], gustKmh: [] };
    }),
  );

  return { distanceKm, durationHours, geometry: coords, stops };
}

export function evaluateTripCorridor(
  corridor: TripCorridor,
  departOffsetHours: number,
  nowMs = Date.now(),
): TripPlan {
  const departMs = nowMs + departOffsetHours * 3600 * 1000;
  const stops: RouteStop[] = corridor.stops.map((sf, idx) => {
    const frac = corridor.stops.length > 1 ? idx / (corridor.stops.length - 1) : 0;
    const etaHours = departOffsetHours + frac * corridor.durationHours;
    const targetMs = departMs + frac * corridor.durationHours * 3600 * 1000;
    const etaIso = new Date(targetMs).toISOString();
    const hIdx = nearestIsoIndex(sf.time, targetMs);
    const numOrNull = (v: number | null | undefined): number | null =>
      typeof v === 'number' && Number.isFinite(v) ? v : null;
    const tempC = numOrNull(sf.tempC[hIdx]);
    const precipProb = numOrNull(sf.precipProb[hIdx]);
    const precipMm = numOrNull(sf.precipMm[hIdx]);
    const gustKmh = numOrNull(sf.gustKmh[hIdx]);
    const hazard = classifyRoadHazard(precipMm, precipProb, gustKmh);
    return { index: idx, lat: sf.lat, lon: sf.lon, etaHours, etaIso, tempC, precipProb, precipMm, gustKmh, hazard };
  });

  const worstHazard = stops.some((s) => s.hazard === 'severe')
    ? 'severe'
    : stops.some((s) => s.hazard === 'caution')
      ? 'caution'
      : 'clear';

  return {
    distanceKm: corridor.distanceKm,
    durationHours: corridor.durationHours,
    geometry: corridor.geometry,
    stops,
    worstHazard,
  };
}

export async function planTripWeather(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  departOffsetHours: number,
): Promise<TripPlan> {
  const corridor = await fetchTripCorridor(from, to);
  return evaluateTripCorridor(corridor, departOffsetHours);
}

export function tripToGeoJson(plan: TripPlan | null): FeatureCollection {
  if (!plan) return { type: 'FeatureCollection', features: [] };
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { kind: 'route', hazard: plan.worstHazard },
        geometry: { type: 'LineString', coordinates: plan.geometry },
      },
      ...plan.stops.map((s) => ({
        type: 'Feature' as const,
        properties: { kind: 'stop', hazard: s.hazard, index: s.index },
        geometry: { type: 'Point' as const, coordinates: [s.lon, s.lat] },
      })),
    ],
  };
}
