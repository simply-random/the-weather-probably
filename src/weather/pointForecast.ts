import type { MeteogramPoint } from '../components/Meteogram';
import { calcHumidity } from './units';

export interface PointForecastHourly {
  t: number;
  temp: number;
  feels: number;
  dew: number;
  precip: number;
  windSpeed: number;
  windDir: number;
  gust: number;
  pressure: number;
  cloud: number;
  solar: number;
  wx: number;
  /** Simulated reflectivity; NaN for models without it. */
  radar: number;
}

const HALF_HOUR_MS = 30 * 60 * 1000;
const MAX_GAP_MS = 90 * 60 * 1000;
const PLACE_VALUES: Record<string, (pt: PointForecastHourly) => number> = {
  temp2m: (pt) => pt.temp,
  feels: (pt) => pt.feels,
  dew2m: (pt) => pt.dew,
  rh: (pt) => calcHumidity(pt.temp, pt.dew),
  wind10m: (pt) => pt.windSpeed,
  gust: (pt) => pt.gust,
  precip: (pt) => pt.precip,
  pressure: (pt) => pt.pressure,
  cloud: (pt) => pt.cloud,
  solar: (pt) => pt.solar,
  wx: (pt) => pt.wx,
  radar: (pt) => pt.radar,
};

/** The layer that place forecasts show while `layer` is on the map: some are only published for the map. */
export function placeLayerFor(layer: string): string {
  if (layer.startsWith('wind')) return 'wind10m';
  if (layer.endsWith('cloud')) return 'cloud';
  return layer in PLACE_VALUES ? layer : 'temp2m';
}

export function pointValueForLayer(pt: PointForecastHourly, layer: string): number {
  return PLACE_VALUES[layer]?.(pt) ?? NaN;
}

/** Hourly points from `startMs`; empty when the point forecast does not cover that time. */
export function slicePointMeteogram(
  pf: { hourly: PointForecastHourly[] },
  layer: string,
  startMs: number,
  count: number,
): MeteogramPoint[] {
  const startIdx = pf.hourly.findIndex((pt) => pt.t >= startMs - HALF_HOUR_MS);
  if (startIdx < 0 || pf.hourly[startIdx].t - startMs > MAX_GAP_MS) return [];
  return pf.hourly.slice(startIdx, startIdx + count).map((pt) => ({
    t: pt.t,
    temp: pt.temp,
    feels: pt.feels,
    precip: pt.precip,
    windSpeed: pt.windSpeed,
    windDir: pt.windDir,
    gust: pt.gust,
    wx: pt.wx,
    cloud: pt.cloud,
    activeVal: pointValueForLayer(pt, layer),
  }));
}

/** Conditions at `targetMs`; null when the point forecast does not cover that time. */
export function buildPointSnapshot(pf: { hourly: PointForecastHourly[] }, targetMs: number): PointForecastHourly | null {
  return pointNear(pf.hourly, targetMs, MAX_GAP_MS);
}

/** The hour closest to `targetMs`, or null if none is within `maxGapMs`. */
export function pointNear(
  hourly: PointForecastHourly[],
  targetMs: number,
  maxGapMs: number,
): PointForecastHourly | null {
  let best: PointForecastHourly | null = null;
  let bestDiff = Infinity;
  for (const pt of hourly) {
    const d = Math.abs(pt.t - targetMs);
    if (d < bestDiff) {
      bestDiff = d;
      best = pt;
    }
  }
  return bestDiff <= maxGapMs ? best : null;
}

/** Attach the min–max spread across all available models to each meteogram point covered by at least two models. */
export function attachModelSpread(
  points: MeteogramPoint[],
  byModel: Record<string, PointForecastHourly[]>,
  maxGapMs = 3 * 3600e3,
): MeteogramPoint[] {
  const series = Object.values(byModel);
  if (series.length < 2 || !points.length) return points;
  return points.map((p) => {
    let tempMin = Number.isFinite(p.temp) ? p.temp : Infinity;
    let tempMax = Number.isFinite(p.temp) ? p.temp : -Infinity;
    let windMin = Number.isFinite(p.windSpeed) ? p.windSpeed : Infinity;
    let windMax = Number.isFinite(p.windSpeed) ? p.windSpeed : -Infinity;
    let precipMax = Number.isFinite(p.precip) ? p.precip : 0;
    let models = 0;
    for (const hourly of series) {
      const pt = pointNear(hourly, p.t, maxGapMs);
      if (!pt) continue;
      models += 1;
      if (Number.isFinite(pt.temp)) {
        if (pt.temp < tempMin) tempMin = pt.temp;
        if (pt.temp > tempMax) tempMax = pt.temp;
      }
      if (Number.isFinite(pt.windSpeed)) {
        if (pt.windSpeed < windMin) windMin = pt.windSpeed;
        if (pt.windSpeed > windMax) windMax = pt.windSpeed;
      }
      if (Number.isFinite(pt.precip) && pt.precip > precipMax) precipMax = pt.precip;
    }
    if (models < 2 || !Number.isFinite(tempMin)) return p;
    return {
      ...p,
      spread: {
        tempMin,
        tempMax,
        windMin: Number.isFinite(windMin) ? windMin : NaN,
        windMax: Number.isFinite(windMax) ? windMax : NaN,
        precipMax,
        models,
      },
    };
  });
}
