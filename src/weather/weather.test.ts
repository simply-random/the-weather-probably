import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inCanada, modelsFor, pickModel } from './auto';
import { loadChoices, saveChoices } from './choices';
import { findCities, parseCities, searchMorePlaces } from './citySearch';
import { addDerivedLayers, awaitRunFile, fetchField, fetchManifest, fetchRunFile, watchFileRetries } from './client';
import { compareDays, placeDaily, type DailyRow } from './daily';
import { exportFavorites, mergeFavorites, moveFavorite, parseFavorites, toggleFavorite, type SavedLocation } from './favorites';
import { gridIndex, nearestHourIndex, sampleField, sampleNearest, sampleValue, validTime } from './fieldData';
import { WEATHER_KINDS, layerScale } from './legend';
import { alertKind, alertLevel, attachZoneShapes, drawableAlerts, fetchActiveAlerts } from './overlays';
import { buildPointSnapshot, placeLayerFor, slicePointMeteogram, type PointForecastHourly } from './pointForecast';
import { decodePlace, loadPlace, placeCell } from './place';
import { indexInList, listPlaces } from './savedList';
import { swipeStep } from '../state/useSwipe';
import { gradientStops, layerColour, rampOf } from './ramps';
import { quartersAhead, withQuarters, type Quarter } from './soon';
import { briefHeadline, precipHeadline, runAge, tomorrowHeadline } from './summary';
import {
  DEFAULT_SETTINGS, calcSunTimes, formatBySettings, formatGridValue, formatHourTick, isNightAt, loadSettings, saveSettings, type UserSettings,
} from './units';
import type { LatLonGrid, LccGrid, WeatherGrid, WeatherManifest } from './types';
import { localTime } from './zone';
import { closestLayer, layerMetaOf, layerName } from '../components/LayerDrawer';
import { halfIsEnough } from '../state/useFields';

const RUN = '2026122700';
const HOUR = 3600e3;
const globalGrid: LatLonGrid = { type: 'll', nx: 4, ny: 3, lon0: 0, lat0: 90, step: 90 };

afterEach(() => vi.unstubAllGlobals());

describe('files that are missing from a run', () => {
  const run = (minutesOld: number) =>
    ({ model: 'spread', dir: RUN, updated: new Date(Date.now() - minutesOld * 60e3).toISOString() }) as WeatherManifest;
  /** Answers with these statuses in turn, then keeps to the last one. */
  const answer = (...statuses: number[]) => {
    const mock = vi.fn(async (_url: string) => new Response('x', { status: statuses.length > 1 ? statuses.shift() : statuses[0] }));
    vi.stubGlobal('fetch', mock);
    return mock;
  };
  const settle = async <T>(p: Promise<T>) => {
    await vi.advanceTimersByTimeAsync(3000);
    return p;
  };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('waits for files of a run that was just published', async () => {
    const mock = answer(404, 522, 200);
    expect(await settle(awaitRunFile(run(2), 'temp2m/000.i16.gz'))).toHaveProperty('byteLength', 1);
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it('gives up quickly, then asks for another try later', async () => {
    const retry = vi.fn();
    const stop = watchFileRetries(retry);
    const mock = answer(404);
    expect(await settle(Promise.all([awaitRunFile(run(2), 'a'), awaitRunFile(run(2), 'b')]))).toEqual([null, null]);
    expect(mock).toHaveBeenCalledTimes(6);
    expect(retry).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60e3);
    expect(retry).toHaveBeenCalledTimes(1);
    stop();
  });

  it('does not wait for files of an older run, which are gone', async () => {
    const retry = vi.fn();
    const stop = watchFileRetries(retry);
    const mock = answer(404);
    expect(await awaitRunFile(run(60), 'a')).toBeNull();
    expect(await awaitRunFile({ ...run(0), updated: undefined }, 'a')).toBeNull();
    expect(mock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60e3);
    expect(retry).not.toHaveBeenCalled();
    stop();
  });

  it('tries again after a server error whatever the age', async () => {
    answer(503, 200);
    expect(await settle(awaitRunFile(run(600), 'a'))).not.toBeNull();
  });

  it('stops when nobody is waiting any more', async () => {
    const mock = answer(404);
    const ac = new AbortController();
    const file = awaitRunFile(run(2), 'a', ac.signal);
    const failed = expect(file).rejects.toThrow();
    ac.abort();
    await vi.advanceTimersByTimeAsync(5000);
    await failed;
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('waits for the manifest that the newest run points to', async () => {
    let asked = 0;
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('latest')) return Response.json({ dir: RUN });
      asked += 1;
      return asked === 1 ? new Response('', { status: 404 }) : Response.json({ model: 'spread', layers: {}, hours: {} });
    });
    expect(await settle(fetchManifest('spread'))).toMatchObject({ dir: RUN });
  });

  it('asks once for the notification server, which has few requests to spare', async () => {
    const mock = answer(404);
    expect(await fetchRunFile(run(2), 'a')).toBeNull();
    expect(mock).toHaveBeenCalledTimes(1);
  });
});

describe('sampling', () => {
  it('never averages category codes into a different category', () => {
    const wx = new Float32Array(12);
    wx.set([32, 70, 0, 0], 4);
    expect(sampleField(wx, globalGrid, 45, 0)).toBe(51); // "Light sleet" between rain and thunder
    const field = { grid: globalGrid, fields: [wx], categorical: true };
    expect(sampleValue(field, 40, 0)).toBe(32);
    expect(sampleValue(field, 50, 0)).toBe(70);
  });

  it('wraps nearest lookups across the grid seam and rejects points outside a regional grid', () => {
    const v = new Float32Array(12);
    v.set([7, 0, 0, 9], 4);
    expect(sampleNearest(v, globalGrid, -10, 0)).toBe(7);
    expect(sampleNearest(v, globalGrid, -80, 0)).toBe(9);
    expect(sampleNearest(v, { ...globalGrid, step: 1 }, 50, 89)).toBeNaN();
  });
});

describe('rotated grid', () => {
  it('finds the cells where the HRDPS files say they are', () => {
    const grid: WeatherGrid = {
      type: 'rll', nx: 2540, ny: 1290, lat0: 53.91148, lon0: -114.694858, x0: -14.82122, y0: 16.699999, step: 0.0225,
    };
    // Row, column, longitude and latitude, read from a file
    for (const [row, col, lon, lat] of [[0, 0, -152.73067, 66.56854], [100, 2000, -55.60316, 55.43303], [1289, 2539, -66.96642, 27.2846], [700, 900, -105.31918, 54.50229]]) {
      const [r, c] = gridIndex(grid, lon, lat);
      expect(r).toBeCloseTo(row, 1);
      expect(c).toBeCloseTo(col, 1);
    }
    expect(sampleField(new Float32Array(2540 * 1290), grid, 10, 50)).toBeNaN();
  });
});

