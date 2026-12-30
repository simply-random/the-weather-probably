import type { Feature, FeatureCollection } from 'geojson';
import type { SourceCredit } from '../../shared/SisterDrawerParts';
import { locale } from '../../src/i18n';
import type { SavedLocation } from '../../src/weather/favorites';
import { decodeField, nearestHourIndex } from '../../src/weather/fieldData';
import type { WeatherGrid } from '../../src/weather/types';
import { trt } from '../i18n';

export type HazardLevel = 'clear' | 'caution' | 'severe';

export type HazardReason =
  | 'freezing-rain'
  | 'thunderstorm'
  | 'snow'
  | 'icy-road'
  | 'heavy-rain'
  | 'rain'
  | 'fog'
  | 'crosswind'
  | 'gusts';

export interface RoadConditions {
  tempC: number | null;
  precipMm: number | null;
  precipProb: number | null;
  snowfallCm?: number | null;
  gustKmh: number | null;
  crosswindKmh?: number | null;
  visibilityM?: number | null;
  weatherCode?: number | null;
}

export interface HazardAssessment {
  level: HazardLevel;
  reasons: HazardReason[];
  score: number;
}

export interface RouteStop {
  index: number;
  lat: number;
  lon: number;
  coordIndex: number;
  timeFrac: number;
  distFrac: number;
  bearingDeg: number;
  etaHours: number;
  etaMs: number;
  etaIso: string;
  tempC: number | null;
  precipProb: number | null;
  precipMm: number | null;
  snowfallCm: number | null;
  gustKmh: number | null;
  windDirDeg: number | null;
  crosswindKmh: number | null;
  visibilityM: number | null;
  weatherCode: number | null;
  isDay: boolean | null;
  hazard: HazardLevel;
  reasons: HazardReason[];
  score: number;
}

export interface TripPlan {
  routeId: number;
  label: string;
  distanceKm: number;
  durationHours: number;
  isFallback: boolean;
  departMs: number;
  arriveMs: number;
  geometry: Array<[number, number]>;
  stops: RouteStop[];
  worstHazard: HazardLevel;
  riskScore: number;
  topReason: HazardReason | null;
}

export interface StopForecast {
  lat: number;
  lon: number;
  coordIndex: number;
  timeFrac: number;
  distFrac: number;
  bearingDeg: number;
  time: string[];
  tempC: Array<number | null>;
  precipProb: Array<number | null>;
  precipMm: Array<number | null>;
  snowfallCm: Array<number | null>;
  gustKmh: Array<number | null>;
  windDirDeg: Array<number | null>;
  visibilityM: Array<number | null>;
  weatherCode: Array<number | null>;
  isDay: Array<number | null>;
}

export interface TripCorridor {
  id: number;
  label: string;
  distanceKm: number;
  durationHours: number;
  isFallback: boolean;
  geometry: Array<[number, number]>;
  stops: StopForecast[];
}

export interface DepartureSlot {
  offsetHours: number;
  departMs: number;
  arriveMs: number;
  worstHazard: HazardLevel;
  score: number;
  avgRain: number;
  topReason: HazardReason | null;
}

export interface WeekendCandidate {
  place: SavedLocation;
  distanceKm: number;
  driveHours: number;
  weekendScore: number;
  maxTempC: number | null;
  minTempC: number | null;
  maxPrecipProb: number | null;
  totalPrecipMm: number;
  maxGustKmh: number | null;
  summary: string;
  summaryKey?: 'wet' | 'breezy' | 'dry' | 'fair';
  datesLabel: string;
  weekendDates?: string[];
}

export type TripOverlayKind = 'none' | 'precip' | 'wind';

export interface TripGfsManifest {
  dir: string;
  grid: WeatherGrid;
  sub: string;
  hours: Record<'precip' | 'wind', number[]>;
  layers: Record<'precip' | 'wind', { scale: number; offset?: number; vector?: boolean } | undefined>;
}

export function getTripSources(): SourceCredit[] {
  return [
    {
      id: 'osrm',
      name: 'OSRM Public Router',
      agency: 'OpenStreetMap (ODbL)',
      scope: trt('source.osrm'),
      url: 'https://project-osrm.org/',
    },
    {
      id: 'open-meteo',
      name: 'Open-Meteo Forecast',
      agency: 'CC BY 4.0 (NOAA / ECMWF / DWD)',
      scope: trt('source.openMeteo'),
      url: 'https://open-meteo.com/',
    },
    {
      id: 'gfs',
      name: 'NOAA GFS 0.25° Grids',
      agency: 'U.S. Government Public Domain',
      scope: trt('source.gfs'),
      url: 'https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast',
    },
  ];
}

