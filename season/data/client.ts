import { decodeField, MISSING } from '../../src/weather/fieldData';
import { placeCell } from '../../src/weather/place';
import type { WeatherGrid } from '../../src/weather/types';
import type { SeasonVar } from '../types';

export interface LongrangePeriodMeta {
  id: string;
  start: string;
  end: string;
  label?: string;
}

export interface LongrangeChannel {
  var: SeasonVar;
  kind: 'pBelow' | 'pAbove' | 'anom';
  scale: number;
}

export interface LongrangeManifest {
  format: number;
  model: string;
  label?: string;
  run: string;
  initTime: string;
  members: number;
  calibration: string;
  grid: WeatherGrid;
  mapScale: number;
  periods: LongrangePeriodMeta[];
  vars: SeasonVar[];
  points: {
    block: number;
    rows: number;
    cols: number;
    channels: LongrangeChannel[];
  };
}

export interface LoadedRun {
  baseUrl: string;
  manifest: LongrangeManifest;
}

export interface EnsoPlumePoint {
  lead: number;
  ym: string;
  label: string;
  mean: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  n: number;
}

export interface EnsoPlumeData {
  source: string;
  initTime: string;
  points: EnsoPlumePoint[];
}

export interface TercileOutlook {
  pBelow: number;
  pNear: number;
  pAbove: number;
  /** °C for temp, % of usual for precip */
  anom: number;
}

export type PlacePeriodOutlooks = Record<string, Record<SeasonVar, TercileOutlook>>;

export type TercileCategory = 'above' | 'below' | 'near' | 'equal';

export interface TercileSummary {
  category: TercileCategory;
  /** Probability of the leading category, rounded to nearest 5% (e.g. 60). */
  prob: number;
  anom: number;
}

const PROB_THRESHOLD = 40;

/** Parse `VITE_SEASON_DATA_URLS` (`s2s=https://...,seasonal=https://...`) with `/data` dev fallback. */
export function dataBaseUrl(dataset: 's2s' | 'seasonal' | 'c3s' | 'signals' | 'climate' | 'history'): string {
  const raw = (import.meta.env.VITE_SEASON_DATA_URLS as string | undefined) || '';
  for (const part of raw.split(',')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === dataset) {
      return part.slice(eq + 1).trim().replace(/\/+$/, '');
    }
  }
  return '/data';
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

export async function fetchLongrangeManifest(
  dataset: 's2s' | 'seasonal' | 'c3s',
  model: string,
  signal?: AbortSignal,
): Promise<{ baseUrl: string; manifest: LongrangeManifest } | null> {
  const baseUrl = dataBaseUrl(dataset);
  try {
    const latestRes = await fetch(`${baseUrl}/longrange/${model}/latest.json`, { signal });
    if (!latestRes.ok) return null;
    const latest = (await latestRes.json()) as { manifest?: string };
    if (!latest.manifest) return null;
    const manRes = await fetch(`${baseUrl}/${latest.manifest}`, { signal });
    if (!manRes.ok) return null;
    const manifest = (await manRes.json()) as LongrangeManifest;
    return { baseUrl, manifest };
  } catch {
    return null;
  }
}

export async function fetchLongrangeField(
  baseUrl: string,
  manifest: LongrangeManifest,
  variable: SeasonVar,
  periodId: string,
  signal?: AbortSignal,
): Promise<Float32Array> {
  const url = `${baseUrl}/longrange/${manifest.model}/${manifest.run}/${variable}/${periodId}.i16.gz`;
  const raw = await fetchBinary(url, signal);
  const [values] = decodeField(raw, manifest.grid, { scale: manifest.mapScale, offset: 0, vector: false });
  return values;
}

