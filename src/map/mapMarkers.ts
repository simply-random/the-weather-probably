export interface MapCoord {
  lon: number;
  lat: number;
}

const SAME_COORD_DEG = 0.005;

export function isSameCoord(a: MapCoord | null | undefined, b: MapCoord | null | undefined): boolean {
  if (!a || !b) return false;
  return Math.abs(a.lon - b.lon) < SAME_COORD_DEG && Math.abs(a.lat - b.lat) < SAME_COORD_DEG;
}

/** Consistent "you are here" blue pulsing dot used on both Weather and Season maps. */
export function createUserLocationElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'user-location-marker';
  el.setAttribute('aria-hidden', 'true');
  const pulse = document.createElement('span');
  pulse.className = 'user-location-pulse';
  const dot = document.createElement('span');
  dot.className = 'user-location-dot';
  el.append(pulse, dot);
  return el;
}

/** Consistent teardrop pin for a tapped or searched place (distinct from user location). */
export function createPlacePinElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'place-pin';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML =
    '<svg viewBox="0 0 26 34" width="26" height="34" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M13 1.5C6.65 1.5 1.5 6.65 1.5 13c0 8.15 10.1 17.85 10.8 18.5a1 1 0 0 0 1.4 0C14.4 30.85 24.5 21.15 24.5 13 24.5 6.65 19.35 1.5 13 1.5Z" fill="var(--accent)" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round"/>' +
    '<circle cx="13" cy="12.5" r="4" fill="#ffffff"/>' +
    '</svg>';
  return el;
}