describe('selected time', () => {
  it('stays on the same moment when layers start at different hours', () => {
    const target = validTime(RUN, 24);
    const temp = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27];
    const precip = temp.slice(1);
    expect(temp[nearestHourIndex(RUN, temp, target)]).toBe(24);
    expect(precip[nearestHourIndex(RUN, precip, target)]).toBe(24);
  });
});

describe('point forecast range', () => {
  const t0 = validTime(RUN, 0);
  const hourly = Array.from({ length: 48 }, (_, i) => ({ t: t0 + i * HOUR, temp: i }) as PointForecastHourly);
  const pf = { hourly };

  it('returns hours from the requested time', () => {
    expect(slicePointMeteogram(pf, 'temp2m', t0 + 5 * HOUR, 3).map((p) => p.activeVal)).toEqual([5, 6, 7]);
    expect(buildPointSnapshot(pf, t0 + 5 * HOUR)?.temp).toBe(5);
  });

  it('returns nothing outside the covered range instead of other days', () => {
    expect(slicePointMeteogram(pf, 'temp2m', t0 + 100 * HOUR, 3)).toEqual([]);
    expect(slicePointMeteogram(pf, 'temp2m', t0 - 100 * HOUR, 3)).toEqual([]);
    expect(buildPointSnapshot(pf, t0 + 100 * HOUR)).toBeNull();
  });
});

describe('alerts', () => {
  const polygon = { type: 'Polygon', coordinates: [] };
  const alert = (id: string, messageType: string, geometry: unknown, expires: string) => ({
    id: `https://api.weather.gov/alerts/${id}`,
    geometry,
    properties: { id, messageType, event: 'Flood Warning', expires },
  });

  it('keeps updates, adds zone outlines, and drops cancelled or expired alerts', async () => {
    const later = '2099-01-01T00:00:00Z';
    const nws = {
      features: [
        alert('storm', 'Alert', polygon, later),
        alert('updated', 'Update', polygon, later),
        alert('zone', 'Update', null, later),
        alert('no-shape', 'Alert', null, later),
        alert('cancelled', 'Cancel', polygon, later),
        alert('old', 'Alert', polygon, '2001-01-01T00:00:00Z'),
      ],
    };
    const shape = { properties: { cap_id: 'zone' }, geometry: polygon };
    vi.stubGlobal('fetch', async (url: string) =>
      Response.json(url.includes('api.weather.gov') ? nws : { features: [shape, shape] }),
    );
    const alerts = await attachZoneShapes(await fetchActiveAlerts());
    const drawn = drawableAlerts(alerts, Date.now()).features.map((f) => f.properties.id);
    expect(drawn).toEqual(['storm', 'updated', 'zone', 'zone']);
  });

  it('reports an outage instead of returning no alerts', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    await expect(fetchActiveAlerts()).rejects.toThrow('503');
  });
});