export const TRIP_SOURCES: readonly SourceCredit[] = getTripSources();

const RAD = Math.PI / 180;

export function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const dLat = (b[1] - a[1]) * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(Math.max(0, 1 - s)));
}

export function bearingDeg(a: [number, number], b: [number, number]): number {
  const lat1 = a[1] * RAD;
  const lat2 = b[1] * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) / RAD) + 360) % 360;
}

export function computeCrosswindKmh(
  gustKmh: number | null,
  windDirDeg: number | null,
  roadBearingDeg: number,
): number | null {
  if (gustKmh === null || windDirDeg === null || !Number.isFinite(gustKmh) || !Number.isFinite(windDirDeg)) {
    return null;
  }
  const angleRad = ((windDirDeg - roadBearingDeg) * Math.PI) / 180;
  return Math.abs(gustKmh * Math.sin(angleRad));
}

export function hazardLevelLabel(level: HazardLevel): string {
  switch (level) {
    case 'clear':
      return trt('hazard.clear');
    case 'caution':
      return trt('hazard.caution');
    case 'severe':
      return trt('hazard.severe');
  }
}

export function hazardReasonLabel(reason: HazardReason): string {
  switch (reason) {
    case 'freezing-rain':
      return trt('reason.freezingRain');
    case 'thunderstorm':
      return trt('reason.thunderstorm');
    case 'snow':
      return trt('reason.snow');
    case 'icy-road':
      return trt('reason.icyRoad');
    case 'heavy-rain':
      return trt('reason.heavyRain');
    case 'rain':
      return trt('reason.rain');
    case 'fog':
      return trt('reason.fog');
    case 'crosswind':
      return trt('reason.crosswind');
    case 'gusts':
      return trt('reason.gusts');
  }
}

export function assessRoadHazard(c: RoadConditions): HazardAssessment {
  const precipMm = c.precipMm ?? 0;
  const precipProb = c.precipProb ?? 0;
  const snowfallCm = c.snowfallCm ?? 0;
  const gustKmh = c.gustKmh ?? 0;
  const crosswind = c.crosswindKmh ?? null;
  const visM = c.visibilityM ?? null;
  const code = c.weatherCode ?? null;
  const tempC = c.tempC;

  const severeReasons: HazardReason[] = [];
  const cautionReasons: HazardReason[] = [];
  let score = 0;

  if (code !== null && (code === 56 || code === 57 || code === 66 || code === 67)) {
    severeReasons.push('freezing-rain');
    score += 130;
  }
  if (code !== null && (code === 95 || code === 96 || code === 99)) {
    severeReasons.push('thunderstorm');
    score += 120;
  }
  if (snowfallCm >= 1.5 || code === 75 || code === 86) {
    severeReasons.push('snow');
    score += 105 + snowfallCm * 10;
  } else if (snowfallCm >= 0.2 || code === 71 || code === 73 || code === 77 || code === 85) {
    cautionReasons.push('snow');
    score += 45 + snowfallCm * 15;
  }

  const isSnowEvent =
    snowfallCm >= 0.2 || code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86;

  if (tempC !== null && tempC <= 0.5 && precipMm >= 0.4 && !isSnowEvent && !severeReasons.includes('freezing-rain')) {
    severeReasons.push('icy-road');
    score += 110;
  } else if (tempC !== null && tempC <= 1.5 && (precipMm >= 0.1 || precipProb >= 40) && !isSnowEvent) {
    cautionReasons.push('icy-road');
    score += 40;
  }

  if (!isSnowEvent && precipMm >= 4) {
    severeReasons.push('heavy-rain');
    score += 95 + precipMm * 4;
  } else if (!isSnowEvent && (precipMm >= 0.4 || precipProb >= 50)) {
    cautionReasons.push('rain');
    score += 25 + precipMm * 10 + precipProb * 0.25;
  } else if (!isSnowEvent) {
    score += precipProb * 0.2;
  }

  if (visM !== null && visM < 500) {
    severeReasons.push('fog');
    score += 95;
  } else if (visM !== null && visM < 1500) {
    cautionReasons.push('fog');
    score += 40;
  }

  if (crosswind !== null && crosswind >= 50) {
    severeReasons.push('crosswind');
    score += 90 + (crosswind - 50);
  } else if (crosswind !== null && crosswind >= 32) {
    cautionReasons.push('crosswind');
    score += 35 + (crosswind - 32);
  }

  if (gustKmh >= 65) {
    if (!severeReasons.includes('crosswind')) severeReasons.push('gusts');
    score += 85;
  } else if (gustKmh >= 42) {
    if (!cautionReasons.includes('crosswind') && !severeReasons.includes('crosswind')) cautionReasons.push('gusts');
    score += 30;
  }

  const level: HazardLevel = severeReasons.length > 0 ? 'severe' : cautionReasons.length > 0 ? 'caution' : 'clear';
  const reasons = [...severeReasons, ...cautionReasons];
  return { level, reasons, score: Math.round(score) };
}

