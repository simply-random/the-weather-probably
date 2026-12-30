import { decodeField, sampleField } from '../../src/weather/fieldData';
import type { WeatherGrid } from '../../src/weather/types';
import { DECADES, SCENARIOS, type ClimateDecade, type ClimateMapLayer, type ClimateScenario } from '../types';

export interface ClimateLayerSpec {
  scale: number;
  offset: number;
  unit: string;
}

export interface ClimateManifest {
  format: number;
  generatedAt: string;
  synthetic?: boolean;
  source: string;
  baseline: string;
  models: string[];
  scenarios: ClimateScenario[];
  decades: ClimateDecade[];
  grid: WeatherGrid;
  layers: Record<string, ClimateLayerSpec>;
  globalWarming: Record<ClimateScenario, Record<string, number>>;
}

export interface HistoryStripesData {
  format: number;
  baseline: string;
  source: string;
  years: number[];
  globalAnom: number[];
  projectedGlobal: Record<ClimateScenario, Record<string, number>>;
}

export interface BaselineGrids {
  grid: WeatherGrid;
  temp: Float32Array;
  summer: Float32Array;
  winter: Float32Array;
  precip: Float32Array;
  hot_days: Float32Array;
  frost_days: Float32Array;
}

export interface PlaceDecadePoint {
  decade: ClimateDecade;
  tempAnom: number;
  summerAnom: number;
  winterAnom: number;
  precipPct: number;
  hotDaysDiff: number;
  frostDaysDiff: number;
  dryDaysDiff: number;
  spread: number;
}

export interface PlaceClimateSummary {
  lat: number;
  lon: number;
  baselineTemp: number;
  baselineSummer: number;
  baselineWinter: number;
  baselinePrecip: number;
  baselineHotDays: number;
  baselineFrostDays: number;
  active: PlaceDecadePoint;
  trajectory: Record<ClimateScenario, PlaceDecadePoint[]>;
}

const DEFAULT_BASE_URL = '/data';

function climateBaseUrl(): string {
  const envUrl = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_CLIMATE_DATA_URL;
  return (envUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    writer.write(bytes).catch(() => {});
    writer.close().catch(() => {});
    return new Response(ds.readable).arrayBuffer();
  }
  return buf;
}

const manifestCache = new Map<string, Promise<ClimateManifest>>();
const stripesCache = new Map<string, Promise<HistoryStripesData>>();
const fieldCache = new Map<string, Promise<Float32Array>>();
let baselinePromise: Promise<BaselineGrids> | null = null;

export function fetchClimateManifest(): Promise<ClimateManifest> {
  const url = `${climateBaseUrl()}/projections/manifest.json`;
  const hit = manifestCache.get(url);
  if (hit) return hit;
  const p = fetch(url).then(async (res) => {
    if (!res.ok) throw new Error(`Climate manifest HTTP ${res.status}`);
    return (await res.json()) as ClimateManifest;
  });
  manifestCache.set(url, p);
  p.catch(() => manifestCache.delete(url));
  return p;
}

export function fetchHistoryStripes(): Promise<HistoryStripesData> {
  const url = `${climateBaseUrl()}/projections/history_stripes.json`;
  const hit = stripesCache.get(url);
  if (hit) return hit;
  const p = fetch(url).then(async (res) => {
    if (!res.ok) throw new Error(`History stripes HTTP ${res.status}`);
    return (await res.json()) as HistoryStripesData;
  });
  stripesCache.set(url, p);
  p.catch(() => stripesCache.delete(url));
  return p;
}

async function fetchDecodedGrid(relPath: string, specKey: string, manifest: ClimateManifest): Promise<Float32Array> {
  const url = `${climateBaseUrl()}/projections/${relPath}`;
  const hit = fieldCache.get(url);
  if (hit) return hit;
  const spec = manifest.layers[specKey];
  if (!spec) throw new Error(`Unknown climate layer spec: ${specKey}`);
  const p = fetch(url).then(async (res) => {
    if (!res.ok) throw new Error(`Climate grid HTTP ${res.status} (${relPath})`);
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [arr] = decodeField(raw, manifest.grid, { scale: spec.scale, offset: spec.offset, vector: false });
    return arr;
  });
  fieldCache.set(url, p);
  p.catch(() => fieldCache.delete(url));
  return p;
}