describe('grid cache', () => {
  it('evicts by size, least recently used first', async () => {
    const nx = 4096;
    const ny = 2048; // 32 MB decoded, so four fit in 128 MB
    const manifest = {
      model: 'test',
      dir: RUN,
      grid: { type: 'll', nx, ny, lon0: 0, lat0: 90, step: 0.05 },
      layers: { temp2m: { title: '', unit: '', scale: 1 } },
      hours: { temp2m: [0, 1, 2, 3, 4] },
      steps: [],
    } as unknown as WeatherManifest;
    const fetchMock = vi.fn(async () => new Response(new Uint8Array(ny + 2 * nx * ny)));
    vi.stubGlobal('fetch', fetchMock);
    for (const h of [0, 1, 2, 3]) await fetchField(manifest, 'temp2m', h);
    await fetchField(manifest, 'temp2m', 0); // refresh hour 0
    await fetchField(manifest, 'temp2m', 4); // evicts hour 1
    expect(fetchMock).toHaveBeenCalledTimes(5);
    await fetchField(manifest, 'temp2m', 0);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    await fetchField(manifest, 'temp2m', 1);
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});

/** Place file for the block holding `cell`, encoded like the pipeline does it. */
function encodeBlock(grid: WeatherGrid, block: number, path: string, comps: Int16Array[][]): ArrayBuffer {
  const [br, bc] = path.match(/\d+/g)!.map(Number);
  const out: number[] = [];
  for (const hours of comps) {
    for (const q of hours) {
      for (let r = br * block; r <= (br + 1) * block; r += 1) {
        let prev = 0;
        for (let c = bc * block; c <= (bc + 1) * block; c += 1) {
          const wraps = grid.type === 'll';
          const inGrid = r < grid.ny && (wraps || c < grid.nx);
          const v = inGrid ? q[r * grid.nx + (c % grid.nx)] : -32768;
          out.push((v - prev) & 0xffff);
          prev = v;
        }
      }
    }
  }
  return new Uint16Array(out).buffer;
}

describe('place files', () => {
  const ll: LatLonGrid = { type: 'll', nx: 72, ny: 37, lon0: -180, lat0: 90, step: 5 };
  const lcc: LccGrid = {
    type: 'lcc', nx: 40, ny: 30, lat1: 38.5, lat2: 38.5, lat0: 38.5, lon0: 262.5, R: 6371229,
    x0: -200000, y0: 150000, dx: 10000, dy: 10000,
  };
  const manifestFor = (grid: WeatherGrid) =>
    ({
      model: 'gfs', title: 'GFS', run: '2026-12-27T00:00Z', dir: RUN, grid, steps: [0, 3],
      hours: { temp2m: [0, 3], wind10m: [0, 3], wx: [3] },
      layers: {
        temp2m: { scale: 0.05 }, wind10m: { scale: 0.05, vector: true }, wx: { scale: 1, categorical: true },
      },
      points: { block: 16, layers: ['temp2m', 'wind10m', 'wx'] },
    }) as unknown as WeatherManifest;

  it.each([
    ['global', ll, [[-180, 90], [179.9, 10.3], [-0.01, -89.99], [-97.5, 38.5], [100, -90]]],
    ['regional', lcc, [[-97.5, 38.5], [-99.7, 39.7], [-95.5, 37.4], [-97.1, 38.9]]],
  ] as Array<[string, WeatherGrid, number[][]]>)('read the same values as the map on a %s grid', (_n, grid, spots) => {
    let seed = 7;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed % 1600) - 800;
    };
    const make = () => Int16Array.from({ length: grid.nx * grid.ny }, random);
    const [t0, t3, u0, u3, v0, v3, wx] = Array.from({ length: 7 }, make);
    t3[5] = -32768;
    const scaled = (q: Int16Array, s: number) => Float32Array.from(q, (v) => (v === -32768 ? NaN : v * s));
    for (const [lon, lat] of spots) {
      const cell = placeCell(grid, 16, lon, lat)!;
      const m = manifestFor(grid);
      const pts = decodePlace(encodeBlock(grid, 16, cell.path, [[t0, t3], [u0, u3], [v0, v3], [wx]]), m, cell);
      expect(pts.map((p) => p.t)).toEqual([validTime(RUN, 0), validTime(RUN, 3)]);
      expect(pts[0].temp).toBeCloseTo(sampleField(scaled(t0, 0.05), grid, lon, lat), 3);
      expect(pts[1].temp).toBeCloseTo(sampleField(scaled(t3, 0.05), grid, lon, lat), 3);
      const wind = { grid, fields: [scaled(u3, 0.05), scaled(v3, 0.05)] };
      expect(pts[1].windSpeed).toBeCloseTo(sampleValue(wind, lon, lat), 3);
      expect(pts[0].wx).toBeNaN();
      expect(pts[1].wx).toBe(sampleNearest(scaled(wx, 1), grid, lon, lat));
    }
  });

  it('has no file for places outside a regional grid', () => {
    expect(placeCell(lcc, 16, 10, 50)).toBeNull();
  });

  it('uses GFS outside a regional model, and says so', async () => {
    const gfs = manifestFor(ll);
    const cell = placeCell(ll, 16, 10, 50)!;
    const zeros = () => new Int16Array(ll.nx * ll.ny);
    const file = encodeBlock(ll, 16, cell.path, [[zeros(), zeros()], [zeros(), zeros()], [zeros(), zeros()], [zeros()]]);
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('.json') ? Response.json(url.includes('latest') ? { dir: RUN } : gfs) : new Response(file),
    );
    const place = await loadPlace({ ...manifestFor(lcc), model: 'hrrr', title: 'HRRR' }, 10, 50);
    expect(place).toMatchObject({ model: 'GFS', dailyModel: 'GFS', source: 'GFS 00Z', extension: null, missed: false });
  });

  it('uses GFS outside a regional model on a plain lat/lon grid too', async () => {
    const gfs = manifestFor(ll);
    const europe: WeatherGrid = { type: 'll', nx: 1377, ny: 657, lon0: -23.5, lat0: 70.5, step: 0.0625 };
    const zeros = () => new Int16Array(ll.nx * ll.ny);
    const file = encodeBlock(ll, 16, placeCell(ll, 16, -97.5, 38.5)!.path, [[zeros(), zeros()], [zeros(), zeros()], [zeros(), zeros()], [zeros()]]);
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('.json') ? Response.json(url.includes('latest') ? { dir: RUN } : gfs) : new Response(file),
    );
    const place = await loadPlace({ ...manifestFor(europe), model: 'icon', title: 'ICON' }, -97.5, 38.5);
    expect(place).toMatchObject({ model: 'GFS', dailyModel: 'GFS', missed: false });
  });

  it('keeps to one model when a regional run reaches far enough by itself', async () => {
    const [lon, lat] = [-97.5, 38.5];
    const zeros = () => new Int16Array(lcc.nx * lcc.ny);
    const file = encodeBlock(lcc, 16, placeCell(lcc, 16, lon, lat)!.path, [[zeros(), zeros()], [zeros(), zeros()], [zeros(), zeros()], [zeros()]]);
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return new Response(file);
    });
    const long = {
      ...manifestFor(lcc), model: 'nbm', title: 'NBM', dir: '2026122606', steps: [0, 264],
      hours: { temp2m: [0, 264], wind10m: [0, 264], wx: [264] },
    };
    const place = await loadPlace(long, lon, lat);
    expect(place).toMatchObject({ model: 'NBM', dailyModel: 'NBM', extension: null, missed: false });
    expect(urls.filter((u) => u.includes('gfs'))).toEqual([]);
  });

  it('continues a short run with GFS, and says from when', async () => {
    const gfs = manifestFor(ll);
    const [lon, lat] = [-97.5, 38.5];
    const fileOf = (grid: WeatherGrid) => {
      const zeros = () => new Int16Array(grid.nx * grid.ny);
      return encodeBlock(grid, 16, placeCell(grid, 16, lon, lat)!.path, [[zeros(), zeros()], [zeros(), zeros()], [zeros(), zeros()], [zeros()]]);
    };
    const short = { ...manifestFor(lcc), model: 'hrrr', title: 'HRRR', dir: '2026122622' };
    vi.stubGlobal('fetch', async (url: string) =>
      url.endsWith('.json')
        ? Response.json(url.includes('latest') ? { dir: RUN } : gfs)
        : new Response(fileOf(url.includes('hrrr') ? lcc : ll)),
    );
    const place = (await loadPlace(short, lon, lat))!;
    // HRRR has 22 and 01 UTC, GFS 00 and 03: only what comes after HRRR's end is added
    expect(place.hourly.map((p) => p.t)).toEqual([validTime('2026122622', 0), validTime('2026122622', 3), validTime(RUN, 3)]);
    expect(place).toMatchObject({ missed: false, model: 'HRRR', dailyModel: 'GFS', extension: { fromMs: validTime(RUN, 3), source: 'GFS' } });
  });

  it('gives no forecast rather than another source when a run has no place files', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { points: _none, ...old } = manifestFor(ll);
    expect(await loadPlace(old, 5, 5)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('defaults', () => {
  it('applies new defaults to older saved settings once, then keeps what the user chooses', () => {
    let saved = JSON.stringify({ ...DEFAULT_SETTINGS, temp: 'C', showIsobars: true, showFronts: true, showCityBadges: true });
    vi.stubGlobal('window', { localStorage: { getItem: () => saved, setItem: (_: string, v: string) => (saved = v) } });
    const first = loadSettings();
    expect(first).toMatchObject({ temp: 'C', showIsobars: false, showFronts: false, showCityBadges: false });
    saveSettings({ ...first, showIsobars: true, showFronts: true, showCityBadges: true });
    expect(loadSettings()).toEqual({ ...first, showIsobars: true, showFronts: true, showCityBadges: true });
  });

  it('turns the old map style into a theme: dark stays, the others follow the device', () => {
    const { theme: _none, ...old } = DEFAULT_SETTINGS;
    const themeFrom = (saved: object) => {
      vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify({ ...old, revision: 2, ...saved }) } });
      return loadSettings().theme;
    };
    expect(['dark', 'positron', 'liberty'].map((mapTheme) => themeFrom({ mapTheme }))).toEqual(['dark', 'auto', 'auto']);
    expect(themeFrom({ theme: 'light' })).toBe('light');
    expect(themeFrom({ theme: 'pink' })).toBe('auto');
  });
});

