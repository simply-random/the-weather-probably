import { useEffect, useMemo, useState } from 'react';
import { fetchAir, fetchSea, type AirHour, type Sea } from '../weather/extras';
import { placeNotices, type Notice } from '../weather/notices';
import type { WeatherManifest } from '../weather/types';
import { useFileRetry } from './useFileRetry';
import { useKp } from './useOutdoors';
import type { ListedForecast, ListedPlace } from './useSavedForecasts';

/** Kept while the list is closed. By place and run; null where there is no sea or air forecast. */
const kept = new Map<string, Sea | AirHour[] | null>();
const loading = new Set<string>();

const keyOf = (m: WeatherManifest, p: ListedPlace) => `${m.model}:${m.dir}:${p.lon},${p.lat}`;

const STEP_MS = 600e3;

/** What to look out for at the places in `seen`, by id. Whatever can't be loaded is left out. */
export function useSavedNotices(
  places: ListedPlace[],
  seen: ReadonlySet<string>,
  forecasts: Record<string, ListedForecast | null>,
  runs: Record<string, WeatherManifest>,
  nowMs: number,
): Record<string, Notice[]> {
  const { wave, aero } = runs;
  const [version, setVersion] = useState(0);
  const kp = useKp(nowMs);
  const retry = useFileRetry();

  useEffect(() => {
    const load = (m: WeatherManifest | undefined, p: ListedPlace, fetchIt: typeof fetchSea | typeof fetchAir) => {
      if (!m) return;
      const key = keyOf(m, p);
      if (kept.has(key) || loading.has(key)) return;
      loading.add(key);
      fetchIt(m, p.lon, p.lat)
        .then((found) => {
          kept.set(key, found);
          setVersion((v) => v + 1);
        })
        .catch(() => {})
        .finally(() => loading.delete(key));
    };
    for (const p of places) {
      if (!seen.has(p.id)) continue;
      load(wave, p, fetchSea);
      load(aero, p, fetchAir);
    }
  }, [places, seen, wave, aero, retry]);

  const step = Math.floor(nowMs / STEP_MS) * STEP_MS;
  return useMemo(() => {
    const out: Record<string, Notice[]> = {};
    for (const p of places) {
      const f = forecasts[p.id];
      if (!f) continue;
      out[p.id] = placeNotices({
        lat: p.lat,
        lon: p.lon,
        nowMs: step,
        zone: f.zone,
        hourly: f.forecast.hourly,
        kp,
        sea: wave ? ((kept.get(keyOf(wave, p)) as Sea | undefined) ?? null) : null,
        air: aero ? ((kept.get(keyOf(aero, p)) as AirHour[] | undefined) ?? null) : null,
      });
    }
    return out;
  }, [places, forecasts, kp, wave, aero, step, version]);
}
