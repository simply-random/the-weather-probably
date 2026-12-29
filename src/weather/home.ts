export interface Place {
  lon: number;
  lat: number;
  label: string;
  subtitle?: string;
  /** Set by the device's location, so it is refreshed on the next visit. */
  located?: boolean;
}

/** The place the app opens on: the last one the user searched for, located or picked from favourites. */
export type HomePlace = Place;

const HOME_KEY = 'twp.home.v1';
const HERE_KEY = 'twp.here.v1';

function loadPlaceAt(key: string): Place | null {
  try {
    const p = JSON.parse(window.localStorage.getItem(key) ?? 'null');
    return p && Number.isFinite(p.lon) && Number.isFinite(p.lat) && typeof p.label === 'string' ? p : null;
  } catch {
    return null;
  }
}

export const loadHome = (): HomePlace | null => loadPlaceAt(HOME_KEY);

/** Where the device last was, which the saved places start with. */
export function loadHere(): Place | null {
  const home = loadHome();
  return loadPlaceAt(HERE_KEY) ?? (home?.located ? home : null);
}

export function saveHere(place: Place | null): void {
  try {
    if (place) window.localStorage.setItem(HERE_KEY, JSON.stringify(place));
    else window.localStorage.removeItem(HERE_KEY);
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}

export function saveHome(place: HomePlace): void {
  try {
    window.localStorage.setItem(HOME_KEY, JSON.stringify(place));
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}