describe('Auto', () => {
  const NOW = Date.parse('2026-12-28T16:00Z');
  const run = (model: string, start: string, end: number, layers = ['temp2m']) =>
    ({ model, run: start, steps: [0, end], layers: Object.fromEntries(layers.map((l) => [l, {}])) }) as unknown as WeatherManifest;
  const runs = {
    hrrr: run('hrrr', '2026-12-28T14:00Z', 18, ['temp2m', 'pressure']),
    nbm: run('nbm', '2026-12-28T12:00Z', 264),
    ecmwf: run('ecmwf', '2026-12-28T00:00Z', 360, ['temp2m', 'pressure']),
    gfs: run('gfs', '2026-12-28T06:00Z', 384, ['temp2m', 'pressure', 'visibility']),
  };
  const houston = { lon: -95.37, lat: 29.76 };
  const best = (place: { lon: number; lat: number } | null) => modelsFor(null, place, {}, 0)[0];

  it('goes by where the place is', () => {
    expect(best(null)).toBe('hrrr');
    const places: Record<string, number[][]> = {
      hrrr: [[-87.63, 41.88], [-122.42, 37.77], [-80.19, 25.76], [-68.77, 44.8], [-83.05, 42.34], [-122.33, 47.61]],
      hrdps: [[-79.38, 43.65], [-123.12, 49.28], [-73.57, 45.5], [-83.02, 42.3], [-114.07, 51.05], [-123.37, 48.43]],
      icon: [[2.35, 48.86], [13.4, 52.52], [-9.14, 38.72], [30.52, 50.45]],
      ecmwf: [[139.69, 35.68], [-149.9, 61.22], [-157.86, 21.31], [-58.38, -34.6]],
    };
    for (const [model, spots] of Object.entries(places)) {
      for (const [lon, lat] of spots) expect([lon, lat, best({ lon, lat })]).toEqual([lon, lat, model]);
    }
    expect(inCanada(-75.7, 45.42)).toBe(true);
  });

  it('moves on for later times and for layers the best model lacks', () => {
    const models = modelsFor(null, houston, runs, NOW);
    expect(models).toEqual(['hrrr', 'nbm', 'ecmwf', 'gfs']);
    expect(pickModel(models, runs, 0, 'temp2m')).toBe('hrrr');
    expect(pickModel(models, runs, NOW + 24 * HOUR, 'temp2m')).toBe('nbm');
    expect(pickModel(models, runs, NOW + 24 * HOUR, 'pressure')).toBe('ecmwf');
    expect(pickModel(models, runs, NOW + 13 * 24 * HOUR, 'temp2m')).toBe('ecmwf');
    expect(pickModel(models, runs, 0, 'visibility')).toBe('gfs');
    expect(pickModel(models, runs, 0, 'nowhere')).toBe('hrrr');
  });

  it('skips runs that are missing or overdue, unless nothing else is left', () => {
    const { nbm: _none, ...rest } = runs;
    expect(modelsFor(null, houston, rest, NOW)).toEqual(['hrrr', 'ecmwf', 'gfs']);
    expect(modelsFor(null, houston, runs, NOW + 6 * HOUR)).toEqual(['nbm', 'ecmwf']);
    expect(modelsFor(null, houston, runs, NOW + 99 * HOUR)).toEqual(['hrrr', 'nbm', 'ecmwf', 'gfs']);
  });

  it("keeps the user's own model, with GFS for times after it", () => {
    const models = modelsFor('hrrr', houston, runs, NOW + 99 * HOUR);
    expect(pickModel(models, runs, 0)).toBe('hrrr');
    expect(pickModel(models, runs, NOW + 24 * HOUR)).toBe('gfs');
    expect(modelsFor('gfs', houston, {}, NOW)).toEqual(['gfs']);
  });
});

describe('saved choices', () => {
  it('restores what was picked and ignores a model that does not exist', () => {
    let saved: string | null = null;
    vi.stubGlobal('window', { localStorage: { getItem: () => saved, setItem: (_: string, v: string) => (saved = v) } });
    expect(loadChoices()).toEqual({ model: null, layer: 'temp2m', liveRadar: false, liveKind: 'radar', savedList: false });
    const picked = { model: 'ecmwf', layer: 'gust', liveRadar: true, liveKind: 'satellite' as const, savedList: true };
    saveChoices(picked);
    expect(loadChoices()).toEqual(picked);
    saveChoices({ ...picked, model: 'gone' });
    expect(loadChoices().model).toBeNull();
  });
});

describe('alert names', () => {
  it('sorts alerts into the kinds in the key', () => {
    const kinds = {
      'Tornado Watch': 'tornado', 'Severe Thunderstorm Warning': 'storm', 'Tropical Storm Warning': 'storm',
      'Flash Flood Warning': 'flood', 'Storm Surge Watch': 'flood', 'Winter Weather Advisory': 'winter',
      'Wind Chill Warning': 'winter', 'High Wind Warning': 'wind', 'Red Flag Warning': 'wind',
      'Small Craft Advisory': 'wind', 'Heat Advisory': 'other',
    };
    for (const [event, kind] of Object.entries(kinds)) expect(alertKind(event)).toBe(kind);
  });

  it('reads how serious an alert is from its name', () => {
    expect(alertLevel('High Wind Warning')).toBe('warning');
    expect(alertLevel('Winter Storm Watch')).toBe('watch');
    expect(alertLevel('Dense Fog Advisory')).toBe('advisory');
    expect(alertLevel('Special Weather Statement')).toBeNull();
  });
});

