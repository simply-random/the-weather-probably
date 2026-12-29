import type { SavedLocation } from './favorites';
import type { Place } from './home';

export const HERE_ID = 'here';

export interface ListPlace {
  id: string;
  label: string;
  subtitle?: string;
  lon: number;
  lat: number;
  located: boolean;
}

/** The saved places, after where the device is. `myLocation`: what that is called in the current language. */
export function listPlaces(favorites: SavedLocation[], here: Place | null, myLocation: string): ListPlace[] {
  const saved = favorites.map((f) => ({ ...f, label: f.name, located: false }));
  if (!here) return saved;
  // "My Location", saved from before it had a row of its own
  const same = (f: SavedLocation) =>
    f.name === myLocation && Math.abs(f.lon - here.lon) <= 0.05 && Math.abs(f.lat - here.lat) <= 0.05;
  return [{ ...here, id: HERE_ID, label: myLocation, located: true }, ...saved.filter((f) => !same(f))];
}

/** Where a place is in the list, or -1. The device's own place can have moved a little since it was listed. */
export function indexInList(list: ListPlace[], at: Place | null): number {
  if (!at) return -1;
  const exact = list.findIndex((p) => p.lon === at.lon && p.lat === at.lat && p.located === Boolean(at.located));
  if (exact >= 0) return exact;
  if (at.located) return list.findIndex((p) => p.located);
  return list.findIndex((p) => Math.abs(p.lon - at.lon) <= 0.05 && Math.abs(p.lat - at.lat) <= 0.05);
}