/** Decode a single location's outlooks across all periods from a point-block buffer. */
export function decodeLongrangePointBlock(
  raw: ArrayBuffer,
  manifest: LongrangeManifest,
  row: number,
  col: number,
  fr: number,
  fc: number,
): PlacePeriodOutlooks {
  const { block, channels } = manifest.points;
  const size = block + 1;
  const nt = manifest.periods.length;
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

  const seriesByKey = new Map<string, number[]>();
  for (const ch of channels) {
    seriesByKey.set(`${ch.var}:${ch.kind}`, sampleChannel(ch.scale));
  }

  const result: PlacePeriodOutlooks = {};
  for (let i = 0; i < nt; i += 1) {
    const pid = manifest.periods[i].id;
    const entry = {} as Record<SeasonVar, TercileOutlook>;
    for (const v of manifest.vars) {
      const pbRaw = seriesByKey.get(`${v}:pBelow`)?.[i] ?? 33;
      const paRaw = seriesByKey.get(`${v}:pAbove`)?.[i] ?? 33;
      const anom = seriesByKey.get(`${v}:anom`)?.[i] ?? 0;
      const pBelow = Math.max(0, Math.min(100, Math.round(pbRaw)));
      let pAbove = Math.max(0, Math.min(100, Math.round(paRaw)));
      if (pBelow + pAbove > 100) pAbove = 100 - pBelow;
      entry[v] = { pBelow, pAbove, pNear: 100 - pBelow - pAbove, anom };
    }
    result[pid] = entry;
  }
  return result;
}

export async function fetchPlaceOutlook(
  baseUrl: string,
  manifest: LongrangeManifest,
  lon: number,
  lat: number,
  signal?: AbortSignal,
): Promise<PlacePeriodOutlooks | null> {
  const cell = placeCell(manifest.grid, manifest.points.block, lon, lat);
  if (!cell) return null;
  const url = `${baseUrl}/longrange/${manifest.model}/${manifest.run}/${cell.path}`;
  try {
    const raw = await fetchBinary(url, signal);
    return decodeLongrangePointBlock(raw, manifest, cell.row, cell.col, cell.fr, cell.fc);
  } catch {
    return null;
  }
}

export function summarizeTercile(outlook: TercileOutlook): TercileSummary {
  const { pBelow, pNear, pAbove, anom } = outlook;
  const round5 = (p: number) => Math.round(p / 5) * 5;
  if (pAbove >= PROB_THRESHOLD && pAbove >= pBelow && pAbove >= pNear) {
    return { category: 'above', prob: round5(pAbove), anom };
  }
  if (pBelow >= PROB_THRESHOLD && pBelow > pAbove && pBelow >= pNear) {
    return { category: 'below', prob: round5(pBelow), anom };
  }
  if (pNear >= PROB_THRESHOLD && pNear > pAbove && pNear > pBelow) {
    return { category: 'near', prob: round5(pNear), anom };
  }
  return { category: 'equal', prob: round5(Math.max(pBelow, pNear, pAbove)), anom };
}

/** Pick the best loaded run covering `periodId`: GEFS (s2s) -> C3S (multi-model) -> CFSv2. */
export function pickRunForPeriod(
  periodId: string,
  runs: { s2s: LoadedRun | null; c3s: LoadedRun | null; cfs: LoadedRun | null },
): LoadedRun | null {
  for (const run of [runs.s2s, runs.c3s, runs.cfs]) {
    if (run && run.manifest.periods.some((p) => p.id === periodId)) return run;
  }
  return null;
}

export async function fetchEnsoPlume(signal?: AbortSignal): Promise<EnsoPlumeData | null> {
  const candidates = Array.from(new Set([dataBaseUrl('signals'), dataBaseUrl('seasonal')]));
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}/signals/enso_plume.json`, { signal });
      if (!res.ok) continue;
      const data = (await res.json()) as EnsoPlumeData;
      if (Array.isArray(data.points) && data.points.length > 0) return data;
    } catch {
      // try next host
    }
  }
  return null;
}

/** Rounded anomaly string for the place card (never shown on the map). */
export function formatAnomaly(variable: SeasonVar, anom: number, tempUnit: 'F' | 'C'): string {
  if (variable === 'temp') {
    const val = tempUnit === 'F' ? Math.round(anom * 1.8) : Math.round(anom);
    if (val === 0) return `±0 °${tempUnit}`;
    return `${val > 0 ? '+' : ''}${val} °${tempUnit}`;
  }
  const pct = Math.round(anom / 10) * 10;
  if (pct === 0) return '±0%';
  return `${pct > 0 ? '+' : ''}${pct}%`;
}