describe('daily summary', () => {
  const midnight = new Date(2026, 11, 27).getTime();
  const pt = (h: number, precip: number) =>
    ({ t: midnight + h * HOUR, temp: h, precip, windSpeed: 1, windDir: 0, wx: 0, cloud: 0 }) as PointForecastHourly;

  it('turns rates into amounts and drops past days and a cut-off last day', () => {
    const hourly = [-6, 0, 6, 12, 18, 24, 30].map((h) => pt(h, h === 12 ? 2 : 0));
    const now = midnight + 9 * HOUR;
    const instant = placeDaily(hourly, false, now);
    expect(instant).toHaveLength(1);
    expect(instant[0]).toMatchObject({ minTemp: 0, maxTemp: 18, totalPrecip: 12 });
    expect(placeDaily(hourly, true, now)[0].totalPrecip).toBe(12);
  });

  // 3-hourly from midnight UTC on 27 December
  const start = Date.UTC(2026, 11, 27);
  const series = (steps: number, at: (h: number) => Partial<PointForecastHourly>) =>
    Array.from({ length: steps }, (_, i) => ({
      t: start + i * 3 * HOUR, temp: 5, precip: 0, windSpeed: 1, windDir: 0, wx: 0, cloud: 90, ...at(i * 3),
    }) as PointForecastHourly);

  it('splits days at midnight where the place is', () => {
    // Warmest at 03 UTC on the 28th: still the 27th in Portland, already the 28th in Tokyo
    const hourly = series(25, (h) => ({ temp: h === 27 ? 20 : 5 }));
    const warmest = (zone: string) => placeDaily(hourly, false, start + 15 * HOUR, zone).find((r) => r.maxTemp === 20)!.dayKey;
    expect(warmest('America/Los_Angeles')).toBe('2026-12-27');
    expect(warmest('Asia/Tokyo')).toBe('2026-12-28');
  });

  it('calls a day wet for a real amount, by the kind that fell most', () => {
    const day = (at: (h: number) => Partial<PointForecastHourly>) => placeDaily(series(9, at), true, start, 'UTC')[0].wx;
    expect(day((h) => (h === 12 ? { precip: 0.17, wx: 31 } : {}))).toBe(0); // 0.02 in
    expect(day((h) => (h === 12 ? { precip: 1, wx: 32 } : {}))).toBe(32);
    expect(day((h) => (h === 12 ? { precip: 0.2, wx: 41 } : {}))).toBe(42);
    expect(day((h) => (h === 6 ? { precip: 0.3, wx: 31 } : h > 6 ? { precip: 1, wx: 42 } : {}))).toBe(42);
    expect(day((h) => (h === 12 ? { precip: 3, wx: 70 } : {}))).toBe(70);
  });

  it('compares models only at times they share, on days both cover', () => {
    const shape = (h: number) => 10 - Math.abs((h % 24) - 15);
    const fine = series(17, (h) => ({ temp: shape(h) }));
    const make = (hourly: PointForecastHourly[]) => ({ hourly, rows: placeDaily(hourly, true, start, 'UTC') });
    // Every 6 hours, so it misses the 15:00 peak but has the same forecast
    const coarse = fine.filter((_, i) => i % 2 === 0);
    expect(compareDays(make(fine), [make(coarse)], 'UTC').get('2026-12-27')).toEqual({ models: 2, wet: 0, low: 10, high: 10 });
    const warmer = coarse.map((p) => ({ ...p, temp: p.temp + 4, precip: 1, wx: 32 }));
    expect(compareDays(make(fine), [make(warmer)], 'UTC').get('2026-12-27')).toEqual({ models: 2, wet: 1, low: 10, high: 14 });
    expect(compareDays(make(fine), [make(fine.slice(5))], 'UTC').has('2026-12-27')).toBe(false);
  });
});

describe('summary text', () => {
  const now = validTime(RUN, 0);
  const clock = (ms: number) => `+${(ms - now) / HOUR}h`;
  const run = (rates: number[], wx = 32) =>
    rates.map((precip, h) => ({ t: now + h * HOUR, precip, wx: precip ? wx : 0 }) as PointForecastHourly);

  it('says when rain or snow starts and stops', () => {
    expect(precipHeadline(run([0, 0, 0.05, 1, 1, 0]), now, clock)).toBe('Rain from about +3h until about +5h');
    expect(precipHeadline(run([0, 0, 1, 0, 1, 1]), now, clock)).toBe('Rain from about +2h');
    expect(precipHeadline(run([1, 1, 0, 0]), now, clock)).toBe('Rain until about +2h');
    expect(precipHeadline(run([1, 1, 1, 1], 42), now, clock)).toBe('Snow for the next 3 hours');
    expect(precipHeadline(run([0, 0, 0, 0, 0]), now, clock)).toBe('No rain or snow in the next 4 hours');
  });

  it('stays silent when the forecast does not cover the next hours', () => {
    expect(precipHeadline(run([0, 0, 0]), now + 48 * HOUR, clock)).toBe('');
    expect(precipHeadline(run([0, 0, 0]), now - 48 * HOUR, clock)).toBe('');
  });

  it('mentions tomorrow only when it is clearly different', () => {
    const day = (maxTemp: number, more: Partial<DailyRow> = {}) => ({ maxTemp, wx: 0, whole: true, ...more }) as DailyRow;
    const say = (...days: DailyRow[]) => tomorrowHeadline(days, { ...DEFAULT_SETTINGS, temp: 'C' });
    expect(say(day(10), day(14))).toBe('Warmer tomorrow, high 14°C');
    expect(say(day(10), day(4))).toBe('Colder tomorrow, high 4°C');
    expect(say(day(10), day(11))).toBe('');
    expect(say(day(10), day(11, { wx: 42 }))).toBe('Snow tomorrow');
    expect(say(day(10, { whole: false }), day(20))).toBe('');
  });

  it('flags a run whose successor is overdue', () => {
    const m = { model: 'gfs', run: '2026-12-27T00:00Z' };
    expect(runAge(m, now + 9 * HOUR)).toEqual({ text: '9 h old', stale: false });
    expect(runAge(m, now + 15 * HOUR).stale).toBe(true);
  });
});

