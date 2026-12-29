import { decodeField } from './fieldData';
import type { DecodedField, LatestRunRef, WeatherManifest } from './types';
import { calcHumidity } from './units';

export const DATA_BASE = (import.meta.env.VITE_DATA_BASE_URL || '/data').replace(/\/+$/, '');

function parseModelDataBases(raw?: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!raw) return map;
  for (const part of raw.split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    const url = part.slice(eq + 1).trim().replace(/\/+$/, '');
    if (key && url) map[key] = url;
  }
  return map;
}

const MODEL_DATA_BASES = parseModelDataBases(import.meta.env.VITE_DATA_BASE_URLS);

export function dataBaseForModel(model: string): string {
  return MODEL_DATA_BASES[model.toLowerCase()] || DATA_BASE;
}

/** Decoded grids are large (HRRR: ~7.6 MB scalar, ~15 MB wind), so the cache is bounded by bytes, not entries. */
const MAX_CACHE_BYTES = 128 * 1024 * 1024;
const MANIFEST_TTL_MS = 15 * 60 * 1000;
const fieldCache = new Map<string, DecodedField>();
let fieldCacheBytes = 0;
const manifestCache = new Map<string, { fetchedAt: number; manifest: WeatherManifest }>();
const fieldInFlight = new Map<string, Promise<DecodedField | null>>();
const manifestInFlight = new Map<string, Promise<WeatherManifest>>();

function fieldBytes(f: DecodedField): number {
  return f.fields.reduce((sum, a) => sum + a.byteLength, 0);
}

function dropCached(key: string): void {
  const old = fieldCache.get(key);
  if (!old) return;
  fieldCache.delete(key);
  fieldCacheBytes -= fieldBytes(old);
}

function putCache(key: string, val: DecodedField): void {
  dropCached(key);
  fieldCache.set(key, val);
  fieldCacheBytes += fieldBytes(val);
  while (fieldCacheBytes > MAX_CACHE_BYTES && fieldCache.size > 1) {
    dropCached(fieldCache.keys().next().value!);
  }
}

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buf);
  // Gzip magic header 0x1f 0x8b (happens when static host doesn't set Content-Encoding: gzip)
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer();
  }
  return buf;
}

/** Lists the layers that aren't published because fetchField() works them out from others. */
export function addDerivedLayers(m: WeatherManifest): void {
  const { temp2m, dew2m } = m.hours;
  if (temp2m && dew2m) {
    m.layers.rh = { title: 'Relative humidity (2 m)', unit: '%', scale: 1, derived: 'humidity' };
    m.hours.rh = temp2m.filter((h) => dew2m.includes(h));
  }
  for (const kind of ['rain', 'snow']) {
    const total = `${kind}total`;
    const published = m.hours[total] ?? [];
    for (const hours of [3, 24]) {
      const ends = published.filter((h) => published.includes(h - hours));
      if (!ends.length) continue;
      m.layers[`${kind}${hours}`] = { ...m.layers[total], derived: { total, hours } };
      m.hours[`${kind}${hours}`] = ends;
    }
  }
}

/** Cloudflare can take a few minutes to have every file of a new run everywhere, counted from when the run was made. */
const SPREADING_MS = 15 * 60 * 1000;
/** Short waits while something is loading, before doing without the file. */
const QUICK_RETRY_MS = [1000, 2000];
/** After that, the time until the next try in the background. */
const SLOW_RETRY_MS = 20 * 1000;

let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
const retryWatchers = new Set<() => void>();

export const fileRetries = () => retries;

export function watchFileRetries(onRetry: () => void): () => void {
  retryWatchers.add(onRetry);
  return () => retryWatchers.delete(onRetry);
}

function retryLater(): void {
  retryTimer ??= setTimeout(() => {
    retryTimer = null;
    retries += 1;
    for (const onRetry of retryWatchers) onRetry();
  }, SLOW_RETRY_MS);
}

/** Whether files missing from a run may still arrive. In an older run they are gone: a newer one has replaced it. */
export function stillSpreading(manifest: WeatherManifest, nowMs = Date.now()): boolean {
  return nowMs - Date.parse(manifest.updated ?? '') < SPREADING_MS;
}

/** fetch() that tries again after a server error, and after a 404 where the file `mayAppear`. */
async function fetchPatiently(url: string, mayAppear: boolean, signal?: AbortSignal): Promise<Response> {
  for (const wait of QUICK_RETRY_MS) {
    const res = await fetch(url, { signal });
    if (res.ok || (res.status < 500 && !(res.status === 404 && mayAppear))) return res;
    await new Promise((done) => setTimeout(done, wait));
    signal?.throwIfAborted();
  }
  return fetch(url, { signal });
}

