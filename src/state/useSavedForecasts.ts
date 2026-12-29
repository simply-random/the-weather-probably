import { useEffect, useMemo, useRef, useState } from 'react';
import { placeDaily, type DailyRow } from '../weather/daily';
import { MEAN_PRECIP_MODELS, loadPlace, type PlaceForecast } from '../weather/place';
import type { WeatherManifest } from '../weather/types';
import { useFileRetry } from './useFileRetry';
import { useZonesReady, zoneAt } from './useZone';

export interface ListedPlace {
  id: string;
  lon: number;
  lat: number;
}

export interface ListedForecast {
  forecast: PlaceForecast;
  days: DailyRow[];
  zone: string | undefined;
}

/** Days start on a quarter of an hour in every time zone. */
const QUARTER_MS = 900e3;

/** Kept while the list is closed, so it opens with the numbers it had. `source`: the runs they came from. */
const kept = new Map<string, { source: string; retry: number; forecast: PlaceForecast | null }>();
const loading = new Set<string>();

const keyOf = (p: ListedPlace) => `${p.lon},${p.lat}`;

/**
 * Forecasts for the places in `seen`, by id: null when there is none, missing until it has loaded. A place is read again
 * only when a newer run is out; until that has loaded it keeps the numbers from the one before.
 */
export function useSavedForecasts(
  places: ListedPlace[],
  seen: ReadonlySet<string>,
  modelsOf: (place: ListedPlace) => string[],
  runs: Record<string, WeatherManifest>,
  /** All models have been looked up, so the choice between them is final. */
  settled: boolean,
  nowMs: number,
  refreshRuns: () => Promise<boolean>,
): Record<string, ListedForecast | null> {
  const [version, setVersion] = useState(0);
  const refreshedFor = useRef<unknown>(null);
  const zonesReady = useZonesReady();
  const retry = useFileRetry();

  useEffect(() => {
    if (!settled) return;
    for (const place of places) {
      if (!seen.has(place.id)) continue;
      const models = modelsOf(place);
      const run = runs[models[0]];
      if (!run) continue;
      const key = keyOf(place);
      const source = models.map((id) => `${id}:${runs[id]?.dir}`).join();
      const job = `${key} ${source}`;
      const have = kept.get(key);
      const done = have?.forecast && have.source === source && !(have.forecast.missed && have.retry !== retry);
      if (done || loading.has(job)) continue;
      loading.add(job);
      loadPlace(run, place.lon, place.lat, models.slice(1))
        .catch(() => null)
        .then((forecast) => {
          loading.delete(job);
          if (forecast || !kept.get(key)?.forecast) kept.set(key, { source, retry, forecast });
          setVersion((v) => v + 1);
          // Files go missing when a newer run has replaced this one. Once is enough for the whole list
          if (forecast && !forecast.missed) return;
          if (refreshedFor.current === runs) return;
          refreshedFor.current = runs;
          void refreshRuns();
        });
    }
  }, [places, seen, modelsOf, runs, settled, refreshRuns, retry]);

  const quarter = Math.floor(nowMs / QUARTER_MS);
  return useMemo(() => {
    const out: Record<string, ListedForecast | null> = {};
    if (!zonesReady) return out;
    for (const place of places) {
      const have = kept.get(keyOf(place));
      if (!have) continue;
      const { forecast } = have;
      const zone = zoneAt(place.lat, place.lon);
      out[place.id] = forecast && {
        forecast,
        zone,
        days: placeDaily(forecast.long.hourly, MEAN_PRECIP_MODELS.has(forecast.long.model), quarter * QUARTER_MS, zone),
      };
    }
    return out;
  }, [places, version, quarter, zonesReady]);
}
