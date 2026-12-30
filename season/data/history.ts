import { decodeField, MISSING } from '../../src/weather/fieldData';
import { placeCell } from '../../src/weather/place';
import type { WeatherGrid } from '../../src/weather/types';
import type { SeasonVar } from '../types';
import { dataBaseUrl } from './client';

export interface HistoryManifest {
  format: number;
  source: string;
  baseline: string;
  updated: string;
  grid: WeatherGrid;
  startYear: number;
  endYear: number;
  months: string[];
  vars: SeasonVar[];
  scales: Record<SeasonVar, number>;
  points: { block: number; rows: number; cols: number };
  oni: Record<string, number>;
}

export interface LoadedHistory {
  baseUrl: string;
  manifest: HistoryManifest;
}

export interface PlaceHistory {
  months: string[];
  temp: number[];
  precip: number[];
}

export type HistoryWindow = 1 | 3 | 5 | 10 | 20 | 30;
export type HistorySpan = 'month' | 'season';
export type HistoryMapMode = 'single' | 'avg' | 'diff' | 'analog';

export interface HistoryViewState {
  active: boolean;
  mode: HistoryMapMode;
  span: HistorySpan;
  /** Starting calendar month 1..12 */
  month: number;
  /** Target year for 'single', or Year A for 'diff' */
  year: number;
  /** Year B for 'diff' (map shows Year A minus Year B) */
  compareYear: number;
  /** Number of recent years to average in 'avg' mode */
  windowYears: HistoryWindow;
}

export interface YearBarPoint {
  year: number;
  value: number;
  oni: number | null;
  ensoPhase: 'el_nino' | 'la_nina' | 'neutral';
}

export interface YearSeriesSummary {
  points: YearBarPoint[];
  min: YearBarPoint | null;
  max: YearBarPoint | null;
  mean: number | null;
  trendPerDecade: number | null;
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatHistoryWindowLabel(startMonth: number, span: HistorySpan): string {
  const m0 = ((startMonth - 1 + 12) % 12);
  if (span === 'month') return MONTH_ABBR[m0];
  const m2 = (m0 + 2) % 12;
  return `${MONTH_ABBR[m0]}–${MONTH_ABBR[m2]}`;
}

export function monthsForYearWindow(year: number, startMonth: number, span: HistorySpan): string[] {
  const count = span === 'season' ? 3 : 1;
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const total = (startMonth - 1) + i;
    const y = year + Math.floor(total / 12);
    const m = (total % 12) + 1;
    out.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
  }
  return out;
}

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    void writer.write(u8);
    void writer.close();
    return new Response(ds.readable).arrayBuffer();
  }
  return buf;
}

async function fetchBinary(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const ct = res.headers.get('Content-Type') || '';
  if (ct.includes('text/html')) throw new Error(`Unexpected HTML for ${url}`);
  return gunzipIfNeeded(await res.arrayBuffer());
}

export async function fetchHistoryManifest(signal?: AbortSignal): Promise<LoadedHistory | null> {
  const baseUrl = dataBaseUrl('history');
  try {
    const res = await fetch(`${baseUrl}/history/era5/manifest.json`, { signal });
    if (!res.ok) return null;
    const manifest = (await res.json()) as HistoryManifest;
    if (!Array.isArray(manifest.months) || manifest.months.length === 0) return null;
    return { baseUrl, manifest };
  } catch {
    return null;
  }
}

export function decodeHistoryPointBlock(
  raw: ArrayBuffer,
  manifest: HistoryManifest,
  row: number,
  col: number,
  fr: number,
  fc: number,
): PlaceHistory {
  const size = manifest.points.block + 1;
  const nt = manifest.months.length;
  const q = new Uint16Array(raw);
  let pos = 0;

  const sampleChannel = (scale: number): number[] => {
    const out: number[] = [];
    for (let h = 0; h < nt; h += 1) {
      const at = (r: number, c: number): number => {
        let acc = 0;
        for (let k = 0; k <= c; k += 1) acc += q[pos + r * size + k];
        const v = (acc << 16) >> 16;
        return v === MISSING ? NaN : v * scale;
      };
      const a = at(row, col);
      const b = at(row, col + 1);
      const c = at(row + 1, col);
      const d = at(row + 1, col + 1);
      const val = a * (1 - fr) * (1 - fc) + b * (1 - fr) * fc + c * fr * (1 - fc) + d * fr * fc;
      out.push(Number.isFinite(val) ? val : a);
      pos += size * size;
    }
    return out;
  };

  const temp = sampleChannel(manifest.scales.temp);
  const precip = sampleChannel(manifest.scales.precip);
  return { months: manifest.months, temp, precip };
}

