import { placeCell } from './place';
import { runAge } from './summary';
import type { WeatherGrid, WeatherManifest } from './types';

/** Reaches further than the regional models; goes on where a model the user picked ends. */
const LONG_MODEL = 'gfs';
const HALF_HOUR_MS = 1800e3;

type Runs = Record<string, WeatherManifest>;

// Grids of the regional models, as in their manifests: needed before any manifest has loaded
const HRRR_GRID: WeatherGrid = {
  type: 'lcc', nx: 1799, ny: 1059, lat1: 38.5, lat2: 38.5, lat0: 38.5, lon0: 262.5, R: 6371229,
  dx: 3000, dy: 3000, x0: -2697520.143, y0: 1586693.847,
};
const HRDPS_GRID: WeatherGrid = {
  type: 'rll', nx: 2540, ny: 1290, lat0: 53.91148, lon0: -114.694858, x0: -14.82122, y0: 16.699999, step: 0.0225,
};
const ICON_GRID: WeatherGrid = { type: 'll', nx: 1377, ny: 657, lon0: -23.5, lat0: 70.5, step: 0.0625 };

/** Rough outline of Canada (lon, lat), because the US and Canadian models overlap. Close along the US border only. */
const CANADA: Array<[number, number]> = [
  [-141, 90], [-141, 60.3], [-139, 60], [-137.5, 58.9], [-135.5, 59.75], [-135, 59.35], [-133.4, 58.4], [-131.8, 56.6],
  [-130, 55.9], [-130.1, 55], [-134, 54.5], [-134, 48], [-125, 48.45], [-123.6, 48.2], [-123.25, 48.3], [-123.22, 48.69],
  [-123, 48.77], [-122.9, 49], [-95.15, 49], [-95.15, 49.38], [-94.8, 49.32], [-94.6, 48.72], [-93.8, 48.53],
  [-93.4, 48.606], [-92.95, 48.62], [-92, 48.3], [-91.4, 48.06], [-90.8, 48.2], [-89.5, 48], [-88.4, 48.3], [-84.9, 46.8],
  [-84.55, 46.46], [-84.35, 46.507], [-84.12, 46.53], [-84.1, 46.25], [-83.95, 46.07], [-83.6, 46.11], [-83.45, 45.99],
  [-82.5, 45.3], [-82.42, 43.01], [-82.414, 42.97], [-82.47, 42.76], [-82.52, 42.6], [-82.87, 42.37], [-83.04, 42.322],
  [-83.11, 42.24], [-83.15, 42.04], [-82.7, 41.68], [-81.3, 42.2], [-79, 42.83], [-78.908, 42.9], [-79.02, 43],
  [-79.02, 43.06], [-79.065, 43.09], [-79.05, 43.15], [-79.06, 43.26], [-79.2, 43.45], [-78.7, 43.63], [-76.8, 43.63],
  [-76.4, 44.1], [-75.9, 44.35], [-75.7, 44.575], [-75.5, 44.703], [-74.9, 44.99], [-74.72, 45], [-71.5, 45.01],
  [-71.4, 45.23], [-70.85, 45.24], [-70.4, 45.75], [-70.25, 45.95], [-70.3, 46.2], [-70, 46.7], [-69.23, 47.46],
  [-69.05, 47.43], [-68.9, 47.18], [-68.33, 47.36], [-67.8, 47.07], [-67.78, 45.94], [-67.45, 45.6], [-67.45, 45.28],
  [-67.3, 45.19], [-67.16, 45.16], [-66.97, 44.83], [-67, 44.3], [-66, 41], [-50, 41], [-50, 60], [-57, 66], [-60, 73],
  [-73, 78.5], [-60, 82.5], [-60, 90],
];

export function inCanada(lon: number, lat: number): boolean {
  let inside = false;
  CANADA.forEach(([x1, y1], i) => {
    const [x2, y2] = CANADA[(i + 1) % CANADA.length];
    if (y1 > lat !== y2 > lat && lon < x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)) inside = !inside;
  });
  return inside;
}

/** The models Auto uses for a place, best first. Each later one reaches further or has layers the ones before lack. */
function preferred(place: { lon: number; lat: number } | null): string[] {
  const within = (grid: WeatherGrid) => !place || placeCell(grid, 1, place.lon, place.lat) !== null;
  if (place && inCanada(place.lon, place.lat)) return within(HRDPS_GRID) ? ['hrdps', 'ecmwf', 'gfs'] : ['ecmwf', 'gfs'];
  if (within(HRRR_GRID)) return ['hrrr', 'nbm', 'ecmwf', 'gfs'];
  return within(ICON_GRID) ? ['icon', 'ecmwf', 'gfs'] : ['ecmwf', 'gfs'];
}

/**
 * Models for a place, best first: the user's own and the one that goes on after it, or Auto's when `own` is null. Auto
 * leaves out models that have no run or whose next run is overdue. `checkedMs`: when `runs` were last looked up, 0 until then.
 */
export function modelsFor(
  own: string | null,
  place: { lon: number; lat: number } | null,
  runs: Runs,
  checkedMs: number,
): string[] {
  if (own) return own === LONG_MODEL ? [own] : [own, LONG_MODEL];
  const all = preferred(place);
  if (!checkedMs) return all;
  const published = all.filter((id) => runs[id]);
  const current = published.filter((id) => !runAge(runs[id], checkedMs).stale);
  return [current, published, all].find((list) => list.length > 0)!;
}

/** The first of `models` that reaches `needMs` and has `layer`. Runs that aren't known yet get the benefit of the doubt. */
export function pickModel(models: string[], runs: Runs, needMs: number, layer?: string): string {
  const reaches = models.filter((id) => {
    const run = runs[id];
    return !run || Date.parse(run.run) + run.steps[run.steps.length - 1] * 3600e3 + HALF_HOUR_MS >= needMs;
  });
  const has = (id: string) => !layer || !runs[id] || Boolean(runs[id].layers[layer]);
  return reaches.find(has) ?? models.find(has) ?? reaches[0] ?? models[0];
}