export function classifyRoadHazard(
  precipMm: number | null,
  precipProb: number | null,
  gustKmh: number | null,
): HazardLevel {
  return assessRoadHazard({ tempC: null, precipMm, precipProb, gustKmh }).level;
}

export function recommendedStopCount(durationHours: number): number {
  if (!Number.isFinite(durationHours) || durationHours <= 0) return 4;
  return Math.max(4, Math.min(12, Math.round(durationHours / 0.85) + 1));
}

export interface SampledWaypoint {
  lon: number;
  lat: number;
  coordIndex: number;
  timeFrac: number;
  distFrac: number;
  bearingDeg: number;
}

/** Sample waypoints evenly by cumulative travel time (when OSRM segment durations exist) or arc-length distance. */
export function sampleRouteByDistance(
  coords: Array<[number, number]>,
  count = 6,
  segmentDurations?: number[],
): SampledWaypoint[] {
  if (coords.length === 0) return [];
  if (coords.length === 1) {
    return [{ lon: coords[0][0], lat: coords[0][1], coordIndex: 0, timeFrac: 0, distFrac: 0, bearingDeg: 0 }];
  }

  const n = coords.length;
  const cumDist = new Float64Array(n);
  for (let i = 1; i < n; i += 1) {
    cumDist[i] = cumDist[i - 1] + haversineKm(coords[i - 1], coords[i]);
  }
  const totalDist = cumDist[n - 1];

  const hasDurations = Array.isArray(segmentDurations) && segmentDurations.length === n - 1;
  const cumTime = new Float64Array(n);
  if (hasDurations) {
    for (let i = 1; i < n; i += 1) {
      const d = segmentDurations[i - 1];
      cumTime[i] = cumTime[i - 1] + (Number.isFinite(d) && d >= 0 ? d : 0);
    }
  }
  const totalTime = hasDurations ? cumTime[n - 1] : 0;
  const useTime = hasDurations && totalTime > 0;

  const targetCount = Math.max(2, Math.min(count, n));
  const out: SampledWaypoint[] = [];

  for (let s = 0; s < targetCount; s += 1) {
    const frac = s / (targetCount - 1);
    if (s === 0) {
      out.push({
        lon: coords[0][0],
        lat: coords[0][1],
        coordIndex: 0,
        timeFrac: 0,
        distFrac: 0,
        bearingDeg: bearingDeg(coords[0], coords[Math.min(1, n - 1)]),
      });
      continue;
    }
    if (s === targetCount - 1) {
      out.push({
        lon: coords[n - 1][0],
        lat: coords[n - 1][1],
        coordIndex: n - 1,
        timeFrac: 1,
        distFrac: 1,
        bearingDeg: bearingDeg(coords[Math.max(0, n - 2)], coords[n - 1]),
      });
      continue;
    }

    const metric = useTime ? cumTime : cumDist;
    const total = useTime ? totalTime : totalDist;
    if (total <= 0) {
      const idx = Math.round(frac * (n - 1));
      out.push({
        lon: coords[idx][0],
        lat: coords[idx][1],
        coordIndex: idx,
        timeFrac: frac,
        distFrac: frac,
        bearingDeg: bearingDeg(coords[Math.max(0, idx - 1)], coords[Math.min(n - 1, idx + 1)]),
      });
      continue;
    }

    const targetVal = frac * total;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (metric[mid] <= targetVal) lo = mid;
      else hi = mid;
    }
    const span = metric[hi] - metric[lo];
    const t = span > 0 ? Math.max(0, Math.min(1, (targetVal - metric[lo]) / span)) : 0;
    const lon = coords[lo][0] + (coords[hi][0] - coords[lo][0]) * t;
    const lat = coords[lo][1] + (coords[hi][1] - coords[lo][1]) * t;
    const coordIndex = t >= 0.5 ? hi : lo;
    const dAt = cumDist[lo] + (cumDist[hi] - cumDist[lo]) * t;
    const tAt = useTime ? cumTime[lo] + (cumTime[hi] - cumTime[lo]) * t : dAt;
    const distFrac = totalDist > 0 ? dAt / totalDist : frac;
    const timeFrac = useTime ? tAt / totalTime : distFrac;

    // Bearing over a short local window around the segment for stable highway heading
    const bPrev = coords[Math.max(0, lo - 1)];
    const bNext = coords[Math.min(n - 1, hi + 1)];
    out.push({
      lon,
      lat,
      coordIndex,
      timeFrac,
      distFrac,
      bearingDeg: bearingDeg(bPrev, bNext),
    });
  }

  return out;
}

