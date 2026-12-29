import { inNwsArea } from './overlays';

export interface StationObservation {
  stationId: string;
  stationName: string;
  distanceKm: number;
  timeMs: number;
  /** °C */
  temp: number;
  /** °C */
  dew: number;
  /** m/s */
  windSpeed: number;
  /** m/s */
  windGust: number;
  /** degrees meteorological */
  windDir: number;
  /** hPa */
  pressure: number;
  /** km */
  visibility: number;
  description: string;
  source: 'nws' | 'metar';
}

const MAX_DISTANCE_KM = 65;
const MAX_AGE_MS = 3 * 3600e3;
const KT_TO_MS = 0.514444;
const SM_TO_KM = 1.60934;

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function nwsValue(field: unknown, scale = 1): number {
  const v = (field as { value?: unknown } | null)?.value;
  return typeof v === 'number' && Number.isFinite(v) ? v * scale : NaN;
}

/** Parse one NWS `/stations/{id}/observations/latest` GeoJSON response. */
export function parseNwsObservation(
  data: unknown,
  stationId: string,
  stationName: string,
  distKm: number,
  nowMs = Date.now(),
): StationObservation | null {
  const p = (data as { properties?: Record<string, unknown> } | null)?.properties;
  if (!p) return null;
  const timeMs = Date.parse(String(p.timestamp ?? ''));
  if (!Number.isFinite(timeMs) || nowMs - timeMs > MAX_AGE_MS || timeMs > nowMs + 15 * 60e3) return null;
  const temp = nwsValue(p.temperature);
  const windSpeed = nwsValue(p.windSpeed, 1 / 3.6);
  if (!Number.isFinite(temp) && !Number.isFinite(windSpeed)) return null;
  return {
    stationId,
    stationName,
    distanceKm: distKm,
    timeMs,
    temp,
    dew: nwsValue(p.dewpoint),
    windSpeed,
    windGust: nwsValue(p.windGust, 1 / 3.6),
    windDir: nwsValue(p.windDirection),
    pressure: nwsValue(p.barometricPressure, 0.01),
    visibility: nwsValue(p.visibility, 0.001),
    description: typeof p.textDescription === 'string' ? p.textDescription.trim() : '',
    source: 'nws',
  };
}

/** Parse an Aviation Weather Center `/api/data/metar?format=json` array and pick the closest fresh station. */
export function parseMetarObservations(
  data: unknown,
  lat: number,
  lon: number,
  nowMs = Date.now(),
): StationObservation | null {
  if (!Array.isArray(data)) return null;
  let best: StationObservation | null = null;
  for (const row of data) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const rLat = Number(r.lat);
    const rLon = Number(r.lon);
    if (!Number.isFinite(rLat) || !Number.isFinite(rLon)) continue;
    const dist = distanceKm(lat, lon, rLat, rLon);
    if (dist > MAX_DISTANCE_KM) continue;
    const timeMs =
      typeof r.obsTime === 'number'
        ? r.obsTime * 1000
        : Date.parse(String(r.reportTime ?? ''));
    if (!Number.isFinite(timeMs) || nowMs - timeMs > MAX_AGE_MS || timeMs > nowMs + 15 * 60e3) continue;
    const temp = typeof r.temp === 'number' && Number.isFinite(r.temp) ? r.temp : NaN;
    const windSpeed = typeof r.wspd === 'number' && Number.isFinite(r.wspd) ? r.wspd * KT_TO_MS : NaN;
    if (!Number.isFinite(temp) && !Number.isFinite(windSpeed)) continue;
    if (best && dist >= best.distanceKm) continue;
    const visRaw = typeof r.visib === 'number' ? r.visib : Number(String(r.visib ?? '').replace('+', ''));
    best = {
      stationId: String(r.icaoId ?? ''),
      stationName: String(r.name ?? r.icaoId ?? ''),
      distanceKm: dist,
      timeMs,
      temp,
      dew: typeof r.dewp === 'number' && Number.isFinite(r.dewp) ? r.dewp : NaN,
      windSpeed,
      windGust: typeof r.wgst === 'number' && Number.isFinite(r.wgst) ? r.wgst * KT_TO_MS : NaN,
      windDir: typeof r.wdir === 'number' && Number.isFinite(r.wdir) ? r.wdir : NaN,
      pressure: typeof r.altim === 'number' && Number.isFinite(r.altim) ? r.altim : NaN,
      visibility: Number.isFinite(visRaw) ? visRaw * SM_TO_KM : NaN,
      description: typeof r.wxString === 'string' ? r.wxString.trim() : '',
      source: 'metar',
    };
  }
  return best;
}

