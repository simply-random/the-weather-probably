import type { FeatureCollection } from 'geojson';
import type { SourceCredit } from '../../shared/SisterDrawerParts';
import { decodeField } from '../../src/weather/fieldData';
import type { RampTexels } from '../../src/weather/ramps';
import type { WeatherGrid } from '../../src/weather/types';

export type AirLayer = 'pm25' | 'pm10' | 'dust';

export interface AeroManifest {
  run: string;
  hours: number[];
  grid: WeatherGrid;
  halfGrid?: WeatherGrid;
  layers: Record<string, { scale: number; offset?: number; vector?: boolean }>;
}

export interface AirPointForecast {
  times: string[];
  usAqi: number[];
  pm25: number[];
  pm10: number[];
  ozone: number[];
  no2: number[];
  uvIndex: number[];
  pollenSummary: string;
  cleanestWindow: string;
}

export const AERO_BASE_URL = 'https://theweatherprobably-aero.pages.dev';

export const AIR_SOURCES: readonly SourceCredit[] = [
  {
    id: 'gefs-aero',
    name: 'NOAA GEFS-Aerosols 0.25°',
    agency: 'U.S. Government Public Domain',
    scope: 'Global 5-day PM2.5, PM10, and dust concentration grids',
    url: 'https://www.emc.ncep.noaa.gov/',
  },
  {
    id: 'open-meteo-aq',
    name: 'Open-Meteo Air Quality',
    agency: 'CC BY 4.0 (CAMS / NOAA)',
    scope: 'Hourly US AQI, PM2.5, PM10, Ozone (O₃), NO₂, and UV index for any place',
    url: 'https://open-meteo.com/en/docs/air-quality-api',
  },
  {
    id: 'eonet',
    name: 'NASA EONET Wildfires',
    agency: 'NASA Earth Observatory',
    scope: 'Active global wildfire event locations',
    url: 'https://eonet.gsfc.nasa.gov/',
  },
];

export function aqiCategory(aqi: number): { label: string; color: string } {
  if (!Number.isFinite(aqi)) return { label: 'Unknown', color: '#94a3b8' };
  if (aqi <= 50) return { label: 'Good', color: '#22c55e' };
  if (aqi <= 100) return { label: 'Moderate', color: '#eab308' };
  if (aqi <= 150) return { label: 'Unhealthy (Sensitive)', color: '#f97316' };
  if (aqi <= 200) return { label: 'Unhealthy', color: '#ef4444' };
  if (aqi <= 300) return { label: 'Very Unhealthy', color: '#a855f7' };
  return { label: 'Hazardous', color: '#7f1d1d' };
}

export function findCleanestWindow(times: string[], aqi: number[]): string {
  const n = Math.min(24, times.length, aqi.length);
  if (n < 3) return '—';
  let bestIdx = 0;
  let bestAvg = Infinity;
  for (let i = 0; i <= n - 3; i += 1) {
    const avg = (aqi[i] + aqi[i + 1] + aqi[i + 2]) / 3;
    if (Number.isFinite(avg) && avg < bestAvg) {
      bestAvg = avg;
      bestIdx = i;
    }
  }
  const start = times[bestIdx]?.slice(11, 16) ?? '';
  const end = times[bestIdx + 2]?.slice(11, 16) ?? '';
  return start && end ? `${start}–${end} (AQI ~${Math.round(bestAvg)})` : '—';
}

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const w = ds.writable.getWriter();
    w.write(bytes).catch(() => {});
    w.close().catch(() => {});
    return new Response(ds.readable).arrayBuffer();
  }
  return buf;
}

export async function fetchAeroManifest(): Promise<AeroManifest | null> {
  try {
    const latest = await fetch(`${AERO_BASE_URL}/forecast/aero/latest.json`).then((r) => (r.ok ? r.json() : null));
    if (!latest?.run) return null;
    return (await fetch(`${AERO_BASE_URL}/forecast/aero/${latest.run}/manifest.json`).then((r) =>
      r.ok ? r.json() : null,
    )) as AeroManifest | null;
  } catch {
    return null;
  }
}

