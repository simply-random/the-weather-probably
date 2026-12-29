import type { Feature, FeatureCollection, Geometry } from 'geojson';

export interface RadarFrame {
  id: string;
  tileUrl: string;
  /** When the radar image was taken. */
  timeMs: number;
  source: 'rainviewer' | 'iem';
}

/**
 * Free real-time NEXRAD composite radar frames from Iowa Environmental Mesonet (IEM) — $0, no API key,
 * updated every 5 minutes across CONUS (instant fallback when RainViewer is unreachable).
 */
export function getLiveRadarFrames(): RadarFrame[] {
  const offsets = [50, 45, 40, 35, 30, 25, 20, 15, 10, 5, 0];
  const nowMs = Date.now();
  return offsets.map((m) => {
    const layer = m === 0 ? 'nexrad-n0q-900913' : `nexrad-n0q-900913-m${String(m).padStart(2, '0')}m`;
    return {
      id: layer,
      tileUrl: `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/${layer}/{z}/{x}/{y}.png`,
      timeMs: nowMs - m * 60e3,
      source: 'iem',
    };
  });
}

/**
 * Free worldwide real-time radar frames from RainViewer's public API ($0, no API key),
 * falling back to US IEM NEXRAD frames if unavailable.
 */
export async function fetchGlobalRadarFrames(signal?: AbortSignal): Promise<RadarFrame[]> {
  try {
    const res = await fetch('https://api.rainviewer.com/public/weather-maps.json', {
      cache: 'no-cache',
      signal,
    });
    if (!res.ok) return getLiveRadarFrames();
    const data = await res.json();
    const host = String(data?.host || 'https://tilecache.rainviewer.com').replace(/\/+$/, '');
    const past: Array<{ time: number; path: string }> = data?.radar?.past ?? [];
    const nowcast: Array<{ time: number; path: string }> = data?.radar?.nowcast ?? [];
    const combined = [...past, ...nowcast];
    if (!combined.length) return getLiveRadarFrames();
    return combined.map((f) => ({
      id: `rv-${f.time}`,
      tileUrl: `${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`,
      timeMs: Number(f.time) * 1000,
      source: 'rainviewer',
    }));
  } catch {
    return getLiveRadarFrames();
  }
}

export interface NwsAlertProperties {
  id: string;
  event: string;
  severity: string;
  urgency: string;
  headline: string;
  description: string;
  areaDesc: string;
  expires: string;
  kind: AlertKind;
  color: string;
}

export type NwsAlertsCollection = FeatureCollection<Geometry, NwsAlertProperties>;

/** Colours on the map, in the order the key lists them. */
export const ALERT_COLOURS = {
  tornado: '#ef4444',
  storm: '#f97316',
  flood: '#10b981',
  winter: '#3b82f6',
  wind: '#eab308',
  other: '#a855f7',
};
export type AlertKind = keyof typeof ALERT_COLOURS;

export function alertKind(event: string): AlertKind {
  const e = event.toLowerCase();
  if (e.includes('tornado')) return 'tornado';
  if (/flood|surge/.test(e)) return 'flood';
  if (/thunderstorm|hurricane|tropical|typhoon/.test(e)) return 'storm';
  if (/winter|blizzard|ice storm|snow|freez|frost|cold|wind chill/.test(e)) return 'winter';
  if (/wind|gale|small craft|fire|red flag/.test(e)) return 'wind';
  return 'other';
}

export type AlertLevel = 'warning' | 'watch' | 'advisory';

/** How serious an alert is, which NWS puts at the end of its name. */
export function alertLevel(event: string): AlertLevel | null {
  const last = event.toLowerCase().split(' ').pop();
  return last === 'warning' || last === 'watch' || last === 'advisory' ? last : null;
}

function mapAlertFeature(f: Record<string, any>): NwsAlertProperties {
  const p = f.properties ?? {};
  const event = String(p.event || 'Weather Alert');
  const severity = String(p.severity || 'Unknown');
  const kind = alertKind(event);
  return {
    // The bare CAP id (not the feature URL) is what NOAA's map service uses too
    id: String(p.id || f.id || Math.random()),
    event,
    severity,
    urgency: String(p.urgency || ''),
    headline: String(p.headline || event),
    description: String(p.description || ''),
    areaDesc: String(p.areaDesc || ''),
    expires: String(p.expires || ''),
    kind,
    color: ALERT_COLOURS[kind],
  };
}

export type ActiveAlert = Feature<Geometry | null, NwsAlertProperties>;