describe('time zones', () => {
  it('shows the clock of the place, also in half-hour zones', () => {
    const noon = Date.UTC(2026, 11, 28, 12);
    expect(localTime(noon, 'Asia/Tokyo')).toEqual({ day: '2026-12-28', hour: 21, minute: 0 });
    expect(localTime(Date.UTC(2026, 11, 28), 'UTC').hour).toBe(0);
    expect(formatHourTick(noon, true, 'America/Los_Angeles')).toBe('04:00');
    expect(formatHourTick(noon, true, 'Asia/Kolkata')).toBe('17:30');
  });

  it('finds the zone of a place', async () => {
    const { default: lookup } = await import('@photostructure/tz-lookup');
    expect(lookup(45.5, -122.4)).toBe('America/Los_Angeles');
    expect(lookup(35.68, 139.69)).toBe('Asia/Tokyo');
  });
});

describe('night', () => {
  it('changes at sunrise and sunset of the place itself', () => {
    for (const [lat, lon] of [[41.88, -87.63], [35.68, 139.69], [-33.87, 151.21]]) {
      for (const month of [2, 5, 11]) {
        const { sunrise, sunset } = calcSunTimes(lat, lon, Date.UTC(2026, month, 27, 12))!;
        const margin = 10 * 60e3;
        expect(isNightAt(lat, lon, sunrise - margin)).toBe(true);
        expect(isNightAt(lat, lon, sunrise + margin)).toBe(false);
        expect(isNightAt(lat, lon, sunset - margin)).toBe(false);
        expect(isNightAt(lat, lon, sunset + margin)).toBe(true);
      }
    }
  });
});

describe('map detail', () => {
  it('uses half resolution for wide views only', () => {
    const half: LatLonGrid = { type: 'll', nx: 720, ny: 361, lon0: 0, lat0: 90, step: 0.5 };
    expect(halfIsEnough(half, 3)).toBe(true);
    expect(halfIsEnough(half, 5)).toBe(false);
  });

  it('keeps full and half versions of an hour apart', async () => {
    const m = {
      model: 'halftest', dir: RUN, steps: [0], hours: { temp2m: [0] }, layers: { temp2m: { scale: 1 } },
      grid: { ...globalGrid, nx: 4, ny: 3 },
      half: { grid: { ...globalGrid, nx: 2, ny: 2, step: 180 } },
    } as unknown as WeatherManifest;
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return new Response(new Uint8Array(url.includes('/half/') ? 2 + 2 * 4 : 3 + 2 * 12));
    });
    expect((await fetchField(m, 'temp2m', 0))?.fields[0]).toHaveLength(12);
    expect((await fetchField(m, 'temp2m', 0, undefined, true))?.fields[0]).toHaveLength(4);
    expect(urls.map((u) => u.split(`${RUN}/`)[1])).toEqual(['temp2m/000.i16.gz', 'half/temp2m/000.i16.gz']);
  });
});

describe('place search', () => {
  const cities = parseCities(readFileSync('src/weather/cities.txt', 'utf8'));
  const first = (q: string) => {
    const hit = findCities(cities, q)[0];
    return hit && `${hit.name}, ${hit.subtitle}`;
  };

  it.each([
    ['chic', 'Chicago, Illinois, United States'],
    ['new york', 'New York, New York, United States'],
    ['portland', 'Portland, Oregon, United States'],
    ['Portland, ME', 'Portland, Maine, United States'],
    ['portland maine', 'Portland, Maine, United States'],
    ['paris', 'Paris, Île-de-France, France'],
    ['Paris, Texas', 'Paris, Texas, United States'],
    ['london uk', 'London, England, United Kingdom'],
    ['sao paulo', 'São Paulo, São Paulo, Brazil'],
    ['zurich', 'Zürich, Zurich, Switzerland'],
    ['Cologne', 'Cologne, North Rhine-Westphalia, Germany'],
    ['saint louis', 'St. Louis, Missouri, United States'],
    ['st louis', 'St. Louis, Missouri, United States'],
    ['東京', '東京, Tokyo, Japan'],
  ])('finds %s', (query, expected) => {
    expect(first(query)).toBe(expected);
  });

  it('finds nothing for nonsense or a wrong region', () => {
    expect(findCities(cities, 'qqzzxxy')).toEqual([]);
    expect(findCities(cities, 'Chicago, France')).toEqual([]);
    expect(findCities(cities, ' , ')).toEqual([]);
  });

  it('keeps places from the wider search, drops buildings and duplicates, and reports an outage', async () => {
    const hit = (name: string, type: string) => ({
      geometry: { coordinates: [1, 2] },
      properties: { name, state: 'IDF', country: 'France', type },
    });
    const features = [hit('Paris', 'city'), hit('Paris', 'district'), hit('Paris Arena', 'house')];
    vi.stubGlobal('fetch', async () => Response.json({ features }));
    expect(await searchMorePlaces('Paris')).toEqual([{ name: 'Paris', subtitle: 'IDF, France', lon: 1, lat: 2 }]);
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    await expect(searchMorePlaces('Paris')).rejects.toThrow('503');
  });
});

describe('humidity', () => {
  it('is worked out from temperature and dew point, for the hours that have both', async () => {
    const m = {
      model: 'rhtest', dir: RUN, steps: [0, 3], hours: { temp2m: [0, 3], dew2m: [0] },
      layers: { temp2m: { scale: 1 }, dew2m: { scale: 1 } }, grid: { ...globalGrid, nx: 2, ny: 1 },
    } as unknown as WeatherManifest;
    addDerivedLayers(m);
    expect(m.hours.rh).toEqual([0]);
    // One flag byte for the row (1: plain values), then two 16-bit values; -32768 is blank
    const row = (a: number, b: number) => new Uint8Array([1, a & 255, (a >> 8) & 255, b & 255, (b >> 8) & 255]);
    const fetchMock = vi.fn(async (url: string) => new Response(url.includes('dew2m') ? row(10, 10) : row(20, -32768)));
    vi.stubGlobal('fetch', fetchMock);
    const [values] = (await fetchField(m, 'rh', 0))!.fields;
    expect(values[0]).toBeCloseTo(52.5, 0);
    expect(values[1]).toBeNaN();
    await fetchField(m, 'rh', 0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await fetchField(m, 'rh', 3)).toBeNull();
  });
});

