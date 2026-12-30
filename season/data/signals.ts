import type { FeatureCollection } from 'geojson';
import { decodeField } from '../../src/weather/fieldData';
import type { WeatherGrid } from '../../src/weather/types';
import { dataBaseUrl } from './client';
import { monthsForYearWindow, type HistorySpan, type HistoryWindow } from './history';

export interface EnsoStatusData {
  updated: string;
  week: string;
  nino34Sst: number | null;
  nino34Ssta: number | null;
  oniSeason: string;
  oniAnom: number | null;
  alertStatus: string;
  synopsis: string;
  source: string;
}

export interface MjoPoint {
  date: string;
  r1: number;
  r2: number;
  amp: number;
  phase: number;
}

export interface MjoData {
  index: string;
  source: string;
  latest: MjoPoint | null;
  track: MjoPoint[];
}

export interface SeaIceHemi {
  date: string;
  extentMkm2: number;
  usualMkm2: number;
  anomMkm2: number;
}

export interface SeaIceData {
  source: string;
  arctic: SeaIceHemi;
  antarctic: SeaIceHemi;
}

export interface SnowData {
  date: string;
  nhSnowMkm2: number;
  source: string;
}

export interface PolarVortexPoint {
  day: number;
  date: string;
  mean: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  pctReversed: number;
}

export interface PolarVortexData {
  run: string;
  initTime: string;
  currentU10: number;
  status: string;
  sswChance35d: number;
  isSummer: boolean;
  members: number;
  source: string;
  points: PolarVortexPoint[];
}

export interface IndexPoint {
  date: string;
  val: number;
}

export interface AoNaoData {
  updated: string;
  ao: IndexPoint | null;
  nao: IndexPoint | null;
  aoTrack: IndexPoint[];
  naoTrack: IndexPoint[];
  source: string;
}

export interface TeleconnectionsData {
  updated: string;
  iod: number | null;
  sam: IndexPoint | null;
  pna: IndexPoint | null;
  qbo30: number | null;
  source: string;
}

export interface CpcOutlooksData {
  source: string;
  updated: string;
  d610_temp?: FeatureCollection;
  d610_precip?: FeatureCollection;
  d814_temp?: FeatureCollection;
  d814_precip?: FeatureCollection;
  wk34_temp: FeatureCollection;
  wk34_precip: FeatureCollection;
  [key: string]: FeatureCollection | string | undefined;
}

export type SignalHistoryKey = 'oni' | 'ao' | 'nao' | 'pna' | 'sam' | 'arcticIce' | 'antarcticIce';

export interface SignalHistoryData {
  updated: string;
  startYear: number;
  endYear: number;
  source: string;
  series: Partial<Record<SignalHistoryKey, Record<string, number>>>;
}

export interface SignalYearPoint {
  year: number;
  value: number;
}

export type SignalOverlay = 'none' | 'past30' | 'sst' | 'soil' | 'usdm' | 'cpc';

export const SIGNAL_GRID: WeatherGrid = {
  type: 'll',
  nx: 360,
  ny: 181,
  lon0: 0,
  lat0: 90,
  step: 1,
};

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  const base = dataBaseUrl('signals');
  try {
    const res = await fetch(`${base}/${path}`, { signal });
    if (!res.ok) return null;
    if ((res.headers.get('Content-Type') || '').includes('text/html')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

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

export async function fetchSignalGrid(
  kind: 'sst' | 'soil' | 'past30',
  signal?: AbortSignal,
): Promise<Float32Array | null> {
  const base = dataBaseUrl('signals');
  const file =
    kind === 'sst'
      ? 'signals/sst_anom.i16.gz'
      : kind === 'soil'
        ? 'signals/soil_anom.i16.gz'
        : 'signals/past30_temp.i16.gz';
  const scale = kind === 'sst' ? 0.05 : kind === 'soil' ? 1.0 : 0.1;
  try {
    const res = await fetch(`${base}/${file}`, { signal });
    if (!res.ok) return null;
    if ((res.headers.get('Content-Type') || '').includes('text/html')) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [values] = decodeField(raw, SIGNAL_GRID, { scale, offset: 0, vector: false });
    return values;
  } catch {
    return null;
  }
}

export const fetchEnsoStatus = (s?: AbortSignal) => fetchJson<EnsoStatusData>('signals/enso_status.json', s);
export const fetchMjo = (s?: AbortSignal) => fetchJson<MjoData>('signals/mjo.json', s);
export const fetchSeaIce = (s?: AbortSignal) => fetchJson<SeaIceData>('signals/seaice.json', s);
export const fetchSnow = (s?: AbortSignal) => fetchJson<SnowData>('signals/snow.json', s);
export const fetchPolarVortex = (s?: AbortSignal) => fetchJson<PolarVortexData>('signals/polar_vortex.json', s);
export const fetchAoNao = (s?: AbortSignal) => fetchJson<AoNaoData>('signals/ao_nao.json', s);
export const fetchTeleconnections = (s?: AbortSignal) =>
  fetchJson<TeleconnectionsData>('signals/teleconnections.json', s);
export const fetchUsdm = (s?: AbortSignal) => fetchJson<FeatureCollection>('signals/usdm.geojson', s);
export const fetchCpcOutlooks = (s?: AbortSignal) => fetchJson<CpcOutlooksData>('signals/cpc_outlooks.json', s);
export const fetchSignalHistory = (s?: AbortSignal) => fetchJson<SignalHistoryData>('signals/history.json', s);

export function buildSignalYearSeries(
  data: SignalHistoryData,
  key: SignalHistoryKey,
  startMonth: number,
  span: HistorySpan,
  windowYears: HistoryWindow,
): SignalYearPoint[] {
  const map = data.series?.[key];
  if (!map) return [];
  const pts: SignalYearPoint[] = [];
  for (let y = data.startYear; y <= data.endYear; y += 1) {
    const yms = monthsForYearWindow(y, startMonth, span);
    const vals: number[] = [];
    for (const ym of yms) {
      const v = map[ym];
      if (typeof v === 'number' && Number.isFinite(v)) vals.push(v);
    }
    if (vals.length < yms.length) continue;
    pts.push({ year: y, value: vals.reduce((s, v) => s + v, 0) / vals.length });
  }
  return pts.slice(-windowYears);
}

export function mjoRegionName(phase: number): string {
  const names: Record<number, string> = {
    1: 'Western Hemisphere & Africa',
    2: 'Indian Ocean',
    3: 'Indian Ocean',
    4: 'Maritime Continent',
    5: 'Maritime Continent',
    6: 'Western Pacific',
    7: 'Western Pacific',
    8: 'Western Hemisphere & Africa',
  };
  return names[phase] ?? 'Tropics';
}
