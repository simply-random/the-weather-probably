import { MAP_CITIES } from '../../src/weather/cities';
import { sampleField } from '../../src/weather/fieldData';
import type { BaselineGrids } from './client';

export interface AnalogCity {
  name: string;
  lat: number;
  lon: number;
  distanceKm: number;
  similarityPct: number;
  summerDiffC: number;
  winterDiffC: number;
}

interface RefCity {
  name: string;
  lat: number;
  lon: number;
}

// Supplement MAP_CITIES with well-known reference cities across climate zones
const EXTRA_CITIES: RefCity[] = [
  { name: 'Lisbon', lat: 38.7223, lon: -9.1393 },
  { name: 'Seville', lat: 37.3891, lon: -5.9845 },
  { name: 'Marseille', lat: 43.2965, lon: 5.3698 },
  { name: 'Milan', lat: 45.4642, lon: 9.19 },
  { name: 'Vienna', lat: 48.2082, lon: 16.3738 },
  { name: 'Warsaw', lat: 52.2297, lon: 21.0122 },
  { name: 'Oslo', lat: 59.9139, lon: 10.7522 },
  { name: 'Helsinki', lat: 60.1699, lon: 24.9384 },
  { name: 'Raleigh', lat: 35.7796, lon: -78.6382 },
  { name: 'Memphis', lat: 35.1495, lon: -90.049 },
  { name: 'San Diego', lat: 32.7157, lon: -117.1611 },
  { name: 'Tampa', lat: 27.9506, lon: -82.4572 },
  { name: 'Havana', lat: 23.1136, lon: -82.3666 },
  { name: 'Riyadh', lat: 24.7136, lon: 46.6753 },
  { name: 'Karachi', lat: 24.8607, lon: 67.0011 },
  { name: 'Taipei', lat: 25.033, lon: 121.5654 },
  { name: 'Manila', lat: 14.5995, lon: 120.9842 },
  { name: 'Ho Chi Minh City', lat: 10.8231, lon: 106.6297 },
  { name: 'Brisbane', lat: -27.4698, lon: 153.0251 },
  { name: 'Cape Town', lat: -33.9249, lon: 18.4241 },
  { name: 'Montevideo', lat: -34.9011, lon: -56.1645 },
];

const REFERENCE_CITIES: RefCity[] = [
  ...MAP_CITIES.map((c) => ({ name: c.name, lat: c.lat, lon: c.lon })),
  ...EXTRA_CITIES,
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Find the present-day city whose 1985-2014 climate best matches a place's
 * projected future (summerTemp, winterTemp, annualPrecip).
 *
 * Excludes cities within 120 km of the target so a city never matches itself.
 */
export function findClimateAnalog(
  baseline: BaselineGrids,
  targetLat: number,
  targetLon: number,
  projectedSummerC: number,
  projectedWinterC: number,
  projectedPrecipMm: number,
): AnalogCity | null {
  if (!Number.isFinite(projectedSummerC) || !Number.isFinite(projectedWinterC)) return null;

  const g = baseline.grid;
  let best: { city: RefCity; score: number; distKm: number; sDiff: number; wDiff: number } | null = null;

  for (const city of REFERENCE_CITIES) {
    const distKm = haversineKm(targetLat, targetLon, city.lat, city.lon);
    if (distKm < 120) continue;

    const cSummer = sampleField(baseline.summer, g, city.lon, city.lat);
    const cWinter = sampleField(baseline.winter, g, city.lon, city.lat);
    const cPrecip = sampleField(baseline.precip, g, city.lon, city.lat);
    if (!Number.isFinite(cSummer) || !Number.isFinite(cWinter)) continue;

    const sDiff = cSummer - projectedSummerC;
    const wDiff = cWinter - projectedWinterC;
    // Log-ratio precipitation distance so arid vs humid climates stay distinct
    const pDiff =
      Number.isFinite(cPrecip) && Number.isFinite(projectedPrecipMm)
        ? Math.abs(Math.log(Math.max(cPrecip, 50) / Math.max(projectedPrecipMm, 50))) * 3.5
        : 0;

    // Slight preference for closer analogs in the same hemisphere when climate scores tie
    const hemiPenalty = targetLat * city.lat < -100 ? 0.6 : 0;
    const score = Math.hypot(sDiff * 1.15, wDiff * 1.0, pDiff) + hemiPenalty + Math.min(distKm / 12000, 0.8);

    if (!best || score < best.score) {
      best = { city, score, distKm, sDiff, wDiff };
    }
  }

  if (!best) return null;
  const similarityPct = Math.round(Math.max(15, Math.min(99, 100 * Math.exp(-best.score / 7.5))));

  return {
    name: best.city.name,
    lat: best.city.lat,
    lon: best.city.lon,
    distanceKm: Math.round(best.distKm),
    similarityPct,
    summerDiffC: best.sDiff,
    winterDiffC: best.wDiff,
  };
}