describe('rain and snow totals', () => {
  it('subtracts running totals, only where the run has both ends of the period', async () => {
    const m = {
      model: 'raintest', dir: RUN, steps: [0, 3, 6], hours: { raintotal: [0, 3, 6, 12] },
      layers: { raintotal: { scale: 0.5 } }, grid: { ...globalGrid, nx: 2, ny: 1 },
    } as unknown as WeatherManifest;
    addDerivedLayers(m);
    expect(m.hours.rain3).toEqual([3, 6]);
    expect(m.layers.rain24).toBeUndefined();
    const row = (a: number, b: number) => new Uint8Array([1, a, 0, b, 0]);
    vi.stubGlobal('fetch', async (url: string) => new Response(url.includes('/006') ? row(30, 9) : row(10, 10)));
    // A total can only grow; a rounding step down is not negative rain
    expect([...(await fetchField(m, 'rain3', 6))!.fields[0]]).toEqual([10, 0]);
  });
});

describe('clouds, visibility and storm energy', () => {
  const us = DEFAULT_SETTINGS;
  const metric: UserSettings = { ...DEFAULT_SETTINGS, wind: 'kmh', precip: 'mm' };

  it('writes distances in miles or kilometres, finer when it is foggy', () => {
    expect(formatBySettings('visibility', us, 0.4)).toBe('0.25 mi');
    expect(formatBySettings('visibility', us, 16.09)).toBe('10 mi');
    expect(formatBySettings('visibility', metric, 0.4)).toBe('0.40 km');
    expect(formatBySettings('visibility', { ...metric, wind: 'mph' }, 16.09)).toBe('10 mi');
  });

  it('writes numbers on the map only where there is something to report', () => {
    expect(formatGridValue('visibility', metric, 24)).toBe('');
    expect(formatGridValue('visibility', metric, 3)).toBe('3.0');
    expect(formatGridValue('cape', metric, 40)).toBe('');
    expect(formatGridValue('cape', metric, 1520)).toBe('1520');
    expect(formatGridValue('hail', metric, 0.1)).toBe('');
    expect(formatGridValue('hail', metric, 2.54)).toBe('2.5');
    expect(formatBySettings('hail', { ...metric, precip: 'in' }, 2.54)).toBe('1.00 in');
    expect(formatBySettings('lightning', metric, 0)).toBe('0');
    expect(formatBySettings('smoke', metric, 35.2)).toBe('35 µg/m³');
  });

  it('shows a place all its clouds while one height is on the map, and one menu entry for them', () => {
    expect(['lowcloud', 'midcloud', 'highcloud', 'cloud'].map(placeLayerFor)).toEqual(Array(4).fill('cloud'));
    expect(['lowcloud', 'cloud'].map((l) => layerMetaOf(l).id)).toEqual(['cloud', 'cloud']);
    expect(layerName('lowcloud')).toBe('Low Clouds');
    expect(layerName('wind80m')).toBe('Wind Speed, 80 m');
    const run = { layers: { temp2m: {}, cloud: {} } } as unknown as WeatherManifest;
    expect(closestLayer('highcloud', run)).toBe('cloud');
    expect(closestLayer('visibility', run)).toBe('temp2m');
  });
});

describe('chart colours', () => {
  it('gives each value its map colour, in either direction', () => {
    const up = gradientStops('temp2m', 0, 30);
    expect(up[0]).toEqual([0, layerColour('temp2m', 0)]);
    expect(up[up.length - 1]).toEqual([1, layerColour('temp2m', 30)]);
    expect(up.length).toBeGreaterThan(4);
    const down = gradientStops('temp2m', 30, 0);
    expect(down.map(([, c]) => c)).toEqual(up.map(([, c]) => c).reverse());
    expect(down.map(([s]) => s)).toEqual([...down.map(([s]) => s)].sort((a, b) => a - b));
  });

  it('handles a day whose low and high are the same', () => {
    expect(gradientStops('temp2m', 10, 10)).toEqual([[0, layerColour('temp2m', 10)], [1, layerColour('temp2m', 10)]]);
  });
});

describe('legend', () => {
  const units = [
    { temp: 'F', wind: 'mph', precip: 'in', pressure: 'inHg' },
    { temp: 'C', wind: 'kmh', precip: 'mm', pressure: 'hPa' },
    { wind: 'ms' }, { wind: 'kt' }, { wind: 'bft' },
  ] as Array<Partial<UserSettings>>;

  it('gives every value on a scale its own block, in order', () => {
    for (const u of units) {
      for (const layer of ['temp2m', 'wind10m', 'precip', 'radar', 'cloud', 'solar', 'rh', 'raintotal', 'snowdepth', 'pressure', 'visibility', 'cape', 'lightning', 'hail', 'smoke']) {
        const { cells } = layerScale(layer, { ...DEFAULT_SETTINGS, ...u })!;
        const values = cells.map((c) => parseFloat(c.text));
        expect(values, layer).toEqual([...new Set(values)].sort((a, b) => a - b));
      }
    }
  });

  it('colours a block like the map colours its value', () => {
    const cellOf = (text: string, s: Partial<UserSettings>, layer: string) =>
      layerScale(layer, { ...DEFAULT_SETTINGS, ...s })!.cells.find((c) => c.text === text)!;
    expect(cellOf('32°', { temp: 'F' }, 'temp2m')).toEqual({ ...cellOf('0°', { temp: 'C' }, 'temp2m'), text: '32°' });
    expect(cellOf('5', { precip: 'mm' }, 'precip').colour).toBe('#e9d23c');
    expect(cellOf('5', { precip: 'mm' }, 'precip').ink).toBe('#0b1220');
    expect(cellOf('100°', { temp: 'F' }, 'temp2m').ink).toBe('#ffffff');
  });

  it('has a colour for every kind of weather', () => {
    const codes = WEATHER_KINDS.flatMap((k) => k.codes);
    expect([...codes].sort()).toEqual(rampOf('wx').categories!.map(([c]) => c).sort());
  });
});

