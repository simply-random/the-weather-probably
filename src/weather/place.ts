import { awaitRunFile, fetchManifest } from './client';
import { MISSING, gridIndex, isGlobalGrid, validTime, windFrom } from './fieldData';
import type { PointForecastHourly } from './pointForecast';
import type { WeatherGrid, WeatherManifest } from './types';

export interface PlaceForecast {
  hourly: PointForecastHourly[];
  /** The run that reaches furthest, for the daily summary. */
  long: { model: string; hourly: PointForecastHourly[] };
  /** Names of the models behind `hourly` (up to `extension`) and behind the daily summary. */
  model: string;
  dailyModel: string;
  /** The run `hourly` comes from, for display. */
  source: string;
  /** Set when another run continues `hourly` where the first one ends. */
  extension: { fromMs: number; source: string } | null;
  dailySource: string;
  /** A run that covers the place couldn't be read: a newer one may have replaced it, or its files are still arriving. */
  missed: boolean;
}

/** Models whose precipitation is the mean rate since the previous step; the others give the rate at that moment. */
export const MEAN_PRECIP_MODELS = new Set(['ecmwf', 'aifs', 'nbm', 'icon']);

/** Runs that reach this far (hours) don't need another to go on where they end. */
const LONG_RUN_H = 240;

export function modelRunLabel(m: WeatherManifest): string {
  return `${m.title} ${m.dir.slice(8, 10)}Z`;
}

export interface PlaceCell {
  path: string;
  /** Top-left cell of the interpolation square inside the file, and the position within that square. */
  row: number;
  col: number;
  fr: number;
  fc: number;
}

/** Which place file covers a location, and where in it to look; null outside the grid. Mirrors sampleField(). */
export function placeCell(grid: WeatherGrid, block: number, lon: number, lat: number): PlaceCell | null {
  const [r, c] = gridIndex(grid, lon, lat);
  const wraps = isGlobalGrid(grid);
  if (!(r >= 0 && r <= grid.ny - 1)) return null;
  if (!wraps && !(c >= 0 && c <= grid.nx - 1)) return null;
  const r0 = Math.min(Math.floor(r), grid.ny - 2);
  const c0 = wraps ? Math.floor(c) % grid.nx : Math.min(Math.floor(c), grid.nx - 2);
  const br = Math.floor(r0 / block);
  const bc = Math.floor(c0 / block);
  return {
    path: `points/${br}_${bc}.i16.gz`,
    row: r0 - br * block,
    col: c0 - bc * block,
    fr: r - r0,
    fc: wraps ? c - Math.floor(c) : c - c0,
  };
}

/** Values by layer, then by forecast hour: one number, or two for vectors. */
export type PlaceLayers = Map<string, Map<number, number[]>>;

/**
 * Decode one location from a place file: per layer (and per vector component), one (block + 1)² square per hour, each
 * row stored as 16-bit differences that wrap around. `sample` makes one value of a square; `nearest` is set for codes,
 * which can't be averaged.
 */
export function decodeBlock(
  raw: ArrayBuffer,
  m: WeatherManifest,
  sample: (at: (row: number, col: number) => number, nearest: boolean) => number,
): PlaceLayers {
  const { block, layers } = m.points!;
  const size = block + 1;
  const q = new Uint16Array(raw);
  let pos = 0;

  const readSeries = (count: number, nearest: boolean, scale: number, offset: number): number[] => {
    const series: number[] = [];
    for (let h = 0; h < count; h += 1) {
      const at = (r: number, c: number): number => {
        let acc = 0;
        for (let k = 0; k <= c; k += 1) acc += q[pos + r * size + k];
        const v = (acc << 16) >> 16;
        return v === MISSING ? NaN : v * scale + offset;
      };
      series.push(sample(at, nearest));
      pos += size * size;
    }
    return series;
  };

  const byLayer: PlaceLayers = new Map();
  for (const id of layers) {
    const spec = m.layers[id];
    const hours = m.hours[id];
    const comps = Array.from({ length: spec.vector ? 2 : 1 }, () =>
      readSeries(hours.length, Boolean(spec.categorical), spec.scale, spec.offset ?? 0),
    );
    byLayer.set(id, new Map(hours.map((h, i) => [h, comps.map((s) => s[i])])));
  }
  if (pos !== q.length) throw new Error('Place file does not match its manifest');
  return byLayer;
}

