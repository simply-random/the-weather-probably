import { validTime } from './fieldData';
import { fetchPlaceLayers } from './place';
import type { PointForecastHourly } from './pointForecast';
import type { WeatherManifest } from './types';
import { precipType } from './units';

/** Rain and snow in the next hours, from the runs that have it in steps of 15 minutes (HRRR). */

const HOUR_MS = 3600e3;
const QUARTER_MS = HOUR_MS / 4;
export const SOON_HOURS = 3;
/** Fewer than this many ahead (an hour) say too little. */
const MIN_AHEAD = 4;
const FREEZING_C = 1;

export interface Quarter {
  from: number;
  to: number;
  /** Mean over the 15 minutes, in mm/h. */
  rate: number;
}

export const hasQuarters = (m: WeatherManifest | undefined) => Boolean(m?.layers.rain15);

export async function fetchQuarters(m: WeatherManifest, lon: number, lat: number): Promise<Quarter[] | null> {
  const byHour = (await fetchPlaceLayers(m, lon, lat))?.get('rain15');
  if (!byHour) return null;
  return [...byHour]
    .map(([hour, [rate]]) => ({ from: validTime(m.dir, hour) - QUARTER_MS, to: validTime(m.dir, hour), rate }))
    .filter((q) => Number.isFinite(q.rate));
}

/** The quarters from the current one on; empty when the run is too old to tell about the next hour. */
export function quartersAhead(quarters: Quarter[], nowMs: number, hours = Infinity): Quarter[] {
  const ahead = quarters.filter((q) => q.to > nowMs && q.from < nowMs + hours * HOUR_MS);
  return ahead.length >= MIN_AHEAD && ahead[0].from <= nowMs ? ahead : [];
}

/** The hours of a forecast with those that `quarters` cover replaced by them, to tell more closely when rain starts and ends. */
export function withQuarters(hourly: PointForecastHourly[], quarters: Quarter[], nowMs: number): PointForecastHourly[] {
  const ahead = quartersAhead(quarters, nowMs);
  if (!ahead.length || !hourly.length) return hourly;
  const fine = ahead.map((q): PointForecastHourly => {
    const near = hourly
      .filter((p) => Math.abs(p.t - q.from) <= 1.5 * HOUR_MS)
      .sort((a, b) => Math.abs(a.t - q.from) - Math.abs(b.t - q.from));
    // The hour itself can be dry in a forecast of snapshots, so its kind of weather may be told by the one beside it
    const kind = near.find((p) => precipType(p.wx));
    const base = near[0] ?? hourly[0];
    return { ...base, t: q.from, precip: q.rate, wx: kind?.wx ?? (base.temp <= FREEZING_C ? 41 : 31) };
  });
  const end = ahead[ahead.length - 1].to;
  return [...fine, ...hourly.filter((p) => p.t >= end)];
}
