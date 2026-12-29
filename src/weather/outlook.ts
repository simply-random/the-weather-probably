import { validTime } from './fieldData';
import { fetchPlaceLayers, type PlaceLayers } from './place';
import { sunAltitude } from './sky';
import type { WeatherManifest } from './types';
import { localTime } from './zone';

/** How likely rain is, how strong the sun gets, and how the temperature compares with the usual, for one place. */

const HOUR_MS = 3600e3;
/** Both the chances and the sun's strength are for the six hours up to their step. */
const BLOCK_MS = 6 * HOUR_MS;
const UV_STEP_MS = HOUR_MS / 2;
/** Fewer comparisons than this say little about a whole day. */
const MIN_USUAL = 2;
/** Half hours from 10 AM to 3 PM a day needs, or its strongest sun may be missing. */
const MIN_NOON_SAMPLES = 8;

export interface ChanceBlock {
  from: number;
  to: number;
  /** Chance of rain or snow in these hours, in percent. */
  pct: number;
  source: string;
}

export interface Outlook {
  chances: ChanceBlock[];
  /** UV index there would be with the sun overhead. */
  uvBase: Array<{ from: number; to: number; value: number }>;
  /** Degrees (°C) above the usual for the date and hour. */
  unusual: Array<{ t: number; value: number }>;
}

export interface DayOutlook {
  /** The highest of the day's chances, leaving out hours that are over. */
  chance?: number;
  uv?: { value: number; ms: number };
  unusual?: number;
}

function series(layers: PlaceLayers | null, m: WeatherManifest | undefined, id: string): Array<{ t: number; value: number }> {
  if (!m) return [];
  return [...(layers?.get(id) ?? [])]
    .map(([hour, [value]]) => ({ t: validTime(m.dir, hour), value }))
    .filter((p) => Number.isFinite(p.value));
}

/** NBM's chances are tuned with past forecasts, so they come first where it has the place; the worldwide ones go on. */
export function readOutlook(
  world: { run: WeatherManifest; layers: PlaceLayers } | null,
  nbm: { run: WeatherManifest; layers: PlaceLayers } | null,
): Outlook {
  const blocks = (from: typeof world, source: string): ChanceBlock[] =>
    series(from?.layers ?? null, from?.run, 'pop').map(({ t, value }) => ({ from: t - BLOCK_MS, to: t, pct: value, source }));
  const first = blocks(nbm, 'NBM');
  const reach = first.length ? first[first.length - 1].to : -Infinity;
  return {
    chances: [...first, ...blocks(world, 'GEFS').filter((b) => b.from >= reach)],
    uvBase: series(world?.layers ?? null, world?.run, 'uvbase').map(({ t, value }) => ({ from: t - BLOCK_MS, to: t, value })),
    unusual: series(world?.layers ?? null, world?.run, 'anomaly'),
  };
}

export async function fetchOutlook(
  world: WeatherManifest | undefined,
  nbm: WeatherManifest | undefined,
  lon: number,
  lat: number,
): Promise<Outlook | null> {
  const read = async (run: WeatherManifest | undefined) => {
    const layers = run && (await fetchPlaceLayers(run, lon, lat).catch(() => null));
    return layers ? { run, layers } : null;
  };
  const [a, b] = await Promise.all([read(world), read(nbm?.points?.layers.includes('pop') ? nbm : undefined)]);
  return a || b ? readOutlook(a, b) : null;
}

/** Members of an ensemble can't tell 41% from 43%. */
export const roundChance = (pct: number) => Math.round(pct / 5) * 5;

export function chanceAt(o: Outlook | null, ms: number): ChanceBlock | null {
  return o?.chances.find((b) => b.from <= ms && ms < b.to) ?? null;
}

/** UV index at a moment: the sun's height counts, and the ozone and clouds of the hours around it. */
export function uvAt(o: Outlook | null, lat: number, lon: number, ms: number): number {
  const base = o?.uvBase.find((b) => b.from <= ms && ms < b.to);
  if (!base) return NaN;
  const height = Math.sin((sunAltitude(lat, lon, ms) * Math.PI) / 180);
  return height > 0 ? base.value * height ** 2.42 : 0;
}

/** What to say about each local day, by its date. */
export function outlookDays(o: Outlook | null, lat: number, lon: number, zone: string | undefined, nowMs: number): Map<string, DayOutlook> {
  const days = new Map<string, DayOutlook>();
  if (!o) return days;
  const dayOf = (ms: number) => {
    const key = localTime(ms, zone).day;
    let day = days.get(key);
    if (!day) days.set(key, (day = {}));
    return day;
  };
  for (const b of o.chances) {
    if (b.to <= nowMs) continue;
    const day = dayOf(Math.max((b.from + b.to) / 2, nowMs));
    day.chance = Math.max(day.chance ?? 0, b.pct);
  }

  const noon = new Map<DayOutlook, number>();
  for (const b of o.uvBase) {
    for (let ms = b.from; ms < b.to; ms += UV_STEP_MS) {
      const day = dayOf(ms);
      const { hour } = localTime(ms, zone);
      if (hour >= 10 && hour < 15) noon.set(day, (noon.get(day) ?? 0) + 1);
      const value = uvAt(o, lat, lon, ms);
      if (!(day.uv && day.uv.value >= value)) day.uv = { value, ms };
    }
  }

  const unusual = new Map<DayOutlook, number[]>();
  for (const { t, value } of o.unusual) {
    const day = dayOf(t);
    unusual.set(day, [...(unusual.get(day) ?? []), value]);
  }
  for (const day of days.values()) {
    if ((noon.get(day) ?? 0) < MIN_NOON_SAMPLES) delete day.uv;
    const values = unusual.get(day) ?? [];
    if (values.length >= MIN_USUAL) day.unusual = values.reduce((a, b) => a + b, 0) / values.length;
  }
  return days;
}

export const UV_LEVELS = ['low', 'moderate', 'high', 'veryHigh', 'extreme'] as const;

/** The WHO's names for the index. */
export function uvLevel(uv: number): (typeof UV_LEVELS)[number] {
  const n = Math.round(uv);
  return UV_LEVELS[n >= 11 ? 4 : n >= 8 ? 3 : n >= 6 ? 2 : n >= 3 ? 1 : 0];
}