/** The values at a cell's position within its interpolation square. */
export function decodeCell(raw: ArrayBuffer, m: WeatherManifest, { row, col, fr, fc }: PlaceCell): PlaceLayers {
  return decodeBlock(raw, m, (at, nearest) =>
    nearest
      ? at(row + Math.round(fr), col + Math.round(fc))
      : (at(row, col) * (1 - fc) + at(row, col + 1) * fc) * (1 - fr) +
        (at(row + 1, col) * (1 - fc) + at(row + 1, col + 1) * fc) * fr,
  );
}

export function decodePlace(raw: ArrayBuffer, m: WeatherManifest, cell: PlaceCell): PointForecastHourly[] {
  const byLayer = decodeCell(raw, m, cell);
  return m.steps.map((h) => {
    const at = (id: string) => byLayer.get(id)?.get(h)?.[0] ?? NaN;
    const [u, v] = byLayer.get('wind10m')?.get(h) ?? [NaN, NaN];
    return {
      t: validTime(m.dir, h),
      temp: at('temp2m'),
      feels: at('feels'),
      dew: at('dew2m'),
      precip: at('precip'),
      windSpeed: Math.hypot(u, v),
      windDir: windFrom(u, v),
      gust: at('gust'),
      pressure: at('pressure'),
      cloud: at('cloud'),
      solar: at('solar'),
      wx: at('wx'),
      radar: at('radar'),
    };
  });
}

const MAX_CACHED_FILES = 12;
const fileCache = new Map<string, Promise<ArrayBuffer>>();

/** Shared by everything that shows the same place, so each file is downloaded once. */
export function placeFile(m: WeatherManifest, path: string): Promise<ArrayBuffer> {
  const key = `${m.model}:${m.dir}:${path}`;
  const hit = fileCache.get(key);
  if (hit) return hit;
  const file = awaitRunFile(m, path).then((raw) => {
    if (!raw) throw new Error('Place file missing');
    return raw;
  });
  fileCache.set(key, file);
  file.catch(() => fileCache.delete(key));
  if (fileCache.size > MAX_CACHED_FILES) fileCache.delete(fileCache.keys().next().value!);
  return file;
}

/** Every layer in the place files of a run at a location; null when the run has none or doesn't cover the location. */
export async function fetchPlaceLayers(m: WeatherManifest, lon: number, lat: number): Promise<PlaceLayers | null> {
  const cell = m.points ? placeCell(m.grid, m.points.block, lon, lat) : null;
  return cell && decodeCell(await placeFile(m, cell.path), m, cell);
}

/** Every hour of one run at a location; null when the run has no place files or doesn't cover the location. */
export async function fetchPlaceHourly(
  m: WeatherManifest,
  lon: number,
  lat: number,
): Promise<PointForecastHourly[] | null> {
  const cell = m.points ? placeCell(m.grid, m.points.block, lon, lat) : null;
  return cell && decodePlace(await placeFile(m, cell.path), m, cell);
}

/**
 * The forecast for one place, from run `m`. Regional runs don't cover everywhere and most are short, so the first of the
 * models `next` that has the place supplies the hours after they end, their daily summary, and the whole forecast outside
 * their area. Null when no run has the place.
 */
export async function loadPlace(
  m: WeatherManifest,
  lon: number,
  lat: number,
  next: string[] = ['gfs'],
): Promise<PlaceForecast | null> {
  let missed = false;
  const read = async (run: WeatherManifest | null) => {
    const hourly =
      run &&
      (await fetchPlaceHourly(run, lon, lat).catch(() => {
        missed = true;
        return null;
      }));
    return hourly && { run, hourly };
  };
  const own = await read(m);
  let further: typeof own = null;
  if (!isGlobalGrid(m.grid) && !(own && m.steps[m.steps.length - 1] >= LONG_RUN_H)) {
    for (const id of next) {
      further = await read(await fetchManifest(id).catch(() => null));
      if (further) break;
    }
  }
  const main = own ?? further;
  if (!main) return null;
  const long = further ?? main;
  const endMs = main.hourly[main.hourly.length - 1]?.t ?? -Infinity;
  const rest = long === main ? [] : long.hourly.filter((p) => p.t > endMs);
  return {
    hourly: rest.length ? [...main.hourly, ...rest] : main.hourly,
    long: { model: long.run.model, hourly: long.hourly },
    model: main.run.title,
    dailyModel: long.run.title,
    source: modelRunLabel(main.run),
    extension: rest.length ? { fromMs: rest[0].t, source: long.run.title } : null,
    dailySource: modelRunLabel(long.run),
    missed,
  };
}