interface CachedStation {
  id: string;
  name: string;
  distKm: number;
}

const nwsStationCache = new Map<string, CachedStation[]>();

async function fetchNwsObs(lon: number, lat: number, signal?: AbortSignal): Promise<StationObservation | null> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  let stations = nwsStationCache.get(key);
  if (!stations) {
    const ptRes = await fetch(`https://api.weather.gov/points/${lat.toFixed(4)},${lon.toFixed(4)}`, {
      headers: { Accept: 'application/geo+json' },
      signal,
    });
    if (!ptRes.ok) return null;
    const pt = (await ptRes.json()) as { properties?: { observationStations?: string } };
    const listUrl = pt.properties?.observationStations;
    if (!listUrl) return null;
    const stRes = await fetch(`${listUrl}?limit=3`, {
      headers: { Accept: 'application/geo+json' },
      signal,
    });
    if (!stRes.ok) return null;
    const stData = (await stRes.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: { stationIdentifier?: string; name?: string };
      }>;
    };
    stations = (stData.features ?? [])
      .map((f) => {
        const coords = f.geometry?.coordinates;
        const id = f.properties?.stationIdentifier;
        if (!coords || !id) return null;
        return {
          id,
          name: f.properties?.name || id,
          distKm: distanceKm(lat, lon, coords[1], coords[0]),
        };
      })
      .filter((s): s is CachedStation => s !== null && s.distKm <= MAX_DISTANCE_KM)
      .sort((a, b) => a.distKm - b.distKm);
    nwsStationCache.set(key, stations);
    if (nwsStationCache.size > 40) nwsStationCache.delete(nwsStationCache.keys().next().value!);
  }

  for (const st of stations.slice(0, 2)) {
    const res = await fetch(`https://api.weather.gov/stations/${encodeURIComponent(st.id)}/observations/latest`, {
      headers: { Accept: 'application/geo+json' },
      signal,
    });
    if (!res.ok) continue;
    const obs = parseNwsObservation(await res.json(), st.id, st.name, st.distKm);
    if (obs) return obs;
  }
  return null;
}

async function fetchMetarObs(lon: number, lat: number, signal?: AbortSignal): Promise<StationObservation | null> {
  const pad = 0.6;
  const bbox = `${(lat - pad).toFixed(2)},${(lon - pad).toFixed(2)},${(lat + pad).toFixed(2)},${(lon + pad).toFixed(2)}`;
  const res = await fetch(`https://aviationweather.gov/api/data/metar?bbox=${bbox}&format=json`, { signal });
  if (!res.ok) return null;
  return parseMetarObservations(await res.json(), lat, lon);
}

/** Fetch the nearest live surface observation (NWS/ASOS/buoy in the US, METAR worldwide); null if unavailable. */
export async function fetchStationObs(
  lon: number,
  lat: number,
  signal?: AbortSignal,
): Promise<StationObservation | null> {
  if (inNwsArea(lat, lon)) {
    try {
      const nws = await fetchNwsObs(lon, lat, signal);
      if (nws) return nws;
    } catch {
      if (signal?.aborted) return null;
    }
  }
  try {
    return await fetchMetarObs(lon, lat, signal);
  } catch {
    return null;
  }
}