/**
 * Fetch every active US alert from the free NOAA NWS API ($0, no API key), including updates to earlier alerts.
 * Most alerts are issued for zones and arrive without a shape; see attachZoneShapes(). Throws on failure so callers
 * never mistake an outage for "no alerts".
 */
export async function fetchActiveAlerts(signal?: AbortSignal): Promise<ActiveAlert[]> {
  const res = await fetch('https://api.weather.gov/alerts/active?status=actual', {
    headers: { Accept: 'application/geo+json' },
    signal,
  });
  if (!res.ok) throw new Error(`NWS alerts unavailable (${res.status})`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('NWS alerts response was malformed');
  return data.features
    .filter((f: Record<string, any>) => f?.properties?.messageType !== 'Cancel')
    .map((f: Record<string, any>): ActiveAlert => ({
      type: 'Feature',
      geometry: (f.geometry as Geometry | null) ?? null,
      properties: mapAlertFeature(f),
    }));
}

const WWA_QUERY_URL =
  'https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1/query';
const WWA_PAGE_SIZE = 4000;
const WWA_MAX_PAGES = 4;
const ZONE_SHAPES_TTL_MS = 10 * 60 * 1000;
let zoneShapes: { fetchedAt: number; byId: Map<string, Geometry[]> } | null = null;

/** Zone outlines keyed by CAP alert id, from NOAA's public watch/warning/advisory map service. */
async function fetchZoneShapes(signal?: AbortSignal): Promise<Map<string, Geometry[]>> {
  if (zoneShapes && Date.now() - zoneShapes.fetchedAt < ZONE_SHAPES_TTL_MS) return zoneShapes.byId;
  const byId = new Map<string, Geometry[]>();
  for (let page = 0; page < WWA_MAX_PAGES; page += 1) {
    const params = new URLSearchParams({
      where: '1=1',
      outFields: 'cap_id',
      orderByFields: 'objectid',
      maxAllowableOffset: '0.03',
      geometryPrecision: '3',
      outSR: '4326',
      resultOffset: String(page * WWA_PAGE_SIZE),
      resultRecordCount: String(WWA_PAGE_SIZE),
      f: 'geojson',
    });
    const res = await fetch(`${WWA_QUERY_URL}?${params.toString()}`, { signal });
    if (!res.ok) throw new Error(`NOAA alert shapes unavailable (${res.status})`);
    const data = await res.json();
    if (!Array.isArray(data?.features)) throw new Error('NOAA alert shapes response was malformed');
    for (const f of data.features) {
      const id = f?.properties?.cap_id;
      if (!id || !f.geometry) continue;
      const list = byId.get(id);
      if (list) list.push(f.geometry);
      else byId.set(id, [f.geometry]);
    }
    if (data.features.length < WWA_PAGE_SIZE) break;
  }
  zoneShapes = { fetchedAt: Date.now(), byId };
  return byId;
}

/** Add outlines to zone-based alerts. Alerts without a known shape are left as they are. */
export async function attachZoneShapes(alerts: ActiveAlert[], signal?: AbortSignal): Promise<ActiveAlert[]> {
  if (alerts.every((a) => a.geometry)) return alerts;
  const byId = await fetchZoneShapes(signal);
  return alerts.flatMap((a) => {
    const shapes = a.geometry ? undefined : byId.get(a.properties.id);
    return shapes ? shapes.map((geometry): ActiveAlert => ({ ...a, geometry })) : [a];
  });
}

/** Unexpired alerts that can be drawn on the map. */
export function drawableAlerts(alerts: ActiveAlert[], nowMs: number): NwsAlertsCollection {
  return {
    type: 'FeatureCollection',
    features: alerts.filter((a): a is Feature<Geometry, NwsAlertProperties> => {
      const expires = Date.parse(a.properties.expires);
      return Boolean(a.geometry) && !(expires <= nowMs);
    }),
  };
}

/** Roughly where the NWS issues alerts. */
export function inNwsArea(lat: number, lon: number): boolean {
  return lat >= 18 && lat <= 72 && lon >= -170 && lon <= -65;
}

/** Active alerts for a tapped US point (free NWS API); null when they could not be loaded. */
export async function fetchPointAlerts(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<NwsAlertProperties[] | null> {
  if (!inNwsArea(lat, lon)) return [];
  try {
    const res = await fetch(`https://api.weather.gov/alerts/active?point=${lat.toFixed(3)},${lon.toFixed(3)}`, {
      headers: { Accept: 'application/geo+json' },
      signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data?.features ?? []).map((f: Record<string, any>) => mapAlertFeature(f));
  } catch {
    return null;
  }
}
