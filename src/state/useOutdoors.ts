import { useEffect, useState } from 'react';
import { fetchAir, fetchSea, type AirHour, type Sea } from '../weather/extras';
import { fetchOutlook, type Outlook } from '../weather/outlook';
import { fetchQuarters, hasQuarters, type Quarter } from '../weather/soon';
import { fetchKp, type KpPeriod } from '../weather/sky';
import { fetchTides, tideDay, type Tides } from '../weather/tides';
import type { WeatherManifest } from '../weather/types';
import { useFileRetry } from './useFileRetry';

/**
 * Result of `load`, or null while it runs, when it fails and when there is nothing to load. `key`: what it is for. Loads
 * again when `retry` changes, with the result so far in the meantime.
 */
function useLoaded<T>(key: string | null, load: () => Promise<T | null>, retry = 0): T | null {
  const [found, setFound] = useState<{ key: string; value: T | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    let live = true;
    load()
      .catch(() => null)
      .then((value) => live && setFound({ key, value }));
    return () => {
      live = false;
    };
    // `load` only depends on what is in the key
  }, [key, retry]);
  return found?.key === key ? found.value : null;
}

const keyFor = (m: WeatherManifest | undefined, lon: number, lat: number) => (m ? `${m.dir}:${lon},${lat}` : null);

/** Null away from the sea. */
export function useSea(m: WeatherManifest | undefined, lon: number, lat: number): Sea | null {
  return useLoaded(keyFor(m, lon, lat), () => fetchSea(m!, lon, lat), useFileRetry());
}

export function useAir(m: WeatherManifest | undefined, lon: number, lat: number): AirHour[] | null {
  return useLoaded(keyFor(m, lon, lat), () => fetchAir(m!, lon, lat), useFileRetry());
}

/** Rain and snow in steps of 15 minutes, for runs that have them; null without a place. */
export function useQuarters(m: WeatherManifest | undefined, at: { lon: number; lat: number } | null): Quarter[] | null {
  const run = hasQuarters(m) ? m : undefined;
  return useLoaded(at && keyFor(run, at.lon, at.lat), () => fetchQuarters(run!, at!.lon, at!.lat), useFileRetry());
}

/** Rain chances, UV and how unusual the temperature is, from the outlook run and from NBM. */
export function useOutlook(
  world: WeatherManifest | undefined,
  nbm: WeatherManifest | undefined,
  at: { lon: number; lat: number } | null,
): Outlook | null {
  const key = at && (world || nbm) ? `${world?.dir}:${nbm?.dir}:${at.lon},${at.lat}` : null;
  return useLoaded(key, () => fetchOutlook(world, nbm, at!.lon, at!.lat), useFileRetry());
}

/** Null where NOAA predicts no tides. */
export function useTides(lon: number, lat: number, timeMs: number): Tides | null {
  const day = tideDay(timeMs);
  return useLoaded(`tide${day}:${lon},${lat}`, () => fetchTides(lon, lat, day));
}

const KP_REFRESH_MS = 30 * 60e3;

export function useKp(nowMs: number): KpPeriod[] | null {
  return useLoaded(`kp${Math.floor(nowMs / KP_REFRESH_MS)}`, () => fetchKp());
}