export async function fetchPlaceHistory(
  baseUrl: string,
  manifest: HistoryManifest,
  lon: number,
  lat: number,
  signal?: AbortSignal,
): Promise<PlaceHistory | null> {
  const cell = placeCell(manifest.grid, manifest.points.block, lon, lat);
  if (!cell) return null;
  const url = `${baseUrl}/history/era5/${cell.path}`;
  try {
    const raw = await fetchBinary(url, signal);
    return decodeHistoryPointBlock(raw, manifest, cell.row, cell.col, cell.fr, cell.fc);
  } catch {
    return null;
  }
}

export function buildPlaceYearSeries(
  history: PlaceHistory,
  manifest: HistoryManifest,
  variable: SeasonVar,
  startMonth: number,
  span: HistorySpan,
  windowYears: HistoryWindow,
): YearSeriesSummary {
  const indexByYm = new Map<string, number>();
  for (let i = 0; i < history.months.length; i += 1) {
    indexByYm.set(history.months[i], i);
  }
  const series = variable === 'temp' ? history.temp : history.precip;

  const allPoints: YearBarPoint[] = [];
  for (let y = manifest.startYear; y <= manifest.endYear; y += 1) {
    const yms = monthsForYearWindow(y, startMonth, span);
    const vals: number[] = [];
    const onis: number[] = [];
    for (const ym of yms) {
      const idx = indexByYm.get(ym);
      if (idx !== undefined && Number.isFinite(series[idx])) {
        vals.push(series[idx]);
      }
      const o = manifest.oni?.[ym];
      if (typeof o === 'number' && Number.isFinite(o)) onis.push(o);
    }
    // Require all months in the requested window so partial seasons don't skew averages
    if (vals.length < yms.length) continue;
    const meanVal = vals.reduce((s, v) => s + v, 0) / vals.length;
    const meanOni = onis.length > 0 ? onis.reduce((s, v) => s + v, 0) / onis.length : null;
    const ensoPhase: YearBarPoint['ensoPhase'] =
      meanOni !== null && meanOni >= 0.5
        ? 'el_nino'
        : meanOni !== null && meanOni <= -0.5
          ? 'la_nina'
          : 'neutral';
    allPoints.push({ year: y, value: meanVal, oni: meanOni, ensoPhase });
  }

  const points = allPoints.slice(-windowYears);
  if (points.length === 0) {
    return { points: [], min: null, max: null, mean: null, trendPerDecade: null };
  }

  let min = points[0];
  let max = points[0];
  let sum = 0;
  for (const p of points) {
    if (p.value < min.value) min = p;
    if (p.value > max.value) max = p;
    sum += p.value;
  }
  const mean = sum / points.length;

  let trendPerDecade: number | null = null;
  if (points.length >= 5) {
    const n = points.length;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (const p of points) {
      sx += p.year;
      sy += p.value;
      sxx += p.year * p.year;
      sxy += p.year * p.value;
    }
    const denom = n * sxx - sx * sx;
    if (denom > 0) {
      const slopePerYear = (n * sxy - sx * sy) / denom;
      trendPerDecade = slopePerYear * 10;
    }
  }

  return { points, min, max, mean, trendPerDecade };
}