export function sampleRouteCoords(coords: Array<[number, number]>, count = 6): Array<[number, number]> {
  return sampleRouteByDistance(coords, count).map((w) => [w.lon, w.lat]);
}

export function nearestIsoIndex(times: readonly string[], targetMs: number): number {
  if (!times.length) return 0;
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < times.length; i += 1) {
    const raw = times[i];
    const ms = Date.parse(raw.endsWith('Z') ? raw : `${raw}Z`);
    if (!Number.isFinite(ms)) continue;
    const diff = Math.abs(ms - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
}

interface RawRoute {
  label: string;
  distanceKm: number;
  durationHours: number;
  isFallback: boolean;
  geometry: Array<[number, number]>;
  waypoints: SampledWaypoint[];
}

export async function fetchTripCorridors(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
): Promise<TripCorridor[]> {
  const rawRoutes: RawRoute[] = [];

  try {
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${from.lon.toFixed(4)},${from.lat.toFixed(4)};${to.lon.toFixed(4)},${to.lat.toFixed(4)}` +
      `?overview=full&geometries=geojson&alternatives=true&annotations=duration`;
    const res = await fetch(url);
    if (res.ok) {
      const j = await res.json();
      const routes = Array.isArray(j?.routes) ? j.routes.slice(0, 3) : [];
      for (let i = 0; i < routes.length; i += 1) {
        const route = routes[i];
        const coords: Array<[number, number]> | undefined = route?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        const distanceKm = (route.distance ?? 0) / 1000;
        const durationHours = Math.max(0.25, (route.duration ?? 3600) / 3600);
        const segDurations: number[] | undefined = route?.legs?.[0]?.annotation?.duration;
        const stopCount = recommendedStopCount(durationHours);
        const waypoints = sampleRouteByDistance(coords, stopCount, segDurations);
        rawRoutes.push({
          label: i === 0 ? trt('routeFastest') : trt('routeAlt', { n: i }),
          distanceKm,
          durationHours,
          isFallback: false,
          geometry: coords,
          waypoints,
        });
      }
    }
  } catch {
    // fallback below
  }

  if (rawRoutes.length === 0) {
    const coords: Array<[number, number]> = [
      [from.lon, from.lat],
      [to.lon, to.lat],
    ];
    const distanceKm = haversineKm(coords[0], coords[1]);
    const durationHours = Math.max(0.5, distanceKm / 85);
    const stopCount = recommendedStopCount(durationHours);
    // Interpolate straight line into `stopCount` points so map & stops stay smooth
    const dense: Array<[number, number]> = [];
    for (let i = 0; i < stopCount; i += 1) {
      const f = i / (stopCount - 1);
      dense.push([from.lon + (to.lon - from.lon) * f, from.lat + (to.lat - from.lat) * f]);
    }
    rawRoutes.push({
      label: trt('routeDirect'),
      distanceKm,
      durationHours,
      isFallback: true,
      geometry: dense,
      waypoints: sampleRouteByDistance(dense, stopCount),
    });
  }

  // Batch all waypoints across all routes into one Open-Meteo request
  const flatWaypoints: SampledWaypoint[] = [];
  const slices: Array<{ start: number; len: number }> = [];
  for (const r of rawRoutes) {
    slices.push({ start: flatWaypoints.length, len: r.waypoints.length });
    flatWaypoints.push(...r.waypoints);
  }

  const hourlyByStop: Array<Record<string, unknown> | null> = new Array(flatWaypoints.length).fill(null);
  if (flatWaypoints.length > 0) {
    try {
      const lats = flatWaypoints.map((w) => w.lat.toFixed(3)).join(',');
      const lons = flatWaypoints.map((w) => w.lon.toFixed(3)).join(',');
      const wUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
        `&hourly=temperature_2m,precipitation_probability,precipitation,snowfall,weather_code,wind_gusts_10m,wind_direction_10m,visibility,is_day` +
        `&forecast_days=7`;
      const wRes = await fetch(wUrl);
      if (wRes.ok) {
        const wj = await wRes.json();
        const items = Array.isArray(wj) ? wj : [wj];
        for (let i = 0; i < Math.min(items.length, flatWaypoints.length); i += 1) {
          hourlyByStop[i] = items[i]?.hourly ?? null;
        }
      }
    } catch {
      // keep nulls on network error
    }
  }

  const arr = (obj: Record<string, unknown> | null, key: string): Array<number | null> =>
    Array.isArray(obj?.[key]) ? (obj[key] as Array<number | null>) : [];

  return rawRoutes.map((r, routeIdx) => {
    const { start, len } = slices[routeIdx];
    const stops: StopForecast[] = [];
    for (let i = 0; i < len; i += 1) {
      const wp = flatWaypoints[start + i];
      const h = hourlyByStop[start + i];
      stops.push({
        lat: wp.lat,
        lon: wp.lon,
        coordIndex: wp.coordIndex,
        timeFrac: wp.timeFrac,
        distFrac: wp.distFrac,
        bearingDeg: wp.bearingDeg,
        time: Array.isArray(h?.time) ? (h.time as string[]) : [],
        tempC: arr(h, 'temperature_2m'),
        precipProb: arr(h, 'precipitation_probability'),
        precipMm: arr(h, 'precipitation'),
        snowfallCm: arr(h, 'snowfall'),
        gustKmh: arr(h, 'wind_gusts_10m'),
        windDirDeg: arr(h, 'wind_direction_10m'),
        visibilityM: arr(h, 'visibility'),
        weatherCode: arr(h, 'weather_code'),
        isDay: arr(h, 'is_day'),
      });
    }
    return {
      id: routeIdx,
      label: r.label,
      distanceKm: r.distanceKm,
      durationHours: r.durationHours,
      isFallback: r.isFallback,
      geometry: r.geometry,
      stops,
    };
  });
}

export async function fetchTripCorridor(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
): Promise<TripCorridor> {
  const corridors = await fetchTripCorridors(from, to);
  return corridors[0];
}

/** Reverse a corridor for return-trip evaluation without extra API calls. */
export function buildReturnCorridor(corridor: TripCorridor): TripCorridor {
  const geomLen = corridor.geometry.length;
  const geometry = [...corridor.geometry].reverse();
  const stops: StopForecast[] = [...corridor.stops].reverse().map((sf) => ({
    ...sf,
    coordIndex: Math.max(0, geomLen - 1 - sf.coordIndex),
    timeFrac: Math.max(0, Math.min(1, 1 - sf.timeFrac)),
    distFrac: Math.max(0, Math.min(1, 1 - sf.distFrac)),
    bearingDeg: (sf.bearingDeg + 180) % 360,
  }));
  return {
    ...corridor,
    label: trt('routeReturn', { label: corridor.label }),
    geometry,
    stops,
  };
}

export function evaluateTripCorridor(
  corridor: TripCorridor,
  departOffsetHours: number,
  nowMs = Date.now(),
): TripPlan {
  const departMs = nowMs + departOffsetHours * 3600 * 1000;
  const arriveMs = departMs + corridor.durationHours * 3600 * 1000;
  const numOrNull = (v: number | null | undefined): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;

  const stops: RouteStop[] = corridor.stops.map((sf, idx) => {
    const frac = Number.isFinite(sf.timeFrac)
      ? sf.timeFrac
      : corridor.stops.length > 1
        ? idx / (corridor.stops.length - 1)
        : 0;
    const etaHours = departOffsetHours + frac * corridor.durationHours;
    const etaMs = departMs + frac * corridor.durationHours * 3600 * 1000;
    const etaIso = new Date(etaMs).toISOString();
    const hIdx = nearestIsoIndex(sf.time, etaMs);

    const tempC = numOrNull(sf.tempC[hIdx]);
    const precipProb = numOrNull(sf.precipProb[hIdx]);
    const precipMm = numOrNull(sf.precipMm[hIdx]);
    const snowfallCm = numOrNull(sf.snowfallCm?.[hIdx]);
    const gustKmh = numOrNull(sf.gustKmh[hIdx]);
    const windDirDeg = numOrNull(sf.windDirDeg?.[hIdx]);
    const visibilityM = numOrNull(sf.visibilityM?.[hIdx]);
    const weatherCode = numOrNull(sf.weatherCode?.[hIdx]);
    const rawDay = numOrNull(sf.isDay?.[hIdx]);
    const isDay = rawDay === null ? null : rawDay >= 0.5;
    const crosswindKmh = computeCrosswindKmh(gustKmh, windDirDeg, sf.bearingDeg ?? 0);

    const assessed = assessRoadHazard({
      tempC,
      precipMm,
      precipProb,
      snowfallCm,
      gustKmh,
      crosswindKmh,
      visibilityM,
      weatherCode,
    });

    return {
      index: idx,
      lat: sf.lat,
      lon: sf.lon,
      coordIndex: sf.coordIndex ?? 0,
      timeFrac: frac,
      distFrac: sf.distFrac ?? frac,
      bearingDeg: sf.bearingDeg ?? 0,
      etaHours,
      etaMs,
      etaIso,
      tempC,
      precipProb,
      precipMm,
      snowfallCm,
      gustKmh,
      windDirDeg,
      crosswindKmh,
      visibilityM,
      weatherCode,
      isDay,
      hazard: assessed.level,
      reasons: assessed.reasons,
      score: assessed.score,
    };
  });

  const worstHazard: HazardLevel = stops.some((s) => s.hazard === 'severe')
    ? 'severe'
    : stops.some((s) => s.hazard === 'caution')
      ? 'caution'
      : 'clear';

  const maxStopScore = stops.reduce((m, s) => Math.max(m, s.score), 0);
  const avgStopScore = stops.reduce((sum, s) => sum + s.score, 0) / Math.max(1, stops.length);
  const riskScore = Math.round(maxStopScore * 0.65 + avgStopScore * 0.35);

  // Pick the highest-priority reason from the worst-scoring stop
  const worstStop = stops.reduce<RouteStop | null>((best, s) => (!best || s.score > best.score ? s : best), null);
  const topReason = worstStop?.reasons[0] ?? null;

  return {
    routeId: corridor.id,
    label: corridor.label,
    distanceKm: corridor.distanceKm,
    durationHours: corridor.durationHours,
    isFallback: corridor.isFallback,
    departMs,
    arriveMs,
    geometry: corridor.geometry,
    stops,
    worstHazard,
    riskScore,
    topReason,
  };
}

export function scanDepartureWindows(
  corridor: TripCorridor,
  count = 48,
  stepHours = 1,
  nowMs = Date.now(),
): DepartureSlot[] {
  const slots: DepartureSlot[] = [];
  for (let i = 0; i < count; i += 1) {
    const offsetHours = i * stepHours;
    const p = evaluateTripCorridor(corridor, offsetHours, nowMs);
    const avgRain = Math.round(
      p.stops.reduce((s, x) => s + (x.precipProb ?? 0), 0) / Math.max(1, p.stops.length),
    );
    slots.push({
      offsetHours,
      departMs: p.departMs,
      arriveMs: p.arriveMs,
      worstHazard: p.worstHazard,
      score: p.riskScore,
      avgRain,
      topReason: p.topReason,
    });
  }
  return slots;
}

export async function planTripWeather(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
  departOffsetHours: number,
): Promise<TripPlan> {
  const corridor = await fetchTripCorridor(from, to);
  return evaluateTripCorridor(corridor, departOffsetHours);
}

function worseHazard(a: HazardLevel, b: HazardLevel): HazardLevel {
  if (a === 'severe' || b === 'severe') return 'severe';
  if (a === 'caution' || b === 'caution') return 'caution';
  return 'clear';
}

export function tripToGeoJson(
  plan: TripPlan | null,
  alternatives: TripPlan[] = [],
  selectedStopIdx: number | null = null,
): FeatureCollection {
  if (!plan) return { type: 'FeatureCollection', features: [] };
  const features: Feature[] = [];

  // Unselected alternative routes underneath
  for (const alt of alternatives) {
    if (alt.routeId === plan.routeId) continue;
    features.push({
      type: 'Feature',
      properties: { kind: 'alt-route', routeId: alt.routeId, hazard: alt.worstHazard },
      geometry: { type: 'LineString', coordinates: alt.geometry },
    });
  }

  // Per-leg colored segments for the active route
  const geom = plan.geometry;
  if (plan.stops.length >= 2 && geom.length >= 2) {
    for (let i = 0; i < plan.stops.length - 1; i += 1) {
      const a = plan.stops[i];
      const b = plan.stops[i + 1];
      const startIdx = Math.max(0, Math.min(geom.length - 1, a.coordIndex));
      const endIdx = Math.max(startIdx, Math.min(geom.length - 1, b.coordIndex));
      const segCoords: Array<[number, number]> = [[a.lon, a.lat]];
      for (let k = startIdx + 1; k < endIdx; k += 1) {
        segCoords.push(geom[k]);
      }
      segCoords.push([b.lon, b.lat]);
      const legHazard = worseHazard(a.hazard, b.hazard);
      features.push({
        type: 'Feature',
        properties: {
          kind: 'route',
          legIndex: i,
          hazard: legHazard,
          highlighted: selectedStopIdx !== null && (selectedStopIdx === i || selectedStopIdx === i + 1),
        },
        geometry: { type: 'LineString', coordinates: segCoords },
      });
    }
  } else {
    features.push({
      type: 'Feature',
      properties: { kind: 'route', legIndex: 0, hazard: plan.worstHazard, highlighted: false },
      geometry: { type: 'LineString', coordinates: geom },
    });
  }

  // Waypoint dots
  for (const s of plan.stops) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'stop',
        hazard: s.hazard,
        index: s.index,
        selected: selectedStopIdx === s.index,
      },
      geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
    });
  }

  return { type: 'FeatureCollection', features };
}

/** Rank saved places for the upcoming weekend using one batched Open-Meteo daily call. */
export async function fetchWeekendRankings(
  origin: { lat: number; lon: number },
  places: readonly SavedLocation[],
  nowMs = Date.now(),
): Promise<WeekendCandidate[]> {
  const candidates = places.slice(0, 8);
  if (candidates.length === 0) return [];

  const lats = candidates.map((p) => p.lat.toFixed(3)).join(',');
  const lons = candidates.map((p) => p.lon.toFixed(3)).join(',');
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_gusts_10m_max,weather_code` +
    `&forecast_days=7`;

  const res = await fetch(url);
  if (!res.ok) return [];
  const raw = await res.json();
  const items = Array.isArray(raw) ? raw : [raw];

  const out: WeekendCandidate[] = [];
  for (let i = 0; i < Math.min(candidates.length, items.length); i += 1) {
    const place = candidates[i];
    const d = items[i]?.daily;
    const times: string[] = Array.isArray(d?.time) ? d.time : [];
    // Find upcoming Saturday & Sunday indices
    const weekendIdxs: number[] = [];
    for (let k = 0; k < times.length; k += 1) {
      const dow = new Date(`${times[k]}T12:00:00Z`).getUTCDay();
      if (dow === 6 || dow === 0) {
        weekendIdxs.push(k);
        if (weekendIdxs.length === 2) break;
      }
    }
    if (weekendIdxs.length === 0 && times.length >= 2) {
      weekendIdxs.push(0, 1);
    }

    const pick = (key: string, idx: number): number | null => {
      const v = d?.[key]?.[idx];
      return typeof v === 'number' && Number.isFinite(v) ? v : null;
    };

    const maxTemps = weekendIdxs.map((k) => pick('temperature_2m_max', k)).filter((v): v is number => v !== null);
    const minTemps = weekendIdxs.map((k) => pick('temperature_2m_min', k)).filter((v): v is number => v !== null);
    const precipProbs = weekendIdxs
      .map((k) => pick('precipitation_probability_max', k))
      .filter((v): v is number => v !== null);
    const precipSums = weekendIdxs.map((k) => pick('precipitation_sum', k)).filter((v): v is number => v !== null);
    const gusts = weekendIdxs.map((k) => pick('wind_gusts_10m_max', k)).filter((v): v is number => v !== null);

    const maxTempC = maxTemps.length ? Math.max(...maxTemps) : null;
    const minTempC = minTemps.length ? Math.min(...minTemps) : null;
    const maxPrecipProb = precipProbs.length ? Math.max(...precipProbs) : null;
    const totalPrecipMm = precipSums.reduce((a, b) => a + b, 0);
    const maxGustKmh = gusts.length ? Math.max(...gusts) : null;

    // Score 0–100: dry, mild (18–26°C ideal), calm wind
    let score = 100;
    score -= (maxPrecipProb ?? 20) * 0.45;
    score -= Math.min(35, totalPrecipMm * 3.5);
    if (maxGustKmh !== null && maxGustKmh > 30) score -= Math.min(25, (maxGustKmh - 30) * 0.7);
    if (maxTempC !== null) {
      const comfortDiff = maxTempC < 16 ? 16 - maxTempC : maxTempC > 28 ? maxTempC - 28 : 0;
      score -= Math.min(25, comfortDiff * 1.4);
    }
    const weekendScore = Math.max(0, Math.min(100, Math.round(score)));

    const straightKm = haversineKm([origin.lon, origin.lat], [place.lon, place.lat]);
    const distanceKm = straightKm * 1.22;
    const driveHours = Math.max(0.25, distanceKm / 80);

    const summaryKey: 'wet' | 'breezy' | 'dry' | 'fair' =
      totalPrecipMm >= 8 || (maxPrecipProb ?? 0) >= 65
        ? 'wet'
        : (maxGustKmh ?? 0) >= 50
          ? 'breezy'
          : totalPrecipMm < 1 && (maxPrecipProb ?? 0) <= 25
            ? 'dry'
            : 'fair';

    const summary =
      summaryKey === 'wet'
        ? trt('weekendWet')
        : summaryKey === 'breezy'
          ? trt('weekendBreezy')
          : summaryKey === 'dry'
            ? trt('weekendDryClear')
            : trt('weekendMostlyFair');

    const weekendDates = weekendIdxs.map((k) => times[k]);
    const datesLabel =
      weekendDates.length > 0
        ? weekendDates
            .map((iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }))
            .join(' – ')
        : new Date(nowMs).toLocaleDateString(locale());

    out.push({
      place,
      distanceKm,
      driveHours,
      weekendScore,
      maxTempC,
      minTempC,
      maxPrecipProb,
      totalPrecipMm,
      maxGustKmh,
      summary,
      summaryKey,
      datesLabel,
      weekendDates,
    });
  }

  out.sort((a, b) => b.weekendScore - a.weekendScore);
  return out;
}

const GFS_BASE = 'https://theweatherprobably-gfs.pages.dev/forecast/gfs';

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer();
  }
  return buf;
}

