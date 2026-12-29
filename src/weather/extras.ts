import { gridIndex, validTime, windFrom } from './fieldData';
import { decodeBlock, fetchPlaceLayers, placeFile } from './place';
import type { WeatherGrid, WeatherManifest } from './types';

/** Sea and particle forecasts for one place, from the data sets that aren't weather models. */

const HOUR_MS = 3600e3;
const DAY_MS = 24 * HOUR_MS;

export interface SeaHour {
  t: number;
  wave: number;
  period: number;
  /** Where the waves come from, in degrees. */
  dir: number;
  swell: number;
  swellPeriod: number;
  swellDir: number;
  temp: number;
}

export interface AirHour {
  t: number;
  pm25: number;
  pm10: number;
  dust: number;
}

/** Waves this close are about the place's own shore: a bit more than one cell of the wave model. */
export const MAX_SURF_KM = 35;
/** The model has no water in fjords and bays, so towns there get the sea outside, with how far off it is. */
const MAX_SEA_KM = 65;
const KM_PER_DEG = 111.2;

export interface GridCell {
  row: number;
  col: number;
  km: number;
  /** Direction from the place, in degrees. */
  bearing: number;
}

export interface Sea {
  hours: SeaHour[];
  km: number;
  bearing: number;
}

/** Grid points of a worldwide grid within reach of a place, closest first. */
export function cellsNear(grid: WeatherGrid, lon: number, lat: number, maxKm = MAX_SEA_KM): GridCell[] {
  if (grid.type !== 'll') return [];
  const [r, c] = gridIndex(grid, lon, lat);
  const kmRow = grid.step * KM_PER_DEG;
  const kmCol = kmRow * Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  const cells: GridCell[] = [];
  for (let row = Math.ceil(r - maxKm / kmRow); row <= r + maxKm / kmRow; row += 1) {
    if (row < 0 || row > grid.ny - 1) continue;
    for (let col = Math.ceil(c - maxKm / kmCol); col <= c + maxKm / kmCol; col += 1) {
      const [north, east] = [(r - row) * kmRow, (col - c) * kmCol];
      const km = Math.hypot(north, east);
      const bearing = (Math.atan2(east, north) * 180) / Math.PI;
      if (km <= maxKm) cells.push({ row, col: ((col % grid.nx) + grid.nx) % grid.nx, km, bearing });
    }
  }
  return cells.sort((a, b) => a.km - b.km);
}

/** Waves at the sea point closest to a place; null when there is none nearby. */
export async function fetchSea(m: WeatherManifest, lon: number, lat: number): Promise<Sea | null> {
  if (!m.points) return null;
  const { block } = m.points;
  for (const { row, col, km, bearing } of cellsNear(m.grid, lon, lat)) {
    // The last row belongs to the block before it
    const br = Math.min(Math.floor(row / block), Math.ceil((m.grid.ny - 1) / block) - 1);
    const bc = Math.floor(col / block);
    const raw = await placeFile(m, `points/${br}_${bc}.i16.gz`);
    const layers = decodeBlock(raw, m, (at) => at(row - br * block, col - bc * block));
    const hours = m.steps.map((h): SeaHour => {
      const one = (id: string) => layers.get(id)?.get(h)?.[0] ?? NaN;
      const from = (id: string) => {
        const [u, v] = layers.get(id)?.get(h) ?? [NaN, NaN];
        return windFrom(u, v);
      };
      return {
        t: validTime(m.dir, h),
        wave: one('wave'),
        period: one('waveperiod'),
        dir: from('wavedir'),
        swell: one('swell'),
        swellPeriod: one('swellperiod'),
        swellDir: from('swelldir'),
        temp: one('seatemp'),
      };
    });
    if (hours.some((p) => Number.isFinite(p.wave))) return { hours, km, bearing };
  }
  return null;
}

export async function fetchAir(m: WeatherManifest, lon: number, lat: number): Promise<AirHour[] | null> {
  const layers = await fetchPlaceLayers(m, lon, lat);
  return (
    layers &&
    m.steps.map((h) => {
      const one = (id: string) => layers.get(id)?.get(h)?.[0] ?? NaN;
      return { t: validTime(m.dir, h), pm25: one('pm25'), pm10: one('pm10'), dust: one('dust') };
    })
  );
}

/** The forecast time closest to `ms`; null when the forecast doesn't reach it. */
export function hourNear<T extends { t: number }>(hours: T[], ms: number): T | null {
  let best: T | null = null;
  for (const h of hours) if (!best || Math.abs(h.t - ms) < Math.abs(best.t - ms)) best = h;
  return best && Math.abs(best.t - ms) <= 3 * HOUR_MS ? best : null;
}

/** The hours in the day that starts at `ms`. */
export function dayFrom<T extends { t: number }>(hours: T[], ms: number): T[] {
  return hours.filter((h) => h.t >= ms - 1.5 * HOUR_MS && h.t <= ms + DAY_MS);
}

export const AIR_LEVELS = ['good', 'moderate', 'sensitive', 'unhealthy', 'veryUnhealthy', 'hazardous'] as const;
export type AirLevel = (typeof AIR_LEVELS)[number];

export const AIR_LEVEL_COLOURS: Record<AirLevel, string> = {
  good: '#5fb56f',
  moderate: '#e3cf45',
  sensitive: '#ee9a33',
  unhealthy: '#dd3f3a',
  veryUnhealthy: '#8f3f97',
  hazardous: '#6b1527',
};

/** Upper ends of the US EPA's levels but the last (since 2024), for means over 24 hours in µg/m³. */
export const PM25_LIMITS = [9, 35.4, 55.4, 125.4, 225.4];
export const PM10_LIMITS = [54, 154, 254, 354, 424];

/** The worse of the levels for fine and coarse particles over a day; null unless most of the day is covered. */
export function airLevel(day: AirHour[]): AirLevel | null {
  const covered = day.filter((h) => Number.isFinite(h.pm25) && Number.isFinite(h.pm10));
  if (covered.length < 2 || covered[covered.length - 1].t - covered[0].t < 18 * HOUR_MS) return null;
  const mean = (id: 'pm25' | 'pm10') => covered.reduce((sum, h) => sum + h[id], 0) / covered.length;
  const step = (v: number, limits: number[]) => {
    const i = limits.findIndex((limit) => v <= limit);
    return i < 0 ? limits.length : i;
  };
  return AIR_LEVELS[Math.max(step(mean('pm25'), PM25_LIMITS), step(mean('pm10'), PM10_LIMITS))];
}

export interface AirSummary {
  at: AirHour;
  level: AirLevel | null;
  /** True when the 24h level is unhealthy at least for sensitive groups. */
  notable: boolean;
}

/** Snapshot and 24-hour EPA level for particle pollution around `timeMs`. */
export function airSummary(air: AirHour[] | null, timeMs: number): AirSummary | null {
  if (!air?.length) return null;
  const at = hourNear(air, timeMs);
  if (!at || !Number.isFinite(at.pm25)) return null;
  const level = airLevel(dayFrom(air, timeMs));
  const notable = level !== null && level !== 'good' && level !== 'moderate';
  return { at, level, notable };
}