export function fetchBaselineGrids(manifest: ClimateManifest): Promise<BaselineGrids> {
  if (baselinePromise) return baselinePromise;
  baselinePromise = Promise.all([
    fetchDecodedGrid('baseline/temp.i16.gz', 'baseline_temp', manifest),
    fetchDecodedGrid('baseline/summer.i16.gz', 'baseline_summer', manifest),
    fetchDecodedGrid('baseline/winter.i16.gz', 'baseline_winter', manifest),
    fetchDecodedGrid('baseline/precip.i16.gz', 'baseline_precip', manifest),
    fetchDecodedGrid('baseline/hot_days.i16.gz', 'baseline_hot_days', manifest),
    fetchDecodedGrid('baseline/frost_days.i16.gz', 'baseline_frost_days', manifest),
  ]).then(([temp, summer, winter, precip, hot_days, frost_days]) => ({
    grid: manifest.grid,
    temp,
    summer,
    winter,
    precip,
    hot_days,
    frost_days,
  }));
  baselinePromise.catch(() => {
    baselinePromise = null;
  });
  return baselinePromise;
}

export function fetchClimateField(
  manifest: ClimateManifest,
  scenario: ClimateScenario,
  decade: ClimateDecade,
  layer: ClimateMapLayer | 'spread',
): Promise<Float32Array> {
  return fetchDecodedGrid(`${scenario}/${decade}/${layer}.i16.gz`, layer, manifest);
}

/**
 * Sample all baseline & projected metrics for a specific coordinate across both scenarios and all decades.
 */
export async function fetchPlaceClimate(
  manifest: ClimateManifest,
  baseline: BaselineGrids,
  scenario: ClimateScenario,
  decade: ClimateDecade,
  lat: number,
  lon: number,
): Promise<PlaceClimateSummary> {
  const g = manifest.grid;
  const sample = (arr: Float32Array) => sampleField(arr, g, lon, lat);

  // Load temp_anom + spread for all decades/scenarios for the full trajectory chart
  const trajEntries = await Promise.all(
    SCENARIOS.map(async (sc) => {
      const pts = await Promise.all(
        DECADES.map(async (dec) => {
          const [tArr, spArr] = await Promise.all([
            fetchClimateField(manifest, sc, dec, 'temp_anom'),
            fetchClimateField(manifest, sc, dec, 'spread'),
          ]);
          return {
            decade: dec,
            tempAnom: sample(tArr),
            summerAnom: NaN,
            winterAnom: NaN,
            precipPct: NaN,
            hotDaysDiff: NaN,
            frostDaysDiff: NaN,
            dryDaysDiff: NaN,
            spread: sample(spArr),
          } satisfies PlaceDecadePoint;
        }),
      );
      return [sc, pts] as const;
    }),
  );

  // Load all detailed layers for the active (scenario, decade)
  const [tArr, sArr, wArr, pArr, hArr, fArr, dArr, spArr] = await Promise.all([
    fetchClimateField(manifest, scenario, decade, 'temp_anom'),
    fetchClimateField(manifest, scenario, decade, 'summer_anom'),
    fetchClimateField(manifest, scenario, decade, 'winter_anom'),
    fetchClimateField(manifest, scenario, decade, 'precip_pct'),
    fetchClimateField(manifest, scenario, decade, 'hot_days'),
    fetchClimateField(manifest, scenario, decade, 'frost_days'),
    fetchClimateField(manifest, scenario, decade, 'dry_days'),
    fetchClimateField(manifest, scenario, decade, 'spread'),
  ]);

  const active: PlaceDecadePoint = {
    decade,
    tempAnom: sample(tArr),
    summerAnom: sample(sArr),
    winterAnom: sample(wArr),
    precipPct: sample(pArr),
    hotDaysDiff: sample(hArr),
    frostDaysDiff: sample(fArr),
    dryDaysDiff: sample(dArr),
    spread: sample(spArr),
  };

  const trajectory = Object.fromEntries(trajEntries) as Record<ClimateScenario, PlaceDecadePoint[]>;

  return {
    lat,
    lon,
    baselineTemp: sample(baseline.temp),
    baselineSummer: sample(baseline.summer),
    baselineWinter: sample(baseline.winter),
    baselinePrecip: sample(baseline.precip),
    baselineHotDays: sample(baseline.hot_days),
    baselineFrostDays: sample(baseline.frost_days),
    active,
    trajectory,
  };
}