export async function fetchTripOverlayManifest(): Promise<TripGfsManifest | null> {
  try {
    const latest = await fetch(`${GFS_BASE}/latest.json`).then((r) => (r.ok ? r.json() : null));
    const dir: string | undefined = latest?.dir ?? latest?.run;
    if (!dir) return null;
    const manifest = await fetch(`${GFS_BASE}/${dir}/manifest.json`).then((r) => (r.ok ? r.json() : null));
    const halfGrid: WeatherGrid | undefined = manifest?.half?.grid ?? manifest?.halfGrid;
    const grid: WeatherGrid | undefined = halfGrid ?? manifest?.grid;
    if (!grid) return null;
    const sub = halfGrid ? 'half/' : '';
    const pickHours = (layer: 'precip' | 'wind'): number[] =>
      Array.isArray(manifest?.hours)
        ? manifest.hours
        : manifest?.hours?.[layer] ?? manifest?.steps ?? [0];
    return {
      dir,
      grid,
      sub,
      hours: { precip: pickHours('precip'), wind: pickHours('wind') },
      layers: { precip: manifest?.layers?.precip, wind: manifest?.layers?.wind },
    };
  } catch {
    return null;
  }
}

export async function fetchTripOverlayField(
  manifest: TripGfsManifest,
  kind: 'precip' | 'wind',
  targetMs: number,
): Promise<{ grid: WeatherGrid; fields: Float32Array[] } | null> {
  const spec = manifest.layers[kind];
  const hours = manifest.hours[kind];
  if (!spec || !hours.length) return null;
  const idx = nearestHourIndex(manifest.dir, hours, targetMs);
  const hour = hours[idx] ?? hours[0] ?? 0;
  const hh = String(hour).padStart(3, '0');
  try {
    const res = await fetch(`${GFS_BASE}/${manifest.dir}/${manifest.sub}${kind}/${hh}.i16.gz`);
    if (!res.ok) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const fields = decodeField(raw, manifest.grid, {
      scale: spec.scale,
      offset: spec.offset ?? 0,
      vector: Boolean(spec.vector),
    });
    return { grid: manifest.grid, fields };
  } catch {
    return null;
  }
}