export async function fetchHistoryMonthGrid(
  baseUrl: string,
  manifest: HistoryManifest,
  variable: SeasonVar,
  ym: string,
  cache: Map<string, Float32Array>,
  signal?: AbortSignal,
): Promise<Float32Array | null> {
  const key = `hist:${variable}:${ym}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const url = `${baseUrl}/history/era5/${variable}/${ym}.i16.gz`;
  try {
    const raw = await fetchBinary(url, signal);
    const [values] = decodeField(raw, manifest.grid, { scale: manifest.scales[variable], offset: 0, vector: false });
    cache.set(key, values);
    return values;
  } catch {
    return null;
  }
}

async function fetchMonthsBounded(
  baseUrl: string,
  manifest: HistoryManifest,
  variable: SeasonVar,
  yms: string[],
  cache: Map<string, Float32Array>,
  signal?: AbortSignal,
  concurrency = 8,
): Promise<Float32Array[]> {
  const results: Array<Float32Array | null> = new Array(yms.length).fill(null);
  let cursor = 0;
  const worker = async () => {
    while (cursor < yms.length) {
      if (signal?.aborted) return;
      const idx = cursor;
      cursor += 1;
      results[idx] = await fetchHistoryMonthGrid(baseUrl, manifest, variable, yms[idx], cache, signal);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, yms.length) }, () => worker()));
  return results.filter((g): g is Float32Array => g !== null);
}

export function averageGrids(grids: Float32Array[]): Float32Array | null {
  if (grids.length === 0) return null;
  const n = grids[0].length;
  const out = new Float32Array(n);
  const counts = new Uint16Array(n);
  for (const g of grids) {
    for (let i = 0; i < n; i += 1) {
      const v = g[i];
      if (Number.isFinite(v)) {
        out[i] += v;
        counts[i] += 1;
      }
    }
  }
  for (let i = 0; i < n; i += 1) {
    out[i] = counts[i] > 0 ? out[i] / counts[i] : NaN;
  }
  return out;
}

export function diffGrids(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i += 1) {
    out[i] = Number.isFinite(a[i]) && Number.isFinite(b[i]) ? a[i] - b[i] : NaN;
  }
  return out;
}

export function availableYearsForWindow(manifest: HistoryManifest, startMonth: number, span: HistorySpan): number[] {
  const set = new Set(manifest.months);
  const years: number[] = [];
  for (let y = manifest.startYear; y <= manifest.endYear; y += 1) {
    const yms = monthsForYearWindow(y, startMonth, span);
    if (yms.every((ym) => set.has(ym))) years.push(y);
  }
  return years;
}

export async function computeHistoryMapGrid(
  baseUrl: string,
  manifest: HistoryManifest,
  variable: SeasonVar,
  state: HistoryViewState,
  cache: Map<string, Float32Array>,
  signal?: AbortSignal,
  analogYears?: number[],
): Promise<Float32Array | null> {
  const availYears = availableYearsForWindow(manifest, state.month, state.span);
  if (availYears.length === 0) return null;

  if (state.mode === 'analog') {
    const picked = (analogYears ?? []).filter((y) => availYears.includes(y));
    const useYears = picked.length > 0 ? picked : availYears.slice(-5);
    const allYms = useYears.flatMap((y) => monthsForYearWindow(y, state.month, state.span));
    const grids = await fetchMonthsBounded(baseUrl, manifest, variable, allYms, cache, signal);
    return averageGrids(grids);
  }

  if (state.mode === 'single') {
    const y = availYears.includes(state.year) ? state.year : availYears[availYears.length - 1];
    const yms = monthsForYearWindow(y, state.month, state.span);
    const grids = await fetchMonthsBounded(baseUrl, manifest, variable, yms, cache, signal);
    return averageGrids(grids);
  }

  if (state.mode === 'diff') {
    const yA = availYears.includes(state.year) ? state.year : availYears[availYears.length - 1];
    const yB = availYears.includes(state.compareYear) ? state.compareYear : availYears[0];
    const ymsA = monthsForYearWindow(yA, state.month, state.span);
    const ymsB = monthsForYearWindow(yB, state.month, state.span);
    const [gridsA, gridsB] = await Promise.all([
      fetchMonthsBounded(baseUrl, manifest, variable, ymsA, cache, signal),
      fetchMonthsBounded(baseUrl, manifest, variable, ymsB, cache, signal),
    ]);
    const avgA = averageGrids(gridsA);
    const avgB = averageGrids(gridsB);
    return avgA && avgB ? diffGrids(avgA, avgB) : null;
  }

  // 'avg': average of the last X available years
  const recentYears = availYears.slice(-state.windowYears);
  const allYms = recentYears.flatMap((y) => monthsForYearWindow(y, state.month, state.span));
  const grids = await fetchMonthsBounded(baseUrl, manifest, variable, allYms, cache, signal);
  return averageGrids(grids);
}
