import { useEffect, useMemo, useState } from 'react';
import type { ModelCompareRow } from '../components/ForecastModal';
import { compareDays, placeDaily, type Agreement, type DailyRow } from '../weather/daily';
import { MEAN_PRECIP_MODELS, fetchPlaceHourly, loadPlace, type PlaceForecast } from '../weather/place';
import { pointNear, pointValueForLayer, type PointForecastHourly } from '../weather/pointForecast';
import { MODELS, type WeatherManifest } from '../weather/types';
import { localTime } from '../weather/zone';
import { useFileRetry } from './useFileRetry';

/** Models further than this from the requested time are left out of comparisons. */
const MAX_COMPARE_GAP_MS = 3 * 3600e3;

export interface PlaceState {
  forecast: PlaceForecast | null;
  daily: DailyRow[];
  /** By day, for the days that more than one model covers. */
  agreement: Map<string, Agreement>;
  loading: boolean;
  compare: ModelCompareRow[];
  /** Hourly series for every available model at this place, for spread bands. */
  byModel: Record<string, PointForecastHourly[]>;
}

/** The selected place's forecast from `manifest`, continued by the models `next`, and what the other models say at `timeMs`. */
export function usePlace(
  place: { lon: number; lat: number } | null,
  manifest: WeatherManifest | null,
  next: string[],
  runs: Record<string, WeatherManifest>,
  layer: string,
  timeMs: number,
  nowMs: number,
  { zone, ready }: { zone: string | undefined; ready: boolean },
  refreshRun: () => Promise<boolean>,
): PlaceState {
  const [loaded, setLoaded] = useState<{ key: string; forecast: PlaceForecast | null } | null>(null);
  const [others, setOthers] = useState<{ place: string; byModel: Record<string, PointForecastHourly[]> } | null>(null);
  const lon = place?.lon;
  const lat = place?.lat;
  const placeKey = `${lon},${lat}`;
  // Not the run: a newer run of the same model replaces the numbers without a loading state
  const key = `${placeKey}:${manifest?.model}`;
  const nextIds = next.join();
  const retry = useFileRetry();

  useEffect(() => {
    if (lon === undefined || lat === undefined || !manifest) return;
    let live = true;
    loadPlace(manifest, lon, lat, nextIds ? nextIds.split(',') : [])
      .catch(() => null)
      .then((forecast) => {
        if (!live) return;
        setLoaded({ key, forecast });
        if (manifest.points && (!forecast || forecast.missed)) void refreshRun();
      });
    return () => {
      live = false;
    };
  }, [key, lon, lat, manifest, nextIds, refreshRun, retry]);

  useEffect(() => {
    if (lon === undefined || lat === undefined) return;
    let live = true;
    Promise.all(
      Object.values(runs).map(async (run) => {
        const hourly = await fetchPlaceHourly(run, lon, lat).catch(() => null);
        return hourly ? ([run.model, hourly] as const) : null;
      }),
    ).then((entries) => {
      if (!live) return;
      setOthers({ place: placeKey, byModel: Object.fromEntries(entries.filter((e) => e !== null)) });
    });
    return () => {
      live = false;
    };
  }, [placeKey, lon, lat, runs, retry]);

  const compare = useMemo(() => {
    if (others?.place !== placeKey) return [];
    return MODELS.flatMap((m): ModelCompareRow[] => {
      const pt = pointNear(others.byModel[m.id] ?? [], timeMs, MAX_COMPARE_GAP_MS);
      return pt
        ? [{
            model: m.label,
            temp: pt.temp,
            wind: pt.windSpeed,
            precip: pt.precip,
            cloud: pt.cloud,
            activeVal: pointValueForLayer(pt, layer),
          }]
        : [];
    });
  }, [others, placeKey, layer, timeMs]);

  // Shown only once the place's clock is known: days and hours would jump otherwise
  const current = ready && loaded?.key === key ? loaded : null;
  const forecast = current?.forecast ?? null;
  const today = localTime(nowMs, zone).day;
  const daily = useMemo(
    () => (forecast ? placeDaily(forecast.long.hourly, MEAN_PRECIP_MODELS.has(forecast.long.model), nowMs, zone) : []),
    // Only the date matters, not every minute
    [forecast, zone, today],
  );
  const agreement = useMemo(() => {
    if (!forecast || others?.place !== placeKey) return new Map<string, Agreement>();
    const rest = Object.entries(others.byModel)
      .filter(([model]) => model !== forecast.long.model)
      .map(([model, hourly]) => ({ hourly, rows: placeDaily(hourly, MEAN_PRECIP_MODELS.has(model), nowMs, zone) }));
    return compareDays({ hourly: forecast.long.hourly, rows: daily }, rest, zone);
  }, [forecast, daily, others, placeKey, zone]);

  const byModel = others?.place === placeKey ? others.byModel : {};

  return { forecast, daily, agreement, loading: Boolean(place) && !current, compare, byModel };
}