export async function fetchManifest(
  model: string,
  signal?: AbortSignal,
  forceRefresh = false,
): Promise<WeatherManifest> {
  const cached = manifestCache.get(model);
  if (cached && !forceRefresh && Date.now() - cached.fetchedAt < MANIFEST_TTL_MS) {
    return cached.manifest;
  }
  if (!signal && !forceRefresh) {
    const existing = manifestInFlight.get(model);
    if (existing) return existing;
  }
  const run = (async (): Promise<WeatherManifest> => {
    const base = dataBaseForModel(model);
    const latestRes = await fetch(`${base}/forecast/${model}/latest.json`, {
      // Left out otherwise: Workers (notify/) don't know the value 'default'
      ...((forceRefresh || cached) && { cache: 'no-cache' as const }),
      signal,
    });
    if (!latestRes.ok) throw new Error(`Model ${model.toUpperCase()} unavailable (${latestRes.status})`);
    const latest = (await latestRes.json()) as LatestRunRef;
    if (cached && cached.manifest.dir === latest.dir) {
      manifestCache.set(model, { fetchedAt: Date.now(), manifest: cached.manifest });
      return cached.manifest;
    }
    const manRes = await fetchPatiently(`${base}/forecast/${model}/${latest.dir}/manifest.json`, true, signal);
    if (!manRes.ok) throw new Error(`Manifest for ${model.toUpperCase()} unavailable (${manRes.status})`);
    const manifest = (await manRes.json()) as WeatherManifest;
    manifest.dir = latest.dir;
    addDerivedLayers(manifest);
    manifestCache.set(model, { fetchedAt: Date.now(), manifest });
    return manifest;
  })();
  if (!signal && !forceRefresh) {
    manifestInFlight.set(model, run);
    const done = () => manifestInFlight.delete(model);
    run.then(done, done);
  }
  return run;
}

const runFileUrl = (manifest: WeatherManifest, path: string) =>
  `${dataBaseForModel(manifest.model)}/forecast/${manifest.model}/${manifest.dir}/${path}`;

/** Download and unpack one file of a run; null when the host doesn't have it (usually a newer run replaced this one). */
export async function fetchRunFile(
  manifest: WeatherManifest,
  path: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer | null> {
  const res = await fetch(runFileUrl(manifest, path), { signal });
  return res.ok ? gunzipIfNeeded(await res.arrayBuffer()) : null;
}

/** fetchRunFile() for the app: waits a little for files of a new run, and tells watchFileRetries() when to ask again. */
export async function awaitRunFile(
  manifest: WeatherManifest,
  path: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer | null> {
  const res = await fetchPatiently(runFileUrl(manifest, path), stillSpreading(manifest), signal);
  if (res.ok) return gunzipIfNeeded(await res.arrayBuffer());
  if (stillSpreading(manifest)) retryLater();
  return null;
}

function fieldKey(manifest: WeatherManifest, layer: string, hour: number, half: boolean): string {
  return `${manifest.model}:${manifest.dir}:${half && manifest.half ? 'half/' : ''}${layer}:${hour}`;
}

export function isFieldCached(manifest: WeatherManifest, layer: string, hour: number, half: boolean): boolean {
  return fieldCache.has(fieldKey(manifest, layer, hour, half));
}

/** One hour of a layer. `half` asks for the half-resolution version, where the run has one. */
export async function fetchField(
  manifest: WeatherManifest,
  layer: string,
  hour: number,
  signal?: AbortSignal,
  half = false,
): Promise<DecodedField | null> {
  const spec = manifest.layers[layer];
  if (!spec) return null;
  const avail = manifest.hours[layer];
  if (avail && !avail.includes(hour)) return null;
  const halfGrid = half ? manifest.half?.grid : undefined;
  const grid = halfGrid ?? manifest.grid;
  const key = fieldKey(manifest, layer, hour, half);
  const hit = fieldCache.get(key);
  if (hit) {
    // Re-insert so eviction is least-recently-used
    fieldCache.delete(key);
    fieldCache.set(key, hit);
    return hit;
  }
  // Join a running prefetch instead of downloading the same grid twice
  const existing = fieldInFlight.get(key);
  if (existing) return existing;

  const run = (async (): Promise<DecodedField | null> => {
    if (spec.derived) {
      const load = (id: string, h: number) => fetchField(manifest, id, h, signal, half);
      const { derived } = spec;
      const [a, b] = await Promise.all(
        derived === 'humidity'
          ? [load('temp2m', hour), load('dew2m', hour)]
          : [load(derived.total, hour), load(derived.total, hour - derived.hours)],
      );
      if (!a || !b) return null;
      const combine = derived === 'humidity' ? calcHumidity : (end: number, start: number) => Math.max(0, end - start);
      const other = b.fields[0];
      const field = { grid, fields: [a.fields[0].map((v, i) => combine(v, other[i]))] };
      putCache(key, field);
      return field;
    }
    const hh = String(hour).padStart(3, '0');
    const raw = await awaitRunFile(manifest, `${halfGrid ? 'half/' : ''}${layer}/${hh}.i16.gz`, signal);
    if (!raw) return null;
    const decoded: DecodedField = {
      grid,
      fields: decodeField(raw, grid, spec),
      categorical: Boolean(spec.categorical),
    };
    putCache(key, decoded);
    return decoded;
  })();
  if (!signal) {
    fieldInFlight.set(key, run);
    const done = () => fieldInFlight.delete(key);
    run.then(done, done);
  }
  return run;
}
