import { dataBaseForModel } from './client';
import { placeCell } from './place';
import type { WeatherManifest } from './types';

/** Compute the forecast URLs (latest, manifest, and point blocks) needed to view `places` offline. */
export function savedPlaceUrls(
  places: Array<{ lon: number; lat: number }>,
  runs: Record<string, WeatherManifest>,
  modelsOf: (at: { lon: number; lat: number }) => string[],
): string[] {
  const urls = new Set<string>();
  for (const place of places.slice(0, 12)) {
    // Cache the primary model and its global fallback (at most 2 weather models per place) + outlook
    const chosen = modelsOf(place).slice(0, 2);
    for (const id of [...chosen, 'outlook']) {
      const run = runs[id];
      if (!run?.points) continue;
      const cell = placeCell(run.grid, run.points.block, place.lon, place.lat);
      if (!cell) continue;
      const base = dataBaseForModel(run.model);
      urls.add(`${base}/forecast/${run.model}/latest.json`);
      urls.add(`${base}/forecast/${run.model}/${run.dir}/manifest.json`);
      urls.add(`${base}/forecast/${run.model}/${run.dir}/${cell.path}`);
    }
  }
  return [...urls];
}

/** Ask the active service worker to cache the given place forecast URLs for offline use. */
export function warmOfflineCache(urls: string[]): void {
  if (!urls.length || typeof navigator === 'undefined' || !navigator.onLine) return;
  navigator.serviceWorker?.controller?.postMessage({ type: 'CACHE_PLACES', urls });
}