describe('saved places', () => {
  const at = (id: string, lon: number): SavedLocation => ({ id, name: id, lon, lat: 10 });
  const list = [at('a', 1), at('b', 2), at('c', 3)];
  const ids = (l: SavedLocation[]) => l.map((p) => p.id).join('');

  it('keeps the order the user gave them', () => {
    expect(ids(moveFavorite(list, 'c', 0))).toBe('cab');
    expect(ids(moveFavorite(list, 'a', 1))).toBe('bac');
    expect(ids(moveFavorite(list, 'a', 9))).toBe('bca');
    expect(moveFavorite(list, 'a', -1)).toBe(list);
    expect(moveFavorite(list, 'x', 1)).toBe(list);
    expect(toggleFavorite(list, { name: 'd', lon: 4, lat: 10 }).map((p) => p.name).join('')).toBe('abcd');
  });

  it('exports places to a file and reads them back', () => {
    const saved = toggleFavorite([], { name: 'Boston', subtitle: 'Massachusetts', lon: -71.06, lat: 42.36 });
    const text = exportFavorites(saved);
    expect(JSON.parse(text).app).toBe('The Weather, Probably');
    expect(parseFavorites(text)).toEqual(saved);
  });

  it('adds imported places at the end, without those already saved', () => {
    const at = (name: string, lon: number) => ({ id: name, name, lon, lat: 10 });
    const merged = mergeFavorites(list, [at('near b', 2.03), at('d', 4), at('d again', 4.01)]);
    expect(merged.map((p) => p.name).join()).toBe('a,b,c,d');
  });

  it('leaves out broken places, and turns down other files', () => {
    const file = (places: unknown, app = 'The Weather, Probably', version = 1) => JSON.stringify({ app, version, places });
    const good = { name: 'x'.repeat(150), lat: 1, lon: 2 };
    const broken = [null, 5, { ...good, name: ' ' }, { ...good, lat: 91 }, { ...good, lon: -181 }, { ...good, lat: '1' }];
    expect(parseFavorites(file([...broken, good]))).toEqual([{ id: '1.000,2.000', name: 'x'.repeat(100), lat: 1, lon: 2 }]);
    for (const text of ['', 'null', '[]', file(broken), file({}), file([good], 'Other'), file([good], undefined, 2)]) {
      expect(parseFavorites(text)).toBeNull();
    }
  });

  it('finds the open place in the list, also when the device has moved a little', () => {
    const here = { lon: 1.01, lat: 10, label: 'Me', located: true };
    const all = listPlaces(list, here, 'Me');
    expect(all.map((p) => p.label).join()).toBe('Me,a,b,c');
    expect(indexInList(all, { lon: 1, lat: 10, label: 'a' })).toBe(1);
    expect(indexInList(all, { ...here, lon: 1.02 })).toBe(0);
    expect(indexInList(all, { lon: 3.03, lat: 10, label: 'near c' })).toBe(3);
    expect(indexInList(all, { lon: 8, lat: 10, label: 'elsewhere' })).toBe(-1);
    expect(indexInList(all, null)).toBe(-1);
  });

  it('steps to the next place on a long or quick swipe, and stops at the ends', () => {
    expect(swipeStep(-80, 900, 0, 3)).toBe(1);
    expect(swipeStep(80, 900, 1, 3)).toBe(-1);
    expect(swipeStep(-30, 50, 0, 3)).toBe(1);
    expect(swipeStep(-30, 500, 0, 3)).toBe(0);
    expect(swipeStep(80, 100, 0, 3)).toBe(0);
    expect(swipeStep(-80, 100, 2, 3)).toBe(0);
  });

  it('puts rain before a change tomorrow, and that before a dry spell', () => {
    const now = Date.UTC(2026, 11, 27, 12);
    const hourly = (precip: (h: number) => number) =>
      Array.from({ length: 25 }, (_, h) => ({ t: now + h * HOUR, precip: precip(h), wx: 32 })) as PointForecastHourly[];
    const day = (maxTemp: number) => ({ whole: true, maxTemp, wx: 0 }) as DailyRow;
    const say = (rain: (h: number) => number, days: DailyRow[]) =>
      briefHeadline(hourly(rain), days, now, DEFAULT_SETTINGS, (ms) => `${new Date(ms).getUTCHours()}h`);
    const colder = [day(20), day(5)];
    expect(say((h) => (h >= 5 && h < 8 ? 2 : 0), colder)).toBe('Rain from about 17h until about 20h');
    expect(say(() => 0, colder)).toMatch(/^Colder tomorrow/);
    expect(say(() => 0, [day(20), day(20)])).toBe('Dry for 12 hours');
  });
});

describe('rain in steps of 15 minutes', () => {
  const now = Date.UTC(2026, 11, 28, 15, 5);
  const run = Date.UTC(2026, 11, 28, 13);
  const quarters = (wet: (min: number) => boolean): Quarter[] =>
    Array.from({ length: 32 }, (_, i) => {
      const from = run + i * 900e3;
      return { from, to: from + 900e3, rate: wet((from - run) / 60e3) ? 2 : 0 };
    });
  const hourly = (wet: (h: number) => boolean, wx = 31): PointForecastHourly[] =>
    Array.from({ length: 30 }, (_, h) => ({
      t: run + h * HOUR, temp: 10, feels: 10, dew: 5, precip: wet(h) ? 1 : 0, windSpeed: 1, windDir: 0, gust: 2, pressure: 1000,
      cloud: 50, solar: 0, wx: wet(h) ? wx : 0, radar: NaN,
    }));
  const clock = (ms: number) => new Date(ms).toISOString().slice(11, 16);
  const say = (h: PointForecastHourly[], q: Quarter[], at = now) => precipHeadline(withQuarters(h, q, at), at, clock);

  it('starts with the current quarter, and needs an hour ahead', () => {
    const q = quarters(() => false);
    expect(quartersAhead(q, now)[0].from).toBe(Date.UTC(2026, 11, 28, 15));
    expect(quartersAhead(q, now, 3)).toHaveLength(13);
    expect(quartersAhead(q, run + 7.5 * HOUR)).toEqual([]);
    expect(quartersAhead(q, run - HOUR)).toEqual([]);
    expect(withQuarters(hourly(() => false), [], now)).toHaveLength(30);
  });

  it('tells the start and end to the quarter', () => {
    // 16:15 to 17:30, where the hours only know 17:00
    const q = quarters((m) => m >= 195 && m < 270);
    expect(say(hourly((h) => h === 4), q)).toBe('Rain from about 16:15 until about 17:30');
    expect(say(hourly((h) => h === 4, 42), q)).toBe('Snow from about 16:15 until about 17:30');
    expect(say(hourly((h) => h <= 4), quarters((m) => m < 150))).toBe('Rain until about 15:30');
  });

  it('goes on with the hours after the quarters', () => {
    // Raining when the quarters end at 21:00, until the hours are dry at 23:00
    expect(say(hourly((h) => h >= 6 && h < 10), quarters((m) => m >= 390))).toBe('Rain from about 19:30 until about 23:00');
    // Dry in the quarters whatever the hours say, then rain at 22:00
    expect(say(hourly((h) => h === 4 || h >= 9), quarters(() => false))).toBe('Rain from about 22:00');
  });
});
