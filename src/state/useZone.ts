import { useEffect, useState } from 'react';

type Lookup = (lat: number, lon: number) => string;

let lookup: Lookup | null = null;
let settled = false;
/** Loaded on its own, so the map doesn't wait for it. Without it, times fall back to the device's zone. */
const loading = import('@photostructure/tz-lookup')
  .then((m) => {
    lookup = m.default;
  })
  .catch(() => {})
  .then(() => {
    settled = true;
  });

export function zoneAt(lat: number, lon: number): string | undefined {
  try {
    const zone = lookup?.(lat, ((((lon + 180) % 360) + 360) % 360) - 180);
    // Throws for a zone this browser doesn't know
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return undefined;
  }
}

/** False until time zones can be looked up. */
export function useZonesReady(): boolean {
  const [ready, setReady] = useState(settled);
  useEffect(() => {
    let live = true;
    void loading.then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  return ready;
}

/** Time zone of the selected place; undefined means the device's own. Not ready until the lookup has loaded. */
export function useZone(place: { lon: number; lat: number } | null): { zone: string | undefined; ready: boolean } {
  const ready = useZonesReady();
  return { zone: ready && place ? zoneAt(place.lat, place.lon) : undefined, ready };
}
