export interface SavedLocation {
  id: string;
  name: string;
  subtitle?: string;
  lon: number;
  lat: number;
}

const FAVORITES_KEY = 'twp.favorites.v1';

export function loadFavorites(): SavedLocation[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedLocation =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.lon === 'number' &&
        typeof item.lat === 'number',
    );
  } catch {
    return [];
  }
}

export function saveFavorites(list: SavedLocation[]): void {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function isFavorite(list: SavedLocation[], lon: number, lat: number): boolean {
  return list.some((item) => Math.abs(item.lon - lon) <= 0.05 && Math.abs(item.lat - lat) <= 0.05);
}

const idOf = (lon: number, lat: number) => `${lat.toFixed(3)},${lon.toFixed(3)}`;

export function toggleFavorite(list: SavedLocation[], loc: Omit<SavedLocation, 'id'>): SavedLocation[] {
  if (isFavorite(list, loc.lon, loc.lat)) {
    return list.filter((item) => !(Math.abs(item.lon - loc.lon) <= 0.05 && Math.abs(item.lat - loc.lat) <= 0.05));
  }
  return [...list, { ...loc, id: idOf(loc.lon, loc.lat) }];
}

/** Move one place to position `to`, held within the list. */
export function moveFavorite(list: SavedLocation[], id: string, to: number): SavedLocation[] {
  const from = list.findIndex((item) => item.id === id);
  const at = Math.max(0, Math.min(list.length - 1, to));
  if (from < 0 || from === at) return list;
  const next = list.filter((item) => item.id !== id);
  next.splice(at, 0, list[from]);
  return next;
}

const FILE_APP = 'The Weather, Probably';
const FILE_VERSION = 1;
export const FAVORITES_FILE = 'the-weather-probably-places.json';
/** Bytes; room for far more places than anyone saves. */
export const MAX_FAVORITES_FILE = 500_000;
/** The notification server turns down longer names (`parseSubscriber` in notify/subscriber.ts). */
const MAX_NAME = 100;
const MAX_SUBTITLE = 200;

/** The saved places as the text of a file, for `parseFavorites` on another device. */
export function exportFavorites(list: SavedLocation[]): string {
  const places = list.map(({ name, subtitle, lat, lon }) => ({ name, subtitle, lat, lon }));
  return JSON.stringify({ app: FILE_APP, version: FILE_VERSION, places }, null, 2);
}

/** The places in an exported file, without any that are broken; null when it isn't such a file or has none. */
export function parseFavorites(text: string): SavedLocation[] | null {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (file?.app !== FILE_APP || file.version !== FILE_VERSION || !Array.isArray(file.places)) return null;
  const within = (v: unknown, limit: number): v is number => typeof v === 'number' && Math.abs(v) <= limit;
  const places = (file.places as Array<Record<string, unknown> | null>).flatMap((p): SavedLocation[] => {
    if (!p || typeof p.name !== 'string' || !within(p.lat, 90) || !within(p.lon, 180)) return [];
    const name = p.name.trim().slice(0, MAX_NAME);
    if (!name) return [];
    const subtitle = typeof p.subtitle === 'string' ? p.subtitle.trim().slice(0, MAX_SUBTITLE) : '';
    return [{ id: idOf(p.lon, p.lat), name, ...(subtitle && { subtitle }), lon: p.lon, lat: p.lat }];
  });
  return places.length ? places : null;
}

/** Add places at the end of the list, except those already in it. */
export function mergeFavorites(list: SavedLocation[], incoming: SavedLocation[]): SavedLocation[] {
  return incoming.reduce((all, loc) => (isFavorite(all, loc.lon, loc.lat) ? all : [...all, loc]), list);
}