export async function fetchAeroField(
  manifest: AeroManifest,
  layer: AirLayer,
  hour: number,
): Promise<{ grid: WeatherGrid; values: Float32Array } | null> {
  const spec = manifest.layers[layer];
  if (!spec) return null;
  const hh = String(hour).padStart(3, '0');
  const grid = manifest.halfGrid ?? manifest.grid;
  const sub = manifest.halfGrid ? 'half/' : '';
  try {
    const res = await fetch(`${AERO_BASE_URL}/forecast/aero/${manifest.run}/${sub}${layer}/${hh}.i16.gz`);
    if (!res.ok) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [values] = decodeField(raw, grid, { scale: spec.scale, offset: spec.offset ?? 0, vector: false });
    return { grid, values };
  } catch {
    return null;
  }
}

export async function fetchAirPoint(lat: number, lon: number): Promise<AirPointForecast | null> {
  try {
    const params = new URLSearchParams({
      latitude: lat.toFixed(3),
      longitude: lon.toFixed(3),
      hourly: 'us_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,uv_index,grass_pollen,birch_pollen,ragweed_pollen',
      forecast_days: '3',
    });
    const res = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`);
    if (!res.ok) return null;
    const j = await res.json();
    const h = j?.hourly;
    if (!h?.time?.length) return null;
    const maxPol = (arr: unknown): number => {
      if (!Array.isArray(arr)) return 0;
      const nums = arr.slice(0, 24).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      return nums.length ? Math.max(...nums) : 0;
    };
    const grass = maxPol(h.grass_pollen);
    const birch = maxPol(h.birch_pollen);
    const ragweed = maxPol(h.ragweed_pollen);
    const peakPol = Math.max(grass, birch, ragweed);
    const pollenSummary =
      peakPol <= 0
        ? 'Low / N/A'
        : peakPol >= 50
          ? `High (${Math.round(peakPol)} gr/m³)`
          : peakPol >= 15
            ? `Moderate (${Math.round(peakPol)} gr/m³)`
            : `Low (${Math.round(peakPol)} gr/m³)`;
    return {
      times: h.time,
      usAqi: h.us_aqi ?? [],
      pm25: h.pm2_5 ?? [],
      pm10: h.pm10 ?? [],
      ozone: h.ozone ?? [],
      no2: h.nitrogen_dioxide ?? [],
      uvIndex: h.uv_index ?? [],
      pollenSummary,
      cleanestWindow: findCleanestWindow(h.time, h.us_aqi ?? []),
    };
  } catch {
    return null;
  }
}

export async function fetchActiveFires(): Promise<FeatureCollection> {
  try {
    const res = await fetch('https://eonet.gsfc.nasa.gov/api/v3/events?category=wildfires&status=open&limit=150');
    if (!res.ok) return { type: 'FeatureCollection', features: [] };
    const j = await res.json();
    const features = (j?.events ?? [])
      .map((ev: { title?: string; geometry?: Array<{ coordinates?: [number, number]; date?: string }> }) => {
        const g = ev.geometry?.[ev.geometry.length - 1];
        if (!g?.coordinates || g.coordinates.length < 2) return null;
        return {
          type: 'Feature' as const,
          properties: { title: ev.title ?? 'Wildfire', date: g.date ?? '' },
          geometry: { type: 'Point' as const, coordinates: g.coordinates },
        };
      })
      .filter(Boolean);
    return { type: 'FeatureCollection', features };
  } catch {
    return { type: 'FeatureCollection', features: [] };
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

export const AIR_RAMPS: Record<AirLayer, RampTexels> = {
  pm25: buildRamp(
    [
      [0, '#22c55e', 0.0],
      [8, '#22c55e', 0.22],
      [25, '#eab308', 0.62],
      [55, '#f97316', 0.78],
      [100, '#ef4444', 0.88],
      [180, '#a855f7', 0.94],
    ],
    0,
    180,
  ),
  pm10: buildRamp(
    [
      [0, '#22c55e', 0.0],
      [20, '#22c55e', 0.22],
      [60, '#eab308', 0.62],
      [120, '#f97316', 0.78],
      [250, '#ef4444', 0.9],
    ],
    0,
    250,
  ),
  dust: buildRamp(
    [
      [0, '#fde68a', 0.0],
      [15, '#fde68a', 0.28],
      [60, '#f59e0b', 0.66],
      [150, '#b45309', 0.84],
      [300, '#78350f', 0.92],
    ],
    0,
    300,
  ),
};
